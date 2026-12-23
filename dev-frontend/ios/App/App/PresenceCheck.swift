import Foundation
import Capacitor
import Security
import BackgroundTasks

// 뒤에서 하는 사무실 도착 확인 — 아이폰 (2026-12-23 · docs/ATTENDANCE_ARRIVAL_DESIGN.md §9 · JS services/nativePresence.ts)
//
//   iOS 가 «백그라운드 새로고침» 으로 가끔 깨워 주면 서버에 «여기 있어요» 를 한 번 보낸다. 사무실인지는 서버가 접속 주소로 가리고
//   알림도 서버가 보낸다. 위치·와이파이 이름은 읽지 않는다. 서버가 준 «다음 확인 시각» 전에는 네트워크를 쓰지 않는다.
//   안드로이드는 PresenceCheckPlugin·PresenceWorker·PresenceStore.java 가 같은 이름·메서드.
//
//   ★ register() 는 AppDelegate didFinishLaunching 안에서 **한 번만** — 같은 id 를 두 번 등록하면 iOS 가 앱을 죽인다.
//   ★ 작업 id 는 Info.plist BGTaskSchedulerPermittedIdentifiers 와 같아야 한다(scripts/ios-beta-check.js 가 본다).
enum PresenceCheck {
    static let taskId = "app.planq.presence"
    static let tokenPrefix = "planq_prs_"
    static let allowedOrigins: Set<String> = ["https://planq.kr", "https://dev.planq.kr"]
    static let minSec: Double = 15 * 60
    static let maxSec: Double = 72 * 3600
    static let dailyMax = 30
    /// 폰인가 — AppDelegate 가 시작할 때 넣는다. 사무실에 두고 다니는 태블릿은 사람이 아니다.
    static var isPhone = false

    private static let account = "presence"
    private static let nextKey = "planq.presence.nextAt"
    private static let dayKey = "planq.presence.day"
    private static let countKey = "planq.presence.count"
    private static let installedKey = "planq.presence.installed.v1"

    // ── 예약 ──
    static func register(isPhone phone: Bool) {
        isPhone = phone
        let std = UserDefaults.standard
        if !std.bool(forKey: installedKey) {   // 키체인은 앱을 지워도 남는다 — 새 설치면 옛 열쇠를 지운다
            deleteCredential()
            std.set(true, forKey: installedKey)
        }
        _ = BGTaskScheduler.shared.register(forTaskWithIdentifier: taskId, using: nil) { task in
            handle(task)
        }
    }

    /// 앱이 뒤로 갈 때·작업이 시작될 때·다음 확인 시각을 받았을 때. 다시 내면 앞 예약을 대신한다.
    static func schedule() {
        let missing = readCredential().1   // 아직 잠금을 안 풀어 못 읽은 것(false)이면 예약은 걸어 둔다
        if missing || !isPhone {
            BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: taskId)
            return
        }
        let req = BGAppRefreshTaskRequest(identifier: taskId)
        req.earliestBeginDate = max(Date(timeIntervalSinceNow: minSec), nextAt())
        try? BGTaskScheduler.shared.submit(req)
    }

    private static func handle(_ task: BGTask) {
        schedule()
        let once = PresenceOnce(task)
        guard let cred = readCredential().0, Date() >= nextAt(), takeDaily(),
              let url = URL(string: cred.origin + "/api/widget/presence") else {
            once.finish()
            return
        }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        req.httpMethod = "POST"
        req.setValue("Bearer \(cred.token)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        let session = URLSession(configuration: .ephemeral, delegate: PresenceNoRedirect(), delegateQueue: nil)
        let call = session.dataTask(with: req) { data, resp, _ in
            apply(token: cred.token, code: (resp as? HTTPURLResponse)?.statusCode ?? 0, data: data)
            once.finish()
        }
        task.expirationHandler = {
            call.cancel()
            once.finish()
        }
        call.resume()
        session.finishTasksAndInvalidate()
    }

    private static func apply(token: String, code: Int, data: Data?) {
        // 확인하는 사이 다른 계정으로 바뀌었으면 그 새 열쇠는 건드리지 않는다
        guard readCredential().0?.token == token else { return }
        if code == 401 { clear(); return }
        guard code == 200, let data = data,
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let d = obj["data"] as? [String: Any] else { return }
        if let on = d["enabled"] as? Bool, !on { clear(); return }
        let sec = min(maxSec, max(minSec, (d["next_after_sec"] as? NSNumber)?.doubleValue ?? 3600))
        UserDefaults.standard.set(Date().timeIntervalSince1970 + sec, forKey: nextKey)
        schedule()
    }

    // ── 상태 ──
    /// 서버가 줄 수 있는 최대(72시간)보다 먼 값은 믿지 않는다 — 폰 시계를 되돌려 놓은 경우.
    private static func nextAt() -> Date {
        let t = UserDefaults.standard.double(forKey: nextKey)
        let d = Date(timeIntervalSince1970: t)
        return d.timeIntervalSinceNow > maxSec ? Date(timeIntervalSince1970: 0) : d
    }

    private static func takeDaily() -> Bool {
        let std = UserDefaults.standard
        let c = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: Date())
        let today = "\(c.year ?? 0)-\(c.month ?? 0)-\(c.day ?? 0)"
        let n = std.string(forKey: dayKey) == today ? std.integer(forKey: countKey) : 0
        if n >= dailyMax { return false }
        std.set(today, forKey: dayKey)
        std.set(n + 1, forKey: countKey)
        return true
    }

    static func clear() {
        deleteCredential()
        for k in [nextKey, dayKey, countKey] { UserDefaults.standard.removeObject(forKey: k) }
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: taskId)
    }

    // ── 키체인 (위젯과 같은 그룹·서비스, account 만 다름) ──
    struct Credential {
        let token: String
        let origin: String
        let userId: Int
        let businessId: Int
        let issuedAt: Double
    }

    private static func baseQuery() -> [String: Any] {
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: WidgetBridgePlugin.service,
            kSecAttrAccount as String: account,
            kSecAttrAccessGroup as String: WidgetBridgePlugin.appGroupId
        ]
    }

    /// (열쇠, 정말로 없음). 폰을 켠 뒤 잠금을 한 번도 안 풀었으면 읽지 못한다 — 그때는 (nil, false).
    static func readCredential() -> (Credential?, Bool) {
        var q = baseQuery()
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        let st = SecItemCopyMatching(q as CFDictionary, &out)
        if st == errSecItemNotFound { return (nil, true) }
        guard st == errSecSuccess, let data = out as? Data else { return (nil, false) }
        guard let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let token = o["token"] as? String, token.hasPrefix(tokenPrefix),
              let origin = o["origin"] as? String, allowedOrigins.contains(origin) else { return (nil, true) }
        return (Credential(token: token, origin: origin, userId: o["userId"] as? Int ?? 0,
                           businessId: o["businessId"] as? Int ?? 0, issuedAt: o["issuedAt"] as? Double ?? 0), false)
    }

    static func saveCredential(token: String, origin: String, userId: Int, businessId: Int) -> Bool {
        let payload: [String: Any] = [
            "token": token, "origin": origin, "userId": userId, "businessId": businessId,
            "issuedAt": Date().timeIntervalSince1970 * 1000
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload) else { return false }
        clear()
        var q = baseQuery()
        q[kSecValueData as String] = data
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }

    private static func deleteCredential() {
        SecItemDelete(baseQuery() as CFDictionary)
    }
}

/// setTaskCompleted 는 정확히 한 번 — 응답과 시간 만료가 겹쳐도.
private final class PresenceOnce {
    private let lock = NSLock()
    private var task: BGTask?
    init(_ task: BGTask) { self.task = task }
    func finish() {
        lock.lock()
        let t = task
        task = nil
        lock.unlock()
        t?.setTaskCompleted(success: true)
    }
}

/// 열쇠가 다른 주소로 따라가지 않게 — 리다이렉트를 따라가지 않는다.
private final class PresenceNoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

/// 화면과 잇는 문 — getInfo(열쇠는 돌려주지 않는다) · configure · clear.
@objc(PresenceCheckPlugin)
public class PresenceCheckPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PresenceCheckPlugin"
    public let jsName = "PresenceCheck"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "configure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    @objc func getInfo(_ call: CAPPluginCall) {
        let c = PresenceCheck.readCredential().0
        call.resolve([
            "phone": PresenceCheck.isPhone,
            "userId": c?.userId ?? 0,
            "businessId": c?.businessId ?? 0,
            "issuedAt": c?.issuedAt ?? 0,
            "origin": c?.origin ?? "",
            "deviceId": deviceId()
        ])
    }

    @objc func configure(_ call: CAPPluginCall) {
        guard PresenceCheck.isPhone else { call.reject("not_phone"); return }
        guard let token = call.getString("token"), token.hasPrefix(PresenceCheck.tokenPrefix),
              let origin = call.getString("origin"), PresenceCheck.allowedOrigins.contains(origin) else {
            call.reject("invalid credential"); return
        }
        guard PresenceCheck.saveCredential(token: token, origin: origin,
                                           userId: call.getInt("userId") ?? 0, businessId: call.getInt("businessId") ?? 0) else {
            call.reject("keychain"); return
        }
        PresenceCheck.schedule()
        call.resolve()
    }

    @objc func clear(_ call: CAPPluginCall) {
        PresenceCheck.clear()
        call.resolve()
    }

    /// 위젯과 같은 기기 id — 로그아웃 때 서버가 한 번에 둘 다 끊는다.
    private func deviceId() -> String {
        let ud = UserDefaults(suiteName: WidgetBridgePlugin.appGroupId) ?? UserDefaults.standard
        var id = ud.string(forKey: "planq.widget.deviceId") ?? ""
        if id.isEmpty {
            id = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
            ud.set(id, forKey: "planq.widget.deviceId")
        }
        return id
    }
}

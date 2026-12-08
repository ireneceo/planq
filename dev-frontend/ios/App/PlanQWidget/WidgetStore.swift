import Foundation
import Security

// 위젯 확장 — 열쇠 읽기 · 요약 받기 · 캐시 (2026-12-08 · docs/IOS_WIDGET_DESIGN.md)
//
//   열쇠: 본 앱 WidgetBridgePlugin 이 넣은 키체인 항목(같은 service·account·접근 그룹 group.app.planq).
//   요약: GET <origin>/api/widget/summary — origin 은 planq.kr · dev.planq.kr 둘만(Fable 필수 7 · 키체인 값이 틀려도 남의 서버로 열쇠를 보내지 않는다).
//   캐시: App Group 컨테이너 widget/summary.json (파일 보호 = 첫 잠금 해제 후) — 네트워크가 없을 때 마지막 요약을 그린다.
//         401 이면 캐시와 열쇠를 지우고 «로그인» 상태로(비밀번호 재설정·내보내기·로그아웃 뒤에 옛 요약이 남지 않게).

struct WidgetTask: Codable, Hashable {
    let id: Int
    let title: String?
    let masked: Bool
    let status: String?
    let due_date: String?
    let link: String?
}

struct WidgetMeeting: Codable, Hashable {
    let id: Int
    let title: String?
    let start_at: String?
    let all_day: Bool?
}

struct WidgetList<T: Codable & Hashable>: Codable, Hashable {
    let count: Int
    let items: [T]
}

struct WidgetBusiness: Codable, Hashable {
    let id: Int
    let name: String?
}

struct WidgetSummary: Codable, Hashable {
    let business: WidgetBusiness
    let today: String
    let tz: String?
    let todo_total: Int
    let today_tasks: WidgetList<WidgetTask>
    let due_soon: WidgetList<WidgetTask>
    let meetings: WidgetList<WidgetMeeting>
}

private struct Envelope: Codable {
    let success: Bool
    let data: WidgetSummary?
}

enum WidgetLoad {
    case ok(WidgetSummary, fetchedAt: Date, fromCache: Bool)
    case signedOut
    case offline      // 열쇠는 있는데 받지 못했고 캐시도 없음 — «로그인» 이라고 말하지 않는다
}

enum WidgetStore {
    static let appGroupId = "group.app.planq"
    static let service = "app.planq.widget"
    static let account = "credential"
    static let allowedOrigins: Set<String> = ["https://planq.kr", "https://dev.planq.kr"]

    private static var baseQuery: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrAccessGroup as String: appGroupId
        ]
    }

    static func credential() -> (token: String, origin: String)? {
        var q = baseQuery
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data,
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let token = obj["token"] as? String, token.hasPrefix("planq_wgt_"),
              let origin = obj["origin"] as? String, allowedOrigins.contains(origin) else { return nil }
        return (token, origin)
    }

    private static var cacheURL: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId)?
            .appendingPathComponent("widget", isDirectory: true)
            .appendingPathComponent("summary.json")
    }

    private static func writeCache(_ data: Data) {
        guard let url = cacheURL else { return }
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    private static func readCache() -> (WidgetSummary, Date)? {
        guard let url = cacheURL, let data = try? Data(contentsOf: url),
              let env = try? JSONDecoder().decode(Envelope.self, from: data), let s = env.data else { return nil }
        let at = (try? FileManager.default.attributesOfItem(atPath: url.path)[.modificationDate] as? Date) ?? Date()
        return (s, at)
    }

    static func clearAll() {
        if let url = cacheURL { try? FileManager.default.removeItem(at: url) }
        SecItemDelete(baseQuery as CFDictionary)
    }

    static func load() async -> WidgetLoad {
        guard let cred = credential(), let url = URL(string: cred.origin + "/api/widget/summary") else {
            return .signedOut
        }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        req.setValue("Bearer \(cred.token)", forHTTPHeaderField: "Authorization")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        let session = URLSession(configuration: .ephemeral)   // 디스크 캐시·쿠키를 남기지 않는다
        do {
            let (data, resp) = try await session.data(for: req)
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            if code == 401 {
                clearAll()
                return .signedOut
            }
            if code == 200, let env = try? JSONDecoder().decode(Envelope.self, from: data), let s = env.data {
                writeCache(data)
                return .ok(s, fetchedAt: Date(), fromCache: false)
            }
        } catch { /* 네트워크 없음 — 아래 캐시 */ }
        if let (s, at) = readCache() { return .ok(s, fetchedAt: at, fromCache: true) }
        return .offline
    }
}

import Foundation
import Capacitor
import Security
#if canImport(WidgetKit)
import WidgetKit
#endif

// 아이폰 위젯 열쇠 — 본 앱 쪽 (2026-12-08 · docs/IOS_WIDGET_DESIGN.md · JS services/nativeWidget.ts)
//
//   setCredential(token, origin, userId, businessId, businessName, issuedAt, act)
//                       위젯 열쇠를 키체인에 넣는다. 접근 그룹 = App Group(group.app.planq) — 위젯 확장(PlanQWidget)이 같은 값을 읽는다.
//                       ★ kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly — 백업·다른 기기로 옮겨 가지 않는다(Fable 필수 3).
//   clearCredential()   열쇠·위젯 캐시를 지우고 위젯을 다시 그리게 한다(로그아웃·계정 전환·직원 아님).
//   getCapabilities()   { act: true } — 이 빌드의 위젯에 «완료 체크» 단추가 있다(2026-12-31). 옛 빌드에는 이 메서드가 없다.
//   getCredentialInfo() 열쇠 없이 { userId, businessId, issuedAt, origin, act } 만 — JS 가 «다시 받을지» 가른다.
//   getDeviceId()       이 설치의 무작위 기기 id(App Group 설정) — 서버가 같은 기기 열쇠를 하나로 묶는 데 쓴다.
//   reload()            위젯 다시 그리기.
//
//   ★ 처음 실행(설치·재설치 직후)이면 키체인의 옛 열쇠를 지운다 — 키체인은 앱을 지워도 남는다(Fable 필수 3).
@objc(WidgetBridgePlugin)
public class WidgetBridgePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WidgetBridgePlugin"
    public let jsName = "WidgetBridge"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setCredential", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearCredential", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCredentialInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getCapabilities", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getDeviceId", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reload", returnType: CAPPluginReturnPromise)
    ]

    static let appGroupId = "group.app.planq"
    static let service = "app.planq.widget"
    static let account = "credential"
    private static let installedFlag = "planq.widget.installed.v1"
    private static let allowedOrigins: Set<String> = ["https://planq.kr", "https://dev.planq.kr"]

    override public func load() {
        let std = UserDefaults.standard
        if !std.bool(forKey: WidgetBridgePlugin.installedFlag) {
            WidgetBridgePlugin.deleteCredential()
            WidgetBridgePlugin.deleteCache()
            std.set(true, forKey: WidgetBridgePlugin.installedFlag)
        }
    }

    @objc func setCredential(_ call: CAPPluginCall) {
        guard let token = call.getString("token"), token.hasPrefix("planq_wgt_"),
              let origin = call.getString("origin"), WidgetBridgePlugin.allowedOrigins.contains(origin) else {
            call.reject("invalid credential"); return
        }
        let payload: [String: Any] = [
            "token": token,
            "origin": origin,
            "userId": call.getInt("userId") ?? 0,
            "businessId": call.getInt("businessId") ?? 0,
            "businessName": call.getString("businessName") ?? "",
            "issuedAt": call.getDouble("issuedAt") ?? Date().timeIntervalSince1970 * 1000,
            "act": call.getBool("act") ?? false
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload) else { call.reject("encode"); return }
        WidgetBridgePlugin.deleteCredential()
        var q = WidgetBridgePlugin.baseQuery()
        q[kSecValueData as String] = data
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let st = SecItemAdd(q as CFDictionary, nil)
        if st != errSecSuccess { call.reject("keychain \(st)"); return }
        WidgetBridgePlugin.deleteCache()   // 사람·워크스페이스가 바뀌었을 수 있다 — 옛 요약을 보이지 않게
        WidgetBridgePlugin.reloadWidgets()
        call.resolve()
    }

    @objc func clearCredential(_ call: CAPPluginCall) {
        WidgetBridgePlugin.deleteCredential()
        WidgetBridgePlugin.deleteCache()
        WidgetBridgePlugin.reloadWidgets()
        call.resolve()
    }

    @objc func getCredentialInfo(_ call: CAPPluginCall) {
        guard let obj = WidgetBridgePlugin.readCredential() else { call.resolve([:]); return }
        call.resolve([
            "userId": obj["userId"] as? Int ?? 0,
            "businessId": obj["businessId"] as? Int ?? 0,
            "issuedAt": obj["issuedAt"] as? Double ?? 0,
            "origin": obj["origin"] as? String ?? "",
            "act": obj["act"] as? Bool ?? false
        ])
    }

    @objc func getCapabilities(_ call: CAPPluginCall) {
        call.resolve(["act": true])
    }

    @objc func getDeviceId(_ call: CAPPluginCall) {
        let ud = UserDefaults(suiteName: WidgetBridgePlugin.appGroupId) ?? UserDefaults.standard
        var id = ud.string(forKey: "planq.widget.deviceId") ?? ""
        if id.isEmpty {
            id = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
            ud.set(id, forKey: "planq.widget.deviceId")
        }
        call.resolve(["deviceId": id])
    }

    @objc func reload(_ call: CAPPluginCall) {
        WidgetBridgePlugin.reloadWidgets()
        call.resolve()
    }

    // ── 키체인 (위젯 확장 PlanQWidget/WidgetStore.swift 와 같은 service·account·접근 그룹) ──
    static func baseQuery() -> [String: Any] {
        return [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrAccessGroup as String: appGroupId
        ]
    }

    static func readCredential() -> [String: Any]? {
        var q = baseQuery()
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data,
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        return obj
    }

    static func deleteCredential() {
        SecItemDelete(baseQuery() as CFDictionary)
    }

    static func deleteCache() {
        guard let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId) else { return }
        try? FileManager.default.removeItem(at: dir.appendingPathComponent("widget", isDirectory: true))
    }

    static func reloadWidgets() {
        #if canImport(WidgetKit)
        if #available(iOS 14.0, *) { WidgetCenter.shared.reloadAllTimelines() }
        #endif
    }
}

import Foundation
import Capacitor
import UserNotifications
import WebKit

// 음성 기록 유지 — 아이폰 (2026-12-31 · docs/QNOTE_BACKGROUND_RECORDING_DESIGN.md · JS services/nativeRecKeep.ts)
//
//   녹음은 웹 화면이 그대로 한다. 화면이 꺼져도 이어지는 것은 Info.plist UIBackgroundModes 의 audio 덕이고(WebKit 이 그 값을 보고 음소거하지 않는다),
//   이 플러그인은 감시와 알림만 맡는다. 안드로이드는 RecordingKeepPlugin.java 가 같은 이름·메서드.
//
//   ★ AVAudioSession 을 만지지 않는다 — WebKit 이 자기 세션을 관리한다. 무음 소리를 틀어 앱을 살려 두지 않는다(심사 2.5.4).
//   ★ 맥박 퓨즈: beat() 마다 «멈췄습니다» 로컬 알림을 60초 뒤로 다시 건다. 앱이 잠들거나 죽어 맥박이 끊기면 iOS 가 대신 알린다.
//   ★ 알림에 노트 제목·받아쓴 글을 넣지 않는다(잠금 화면).
@objc(RecordingKeepPlugin)
public class RecordingKeepPlugin: CAPPlugin, CAPBridgedPlugin, NotificationHandlerProtocol {
    public let identifier = "RecordingKeepPlugin"
    public let jsName = "RecordingKeep"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getInfo", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "beat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    private static let fuseId = "planq.reckeep.stopped"
    private static let remindId = "planq.reckeep.remind"
    private static let fuseSec: TimeInterval = 60

    // 아래 값은 메인 스레드에서만 만진다
    private var active = false
    private var path = "/notes"
    private var labels: [String: String] = [:]
    private var captureWatch: NSKeyValueObservation?

    override public func load() {
        // 앱에 로컬 알림 플러그인이 없어 이 자리가 비어 있다 — 우리가 거는 로컬 알림을 받는다(서버 푸시는 PushNotifications 가 그대로)
        bridge?.notificationRouter.localNotificationHandler = self
        // 앱이 죽었다 다시 떴다 — 걸려 있던 상기 알림을 치운다. 멈춤 알림(퓨즈)은 사실이므로 둔다.
        UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [RecordingKeepPlugin.remindId])
    }

    @objc func getInfo(_ call: CAPPluginCall) {
        let modes = Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String] ?? []
        UNUserNotificationCenter.current().getNotificationSettings { st in
            let noti: String
            switch st.authorizationStatus {
            case .authorized, .provisional, .ephemeral: noti = "granted"
            case .notDetermined: noti = "prompt"
            default: noti = "denied"
            }
            DispatchQueue.main.async {
                call.resolve([
                    "platform": "ios",
                    "osVersion": UIDevice.current.systemVersion,
                    "backgroundAudio": modes.contains("audio"),
                    "notifications": noti
                ])
            }
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        let newPath = call.getString("path") ?? "/notes"
        let raw = call.getObject("labels") ?? [:]
        let every = (call.getDouble("remindEveryMs") ?? 0) / 1000
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            let wasActive = self.active
            self.path = newPath
            self.labels = raw.compactMapValues { $0 as? String }
            self.active = true
            self.watchCapture()
            UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [RecordingKeepPlugin.fuseId])
            self.armFuse()
            if !wasActive && every >= 60 {
                self.schedule(RecordingKeepPlugin.remindId, title: "remindTitle", body: "remindBody", after: every, repeats: true)
            }
            call.resolve(["ok": true])
        }
    }

    @objc func beat(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            if self.active { self.armFuse() }
            call.resolve(["active": self.active])
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        let alert = call.getString("alert")
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            let wasActive = self.active
            self.active = false
            self.captureWatch?.invalidate()
            self.captureWatch = nil
            UNUserNotificationCenter.current().removePendingNotificationRequests(
                withIdentifiers: [RecordingKeepPlugin.fuseId, RecordingKeepPlugin.remindId])
            if wasActive, let alert = alert {
                self.schedule(RecordingKeepPlugin.fuseId, title: "stoppedTitle",
                              body: alert == "silence" ? "stoppedSilence" : "stoppedLost", after: 1, repeats: false)
            }
            call.resolve()
        }
    }

    // ── 마이크 상태 — 전화·시리 같은 끼어듦으로 WebKit 이 음소거했을 때 화면 엔진에 알린다 ──
    private func watchCapture() {
        guard captureWatch == nil, let web = bridge?.webView else { return }
        captureWatch = web.observe(\.microphoneCaptureState, options: [.new]) { [weak self] view, _ in
            guard let self = self, self.active else { return }
            switch view.microphoneCaptureState {
            case .muted: self.notifyListeners("interrupted", data: ["reason": "muted"])
            case .none: self.notifyListeners("interrupted", data: ["reason": "none"])
            default: break
            }
        }
    }

    // ── 알림 ──
    private func armFuse() {
        schedule(RecordingKeepPlugin.fuseId, title: "stoppedTitle", body: "stoppedLost", after: RecordingKeepPlugin.fuseSec, repeats: false)
    }

    /// 같은 id 로 다시 걸면 앞 예약을 대신한다
    private func schedule(_ id: String, title: String, body: String, after: TimeInterval, repeats: Bool) {
        let c = UNMutableNotificationContent()
        c.title = labels[title] ?? ""
        c.body = labels[body] ?? ""
        c.sound = .default
        c.userInfo = ["planqRecPath": path]
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: after, repeats: repeats)
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: id, content: c, trigger: trigger))
    }

    public func willPresent(notification: UNNotification) -> UNNotificationPresentationOptions {
        // 앱을 보고 있으면 상기하지 않는다
        return notification.request.identifier == RecordingKeepPlugin.remindId ? [] : [.banner, .list, .sound]
    }

    public func didReceive(response: UNNotificationResponse) {
        guard let p = response.notification.request.content.userInfo["planqRecPath"] as? String, p.hasPrefix("/notes") else { return }
        notifyListeners("openPath", data: ["path": p], retainUntilConsumed: true)
    }
}

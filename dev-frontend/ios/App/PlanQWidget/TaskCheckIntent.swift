import AppIntents
import Foundation

// 위젯 «완료 체크» 단추 (2026-12-31 · docs/IOS_WIDGET_DESIGN.md «2차» · Fable 설계) — iOS 17+ (16 은 위젯 안 단추가 없다)
//
//   누르면 앱을 열지 않고 서버에 한 번만 보낸다. 무엇을 할지는 서버가 다시 정하고, 사람이 본 단추(expect)와 다르면 아무것도 안 한다.
//   · requiresAuthentication — 잠긴 화면에서는 잠금을 풀어야 실행된다.
//   · isDiscoverable = false — 단축어·Siri 에 «업무 번호를 넣어 완료» 로 나오지 않게 한다.
//   · 자동으로 다시 보내지 않는다 — 시간이 넘어도 서버는 처리했을 수 있다. 결과는 위젯 한 줄(WidgetNotice)로 말한다.
@available(iOS 17.0, *)
struct TaskCheckIntent: AppIntent {
    static let title: LocalizedStringResource = "widget.check.complete"
    static let openAppWhenRun: Bool = false
    static let isDiscoverable: Bool = false
    static let authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication

    @Parameter(title: "widget.today") var taskId: Int
    @Parameter(title: "widget.check.complete") var expect: String

    init() {}

    init(taskId: Int, expect: String) {
        self.taskId = taskId
        self.expect = expect
    }

    func perform() async throws -> some IntentResult {
        await WidgetStore.check(taskId: taskId, expect: expect)
        return .result()   // 끝나면 iOS 가 이 위젯의 타임라인을 다시 읽는다
    }
}

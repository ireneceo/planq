import WidgetKit
import SwiftUI
import AppIntents

// 아이폰 위젯 (1차 2026-12-08 보기 + 새 업무 · 2차 2026-12-31 완료 체크 · docs/IOS_WIDGET_DESIGN.md)
//
//   PlanQ 오늘   — 확인 필요 수 · 오늘 업무 · 마감 임박 · 오늘 미팅 (작게·중간·크게 + 잠금 화면 원형·사각)
//   새 업무      — 누르면 앱의 업무 추가가 바로 열린다(planq://widget/tasks?create=1)
//
//   숫자·목록은 서버가 정한다(GET /api/widget/summary — 확인 필요 = 앱 «확인 필요» 와 같은 함수). 위젯은 그리기만.
//   갱신: 30분마다 요청(iOS 가 실제 간격을 정한다) + 앱이 열쇠를 바꿀 때 즉시(WidgetBridgePlugin.reloadWidgets).
//   완료 체크(iOS 17+) — 오늘 업무 행 앞 단추. 서버가 action 을 준 행에만 있다(TaskCheckIntent). 잠금 화면 위젯에는 없다.
//   제목은 privacySensitive — 잠금 화면·«데이터 가리기» 설정에서 가려진다. 보안 업무는 서버가 이미 제목을 비워 보낸다.

private func L(_ key: String) -> String { NSLocalizedString(key, comment: "") }

private func deepLink(_ path: String) -> URL {
    // NativeBridge(appUrlOpen)가 host 를 버리고 경로+쿼리로 앱 안 이동을 한다
    return URL(string: "planq://widget" + path) ?? URL(string: "planq://widget/dashboard")!
}

struct SummaryEntry: TimelineEntry {
    let date: Date
    let load: WidgetLoad
    var notice: WidgetNotice? = nil
}

struct SummaryProvider: TimelineProvider {
    func placeholder(in context: Context) -> SummaryEntry {
        SummaryEntry(date: Date(), load: .offline)
    }

    func getSnapshot(in context: Context, completion: @escaping (SummaryEntry) -> Void) {
        Task { completion(SummaryEntry(date: Date(), load: await WidgetStore.load(), notice: WidgetStore.notice())) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<SummaryEntry>) -> Void) {
        Task {
            let load = await WidgetStore.load()
            let notice = WidgetStore.notice()   // load 뒤에 읽는다 — 401 이면 이미 지워졌다
            var entries = [SummaryEntry(date: Date(), load: load, notice: notice)]
            if let n = notice { entries.append(SummaryEntry(date: max(n.expiresAt, Date()), load: load)) }   // 10분 뒤 줄이 사라진다
            let next = Calendar.current.date(byAdding: .minute, value: 30, to: Date()) ?? Date().addingTimeInterval(1800)
            completion(Timeline(entries: entries, policy: .after(next)))
        }
    }
}

// ── 조각 ──
private let mint = Color(red: 0.08, green: 0.72, blue: 0.65)

private struct CountTile: View {
    let label: String
    let value: Int
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(value)").font(.system(size: 26, weight: .bold)).foregroundColor(value > 0 ? mint : .secondary)
            Text(label).font(.caption2).foregroundColor(.secondary).lineLimit(1)
        }
    }
}

/// 이 행에 단추를 그리나 — iOS 17+ 이고 서버가 action 을 준 행만
private func checkAction(_ t: WidgetTask) -> String? {
    guard #available(iOS 17.0, *), let a = t.action, a == "complete" || a == "submit" else { return nil }
    return a
}

private struct TaskRow: View {
    let task: WidgetTask
    let canCheck: Bool
    var body: some View {
        // 단추와 제목 링크는 형제 — 링크 안에 단추를 넣으면 단추가 눌리지 않는다
        HStack(spacing: 0) {
            if #available(iOS 17.0, *), canCheck, let action = checkAction(task) {
                Button(intent: TaskCheckIntent(taskId: task.id, expect: action)) {
                    Image(systemName: action == "complete" ? "circle" : "arrow.clockwise.circle")
                        .font(.system(size: 18)).foregroundColor(mint)
                        .frame(width: 34, height: 30, alignment: .leading)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(L(action == "complete" ? "widget.check.complete" : "widget.check.submit") + " " + (task.title ?? "")))
                titleLink(dot: false)
            } else {
                titleLink(dot: true)
            }
        }
    }

    private func titleLink(dot: Bool) -> some View {
        Link(destination: deepLink(task.link ?? "/tasks?task=\(task.id)")) {
            HStack(spacing: 6) {
                if dot { Circle().fill(mint).frame(width: 5, height: 5) }
                if task.masked {
                    Text(L("widget.masked")).font(.caption).foregroundColor(.secondary).lineLimit(1)
                } else {
                    Text(task.title ?? "").font(.caption).lineLimit(1).privacySensitive()
                }
                Spacer(minLength: 0)
            }
        }
    }
}

/// 오늘 업무 목록 — 단추가 있으면 누를 자리(30pt)를 두려고 3줄, 없으면 종전 4줄. 누른 결과 줄이 있으면 한 줄 더 줄인다.
private struct TaskList: View {
    let items: [WidgetTask]
    let notice: WidgetNotice?
    let canCheck: Bool
    let spacing: CGFloat
    var body: some View {
        let buttons = canCheck && items.contains { checkAction($0) != nil }
        let rows = (buttons ? 3 : 4) - (notice == nil ? 0 : 1)
        VStack(alignment: .leading, spacing: buttons ? 0 : spacing) {
            if let n = notice { NoticeRow(notice: n) }
            if items.isEmpty {
                Text(L("widget.noTasks")).font(.caption).foregroundColor(.secondary)
            } else {
                ForEach(items.prefix(rows), id: \.id) { TaskRow(task: $0, canCheck: canCheck) }
            }
        }
    }
}

/// 방금 누른 결과 — 누르면 그 업무가 열린다(되돌리기는 앱에서)
private struct NoticeRow: View {
    let notice: WidgetNotice
    private var ok: Bool { notice.kind == "completed" || notice.kind == "submitted" }
    private var text: String {
        switch notice.kind {
        case "completed": return L("widget.notice.completed")
        case "submitted": return L("widget.notice.submitted")
        case "stale": return L("widget.notice.stale")
        default: return L("widget.notice.failed")
        }
    }
    var body: some View {
        Link(destination: deepLink("/tasks?task=\(notice.taskId)")) {
            HStack(spacing: 4) {
                Image(systemName: ok ? "checkmark.circle.fill" : "exclamationmark.circle").font(.caption2)
                Text(text).font(.caption2.bold()).lineLimit(1).layoutPriority(1)
                Text(notice.title ?? "").font(.caption2).lineLimit(1).privacySensitive()
                Spacer(minLength: 0)
            }
            .foregroundColor(ok ? mint : .orange)
            .frame(height: 20)
        }
    }
}

private func meetingTime(_ m: WidgetMeeting) -> String {
    if m.all_day == true { return L("widget.allDay") }
    guard let s = m.start_at else { return "" }
    let iso = ISO8601DateFormatter()
    iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    let d = iso.date(from: s) ?? ISO8601DateFormatter().date(from: s)
    guard let date = d else { return "" }
    let f = DateFormatter()
    f.timeStyle = .short
    f.dateStyle = .none
    return f.string(from: date)
}

private struct MeetingRow: View {
    let meeting: WidgetMeeting
    var body: some View {
        HStack(spacing: 6) {
            Text(meetingTime(meeting)).font(.caption2.monospacedDigit()).foregroundColor(.secondary)
            Text(meeting.title ?? "").font(.caption).lineLimit(1).privacySensitive()
            Spacer(minLength: 0)
        }
    }
}

private struct MessageView: View {
    let text: String
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("PlanQ").font(.headline).foregroundColor(mint)
            Text(text).font(.caption).foregroundColor(.secondary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

// ── PlanQ 오늘 ──
struct SummaryView: View {
    @Environment(\.widgetFamily) var family
    let entry: SummaryEntry

    var body: some View {
        switch entry.load {
        case .signedOut:
            accessoryOr(MessageView(text: L("widget.signIn")), fallback: "—")
        case .offline:
            accessoryOr(MessageView(text: L("widget.offline")), fallback: "—")
        case .ok(let s, let fetchedAt, let fromCache):
            // 오래된 저장본(30분 넘음)에서는 단추를 숨긴다 — 이미 끝난 일을 누르게 하지 않는다
            content(s, canCheck: !(fromCache && entry.date.timeIntervalSince(fetchedAt) > 1800))
        }
    }

    @ViewBuilder
    private func accessoryOr<V: View>(_ v: V, fallback: String) -> some View {
        switch family {
        case .accessoryCircular, .accessoryRectangular, .accessoryInline:
            Text(fallback)
        default:
            v.widgetURL(deepLink("/dashboard"))
        }
    }

    @ViewBuilder
    private func content(_ s: WidgetSummary, canCheck: Bool) -> some View {
        switch family {
        case .accessoryCircular:
            VStack(spacing: 0) {
                Text("\(s.todo_total)").font(.title3.bold())
                Text(L("widget.todo")).font(.system(size: 9)).lineLimit(1)
            }
            .widgetURL(deepLink("/inbox"))
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                Text("\(L("widget.todo")) \(s.todo_total)").font(.headline)
                Text("\(L("widget.today")) \(s.today_tasks.count) · \(L("widget.meetings")) \(s.meetings.count)").font(.caption)
            }
            .widgetURL(deepLink("/inbox"))
        case .accessoryInline:
            Text("\(L("widget.todo")) \(s.todo_total) · \(L("widget.today")) \(s.today_tasks.count)")
                .widgetURL(deepLink("/inbox"))
        case .systemSmall:
            VStack(alignment: .leading, spacing: 8) {
                Text(s.business.name ?? "PlanQ").font(.caption2).foregroundColor(.secondary).lineLimit(1)
                CountTile(label: L("widget.todo"), value: s.todo_total)
                HStack(spacing: 12) {
                    CountTile(label: L("widget.today"), value: s.today_tasks.count)
                    CountTile(label: L("widget.meetings"), value: s.meetings.count)
                }
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .widgetURL(deepLink("/inbox"))
        case .systemMedium:
            HStack(alignment: .top, spacing: 14) {
                VStack(alignment: .leading, spacing: 8) {
                    Text(s.business.name ?? "PlanQ").font(.caption2).foregroundColor(.secondary).lineLimit(1)
                    Link(destination: deepLink("/inbox")) { CountTile(label: L("widget.todo"), value: s.todo_total) }
                    CountTile(label: L("widget.dueSoon"), value: s.due_soon.count)
                    Spacer(minLength: 0)
                }
                .frame(width: 96, alignment: .leading)
                VStack(alignment: .leading, spacing: 5) {
                    Text("\(L("widget.today")) \(s.today_tasks.count)").font(.caption.bold())
                    TaskList(items: s.today_tasks.items, notice: entry.notice, canCheck: canCheck, spacing: 5)
                    Spacer(minLength: 0)
                }
            }
            .widgetURL(deepLink("/tasks"))
        default:   // systemLarge
            VStack(alignment: .leading, spacing: 10) {
                HStack {
                    Text(s.business.name ?? "PlanQ").font(.caption).foregroundColor(.secondary).lineLimit(1)
                    Spacer()
                    Link(destination: deepLink("/tasks?create=1")) {
                        Label(L("widget.newTask"), systemImage: "plus.circle.fill").font(.caption.bold()).foregroundColor(mint)
                    }
                }
                HStack(spacing: 18) {
                    Link(destination: deepLink("/inbox")) { CountTile(label: L("widget.todo"), value: s.todo_total) }
                    CountTile(label: L("widget.today"), value: s.today_tasks.count)
                    CountTile(label: L("widget.dueSoon"), value: s.due_soon.count)
                    CountTile(label: L("widget.meetings"), value: s.meetings.count)
                }
                Divider()
                Text(L("widget.today")).font(.caption.bold())
                TaskList(items: s.today_tasks.items, notice: entry.notice, canCheck: canCheck, spacing: 10)
                Text(L("widget.meetings")).font(.caption.bold())
                if s.meetings.items.isEmpty {
                    Text(L("widget.noMeetings")).font(.caption).foregroundColor(.secondary)
                } else {
                    ForEach(s.meetings.items.prefix(3), id: \.id) { MeetingRow(meeting: $0) }
                }
                Spacer(minLength: 0)
            }
            .widgetURL(deepLink("/tasks"))
        }
    }
}

private extension View {
    /// iOS 17 부터 위젯은 배경을 이 API 로 준다(없으면 «마이그레이션 필요» 로 빈 판). 16 은 종전 방식.
    @ViewBuilder func planqWidgetBackground() -> some View {
        if #available(iOS 17.0, *) {
            self.containerBackground(for: .widget) { Color(UIColor.systemBackground) }
        } else {
            self.padding().background(Color(UIColor.systemBackground))
        }
    }
}

struct PlanQSummaryWidget: Widget {
    let kind = "PlanQSummaryWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: SummaryProvider()) { entry in
            SummaryView(entry: entry).planqWidgetBackground()
        }
        .configurationDisplayName(L("widget.summary.name"))
        .description(L("widget.summary.desc"))
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

// ── 새 업무 바로가기 — 서버를 부르지 않는다 ──
struct StaticEntry: TimelineEntry { let date: Date }

struct StaticProvider: TimelineProvider {
    func placeholder(in context: Context) -> StaticEntry { StaticEntry(date: Date()) }
    func getSnapshot(in context: Context, completion: @escaping (StaticEntry) -> Void) { completion(StaticEntry(date: Date())) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<StaticEntry>) -> Void) {
        completion(Timeline(entries: [StaticEntry(date: Date())], policy: .never))
    }
}

struct NewTaskView: View {
    @Environment(\.widgetFamily) var family
    var body: some View {
        Group {
            if family == .accessoryCircular {
                ZStack {
                    AccessoryWidgetBackground()
                    Image(systemName: "plus").font(.title2.bold())
                }
            } else {
                VStack(spacing: 8) {
                    Image(systemName: "plus.circle.fill").font(.system(size: 40)).foregroundColor(mint)
                    Text(L("widget.newTask")).font(.headline)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .widgetURL(deepLink("/tasks?create=1"))
    }
}

struct PlanQNewTaskWidget: Widget {
    let kind = "PlanQNewTaskWidget"
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: StaticProvider()) { _ in
            NewTaskView().planqWidgetBackground()
        }
        .configurationDisplayName(L("widget.new.name"))
        .description(L("widget.new.desc"))
        .supportedFamilies([.systemSmall, .accessoryCircular])
    }
}

@main
struct PlanQWidgetBundle: WidgetBundle {
    var body: some Widget {
        PlanQSummaryWidget()
        PlanQNewTaskWidget()
    }
}

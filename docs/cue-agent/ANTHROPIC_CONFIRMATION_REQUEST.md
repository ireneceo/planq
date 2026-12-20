# Anthropic 서면 확인 요청 — 초안 (Irene 이 직접 보냄)

기획안 8장 5단계 «이 단계 전에 Anthropic 서면 확인 요청» · 설계 `STAGE5_DESIGN.md` §6.
보내는 곳: Anthropic 지원(support.anthropic.com → 문의하기) 또는 영업 문의(anthropic.com/contact-sales). 답은 메일로 받아 이 폴더에 요지를 남긴다.
**답을 받기 전에는 운영에서 켜지 않고, 연결 프로그램을 고객에게 내놓지 않는다.**

---

**Subject:** Written confirmation request — launching the official Claude Code CLI from a third-party desktop helper with the user's own subscription

Hello,

We run PlanQ (planq.kr), a B2B work-management SaaS. We are building an optional feature in which an employee's own AI does queued work items from PlanQ on the employee's own computer. Before releasing it, we would like written confirmation that the setup below is allowed.

**How it works**
1. The employee installs the official Claude Code CLI themselves, unmodified, and signs in on Anthropic's own screen with their own Claude account (Pro/Max) or their own API key. PlanQ never sees, stores or relays Claude credentials or tokens.
2. A small PlanQ helper app on the same computer receives only a "there is work" signal from PlanQ (no content). When the employee presses a button in PlanQ, or when the employee hands a task to their AI, the helper runs the official CLI non-interactively with only PlanQ's MCP server loaded and no built-in tools, for example:
   `claude -p "<fixed instruction>" --tools "" --restricted --strict-mcp-config --mcp-config <planq-only.json> --allowedTools "mcp__planq-cue__*" --permission-mode manual --permission-prompts none --no-session-persistence`
   The employee connects this MCP server once, interactively, in the CLI's own /mcp screen.
   The CLI then reads and writes PlanQ data only through PlanQ's MCP server, over a connection the employee approved in PlanQ. Outgoing actions (e.g. sending mail) require a person's approval in PlanQ.
3. The helper does not change, wrap or redistribute Claude Code, and does not use the Claude name or logo in its product name.

**Our questions**
1. Is it permitted for a third-party helper app to launch the unmodified Claude Code CLI this way, under the employee's own Claude Pro/Max subscription, to process work from our service?
2. (a) Are runs started by the employee's own action (pressing a button, or handing a task to their AI) within the permitted use of a consumer subscription?
   (b) Separately: would runs that our server signals at scheduled times (e.g. twice a day), while the employee may not be at the computer, be permitted under a consumer subscription, or should such use require an API key under the Commercial Terms?
3. Beyond install instructions, may we refer to "Claude Code" in our help pages (e.g. "works with Claude Code you have installed")? Are there brand guidelines we should follow?

We would be grateful for a written answer we can keep on file.

Best regards,
Irene — PlanQ

---

## 한국어 요지 (Irene 확인용)
1. 직원이 공식 Claude Code 를 직접 설치·로그인(본인 구독 또는 본인 API 키) — PlanQ 는 로그인 정보를 보지도 저장하지도 않음.
2. PlanQ 연결 프로그램은 «할 일 있음» 신호만 받고, 버튼·정해진 시각에 공식 CLI 를 `claude -p … --strict-mcp-config` 로 실행. 자료는 PlanQ MCP 로만 오가고, 밖으로 나가는 일은 사람 승인.
3. Claude Code 를 고치거나 다시 배포하지 않고, 제품 이름에 Claude 를 쓰지 않음.
- 묻는 것: ① 이렇게 실행해도 되는가 ② (a) 직원이 누른 버튼·직원이 맡긴 일로 도는 실행이 구독 범위인가 (b) 따로 — 서버가 정한 시각(하루 2번 등)에 사람이 자리에 없어도 도는 예약 실행은 구독 범위인가, API 키(상용 약관)여야 하는가 ③ 도움말에 «Claude Code» 이름을 쓸 수 있는 범위.
- 5단계는 (a) 만 쓴다. 예약 실행(b)은 답을 본 뒤에 켠다.

## 답

- **보냄 — 2026-12-20 21:18 KST** (12:18Z) · irene@irenewp.com → support@anthropic.com · Irene 승인 · 위 영문 본문 그대로(서명 Irene Kim — PlanQ (irene&company)).
  Gmail 스레드 `1a29362c573ef6b3` — 보낸편지함(SENT) 확인(방 1f1999da 가 12-20 읽기로 확인). 같은 스레드에 Anthropic 자동 계정 메일 2통(접수 알림으로 보임 · 도구로는 내용 안 보임).
- **사람의 답: 아직 없음.** 답이 오면 이 절에 요지(허용 / 조건부 — 예: «API 키만» / 불가)를 적는다.
- **답 전까지(STAGE5_DESIGN §6):** 5단계 운영 켜기(플래그 ON) · 연결 프로그램 공개·배포 안 함. 개발·스테이징 시험과 브랜치 작업은 계속.

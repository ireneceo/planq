// QProjectDetailPage 의 styled 정의 — 화면 로직과 분리 (god-file 축소).
// 이 저장소의 기존 선례(QMail/MailPage.styles.ts)와 같은 패턴.

import styled, { css } from 'styled-components';

// 중립 안내(표 문서 등) — 에러 아님. 세로 정렬 + 버튼.

// ───────── Dashboard Timeline (공용 GanttTrack) ─────────
// ───────── styled ─────────
export const BackBtn = styled.button`padding:6px 12px;background:#FFF;color:#334155;border:1px solid #CBD5E1;border-radius:8px;font-size:0.75rem;cursor:pointer;&:hover{background:#F8FAFC;border-color:#94A3B8;}`;
// 운영 #313 — "스크롤을 끝까지 내려도 상단에 서브페이지 제목이 있고 그 옆에 헤더들 모두 고정되어야
//   하는데 탭 부분이 고정되고 움직여서 올라가 버려."
//   PageShell 은 헤더를 고정하고 Body 만 스크롤시키는데, 이 탭 줄은 그 Body **안에** 있어서 같이
//   밀려 올라갔다. 아래로 내려갈수록 지금 어느 탭인지 알 수 없어진다.
//   → 스크롤 컨테이너(Body) 안에서 sticky. 배경(#FFF)이 이미 있어 뒤 내용이 비쳐 보이지 않는다.
// ★ sticky top 은 **음수 상단 마진과 같은 값**이어야 한다 (Irene 2026-08-24 신고: "메뉴가 헤더에서
//   떨어져서 내려왔어. 아래 콘텐츠에 바짝 붙어버렸어").
//   이 바는 `margin-top:-20px` 로 PageShell Body 의 padding(20px) 을 상쇄해 헤더 바로 아래 붙는다.
//   그런데 `top:0` 이면 sticky 가 **스크롤포트 안쪽 경계(=패딩 안쪽, 20px 아래)** 로 끌어내려
//   그 음수 마진을 무효화한다 — 위로는 20px 벌어지고, 흐름상 자리는 그대로라 아래 콘텐츠와는 붙어 보인다.
//   실측(1500×950, /projects/p/57): top:0 → 210 · margin-top 을 -60 으로 바꿔도 210(마진 무시) ·
//     position:static → 190 · **top:-20px → 190, 스크롤 400 후에도 190 고정**.
//   sticky 가 들어온 것은 74f5d217(2026-08-21) 이다.
export const TabBar = styled.div`display:flex;gap:4px;border-bottom:1px solid #E2E8F0;background:#FFF;padding:0 20px;margin:-20px -20px 20px;overflow-x:auto;scrollbar-width:none;position:sticky;top:-20px;z-index:5;&::-webkit-scrollbar{display:none;}
  /* 폰 — 본문 padding(16px)과 음수 마진이 어긋나면 탭바가 화면 밖으로 밀린다.
     같은 값으로 맞추고 탭 자체도 좁게(가로 스크롤은 유지). */
  @media (max-width:640px){padding:0 14px;margin:-14px -14px 14px;top:-14px;}`;
export const TabFallback = styled.div`padding:40px 24px;text-align:center;font-size:0.8125rem;color:#94A3B8;`;
export const Tab = styled.button<{$active:boolean}>`
  padding:12px 14px;
  @media (max-width:640px){padding:10px 10px;font-size:0.78125rem;}background:transparent;border:none;color:${p=>p.$active?'#0F766E':'#64748B'};
  font-size:0.8125rem;font-weight:600;cursor:pointer;border-bottom:2px solid ${p=>p.$active?'#14B8A6':'transparent'};
  display:inline-flex;align-items:center;gap:6px;white-space:nowrap;flex:0 0 auto;
  &:hover{color:#0F766E;}
`;
// #96 — PostsPage(Layout height:100%) 를 프로젝트 탭에 임베드. 경계 높이 부여 → 내부 사이드바·그리드 자체 스크롤.
//   상단 네비(64)+PageShell 헤더(60)+Body padding+TabBar 보정. Body padding(20) 상쇄 위해 음수 마진.
// ★ 탭 안의 sticky 자식은 **탭 막대 아래**에 붙어야 한다 (2026-09-09).
//   TabBar 는 PageShell Body 안에서 sticky(top:-20px) 이고, 탭 내용의 sticky 자식들은 같은
//   스크롤포트를 공유한다 — 그래서 `top:8px` 같은 자기 값을 쓰면 탭 막대 **뒤로 깔린다**.
//   실측(1440×900, /projects/p/239?tab=docs, 스크롤 후): 탭 막대 190~236 · 좌측 카테고리 패널이
//   210 에 붙어 `elementFromPoint` 가 탭 막대("개요")를 집었다 = 26px 가 한 픽셀도 안 보였다.
//   → 기준선을 **값 하나**로 둔다. 자식은 `var(--pq-tab-sticky-top, 8px)` 로 읽고,
//     워크스페이스 범위(/docs · /files — 탭 막대가 없다)에서는 폴백 8px 이 그대로 쓰인다.
//   46px = 탭 막대 실측 높이(패딩 12×2 + 13px 글자 + 하단 보더 1). -20px = TabBar 의 sticky top.
//   어긋나면 `node scripts/e2e/run.js --suite sticky` 가 "covered" 로 잡는다(그 검사가 이걸 찾아냈다).
// 탭 막대 높이 — 아래 계산이 이 값에서 나온다. 따로 적으면 갈라진다.
export const TABBAR_H = '46px';
// 문서 편집 중 접힌 프로젝트 줄 높이(ProjectHeadCollapse) — 아래 ProjectTabFull 이 같은 값을 뺀다.
export const HEAD_COLLAPSED_H = '36px';
// ★ `tabStickyTop`(= TABBAR_H - 20 + 8) 은 **2026-09-14 에 없앴다.**
//   그 값은 "탭 내용의 sticky 자식이 **바깥(PageShell Body)** 을 스크롤포트로 삼을 때" 의 보정이다.
//   이제 얹는탭 3개가 모두 자기 상자 안에서 스크롤하므로 그 전제가 사라졌다 —
//   스크롤포트의 시작점이 이미 탭 막대 아래라 자식의 폴백 `var(--pq-tab-sticky-top, 8px)` 이 맞다.
//   **읽는 곳이 없는 값을 남겨 두지 않는다**(있으면 다음 사람이 그게 적용 중이라고 믿는다).

// ★ 문서 탭에는 --pq-tab-sticky-top 을 주지 **않는다** (2026-09-09 실측으로 정정).
//   문서 탭의 좌측 패널은 PostsPage 자신의 Body(overflow-y:auto)를 스크롤포트로 삼는다 —
//   그 Body 는 이미 탭 막대 **아래**에서 시작하므로(실측 top 236 = 탭 막대 끝) 8px 이 맞다.
//   여기에 34px 을 주면 그 패널이 실제로 붙을 때 26px 헛자리가 생긴다.
//   문서 탭에서 패널이 탭 막대에 잠기던 것은 sticky 가 아니라 **래퍼 높이**가 원인이었다 —
//   아래 높이 공식으로 고쳤다.
// ─────────────────────────────────────────────────────────────
// 프로젝트 상세 탭 본문 껍데기는 **두 가지뿐**이다 (2026-09-14 박제).
//   Irene: *"프로젝트 상세 가로 레이아웃이 탭마다 달라. 맞춰줘야지.
//           헤더랑 다르면 안되는데 탭마다 다르고 헤더랑도 다르고."*
//
//   ① ProjectTabPane — 일반 콘텐츠 탭. PageShell Body 의 여백(20px) 안에서 그린다.
//      **자체 padding 을 주지 않는다.** 주는 순간 그 탭만 안쪽으로 밀려 열이 어긋난다
//      (실측 2026-09-14: 보고서 탭만 좌 260 / 나머지 240. 1024·폰에서도 같은 20px).
//   ② ProjectTabFull — 본체를 통째로 얹는 탭(문서·노트·파일). 세로 여백만 상쇄해 탭 막대에
//      붙이고, **좌우는 다른 탭과 같은 자리**에 둔다. 자체 높이를 가져 내부가 스크롤한다.
//
//   탭을 새로 만들면 둘 중 하나를 **반드시** 쓴다. 직접 styled 를 선언하면 갈라진다 —
//   회귀는 `node scripts/e2e/run.js --suite projecttabs` 가 12탭 × 3폭으로 잰다.
// ─────────────────────────────────────────────────────────────
/* ★ 2026-09-15 (Irene: *"모든 프로젝트 탭 콘텐츠 영역이 좌우 하단 이상한 여백이 들어갔는데
   다 풀로 제대로 들어가게 해줘."* · *"문서 상세도 좌우 하단 잘린 것처럼 이상해."*)

   실측 1440×900: 슬롯(PageShell Body) padding 20/20/**88** 이라 콘텐츠가 240~1420 에 갇히고
   얹는탭은 792 에서 끝나 **108px 빈 띠**가 남았다. 하단 88 은 우측 하단 FAB 이 마지막 줄을
   덮지 않게 둔 자리인데(2026-09-07), 자기 상자를 스크롤하는 프로젝트 탭에서는 그냥 죽은 띠다.

   → 탭 콘텐츠는 **슬롯 여백을 상쇄해 풀블리드**로 간다. 숫자는 TabBar 의 음수 마진과
     **같은 값**이어야 한다(20 / 폰 14) — 갈라지면 탭바와 본문이 서로 다른 x 에서 시작한다.
   ※ 하단은 Body 의 padding-bottom(88px)을 상쇄한다. 폰은 safe-area 만큼 더 잡혀 있으므로
     같이 뺀다. 두 곳(PageShell Body · 여기)에 같은 숫자가 있으니 바꿀 땐 둘을 같이 본다. */
export const projectTabBleed = css`
  margin-left: -20px;
  margin-right: -20px;
  margin-bottom: -88px;
  @media (max-width: 640px) {
    margin-left: -14px;
    margin-right: -14px;
    margin-bottom: calc(-88px - var(--pq-safe-bottom, 0px));
  }
`;

export const ProjectTabPane = styled.div`
  ${projectTabBleed}
  /* ★ 상자는 풀블리드(220~1440)이고, **안쪽에서** 숨을 준다.
     얹는탭(문서·파일·노트)은 자기 회색 영역이 화면 끝까지 차고 그 안에서 카드가 20px 떨어져 있다
     (PostsPage ProjBrowse · DocsTab Wrap 이 같은 20). 일반탭만 안쪽 여백이 없으면 카드 테두리가
     창 가장자리에 붙어 **같은 프로젝트 안에서 탭마다 다르게** 보인다 — 그 값을 여기서 맞춘다.
     폰 값은 TabBar·얹는탭과 같은 숫자(14)여야 한다. */
  padding: 0 20px 20px;
  @media (max-width: 640px) { padding: 0 14px 14px; }
`;

export const ProjectTabFull = styled.div<{ $headCollapsed?: boolean }>`
  /* ★ 높이는 **스크롤 상자(PageShell Body)의 콘텐츠 높이 100%** 에서만 센다 — 화면 높이(100vh)에서 고정 숫자를 빼지 않는다.
     · 2026-09-09: 화면 기준 공식이 보이는 영역보다 커서 바깥이 94px 스크롤했고 문서 탭 좌측 패널이 탭 막대 뒤로 끌려갔다(1440×900).
     · 2026-12-23 (Irene: «Q note 하단에 질문하는 란이 데스크탑앱에서 하단에 고정되지 않는데?»): 그때 남긴 100vh - 210px 은
       맨 위 안내 띠(약 90px)가 있을 때만 맞는 값이라, 띠가 없으면 상자가 64px(폰 26px) 짧아 질문 줄이 떠 있었다.
     회귀는 e2e projecttabs 가 «상자 바닥 = 창 바닥» 을 안내 띠 있음/없음 둘 다로 잰다.
     ※ styled 템플릿 안 주석에 백틱을 쓰면 템플릿이 끊긴다 — 오늘 두 번 겪었다. */
  /* 하단 88px 을 상쇄했으므로 그만큼 더 내려간다 — 안 더하면 상쇄만 하고 높이는 그대로라
     아래가 잘린 것처럼 보인다(신고의 "하단 잘린 것처럼"). */
  /* ★ 2026-10-06 (Irene: "프로젝트 > 문서 > 상세에 하단에 왜 회색배경이 있어? 하얀 걸로 나와야 하는 거 아니야?")
     위 공식은 하단 88 만 돌려받고, 탭 막대가 음수 margin 으로 먹은 **위쪽 여백(20)** 은 돌려받지 않았다.
     그래서 상자가 화면 끝보다 20px 짧게 끝나 그 띠에 페이지 배경(회색)이 드러났다
     (실측 1440: 상자 끝 880 / 화면 900 · 폰: 탭 막대가 42 인데 46 을 빼서 18px 모자람). */
  height: calc(100% - ${TABBAR_H} + 88px + 20px);
  @media (max-width: 640px) { height: calc(100% - 42px + 88px + 14px + var(--pq-safe-bottom, 0px)); }
  min-height: 460px;
  /* ★ 2026-09-13 (Irene: *"프로젝트 상세 가로 레이아웃이 탭마다 달라. 맞춰줘야지. …
     헤더랑 다르면 안되는데 탭마다 다르고 헤더랑도 다르고."*)
     실측 1440폭 기준: 12개 탭 중 **문서만** 0~800(풀폭)이고 나머지 11개는 20~780 이었다.
     원인은 여기 있던 음수 좌우 margin — 페이지 좌우 여백을 뚫고 나가던 것.
     기준선은 탭 막대의 **라벨 시작 x(=20)** 였다.
     ★ 2026-09-15 — Irene 이 **풀블리드**로 정했다("좌우도 화면 끝까지"). 그래서 좌우 상쇄가
       돌아왔다. 다만 그때 갈라졌던 이유(얹는탭만 풀폭)는 반복하지 않는다 — 이번에는
       **일반탭도 같은 조각(projectTabBleed)** 을 쓰므로 12탭이 같은 x 에서 시작한다. */
  margin-top: -20px;
  ${projectTabBleed}
  /* ★ 폰 값은 TabBar 의 폰 규칙과 **같은 숫자**여야 한다 (2026-09-14).
     TabBar 는 @media (max-width:640px) 에서 margin:-14px -14px 14px 인데 여기만 16 이라
     얹는탭 3개가 탭 막대보다 **2px 위**에서 시작했다(실측 폰: 시작차 -2 / 일반탭 14).
     두 곳에 같은 숫자를 적는 것 자체가 갈라지는 원인이라, 바꿀 땐 둘을 같이 본다. */
  @media (max-width: 640px) { margin-top: -14px; }

  /* ★ 안쪽이 스크롤한다 (2026-09-14).
     전에는 파일 탭만 높이 계약이 없어 내용이 이 상자를 넘쳐 **바깥(PageShell Body)** 이 스크롤했다
     (실측: 데스크탑 0 / 태블릿 20 / 폰 398 — 문서·노트는 전부 0). 같은 껍데기를 쓰는 탭끼리
     스크롤 주체가 다르면 탭을 옮길 때마다 스크롤바와 위치가 튄다.
     ※ 문서·노트는 본체(PostsPage·QNotePage)가 이미 height:100% 로 자기 Body 를 스크롤하므로
       여기서는 넘칠 것이 없다 — 이 선언은 그 둘에게 무해하고, 파일 탭만 실제로 쓴다.
     ※ --pq-tab-sticky-top 은 주지 않는다. 스크롤포트가 이 상자가 되면 그 시작점이 이미
       탭 막대 아래라 폴백 8px 이 맞다(2026-09-09 문서 탭에서 같은 이유로 정정했다).
       34px 을 주면 sticky 자식이 붙을 때 26px 헛자리가 생긴다. */
  overflow-y: auto;
  /* 문서 편집 중 프로젝트 머리를 접었을 때(ProjectHeadCollapse) — 머리줄(60)이 빠지고 탭 막대 자리에 접힌 줄(36)이 선다.
     위와 같은 공식에서 탭 막대 높이만 접힌 줄 높이로 바꾼다. */
  ${(p) => (p.$headCollapsed ? css`
    height: calc(100% - ${HEAD_COLLAPSED_H} + 88px + 20px);
    /* 폭 조건 규칙은 기본 규칙 뒤로 나가므로 위 폰 높이가 이긴다 — 여기서 다시 준다(폰 6px 모자람 실측). */
    @media (max-width: 640px) { height: calc(100% - ${HEAD_COLLAPSED_H} + 88px + 14px + var(--pq-safe-bottom, 0px)); }
  ` : '')}
`;
// 일정 탭 (2026-10-15) — 높이는 얹는탭 껍데기(ProjectTabFull)를 쓰고 여백은 일반탭(ProjectTabPane)과 같은 숫자를 안쪽에 둔다.
//   일반탭 껍데기에 얹었더니 캘린더 격자 높이(뷰포트 공식)가 슬롯을 넘어 바깥(PageShell Body)이 172~176px 스크롤했다(1440·1024 실측).
//   이 상자는 투명 래퍼라 projecttabs 검사가 일반탭과 같은 x·시작점으로 잰다.
export const ProjectCalendarInner = styled.div`
  box-sizing: border-box; height: 100%; min-height: 0;
  display: flex; flex-direction: column;
  padding: 20px 20px 20px;
  @media (max-width: 640px) { padding: 14px 14px 14px; }
`;
// 노트 탭 — 문서 탭과 **같은 껍데기**(Q Note 본체를 그대로 얹는다).
//   $hidden: 녹음 중에 다른 탭으로 옮겨도 이 트리를 **살려 둔다** — 언마운트되면 LiveSession 이
//   끊겨 녹음이 소리 없이 멈춘다. 자리만 감춘다(display:none).
export const ProjectNotesWrap = styled(ProjectTabFull)<{ $hidden?: boolean }>`
  /* 낮은 창에서도 질문 줄이 창 안에 남게 — 껍데기의 최소 460 을 풀면 가운데 녹취가 대신 줄어든다(560 창에서 46px 잘림 실측) */
  min-height: 0;
  ${(p) => (p.$hidden ? 'display: none;' : '')}
`;

// 폰(≤640)에서는 한 칸 — 두 칸이면 오른쪽 칸(고객사·구분·상태)이 화면 밖으로 잘렸다(2026-10-16 실측 390px).
export const EditGrid = styled.div`display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;@media (max-width:640px){grid-template-columns:minmax(0,1fr);}`;
export const EditField = styled.div`display:flex;flex-direction:column;gap:4px;`;
export const EditLabel = styled.span`font-size:0.6875rem;color:#64748B;font-weight:700;`;
export const EditHint = styled.div`font-size:0.625rem;color:#94A3B8;margin-top:4px;line-height:1.5;`;
export const EditInput = styled.input`height:34px;padding:0 10px;border:1px solid #E2E8F0;border-radius:6px;font-size:0.8125rem;font-family:inherit;&:focus{outline:none;border-color:#14B8A6;}`;
export const EditTextarea = styled.textarea`padding:8px 10px;border:1px solid #E2E8F0;border-radius:6px;font-size:0.8125rem;font-family:inherit;resize:vertical;&:focus{outline:none;border-color:#14B8A6;}`;
export const TypeBtn2 = styled.button<{$active?:boolean}>`flex:1;padding:8px 12px;border:1px solid ${p=>p.$active?'#14B8A6':'#E2E8F0'};background:${p=>p.$active?'#F0FDFA':'#FFF'};color:${p=>p.$active?'#0F766E':'#334155'};border-radius:6px;font-size:0.75rem;font-weight:600;cursor:pointer;&:hover:not(:disabled){border-color:#14B8A6;}&:disabled{cursor:not-allowed;opacity:0.6;}`;
export const EditDateRangeTrigger = styled.button`width:100%;height:34px;padding:0 10px;border:1px solid #E2E8F0;border-radius:6px;font-size:0.8125rem;color:#0F172A;background:#FFF;font-family:inherit;text-align:left;cursor:pointer;&:hover{border-color:#14B8A6;}`;
export const DatePH = styled.span`color:#94A3B8;`;
export const ColorRow = styled.div`display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:flex-start;padding:2px 0;width:100%;`;
export const ColorSwatch = styled.button<{$active?:boolean}>`width:28px;height:28px;border-radius:50%;border:2px solid ${p=>p.$active?'#0F172A':'#E2E8F0'};cursor:pointer;padding:0;transition:transform 0.15s;&:hover{transform:scale(1.1);}`;
export const HexRow = styled.div`display:flex;align-items:center;gap:8px;margin-top:8px;`;
export const HexPreview = styled.div`width:28px;height:28px;border-radius:8px;border:1px solid #E2E8F0;flex-shrink:0;`;
export const HexNativePicker = styled.input`
  width:36px;height:28px;padding:0;border:1px solid #CBD5E1;border-radius:6px;background:transparent;cursor:pointer;
  &::-webkit-color-swatch-wrapper{padding:2px;}
  &::-webkit-color-swatch{border:none;border-radius:4px;}
`;
export const HexInput = styled.input`
  width:110px;height:28px;padding:0 10px;border:1px solid #CBD5E1;border-radius:6px;
  font-size:0.75rem;font-family:'SFMono-Regular',Menlo,Consolas,monospace;color:#0F172A;letter-spacing:0.5px;
  &:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 2px rgba(20,184,166,0.15);}
`;
/* 상세정보·설정 탭의 2열 그리드. ★ 2026-09-15 — 여기도 껍데기를 안 쓰고 있어 좌우 여백이
   다른 탭과 갈라졌다. 그리드 규격은 그대로 두고 **여백 계약만** 일반탭에서 상속한다. */
export const InfoBody = styled(ProjectTabPane)`display:grid;align-items:start;grid-template-columns:repeat(2, minmax(0, 1fr));gap:16px;@media (max-width:900px){grid-template-columns:minmax(0, 1fr);}`; /* 2026-12-14 폰 390 에서 카드가 14px 넘쳤다 — 맨 1fr 은 내용 최소폭까지 늘어난다 */

/* 설정 탭 오른쪽 칸 — 멤버·참여 고객·채팅방이 붙어 쌓인다. 카드 높이는 내용대로(2026-12-15 Irene «카드형은 높이값 유연하게») */
export const SettingsSideCol = styled.div`display:flex;flex-direction:column;gap:16px;min-width:0;`;
export const Card = styled.div`background:#FFF;border:1px solid #E2E8F0;border-radius:10px;padding:16px;min-width:0;`;
export const CardTitle = styled.h3`margin:0 0 12px;font-size:0.875rem;font-weight:700;color:#0F172A;display:flex;align-items:center;gap:8px;small{font-size:0.6875rem;font-weight:600;color:#64748B;}`;

// 상태 변경 이력 타임라인 (기본 히스토리)
export const ProjHistEmpty = styled.div`font-size:0.75rem;color:#94A3B8;`;
export const ProjHistList = styled.div`display:flex;flex-direction:column;gap:12px;`;
export const ProjHistRow = styled.div`position:relative;display:flex;gap:10px;align-items:flex-start;padding-right:36px;@media (max-width:640px){padding-right:44px;}`;   // 오른쪽 위 [설명 남기기] 자리(HistoryNote)
export const ProjHistDot = styled.div`width:8px;height:8px;border-radius:999px;background:#14B8A6;margin-top:5px;flex-shrink:0;`;
export const ProjHistBody = styled.div`flex:1;display:flex;flex-direction:column;gap:2px;min-width:0;`;
export const ProjHistMain = styled.div`display:flex;align-items:center;gap:6px;flex-wrap:wrap;`;
export const ProjHistChip = styled.span<{ $to?: boolean }>`font-size:0.75rem;font-weight:600;padding:2px 8px;border-radius:999px;background:${p => (p.$to ? '#F0FDFA' : '#F1F5F9')};color:${p => (p.$to ? '#0F766E' : '#64748B')};`;
export const ProjHistArrow = styled.span`font-size:0.75rem;color:#94A3B8;`;
export const ProjHistMeta = styled.div`font-size:0.6875rem;color:#94A3B8;`;


export const ConvList = styled.div`display:flex;flex-direction:column;gap:6px;`;
export const ConvRow = styled.div`
  position:relative;display:flex;align-items:center;gap:10px;padding:8px 10px;
  border:1px solid #E2E8F0;border-radius:6px;cursor:pointer;
  &:hover{border-color:#14B8A6;background:#F0FDFA;}
  &:hover .conv-more-btn{opacity:1;}
`;
export const ConvMoreBtn = styled.button.attrs({ className: 'conv-more-btn' })`
  width:24px;height:24px;background:transparent;border:none;border-radius:4px;
  display:inline-flex;align-items:center;justify-content:center;color:#64748B;cursor:pointer;
  opacity:0;transition:opacity 0.15s,background 0.15s;
  &:hover{background:#FFFFFF;color:#0F172A;}
  &:focus-visible{opacity:1;outline:1px solid #14B8A6;}
`;
export const ConvMenu = styled.div`
  /* 자리(fixed·위아래·높이)는 FloatingMenu(공용 placeFloating) 가 준다 — 2026-10-27 드롭다운 잘림 통합 */
  min-width:160px;padding:4px;background:#FFFFFF;
  border:1px solid #E2E8F0;border-radius:8px;
  box-shadow:0 4px 12px rgba(0,0,0,0.06);
`;
export const ConvMenuBtn = styled.button<{$danger?:boolean}>`
  width:100%;padding:8px 10px;text-align:left;font-size:0.75rem;font-weight:500;
  color:${p=>p.$danger?'#DC2626':'#334155'};
  background:transparent;border:none;border-radius:6px;cursor:pointer;
  transition:background 0.15s;
  &:hover{background:${p=>p.$danger?'#FEF2F2':'#F8FAFC'};}
`;
export const ConvChannel = styled.span<{$type:string}>`
  padding:2px 6px;border-radius:4px;font-size:0.625rem;font-weight:700;flex-shrink:0;
  background:${p=>p.$type==='customer'?'#FFF1F2':p.$type==='internal'?'#F0FDFA':'#F1F5F9'};
  color:${p=>p.$type==='customer'?'#9F1239':p.$type==='internal'?'#0F766E':'#475569'};
`;
export const ConvTitle = styled.span`flex:1;font-size:0.8125rem;color:#0F172A;`;


export const ClientList = styled.div`display:flex;flex-direction:column;gap:6px;margin-bottom:12px;`;
export const ClientRow = styled.div`display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:8px 12px;border:1px solid #E2E8F0;border-radius:6px;strong{flex:1;font-size:0.8125rem;color:#0F172A;}span{font-size:0.75rem;color:#64748B;}`;
export const ClientStatusPill = styled.span<{ $joined: boolean }>`
  flex-shrink:0;padding:2px 8px;border-radius:8px;font-size:0.625rem;font-weight:600;white-space:nowrap;
  ${p=>p.$joined?'background:#CCFBF1;color:#0F766E;':'background:#FEF3C7;color:#92400E;'}
`;
export const ClientDelBtn = styled.button`width:24px;height:24px;border:none;background:transparent;color:#94A3B8;cursor:pointer;border-radius:4px;font-size:0.875rem;&:hover{background:#FEE2E2;color:#DC2626;}`;
export const InviteSentAt = styled.span`font-size:0.6875rem!important;color:#94A3B8!important;white-space:nowrap;`;
export const ResendBtn = styled.button`
  height:26px;padding:0 10px;border:1px solid #CBD5E1;background:#fff;color:#0F766E;
  border-radius:6px;font-size:0.75rem;font-weight:600;cursor:pointer;white-space:nowrap;
  &:hover:not(:disabled){background:#F0FDFA;border-color:#14B8A6;}
  &:disabled{opacity:0.5;cursor:not-allowed;}
`;
// ── Close Project modal ──
export const CloseBackdrop = styled.div`position:fixed;inset: var(--pq-popup-top, 0px) 0 0;background:rgba(15,23,42,0.40);z-index: 1000;display:flex;align-items:center;justify-content:center;padding:20px;animation:cpfade 0.15s ease-out;@keyframes cpfade{from{opacity:0;}to{opacity:1;}}`;
export const CloseDialog = styled.div`width:100%;max-width:520px;background:#FFF;border-radius:14px;box-shadow:0 24px 48px rgba(15,23,42,0.20);display:flex;flex-direction:column;max-height:88vh;overflow:hidden;`;
export const CloseHeader = styled.h2`font-size:1rem;font-weight:700;color:#0F172A;margin:0;padding:18px 22px;border-bottom:1px solid #E2E8F0;`;
export const CloseBody = styled.div`padding:18px 22px;font-size:0.8125rem;color:#334155;line-height:1.6;overflow-y:auto;& p{margin:0 0 8px;}& ul{margin:0 0 12px 18px;padding:0;}& li{margin-bottom:2px;}`;
export const ClientsChoiceTitle = styled.div`font-size:0.8125rem;font-weight:700;color:#0F172A;margin:14px 0 4px;`;
export const ClientsChoiceHint = styled.div`font-size:0.6875rem;color:#94A3B8;line-height:1.5;margin-bottom:8px;`;
export const ClientChoiceList = styled.div`display:flex;flex-direction:column;gap:6px;padding:10px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;max-height:200px;overflow-y:auto;`;
export const ClientChoiceRow = styled.label`display:flex;align-items:center;gap:8px;font-size:0.75rem;color:#0F172A;cursor:pointer;& input{accent-color:#14B8A6;}& strong{font-weight:600;}`;
export const ClientChoiceEmail = styled.span`color:#64748B;font-size:0.6875rem;margin-left:auto;`;
export const CloseFooter = styled.div`padding:14px 22px;border-top:1px solid #E2E8F0;display:flex;justify-content:flex-end;gap:8px;background:#FAFBFC;flex-shrink:0;`;
export const CFCancelBtn = styled.button`height:40px;padding:0 16px;background:#FFF;color:#475569;border:1px solid #E2E8F0;border-radius:8px;font-size:0.8125rem;font-weight:600;cursor:pointer;&:hover:not(:disabled){background:#F8FAFC;}&:disabled{opacity:0.5;cursor:not-allowed;}`;
export const CFConfirmBtn = styled.button`height:40px;padding:0 20px;background:#14B8A6;color:#FFF;border:none;border-radius:8px;font-size:0.8125rem;font-weight:700;cursor:pointer;&:hover:not(:disabled){background:#0D9488;}&:disabled{background:#CBD5E1;cursor:not-allowed;}`;

export const LinkClientBar = styled.div`display:flex;gap:10px;align-items:center;padding:10px 12px;background:#F0FDFA;border:1px solid #CCFBF1;border-radius:8px;margin-bottom:8px;`;
export const LinkClientLabel = styled.span`font-size:0.75rem;font-weight:600;color:#0F766E;flex-shrink:0;`;
export const AddClientRow = styled.div`display:flex;justify-content:flex-end;margin-top:4px;`;
// 이름 + 사람 카드(회사·직책·이메일) — 이름을 누르면 고객 패널(Q sale 과 같은 것)
// ★ 2026-12-14 — flex:1(기준 0)이면 오른쪽(발송 시각·초대 중·재발송)이 자리를 다 먹어 폰에서 이름·메일이 한 글자씩 세로로 깨졌다.
//   기준 폭 220px 을 주어 모자라면 오른쪽 묶음(ClientSide)이 다음 줄로 내려가게 한다.
export const ClientMain = styled.div`flex:1 1 220px;min-width:0;display:flex;flex-direction:column;gap:2px;`;
export const ClientSide = styled.div`display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:10px;margin-left:auto;`;
export const ClientNameBtn = styled.button`align-self:flex-start;padding:0;border:none;background:none;font-size:0.8125rem;font-weight:700;color:#0F172A;cursor:pointer;text-align:left;font-family:inherit;&:hover{color:#0F766E;text-decoration:underline;}&:focus-visible{outline:2px solid #14B8A6;outline-offset:2px;border-radius:4px;}`;
export const AddClientBtn = styled.button`min-height:36px;padding:6px 12px;background:#14B8A6;color:#FFF;border:none;border-radius:6px;font-size:0.75rem;font-weight:600;cursor:pointer;&:hover:not(:disabled){background:#0D9488;}&:disabled{background:#CBD5E1;cursor:not-allowed;}`;

export const Dim = styled.div`padding:16px;text-align:center;font-size:0.75rem;color:#94A3B8;`;

// 프로젝트 멤버 카드
export const MemberList = styled.div`display:flex;flex-direction:column;gap:6px;margin-bottom:8px;`;
export const MemberRow = styled.div`display:flex;align-items:center;gap:8px;padding:6px 8px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;`;
export const MemberName = styled.div`flex:1;min-width:0;font-size:0.8125rem;font-weight:600;color:#0F172A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:6px;`;
export const OwnerTag = styled.span`padding:1px 6px;font-size:0.625rem;font-weight:600;background:#F0FDFA;color:#0F766E;border-radius:6px;`;
export const PmTag = styled.span`padding:1px 6px;font-size:0.625rem;font-weight:700;background:#EEF2FF;color:#4338CA;border-radius:6px;letter-spacing:0.2px;`;
export const PmToggle = styled.button<{ $active: boolean }>`
  flex-shrink:0;width:36px;height:24px;padding:0;font-size:0.625rem;font-weight:700;letter-spacing:0.3px;
  border-radius:6px;cursor:pointer;transition:background 0.12s, color 0.12s, border-color 0.12s;
  ${p => p.$active
    ? 'background:#4338CA;color:#fff;border:1px solid #4338CA;'
    : 'background:#fff;color:#94A3B8;border:1px solid #CBD5E1;'}
  &:hover:not(:disabled){ ${p => p.$active ? 'background:#3730A3;' : 'background:#F8FAFC;color:#4338CA;border-color:#4338CA;'} }
  &:disabled{ background:#EEF2FF;color:#4338CA;border:1px solid #C7D2FE;cursor:not-allowed;opacity:0.85; }
`;
export const MemberRemoveBtn = styled.button`width:24px;height:24px;display:flex;align-items:center;justify-content:center;background:transparent;border:none;color:#94A3B8;border-radius:4px;cursor:pointer;font-size:1rem;line-height:1;&:hover{background:#FEE2E2;color:#DC2626;}`;
export const AddMemberBox = styled.div`display:flex;flex-direction:column;gap:6px;padding:8px;background:#FFF;border:1px solid #E2E8F0;border-radius:8px;margin-top:6px;`;
export const MemberCandidateList = styled.div`display:flex;flex-direction:column;gap:2px;max-height:200px;overflow-y:auto;`;
export const MemberCandidateItem = styled.button`display:flex;flex-direction:column;gap:2px;padding:6px 10px;text-align:left;background:transparent;border:none;border-radius:4px;font-size:0.75rem;color:#0F172A;cursor:pointer;&:hover{background:#F0FDFA;color:#0F766E;}`;
export const MemberEmail = styled.span`font-size:0.625rem;color:#94A3B8;`;
export const AddMemberCancelBtn = styled.button`align-self:flex-start;padding:5px 10px;background:transparent;border:1px solid #E2E8F0;border-radius:6px;font-size:0.75rem;color:#64748B;cursor:pointer;&:hover{background:#F8FAFC;color:#0F172A;}`;
export const AddMemberLink = styled.button`margin-top:8px;padding:6px 0;background:transparent;border:none;color:#94A3B8;font-size:0.75rem;font-weight:500;cursor:pointer;text-align:left;font-family:inherit;&:hover{color:#0F766E;}`;
export const IssueList = styled.div`display:flex;flex-direction:column;gap:6px;margin-bottom:10px;`;
export const IssueRow = styled.div`padding:8px 10px;background:#F8FAFC;border-radius:6px;display:flex;flex-direction:column;gap:2px;`;
export const IssueBody = styled.div`font-size:0.75rem;color:#0F172A;line-height:1.5;display:flex;align-items:center;gap:6px;strong{font-size:0.75rem;}`;
export const IssueMeta = styled.div`font-size:0.625rem;color:#94A3B8;`;
/* 상세 탭의 전략 요약 (#148) — 개요와 같은 데이터를 읽기 전용으로 비춘다 */
export const ReadOnlyHint = styled.span`
  margin-left:8px;padding:2px 8px;border-radius:10px;
  font-size:0.6875rem;font-weight:500;color:#94A3B8;background:#F1F5F9;
`;
export const StrategyEditLink = styled.button`
  margin-left:auto;padding:2px 8px;border:none;background:none;cursor:pointer;
  font-size:0.75rem;font-weight:600;font-family:inherit;color:#0D9488;border-radius:6px;
  &:hover{background:#F0FDFA;}
  &:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(20,184,166,0.3);}
`;
export const StrategyBlock = styled.div`& + &{margin-top:16px;}`;
export const StrategyLabel = styled.div`font-size:0.75rem;font-weight:600;color:#64748B;margin-bottom:6px;`;
export const StrategyText = styled.div`font-size:0.8125rem;font-weight:500;color:#334155;line-height:1.6;white-space:pre-wrap;`;

export const AddIssueRow = styled.div`display:flex;gap:6px;align-items:center;`;
/* 이슈·메모 등록 버튼 (#148) — Enter 없이도 등록할 수 있어야 한다 (태블릿·모바일). Primary 토큰. */
export const AddBtn = styled.button`
  flex-shrink:0;height:32px;min-width:56px;padding:0 12px;
  font-size:0.75rem;font-weight:600;font-family:inherit;
  color:#fff;background:#14B8A6;border:1px solid #14B8A6;border-radius:6px;cursor:pointer;
  transition:background 0.15s, border-color 0.15s;
  &:hover:not(:disabled){background:#0D9488;border-color:#0D9488;}
  &:active:not(:disabled){background:#0F766E;border-color:#0F766E;}
  &:focus-visible{outline:none;box-shadow:0 0 0 3px rgba(20,184,166,0.3);}
  &:disabled{background:#E2E8F0;border-color:#E2E8F0;color:#94A3B8;cursor:not-allowed;}
`;
export const IssueInput = styled.input`flex:1;min-width:0;padding:6px 10px;border:1px solid #E2E8F0;border-radius:6px;font-size:0.75rem;font-family:inherit;&:focus{outline:none;border-color:#14B8A6;}`;
export const VisTag = styled.span<{$internal?:boolean}>`padding:1px 6px;border-radius:4px;font-size:0.625rem;font-weight:600;flex-shrink:0;background:${p=>p.$internal?'#F0FDFA':'#F1F5F9'};color:${p=>p.$internal?'#0F766E':'#64748B'};`;
export const Empty = styled.div`padding:60px;text-align:center;color:#94A3B8;`;

export const HeaderActions = styled.div`display: flex; align-items: center; gap: 8px;`;
/** 헤더 버튼 옆 "없음" 배지 — 왜 못 누르는지 한눈에. */
export const BtnNone = styled.span`
  margin-left: 6px; padding: 1px 6px; border-radius: 999px;
  background: #F1F5F9; color: #94A3B8; font-size: 0.625rem; font-weight: 700;
`;
export const HeaderBtn = styled.button`
  height: 32px; padding: 0 12px; border-radius: 8px; cursor: pointer;
  display: inline-flex; align-items: center;
  font-size: 0.75rem; font-weight: 600; color: #0F766E;
  background: #F0FDFA; border: 1px solid #99F6E4;
  &:hover:not(:disabled) { background: #CCFBF1; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
  /* 갈 곳이 없으면 누를 수 없다 — 눌러서 빈 화면을 보고 "없구나" 하게 두지 않는다.
     왜 못 누르는지는 title(툴팁)과 옆의 "없음" 배지가 말한다. */
  &:disabled { cursor: not-allowed; color: #94A3B8; background: #F8FAFC; border-color: #E2E8F0; }
`;

// 운영 #339 — 개요 탭 상단의 프로젝트 설명(읽기 전용). 편집은 설정 탭 한 곳이 단일 원천이다.
//   줄바꿈을 그대로 살린다 — 사용자가 문단으로 쓴 글을 한 덩어리로 뭉치면 못 읽는다.
export const OverviewDesc = styled.div`
  margin: 0 0 12px; padding: 14px 16px;
  background: #fff; border: 1px solid #E2E8F0; border-radius: 12px;
  font-size: 0.8125rem; line-height: 1.7; color: #334155;
  white-space: pre-wrap; word-break: break-word;
`;

/* 프로젝트 상태 변경 사유 — 히스토리·상태 이력에 남는 한 줄 */
export const StatusNoteLabel = styled.label`
  display:block;margin-top:14px;margin-bottom:6px;
  font-size:0.78125rem;font-weight:700;color:#475569;
`;
export const StatusNoteInput = styled.input`
  width:100%;height:2.5rem;padding:0 12px;box-sizing:border-box;
  background:#fff;border:1px solid #CBD5E1;border-radius:8px;
  font-size:0.84375rem;color:#0F172A;
  &:focus{outline:none;border-color:#14B8A6;box-shadow:0 0 0 3px rgba(20,184,166,.15);}
`;
export const StatusNoteHint = styled.div`margin-top:6px;font-size:0.75rem;color:#94A3B8;`;

// 닫기 창 «남은 것» 한 줄 — 안 끝난 업무·미수 청구서(2026-12-07 흐름 잇기)
export const CloseLeft = styled.div`
  display:flex;flex-wrap:wrap;gap:4px 12px;margin-bottom:10px;padding:8px 10px;border-radius:8px;
  background:#FFFBEB;border:1px solid #FDE68A;color:#92400E;font-size:0.8125rem;font-weight:600;
`;

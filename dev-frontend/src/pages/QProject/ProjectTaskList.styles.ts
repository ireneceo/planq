// ProjectTaskList 의 styled 정의 절출 (god-file 래칫 — 컴포넌트 파일 800줄 상한).
// Q Mail(MailPage.styles.ts)과 같은 패턴. 스타일 값은 Q Task 리스트와 동일해야 한다 — 한쪽만 바꾸지 말 것.
import styled, { css } from 'styled-components';

// 오른쪽 44px = «열 설정» 단추 자리(끝 여백 8 + 단추 32 + 틈 4). 머리줄·행이 같이 비운다 — 마지막 칸이 간트면 날짜 눈금이 단추 밑에 깔렸다(2027-01-01).
//   머리 칸만 줄이면 머리·행 간트의 스크롤 폭이 달라져 날짜와 막대가 어긋난다.
export const PT_SETTINGS_RIGHT = 8;
const PT_PAD_LEFT = 12;
const PT_PAD_RIGHT = 44;
export const PT_PAD_X = PT_PAD_LEFT + PT_PAD_RIGHT;
const ROW_PAD = `6px ${PT_PAD_RIGHT}px 6px ${PT_PAD_LEFT}px`;
// 좌우 패딩은 TRow(본문 행)와 같아야 한다 — 2px 만 달라도 라벨이 컬럼과 어긋난다 (#236 후속)
export const ColRow = styled.div`display:flex;align-items:center;gap:6px;padding:${ROW_PAD};border-bottom:1px solid #E2E8F0;background:#F8FAFC;position:sticky;top:0;z-index:1;min-width:520px;@media(max-width:640px){display:none;}`;
// 폭·숨김은 cellStyle()(인라인, projectTaskColumns + useTableColumns)이 머리·행에 같이 준다 — 여기에 폭 prop 을 되살리지 말 것.
export const Col = styled.span<{$center?:boolean}>`
  box-sizing:border-box;min-width:0;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
  font-size:0.6875rem;font-weight:700;color:#94A3B8;cursor:pointer;user-select:none;
  ${p=>p.$center&&'text-align:center;'}
  &:hover{color:#475569;}
`;
export const TRow = styled.div<{$done?:boolean;$delayed?:boolean;$selected?:boolean;$dragging?:boolean}>`
  display:flex;align-items:center;gap:6px;padding:${ROW_PAD};border-bottom:1px solid #F8FAFC;
  /* 폰에서는 최소폭을 풀어 화면 안에 들어오게 한다 — 담당자(900)·진행률(1024)·설명(768) 열이
     이미 숨겨지므로 남는 것은 체크박스·제목뿐이다. 520px 을 고집하면 가로로 삐져나가
     "레이아웃이 나가버린다"(2026-08-25 실측). */
  @media (max-width: 640px){min-width:0;padding:8px 10px;}
  min-width:520px;@media(max-width:640px){min-width:0;}opacity:${p=>p.$dragging?0.4:p.$done?0.45:1};
  ${p=>p.$selected?'background:#FFF1F2;box-shadow:inset 3px 0 0 #F43F5E;':p.$delayed&&!p.$done?'box-shadow:inset 3px 0 0 #DC2626;':''}
  &:hover{background:${p=>p.$selected?'#FFE4E6':p.$delayed&&!p.$done?'#FEF2F2':'#FAFBFC'};}
`;
// 이어지는 업무 딱지가 있는 업무명 칸(폰은 아래 PhoneLine2 가 맡는다) — 칸이 좁으면 딱지를 제목 아래 줄로 내린다.
//   한 줄에 두면 딱지가 상태 글자만 남고 까닭·앞 업무 이름이 1px 로 잘렸다(2026-12-28, 1280·1440). 줄이면 제목이 눌린다(12-22).
//   기준은 화면이 아니라 칸 폭 — 타임라인을 펴거나 열 폭을 끌면 같은 화면에서도 칸이 다르다. 679 = 딱지·칩이 다 붙어도 제목이 읽히는 하한.
const chipsBelowTitle = css`
  @media (min-width: 641px) {
    container: pttitle / inline-size; flex-wrap: wrap; row-gap: 2px;
    ${() => TaskTitle} { flex: 1000 1 0; max-width: max-content; }
    @container pttitle (max-width: 679px) {
      ${() => PhoneBreak} { display: block; order: 1; flex: 0 0 100%; height: 0; }
      ${() => PhoneLine2} > * { order: 2; }
      ${() => PhoneLine2} > [data-testid^="baton-chip-"] { margin-left: 54px; max-width: calc(100% - 54px); }
    }
    @container pttitle (max-width: 330px) {
      ${() => TaskTitle} { min-width: 0; max-width: none; white-space: normal; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; word-break: keep-all; overflow-wrap: anywhere; }
      ${() => Spacer} { display: none; }
    }
  }
`;
export const TCell = styled.div<{$flex?:boolean;$center?:boolean;$chipsBelow?:boolean}>`
  box-sizing:border-box;
  ${p=>p.$flex ? 'display:flex;align-items:center;gap:6px;overflow:hidden;@media (max-width: 640px){flex-wrap:wrap;row-gap:4px;}' : 'overflow:hidden;'}
  ${p=>p.$center&&'display:flex;justify-content:center;align-items:center;'}
  ${p=>p.$chipsBelow&&chipsBelowTitle}
`;
export const Spacer = styled.div`flex:1;min-width:8px;@media (max-width: 640px){display:none;}`;
// 폰(≤640) 행 둘째 줄 — 데스크탑은 display:contents 라 칩 배치가 그대로다. 폰에서는 줄을 끊고(PhoneBreak)
//   상태·마감·사람·지연을 제목 밑(체크박스 폭만큼 들여)으로 모은다. Q task 목록 폰 행과 같은 모양.
export const PhoneBreak = styled.span`display:none;@media (max-width: 640px){display:block;order:1;flex:0 0 100%;height:0;}`;
export const PhoneLine2 = styled.span`display:contents;@media (max-width: 640px){& > *{order:2;}& > :first-child{margin-left:21px;}}`;
export const DragHandle = styled.span`
  display:inline-flex;align-items:center;justify-content:center;width:18px;height:24px;flex-shrink:0;
  color:#CBD5E1;cursor:grab;border-radius:4px;
  &:hover{color:#94A3B8;background:#F1F5F9;}
  &:active{cursor:grabbing;}
`;
export const TaskCheck = styled.input`accent-color:#0D9488;cursor:pointer;width:15px;height:15px;flex-shrink:0;`;
export const InlineAddRow = styled.div`
  display: flex; align-items: center; gap: 8px;
  padding: 6px 12px;
  background: #F0FDFA;
  border-bottom: 1px solid #F8FAFC;
  min-width: 520px;
  @media (max-width: 640px) { min-width: 0; padding: 8px 10px; }
`;
export const InlineSpacer = styled.div`width: 24px; flex-shrink: 0;`;
export const InlineInput = styled.input`
  flex: 1; min-width: 0;
  padding: 4px 8px; height: 26px;
  font-size: 0.8125rem; color: #0F172A;
  background: #FFFFFF; border: 1px solid #14B8A6; border-radius: 6px;
  font-family: inherit;
  &:focus { outline: none; box-shadow: 0 0 0 2px rgba(20,184,166,0.15); }
  &::placeholder { color: #94A3B8; }
`;
// #249 — QTaskPage 와 같은 결함. 같은 셀의 배지들이 flex-shrink:0 이라 좁아지면 업무명만 압사한다.
export const TaskTitle = styled.span<{$done?:boolean}>`font-size:0.875rem;font-weight:500;color:#0F172A;cursor:text;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex:1 1 auto;min-width:96px;@media (max-width: 640px){flex:1 1 0;min-width:0;white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;word-break:keep-all;overflow-wrap:anywhere;}${p=>p.$done&&'text-decoration:line-through;color:#94A3B8;'}&:hover{color:#0F766E;}`;
export const TitleInput = styled.input`flex:1;font-size:0.875rem;font-weight:500;color:#0F172A;border:1px solid #14B8A6;background:#F0FDFA;padding:2px 8px;border-radius:6px;font-family:inherit;height:24px;box-sizing:border-box;&:focus{outline:none;box-shadow:0 0 0 2px rgba(20,184,166,0.15);}`;
export const DelayBadge = styled.span`padding:1px 6px;font-size:0.5625rem;font-weight:700;color:#DC2626;background:#FEF2F2;border:1px solid #FECACA;border-radius:4px;flex-shrink:0;white-space:nowrap;`;
export const DetailBtn = styled.button<{$active?:boolean}>`display:flex;align-items:center;justify-content:center;width:28px;height:28px;background:${p=>p.$active?'#F43F5E':'transparent'};border:1px solid ${p=>p.$active?'#F43F5E':'transparent'};border-radius:6px;color:${p=>p.$active?'#FFF':'#94A3B8'};cursor:pointer;flex-shrink:0;transition:all 0.15s;&:hover{background:${p=>p.$active?'#E11D48':'#F1F5F9'};color:${p=>p.$active?'#FFF':'#0F766E'};border-color:${p=>p.$active?'#E11D48':'#E2E8F0'};}`;
export const NameChip = styled.span<{$type:'from'|'to'|'observer'}>`
  display:inline-flex;align-items:center;padding:1px 8px;font-size:0.625rem;font-weight:700;border-radius:8px;white-space:nowrap;flex-shrink:0;
  ${p=>p.$type==='from'?'background:#FFF1F2;color:#9F1239;'
    :p.$type==='to'?'background:#F0FDFA;color:#0F766E;'
    :'background:#F1F5F9;color:#64748B;'}
`;
// 그룹 이동 (행별 드롭다운)
export const GroupMoveWrap = styled.div`position:relative;flex-shrink:0;`;
export const GroupMoveBtn = styled.button`display:inline-flex;align-items:center;gap:1px;height:24px;padding:0 5px;background:transparent;border:1px solid transparent;border-radius:6px;color:#94A3B8;cursor:pointer;&:hover{background:#F1F5F9;color:#0F766E;border-color:#E2E8F0;}`;
// 그룹 메뉴는 늘 **body 로 포털**한다 — 행의 업무명 셀은 overflow:hidden 이라
//   절대배치 메뉴가 통째로 잘린다(2026-09-10 "눌러도 반응이 없는데" 의 정체).
//   자리(fixed·위아래·높이)는 공용 placeFloating(FloatingMenu·useFloatingPanel) 이 인라인으로 준다.
//   그룹 헤더의 ⋯ 메뉴도 2026-10-27 부터 포털한다 — 맨 아래 그룹에서 목록 끝에 잘렸다.
//   상태·담당자 메뉴(StatusDropdown·AssigneeDropdown)도 FloatingMenu 로 꺼낸다 — 그래서 셋 다 position 을 선언하지 않는다.
export const GroupMenu = styled.div`
  min-width:160px;max-height:240px;overflow-y:auto;background:#FFF;border:1px solid #E2E8F0;
  border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.12);padding:4px;
`;
export const GroupMenuItem = styled.button<{$active?:boolean;$danger?:boolean}>`
  display:flex;align-items:center;gap:8px;width:100%;padding:6px 10px;font-size:0.75rem;text-align:left;border:none;border-radius:6px;cursor:pointer;
  background:${p=>p.$active?'#F0FDFA':'transparent'};
  color:${p=>p.$danger?'#DC2626':p.$active?'#0F766E':'#0F172A'};font-weight:${p=>p.$active?600:500};
  &:hover{background:${p=>p.$danger?'#FEF2F2':'#F0FDFA'};color:${p=>p.$danger?'#DC2626':'#0F766E'};}
`;
export const GroupMenuHint = styled.div`padding:4px 10px 2px;font-size:0.625rem;color:#94A3B8;`;
export const GroupDot = styled.span`width:9px;height:9px;border-radius:50%;flex-shrink:0;`;
// 묶지 않음 보기에서 행의 추진과제 표시(2026-10-27) — Q task 의 프로젝트 태그 자리. 눌러서 그룹을 바꾼다(같은 메뉴).
export const GroupChipBtn = styled.button`display:inline-flex;align-items:center;gap:5px;max-width:140px;padding:3px 8px;line-height:1.4;flex-shrink:1;min-width:0;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;color:#475569;font-family:inherit;font-size:0.6875rem;font-weight:600;cursor:pointer;white-space:nowrap;&:hover{border-color:#99F6E4;color:#0F766E;} > span:last-child{overflow:hidden;text-overflow:ellipsis;} @media(max-width:640px){max-width:96px;}`;
// 그룹 헤더
export const GroupHeader = styled.div<{$over?:boolean}>`
  display:flex;align-items:center;gap:8px;padding:8px 12px;min-width:520px;@media(max-width:640px){min-width:0;}
  background:${p=>p.$over?'#F0FDFA':'#FBFCFE'};border-bottom:1px solid #E2E8F0;border-top:1px solid #F1F5F9;
  ${p=>p.$over&&'box-shadow:inset 0 0 0 2px #99F6E4;'}
`;
export const GroupCollapseBtn = styled.button`display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;background:transparent;border:none;border-radius:4px;color:#64748B;cursor:pointer;flex-shrink:0;&:hover{background:#F1F5F9;color:#0F172A;}`;
export const GroupTitle = styled.span<{$editable?:boolean}>`font-size:0.8125rem;font-weight:700;color:#0F172A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px;${p=>p.$editable&&'cursor:text;&:hover{color:#0F766E;}'}`;
export const GroupTitleInput = styled.input`font-size:0.8125rem;font-weight:700;color:#0F172A;border:1px solid #14B8A6;background:#F0FDFA;padding:2px 8px;border-radius:6px;font-family:inherit;height:26px;box-sizing:border-box;min-width:160px;flex:0 1 240px;&:focus{outline:none;box-shadow:0 0 0 2px rgba(20,184,166,0.15);}&::placeholder{color:#94A3B8;font-weight:500;}`;
export const GroupCount = styled.span`display:inline-flex;align-items:center;justify-content:center;min-width:20px;height:18px;padding:0 6px;background:#E2E8F0;color:#475569;border-radius:999px;font-size:0.625rem;font-weight:700;flex-shrink:0;`;
export const GroupBar = styled.div`flex:0 1 120px;min-width:48px;height:5px;background:#F1F5F9;border-radius:999px;overflow:hidden;margin-left:4px;`;
export const GroupBarFill = styled.div`height:100%;background:linear-gradient(90deg,#99F6E4,#14B8A6);border-radius:999px;`;
export const GroupPct = styled.span`font-size:0.6875rem;font-weight:700;color:#64748B;font-variant-numeric:tabular-nums;flex-shrink:0;min-width:30px;`;
export const GroupActions = styled.div`display:flex;align-items:center;gap:2px;margin-left:auto;flex-shrink:0;`;
export const GroupIconBtn = styled.button`display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;background:transparent;border:1px solid transparent;border-radius:6px;color:#94A3B8;cursor:pointer;&:hover:not(:disabled){background:#F1F5F9;color:#0F766E;border-color:#E2E8F0;}&:disabled{opacity:0.35;cursor:default;}`;
export const GroupBody = styled.div<{$over?:boolean}>`${p=>p.$over&&'background:#F0FDFA;'}`;
export const GroupEmpty = styled.div`padding:10px 16px 10px 40px;font-size:0.75rem;color:#CBD5E1;min-width:520px;@media(max-width:640px){min-width:0;}`;
export const AddGroupBtn = styled.button`display:inline-flex;align-items:center;gap:6px;margin:10px 0 4px 12px;padding:7px 12px;background:transparent;color:#0F766E;border:1px dashed #99F6E4;border-radius:8px;font-size:0.75rem;font-weight:600;cursor:pointer;font-family:inherit;&:hover{background:#F0FDFA;border-color:#14B8A6;}`;
export const AddGroupRow = styled.div`display:flex;align-items:center;gap:8px;padding:8px 12px;min-width:520px;@media(max-width:640px){min-width:0;}background:#F0FDFA;border-top:1px solid #99F6E4;`;
// #120 — 그룹별 업무 추가
export const AddTaskInGroupBtn = styled.button`display:inline-flex;align-items:center;gap:5px;margin:4px 0 4px 40px;padding:5px 10px;background:transparent;color:#94A3B8;border:1px dashed #E2E8F0;border-radius:7px;font-size:0.75rem;font-weight:600;cursor:pointer;font-family:inherit;&:hover{background:#F0FDFA;border-color:#99F6E4;color:#0F766E;}`;
export const AddTaskInGroupRow = styled.div`display:flex;align-items:center;gap:8px;padding:6px 12px 6px 40px;min-width:520px;@media(max-width:640px){min-width:0;}`;
export const AddTaskInGroupInput = styled.input`flex:0 1 360px;font-size:0.8125rem;color:#0F172A;border:1px solid #14B8A6;background:#F0FDFA;padding:5px 10px;border-radius:6px;font-family:inherit;height:30px;box-sizing:border-box;&:focus{outline:none;box-shadow:0 0 0 2px rgba(20,184,166,0.15);}&::placeholder{color:#94A3B8;}`;
export const AddTaskInGroupGo = styled.button`height:30px;padding:0 14px;background:#14B8A6;color:#FFF;border:none;border-radius:6px;font-size:0.75rem;font-weight:700;cursor:pointer;font-family:inherit;&:hover:not(:disabled){background:#0D9488;}&:disabled{opacity:0.5;cursor:not-allowed;}`;
// «열어봄»(docs/TASK_REVIEW_SEEN_DESIGN.md) — 상태 칸이 좁아 알약 아래 작은 글로 둔다
export const SeenUnder = styled.span`display:block;font-size:0.625rem;line-height:1.1;color:#64748B;white-space:nowrap;text-align:center;`;
export const StatusPill = styled.span<{$bg:string;$fg:string;$clickable?:boolean}>`
  padding:2px 8px;background:${p=>p.$bg};color:${p=>p.$fg};font-size:0.625rem;font-weight:600;
  border-radius:8px;white-space:nowrap;${p=>p.$clickable?'cursor:pointer;user-select:none;&:hover{filter:brightness(0.96);}':''}
`;
// 자리(fixed·위아래·높이)는 FloatingMenu(공용 placeFloating) 가 준다 — 2026-10-27 드롭다운 잘림 통합
export const StatusDropdown = styled.div`background:#FFF;border:1px solid #E2E8F0;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.12);padding:4px;min-width:100px;`;
export const StatusOption = styled.button<{$bg:string;$fg:string;$active?:boolean}>`
  display:block;width:100%;padding:5px 10px;font-size:0.6875rem;font-weight:600;text-align:left;border:none;border-radius:6px;cursor:pointer;
  background:${p=>p.$active?p.$bg:'transparent'};color:${p=>p.$fg};&:hover{background:${p=>p.$bg};}
`;
export const SliderWrap = styled.div`display:flex;align-items:center;gap:6px;width:100%;position:relative;`;
export const SliderTrack = styled.div`flex:1;height:6px;background:#F1F5F9;border-radius:3px;overflow:hidden;`;
export const SliderFill = styled.div<{$w:number;$color:string}>`height:100%;width:${p=>p.$w}%;background:${p=>p.$color};border-radius:3px;`;
export const SliderRange = styled.input`position:absolute;left:0;top:-4px;width:calc(100% - 40px);height:18px;opacity:0;cursor:pointer;`;
export const SliderPct = styled.span`font-size:0.75rem;font-weight:700;color:#475569;min-width:32px;text-align:right;`;
export const DateTrigger = styled.button<{$color?:string;$empty?:boolean}>`
  width:100%;padding:4px 6px;font-size:0.75rem;font-weight:600;background:transparent;border:1px solid transparent;border-radius:6px;cursor:pointer;white-space:nowrap;font-family:inherit;text-align:center;
  color:${p=>p.$empty?'#CBD5E1':p.$color==='overdue'?'#DC2626':p.$color==='today'?'#EA580C':'#64748B'};
  ${p=>p.$color==='overdue'&&!p.$empty?'background:#FEF2F2;':p.$color==='today'&&!p.$empty?'background:#FFF7ED;':''}
  &:hover{border-color:#14B8A6;color:#0F766E;}
`;
export const AssigneeLabel = styled.span`display:inline-block;font-size:0.75rem;color:#0F172A;cursor:pointer;padding:2px 6px;border-radius:4px;&:hover{background:#F1F5F9;}`;
// 자리(fixed·위아래·높이)는 FloatingMenu(공용 placeFloating) 가 준다 — 2026-10-27 드롭다운 잘림 통합
export const AssigneeDropdown = styled.div`min-width:140px;max-height:220px;overflow-y:auto;background:#FFF;border:1px solid #E2E8F0;border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,0.12);padding:4px;`;
export const AssigneeOpt = styled.button<{$active?:boolean}>`display:block;width:100%;padding:5px 10px;font-size:0.75rem;text-align:left;border:none;border-radius:6px;cursor:pointer;background:${p=>p.$active?'#F0FDFA':'transparent'};color:${p=>p.$active?'#0F766E':'#0F172A'};font-weight:${p=>p.$active?600:500};&:hover{background:#F0FDFA;color:#0F766E;}`;
export const AssigneeOptInner = styled.span`display:inline-flex;align-items:center;gap:8px;`;
export const EmptyMsg = styled.div`padding:32px;text-align:center;color:#94A3B8;font-size:0.8125rem;`;
export const DescText = styled.span`font-size:0.75rem;color:#64748B;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;`;
export const DescEmpty = styled.span`color:#CBD5E1;`;

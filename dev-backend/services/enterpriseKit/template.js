// 구축형 «회사 전용 설치 소개서»(10쪽) · «파트너 제안서»(+3쪽) 틀 — 원고 정본 docs/ENTERPRISE_SALES_KIT.md B장 (2026-12-26)
//   만들기: node dev-backend/scripts/build-enterprise-kit.js — 공개 주소·서버 시작·예약 작업에 걸려 있지 않다(손으로 만들어 보낼 때만).
//   ★ 파트너 몫(P1~P3)은 partner 일 때만 들어간다 — 고객용 파일에 새지 않는지 build 가 글자로 검사한다.
//   ★ 기간·기능표·지원 문장은 /enterprise(landing.json enterprisePage)와 같은 말이어야 한다 — 하나를 바꾸면 둘 다.
//   ★ 지금 제품에 없는 것(회사 계정 로그인·2단계 인증·앱의 회사 서버 연결·폐쇄망 설치)은 «설치할 때 넣는다» 로만 쓴다.
const { CSS, esc } = require('../brochure/template');

const PAGES = 10; const PARTNER_PAGES = 3;
const EXTRA = `
.g3 { display: grid; grid-template-columns: repeat(3,1fr); gap: 6mm; width: 100%; align-content: start }
.card h2.t { color: #115E59; font-size: 14.5pt; margin-bottom: 3mm } .card p { font-size: 11.5pt; line-height: 1.65; color: #334155 }
.card .step1 { font-size: 10pt; color: #0D9488; font-weight: 700; margin-bottom: 1.5mm }
.top { border-top: 1mm solid #14B8A6 }
table.kt { border-spacing: 0; border: .3mm solid #E2E8F0; border-radius: 3mm; overflow: hidden }
table.kt th { background: #F0FDFA; color: #115E59; padding: 2.6mm 5mm; font-size: 11pt } table.kt th small { font-weight: 400; color: #475569; font-size: 9pt; margin-left: 2mm }
table.kt td { border-top: .3mm solid #E2E8F0; padding: 2.2mm 5mm; font-size: 11pt; line-height: 1.5; color: #334155 } table.kt td:first-child { font-weight: 700; color: #0F172A }
table.kt.lg td { padding: 3mm 5mm; font-size: 11.5pt }
table.kt.sm8 td { padding: 1.5mm 5mm; font-size: 10.5pt }
.kit .step::after { top: 20mm }
b.on { color: #0F766E } span.off { color: #64748B }
ul.pts.k { gap: 3mm } ul.pts.k li { font-size: 11pt; padding-left: 6mm; line-height: 1.55 } ul.pts.k li::before { width: 2.4mm; height: 2.4mm; top: 1.9mm }
.dark { background: #115E59; border-color: #115E59 } .card.dark, .card.dark h2, .card.dark p { color: #fff }
.ck2 { display: flex; gap: 4mm; align-items: center; font-size: 12.5pt; border-bottom: .3mm solid #E2E8F0; padding: 3.2mm 0 } .ck2 i { flex: none; width: 5mm; height: 5mm; border: .5mm solid #0D9488; border-radius: 1mm }
.big { font-size: 24pt; font-weight: 700; color: #0F766E; white-space: nowrap }
.tl { display: flex; justify-content: space-between; gap: 5mm; padding: 2mm 0; border-bottom: .3mm solid #CCFBF1; font-size: 11.5pt } .tl b { color: #0F766E; white-space: nowrap }
`;

function render({ imageSrc, qr, logos, contact, partner, dateText }) {
  const total = PAGES + (partner ? PARTNER_PAGES : 0);
  const b = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const url = 'https://planq.kr/enterprise'; const site = 'planq.kr/enterprise';
  const name = partner ? 'PlanQ 파트너 제안서 · irene&company' : 'PlanQ 회사 전용 설치 소개서 · irene&company';
  const page = (n, tag, title, lead, inner) => `<section class="pg"><div class="tag">${esc(tag)}</div><h1>${esc(title)}</h1><div class="lead">${esc(lead)}</div>${inner}<div class="foot"><img src="${logos.color}" alt="PlanQ"><span>${esc(name)}</span><span class="sp"></span><a href="${url}">${site}</a><b>${n} / ${total}</b></div></section>`;
  const shot = (key, style = '') => `<div class="shot" style="${style}"><img src="${imageSrc(key)}" alt=""></div>`;
  const pts = (a, cls = 'k') => `<ul class="pts ${cls}">${a.map((x) => `<li>${b(x)}</li>`).join('')}</ul>`;
  const card = (t, p, cls = 'top') => `<div class="card ${cls}"><h2 class="t">${esc(t)}</h2><p>${b(p)}</p></div>`;
  const table = (head, rows, w, cls = '') => `<table class="kt ${cls}"><tr>${head.map((h, i) => `<th style="${w[i] ? `width:${w[i]}mm` : ''}">${b(h)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${b(c)}</td>`).join('')}</tr>`).join('')}</table>`;
  const cap = '예시 화면 · 데모 자료';
  const tel = [contact.email, contact.phone && contact.phone.replace(/^\+82-?/, '0')].filter(Boolean);
  if (tel.length !== 2) throw new Error('연락처가 비었다');
  const P = [];

  P.push(`<section class="pg cover"><img class="logo" src="${logos.white}" alt="PlanQ"><div class="tag">${partner ? '파트너 제안서 · 회사 전용 설치' : '회사 전용 설치 소개서'}</div><h1 style="width:112mm;font-size:42pt">우리 회사 서버에 두는 PlanQ</h1>
    <div class="lead">대화, 업무, 문서, 일정, 고객, 청구까지. 귀사만 쓰는 PlanQ를 귀사 서버에 설치해 드립니다.</div>${shot('dashboard')}<div class="asof">${esc(dateText)} · irene&amp;company · <a href="${url}">${site}</a></div><div class="cap">${cap}</div></section>`);

  P.push(page(2, '이런 회사에 맞습니다', '자료를 밖에 둘 수 없거나, 회사 기준에 맞춰야 할 때', '외부 서비스에 자료를 올리기 어려운 회사도 PlanQ를 쓸 수 있습니다.', `<div class="body" style="flex:none"><div class="g3">
    ${card('자료를 회사 안에 두어야 할 때', '보안 규정이나 거래처 조건 때문에 외부 서비스에 자료를 올리기 어렵다면, 자료를 귀사 서버에 저장합니다.')}
    ${card('회사 환경에 맞춰야 할 때', '로그인 방식, 메일 서버, 접속 범위는 회사마다 다릅니다. 설치할 때 귀사 조건에 맞춥니다.')}
    ${card('인터넷이 막힌 곳에서 써야 할 때', '인터넷이 연결되지 않는 사내망에도 설치합니다. 이때 쓸 수 없는 기능은 5쪽에 적었습니다.')}</div></div>
    <div class="body" style="flex:none;margin-top:10mm;gap:6mm"><div class="card soft" style="flex:1"><h2 class="t">인터넷형</h2><p>서버에서 인터넷이 되는 설치입니다. AI 비서와 회의 받아쓰기, 휴대폰 알림까지 씁니다.</p></div><div class="card gray" style="flex:1"><h2 class="t">폐쇄망형</h2><p>인터넷이 안 되는 사내망에 하는 설치입니다. 바깥 서비스가 필요한 기능은 꺼집니다.</p></div></div>
    <div class="band" style="margin-top:8mm">설치 방식은 둘입니다. 제품은 같고, 켜지는 기능이 다릅니다.</div>`));

  P.push(page(3, 'PlanQ로 하는 일', '흩어진 일을 한 곳에서', '메신저, 업무 도구, 문서, 달력, 고객 장부를 따로 쓰지 않습니다.', `<div class="body"><div style="width:102mm">${pts([
    '**대화** — 팀과 고객이 프로젝트별 대화방에서 이야기합니다. 대화에서 나온 요청을 바로 업무로 만듭니다.',
    '**업무** — 담당자, 마감, 확인받을 사람을 정하고 진행 상황을 한 화면에서 봅니다.',
    '**문서와 파일** — 견적서, 계약서, 회의록을 만들고 서명을 받습니다. 파일은 프로젝트별로 모입니다.',
    '**일정** — 회사·프로젝트·개인 일정을 한 달력에서 봅니다.',
    '**고객과 청구** — 상담 기록, 고객 정보, 견적과 청구서를 고객별로 이어서 관리합니다.',
    '**근태와 휴가** — 출퇴근과 휴가 신청·승인을 같은 곳에서 처리합니다.'])}</div>
    <div style="flex:1;position:relative">${shot('talk', 'width:134mm;margin-left:15mm')}${shot('tasks', 'position:absolute;left:0;top:54mm;width:86mm')}<div class="cap" style="position:absolute;right:0;top:90mm">${cap}</div></div></div>`));

  P.push(page(4, '설치할 때 맞추는 것', '귀사 조건에 맞춰 넣습니다', '상담에서 필요한 것을 고르면 범위와 일정에 넣습니다.', `<div class="body" style="flex:none;margin-top:7mm"><div class="g3" style="gap:5mm">
    ${card('회사 계정으로 로그인', '지금 쓰는 회사 계정(마이크로소프트, 구글 등 표준 방식을 지원하는 계정)으로 로그인하도록 연결합니다. 퇴사자는 회사 계정을 끄면 다음 로그인부터 막힙니다.')}
    ${card('2단계 인증', '회사 계정 로그인을 쓰면 귀사 인증 방식을 그대로 따릅니다. 따로 필요하면 설치 범위에 넣습니다.')}
    ${card('회사 메일 서버', '초대와 알림이 귀사 메일 주소로 나가도록 연결합니다. 업무 메일도 귀사 메일 서버에 연결해 PlanQ 안에서 주고받습니다.')}
    ${card('저장소와 백업', '첨부 파일과 백업을 둘 곳을 귀사 기준에 맞춥니다. 복구 절차서를 드리고 복구 연습을 함께 합니다.')}
    ${card('휴대폰과 PC', '기본은 웹 접속입니다(PC, 휴대폰 브라우저). 스토어 앱과 윈도우·맥 앱을 귀사 서버에 연결하는 것은 설치 범위에 넣어 진행합니다.')}
    ${card('회사 이름과 주소', '귀사 로고와 귀사 접속 주소로 엽니다.')}</div></div>
    <div class="card gray" style="margin-top:6mm;padding:4mm 6mm"><p style="font-size:10.5pt">회사 계정 로그인, 2단계 인증, 앱을 귀사 서버에 연결하는 기능은 지금 planq.kr 서비스에는 없고 귀사 설치를 만들 때 넣습니다. 넣기로 한 항목은 견적서에 적습니다.</p></div>`));

  const on = '<b class="on">됩니다</b>'; const off = '<span class="off">꺼집니다</span>'; const inst = '설치할 때 넣습니다';
  const rows5 = [
    ['대화 · 업무 · 프로젝트', on, on], ['문서 · 파일 · 일정', on, on], ['고객 관리 · 견적 · 청구서', on, on], ['근태 · 휴가', on, on],
    ['회사 메일 서버 연결', on, `${on} (사내 메일 서버)`], ['화면 안 알림 (PlanQ를 열어 둔 동안)', on, on],
    ['휴대폰 알림 (앱을 닫아 둔 동안)', on, off], ['회사 밖 메일 주고받기', on, off], ['AI 비서 Cue · 번역 · 요약', on, off],
    ['회의 받아쓰기', on, `${off} (회의 메모와 문서는 됩니다)`], ['구글 캘린더 · 드라이브 연결', inst, off],
    ['회사 계정 로그인 · 2단계 인증', inst, inst], ['스토어 앱 · 윈도우·맥 앱', inst, inst],
    ['업데이트', '월 1회, 약속한 시간에 원격으로', '분기 1회, 파일로 들여와 적용'],
  ];
  P.push(page(5, '되는 것과 꺼지는 것', '인터넷형과 폐쇄망형', '같은 제품입니다. 인터넷이 없으면 바깥 서비스가 필요한 기능만 꺼집니다.', `<div style="margin-top:3.5mm"><table class="kt"><tr><th style="width:96mm">기능</th><th style="width:80mm">인터넷형</th><th>폐쇄망형</th></tr>
    ${rows5.map((r) => `<tr>${r.map((c) => `<td style="padding:.95mm 5mm;font-size:10pt">${c}</td>`).join('')}</tr>`).join('')}</table></div>
    <div class="sm" style="margin-top:3mm">AI 비서와 회의 받아쓰기는 바깥 AI 서비스에 연결해 동작합니다. 폐쇄망형에 AI 모델을 따로 넣어 드리지는 않습니다.<br>꺼진 기능은 화면에서 단추가 보이지 않거나, 왜 쓸 수 없는지 안내가 나옵니다.</div>`));

  P.push(page(6, '보안과 심사 증빙', '귀사 보안 심사에 필요한 자료를 드립니다', '자료는 귀사 서버에 있습니다.', `<div class="body" style="flex:none;gap:5mm">
    <div class="card top" style="flex:1"><h2 class="t">제품에 들어 있는 것</h2>${pts(['모든 접속은 암호화된 연결(HTTPS)로 이루어집니다.', '비밀번호는 원문 없이 저장하고, 메일 비밀번호와 계좌 같은 민감한 값은 암호화해 저장합니다.', '문서·파일·업무마다 공개 범위와 보안 등급을 정합니다. 고객은 자기에게 연결된 것만 봅니다.', '누가 무엇을 바꿨는지 활동 기록에 남고, 관리자가 설정 화면에서 봅니다.', '관리자는 회사 자료를 ZIP 파일 하나로 내려받습니다. 업무·대화·고객·청구 기록은 엑셀에서 열립니다.'])}</div>
    <div class="card top" style="flex:1"><h2 class="t">설치할 때 드리는 증빙</h2>${pts(['시스템 구성도와 자료가 저장되는 위치', '서버 밖으로 나가는 통신 목록(인터넷형)', '암호화하는 항목과 방식', '권한 구조와 활동 기록 항목', '백업·복구 절차서와 복구 연습 기록', 'PlanQ 직원이 귀사 서버에 접속하는 규칙과 접속 기록'])}</div>
    <div class="card gray" style="flex:1"><h2 class="t">분명히 해 둘 것</h2>${pts(['PlanQ는 ISMS 같은 외부 보안 인증을 갖고 있지 않습니다. 인증은 귀사가 받고, 저희는 그 심사에 필요한 증빙을 드립니다.', 'PlanQ 직원은 귀사가 허락한 경우에만, 정해진 사람이 자기 계정으로 접속합니다. 접속하지 않는 방식도 고를 수 있습니다(8쪽).', '활동 기록을 기간으로 내려받는 기능은 설치 범위에 넣어 만듭니다.'], 'k warn')}</div></div>`));

  const st = [['상담', '계약 전', '인원, 지금 환경, 꼭 필요한 조건을 듣습니다.'], ['범위와 견적', '계약 전', '넣을 항목을 정하고 비용과 날짜를 견적서에 적습니다.'], ['구축', '1~6주', '귀사 조건을 넣어 시험 서버에서 끝까지 확인합니다.'], ['설치', '7주', '귀사 서버에 설치하고 귀사 담당자와 함께 확인합니다.'], ['교육과 시작', '8주', '관리자 교육을 하고 사용을 시작합니다.']];
  P.push(page(7, '도입 과정과 기간', '계약 뒤 8주면 사용을 시작합니다', '인터넷이 되는 서버에 기본 구성으로 설치할 때의 기간입니다.', `<div class="body" style="flex:none;margin-top:6mm"><div class="flow" style="grid-template-columns:repeat(5,1fr)">${st.map(([n, w, t], i) => `<div class="step ${i === 4 ? 'last' : ''}" style="min-height:44mm;padding:4.5mm"><span class="n">${i + 1}</span><h2 style="margin-top:0">${n}</h2><div class="m">${w}</div><p style="font-size:10.5pt">${t}</p></div>`).join('')}</div></div>
    <div class="body" style="margin-top:6mm;gap:6mm;flex:none"><div class="card soft" style="flex:1.25;padding:5mm 6mm"><h2 class="t">기간</h2>${[['인터넷형 기본 구성', '계약 뒤 8주 안'], ['회사 계정 로그인 포함', '10주 안'], ['폐쇄망형', '12주 안'], ['스토어 앱 연결', '설치 뒤 이어서']].map(([k, v]) => `<div class="tl"><span>${k}</span><b>${v}</b></div>`).join('')}
    <div class="sm" style="margin-top:3mm">기간은 계약, 사전 질문 답, 서버 접속 준비가 모두 된 날부터 셉니다. 스토어 앱은 개발 약 4주에 애플·구글 심사 기간이 더해지며, 심사 기간은 저희가 정할 수 없습니다. 확정 날짜는 견적서에 적습니다.</div></div>
    <div class="card" style="flex:1;padding:5mm 6mm"><h2 class="t">귀사가 준비할 것</h2>${pts(['서버(가상 서버 가능)와 접속 주소. 사양은 인원에 맞춰 견적서에 적어 드립니다.', '함께 확인할 담당자 한 분', '회사 계정 로그인, 메일 서버 연결에 필요한 설정 값', '서버가 없다면 귀사 명의 클라우드에 마련하는 것을 도와드립니다.'])}</div></div>`));

  P.push(page(8, '지원', '설치한 뒤에도 이어서 돌봅니다', '업데이트와 지원은 연 유지보수에 들어 있습니다.', `<div style="margin-top:3.5mm">${table(['항목', '약속'], [
    ['접수', '24시간 받습니다.'], ['일반 문의', '다음 영업일까지 답합니다.'],
    ['중대 장애', '지원 계약에 24시간 장애 응답을 넣으면, 접수 뒤 **1시간 안에 첫 응답**을 드립니다. 전체가 접속하지 못하거나 자료가 손상될 위험이 있는 경우입니다.'],
    ['정기 업데이트', '인터넷형 월 1회, 폐쇄망형 분기 1회. 날짜는 미리 정합니다.'], ['보안 수정', '실제로 영향이 있는 심각한 보안 문제는 확인한 뒤 10영업일 안에 수정본을 드립니다. 그 밖의 것은 정기 업데이트에 넣습니다.'],
    ['복구 연습 · 교육', '복구 연습은 한 해에 한 번 함께 합니다. 관리자 교육 1회와 안내서를 드리고, 사용자 교육은 따로 정합니다.']], [44, 0], 'sm8')}</div>
    <div class="body" style="margin-top:4mm;gap:6mm;flex:none"><div class="card gray" style="flex:1;padding:4mm 6mm"><h2 class="t">약속의 범위</h2>${pts(['첫 응답은 담당자가 접수를 확인하고 원인 확인을 시작했다고 알리는 것입니다. 복구에 걸리는 시간을 약속하는 것은 아닙니다.', '24시간 장애 응답은 1차 지원 창구(파트너사 또는 계약서에 적은 당번)가 맡고, PlanQ 기술팀이 이어받습니다.', '서버와 네트워크가 귀사 환경에 있어, 가동률을 수치로 보장하지는 않습니다.'], 'k warn')}</div>
    <div class="card soft" style="flex:1;padding:4.5mm 6mm"><h2 class="t">관리 방식은 귀사가 고릅니다</h2>${pts(['**PlanQ가 접속해 관리** — 약속한 시간에 업데이트하고, 문제가 생기면 직접 확인합니다. 가장 빠릅니다.', '**귀사가 직접 운영** — 운영 안내서와 담당자 교육을 드립니다. 문제가 생기면 진단 자료를 받아 확인하므로 시간이 더 걸립니다.'])}</div></div>`));

  P.push(page(9, '비용 구조', '비용은 세 가지로 이루어집니다', '금액은 인원과 범위를 정한 뒤 협의해 견적서로 드립니다.', `<div class="body" style="flex:none;margin-top:7mm"><div class="g3">
    ${[['한 번', '설치비', '귀사 조건을 넣어 구축하고 설치하고 교육하는 비용입니다. 회사 계정 로그인, 폐쇄망, 스토어 앱처럼 넣는 항목에 따라 달라집니다.'], ['해마다', '연 사용권', '쓰는 인원 구간에 따라 정합니다. 한 해 단위로 갱신합니다.'], ['해마다', '연 유지보수', '정기 업데이트, 보안 수정, 지원을 포함합니다. 연 사용권의 일정 비율로 정합니다.']].map(([w, n, t]) => `<div class="card top"><div class="step1">${w}</div><h2 class="t">${n}</h2><p>${t}</p></div>`).join('')}</div></div>
    <div style="margin-top:8mm">${table(['금액이 달라지는 것', '어떻게'], [['인원', '50명 이하, 51~100명, 101~300명, 301명 이상 구간'], ['설치 방식', '폐쇄망형, 귀사 직접 운영은 추가 견적'], ['넣는 항목', '회사 계정 로그인, 스토어 앱, 윈도우·맥 앱 연결 등'], ['지원', '24시간 장애 응답을 넣는지']], [70, 0], 'lg')}</div>
    <div class="sm" style="margin-top:4mm;font-size:11pt">견적서에는 범위, 금액, 날짜를 함께 적습니다.</div>`));

  P.push(page(10, '다음 단계', '귀사 조건부터 들려주세요', '아는 것만 적어 주셔도 됩니다. 범위부터 함께 정리해 드립니다.', `<div class="body" style="gap:10mm;margin-top:7mm;flex:none"><div style="flex:1"><h2 class="t" style="color:#115E59;margin-bottom:2mm">먼저 알려 주실 것</h2>${['쓸 인원', '서버에서 인터넷이 되는지', 'PlanQ가 서버에 접속해 관리해도 되는지', '회사 계정 로그인이 필요한지, 어떤 계정을 쓰는지', '휴대폰 앱이 필요한지', '통과해야 하는 보안 심사가 있는지', '쓰기 시작하려는 때'].map((x) => `<div class="ck2"><i></i><span>${x}</span></div>`).join('')}</div>
    <div class="start" style="width:104mm;padding:8mm"><h2>진행</h2><ol>${['상담 신청 — planq.kr/enterprise', '범위와 견적', '계약', '구축, 설치, 교육'].map((x, i) => `<li><b>${i + 1}</b><span>${x}</span></li>`).join('')}</ol>
    <ul class="facts"><li>먼저 써 보고 싶다면 planq.kr 에서 일반 서비스로 바로 시작할 수 있습니다.</li></ul><div style="height:7mm"></div><div style="display:flex;gap:5mm;align-items:center"><div class="qr"><img src="${qr}" alt="QR"></div><div style="font-size:10.5pt;line-height:1.6"><a href="${url}"><b style="font-size:12.5pt">${site}</b></a><br>${tel.map(esc).join('<br>')}<br>irene&amp;company</div></div></div></div>`));

  if (partner) {
    P.push(page(11, '파트너 제안', '함께하는 방식', '고객 가까이의 일은 파트너가, 제품과 기술은 PlanQ가 맡습니다.', `<div style="margin-top:7mm">${table(['단계', '파트너', 'PlanQ (irene&company)'], [
      ['고객 찾기와 상담', '고객을 만나고 요구 조건을 정리합니다', '소개서, 시연, 기술 질문 답변을 지원합니다'], ['범위와 견적', '고객과 범위를 맞춥니다', '범위별 견적과 날짜를 드립니다'],
      ['구축과 설치', '고객 쪽 준비(서버, 담당자, 설정 값)를 챙깁니다', '구축, 설치, 확인을 합니다'], ['교육', '사용자 교육을 합니다', '관리자 교육과 안내서를 드립니다'],
      ['지원', '1차 지원 — 사용자 문의를 받고, 장애 접수 뒤 첫 응답을 합니다', '2차 지원 — 원인을 찾고 고치고, 업데이트와 보안 수정을 합니다']], [48, 104, 0], 'lg')}</div>
      <div class="band" style="margin-top:8mm;font-size:12pt;line-height:1.6">고객마다 제품을 따로 고치지 않습니다. 모든 고객이 같은 제품을 쓰고, 차이는 설정으로만 둡니다. 그래야 업데이트가 끊기지 않습니다.</div>`));
    P.push(page(12, '파트너 제안', '파트너 몫 (표준안)', '첫 계약에서 함께 조정합니다. 아래는 저희가 드리는 표준안입니다.', `<div class="body" style="flex:none"><div class="g3">${[['설치비 (한 번)', '30%', '요구 조건 정리, 고객 쪽 준비, 사용자 교육을 맡을 때'], ['연 사용권 (해마다)', '20%', '계약이 이어지는 동안'], ['연 유지보수 (해마다)', '40%', '1차 지원을 맡을 때. 맡지 않으면 해당 없음']].map(([n, v, c]) => `<div class="card top"><h2 class="t" style="margin-bottom:1mm">${n}</h2><div class="big">${v}</div><p style="margin-top:3mm">${c}</p></div>`).join('')}</div></div>
      <div class="card gray" style="margin-top:9mm">${pts(['금액은 고객마다 견적으로 정하고, 몫은 고객에게서 받은 금액에 위 비율을 곱합니다.', '24시간 장애 응답을 계약에 넣으면 1차 당번은 파트너가 섭니다. 이 경우의 몫은 따로 정합니다.', '계약은 고객 구매 절차에 맞춰 파트너 또는 irene&company 가 맺습니다. 어느 쪽이든 사용권 조건은 같은 것을 붙입니다.'], 'md')}</div>`));
    P.push(page(13, '파트너 제안', '시작하는 순서', '후보 고객이 있으면 바로 시작합니다.', `<div class="body" style="flex:none;gap:7mm"><div class="card top" style="flex:1"><h2 class="t">순서</h2>${['후보 고객을 알려 주십시오 — 업종, 인원, 꼭 필요한 조건', '함께 상담하고 범위를 정합니다', '견적과 날짜를 드립니다', '계약 뒤 구축을 시작합니다'].map((x, i) => `<div class="ck2"><b style="color:#0D9488">${i + 1}</b><span>${x}</span></div>`).join('')}</div>
      <div class="card gray" style="flex:1"><h2 class="t">서로 지킬 것</h2>${pts(['**PlanQ** — 견적서에 적은 범위와 날짜를 지킵니다. 넣지 못하는 것은 넣는다고 하지 않습니다.', '**파트너** — 이 제안서에 없는 기능, 기간, 지원 조건은 고객에게 약속하기 전에 먼저 확인해 주십시오.', '**함께** — 구축은 한 번에 한 곳씩 진행합니다. 겹치면 순서를 미리 정합니다.'], 'md')}</div></div>
      <div class="band" style="margin-top:9mm;display:flex;justify-content:space-between"><span>${tel.map(esc).join(' &nbsp;·&nbsp; ')}</span><span>irene&amp;company</span></div>`));
  }
  if (P.length !== total) throw new Error('쪽 수가 틀에서 어긋났다');
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${esc(name)}</title><meta name="author" content="irene&amp;company"><style>${CSS}${EXTRA}</style></head><body class="ko kit">${P.join('\n')}</body></html>`;
}
module.exports = { render, PAGES, PARTNER_PAGES };

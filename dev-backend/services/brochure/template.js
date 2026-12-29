// 소개자료 틀 — 가로 A4 12쪽 (docs/BROCHURE_DESIGN.md). 내용은 content.js 가 모은 것만 쓴다.
//   ★ 판 번호를 손으로 올리지 않는다 — 최종 HTML 이 해시에 들어가 모양을 바꾸면 저절로 다시 만들어진다.
//   ★ 글자는 전부 esc() 를 거친다. 없는 문구 키·남은 {{자리표시}} 는 던진다(빈칸이 있는 자료를 내보내지 않는다).
//   ★ 굵기는 400·700 만(서버 글꼴이 두 벌뿐 — 중간 굵기는 번져 보인다). 쪽은 overflow 로 자르지 않는다(넘치면 쪽 수 검사에 걸린다).
const { money } = require('./content');

const PAGES = 12;
const EX_RATE = { ko: 30 * 1000, en: 30 };   // 7쪽 예시 계산의 가정 단가(요금 아님)
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ICONS = [   // 3쪽 흐름 6단계 — 24px 선 그림
  '<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/>',
  '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>',
  '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  '<path d="M6 3h8l4 4v14H6z"/><path d="M9 17c2-4 3 1 6-2M9 10h6"/>',
  '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  '<path d="M4 20V10M10 20V4M16 20v-8M21 20H3"/>',
];

const CSS = `
@page { size: 297mm 210mm; margin: 0 }
* { box-sizing: border-box; margin: 0; padding: 0 }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact }
body { font-family: 'Noto Sans CJK KR','Noto Sans KR',sans-serif; color: #0F172A; font-size: 11pt; line-height: 1.6; word-break: keep-all; overflow-wrap: break-word }
.en { word-break: normal }
a { color: inherit; text-decoration: none }
.pg { position: relative; width: 297mm; min-height: 209.8mm; padding: 15mm 18mm 20mm; break-after: page; display: flex; flex-direction: column }
.pg:last-child { break-after: auto }
.tag { font-size: 9pt; font-weight: 700; color: #0D9488; letter-spacing: .06em; margin-bottom: 3mm }
h1 { font-size: 27pt; line-height: 1.28; font-weight: 700; letter-spacing: -.01em }
.lead { font-size: 13.5pt; color: #475569; margin-top: 3mm; line-height: 1.55 }
.body { flex: 1; margin-top: 9mm; display: flex; gap: 10mm; min-height: 0 }
.foot { position: absolute; left: 18mm; right: 18mm; bottom: 8mm; display: flex; align-items: center; gap: 5mm; font-size: 8pt; color: #64748B; border-top: .3mm solid #E2E8F0; padding-top: 2.5mm }
.foot img { height: 5mm; margin-left: -1mm } .foot .sp { flex: 1 }
ul.pts { list-style: none; display: flex; flex-direction: column; gap: 5.5mm }
ul.pts li { position: relative; padding-left: 7mm; font-size: 13pt; line-height: 1.55 }
.en ul.pts li { font-size: 12.5pt; line-height: 1.5 } .en h1 { font-size: 25pt }
ul.pts.md { gap: 4mm } ul.pts.md li,.en ul.pts.md li { font-size: 12pt }
ul.pts li::before { content: ''; position: absolute; left: 0; top: 2.1mm; width: 3mm; height: 3mm; border-radius: 1mm; background: #14B8A6 }
.shot { border: .3mm solid #CBD5E1; border-radius: 3mm; overflow: hidden; background: #fff; box-shadow: 0 1.5mm 5mm rgba(15,23,42,.13) }
.shot img { display: block; width: 100% }
.cap { font-size: 8pt; color: #64748B; margin-top: 2mm; text-align: right }
.band { background: #115E59; color: #fff; border-radius: 3mm; padding: 5mm 7mm; font-size: 13pt; font-weight: 700 }
.card { border: .3mm solid #E2E8F0; border-radius: 3mm; padding: 6mm; background: #fff }
.soft { background: #F0FDFA; border-color: #99F6E4 }
.gray { background: #F8FAFC }
h2 { font-size: 13pt; line-height: 1.4; font-weight: 700 }
.sm { font-size: 9.5pt; color: #475569; line-height: 1.6 }
/* 1 표지 */
.cover { background: linear-gradient(135deg,#134E4A 0%,#115E59 45%,#0D9488 100%); color: #fff; padding: 18mm 20mm; height: 209.8mm; overflow: hidden }
.cover .logo { height: 15mm; margin-left: -2.5mm; align-self: flex-start }
.cover .tag { color: #99F6E4; font-size: 11pt; margin-top: 30mm }
.cover h1,.en .cover h1 { font-size: 46pt; line-height: 1.18; width: 118mm } .ko .cover h1 { width: 92mm }
.cover .lead { color: #CCFBF1; font-size: 15pt; width: 108mm; margin-top: 7mm }
.cover .asof { position: absolute; left: 20mm; bottom: 16mm; color: #99F6E4; font-size: 10pt }
.cover .shot { position: absolute; left: 150mm; top: 42mm; width: 192mm; border-color: rgba(255,255,255,.25); box-shadow: 0 5mm 16mm rgba(0,0,0,.35) }
.cover .cap { position: absolute; right: 20mm; bottom: 16mm; color: #99F6E4 }
/* 2 */
.tools { display: grid; grid-template-columns: 1fr 1fr; gap: 5mm; width: 118mm; align-content: center }
.tool { border: .4mm dashed #94A3B8; border-radius: 3mm; padding: 9mm 6mm; background: #F8FAFC }
.tool b { display: block; font-size: 9.5pt; color: #64748B; font-weight: 400 } .tool span { font-size: 13pt; font-weight: 700 }
.big3 { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 9mm }
.big3 div { border-left: 1mm solid #14B8A6; padding: 1mm 0 1mm 6mm; font-size: 14.5pt; line-height: 1.55 }
/* 3 */
.flow { display: grid; grid-template-columns: repeat(6,1fr); gap: 5mm; width: 100% }
.step { position: relative; border: .3mm solid #99F6E4; border-radius: 3mm; padding: 6mm 4.5mm; background: #F0FDFA; min-height: 86mm }
.step svg { width: 10mm; height: 10mm; stroke: #0D9488; fill: none; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round }
.step .n { position: absolute; right: 4mm; top: 4mm; font-size: 9pt; font-weight: 700; color: #0D9488 }
.step h2 { margin-top: 5mm; font-size: 14pt } .step .m { font-size: 9pt; color: #0F766E; font-weight: 700; margin: 1mm 0 3mm } .step p { font-size: 11pt; line-height: 1.55; color: #334155 }
.step::after { content: ''; position: absolute; right: -4.1mm; top: 40mm; width: 2.4mm; height: 2.4mm; border-top: .7mm solid #14B8A6; border-right: .7mm solid #14B8A6; transform: rotate(45deg) }
.step.last { background: #115E59; border-color: #115E59 } .step.last h2,.step.last p,.step.last .n,.step.last .m { color: #fff } .step.last svg { stroke: #5EEAD4 } .step.last::after { display: none }
/* 7 */
.formula { display: flex; align-items: center; gap: 4mm; font-weight: 700; font-size: 11.5pt }
.formula span { flex: 1; text-align: center; border: .3mm solid #99F6E4; background: #F0FDFA; border-radius: 3mm; padding: 3mm 2mm } .formula i { font-style: normal; color: #0D9488; font-size: 14pt } .formula span.r { background: #115E59; border-color: #115E59; color: #fff }
/* 7 예시 계산 */
.ex { flex: 1; padding: 7mm 8mm } .ex .row { margin-top: 6mm } .ex .row .t { display: flex; align-items: baseline; gap: 4mm } .ex .row .t b { font-size: 13pt } .ex .row .t span { flex: 1; font-size: 10pt; color: #475569 } .ex .row .t strong { font-size: 20pt; color: #0F766E; white-space: nowrap } .ex .row.lo .t strong { color: #64748B }
.bar { height: 5mm; border-radius: 1.5mm; background: #E2E8F0; margin-top: 2.5mm } .bar i { display: block; height: 100%; border-radius: 1.5mm; background: #14B8A6 } .lo .bar i { background: #94A3B8 }
/* 8 */
.say { background: #115E59; color: #fff; border-radius: 4mm 4mm 4mm 1mm; padding: 4.5mm 6mm; font-size: 12pt; margin: 4.5mm 0 6mm; line-height: 1.5 }
/* 9 */
table { width: 100%; border-collapse: separate; border-spacing: 0 1.6mm } th { text-align: left; font-size: 11pt; padding: 0 5mm 1mm } td { padding: 3.1mm 5mm; font-size: 11.5pt }
td.k { font-weight: 700; width: 48mm } td.o { background: #F1F5F9; color: #475569; border-radius: 2.5mm 0 0 2.5mm; width: 92mm } td.p { background: #CCFBF1; color: #115E59; font-weight: 700; border-radius: 0 2.5mm 2.5mm 0 }
/* 11 */
.cks { display: flex; flex-direction: column; gap: 3.4mm } .ck { display: flex; gap: 4mm } .ck i { flex: none; width: 5mm; height: 5mm; border: .5mm solid #0D9488; border-radius: 1mm; margin-top: .8mm }
.ck b { display: block; font-size: 11pt; line-height: 1.45 } .ck .sm { font-size: 9pt } .ck u { display: block; text-decoration: none; border-bottom: .3mm solid #CBD5E1; height: 4.5mm }
ul.pts.sml { gap: 2mm } ul.pts.sml li,.en ul.pts.sml li { font-size: 9.8pt; padding-left: 5.5mm; line-height: 1.5 } ul.pts.sml li::before { width: 2.2mm; height: 2.2mm; top: 1.8mm } ul.pts.warn li::before { background: #94A3B8 }
.stg { display: flex; gap: 1.5mm } .stg div { flex: 1; background: #F0FDFA; border-radius: 2mm; padding: 2.4mm 3.5mm; font-size: 9pt; line-height: 1.4 } .stg b { display: block; font-size: 9.6pt }
/* 12 */
.pr { font-size: 25pt; font-weight: 700; line-height: 1.2 } .pr small { font-size: 11pt; font-weight: 400; color: #64748B }
ul.pts.big { gap: 2.6mm } ul.pts.big li,.en ul.pts.big li { font-size: 11pt }
.start { width: 92mm; background: #115E59; color: #fff; border-radius: 3mm; padding: 6mm; display: flex; flex-direction: column }
.start ol { list-style: none; margin-top: 3.5mm; display: flex; flex-direction: column; gap: 2.6mm } .start li { display: flex; gap: 3mm; font-size: 11pt; line-height: 1.5 } .start li b { flex: none; width: 5.6mm; height: 5.6mm; border-radius: 50%; background: #5EEAD4; color: #115E59; text-align: center; font-size: 9pt; line-height: 5.6mm }
ul.facts { list-style: none; margin-top: 4mm; padding-top: 4mm; border-top: .3mm solid rgba(255,255,255,.25); display: flex; flex-direction: column; gap: 2mm; font-size: 10pt; line-height: 1.5; color: #CCFBF1 }
.qr { background: #fff; border-radius: 2mm; padding: 2mm; width: 27mm; height: 27mm; flex: none } .qr img { width: 100%; display: block }
.recent { border: .3mm solid #E2E8F0; border-radius: 3mm; padding: 3mm 5mm; font-size: 9pt; display: flex; gap: 6mm; align-items: baseline } .recent b { color: #0D9488; flex: none } .recent span { flex: 1; line-height: 1.45 } .recent em { font-style: normal; color: #64748B }
`;

/** @param ctx content.collect() 결과 @param o.date 기준일 글자 @param o.imageSrc(key) 그림 주소(해시용은 이름만) */
function render(ctx, { date, imageSrc }) {
  const { lang, landing, facts, qr, logos, news, contact } = ctx;
  const get = (k) => k.split('.').reduce((o, p) => (o == null ? undefined : o[p]), landing);
  const fill = (s, where) => s.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, k) => {
    if (k === 'updatedDate') return date;
    if (k === 'exRate') return money(EX_RATE[lang], lang);
    if (facts[k] === undefined) throw new Error(`자리표시 {{${k}}} 값 없음 (${where})`);
    return facts[k];
  });
  const raw = (k) => { const v = get(k); if (typeof v !== 'string' || !v.trim()) throw new Error(`문구 없음: ${lang} ${k}`); return fill(v, k); };
  const L = (k) => esc(raw(k));                       // landing.json 어디든(홈페이지와 같은 문구 재사용)
  const T = (k) => L(`brochure.pages.${k}`);
  const list = (k) => { const a = get(`brochure.pages.${k}`); if (!Array.isArray(a) || !a.length) throw new Error(`목록 없음: ${lang} ${k}`); return a.map((_, i) => `${k}.${i}`); };
  const pts = (k, cls = '') => `<ul class="pts ${cls}">${list(k).map((x) => `<li>${T(x)}</li>`).join('')}</ul>`;
  const shot = (key, style = '') => `<div class="shot" style="${style}"><img src="${imageSrc(key)}" alt=""></div>`;
  const cap = `<div class="cap">${L('brochure.common.shotCaption')}</div>`;
  const site = lang === 'ko' ? 'planq.kr' : 'planq.kr/en'; const url = `https://${site}/`;
  const head = (n) => `<div class="tag">${T(`p${n}.tag`)}</div><h1>${T(`p${n}.title`)}</h1>`;
  const lead = (k) => `<div class="lead">${k}</div>`;
  const page = (n, inner) => `<section class="pg">${inner}<div class="foot"><img src="${logos.color}" alt="PlanQ"><span>${L('brochure.common.footer')}</span><span class="sp"></span><a href="${url}">${site}</a><b>${n} / ${PAGES}</b></div></section>`;

  const P = [];
  P.push(`<section class="pg cover"><img class="logo" src="${logos.white}" alt="PlanQ">${head(1)}${lead(T('p1.lead'))}
    ${shot('dashboard')}<div class="asof">${T('p1.asOf')} · <a href="${url}">${site}</a></div><div class="cap">${L('brochure.common.shotCaption')}</div></section>`);

  const tools = get('problem.items'); if (!Array.isArray(tools) || tools.length !== 4) throw new Error('problem.items 가 4개가 아니다');
  P.push(page(2, `${head(2)}${lead(T('p2.lead'))}<div class="body"><div class="big3">${list('p2.items').map((k) => `<div>${T(k)}</div>`).join('')}</div>
    <div class="tools">${tools.map((x, i) => `<div class="tool"><b>${L(`problem.items.${i}.label`)}</b><span>${L(`problem.items.${i}.tool`)}</span></div>`).join('')}</div></div>
    <div class="band" style="margin-top:7mm">${L('problem.arrow2')}</div>`));

  P.push(page(3, `${head(3)}${lead(T('p3.lead'))}<div class="body" style="flex:none"><div class="flow">${list('p3.steps').map((_, i, a) => `<div class="step ${i === a.length - 1 ? 'last' : ''}"><svg viewBox="0 0 24 24">${ICONS[i]}</svg><span class="n">${i + 1}</span><h2>${T(`p3.steps.${i}.name`)}</h2><div class="m">${T(`p3.steps.${i}.menu`)}</div><p>${T(`p3.steps.${i}.body`)}</p></div>`).join('')}</div></div>
    <div class="band" style="margin-top:8mm;font-size:12pt">${T('p3.hub')}</div>`));

  P.push(page(4, `${head(4)}${lead(T('p4.lead'))}<div class="body"><div style="width:92mm">${pts('p4.items')}</div>
    <div style="flex:1;position:relative">${shot('talk', 'width:143mm;margin-left:16mm')}${shot('tasks', 'position:absolute;left:0;top:57mm;width:90mm')}<div class="cap" style="position:absolute;right:0;top:93mm">${L('brochure.common.shotCaption')}</div></div></div>`));

  P.push(page(5, `${head(5)}${lead(T('p5.lead'))}<div class="body"><div style="width:100mm">${pts('p5.items', 'md')}<div class="card soft" style="margin-top:7mm;padding:4mm 5mm;font-weight:700;color:#115E59;font-size:10.5pt">${T('p5.badge')}</div><div class="sm" style="margin-top:3mm;font-size:8.5pt">${T('p5.note')}</div></div>
    <div style="flex:1;position:relative">${shot('docs', 'width:124mm')}${shot('bills', 'position:absolute;left:27mm;top:45mm;width:124mm')}<div class="cap" style="position:absolute;right:0;top:118mm">${L('brochure.common.shotCaption')}</div></div></div>`));

  P.push(page(6, `${head(6)}${lead(T('p6.lead'))}<div class="body"><div style="width:92mm">${pts('p6.items', 'md')}</div><div style="flex:1">${shot('notes')}${cap}</div></div>`));

  // 설명용 계산 — 우리 요금도 고객 자료도 아니다. 숫자는 여기 상수에서 계산한다(시간당 이익 = (매출 − 시간×단가) ÷ 시간, 화면과 같은 뜻)
  const unit = lang === 'ko' ? 1000 : 1;
  const EX = [{ k: 'a', revenue: 5000 * unit, hours: 40 }, { k: 'b', revenue: 8000 * unit, hours: 160 }].map((x) => ({ ...x, perHour: (x.revenue - x.hours * EX_RATE[lang]) / x.hours }));
  P.push(page(7, `${head(7)}${lead(T('p7.lead'))}<div class="formula" style="margin-top:7mm"><span>${T('p7.formula.0')}</span><i>×</i><span>${T('p7.formula.1')}</span><i>↔</i><span>${T('p7.formula.2')}</span><i>→</i><span class="r">${T('p7.formula.3')}</span></div>
    <div class="body" style="margin-top:9mm"><div style="width:112mm">${pts('p7.items')}</div><div class="card soft ex"><h2 style="color:#115E59">${T('p7.exTitle')}</h2>
    ${EX.map((x) => `<div class="row ${x.perHour < Math.max(...EX.map((y) => y.perHour)) ? 'lo' : ''}"><div class="t"><b>${T(`p7.ex.${x.k}`)}</b><span>${T('p7.exRevenue')} ${esc(money(x.revenue, lang))} · ${esc(x.hours)}${T('p7.exHours')}</span><strong>${esc(money(x.perHour, lang))}${T('p7.exPer')}</strong></div><div class="bar"><i style="width:${Math.round((x.perHour / Math.max(...EX.map((y) => y.perHour))) * 100)}%"></i></div></div>`).join('')}
    <div style="margin-top:7mm;font-weight:700;font-size:12pt;line-height:1.55">${T('p7.exPoint')}</div><div class="sm" style="margin-top:2.5mm;font-size:8.5pt">${T('p7.exNote')}</div></div></div>`));

  P.push(page(8, `${head(8)}${lead(T('p8.lead'))}<div class="body"><div class="card" style="flex:1"><h2>${T('p8.cueTitle')}</h2><div class="say">${T('p8.cueSay')}</div>${pts('p8.cue', 'md')}</div>
    <div style="flex:1;display:flex;flex-direction:column;gap:6mm"><div class="card"><h2>${T('p8.appsTitle')}</h2><div class="say">${T('p8.appsSay')}</div>${pts('p8.apps', 'md')}</div>
    <div class="card soft" style="flex:1"><h2 style="margin-bottom:3mm;color:#115E59">${T('p8.safeTitle')}</h2>${pts('p8.safe', 'md')}</div></div></div>`));

  const rows = Object.keys(get('compare.rows') || {}); if (rows.length < 5) throw new Error('compare.rows 가 모자란다');
  P.push(page(9, `${head(9)}${lead(L('compare.desc'))}<div style="margin-top:7mm"><table><tr><th></th><th style="color:#64748B">${L('compare.headOld')}</th><th style="color:#0D9488">${L('compare.headPlanq')}</th></tr>
    ${rows.map((r) => `<tr><td class="k">${L(`compare.rows.${r}.label`)}</td><td class="o">${L(`compare.rows.${r}.old`)}</td><td class="p">${L(`compare.rows.${r}.planq`)}</td></tr>`).join('')}</table></div>
    <div class="sm" style="margin-top:4mm;font-size:10.5pt">${T('p9.foot')}</div>`));

  P.push(page(10, `${head(10)}<div class="body" style="flex:none;gap:6mm">${['export', 'keep', 'delete'].map((k) => `<div class="card soft" style="flex:1"><h2 style="color:#115E59;margin-bottom:2.5mm">${L(`securityPage.promises.${k}.name`)}</h2><div class="sm" style="color:#334155;font-size:10.5pt">${L(`securityPage.promises.${k}.lead`)}</div></div>`).join('')}</div>
    <div class="body" style="margin-top:7mm;gap:6mm"><div class="card" style="flex:1.35"><h2 style="margin-bottom:4mm">${T('p10.howTitle')}</h2><ul class="pts md"><li>${L('homeSecurity.encrypt')}</li><li>${L('homeSecurity.isolate')}</li><li>${T('p10.access')}</li><li>${L('homeSecurity.export')}</li></ul></div>
    <div class="card gray" style="flex:1"><h2 style="margin-bottom:4mm">${L('securityPage.notYet.name')}</h2><div class="sm" style="font-size:11pt">${L('securityPage.notYet.lead')}</div><div class="sm" style="margin-top:4mm;font-size:11pt">${T('p10.e2e')}</div></div></div>`));

  P.push(page(11, `${head(11)}<div class="body" style="margin-top:6mm;gap:7mm"><div style="flex:1;display:flex;flex-direction:column;gap:4mm"><div class="card soft" style="padding:5mm"><h2 style="margin-bottom:3mm;color:#115E59">${T('p11.fitTitle')}</h2>${pts('p11.fit', 'sml')}</div>
    <div class="card gray" style="padding:5mm;flex:1"><h2 style="margin-bottom:3mm">${T('p11.checkTitle')}</h2>${pts('p11.check', 'sml warn')}</div></div>
    <div class="card" style="flex:1.15;padding:5mm 6mm"><h2 style="margin-bottom:3.5mm">${T('p11.decideTitle')}</h2><div class="cks">${list('p11.decide').map((k) => `<div class="ck"><i></i><div style="flex:1"><b>${T(`${k}.q`)}</b><div class="sm">${T(`${k}.hint`)}</div><u></u></div></div>`).join('')}</div></div></div>
    <div style="margin-top:4mm"><div class="sm" style="font-weight:700;color:#0D9488;margin-bottom:1.5mm">${T('p11.stagesTitle')}</div><div class="stg">${['s1', 's2', 's3', 's4', 's5'].map((s, i) => `<div><b>${i + 1}. ${L(`startPage.stages.${s}.name`)}</b>${L(`startPage.stages.${s}.period`)}</div>`).join('')}</div></div>`));

  const plan = (c, name, style) => `<div class="card" style="flex:1;padding:5mm;${style}"><h2 style="color:#0D9488">${name}</h2><div class="pr">${esc(facts[`${c}.price`])}<small>${T('p12.per')}</small></div><div style="margin-top:3mm">${pts(`p12.${c}`, 'sml big')}</div></div>`;
  const tel = [contact.email, contact.phone].filter(Boolean).map(esc).join('<br>');
  P.push(page(12, `${head(12)}${lead(`<b style="color:#0F766E">${T('p12.lead')}</b>`)}<div class="body" style="margin-top:5mm;gap:7mm;flex:none"><div style="flex:1;display:flex;flex-direction:column;gap:3.5mm"><div style="display:flex;gap:5mm">${plan('basic', 'Basic', 'border:.6mm solid #14B8A6')}${plan('pro', 'Pro', '')}</div>
    <div class="card soft" style="padding:4mm 5mm;font-size:10.5pt;line-height:1.7">${T('p12.solo')}<br>${T('p12.bigger')}</div><div class="sm" style="font-size:8pt;line-height:1.5;color:#64748B">${T('p12.note')} ${L('pricingPage.freeNote')}</div></div>
    <div class="start"><h2>${T('p12.startTitle')}</h2><ol>${list('p12.steps').map((k, i) => `<li><b>${i + 1}</b><span>${T(k)}</span></li>`).join('')}</ol>
    <ul class="facts">${list('p12.facts').map((k) => `<li>${T(k)}</li>`).join('')}</ul><div style="flex:1;min-height:4mm"></div><div style="display:flex;gap:4mm;align-items:center">${qr ? `<div class="qr"><img src="${qr}" alt="QR"></div>` : ''}<div style="font-size:9.5pt;line-height:1.55"><a href="${url}"><b style="font-size:13pt">${site}</b></a><br><a href="https://planq.kr${lang === 'ko' ? '' : '/en'}/start-call/">${esc(raw('finalCta.call').replace(/\s*→\s*$/, ''))}</a>${tel ? `<br>${tel}` : ''}</div></div></div></div>
    ${news.length ? `<div class="recent" style="margin-top:4mm"><b>${T('p12.recentTitle')}</b>${news.map((x) => `<span>${esc(x.title)} <em>${esc(x.date.slice(5).replace('-', '/'))}</em></span>`).join('')}</div>` : ''}`));

  if (P.length !== PAGES) throw new Error('쪽 수가 틀에서 어긋났다');
  const html = `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><title>${L('brochurePage.title')}</title><style>${CSS}</style></head><body class="${lang}">${P.join('\n')}</body></html>`;
  if (html.includes('{{')) throw new Error('채우지 못한 자리표시가 남았다');
  return html;
}
module.exports = { render, PAGES, CSS, esc };   // CSS·esc 는 구축형 소개서(services/enterpriseKit)가 같이 쓴다

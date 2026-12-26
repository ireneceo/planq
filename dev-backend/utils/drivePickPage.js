// Drive «새 창에서 고르기» 를 마친 뒤의 착지 화면 (services/drivePick · routes/cloud_oauth 콜백).
//   ★ 바깥 자원 0 — 이 주소에는 구글 code 가 실려 있다. 스크립트는 같은 출처 popup-done.js 하나(CSP 가 인라인을 막는다).
//   ★ 언어는 기기 언어(Accept-Language) — 앱 밖 브라우저라 PlanQ 설정을 못 읽는다(nativeReturn 과 같은 규칙).
const { escHtml, POPUP_SCRIPT_SRC } = require('./oauthPopupPage');
const { pickLang, sendNativeReturn } = require('./nativeReturn');

const TEXT = {
  ko: {
    picked: ['파일을 골랐습니다', '이 창을 닫고 PlanQ 로 돌아가면 파일이 들어와 있습니다.'],
    canceled: ['고르기를 취소했습니다', '이 창을 닫고 PlanQ 로 돌아가세요.'],
    expired: ['시간이 지났습니다', '이 창을 닫고 PlanQ 에서 «다시 고르기» 를 누르면 바로 다시 열립니다.'],
    nothing_picked: ['고른 파일이 없습니다', 'PlanQ 로 돌아가 다시 고르면 됩니다.'],
    failed: ['파일을 가져오지 못했습니다', 'PlanQ 로 돌아가 다시 시도해 주세요.'],
    code: ['PlanQ 에 이 숫자를 입력해 주세요', '이 창을 닫고 파일을 고르던 PlanQ 화면에 입력하면 파일이 들어옵니다.'],
    codeWarn: '10분 동안 유효합니다. 다른 사람이 보낸 링크로 여기까지 왔다면 숫자를 알려주지 마세요.',
    close: '닫기',
  },
  en: {
    picked: ['Files selected', 'Close this window and go back to PlanQ — your files will be there.'],
    canceled: ['Selection canceled', 'Close this window and go back to PlanQ.'],
    expired: ['This took too long', 'Close this window and choose “Choose again” in PlanQ — it opens right away.'],
    nothing_picked: ['No files selected', 'Go back to PlanQ to choose again.'],
    failed: ["Couldn't get the files", 'Go back to PlanQ and try again.'],
    code: ['Enter this number in PlanQ', 'Close this window and enter it on the PlanQ screen where you were choosing files.'],
    codeWarn: "Valid for 10 minutes. If someone else sent you the link that led here, don't share this number.",
    close: 'Close',
  },
};
const both = (k, i) => ({ ko: TEXT.ko[k][i], en: TEXT.en[k][i] });

function sendDrivePickResult(req, res, id, out) {
  const key = out.result === 'pending_claim' ? 'code'
    : out.result === 'failed' ? (out.reason === 'nothing_picked' ? 'nothing_picked' : 'failed') : out.result;

  // 앱·데스크탑 — planq:// 로 돌아간다. 못 돌아가면 접힌 칸의 6자리.
  if (out.session && out.session.app) {
    return sendNativeReturn(res, { kind: 'drivepick', pick: id, claim: out.claim || '', r: out.result }, {
      title: out.result === 'pending_claim' ? both('picked', 0) : both(key, 0),
      message: out.result === 'pending_claim' ? undefined : both(key, 1),
      pairCode: out.code,
      codeStep: both('code', 1),
    });
  }

  const lang = pickLang(req.get('accept-language'));
  const T = TEXT[lang];
  const [title, text] = T[key];
  const code = out.code ? `<div class="code">${out.code.slice(0, 3)} ${out.code.slice(3)}</div><p class="s">${escHtml(T.codeWarn)}</p>` : '';
  res.set('Content-Type', 'text/html; charset=utf-8');
  res.set('Cache-Control', 'no-store');
  res.set('Referrer-Policy', 'no-referrer');
  // 숫자가 있는 화면은 스스로 닫히지 않는다(스크립트를 싣지 않는다).
  return res.status(200).send(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>PlanQ</title><style>
body{font-family:-apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Segoe UI",sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#F8FAFC;color:#0F172A;padding:24px;box-sizing:border-box;text-align:center}
.box{max-width:360px;width:100%}h1{font-size:18px;margin:0 0 8px}p{font-size:14px;line-height:1.7;color:#475569;margin:0 0 18px}p.s{font-size:12px;color:#64748B}
.code{font-size:32px;font-weight:800;letter-spacing:6px;border:1px solid #CBD5E1;border-radius:12px;background:#fff;padding:14px;margin:0 0 12px}
button{min-height:44px;padding:0 24px;background:#115E59;color:#fff;border:0;border-radius:10px;font-size:15px;font-weight:600}#fallback{display:none}
</style></head><body data-type="drivepick:done" data-ok="${out.result === 'picked' ? '1' : '0'}" data-provider="gdrive">
<div class="box" id="primary"><h1>${escHtml(title)}</h1><p>${escHtml(text)}</p>${code}${out.code ? '' : `<button type="button" id="closeBtn">${T.close}</button>`}</div>
${out.code ? '' : `<div class="box" id="fallback"><h1>${escHtml(title)}</h1><p>${escHtml(text)}</p></div><script src="${POPUP_SCRIPT_SRC}"></script>`}
</body></html>`);
}

module.exports = { sendDrivePickResult };

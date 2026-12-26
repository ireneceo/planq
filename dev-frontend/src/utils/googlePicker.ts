// utils/googlePicker.ts — Google Picker 한 곳.
//
// 왜 Picker 인가
//   우리 Drive 권한은 `drive.file` 이다 — **PlanQ 가 만들었거나 사용자가 PlanQ 로 연 파일만**
//   보인다. 그래서 "내 드라이브에 있는데 목록에 없다" 가 정상이었고, 그게 이 기능의 한계였다.
//   Picker 에서 사용자가 고르는 행위 자체가 "이 앱으로 열었다" 가 되어 그 파일에 접근이 열린다.
//   Drive **전체 권한**(Restricted · 구글 심사)을 받지 않고 목적을 이루는 정식 경로다.
//
// ★ CSP — `https://apis.google.com`(스크립트)와 `https://docs.google.com`(Picker iframe)이
//   열려 있어야 한다. 닫혀 있으면 **에러 하나 없이 조용히 아무 일도 안 일어난다**
//   (2026-09-02 srcdoc 사고와 같은 모양). 두 벌(nginx snippet · middleware/security.js)이
//   같아야 하고, 가드 `--category=csp` 가 그것을 강제한다.
//
// ★ 스크립트는 **한 번만** 로드한다. 여러 첨부 자리에서 동시에 눌러도 로드는 하나다
//   (같은 src 를 두 번 넣으면 gapi 가 다시 초기화되며 앞의 Picker 가 죽는다).

const API_JS = 'https://apis.google.com/js/api.js';

export interface PickedFile {
  id: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number | null;
}

/** 키가 없으면 Picker 를 띄울 수 없다 — 화면이 **이유를 말할 수 있게** 판정을 내보낸다. */
export function pickerConfigured(): boolean {
  return !!(import.meta.env.VITE_GOOGLE_PICKER_API_KEY && import.meta.env.VITE_GOOGLE_APP_ID);
}

let scriptPromise: Promise<void> | null = null;

/**
 * 스크립트가 안 뜬 이유를 **가른다.**
 *   `picker_csp_blocked`    — 우리 서버의 CSP 가 막았다 (nginx 헤더가 낡음). **우리 잘못이다.**
 *   `picker_script_blocked` — 그 밖 (광고 차단 확장·사내 방화벽·네트워크)
 *
 * ★ 이 구분이 없으면 화면이 거짓말을 한다 — 서버 설정이 원인인데 "광고 차단 확장이 원인일 수
 *   있습니다" 라고 안내하면 사용자는 자기 브라우저를 뒤지다 포기한다(2026-09-10 Fable 지적).
 *   브라우저는 CSP 위반을 `securitypolicyviolation` 이벤트로 알려주므로 그것으로 가른다.
 */
function loadApiJs(): Promise<void> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    let cspBlocked = false;
    const onViolation = (e: SecurityPolicyViolationEvent) => {
      if (e.violatedDirective?.startsWith('script-src') && String(e.blockedURI || '').includes('apis.google.com')) {
        cspBlocked = true;
      }
    };
    document.addEventListener('securitypolicyviolation', onViolation);
    // 위반 이벤트는 error 보다 늦게 올 수 있다 — 한 틱 기다렸다가 판정한다.
    const fail = () => {
      setTimeout(() => {
        document.removeEventListener('securitypolicyviolation', onViolation);
        scriptPromise = null;
        reject(new Error(cspBlocked ? 'picker_csp_blocked' : 'picker_script_blocked'));
      }, 0);
    };
    const done = () => { document.removeEventListener('securitypolicyviolation', onViolation); resolve(); };

    const existing = document.querySelector<HTMLScriptElement>(`script[src="${API_JS}"]`);
    if (existing) {
      if ((window as any).gapi) { done(); return; }
      existing.addEventListener('load', done);
      existing.addEventListener('error', fail);
      return;
    }
    const el = document.createElement('script');
    el.src = API_JS;
    el.async = true;
    el.onload = done;
    // CSP 로 막히면 여기로 온다 — 조용히 두지 않고 호출부가 문구를 띄우게 던진다.
    el.onerror = fail;
    document.head.appendChild(el);
  });
  return scriptPromise;
}

let pickerModule: Promise<void> | null = null;

function loadPickerModule(): Promise<void> {
  if (pickerModule) return pickerModule;
  pickerModule = loadApiJs().then(() => new Promise<void>((resolve, reject) => {
    const gapi = (window as any).gapi;
    if (!gapi || !gapi.load) { pickerModule = null; reject(new Error('picker_script_blocked')); return; }
    gapi.load('picker', {
      callback: () => resolve(),
      onerror: () => { pickerModule = null; reject(new Error('picker_module_failed')); },
    });
  }));
  return pickerModule;
}

export interface OpenPickerOptions {
  accessToken: string;
  /** 화면 언어 — Picker UI 도 사용자의 언어로 뜬다. */
  locale?: string;
  /** 여러 개 고르기. 첨부는 여러 개가 자연스럽다. */
  multiple?: boolean;
  /** 우리 쪽 닫기 버튼 글자 */
  closeLabel: string;
}

/**
 * Picker 를 띄우고 사용자가 고른 파일들을 돌려준다. 취소하면 빈 배열.
 *
 * ★ 공유(팀) 드라이브를 **반드시** 켠다 — Irene 요구가 팀 드라이브 중심이고,
 *   끄면 팀 드라이브 파일이 아예 목록에 안 보인다(권한 문제로 오진하기 쉽다.
 *   memory `feedback_shared_drive_needs_supportsalldrives` 와 같은 축).
 */
export async function openGoogleDrivePicker(opts: OpenPickerOptions): Promise<PickedFile[]> {
  await loadPickerModule();
  const google = (window as any).google;
  if (!google || !google.picker) throw new Error('picker_module_failed');

  const P = google.picker;
  return new Promise<PickedFile[]>((resolve) => {
    // ★ 닫는 길은 **우리가** 갖는다 (2026-12-26 Irene «이 화면이 뜨고 닫을 수도 없어») — 구글이 오류 화면을 그리면
    //   그 안에는 닫기가 없고 취소 신호도 안 온다. 버튼 · 창 바깥 누르기 · Esc · 뒤로 넷 다 같은 finish 로 끝낸다.
    let picker: any = null;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'picker-escape';
    btn.dataset.testid = 'drive-picker-close';
    btn.textContent = opts.closeLabel;
    const finish = (files: PickedFile[]) => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('popstate', onLeave);
      document.removeEventListener('click', onOutside, true);
      btn.remove();
      try { picker?.setVisible(false); picker?.dispose?.(); } catch { /* 이미 닫힘 */ }
      document.querySelectorAll('.picker-dialog, .picker-dialog-bg').forEach((el) => el.remove());
      resolve(files);
    };
    const onLeave = () => finish([]);
    // 맨 앞(capture)에서 받아 여기서 끝낸다 — 아래 깔린 모달까지 같은 Esc 로 닫히지 않게.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); e.stopImmediatePropagation(); finish([]);
    };
    const onOutside = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.('.picker-dialog-bg')) { e.stopPropagation(); finish([]); }
    };
    // 버튼은 body 에 붙는다 — 아래 모달의 «바깥 누르면 닫기» 가 이 누름을 받지 않게 막는다.
    ['pointerdown', 'mousedown'].forEach((n) => btn.addEventListener(n, (e) => e.stopPropagation()));
    btn.addEventListener('click', (e) => { e.stopPropagation(); finish([]); });

    // ★ 2026-09-10 (Irene): *"구글드라이브가 팀드라이브에서 가져오기로 되서 **공유드라이브만 열려.
    //   내 드라이브에서는 아무것도 선택 못해?**"*
    //   `setEnableDrives(true)` 를 준 **뷰 하나만** 두면 그 뷰가 공유 드라이브 쪽으로 열려
    //   내 드라이브가 갈 곳이 없다. 뷰는 Picker 왼쪽의 **탭**이므로 셋을 나란히 둔다.
    const myDrive = new P.DocsView(P.ViewId.DOCS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false)
      .setOwnedByMe(false);            // 내 드라이브 = 내 것 + 나에게 공유된 것
    const sharedDrives = new P.DocsView(P.ViewId.DOCS)
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false)
      .setEnableDrives(true);          // 공유(팀) 드라이브
    const recent = new P.DocsView(P.ViewId.RECENTLY_PICKED);

    const builder = new P.PickerBuilder()
      .setAppId(import.meta.env.VITE_GOOGLE_APP_ID)
      .setOAuthToken(opts.accessToken)
      .setDeveloperKey(import.meta.env.VITE_GOOGLE_PICKER_API_KEY)
      .addView(myDrive)
      .addView(sharedDrives)
      .addView(recent)
      .enableFeature(P.Feature.SUPPORT_DRIVES)
      .setCallback((data: any) => {
        if (data[P.Response.ACTION] === P.Action.PICKED) {
          const docs = data[P.Response.DOCUMENTS] || [];
          finish(docs.map((d: any) => ({
            id: d[P.Document.ID],
            name: d[P.Document.NAME],
            mimeType: d[P.Document.MIME_TYPE],
            sizeBytes: d.sizeBytes != null ? Number(d.sizeBytes) : null,
          })));
        } else if (data[P.Response.ACTION] === P.Action.CANCEL) {
          finish([]);
        }
      });

    if (opts.multiple) builder.enableFeature(P.Feature.MULTISELECT_ENABLED);
    if (opts.locale) builder.setLocale(opts.locale.slice(0, 2) === 'en' ? 'en' : 'ko');

    // ★ 쌓임 순서는 index.css 의 `.picker-dialog(-bg)` 규칙이 정한다 — Picker 기본 z(1000·1001)는 앱 모달(1100)보다
    //   낮아 모달 안 첨부에서 뒤에 깔렸다(2026-09-11). 구글이 클래스 이름을 바꾸면 그 규칙도 같이 본다.
    picker = builder.build();
    picker.setVisible(true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('popstate', onLeave);
    document.addEventListener('click', onOutside, true);
    document.body.appendChild(btn);
  });
}

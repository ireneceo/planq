// 첨부 허용 확장자 — **단일 원천**.
//
// 운영 #267 — "모바일에서 파일 첨부하는 거 왜 비디오는 못해? 모든 첨부하는 기능 통일된 상태고
//   모바일에서 비디오도 올라가는 거 맞는지 체크해줘."
//
//   확인해 보니 통일돼 있지 않았다. 같은 목록이 두 라우트에 각각 하드코딩돼 있었고 내용이 달랐다:
//     - routes/message_attachments.js (채팅) : 영상·음성 포함
//     - routes/task_attachments.js   (업무)  : 영상·음성 **없음** → 업무에 동영상을 붙이면
//                                              disallowed_extension 으로 거절
//   사용자에겐 "어떤 화면에서는 되고 어떤 화면에서는 안 되는" 것으로 보인다. 목록을 여기 하나로 모은다.
//   (워크스페이스 파일 업로드 routes/files.js 는 확장자 제한 없이 용량만 본다 — 가장 넓은 문이라
//    여기 목록이 그보다 좁은 것은 의도된 것이다. 첨부는 대화·업무 맥락에 붙는 것이라 범위를 좁게 둔다.)
const ATTACHMENT_EXT = new Set([
  // 이미지
  '.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.heic', '.heif',
  '.bmp', '.tif', '.tiff', '.avif', '.ico', '.jfif',
  // 문서
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx',
  '.hwp', '.hwpx',   // 한글(한컴오피스) — 2026-10-22 신고: 업무 첨부에서 «허용되지 않는 파일 형식» 으로 막혔다
  '.cell', '.show', '.xlsm', '.rtf', '.odt', '.ods', '.odp', '.pages', '.numbers', '.key', '.epub',
  // 웹·글자·데이터 — 2026-12-29 신고(Irene): *"파일첨부에 html이 안되고 있어. 당연한 확장자를 제한하는거 없는지"*
  //   html·svg·xml 은 올려도 planq.kr 화면으로 열리지 않는다: 내려받기는 늘 attachment, 미리보기는 sandbox iframe
  //   (services/fileServing ACTIVE_CONTENT · PreviewArea). 이 목록에 «열면 실행되는» 형식을 더하는 근거로 쓰지 않는다.
  '.html', '.htm', '.css', '.json', '.xml', '.yml', '.yaml', '.log', '.markdown', '.tsv', '.srt', '.vtt', '.sql',
  '.txt', '.md', '.csv',
  // 압축
  '.zip', '.7z', '.rar', '.tar', '.gz', '.tgz', '.egg', '.alz',
  // 디자인·도면·글꼴
  '.psd', '.ai', '.eps', '.indd', '.fig', '.sketch', '.xd', '.dwg', '.dxf', '.ttf', '.otf', '.woff', '.woff2',
  // 메일·일정·연락처
  '.eml', '.msg', '.ics', '.vcf',
  // 구글 문서 바로가기(드라이브 폴더에서 끌어온 .gdoc 등) — 본문이 아니라 수백 바이트짜리 링크다.
  //   2026-10-25 (Irene: *"구글 문서 파일을 업무상세 파일추가에 넣었더니 … 링크로 연결해 줘야 하는데"*) —
  //   올리면 미리보기가 안의 문서 id 로 구글 문서 주소를 만들어 연다(services/googleShortcut).
  '.gdoc', '.gsheet', '.gslides', '.gdraw', '.gform',
  // 영상 — Drive 연동 시 5GB 까지, 자체 스토리지 시 플랜의 파일당 한도까지
  //   (거절되면 형식이 아니라 **용량** 이 이유다 — plan.js 가 숫자를 적어 안내한다)
  '.mp4', '.mov', '.webm', '.avi', '.mkv', '.m4v', '.wmv', '.mpg', '.mpeg', '.3gp',
  // 음성
  '.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.opus', '.wma', '.aif', '.aiff',
]);
// 일부러 뺀 것 — 두 번 누르면 바로 실행되는 형식(.exe .msi .bat .cmd .ps1 .vbs .js .jar .scr .lnk .apk .dmg .sh 등).
//   서버에 악성 파일 검사기가 없다. 꼭 보내야 하면 zip 으로 묶는다.

// Drive 가져오기·AI 앱 올리기(services/driveImport.ALLOWED_EXT)가 쓰는 같은 목록 — 점 없는 표기.
//   구글 바로가기는 뺀다: 그쪽은 링크 파일이 아니라 가리키는 **문서 자체**를 들인다(resolveGoogleShortcut).
const GOOGLE_SHORTCUT_EXT = new Set(['.gdoc', '.gsheet', '.gslides', '.gdraw', '.gform']);
const IMPORT_EXT = new Set([...ATTACHMENT_EXT].filter((e) => !GOOGLE_SHORTCUT_EXT.has(e)).map((e) => e.slice(1)));

// 게스트 링크(로그인 없음)가 채팅으로 보낼 수 있는 형식 — 이미지·PDF 만 (docs/GUEST_UPLOAD_DESIGN.md §2).
//   svg 는 뺀다(스크립트를 품는 형식). 오피스·zip·영상은 계정 초대 고객만 — 서버에 악성 파일 검사기가 없다.
const GUEST_ATTACHMENT_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.pdf']);
for (const e of GUEST_ATTACHMENT_EXT) {
  if (!ATTACHMENT_EXT.has(e)) throw new Error(`GUEST_ATTACHMENT_EXT ${e} 는 ATTACHMENT_EXT 의 부분집합이어야 한다`);
}

module.exports = { ATTACHMENT_EXT, IMPORT_EXT, GUEST_ATTACHMENT_EXT };

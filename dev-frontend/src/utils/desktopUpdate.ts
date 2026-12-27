// 데스크탑 앱 «새 버전» 판정 — 옛 껍데기(1.2.2 이하)는 «받아 뒀음» 을 웹에 알려 주지 못한다.
//   그때는 웹이 공개 목록(/desktop/latest*.yml)의 version 을 껍데기 버전과 견준다.
//   목록이 없는 서버(개발)는 SPA 폴백이 HTML 을 200 으로 준다 → version 줄이 없으면 null.

export interface DesktopRelease { version: string; releasedAt: number }

export function parseLatestYml(text: string): DesktopRelease | null {
  const version = /^version:\s*(\d+\.\d+\.\d+)\s*$/m.exec(text)?.[1];
  const releasedAt = Date.parse(/^releaseDate:\s*['"]?([^'"\n]+)/m.exec(text)?.[1] ?? '');
  return version && Number.isFinite(releasedAt) ? { version, releasedAt } : null;
}

export function isNewerVersion(a: string, b: string): boolean {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  if (pa.length !== 3 || pb.length !== 3 || [...pa, ...pb].some((n) => !Number.isInteger(n))) return false;
  for (let i = 0; i < 3; i += 1) if (pa[i] !== pb[i]) return pa[i] > pb[i];
  return false;
}

// 자동 소개 — 회사가 소개글을 안 썼을 때 «소개» 구역에 나오는 문장 (docs/CLIENT_COMPANY_PAGE_DESIGN.md §3)
//   ★ 회사가 고르거나 적은 사실(업종·서비스 이름)과 이 화면에서 실제로 되는 일만 말한다. 평가·경력·수식어를 짓지 않는다.
//   ★ 서버가 준 응답 값만 읽는다 — 회사가 가린 것은 응답에 없으므로 문장에도 없다. 저장하지 않고 검색용 HTML 에도 싣지 않는다.
import type { TFunction } from 'i18next';
import type { EntryInfo } from './GuestWorkspacePage';

/** 이 본문이 놓인 자리 — home = 로그인 고객 · guest = 창구 링크 · public = 공개 주소 · preview = 설정 미리 보기 */
export type EntrySurface = 'home' | 'guest' | 'public' | 'preview';

/** 업종 이름 — 라벨은 이미 있는 두 목록에서 가져온다 */
export function sectorLabel(sector: EntryInfo['sector'], t: TFunction): string | null {
  if (!sector) return null;
  return t(sector.source === 'category' ? `wspage:category.${sector.code}` : `welcome:industries.${sector.code}`) as string;
}
export const regionLabel = (region: string | null | undefined, t: TFunction): string | null => (
  region ? t(`wspage:region.${region}`) as string : null
);

export function autoIntroLines(entry: EntryInfo | null, surface: EntrySurface, ws: string, t: TFunction): string[] {
  const out: string[] = [];
  const sector = sectorLabel(entry?.sector, t);
  if (sector) out.push(t('guest:auto.sector', { sector, defaultValue: '{{sector}} 분야의 회사입니다.' }) as string);
  const names = (entry?.services || []).map((s) => s.name).filter(Boolean);
  if (names.length > 3) {
    out.push(t('guest:auto.servicesMore', { names: names.slice(0, 3).join(' · '), count: names.length, defaultValue: '{{names}} 등 {{count}}가지 서비스를 제공합니다.' }) as string);
  } else if (names.length) {
    out.push(t('guest:auto.services', { names: names.join(' · '), defaultValue: '{{names}} 서비스를 제공합니다.' }) as string);
  }
  if (surface === 'home') {
    out.push(t('guest:auto.home', { ws, defaultValue: '이곳에서 {{ws}}에 문의하고, 진행 중인 프로젝트와 청구서를 확인할 수 있습니다.' }) as string);
  } else if (entry?.form?.enabled) {
    out.push(t('guest:auto.inquiry', { defaultValue: '이 페이지에서 바로 문의를 남길 수 있습니다.' }) as string);
  }
  if (entry?.booking?.enabled) out.push(t('guest:auto.booking', { defaultValue: '상담 예약도 할 수 있습니다.' }) as string);
  return out;
}

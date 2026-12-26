// 분 → 사람이 읽는 시간 (PDF 보고서용).
//   화면 판 dev-frontend/src/pages/Insights/duration.ts 와 **같은 규칙·같은 문구**(insights.json `duration.*`).
//   서버엔 i18n 이 없어 문구를 여기 둔다 — 둘이 갈리면 scripts/check-first-response.js 가 막는다.
const TEXT = {
  ko: { under1m: '1분 미만', min: '{{n}}분', hour: '{{h}}시간', hourMin: '{{h}}시간 {{m}}분', day: '{{d}}일', dayHour: '{{d}}일 {{h}}시간' },
  en: { under1m: 'under 1 min', min: '{{n}} min', hour: '{{h}} hr', hourMin: '{{h}} hr {{m}} min', day: '{{d}} d', dayHour: '{{d}} d {{h}} hr' },
};

function durationText(min, lang) {
  const t = (key, v = {}) => TEXT[lang === 'en' ? 'en' : 'ko'][key].replace(/\{\{(\w+)\}\}/g, (_, k) => v[k]);
  if (min == null || !Number.isFinite(Number(min))) return '—';
  const n = Number(min);
  if (n < 1) return t('under1m');
  // 총 분(하루 이상이면 총 시간)을 먼저 반올림한 뒤 나눈다 — «1시간 60분»·«1일 24시간» 방지
  const total = Math.round(n);
  if (total < 60) return t('min', { n: total });
  if (total < 60 * 24) {
    const h = Math.floor(total / 60); const m = total % 60;
    return m ? t('hourMin', { h, m }) : t('hour', { h });
  }
  const hours = Math.round(total / 60);
  const d = Math.floor(hours / 24); const h = hours % 24;
  return h ? t('dayHour', { d, h }) : t('day', { d });
}

module.exports = { durationText, TEXT };

// #207 — 메일 알림 범위. 계정마다 고른다.
//
//   회사 공용 메일함(help@…)은 하루 수십 통이 오고 개인 메일은 몇 통뿐이다. 그래서 "무엇을 알릴지"는
//   워크스페이스 하나가 아니라 **계정 속성**이다(email_accounts.notify_scope). 어떤 채널로 받을지
//   (인앱·모바일·이메일)는 알림 설정 화면의 사용자별 매트릭스가 담당 — 두 축이 겹치지 않는다.
//
//   기본값은 '확인 권장 + 답변 필요' (Irene 지정). 저장 버튼 없이 고르면 바로 저장(PlanQ 표준).
//
// #235 — 같은 모양의 계정 설정이 하나 더 생겼다(업무 자동추출 범위). **베끼지 않고**
//   이 껍데기를 필드 무관하게 일반화해 둘이 같이 움직이게 한다
//   (memory: 베낀 컴포넌트는 반드시 갈라진다 — 껍데기를 뽑아라).
import { useCallback, useState, type ReactNode } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';

export type NotifyScope = 'all' | 'recommended' | 'reply_only';

interface ScopeOption { value: string; labelKey: string; descKey: string }

interface Props {
  businessId: number;
  accountId: number;
  initialScope: string;
  /** 저장할 컬럼. 기본은 알림 범위(notify_scope) — 옛 호출부 무변경. */
  field?: 'notify_scope' | 'auto_extract_scope';
  /** 선택지·문구. 안 주면 알림 범위 기본표. */
  options?: ScopeOption[];
  /** 제목·설명 i18n 키 접두. 기본 'notifyScope'. */
  i18nPrefix?: string;
  /** 선택지 아래 한 줄(예: «Cue 가 알아서 하는 일 전체 보기») */
  footer?: ReactNode;
}

// 문구는 전부 i18n(qmail ns) — 이 파일에 사용자 노출 문자열을 두지 않는다.
const OPTIONS: ScopeOption[] = [
  { value: 'reply_only', labelKey: 'notifyScope.replyOnly', descKey: 'notifyScope.replyOnlyDesc' },
  { value: 'recommended', labelKey: 'notifyScope.recommended', descKey: 'notifyScope.recommendedDesc' },
  { value: 'all', labelKey: 'notifyScope.all', descKey: 'notifyScope.allDesc' },
];

export default function MailNotifyScopeSection({
  businessId, accountId, initialScope,
  field = 'notify_scope', options, i18nPrefix = 'notifyScope', footer,
}: Props) {
  const { t } = useTranslation('qmail');
  const opts = options || OPTIONS;
  const [scope, setScope] = useState<string>(initialScope || opts[0].value);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState(false);

  const save = useCallback(async (next: string) => {
    const prev = scope;
    setScope(next);
    try {
      const r = await apiFetch(`/api/businesses/${businessId}/email-accounts/${accountId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: next }),
      });
      // apiFetch 는 실패해도 throw 하지 않는다 — res.ok 를 봐야 저장 실패가 침묵하지 않는다
      if (!r.ok) throw new Error('save_failed');
      setErr(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      setScope(prev);                 // 실패하면 화면도 되돌린다 (저장된 척 금지)
      setErr(true);
      setTimeout(() => setErr(false), 4000);
    }
  }, [businessId, accountId, scope, field]);

  return (
    <Wrap>
      <Head>
        <Title>{t(`${i18nPrefix}.title`) as string}</Title>
        {saved && <Badge $ok>{t(`${i18nPrefix}.saved`) as string}</Badge>}
        {err && <Badge>{t(`${i18nPrefix}.failed`) as string}</Badge>}
      </Head>
      <Desc>{t(`${i18nPrefix}.desc`) as string}</Desc>
      <Options role="radiogroup" aria-label={t(`${i18nPrefix}.title`) as string}>
        {opts.map((o) => (
          <Option
            key={o.value}
            type="button"
            role="radio"
            aria-checked={scope === o.value}
            $active={scope === o.value}
            data-testid={`mail-${field}-${o.value}`}
            onClick={() => { if (scope !== o.value) save(o.value); }}
          >
            <Dot $active={scope === o.value} aria-hidden="true" />
            <OptText>
              <OptLabel>{t(o.labelKey) as string}</OptLabel>
              <OptDesc>{t(o.descKey) as string}</OptDesc>
            </OptText>
          </Option>
        ))}
      </Options>
      {footer}
    </Wrap>
  );
}

const Wrap = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  margin-top: 14px; padding-top: 14px; border-top: 1px solid #F1F5F9;
`;
const Head = styled.div`display: flex; align-items: center; gap: 8px;`;
const Title = styled.div`font-size: 0.8125rem; font-weight: 700; color: #0F172A;`;
const Badge = styled.span<{ $ok?: boolean }>`
  font-size: 0.6875rem; font-weight: 700; padding: 1px 8px; border-radius: 999px;
  color: ${(p) => (p.$ok ? '#0F766E' : '#B45309')};
  background: ${(p) => (p.$ok ? '#F0FDFA' : '#FEF3C7')};
`;
const Desc = styled.p`margin: 0; font-size: 0.75rem; color: #94A3B8; line-height: 1.6;`;
const Options = styled.div`
  display: flex; flex-direction: column; gap: 8px;
  @media (min-width: 769px) { flex-direction: row; }
`;
const Option = styled.button<{ $active: boolean }>`
  flex: 1; min-width: 0;
  display: flex; align-items: flex-start; gap: 8px;
  padding: 12px; border-radius: 10px; cursor: pointer; text-align: left;
  background: ${(p) => (p.$active ? '#F0FDFA' : '#FFFFFF')};
  border: 1px solid ${(p) => (p.$active ? '#14B8A6' : '#E2E8F0')};
  transition: background 0.15s, border-color 0.15s;
  &:hover { border-color: ${(p) => (p.$active ? '#0D9488' : '#CBD5E1')}; }
  &:focus-visible { outline: 2px solid rgba(20,184,166,0.4); outline-offset: 2px; }
`;
const Dot = styled.span<{ $active: boolean }>`
  flex-shrink: 0; margin-top: 2px;
  width: 14px; height: 14px; border-radius: 50%;
  border: 2px solid ${(p) => (p.$active ? '#14B8A6' : '#CBD5E1')};
  background: ${(p) => (p.$active ? '#14B8A6' : 'transparent')};
  box-shadow: ${(p) => (p.$active ? 'inset 0 0 0 2px #FFFFFF' : 'none')};
`;
const OptText = styled.span`display: flex; flex-direction: column; gap: 2px; min-width: 0;`;
const OptLabel = styled.span`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const OptDesc = styled.span`font-size: 0.6875rem; color: #64748B; line-height: 1.5;`;

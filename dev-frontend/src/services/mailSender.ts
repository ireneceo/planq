// 고객에게 나가는 PlanQ 발송 메일(서명 요청·청구서·공유)의 «누구 이름으로 · 답장은 어디로» — 한 벌 (2026-12-28)
//   Irene: "워크스페이스 설정메일 쓰는 거야? 메일서버 연결을 안했을 때 어떻게 되는지 혼란없이"
//   값은 서버가 푼 것(services/workspaceSender.mailSettingsView)을 그대로 읽는다 — 이름 대체 순서를 화면이 다시 계산하지 않는다.
import type { TFunction } from 'i18next';
import { apiFetch } from '../contexts/AuthContext';

export interface MailSender { from_name: string | null; from_email: string; reply_to: string | null; sending_off: boolean }
/** 실제로 나간 결과 — 서버 services/signatureMailResult.mailSummary */
export interface MailResult { sent: number; failed: string[]; disabled: boolean }

export async function fetchMailSender(businessId: number): Promise<MailSender | null> {
  const r = await apiFetch(`/api/businesses/${businessId}/mail`);
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  return j?.success ? (j.data?.sender ?? null) : null;
}

/** 확인창(글자만 받는 ConfirmDialog)에 붙이는 두 줄. 못 읽었으면 빈 문자열. */
export function mailSenderText(t: TFunction, s: MailSender | null): string {
  if (!s) return '';
  return [
    t('mailSender.dialogFrom', { ns: 'common', name: s.from_name || 'PlanQ', defaultValue: '보내는 이름: {{name}}' }),
    s.reply_to
      ? t('mailSender.dialogReply', { ns: 'common', email: s.reply_to, defaultValue: '답장 받는 곳: {{email}}' })
      : t('mailSender.dialogNoReply', { ns: 'common', defaultValue: '답장 받는 곳: 없음 — 고객이 답장해도 우리 회사로 오지 않아요(설정 > 자동 발송 메일)' }),
  ].join('\n');
}

/** 다 나갔으면 null. 못 나간 주소가 있거나 이 서버가 발송을 끈 상태면 그 사실을 말한다. */
export function mailProblemText(t: TFunction, m?: MailResult | null): string | null {
  if (!m) return null;
  if (m.failed.length) {
    return t('mailSender.failedTo', { ns: 'common', list: m.failed.join(', '), defaultValue: '메일을 보내지 못했어요: {{list}} — 주소를 확인하고 다시 보내 주세요.' }) as string;
  }
  if (m.disabled) return t('mailSender.off', { ns: 'common', defaultValue: '이 서버는 메일 발송이 꺼져 있어 실제로는 나가지 않았어요.' }) as string;
  return null;
}

/**
 * Cue 조각 공용 — 번역 묶음 지연 받기 · 상태·이유·오류 문구 · 시각.
 * ★ 'cueagent' 는 ALL_NS 에 없다(4단계 B9). 이 모듈이 실릴 때(= Cue 조각 청크가 열릴 때)만 받는다.
 */
import i18n from 'i18next';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { CueApiError, type CueJobStatus } from '../../services/cueAgent';

void i18n.loadNamespaces('cueagent');

export function useCueT(): { t: TFunction; ready: boolean } {
  const { t, ready } = useTranslation('cueagent');
  return { t, ready };
}

const KNOWN: CueJobStatus[] = ['queued', 'waiting_device', 'claimed', 'running', 'waiting_user', 'waiting_approval', 'review', 'declined', 'failed', 'done', 'stopped'];

/** 상태 문구 — 트리거 (a)(chat) 의 대기·PC 기다림은 «말하면 시작» 한 줄(B7). 모르는 값은 그대로 보인다(status-values 규약). */
export function statusText(t: TFunction, status: string, triggerType?: string | null, stopReason?: string | null): string {
  if ((status === 'queued' || status === 'waiting_device') && (triggerType || 'chat') === 'chat') return t('room.waitTrigger');
  if (status === 'stopped' && stopReason) return `${t('status.stopped')} · ${stopText(t, stopReason)}`;
  if (!KNOWN.includes(status as CueJobStatus)) return t('status.unknown', { status });
  return t(`status.${status}`);
}

export function stopText(t: TFunction, reason: string): string {
  return t(`stop.${reason}`, { defaultValue: t('stop.other') });
}

export function errorText(t: TFunction, e: unknown): string {
  const code = e instanceof CueApiError ? e.code : '';
  return code ? t(`error.${code}`, { defaultValue: t('error.generic') }) : t('error.generic');
}

export function ago(t: TFunction, iso: string | null | undefined): string {
  if (!iso) return '';
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return t('time.now');
  if (s < 3600) return t('time.min', { n: Math.floor(s / 60) });
  if (s < 86400) return t('time.hour', { n: Math.floor(s / 3600) });
  return t('time.day', { n: Math.floor(s / 86400) });
}

export const CUE_ROOM_PATH = '/talk?cue=1';
export const cueRoomJobPath = (jobId: number) => `/talk?cue=1&job=${jobId}`;
export const ACTIVE_STATUSES = ['queued', 'waiting_device', 'claimed', 'running', 'waiting_user', 'waiting_approval', 'review'];

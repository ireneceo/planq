// 영상 공방 — 제작 일정(작업자가 계획표 맨 위를 꺼내는 때). 서버 PUT /api/admin/videos/settings.
// autosave-exempt: 켜기·창·하루 편수가 서로 맞물려 한 번에 확인하고 저장한다(한 칸씩 저장하면 중간 상태로 작업자가 꺼내 간다)
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import CreateDrawer from '../../../components/Common/CreateDrawer';
import { VIDEO_API, videoCall, jsonInit, type VideoSchedule } from './videoApi';
import { Form, Field, Label, Input, Hint, Err, CheckRow, Inline } from './videoForm';

interface Props { open: boolean; schedule: VideoSchedule | null; onClose: () => void; onSaved: () => void }
const DAYS = [1, 2, 3, 4, 5, 6, 7];

export default function VideoScheduleDrawer({ open, schedule, onClose, onSaved }: Props) {
  const { t } = useTranslation('admin');
  const [enabled, setEnabled] = useState(false);
  const [perDay, setPerDay] = useState('1');
  const [from, setFrom] = useState('01:00');
  const [to, setTo] = useState('06:00');
  const [weekdays, setWeekdays] = useState<number[]>(DAYS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setEnabled(schedule ? !!schedule.enabled : true); setPerDay(String(schedule?.per_day || 48));
    setFrom(schedule?.window?.from || '00:00'); setTo(schedule?.window?.to || '23:59');
    setWeekdays(schedule?.weekdays?.length ? schedule.weekdays : DAYS); setError(null);
  }, [open, schedule]);

  const submit = async () => {
    if (submitting || !weekdays.length) return;
    setSubmitting(true); setError(null);
    try {
      await videoCall(`${VIDEO_API}/settings`, jsonInit('PUT', {
        enabled, per_day: Number(perDay) || 1, window: { from, to }, weekdays, publish_spread: schedule?.publish_spread || 'all',
      }));
      onSaved();
    } catch (e) {
      const code = (e as Error).message;
      setError(t(`video.err.${code}`, { defaultValue: t('video.err.generic', { code }) }) as string);
    } finally { setSubmitting(false); }
  };

  return (
    <CreateDrawer open={open} onClose={onClose} title={t('video.schedule.title')} onSubmit={() => { void submit(); }}
      submitting={submitting} submitDisabled={!weekdays.length} submitTestId="video-schedule-save">
      <Form>
        <Field>
          <CheckRow><input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} data-testid="video-schedule-enabled" />{t('video.schedule.enabled')}</CheckRow>
          <Hint>{t('video.schedule.enabledHint')}</Hint>
        </Field>
        <Field>
          <Label htmlFor="video-per-day">{t('video.schedule.perDay')}</Label>
          <Input id="video-per-day" type="number" min={1} max={48} value={perDay} onChange={(e) => setPerDay(e.target.value)} />
        </Field>
        <Field>
          <Label>{t('video.schedule.window')}</Label>
          <Inline>
            <Input type="time" aria-label={t('video.schedule.from') as string} value={from} onChange={(e) => setFrom(e.target.value)} />
            <span>~</span>
            <Input type="time" aria-label={t('video.schedule.to') as string} value={to} onChange={(e) => setTo(e.target.value)} />
          </Inline>
          <Hint>{t('video.schedule.windowHint')}</Hint>
        </Field>
        <Field>
          <Label>{t('video.schedule.weekdays')}</Label>
          <Inline>
            {DAYS.map((d) => (
              <CheckRow key={d}>
                <input type="checkbox" checked={weekdays.includes(d)}
                  onChange={() => setWeekdays((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d].sort()))} />
                {t(`video.schedule.day.${d}`)}
              </CheckRow>
            ))}
          </Inline>
        </Field>
        {error && <Err role="alert">{error}</Err>}
      </Form>
    </CreateDrawer>
  );
}

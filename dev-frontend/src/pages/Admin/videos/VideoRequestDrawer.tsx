// 영상 공방 — [+ 요청] 우측 패널. 계획표 끝에 한 편을 넣는다(작업자가 일정에 맞춰 꺼낸다).
//   서버 POST /api/admin/videos/projects · 녹음 방식(①)은 소재 올리기와 함께 뒤에(설계 §20.9).
import { useEffect, useState } from 'react';
import { useDraftText, useDraftKey } from '../../../hooks/useDraftText';
import { useTranslation } from 'react-i18next';
import CreateDrawer from '../../../components/Common/CreateDrawer';
import PlanQSelect, { type PlanQSelectOption } from '../../../components/Common/PlanQSelect';
import { SegmentedToggle, SegmentedBtn } from '../../../components/Common/segmentedToggle';
import { VIDEO_API, videoCall, jsonInit, type VideoAspect } from './videoApi';
import { Form, Field, Label, Input, TextArea, Hint, Err, CheckRow, Inline } from './videoForm';

const TEMPLATES = ['calm-lecture', 'fast-shorts', 'emotional-brand'];

interface Props { open: boolean; onClose: () => void; onSaved: () => void }

export default function VideoRequestDrawer({ open, onClose, onSaved }: Props) {
  const { t } = useTranslation('admin');
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState<'instruction' | 'brand'>('instruction');
  const briefDraft = useDraftText(useDraftKey('admin-video-brief', 'new', 'platform'));
  const brief = briefDraft.text;
  const [seconds, setSeconds] = useState('30');
  const [aspects, setAspects] = useState<VideoAspect[]>(['landscape', 'portrait']);
  const [template, setTemplate] = useState('fast-shorts');
  const [autoApprove, setAutoApprove] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(''); setMode('instruction'); setSeconds('30'); setAspects(['landscape', 'portrait']);
    setTemplate('fast-shorts'); setAutoApprove(true); setError(null);
  }, [open]);

  const invalid = !title.trim() || !brief.trim() || aspects.length === 0;
  const toggleAspect = (a: VideoAspect) => setAspects((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

  const submit = async () => {
    if (invalid || submitting) return;
    setSubmitting(true); setError(null);
    try {
      await videoCall(`${VIDEO_API}/projects`, jsonInit('POST', {
        title: title.trim(), mode, brief: brief.trim(), target_seconds: Number(seconds) || 30, aspects, template, auto_approve: autoApprove,
      }));
      briefDraft.clear();
      onSaved();
    } catch (e) {
      const code = (e as Error).message;
      setError(t(`video.err.${code}`, { defaultValue: t('video.err.generic', { code }) }) as string);
    } finally { setSubmitting(false); }
  };

  const tplOptions: PlanQSelectOption[] = TEMPLATES.map((k) => ({ value: k, label: t(`video.template.${k}`) as string }));

  return (
    <CreateDrawer open={open} onClose={onClose} title={t('video.create.title')} onSubmit={() => { void submit(); }}
      submitting={submitting} submitDisabled={invalid} submitLabel={t('video.create.submit')} submitTestId="video-create-submit">
      <Form>
        <Field>
          <Label htmlFor="video-title">{t('video.field.title')} *</Label>
          {/* draft-exempt: 짧은 이름 한 줄 — 설명(긴 글)만 초안으로 남긴다 */}
          <Input id="video-title" data-testid="video-create-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </Field>
        <Field>
          <Label>{t('video.field.mode')}</Label>
          <SegmentedToggle>
            {(['instruction', 'brand'] as const).map((m) => (
              <SegmentedBtn key={m} type="button" $active={mode === m} onClick={() => setMode(m)}>{t(`video.mode.${m}`)}</SegmentedBtn>
            ))}
          </SegmentedToggle>
          <Hint>{t(`video.modeHint.${mode}`)}</Hint>
        </Field>
        <Field>
          <Label htmlFor="video-brief">{t('video.field.brief')} *</Label>
          <TextArea id="video-brief" data-testid="video-create-brief" {...briefDraft.bind} maxLength={4000}
            placeholder={t('video.field.briefPlaceholder') as string} />
        </Field>
        <Field>
          <Label htmlFor="video-seconds">{t('video.field.seconds')}</Label>
          <Input id="video-seconds" type="number" min={10} max={180} value={seconds} onChange={(e) => setSeconds(e.target.value)} />
        </Field>
        <Field>
          <Label>{t('video.field.aspects')}</Label>
          <Inline>
            {(['landscape', 'portrait'] as VideoAspect[]).map((a) => (
              <CheckRow key={a}><input type="checkbox" checked={aspects.includes(a)} onChange={() => toggleAspect(a)} />{t(`video.aspect.${a}`)}</CheckRow>
            ))}
          </Inline>
        </Field>
        <Field>
          <Label>{t('video.field.template')}</Label>
          <PlanQSelect size="sm" isSearchable={false} isClearable={false} value={tplOptions.find((o) => o.value === template) || null}
            options={tplOptions} onChange={(o) => setTemplate(String((o as PlanQSelectOption)?.value || 'fast-shorts'))} />
        </Field>
        <Field>
          <CheckRow><input type="checkbox" checked={autoApprove} onChange={(e) => setAutoApprove(e.target.checked)} />{t('video.field.autoApprove')}</CheckRow>
          <Hint>{t('video.field.autoApproveHint')}</Hint>
        </Field>
        {error && <Err role="alert">{error}</Err>}
      </Form>
    </CreateDrawer>
  );
}

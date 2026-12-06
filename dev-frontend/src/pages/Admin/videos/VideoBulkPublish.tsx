// 링크 대기 탭 — 링크 여러 개 붙여 넣기. 한 줄 = «제목 또는 #번호 + 유튜브 링크»(채팅으로 받은 «제목 → 링크» 묶음 그대로).
//   줄을 링크 대기 영상과 맞춘 표를 먼저 보여 주고, 공용 발행 흐름(VideoPublishFlow)으로 넘긴다.
import { useMemo, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import type { VideoProject, PublishItem } from './videoApi';
import VideoPublishFlow from './VideoPublishFlow';
import { Field, Label, TextArea, Hint } from './videoForm';

const URL_RE = /(https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\/\S+)/i;
const norm = (s: string) => s.replace(/\s+/g, '').replace(/[—–\-:·()[\]→>]/g, '').toLowerCase();

/** 줄 → { project, url } — #번호 우선, 그다음 제목이 줄 안에 있는 것(가장 긴 제목) */
export function matchLines(text: string, rows: VideoProject[]) {
  const out: { line: string; project: VideoProject | null; url: string | null }[] = [];
  const byLen = [...rows].sort((a, b) => b.title.length - a.title.length);
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = URL_RE.exec(line);
    const url = m ? m[1].replace(/[)\],.]+$/, '') : null;
    const rest = m ? line.replace(m[1], '') : line;
    const idm = /#(\d+)/.exec(rest);
    let project = idm ? rows.find((r) => r.id === Number(idm[1])) || null : null;
    if (!project) { const n = norm(rest); project = n ? byLen.find((r) => n.includes(norm(r.title))) || null : null; }
    out.push({ line, project, url });
  }
  return out;
}

export default function VideoBulkPublish({ rows, onPublished }: { rows: VideoProject[]; onPublished: () => void }) {
  const { t } = useTranslation('admin');
  // autosave-exempt: 붙여 넣는 칸 — 저장 대상이 아니라 발행 흐름의 입력이다
  const [text, setText] = useState('');
  const matched = useMemo(() => matchLines(text, rows), [text, rows]);
  const items: PublishItem[] = matched.filter((m) => m.project && m.url).map((m) => ({ project_id: m.project!.id, youtube_url: m.url! }));
  return (
    <Box data-testid="video-bulk">
      <Field>
        <Label htmlFor="video-bulk-text">{t('video.bulk.label')}</Label>
        {/* draft-exempt: 유튜브에서 복사해 붙이는 링크 목록 — 원본은 유튜브 스튜디오에 있고 발행은 [링크 확인]→[발행] 두 단계 */}
        <TextArea id="video-bulk-text" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('video.bulk.placeholder') as string} />
        <Hint>{t('video.bulk.hint')}</Hint>
      </Field>
      {matched.length > 0 && (
        <Lines>
          {matched.map((m, i) => (
            <Line key={i} $ok={!!(m.project && m.url)}>
              {m.project ? `#${m.project.id} ${m.project.title}` : t('video.bulk.noMatch')}
              {' → '}
              {m.url || t('video.bulk.noUrl')}
            </Line>
          ))}
        </Lines>
      )}
      <VideoPublishFlow items={items} onPublished={() => { setText(''); onPublished(); }} />
    </Box>
  );
}

const Box = styled.section`display: flex; flex-direction: column; gap: 10px; margin-bottom: 12px; padding: 12px; border-radius: 10px; background: #fff; border: 1px solid #E2E8F0;`;
const Lines = styled.div`display: flex; flex-direction: column; gap: 4px;`;
const Line = styled.div<{ $ok: boolean }>`font-size: 0.75rem; color: ${(p) => (p.$ok ? '#0F766E' : '#BE123C')}; overflow-wrap: anywhere;`;

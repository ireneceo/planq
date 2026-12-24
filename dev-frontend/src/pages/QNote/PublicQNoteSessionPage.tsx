// 공개 Q Note 세션 페이지 — share_token 기반 (인증 없음)
// 라우트: /public/qnote-sessions/:token
// 사이클 N+25 — 회의 transcript + summary read-only 미리보기.
import React, { useEffect, useState, useCallback } from 'react';
import styled from 'styled-components';
import PublicPageShell, { PublicCenter, PublicTitle, PublicMeta, PublicBtn } from '../../components/Layout/PublicPageShell';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
// 링크를 열어 둔 채 원본이 바뀌면 보이는 것도 바뀐다(공개 페이지 공통 계약)
import { usePublicRevalidate } from '../../hooks/usePublicRevalidate';
// 요약 모양은 노트 화면과 같은 껍데기(2026-12-11 «공유하면 요약이 엉망» — 줄바꿈·요점 점 두 개)
import { SummaryPoints, SummaryFull, SummaryText, toSummaryPoints } from '../../components/QNote/summaryView';
import { postContentToSafeHtml } from '../../utils/postContentHtml';
import { postContentTableCss } from '../../styles/postContentView';

interface Speaker {
  id: number;
  // 2026-10-05 공개 응답은 id·이름·작성자만 준다(내부 화자 키는 싣지 않는다)
  participant_name: string | null;
  is_self: number;
}

interface Utterance {
  id: number;
  speaker: string | null;
  speaker_id?: number | null;
  original_text: string;
  translated_text: string | null;
  original_language: string | null;
  is_question: number;
  start_time: number | null;
  end_time: number | null;
}

interface PublicSession {
  session: {
    id: number;
    title: string;
    language: string;
    meeting_languages: string[];
    translation_language: string | null;
    duration_seconds: number;
    utterance_count: number;
    status: string;
    created_at: string;
    shared_at: string | null;
    participants: Array<{ name: string; role?: string | null }>;
    brief: string | null;
    input_type: string | null;
    body: string | null;
  };
  utterances: Utterance[];
  speakers: Speaker[];
  summary: { key_points: string | null; full_summary: string | null; brief?: string | null } | null;
}

const PublicQNoteSessionPage: React.FC = () => {
  const { t } = useTranslation('qnote');
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!token) return;
    if (!silent) setLoading(true);
    try {
      const r = await fetch(`/qnote/api/sessions/public/by-token/${token}`);
      const j = await r.json();
      if (!j.success) throw new Error(j.detail || j.message || 'load_failed');
      setData(j.data); setErr(null);
    } catch (e) {
      if (!silent) setErr((e as Error).message);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);
  // 회의록은 요약·발화가 뒤늦게 붙는다 — 링크를 열어 둔 사람에게도 그때 보여야 한다
  usePublicRevalidate(() => load(true), { enabled: !!data });

  if (loading) return <PublicCenter>{t('public.loading', '회의록 로드 중...')}</PublicCenter>;
  if (err || !data) {
    return (
      <PublicCenter>
        <ErrTitle>{t('public.notFound', '공개되지 않았거나 만료된 링크입니다')}</ErrTitle>
        {/* ★ 서버가 준 값을 그대로 걸면 **코드가 그대로 보인다**(실측: `not_found_or_expired`).
            고객이 보는 화면이다 — 코드처럼 생긴 값은 버리고 우리 문장을 쓴다(2026-09-14). */}
        <ErrHint>{(err && !/^[a-z0-9_]+$/.test(err)) ? err : t('public.notFoundHint', '링크 만료 또는 작성자가 공유를 해제했습니다.')}</ErrHint>
      </PublicCenter>
    );
  }

  const { session, utterances, speakers, summary } = data;
  // 화자 이름 — 발화의 speaker_id 로 화자 행을 찾는다(옛 `speaker` 텍스트 열은 늘 'unknown' 이라 쓰지 않는다).
  //   이름 연결됨 → 그 이름 · 노트 작성자 본인 → «작성자» · 그 외 → 처음 말한 순서로 «화자 1·2·3»
  //   (내부 번호 0·100 을 그대로 보이지 않는다 — 화상회의 상대는 100번대다).
  const unnamedOrder = speakers.filter(s => !s.participant_name && !s.is_self).sort((a, b) => a.id - b.id).map(s => s.id);
  const speakerById = new Map(speakers.map(s => [s.id, s]));
  const speakerName = (u: Utterance): string => {
    const s = u.speaker_id != null ? speakerById.get(u.speaker_id) : undefined;
    if (!s) return u.speaker && u.speaker !== 'unknown' ? u.speaker : '';
    if (s.participant_name) return s.participant_name;
    if (s.is_self) return t('public.owner', '작성자') as string;
    return `${t('public.speaker', '화자')} ${unnamedOrder.indexOf(s.id) + 1}`;
  };

  // 글 메모 본문은 문서 편집기(PostEditor)와 같은 TipTap JSON — 문서 보기·게스트 열람과 **같은 변환**(정화 포함)으로 그린다.
  //   ★ 2026-12-11 — 글자만 뽑아 공백으로 잇던 것이 제목·목록·표를 한 덩어리로 뭉쳤다(«엉망»). 무인증 화면이라 정화된 HTML 만 넣는다.
  let memoHtml = '';
  if (session.input_type === 'text' && session.body) {
    try { memoHtml = postContentToSafeHtml(JSON.parse(session.body)); } catch { /* not JSON */ }
  }

  const keyPoints = summary ? toSummaryPoints(summary.key_points) : [];

  return (
    <PublicPageShell
      promo
      actions={(
        <PublicBtn type="button" onClick={() => window.print()}>{t('public.print', '인쇄 / PDF')}</PublicBtn>
      )}
    >

      <>
        <PublicTitle>{session.title}</PublicTitle>
        <PublicMeta>
          {new Date(session.created_at).toLocaleString('ko-KR')}
          {session.duration_seconds > 0 && ` · ${Math.round(session.duration_seconds / 60)}${t('public.minute', '분')}`}
          {session.utterance_count > 0 && ` · ${t('public.utteranceCount', { count: session.utterance_count, defaultValue: '발화 {{count}}개' })}`}
        </PublicMeta>

        {session.participants.length > 0 && (
          <ParticipantsRow>
            {session.participants.map((p, i) => (
              <ParticipantPill key={i}>{p.name}{p.role && <ParticipantRole>{p.role}</ParticipantRole>}</ParticipantPill>
            ))}
          </ParticipantsRow>
        )}

        {session.brief && (
          <Section>
            <SectionTitle>{t('public.brief', '회의 안내')}</SectionTitle>
            <SectionBody $pre>{session.brief}</SectionBody>
          </Section>
        )}

        {summary && (keyPoints.length > 0 || summary.full_summary) && (
          <Section>
            {/* 간략요약(있으면) → 총정리 — 30초에 결론부터 (2026-12-24) */}
            {summary.brief && (
              <>
                <SectionTitle>{t('noteSummary.modeBrief', '간략요약')}</SectionTitle>
                <SummaryBox data-testid="public-qnote-brief"><SummaryFull><SummaryText text={summary.brief} /></SummaryFull></SummaryBox>
              </>
            )}
            <SectionTitle $gap={!!summary.brief}>{summary.brief ? t('noteSummary.modeFull', '총정리') : t('public.summary', '요약')}</SectionTitle>
            <SummaryBox>
              {keyPoints.length > 0 && (
                <SummaryPoints>
                  {keyPoints.map((p, i) => <li key={i}>{p}</li>)}
                </SummaryPoints>
              )}
              {summary.full_summary && <SummaryFull><SummaryText text={summary.full_summary} /></SummaryFull>}
            </SummaryBox>
          </Section>
        )}

        {session.input_type === 'text' && memoHtml && (
          <Section>
            <SectionTitle>{t('public.memo', '메모')}</SectionTitle>
            <MemoBody data-testid="public-qnote-memo" dangerouslySetInnerHTML={{ __html: memoHtml }} />
          </Section>
        )}

        {utterances.length > 0 && (
          <Section>
            <SectionTitle>{t('public.transcript', '대화 기록')}</SectionTitle>
            {utterances.map((u) => {
              const name = speakerName(u);
              return (
                <Utt key={u.id}>
                  <UttSpeaker>{name}</UttSpeaker>
                  <UttText>{u.original_text}</UttText>
                  {u.translated_text && <UttTranslated>{u.translated_text}</UttTranslated>}
                </Utt>
              );
            })}
          </Section>
        )}
      </>
    </PublicPageShell>
  );
};

export default PublicQNoteSessionPage;

const ParticipantRole = styled.span`margin-left: 6px; color: #64748B; font-weight: 400;`;
const Section = styled.section`margin-top: 28px; padding-top: 16px; border-top: 1px solid #E2E8F0;`;
const SectionTitle = styled.h2<{ $gap?: boolean }>`font-size: 0.875rem; font-weight: 700; color: #0F172A; margin: ${(p) => (p.$gap ? '20px' : '0')} 0 10px 0;`;
const SectionBody = styled.div<{ $pre?: boolean }>`
  font-size: 0.8125rem; color: #334155; line-height: 1.7;
  ${(p) => (p.$pre ? 'white-space: pre-wrap; overflow-wrap: anywhere;' : '')}
`;
// 글 메모 본문 — 게스트 문서 열람(GuestDocsTab DocBody)과 같은 글 규격 · 표는 공용 조각
const MemoBody = styled.div`
  font-size: 0.875rem; line-height: 1.7; color: #0F172A; overflow-wrap: anywhere;
  img { max-width: 100%; height: auto; }
  ${postContentTableCss}
  h1, h2, h3 { margin: 14px 0 6px; color: #0F172A; }
  h1 { font-size: 1.125rem; } h2 { font-size: 1rem; } h3 { font-size: 0.9375rem; }
  h1:first-child, h2:first-child, h3:first-child, p:first-child { margin-top: 0; }
  p { margin: 0 0 8px; }
  ul, ol { padding-left: 20px; margin: 0 0 8px; }
  blockquote { margin: 8px 0; padding-left: 12px; border-left: 3px solid #E2E8F0; color: #475569; }
  /* 할 일 목록 — 편집기(editorChecklist)의 동그라미 모양을 체크 칸 없이 그린다(정화기가 input 을 지운다) */
  ul[data-type="taskList"] { list-style: none; padding-left: 2px; }
  ul[data-type="taskList"] li { display: flex; align-items: flex-start; gap: 8px; margin: 2px 0; }
  ul[data-type="taskList"] li::before {
    content: ''; flex-shrink: 0; width: 16px; aspect-ratio: 1 / 1; margin-top: 4px; box-sizing: border-box;
    border-radius: 50%; border: 1.5px solid #94A3B8; background: #fff;
  }
  ul[data-type="taskList"] li[data-checked="true"]::before { background: #14B8A6; border-color: #14B8A6; }
  ul[data-type="taskList"] li > label { display: none; }
  ul[data-type="taskList"] li > div { flex: 1; min-width: 0; }
  ul[data-type="taskList"] li > div > p { margin: 0; }
  ul[data-type="taskList"] li[data-checked="true"] > div { color: #94A3B8; text-decoration: line-through; }
`;
// 노트 화면 요약 칸(QNotePage SummarySection)과 같은 연회색 바탕
const SummaryBox = styled.div`
  padding: 16px 20px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
  @media (max-width: 640px) { padding: 14px 16px; }
  @media print { padding: 0; background: none; border: none; }
`;
const Utt = styled.div`padding: 10px 0; border-bottom: 1px solid #F1F5F9; &:last-child { border-bottom: none; }`;
const UttSpeaker = styled.div`font-size: 0.75rem; font-weight: 600; color: #0F766E; margin-bottom: 4px;`;
const UttText = styled.div`font-size: 0.8125rem; color: #0F172A; line-height: 1.6;`;
const UttTranslated = styled.div`font-size: 0.75rem; color: #64748B; line-height: 1.6; margin-top: 4px; padding-left: 8px; border-left: 2px solid #E2E8F0;`;
const ErrTitle = styled.div`font-size: 1rem; font-weight: 600; color: #0F172A;`;
const ErrHint = styled.div`font-size: 0.8125rem; color: #64748B;`;
const ParticipantPill = styled.span`
  padding: 4px 10px; font-size: 0.75rem; font-weight: 500; color: #334155;
  background: #F1F5F9; border-radius: 999px;
`;
const ParticipantsRow = styled.div`display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 20px;`;

// 자료정리(Brief) 결과 뷰어 — 시점 모드 / 자료별 모드 토글, 1개 vs 여러 자료 분기.
//
// 라우트: /docs/brief/:id
// post.category === 'brief' 인 Post 의 brief_meta JSON 을 시각적으로 렌더.
// 추천 후속 문서 (recommended_next_kind) 가 있으면 하단에 CTA 카드.

import { useEffect, useState, useMemo } from 'react';
import { listRowTitleCss } from '../../theme/tokens';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styled from 'styled-components';
import PageShell from '../../components/Layout/PageShell';
import DetailFallback from '../../components/Common/DetailFallback';
import { useAuth } from '../../contexts/AuthContext';
import { isOtherWorkspace } from '../../utils/workspaceMatch';
import { fetchPost, fetchPostChildren, createFollowUp, type PostDetail, type FollowUpChild } from '../../services/posts';
import { PostVisibilityChip, PostVisibilityModal } from '../../components/Docs/PostVisibility';
import { usePostAudienceOptions } from '../../hooks/usePostAudience';
import { formatDay, formatDayTime } from '../../utils/dateFormat';

interface BriefMeta {
  view_kind: 'time' | 'file';
  sources: Array<{ source: string; file_id: number | null }>;
  timeline_count: number;
  by_file_count: number;
  recommended_next_kind: string;
  recommended_next_reason: string;
  summary: string;
  timeline: Array<{ when: string; title: string; content: string; source: string }>;
  by_file: Array<{ source: string; summary: string; key_points: string[] }>;
  generated_at: string;
  /** 원본 때문에 기본보다 좁게 저장했나 — 서버 services/brief_service 가 만들 때 적는다(옛 정리에는 없음) */
  narrowed?: 'self' | 'listed' | null;
}

const KIND_LABEL_KO: Record<string, { tk: string; ko: string }> = {
  meeting_note: { tk: 'kind.meetingNote', ko: '회의록' },
  proposal: { tk: 'kind.proposal', ko: '제안서' },
  quote: { tk: 'kind.quote', ko: '견적서' },
  contract: { tk: 'kind.contract', ko: '계약서' },
  nda: { tk: 'kind.nda', ko: 'NDA' },
  sop: { tk: 'kind.sop', ko: '운영 가이드(SOP)' },
  custom: { tk: 'kind.custom', ko: '기타 문서' },
};

const BriefViewerPage = () => {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation('qdocs');
  const navigate = useNavigate();
  const [post, setPost] = useState<PostDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'time' | 'file'>('time');
  const [children, setChildren] = useState<FollowUpChild[]>([]);
  const [followUpBusy, setFollowUpBusy] = useState<'manual' | 'ai' | null>(null);
  const [followUpError, setFollowUpError] = useState<string | null>(null);
  const { user } = useAuth();
  // Q6 — /api/posts/:id 는 URL 에 워크스페이스가 없어 **다른 워크스페이스 글도 200** 이다(실제로 그려지고 있었다).
  //   그 워크스페이스를 기억하고 내용 대신 전환 안내를 그린다.
  const [otherBiz, setOtherBiz] = useState<number | null>(null);
  const [visOpen, setVisOpen] = useState(false);
  // 공개 범위를 바꿀 수 있는 사람 = 서버 PUT /posts/:id/visibility 와 같은 선(만든 사람 · 대표 · 플랫폼 관리자)
  const canChangeVis = !!post && !!user && (Number(post.author?.id) === Number(user.id) || user.business_role === 'owner' || user.platform_role === 'platform_admin');
  const visOptions = usePostAudienceOptions(canChangeVis ? post.business_id : null);

  useEffect(() => {
    if (!id) return;
    fetchPost(Number(id))
      .then((p) => {
        if (p && isOtherWorkspace(p.business_id, user?.business_id)) { setOtherBiz(Number(p.business_id)); setPost(null); return; }
        setOtherBiz(null);
        setPost(p);
        const meta = (p as PostDetail & { brief_meta?: BriefMeta }).brief_meta;
        if (meta?.view_kind) setView(meta.view_kind);
      })
      .finally(() => setLoading(false));
    fetchPostChildren(Number(id)).then(setChildren).catch(() => null);
  }, [id, user?.business_id]);

  const handleFollowUp = async (mode: 'manual' | 'ai') => {
    if (!post || !meta || followUpBusy) return;
    setFollowUpBusy(mode); setFollowUpError(null);
    try {
      const child = await createFollowUp(post.id, { mode, kind: meta.recommended_next_kind });
      // 후속 문서 → DocumentEditor 또는 PostsPage. 신규 post 는 PostsPage 의 detail (현재 별도 페이지 없음 — /docs?post=:id 로 진입)
      navigate(`/docs?post=${child.id}`);
    } catch (e: unknown) {
      const err = e as Error & { usage?: { remaining: number; limit: number } };
      if (err.message === 'cue_limit_exceeded') {
        setFollowUpError(t('brief.followUpLimit', '월 한도를 사용했습니다. 직접 작성을 사용하거나 다음달 시도하세요.') as string);
      } else {
        setFollowUpError(t('brief.followUpFailed', '후속 문서 생성 실패. 잠시 후 다시 시도하세요.') as string);
      }
    } finally {
      setFollowUpBusy(null);
    }
  };

  const meta: BriefMeta | null = useMemo(() => {
    if (!post) return null;
    const raw = (post as PostDetail & { brief_meta?: BriefMeta | string }).brief_meta;
    if (!raw) return null;
    if (typeof raw === 'string') {
      try { return JSON.parse(raw); } catch { return null; }
    }
    return raw as BriefMeta;
  }, [post]);

  if (loading) {
    return <PageShell title={t('brief.loading', '불러오는 중...')}><Skeleton /></PageShell>;
  }
  if (otherBiz) {
    return (
      <PageShell title={t('page.title', 'Q docs')}>
        <DetailFallback status="other_workspace" businessId={otherBiz} />
      </PageShell>
    );
  }
  if (!post || !meta) {
    return (
      <PageShell title={t('brief.notFound', '자료정리를 찾을 수 없습니다')}>
        <Center>
          <BackBtn onClick={() => navigate('/docs')}>{t('brief.backToDocs', '문서 목록으로')}</BackBtn>
        </Center>
      </PageShell>
    );
  }

  const isSingleFile = meta.by_file.length <= 1;
  const hasTimeline = meta.timeline.length > 0;
  const hasFileView = meta.by_file.length > 0;
  // 좁게 저장된 까닭 — 지금도 그 범위일 때만(넓힌 뒤에는 지난 이야기다)
  const listed = post.vlevel === 'L2' ? (post.target_member_ids?.length || 0) : 0;
  const narrowedNote = !post.co_editors ? null
    : meta.narrowed === 'self' && post.vlevel === 'L1' ? t('brief.audience.self') as string
      : meta.narrowed === 'listed' && listed > 0 ? t('brief.audience.listed', { count: listed }) as string : null;

  return (
    <PageShell
      title={post.title}
      actions={
        <BackLink to="/docs">← {t('brief.backToDocs', '문서 목록')}</BackLink>
      }
    >
      <Wrap>
        {/* 요약 카드 */}
        <SummaryCard>
          <SummaryLabel>{t('brief.summary', '요약')}</SummaryLabel>
          <SummaryText>{meta.summary}</SummaryText>
          <SummaryMeta>
            {hasTimeline && <Chip>{t('brief.timelineCount', { count: meta.timeline.length, defaultValue: '시점 {{count}}건' })}</Chip>}
            {hasFileView && <Chip>{t('brief.sourceCount', { count: meta.by_file.length, defaultValue: '자료 {{count}}건' })}</Chip>}
            <ChipGray>{formatDayTime(meta.generated_at, { year: 'always' })}</ChipGray>
            {/* 누가 보나 — 우리 쪽 정보라 고객에게는 안 보인다(co_editors 는 서버가 멤버에게만 준다) */}
            {post.co_editors && <PostVisibilityChip vlevel={post.vlevel} onClick={canChangeVis ? () => setVisOpen(true) : undefined} />}
          </SummaryMeta>
          {narrowedNote && (
            <NarrowedNote data-testid="brief-narrowed">
              {narrowedNote}
              {canChangeVis && <NarrowedBtn type="button" onClick={() => setVisOpen(true)}>{t('brief.audience.change', '범위 바꾸기')}</NarrowedBtn>}
            </NarrowedNote>
          )}
        </SummaryCard>

        {/* View 토글 — 둘 다 가능할 때만 노출 */}
        {hasTimeline && hasFileView && (
          <ViewToggle role="tablist">
            <ToggleBtn role="tab" aria-selected={view === 'time'} $active={view === 'time'} onClick={() => setView('time')}>
              {t('brief.viewTime', '시점 보기')}
            </ToggleBtn>
            <ToggleBtn role="tab" aria-selected={view === 'file'} $active={view === 'file'} onClick={() => setView('file')}>
              {isSingleFile ? t('brief.viewFileSingle', '자료 보기') : t('brief.viewFileMulti', '자료별 보기')}
            </ToggleBtn>
          </ViewToggle>
        )}

        {/* 시점 모드 */}
        {((hasTimeline && (view === 'time' || !hasFileView))) && (
          <TimelineSection>
            {!hasFileView && <SectionTitle>{t('brief.timelineTitle', '시점별 정리')}</SectionTitle>}
            <Timeline>
              {meta.timeline.map((item, idx) => (
                <TimelineItem key={idx}>
                  <Dot />
                  <ItemBody>
                    <ItemHeader>
                      <When>{item.when || '—'}</When>
                      {item.source && <SourceTag>{item.source}</SourceTag>}
                    </ItemHeader>
                    <ItemTitle>{item.title}</ItemTitle>
                    <ItemContent>{item.content}</ItemContent>
                  </ItemBody>
                </TimelineItem>
              ))}
            </Timeline>
          </TimelineSection>
        )}

        {/* 자료별 모드 */}
        {((hasFileView && (view === 'file' || !hasTimeline))) && (
          <FilesSection $single={isSingleFile}>
            {!hasTimeline && (
              <SectionTitle>
                {isSingleFile ? t('brief.fileTitleSingle', '자료 정리') : t('brief.fileTitleMulti', '자료별 정리')}
              </SectionTitle>
            )}
            <FileGrid $single={isSingleFile}>
              {meta.by_file.map((item, idx) => (
                <FileCard key={idx} $single={isSingleFile}>
                  <FileHeader>
                    <FileSource>{item.source}</FileSource>
                  </FileHeader>
                  {item.summary && <FileSummary>{item.summary}</FileSummary>}
                  {item.key_points.length > 0 && (
                    <KeyList>
                      {item.key_points.map((kp, i) => <KeyItem key={i}>{kp}</KeyItem>)}
                    </KeyList>
                  )}
                </FileCard>
              ))}
            </FileGrid>
          </FilesSection>
        )}

        {/* 추천 후속 문서 CTA */}
        {meta.recommended_next_kind && (
          <NextCta>
            <NextLabel>{t('brief.nextLabel', '추천 후속 문서')}</NextLabel>
            <NextBody>
              <NextKindBadge>{(() => { const k = KIND_LABEL_KO[meta.recommended_next_kind]; return k ? t(k.tk, { defaultValue: k.ko }) : meta.recommended_next_kind; })()}</NextKindBadge>
              <NextReason>{meta.recommended_next_reason || t('brief.nextDefaultReason', '이 자료를 바탕으로 후속 문서를 작성할 수 있어요.')}</NextReason>
            </NextBody>
            <NextActions>
              <NextSecondary type="button" onClick={() => handleFollowUp('manual')}
                disabled={!!followUpBusy}>
                {followUpBusy === 'manual'
                  ? t('brief.creatingManual', '생성 중...')
                  : t('brief.nextDirect', '직접 작성')}
              </NextSecondary>
              <NextPrimary type="button" onClick={() => handleFollowUp('ai')}
                disabled={!!followUpBusy}>
                {followUpBusy === 'ai'
                  ? t('brief.creatingAi', 'Cue 가 쓰는 중...')
                  : t('brief.nextAi', 'Cue 초안')}
              </NextPrimary>
            </NextActions>
            {followUpError && <FollowUpError>{followUpError}</FollowUpError>}
          </NextCta>
        )}

        {/* 이 자료정리에서 파생된 후속 문서들 (양방향 링크) */}
        {children.length > 0 && (
          <ChildrenSection>
            <SectionTitle>{t('brief.childrenTitle', { count: children.length, defaultValue: '이 자료정리에서 파생된 문서 ({{count}}건)' })}</SectionTitle>
            <ChildrenList>
              {children.map((c) => (
                <ChildCard key={c.id} to={`/docs?post=${c.id}`}>
                  <ChildKind>{(() => { const k = KIND_LABEL_KO[c.category || 'custom']; return k ? t(k.tk, { defaultValue: k.ko }) : c.category; })()}</ChildKind>
                  <ChildTitle>{c.title}</ChildTitle>
                  <ChildMeta>
                    {c.author?.name || ''} · {formatDay(c.created_at, { year: 'always' })}
                  </ChildMeta>
                </ChildCard>
              ))}
            </ChildrenList>
          </ChildrenSection>
        )}

        {/* 출처 (sources) — 작은 영역 */}
        {meta.sources.length > 0 && (
          <SourcesFoot>
            <SourcesLabel>{t('brief.sourcesLabel', '입력 자료')}</SourcesLabel>
            <SourcesList>
              {meta.sources.map((s, i) => <SourceFootItem key={i}>{s.source}</SourceFootItem>)}
            </SourcesList>
          </SourcesFoot>
        )}
      </Wrap>
      {canChangeVis && (
        <PostVisibilityModal open={visOpen} post={post} options={visOptions} onClose={() => setVisOpen(false)}
          notice={t('brief.audience.widenNotice') as string}
          onChanged={(patch) => setPost((prev) => (prev ? { ...prev, ...patch } : prev))} />
      )}
    </PageShell>
  );
};

export default BriefViewerPage;

// ─── styled ───
const Wrap = styled.div`
  max-width: 880px;
  margin: 0 auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  @media (max-width: 768px) { padding: 16px 12px; gap: 16px; }
`;
const SummaryCard = styled.section`
  background: linear-gradient(135deg, #F0FDFA 0%, #FFFFFF 100%);
  border: 1px solid #CCFBF1;
  border-radius: 14px;
  padding: 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
`;
const SummaryLabel = styled.div`
  font-size: 0.6875rem;
  font-weight: 700;
  color: #0F766E;
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;
const SummaryText = styled.p`
  margin: 0;
  font-size: 0.9375rem;
  line-height: 1.7;
  color: #0F172A;
`;
const SummaryMeta = styled.div`
  display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px;
`;
const Chip = styled.span`
  display: inline-flex; align-items: center;
  padding: 3px 10px;
  font-size: 0.6875rem; font-weight: 600;
  background: #CCFBF1; color: #0F766E;
  border-radius: 999px;
`;
const ChipGray = styled.span`
  display: inline-flex; align-items: center;
  padding: 3px 10px;
  font-size: 0.6875rem; font-weight: 500;
  background: #F1F5F9; color: #64748B;
  border-radius: 999px;
`;
const NarrowedNote = styled.p`
  margin: 0; font-size: 0.75rem; line-height: 1.6; color: #475569;
`;
const NarrowedBtn = styled.button`
  margin-left: 6px; padding: 4px 2px; border: 0; background: none;
  font-size: 0.75rem; font-weight: 600; color: #0F766E; text-decoration: underline; cursor: pointer;
  &:hover { color: #115E59; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 1px; border-radius: 4px; }
`;
const ViewToggle = styled.div`
  display: inline-flex; gap: 0;
  background: #F1F5F9;
  border-radius: 10px;
  padding: 4px;
  align-self: flex-start;
`;
const ToggleBtn = styled.button<{ $active: boolean }>`
  padding: 8px 16px;
  background: ${p => p.$active ? '#FFFFFF' : 'transparent'};
  color: ${p => p.$active ? '#0F766E' : '#64748B'};
  border: none;
  border-radius: 8px;
  font-size: 0.8125rem;
  font-weight: ${p => p.$active ? 700 : 500};
  cursor: pointer;
  box-shadow: ${p => p.$active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none'};
  transition: background 0.15s, color 0.15s;
  &:hover { color: #0F766E; }
`;
const SectionTitle = styled.h3`
  margin: 0 0 12px;
  font-size: 0.875rem;
  font-weight: 700;
  color: #0F172A;
`;
const TimelineSection = styled.section``;
const Timeline = styled.div`
  position: relative;
  padding-left: 24px;
  &::before {
    content: '';
    position: absolute;
    left: 7px; top: 6px; bottom: 6px;
    width: 2px;
    background: linear-gradient(to bottom, #14B8A6 0%, #14B8A6 50%, #E2E8F0 100%);
  }
`;
const TimelineItem = styled.article`
  position: relative;
  padding-bottom: 18px;
  &:last-child { padding-bottom: 0; }
`;
const Dot = styled.span`
  position: absolute;
  left: -22px; top: 6px;
  width: 12px; height: 12px;
  border-radius: 50%;
  background: #14B8A6;
  border: 2px solid #FFFFFF;
  box-shadow: 0 0 0 1px #14B8A6;
`;
const ItemBody = styled.div`
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 10px;
  padding: 12px 16px;
`;
const ItemHeader = styled.header`
  display: flex; gap: 8px; align-items: center;
  margin-bottom: 4px;
`;
const When = styled.div`
  font-size: 0.75rem;
  font-weight: 700;
  color: #0F766E;
`;
const SourceTag = styled.span`
  font-size: 0.625rem;
  font-weight: 600;
  color: #64748B;
  background: #F1F5F9;
  padding: 2px 6px;
  border-radius: 4px;
`;
const ItemTitle = styled.h4`
  ${listRowTitleCss}
  margin: 0 0 6px;
  
  font-weight: 600;
  color: #0F172A;
`;
const ItemContent = styled.p`
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.6;
  color: #334155;
`;
const FilesSection = styled.section<{ $single: boolean }>``;
const FileGrid = styled.div<{ $single: boolean }>`
  display: grid;
  gap: 12px;
  grid-template-columns: ${p => p.$single ? '1fr' : 'repeat(auto-fill, minmax(280px, 1fr))'};
`;
const FileCard = styled.article<{ $single: boolean }>`
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 10px;
  padding: ${p => p.$single ? '20px 24px' : '14px 16px'};
  display: flex;
  flex-direction: column;
  gap: 8px;
`;
const FileHeader = styled.header``;
const FileSource = styled.div`
  font-size: 0.75rem;
  font-weight: 700;
  color: #0F766E;
  word-break: break-all;
`;
const FileSummary = styled.p`
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.6;
  color: #334155;
`;
const KeyList = styled.ul`
  margin: 4px 0 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
`;
const KeyItem = styled.li`
  font-size: 0.8125rem;
  line-height: 1.5;
  color: #334155;
`;
const NextCta = styled.section`
  background: #F0FDFA;
  border: 1px solid #CCFBF1;
  border-radius: 12px;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
`;
const NextLabel = styled.div`
  font-size: 0.6875rem;
  font-weight: 700;
  color: #0F766E;
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;
const NextBody = styled.div`
  display: flex; gap: 12px; align-items: center; flex-wrap: wrap;
`;
const NextKindBadge = styled.span`
  display: inline-flex;
  padding: 4px 12px;
  font-size: 0.8125rem;
  font-weight: 700;
  background: #14B8A6;
  color: #FFFFFF;
  border-radius: 999px;
`;
const NextReason = styled.p`
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.5;
  color: #334155;
  flex: 1;
  min-width: 200px;
`;
const NextActions = styled.div`
  display: flex; gap: 8px; justify-content: flex-end;
  @media (max-width: 640px) { flex-direction: column; }
`;
const NextSecondary = styled.button`
  padding: 8px 14px;
  font-size: 0.8125rem; font-weight: 600;
  color: #334155;
  background: #FFFFFF;
  border: 1px solid #CBD5E1;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.15s;
  &:hover:not(:disabled) { background: #F8FAFC; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const NextPrimary = styled.button`
  padding: 8px 16px;
  font-size: 0.8125rem; font-weight: 700;
  color: #FFFFFF;
  background: #14B8A6;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  transition: background 0.15s;
  &:hover:not(:disabled) { background: #0D9488; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
`;
const FollowUpError = styled.div`
  font-size: 0.75rem;
  color: #DC2626;
  background: #FEF2F2;
  padding: 8px 12px;
  border-radius: 6px;
  border: 1px solid #FECACA;
`;
const ChildrenSection = styled.section``;
const ChildrenList = styled.div`
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
`;
const ChildCard = styled(Link)`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  background: #FFFFFF;
  border: 1px solid #E2E8F0;
  border-radius: 10px;
  text-decoration: none;
  transition: border-color 0.15s, box-shadow 0.15s;
  &:hover { border-color: #14B8A6; box-shadow: 0 1px 2px rgba(0,0,0,0.05); }
`;
const ChildKind = styled.div`
  font-size: 0.6875rem;
  font-weight: 700;
  color: #0F766E;
  text-transform: uppercase;
  letter-spacing: 0.3px;
`;
const ChildTitle = styled.div`
  font-size: 0.8125rem;
  font-weight: 600;
  color: #0F172A;
  line-height: 1.4;
`;
const ChildMeta = styled.div`
  font-size: 0.6875rem;
  color: #94A3B8;
`;
const SourcesFoot = styled.section`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 12px;
  border-top: 1px solid #E2E8F0;
`;
const SourcesLabel = styled.div`
  font-size: 0.6875rem;
  color: #94A3B8;
  font-weight: 600;
`;
const SourcesList = styled.div`
  display: flex; gap: 6px; flex-wrap: wrap;
`;
const SourceFootItem = styled.span`
  font-size: 0.6875rem;
  color: #64748B;
  background: #F1F5F9;
  padding: 2px 8px;
  border-radius: 4px;
`;
const Center = styled.div`
  display: flex; justify-content: center; padding: 40px;
`;
const BackBtn = styled.button`
  padding: 10px 18px;
  font-size: 0.8125rem; font-weight: 600;
  background: #14B8A6; color: #FFFFFF;
  border: none; border-radius: 8px; cursor: pointer;
  &:hover { background: #0D9488; }
`;
const BackLink = styled(Link)`
  font-size: 0.8125rem;
  color: #64748B;
  text-decoration: none;
  padding: 6px 10px;
  border-radius: 6px;
  &:hover { color: #0F766E; background: #F0FDFA; }
`;
const Skeleton = styled.div`
  height: 400px;
  margin: 20px;
  background: linear-gradient(90deg, #F1F5F9 0%, #E2E8F0 50%, #F1F5F9 100%);
  background-size: 200% 100%;
  border-radius: 10px;
  animation: shimmer 1.5s infinite;
  @keyframes shimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
`;

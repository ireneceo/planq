// 문서 공개 범위 — 칩과 바꾸는 창 한 벌 (문서 상세 · 자료 정리 화면 공용, 2027-01-02)
//   저장은 PUT /api/posts/:id/visibility 하나. 서버가 거절하면 창을 닫지 않고 까닭을 보인다.
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import VisibilityChangeModal from '../Common/VisibilityChangeModal';
import HideExistenceToggle from '../AccessRequest/HideExistenceToggle';
import { useAuth } from '../../contexts/AuthContext';
import { usePostVisLabel, type PostAudienceOptions } from '../../hooks/usePostAudience';
import { updatePostVisibility, type PostDetail } from '../../services/posts';
import { VisibilityChip } from './PostsPage.styles';

export const PostVisibilityChip: React.FC<{ vlevel: string | null | undefined; onClick?: () => void }> = ({ vlevel, onClick }) => {
  const { t } = useTranslation('qdocs');
  const label = usePostVisLabel();
  const text = `${t('visibility.label', { defaultValue: '공개' }) as string}: ${label(vlevel)}`;
  // 못 바꾸는 사람에게는 누를 수 없는 표시로
  if (!onClick) return <VisibilityChip as="span" data-testid="post-vis-chip" style={{ cursor: 'default' }}>{text}</VisibilityChip>;
  return (
    <VisibilityChip type="button" data-testid="post-vis-chip" onClick={onClick} title={t('visibility.change', { defaultValue: '공개 범위 변경' }) as string}>
      {text}
    </VisibilityChip>
  );
};

interface ModalProps {
  open: boolean;
  post: PostDetail;
  options: PostAudienceOptions;
  onChanged: (patch: Partial<PostDetail>) => void;
  onClose: () => void;
  /** 바꾸기 전에 알아야 할 한 줄 — 예: 자료 정리는 원본 내용을 담고 있다 */
  notice?: string;
}

const KNOWN_ERRORS = ['forbidden', 'security_level_blocks_share', 'invalid_target_members', 'project_not_found'];

export const PostVisibilityModal: React.FC<ModalProps> = ({ open, post, options, onChanged, onClose, notice }) => {
  const { t } = useTranslation('qdocs');
  const { user } = useAuth();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (open) setError(null); }, [open, post.id]);
  const floor = !!post.signature_visibility_floor;   // 서명·확인 요청이 살아 있으면 «나만 보기» 를 고를 수 없다(서버도 409)
  const errorText = error ? t(`visibility.err.${KNOWN_ERRORS.includes(error) ? error : 'failed'}`) as string : null;
  return (
    <VisibilityChangeModal
      open={open}
      current={(post.vlevel as 'L1' | 'L2' | 'L3' | 'L4') || 'L3'}
      currentProjectId={post.project_id ?? null}
      currentTargetMemberIds={post.target_member_ids ?? null}
      canChooseL2
      hide={floor ? { L1: true } : undefined}
      labels={floor ? { L2_members: { hint: t('visibility.signatureMembersHint') as string } } : undefined}
      notice={errorText || (floor ? t('visibility.signatureFloor') as string : notice)}
      projects={options.projects.map(p => ({ id: p.id, name: p.name }))}
      members={options.members}
      clients={options.clients.map(c => ({ id: c.id, display_name: c.display_name, biz_name: c.biz_name, company_name: c.company_name }))}
      onConfirm={async ({ level, projectId, targetMemberIds }) => {
        setError(null);
        try {
          const r = await updatePostVisibility(post.id, {
            level,
            ...(projectId ? { project_id: projectId } : {}),
            // L2 «특정 멤버» — 서명 문서면 서명자를 서버가 명단에 합친다
            ...(targetMemberIds && targetMemberIds.length ? { target_member_ids: targetMemberIds } : {}),
          });
          onChanged({
            vlevel: r.vlevel as PostDetail['vlevel'],
            project_id: r.project_id,
            ...(r.share_token !== undefined ? { share_token: r.share_token } : {}),   // 좁히면 서버가 링크를 끊는다(null) — 옛 값을 남기지 않는다
            ...(r.target_member_ids !== undefined ? { target_member_ids: r.target_member_ids } : {}),
          });
        } catch (e) { setError((e as Error).message || 'failed'); throw e; }   // 던져야 창이 열린 채 남는다
      }}
      onClose={onClose}
      extra={post.vlevel === 'L2' ? (
        <HideExistenceToggle businessId={post.business_id} kind="post" id={post.id} initial={!!post.hide_existence}
          canEdit={Number(post.author?.id) === Number(user?.id) || ['owner', 'admin'].includes(String(user?.business_role))}
          onChanged={(h) => onChanged({ hide_existence: h })} />
      ) : undefined}
    />
  );
};

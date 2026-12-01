// 문서 보안등급 바꾸기 — 고객 화면이 바뀌는 것을 말하는 한 벌 (2026-12-01 · docs/CONFIDENTIAL_TIGHTEN_DESIGN.md §3)
//   · 내릴 때(내부·기밀 → 일반) 새로 보게 되는 고객이 있으면 서버가 409 로 명단을 준다 → 확인 창 → 확인하면 다시 보낸다.
//   · 올리면 «프로젝트 고객 n명에게 더 이상 보이지 않습니다» 한 줄(0 이면 안 그린다).
//   PostsPage 가 800줄 한도를 넘었으므로(god-file 래칫) 따로 둔다.
import { useCallback, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import ConfirmDialog from '../Common/ConfirmDialog';
import { updatePostSecurityLevel, ClientExposureError } from '../../services/posts';

type Level = 'general' | 'internal' | 'confidential';
type Result = Awaited<ReturnType<typeof updatePostSecurityLevel>>;

export function usePostSecurityChange(onApplied: (postId: number, level: Level, r: Result) => void) {
  const { t } = useTranslation('common');
  const [ask, setAsk] = useState<{ postId: number; level: Level; clients: Array<{ name: string | null; company: string | null }> } | null>(null);
  const [hidden, setHidden] = useState<{ postId: number; count: number } | null>(null);

  const apply = useCallback(async (postId: number, level: Level, confirm = false) => {
    try {
      const r = await updatePostSecurityLevel(postId, level, { confirmClientExposure: confirm });
      setHidden(r.client_hidden ? { postId, count: r.client_hidden } : null);
      onApplied(postId, level, r);
    } catch (e) {
      if (e instanceof ClientExposureError) setAsk({ postId, level, clients: e.clients });
      /* 그 밖의 실패 — 값은 그대로 둔다 */
    }
  }, [onApplied]);

  const dialog = (
    <ConfirmDialog
      isOpen={!!ask}
      onClose={() => setAsk(null)}
      onConfirm={() => { const a = ask; setAsk(null); if (a) void apply(a.postId, a.level, true); }}
      title={t('securityLevel.exposeConfirm.title', '고객에게 보이게 됩니다') as string}
      message={t('securityLevel.exposeConfirm.body', {
        names: (ask?.clients || []).map((c) => c.name || c.company || '').filter(Boolean).join(', '),
        count: ask?.clients.length || 0,
        defaultValue: '보안등급을 일반으로 내리면 {{names}} 님({{count}}명)이 이 항목을 볼 수 있습니다. 내릴까요?',
      }) as string}
      confirmText={t('securityLevel.exposeConfirm.ok', '내리기') as string}
      cancelText={t('cancel', '취소') as string}
      variant="warning"
    />
  );

  /** 지금 보는 문서에 대한 «더 이상 보이지 않습니다» 줄 */
  const hiddenNote = (postId: number) => (hidden && hidden.postId === postId ? (
    <HiddenNote data-testid="post-client-hidden">
      {t('securityLevel.clientHidden', { count: hidden.count, defaultValue: '프로젝트 고객 {{count}}명에게 더 이상 보이지 않습니다.' }) as string}
    </HiddenNote>
  ) : null);

  return { apply, dialog, hiddenNote };
}

const HiddenNote = styled.div`
  font-size: 0.6875rem; color: #B45309; line-height: 1.45; white-space: nowrap;
`;

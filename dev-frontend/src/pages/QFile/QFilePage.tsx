// Q file 전역 페이지 — 워크스페이스 전체 파일 + 내 개인 Drive (외부 연동 Phase 4)
import React, { useCallback, useEffect, useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PageShell from '../../components/Layout/PageShell';
import DocsTab from '../QProject/DocsTab';
import PersonalDriveTab from './PersonalDriveTab';
import { useAuth } from '../../contexts/AuthContext';
import { useDetailParam } from '../../hooks/useDetailParam';
import { useSearchParams } from 'react-router-dom';

type FileTab = 'workspace' | 'personal';

const QFilePage: React.FC = () => {
  const { t } = useTranslation('qfile');
  const { user } = useAuth();
  const businessId = user?.business_id;
  const [tab, setTab] = useState<FileTab>('workspace');
  // ★ 파라미터는 **페이지 오너인 여기서** 읽는다 — DocsTab 은 프로젝트·개인보관함에도
  //   임베드되므로 거기서 직접 읽으면 인스턴스들이 같은 파라미터를 두고 싸운다.
  const [openFileId, setOpenFileId] = useState<number | null>(null);
  useDetailParam('file', { activeId: openFileId, onOpen: (id) => { setTab('workspace'); setOpenFileId(id); } });
  // `?folder=N` — 폴더 공유 링크 만료 알림·공개 페이지 «PlanQ 에서 보기»(#469). 고르기만 하고 주소는 건드리지 않는다.
  const [params, setParams] = useSearchParams();
  const openFolderId = Number(params.get('folder')) || null;
  // `?trash=1` — 휴지통을 연 채로(/details «바로 써 보기»). 열고 나면 주소에서 지운다 — 남기면 다시 눌러도 안 열리고, 칸을 바꿀 때마다 또 열린다.
  const [openTrash, setOpenTrash] = useState(false);
  useEffect(() => {
    if (params.get('trash') !== '1') return;
    setTab('workspace'); setOpenTrash(true);
    const n = new URLSearchParams(params); n.delete('trash'); setParams(n, { replace: true });
  }, [params, setParams]);
  const onTrashOpened = useCallback(() => setOpenTrash(false), []);

  if (!businessId) {
    return (
      <PageShell title={t('page.title', 'Q file') as string}>
        <div style={{ padding: 40, textAlign: 'center', color: '#94A3B8' }}>
          {t('page.noWorkspace', '워크스페이스를 먼저 선택하세요')}
        </div>
      </PageShell>
    );
  }

  const tabs = (
    <Tabs role="tablist">
      <Tab type="button" role="tab" aria-selected={tab === 'workspace'} $active={tab === 'workspace'} onClick={() => setTab('workspace')}>
        {t('tabs.workspace', { defaultValue: '회사 파일' }) as string}
      </Tab>
      <Tab type="button" role="tab" aria-selected={tab === 'personal'} $active={tab === 'personal'} onClick={() => setTab('personal')}>
        {t('tabs.personal', { defaultValue: '내 Drive' }) as string}
      </Tab>
    </Tabs>
  );

  return (
    <PageShell title={t('page.title', 'Q file') as string} actions={tabs}>
      {tab === 'workspace'
        ? <DocsTab
            scope={{ type: 'workspace', businessId }}
            openFileId={openFileId}
            onOpenFileChange={setOpenFileId}
            openFolderId={openFolderId}
            openTrash={openTrash}
            onTrashOpened={onTrashOpened}
          />
        : <PersonalDriveTab businessId={Number(businessId)} />}
    </PageShell>
  );
};

export default QFilePage;

const Tabs = styled.div`
  display: inline-flex; gap: 4px; padding: 3px;
  background: #F1F5F9; border-radius: 10px;
`;
const Tab = styled.button<{ $active: boolean }>`
  height: 32px; padding: 0 14px; border: none; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  background: ${(p) => (p.$active ? '#FFFFFF' : 'transparent')};
  color: ${(p) => (p.$active ? '#0F766E' : '#64748B')};
  box-shadow: ${(p) => (p.$active ? '0 1px 2px rgba(15,23,42,0.08)' : 'none')};
  transition: background 0.12s, color 0.12s;
  &:hover { color: #0F172A; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;

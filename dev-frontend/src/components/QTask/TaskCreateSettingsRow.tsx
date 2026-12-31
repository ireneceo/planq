// 업무 추가 폼의 «공개 범위 | 보안등급» 한 줄 — 칩 «공개·보안» 을 눌렀거나 기본값이 아닐 때만 그린다(TaskCreateForm 에서 분리, 동작 그대로).
import React, { useState } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import PlanQSelect from '../Common/PlanQSelect';
import VisibilityChip from '../Common/VisibilityChip';
import VisibilityChangeModal from '../Common/VisibilityChangeModal';
import { useSecurityLevelLabel } from '../Common/SecurityLevelBadge';
import { AddOptRow, AddOptField, AddOptLabel } from './taskCreateFormStyles';

type Vis = { vlevel: 'L1' | 'L2' | 'L3' | 'L4'; target_member_ids: number[] };
type Security = 'general' | 'internal' | 'confidential';

const TaskCreateSettingsRow: React.FC<{
  vis: Vis; setVis: React.Dispatch<React.SetStateAction<Vis>>;
  securityLevel: Security; setSecurityLevel: (v: Security) => void;
  projectId: number | null; projectName?: string;
  members: Array<{ user_id: number; name: string }>;
}> = ({ vis, setVis, securityLevel, setSecurityLevel, projectId, projectName, members }) => {
  const { t } = useTranslation('qtask');
  const secLabel = useSecurityLevelLabel();
  const [visOpen, setVisOpen] = useState(false);
  return (
    <>
      <AddOptRow data-opt-key="security" data-field="settings" data-testid="task-create-grid">
        <AddOptField data-field="visibility">
          <AddOptLabel>{t('visibility.label', '공개 범위')}</AddOptLabel>
          <AddVisChip data-testid="task-add-visibility" level={vis.vlevel} onClick={() => setVisOpen(true)} />
        </AddOptField>
        <AddOptField data-field="security">
          <AddOptLabel>{t('securityLevel.label', { ns: 'common', defaultValue: '보안등급' }) as string}</AddOptLabel>
          <PlanQSelect size="sm"
            value={{ value: securityLevel, label: secLabel(securityLevel) }}
            onChange={(v) => {
              const lv = (((v as { value?: string })?.value) || 'general') as Security;
              setSecurityLevel(lv);
              if (lv !== 'general' && vis.vlevel === 'L4') setVis((p) => ({ ...p, vlevel: 'L3' }));   // 외부 공유는 일반만(서버와 같은 규칙)
            }}
            options={(['general', 'internal', 'confidential'] as const).map((lv) => ({ value: lv, label: secLabel(lv) }))} />
        </AddOptField>
      </AddOptRow>
      <VisibilityChangeModal
        open={visOpen}
        current={vis.vlevel}
        currentProjectId={projectId ?? null}
        currentTargetMemberIds={vis.target_member_ids}
        canChooseL2
        // «특정 프로젝트» 는 이 업무가 들어갈 프로젝트다 — 프로젝트를 고른 뒤에만 고를 수 있다
        projects={projectId ? [{ id: projectId, name: projectName || '-' }] : []}
        members={members.map((m) => ({ user_id: m.user_id, name: m.name, role: 'member' }))}
        clients={[]}
        // 외부 공유(L4)는 업무를 만든 뒤 상세의 공유 창에서 — 만들기 전에는 링크가 없다
        hide={{ L4: true }}
        projectEmptyNote={t('visibility.projectEmptyCreate', '위 «프로젝트» 칸에서 먼저 프로젝트를 고르세요. 프로젝트 없이 좁히려면 «특정 멤버» 를 고르세요.') as string}
        onConfirm={({ level, targetMemberIds }) => {
          setVis({ vlevel: level, target_member_ids: level === 'L2' ? (targetMemberIds || []) : [] });
        }}
        onClose={() => setVisOpen(false)}
      />
    </>
  );
};

export default TaskCreateSettingsRow;

const AddVisChip = styled(VisibilityChip)`align-self:flex-start;margin:4px 0;`;

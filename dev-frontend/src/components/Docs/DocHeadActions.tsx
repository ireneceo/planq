// components/Docs/DocHeadActions.tsx — 문서 보기 머리의 액션 버튼 묶음 (2026-12-21 PostsPage 에서 뺌)
// 어느 버튼을 머리에 둘지는 부르는 쪽 술어 하나(shows)가 정한다 — 폰(D32 글자 버튼 1개) · 넓은 폭(머리 칸 폭 → fitHeadActions).
// 머리에 없는 문은 부르는 쪽이 ⋯ 맨 위에 넣는다(같은 문이 두 곳에 서지 않는다).
import { useTranslation } from 'react-i18next';
import AiActionButton from '../Common/AiActionButton';
import { DocFocusButton } from './docFocusMode';
import { EditBtn, IconActionBtn, PrimaryBtn, SignBtn } from './PostsPage.styles';

export type DocHeadKey = 'survey' | 'edit' | 'share' | 'sign' | 'ai-edit' | 'duplicate';
/** 버튼 겉폭 어림(px, 한국어 기준 + 영어 여유) — 머리에 몇 개 둘지 셀 때(fitHeadActions) */
export const DOC_HEAD_W: Record<DocHeadKey, number> = { survey: 90, edit: 80, share: 80, sign: 108, 'ai-edit': 104, duplicate: 36 };

export default function DocHeadActions({ kind, shows, isPhone, isClientViewer, focusOn, onFocusToggle, dupBusy,
  onSurveySend, onAiEdit, onEdit, onDuplicate, onShare, onSign }: {
  kind?: string | null; shows: (k: DocHeadKey) => boolean; isPhone: boolean; isClientViewer: boolean;
  focusOn: boolean; onFocusToggle: () => void; dupBusy: boolean;
  onSurveySend: () => void; onAiEdit: () => void; onEdit: () => void; onDuplicate: () => void; onShare: () => void; onSign: () => void;
}) {
  const { t } = useTranslation('qdocs');
  return (<>
                {/* «내용만 보기» — 폰은 글자 버튼 왼쪽, 넓은 폭은 복사 아이콘 옆(아이콘 묶음 · 글자 버튼 3개 계약 유지) */}
                {isPhone && <DocFocusButton view on={focusOn} onToggle={onFocusToggle} />}
                {/* AI 수정 — «AI 작성» 과 같은 ★ 버튼(AiActionButton)을 같은 줄 맨 앞에 (Irene 2026-10-11:
                    "별표 넣고 똑같이 헤더에 버튼이 있어야 하는 거 아니야? AI로 작성할 때처럼 수정도.")
                    ⋯ 메뉴 안에 두니 찾을 수 없었다. 같은 일을 하는 문을 두 곳에 두지 않는다 — 메뉴에서는 뺐다. */}
                {kind === 'survey' ? (
                  // 설문 — AI 수정 자리에 [보내기](밴드2 액션 3개 계약). 보내기는 멤버 이상만
                  shows('survey') && (
                    <EditBtn type="button" data-testid="post-survey-send" onClick={onSurveySend}
                      title={t('survey.sendHint', '고객에게 메일로 보내 응답을 받아요') as string} aria-label={t('survey.send', '보내기') as string}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 4 }}><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                      {t('survey.send', '보내기')}
                    </EditBtn>
                  )
                ) : shows('ai-edit') && (
                <AiActionButton size="filter" testId="post-ai-edit"
                  onClick={onAiEdit}
                  label={t('aiEdit.btn', 'Cue 수정') as string}
                  title={t('aiEdit.btnHint', 'Cue 에게 고칠 것을 말하면 수정안을 만들어 수정 전·후를 먼저 보여 줘요') as string} />
                )}
                {/* 고칠 수 없는 사람(고객 등)에게는 [편집] 을 내지 않는다 — 판정은 서버 can_edit(PUT 과 같은 술어).
                    서명 요청이 살아 있어 잠긴 문서도 같다 — 고치는 문은 서명 진행의 [고쳐서 다시 보내기] 하나다(2026-10-22, Irene:
                    "고쳐서 다시보내기를 눌러야 하면 위에 편집버튼이 없어야지"). 잠금은 서버 edit_locked(PUT 409 와 같은 함수) */}
                {shows('edit') && (
                <EditBtn type="button" data-testid="post-edit" onClick={onEdit}
                  title={t('edit', '편집') as string} aria-label={t('edit', '편집') as string}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 4 }}><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                  {t('edit', '편집')}
                </EditBtn>
                )}
                {/* 복사 — **아이콘만**(Irene). 밴드2 액션 3개 계약을 지키려고 글자를 빼고 title·aria 로 말한다. */}
                {!isClientViewer && (<>
                {shows('duplicate') && (
                <IconActionBtn
                  type="button"
                  data-testid="post-duplicate"
                  onClick={onDuplicate}
                  disabled={dupBusy}
                  title={t('duplicate.hint', { defaultValue: '이 문서를 복사해 새 문서로 시작 (서명·공유 링크는 복사되지 않습니다)' }) as string}
                  aria-label={t('duplicate.btn', { defaultValue: '복사' }) as string}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="9" y="9" width="13" height="13" rx="2"/>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
                  </svg>
                </IconActionBtn>
                )}
                {shows('share') && (
                <PrimaryBtn type="button" data-testid="post-share" onClick={onShare} title={t('share.headerHint', '외부 사람과 공유 — 링크 / 이메일 / 만료') as string}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 4 }}><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
                  {t('share.button', '공유')}
                </PrimaryBtn>
                )}
                {shows('sign') && (
                <SignBtn type="button" data-testid="post-sign" onClick={onSign} title={t('sign.headerHint', '서명자에게 이메일로 서명 요청') as string}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 4 }}><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>
                  {t('sign.button', '서명 받기')}
                </SignBtn>
                )}
                </>)}
  </>);
}

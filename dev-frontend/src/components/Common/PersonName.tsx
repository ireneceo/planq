// 사람 이름 → 사람 카드, 어느 화면에서나 한 벌 (2026-12-06)
//   Irene: «고객 이름이나 멤버 이름 여기저기 나오는 곳 다 찾아서 클릭하면 프로필 확인하게 다 연동 좀 해. 불편해»
//   usePersonPopover 는 화면마다 personNode 를 JSX 에 꽂아야 해서 30곳에 퍼뜨리면 빠지는 곳이 생긴다.
//   그래서 카드 상태는 이 파일의 작은 저장소 하나 + 앱 루트의 <PersonCardHost/> 하나(App.tsx — 탭·미러 두 트리 공통)가 들고,
//   화면은 이름 자리에 <PersonName userId={…} name={…}/> 만 쓴다.
//
//   - id 가 없으면(서버가 이름만 줌) 그냥 글자 — 지금과 같다(회귀 없음).
//   - 보는 사람이 고객(client)이면 그냥 글자 — 카드가 읽는 두 API(멤버 목록·고객 목록)가 직원 전용이라 «알 수 없음» 이 된다.
//   - 누르면 e.stopPropagation() — 이름이 놓인 행·카드가 대개 상세를 여는 자리라 카드만 뜨고 상세는 안 열려야 한다.
//   - <button> 이 아니라 role="button" 인 <span> — 행 자체가 <button> 인 곳(목록 행)에 넣어도 HTML 이 깨지지 않게.
import React, { useCallback, useEffect, useSyncExternalStore } from 'react';
import styled from 'styled-components';
import UserInfoPopover from './UserInfoPopover';
import NameCardViewDrawer from '../NameCard/NameCardViewDrawer';
import { useAuth } from '../../contexts/AuthContext';
import { isEnterAction } from '../../utils/imeKey';

interface PersonTarget { userId: number; clientId: number | null; bizId: number; anchorEl: HTMLElement | null; name: string | null }
interface PersonState { pop: PersonTarget | null; card: { userId: number; bizId: number } | null }

let state: PersonState = { pop: null, card: null };
const subs = new Set<() => void>();
const emit = (next: PersonState) => { state = next; subs.forEach((f) => f()); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const snapshot = () => state;

/** 같은 사람을 다시 누르면 닫는다(리스트 재클릭 토글과 같은 규칙) */
export function openPersonCard(t: PersonTarget) {
  const p = state.pop;
  if (p && p.userId === t.userId && p.clientId === t.clientId && p.anchorEl === t.anchorEl) { emit({ ...state, pop: null }); return; }
  emit({ ...state, pop: t });
}

/** 앱 루트에 한 번 — 카드와 명함 드로어 */
export const PersonCardHost: React.FC = () => {
  const s = useSyncExternalStore(subscribe, snapshot, snapshot);
  const { user } = useAuth();
  // 계정·워크스페이스가 바뀌면 떠 있던 카드를 닫는다(앞 워크스페이스 사람이 남지 않게)
  useEffect(() => { if (state.pop || state.card) emit({ pop: null, card: null }); }, [user?.id, user?.business_id]);
  const close = useCallback(() => emit({ ...state, pop: null }), []);
  return (
    <>
      {s.pop && (
        <UserInfoPopover open userId={s.pop.userId} clientId={s.pop.clientId} businessId={s.pop.bizId}
          anchorEl={s.pop.anchorEl} fallbackName={s.pop.name} onClose={close}
          onOpenCard={(uid) => emit({ pop: null, card: { userId: uid, bizId: s.pop!.bizId } })} />
      )}
      {s.card && <NameCardViewDrawer businessId={s.card.bizId} userId={s.card.userId} onClose={() => emit({ ...state, card: null })} />}
    </>
  );
};

/** 이 보는 사람이 사람 카드를 열 수 있는가 — 직원(대표·관리자·멤버)만 */
export function useCanOpenPerson(): boolean {
  const { user } = useAuth();
  return ['owner', 'admin', 'member'].includes(String(user?.business_role || ''));
}

interface Props {
  userId?: number | null;
  /** 계정 없는 고객(초대 전·직접 관리)은 고객 번호로 */
  clientId?: number | null;
  /** 생략하면 지금 워크스페이스 */
  bizId?: number | null;
  /** 보일 글자. children 을 주면 그것을 그린다 */
  name?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  testId?: string;
  title?: string;
}

const PersonName: React.FC<Props> = ({ userId, clientId, bizId, name, children, className, testId, title }) => {
  const { user } = useAuth();
  const canOpen = useCanOpenPerson();
  const biz = Number(bizId || user?.business_id || 0);
  const uid = Number(userId || 0);
  const cid = Number(clientId || 0);
  const label = children ?? name;
  if (!canOpen || !biz || (!uid && !cid)) return <>{label}</>;
  const open = (e: React.SyntheticEvent<HTMLElement>) => {
    e.stopPropagation();
    e.preventDefault();
    openPersonCard({ userId: uid, clientId: cid || null, bizId: biz, anchorEl: e.currentTarget, name: typeof label === 'string' ? label : null });
  };
  return (
    <NameHit role="button" tabIndex={0} className={className} data-testid={testId || 'person-name'} title={title}
      data-person-user={uid || undefined} data-person-client={cid || undefined}
      onClick={open}
      // 행이 mousedown 으로 끌기·선택을 시작하는 곳이 있다 — 이름 누르기는 행 동작이 아니다
      onMouseDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (isEnterAction(e) || e.key === ' ') open(e); }}>
      {label}
    </NameHit>
  );
};

export default PersonName;

/** 번역 문장 속 이름 자리 — t(key, { name: '\u0000' }) 로 받은 문장을 그 자리에서 갈라 이름 부품을 끼운다(문장 순서는 언어마다 다르다) */
export function withPersonName(text: string, node: React.ReactNode): React.ReactNode {
  const i = text.indexOf('\u0000');
  if (i < 0) return text;
  return <>{text.slice(0, i)}{node}{text.slice(i + 1)}</>;
}

/** 글자 모양은 부모 그대로 — 밑줄은 hover 때만 */
const NameHit = styled.span`
  cursor: pointer; min-width: 0; border-radius: 4px;
  overflow: hidden; text-overflow: ellipsis;
  &:hover { text-decoration: underline; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;

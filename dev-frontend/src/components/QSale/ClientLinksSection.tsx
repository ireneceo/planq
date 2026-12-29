// components/QSale/ClientLinksSection.tsx — 고객에 **연결된 것들**(업무·파일·프로젝트) 한 벌
//
// ★ 우측 패널(ClientPanel)과 전체 프로필(SaleDetailPage)이 **같은 것**을 쓴다.
//   각자 그리면 반드시 갈라진다 — 한쪽에만 해제 버튼이 생기거나, 한쪽만 새로고침을 안 한다
//   (memory feedback_copied_component_drifts_extract_shell).
//
// 연결·해제는 전부 **이미 있는 컬럼**을 쓴다. 새 테이블도 새 조인도 만들지 않았다:
//   업무   tasks.client_id        — PUT  /api/tasks/by-business/:biz/:id   { client_id }
//   파일   files.client_id        — PATCH /api/files/:biz/:id              { client_id }
//   프로젝트 project_clients      — POST /api/projects/:pid/clients        { client_id }
//                                   DELETE /api/projects/:pid/clients/:linkId  ← **행 id**다
//   (null 을 보내면 해제. 워크스페이스 소속은 서버가 같은 술어로 확인한다 — 400 invalid_client)
//
// ★ 2026-09-13 (Irene: *"Q note나 문서 등 고객이 연결되면 고객프로필에도 나와야 하는 거야."*)
//   **보여주는 것**을 두 가지 더한다 — 둘 다 읽기 전용이다:
//     노트  Q Note 세션    — GET /api/clients/:biz/:id/qnotes (q-note 브리지, `visibility <> 'L1'`)
//     정보  Q info 문서    — GET /api/businesses/:biz/kb/documents?client_id=N (이미 있는 필터)
//   왜 연결/해제 버튼이 없나: **연결하는 자리가 따로 있고 거기가 정본**이다.
//     노트는 만든 사람이 Q Note 에서 고객을 고른다(남의 개인 노트를 여기서 붙일 수 없다 — §5.8).
//     정보는 등록 폼에서 적용 범위를 고객으로 고른다(여기서 scope 를 바꾸면 프로젝트 문서가 망가진다).
//
// ★ 2026-12-29 (D137 · docs/LINK_SUGGEST_DESIGN.md) — Q docs 글도 고객에 붙는다: 표 post_clients.
//   **이름표일 뿐**이라 붙여도 보는 사람은 그대로다(고객 본인에게도 안 열린다). 볼 수 없는 문서는 목록에 오지 않는다.
//   아래 «연결 제안»(ClientLinkSuggestions)은 묻기만 한다 — 이름 단서로 저절로 붙이지 않는다.
import { useCallback, useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import { isTouchPrimary } from '../../utils/device';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../../contexts/AuthContext';
import { fetchClientFiles, updateFileMeta, type ClientFileRow } from '../../services/files';
import { tabStore } from '../../stores/tabStore';
import { fetchClientPosts, linkPost, unlinkPost } from '../../services/linkSuggest';
import ClientLinkSuggestions from './ClientLinkSuggestions';
import { SuggestError } from '../Common/linkSuggestUi';
import { orderProjectsForMe } from '../../utils/projectOrder';

type ProjectRow = { id: number; name: string; status?: string; link_id?: number };
type TaskRow = { id: number; title: string; status?: string };
type Kind = 'task' | 'file' | 'project' | 'post';
type Candidate = { id: number; label: string };

interface Props {
  businessId: number;
  clientId: number;
  /** 확인창에 적을 고객 이름 */
  clientName: string;
  /** 상세 응답의 projects (link_id 포함 — 연결을 푸는 문이 그 행 id 를 받는다) */
  projects: ProjectRow[];
  /** 연결이 바뀌면 부모가 상세·히스토리를 다시 읽는다 */
  onChanged?: () => void;
  onOpenTask?: (id: number) => void;
  onOpenProject?: (id: number) => void;
  /** 읽기 전용(권한 없음)이면 연결/해제 컨트롤을 감춘다 */
  canEdit?: boolean;
}

export default function ClientLinksSection({
  businessId, clientId, clientName, projects, onChanged, onOpenTask, onOpenProject, canEdit = true,
}: Props) {
  const { t } = useTranslation('qsale');
  const label = (key: string, dv: string) => t(key, { defaultValue: dv }) as string;

  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [files, setFiles] = useState<ClientFileRow[]>([]);
  // null = Q docs 를 볼 수 없는 사람 → 칸을 그리지 않는다
  const [posts, setPosts] = useState<Array<{ id: number; title: string }> | null>(null);
  const [failed, setFailed] = useState(false);
  // 읽기 전용 — 고객에 연결된 Q Note 회의록 · Q info 정보
  const [qnotes, setQnotes] = useState<Array<{ id: number; title: string }>>([]);
  const [infos, setInfos] = useState<Array<{ id: number; title: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const [adding, setAdding] = useState<Kind | null>(null);
  const [q, setQ] = useState('');
  const [cands, setCands] = useState<Candidate[]>([]);
  const [searching, setSearching] = useState(false);
  const timerRef = useRef<number | null>(null);

  const loadLinked = useCallback(async () => {
    if (!businessId || !clientId) { setTasks([]); setFiles([]); setPosts(null); setQnotes([]); setInfos([]); return; }
    setLoading(true);
    try {
      const [tr, fr, nr, ir, pr] = await Promise.all([
        apiFetch(`/api/tasks/by-business/${businessId}?client_id=${clientId}&limit=100`)
          .then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetchClientFiles(businessId, clientId),
        // q-note 가 죽어 있어도 고객 화면은 떠야 한다 — 실패는 빈 목록
        apiFetch(`/api/clients/${businessId}/${clientId}/qnotes?limit=50`)
          .then((r) => (r.ok ? r.json() : null)).catch(() => null),
        apiFetch(`/api/businesses/${businessId}/kb/documents?client_id=${clientId}&limit=50`)
          .then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetchClientPosts(businessId, clientId),
      ]);
      setPosts(pr);
      setQnotes((Array.isArray(nr?.data) ? nr.data : [])
        .map((x: { id: number; title?: string | null }) => ({ id: Number(x.id), title: String(x.title || '') })));
      setInfos((Array.isArray(ir?.data) ? ir.data : [])
        .map((x: { id: number; title?: string | null }) => ({ id: Number(x.id), title: String(x.title || '') })));
      const rows = Array.isArray(tr?.data) ? tr.data : [];
      setTasks(rows.map((x: { id: number; title?: string; status?: string }) => ({
        id: Number(x.id), title: String(x.title || ''), status: x.status,
      })));
      setFiles(fr);
    } catch { setTasks([]); setFiles([]); setPosts(null); setQnotes([]); setInfos([]); }
    finally { setLoading(false); }
  }, [businessId, clientId]);

  useEffect(() => { void loadLinked(); }, [loadLinked]);

  const afterChange = useCallback(async () => {
    setAdding(null); setQ(''); setCands([]);
    await loadLinked();
    onChanged?.();
  }, [loadLinked, onChanged]);

  // 후보 검색 — 종류마다 다른 문을 쓴다. 이미 붙어 있는 것은 후보에서 뺀다(다시 붙일 수 없다).
  const searchCands = useCallback(async (kind: Kind, query: string) => {
    setSearching(true);
    try {
      if (kind === 'task') {
        const r = await apiFetch(
          `/api/tasks/by-business/${businessId}/search?q=${encodeURIComponent(query)}&limit=8`,
        );
        const j = r.ok ? await r.json().catch(() => null) : null;
        const rows = Array.isArray(j?.data) ? j.data : [];
        const have = new Set(tasks.map((x) => x.id));
        setCands(rows
          .map((x: { id: number; title?: string }) => ({ id: Number(x.id), label: String(x.title || '') }))
          .filter((x: Candidate) => !have.has(x.id)));
        return;
      }
      if (kind === 'file') {
        // 파일 목록에는 이름 검색 필터가 없다 — 최근 것을 받아 여기서 거른다(자료는 보통 방금 올린 것이다)
        const r = await apiFetch(`/api/files/${businessId}?limit=100`);
        const j = r.ok ? await r.json().catch(() => null) : null;
        const rows = Array.isArray(j?.data) ? j.data : [];
        const needle = query.trim().toLowerCase();
        const have = new Set(files.map((x) => x.id));
        setCands(rows
          .filter((x: { client_id?: number | null }) => !x.client_id)
          .map((x: { id: number; file_name?: string }) => ({ id: Number(x.id), label: String(x.file_name || '') }))
          .filter((x: Candidate) => !have.has(x.id) && (!needle || x.label.toLowerCase().includes(needle)))
          .slice(0, 8));
        return;
      }
      if (kind === 'post') {
        const r = await apiFetch(`/api/posts?business_id=${businessId}&limit=20&q=${encodeURIComponent(query.trim())}`);
        const j = r.ok ? await r.json().catch(() => null) : null;
        const have = new Set((posts || []).map((x) => x.id));
        setCands((Array.isArray(j?.data) ? j.data : [])
          .map((x: { id: number; title?: string }) => ({ id: Number(x.id), label: String(x.title || '') }))
          .filter((x: Candidate) => !have.has(x.id)).slice(0, 8));
        return;
      }
      const r = await apiFetch(`/api/projects?business_id=${businessId}`);
      const j = r.ok ? await r.json().catch(() => null) : null;
      const rows = Array.isArray(j?.data) ? orderProjectsForMe(j.data as Array<{ id: number; name?: string }>) : [];   // 별 먼저(2026-10-23)
      const needle = query.trim().toLowerCase();
      const have = new Set(projects.map((p) => p.id));
      setCands(rows
        .map((x: { id: number; name?: string }) => ({ id: Number(x.id), label: String(x.name || '') }))
        .filter((x: Candidate) => !have.has(x.id) && (!needle || x.label.toLowerCase().includes(needle)))
        .slice(0, 8));
    } catch { setCands([]); }
    finally { setSearching(false); }
  }, [businessId, tasks, files, projects, posts]);

  // 입력은 250ms 모아서 친다 — 글자마다 서버를 때리지 않는다
  useEffect(() => {
    if (!adding) return undefined;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => { void searchCands(adding, q); }, 250);
    return () => { if (timerRef.current) window.clearTimeout(timerRef.current); };
  }, [adding, q, searchCands]);

  // autosave-exempt: 연결·해제는 **액션**이다(고르는 순간이 곧 결과). 입력 칸이 아니라 버튼이라
  //   ✓ 뱃지를 붙일 자리가 없고, 되돌리기는 바로 옆의 해제 버튼이다. 결과는 목록이 다시 그려지며 보인다.
  const link = async (kind: Kind, targetId: number) => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try {
      if (kind === 'task') {
        await apiFetch(`/api/tasks/by-business/${businessId}/${targetId}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ client_id: clientId }),
        });
      } else if (kind === 'file') {
        await updateFileMeta(businessId, `direct-${targetId}`, { client_id: clientId });
      } else if (kind === 'post') {
        await linkPost(businessId, clientId, targetId, 'manual');
      } else {
        await apiFetch(`/api/projects/${targetId}/clients`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ client_id: clientId }),
        });
      }
      await afterChange();
    } catch { setFailed(true); } finally { setBusy(false); }
  };

  // autosave-exempt: 위 link 와 같은 이유 — 해제도 액션 버튼이다(누르는 순간이 곧 결과).
  const unlink = async (kind: Kind, targetId: number, linkId?: number) => {
    if (busy) return;
    setBusy(true); setFailed(false);
    try {
      if (kind === 'task') {
        await apiFetch(`/api/tasks/by-business/${businessId}/${targetId}`, {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ client_id: null }),
        });
      } else if (kind === 'file') {
        await updateFileMeta(businessId, `direct-${targetId}`, { client_id: null });
      } else if (kind === 'post') {
        await unlinkPost(businessId, clientId, targetId);
      } else if (linkId) {
        // ★ 고객 id 가 아니라 **연결 행 id**다 (DELETE /api/projects/:pid/clients/:linkId)
        await apiFetch(`/api/projects/${targetId}/clients/${linkId}`, { method: 'DELETE' });
      }
      await afterChange();
    } catch { setFailed(true); } finally { setBusy(false); }
  };

  const openAdd = (kind: Kind) => {
    if (adding === kind) { setAdding(null); setQ(''); setCands([]); return; } // 재클릭 토글
    // 찾기는 아래 입력 효과 한 곳이 한다 — 여기서도 부르면 목록이 떴다 사라졌다 다시 떠 그사이 누른 것이 헛눌린다
    setAdding(kind); setQ(''); setCands([]); setSearching(true);
  };

  const group = (
    kind: Kind,
    title: string,
    rows: Array<{ id: number; label: string; linkId?: number }>,
    onOpen?: (id: number) => void,
  ) => (
    <Group>
      <GroupHead>
        <GroupTitle>{title}</GroupTitle>
        <Count>{rows.length}</Count>
        {canEdit && (
          <AddBtn type="button" data-testid={`client-link-add-${kind}`}
            aria-expanded={adding === kind} onClick={() => openAdd(kind)}>
            {adding === kind ? label('links.close', '닫기') : label('links.add', '연결')}
          </AddBtn>
        )}
      </GroupHead>

      {rows.length === 0 ? (
        <Empty>{label(`links.empty.${kind}`, '연결된 항목이 없습니다')}</Empty>
      ) : (
        <Chips>
          {rows.map((r) => (
            <Chip key={r.id} $clickable={!!onOpen}>
              <ChipName type="button" disabled={!onOpen} onClick={() => onOpen?.(r.id)} title={r.label}>
                {r.label || label('links.untitled', '(제목 없음)')}
              </ChipName>
              {canEdit && (
                <ChipX type="button" disabled={busy}
                  data-testid={`client-link-remove-${kind}-${r.id}`}
                  aria-label={label('links.unlink', '연결 해제')}
                  title={label('links.unlink', '연결 해제')}
                  onClick={() => void unlink(kind, r.id, r.linkId)}>×</ChipX>
              )}
            </Chip>
          ))}
        </Chips>
      )}

      {adding === kind && (
        <AddBox>
          <SearchBox value={q} onChange={(e) => setQ(e.target.value)} autoFocus={!isTouchPrimary()}
            placeholder={label(`links.search.${kind}`, '이름으로 찾기')}
            aria-label={label(`links.search.${kind}`, '이름으로 찾기')} />
          {searching ? (
            <Hint>{label('links.searching', '찾는 중…')}</Hint>
          ) : cands.length === 0 ? (
            <Hint>{label('links.noResult', '연결할 수 있는 것이 없습니다')}</Hint>
          ) : (
            <CandList>
              {cands.map((c) => (
                <CandBtn key={c.id} type="button" disabled={busy}
                  data-testid={`client-link-pick-${kind}-${c.id}`}
                  onClick={() => void link(kind, c.id)}>
                  {c.label || label('links.untitled', '(제목 없음)')}
                </CandBtn>
              ))}
            </CandList>
          )}
        </AddBox>
      )}
    </Group>
  );

  // 읽기 전용 그룹 — 연결/해제 컨트롤 없이 "무엇이 연결돼 있나" 만 보여준다.
  //   빈 목록에는 **왜 비었는지**를 적는다 — "없다" 와 "못 본다" 는 사용자에게 구별되지 않는다.
  const roGroup = (
    kind: 'qnote' | 'info',
    title: string,
    rows: Array<{ id: number; title: string }>,
    onOpen: (id: number) => void,
  ) => (
    <Group data-testid={`client-links-${kind}`}>
      <GroupHead>
        <GroupTitle>{title}</GroupTitle>
        <Count>{rows.length}</Count>
      </GroupHead>
      {rows.length === 0 ? (
        <Empty>{label(`links.empty.${kind}`, '연결된 항목이 없습니다')}</Empty>
      ) : (
        <Chips>
          {rows.map((r) => (
            <Chip key={r.id} $clickable>
              <ChipName type="button" title={r.title}
                data-testid={`client-link-open-${kind}-${r.id}`}
                onClick={() => onOpen(r.id)}>
                {r.title || label('links.untitled', '(제목 없음)')}
              </ChipName>
            </Chip>
          ))}
        </Chips>
      )}
    </Group>
  );

  return (
    <Wrap data-testid="client-links">
      {loading && <Hint>{label('links.loading', '불러오는 중…')}</Hint>}
      {group('task', label('links.tasks', '업무'),
        tasks.map((x) => ({ id: x.id, label: x.title })), onOpenTask)}
      {group('file', label('links.files', '파일'),
        files.map((x) => ({ id: x.id, label: x.file_name })))}
      {posts && group('post', label('links.posts', '문서'),
        posts.map((x) => ({ id: x.id, label: x.title })), (id) => tabStore.openInNewTab(`/docs?post=${id}`))}
      {group('project', label('links.projects', '프로젝트'),
        projects.map((p) => ({ id: p.id, label: p.name, linkId: p.link_id })), onOpenProject)}
      {/* 아래 둘은 **읽기 전용**이다 — 연결은 각자의 정본 자리에서 한다(파일 상단 주석). */}
      {roGroup('qnote', label('links.qnotes', '노트'), qnotes,
        (id) => tabStore.openInNewTab(`/notes/${id}`))}
      {roGroup('info', label('links.infos', '정보'), infos,
        (id) => tabStore.openInNewTab(`/info?doc=${id}`))}
      {failed && <SuggestError role="alert">{label('linkSuggest.failed', '연결하지 못했어요. 잠시 후 다시 해 주세요.')}</SuggestError>}
      {canEdit && (
        <ClientLinkSuggestions businessId={businessId} clientId={clientId} clientName={clientName}
          refreshKey={(posts || []).map((x) => x.id).join(',')} onLinked={() => void afterChange()} />
      )}
    </Wrap>
  );
}

const Wrap = styled.div`display: flex; flex-direction: column; gap: 14px;`;
const Group = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const GroupHead = styled.div`display: flex; align-items: center; gap: 6px;`;
const GroupTitle = styled.div`font-size: 0.75rem; font-weight: 700; color: #475569;`;
const Count = styled.span`
  font-size: 0.6875rem; font-weight: 700; color: #64748B;
  background: #F1F5F9; border-radius: 999px; padding: 1px 7px;
`;
/* 보조 액션 — 36px 컨트롤 높이 규격(반응형 기본 원칙 2) */
const AddBtn = styled.button`
  margin-left: auto; min-height: 36px; padding: 0 10px;
  font-size: 0.75rem; font-weight: 600; color: #0F766E;
  background: #fff; border: 1px solid #CBD5E1; border-radius: 8px; cursor: pointer;
  &:hover { background: #F8FAFC; }
`;
const Chips = styled.div`display: flex; flex-wrap: wrap; gap: 6px;`;
const Chip = styled.span<{ $clickable: boolean }>`
  display: inline-flex; align-items: center; max-width: 100%;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 999px;
  padding: 2px 4px 2px 10px;
`;
const ChipName = styled.button`
  max-width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 0.75rem; color: #0F172A; background: none; border: none; padding: 0;
  cursor: ${(p) => (p.disabled ? 'default' : 'pointer')};
  &:hover { text-decoration: ${(p) => (p.disabled ? 'none' : 'underline')}; }
`;
const ChipX = styled.button`
  margin-left: 4px; width: 20px; height: 20px; line-height: 1;
  font-size: 0.875rem; color: #94A3B8;
  background: none; border: none; border-radius: 999px; cursor: pointer;
  &:hover { background: #E2E8F0; color: #475569; }
`;
const Empty = styled.div`font-size: 0.75rem; color: #94A3B8;`;
const Hint = styled.div`font-size: 0.75rem; color: #94A3B8; padding: 2px 0;`;
const AddBox = styled.div`
  display: flex; flex-direction: column; gap: 6px;
  padding: 8px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px;
`;
const SearchBox = styled.input`
  min-height: 36px; padding: 0 10px; font-size: 0.8125rem;
  background: #fff; border: 1px solid #CBD5E1; border-radius: 8px;
  &:focus { outline: 2px solid #99F6E4; outline-offset: -1px; }
`;
const CandList = styled.div`display: flex; flex-direction: column; gap: 2px; max-height: 180px; overflow-y: auto;`;
const CandBtn = styled.button`
  text-align: left; min-height: 36px; padding: 0 10px;
  font-size: 0.8125rem; color: #0F172A;
  background: #fff; border: 1px solid transparent; border-radius: 8px; cursor: pointer;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  &:hover { background: #F0FDFA; border-color: #5EEAD4; }
`;

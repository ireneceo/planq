// Q knowledge — 워크스페이스 지식 베이스. Cue / aiGenerate / Q note 가 참조하는 RAG 소스.
//
// 30년차 UX 원칙 (사이클 P1 재구성):
//   - 헤더: "+ 새 지식 등록" 버튼 1개만
//   - 필터 영역: 검색 + scope/project/client 필터 + CSV 다운로드
//   - 등록 모달: 탭 4개 (직접 입력 / 파일 업로드 / 기존 파일 / 기존 문서)
//   - 진짜 1줄 리스트 + 우측 DetailDrawer
//   - 카운트 0 카테고리 자동 숨김
import React, { useEffect, useMemo, useState, useCallback, useRef } from 'react';
import { richHtmlForView } from '../../utils/sanitizeHtml';
import { saveLocalFile } from '../../services/downloadManager';
import { useSearchParams } from 'react-router-dom';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { fetchMembers } from '../../services/memberList';
import { useVisibilityRefresh } from '../../hooks/useVisibilityRefresh';
import AttachThumb from '../../components/Common/AttachThumb';
import DetailFallback from '../../components/Common/DetailFallback';
import CategoryTree, { Split, MainArea } from '../../components/Common/CategoryTree';
import KbCategoryPicker from './KbCategoryPicker';
import type { DetailStatus } from '../../hooks/useDetailResource';
import { findOtherWorkspaceOf } from '../../utils/workspaceMatch';
import { joinRoom, leaveRoom, onSocket } from '../../services/socket';
import PageShell from '../../components/Layout/PageShell';
import HelpDot from '../../components/Common/HelpDot';
import EmptyState from '../../components/Common/EmptyState';
import FilteredEmpty from '../../components/Common/FilteredEmpty';
import PlanQSelect, { type PlanQSelectOption } from '../../components/Common/PlanQSelect';
import ListSortSelect, { sortRows, LIST_SORT_DEFAULT, type ListSortKey } from '../../components/Common/ListSortSelect';
import SecurityLevelBadge, { useSecurityLevelLabel } from '../../components/Common/SecurityLevelBadge';
import SearchBox from '../../components/Common/SearchBox';
// ★ 목록 행·값 셀은 **프로젝트>정보 탭과 같은 한 벌**을 쓴다 (components/Knowledge/kbListShell).
//   여기서 다시 선언하면 두 화면이 갈라진다 — 2026-09-13 에 실제로 갈라져 있었다.
import {
  catLabel, useCopy, KbDocRow, List,
  SecretBtn, SecretCell, LinkRow, ValueLink,
} from '../../components/Knowledge/kbListShell';
import DetailDrawer from '../../components/Common/DetailDrawer';
import ShareModal from '../../components/Common/ShareModal';
import AttachmentField from '../../components/Common/AttachmentField';
import RichEditor from '../../components/Common/RichEditor';
import { useImageLightbox } from '../../components/Common/ImageLightbox';
// 가로 Tabs 폐지 — 좌측 카테고리 트리로 변경 (Q file 과 같은 패턴)
import ConfirmDialog from '../../components/Common/ConfirmDialog';
import CreateDrawer from '../../components/Common/CreateDrawer';
import KbAiIngestModal from './KbAiIngestModal';
import KbCsvIngestModal from './KbCsvIngestModal';
import {
  listKnowledge, fetchPersonalKb, createKnowledge, deleteKnowledge, updateKnowledge,
  uploadKnowledgeFile, updateKbSecurityLevel, type KbSecurityLevel,
  listKbCategories, createKbShareBundle,
  LEGACY_KB_CATEGORIES,
  type KbDocumentRow, type KbCategory, type KbScope, type KbVlevel, type KbCategoryRow,
} from '../../services/knowledge';
import { mapApiError } from '../../utils/apiError';
import { useFileDownload } from '../../hooks/useFileDownload';
import { apiFetch } from '../../contexts/AuthContext';
import { listProjects, listWorkspaceClients, type ApiProject, type WorkspaceClientRow } from '../../services/qtalk';
import { fetchWorkspaceFiles, uploadMyFile, formatBytes, type ProjectFile } from '../../services/files';
import { fetchPosts, type PostRow } from '../../services/posts';
import { withLinkedKb } from '../../components/Knowledge/kbLinked';
import ProjectRefsField from '../../components/Common/ProjectRefsField';
import VisibilityField, { serializeVisibility, parseVisibility, type VisibilityValue } from '../../components/Common/VisibilityField';
import AiActionButton from '../../components/Common/AiActionButton';
import OverflowMenu from '../../components/Common/OverflowMenu';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import TrashDrawer from '../../components/Trash/TrashDrawer';
import TrashButton from '../../components/Trash/TrashButton';
import { isEnterAction } from '../../utils/imeKey';
import { formatDay, formatDayTime } from '../../utils/dateFormat';
import { CtaPlus, phoneIconOnly } from '../../components/Common/headerCta';
import { pickableMembers } from '../../utils/pickableMembers';
import { richTextViewCss } from '../../styles/richTextCss';

// N+64 — 옛 ENUM 6 (i18n cat.{key} 라벨 보유, fallback 표시용). 자유 카테고리는 string 그대로.
const CATEGORIES: KbCategory[] = [...LEGACY_KB_CATEGORIES];
const SCOPES: KbScope[] = ['workspace', 'project', 'client'];
// 사용자 정의 항목 타입
const COL_TYPE_DEFAULT_LABEL: Record<string, string> = {
  text: '텍스트', longtext: '긴 텍스트', number: '숫자', date: '날짜',
  url: 'URL', email: '이메일', phone: '전화', select: '단일 선택',
  checkbox: '체크', secret: '시크릿',
};

interface KbDetail extends KbDocumentRow {
  body?: string | null;  // N+65 — KbDocumentRow.body 와 type 정합 (null 허용)
  file_name?: string | null;
  file_size?: number | null;
  uploaded_by?: number;
  chunks?: { id: number; chunk_index: number; section_title: string | null; token_count: number }[];
  attached_files?: { id: number; file_name: string; file_size: number; mime_type: string | null; storage_provider: string; external_url: string | null; preview_url?: string }[];
  attached_posts?: { id: number; title: string; project_id: number | null; category: string | null }[];
  // #284 ⑤ — 이 정보가 **어느 문서/파일에서 왔는지**. 서버가 메타까지 같이 준다(제목 없이는 열 수 없다).
  source_post?: { id: number; title: string; project_id: number | null; category: string | null } | null;
  source_file?: { id: number; file_name: string; file_size: number; mime_type: string | null; storage_provider: string; external_url: string | null; preview_url?: string } | null;
}

const formatDateSafe = (input: string | number | Date | null | undefined, kind: 'date' | 'datetime' = 'datetime'): string => {
  if (!input) return '—';
  const d = new Date(input);
  if (isNaN(d.getTime())) return '—';
  return kind === 'date' ? formatDay(d, { year: 'always' }) : formatDayTime(d, { year: 'always' });
};

// N+30 — 개인 보관함 통합용 props. mode='personal' 시 fetchPersonalKb (본인 + scope='private') 호출
// + PageShell wrapping 차단 (embedded). 옛 호출처 (Q info 메뉴) 는 props 안 전달 → workspace 모드 그대로.
// mode='project' — 프로젝트>정보 탭이 이 본체를 얹는다(2026-10-29, Irene «프로젝트>정보 탭 기능이 왜 Q info 랑 달라?»).
//   옛 ProjectKnowledgeTab 은 축소판을 베껴 그려 항목(링크·시크릿)·편집·CSV·휴지통이 없었다.
//   바뀌는 것은 ①목록 범위(그 프로젝트) ②새로 만드는 것의 기본 공개 범위(이 프로젝트) ③범위 필터 숨김 ④URL(?doc·?prefill) 안 읽음.
interface KnowledgePageProps {
  embedded?: boolean;
  mode?: 'workspace' | 'personal' | 'project';
  projectId?: number;
  /** project 모드 — 프로젝트의 워크스페이스. 없으면 로그인 창의 워크스페이스 */
  businessIdOverride?: number;
}


/* -----------------------------------------------------------------------------
   #408 - 지운 항목을 **되돌릴 자리**.

   Irene: *"모르고 인포에 있는 타임인터넷 정보를 삭제했어. ... 삭제해도 되돌리기 있어야
   하는 거 아니야? 모르고 삭제한 거 다시 돌려주라."*

   ★ 값은 사실 지워지지 않고 있었다. 저장 라우트가 custom_values 를 **머지**하므로
     (routes/kb.js - `{ ...existing, ...req.body.custom_values }`) 프론트가 키를 빼고 보내도
     DB 에는 그대로 남는다. 실제로 운영 doc#36 "TIME Internet" 에서 지워진 값 2개를
     고아 키로 찾아냈다(2026-09-09). 앞선 판단 "어디에도 없다" 는 틀렸다 -
     custom_columns 만 보고 custom_values 를 안 봤기 때문이다.
   -> 없었던 것은 저장이 아니라 **그 값을 다시 꺼낼 화면**이다. 그것을 만든다.

   지울 때 정의(이름·형식)를 `__removed_cols` 에 적어 두고 값은 남긴다.
   ★ 표시 경로는 전부 custom_columns 를 순회한다(리스트·검색·공개 페이지) - 지운 항목은
     그 어디에도 안 나오고 오직 아래 "삭제된 항목" 에만 보인다.
   ----------------------------------------------------------------------------- */
export const KB_RESERVED_VALUE_KEYS = new Set(['auto_indexed', '__removed_cols']);

type RemovedColMeta = { id: string; name?: string; type?: string; removed_at?: string };

/** 이름을 못 살릴 때의 임시 이름 - id 접미사. **추론이라는 사실을 화면이 같이 말한다.** */
function inferNameFromColId(id: string): string {
  const tail = id.includes('_') ? id.slice(id.indexOf('_') + 1) : id;
  return tail || id;
}

/**
 * 되돌릴 수 있는 항목 = custom_values 에 값은 있는데 custom_columns 에 없는 키.
 * 예약키는 뺀다. 지운 정의가 있으면 그 이름·형식을 쓰고, 없으면(이 기능 이전 데이터) 추론한다.
 */
function collectRemovedCols(
  cols: Array<{ id: string }>,
  values: Record<string, unknown> | null | undefined,
  secretSet: string[] = [],
): Array<{ id: string; name: string; type: string; value: string; inferred: boolean }> {
  // 지운 비밀 칸은 값이 응답에 없다(서버가 암호화 — 2026-12-14) — «값 있음» 만 secret_set 으로 와서 가린 채 보인다
  const vals: Record<string, unknown> = { ...((values && typeof values === 'object') ? (values as Record<string, unknown>) : {}) };
  for (const id of secretSet) if (!(id in vals)) vals[id] = '••••••';
  const meta = Array.isArray(vals.__removed_cols) ? (vals.__removed_cols as RemovedColMeta[]) : [];
  const live = new Set(cols.map(c => c.id));
  return Object.keys(vals)
    .filter(k => !KB_RESERVED_VALUE_KEYS.has(k) && !live.has(k))
    .filter(k => String(vals[k] ?? '').trim() !== '')
    .map(k => {
      const m = meta.find(x => x && x.id === k);
      return {
        id: k,
        name: (m && m.name) ? m.name : inferNameFromColId(k),
        type: (m && m.type) ? m.type : 'text',
        value: String(vals[k]),
        inferred: !(m && m.name),
      };
    });
}

const KnowledgePage: React.FC<KnowledgePageProps> = ({ embedded = false, mode = 'workspace', projectId, businessIdOverride }) => {
  const { t } = useTranslation('knowledge');
  const isPhone = useMediaQuery('(max-width: 640px)');   // PageShell 이 액션을 머리줄 아래로 내리는 폭과 같은 질의
  const { t: tErr } = useTranslation('errors');
  const secLabel = useSecurityLevelLabel();  // D4 #62 보안등급 라벨
  const { user } = useAuth();
  const businessId = businessIdOverride ?? (user?.business_id ? Number(user.business_id) : null);
  const projectMode = mode === 'project' && !!projectId;
  // 등록 창 기본값 — 프로젝트 탭에서 만들면 «이 프로젝트» 공개(L2_project). 창 안에서 바꿀 수 있다(Q info 와 같은 창).
  const projectDraftDefaults = projectMode
    ? { scope: 'project' as KbScope, project_id: projectId as number | null, vlevel: 'L2' as KbVlevel }
    : {};

  // ─── 리스트 + 필터 상태 ───
  // 원본·첨부 파일 다운로드 — 인증 fetch + 진행 표시 (링크 방식은 401)
  const dl = useFileDownload();
  const [docs, setDocs] = useState<KbDocumentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCat, setActiveCat] = useState<KbCategory | 'all'>('all');
  const [activeScope, setActiveScope] = useState<KbScope | 'all'>(projectMode ? 'project' : 'all');
  const [activePolicy, setActivePolicy] = useState<'all' | 'all_members' | 'owner_only'>('all');
  // 기본 작성일 최신순 — 고친 글이 맨 위로 튀지 않게(2026-10-06). 규칙은 ListSortSelect 한 벌.
  const [sortKey, setSortKey] = useState<ListSortKey>(LIST_SORT_DEFAULT);
  // 선택 모드 — 대량 삭제 (Q file 패턴 통일)
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [activeProject, setActiveProject] = useState<number | null>(projectMode ? projectId! : null);
  const [activeClient, setActiveClient] = useState<number | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // ─── DetailDrawer ───
  const [detailId, setDetailId] = useState<number | null>(null);
  const [detail, setDetail] = useState<KbDetail | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  // N+93 — 다건/카테고리 공유 번들 (#6)
  const [bundleSharing, setBundleSharing] = useState(false);
  const [bundleShare, setBundleShare] = useState<{ url: string; count: number | null; label: string } | null>(null);
  const [bundleCopied, setBundleCopied] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailStatus, setDetailStatus] = useState<DetailStatus>('idle');
  // Q6 — 다른 워크스페이스 문서를 id 로 열었을 때 그 워크스페이스(전환 안내용)
  const [docOtherBiz, setDocOtherBiz] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  // ★ 2026-09-08 운영 신고 #408 (Irene: "모르고 인포에 있는 타임인터넷 정보를 삭제했어.
  //   삭제할 때 더 그냥 삭제되네? 데이터들 삭제할 때 물어보고 삭제해도 되돌리기 있어야 하는 거 아니야?")
  //   항목 × 는 **항목과 그 값을 같이** 지우고 곧바로 자동저장한다. 값은 custom_values(JSON)
  //   안에 있어서 휴지통도 없고 감사 기록에도 옛 값이 안 남는다 — 즉 **되돌릴 자리가 없다**.
  //   실제로 그렇게 사라진 자료를 운영 DB·휴지통·당일 백업에서 못 찾았다.
  //   → 값이 들어 있는 항목만 확인을 받는다. 빈 항목은 종전대로 바로 지운다(실수 정정에 마찰 X).
  //   ★ 지우는 동작 자체를 담는다 — `saveCols` 는 렌더 스코프 안에 있어서 다이얼로그에서
  //     못 부른다. 삭제 로직을 여기 한 번 더 적으면 두 벌이 되어 반드시 갈라진다.
  const [confirmRemoveCol, setConfirmRemoveCol] = useState<{ name: string; value: string; run: () => void } | null>(null);
  // 되돌릴 자리에서의 **완전 삭제** - 이번에는 정말 되돌릴 수 없다(머지 저장이라 서버가 키를 지워야 한다).
  const [confirmPurgeCol, setConfirmPurgeCol] = useState<{ name: string; value: string; run: () => void } | null>(null);
  // ★ 목록을 못 불러온 것과 "자료가 없는 것" 은 다른 상태다. 여태는 실패해도 빈 상태가 떠서
  //   사용자가 **자료가 사라졌다** 고 읽었다(운영 500 재현으로 실측).
  const [loadError, setLoadError] = useState<string | null>(null);
  const [catError, setCatError] = useState<string | null>(null);  // 상세 패널 카테고리 저장 에러 노출 (silent catch 제거)
  // 삭제·공유 등 액션 실패를 사용자에게 노출 (옛 silent catch 제거 — "안 됨" 무피드백 회귀 차단)
  const [actionError, setActionError] = useState<string | null>(null);
  useEffect(() => {
    if (!actionError) return;
    const timer = setTimeout(() => setActionError(null), 5000);
    return () => clearTimeout(timer);
  }, [actionError]);

  // ─── 새 지식 등록 모달 (사이클 P3 — 단일 폼) ───
  const [modalOpen, setModalOpen] = useState(false);
  // 휴지통 — 2026-09-22 전엔 Q info 에 여는 문이 없었다(지운 정보는 Q docs 휴지통에서만 되살릴 수 있었다)
  const [trashOpen, setTrashOpen] = useState(false);
  // N+42 — Q Note 정리하기 → 지식 등록 prefill (?prefill=encodedText 으로 진입)
  const [searchParams, setSearchParams] = useSearchParams();
  const prefillAppliedRef = useRef(false);
  // ─── KB-Ingest 사이클 (2026-05-05) — AI 자동 추가 + CSV 일괄 업로드 ───
  const [aiIngestOpen, setAiIngestOpen] = useState(false);
  const [csvIngestOpen, setCsvIngestOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    title: '', body: '',
    category: 'manual' as KbCategory, categories: ['manual'] as KbCategory[], scope: 'workspace' as KbScope,
    project_id: null as number | null, client_id: null as number | null,
    // Q info — 사용자 정의 항목
    custom_columns: [] as Array<{ id: string; name: string; type: string; show_in_list: boolean }>,
    custom_values: {} as Record<string, string>,
    // 권한 (legacy)
    read_policy: 'all' as 'all' | 'owner',
    client_ids: [] as number[],
    // N+64 — 통합 visibility (L3 default = 워크스페이스 전체)
    vlevel: 'L3' as KbVlevel,
    target_member_ids: [] as number[],
    // 보안등급 — 만들 때부터 고른다(2026-12-01 Irene «입력할 때부터 나와야 해»)
    security_level: 'general' as KbSecurityLevel,
    ...projectDraftDefaults,
  });
  // N+64 — 카테고리 마스터 (자유 추가/편집)
  const [catMaster, setCatMaster] = useState<KbCategoryRow[]>([]);
  const [catOrphan, setCatOrphan] = useState<string[]>([]);
  // 상세 패널에서 카테고리를 다 지운 채(아직 저장 안 함) — 문서 id 별
  const [catPending, setCatPending] = useState<{ id: number; cats: string[] } | null>(null);
  // 워크스페이스 멤버 (L2-members picker 용)
  const [members, setMembers] = useState<Array<{ user_id: number; name: string; role: string }>>([]);
  // 카테고리 master + orphan fetch 헬퍼
  const reloadCategories = useCallback(async () => {
    if (!businessId) return;
    try {
      const j = await listKbCategories(businessId);
      setCatMaster(j.master);
      setCatOrphan(j.orphan);
    } catch (_) { /* ignore */ }
  }, [businessId]);
  // 첨부 — 새 업로드 + 기존 파일 + 기존 문서 (모두 다중)
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [wsFiles, setWsFiles] = useState<ProjectFile[]>([]);
  const [wsFilesLoaded, setWsFilesLoaded] = useState(false);
  const [pickedFileIds, setPickedFileIds] = useState<Set<number>>(new Set());
  const [wsPosts, setWsPosts] = useState<PostRow[]>([]);
  const [wsPostsLoaded, setWsPostsLoaded] = useState(false);
  const [pickedPostIds, setPickedPostIds] = useState<Set<number>>(new Set());

  // 프로젝트 / 고객 선택지
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [clients, setClients] = useState<WorkspaceClientRow[]>([]);

  useEffect(() => {
    if (!businessId) return;
    Promise.all([
      listProjects(businessId).catch(() => [] as ApiProject[]),
      listWorkspaceClients(businessId).catch(() => [] as WorkspaceClientRow[]),
    ]).then(([p, c]) => {
      setProjects(p);
      setClients(c.filter(x => x.status !== 'archived'));
    });
    // N+64 — 카테고리 마스터 + 워크스페이스 멤버 fetch
    reloadCategories();
    fetchMembers(businessId).then(r => r.json()).then(j => {
      if (j?.success && Array.isArray(j.data)) {
        setMembers(pickableMembers(j.data)); // 초대 대기·Cue 제외 — utils/pickableMembers (2026-11-12: 대기 행 id 가 사람 id 로 새던 것)
      }
    }).catch(() => {});
  }, [businessId]);

  // N+42: Q Note 정리하기 → 지식 등록 prefill. 마운트 시 한 번만 적용 + URL 정리.
  useEffect(() => {
    if (prefillAppliedRef.current || projectMode) return;
    const prefill = searchParams.get('prefill');
    const prefillTitle = searchParams.get('prefill_title');
    if (!prefill && !prefillTitle) return;
    setDraft(prev => ({
      ...prev,
      title: (prefillTitle || '').slice(0, 200),
      body: (prefill || '').slice(0, 8000),
    }));
    setModalOpen(true);
    const next = new URLSearchParams(searchParams);
    next.delete('prefill');
    next.delete('prefill_title');
    setSearchParams(next, { replace: true });
    prefillAppliedRef.current = true;
  }, [searchParams, setSearchParams]);

  // 공유 페이지 "PlanQ 에서 보기" → /info?doc=:id 딥링크. 마운트 시 해당 문서 상세 열기.
  // ?doc=N 딥링크 — **한 번만 읽으면 keep-alive 탭에서 두 번째 링크가 죽는다.**
  //   ★ 2026-09-13: 고객 프로필의 [정보] 칩이 `/info?doc=N` 으로 여는데, /info 탭이 이미 살아
  //     있으면 탭스토어가 그 탭의 주소만 바꾼다(새 마운트가 없다). 불리언 한 번 플래그는 그때
  //     이미 true 라 아무 일도 안 일어났다(memory `feedback_url_param_read_once_keepalive`).
  //   그래서 **적용한 값**을 기억한다 — 값이 바뀌면 다시 연다. 사용자가 패널을 닫은 뒤
  //   같은 값으로 재적용되는 일은 없다(값이 그대로다).
  const docParamAppliedRef = useRef<string | null>(null);
  useEffect(() => {
    // 프로젝트 탭 안에서는 주소의 ?doc 를 읽지 않는다 — 프로젝트 상세 주소와 섞이지 않게(상세는 내부 state 만)
    const docParam = projectMode ? null : searchParams.get('doc');
    if (!docParam) { docParamAppliedRef.current = null; return; }
    if (docParamAppliedRef.current === docParam) return;
    const id = Number(docParam);
    if (!id) return;
    setDetailId(id);
    docParamAppliedRef.current = docParam;
  }, [searchParams, projectMode]);

  // ─── 검색 디바운스 ───
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debouncedSearch = useRef(search);
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => { debouncedSearch.current = search; void load(); }, 300);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      // N+30 — 개인 보관함 모드: fetchPersonalKb (본인 + scope='private') 자체 호출. 필터 UI 무시.
      if (mode === 'personal') {
        const list = await fetchPersonalKb(businessId);
        // client-side query 필터 (backend 가 personal-vault 라우트에서 q 미지원)
        const q = debouncedSearch.current.trim().toLowerCase();
        setDocs(q ? list.filter(d => (d.title || '').toLowerCase().includes(q)) : list);
        setLoadError(null);
        return;
      }
      const filter: Parameters<typeof listKnowledge>[1] = {};
      if (activeScope !== 'all') filter.scope = activeScope;
      if (activeProject) filter.project_id = activeProject;
      if (activeClient) filter.client_id = activeClient;
      if (activeTag) filter.tag = activeTag;
      if (debouncedSearch.current.trim()) filter.q = debouncedSearch.current.trim();
      const list = await listKnowledge(businessId, filter);
      // 프로젝트 정보 탭 — 다른 곳 소속인데 이 프로젝트에 «연결» 한 정보도 함께(행에 «연결됨»)
      setDocs(projectMode ? await withLinkedKb(list, projectId!, { q: filter.q, tag: activeTag }) : list);
      setLoadError(null);
    } catch (e) {
      // 여태는 catch 가 없어 `void load()` 가 예외를 삼켰고, docs 가 빈 채로 남아 빈 상태가 떴다.
      setLoadError(e instanceof Error ? e.message : 'unknown');
    } finally { setLoading(false); }
  }, [businessId, mode, activeScope, activeProject, activeClient, activeTag, projectMode, projectId]);

  useEffect(() => { void load(); }, [load]);

  // N+39 — PWA visibility 안전망
  useVisibilityRefresh(useCallback(() => { void load(); }, [load]));

  // N+38 — 실시간 동기화 (CLAUDE.md 운영 안정성 16번 박제).
  // 다른 사용자가 자료 추가/수정/삭제 시 본인이 페이지 열고 있으면 즉시 보임.
  useEffect(() => {
    if (!businessId) return;
    let pending: number | null = null;
    const debouncedReload = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; void load(); }, 250);
    };
    // N+65 — KbCategory CRUD 다른 탭/디바이스 즉시 반영
    const debouncedReloadCats = () => {
      if (pending) return;
      pending = window.setTimeout(() => { pending = null; void reloadCategories(); }, 250);
    };
    joinRoom(`business:${businessId}`);
    const offs = [
      onSocket('kb:new', debouncedReload),
      onSocket('kb:updated', debouncedReload),
      onSocket('kb:deleted', debouncedReload),
      // 이 프로젝트에 정보를 걸거나 뗐다(프로젝트 방 신호 — 프로젝트 상세가 join 한다)
      onSocket('project:ref_changed', (p: { project_id?: number; entity_type?: string }) => {
        if (projectMode && p?.entity_type === 'kb' && Number(p.project_id) === projectId) debouncedReload();
      }),
      onSocket('kb:cat:new', debouncedReloadCats),
      onSocket('kb:cat:updated', debouncedReloadCats),
      onSocket('kb:cat:deleted', debouncedReloadCats),
    ];
    return () => {
      if (pending) window.clearTimeout(pending);
      leaveRoom(`business:${businessId}`);
      offs.forEach((off) => off());
    };
  }, [businessId, load, reloadCategories]);

  // ─── DetailDrawer fetch ───
  useEffect(() => {
    if (!detailId || !businessId) { setDetail(null); setDetailStatus('idle'); return; }
    // ★ 실패를 삼키지 않는다 (2026-08-30). 여태는 `if (j.success)` 만 처리해서
    //   404·403·429·500 이 전부 **드로어가 열린 채 내용 없음** 으로 떨어졌다.
    let cancelled = false;
    setDetailLoading(true);
    setDetailStatus('loading');
    (async () => {
      try {
        const r = await apiFetch(`/api/businesses/${businessId}/kb/documents/${detailId}`);
        if (cancelled) return;
        if (r.status === 404) {
          // Q6 — URL 이 현재 워크스페이스라 다른 워크스페이스 문서는 404 다. 내 다른 워크스페이스 것인지 묻는다.
          const other = await findOtherWorkspaceOf('kb_doc', detailId, businessId);
          if (cancelled) return;
          setDetail(null);
          setDocOtherBiz(other);
          setDetailStatus(other ? 'other_workspace' : 'not_found');
          return;
        }
        if (r.status === 403) { setDetailStatus('forbidden'); setDetail(null); return; }
        if (!r.ok) { setDetailStatus('error'); setDetail(null); return; }
        const j = await r.json().catch(() => null);
        if (cancelled) return;
        if (!j || j.success === false) { setDetailStatus('error'); setDetail(null); return; }
        setDetail(j.data);
        setDetailStatus('ready');
      } catch {
        if (!cancelled) { setDetailStatus('error'); setDetail(null); }
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [detailId, businessId]);

  // 멀티 카테고리 헬퍼 — categories 우선, 없으면 [category] fallback
  const docCats = (d: KbDocumentRow): KbCategory[] =>
    (Array.isArray(d.categories) && d.categories.length > 0) ? d.categories : [d.category];

  // ─── 카테고리 탭 (0 카운트 숨김) — 한 자료가 여러 카테고리에 속하면 모두 카운트 ───
  // #325 — 카테고리 집계를 **문서에 실제로 붙어 있는 값** 기준으로 만든다.
  //   여태 LEGACY 6종(policy/manual/incident/faq/about/pricing)만 세어서,
  //   사용자가 만든 카테고리(계정정보·워프로·결제·GIT …)는 DB 에 정상으로 들어가 있는데도
  //   좌측 트리·칩에 아예 나오지 않았다("전체 62 / 매뉴얼" 만 보임).
  const categoryCounts = useMemo(() => {
    const c: Record<string, number> = { all: docs.length };
    for (const d of docs) {
      for (const cat of docCats(d)) {
        if (!cat) continue;
        c[cat] = (c[cat] || 0) + 1;
      }
    }
    return c;
  }, [docs]);
  const visibleCategories = useMemo(() => {
    // LEGACY 를 앞에, 사용자 카테고리를 뒤에 — 둘 다 실제 건수가 있는 것만.
    const legacy = CATEGORIES.filter(cat => (categoryCounts[cat] || 0) > 0) as string[];
    const seen = new Set<string>(legacy);
    const custom = Object.keys(categoryCounts)
      .filter(k => k !== 'all' && !seen.has(k) && (categoryCounts[k] || 0) > 0)
      .sort((a, b) => a.localeCompare(b));
    return [...legacy, ...custom];
  }, [categoryCounts]);

  const filterOn = !!search.trim() || activeCat !== 'all' || activePolicy !== 'all' || !!activeTag
    || (!projectMode && (activeScope !== 'all' || activeProject != null || activeClient != null));
  const clearFilters = () => {
    setSearch(''); setActiveCat('all'); setActivePolicy('all'); setActiveTag(null);
    if (!projectMode) { setActiveScope('all'); setActiveProject(null); setActiveClient(null); }
  };
  const filtered = useMemo(() => {
    let arr = activeCat === 'all' ? docs : docs.filter(d => docCats(d).includes(activeCat));
    if (activePolicy === 'all_members') arr = arr.filter(d => d.read_policy !== 'owner');
    else if (activePolicy === 'owner_only') arr = arr.filter(d => d.read_policy === 'owner');
    return sortRows(arr, sortKey);
  }, [docs, activeCat, activePolicy, sortKey]);

  // ─── 모달 진입 시 기존 파일/문서 자동 로드 (PlanQSelect 옵션 채움) ───
  useEffect(() => {
    if (!modalOpen || !businessId) return;
    if (!wsFilesLoaded) {
      fetchWorkspaceFiles(businessId)
        .then(files => setWsFiles(files.filter(f => f.source === 'direct')))
        .catch(() => setWsFiles([]))
        .finally(() => setWsFilesLoaded(true));
    }
    if (!wsPostsLoaded) {
      fetchPosts(businessId)
        .then(posts => setWsPosts(posts))
        .catch(() => setWsPosts([]))
        .finally(() => setWsPostsLoaded(true));
    }
  }, [modalOpen, businessId, wsFilesLoaded, wsPostsLoaded]);

  const resetModal = () => {
    setDraft({ title: '', body: '', category: 'manual', categories: ['manual'], scope: 'workspace', project_id: null, client_id: null, custom_columns: [], custom_values: {}, read_policy: 'all', client_ids: [], vlevel: 'L3', target_member_ids: [], security_level: 'general', ...projectDraftDefaults });
    setUploadFiles([]);
    setPickedFileIds(new Set());
    setPickedPostIds(new Set());
    setSubmitError(null);
    setResultMsg(null);
  };
  const closeModal = () => { setModalOpen(false); resetModal(); };

  // ─── 사이클 P3 — 단일 폼 통합 등록 ───
  // 1 entry = 본문 + 업로드 파일들 + 기존 파일들 + 기존 문서들
  // 카테고리/범위는 한 번만. 백엔드가 첨부 텍스트 합쳐서 인덱싱.
  const submit = async () => {
    if (!businessId) return;
    if (!draft.title.trim()) {
      setSubmitError(t('modal.errTitleRequired', '제목은 필수입니다') as string); return;
    }
    // ★ 2026-09-15 (Irene: *"정보를 넣으려고 만든 메뉴가 Q info인데 파일이 없으면 저장이 안된다니."*)
    //   **항목(custom_values)을 빠뜨리고 있었다.** 서버는 #332 에서 이미 항목만 있어도 저장하게
    //   고쳤는데(routes/kb.js 의 `hasCustomValues`), **화면이 그 조건을 안 봐서** 계정 목록·접속정보처럼
    //   항목 위주로 정리하는 자료를 넣으려면 본문에 아무 글자나 억지로 채워야 했다.
    //   서버와 화면이 같은 술어를 써야 한다(memory `feedback_predicate_must_match_both_sides`).
    const hasCustomValues = Object.values(draft.custom_values || {})
      .some((v) => v != null && String(v).trim() !== '');
    const hasContent = draft.body.trim() || uploadFiles.length > 0
      || pickedFileIds.size > 0 || pickedPostIds.size > 0 || hasCustomValues;
    if (!hasContent) {
      // 한 줄로 둔다 — 줄을 나누면 가드가 t() 폴백으로 못 보고 하드코딩으로 센다
      setSubmitError(t('modal.errContentRequired2', '제목 말고 내용이 하나는 있어야 합니다 — 본문을 쓰거나, 항목에 값을 넣거나, 파일·문서를 첨부하세요') as string); return;
    }
    if (draft.categories.length === 0) {
      setSubmitError(t('modal.errCategoryRequired', '카테고리를 하나 이상 고르세요') as string); return;
    }
    // N+64 — vlevel 검증
    if (draft.vlevel === 'L2' && draft.scope === 'project' && !draft.project_id) {
      setSubmitError(t('modal.errProjectRequired', '프로젝트를 선택하세요') as string); return;
    }
    if (draft.vlevel === 'L4' && !draft.client_id && draft.client_ids.length === 0) {
      setSubmitError(t('modal.errClientRequired', '고객을 선택하세요') as string); return;
    }
    // 고객 범위는 일반 등급만 — 서버(만들기·수정)와 같은 규칙
    if (draft.vlevel === 'L4' && draft.security_level !== 'general') {
      setSubmitError(t('securityLevel.kbClientBlocked', '고객 범위는 «일반» 등급만 고를 수 있어요. 고객이 봐야 하면 «일반» 으로, 아니면 공개 범위를 바꾸세요.') as string); return;
    }
    if (draft.vlevel === 'L2' && draft.scope === 'workspace' && draft.target_member_ids.length === 0) {
      setSubmitError(t('modal.errMembersRequired', '멤버를 한 명 이상 선택하세요') as string); return;
    }
    setSubmitting(true); setSubmitError(null); setResultMsg(null);
    try {
      const meta = {
        category: draft.categories[0],
        categories: draft.categories,
        scope: draft.scope,
        project_id: draft.scope === 'project' ? draft.project_id : null,
        client_id: draft.scope === 'client' ? draft.client_id : null,
        // Q info — 사용자 정의 항목 + 권한
        custom_columns: draft.custom_columns.length > 0 ? draft.custom_columns : undefined,
        custom_values: Object.keys(draft.custom_values).length > 0 ? draft.custom_values : undefined,
        read_policy: draft.read_policy,
        client_ids: draft.scope === 'client' && draft.client_ids.length > 0 ? draft.client_ids : undefined,
        // N+64 — 통합 visibility (서버가 vlevel 우선 처리)
        vlevel: draft.vlevel,
        target_member_ids: draft.target_member_ids.length > 0 ? draft.target_member_ids : undefined,
        security_level: draft.security_level,
      };

      // 1) 새로 업로드된 파일을 워크스페이스 파일로 변환 (workspace 첨부) — workspaceFile 변환 후 file_id 모음
      // 단순화: 새 업로드는 KbDocument.body 에 텍스트로 합치는 대신 KbDocument.upload endpoint 1번만 사용
      // 본문 + 기존 파일/문서 + 새 업로드 모두 합치는 진짜 통합 등록 — 새 업로드는 일단 1개씩 별도 처리
      // (다중 새 업로드는 추후 확장 — 가장 흔한 경우는 본문 + 기존 첨부)

      const allFileIds = Array.from(pickedFileIds);
      const allPostIds = Array.from(pickedPostIds);

      // 새 업로드 파일이 있다면: 1개씩 별도 KbDocument 로 등록 (다중 가능)
      let uploadedCount = 0;
      const failedUploads: string[] = [];
      for (const file of uploadFiles) {
        try {
          await uploadKnowledgeFile(businessId, {
            file,
            title: `${draft.title.trim()} — ${file.name}`,
            ...meta,
          });
          uploadedCount++;
        } catch (e) {
          console.error('upload failed', e);
          failedUploads.push(`${file.name} (${mapApiError(e, tErr)})`);
        }
      }

      // ★ 2026-11-30 피드백 #475 — 이 조건이 앞 검사(hasContent)와 달라 **항목만 채운 정보는
      //   검사는 통과하고 저장은 건너뛴 채 서랍이 닫혔다.** 두 곳이 같은 술어(hasCustomValues 포함)를 쓴다.
      const hasEntryContent = !!draft.body.trim() || allFileIds.length > 0
        || allPostIds.length > 0 || hasCustomValues;
      let entryCreated = false;
      if (hasEntryContent) {
        await createKnowledge(businessId, {
          title: draft.title.trim(),
          body: draft.body.trim() || undefined,
          attached_file_ids: allFileIds.length > 0 ? allFileIds : undefined,
          attached_post_ids: allPostIds.length > 0 ? allPostIds : undefined,
          ...meta,
        });
        entryCreated = true;
      }
      const totalAdded = (entryCreated ? 1 : 0) + uploadedCount;
      if (totalAdded > 0) {
        setResultMsg(t('modal.savedAll', '{{n}}건 등록 완료', { n: totalAdded }) as string);
      }

      await load();
      // 파일을 못 올렸으면 서랍을 닫지 않고 이유를 보인다 — 조용히 닫으면 «등록이 안 된다» 로 읽힌다
      if (failedUploads.length > 0) {
        // 저장된 것은 서랍에서 빼서 다시 누를 때 두 번 생기지 않게 — 못 올린 파일만 남긴다
        const failedNames = new Set(failedUploads.map((s) => s.slice(0, s.lastIndexOf(' ('))));
        setUploadFiles((prev) => prev.filter((f) => failedNames.has(f.name)));
        if (entryCreated) {
          setDraft((d) => ({ ...d, body: '', custom_values: {} }));
          setPickedFileIds(new Set()); setPickedPostIds(new Set());
        }
        setSubmitError(t('modal.errUploadFailed', '{{n}}개 파일을 올리지 못했어요: {{files}}', { n: failedUploads.length, files: failedUploads.join(', ') }) as string);
        return;
      }
      if (totalAdded === 0) return;
      setTimeout(() => closeModal(), 800);
    } catch (e) {
      setSubmitError(t('modal.errSave', { msg: mapApiError(e, tErr) }) as string);
    } finally { setSubmitting(false); }
  };

  const performDelete = async (id: number) => {
    if (!businessId) return;
    try {
      await deleteKnowledge(businessId, id);
      if (detailId === id) setDetailId(null);
      await load();
    } catch (e) {
      setActionError(e instanceof Error && /forbidden/i.test(e.message)
        ? (t('errors.deleteForbidden', '작성자 또는 관리자만 삭제할 수 있습니다.') as string)
        : (t('errors.deleteFailed', '삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.') as string));
    }
    finally { setConfirmDelete(null); }
  };

  // N+93 — 다건 공유 (선택된 인포 묶음)
  const shareSelected = async () => {
    if (!businessId || selectedIds.size === 0) return;
    setBundleSharing(true);
    try {
      const r = await createKbShareBundle(businessId, { kind: 'selection', doc_ids: [...selectedIds] });
      setBundleShare({ url: r.share_url, count: r.count, label: t('select.bundleSelectionLabel', { n: selectedIds.size, defaultValue: `${selectedIds.size}개 선택` }) as string });
      setBundleCopied(false);
    } catch (e) {
      setBundleShare(null);
      // D4 #62 — 내부·기밀 자료 포함 시 구체 안내
      const blocked = e instanceof Error && e.message === 'security_level_blocks_share';
      setActionError(blocked
        ? t('securityLevel.blockedShare', { defaultValue: '보안등급(내부·기밀) 자료는 외부 공유할 수 없어요. 등급을 일반으로 낮추면 공유할 수 있어요.', ns: 'common' }) as string
        : t('errors.shareFailed', '공유 링크를 만들지 못했습니다. 다시 시도해 주세요.') as string);
    }
    finally { setBundleSharing(false); }
  };
  // 카테고리 통째 공유
  const shareCategory = async (category: string) => {
    if (!businessId) return;
    setBundleSharing(true);
    try {
      const r = await createKbShareBundle(businessId, { kind: 'category', category });
      setBundleShare({ url: r.share_url, count: r.count, label: category });
      setBundleCopied(false);
    } catch { setBundleShare(null); setActionError(t('errors.shareFailed', '공유 링크를 만들지 못했습니다. 다시 시도해 주세요.') as string); }
    finally { setBundleSharing(false); }
  };

  // ─── CSV export (현재 필터 결과) ───
  //
  // 운영 #315 — "CSV 업로드 / CSV 다운로드 이 기능들이 제대로 되는 거야?"
  //   확인해 보니 두 가지가 어긋나 있었다.
  //   ① **항목 값이 통째로 빠졌다.** CSV 로 올린 계정정보를 다시 내려받으면 제목·메타만 나오고
  //      정작 올린 값(아이디·담당자·만료일 …)이 없다 — 왕복이 안 되니 백업으로 못 쓴다.
  //   ② **이스케이프가 없었다.** 제목만 따옴표로 감싸고 나머지는 그대로 이어 붙여서,
  //      카테고리·값에 쉼표나 줄바꿈이 하나만 있어도 열이 밀려 파일이 깨졌다.
  //
  //   ★ secret 항목의 값은 내보내지 않는다. 가리기(#330)·검색 제외(#334)와 같은 정책이다 —
  //     파일은 시스템 밖으로 나가므로 여기서 풀면 앞의 두 조치가 무의미해진다.
  const csvCell = (v: unknown): string => {
    const raw = v == null ? '' : String(v);
    // 쉼표·따옴표·줄바꿈이 있으면 감싸고, 안의 따옴표는 두 번 쓴다 (RFC 4180)
    return /[",\n\r]/.test(raw) ? `"${raw.replace(/"/g, '""')}"` : raw;
  };
  const handleExportCsv = () => {
    if (!filtered.length) return;
    // 항목 열 — 지금 목록에 있는 문서들이 쓰는 항목 이름의 합집합(순서는 처음 등장 순).
    const colNames: string[] = [];
    const secretNames = new Set<string>();
    for (const d of filtered) {
      for (const c of (d.custom_columns || [])) {
        if (!c?.name) continue;
        if (!colNames.includes(c.name)) colNames.push(c.name);
        if (c.type === 'secret') secretNames.add(c.name);
      }
    }
    const header = [
      'id', 'title', 'category', 'scope', 'project_id', 'client_id', 'status', 'chunk_count', 'updated_at',
      ...colNames,
    ];
    const rows = filtered.map(d => {
      const byName = new Map<string, unknown>();
      for (const c of (d.custom_columns || [])) {
        if (c?.name) byName.set(c.name, c.type === 'secret' ? ((d.secret_set || []).includes(c.id) || undefined) : (d.custom_values || {})[c.id]);
      }
      return [
        d.id, d.title, d.category, d.scope, d.project_id ?? '', d.client_id ?? '',
        d.status, d.chunk_count, d.updated_at,
        ...colNames.map(n => (secretNames.has(n)
          ? (byName.get(n) ? (t('csv.secretMasked', '(비밀값 — 내보내지 않음)') as string) : '')
          : (byName.get(n) ?? ''))),
      ];
    });
    const csv = [header, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    void saveLocalFile(blob, `knowledge-${new Date().toISOString().slice(0,10)}.csv`);
  };

  if (!businessId) return null;

  const renderRowMeta = (d: KbDocumentRow) => {
    // 카테고리는 별도 chip 으로 표시 — meta 텍스트에는 빼고 스코프·소속만
    const parts: string[] = [];
    // 프로젝트 탭 안에서는 «프로젝트 · X» 를 또 적을 이유가 없다
    if (d.scope !== 'workspace' && !(projectMode && d.scope === 'project')) {
      parts.push(t(`scope.${d.scope}`) as string);
    }
    if (d.scope === 'project' && d.project_id && !projectMode) {
      const p = projects.find(x => x.id === d.project_id);
      if (p) parts.push(p.name);
    }
    if (d.scope === 'client' && d.client_id) {
      const c = clients.find(x => x.id === d.client_id);
      if (c) parts.push(c.display_name || c.biz_name || c.company_name || `#${d.client_id}`);
    }
    // 첨부 카운트 — 파일·문서 합계
    const fileCount = Array.isArray(d.attached_file_ids) ? d.attached_file_ids.length : 0;
    const postCount = Array.isArray(d.attached_post_ids) ? d.attached_post_ids.length : 0;
    if (fileCount > 0 || postCount > 0) {
      parts.push(t('row.attached', '첨부 {{n}}', { n: fileCount + postCount }) as string);
    }
    parts.push(formatDateSafe(d.updated_at ?? (d as { updatedAt?: string }).updatedAt, 'date'));
    return parts.join(' · ');
  };

  const headerActions = (
        <>
          {/* 폰(≤640) — 머리줄 아래 한 줄에 버튼 4개(414px)가 안 들어가 «+ 새 정보» 가 화면 밖으로 나갔다(2026-10-23).
              가끔 쓰는 CSV 둘을 글자 메뉴 «CSV» 하나로 접는다(⋯ 금지 — 뜻이 안 보인다). 높이는 줄의 다른 버튼과 같은 36.
              DOM 은 한쪽만 그린다(CSS 로 숨기면 유령 버튼 — PageShell 주석). 태블릿·데스크탑은 그대로. */}
          {projectMode ? (
            /* 프로젝트 탭 — CSV 올리기는 워크스페이스 범위로만 저장하므로 내보내기만 둔다 */
            <CsvBtn type="button" onClick={handleExportCsv} disabled={!filtered.length} title={t('page.exportCsv') as string}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
              {t('page.exportCsv')}
            </CsvBtn>
          ) : isPhone ? (
            <CsvMenu
              label={t('page.csvMenu') as string}
              triggerLabel="CSV"
              data-testid="info-csv-menu"
              items={[
                { key: 'csv-upload', label: t('page.csvUpload') as string, testId: 'info-csv-upload',
                  icon: (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                      <polyline points="17 8 12 3 7 8"/>
                      <line x1="12" y1="3" x2="12" y2="15"/>
                    </svg>
                  ),
                  onClick: () => setCsvIngestOpen(true) },
                { key: 'csv-export', label: t('page.exportCsv') as string, testId: 'info-csv-export', disabled: !filtered.length,
                  icon: (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                      <polyline points="7 10 12 15 17 10"/>
                      <line x1="12" y1="15" x2="12" y2="3"/>
                    </svg>
                  ),
                  onClick: handleExportCsv },
              ]}
            />
          ) : (
            <>
              <CsvUploadBtn type="button" onClick={() => setCsvIngestOpen(true)} title={t('page.csvUpload') as string}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="17 8 12 3 7 8"/>
                  <line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
                {t('page.csvUpload')}
              </CsvUploadBtn>
              <CsvBtn type="button" onClick={handleExportCsv} disabled={!filtered.length} title={t('page.exportCsv') as string}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                  <polyline points="7 10 12 15 17 10"/>
                  <line x1="12" y1="15" x2="12" y2="3"/>
                </svg>
                {t('page.exportCsv')}
              </CsvBtn>
            </>
          )}
          <AiActionButton
            testId={projectMode ? 'projinfo-ai-add' : undefined}
            onClick={() => setAiIngestOpen(true)}
            label={t('page.aiIngest') as string}
            /* 운영 #315 — 옛 문구는 "문서·링크에서" 라고 했는데 링크 수집 기능은 없고 파일도 못 받았다.
               문구가 없는 기능을 약속하면 사용자는 "되는데 안 먹는다" 로 읽는다. 되는 것만 적는다. */
            title={t('page.aiIngestHint', { defaultValue: '붙여넣은 내용이나 텍스트 파일을 Cue 가 토픽별로 정리해 추가합니다' }) as string}
          />
          <NewBtn type="button" aria-label={t('page.new') as string} title={t('page.new') as string} onClick={() => setModalOpen(true)}>
            <CtaPlus /><span data-cta-label>{t('page.new')}</span>
          </NewBtn>
        </>
  );

  return (
    <PageShell
      embedded={embedded}
      title={t('page.title') as string}
      count={docs.length}
      helpDot={
        <HelpDot askCue={t('help.cuePrefill') as string} topic="qknowledge">
          {t('help.body')}
        </HelpDot>
      }
      actions={headerActions}
    >

      {actionError && (
        <ActionErrorBanner role="alert" onClick={() => setActionError(null)}>
          {actionError}
        </ActionErrorBanner>
      )}

      {/* ─── Toolbar — 검색 + 필터 통일 (Q file 패턴) ─── */}
      <Toolbar>
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder={t('page.searchPh') as string}
          width={240}
        />
        {!projectMode && <ToolbarFilter>
          <PlanQSelect
            size="sm" isSearchable={false}
            value={{ value: activeScope, label: activeScope === 'all' ? (t('page.allScopes') as string) : (t(`scope.${activeScope}`) as string) }}
            onChange={(opt) => {
              const v = (opt as PlanQSelectOption | null)?.value as KbScope | 'all' | undefined;
              setActiveScope(v || 'all');
              if (v !== 'project') setActiveProject(null);
              if (v !== 'client') setActiveClient(null);
            }}
            options={[
              { value: 'all', label: t('page.allScopes') as string },
              ...SCOPES.map(s => ({ value: s, label: t(`scope.${s}`) as string })),
            ]}
          />
        </ToolbarFilter>}
        {activeScope === 'project' && !projectMode && (
          <ToolbarFilter>
            <PlanQSelect
              size="sm" isSearchable
              placeholder={t('page.allProjects') as string}
              value={activeProject ? { value: String(activeProject), label: projects.find(p => p.id === activeProject)?.name || `#${activeProject}` } : null}
              onChange={(opt) => setActiveProject((opt as PlanQSelectOption | null)?.value ? Number((opt as PlanQSelectOption).value) : null)}
              options={[{ value: '', label: t('page.allProjects') as string }, ...projects.map(p => ({ value: String(p.id), label: p.name }))]}
            />
          </ToolbarFilter>
        )}
        {activeScope === 'client' && (
          <ToolbarFilter>
            <PlanQSelect
              size="sm" isSearchable
              placeholder={t('page.allClients') as string}
              value={activeClient ? { value: String(activeClient), label: (() => { const c = clients.find(x => x.id === activeClient); return c?.display_name || c?.biz_name || c?.company_name || `#${activeClient}`; })() } : null}
              onChange={(opt) => setActiveClient((opt as PlanQSelectOption | null)?.value ? Number((opt as PlanQSelectOption).value) : null)}
              options={[{ value: '', label: t('page.allClients') as string }, ...clients.map(c => ({ value: String(c.id), label: c.display_name || c.biz_name || c.company_name || `#${c.id}` }))]}
            />
          </ToolbarFilter>
        )}
        <ToolbarFilter>
          <PlanQSelect
            size="sm" isSearchable={false}
            value={{
              value: activePolicy,
              label: activePolicy === 'all_members' ? (t('policy.allMembers', '멤버 전체') as string)
                : activePolicy === 'owner_only' ? (t('policy.ownerOnly', '운영진만') as string)
                : (t('policy.all', '권한 전체') as string),
            }}
            onChange={(opt) => setActivePolicy(((opt as PlanQSelectOption | null)?.value as 'all' | 'all_members' | 'owner_only') || 'all')}
            options={[
              { value: 'all', label: t('policy.all', '권한 전체') as string },
              { value: 'all_members', label: t('policy.allMembers', '멤버 전체') as string },
              { value: 'owner_only', label: t('policy.ownerOnly', '운영진만') as string },
            ]}
          />
        </ToolbarFilter>
        <ToolbarSort>
          <ListSortSelect value={sortKey} onChange={setSortKey} />
        </ToolbarSort>
        {/* 선택 모드 토글 (Q file 패턴 통일) */}
        <SelectToggle
          type="button"
          $on={selectMode}
          onClick={() => {
            if (selectMode) { setSelectMode(false); setSelectedIds(new Set()); }
            else setSelectMode(true);
          }}
        >
          {selectMode
            ? `${t('select.cancel', '선택 해제')}${selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}`
            : t('select.toggle', '선택')}
        </SelectToggle>
        {selectMode && selectedIds.size > 0 && (
          <>
            <BulkShareBtn type="button" onClick={shareSelected} disabled={bundleSharing}>
              {bundleSharing ? t('select.sharing', '공유 링크 생성 중...') : `${t('select.share', '선택 공유')} (${selectedIds.size})`}
            </BulkShareBtn>
            <BulkDeleteBtn type="button" onClick={() => setBulkDeleteOpen(true)}>
              {t('select.delete', '선택 삭제')} ({selectedIds.size})
            </BulkDeleteBtn>
          </>
        )}
        {/* N+93 — 카테고리 통째 공유 (#6). 특정 카테고리 선택 시 노출. */}
        {!selectMode && activeCat !== 'all' && (
          <BulkShareBtn type="button" onClick={() => shareCategory(activeCat as string)} disabled={bundleSharing}>
            {bundleSharing ? t('select.sharing', '공유 링크 생성 중...') : t('select.shareCategory', '이 카테고리 공유')}
          </BulkShareBtn>
        )}
        {/* 휴지통 — 필터줄 오른쪽 끝(Q file·Q docs 와 같은 자리·같은 버튼). 여기서 열면 «정보» 칸이 먼저. */}
        <TrashButton active={trashOpen} data-testid="info-trash-open" onClick={() => setTrashOpen(true)} />
        {/* embedded 는 PageShell 머리줄이 없다 — 버튼을 필터줄 오른쪽 끝에 둔다(문서·파일 탭과 같은 자리) */}
        {projectMode && <ToolbarActions data-testid="projinfo-actions">{headerActions}</ToolbarActions>}
      </Toolbar>

      {/* ─── 좌측 카테고리 트리 + 메인 영역 (Q file 과 같은 패턴) ─── */}
      <Split>
        <CategoryTree
          items={visibleCategories.map(cat => ({ key: cat, label: catLabel(t, cat), count: categoryCounts[cat] || 0 }))}
          allLabel={t('cat.all') as string}
          allCount={categoryCounts.all || 0}
          active={activeCat}
          onSelect={(k) => setActiveCat(k as KbCategory | 'all')}
        />

        <MainArea>
          {activeTag && (
            <ActiveTagBar>
              <ActiveTagLabel>{t('page.tagFilter', '태그')}:</ActiveTagLabel>
              <ActiveTagChip onClick={() => setActiveTag(null)} title={t('page.clearTag', '태그 필터 해제') as string}>
                #{activeTag}
                <ActiveTagX>×</ActiveTagX>
              </ActiveTagChip>
            </ActiveTagBar>
          )}

          {loading ? <Loading>{t('page.loading')}</Loading> :
           loadError ? (
             /* 실패를 빈 상태로 위장하지 않는다 — 같은 시각 언어(EmptyState)를 쓰되 내용이 다르다 */
             <EmptyState
               icon={<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>}
               title={t('loadError.title', '정보를 불러오지 못했습니다') as string}
               description={t('loadError.desc', '잠시 후 다시 시도해 주세요. 계속 안 되면 네트워크 연결을 확인해 주세요.') as string}
               ctaLabel={t('loadError.retry', '다시 시도') as string}
               onCta={() => { void load(); }}
             />
           ) :
           filtered.length === 0 && filterOn ? <FilteredEmpty onClear={clearFilters} /> :
           filtered.length === 0 ? (
             <EmptyState
               icon={<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 6.253v13"/><path d="M12 6.253C10.832 5.477 9.246 5 7.5 5 5.754 5 4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253"/><path d="M12 6.253C13.168 5.477 14.754 5 16.5 5c1.746 0 3.332.477 4.5 1.253v13C19.832 18.477 18.246 18 16.5 18s-3.332.477-4.5 1.253"/></svg>}
               title={t('empty.title') as string}
               description={t('empty.desc') as string}
               ctaLabel={t('empty.cta') as string}
               onCta={() => setModalOpen(true)}
               secondaryCtaLabel={t('page.aiIngest') as string}
               onSecondaryCta={() => setAiIngestOpen(true)}
             />
           ) : (
             <List>
               {filtered.map(d => (
                 <KbDocRow
                   key={d.id}
                   doc={d}
                   search={search}
                   active={detailId === d.id}
                   meta={renderRowMeta(d)}
                   businessId={businessId ?? undefined}
                   selectMode={selectMode}
                   selected={selectedIds.has(d.id)}
                   onOpen={() => setDetailId(prev => prev === d.id ? null : d.id)}
                   /* 연결 행은 원본이 다른 곳 소속 — 여기서 지우거나 묶어 지우지 않는다(떼기는 상세 «연결 프로젝트» ×) */
                   onToggleSelect={d.linked ? undefined : () => setSelectedIds(prev => {
                     const n = new Set(prev);
                     if (n.has(d.id)) n.delete(d.id); else n.add(d.id);
                     return n;
                   })}
                   onDelete={d.linked ? undefined : () => setConfirmDelete(d.id)}
                 />
               ))}
             </List>
           )}
        </MainArea>
      </Split>

      {/* ─── 우측 DetailDrawer ─── */}
      <DetailDrawer
        open={!!detailId}
        onClose={() => setDetailId(null)}
        ariaLabel={t('drawer.title') as string}
      >
        <DetailDrawer.Header onClose={() => setDetailId(null)}>
          {detail ? (
            <DrawerTitleEdit
              docId={detail.id}
              businessId={businessId}
              initialValue={detail.title}
              onSaved={(newTitle) => {
                setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, title: newTitle } : x));
                setDetail(prev => prev ? { ...prev, title: newTitle } : prev);
              }}
            />
          ) : (
            <DrawerTitle>{t('drawer.title')}</DrawerTitle>
          )}
        </DetailDrawer.Header>
        <DetailDrawer.Body>
          {detailLoading || !detail ? (
            /* ★ 로딩과 실패를 구별한다 — 여태는 둘 다 같은 "불러오는 중" 이라
               404·403·500 에서도 **영원히 로딩** 처럼 보였다 (2026-08-30). */
            <DetailFallback
              status={detailLoading || detailStatus === 'ready' ? 'loading' : detailStatus === 'idle' ? 'loading' : detailStatus}
              businessId={docOtherBiz}
              onRetry={() => { const id = detailId; setDetailId(null); setTimeout(() => setDetailId(id), 0); }}
              onBack={() => setDetailId(null)}
            />
          ) : (
            <DrawerSections>
              <DrawerSection>
                <SectionLabel>{t('drawer.body')}</SectionLabel>
                <DrawerBodyEdit
                  docId={detail.id}
                  businessId={businessId}
                  initialValue={detail.body || ''}
                  onSaved={(v) => {
                    setDetail(prev => prev ? { ...prev, body: v } : prev);
                    setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, body: v } : x));
                  }}
                  onError={() => setActionError(t('errors.saveFailed', '저장에 실패했습니다. 권한을 확인하거나 다시 시도해 주세요.') as string)}
                />
              </DrawerSection>

              {/* 사용자 정의 항목 — #187: 수정에서도 항목 추가/이름변경/삭제 가능하게 (항상 노출). */}
              {(() => {
                const cols = Array.isArray(detail.custom_columns) ? detail.custom_columns : [];
                // custom_columns 배열을 통째로 PATCH + 로컬 state 갱신 (단일 착지점)
                const saveCols = async (nextCols: typeof cols, nextVals?: Record<string, unknown>, unset?: string[]) => {
                  const payload: { custom_columns: typeof cols; custom_values?: Record<string, unknown>; custom_values_unset?: string[] } = { custom_columns: nextCols };
                  if (nextVals) payload.custom_values = nextVals;
                  // 서버는 custom_values 를 머지한다 - 키를 빼서 보내면 남는다. 지울 것은 명시한다(#408).
                  if (unset && unset.length) payload.custom_values_unset = unset;
                  try { await updateKnowledge(businessId, detail.id, payload); }
                  catch { return; }  // 실패 시 로컬 state 안 바꿈 (낙관 갱신 취소)
                  setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, custom_columns: nextCols, ...(nextVals ? { custom_values: nextVals } : {}) } : x));
                  setDetail(prev => prev ? { ...prev, custom_columns: nextCols, ...(nextVals ? { custom_values: nextVals } : {}) } : prev);
                };
                return (
                  <DrawerSection>
                    <SectionLabel>{t('drawer.customColumns', '항목')}</SectionLabel>
                    <DrawerCustomList>
                      {cols.map((col, idx) => (
                        <DrawerCustomRow key={col.id}>
                          <DrawerColHeadRow>
                            <DrawerColNameInput
                              defaultValue={col.name}
                              placeholder={t('modal.colNamePh', '항목명') as string}
                              onBlur={(e) => {
                                const name = e.target.value.trim();
                                if (name === col.name) return;
                                const next = cols.map((c, i) => i === idx ? { ...c, name } : c);
                                saveCols(next);
                              }}
                            />
                            {/* #327 — 타입을 상세에서도 바꿀 수 있어야 한다. 등록 모달에만 있으면
                                이미 만든 항목을 '긴 텍스트' 로 바꿀 방법이 화면에 없다. */}
                            <DrawerColTypeSel title={t('drawer.colType', '항목 형식') as string}>
                              <PlanQSelect
                                size="sm" isClearable={false} isSearchable={false}
                                aria-label={t('drawer.colType', '항목 형식') as string}
                                value={{
                                  value: col.type,
                                  label: COL_TYPE_DEFAULT_LABEL[col.type]
                                    ? (t(`colType.${col.type}`, { defaultValue: COL_TYPE_DEFAULT_LABEL[col.type] }) as string)
                                    : col.type,
                                }}
                                options={Object.entries(COL_TYPE_DEFAULT_LABEL).map(([v, l]) => ({
                                  value: v, label: t(`colType.${v}`, { defaultValue: l }) as string,
                                }))}
                                onChange={(opt) => {
                                  const type = ((opt as PlanQSelectOption | null)?.value as string) || 'text';
                                  const next = cols.map((c, i) => i === idx ? { ...c, type } : c);
                                  saveCols(next);
                                }}
                              />
                            </DrawerColTypeSel>
                            {/* #328 — 리스트 표시 토글이 등록 모달에만 있어서, 한 번 만든 항목의
                                리스트 노출 여부를 나중에 바꿀 방법이 화면에 없었다. */}
                            <ShowInListToggle
                              type="button"
                              $on={!!col.show_in_list}
                              onClick={() => {
                                const next = cols.map((c, i) => i === idx ? { ...c, show_in_list: !c.show_in_list } : c);
                                saveCols(next);
                              }}
                              title={t('modal.showInListHint', '리스트에 항상 표시') as string}
                              aria-label={t('modal.showInListHint', '리스트에 항상 표시') as string}
                              aria-pressed={col.show_in_list}
                            >
                              {col.show_in_list ? '◉' : '○'}
                            </ShowInListToggle>
                            {/* #284 — 삭제(×)는 **항목명 줄 끝**으로. 값 줄에 있으면 값 칸이
                                그만큼 좁아진다("항목들이 너무 좁게 끝나서 오른쪽에 불필요한 내용이 보여"). */}
                            <RemoveColBtn
                              type="button"
                              title={t('drawer.removeColumn', '항목 삭제') as string}
                              onClick={() => {
                                const remove = () => {
                                  const next = cols.filter((_, i) => i !== idx);
                                  // ★ 값을 지우지 않는다 - 아래 "삭제된 항목" 이 이 값을 되돌린다.
                                  //   지운 정의를 같이 적어 두어야 되돌릴 때 이름·형식이 그대로 살아난다.
                                  //   (안 적어 두면 옛 데이터처럼 id 에서 이름을 추론해야 한다.)
                                  const vals = { ...(detail.custom_values || {}) } as Record<string, unknown>;
                                  const prevRemoved = Array.isArray(vals.__removed_cols)
                                    ? (vals.__removed_cols as RemovedColMeta[]) : [];
                                  vals.__removed_cols = [
                                    ...prevRemoved.filter(r => r && r.id !== col.id),
                                    { id: col.id, name: col.name, type: col.type, removed_at: new Date().toISOString() },
                                  ].slice(-30);
                                  saveCols(next, vals);
                                };
                                // 비밀 칸은 값이 응답에 없다 — 값이 있으면 가린 채로 묻는다
                                const cur = col.type === 'secret'
                                  ? ((detail.secret_set || []).includes(col.id) ? '••••••' : '')
                                  : String((detail.custom_values || {})[col.id] ?? '').trim();
                                // 지우면 되돌릴 수 없다 — 값이 있으면 무엇을 잃는지 보여주고 묻는다.
                                if (cur) { setConfirmRemoveCol({ name: col.name || '', value: cur, run: remove }); return; }
                                remove();
                              }}
                            >×</RemoveColBtn>
                          </DrawerColHeadRow>
                          <DrawerColValueRow>
                            <InlineCellEdit
                              docId={detail.id}
                              colId={col.id}
                              colType={col.type}
                              initialValue={(detail.custom_values || {})[col.id] as string | undefined}
                              secretSet={(detail.secret_set || []).includes(col.id)}
                              businessId={businessId}
                              onSaved={(newVal) => {
                                // 비밀 칸은 값을 화면 상태에 남기지 않는다 — «값 있음» 표시만(응답과 같은 모양)
                                const patchDoc = <T extends { custom_values?: Record<string, unknown> | null; secret_set?: string[] }>(x: T): T => (col.type === 'secret'
                                  ? { ...x, secret_set: newVal ? Array.from(new Set([...(x.secret_set || []), col.id])) : (x.secret_set || []).filter(id => id !== col.id) }
                                  : { ...x, custom_values: { ...(x.custom_values || {}), [col.id]: newVal } });
                                setDocs(prev => prev.map(x => x.id === detail.id ? patchDoc(x) : x));
                                setDetail(prev => prev ? patchDoc(prev) : prev);
                              }}
                            />
                            {/* #284 — 상세에서도 값을 복사할 수 있게. 리스트와 같은 동작(useCopy 단일 원천). 비밀 칸은 칸 안의 «복사»(서버에서 받아 옴) */}
                            {col.type !== 'secret' && <DrawerCopyBtn value={(detail.custom_values || {})[col.id]} />}
                          </DrawerColValueRow>
                        </DrawerCustomRow>
                      ))}
                      <AddColBtn
                        type="button"
                        onClick={() => {
                          const id = `c${Math.random().toString(36).slice(2, 10)}`;
                          saveCols([...cols, { id, name: t('drawer.newColumn', '새 항목'), type: 'text', show_in_list: true }]);
                        }}
                      >+ {t('modal.addColumn', '항목 추가')}</AddColBtn>
                    </DrawerCustomList>
                    {/* --- 삭제된 항목 (#408) - 되돌릴 자리 ---
                        값은 custom_values 에 남아 있다(서버가 머지 저장). 여기서만 보이고,
                        되돌리면 항목이 그대로 살아난다. 완전 삭제는 한 번 더 묻는다. */}
                    {(() => {
                      const removed = collectRemovedCols(cols, detail.custom_values as Record<string, unknown>, detail.secret_set || []);
                      if (removed.length === 0) return null;
                      return (
                        <RemovedColsBox data-testid="qinfo-removed-cols">
                          <RemovedColsHead>
                            {t('drawer.removedCols', { defaultValue: '삭제된 항목' }) as string}
                            <RemovedColsCount>{removed.length}</RemovedColsCount>
                          </RemovedColsHead>
                          <RemovedColsHint>
                            {t('drawer.removedColsHint', { defaultValue: '되돌리면 값이 그대로 살아납니다.' }) as string}
                          </RemovedColsHint>
                          {removed.map(r => (
                            <RemovedColRow key={r.id}>
                              <RemovedColMain>
                                <RemovedColName>
                                  {r.name}
                                  {r.inferred && (
                                    <InferredTag title={t('drawer.inferredNameHint', { defaultValue: '지울 때 이름을 남기지 않아 항목 이름을 복구하지 못했습니다. 되돌린 뒤 바꿔주세요.' }) as string}>
                                      {t('drawer.inferredName', { defaultValue: '이름 추정' }) as string}
                                    </InferredTag>
                                  )}
                                </RemovedColName>
                                <RemovedColValue>{r.value}</RemovedColValue>
                              </RemovedColMain>
                              <RemovedColActions>
                                <RestoreColBtn
                                  type="button"
                                  data-testid={`qinfo-restore-${r.id}`}
                                  onClick={() => {
                                    const vals = { ...(detail.custom_values || {}) } as Record<string, unknown>;
                                    const prevRemoved = Array.isArray(vals.__removed_cols)
                                      ? (vals.__removed_cols as RemovedColMeta[]) : [];
                                    vals.__removed_cols = prevRemoved.filter(x => x && x.id !== r.id);
                                    saveCols([...cols, { id: r.id, name: r.name, type: r.type, show_in_list: true }], vals);
                                  }}
                                >{t('drawer.restoreCol', { defaultValue: '되돌리기' }) as string}</RestoreColBtn>
                                <PurgeColBtn
                                  type="button"
                                  data-testid={`qinfo-purge-${r.id}`}
                                  onClick={() => setConfirmPurgeCol({
                                    name: r.name,
                                    value: r.value,
                                    run: () => {
                                      // ★ 서버가 머지하므로 키를 빼서 보내는 것으로는 안 지워진다.
                                      //   지우려면 지우라고 말해야 한다 -> custom_values_unset.
                                      const vals = { ...(detail.custom_values || {}) } as Record<string, unknown>;
                                      const prevRemoved = Array.isArray(vals.__removed_cols)
                                        ? (vals.__removed_cols as RemovedColMeta[]) : [];
                                      vals.__removed_cols = prevRemoved.filter(x => x && x.id !== r.id);
                                      delete vals[r.id];
                                      saveCols(cols, vals, [r.id]);
                                    },
                                  })}
                                >{t('drawer.purgeCol', { defaultValue: '완전 삭제' }) as string}</PurgeColBtn>
                              </RemovedColActions>
                            </RemovedColRow>
                          ))}
                        </RemovedColsBox>
                      );
                    })()}
                  </DrawerSection>
                );
              })()}
              {/* 출처 — 이 정보가 어디서 왔는가 (#284 ⑤ "연결된 자료나 문서들도 오픈해서 보기 수월하고").
                  문서→Info 로 보낼 때 서버가 source_post_id/source_file_id 를 남겨 왔는데
                  화면이 읽지 않아 사용자에겐 없는 기능이었다. 첨부와 같은 행 구조를 쓰되
                  제거 버튼은 두지 않는다 — 출처는 편집 대상이 아니라 사실이다. */}
              {(detail.source_post || detail.source_file) && (
                <DrawerSection>
                  <SectionLabel>{t('drawer.source', '출처')}</SectionLabel>
                  <AttachList>
                    {detail.source_post && (
                      <AttachRow key={`sp-${detail.source_post.id}`}>
                        <AttachIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                          <polyline points="14 2 14 8 20 8"/>
                          <line x1="16" y1="13" x2="8" y2="13"/>
                          <line x1="16" y1="17" x2="8" y2="17"/>
                        </AttachIcon>
                        <AttachName>{detail.source_post.title}</AttachName>
                        {detail.source_post.category && <AttachMeta>{detail.source_post.category}</AttachMeta>}
                        <AttachAction
                          href={`/docs?post=${detail.source_post.id}`}
                          title={t('drawer.openPost', '문서 열기') as string}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                            <polyline points="15 3 21 3 21 9"/>
                            <line x1="10" y1="14" x2="21" y2="3"/>
                          </svg>
                        </AttachAction>
                      </AttachRow>
                    )}
                    {detail.source_file && (
                      <AttachRow key={`sf-${detail.source_file.id}`}>
                        <AttachIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                          <polyline points="14 2 14 8 20 8"/>
                        </AttachIcon>
                        <AttachNameCell><AttachThumb url={detail.source_file.preview_url} name={detail.source_file.file_name} /><AttachName>{detail.source_file.file_name}</AttachName></AttachNameCell>
                        <AttachMeta>{formatBytes(detail.source_file.file_size)}</AttachMeta>
                        {/* Drive 사본은 외부 링크라 그대로 열면 되고, 우리 저장소 파일은
                            인증이 필요해 링크로는 401 이다 — 그쪽만 인증 fetch 로 받는다. */}
                        <AttachAction
                          {...(detail.source_file.storage_provider === 'gdrive' && detail.source_file.external_url
                            ? { href: detail.source_file.external_url, target: '_blank', rel: 'noopener noreferrer' }
                            : {
                              as: 'button' as const, type: 'button' as const, disabled: dl.downloading,
                              onClick: () => dl.start(`/api/files/${businessId}/${detail.source_file!.id}/download`, detail.source_file!.file_name),
                            })}
                          title={dl.downloading ? (dl.progressText || '') : (t('drawer.download', '다운로드') as string)}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                            <polyline points="7 10 12 15 17 10"/>
                            <line x1="12" y1="15" x2="12" y2="3"/>
                          </svg>
                        </AttachAction>
                      </AttachRow>
                    )}
                  </AttachList>
                </DrawerSection>
              )}

              {/* 첨부 파일·문서 — AttachmentField 통합 컴포넌트로 통일 (사이클 P5 후속, 2026-05-14).
                  새 정보 등록 모달과 같은 UI/UX. 새 업로드는 표준 File 테이블 등록 후 즉시
                  attached_file_ids 에 link. 기존 파일/문서 선택도 즉시 PATCH updateKnowledge. */}
              <DrawerSection>
                <SectionLabel>
                  {t('drawer.attached', '첨부 파일·문서')}
                  {(((detail.attached_files?.length) || 0) + ((detail.attached_posts?.length) || 0)) > 0 && (
                    <small> ({((detail.attached_files?.length) || 0) + ((detail.attached_posts?.length) || 0)})</small>
                  )}
                </SectionLabel>

                {/* 현재 첨부된 파일 목록 — read-only 표시 + remove */}
                {(detail.attached_files?.length || 0) > 0 && (
                  <AttachList>
                    {(detail.attached_files || []).map(f => (
                      <AttachRow key={`f-${f.id}`}>
                        <AttachIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                          <polyline points="14 2 14 8 20 8"/>
                        </AttachIcon>
                        <AttachNameCell><AttachThumb url={f.preview_url} name={f.file_name} /><AttachName>{f.file_name}</AttachName></AttachNameCell>
                        <AttachMeta>{formatBytes(f.file_size)}</AttachMeta>
                        <AttachAction
                          {...(f.storage_provider === 'gdrive' && f.external_url
                            ? { href: f.external_url, target: '_blank', rel: 'noopener noreferrer' }
                            : {
                              as: 'button' as const, type: 'button' as const, disabled: dl.downloading,
                              onClick: () => dl.start(`/api/files/${businessId}/${f.id}/download`, f.file_name),
                            })}
                          title={dl.downloading ? (dl.progressText || '') : (t('drawer.download', '다운로드') as string)}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                            <polyline points="7 10 12 15 17 10"/>
                            <line x1="12" y1="15" x2="12" y2="3"/>
                          </svg>
                        </AttachAction>
                        <AttachRemoveBtn type="button" title={t('drawer.removeAttach', '제거') as string}
                          onClick={async () => {
                            const cur = Array.isArray(detail.attached_file_ids) ? detail.attached_file_ids : [];
                            const next = cur.filter(id => id !== f.id);
                            try {
                              await updateKnowledge(businessId, detail.id, { attached_file_ids: next });
                              setDetail(prev => prev ? { ...prev, attached_file_ids: next, attached_files: (prev.attached_files || []).filter(x => x.id !== f.id) } : prev);
                              setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, attached_file_ids: next } : x));
                            } catch { /* skip */ }
                          }}>×</AttachRemoveBtn>
                      </AttachRow>
                    ))}
                  </AttachList>
                )}

                {/* 현재 첨부된 문서 목록 — read-only 표시 + remove */}
                {(detail.attached_posts?.length || 0) > 0 && (
                  <AttachList>
                    {(detail.attached_posts || []).map(p => (
                      <AttachRow key={`p-${p.id}`}>
                        <AttachIcon viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                          <polyline points="14 2 14 8 20 8"/>
                          <line x1="16" y1="13" x2="8" y2="13"/>
                          <line x1="16" y1="17" x2="8" y2="17"/>
                        </AttachIcon>
                        <AttachName>{p.title}</AttachName>
                        {p.category && <AttachMeta>{p.category}</AttachMeta>}
                        <AttachAction
                          href={`/docs?post=${p.id}`}
                          title={t('drawer.openPost', '문서 열기') as string}
                        >
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                            <polyline points="15 3 21 3 21 9"/>
                            <line x1="10" y1="14" x2="21" y2="3"/>
                          </svg>
                        </AttachAction>
                        <AttachRemoveBtn type="button" title={t('drawer.removeAttach', '제거') as string}
                          onClick={async () => {
                            const cur = Array.isArray(detail.attached_post_ids) ? detail.attached_post_ids : [];
                            const next = cur.filter(id => id !== p.id);
                            try {
                              await updateKnowledge(businessId, detail.id, { attached_post_ids: next });
                              setDetail(prev => prev ? { ...prev, attached_post_ids: next, attached_posts: (prev.attached_posts || []).filter(x => x.id !== p.id) } : prev);
                              setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, attached_post_ids: next } : x));
                            } catch { /* skip */ }
                          }}>×</AttachRemoveBtn>
                      </AttachRow>
                    ))}
                  </AttachList>
                )}

                {/* 추가 영역 — AttachmentField (등록 모달과 동일 컴포넌트) */}
                <AttachmentField
                  businessId={businessId}
                  uploads={[]}
                  onUploadsChange={async (files) => {
                    if (files.length === 0) return;
                    // 새 업로드 → 표준 File 등록 → file_id + 메타 받음 → attached_file_ids 에 추가
                    const newAttached: KbDetail['attached_files'] = [];
                    const newFileIds: number[] = [];
                    for (const file of files) {
                      try {
                        const r = await uploadMyFile(businessId, file);
                        if (r.success && r.file) {
                          const fid = Number(String(r.file.id).replace(/^direct-/, ''));
                          if (Number.isFinite(fid)) {
                            newFileIds.push(fid);
                            newAttached!.push({
                              id: fid,
                              file_name: r.file.file_name,
                              file_size: r.file.file_size,
                              mime_type: r.file.mime_type || null,
                              storage_provider: r.file.storage_provider || 'planq',
                              external_url: null,
                            });
                          }
                        }
                      } catch { /* 한 건 실패해도 다른 파일은 계속 */ }
                    }
                    if (newFileIds.length === 0) return;
                    const current = Array.isArray(detail.attached_file_ids) ? detail.attached_file_ids : [];
                    const next = Array.from(new Set([...current, ...newFileIds]));
                    try {
                      await updateKnowledge(businessId, detail.id, { attached_file_ids: next });
                      setDetail(prev => prev ? {
                        ...prev,
                        attached_file_ids: next,
                        attached_files: [...(prev.attached_files || []), ...(newAttached || [])],
                      } : prev);
                      setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, attached_file_ids: next } : x));
                    } catch { /* skip */ }
                  }}
                  existingFileIds={detail.attached_file_ids || []}
                  onExistingFileIdsChange={async (ids, known) => {
                    // 추가된 ID 만 빠르게 PATCH (제거는 위 AttachRemoveBtn 에서 처리)
                    const current = Array.isArray(detail.attached_file_ids) ? detail.attached_file_ids : [];
                    const added = ids.filter(id => !current.includes(id));
                    if (added.length === 0) return;
                    const next = Array.from(new Set([...current, ...added]));
                    try {
                      await updateKnowledge(businessId, detail.id, { attached_file_ids: next });
                      // 새로 추가된 파일들의 메타 합치기 — 이미 fetch 된 wsFiles 에서 lookup
                      const addedMeta = added
                        .map(id => (wsFiles || []).find(f => Number(String(f.id).replace(/^direct-/, '')) === id))
                        .filter((f): f is ProjectFile => !!f && typeof f.id !== 'undefined')
                        .map(f => ({
                          id: Number(String(f.id).replace(/^direct-/, '')),
                          file_name: f.file_name, file_size: f.file_size,
                          mime_type: f.mime_type || null,
                          storage_provider: f.storage_provider || 'planq',
                          external_url: f.external_url || null,
                        }));
                      // Drive 에서 방금 들인 파일은 wsFiles 에 없다 — 첨부 칸이 준 이름으로 바로 보인다
                      for (const id of added) {
                        if (known[id] && !addedMeta.some(m => m.id === id)) addedMeta.push({ id, file_name: known[id].name, file_size: known[id].size, mime_type: null, storage_provider: 'planq', external_url: null });
                      }
                      setDetail(prev => prev ? {
                        ...prev,
                        attached_file_ids: next,
                        attached_files: [...(prev.attached_files || []), ...addedMeta],
                      } : prev);
                      setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, attached_file_ids: next } : x));
                    } catch { /* skip */ }
                  }}
                  includePosts
                  existingPostIds={detail.attached_post_ids || []}
                  onExistingPostIdsChange={async (ids) => {
                    const current = Array.isArray(detail.attached_post_ids) ? detail.attached_post_ids : [];
                    const added = ids.filter(id => !current.includes(id));
                    if (added.length === 0) return;
                    const next = Array.from(new Set([...current, ...added]));
                    try {
                      await updateKnowledge(businessId, detail.id, { attached_post_ids: next });
                      const addedMeta = added
                        .map(id => (wsPosts || []).find(p => p.id === id))
                        .filter((p): p is PostRow => !!p)
                        .map(p => ({ id: p.id, title: p.title, project_id: p.project_id ?? null, category: p.category ?? null }));
                      setDetail(prev => prev ? {
                        ...prev,
                        attached_post_ids: next,
                        attached_posts: [...(prev.attached_posts || []), ...addedMeta],
                      } : prev);
                      setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, attached_post_ids: next } : x));
                    } catch { /* skip */ }
                  }}
                  workspaceFiles={wsFiles}
                />
              </DrawerSection>
              {/* ★ 2026-10-04 (Irene: "정보부터 보여야 하는데 불필요한 게 다 위에 있어") — 본문·항목·첨부가 먼저,
                  분류·공개 범위·보안등급·태그·상태는 맨 아래 설정 칸. 열자마자 보는 것은 내용이어야 한다. */}
              <DrawerSection>
                <SectionLabel>{t('drawer.settings', '분류·공개 범위')}</SectionLabel>
                <MetaGrid>
                  <MetaLabel>{t('drawer.category')}</MetaLabel>
                  <MetaEditWrap>
                    {/* 2026-11-17 — 등록 창과 같은 KbCategoryPicker. 마지막 하나를 지우면 저장하지 않고(서버는 최소 1개)
                        «하나 이상 남겨야 저장» 을 보여 준다 — 그 상태에서 새로 고르면 그때 저장한다. */}
                    <KbCategoryPicker key={detail.id} businessId={businessId}
                      value={catPending && catPending.id === detail.id ? catPending.cats : docCats(detail)}
                      master={catMaster} orphan={catOrphan} onCreated={reloadCategories}
                      hasError={!!(catPending && catPending.id === detail.id)}
                      testId="kb-drawer-category"
                      onChange={async (next) => {
                        const cur = docCats(detail);
                        if (next.length === 0) { setCatPending({ id: detail.id, cats: [] }); setCatError(t('drawer.catNeedOne', '카테고리를 하나 이상 남겨야 저장돼요') as string); return; }
                        setCatPending(null);
                        if (next.length === cur.length && next.every((v, i) => v === cur[i])) { setCatError(null); return; }
                        try {
                          await updateKnowledge(businessId, detail.id, { categories: next });
                          setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, categories: next, category: next[0] } : x));
                          setDetail(prev => prev ? { ...prev, categories: next, category: next[0] } : prev);
                          setCatError(null);
                        } catch (e) { setCatError(t('drawer.catSaveErr') as string); }
                      }} />
                    {catError && <CatErrText role="alert">{catError}</CatErrText>}
                  </MetaEditWrap>
                  {/* N+65 — 상세 패널 visibility 통합 (등록 모달과 동일 VisibilityField). 옛 scope/project/client/read_policy 4 row 폐지. */}
                  <MetaLabel>{t('drawer.visibility', { defaultValue: '공개' }) as string}</MetaLabel>
                  <MetaEditWrap style={{ gridColumn: '1 / -1' }}>
                    <VisibilityField
                      labels={{ L4: { hint: t('modal.vClientHint') as string } }}  /* Q info 고객 범위 = 고객 홈 › 자료에서 읽기 전용(CLIENT_QINFO_VIEW) */
                      value={parseVisibility({
                        vlevel: detail.vlevel ?? null,
                        scope: detail.scope ?? null,
                        read_policy: detail.read_policy ?? null,
                        project_id: detail.project_id ?? null,
                        client_id: detail.client_id ?? null,
                        client_ids: detail.client_ids ?? null,
                        target_member_ids: detail.target_member_ids ?? null,
                      })}
                      onChange={async (v: VisibilityValue) => {
                        const payload = serializeVisibility(v);
                        try {
                          const updated = await updateKnowledge(businessId, detail.id, payload);
                          setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, ...updated } : x));
                          setDetail(prev => prev ? { ...prev, ...updated } : prev);
                        } catch { /* skip */ }
                      }}
                      projects={projects.map(p => ({ id: p.id, name: p.name }))}
                      clients={clients.map(c => ({ id: c.id, display_name: c.display_name, biz_name: c.biz_name, company_name: c.company_name }))}
                      members={members}
                    />
                  </MetaEditWrap>
                  {/* 연결 프로젝트 — 소속(공개 범위의 프로젝트)은 하나 그대로, 다른 프로젝트 정보 탭에도 보이게 건다(문서·파일과 같은 칸) */}
                  <MetaLabel>{t('projectRefs.label', { ns: 'common' }) as string}</MetaLabel>
                  <MetaEditWrap style={{ gridColumn: '1 / -1' }}>
                    <ProjectRefsField key={`kb-refs-${detail.id}`} entityType="kb" entityId={detail.id} businessId={businessId}
                      homeProjectId={detail.project_id ?? null}
                      vlevel={detail.vlevel === 'L1' || (!detail.vlevel && detail.scope === 'private') ? 'L1' : (detail.vlevel ?? null)} />
                  </MetaEditWrap>
                  {/* D4 #62 — 보안등급 (visibility 와 별개 축. 내부·기밀은 외부 공유·번들 차단) */}
                  <MetaLabel>
                    {t('securityLevel.label', { defaultValue: '보안등급', ns: 'common' }) as string}
                    {detail.security_level && detail.security_level !== 'general' && (
                      <span style={{ marginLeft: 6 }}><SecurityLevelBadge level={detail.security_level} /></span>
                    )}
                  </MetaLabel>
                  <MetaEditWrap style={{ gridColumn: '1 / -1' }}>
                    <PlanQSelect
                      size="sm" isClearable={false} isSearchable={false}
                      value={{ value: detail.security_level || 'general', label: secLabel(detail.security_level || 'general') }}
                      options={(['general', 'internal', 'confidential'] as const).map((lv) => ({ value: lv, label: secLabel(lv) }))}
                      onChange={async (o) => {
                        const lv = (((o as { value?: string })?.value) || 'general') as 'general' | 'internal' | 'confidential';
                        try {
                          const r = await updateKbSecurityLevel(detail.id, lv);
                          setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, security_level: lv } : x));
                          setDetail(prev => prev ? { ...prev, security_level: lv, ...(r.revoked_share ? { share_token: null } : {}) } : prev);
                        } catch { /* keep current on error */ }
                      }}
                    />
                    <SecLevelHint>{t(`securityLevel.${detail.security_level || 'general'}Hint`, { defaultValue: '', ns: 'common' }) as string}</SecLevelHint>
                    {(detail.security_level || 'general') !== 'general' && detail.vlevel === 'L4' && (
                      <SecLevelWarn data-testid="kb-detail-security-client-warn">
                        {t('securityLevel.kbClientHidden', { defaultValue: '내부·기밀 등급은 고객 화면에 보이지 않아요. 고객이 봐야 하면 «일반» 으로 두세요.' }) as string}
                      </SecLevelWarn>
                    )}
                  </MetaEditWrap>
                  <MetaLabel>{t('drawer.tags', '태그')}</MetaLabel>
                  <MetaEditWrap>
                    <TagsEdit
                      docId={detail.id}
                      businessId={businessId}
                      initialValue={Array.isArray(detail.tags) ? detail.tags : []}
                      onSaved={(tags) => {
                        setDocs(prev => prev.map(x => x.id === detail.id ? { ...x, tags } : x));
                        setDetail(prev => prev ? { ...prev, tags } : prev);
                      }}
                      onError={() => setActionError(t('errors.saveFailed', '저장에 실패했습니다. 권한을 확인하거나 다시 시도해 주세요.') as string)}
                    />
                  </MetaEditWrap>
                  {/* N+65 — read_policy 옛 2 select 제거. visibility 에 통합됨. */}
                  <MetaLabel>{t('drawer.status')}</MetaLabel>
                  {/* #333 — status 만 보고 "사용 가능" 을 찍으면 거짓말이 된다.
                      Cue 검색은 청크(KbChunk)를 훑는다. 청크가 0 이면 status 가 ready 여도 검색에 안 잡힌다.
                      운영 실측 2026-08-20: ready·청크 있음 5건 / ready·청크 0 **82건** 이 전부 "사용 가능" 으로 보였다. */}
                  <MetaValue
                    title={detail.status === 'ready' && !(Number(detail.chunk_count) > 0)
                      ? (t('status.readyNoChunksHint', '본문 색인이 아직 만들어지지 않아 Cue 답변에 쓰이지 않습니다. 본문을 저장하면 다시 색인됩니다.') as string)
                      : undefined}
                  >
                    {detail.status === 'ready' && !(Number(detail.chunk_count) > 0)
                      ? (t('status.readyNoChunks', 'Cue 검색 미반영') as string)
                      : (t(`status.${detail.status}`) as string)}
                  </MetaValue>
                  <MetaLabel>{t('drawer.createdAt')}</MetaLabel>
                  <MetaValue>{formatDateSafe(detail.created_at ?? (detail as { createdAt?: string }).createdAt)}</MetaValue>
                  <MetaLabel>{t('drawer.updatedAt')}</MetaLabel>
                  <MetaValue>{formatDateSafe(detail.updated_at ?? (detail as { updatedAt?: string }).updatedAt)}</MetaValue>
                </MetaGrid>
              </DrawerSection>
            </DrawerSections>
          )}
        </DetailDrawer.Body>
        <DetailDrawer.Footer>
          <ShareFooterBtn type="button" onClick={() => setShareOpen(true)} title={t('drawer.share', { defaultValue: '공유' }) as string}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" />
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
              <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
            </svg>
            {t('drawer.share', { defaultValue: '공유' }) as string}
          </ShareFooterBtn>
          <Spacer />
          <DangerBtn type="button" onClick={() => detailId && setConfirmDelete(detailId)}>{t('drawer.delete')}</DangerBtn>
        </DetailDrawer.Footer>
      </DetailDrawer>

      {/* 공유 모달 (단건) */}
      {shareOpen && detail && (
        <ShareModal
          open={shareOpen}
          entityType="kb_document"
          entityId={detail.id}
          entityTitle={detail.title}
          onClose={() => setShareOpen(false)}
        />
      )}

      {/* N+93 — 번들(다건/카테고리) 공유 결과 링크 모달 (#6) */}
      {bundleShare && (
        <BundleBackdrop onClick={() => setBundleShare(null)}>
          <BundleCard onClick={(e) => e.stopPropagation()}>
            <BundleHead>
              <BundleTitle>{t('select.bundleShareTitle', '공유 링크가 생성됐어요') as string}</BundleTitle>
              <BundleClose type="button" onClick={() => setBundleShare(null)} aria-label={t('modal.close', { defaultValue: '닫기' }) as string}>×</BundleClose>
            </BundleHead>
            <BundleDesc>{t('select.bundleShareDesc', { label: bundleShare.label, defaultValue: `${bundleShare.label} · 받는 사람은 문서처럼 미리볼 수 있어요.` }) as string}</BundleDesc>
            <BundleLinkRow>
              <BundleLinkInput readOnly value={bundleShare.url} onFocus={(e) => e.currentTarget.select()} />
              <BundleCopyBtn type="button" onClick={async () => {
                try { await navigator.clipboard.writeText(bundleShare.url); setBundleCopied(true); setTimeout(() => setBundleCopied(false), 2000); } catch { /* ignore */ }
              }}>{bundleCopied ? t('select.copied', '복사됨 ✓') : t('select.copy', '복사')}</BundleCopyBtn>
            </BundleLinkRow>
            <BundleOpen href={bundleShare.url} target="_blank" rel="noreferrer">{t('select.bundleOpen', '미리보기 열기 →') as string}</BundleOpen>
          </BundleCard>
        </BundleBackdrop>
      )}

      {/* ─── 삭제 확인 ─── */}
      <ConfirmDialog
        isOpen={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete !== null && performDelete(confirmDelete)}
        title={t('drawer.delete') as string}
        message={t('drawer.deleteConfirm') as string}
        confirmText={t('drawer.delete') as string}
        cancelText={t('modal.cancel') as string}
        variant="danger"
      />

      {/* ─── 항목 삭제 확인 (#408) — 값이 든 항목은 되돌릴 수 없다 ─── */}
      <ConfirmDialog
        isOpen={confirmRemoveCol !== null}
        onClose={() => setConfirmRemoveCol(null)}
        onConfirm={() => {
          const c = confirmRemoveCol;
          setConfirmRemoveCol(null);
          c?.run();
        }}
        title={t('drawer.removeColumn', '항목 삭제') as string}
        message={t('drawer.removeColumnConfirm', {
          defaultValue: '"{{name}}" 항목을 지웁니다. 값 "{{value}}" 은 아래 "삭제된 항목" 에 남아 되돌릴 수 있습니다.',
          name: confirmRemoveCol?.name || '',
          value: (confirmRemoveCol?.value || '').slice(0, 60),
        }) as string}
        confirmText={t('drawer.removeColumn', '항목 삭제') as string}
        cancelText={t('modal.cancel') as string}
        variant="danger"
      />

      {/* --- 완전 삭제 확인 (#408) - 되돌릴 자리에서 값을 정말 지운다 --- */}
      <ConfirmDialog
        isOpen={confirmPurgeCol !== null}
        onClose={() => setConfirmPurgeCol(null)}
        onConfirm={() => {
          const c = confirmPurgeCol;
          setConfirmPurgeCol(null);
          c?.run();
        }}
        title={t('drawer.purgeCol', { defaultValue: '완전 삭제' }) as string}
        message={t('drawer.purgeColConfirm', {
          defaultValue: '"{{name}}" 의 값 "{{value}}" 을(를) 완전히 지웁니다. 이번에는 되돌릴 수 없습니다.',
          name: confirmPurgeCol?.name || '',
          value: (confirmPurgeCol?.value || '').slice(0, 60),
        }) as string}
        confirmText={t('drawer.purgeCol', { defaultValue: '완전 삭제' }) as string}
        cancelText={t('modal.cancel') as string}
        variant="danger"
      />

      {/* ─── 일괄 삭제 확인 ─── */}
      <ConfirmDialog
        isOpen={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={async () => {
          const ids = Array.from(selectedIds);
          for (const id of ids) {
            try { await deleteKnowledge(businessId, id); } catch { /* skip */ }
          }
          setBulkDeleteOpen(false);
          setSelectedIds(new Set());
          setSelectMode(false);
          await load();
        }}
        title={t('select.deleteTitle', '선택 항목 삭제') as string}
        message={t('select.deleteConfirm', '{{n}}건을 삭제합니다. 되돌릴 수 없습니다.', { n: selectedIds.size }) as string}
        confirmText={t('select.delete', '선택 삭제') as string}
        cancelText={t('modal.cancel') as string}
        variant="danger"
      />

      {/* ─── 사이클 P3 — 통합 단일 폼 등록 모달 ─── */}
      {modalOpen && (
        <CreateDrawer
          open
          wide
          onClose={() => { if (!submitting) closeModal(); }}
          title={t('modal.title')}
          onSubmit={submit}
          submitting={submitting}
          submitLabel={t('modal.save')}
        >
              {/* 1) 제목 (필수) */}
              <Field>
                <Label>{t('modal.titleLabel')} <RequiredMark>*</RequiredMark></Label>
                <TextInput value={draft.title} onChange={e => setDraft(d => ({ ...d, title: e.target.value }))}
                  placeholder={t('modal.titlePh') as string} maxLength={300} />
              </Field>

              {/* 2) 카테고리 — LEGACY 6 + master + orphan, 치면 후보·없으면 만들기 (KbCategoryPicker) */}
              <Field>
                <Label>{t('modal.category')}</Label>
                {/* 2026-11-17 — 한 칸: 치면 후보, 없으면 «만들기». 옛 «새 카테고리 이름 + [추가]» 줄은 없앴다(KbCategoryPicker 머리말) */}
                <KbCategoryPicker businessId={businessId}
                  value={draft.categories}
                  master={catMaster} orphan={catOrphan} onCreated={reloadCategories}
                  hasError={draft.categories.length === 0 && !!submitError}
                  testId="kb-modal-category"
                  onChange={(next) => setDraft(d => ({ ...d, categories: next, category: next[0] || d.category }))} />
              </Field>

              {/* 3) 사용자 정의 항목 추가 */}
              <Field>
                <Label>{t('modal.customColumns', '항목 추가')} <OptionalMark>{t('modal.optional', '(선택)')}</OptionalMark></Label>
                <CustomColList>
                  {draft.custom_columns.map((col, idx) => (
                    <CustomColRow key={col.id}>
                      <CustomColInput
                        type="text" placeholder={t('modal.colNamePh', '항목명') as string}
                        value={col.name}
                        onChange={e => {
                          const cols = [...draft.custom_columns];
                          cols[idx] = { ...col, name: e.target.value };
                          setDraft(d => ({ ...d, custom_columns: cols }));
                        }}
                      />
                      <CustomColTypeSel>
                        <PlanQSelect size="sm" isSearchable={false}
                          value={{ value: col.type, label: COL_TYPE_DEFAULT_LABEL[col.type] ? t(`colType.${col.type}`, { defaultValue: COL_TYPE_DEFAULT_LABEL[col.type] }) : col.type }}
                          onChange={(opt) => {
                            const cols = [...draft.custom_columns];
                            cols[idx] = { ...col, type: (opt as PlanQSelectOption | null)?.value as string || 'text' };
                            setDraft(d => ({ ...d, custom_columns: cols }));
                          }}
                          options={Object.entries(COL_TYPE_DEFAULT_LABEL).map(([v, l]) => ({ value: v, label: t(`colType.${v}`, { defaultValue: l }) }))} />
                      </CustomColTypeSel>
                      <ShowInListToggle
                        type="button"
                        $on={col.show_in_list}
                        onClick={() => {
                          const cols = [...draft.custom_columns];
                          cols[idx] = { ...col, show_in_list: !col.show_in_list };
                          setDraft(d => ({ ...d, custom_columns: cols }));
                        }}
                        title={t('modal.showInListHint', '리스트에 항상 표시') as string}
                      >
                        {col.show_in_list ? '◉' : '○'}
                      </ShowInListToggle>
                      <RemoveColBtn type="button" onClick={() => {
                        const cols = draft.custom_columns.filter((_, i) => i !== idx);
                        const vals = { ...draft.custom_values };
                        delete vals[col.id];
                        setDraft(d => ({ ...d, custom_columns: cols, custom_values: vals }));
                      }}>×</RemoveColBtn>
                      <CustomColInput $wide
                        type={col.type === 'date' ? 'date' : col.type === 'number' ? 'number' : 'text'}
                        placeholder={t('modal.colValuePh', '값') as string}
                        value={String(draft.custom_values[col.id] || '')}
                        onChange={e => setDraft(d => ({ ...d, custom_values: { ...d.custom_values, [col.id]: e.target.value } }))}
                      />
                    </CustomColRow>
                  ))}
                  <AddColBtn type="button" onClick={() => {
                    const id = `c${Math.random().toString(36).slice(2, 10)}`;
                    setDraft(d => ({ ...d, custom_columns: [...d.custom_columns, { id, name: '', type: 'text', show_in_list: true }] }));
                  }}>+ {t('modal.addColumn', '항목 추가')}</AddColBtn>
                </CustomColList>
              </Field>

              {/* 4) 내용 — N+72-5: TextArea → RichEditor (Tiptap, HTML 출력). Q docs 와 동일 에디터 */}
              <Field>
                <Label>{t('modal.body')} <OptionalMark>{t('modal.optional', '(선택)')}</OptionalMark></Label>
                <RichEditor
                  value={draft.body}
                  onChange={(html) => setDraft(d => ({ ...d, body: html }))}
                  placeholder={t('modal.bodyPh') as string}
                  minHeight={200}
                  /* ★ 운영 #378 — 이 경로는 **백엔드에 없다**(실측 404). 본문에 이미지를 넣어도
                    아무 일도 일어나지 않았다(RichEditor 는 실패를 조용히 삼킨다).
                    Q Task 가 이미 쓰는 정식 업로드 경로로 통일한다 — File 로 등록되어
                    Q File 목록에도 잡히고(Irene: "파일메뉴로 들어가야"), 응답의
                    preview_url 은 인증 없이 <img> 가 읽는 UUID 경로다. */
                  uploadUrl={businessId ? `/api/files/${businessId}` : undefined}
                />
              </Field>

              {/* 5) 공개 범위 — N+65 VisibilityField 공통 컴포넌트 (등록·상세 동일 UI) */}
              <Field>
                <Label>{t('modal.readPolicy', { defaultValue: '공개' }) as string}</Label>
                <VisibilityField collapsible
                  labels={{ L4: { hint: t('modal.vClientHint') as string } }}
                  value={{
                    vlevel: draft.vlevel,
                    variant: draft.vlevel === 'L2'
                      ? (draft.scope === 'project' ? 'L2_project' : 'L2_members')
                      : draft.vlevel,
                    project_id: draft.project_id,
                    client_ids: draft.client_ids,
                    target_member_ids: draft.target_member_ids,
                  }}
                  onChange={(v) => {
                    const ser = serializeVisibility(v);
                    setDraft(d => ({
                      ...d,
                      vlevel: v.vlevel,
                      scope: v.variant === 'L1' ? 'private'
                        : v.variant === 'L2_project' ? 'project'
                        : v.variant === 'L4' ? 'client'
                        : 'workspace',
                      read_policy: v.variant === 'L2_members' ? 'owner' : 'all',
                      project_id: ser.project_id,
                      client_id: ser.client_id,
                      client_ids: ser.client_ids,
                      target_member_ids: ser.target_member_ids,
                    }));
                  }}
                  projects={projects.map(p => ({ id: p.id, name: p.name }))}
                  clients={clients.map(c => ({ id: c.id, display_name: c.display_name, biz_name: c.biz_name, company_name: c.company_name }))}
                  members={members}
                />
              </Field>

              {/* 5-1) 보안등급 — 상세 패널과 같은 칸·같은 문구. 공개 범위(누가 보나)와 다른 축(밖으로 나가는가) */}
              <Field>
                <Label>
                  {t('securityLevel.label', { defaultValue: '보안등급', ns: 'common' }) as string}
                  {draft.security_level !== 'general' && (
                    <span style={{ marginLeft: 6 }}><SecurityLevelBadge level={draft.security_level} /></span>
                  )}
                </Label>
                <div data-testid="kb-modal-security">
                  <PlanQSelect
                    size="sm" isClearable={false} isSearchable={false}
                    value={{ value: draft.security_level, label: secLabel(draft.security_level) }}
                    options={(['general', 'internal', 'confidential'] as const).map((lv) => ({ value: lv, label: secLabel(lv) }))}
                    onChange={(o) => {
                      const lv = (((o as { value?: string })?.value) || 'general') as KbSecurityLevel;
                      setDraft(d => ({ ...d, security_level: lv }));
                    }}
                  />
                </div>
                <SecLevelHint>{t(`securityLevel.${draft.security_level}Hint`, { defaultValue: '', ns: 'common' }) as string}</SecLevelHint>
                {draft.security_level !== 'general' && draft.vlevel === 'L4' && (
                  <SecLevelWarn data-testid="kb-modal-security-client-warn">
                    {t('securityLevel.kbClientBlocked', '고객 범위는 «일반» 등급만 고를 수 있어요. 고객이 봐야 하면 «일반» 으로, 아니면 공개 범위를 바꾸세요.') as string}
                  </SecLevelWarn>
                )}
              </Field>

              {/* 6) 자료 첨부 — 새 업로드 + 기존 파일/문서 연결 (AttachmentField 통합 컴포넌트)
                  사이클 P5 후속 (2026-05-14) — 상세 우측 패널과 동일 UI/UX 통일. */}
              <Field>
                <Label>{t('modal.attach', '자료 첨부')} <OptionalMark>{t('modal.optional')}</OptionalMark></Label>
                <AttachmentField collapsible
                  businessId={businessId}
                  uploads={uploadFiles}
                  onUploadsChange={setUploadFiles}
                  existingFileIds={Array.from(pickedFileIds)}
                  onExistingFileIdsChange={(ids) => setPickedFileIds(new Set(ids))}
                  includePosts
                  existingPostIds={Array.from(pickedPostIds)}
                  onExistingPostIdsChange={(ids) => setPickedPostIds(new Set(ids))}
                  workspaceFiles={wsFiles}
                  accept=".txt,.md,.markdown,.html,.htm,.json,.csv,.log,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
                />
              </Field>

              {submitError && <ErrorBox>{submitError}</ErrorBox>}
              {resultMsg && <SuccessBox>{resultMsg}</SuccessBox>}
        </CreateDrawer>
      )}

      {aiIngestOpen && businessId && (
        <KbAiIngestModal businessId={businessId} scope={projectMode ? 'project' : 'workspace'} projectId={projectMode ? projectId : undefined} onClose={() => setAiIngestOpen(false)} onSaved={() => { setAiIngestOpen(false); load(); }} />
      )}
      {csvIngestOpen && businessId && (
        <KbCsvIngestModal businessId={businessId} onClose={() => setCsvIngestOpen(false)} onSaved={() => { setCsvIngestOpen(false); load(); }} />
      )}
      {businessId && (
        <TrashDrawer
          open={trashOpen}
          initialTab="info"
          businessId={businessId}
          onClose={() => setTrashOpen(false)}
          onChanged={() => { void load(); }}
        />
      )}
    </PageShell>
  );
};

export default KnowledgePage;

// ─── DetailDrawer 제목 편집 (헤더 인라인) ───
const DrawerTitleEdit: React.FC<{
  docId: number;
  businessId: number;
  initialValue: string;
  onSaved: (v: string) => void;
}> = ({ docId, businessId, initialValue, onSaved }) => {
  const { t } = useTranslation('knowledge');
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(initialValue);
  React.useEffect(() => { if (!editing) setDraft(initialValue); }, [initialValue, editing]);
  const commit = async () => {
    setEditing(false);
    if (draft.trim() === initialValue) return;
    try { await updateKnowledge(businessId, docId, { title: draft.trim() }); onSaved(draft.trim()); } catch { /* skip */ }
  };
  if (!editing) {
    // title 속성에 **전체 제목**을 담는다 — 한 줄로 자른 뒤에도 원문을 확인할 수 있어야 한다.
    //   편집 안내는 접근성 라벨로 남긴다(툴팁 자리는 제목이 쓴다).
    return (
      <DrawerTitle
        onClick={() => setEditing(true)}
        title={initialValue}
        role="button"
        tabIndex={0}
        aria-label={`${initialValue} — ${t('inline.editHint', '클릭해서 편집')}`}
        onKeyDown={(e) => { if (isEnterAction(e) || e.key === ' ') { e.preventDefault(); setEditing(true); } }}
      >{initialValue}</DrawerTitle>
    );
  }
  return (
    <DrawerTitleInput
      autoFocus
      value={draft}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (isEnterAction(e)) (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') { setDraft(initialValue); setEditing(false); }
      }}
    />
  );
};
// 행 제목 인라인 편집 — Q task 패턴 (클릭 → input 변환 → blur 저장)
/* RowTitleEdit(리스트 제목 인라인 편집)는 제거됐다 (#143) — 리스트는 조회·복사 전용,
   제목 편집은 우측 패널의 DrawerTitleEdit 한 곳. 죽은 코드를 남기면 다음 사람이 다시 쓴다. */

const DrawerTitleInput = styled.input`
  font-size: 1rem; font-weight: 700; color: #0F172A;
  padding: 4px 8px;
  border: 1px solid #14B8A6; border-radius: 6px;
  background: #FFFFFF; width: 100%;
  &:focus { outline: none; box-shadow: 0 0 0 2px rgba(20,184,166,0.2); }
`;

// ─── DetailDrawer 본문 편집 (textarea 인라인) ───
const DrawerBodyEdit: React.FC<{
  docId: number;
  businessId: number;
  initialValue: string;
  onSaved: (newVal: string) => void;
  onError?: () => void;
}> = ({ docId, businessId, initialValue, onSaved, onError }) => {
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(initialValue || '');
  const { open: openLightbox, lightbox } = useImageLightbox();
  React.useEffect(() => { if (!editing) setDraft(initialValue || ''); }, [initialValue, editing]);
  // #121 — 읽기뷰 본문 이미지 클릭 시 확대(라이트박스). img 아니면 편집 진입.
  const onBodyClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const tgt = e.target as HTMLElement;
    if (tgt.tagName === 'IMG') {
      e.stopPropagation();
      const imgs = Array.from(e.currentTarget.querySelectorAll('img')).map((im) => ({ src: (im as HTMLImageElement).src, alt: (im as HTMLImageElement).alt }));
      const idx = imgs.findIndex((x) => x.src === (tgt as HTMLImageElement).src);
      openLightbox(imgs, Math.max(0, idx));
      return;
    }
    setEditing(true);
  };
  const commit = async () => {
    if (draft === (initialValue || '')) { setEditing(false); return; }
    // 옛 회귀: 실패를 silently 삼키고 editing 닫아 "수정 안 됨"으로 보였음. 실패 시 editing 유지 + 부모 배너 노출.
    try {
      await updateKnowledge(businessId, docId, { body: draft });
      onSaved(draft);
      setEditing(false);
    } catch {
      onError?.();
    }
  };
  // N+72-5 — RichEditor (HTML) — 화면 표시도 dangerouslySetInnerHTML 으로 HTML 렌더
  if (!editing) {
    const v = initialValue || '';
    if (!v) return <BodyClickable onClick={() => setEditing(true)}>—</BodyClickable>;
    // 옛 plain text 안 깨지게 — HTML 형태 아니면 <p> wrap
    const isHtml = /<[a-z][\s\S]*>/i.test(v);
    // ★ 공개 KB 페이지 2곳은 정화를 태우는데 **워크스페이스 내부 화면만 빠져 있었다**
    //   (2026-09-02 보안감사). 같은 데이터를 그리면 같은 정화를 태운다.
    const html = richHtmlForView(isHtml ? v : `<p>${v.replace(/\n/g, '<br/>')}</p>`);
    return <><BodyClickable onClick={onBodyClick} dangerouslySetInnerHTML={{ __html: html }} />{lightbox}</>;
  }
  return (
    <BodyEditWrap>
      <RichEditor
        value={draft}
        onChange={setDraft}
        onBlur={() => commit()}
        minHeight={180}
        /* ★ 운영 #378 — 이 경로는 **백엔드에 없다**(실측 404). 본문에 이미지를 넣어도
                    아무 일도 일어나지 않았다(RichEditor 는 실패를 조용히 삼킨다).
                    Q Task 가 이미 쓰는 정식 업로드 경로로 통일한다 — File 로 등록되어
                    Q File 목록에도 잡히고(Irene: "파일메뉴로 들어가야"), 응답의
                    preview_url 은 인증 없이 <img> 가 읽는 UUID 경로다. */
                  uploadUrl={businessId ? `/api/files/${businessId}` : undefined}
      />
    </BodyEditWrap>
  );
};

const BodyClickable = styled.div`
  padding: 10px 12px; background: #F8FAFC; border-radius: 6px; cursor: text;
  &:hover { background: #F0FDFA; }
  ${richTextViewCss}
  & img { cursor: zoom-in; border-radius: 6px; }
`;
const BodyEditWrap = styled.div`
  border: 1px solid #14B8A6; border-radius: 8px;
  padding: 6px;
  & .ProseMirror { min-height: 180px; }
`;

// 태그 인라인 편집 — 쉼표 구분 input. blur 시 저장.
const TagsEdit: React.FC<{
  docId: number;
  businessId: number;
  initialValue: string[];
  onSaved: (tags: string[]) => void;
  onError?: () => void;
}> = ({ docId, businessId, initialValue, onSaved, onError }) => {
  const { t } = useTranslation('knowledge');
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState((initialValue || []).join(', '));
  React.useEffect(() => { if (!editing) setDraft((initialValue || []).join(', ')); }, [initialValue, editing]);
  const commit = async () => {
    const next = draft.split(',').map(s => s.trim()).filter(Boolean).slice(0, 12);
    const cur = initialValue || [];
    if (next.length === cur.length && next.every((v, i) => v === cur[i])) { setEditing(false); return; }
    try {
      await updateKnowledge(businessId, docId, { tags: next });
      onSaved(next);
      setEditing(false);
    } catch {
      onError?.();
    }
  };
  if (!editing) {
    if (!initialValue || initialValue.length === 0) {
      return <TagsClickable onClick={() => setEditing(true)}>—</TagsClickable>;
    }
    return (
      <TagsClickable onClick={() => setEditing(true)}>
        {initialValue.map((tag, i) => <TagChip key={i}>{tag}</TagChip>)}
      </TagsClickable>
    );
  }
  return (
    <TagsInput
      autoFocus
      value={draft}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { setDraft((initialValue || []).join(', ')); setEditing(false); }
        if (isEnterAction(e)) { (e.target as HTMLInputElement).blur(); }
      }}
      placeholder={t('tags.placeholder', { defaultValue: '태그1, 태그2, 태그3' })}
    />
  );
};
const TagsClickable = styled.div`
  display: flex; flex-wrap: wrap; gap: 4px; min-height: 24px;
  padding: 4px 6px; cursor: text;
  border-radius: 6px;
  &:hover { background: #F0FDFA; }
`;
const TagChip = styled.span`
  display: inline-flex; align-items: center;
  padding: 2px 8px; font-size: 0.6875rem; font-weight: 600; color: #0F766E;
  background: #F0FDFA; border: 1px solid #99F6E4; border-radius: 999px;
`;
const TagsInput = styled.input`
  width: 100%; padding: 6px 10px;
  border: 1px solid #14B8A6; border-radius: 6px;
  font-size: 0.75rem; color: #0F172A; font-family: inherit;
  &:focus { outline: none; box-shadow: 0 0 0 2px rgba(20,184,166,0.2); }
`;
// N+72-5 — BodyTextarea 폐기 (RichEditor 통합)
const DrawerCustomList = styled.div`
  display: flex; flex-direction: column; gap: 8px;
`;
/* ★ 2026-08-27 운영 #387 — 옛 값은 `grid-template-columns: 100px 1fr` 이었다.
   그 100px 칸 하나에 [항목명 입력 + 형식 셀렉트(min-width:96px) + 리스트표시 토글(28px) + 간격 12px]
   = 최소 136px 가 들어간다. 셀렉트·토글은 flex-shrink:0 이라 안 줄고, 줄어들 수 있는 것은
   항목명 입력뿐이라 **폭 0 으로 짜부라졌다** — 클릭도 입력도 안 되는 상태.
   (Irene: "입력란 위치가 너무 이상해 … 항목명 입력도 안돼")
   원인은 100px 그 자체가 아니라, #327·#328 이 그 칸에 컨트롤 둘을 더 넣으면서 폭을 안 늘린 것이다.
   → 머리줄(이름·형식·표시)과 값줄을 **위아래로 쌓는다.** 드로어는 440px 이고 폰에서는 더 좁아
   옆으로 나란히 두면 어떤 폭을 줘도 다시 같은 압사가 난다. */
const DrawerCustomRow = styled.div`
  display: flex; flex-direction: column; gap: 6px;
  padding: 8px 0; border-bottom: 1px solid #F1F5F9;
  &:last-child { border-bottom: none; }
`;
// #187 — 상세 드로어에서 항목명 직접 편집 (blur 시 저장)
const DrawerColHeadRow = styled.div`display: flex; align-items: center; gap: 6px; flex-wrap: wrap;`;
// 프로젝트 규칙: raw <select> 금지 — PlanQSelect 로 통일 (health-check frontend 항목).
const DrawerColTypeSel = styled.div`flex-shrink: 0; min-width: 96px;`;
const DrawerColNameInput = styled.input`
  font-size: 0.75rem; font-weight: 600; color: #334155;
  border: 1px solid transparent; border-radius: 6px;
  padding: 5px 8px; background: #F8FAFC; width: 100%;
  /* min-width:0 이었다 — 그래서 폭 0 까지 짜부라졌다(#387). 바닥을 준다. */
  flex: 1 1 auto; min-width: 120px;
  &:hover { border-color: #E2E8F0; }
  &:focus { outline: none; border-color: #14B8A6; background: #fff; }
`;
/* #284 — "항목들이 너무 좁게 끝나서 오른쪽에 불필요한 내용이 보여."
   값 칸이 남는 폭을 전부 쓰게 하고, 오른쪽에는 **복사**만 남긴다(삭제 ×는 항목명 줄로 옮겼다). */
const DrawerColValueRow = styled.div`
  display: flex; align-items: center; gap: 6px; min-width: 0; width: 100%;
  & > *:first-child { flex: 1 1 auto; min-width: 0; }
  & > *:not(:first-child) { flex-shrink: 0; }
  input { max-width: none; flex: 1 1 auto; }
`;

/* --- 삭제된 항목 (#408) ---
   지운 항목의 값은 서버 머지 저장 덕에 살아 있다. 그 값을 **꺼낼 자리**가 여기다.
   항목 목록과 섞이면 지운 것이 안 지워진 것처럼 보이므로 회색 박스로 분리한다.
   폰(<=640)에서 액션이 좁아지지 않게 값줄 아래로 감긴다. */
const RemovedColsBox = styled.div`
  margin-top: 10px; padding: 10px; border-radius: 8px;
  background: #F8FAFC; border: 1px dashed #CBD5E1;
`;
const RemovedColsHead = styled.div`
  display: flex; align-items: center; gap: 6px;
  font-size: 0.72rem; font-weight: 700; color: #64748B;
`;
const RemovedColsCount = styled.span`
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 18px; padding: 2px 6px; border-radius: 9px;
  background: #E2E8F0; color: #475569; font-size: 0.68rem; font-weight: 700;
`;
const RemovedColsHint = styled.div`
  margin: 4px 0 8px; font-size: 0.68rem; color: #94A3B8; line-height: 1.5;
`;
const RemovedColRow = styled.div`
  display: flex; align-items: flex-start; gap: 8px;
  padding: 7px 0; border-top: 1px solid #E2E8F0;
  @media (max-width: 640px) { flex-wrap: wrap; }
`;
const RemovedColMain = styled.div`flex: 1 1 auto; min-width: 0;`;
const RemovedColName = styled.div`
  display: flex; align-items: center; gap: 5px; flex-wrap: wrap;
  font-size: 0.72rem; font-weight: 600; color: #475569;
`;
const InferredTag = styled.span`
  padding: 1px 5px; border-radius: 4px; background: #FEF3C7; color: #92400E;
  font-size: 0.62rem; font-weight: 700; cursor: help;
`;
const RemovedColValue = styled.div`
  margin-top: 2px; font-size: 0.72rem; color: #334155;
  overflow-wrap: anywhere; line-height: 1.5;
`;
const RemovedColActions = styled.div`
  display: flex; align-items: center; gap: 6px; flex-shrink: 0;
  @media (max-width: 640px) { width: 100%; }
`;
const RestoreColBtn = styled.button`
  min-height: 36px; padding: 4px 10px; border-radius: 6px; cursor: pointer;
  border: 1px solid #14B8A6; background: #fff; color: #0F766E;
  font-size: 0.7rem; font-weight: 700; white-space: nowrap;
  &:hover { background: #F0FDFA; }
  @media (max-width: 640px) { flex: 1 1 auto; }
`;
const PurgeColBtn = styled.button`
  min-height: 36px; padding: 4px 10px; border-radius: 6px; cursor: pointer;
  border: 1px solid #E2E8F0; background: #fff; color: #94A3B8;
  font-size: 0.7rem; font-weight: 600; white-space: nowrap;
  &:hover { background: #FEF2F2; border-color: #DC2626; color: #DC2626; }
  @media (max-width: 640px) { flex: 1 1 auto; }
`;

// ─── 인라인 셀 편집 — 리스트 행의 커스텀 항목 클릭 시 그 자리에서 수정 ───
/**
 * 리스트의 값 셀 — 조회·복사 전용 (#143).
 *
 * Irene: "리스트에서 바로 수정하기보다 복사되게 하는 게 좋지 않을까? 수정은 우측 패널에서.
 *         여기는 DB 저장소처럼 쓰고 싶은데."
 * 판단: 맞다. 리스트는 **꺼내 쓰는 곳**이다 — 계정·키·주소를 눈으로 찾아 복사하는 화면인데,
 *       클릭이 곧 편집이면 값을 꺼내려다 실수로 고치게 된다. 편집은 우측 패널에 이미 전부 있다.
 *       (드로어 안의 InlineCellEdit 는 그대로 — 거기서는 편집이 맞다.)
 */
// 복사 동작 **단일 원천**. 리스트(CopyCell)와 상세(DrawerCopyBtn)가 같은 것을 쓴다 —
//   각자 navigator.clipboard 를 부르면 피드백 시간·에러 처리가 곧 갈라진다.

/** #284 — "항목들이 리스트랑 상세 모두에서 복사되게 해서 편리하게 제공하면 좋겠어."
 *  리스트에는 있었고(#143) 상세에는 없었다. 상세는 편집 화면이라 값 칸을 누르면 편집이 되므로,
 *  복사는 **별도 버튼**으로 둔다 — 꺼내려다 고치는 일이 없게. */
const DrawerCopyBtn: React.FC<{ value: unknown }> = ({ value }) => {
  const { t } = useTranslation('knowledge');
  const { copied, copy } = useCopy();
  const text = value == null || value === '' ? '' : String(value);
  if (!text) return null;
  return (
    <SecretBtn type="button" onClick={(e) => copy(text, e)} title={t('inline.copy', '복사') as string}>
      {copied ? (t('inline.copied', '복사됨') as string) : (t('inline.copy', '복사') as string)}
    </SecretBtn>
  );
};


const InlineCellEdit: React.FC<{
  docId: number;
  colId: string;
  colType: string;
  initialValue: string | undefined;
  /** 비밀 칸: 값이 응답에 없다 — 값이 있는지만 */
  secretSet?: boolean;
  businessId: number;
  onSaved: (newVal: string) => void;
}> = ({ docId, colId, colType, initialValue, secretSet, businessId, onSaved }) => {
  const { t } = useTranslation('knowledge');
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState(initialValue == null ? '' : String(initialValue));
  const [saving, setSaving] = React.useState(false);
  const [saveErr, setSaveErr] = React.useState(false);

  React.useEffect(() => { if (!editing) setDraft(initialValue == null ? '' : String(initialValue)); }, [initialValue, editing]);

  const commit = async () => {
    setEditing(false);
    if (saving) return;
    if (draft === (initialValue == null ? '' : String(initialValue))) return;
    setSaving(true);
    try {
      // 기존 custom_values 에 이 col 만 update — 백엔드가 partial values 를 받아서 merge 안 하므로 전체 보내야.
      // 안전: 현재 행의 custom_values 전체를 가져와서 부분 갱신 후 PUT.
      // 단, 우리는 초기값만 알고 있어서 전체 values 모름. → onSaved 콜백이 부모 state 갱신하므로 부모가 갖고 있는 d.custom_values 만 전달받아 합쳐서 PUT 하는 게 정확.
      // 단순화: 이 콜만 PUT — 백엔드는 patch 의 custom_values 가 전체로 받음. 부모 상태에서 머지 후 PUT.
      // 여기선 onSaved 만 호출하고 부모가 PUT 처리.
      await updateKnowledge(businessId, docId, {
        // partial — 다음 줄에서 부모가 합쳐서 다시 PUT 하지 않게, 여기서는 단일 column 이라
        // 가장 깨끗한 건 부모가 머지해서 PUT 하는 것이지만, 간단히 단일 column 만 보내고 백엔드는 merge.
        custom_values: { [colId]: draft },
      });
      onSaved(draft);
      setSaveErr(false);
    } catch { setSaveErr(true); setEditing(true); }  // #187 — 저장 실패를 삼키지 말고 편집 유지 + 표시
    finally { setSaving(false); }
  };

  // #330 — secret 도 본인이 눌러서 보고 복사할 수 있어야 한다. 편집은 클릭하면 그대로.
  //   2026-12-14 — 값은 응답에 없다(서버가 암호화). «보기»·«복사» 는 서버에 묻는다(SecretCell · 볼 때마다 기록).
  //   편집은 새 값을 쓰는 것 — 빈 칸으로 두고 나가면 그대로, «지우기» 로만 지운다.
  if (colType === 'secret' && !editing) {
    return (
      <SecretCell isSet={!!secretSet} businessId={businessId} docId={docId} colId={colId}
        onClickValue={() => { setDraft(''); setEditing(true); }} />
    );
  }

  if (colType === 'secret') {
    return (
      <SecretEditRow>
        <InlineInput
          autoFocus
          $err={saveErr}
          type="text"
          autoComplete="off"
          placeholder={(secretSet ? t('secret.newValueKeep', '새 값 입력 — 비워 두면 그대로') : t('secret.newValue', '값 입력 — 암호화해 저장')) as string}
          value={draft}
          onChange={(e) => { setDraft(e.target.value); if (saveErr) setSaveErr(false); }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (isEnterAction(e)) (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') { setDraft(''); setEditing(false); }
          }}
          onClick={(e) => e.stopPropagation()}
        />
        {secretSet && (
          <SecretBtn type="button" onMouseDown={(e) => e.preventDefault()} onClick={async (e) => {
            e.stopPropagation();
            setSaving(true);
            try {
              await updateKnowledge(businessId, docId, { custom_values_unset: [colId] });
              onSaved('');
              setEditing(false);
            } catch { setSaveErr(true); } finally { setSaving(false); }
          }}>{t('secret.clear', '지우기')}</SecretBtn>
        )}
      </SecretEditRow>
    );
  }

  if (!editing) {
    const raw = initialValue == null || initialValue === '' ? '' : String(initialValue);
    // #331 — URL 이면 링크. 타입이 url 이 아니어도 http(s) 로 시작하면 링크로 본다.
    if (raw && (colType === 'url' || /^https?:\/\//i.test(raw))) {
      return (
        <LinkRow onClick={(e) => e.stopPropagation()}>
          <ValueLink href={raw} target="_blank" rel="noopener noreferrer" title={raw}>{raw}</ValueLink>
          <SecretBtn type="button" onClick={(e) => { e.stopPropagation(); setEditing(true); }}>
            {t('inline.edit', '편집')}
          </SecretBtn>
        </LinkRow>
      );
    }
    return (
      // #327 · #329 — 줄바꿈을 보존(white-space: pre-wrap)하고 폭 상한(200px)을 없앤다.
      //   여태 여러 줄 접속정보가 한 줄로 이어지고, 200px 넘는 값은 …으로 잘려 뒤를 볼 수 없었다.
      <InlineValue onClick={(e) => { e.stopPropagation(); setEditing(true); }} title={t('inline.editHint', '클릭해서 편집') as string}>
        {raw || '—'}
      </InlineValue>
    );
  }

  // #327 — 긴 텍스트는 여러 줄 입력기로. 한 줄 input 으로 편집하면 저장된 줄바꿈이 **영구 소실**됐다.
  //   Enter 는 줄바꿈이어야 하므로 저장은 Ctrl/⌘+Enter 또는 포커스 아웃으로 한다.
  if (colType === 'longtext') {
    return (
      <InlineTextarea
        autoFocus
        $err={saveErr}
        title={saveErr ? (t('inline.saveFailed', '저장 실패 — 다시 시도해주세요') as string) : (t('inline.multilineHint', '줄바꿈 가능 · ⌘/Ctrl+Enter 로 저장') as string)}
        value={draft}
        rows={Math.min(12, Math.max(3, draft.split('\n').length + 1))}
        onChange={(e) => { setDraft(e.target.value); if (saveErr) setSaveErr(false); }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (isEnterAction(e) && (e.metaKey || e.ctrlKey)) (e.target as HTMLTextAreaElement).blur();
          if (e.key === 'Escape') { setDraft(initialValue == null ? '' : String(initialValue)); setEditing(false); }
        }}
        onClick={(e) => e.stopPropagation()}
      />
    );
  }

  return (
    <InlineInput
      autoFocus
      $err={saveErr}
      title={saveErr ? (t('inline.saveFailed', '저장 실패 — 다시 시도해주세요') as string) : undefined}
      type={colType === 'date' ? 'date' : colType === 'number' ? 'number' : colType === 'url' ? 'url' : colType === 'email' ? 'email' : 'text'}
      value={draft}
      onChange={(e) => { setDraft(e.target.value); if (saveErr) setSaveErr(false); }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (isEnterAction(e)) (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') { setDraft(initialValue == null ? '' : String(initialValue)); setEditing(false); }
      }}
      onClick={(e) => e.stopPropagation()}
    />
  );
};

// #327 · #329 — 줄바꿈 보존 + 폭 상한 제거.
//   옛 값: max-width 200px + overflow hidden + ellipsis → 패널을 넓혀도 값이 중간에서 잘렸고
//   여러 줄 값이 한 줄로 이어져 보였다(그 상태로 편집하면 줄바꿈이 영구 소실).
const InlineValue = styled.span`
  display: block;
  color: #334155; font-weight: 500;
  max-width: 100%;
  white-space: pre-wrap;      /* 줄바꿈 유지 */
  overflow-wrap: anywhere;    /* 긴 토큰(키·URL)도 칸 안에서 접힌다 */
  cursor: text;
  padding: 2px 8px; min-height: 22px;
  border: 1px dashed transparent; border-radius: 4px;
  transition: all 0.12s;
  &:hover { background: #F0FDFA; color: #0F766E; border-color: #CCFBF1; }
`;

// #327 — 긴 텍스트 편집기(여러 줄). 한 줄 input 으로 편집하면 줄바꿈이 사라진다.
const InlineTextarea = styled.textarea<{ $err?: boolean }>`
  width: 100%; box-sizing: border-box;
  font-family: inherit; font-size: 0.8125rem; line-height: 1.6; color: #0F172A;
  padding: 6px 8px; border-radius: 4px; resize: vertical;
  border: 1px solid ${p => (p.$err ? '#F43F5E' : '#14B8A6')};
  background: #fff;
  &:focus { outline: none; box-shadow: 0 0 0 3px rgba(20,184,166,0.25); }
`;

const SecretEditRow = styled.div`display: flex; align-items: center; gap: 6px; max-width: 100%;`;
const InlineInput = styled.input<{ $err?: boolean }>`
  height: 22px; padding: 0 6px;
  border: 1px solid ${p => (p.$err ? '#EF4444' : '#14B8A6')}; border-radius: 4px;
  font-size: 0.75rem; color: #0F172A; background: #fff;
  max-width: 200px;
  &:focus { outline: none; box-shadow: 0 0 0 2px ${p => (p.$err ? 'rgba(239,68,68,0.2)' : 'rgba(20,184,166,0.2)')}; }
`;

// ─── styled ───
const NewBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; flex-shrink: 0;
  height: 32px; padding: 0 14px;
  background: #14B8A6; color: #FFFFFF;
  border: none; border-radius: 6px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  white-space: nowrap;
  &:hover { background: #0D9488; }
  svg { width: 14px; flex-shrink: 0; }
  @media (max-width: 640px) { height: 36px; font-size: 0.75rem; padding: 0 12px; }
  ${phoneIconOnly(36)}
`;
const CsvBtn = styled.button`
  display: inline-flex; align-items: center; gap: 6px;
  height: 32px; padding: 0 12px;
  background: #FFFFFF; color: #475569;
  border: 1px solid #CBD5E1; border-radius: 6px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s;
  &:hover:not(:disabled) { background: #F1F5F9; border-color: #94A3B8; color: #0F172A; }
  &:disabled { opacity: 0.5; cursor: not-allowed; }
  @media (max-width: 640px) { height: 36px; font-size: 0.75rem; padding: 0 10px; gap: 4px; }
`;
// AI 자동 추가 버튼 — 별 아이콘 + teal accent. Q docs PostAiModal "AI 로 시작" 패턴 카피.
// 폰 «CSV» 메뉴 — 트리거를 옆 글자 버튼(CsvBtn)과 같은 32px·테두리로 맞춘다. 공용 트리거의 폰 44px 은
//   이 줄에서만 줄 높이를 키워(Irene «높이값 키우지 않는 방법으로») 여기서만 누른다 — 줄의 다른 버튼이 전부 32다.
const CsvMenu = styled(OverflowMenu)`
  & > button {
    height: 32px; min-width: 0; border-radius: 6px; border-color: #CBD5E1; color: #475569;
  }
`;
const CsvUploadBtn = styled.button`
  display: inline-flex; align-items: center; gap: 6px;
  height: 32px; padding: 0 12px;
  background: #FFFFFF; color: #475569;
  border: 1px solid #CBD5E1; border-radius: 6px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  white-space: nowrap;
  transition: all 0.15s;
  &:hover { background: #F1F5F9; border-color: #94A3B8; color: #0F172A; }
  @media (max-width: 640px) { height: 36px; font-size: 0.75rem; padding: 0 10px; gap: 4px; }
`;

const Loading = styled.div`padding: 40px; text-align: center; color: #94A3B8;`;
const CatErrText = styled.span`font-size: 0.6875rem; color: #B91C1C;`;
// N+65 — 옛 PolicyRadio* / ScopeSubField / SubLabel styled 제거 (VisibilityField 로 통합)

// 사용자 정의 항목 추가 (이름·타입·값·표시여부)
const CustomColList = styled.div`display: flex; flex-direction: column; gap: 6px;`;
// 상세(DrawerCustomRow)와 같은 두 줄 — 이름·형식·표시·× / 값. 한 줄 다섯 칸은 서랍 폭을 99px 넘었다(2026-12-22)
const CustomColRow = styled.div`
  display: flex; flex-wrap: wrap; gap: 6px; align-items: center;
  padding: 0 0 8px; border-bottom: 1px solid #F1F5F9;
`;
const CustomColInput = styled.input<{ $wide?: boolean }>`
  flex: ${p => (p.$wide ? '1 0 100%' : '1 1 120px')}; min-width: 0; box-sizing: border-box; height: 32px; padding: 0 10px;
  border: 1px solid #E2E8F0; border-radius: 6px;
  font-size: 0.75rem; color: #0F172A;
  &:focus { outline: none; border-color: #14B8A6; }
`;
const CustomColTypeSel = styled.div`flex: 0 0 130px;`;
const ShowInListToggle = styled.button<{ $on: boolean }>`
  width: 28px; height: 28px;
  display: inline-flex; align-items: center; justify-content: center;
  background: ${p => p.$on ? '#F0FDFA' : '#F1F5F9'};
  color: ${p => p.$on ? '#0F766E' : '#94A3B8'};
  border: 1px solid ${p => p.$on ? '#CCFBF1' : '#E2E8F0'};
  border-radius: 6px; cursor: pointer; font-size: 0.6875rem;
  &:hover { background: ${p => p.$on ? '#CCFBF1' : '#E2E8F0'}; }
`;
const RemoveColBtn = styled.button`
  width: 24px; height: 24px;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: none; border-radius: 4px;
  color: #94A3B8; cursor: pointer; font-size: 0.875rem;
  &:hover { background: #FEE2E2; color: #DC2626; }
`;
const AddColBtn = styled.button`
  height: 32px; padding: 0 12px;
  background: #F0FDFA; color: #0F766E;
  border: 1px solid #CCFBF1; border-radius: 6px;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  align-self: flex-start;
  &:hover { background: #14B8A6; color: #fff; }
`;

// Toolbar — 박스 없이 (페이지 배경 위 inline 배치). 좌측 정렬, 검색·필터·정렬.
const ActionErrorBanner = styled.div`
  display: flex; align-items: center; gap: 8px;
  margin-bottom: 12px; padding: 10px 14px;
  background: #FEF2F2; border: 1px solid #FECACA; border-radius: 8px;
  color: #B91C1C; font-size: 0.8125rem; font-weight: 500; cursor: pointer;
`;
const Toolbar = styled.div`
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  padding: 0;
  margin-bottom: 12px;
`;
const ToolbarFilter = styled.div`min-width: 140px;`;
const ToolbarSort = styled.div`width: 130px;`;
const ToolbarActions = styled.div`display: flex; align-items: center; gap: 8px; margin-left: auto;`;
// 선택 모드 토글 — Toolbar 표준 (36px, Q task 동일)
const SelectToggle = styled.button<{ $on: boolean }>`
  height: 36px; padding: 0 14px;
  background: ${p => p.$on ? '#14B8A6' : '#fff'};
  color: ${p => p.$on ? '#fff' : '#0F172A'};
  border: 1px solid ${p => p.$on ? '#14B8A6' : '#CBD5E1'};
  border-radius: 8px; font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { border-color: ${p => p.$on ? '#1E293B' : '#94A3B8'}; }
  &:focus-visible { outline: 2px solid #14B8A6; outline-offset: 2px; }
`;
const BulkDeleteBtn = styled.button`
  height: 36px; padding: 0 14px;
  background: #FFFFFF; color: #B91C1C;
  border: 1px solid #FECACA; border-radius: 8px;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  &:hover { background: #FEF2F2; border-color: #DC2626; }
`;
// N+93 — 번들 공유 (#6)
const BulkShareBtn = styled.button`
  height: 36px; padding: 0 14px;
  background: #F0FDFA; color: #0F766E;
  border: 1px solid #14B8A6; border-radius: 8px;
  font-size: 0.75rem; font-weight: 600; cursor: pointer;
  transition: background 0.15s;
  &:hover:not(:disabled) { background: #CCFBF1; }
  &:disabled { opacity: 0.6; cursor: default; }
`;
const BundleBackdrop = styled.div`
  position: fixed; inset: var(--pq-popup-top, 0px) 0 0; z-index: 2200;
  background: rgba(15,23,42,0.45);
  display: flex; align-items: center; justify-content: center; padding: 20px;
`;
const BundleCard = styled.div`
  width: 100%; max-width: 460px;
  background: #FFFFFF; border-radius: 14px; padding: 24px;
  box-shadow: 0 12px 32px rgba(15,23,42,0.18);
`;
const BundleHead = styled.div`display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;`;
const BundleTitle = styled.h3`margin: 0; font-size: 1rem; font-weight: 700; color: #0F172A;`;
const BundleClose = styled.button`border: none; background: transparent; font-size: 1.375rem; line-height: 1; color: #94A3B8; cursor: pointer; &:hover { color: #0F172A; }`;
const BundleDesc = styled.div`font-size: 0.8125rem; color: #64748B; line-height: 1.6; margin-bottom: 16px;`;
const BundleLinkRow = styled.div`display: flex; gap: 8px; margin-bottom: 12px;`;
const BundleLinkInput = styled.input`
  flex: 1; min-width: 0; height: 40px; padding: 0 12px;
  border: 1px solid #E2E8F0; border-radius: 8px; font-size: 0.8125rem; color: #334155; background: #F8FAFC;
  &:focus { outline: none; border-color: #14B8A6; }
`;
const BundleCopyBtn = styled.button`
  height: 40px; padding: 0 16px; white-space: nowrap;
  background: #14B8A6; color: #FFFFFF; border: none; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover { background: #0D9488; }
`;
const BundleOpen = styled.a`
  display: inline-block; font-size: 0.8125rem; font-weight: 600; color: #0D9488; text-decoration: none;
  &:hover { text-decoration: underline; }
`;

// Q info — 좌측 트리 + 메인 영역 (Q file 과 같은 패턴)
// 좌측 카테고리 트리 껍데기는 components/Common/CategoryTree 로 옮겼다 (프로젝트>정보와 공용).


const ActiveTagBar = styled.div`
  display: flex; align-items: center; gap: 8px;
  margin-bottom: 12px;
`;
const ActiveTagLabel = styled.span`font-size: 0.75rem; color: #64748B;`;
const ActiveTagChip = styled.button`
  all: unset; cursor: pointer;
  display: inline-flex; align-items: center; gap: 6px;
  padding: 4px 10px; border-radius: 999px;
  background: #14B8A6; color: #FFFFFF;
  font-size: 0.75rem; font-weight: 600;
  &:hover { background: #0D9488; }
`;
const ActiveTagX = styled.span`font-size: 0.875rem; line-height: 1;`;
// ─── DetailDrawer 내부 ───
const DrawerTitle = styled.div`
  font-size: 1rem; font-weight: 700; color: #0F172A;
  cursor: text; padding: 4px 8px; border-radius: 6px;
  &:hover { background: #F0FDFA; }
  /* ★ 2026-09-08 (Irene: "인포 상세 헤더가 잘려서 되돌아가는 것도 안되고")
     제목이 길면 헤더 안에서 여러 줄로 쌓여 밴드가 부풀었다 —
     실측(폰 390px): 제목이 3줄 80px, **헤더가 111px**(규격 60). 데스크탑도 87px.
     헤더 안에 줄을 쌓지 않는다(페이지 레이아웃 표준). 한 줄 + 말줄임으로 두고,
     전체 제목은 hover/길게누르기의 title 로 본다. 고칠 때는 눌러서 입력칸으로 바꾼다. */
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;
const DrawerSections = styled.div`display: flex; flex-direction: column; gap: 20px;`; // 여백은 DetailDrawer.Body 가 준다
const DrawerSection = styled.div`display: flex; flex-direction: column; gap: 8px;`;
const SectionLabel = styled.div`
  font-size: 0.6875rem; font-weight: 700; color: #64748B;
  text-transform: uppercase; letter-spacing: 0.5px;
  small { font-weight: 500; text-transform: none; letter-spacing: 0; color: #94A3B8; margin-left: 4px; }
`;
const MetaGrid = styled.div`
  display: grid; grid-template-columns: max-content 1fr;
  gap: 8px 16px; font-size: 0.8125rem;
`;
const MetaLabel = styled.div`color: #64748B; font-weight: 500;`;
const MetaValue = styled.div`color: #0F172A; font-weight: 500;`;
const MetaEditWrap = styled.div`min-width: 0;`;
// D4 #62 — 보안등급 힌트
const SecLevelHint = styled.div`margin-top: 6px; font-size: 0.6875rem; color: #94A3B8; line-height: 1.45;`;
const SecLevelWarn = styled(SecLevelHint)`color: #B45309;`;
const AttachList = styled.div`display: flex; flex-direction: column; gap: 6px;`;
const AttachRow = styled.div`
  display: grid; grid-template-columns: auto 1fr auto auto auto; gap: 10px;
  align-items: center;
  padding: 10px 12px;
  background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px;
  font-size: 0.8125rem;
`;
const AttachIcon = styled.svg`width: 16px; height: 16px; color: #64748B; flex-shrink: 0;`;
const AttachNameCell = styled.span`display: flex; align-items: center; gap: 10px; min-width: 0;`;
const AttachName = styled.span`min-width: 0; color: #0F172A; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;`;
const AttachMeta = styled.span`color: #94A3B8; font-size: 0.6875rem; flex-shrink: 0;`;
/* `as="button"` 으로도 쓰인다 — 우리 저장소 파일은 인증이 필요해 링크로 못 받는다(401). */
const AttachAction = styled.a`
  display: inline-flex; align-items: center; justify-content: center;
  width: 28px; height: 28px;
  color: #475569; border-radius: 6px; text-decoration: none;
  background: none; border: none; padding: 0; cursor: pointer;
  transition: all 0.15s;
  &:hover { background: #F0FDFA; color: #0F766E; }
  &:disabled { cursor: default; opacity: 0.6; }
`;
const AttachRemoveBtn = styled.button`
  display: inline-flex; align-items: center; justify-content: center;
  width: 24px; height: 24px;
  background: transparent; color: #94A3B8;
  border: 1px solid transparent; border-radius: 6px;
  font-size: 1rem; line-height: 1; cursor: pointer;
  transition: all 0.15s;
  &:hover { background: #FEF2F2; color: #B91C1C; border-color: #FECACA; }
`;
const Spacer = styled.div`flex: 1;`;
const ShareFooterBtn = styled.button`
  height: 34px; padding: 0 12px;
  background: transparent; color: #475569;
  border: 1px solid #CBD5E1; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  display: inline-flex; align-items: center; gap: 6px;
  &:hover { background: #F0FDFA; color: #0F766E; border-color: #99F6E4; }
`;
const DangerBtn = styled.button`
  height: 34px; padding: 0 14px;
  background: #FFFFFF; color: #B91C1C;
  border: 1px solid #FECACA; border-radius: 8px;
  font-size: 0.8125rem; font-weight: 600; cursor: pointer;
  &:hover { background: #FEF2F2; border-color: #DC2626; }
`;

// ─── 등록 모달 ───
const RequiredMark = styled.span`color: #DC2626; margin-left: 2px;`;
const OptionalMark = styled.span`color: #94A3B8; font-weight: 400; font-size: 0.6875rem; margin-left: 4px;`;
const Field = styled.div`display: flex; flex-direction: column; gap: 6px; flex: 1;`;
const Label = styled.label`font-size: 0.8125rem; font-weight: 600; color: #0F172A;`;
const ErrorBox = styled.div`
  padding: 8px 12px;
  background: #FEF2F2; border: 1px solid #FECACA; border-radius: 6px;
  font-size: 0.75rem; color: #B91C1C;
`;
const SuccessBox = styled.div`
  padding: 8px 12px;
  background: #F0FDFA; border: 1px solid #5EEAD4; border-radius: 6px;
  font-size: 0.75rem; color: #0F766E;
`;
const TextInput = styled.input`height: 36px; padding: 0 10px; border: 1px solid #E2E8F0; border-radius: 6px; font-size: 0.8125rem; color: #0F172A; &:focus { outline: none; border-color: #14B8A6; box-shadow: 0 0 0 3px rgba(20,184,166,0.15); }`;
// N+72-5 — TextArea 폐기 (RichEditor 통합)



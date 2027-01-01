// Google Drive 에서 골라 첨부 — 노션식 (Irene 2026-09-07)
//
//   "파일첨부할 때 구글드라이브에서 가져와서 첨부하게 노션처럼도 기능 추가해 달라고 했는데
//    이것도 파일첨부 통합 컨포넌트에 다 추가 못해?"
//
// ★ **기본은 팀(워크스페이스) 드라이브다.** Irene: *"나는 팀 드라이브 중심으로 계속 요구한거고 …
//   개인 구글드라이브는 개인 것만이니까 제대로 이해하고 해."*
//   공용 첨부에 개인 Drive 를 붙이면 멤버 사적 파일이 워크스페이스로 샌다 —
//   memory `project_gdrive_policy`(옵션 B)가 막으려던 바로 그 사고다.
//   개인 자리(개인 보관함)에서만 scope="personal" 로 넘긴다.
//
// 그래서 화면마다 붙이지 않고 **통합 컴포넌트(AttachmentField) 안에** 둔다 — 여기 한 번이면
// 업무·문서·메일·채팅 첨부가 전부 같이 얻는다.
//
// 동작: 목록(GET /api/me/drive/files) → 고르면 서버가 바이트를 들여 PlanQ File 을 만들고
//       (POST /api/me/drive/import) 그 id 를 기존-파일 선택에 더한다. 즉 결과물은
//       "이미 워크스페이스에 있는 파일" 과 완전히 같아진다 — 미리보기·공유·보존이 그대로 된다.
//
// ★ drive.file scope 라 **목록에는** PlanQ 가 만들었거나 사용자가 PlanQ 에 열어 준 파일만 보인다.
//   전체 열람(drive.readonly)은 제한 권한·유료 심사라 채택하지 않았다(Irene 결정 2026-06-01).
//
// ★ 2026-09-10 — 그 한계를 **Google Picker** 로 풀었다. 'Drive 에서 찾아보기' 를 누르면
//   구글이 만든 파일 선택 창이 뜨고, 거기서 고르는 행위 자체가 "이 앱으로 열었다" 가 되어
//   그 파일에 접근이 열린다. 즉 **전체 권한 없이** 사용자가 Drive 에 직접 올린 파일도 가져온다.
//   목록(아래)은 그대로 둔다 — 이미 PlanQ 로 연 파일은 검색이 더 빠르다.
//   ★ 동작이 바뀌었으므로 **문구도 같이 바꿨다**(attach.drive.empty 가 "볼 수 없다" 라고
//     단언하고 있었다 — 그대로 뒀으면 화면이 거짓말을 한다).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import HighlightText from './HighlightText';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { apiFetch, useAuth } from '../../contexts/AuthContext';
import { openGoogleDrivePicker, pickerConfigured } from '../../utils/googlePicker';
import { canUseEmbeddedPicker, useDrivePickWindow } from '../../hooks/useDrivePickWindow';
import DrivePickWaiting from './DrivePickWaiting';
import GDriveIcon from './GDriveIcon';
import { formatBytes } from '../../services/files';
import { isTouchPrimary } from '../../utils/device';

interface DriveFile {
  id: string;
  name: string;
  mime_type: string;
  size: number | null;
  web_view_link: string | null;
}

export interface AttachedFileMeta { name: string; size: number }

interface Props {
  businessId: number;
  /** 어느 Drive 에서 가져오는가. 기본은 워크스페이스가 연결한 **팀 드라이브**. */
  scope?: 'workspace' | 'personal';
  /** 프로젝트 첨부면 그 프로젝트로 들인다(노출 범위가 L2 가 된다). */
  projectId?: number | null;
  /** Q file·프로젝트>파일에서 고른 폴더 — 서버가 폴더의 프로젝트를 소속으로 쓴다(업로드와 같은 규칙). */
  folderId?: number | null;
  /** «내 파일» 자리면 'L1'(나만 보기) — 업로드와 같은 범위. 서버는 좁히기만 받는다. */
  vlevel?: 'L1';
  /** 처음부터 펼쳐 둔다(전용 창 안에서 쓸 때). */
  defaultOpen?: boolean;
  /** 들이기 성공 — 새로 만들어진 PlanQ File id 와 이름. 여러 개면 하나가 저장된 뒤 다음을 부른다. */
  onImported: (fileId: number, meta: AttachedFileMeta) => void | Promise<void>;
  disabled?: boolean;
}

const DriveImportSection: React.FC<Props> = ({
  businessId, scope = 'workspace', projectId, folderId, vlevel, defaultOpen, onImported, disabled,
}) => {
  const personal = scope === 'personal';
  const { t, i18n } = useTranslation('common');
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState(!!defaultOpen);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [broken, setBroken] = useState(false);     // 연결은 있는데 구글이 거절 — «다시 연결» 이 답
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [q, setQ] = useState('');
  // 지금 목록을 만든 검색어 — 하이라이트는 입력 중인 글자가 아니라 이 값으로 칠한다(디바운스 사이 어긋남 방지).
  const [shownQ, setShownQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [note, setNote] = useState<string | null>(null);
  const [embeddable] = useState(() => canUseEmbeddedPicker() && pickerConfigured());
  // 회사 Drive 전체에서 고르기 = 연결한 사람·대표·관리자만(D159). 정본은 서버(can_browse) — 답이 오기 전에는 역할로 짐작한다.
  //   일반 팀원은 화면 안 창(회사 토큰) 대신 새 창에서 **자기 구글 계정**으로 고른다.
  const { user } = useAuth();
  const [canBrowse, setCanBrowse] = useState<boolean | null>(null);
  const ownAccount = !personal && !(canBrowse ?? ['owner', 'admin'].includes(String(user?.business_role)));
  const embedded = embeddable && !ownAccount;
  const [touch] = useState(isTouchPrimary);
  // 고르기 시간이 지남 — 큰 버튼이 «다시 고르기» 가 되고, 한 번 누르면 새 창이 바로 다시 열린다(컴퓨터 크롬도).
  const [expired, setExpired] = useState(false);
  const win = useDrivePickWindow();
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (keyword: string) => {
    if (!businessId) return;
    setLoading(true);
    setError(null);
    try {
      const url = `/api/drive/files?business_id=${businessId}&scope=${scope}${keyword ? `&q=${encodeURIComponent(keyword)}` : ''}`;
      const r = await apiFetch(url);
      // apiFetch 는 throw 하지 않는다 — ok 를 반드시 본다 (memory: apifetch_no_throw)
      if (!r.ok) { setError(t('attach.drive.loadFailed') as string); return; }
      const j = await r.json();
      setConnected(!!j?.data?.connected);
      setBroken(/_reconnect$/.test(String(j?.data?.reason)));
      if (typeof j?.data?.can_browse === 'boolean') setCanBrowse(j.data.can_browse);
      setFiles(j?.data?.files || []);
      setShownQ(keyword);
    } catch {
      setError(t('attach.drive.loadFailed') as string);
    } finally { setLoading(false); }
  }, [businessId, scope, t]);

  useEffect(() => { if (open) void load(''); }, [open, load]);

  useEffect(() => {
    if (!open) return;
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { void load(q); }, 350);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [q, open, load]);

  // 실패 이유를 사용자의 말로 — 목록과 Picker **두 경로가 같은 문구**를 쓴다.
  //   (여기가 갈라지면 같은 실패에 다른 안내가 뜬다.)
  const reasonText = useCallback((reason: string) => (
    reason === 'pick_other_account_project'
      ? (t('attach.drive.pickOtherProject') as string)
      : reason.endsWith('_reconnect')
        ? (t(personal ? 'attach.drive.brokenPersonal' : 'attach.drive.broken') as string)
      : reason === 'pick_expired'
        ? (t('attach.drive.pickExpired') as string)
      : reason.startsWith('google_export_too_large')
      ? (t('attach.drive.exportTooLarge') as string)
      : reason.startsWith('google_shortcut_unreachable')
        ? (t('attach.drive.shortcutUnreachable') as string)
      : reason.startsWith('google_native')
        ? (t('attach.drive.nativeDoc') as string)
      : reason.startsWith('extension_not_allowed')
        ? (t('attach.drive.extNotAllowed') as string)
        : reason.startsWith('storage_quota_exceeded')
          ? (t('attach.drive.quota') as string)
          : (t('attach.drive.importFailed') as string)
  ), [t, personal]);

  /** Drive file id 하나를 PlanQ File 로 들인다. 목록·Picker 가 **같은 함수**를 부른다. */
  const importById = useCallback(async (driveFileId: string, pickId?: string): Promise<boolean> => {
    const r = await apiFetch('/api/drive/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        business_id: businessId, file_id: driveFileId, scope,
        pick_id: pickId,      // 새 창에서 고른 것 — 그때 로그인한 구글 계정으로 읽는다
        // 개인 Drive 에서 온 것은 프로젝트로 못 넣는다(서버도 같은 술어로 막는다).
        project_id: personal ? undefined : (projectId || undefined),
        folder_id: folderId || undefined,
        vlevel,
      }),
    });
    const j = await r.json().catch(() => ({}));
    // apiFetch 는 throw 하지 않는다 — ok 를 반드시 본다 (memory: apifetch_no_throw)
    if (!r.ok) { setError(reasonText(String(j?.message || ''))); return false; }
    const fileId = Number(j?.data?.file_id);
    if (!fileId) { setError(t('attach.drive.importFailed') as string); return false; }
    setDoneIds(prev => new Set(prev).add(driveFileId));
    await onImported(fileId, { name: String(j.data.file_name || ''), size: Number(j.data.file_size) || 0 });
    return true;
  }, [businessId, scope, personal, projectId, folderId, vlevel, onImported, reasonText, t]);

  const importOne = async (f: DriveFile) => {
    if (importingId || disabled) return;      // 중복 제출 가드 (UI_DESIGN_GUIDE §1.8)
    setImportingId(f.id);
    setError(null);
    try { await importById(f.id); } finally { setImportingId(null); }
  };

  // ─── Picker ────────────────────────────────────────────
  //   목록에 안 보이는 파일(사용자가 Drive 에 직접 올린 것)을 고르는 유일한 길이다.
  //   ★ 실패를 삼키지 않는다 — 눌렀는데 아무 일도 안 일어나는 것이 가장 나쁘다
  //     (CSP 로 스크립트가 막히면 정확히 그 모양이 된다).
  const openPicker = async () => {
    if (picking || disabled || !businessId) return;
    setPicking(true);
    setError(null);
    try {
      const r = await apiFetch(`/api/drive/picker-token?business_id=${businessId}&scope=${scope}`);
      // 열어 둔 사이 권한이 바뀜 — 새 창은 누른 순간에만 열 수 있어, 바뀐 버튼을 다시 누르게 말한다.
      if (r.status === 403) { setCanBrowse(false); setError(t('attach.drive.browseForbidden') as string); return; }
      if (!r.ok) { setError(t('attach.drive.pickerFailed') as string); return; }
      const j = await r.json().catch(() => ({}));
      if (!j?.data?.connected) {
        setConnected(false);                          // 까닭은 아래 안내가 말한다
        setBroken(/_reconnect$/.test(String(j?.data?.reason)));
        return;
      }
      const picked = await openGoogleDrivePicker({
        accessToken: String(j.data.access_token),
        locale: i18n.language,
        multiple: true,
        closeLabel: t('attach.drive.pickerClose') as string,
      });
      if (picked.length === 0) return;               // 취소 — 조용히 돌아간다
      for (const p of picked) {
        const ok = await importById(p.id);
        if (!ok) break;                              // 이유는 이미 화면에 떴다
      }
      // Picker 로 연 파일은 이제 목록에도 보인다 — 열려 있으면 새로 읽는다.
      if (open) void load(q);
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      // ★ 원인을 사용자 탓으로 돌리지 않는다 — 서버 CSP 가 막은 것과 사용자 환경(광고차단·방화벽)이
      //   막은 것은 **할 일이 다르다.** 전자는 우리가 고칠 일이라 그렇게 말한다.
      setError(
        code === 'picker_csp_blocked'
          ? (t('attach.drive.pickerCspBlocked') as string)
          : code === 'picker_script_blocked'
            ? (t('attach.drive.pickerBlocked') as string)
            : (t('attach.drive.pickerFailed') as string),
      );
    } finally { setPicking(false); }
  };

  // ─── 새 창에서 고르기 — 폰·앱·사파리(화면 안 창은 «Google 계정에 액세스할 수 없습니다» 로 막힌다) ───
  const openInWindow = async () => {
    if (picking || disabled || !businessId) return;
    setPicking(true);
    setError(null);
    setNote(null);
    try {
      const got = await win.pick(businessId, scope);   // await 앞에 아무것도 두지 않는다 — 창이 막힌다
      setExpired(false);
      if (!got) { if (touch) setNote(t('attach.drive.pickAlt') as string); return; }   // 취소 — 폰은 다른 길을 알려 준다
      let all = true;
      for (const id of got.files) if (!(await importById(id, got.pickId))) { all = false; break; }
      if (all && got.otherAccount && !personal) setNote(t('attach.drive.pickOtherNote', { email: got.accountEmail || '' }) as string);
      if (open) void load(q);
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      if (code === 'pick_expired') setExpired(true);   // 다시 열다 난 잠깐의 오류로는 «다시 고르기» 를 거두지 않는다
      if (code === 'drive_not_connected' || code === 'drive_reconnect') { setConnected(false); setBroken(code === 'drive_reconnect'); }
      else setError(t(code === 'pick_in_app_browser' ? 'attach.drive.pickInApp'
        : code === 'pick_popup_blocked' ? 'attach.drive.pickPopupBlocked'
          : code === 'pick_nothing' ? 'attach.drive.pickNothing'
          : code === 'pick_expired' ? 'attach.drive.pickExpired' : 'attach.drive.pickerFailed') as string);
      if (touch && !['pick_in_app_browser', 'drive_not_connected', 'drive_reconnect'].includes(code)) setNote(t('attach.drive.pickAlt') as string);
    } finally { setPicking(false); }
  };

  return (
    <Wrap>
      <Toggle type="button" onClick={() => setOpen(v => !v)} aria-expanded={open}
        data-testid="attach-drive-toggle" disabled={disabled}>
        <GDriveIcon />
        <span>{personal
          ? (t('attach.drive.titlePersonal') as string)
          : (t('attach.drive.title') as string)}</span>
        <Caret $open={open} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <polyline points="6 9 12 15 18 9" />
        </Caret>
      </Toggle>

      {open && (
        <Panel>
          {connected === false ? (
            <Hint data-testid="attach-drive-off">{t(broken
              ? (personal ? 'attach.drive.brokenPersonal' : 'attach.drive.broken')
              : (personal ? 'attach.drive.notConnectedPersonal' : 'attach.drive.notConnected')) as string}</Hint>
          ) : (
            <>
              {/* ★ 목록보다 **위**에 둔다 — 목록에 없는 파일을 찾으러 온 사람이 먼저 만나야 한다.
                  화면 안 창 키가 없는 서버도 새 창 방식은 된다(키가 필요 없다). */}
              {win.phase === 'idle' && (
                <PickerBtn type="button" onClick={embedded && !expired ? openPicker : openInWindow}
                  data-testid="attach-drive-picker" data-pick-mode={embedded && !expired ? 'embedded' : 'window'} disabled={disabled || picking}>
                  {picking
                    ? (t('attach.drive.pickerOpening') as string)
                    : (t(expired ? 'attach.drive.pickAgain' : 'attach.drive.pickerOpen') as string)}
                </PickerBtn>
              )}
              {/* 컴퓨터 크롬이라도 쿠키를 막아 둔 곳(시크릿·회사 정책)에서는 화면 안 창이 같은 문구로 막힌다 — 빠져나갈 길. */}
              {embedded && !expired && win.phase === 'idle' && (
                <WindowLink type="button" onClick={openInWindow} disabled={disabled || picking} data-testid="attach-drive-picker-window">
                  {t('attach.drive.pickInWindow') as string}
                </WindowLink>
              )}
              {/* 고른 뒤에야 «프로젝트에 못 넣습니다» 를 만나지 않게 — 누르기 전에 말한다. 연결한 사람인지는 서버 답이 와야 안다. */}
              {ownAccount && canBrowse === false && win.phase === 'idle' && (
                <Hint data-testid="attach-drive-own">{t(projectId ? 'attach.drive.ownHintProject' : 'attach.drive.ownHint') as string}</Hint>
              )}
              <DrivePickWaiting phase={win.phase} onCode={win.submitCode} onCancel={win.cancel} />
              {note && <Hint role="status">{note}</Hint>}
              <SearchInput
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder={t('attach.drive.search') as string}
                disabled={disabled}
              />
              {loading && <Hint>{t('attach.drive.loading') as string}</Hint>}
              {!loading && files.length === 0 && (
                <Hint>{t(ownAccount ? 'attach.drive.emptyOwn' : 'attach.drive.empty') as string}</Hint>
              )}
              <List>
                {files.map(f => {
                  const done = doneIds.has(f.id);
                  return (
                    <Row key={f.id} type="button" onClick={() => !done && importOne(f)}
                      disabled={disabled || done || importingId !== null}>
                      <RowName title={f.name}><HighlightText text={f.name} query={shownQ} /></RowName>
                      <RowMeta>
                        {importingId === f.id
                          ? (t('attach.drive.importing') as string)
                          : done
                            ? (t('attach.drive.added') as string)
                            : f.size ? formatBytes(f.size) : ''}
                      </RowMeta>
                    </Row>
                  );
                })}
              </List>
            </>
          )}
          {error && <ErrText role="status">{error}</ErrText>}
        </Panel>
      )}
    </Wrap>
  );
};

const Wrap = styled.div`margin-top:10px;`;
const Toggle = styled.button`
  display:flex;align-items:center;gap:8px;width:100%;
  padding:8px 10px;border:1px solid #E2E8F0;border-radius:8px;background:#fff;
  font-size:0.8125rem;font-weight:600;color:#0F172A;cursor:pointer;
  &:hover:not(:disabled){border-color:#CBD5E1;background:#F8FAFC;}
  &:disabled{opacity:0.6;cursor:default;}
  /* 터치 타겟 (반응형 원칙 2) */
  @media (hover: none), (max-width: 640px) { min-height: 40px; }
`;
const Caret = styled.svg<{ $open: boolean }>`
  width:14px;height:14px;margin-left:auto;color:#94A3B8;
  transform:rotate(${p => p.$open ? 180 : 0}deg);transition:transform 0.15s;
`;
const Panel = styled.div`
  margin-top:8px;padding:10px;border:1px solid #E2E8F0;border-radius:8px;background:#F8FAFC;
`;
// Secondary 톤 (UI_DESIGN_GUIDE §1.7 — 상태 색을 버튼 배경에 칠하지 않는다)
const PickerBtn = styled.button`
  display:block;width:100%;margin-bottom:8px;
  padding:8px 10px;border:1px solid #CBD5E1;border-radius:8px;background:#fff;
  font-size:0.8125rem;font-weight:600;color:#0F172A;cursor:pointer;
  &:hover:not(:disabled){border-color:#94A3B8;background:#F1F5F9;}
  &:disabled{opacity:0.6;cursor:default;}
  @media (hover: none), (max-width: 640px) { min-height: 40px; }
`;
const WindowLink = styled.button`
  display:block;margin:0 0 8px;padding:2px;border:0;background:none;cursor:pointer;text-align:left;
  font-size:0.75rem;color:#0F766E;text-decoration:underline;text-underline-offset:2px;
  &:disabled{opacity:0.6;cursor:default;}
`;
const SearchInput = styled.input`
  width:100%;padding:7px 10px;border:1px solid #E2E8F0;border-radius:6px;
  font-size:0.8125rem;background:#fff;color:#0F172A;
  /* 폰에서 16px 미만이면 iOS 가 화면을 확대한다 */
  @media (max-width: 640px) { font-size: 1rem; }
  &:focus{outline:none;border-color:#14B8A6;}
`;
const List = styled.div`margin-top:8px;max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:2px;`;
const Row = styled.button`
  display:flex;align-items:center;gap:8px;width:100%;
  padding:7px 8px;border:0;border-radius:6px;background:transparent;cursor:pointer;text-align:left;
  &:hover:not(:disabled){background:#EEF2F6;}
  &:disabled{opacity:0.55;cursor:default;}
  @media (hover: none), (max-width: 640px) { min-height: 40px; }
`;
const RowName = styled.span`
  min-width:0;flex:1;font-size:0.8125rem;color:#0F172A;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
`;
const RowMeta = styled.span`font-size:0.6875rem;color:#64748B;flex-shrink:0;`;
const Hint = styled.p`margin:6px 2px;font-size:0.75rem;color:#64748B;line-height:1.5;`;
const ErrText = styled.p`margin:6px 2px 0;font-size:0.75rem;color:#B91C1C;line-height:1.5;`;

export default DriveImportSection;

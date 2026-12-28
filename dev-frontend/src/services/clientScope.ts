// 내가 «고객» 인 워크스페이스에는 직원 전용 조회를 보내지 않는다 (2026-12-28 · docs/CLIENT_SCREEN_FIT_DESIGN.md C9).
//   멤버 명단·구독 상태·고객 목록 같은 조회는 서버가 고객에게 403 을 준다. 화면마다 역할을 보게 하면 새 화면이 또 빠뜨리므로
//   보내는 문에서 한 번에 가른다. 돌려주는 것은 서버와 같은 403 이라 부른 화면의 동작은 그대로다(권한 판정은 서버가 한다).
//   역할은 AuthContext.normalizeUser 가 사용자 정보를 받을 때마다 적어 준다. 모르면 보낸다(직원 화면을 막지 않는 쪽).
let clientBiz = new Set<number>();
let currentIsClient = false;

export function noteClientScope(u: { business_id?: unknown; business_role?: unknown; workspaces?: unknown }): void {
  const rows = Array.isArray(u.workspaces) ? u.workspaces as Array<{ business_id?: number; role?: string }> : [];
  clientBiz = new Set(rows.filter((w) => w.role === 'client').map((w) => Number(w.business_id)));
  currentIsClient = u.business_role === 'client';
  const cur = Number(u.business_id || 0);
  if (cur) { if (currentIsClient) clientBiz.add(cur); else clientBiz.delete(cur); }
}

/** bizId 를 모르는 조회(프로젝트·대화방 번호로 묻는 것)는 지금 워크스페이스로 본다 */
export function isClientOf(bizId?: number | string | null): boolean {
  return bizId == null ? currentIsClient : clientBiz.has(Number(bizId));
}

export function deniedResponse(): Response {
  return new Response(JSON.stringify({ success: false, message: 'staff_only' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
}

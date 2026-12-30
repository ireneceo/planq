// 이사 일꾼 — 한 번에 한 이사를 조금씩(45초) 돌아가며. 상태는 전부 원장에 있어 서버가 꺼져도 이어진다 (설계 §6)
//   점유(lease)를 잡은 쪽만 일한다 — 항목 하나를 끝낼 때마다 늘리고, 뺏겼으면 멈춘다.
const crypto = require('crypto');
const { Op } = require('sequelize');
const { sequelize } = require('../../config/database');
const { ImportJob, ImportItem } = require('../../models');
const { tr } = require('../notifyCopy');
const { recordOnboardingEvent } = require('../onboardingEvents');
const { createClient, sourceName, NotionError } = require('./client');
const { isBusinessAlive } = require('../workspaceAlive');
const auth = require('./auth');
const scan = require('./scan');
const move = require('./move');
const undo = require('./undo');
const result = require('./result');

const ACTIVE = ['scanning', 'moving', 'undoing'];
const SLICE_MS = 45 * 1000;
const LEASE_MS = 10 * 60 * 1000;      // 큰 파일 하나를 받는 시간보다 길게
const RETRY_KEEP_MS = 24 * 3600 * 1000;
const READY_KEEP_DAYS = 7;
const TITLE_KEEP_DAYS = 30;
const RETRYABLE = ['storage_full', 'download_failed', 'file_gone', 'internal', 'secret_new', 'no_access'];
let running = false;
let again = false;

const io = () => global.__planqIo || null;
/** 화면에 «바뀌었다» 만 알린다 — 본인에게만 */
function signal(job) { const s = io(); if (s) s.to(`user:${job.user_id}`).emit('import:updated', { id: job.id, business_id: job.business_id }); }

async function notifyDone(job, title, body) {
  const { notify } = require('../../routes/notifications');
  await notify({ userId: job.user_id, businessId: job.business_id, eventKind: 'system', title, body, link: '/import/notion', tag: `import-${job.id}-${job.status}`, entityType: 'import_job', entityId: job.id, ioApp: global.__io || io() })
    .catch((e) => console.warn('[notionImport] notify', e.message));
}

async function claim() {
  const now = new Date();
  const job = await ImportJob.findOne({
    where: { source: sourceName(), status: { [Op.in]: ACTIVE }, [Op.or]: [{ lease_until: null }, { lease_until: { [Op.lt]: now } }] },
    order: [[sequelize.literal('served_at IS NULL'), 'DESC'], ['served_at', 'ASC'], ['id', 'ASC']],
  });
  if (!job) return null;
  const key = crypto.randomBytes(12).toString('hex');
  const [n] = await ImportJob.update({ lease_key: key, lease_until: new Date(Date.now() + LEASE_MS), served_at: new Date() }, {
    where: { id: job.id, status: job.status, [Op.or]: [{ lease_until: null }, { lease_until: { [Op.lt]: now } }] },
  });
  if (!n) return null;
  await job.reload();
  return { job, key };
}
async function hold(job, key) {
  const [n] = await ImportJob.update({ lease_until: new Date(Date.now() + LEASE_MS) }, { where: { id: job.id, lease_key: key, status: job.status } });
  if (n) return true;
  // MySQL 은 값이 같으면 0 을 돌려준다 — 정말 뺏겼는지 읽어서 본다
  const cur = await ImportJob.findByPk(job.id, { attributes: ['lease_key', 'status'] });
  return !!cur && cur.lease_key === key && cur.status === job.status;
}
/** 상태를 끝내는 쓰기 — 아직 내 것일 때만(그 사이 사람이 멈췄으면 덮지 않는다) */
async function finish(job, key, patch) {
  const [n] = await ImportJob.update({ ...patch, lease_key: null, lease_until: null }, { where: { id: job.id, lease_key: key, status: job.status } });
  await job.reload();
  return n > 0;
}

async function onScanned(job, key) {
  if (!(await finish(job, key, { status: 'ready', scanned_at: new Date(), error_code: null }))) return;
  const e = await result.estimate(job);
  await notifyDone(job, tr('이사 견적이 나왔어요', 'Your move estimate is ready'),
    tr(`노션에서 문서 ${e.page}개 · 표 ${e.table}개 · 파일 ${e.file}개를 찾았어요. 옮길 것을 확인해 주세요.`, `Found in Notion: ${e.page} pages, ${e.table} tables, ${e.file} files. Review what to move.`));
}

async function onMoved(job, key) {
  const r = await result.reconcile(job);
  const retry = await ImportItem.count({ where: { job_id: job.id, selected: true, state: 'failed', error_code: { [Op.in]: RETRYABLE } } });
  const totals = { picked: r.total.picked, moved: r.total.moved };
  if (!(await finish(job, key, { status: 'done', finished_at: new Date(), error_code: null, totals, revoke_at: retry ? new Date(Date.now() + RETRY_KEEP_MS) : null }))) return;
  if (!retry) await auth.disconnect(job);
  require('../auditService').createAuditLog({ action: 'import.done', targetType: 'import_job', targetId: job.id, businessId: job.business_id, userId: job.user_id, newValue: { source: job.source, ...totals, vlevel: job.options?.vlevel || 'L1' } });
  const s = io(); if (s) for (const ev of ['post:new', 'file:new']) s.to(`business:${job.business_id}`).emit(ev, { business_id: job.business_id });
  await recordOnboardingEvent({ userId: job.user_id, businessId: job.business_id, kind: 'import_done' }).catch(() => {});
  const miss = r.total.picked - r.total.moved;
  await notifyDone(job, tr('노션에서 옮기기가 끝났어요', 'Your move from Notion is finished'),
    miss > 0 ? tr(`고른 ${r.total.picked}개 중 ${r.total.moved}개를 옮겼어요. 빠진 ${miss}개와 까닭을 확인해 주세요.`, `Moved ${r.total.moved} of ${r.total.picked} items. See the ${miss} left out and why.`)
      : tr(`고른 ${r.total.picked}개를 모두 옮겼어요.`, `All ${r.total.picked} items were moved.`));
}

async function onUndone(job, key) {
  if (!(await finish(job, key, { status: 'undone', finished_at: new Date(), error_code: null }))) return;
  await auth.disconnect(job);
  require('../auditService').createAuditLog({ action: 'import.undo', targetType: 'import_job', targetId: job.id, businessId: job.business_id, userId: job.user_id, newValue: { source: job.source } });
  const s = io(); if (s) for (const ev of ['post:deleted', 'file:deleted']) s.to(`business:${job.business_id}`).emit(ev, { business_id: job.business_id });
  await notifyDone(job, tr('옮긴 것을 되돌렸어요', 'The move was undone'), tr('옮긴 문서와 파일을 휴지통에 넣었어요. 그 사이 고친 문서는 남겨 두었어요.', 'Moved pages and files are in Trash. Pages edited since were kept.'));
}

async function onError(job, key, e) {
  // 사람이 볼 말 두 갈래: 다시 연결 / 잠시 뒤 다시
  const code = e.code === 'unauthorized' || e.code === 'no_token' ? 'reconnect' : e.code === 'not_member' ? 'not_member' : e instanceof NotionError ? 'notion_unavailable' : 'internal';
  if (code === 'internal') console.error('[notionImport] job', job.id, e.message);
  if (code === 'not_member') { if (await finish(job, key, { status: 'closed', error_code: code })) await auth.disconnect(job); return; }
  if (!(await finish(job, key, { status: 'failed', error_code: code }))) return;
  await notifyDone(job, tr('노션에서 옮기기가 멈췄어요', 'Your move from Notion is paused'),
    code === 'reconnect' ? tr('노션 연결이 끊겼어요. 다시 연결하면 멈춘 곳부터 이어서 옮겨요.', 'The Notion connection ended. Reconnect to continue where it stopped.')
      : tr('노션이 응답하지 않았어요. «이어서 하기» 를 누르면 멈춘 곳부터 이어가요.', 'Notion did not respond. Choose Continue to pick up where it stopped.'));
}

async function runSlice({ job, key }) {
  const until = Date.now() + SLICE_MS;
  try {
    // 지운 워크스페이스의 이사는 닫고 노션 연결을 끊는다(알림 없음)
    if (!(await isBusinessAlive(job.business_id))) { if (await finish(job, key, { status: 'closed', error_code: null })) await auth.disconnect(job); return; }
    let step; let end;
    if (job.status === 'undoing') { step = () => undo.step(job); end = onUndone; } else {
      if (!(await require('../../middleware/access_scope').assertMemberOrAbove(job.user_id, job.business_id, null))) throw Object.assign(new Error('not_member'), { code: 'not_member' });
      const session = auth.sessionFor(job);
      if (!session.getToken()) throw new NotionError('unauthorized', 401);
      const client = createClient(session);
      if (job.status === 'scanning') {
        const limits = { file_size_max_bytes: await require('../plan').getLimit(job.business_id, 'file_size_max_bytes') };
        step = () => scan.step(job, client, limits); end = onScanned;
      } else { const ctx = await move.context(job, client); step = () => move.step(ctx); end = onMoved; }
    }
    while (Date.now() < until) {
      if (!(await hold(job, key))) return;   // 사람이 멈췄거나 다른 일꾼이 가져갔다
      if (await step() === 'done') { await end(job, key); return; }
    }
    await ImportJob.update({ lease_key: null, lease_until: null }, { where: { id: job.id, lease_key: key } });
  } catch (e) { await onError(job, key, e); } finally { signal(job); }
}

/** 할 일이 없을 때까지 돈다. 겹쳐 부르면 한 번 더 돌 뿐이다. */
async function kick() {
  if (!auth.isConfigured()) return;
  if (running) { again = true; return; }
  running = true;
  try {
    do { again = false; for (let c = await claim(); c; c = await claim()) await runSlice(c); } while (again);
  } catch (e) { console.error('[notionImport] worker', e.message); } finally { running = false; }
}

/** 하루 한 번 — 오래 둔 견적·연결을 지운다 */
async function sweep(now = new Date()) {
  const ago = (d) => new Date(now.getTime() - d * 86400000);
  for (const job of await ImportJob.findAll({ where: { status: { [Op.in]: ['ready', 'failed'] }, updated_at: { [Op.lt]: ago(READY_KEEP_DAYS) } } })) {
    const [n] = await ImportJob.update({ status: 'closed' }, { where: { id: job.id, status: job.status } });
    if (!n) continue;
    await auth.disconnect(job);
    await ImportItem.destroy({ where: { job_id: job.id, target_id: null } });
  }
  for (const job of await ImportJob.findAll({ where: { status: 'done', revoke_at: { [Op.lt]: now } } })) await auth.disconnect(job);
  const old = (await ImportJob.findAll({ where: { status: { [Op.in]: ['done', 'undone', 'closed'] }, updated_at: { [Op.lt]: ago(TITLE_KEEP_DAYS) } }, attributes: ['id'], raw: true })).map((x) => x.id);
  if (old.length) {
    await ImportItem.destroy({ where: { job_id: old, target_id: null } });
    await ImportItem.update({ title: '', root_title: null }, { where: { job_id: old, title: { [Op.ne]: '' } } });
  }
}

function init() {
  setTimeout(() => { void kick(); }, 25 * 1000);
  setInterval(() => { void kick(); }, 60 * 1000);
  setInterval(() => { sweep().catch((e) => console.warn('[notionImport] sweep', e.message)); }, 24 * 3600 * 1000);
  setTimeout(() => { sweep().catch((e) => console.warn('[notionImport] sweep', e.message)); }, 5 * 60 * 1000);
}

module.exports = { kick, init, sweep, signal, ACTIVE, RETRYABLE, TITLE_KEEP_DAYS };

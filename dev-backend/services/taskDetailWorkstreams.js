// 업무 상세에 그 프로젝트의 추진과제 목록을 같이 싣는다 (2027-01-01)
//   상세를 그린 뒤 따로 물으면 그 사이 추진과제 칸이 없다가 끼어들어 태그·진행 칸이 움직였다(AI 테스트 실측 0.3~1.9초).
//   볼 수 있는가는 GET /api/projects/:id/workstreams 와 같은 술어 — 못 보는 사람·고객은 빈 목록(칸 없음).
//   실패하면 null — 화면이 예전처럼 직접 묻는다(상세 전체를 죽이지 않는다).
const { ProjectWorkstream } = require('../models');
const { loadProjectOrForbidden } = require('./projectAccess');

async function forTask(task, userId) {
  if (!task.project_id) return null;
  try {
    const { role, error } = await loadProjectOrForbidden(task.project_id, userId);
    if (error || role === 'client') return { project_id: task.project_id, items: [] };
    const items = await ProjectWorkstream.findAll({
      where: { project_id: task.project_id, business_id: task.business_id },
      attributes: ['id', 'title', 'color', 'order_index'],
      order: [['order_index', 'ASC'], ['id', 'ASC']],
    });
    return { project_id: task.project_id, items };
  } catch (err) {
    console.warn('[taskDetailWorkstreams]', task.id, err.message);
    return null;
  }
}

module.exports = { forTask };

// 할 일 목록 «보기» 모양 — 편집기(editorChecklist)의 동그라미를 체크 칸 없이 그린다. TipTap 을 부르지 않는 파일이라
//   공개 화면·보기 화면(styles/richTextCss)이 가볍게 가져다 쓴다.
export const checklistViewCss = `
  & ul[data-type="taskList"] { list-style: none; padding-left: 2px; }
  & ul[data-type="taskList"] li { display: flex; align-items: flex-start; gap: 8px; margin: 2px 0; }
  & ul[data-type="taskList"] li::before {
    content: ''; flex-shrink: 0; width: 16px; aspect-ratio: 1 / 1; margin-top: 4px; box-sizing: border-box;
    border-radius: 50%; border: 1.5px solid #94A3B8; background: #fff;
  }
  & ul[data-type="taskList"] li[data-checked="true"]::before { background: #14B8A6; border-color: #14B8A6; }
  & ul[data-type="taskList"] li > label { display: none; }
  & ul[data-type="taskList"] li > div { flex: 1; min-width: 0; }
  & ul[data-type="taskList"] li > div > p { margin: 0; }
  & ul[data-type="taskList"] li[data-checked="true"] > div { color: #94A3B8; text-decoration: line-through; }
`;

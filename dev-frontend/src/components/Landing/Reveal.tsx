// 스크롤하면 나타나는 감싸개 — 모양(.reveal)은 homeParts revealBase, 조건은 hooks/useReveal 하나. HomePage 에서 옮겼다.
import { useReveal } from '../../hooks/useReveal';

export const Reveal: React.FC<{ children: React.ReactNode; as?: React.ElementType }> = ({ children, as = 'div' }) => {
  const ref = useReveal<HTMLElement>();
  const Tag = as as 'div';
  return <Tag ref={ref as React.RefObject<HTMLDivElement>} className="reveal">{children}</Tag>;
};

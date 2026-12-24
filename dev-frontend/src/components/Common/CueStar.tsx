// Cue 별 — «여기서 Cue 가 일한다» 를 뜻하는 그림 한 벌(D92). 말풍선·체크박스·✨ 를 따로 쓰지 않는다.
//   모양 정본은 AiActionButton 의 5각 별. 새 Cue 단추·메뉴·배지는 이 컴포넌트를 쓴다.
// eslint-disable-next-line react-refresh/only-export-components
export const CUE_STAR_PATH = 'M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8 5.8 21.3l2.4-7.4L2 9.4h7.6L12 2z';

export default function CueStar({ size = 12, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" data-cue-star="" style={{ flexShrink: 0 }}>
      <path d={CUE_STAR_PATH} />
    </svg>
  );
}

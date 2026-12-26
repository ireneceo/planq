// Google Drive 표시 — «회사 Drive 에서 가져오기» 줄과 거기서 가져온 파일 칩이 같은 그림을 쓴다.
import React from 'react';

const GDriveIcon: React.FC<{ size?: number; style?: React.CSSProperties }> = ({ size = 16, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" data-testid="gdrive-icon" style={{ flexShrink: 0, ...style }}>
    <path fill="#0F9D58" d="M7.7 3h8.6l4.3 7.5h-8.6z" />
    <path fill="#4285F4" d="M3.4 18.5 7.7 11h8.6l-4.3 7.5z" />
    <path fill="#FFCD40" d="M12 18.5h8.6l-4.3-7.5-4.3 7.5z" />
  </svg>
);
export default GDriveIcon;

import React, { useRef } from 'react';
import ReactDOM from 'react-dom';
import styled from 'styled-components';
import { useBodyScrollLock } from '../../hooks/useBodyScrollLock';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useEscapeStack } from '../../hooks/useEscapeStack';
import { useTabActive } from '../../contexts/TabActiveContext';

export const ModalOverlay = styled.div`
  position: fixed;
  top: var(--pq-popup-top, 0px);
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  z-index: 2000;
  overflow-y: auto;
  padding: 40px 0;
`;

export const ModalContent = styled.div`
  background: white;
  border-radius: 12px;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04);
  max-width: 600px;
  width: 90%;
  flex-shrink: 0;
  margin: auto 0;
  display: flex;
  flex-direction: column;
  max-height: calc(100vh - 80px);
  overflow: hidden;
`;

export const ModalHeader = styled.div`
  padding: 24px;
  border-bottom: 1px solid #E6EBF1;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;
`;

export const ModalTitle = styled.h2`
  font-size: 1.25rem;
  font-weight: 600;
  color: #0A2540;
  margin: 0;
`;

export const CloseButton = styled.button`
  /* touch-target-44: 폰 터치 타깃 (theme/tokens CONTROL.touchMin). 데스크탑 크기는 그대로. */
  @media (max-width: 640px) { min-width: 44px; min-height: 44px; }

  background: none;
  border: none;
  font-size: 1.5rem;
  color: #6B7C93;
  cursor: pointer;
  padding: 0;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s;
  &:hover { color: #0A2540; }
`;

export const ModalBody = styled.div`
  padding: 24px;
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
`;

export const ModalFooter = styled.div`
  padding: 20px 24px;
  border-top: 1px solid #E6EBF1;
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  flex-shrink: 0;
  flex-wrap: wrap;
`;

export const FormRow = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
  @media (max-width: 640px) { grid-template-columns: 1fr; }
`;

export const FormGroup = styled.div`
  margin-bottom: 20px;
`;

export const FormLabel = styled.label`
  display: block;
  font-size: 0.8125rem;
  font-weight: 500;
  color: #6B7C93;
  margin-bottom: 8px;
`;

export const FormInput = styled.input`
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  padding: 8px 12px;
  border: 1px solid #E6EBF1;
  border-radius: 6px;
  font-size: 0.875rem;
  transition: all 0.15s;
  &:focus {
    outline: none;
    border-color: #14B8A6;
    box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.1);
  }
  &:disabled { background: #F9FAFB; color: #6B7280; cursor: not-allowed; }
  &::placeholder { color: #9CA3AF; }
`;

// FormSelect 제거됨 — PlanQSelect (components/Common/PlanQSelect.tsx) 사용

export const FormTextArea = styled.textarea`
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  padding: 8px 12px;
  border: 1px solid #E6EBF1;
  border-radius: 6px;
  font-size: 0.875rem;
  min-height: 100px;
  resize: vertical;
  transition: all 0.15s;
  &:focus {
    outline: none;
    border-color: #14B8A6;
    box-shadow: 0 0 0 3px rgba(20, 184, 166, 0.1);
  }
  &::placeholder { color: #9CA3AF; }
`;

export const ModalWarning = styled.div<{ show?: boolean }>`
  display: ${props => props.show === false ? 'none' : 'block'};
  margin-top: 16px;
  padding: 12px 16px;
  background: #FEF2F2;
  border: 1px solid #FCA5A5;
  border-radius: 8px;
  color: #DC2626;
  font-size: 0.875rem;
  line-height: 1.5;
`;

export const ModalButton = styled.button<{ variant?: 'primary' | 'secondary' | 'danger' }>`
  padding: 12px 20px;
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s;
  border: ${props => {
    switch (props.variant) {
      case 'primary': return 'none';
      case 'danger': return 'none';
      default: return '1px solid #E6EBF1';
    }
  }};
  background: ${props => {
    switch (props.variant) {
      case 'primary': return '#14B8A6';
      case 'danger': return '#DC2626';
      default: return 'white';
    }
  }};
  color: ${props => {
    switch (props.variant) {
      case 'primary': return 'white';
      case 'danger': return 'white';
      default: return '#6B7C93';
    }
  }};
  &:hover:not(:disabled) {
    background: ${props => {
      switch (props.variant) {
        case 'primary': return '#0D9488';
        case 'danger': return '#B91C1C';
        default: return '#F8FAFC';
      }
    }};
    transform: translateY(-1px);
  }
  &:disabled {
    background: ${props => {
      switch (props.variant) {
        case 'primary': return '#99F6E4';
        case 'danger': return '#FCA5A5';
        default: return '#F3F4F6';
      }
    }};
    color: ${props => {
      switch (props.variant) {
        case 'primary': return 'rgba(255, 255, 255, 0.7)';
        case 'danger': return 'rgba(255, 255, 255, 0.7)';
        default: return '#D1D5DB';
      }
    }};
    cursor: not-allowed;
    transform: none;
    opacity: 1;
  }
`;

interface ModalComponentProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
  size?: 'small' | 'medium' | 'large';
  headerActions?: React.ReactNode;
  zIndex?: number;
  /** 열릴 때 초점을 둘 곳(CSS 선택자). 없으면 첫 단추(×) — 입력 창은 꼭 준다. autoFocus 만 쓰면 초점 훅이 한 박자 뒤에 ×로 빼앗아 앞 글자가 사라진다(2026-12-30). */
  initialFocus?: string;
}

const ModalComponentInternal: React.FC<ModalComponentProps> = ({
  isOpen, onClose, title, children, footer, maxWidth, size = 'medium', headerActions, zIndex, initialFocus
}) => {
  const contentRef = useRef<HTMLDivElement>(null);
  // ★ 2026-12-05 — 숨은 앱탭의 창은 그리지 않는다. 창은 body 로 포털되어 탭이 숨어도 화면 위에 남았다
  //   (Irene: 2291 탭에서 연 «아직 고객이 없어요» 창이 47 탭 위에 떠 «고객 2명인데 0명» 으로 보였다).
  //   열림 상태는 그대로 두므로 그 탭으로 돌아오면 다시 보인다. 단일탭(Provider 없음)은 늘 true.
  const tabActive = useTabActive();
  const shown = isOpen && tabActive;
  // ★ 2026-09-12 — 접근성 훅 3종이 **하나도 없었다**(CLAUDE.md '드로어 접근성' 필수).
  //   Esc 로 닫히지 않고, 열린 동안 배경이 스크롤되고, Tab 이 뒤 화면으로 새어 나갔다.
  //   훅은 early return **위**에 둔다 — 아래에 두면 닫힐 때 훅 수가 달라져 React 가 깨진다.
  useBodyScrollLock(shown);
  useEscapeStack(shown, onClose);
  useFocusTrap(contentRef, shown, initialFocus);

  if (!shown) return null;

  const getMaxWidth = () => {
    if (maxWidth) return maxWidth;
    switch (size) {
      case 'small': return '400px';
      case 'large': return '800px';
      default: return '600px';
    }
  };

  const modalContent = (
    <ModalOverlay onClick={onClose} style={zIndex ? { zIndex } : undefined}>
      {/* ★ 2026-09-12 — `role="dialog"` + `aria-modal` 이 **없었다.** 스크린리더가 대화상자로 알리지 않고,
          검사 하니스도 `[aria-modal="true"]` 로 스코핑할 수 없어 "확인창이 떴는지" 를 못 쟀다
          (CLAUDE.md §17 — 모달 루트에 aria-modal 필수). 이 모달은 ConfirmDialog 등 여러 곳이 쓴다. */}
      <ModalContent
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        style={{ maxWidth: getMaxWidth() }}
        onClick={e => e.stopPropagation()}
      >
        <ModalHeader>
          <ModalTitle>{title}</ModalTitle>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {headerActions}
            <CloseButton onClick={onClose}>&times;</CloseButton>
          </div>
        </ModalHeader>
        <ModalBody>{children}</ModalBody>
        {footer && <ModalFooter>{footer}</ModalFooter>}
      </ModalContent>
    </ModalOverlay>
  );

  return ReactDOM.createPortal(modalContent, document.body);
};

export const Modal = ModalComponentInternal;
export const ModalComponent = ModalComponentInternal;
export default ModalComponentInternal;

// autosave-exempt: 고른 즉시 **화면 언어가 통째로 바뀌는 것**이 곧 결과다. 그 위에 ✓ 를 얹으면 잡음이다.
import React, { useState, useRef, useEffect } from 'react';
import styled from 'styled-components';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';

const LANGUAGES = [
  { code: 'en', label: 'English', flag: '\u{1F1EC}\u{1F1E7}' },
  { code: 'ko', label: '\uD55C\uAD6D\uC5B4', flag: '\u{1F1F0}\u{1F1F7}' },
];

interface LanguageSelectorProps {
  variant?: 'dropdown' | 'compact' | 'sidebar' | 'icon';
}

const LanguageSelector: React.FC<LanguageSelectorProps> = ({ variant = 'dropdown' }) => {
  const { t, i18n } = useTranslation('layout');
  const { user, updateUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const currentLang = LANGUAGES.find(l => l.code === i18n.language) || LANGUAGES[0];

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const applyLang = async (code: string) => {
    await i18n.changeLanguage(code);
    localStorage.setItem('i18nextLng', code);
  };

  const handleSelect = async (code: string) => {
    setOpen(false);
    if (code === i18n.language) return;
    const prev = i18n.language;
    setSaveFailed(false);
    await applyLang(code);
    if (user) {
      // 이 값이 알림·메일 언어다 — 저장이 안 됐는데 화면만 바뀌면 «화면은 한국어, 메일은 영어» 가 된다. 실패하면 되돌린다.
      try {
        const { apiFetch } = await import('../../contexts/AuthContext');
        const res = await apiFetch(`/api/users/${user.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language: code })
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        updateUser({ language: code });
      } catch {
        await applyLang(prev);
        setSaveFailed(true);
      }
    }
  };

  if (variant === 'icon') {
    return (
      <Container ref={ref}>
        <IconToggle onClick={() => setOpen(!open)}>{currentLang.flag}</IconToggle>
        {open && (
          <Dropdown $direction="down">
            {LANGUAGES.map(lang => (
              <Option key={lang.code} $active={lang.code === i18n.language} onClick={() => handleSelect(lang.code)}>
                <span>{lang.flag}</span>
                <span>{lang.label}</span>
                {lang.code === i18n.language && <Check>&#x2713;</Check>}
              </Option>
            ))}
          </Dropdown>
        )}
      </Container>
    );
  }

  if (variant === 'sidebar') {
    return (
      <SidebarContainer ref={ref}>
        <SidebarToggle onClick={() => setOpen(!open)}>
          <SidebarLeft>
            <FlagCircle>{currentLang.flag}</FlagCircle>
            <SidebarLabel>{currentLang.label}</SidebarLabel>
          </SidebarLeft>
          <Arrow $open={open}>&#x25BE;</Arrow>
        </SidebarToggle>
        {saveFailed && <SaveError role="alert">{t('language.saveFailed')}</SaveError>}
        {open && (
          <SidebarDropdown $direction="up">
            {LANGUAGES.map(lang => (
              <SidebarOption key={lang.code} $active={lang.code === i18n.language} onClick={() => handleSelect(lang.code)}>
                <FlagCircle>{lang.flag}</FlagCircle>
                <span>{lang.label}</span>
                {lang.code === i18n.language && <Check>&#x2713;</Check>}
              </SidebarOption>
            ))}
          </SidebarDropdown>
        )}
      </SidebarContainer>
    );
  }

  const isCompact = variant === 'compact';

  return (
    <Container ref={ref}>
      <Toggle onClick={() => setOpen(!open)} $compact={isCompact}>
        <span>{currentLang.flag}</span>
        {!isCompact && <span>{currentLang.label}</span>}
        <Arrow $open={open}>&#x25BE;</Arrow>
      </Toggle>
      {open && (
        <Dropdown $direction="down">
          {LANGUAGES.map(lang => (
            <Option key={lang.code} $active={lang.code === i18n.language} onClick={() => handleSelect(lang.code)}>
              <span>{lang.flag}</span>
              <span>{lang.label}</span>
              {lang.code === i18n.language && <Check>&#x2713;</Check>}
            </Option>
          ))}
        </Dropdown>
      )}
    </Container>
  );
};

export default LanguageSelector;

const Container = styled.div`position: relative; display: inline-flex;`;

const Toggle = styled.button<{ $compact: boolean }>`
  display: flex; align-items: center;
  gap: ${({ $compact }) => $compact ? '4px' : '8px'};
  padding: ${({ $compact }) => $compact ? '6px 8px' : '6px 12px'};
  background: transparent; border: 1px solid #E0E0E0; border-radius: 8px;
  cursor: pointer; font-size: 0.8125rem; color: #374151; transition: all 0.15s;
  &:hover { background: #F9FAFB; border-color: #D1D5DB; }
`;

const IconToggle = styled.button`
  display: flex; align-items: center; justify-content: center;
  width: 36px; height: 36px; background: none; border: none;
  border-radius: 8px; cursor: pointer; font-size: 1.125rem; transition: background 0.15s;
  &:hover { background: #F3F4F6; }
`;

// ─────────────────────────────────────────────
// Sidebar variant — SidebarFooter(padding: 12px 16px) 를 뚫고 220px 풀폭으로 확장
// NavItem 과 동일한 hit area 패턴: 풀폭 버튼 + 16px 좌우 패딩 + 동일한 hover 색
// 드롭다운은 사이드바 dark teal 팔레트로 통일 (흰 모달 금지)
// ─────────────────────────────────────────────
const SidebarContainer = styled.div`
  position: relative;
  margin: 0 -16px;
`;

const SidebarToggle = styled.button`
  display: flex; align-items: center; justify-content: space-between;
  width: 100%; padding: 10px 16px; background: transparent; border: none;
  cursor: pointer; font-size: 0.8125rem; color: #CCFBF1; transition: background 0.15s;
  &:hover { background: rgba(255, 255, 255, 0.08); color: #FFFFFF; }
`;

const SaveError = styled.div`padding: 2px 16px 8px; font-size: 0.75rem; line-height: 1.4; color: #FECACA;`;
const SidebarLeft = styled.div`display: flex; align-items: center; gap: 10px;`;
const SidebarLabel = styled.span`font-size: 0.8125rem; font-weight: 500; color: inherit;`;
const FlagCircle = styled.span`font-size: 1rem; line-height: 1;`;

const SidebarDropdown = styled.div<{ $direction?: 'up' | 'down' }>`
  position: absolute;
  ${({ $direction }) => $direction === 'up' ? 'bottom: calc(100% + 6px);' : 'top: calc(100% + 6px);'}
  left: 8px; right: 8px;
  background: #0B3B36;
  border: 1px solid rgba(94, 234, 212, 0.2);
  border-radius: 12px;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.4);
  z-index: 1100; overflow: hidden;
  padding: 6px;
  animation: fadeIn 0.12s ease-out;
  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(4px); }
    to { opacity: 1; transform: translateY(0); }
  }
`;

const SidebarOption = styled.button<{ $active: boolean }>`
  display: flex; align-items: center; gap: 10px; width: 100%;
  padding: 10px 12px; border: none; border-radius: 8px;
  background: ${({ $active }) => $active ? 'rgba(94, 234, 212, 0.16)' : 'transparent'};
  cursor: pointer; font-size: 0.8125rem;
  color: ${({ $active }) => $active ? '#FFFFFF' : '#CCFBF1'};
  font-weight: ${({ $active }) => $active ? 600 : 500};
  transition: background 0.1s, color 0.1s;
  &:hover { background: rgba(255, 255, 255, 0.10); color: #FFFFFF; }
`;

const Arrow = styled.span<{ $open: boolean }>`
  font-size: 0.625rem; color: #5EEAD4; transition: transform 0.15s;
  transform: ${({ $open }) => $open ? 'rotate(180deg)' : 'none'};
`;

const Dropdown = styled.div<{ $direction?: 'up' | 'down' }>`
  position: absolute;
  ${({ $direction }) => $direction === 'up' ? 'bottom: calc(100% + 4px);' : 'top: calc(100% + 4px);'}
  left: 0; right: 0; min-width: 170px; background: white;
  border: 1px solid #E5E7EB; border-radius: 10px;
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12); z-index: 1100; overflow: hidden;
`;

const Option = styled.button<{ $active: boolean }>`
  display: flex; align-items: center; gap: 10px; width: 100%;
  padding: 10px 14px; border: none;
  background: ${({ $active }) => $active ? '#F0FDFA' : 'transparent'};
  cursor: pointer; font-size: 0.875rem;
  color: ${({ $active }) => $active ? '#0D9488' : '#374151'};
  font-weight: ${({ $active }) => $active ? 600 : 400};
  transition: background 0.1s;
  &:hover { background: ${({ $active }) => $active ? '#F0FDFA' : '#F9FAFB'}; }
`;

const Check = styled.span`margin-left: auto; color: #0D9488; font-size: 0.875rem;`;

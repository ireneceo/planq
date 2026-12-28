import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { needsWelcome, isWelcomeAllowedPath, isSignupStartPath } from '../utils/welcomeGate';
import styled from 'styled-components';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: string[];
}

const LoadingContainer = styled.div`
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #F8FAFC;
`;

const LoadingSpinner = styled.div`
  width: 40px;
  height: 40px;
  border: 4px solid #E2E8F0;
  border-top: 4px solid #14B8A6;
  border-radius: 50%;
  animation: spin 1s linear infinite;

  @keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }
`;

const AccessDeniedContainer = styled.div`
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #F8FAFC;
`;

const AccessDeniedBox = styled.div`
  background: white;
  border-radius: 12px;
  padding: 40px;
  text-align: center;
  max-width: 400px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
`;

const Title = styled.h2`
  font-size: 1.5rem;
  color: #0F172A;
  margin-bottom: 12px;
`;

const Message = styled.p`
  color: #475569;
  margin-bottom: 24px;
`;

const BackButton = styled.button`
  padding: 10px 20px;
  background: #14B8A6;
  color: white;
  border: none;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;

  &:hover {
    background: #0D9488;
  }
`;

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, requiredRole }) => {
  const { t } = useTranslation('common');
  const { isAuthenticated, isLoading, hasRole, user } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <LoadingContainer>
        <LoadingSpinner />
      </LoadingContainer>
    );
  }

  if (!isAuthenticated) {
    // ⑥ 멀티탭 — 트리 스왑 부팅 시 딥링크 복원(router state 는 트리 스왑에서 유실되므로 sessionStorage 로)
    try { sessionStorage.setItem('planq_boot_deeplink', location.pathname + (location.search || '')); } catch { /* noop */ }
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  // 워크스페이스가 하나도 없으면 «시작하기» 로 — 초대 수락·참여·새로 만들기를 거기서 고른다(utils/welcomeGate 한 곳)
  if (needsWelcome(user) && !isWelcomeAllowedPath(location.pathname)) {
    // 시작 목적지(무료 «내 업무 점검» 등)로 왔으면 만든 뒤 그리로 — 목록 밖 경로는 싣지 않는다
    const next = isSignupStartPath(location.pathname) ? `?next=${encodeURIComponent(location.pathname)}` : '';
    return <Navigate to={{ pathname: '/welcome', search: next }} replace />;
  }

  if (requiredRole && !hasRole(...requiredRole)) {
    // 고객이 직원용 주소(옛 링크·즐겨찾기)로 오면 막힌 상자 대신 자기 홈으로
    if (user?.business_role === 'client') return <Navigate to="/home" replace />;
    return (
      <AccessDeniedContainer>
        <AccessDeniedBox>
          <Title>{t('forbidden.title')}</Title>
          <Message>{t('forbidden.desc')}</Message>
          <BackButton onClick={() => window.history.back()}>{t('forbidden.back')}</BackButton>
        </AccessDeniedBox>
      </AccessDeniedContainer>
    );
  }

  return <>{children}</>;
};

export default ProtectedRoute;

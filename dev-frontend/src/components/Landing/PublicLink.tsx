// 공개 페이지끼리의 링크 — 지금 주소의 언어를 따라간다 (2026-12-28).
//   영어 주소 화면이면 /en/…/, 한국어 주소 화면이면 /…/ (끝 «/» 까지 = 대표 주소라 301 을 거치지 않는다).
//   짝이 없는 주소(가입·로그인·앱 화면·약관)와 바깥 주소는 그대로. 공개 화면에서는 react-router 의 Link 대신 이것을 쓴다.
import { forwardRef } from 'react';
import { Link, NavLink, useLocation, type LinkProps, type NavLinkProps, type To } from 'react-router-dom';
import { isEnglishPublicPath, publicPathFor } from '../../utils/englishPath';

const useLocalized = (to: To): To => {
  const { pathname } = useLocation();
  return typeof to === 'string' ? publicPathFor(to, isEnglishPublicPath(pathname) ? 'en' : 'ko') : to;
};

export const PublicLink = forwardRef<HTMLAnchorElement, LinkProps>(({ to, ...rest }, ref) => <Link ref={ref} to={useLocalized(to)} {...rest} />);
PublicLink.displayName = 'PublicLink';

export const PublicNavLink = forwardRef<HTMLAnchorElement, NavLinkProps>(({ to, ...rest }, ref) => <NavLink ref={ref} to={useLocalized(to)} {...rest} />);
PublicNavLink.displayName = 'PublicNavLink';

import React from 'react';
import { useLocation } from 'react-router-dom';
import Header from '../Header';
import VisitInsightTracker from '../VisitInsightTracker';
import AnnouncementTicker from './AnnouncementTicker';
import HomeFooter from '../home/HomeFooter';
import '../../styles/public-ui.css';
import '../../styles/emi-brand.css';
import '../../styles/magic-ui.css';
import '../../styles/site-footer.css';

/**
 * 公開前台共用版面：Header + Main + HomeFooter
 * /about：正式公開頁，全寬版面但保留公告跑馬燈與頁尾。
 * /：桌面可蓋上 Scroll World 沉浸層（由 HomePage 控制）；手機維持一般首頁。
 * /hometest：A 方案首頁測試，全寬但保留跑馬燈（接近正式首頁行為）。
 */
export default function PublicLayout({ children, homeBanner = null }) {
  const location = useLocation();
  const isAdmin = location.pathname.startsWith('/admin');
  const isPublic = location.pathname !== '/login' && !isAdmin;
  const isHome = location.pathname === '/';
  const isHomeTest = location.pathname === '/hometest';
  const pagePath = location.pathname.replace(/\/+$/, '') || '/';
  const isAbout = pagePath === '/about' || pagePath.startsWith('/about/faculty/');
  const isLeadersTeam = pagePath === '/activities/english-table/leaders';
  const isWideCatalog = pagePath === '/events' || pagePath === '/activities' || pagePath === '/learning-resources';
  const isMapPractice = pagePath === '/playground/3d-map';
  const isFullBleed = isHome || isHomeTest || isAbout;

  if (isMapPractice) {
    return (
      <>
        <VisitInsightTracker />
        <main
          id="main-content"
          className="app-main public-site public-site--map"
          tabIndex={-1}
        >
          {children}
        </main>
      </>
    );
  }

  if (!isPublic) {
    return (
      <main
        id="main-content"
        className={isAdmin ? 'app-main app-main--admin' : 'app-main mt-3 mb-4 container'}
        style={{ flex: '1 1 auto' }}
        tabIndex={-1}
      >
        {children}
      </main>
    );
  }

  return (
    <>
      <VisitInsightTracker />
      <Header />
      <AnnouncementTicker />
      {homeBanner}
      <main
        id="main-content"
        className={`app-main public-site${
          isFullBleed
            ? isHome || isHomeTest
              ? isHomeTest
                ? ' public-site--home public-site--hometest'
                : ' public-site--home'
              : ' public-site--about'
            : ' container mt-3 mb-4'
        }${isLeadersTeam ? ' public-site--leaders' : ''}${isWideCatalog ? ' public-site--wide' : ''}`}
        style={{ flex: '1 1 auto' }}
        tabIndex={-1}
      >
        {children}
      </main>
      <HomeFooter />
    </>
  );
}

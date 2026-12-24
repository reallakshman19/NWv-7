import React from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useLoopingNavRail } from '../hooks/useLoopingNavRail.js';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useTopics } from '../context/TopicContext.jsx';

import HealthControl from './observability/HealthControl.jsx';
import NavigationIcon from './NavigationIcon.jsx';
import { APP_NAV_ITEMS as ALL_NAV_ITEMS } from '../config/navigation.js';

function isActivePath(pathname, itemPath) {
  if (itemPath === '/') return pathname === '/';
  return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}

function BottomNav() {
  const {
    isWebView,
    layoutMode,
    layoutReason,
    layoutOverride,
    setLayoutModeOverride
  } = useMediaQuery();

  const location = useLocation();
  const navigate = useNavigate();
  const followingUnread = useTopics()?.unreadCount || 0;

  // Critical fix:
  // layoutMode is the resolved truth. isWebView alone is not enough because
  // the user can force desktop mode while viewport detection still reports mobile.
  const isDesktopNav = isWebView || layoutMode === 'desktop';
  const rail = useLoopingNavRail(!isDesktopNav);

  const cycleLayoutMode = () => {
    if (layoutOverride === 'desktop') setLayoutModeOverride('auto');
    else setLayoutModeOverride('desktop');
  };

  const renderItems = (mirror = false) => ALL_NAV_ITEMS.map(item => {
    const unread = item.path === '/following' ? followingUnread : 0;
    const active = isActivePath(location.pathname, item.path);
    const contents = <>
      <span className="bottom-nav__icon" aria-hidden="true">
        <NavigationIcon icon={item.icon} />
        {unread > 0 && <span className="bottom-nav__unread">{unread > 99 ? '99+' : unread}</span>}
      </span>
      <span className="bottom-nav__label">{item.label}</span>
    </>;
    // The side copies provide the visual seam and touch targets only.
    // Keyboard and assistive technology use the single, real link sequence.
    if (mirror) return (
      <span key={item.path} className={'bottom-nav__item' + (active ? ' active' : '')}
        data-nav-path={item.path} onClick={() => navigate(item.path)}>{contents}</span>
    );
    const link = (
      <NavLink key={item.path} to={item.path} data-nav-path={item.path}
        className={({ isActive: navActive }) => 'bottom-nav__item' + (navActive || active ? ' active' : '')}
        title={item.label} aria-label={unread ? 'Following, ' + unread + ' unread' : item.label}
        role={isDesktopNav ? 'listitem' : undefined}>{contents}</NavLink>
    );
    return isDesktopNav ? link : <div key={item.path} role="listitem" className="bottom-nav__entry">{link}</div>;
  });

  return (
    <nav
      className={`bottom-nav ${isDesktopNav ? 'bottom-nav--desktop' : 'bottom-nav--mobile'}`}
      data-layout-mode={layoutMode}
      data-layout-reason={layoutReason}
      data-layout-override={layoutOverride || 'auto'}
      data-nav-item-count={ALL_NAV_ITEMS.length}
      aria-label={isDesktopNav ? 'Desktop navigation' : 'Mobile navigation'}
    >
      {isDesktopNav && (
        <div className="bottom-nav__brand" title={`Layout: ${layoutMode} (${layoutReason})`}>
          <img className="bottom-nav__brand-mark" src={`${import.meta.env.BASE_URL}app-icon.svg`} alt="" />
          <span className="bottom-nav__brand-text">Jannal</span>
        </div>
      )}

      <div className="bottom-nav__items" ref={rail} role={isDesktopNav ? 'list' : undefined}>
        {isDesktopNav ? renderItems() : <>
          <div className="bottom-nav__cycle" data-nav-copy="before" aria-hidden="true">{renderItems(true)}</div>
          <div className="bottom-nav__cycle" data-nav-cycle="primary" role="list">{renderItems()}</div>
          <div className="bottom-nav__cycle" data-nav-copy="after" aria-hidden="true">{renderItems(true)}</div>
        </>}
      </div>

      <HealthControl />
      <button
        type="button"
        className="bottom-nav__layout-toggle"
        onClick={cycleLayoutMode}
        title={`Layout: ${layoutMode}. Click to ${layoutOverride === 'desktop' ? 'return to Auto' : 'force Desktop'}.`}
        aria-label={layoutOverride === 'desktop' ? 'Return layout to auto mode' : 'Force desktop layout'}
      >
        {layoutOverride === 'desktop' ? 'Auto' : 'Desktop'}
      </button>
    </nav>
  );
}

export default BottomNav;

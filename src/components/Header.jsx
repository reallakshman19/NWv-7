import { useManagedHealth } from './observability/pageHealthActions.js';
import React from 'react';
import { Link } from 'react-router-dom';
import { FaBars, FaHome, FaSyncAlt } from 'react-icons/fa';
import MarketTicker from './MarketTicker';
import ThemeToggle from './ThemeToggle';
import LanguageToggle from './LanguageToggle';
import FetchModeToggle from './FetchModeToggle';
import { toggleDevMobileViewOverride, useMediaQuery } from '../hooks/useMediaQuery';

export function DataStatePill({ mode, label }) {
    if (!mode) return null;
    return <span className={`data-pill data-pill--${mode}`}>{label}</span>;
}

/**
 * Header Component with optional back navigation.
 *
 * Release 6H:
 * - Header no longer imports/calls runtimeCapabilities.
 * - Runtime badge state is supplied by parent through shellRuntimeProps.
 * - ThemeToggle and MarketTicker prop bindings from 6F/6G are preserved.
 */
function Header({
    title,
    showBack = false,
    backTo = '/',
    actions,
    dataActions = null,
    onRefresh = null,
    badge = null,
    pills,
    activePill,
    onPillChange,
    compact = false,
    loadingPhase,
    showMarket = false,
    marketTickerProps = null,
    themeToggleProps = null,
    shellRuntimeProps = null,
    stateLabel,
    stateType,
}) {
    const { isDevMobileView } = useMediaQuery();
    const managedHealth = useManagedHealth();
    const isDevMode = import.meta.env.DEV;
    const statePill = stateLabel && (!managedHealth || stateType !== 'live')
        ? <DataStatePill mode={stateType || 'live'} label={stateLabel} />
        : null;

    const getPillIcon = (pillName) => {
        if (pillName.includes('Morning')) return '🌅';
        if (pillName.includes('Midday')) return '☀️';
        if (pillName.includes('Evening')) return '🌙';
        return pillName;
    };

    return (
        <header className={`header ${compact ? 'header--compact' : ''}`}>
            {showBack ? (
                <Link to={backTo} className="header__back">
                    <span aria-hidden="true">←</span>
                    <span role="heading" aria-level={1}>{title}</span>
                </Link>
            ) : (
                <div className="header__identity">
                    {isDevMode && (
                        <button
                            type="button"
                            className={`header__action-btn header__dev-toggle ${isDevMobileView ? 'header__dev-toggle--active' : ''}`}
                            onClick={toggleDevMobileViewOverride}
                            title={isDevMobileView ? 'Return to desktop view' : 'Force mobile view'}
                            aria-pressed={isDevMobileView}
                        >
                            <FaHome aria-hidden="true" />
                        </button>
                    )}

                    {!managedHealth && shellRuntimeProps?.showStaticHostBadge && (
                        <span
                            className="runtime-badge runtime-badge--icon-only"
                            title={shellRuntimeProps.staticHostBadgeTitle || 'Static-host mode is active.'}
                            aria-label={shellRuntimeProps.staticHostBadgeLabel || 'Static-host mode'}
                        >
                            {shellRuntimeProps.staticHostBadgeIcon || '📦'}
                        </span>
                    )}

                    <h1 className="header__title">
                        {title}
                    </h1>
                    {statePill}
                </div>
            )}

            {showMarket && (
                <MarketTicker
                    loadingPhase={loadingPhase}
                    {...(marketTickerProps || {})}
                />
            )}

            {pills && (
                <div className="header__pills">
                    {pills.map((pill) => (
                        <button
                            key={pill}
                            className={`time-pill time-pill--matte ${activePill === pill ? 'time-pill--active' : ''}`}
                            onClick={() => onPillChange && onPillChange(pill)}
                            title={pill}
                        >
                            {getPillIcon(pill)}
                        </button>
                    ))}
                </div>
            )}

            <div className="header__right">
                <div className="header__group" role="group" aria-label="News data">
                    <FetchModeToggle />
                    {dataActions}
                    {onRefresh && <button type="button" className="header__action-btn" title={`Refresh ${title}`} aria-label={`Refresh ${title}`} onClick={() => onRefresh()}><FaSyncAlt aria-hidden="true" /></button>}
                </div>
                {showBack && statePill}
                {themeToggleProps && (
                    <div className="header__group" role="group" aria-label="Display">
                        <LanguageToggle {...themeToggleProps} />
                        <ThemeToggle {...(themeToggleProps || {})} />
                    </div>
                )}
                {(actions || !showBack) && <div className="header__group header__group--app" role="group" aria-label="App">
                {actions}
                {!showBack && (
                    <Link to="/more" className="header__action-btn" title="More Options">
                        <FaBars aria-hidden="true" />
                    </Link>
                )}
                </div>}
                {badge}
            </div>
        </header>
    );
}

export default Header;

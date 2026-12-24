import React from 'react';
import { FaBars, FaHome } from 'react-icons/fa';
import MarketTicker from './MarketTicker';
import ThemeToggle from './ThemeToggle';
import LanguageToggle from './LanguageToggle';
import {Link} from 'react-router-dom';
import FetchModeToggle from './FetchModeToggle';
import { toggleDevMobileViewOverride, useMediaQuery } from '../hooks/useMediaQuery';

const TimelineHeader = ({
    title,
    icon = null,
    actions,
    dataActions = null,
    loadingPhase,
    marketTickerProps = null,
    themeToggleProps = null,
}) => {
    const showTitle = title !== 'Market Brief';
    const { isDevMobileView } = useMediaQuery();
    const isDevMode = import.meta.env.DEV;

    return (
        <header className="header timeline-header">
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

                {showTitle && (
                    <h1
                        className="header__title"
                    >
                        {icon && <span aria-hidden="true">{icon}</span>}
                        <span>{title}</span>
                    </h1>
                )}
            </div>

            <MarketTicker
                loadingPhase={loadingPhase}
                {...(marketTickerProps || {})}
            />

            <div className="header__right">
                <div className="header__group" role="group" aria-label="News data">
                    <FetchModeToggle />
                    {dataActions}
                </div>
                <div className="header__group" role="group" aria-label="Display">
                    <LanguageToggle {...(themeToggleProps || {})} />
                    <ThemeToggle {...(themeToggleProps || {})} />
                </div>
                <div className="header__group header__group--app" role="group" aria-label="App">
                    {actions}
                    <Link to="/more" className="header__action-btn" aria-label="More options"><FaBars aria-hidden="true" /></Link>
                </div>
            </div>
        </header>
    );
};

export default TimelineHeader;

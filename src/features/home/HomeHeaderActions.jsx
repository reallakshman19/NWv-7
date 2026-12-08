import React from 'react';
import {SectionsFallbackIcon} from '../../components/SectionsDataSourceToggle.jsx';
import {Link} from 'react-router-dom';
import {FaSyncAlt,FaCog,FaSlidersH} from 'react-icons/fa';
export default function HomeHeaderActions({refresh,label}){
  return <div className="header__actions home-header-actions">
    <SectionsFallbackIcon/>
    <button type="button" className="header__action-btn" title={'Refresh '+label} aria-label={'Refresh '+label} onClick={refresh}><FaSyncAlt aria-hidden="true"/></button>
    <Link to="/refresh" className="header__action-btn" title="Refresh options" aria-label="Refresh options"><FaSlidersH aria-hidden="true"/></Link>
    <Link to="/settings" className="header__action-btn" title="Settings" aria-label="Settings"><FaCog aria-hidden="true"/></Link>
  </div>;
}

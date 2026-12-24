import React from 'react';
import {SectionsFallbackIcon} from '../../components/SectionsDataSourceToggle.jsx';
import {Link} from 'react-router-dom';
import {FaSyncAlt,FaCog,FaSlidersH} from 'react-icons/fa';
import {loadNewAppVersion} from '../../runtime/routeChunkRecovery.js';
/** Beside Hybrid and Live: what fetches news. */
export function HomeDataActions({refresh,label}){
  return <>
    <SectionsFallbackIcon/>
    <button type="button" className="header__action-btn" title={'Refresh '+label} aria-label={'Refresh '+label} onClick={event=>{void loadNewAppVersion();return refresh(event);}}><FaSyncAlt aria-hidden="true"/></button>
    <Link to="/refresh" className="header__action-btn" title="Refresh options" aria-label="Refresh options"><FaSlidersH aria-hidden="true"/></Link>
  </>;
}
export default function HomeHeaderActions(){
  return <Link to="/settings" className="header__action-btn" title="Settings" aria-label="Settings"><FaCog aria-hidden="true"/></Link>;
}

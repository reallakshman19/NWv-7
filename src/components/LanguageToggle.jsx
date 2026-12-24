import React from 'react';

/** Shows the language a tap switches to: "அ" while reading in English, "EN" while reading in Tamil. */
export default function LanguageToggle({ language = 'en', onLanguageChange = null }) {
  if (typeof onLanguageChange !== 'function') return null;
  const tamil = language === 'ta';
  const label = tamil ? 'Switch to English' : 'Switch to Tamil / தமிழுக்கு மாற்று';
  return (
    <button type="button" translate="no" lang={tamil ? 'en' : 'ta'} className="header__action-btn header__language"
      title={label} aria-label={label} onClick={() => onLanguageChange(tamil ? 'en' : 'ta')}>
      {tamil ? 'EN' : 'அ'}
    </button>
  );
}

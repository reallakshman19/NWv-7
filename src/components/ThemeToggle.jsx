import React from 'react';
import { FaMoon, FaSun } from 'react-icons/fa';

const ThemeToggle = ({
  theme = 'dark',
  onToggleTheme = null,
}) => {
  const isLight = theme === 'light';

  const toggleTheme = () => {
    if (typeof onToggleTheme !== 'function') return null;

    try {
      return onToggleTheme(isLight ? 'dark' : 'light');
    } catch (error) {
      console.warn('[ThemeToggle] onToggleTheme failed', {
        message: error?.message || String(error),
      });

      return null;
    }
  };

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="header__action-btn"
      title={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
      aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
    >
      {isLight ? <FaMoon aria-hidden="true" /> : <FaSun aria-hidden="true" />}
    </button>
  );
};

export default ThemeToggle;

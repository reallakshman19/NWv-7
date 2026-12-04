import { useEffect, useState } from 'react';
import { portfolioMarketDay } from './portfolioValuation.js';

export function usePortfolioMarketDay() {
  const [day, setDay] = useState(portfolioMarketDay);
  useEffect(() => {
    const sync = () => setDay(portfolioMarketDay());
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    const timer = window.setInterval(sync, 60_000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  return day;
}

import { createContext, useContext } from 'react';

/** { theme, now, session, refreshCount, go(target), href(target) } */
export const MarketSContext = createContext(null);
export const useMarketS = () => useContext(MarketSContext);

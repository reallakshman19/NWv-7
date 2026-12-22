import { createContext, useContext } from 'react';

/** { theme, now, session, groups, pick(group, key), go(address), notify(text) } */
export const MarketBContext = createContext(null);
export const useMarketB = () => useContext(MarketBContext);
export const GROUPS = Object.freeze(['A', 'B', 'C']);

import {useEffect} from 'react';
import {scopeSelectionStore,normalizeSelection} from '../../data/observability/scopeSelection.js';
// Canonical string keeps effects stable even when page view models recreate
// arrays. No React state update and no subscriptions in production pages.
export function useHealthScope(page,selection){
 const signature=JSON.stringify(normalizeSelection(selection));
 useEffect(()=>scopeSelectionStore.register(page,JSON.parse(signature)),[page,signature]);
}

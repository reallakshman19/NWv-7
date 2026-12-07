import { useMemo } from 'react';
import { useSettings } from '../../../context/SettingsContext.jsx';
import { useProviderResource } from '../useProviderResource.js';
import { composeNewspaper } from './newspaperEngine.js';
export function useNewspaperHomeViewModel() {
  const { settings } = useSettings();
  const resource = useProviderResource('nw.home.newspaper.v1');
  const edition = useMemo(() => composeNewspaper(resource.rows, settings?.newspaper, resource.now), [resource.rows, resource.now, settings?.newspaper]);
  return { ...resource, edition };
}

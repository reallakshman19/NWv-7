export const NSE_DASHBOARD_PATH = '/api/market/nse-dashboard';
export const NSE_WEB_PORT = 4193;
export const NSE_PAGES_ORIGIN = 'https://reallakshman19.github.io';

export function hasLocalNseDashboard(location = globalThis.location) {
  return location?.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname);
}

export function nseDashboardTransport(location = globalThis.location, {companionEnabled = false} = {}) {
  if (hasLocalNseDashboard(location)) return 'same-origin';
  return companionEnabled === true && location?.protocol === 'https:' ? 'local-client' : null;
}

export async function lookupNseDashboardFromBrowser(query, signal, options) {
  const transport = nseDashboardTransport(globalThis.location, options);
  if (!transport) throw new Error('Enable the desktop NSE companion or use the local app.');
  const useLocalClient = transport === 'local-client';
  const url = useLocalClient ? `http://127.0.0.1:${NSE_WEB_PORT}${NSE_DASHBOARD_PATH}` : NSE_DASHBOARD_PATH;
  let response;
  try {
    response = await fetch(url, {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(query),
      signal, cache:'no-store', credentials:'omit', redirect:'error',
      ...(useLocalClient ? { targetAddressSpace:'loopback' } : {}),
    });
  } catch (error) {
    if (signal?.aborted || !useLocalClient) throw error;
    throw new Error('The local NSE client is unreachable. Start it and allow this site to access localhost.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'NSE data could not be refreshed');
  return data;
}

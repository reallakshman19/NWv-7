// Explicit browser preference; legacy mode remains unchanged until configured.
export const FRESHNESS_PREFERENCE_EVENT = 'nw:publication-preference';
const key = () => {
  try {return 'nw_freshness_policy_v1:'+new URL(import.meta.env?.BASE_URL||'./',globalThis.location.href).pathname;}
  catch{return 'nw_freshness_policy_v1';}
};
export const FRESHNESS_MODES = ['existing','snapshot','hybrid','live'];
export function validateFreshnessPreference(value) {
  const mode = value?.mode;
  if (!FRESHNESS_MODES.includes(mode)) throw Error('Unknown publication mode');
  const minutes = value?.minutes === '' || value?.minutes == null ? null : Number(value.minutes);
  if (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 720)) throw Error('Enter 1–720 minutes');
  if (mode === 'hybrid' && minutes === null) throw Error('Hybrid requires a freshness interval');
  const relay = String(value?.relay || '').trim();
  if (relay) {
    const u = new URL(relay);
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) throw Error('Enter a trusted HTTPS relay endpoint');
  }
  const manifestMinutes=value?.manifestMinutes==null||value.manifestMinutes===''?null:Number(value.manifestMinutes);
  if(manifestMinutes!==null&&(!Number.isInteger(manifestMinutes)||manifestMinutes<1||manifestMinutes>720))throw Error('Enter a manifest check interval from 1–720 minutes');
  return {mode, minutes, relay, manifestMinutes};
}
export function readFreshnessPreference() {
  try {
    const raw = globalThis.localStorage?.getItem(key());
    if (raw) return validateFreshnessPreference(JSON.parse(raw));
  } catch { /* Existing runtime remains available. */ }
  try {
    const env=import.meta.env||{};
    return validateFreshnessPreference({mode:env.VITE_SECTIONS_FRESHNESS_MODE||'existing',
      minutes:env.VITE_SECTIONS_FRESHNESS_MINUTES,relay:env.VITE_SECTIONS_LIVE_RELAY_URL,
      manifestMinutes:env.VITE_PUBLICATION_MANIFEST_MINUTES});
  } catch {return {mode:'existing',minutes:null,relay:'',manifestMinutes:null};}
}
export function saveFreshnessPreference(value) {
  const policy = validateFreshnessPreference(value);
  globalThis.localStorage.setItem(key(), JSON.stringify(policy));
  return policy;
}
export function notifyPublicationPreference() {
  globalThis.window?.dispatchEvent(new Event(FRESHNESS_PREFERENCE_EVENT));
}

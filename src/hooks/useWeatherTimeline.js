import { useSyncExternalStore } from 'react';

const HOURS_KEY = 'newsapp.weather.timeline-hours.v1';
const CHANGE_EVENT = 'newsapp-weather-timeline-hours';
const MINUTE = 60_000;
let fallbackHours = 2;

function readHours() {
  try { return globalThis.localStorage.getItem(HOURS_KEY) === '4' ? 4 : 2; }
  catch { return fallbackHours; }
}
function setHours(hours) {
  if (![2,4].includes(hours)) return;
  fallbackHours = hours;
  try { globalThis.localStorage.setItem(HOURS_KEY, String(hours)); } catch { /* in-memory preference still works */ }
  globalThis.window?.dispatchEvent(new Event(CHANGE_EVENT));
}
function subscribeHours(notify) {
  if (!globalThis.window) return () => {};
  const onStorage = event => {
    if (event.key === HOURS_KEY || event.key === null) notify();
  };
  window.addEventListener(CHANGE_EVENT, notify);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, notify);
    window.removeEventListener('storage', onStorage);
  };
}
const minuteNow = () => Math.floor(Date.now() / MINUTE) * MINUTE;
function subscribeClock(notify) {
  if (!globalThis.window) return () => {};
  // Re-evaluate presentation only. This local clock never calls a forecast source.
  const id = window.setInterval(notify, 15000);
  window.addEventListener('focus', notify);
  document.addEventListener('visibilitychange', notify);
  return () => {
    window.clearInterval(id);
    window.removeEventListener('focus', notify);
    document.removeEventListener('visibilitychange', notify);
  };
}
export function useWeatherTimeline() {
  const hours = useSyncExternalStore(subscribeHours, readHours, () => 2);
  const now = useSyncExternalStore(subscribeClock, minuteNow, minuteNow);
  return { hours, setHours, now };
}

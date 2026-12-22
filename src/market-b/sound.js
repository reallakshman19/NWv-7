/** A short two-tone chime, made here, so no sound file is needed. Browsers allow it after the first click on the page. */
let audio = null;
export async function chime() {
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') await audio.resume();
    [[880, 0], [1175, 0.16]].forEach(([pitch, after]) => {
      const tone = audio.createOscillator(), volume = audio.createGain(), start = audio.currentTime + after;
      tone.frequency.value = pitch; tone.connect(volume).connect(audio.destination);
      volume.gain.setValueAtTime(0.0001, start); volume.gain.exponentialRampToValueAtTime(0.25, start + 0.02); volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.3);
      tone.start(start); tone.stop(start + 0.32);
    });
    return audio.state === 'running';
  } catch { return false; }
}
export const popupState = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
export function popup(event, onClick) {
  if (popupState() !== 'granted') return;
  const note = new Notification(event.title, { body: event.detail, tag: 'market-b-' + event.id });
  note.onclick = () => { window.focus(); onClick?.(); note.close(); };
}
/** With several windows open, only one of them makes the sound and the pop-up. */
export function leadWindow(onLead) {
  if (!navigator.locks) { onLead(true); return () => {}; }
  let release = () => {};
  const stop = new AbortController();
  navigator.locks.request('market-b-alerts', { signal: stop.signal }, () => new Promise(resolve => { release = resolve; onLead(true); })).catch(() => {});
  return () => { stop.abort(); release(); onLead(false); };
}

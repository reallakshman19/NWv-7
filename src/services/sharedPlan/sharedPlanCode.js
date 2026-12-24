// The code opens a shared plan. Two values are derived from it: the address
// under which the plan is stored, and the key that scrambles it. The code
// itself never leaves the phone, so the storage cannot read the plan.
const LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // no I, L, O or U: easy to read out
const LENGTH = 24; // 120 random bits
const LINK_PARAM = 'join';
const utf8 = new TextEncoder();

export const newPlanCode = () => Array.from(crypto.getRandomValues(new Uint8Array(LENGTH)), byte => LETTERS[byte & 31]).join('');
export const showPlanCode = code => code.match(/.{4}/g).join('-');
export const planLink = (code, base = `${window.location.origin}${window.location.pathname}`) => `${base}#/my-planner?${LINK_PARAM}=${code}`;

/** Accepts a code with or without dashes, or a whole link. Returns '' when it is neither. */
export function readPlanCode(value) {
  const typed = String(value || '').trim();
  const code = (/[?&]join=([^&\s]+)/.exec(typed)?.[1] || typed).toUpperCase().replace(/[\s-]+/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return code.length === LENGTH && [...code].every(letter => LETTERS.includes(letter)) ? code : '';
}
export const planLinkInAddress = hash => new URLSearchParams(String(hash || '').split('?')[1] || '').get(LINK_PARAM);

const toText = bytes => { let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte); return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const toBytes = value => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));

export async function openPlanCode(code) {
  if (!globalThis.crypto?.subtle) throw Object.assign(new Error('This browser cannot open shared plans.'), { reason: 'unsupported' });
  const base = await crypto.subtle.importKey('raw', utf8.encode(code), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const from = info => ({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: utf8.encode(info) });
  const address = Array.from(new Uint8Array(await crypto.subtle.deriveBits(from('shared-plan address'), base, 128)), byte => byte.toString(16).padStart(2, '0')).join('');
  return { address, key: await crypto.subtle.deriveKey(from('shared-plan content'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) };
}

export async function lockPlan({ key }, plan) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const locked = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8.encode(JSON.stringify(plan))));
  const all = new Uint8Array(iv.length + locked.length);
  all.set(iv); all.set(locked, iv.length);
  return toText(all);
}
export async function unlockPlan({ key }, data) {
  const all = toBytes(data);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, key, all.subarray(12))));
}

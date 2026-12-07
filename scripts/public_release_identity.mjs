// Build/server-only policy. Do not import from browser code.
const IDENTITY = /reallakshman[\s._\p{Pd}]*19|reallaksh[\s._\p{Pd}]*19|lakshman[\s._\p{Pd}]*81[\s._\p{Pd}]*ai|\bn[\s._\p{Pd}]*w[\s._\p{Pd}]*v[\s._\p{Pd}]*7(?!\d)|\bnw[\s._\p{Pd}]*7(?=$|[\s.:_\/\p{Pd}])/iu;
const MAP_REFERENCE = /(?:\/\/[#@]|\/\*[#@])\s*sourceMappingURL\s*=/i;
const INLINE_TEXT = /\bdata:(?:text\/[a-z0-9.+-]+|application\/(?:javascript|json|xml)|image\/svg\+xml)(?:;[a-z0-9._=-]+)*;base64,([a-z\d+/]+={0,2})/gi;
const SECRETS = [
  /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
  /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
];

function codePoint(raw, radix, original) {
  const n = Number.parseInt(raw, radix);
  return Number.isSafeInteger(n) && n <= 0x10ffff ? String.fromCodePoint(n) : original;
}

function normalizeText(text) {
  let result = text;
  // Bounded decoding covers encoded URL components, JSON/JS literals and
  // HTML attributes without treating arbitrary base64 data as text.
  for (let pass = 0; pass < 3; pass += 1) {
    const next = result
      .replace(/(?:%[0-9a-f]{2})+/gi, part => {
        try { return decodeURIComponent(part); }
        catch { return part.replace(/%([0-9a-f]{2})/gi, (all, hex) => codePoint(hex, 16, all)); }
      })
      .replace(/\\+(?:u\{([0-9a-f]{1,6})\}|u([0-9a-f]{4})|x([0-9a-f]{2}))/gi,
        (all, a, b, c) => codePoint(a || b || c, 16, all))
      .replace(/&#(?:x([0-9a-f]{1,6})|(\d{1,7}));?/gi,
        (all, hex, dec) => codePoint(hex || dec, hex ? 16 : 10, all))
      .normalize('NFKC').replace(/\p{Cf}/gu, '');
    if (next === result) break;
    result = next;
  }
  return result;
}

function textForms(text) {
  const plain = normalizeText(text);
  const forms = plain === text ? [text] : [text, plain];
  for (const match of plain.matchAll(INLINE_TEXT)) {
    forms.push(normalizeText(Buffer.from(match[1], 'base64').toString('utf8')));
  }
  return forms;
}

// Only configured source revisions are blocked; ordinary data content hashes
// and Vite's generated asset fingerprint remain valid public identifiers.
export function configuredSourceRevisions(env = process.env) {
  return [...new Set(['GITHUB_SHA', 'COMMIT_REF', 'VITE_BUILD_SHA']
    .map(key => String(env[key] || '').trim().toLowerCase())
    .filter(value => /^[a-f0-9]{7,64}$/.test(value)))];
}

export function inspectPublicText(text, { revisions = [] } = {}) {
  const forms = textForms(text);
  return {
    identity: forms.some(form => IDENTITY.test(form)),
    mapReference: forms.some(form => MAP_REFERENCE.test(form)),
    credential: forms.some(form => SECRETS.some(pattern => pattern.test(form))),
    sourceRevision: revisions.some(revision => forms.some(form => form.toLowerCase().includes(revision))),
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeValue(value, options) {
  if (Array.isArray(value)) {
    const rows = value.map(item => normalizeValue(item, options));
    return options.sortArrays
      ? rows.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
      : rows;
  }
  if (!isPlainObject(value)) return value;
  return Object.keys(value)
    .filter(key => !options.omitKeys.has(key))
    .sort()
    .reduce((result, key) => ({
      ...result,
      [key]: normalizeValue(value[key], options),
    }), {});
}

export function canonicalizeJson(value, options = {}) {
  return normalizeValue(value, {
    omitKeys: new Set(options.omitKeys || []),
    sortArrays: Boolean(options.sortArrays),
  });
}

export function stableJson(value, options = {}) {
  return JSON.stringify(canonicalizeJson(value, options), null, 2);
}


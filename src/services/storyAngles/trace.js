// One line per decision: the rule, what it found, the settings file and its version.
import settings from './settings/angles.json' with { type: 'json' };

export const trace = (step, rule, detail = '') => ({ step, rule, detail, file: 'angles.json', version: settings.version });
export const describeTrace = (entries = []) => entries.map(({ step, rule, detail, file, version }) => `${step}: ${rule}${detail ? ` (${detail})` : ''} [${file} v${version}]`);

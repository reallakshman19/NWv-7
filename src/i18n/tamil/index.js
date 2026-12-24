import { COMMON } from './common.js';
import { HOME } from './home.js';
import { WEATHER } from './weather.js';
import { UP_AHEAD } from './upAhead.js';
import { PLANNER } from './planner.js';
import { FOLLOWING } from './following.js';
import { HUB } from './hub.js';
import { SETTINGS } from './settings.js';
import { LABELS } from './labels.js';
import { DATE_WORDS } from './dates.js';

export const TAMIL_PARTS = Object.freeze({ COMMON, HOME, WEATHER, UP_AHEAD, PLANNER, FOLLOWING, HUB, SETTINGS });
export const TAMIL = Object.freeze({ phrases: Object.assign({}, ...Object.values(TAMIL_PARTS)), labels: LABELS, dateWords: DATE_WORDS });
/** Words that mean something else on a button: "Clear" is a sky in the forecast and empties a field here. */
export const TAMIL_BUTTONS = Object.freeze({ Clear: 'அழி' });

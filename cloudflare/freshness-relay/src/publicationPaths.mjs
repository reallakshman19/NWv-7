import {SHARED_PUBLICATION_PATHS} from '../../../src/utils/sharedPublication.js';
const allowed = new Set(SHARED_PUBLICATION_PATHS);
export function allowedPublication(path){
  return allowed.has(path)||/^newsdata\/insight_story_first\/(?:manifest(?:\.previous)?|(?:detail|candidates)-[a-f0-9]{64})\.json$/.test(path);
}

import { createTranslator } from './translator.js';
import { watchPage } from './pageTranslator.js';
import { TAMIL, TAMIL_BUTTONS } from './tamil/index.js';

export const translateToTamil = createTranslator(TAMIL);

export function startTamil() {
  return { translate: translateToTamil, stop: watchPage(translateToTamil, { buttons: TAMIL_BUTTONS }) };
}

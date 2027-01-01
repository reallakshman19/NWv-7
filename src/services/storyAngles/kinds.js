// What kind of report it is, beside what it is about: an analysis of a court case is kind "analysis", aspect "legal".
import settings from './settings/angles.json' with { type: 'json' };

const kinds = settings.kinds.map(({ id, title }) => ({ id, title: new RegExp(title, 'i') }));

/** The first kind whose wording the headline has, else plain news. */
export const kindOf = title => kinds.find(kind => kind.title.test(title))?.id || 'news';

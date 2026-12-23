// The same search as the full site's, open to the GitHub Pages site only.
import { serveTopicSearch } from '../../functions/topic-search.mjs';

export const PAGES_ORIGINS = ['https://reallakshman19.github.io'];

export default request => serveTopicSearch(request, { origins: PAGES_ORIGINS });

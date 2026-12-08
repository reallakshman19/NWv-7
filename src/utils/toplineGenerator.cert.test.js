import { describe, expect, it } from 'vitest';
import { generateTopline } from './toplineGenerator.js';

describe('Main topline shows only trends', () => {
  it('does not substitute weather or historical content for no trend', () => {
    expect(generateTopline({
      onThisDay: [{ title: 'Historic copper discovery' }],
      weather: [{ title: 'Warm conditions continue' }],
    })).toBeNull();
  });

  it('stably uses current news headline frequencies, including technology', () => {
    const data = {
      world: [{ title: 'Transit links improve' }],
      india: [{ headline: 'Transit upgrade announced' }],
      technology: [{ title: 'Transit gets software upgrade' }],
    };
    expect(generateTopline(data)).toMatchObject({
      type: 'TRENDING',
      text: 'Trending now: #transit, #upgrade, #links',
    });
  });
});

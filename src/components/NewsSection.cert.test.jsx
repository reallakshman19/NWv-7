// @vitest-environment jsdom
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

const { auditResults } = vi.hoisted(() => ({ auditResults: {} }));

vi.mock('../context/NewsContext', () => ({
  useNews: () => ({ auditResults }),
}));

vi.mock('../utils/storage', () => ({
  addReadArticle: vi.fn(),
  getSettings: () => ({}),
  getViewCount: () => 0,
  isArticleRead: () => false,
}));

vi.mock('../config/rankingPolicy.js', () => ({
  DEFAULT_RANKING_POLICY: { freshness: { halfLifeHours: 10, longFormHalfLifeHours: 36 } },
  getRankingPolicy: () => ({ freshness: { halfLifeHours: 10, longFormHalfLifeHours: 36 } }),
}));

vi.mock('../utils/trendingUtils.js', () => ({
  computeTrending: () => false,
}));

import NewsSection from './NewsSection.jsx';

function renderStory(story, { title = 'Muscat' } = {}) {
  render(
    <NewsSection
      id="local-news"
      title={title}
      icon="📍"
      colorClass="news-section__title--local"
      news={[story]}
      maxDisplay={1}
    />
  );
}

function topStoryRank(overrides = {}) {
  return {
    normalizedScore: 0.72,
    score: 87.5,
    eventType: 'public_safety',
    eventQualified: true,
    slotBand: 'primary',
    admissionReason: 'admitted',
    timestampConfidence: 'high',
    ageHours: 2,
    freshnessScore: 0.83,
    publicInterestScore: 0.96,
    consensusScore: 0.36,
    sourceCount: 2,
    topFeedHits: 2.2,
    topFeedCorroborationHits: 1,
    independentEvidenceCount: 1,
    penalties: 0,
    explanation: 'event=public_safety; qualified=true; reason=admitted',
    ...overrides,
  };
}

describe('NewsSection breaking source coverage', () => {
  const story = { title: 'Breaking update', source: 'BBC', publishedAt: 1725000000000 };

  it('groups the Breaking badge and controls without exposing a separate audit label', () => {
    auditResults.single = { consensus: { count: 1 }, breakingVerified: '❓' };
    renderStory({ ...story, id: 'single', isBreaking: true, sourceCount: 1 });
    expect(screen.getByText(/Breaking$/)).toBeTruthy();
    const row = screen.getByRole('button', { name: 'Sources (0): no link to the report' }).closest('.mnc-evidence-row');
    expect(row.querySelector('.mnc-badge--breaking')).toBeTruthy();
    expect(row.querySelectorAll('button')).toHaveLength(2);
    expect(screen.queryByText('No second source found')).toBeNull();
    expect(screen.queryByText('legacy consensus badge')).toBeNull();
    expect(screen.queryByText('❓')).toBeNull();
  });

  it('separates feed corroboration from independent links inside Sources', async () => {
    auditResults.multiple = { consensus: { count: 2 }, breakingVerified: '✅' };
    renderStory({ ...story, id: 'multiple', isBreaking: true, sourceCount: 2 });
    expect(screen.queryByText(/The news feed counts/)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Sources (0): no link to the report' }));
    expect(screen.getByText(/The news feed counts 2 sources/)).toBeTruthy();
    expect(screen.getByText('No separate source is linked yet.')).toBeTruthy();
    expect(screen.queryByText('No second source found')).toBeNull();
    expect(screen.queryByText('✅')).toBeNull();
  });

  it('does not claim missing corroboration before audit or for ordinary stories', () => {
    auditResults.ordinary = { consensus: { count: 1 } };
    renderStory({ ...story, id: 'ordinary', isBreaking: false, sourceCount: 1 });
    renderStory({ ...story, id: 'pending', isBreaking: true, sourceCount: 1 });
    expect(screen.queryByText('No second source found')).toBeNull();
  });
});

it('opens a source-linked critique for a breaking story without inventing a second source', async () => {
  renderStory({ id: 'review', title: 'Coastal weather alert', source: 'BBC',
    url: 'https://bbc.com/report', publishedAt: 1725000000000, isBreaking: true });
  expect(screen.queryByRole('region', { name: 'Sources' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Sources (1): BBC' }).textContent).toBe('1source');
  expect(screen.getByRole('button', { name: /^Other views/ }).disabled).toBe(true);
  await userEvent.click(screen.getByRole('button', { name: /^Sources \(/ }));
  expect(screen.getByRole('region', { name: 'Sources' })).toBeTruthy();
  expect(screen.getByRole('link', {name: 'Coastal weather alert'}).getAttribute('href')).toBe('https://bbc.com/report');
  expect(screen.getByText('One source is linked so far.')).toBeTruthy();
});

it('shows two independent links even when the old audit reported one', async () => {
  const lead = { id: 'audit-disagrees', title: 'Major earthquake strikes coastal region as buildings collapse',
    source: 'The Hindu', sourceGroup: 'the_hindu', url: 'https://thehindu.com/story',
    publishedAt: 1725000000000, isBreaking: true,
    summary: 'The publisher reported damage to buildings and cited local officials.' };
  const other = { ...lead, id: 'bbc-report', source: 'BBC', sourceGroup: 'bbc',
    url: 'https://bbc.com/report', summary: 'Emergency services told the broadcaster that they were assessing damage.' };
  auditResults[lead.id] = { consensus: { count: 1, badge: 'audit says one' } };
  renderStory({ ...lead, sourceCount: 1, newsEvidenceRows: [other] });
  await userEvent.click(screen.getByRole('button', { name: 'Sources (2): The Hindu, BBC' }));
  expect(screen.getByText('2 separate sources are linked.')).toBeTruthy();
  expect(screen.queryByText('audit says one')).toBeNull();
  expect(screen.queryByText('No second source found')).toBeNull();
  expect(screen.queryByText('One source is linked so far.')).toBeNull();
});

it('lists each source once, and keeps the ranking details closed under it', async () => {
  const lead = { id: 'ranked', title: 'Coastal weather alert', source: 'BBC', url: 'https://bbc.com/ranked',
    publishedAt: 1725000000000, isBreaking: true, _topStoryRank: topStoryRank() };
  renderStory(lead, { id: 'top-stories' });
  await userEvent.click(screen.getByRole('button', { name: 'Sources (1): BBC' }));
  expect(screen.getAllByRole('link', { name: 'Coastal weather alert' })).toHaveLength(1);
  expect(screen.queryByText('Source Link')).toBeNull();
  const ranking = screen.getByText('Why it is ranked here').closest('details');
  expect(ranking.open).toBe(false);
  expect(ranking.querySelectorAll('.nim-row').length).toBeGreaterThan(0);
});

describe('NewsSection area relevance story info', () => {
  it('renders area relevance label, score, evidence, and human-readable reasons', async () => {
    renderStory({
      id: 'muscat-1',
      title: 'Ruwi civic works update near Muttrah',
      source: 'Muscat Daily',
      publishedAt: 1725000000000,
      _areaRelevance: {
        target: 'muscat',
        score: 92,
        label: 'exact-area',
        matchedTerms: ['ruwi', 'muttrah'],
        matchedFields: ['title', 'location'],
        sourceEvidence: ['title: ruwi', 'title: muttrah'],
        reasons: ['exact_area_match', 'city_match'],
        version: 'area-relevance-v1',
      },
    });

    await userEvent.click(screen.getByTitle('Story info'));

    expect(screen.getByText('Area Relevance')).toBeTruthy();
    expect(screen.getByText('exact-area — strong local/area evidence')).toBeTruthy();
    expect(screen.getByText('92')).toBeTruthy();
    expect(screen.getByText('ruwi, muttrah')).toBeTruthy();
    expect(screen.getByText('title, location')).toBeTruthy();
    expect(screen.getByText('title: ruwi, title: muttrah')).toBeTruthy();
    expect(screen.getByText('exact area match, city match')).toBeTruthy();
    expect(screen.getByText('area-relevance-v1')).toBeTruthy();
  });

  it('does not render a false empty area block when _areaRelevance is missing', async () => {
    renderStory({
      id: 'plain-1',
      title: 'General update',
      source: 'BBC',
      publishedAt: 1725000000000,
    });

    await userEvent.click(screen.getByTitle('Story info'));

    expect(screen.getByText('Story')).toBeTruthy();
    expect(screen.getAllByText('General update').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText('Area Relevance')).toBeNull();
  });

  it('handles empty evidence arrays gracefully', async () => {
    renderStory({
      id: 'weak-1',
      title: 'Regional update with no local evidence',
      source: 'Wire',
      publishedAt: 1725000000000,
      _areaRelevance: {
        target: 'chennai',
        score: 0,
        label: 'weak',
        matchedTerms: [],
        matchedFields: [],
        sourceEvidence: [],
        reasons: [],
        version: 'area-relevance-v1',
      },
    });

    await userEvent.click(screen.getByTitle('Story info'));

    expect(screen.getByText('weak — insufficient local evidence')).toBeTruthy();
    expect(screen.getAllByText('None').length).toBeGreaterThanOrEqual(4);
  });
});

describe('NW-RANK-011 Top Stories UI consistency', () => {
  it('renders authoritative _topStoryRank diagnostics for a row without legacy breakdown', async () => {
    renderStory({
      id: 'bbc-ranked',
      title: 'Qualified public safety report',
      source: 'BBC',
      impactScore: 1,
      publishedAt: Date.now() - 2 * 60 * 60 * 1000,
      _topStoryRank: topStoryRank(),
    }, { title: 'Top Stories' });

    await userEvent.click(screen.getByRole('button', { name: /^Sources \(/ }));

    expect(screen.getByText('Top Stories Diagnostics')).toBeTruthy();
    expect(screen.getByText('_topStoryRank')).toBeTruthy();
    expect(screen.getByText('0.72')).toBeTruthy();
    expect(screen.getByText('admitted')).toBeTruthy();
    expect(screen.getByText('Independent Evidence').parentElement?.textContent).toContain('1.00');
    expect(screen.queryByText('Ranking Score')).toBeNull();
  });

  it('uses normalized Top Stories score for stars even when legacy impact score conflicts', () => {
    renderStory({
      id: 'ranked-rating',
      title: 'Ranked story',
      source: 'Reuters',
      impactScore: 25,
      publishedAt: Date.now(),
      _topStoryRank: topStoryRank({ normalizedScore: 0.72 }),
    }, { title: 'Top Stories' });

    const rating = screen.getByLabelText('Top Stories score 0.72 of 1; 4 of 5 stars');
    expect(rating.textContent).toBe('★★★★☆');
  });

  it('shows an integrity warning and only a reference legacy score when _topStoryRank is missing', async () => {
    renderStory({
      id: 'missing-rank',
      title: 'Legacy-only Top Stories row',
      source: 'BBC',
      impactScore: 18,
      publishedAt: Date.now(),
      _scoreBreakdown: {
        freshness: 2,
        severity: 1,
        decisions: ['legacy keyword evidence'],
      },
    }, { title: 'Top Stories' });

    expect(screen.getByLabelText('Top Stories score unavailable; 0 of 5 stars').textContent).toBe('☆☆☆☆☆');

    await userEvent.click(screen.getByRole('button', { name: /^Sources \(/ }));

    expect(screen.getByText('Top Stories Diagnostics')).toBeTruthy();
    expect(screen.getByText('unavailable')).toBeTruthy();
    expect(screen.getByText('authoritative _topStoryRank is missing')).toBeTruthy();
    expect(screen.getByText('Legacy Section Score — reference only')).toBeTruthy();
    expect(screen.getByText('18.00')).toBeTruthy();
  });

  it('retains legacy impact-star behavior outside Top Stories', () => {
    renderStory({
      id: 'ordinary-rating',
      title: 'Ordinary section story',
      source: 'Wire',
      impactScore: 12,
      publishedAt: Date.now(),
      _topStoryRank: topStoryRank({ normalizedScore: 0.9 }),
    });

    const rating = screen.getByLabelText('Impact score 12.00; 4 of 5 stars');
    expect(rating.textContent).toBe('★★★★☆');
  });

  it('shows the new ranking\'s own score outside Top Stories, where its rows have no impact score', () => {
    renderStory({
      id: 'new-ranking-rating',
      title: 'World story placed by the new ranking',
      source: 'Wire',
      publishedAt: Date.now(),
      _topStoryRank: { normalizedScore: 0.72 },
      _newRanking: { score: 72, level: 'major', why: [] },
    });

    expect(screen.getByLabelText('Story score 0.72 of 1; 4 of 5 stars').textContent).toBe('★★★★☆');
  });
});

describe('the critique of a story', () => {
  const lead = { id: 'lead', title: 'US strikes Iran after attack on cargo ship', source: 'BBC', url: 'https://bbc.com/strikes', publishedAt: 1725000000000 };
  const ndtv = { title: 'Oil rises as US launches new strikes on Iran over cargo ship', summary: 'Iran accuses the US of violating their deal and says it will respond.', source: 'NDTV', url: 'https://ndtv.com/strikes', publishedAt: 1725000000000 };
  const plain = { title: 'US strikes Iran after cargo ship attack near Oman', source: 'The Hindu', url: 'https://thehindu.com/strikes', publishedAt: 1725000000000 };
  const join = row => ({ from: lead.url, to: row.url, rule: 'same wording', detail: 'alike 0.70' });
  const show = critique => render(<NewsSection id="top-stories" title="Top Stories" icon="⭐" news={[lead]} maxDisplay={1} critique={critique} />);
  const withReports = (...rows) => story => ({ ...story, newsEvidenceRows: rows, eventLinks: rows.map(join) });
  const open = async () => { await userEvent.click(screen.getByRole('button', { name: 'Critique' })); return screen.getByRole('region', { name: 'Critique' }); };

  it('opens from the card and shows that story, who takes a position, and in which words', async () => {
    show({ state: 'ready', withReports: withReports(ndtv, plain) });
    const popup = await open();
    await screen.findByRole('link', { name: 'NDTV' });
    expect(screen.getByRole('dialog').contains(popup)).toBe(true);
    expect(popup.textContent).toContain(lead.title);
    expect(popup.textContent).toContain('Iran');
    expect(popup.textContent).toContain('Against');
    expect(popup.textContent).toContain(ndtv.summary);
    expect(screen.getByRole('link', { name: 'NDTV' }).getAttribute('href')).toBe(ndtv.url);
    expect(screen.queryByText('📊 Story Intelligence')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when nobody takes a position, and lists the other reports', async () => {
    show({ state: 'ready', withReports: withReports(plain) });
    const popup = await open();
    await screen.findByText('Also reported by');
    expect(popup.textContent).toContain('No one takes a different position');
    expect(screen.getByRole('link', { name: plain.title }).getAttribute('href')).toBe(plain.url);
  });

  it('says so when there is no other report', async () => {
    show({ state: 'ready', withReports: withReports() });
    await open();
    expect(await screen.findByText('We have no other report of this story yet.')).toBeTruthy();
  });

  it('shows views from related stories under their own heading', async () => {
    const view = { speaker: 'Democrats', type: 'Against', excerpt: 'Democrats slam the renewed war on Iran', url: 'https://ndtv.com/democrats', source: 'NDTV', key: 'democrats against related' };
    const related = vi.fn(() => [view]);
    show({ state: 'ready', withReports: withReports(), related });
    await open();
    const own = await screen.findByRole('region', { name: 'Views from related stories' });
    expect(own.textContent).toContain(view.excerpt);
    expect(own.textContent).toContain('may not be about this report');
    expect(related.mock.calls[0][0].id).toBe(lead.id);
    expect(related.mock.calls[0][1]).toEqual([]);
  });

  it('opens while the other reports are still being looked for', async () => {
    show({ state: 'working', withReports: null });
    expect((await open()).textContent).toContain('Looking for other reports');
  });

  it('keeps the old button while the switch is off', () => {
    show(null);
    expect(screen.queryByRole('button', { name: 'Critique' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Other views/ }).disabled).toBe(true);
  });
});

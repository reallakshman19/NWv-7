import { describe, expect, it, vi } from 'vitest';
import { load, __buzzDatasetInternalsForTest } from './buzzDataset.js';
import { load as loadSectionsDataset } from './sectionsDataset.js';
import { loadBuzzRetainedSnapshot } from '../../adapters/buzzRetentionFetcher.js';

vi.mock('./sectionsDataset.js', () => ({ load: vi.fn() }));
vi.mock('../../adapters/buzzRetentionFetcher.js', () => ({
  loadBuzzRetainedSnapshot: vi.fn(),
  loadHubRetainedSnapshot: vi.fn().mockResolvedValue({ ok: false, sections: {}, items: [] }),
}));
vi.mock('../../services/rssAggregator.js', () => ({ fetchSectionNews: vi.fn().mockResolvedValue([]) }));

const { classifyEntertainment, classifyEntertainmentItem, splitTechnologyCards } = __buzzDatasetInternalsForTest;

describe('Buzz dataset technology recovery', () => {
  it('keeps Tech & Startups populated when every technology story is AI-related', () => {
    const result = splitTechnologyCards([
      { id: '1', title: 'OpenAI launches new coding agent' },
      { id: '2', title: 'AI chip startup raises fresh funding' },
    ]);

    expect(result.aiCards).toHaveLength(2);
    expect(result.techCards).toHaveLength(2);
  });

  it('splits non-AI technology stories into Tech while preserving AI cards', () => {
    const result = splitTechnologyCards([
      { id: '1', title: 'Startup launches payments app' },
      { id: '2', title: 'Machine learning model improves search' },
    ]);

    expect(result.techCards.map(item => item.id)).toEqual(['1']);
    expect(result.aiCards.map(item => item.id)).toEqual(['2']);
  });

  it('places entertainment stories in one trusted region and drops unrelated rows', () => {
    expect(classifyEntertainmentItem({
      id: 'explicit',
      title: 'Amitabh Bachchan update',
      region: 'tamil',
    })).toBe('hindi');

    const result = classifyEntertainment([
      { id: 'tamil', title: 'Vijay Tamil cinema update' },
      { id: 'ott', title: 'Netflix releases a new limited series' },
      { id: 'noise', title: 'Siddaramaiah meets Congress high command', source: 'India News' },
    ]);

    expect(result.tamil.map(item => item.id)).toEqual(['tamil']);
    expect(result.ott.map(item => item.id)).toEqual(['ott']);
    expect(Object.values(result).flat().map(item => item.id)).not.toContain('noise');
  });

  it('does not discard retained Hollywood and OTT data if the Sections authority rejects', async () => {
    loadSectionsDataset.mockRejectedValueOnce(new Error('Sections temporarily unavailable'));
    const retained = [{ id: 'h', title: 'A new Hollywood Reporter profile' }, { id: 'o', title: 'Netflix releases a new series' }];
    loadBuzzRetainedSnapshot.mockResolvedValueOnce({
      ok: true, items: retained, sections: { entertainment: retained },
    });
    const result = await load({ forceRefresh: true });
    expect(result.ok).toBe(true);
    expect(result.data.entertainment.hollywood.map(item => item.id)).toEqual(['h']);
    expect(result.data.entertainment.ott.map(item => item.id)).toEqual(['o']);
    expect(loadSectionsDataset).toHaveBeenCalledWith(expect.objectContaining({ sections: expect.arrayContaining(['world', 'technology', 'entertainment']) }));
  });

});

it('retains two distinct articles with a colliding ID before dataset quotas but collapses an exact tracking copy', async () => {
  const first = { id:'collision', title:'Phone manufacturer reveals next handset', url:'https://news.example/article?id=1' };
  const second = { id:'collision', title:'Phone manufacturer reveals next handset', url:'https://news.example/article?id=2' };
  const copy = { ...first,id:'adapter-copy',url:'https://www.news.example/article?id=1&utm_source=feed' };
  loadSectionsDataset.mockResolvedValueOnce({ok:true,data:{sections:{technology:[first,second,copy]}}});
  loadBuzzRetainedSnapshot.mockResolvedValueOnce({ok:true,items:[],sections:{}});
  const result = await load({ forceRefresh:true });
  expect(result.data.techCards.map(row=>row.url)).toEqual([first.url,second.url]);
});

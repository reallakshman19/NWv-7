import { findTrendingTopics } from '../services/trendingTopics.js';

/** News-only Main topline: topics with the reports behind them, or null when nothing is trending. */
export function generateTopline(newsData = {}, options = {}) {
  const topics = findTrendingTopics(newsData, options);
  return topics.length ? { type: 'TRENDING', icon: '🔥', topics } : null;
}

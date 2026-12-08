/** News-only Main topline. Weather is presented with the selected city. */
export function generateTopline(newsData = {}) {
    // Extract words from headlines
    const words = [];
    const stopWords = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'dead', 'kills', 'says', 'india', 'world', 'chennai', 'tamil', 'nadu']);

    // Aggregate all headlines
    const allNews = [
        ...(newsData.world || []),
        ...(newsData.india || []),
        ...(newsData.technology || newsData.tech || [])
    ];

    if (allNews.length === 0) return null;

    allNews.forEach(item => {
        const title = item?.title || item?.headline;
        if (typeof title !== 'string') return;
        const clean = title.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
        clean.forEach(w => {
            if (w.length > 3 && !stopWords.has(w)) words.push(w);
        });
    });

    // Count frequency
    const freq = new Map();
    words.forEach(w => freq.set(w, (freq.get(w) || 0) + 1));

    // Sort
    const sorted = [...freq].sort((a,b) => b[1] - a[1]);
    const top3 = sorted.slice(0, 3).map(x => x[0]);

    if (top3.length === 0) return null;

    return {
        type: 'TRENDING',
        icon: '🔥',
        text: `Trending now: #${top3.join(', #')}`
    };
}

export const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
export const reportNote = report => report.followingFeed === 'civic' ? (report.civicRevision ? 'Civic update' : 'Civic notice')
    : report.followingFeed === 'city-local' ? 'Published city news' : '';

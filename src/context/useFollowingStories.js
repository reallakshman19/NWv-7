import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FOLLOWING_ARCHIVE_KEY, localReports, mergeArchive, readArchive, searchedReports, writeArchive } from '../services/followingArchive.js';
import { arrangeStories, groupTopicStories, previousStories, readyStories } from '../services/followingStories.js';
import { FOLLOWING_BOOK_KEY, markStory, readStoryBook, visitTopics, writeStoryBook } from '../services/followingStoryBook.js';

/** Sorting this many reports is quick; longer lists are split across frames. */
const SORT_NOW = 150;

function sortTopics(topics, archive) {
  const stories = {};
  const waiting = [];
  let allowance = SORT_NOW;
  for (const topic of topics) {
    const reports = archive[topic.id]?.rows || [];
    const ready = reports.length ? readyStories(reports, topic) : [];
    if (ready) { stories[topic.id] = ready; continue; }
    if (reports.length <= allowance) {
      allowance -= reports.length;
      stories[topic.id] = groupTopicStories(reports, topic);
    } else {
      waiting.push({ reports, topic });
      stories[topic.id] = previousStories(topic);
    }
  }
  return { stories, waiting };
}

/**
 * TopicContext's story layer: keeps every report found, arranges them into
 * stories and remembers what the reader did with each one.
 */
export function useFollowingStories({ topics, newsData, retained, now, isRead, store }) {
  const [archive, setArchive] = useState(() => readArchive(store(), topics));
  const [book, setBook] = useState(() => readStoryBook(store()));
  const bookRef = useRef(book);
  const [sorted, setSorted] = useState(0);

  const loaded = useMemo(() => {
    const local = localReports(topics, newsData);
    const saved = Object.fromEntries(topics.map(topic => [topic.id, searchedReports(retained[topic.id]?.articles, 0)]));
    return Object.fromEntries(topics.map(topic => [topic.id, [...(local[topic.id] || []), ...saved[topic.id]]]));
  }, [topics, newsData, retained]);
  const current = useMemo(() => mergeArchive(archive, topics, loaded, now), [archive, topics, loaded, now]);
  // Adopt it straight away; merging the same reports again returns the same object.
  if (current !== archive) setArchive(current);
  useEffect(() => { writeArchive(store(), archive); }, [archive, store]);

  // `sorted` counts finished background sorts, so this reads the new result.
  const { stories, waiting } = useMemo(() => sortTopics(topics, current, sorted), [current, topics, sorted]);

  useEffect(() => {
    if (!waiting.length) return undefined;
    const timer = setTimeout(() => { groupTopicStories(waiting[0].reports, waiting[0].topic); setSorted(value => value + 1); }, 0);
    return () => clearTimeout(timer);
  }, [waiting]);

  const desks = useMemo(() => Object.fromEntries(topics.map(topic => [topic.id,
    stories[topic.id] ? arrangeStories(stories[topic.id], { book: book[topic.id], now, isRead }) : null])), [topics, stories, book, now, isRead]);

  /** Always starts from what is saved, so two tabs do not undo each other. */
  const changeBook = useCallback(change => {
    const saved = readStoryBook(store());
    const next = change(Object.keys(saved).length ? saved : bookRef.current);
    if (next === bookRef.current) return;
    writeStoryBook(store(), next);
    bookRef.current = next;
    setBook(next);
  }, [store]);

  useEffect(() => {
    const onStorage = event => {
      if (event.key === FOLLOWING_BOOK_KEY) { bookRef.current = readStoryBook(store()); setBook(bookRef.current); }
      if (event.key === FOLLOWING_ARCHIVE_KEY) {
        const other = readArchive(store(), topics);
        setArchive(prior => mergeArchive(prior, topics, Object.fromEntries(Object.entries(other).map(([id, entry]) => [id, entry.rows]))));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [store, topics]);

  const addReports = useCallback((id, items, topicList) => setArchive(prior => mergeArchive(prior, topicList, { [id]: searchedReports(items) })), []);
  const visit = useCallback(ids => changeBook(saved => visitTopics(saved, ids, Date.now())), [changeBook]);
  const mark = useCallback((topicId, story, change) => changeBook(saved => markStory(saved, topicId, story, change, Date.now())), [changeBook]);
  return { desks, stories, book, changeBook, addReports, visit, mark };
}

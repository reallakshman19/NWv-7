/** Columns that more than one page uses. */
import { dayText, formatDay } from './format.js';

const EVENTS = Object.freeze({ DIVIDEND: 'Dividend', BONUS: 'Bonus', SPLIT: 'Split', RIGHTS: 'Rights' });
export const eventColumns = withName => [
  { id: 'day', label: 'Ex-date', kind: 'day', get: row => row.day, render: row => formatDay(dayText(row.day)) }, ...(withName ? [{ id: 'symbol', label: 'Share', kind: 'text', get: row => row.symbol }] : []),
  { id: 'type', label: 'What', kind: 'text', get: row => EVENTS[row.type] ?? 'Other' }, { id: 'amount', label: 'Rs a share', kind: 'number', get: row => row.amount }, { id: 'text', label: 'In NSE\'s words', kind: 'text', get: row => row.text },
];

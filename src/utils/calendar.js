import { toLocalDateKey } from './dateKey.js';

const SAVED_OCCURRENCE = Symbol('saved-calendar-occurrence');

export function withSavedCalendarOccurrence(item, storageDate, occurrenceId) {
    if (!item || !storageDate || !occurrenceId) return item;
    return { ...item, [SAVED_OCCURRENCE]: [storageDate, occurrenceId] };
}

function savedCalendarUid(parts) {
    // FNV-1a 128: compact deterministic identifier, not a content signature.
    // Raw saved IDs can embed URLs or labels; never print them in the UID.
    let hash = 0x6c62272e07bb014262b821756295c58dn;
    for (const byte of new TextEncoder().encode(JSON.stringify(parts))) {
        hash = BigInt.asUintN(128, (hash ^ BigInt(byte)) * 0x1000000000000000000013bn);
    }
    return `planner-${hash.toString(16).padStart(32, '0')}@newsnweather.local`;
}

function pad2(value) {
    return String(value).padStart(2, '0');
}

function sanitizeFilename(value) {
    return String(value || 'calendar_event')
        .replace(/[^a-z0-9]/gi, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '')
        .toLowerCase() || 'calendar_event';
}

export function escapeICSText(value) {
    return String(value || '')
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\r\n|\r|\n/g, '\\n');
}

function hashString(value) {
    let hash = 0;
    const text = String(value || '');
    for (let i = 0; i < text.length; i += 1) {
        hash = ((hash << 5) - hash) + text.charCodeAt(i);
        hash |= 0;
    }
    return Math.abs(hash).toString(36);
}

function toDate(value) {
    if (!value) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function toDateKey(value) {
    // Local-calendar key so all-day ICS events land on the user's local day,
    // consistent with planner date keys (UTC extraction shifted IST early-
    // morning timestamps to the previous day).
    return toLocalDateKey(value);
}

function formatDateKeyForICS(dateKey) {
    return String(dateKey || '').replace(/-/g, '');
}

function addDaysToDateKey(dateKey, days) {
    const parsed = toDate(`${dateKey}T00:00:00Z`);
    if (!parsed) return dateKey;
    parsed.setUTCDate(parsed.getUTCDate() + days);
    return parsed.toISOString().slice(0, 10);
}

export function formatUTCDateTimeForICS(value) {
    const parsed = toDate(value);
    if (!parsed) return null;

    return [
        parsed.getUTCFullYear(),
        pad2(parsed.getUTCMonth() + 1),
        pad2(parsed.getUTCDate()),
        'T',
        pad2(parsed.getUTCHours()),
        pad2(parsed.getUTCMinutes()),
        pad2(parsed.getUTCSeconds()),
        'Z'
    ].join('');
}

export function resolveCalendarDate(itemOrTitle, options = {}) {
    if (itemOrTitle && typeof itemOrTitle === 'object') {
        const item = itemOrTitle;
        const savedOccurrence = item[SAVED_OCCURRENCE];
        const dateOnly = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
        const candidates = [savedOccurrence && item.eventStartAt, item.startDate, item.startTime,
            item.eventDate, item.dateTime, item.datetime];
        const timedDate = savedOccurrence
            ? candidates.find(value => !dateOnly(value) && toDate(value))
            : candidates.slice(1).find(Boolean);

        const dateKey =
            toDateKey(item.eventDateKey) ||
            (savedOccurrence && dateOnly(item.eventDate) ? toDateKey(item.eventDate) : null) ||
            toDateKey(item.planDate) ||
            toDateKey(item.date) ||
            toDateKey(item.releaseDate) ||
            toDateKey(item.extractedDate) ||
            (savedOccurrence ? toDateKey(savedOccurrence[0]) : null);

        if (timedDate && toDate(timedDate)) {
            const start = toDate(timedDate);
            const suppliedEnd = toDate((savedOccurrence && item.eventEndAt) || item.endDate || item.endTime);
            const end = suppliedEnd && (!savedOccurrence || suppliedEnd > start)
                ? suppliedEnd : new Date(start.getTime() + 60 * 60 * 1000);

            return {
                allDay: false,
                start,
                end,
                source: 'item-timed-date'
            };
        }

        if (dateKey) {
            return {
                allDay: true,
                dateKey,
                endDateKey: addDaysToDateKey(dateKey, 1),
                source: 'item-date-key'
            };
        }
    }

    const optionDate =
        options.startDate ||
        options.startTime ||
        options.date ||
        options.planDate ||
        options.eventDate;

    if (optionDate && toDate(optionDate)) {
        const start = toDate(optionDate);
        const end =
            toDate(options.endDate || options.endTime) ||
            new Date(start.getTime() + 60 * 60 * 1000);

        return {
            allDay: false,
            start,
            end,
            source: 'options-date'
        };
    }

    const now = new Date();

    return {
        allDay: false,
        start: now,
        end: new Date(now.getTime() + 60 * 60 * 1000),
        source: 'fallback-now'
    };
}

function normalizeCalendarInput(itemOrTitle, descriptionOrOptions = '', options = {}) {
    if (itemOrTitle && typeof itemOrTitle === 'object') {
        const item = itemOrTitle;

        return {
            title: item.title || 'Planner item',
            description: item.description || item.summary || item.title || '',
            location: item.location || item.locationCanonical || '',
            url: item.link || item.url || '',
            category: item.category || item.type || '',
            raw: item,
            date: resolveCalendarDate(item, options)
        };
    }

    const effectiveOptions =
        descriptionOrOptions && typeof descriptionOrOptions === 'object'
            ? descriptionOrOptions
            : options;

    return {
        title: itemOrTitle || 'Calendar event',
        description:
            typeof descriptionOrOptions === 'string'
                ? descriptionOrOptions
                : effectiveOptions.description || itemOrTitle || '',
        location: effectiveOptions.location || '',
        url: effectiveOptions.url || '',
        category: effectiveOptions.category || '',
        raw: null,
        date: resolveCalendarDate(itemOrTitle, effectiveOptions)
    };
}

// Timed entries: one hour before. All-day entries: 6 pm on the evening before,
// counted back from midnight at the start of the day.
export const REMINDER_TEXT = 'reminds you 1 hour before, or at 6 pm the evening before for all-day items';
function reminderLines({ title, date }) {
    if (date.source === 'fallback-now') return [];
    const hours = date.allDay ? 6 : 1;
    const start = date.allDay ? new Date(`${date.dateKey}T00:00:00`) : date.start;
    // A reminder in the past would ring at once in some calendar apps.
    if (!(start.getTime() - hours * 60 * 60 * 1000 > Date.now())) return [];
    return ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeICSText(title)}`, `TRIGGER:-PT${hours}H`, 'END:VALARM'];
}

export function buildCalendarEvent(itemOrTitle, descriptionOrOptions = '', options = {}) {
    const event = normalizeCalendarInput(itemOrTitle, descriptionOrOptions, options);
    const uidSeed = [
        event.title,
        event.description,
        event.location,
        event.url,
        event.date.allDay ? event.date.dateKey : event.date.start?.toISOString()
    ].join('|');

    const savedOccurrence = event.raw?.[SAVED_OCCURRENCE];
    const uid = savedOccurrence ? savedCalendarUid(savedOccurrence) : `${hashString(uidSeed)}@newsnweather.local`;
    const stamp = formatUTCDateTimeForICS(new Date()) || '19700101T000000Z';

    const lines = [
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${stamp}`,
        `SUMMARY:${escapeICSText(event.title)}`,
        `DESCRIPTION:${escapeICSText(event.description)}`
    ];

    if (event.location) {
        lines.push(`LOCATION:${escapeICSText(event.location)}`);
    }

    if (event.url) {
        lines.push(`URL:${escapeICSText(event.url)}`);
    }

    if (event.category) {
        lines.push(`CATEGORIES:${escapeICSText(event.category)}`);
    }

    if (event.date.allDay) {
        lines.push(`DTSTART;VALUE=DATE:${formatDateKeyForICS(event.date.dateKey)}`);
        lines.push(`DTEND;VALUE=DATE:${formatDateKeyForICS(event.date.endDateKey)}`);
    } else {
        lines.push(`DTSTART:${formatUTCDateTimeForICS(event.date.start)}`);
        lines.push(`DTEND:${formatUTCDateTimeForICS(event.date.end)}`);
    }

    lines.push(...reminderLines(event));
    lines.push('END:VEVENT');

    return lines.join('\n');
}

export function buildCalendarFile(events, options = {}) {
    const eventList = Array.isArray(events) ? events : [events];
    const body = eventList.map(event => buildCalendarEvent(event)).join('\n');

    return [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//NewsnWeather//Planner Calendar Export//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        `X-WR-CALNAME:${escapeICSText(options.calendarName || 'NewsnWeather Planner')}`,
        body,
        'END:VCALENDAR'
    ].join('\n');
}

function downloadICS(filename, content) {
    const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = url;
    a.download = filename;
    a.click();

    URL.revokeObjectURL(url);
}

export const downloadCalendarEvent = (itemOrTitle, descriptionOrOptions = '', options = {}) => {
    const event = normalizeCalendarInput(itemOrTitle, descriptionOrOptions, options);
    const content = buildCalendarFile([itemOrTitle && typeof itemOrTitle === 'object' ? itemOrTitle : {
        title: event.title,
        description: event.description,
        location: event.location,
        url: event.url,
        category: event.category,
        ...(event.date.allDay
            ? { eventDateKey: event.date.dateKey }
            : { eventDate: event.date.start?.toISOString(), endDate: event.date.end?.toISOString() })
    }], {
        calendarName: event.title
    });

    downloadICS(`${sanitizeFilename(event.title)}.ics`, content);
};

export const downloadCalendarEvents = (items, filename = 'newsnweather_planner_selection.ics') => {
    const eventItems = Array.isArray(items) ? items : [];
    if (eventItems.length === 0) return false;

    const content = buildCalendarFile(eventItems, {
        calendarName: 'NewsnWeather Planner Selection'
    });

    const rawFilename = String(filename || 'newsnweather_planner_selection.ics');
    const hasIcsExtension = rawFilename.toLowerCase().endsWith('.ics');
    const baseName = hasIcsExtension ? rawFilename.slice(0, -4) : rawFilename;
    const safeFilename = `${sanitizeFilename(baseName)}.ics`;

    downloadICS(safeFilename, content);
    return true;
};

import { AcquisitionError, fetchEcbFixings } from './ecb.js';
import { DAY_MS, ecbWindow } from './ecb-calendar.js';

const FIXING_LIMIT = 90;
const HEALTH_RETENTION_MS = 30 * DAY_MS;

function pruneHealth(db, now) {
  return db.prepare('DELETE FROM ecb_source_health WHERE started_at_ms <= ?')
    .bind(now - HEALTH_RETENTION_MS);
}

async function logFailure(db, id, startedAt, checkedAt, outcome, observationDate) {
  await db.batch([
    db.prepare(`
      UPDATE ecb_source_health
      SET elapsed_ms = ?, outcome = ?, observation_date = ?
      WHERE attempt_id = ? AND outcome = 'pending'
    `).bind(checkedAt - startedAt, outcome, observationDate, id),
    pruneHealth(db, checkedAt),
  ]);
}

async function admitFixings(db, id, startedAt, checkedAt, fixings) {
  const latestDate = fixings.at(-1).date;
  // Prefer the newest fixing. For the same fixing, the newer acquisition attempt wins.
  const [pointer] = await db.batch([
    db.prepare(`
      UPDATE ecb_archive_state
      SET latest_date = ?2, checked_at_ms = MAX(COALESCE(checked_at_ms, 0), ?3),
        admitted_attempt_id = ?1
      WHERE singleton = 1 AND (
        latest_date IS NULL OR latest_date < ?2 OR (latest_date = ?2 AND admitted_attempt_id < ?1)
      )
    `).bind(id, latestDate, checkedAt),
    db.prepare(`
      INSERT INTO ecb_fixing (observation_date, usd_per_eur, inr_per_eur, admitted_attempt_id)
      SELECT json_extract(value, '$.date'), json_extract(value, '$.usdPerEur'),
        json_extract(value, '$.inrPerEur'), ?1
      FROM json_each(?2)
      WHERE EXISTS (SELECT 1 FROM ecb_archive_state WHERE admitted_attempt_id = ?1)
      ON CONFLICT (observation_date) DO UPDATE SET
        usd_per_eur = excluded.usd_per_eur, inr_per_eur = excluded.inr_per_eur,
        admitted_attempt_id = excluded.admitted_attempt_id
      WHERE ecb_fixing.admitted_attempt_id < excluded.admitted_attempt_id
    `).bind(id, JSON.stringify(fixings.slice(-FIXING_LIMIT))),
    db.prepare(`
      DELETE FROM ecb_fixing WHERE observation_date IN (
        SELECT observation_date FROM ecb_fixing ORDER BY observation_date DESC LIMIT -1 OFFSET ?
      )
    `).bind(FIXING_LIMIT),
    db.prepare(`
      UPDATE ecb_source_health
      SET elapsed_ms = ?2, observation_date = ?3,
        outcome = CASE
          WHEN EXISTS (SELECT 1 FROM ecb_archive_state WHERE admitted_attempt_id = ?1) THEN 'admitted'
          ELSE 'superseded'
        END
      WHERE attempt_id = ?1 AND outcome = 'pending'
    `).bind(id, checkedAt - startedAt, latestDate),
    pruneHealth(db, checkedAt),
  ]);
  return { outcome: pointer.meta.changes === 1 ? 'admitted' : 'superseded', observationDate: latestDate };
}

export async function updateArchive(db, { clock = Date.now, fetchImpl, timeoutMs } = {}) {
  const startedAt = clock();
  const id = await db.prepare(`
    INSERT INTO ecb_source_health (started_at_ms, outcome) VALUES (?, 'pending') RETURNING attempt_id
  `).bind(startedAt).first('attempt_id');
  if (!Number.isSafeInteger(id) || id < 1) throw new Error('Unable to allocate an ECB acquisition attempt');

  let fixings;
  try {
    fixings = await fetchEcbFixings(startedAt, { fetchImpl, timeoutMs });
  } catch (error) {
    const failure = error instanceof AcquisitionError ? error : new AcquisitionError('upstream');
    await logFailure(db, id, startedAt, Math.max(startedAt, clock()), failure.outcome, failure.observationDate);
    return { outcome: failure.outcome, observationDate: failure.observationDate };
  }

  const checkedAt = Math.max(startedAt, clock());
  const observationDate = fixings.at(-1).date;
  if (observationDate < ecbWindow(checkedAt).expectedDate) {
    await logFailure(db, id, startedAt, checkedAt, 'late', observationDate);
    return { outcome: 'late', observationDate };
  }
  try {
    return await admitFixings(db, id, startedAt, checkedAt, fixings);
  } catch (error) {
    try {
      await logFailure(db, id, startedAt, checkedAt, 'storage', observationDate);
    } catch {
      console.error({ event: 'ecb_health_write_failed' });
    }
    throw new Error('Unable to publish the ECB archive', { cause: error });
  }
}

export async function getArchive(db, days, now = Date.now()) {
  const endDate = new Date(now).toISOString().slice(0, 10);
  // A single SQLite read observes the pointer and fixes from the same committed archive.
  const { results } = await db.prepare(`
    SELECT observation_date AS date, usd_per_eur AS usdPerEur,
      inr_per_eur AS inrPerEur, checked_at_ms AS checkedAt
    FROM ecb_archive_state, ecb_fixing
    WHERE singleton = 1
      AND observation_date BETWEEN date(?, ?) AND ?
      AND observation_date <= latest_date
    ORDER BY observation_date
  `).bind(endDate, `-${days} days`, endDate).all();

  if (results.length === 0) return null;
  return {
    schemaVersion: 1,
    instrument: 'FX:USD/INR',
    referenceProvider: 'ecb',
    checkedAt: results[0].checkedAt,
    observations: results.map(({ date, usdPerEur, inrPerEur }) => ({ date, usdPerEur, inrPerEur })),
  };
}

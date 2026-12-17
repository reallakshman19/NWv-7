import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const [, , snapshotPath, reviewPath, previewBase, standardBase] = process.argv;
const snapshotBytes = await readFile(snapshotPath);
const snapshot = JSON.parse(snapshotBytes);
const packet = JSON.parse(await readFile(reviewPath));
assert.equal(createHash('sha256').update(snapshotBytes).digest('hex'), packet.sourceSha256);
const [hacker, origami] = [
  packet.sessions.find(x => x.title.startsWith('HackerX')),
  packet.sessions.find(x => x.title.startsWith('The Midnight Circle')),
];
assert.ok(hacker && origami);
const controlTitles = snapshot.items.filter(row => ['240e15d4b911bcffd9af7d64', '5bd2c6f574a91dd140a334e5',
  '5f37583314c7992302c54adf', '8454f625349198022ef76175'].includes(row.id)).map(r => r.title);
assert.equal(controlTitles.length, 4);
const manualPlan = JSON.stringify({ '2026-12-17': [{ id: 'personal-entry', title: 'Saved unrelated task',
  eventDateKey: '2026-12-17', source: 'manual' }] });
const browser = await chromium.launch({
  executablePath: process.env.UPAHEAD_CHROME_PATH || undefined,
});
const baseRoute = '/#/up-ahead';
const previewRoute = '/?upAheadSessions=preview#/up-ahead';
const groupIds = new Set(packet.sessions.flatMap(x => x.sources.map(s => s.id)));

async function newPage({ width, base, routePath, mutatePacket, shortlist }) {
  const context = await browser.newContext({
    viewport: { width, height: 900 }, timezoneId: 'Asia/Muscat', serviceWorkers: 'block',
  });
  const page = await context.newPage();
  let fullLoads = 0, reviewLoads = 0;
  await context.route(/\/data\/up_ahead\.json(?:\?|$)/, route => {
    fullLoads++;
    const opts = { contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } };
    // Use a subset of the exact production rows as a separate journey to reveal
    // both cards when they land inside the ordinary Suggested result cap.
    if (shortlist) return route.fulfill({ ...opts, json: {
      ...snapshot, items: snapshot.items.filter(row => groupIds.has(row.id)), pendingItems: [],
    } });
    return route.fulfill({ ...opts, body: snapshotBytes });
  });
  await context.route(/\/data\/(?:civic\/|retail_offers)/, route => route.fulfill({ status: 503,
    headers: { 'access-control-allow-origin': '*' } }));
  await context.route(/\/api\/(?:settings|blacklist|user_plan)(?:[/?]|$)/, route => route.fulfill({ status: 404 }));
  await context.route('**/__review/upahead-event-sessions.json', route => {
    reviewLoads++;
    const review = mutatePacket ? mutatePacket(structuredClone(packet)) : packet;
    return route.fulfill({ json: review });
  });
  await page.addInitScript(plan => {
    if (!sessionStorage.getItem('ua-preview-planner-seeded')) {
      localStorage.setItem('upAhead_planner', plan);
      sessionStorage.setItem('ua-preview-planner-seeded', 'yes');
    }
  }, manualPlan);
  await page.clock.setFixedTime(new Date(snapshot.fetchedAt));
  await page.goto(new URL(routePath, base).href, { waitUntil: 'domcontentloaded' });
  return { context, page, counts: () => ({ fullLoads, reviewLoads }) };
}

const visibleCard = (page, title) => page.locator('.ua-tab-view .modern-card').filter({
  has: page.getByRole('heading', { name: title, exact: typeof title === 'string' }),
});
const select = (page, tab) => page.getByTitle(tab, { exact: true }).click();
async function assertGroup(page, expected) {
  const card = visibleCard(page, expected.title);
  await card.waitFor();
  assert.equal(await card.count(), 1);
  const panel = card.getByRole('region', { name: 'Verified session options' });
  await panel.waitFor();
  assert.equal(await card.getByRole('button', { name: /^\+ Plan$/ }).count(), 0);
  const opts = panel.getByRole('list', { name: 'Registration and listing links' });
  assert.equal(await opts.getByRole('link').count(), expected.registrationOptions.length);
  for (const option of expected.registrationOptions) {
    const link = opts.getByRole('link', { name: option.label + ' ↗', exact: true });
    assert.equal(await link.getAttribute('href'), new URL(option.url).href);
    assert.equal(await link.getAttribute('target'), '_blank');
    assert.ok((await link.getAttribute('rel')).includes('noopener'));
  }
  const details = panel.getByText(`Review ${expected.sources.length} original listings`, { exact: true });
  await details.click();
  for (const source of expected.sources) {
    assert.equal(await panel.getByRole('link', { name: source.observedScope.title + ' ↗', exact: true })
      .getAttribute('href'), source.listing);
  }
  const times = await panel.locator('time').evaluateAll(times => times.map(node => node.dateTime));
  assert.deepEqual(times, expected.endAt
    ? [new Date(expected.startAt).toISOString(), new Date(expected.endAt).toISOString()]
    : [new Date(expected.startAt).toISOString()]);
  assert.match(await panel.innerText(), / IST/);
  // Stated sizes are against the actual card rather than one global viewport.
  assert.equal(await opts.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
  await details.click();
  return card;
}

async function assertPlanner(page) {
  assert.equal(await page.evaluate(() => localStorage.getItem('upAhead_planner')), manualPlan);
}

try {
  for (const width of [1440, 390]) {
    const result = await newPage({ width, base: previewBase, routePath: previewRoute });
    const { page, context } = result;
    await select(page, 'Events');
    const hackerCard = await assertGroup(page, hacker);
    assert.match(await hackerCard.innerText(), /18:00–21:00 IST/);
    const origamiCard = await assertGroup(page, origami);
    assert.match(await origamiCard.innerText(), /20:30 IST/);
    assert.equal(await visibleCard(page, /HackerX/i).count(), 1);
    assert.equal(await visibleCard(page, /Cigarettes After Sex/i).count(), 1);
    for (const title of controlTitles) assert.equal(await visibleCard(page, title).count(), 1);
    assert.ok(result.counts().fullLoads > 0 && result.counts().reviewLoads > 0);
    if (process.env.UPAHEAD_REVIEW_SCREENSHOTS) {
      await mkdir(process.env.UPAHEAD_REVIEW_SCREENSHOTS, { recursive: true });
      await hackerCard.screenshot({ path: resolve(process.env.UPAHEAD_REVIEW_SCREENSHOTS, `hackerx-${width}.png`) });
      await origamiCard.screenshot({ path: resolve(process.env.UPAHEAD_REVIEW_SCREENSHOTS, `origami-${width}.png`) });
    }
    await select(page, 'Suggested');
    await assertGroup(page, origami);
    const naturallyVisibleHacker = await visibleCard(page, /HackerX/i).count();
    await assertPlanner(page);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await select(page, 'Events');
    await visibleCard(page, hacker.title).waitFor();
    await assertPlanner(page);
    await context.close();

    const short = await newPage({ width, base: previewBase, routePath: previewRoute, shortlist: true });
    await select(short.page, 'Suggested');
    await assertGroup(short.page, hacker);
    await assertGroup(short.page, origami);
    await assertPlanner(short.page);
    await short.context.close();
    console.log(JSON.stringify({ width, fullEvents: { origami: 1, hacker: 1, distinctWorkshops: 4 },
      fullSuggested: { origami: 1, hacker: naturallyVisibleHacker },
      shortlistSuggested: { origami: 1, hacker: 1 }, bookingLinks: 5, plannerBytesUnchanged: true }));
  }
  for (const [base, routePath, mutatePacket, expectedReviewLoads] of [
    [previewBase, baseRoute, undefined, 0],
    [standardBase, previewRoute, undefined, 0],
    [previewBase, previewRoute, p => ({ ...p, fetchedAt: p.fetchedAt - 1 }), 1],
    [previewBase, previewRoute, p => {
      for (const session of p.sessions) session.registrationOptions[0].url = 'javascript:void(0)';
      return p;
    }, 1],
  ]) {
    const result = await newPage({ width: 900, base, routePath, mutatePacket });
    await select(result.page, 'Events');
    await visibleCard(result.page, 'HackerX Chennai (AI)').waitFor();
    if (expectedReviewLoads) await result.page.locator('[data-session-review-loaded="true"]').waitFor();
    assert.equal(await visibleCard(result.page, /Cigarettes After Sex/i).count(), 3);
    assert.equal(await visibleCard(result.page, /HackerX/i).count(), 4);
    assert.equal(await result.page.getByRole('region', { name: 'Verified session options' }).count(), 0);
    assert.equal(result.counts().reviewLoads, expectedReviewLoads);
    if (!expectedReviewLoads) assert.equal(await result.page.locator('[data-session-review-loaded]').count(), 0);
    await assertPlanner(result.page);
    await result.context.close();
  }
  console.log('Default build, missing opt-in, stale proof, and unsafe option controls passed.');
} finally {
  await browser.close();
}

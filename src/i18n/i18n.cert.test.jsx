// @vitest-environment jsdom
/** The app in Tamil: the dictionary is sound, headlines stay as written, and React keeps control of the page. */
import { readFileSync } from 'node:fs';
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLanguage, prepareLanguage, say } from './language.js';
import { watchPage } from './pageTranslator.js';
import { TAMIL, TAMIL_PARTS } from './tamil/index.js';
import { LABELS } from './tamil/labels.js';
import { translateToTamil as t } from './tamilPage.js';
import { createTranslator } from './translator.js';

const settle = () => act(async () => { await Promise.resolve(); });

describe('the Tamil dictionary', () => {
  const entries = [...Object.values(TAMIL_PARTS), LABELS].flatMap(part => Object.entries(part));
  it('has every text once and keeps what stands for a number, a date or a name', () => {
    const seen = new Set();
    for (const [key, value] of entries) {
      expect(seen.has(key), `twice: ${key}`).toBe(false); seen.add(key);
      const names = new Set(key.match(/\{\w+\}/g));
      for (const name of value.match(/\{\w+\}/g) || []) expect(names.has(name), `${key} => ${value}`).toBe(true);
      expect(value.trim(), key).toBe(value); expect(value.length, key).toBeGreaterThan(0);
    }
    expect(entries.length).toBeGreaterThan(1100);
  });
  it('leaves the "On This Day" heading alone, because its switch looks for these words', () => { expect(t('On This Day')).toBe('On This Day'); });
  it('covers the menu', async () => {
    const { APP_NAV_ITEMS } = await import('../config/navigation.js');
    for (const { label, description } of APP_NAV_ITEMS) for (const text of [label, description].filter(Boolean)) expect(t(text), text).toMatch(/[\u0B80-\u0BFF]/);
  });
  it('changes no published headline', () => {
    const texts = new Set();
    const read = value => { if (Array.isArray(value)) value.forEach(read); else if (value && typeof value === 'object') { for (const key of ['title', 'headline', 'summary']) if (typeof value[key] === 'string') texts.add(value[key]); Object.values(value).forEach(read); } };
    for (const file of ['sections_latest', 'hub_retained_latest']) read(JSON.parse(readFileSync(`public/newsdata/${file}.json`, 'utf8')));
    expect(texts.size).toBeGreaterThan(100);
    // One headline in thousands may be a phrase of the app too; a rule that is too loose changes many.
    expect([...texts].filter(text => t(text) !== text).length).toBeLessThan(3);
  });
});

describe('finding a translation', () => {
  it.each([
    ['Planner', 'திட்டம்'], ['  Planner ', '  திட்டம் '], ['+ Add item', '+ புதியது சேர்'], ['← Following', '← பின்தொடர்பவை'],
    ['Thu, 24 Dec', 'வியா, 24 டிச'], ['24 Dec 2026, 5:30 PM', '24 டிச 2026, 5:30 PM'], ['Plan for Thursday, December 24', 'வியாழன், டிசம்பர் 24: திட்டம்'],
    ['5h ago', '5 மணி முன்'], ['Round-ups', 'தொகுப்புகள்'], ['Postponed, no new date', 'தள்ளிவைப்பு, புதிய தேதி இல்லை'], ['1 day ago', '1 நாள் முன்'], ['81 ideas for today', 'இன்று: 81 யோசனைகள்'],
    ['Partly Cloudy · Feels 30°', 'ஓரளவு மேகமூட்டம் · உணர்வது 30°'], ['Chennai, Muscat', 'சென்னை, மஸ்கட்'], ['Tamil (11)', 'தமிழ் (11)'],
    ['HyperMax Oman: Update unavailable', 'HyperMax Oman: தகவல் கிடைக்கவில்லை'], ['Muscat: Some sources not confirmed', 'மஸ்கட்: சில மூலங்கள் உறுதியாகவில்லை'],
    ['Rotticious, Chennai. 2:00 PM. Runs until Sun 17 Jan. Tickets from ₹699. Confirm availability with the organiser; end time not provided.', 'Rotticious, Chennai. 2:00 PM. ஞாயி 17 ஜன வரை நடக்கும். டிக்கெட் ₹699 முதல். ஏற்பாட்டாளரிடம் உறுதிசெய்யவும்; முடியும் நேரம் தரப்படவில்லை.']
  ])('%s', (english, tamil) => expect(t(english)).toBe(tamil));
  it.each(['Pause in fighting raises hopes', 'Plan for peace talks collapses', 'Updated WTC 2025-27 points table', 'India beat Australia on 24 Dec', 'Tussle at the UN takes a new turn, say experts | Analysis', 'Water supply unavailable in seven Chennai areas today', 'Moved to intensive care', 'Three ministers added to the cabinet, two removed.', 'Tennis: Vaidehee, Sahaja advance', 'Science Snapshots: December 20, 2026', 'Lionel Messi', 'OpenAI'])('leaves "%s" as it is', text => expect(t(text)).toBe(text));
  it('uses loose labels only for screen readers', () => { expect(t('Pause Cricket')).toBe('Pause Cricket'); expect(t.label('Pause Cricket')).toBe('இடைநிறுத்து: கிரிக்கெட்'); });
});

describe('on the page', () => {
  const small = createTranslator({ phrases: { Save: 'சேமி', Remove: 'நீக்கு', '{n} item[s]': '{n} பதிவுகள்', 'Hello {a}': 'வணக்கம் {a}', Insight: 'அலசல்', compact: 'சிறியது', Clear: 'தெளிவு' }, dateWords: {} });
  let stop; let address = '#/';
  const watch = () => { stop = watchPage(small, { address: () => address, buttons: { Clear: 'அழி' } }); };
  afterEach(() => { stop?.(); stop = null; address = '#/'; cleanup(); });

  it('follows what React writes, in split texts too, and gives the English back', async () => {
    const App = ({ n, who }) => <main title="Save"><p data-testid="n">{n} item{n === 1 ? '' : 's'}</p><p data-testid="w">Hello {who}</p>{n > 2 && <b>Remove</b>}<button>Clear</button><i>Clear</i></main>;
    const view = render(<App n={2} who="Asha" />); watch();
    const text = id => view.getByTestId(id).textContent;
    expect([text('n'), text('w'), view.container.querySelector('main').title]).toEqual(['2 பதிவுகள்', 'வணக்கம் Asha', 'சேமி']);
    expect([view.container.querySelector('button').textContent, view.container.querySelector('i').textContent]).toEqual(['அழி', 'தெளிவு']);
    for (const n of [3, 1, 12]) { view.rerender(<App n={n} who="Ravi" />); await settle(); expect([text('n'), text('w')]).toEqual([`${n} பதிவுகள்`, 'வணக்கம் Ravi']); }
    expect(view.container.querySelector('b').textContent).toBe('நீக்கு');
    stop(); stop = null;
    expect([text('n'), text('w'), view.container.querySelector('main').title, view.container.querySelector('b').textContent]).toEqual(['12 items', 'Hello Ravi', 'Save', 'Remove']);
    view.rerender(<App n={5} who="Meena" />); expect([text('n'), text('w')]).toEqual(['5 items', 'Hello Meena']);
  });
  it('keeps the value of an option that has none of its own', () => {
    const view = render(<select defaultValue="compact"><option>compact</option></select>); watch();
    const option = view.container.querySelector('option');
    expect([option.text, option.value, view.container.querySelector('select').value]).toEqual(['சிறியது', 'compact', 'compact']);
  });
  it('leaves out what is marked, typed or code', () => {
    const view = render(<div><p translate="no">Save</p><textarea defaultValue="Save" placeholder="Save" /><code>Save</code></div>); watch();
    expect([view.container.querySelector('p').textContent, view.container.querySelector('textarea').value, view.container.querySelector('textarea').placeholder, view.container.querySelector('code').textContent]).toEqual(['Save', 'Save', 'சேமி', 'Save']);
  });
  it('translates only the menu and header on pages that come later', async () => {
    address = '#/insight'; const App = ({ on }) => on && <div><header className="header">Insight</header><main>Save</main><nav className="bottom-nav"><a>Insight</a></nav></div>;
    const view = render(<App on={false} />); watch(); view.rerender(<App on />); await settle();
    expect(['header', 'main', 'nav'].map(name => view.container.querySelector(name).textContent)).toEqual(['அலசல்', 'Save', 'அலசல்']);
  });
});

describe('choosing the language', () => {
  beforeEach(() => { document.body.innerHTML = '<p>Planner</p>'; });
  afterEach(async () => { await applyLanguage('en'); document.body.innerHTML = ''; });
  const load = () => import('./tamilPage.js');
  it('loads nothing for English and switches both ways', async () => {
    const loader = vi.fn(load);
    await applyLanguage('en', loader); await applyLanguage(undefined, loader); await applyLanguage('fr', loader);
    expect([loader.mock.calls.length, document.documentElement.lang, say('Planner')]).toEqual([0, 'en', 'Planner']);
    await applyLanguage('ta', loader);
    expect([document.body.textContent, document.documentElement.lang, say('Stop following "Cricket"?')]).toEqual(['திட்டம்', 'ta', '"கிரிக்கெட்" - பின்தொடர்வதை நிறுத்தவா?']);
    await applyLanguage('en', loader); expect([document.body.textContent, document.documentElement.lang]).toEqual(['Planner', 'en']);
  });
  it('stays in English when Tamil cannot be loaded, or the reader changes back meanwhile', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await applyLanguage('ta', () => Promise.reject(new Error('offline')))).toBe('en'); warn.mockRestore();
    let ready; const slow = applyLanguage('ta', () => new Promise(done => { ready = done; })); await applyLanguage('en'); ready(await load());
    expect([await slow, document.body.textContent]).toEqual(['en', 'Planner']);
  });
  it('does not hold the app up on a slow connection', async () => {
    const from = Date.now(); await prepareLanguage('ta', { wait: 20, load: () => new Promise(() => {}) }); expect(Date.now() - from).toBeLessThan(1000);
  });
});

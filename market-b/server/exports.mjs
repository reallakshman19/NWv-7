/** Tables written to files every day, and your own set-up as one file for another PC. */
import fs from 'node:fs';
import path from 'node:path';
import { toCsv, toJson } from '../../src/market-b/exportRows.js';
import { inWords } from '../../src/market-b/rules.js';
import { FIELDS } from './calc/fields.mjs';
import { dayText, istDate } from './clock.mjs';

export const USUAL_EXPORTS = Object.freeze({ at: '18:50', kind: 'csv', tables: [] });
const SETUP = 'market-b-setup-v1', LIST_COLUMNS = ['PRICE', 'CHANGE', 'OPEN', 'HIGH', 'LOW', 'PREV', 'VOLUME'];
const refuse = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const column = (label, get) => ({ label, get }), day = (label, get) => column(label, row => { const value = get(row); return value ? dayText(value) : null; });
const fileName = text => text.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'table';

export function createExports({ store, clock, scans, portfolio, folder }) {
  const settings = () => { const kept = store.doc('settings', 'exports') ?? {}; return { at: /^([01]\d|2[0-3]):[0-5]\d$/.test(kept.at) ? kept.at : USUAL_EXPORTS.at, kind: kept.kind === 'json' ? 'json' : 'csv', tables: Array.isArray(kept.tables) ? kept.tables.map(String) : [] }; };
  const fromScan = ({ columns, labels = {}, ...scan }) => {
    const names = columns.map(rule => labels[rule] || FIELDS.get(rule)?.label || inWords(rule));
    return { rows: scans.run({ ...scan, columns }).rows, columns: [column('Symbol', row => row.symbol), column('Name', row => row.name), ...names.map((name, index) => column(name, row => row.values[index]))] };
  };
  const TABLES = {
    holdings: ['Holdings', () => ({ rows: portfolio.overview().holdings, columns: [column('Holding', row => row.symbol), column('Name', row => row.name), column('Group', row => row.mix), column('Accounts', row => row.accounts.join(', ')), column('Quantity', row => row.qty), column('Paid each', row => row.average), column('Paid', row => row.paid), column('Price', row => row.price), column('Value', row => row.value), column('Gain', row => row.gain), column('Yearly return, %', row => (row.xirr === null ? null : row.xirr * 100)), column('Dividends', row => row.dividends)] })],
    trades: ['Trades', () => ({ rows: portfolio.trades(), columns: [day('Date', row => row.day), column('What', row => row.kind), column('Holding', row => row.symbol), column('Key', row => row.key), column('Quantity', row => row.qty), column('Price', row => row.price), column('Charges', row => row.charges), column('Account', row => row.account), column('Note', row => row.note)] })],
    gains: ['Gains from sales', () => ({ rows: portfolio.tax().sold, columns: [day('Sold', row => row.sold), column('Holding', row => row.symbol), day('Bought', row => row.bought), column('Quantity', row => row.qty), column('Cost', row => row.cost), column('Received', row => row.net), column('Gain', row => row.gain), column('Term', row => (row.long ? 'Long' : 'Short')), column('Rate, %', row => row.rate), column('Account', row => row.account)] })],
    navs: ['Fund NAVs, every live scheme', () => ({ rows: store.all('SELECT code,name,house,category,nav,day FROM schemes ORDER BY name'), columns: [column('Code', row => row.code), column('Fund', row => row.name), column('House', row => row.house), column('Kind', row => row.category), column('NAV', row => row.nav), day('NAV date', row => row.day)] })],
    flows: ['FII and DII', () => ({ rows: store.all('SELECT kind,day,buy,sell FROM flows ORDER BY day DESC,kind'), columns: [day('Day', row => row.day), column('Who', row => row.kind.split('|')[0].toUpperCase()), column('Where', row => row.kind.split('|').slice(1).join(' ')), column('Bought, Rs crore', row => row.buy), column('Sold, Rs crore', row => row.sell), column('Net, Rs crore', row => row.buy - row.sell)] })],
    'index-value': ['Index P/E, P/B and yield', () => ({ rows: store.all('SELECT * FROM index_value WHERE day=(SELECT MAX(day) FROM index_value) ORDER BY name'), columns: [column('Index', row => row.name), day('Day', row => row.day), column('Close', row => row.close), column('P/E', row => row.pe), column('P/B', row => row.pb), column('Yield, %', row => row.dy)] })],
    alerts: ['Alert history', () => ({ rows: store.all('SELECT t,title,detail FROM alert_log ORDER BY t DESC'), columns: [column('Day', row => istDate(row.t)), column('Time, IST', row => new Date(row.t + 19_800_000).toISOString().slice(11, 19)), column('Alert', row => row.title), column('Detail', row => row.detail)] })],
  };
  const choices = () => [...Object.entries(TABLES).map(([id, [label]]) => ({ id, label, group: 'Records' })), ...store.docs('list').map(list => ({ id: 'list:' + list.id, label: list.name, group: 'Your lists' })), ...scans.list().map(scan => ({ id: 'scan:' + scan.id, label: scan.name, group: scan.screen ? 'Screens' : 'Scans' }))];
  function make(id) {
    const own = choices().find(item => item.id === id); if (!own) refuse('That table no longer exists', 404);
    const table = Object.hasOwn(TABLES, id) ? TABLES[id][1]() : id.startsWith('list:') ? fromScan({ rule: 'PRICE > 0', universe: id, columns: LIST_COLUMNS }) : fromScan(scans.list().find(scan => 'scan:' + scan.id === id));
    return { name: fileName(own.label), ...table };
  }
  return {
    settings, choices, make, folder,
    /** Writes each table to its own file in a folder named after the day. A half-written file never takes a good one's place. */
    write(ids = settings().tables, kind = settings().kind) {
      if (!ids.length) refuse('Choose at least one table');
      const place = path.join(folder, clock.today()), used = new Set(), failed = []; let rows = 0, files = 0;
      fs.mkdirSync(place, { recursive: true });
      for (const id of ids) {
        try {
          const table = make(id); let name = table.name; for (let copy = 2; used.has(name); copy += 1) name = `${table.name}-${copy}`; used.add(name);
          const file = path.join(place, `${name}.${kind}`), draft = file + '.part';
          try { fs.writeFileSync(draft, kind === 'json' ? toJson(table.columns, table.rows) : toCsv(table.columns, table.rows)); fs.renameSync(draft, file); } catch (error) { fs.rmSync(draft, { force: true }); throw error; }
          rows += table.rows.length; files += 1;
        } catch (error) { failed.push(error.message); }
      }
      if (failed.length) throw new Error(`${files} of ${ids.length} files written. ${failed[0]}`);
      return `${files} ${files === 1 ? 'file' : 'files'}, ${rows.toLocaleString('en-IN')} rows`;
    },
    days: () => (fs.existsSync(folder) ? fs.readdirSync(folder).filter(name => /^\d{4}-\d{2}-\d{2}$/.test(name)).sort().reverse().slice(0, 30).map(name => { const files = fs.readdirSync(path.join(folder, name)).filter(file => /\.(csv|json)$/.test(file)); return { day: name, files: files.length, bytes: files.reduce((sum, file) => sum + fs.statSync(path.join(folder, name, file)).size, 0) }; }) : []),

    /** Layouts, lists, columns, scans, alerts, goals, notes and settings. Never the token, trades or prices. */
    setup(kinds, alerts) {
      return { format: SETUP, made: new Date(clock.now()).toISOString(), docs: [...kinds].flatMap(kind => store.docs(kind).map(({ id, savedAt: _, ...value }) => ({ kind, id, value }))), alerts: alerts.map(({ id, was: _, count: __, fired: ___, savedAt: ____, ...value }) => ({ id, value })) };
    },
    readSetup(text) {
      let file = null; try { file = JSON.parse(text); } catch { /* answered below */ }
      if (file?.format !== SETUP || !Array.isArray(file.docs) || !Array.isArray(file.alerts ?? [])) refuse('This is not a set-up file from Market(Desktop)');
      return { docs: file.docs, alerts: file.alerts ?? [] };
    },
  };
}

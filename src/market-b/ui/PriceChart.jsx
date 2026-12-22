import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CandlestickSeries, createChart, CrosshairMode, HistogramSeries, LineSeries, LineStyle, PriceScaleMode } from 'lightweight-charts';
import { barsOf, DAYS_FOR, SIZES, STUDIES, studiesOf, withPrice } from '../chartData.js';
import { hear, safeId, useData, useDoc, useQuote } from '../client.js';
import { useMarketB } from '../context.js';
import { formatCount, formatPrice, priceDigits } from '../format.js';
import { baseOptions, chartTheme } from './chartTheme.js';
import { Problem, Quiet } from './Parts.jsx';
import { Search } from './Search.jsx';

const NO_LINES = { prices: [] }, USUAL = ['vwap', 'levels'];
const pathOf = (key, size) => (key ? `/bars?key=${encodeURIComponent(key)}${DAYS_FOR[size] ? `&size=${size}&days=${DAYS_FOR[size]}` : ''}` : null);

/** Candles, volume and studies. `settings` = { size, studies, compare }, kept by whoever shows the chart. */
export function PriceChart({ symbol, settings, onSettings, tall }) {
  const { theme, session } = useMarketB();
  const size = settings.size ?? '5', studies = settings.studies ?? USUAL, compare = settings.compare ?? null;
  const box = useRef(null), parts = useRef(null), last = useRef(null);
  const moving = session?.phase !== 'closed';
  const { data, error } = useData(pathOf(symbol, size), { every: DAYS_FOR[size] && moving ? 60_000 : 300_000 });
  const other = useData(pathOf(compare?.key, size), { every: 300_000 });
  const levels = useData(symbol && studies.includes('levels') ? '/levels?key=' + encodeURIComponent(symbol) : null, { every: 300_000 });
  const quote = useQuote(symbol);
  const [lines, saveLines] = useDoc('view', symbol ? 'lines-' + safeId(symbol) : null, NO_LINES);
  const [drawing, setDrawing] = useState(false);
  const [reading, setReading] = useState(null);
  const [choosing, setChoosing] = useState(null);

  const bars = useMemo(() => (data?.key === symbol ? barsOf(data.rows, size) : []), [data, symbol, size]);
  const flat = bars.length > 0 && data.rows[0].o === undefined;
  const counted = !flat && bars.some(bar => bar.volume > 0);
  const drawn = useMemo(() => studiesOf(bars, studies, size), [bars, studies, size]);
  const digits = priceDigits(symbol, bars.at(-1)?.close);

  // The chart itself. It is made again only when something changes what it is made of.
  const shape = JSON.stringify([symbol, size, flat, counted, Boolean(compare), drawn.map(line => line.id)]);
  useEffect(() => {
    const element = box.current;
    if (!element || !bars.length) return undefined;
    const look = chartTheme(element), intraday = !/^[DWM]$/.test(size), base = baseOptions(look, { intraday });
    const chart = createChart(element, {
      ...base, crosshair: { mode: CrosshairMode.Normal }, timeScale: { ...base.timeScale, rightOffset: 4 },
      rightPriceScale: { ...base.rightPriceScale, mode: compare ? PriceScaleMode.Percentage : PriceScaleMode.Normal },
    });
    const priceFormat = { type: 'price', precision: digits, minMove: 10 ** -digits };
    const main = flat || compare ? chart.addSeries(LineSeries, { color: look.series(1), lineWidth: 2, priceFormat }) : chart.addSeries(CandlestickSeries, { upColor: look.up, downColor: look.down, wickUpColor: look.up, wickDownColor: look.down, borderVisible: false, priceFormat });
    const volume = !counted ? null : chart.addSeries(HistogramSeries, { color: look.volume, priceFormat: { type: 'custom', formatter: formatCount, minMove: 1 }, lastValueVisible: false, priceLineVisible: false }, 1);
    const second = compare ? chart.addSeries(LineSeries, { color: look.series(2), lineWidth: 2, priceLineVisible: false }) : null;
    const panes = new Map();
    const studySeries = drawn.map(line => {
      if (line.pane && !panes.has(line.pane)) panes.set(line.pane, chart.panes().length);
      return [line.id, chart.addSeries(LineSeries, { color: look.series(line.colour), lineWidth: line.dashed ? 1 : 2, lineStyle: line.dashed ? LineStyle.Dashed : LineStyle.Solid, priceLineVisible: false, lastValueVisible: Boolean(line.pane), crosshairMarkerVisible: false }, line.pane ? panes.get(line.pane) : 0)];
    });
    chart.panes().forEach((pane, index) => pane.setStretchFactor(index === 0 ? 5 : 1));
    parts.current = { chart, main, volume, second, studySeries: new Map(studySeries), priceLines: [], fitted: false };
    chart.subscribeCrosshairMove(event => {
      const point = event.time === undefined ? null : event.seriesData.get(main);
      setReading(point ? { ...point, volume: volume ? event.seriesData.get(volume)?.value : null } : null);
    });
    return () => { parts.current = null; chart.remove(); };
    // `shape` stands for everything that needs a new chart. New prices only refill it.
  }, [shape, theme, bars.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const own = parts.current;
    if (!own || !bars.length) return;
    own.main.setData(flat || compare ? bars.map(bar => ({ time: bar.time, value: bar.close })) : bars);
    own.volume?.setData(bars.map(bar => ({ time: bar.time, value: bar.volume })));
    for (const line of drawn) own.studySeries.get(line.id)?.setData(line.points);
    if (own.second && other.data) own.second.setData(barsOf(other.data.rows, size).filter(bar => bar.time >= bars[0].time).map(bar => ({ time: bar.time, value: bar.close })));
    last.current = bars.at(-1);
    if (!own.fitted) { own.fitted = true; const shown = { 1: 200, 3: 160, 5: 160, 15: 150, 60: 150, D: 180, W: 160, M: 160 }[size]; own.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, bars.length - shown), to: bars.length + 3 }); }
  }, [bars, drawn, other.data, shape, theme, flat, compare, size]);

  useEffect(() => {
    const own = parts.current, next = withPrice(last.current, quote, size);
    if (!own || !next || !bars.length) return;
    last.current = next;
    own.main.update(flat || compare ? { time: next.time, value: next.close } : next);
  }, [quote, size, flat, compare, bars, shape, theme]);

  // Your own lines, and the levels of the day.
  useEffect(() => {
    const own = parts.current, element = box.current;
    if (!own || !element || !bars.length) return;
    for (const line of own.priceLines) own.main.removePriceLine(line);
    const { text: soft, link: mine } = chartTheme(element), day = levels.data?.key === symbol ? levels.data : null;
    const add = (price, title, color, lineStyle) => (price > 0 ? [own.main.createPriceLine({ price, title, color, lineStyle, lineWidth: 1, axisLabelVisible: Boolean(title) })] : []);
    const showDay = day && studies.includes('levels') && !compare && !/^[WM]$/.test(size);
    own.priceLines = [
      ...lines.prices.flatMap(price => add(price, '', mine, LineStyle.Solid)),
      ...(showDay ? [...add(quote?.prev ?? day.previous?.close, 'Prev', soft, LineStyle.Dotted), ...(size === 'D' ? [] : [...add(day.range?.h, '15m high', soft, LineStyle.Dashed), ...add(day.range?.l, '15m low', soft, LineStyle.Dashed), ...add(day.pivots?.p, 'Pivot', soft, LineStyle.SparseDotted)])] : []),
    ];
  }, [lines, levels.data, quote?.prev, studies, compare, size, symbol, bars.length > 0, shape, theme]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const own = parts.current;
    if (!own || !drawing) return undefined;
    const click = event => {
      const price = event.point && own.main.coordinateToPrice(event.point.y);
      if (price > 0) saveLines({ prices: [...lines.prices, Number(price.toFixed(digits))].slice(-20) });
      setDrawing(false);
    };
    own.chart.subscribeClick(click);
    return () => { if (parts.current === own) own.chart.unsubscribeClick(click); };
  }, [drawing, lines, saveLines, digits, shape, theme]);
  useEffect(() => hear('restored', () => { last.current = null; }), []);

  const set = patch => onSettings({ size, studies, compare, ...patch });
  const shown = reading ?? last.current ?? bars.at(-1); // eslint-disable-line react-hooks/refs
  return <div className="mb-chart" data-tall={tall || undefined}>
    <div className="mb-tools">
      <div className="ms-choice" role="group" aria-label="Bar length">{SIZES.map(([id, text]) => <button key={id} type="button" aria-pressed={id === size} title={{ D: 'Days', W: 'Weeks', M: 'Months' }[id]} onClick={() => set({ size: id })}>{text}</button>)}</div>
      <button type="button" aria-expanded={choosing === 'studies'} onClick={() => setChoosing(choosing === 'studies' ? null : 'studies')}>Indicators</button>
      <button type="button" aria-pressed={drawing} onClick={() => setDrawing(!drawing)}>{drawing ? 'Click a price' : 'Draw'}</button>
      <button type="button" aria-expanded={choosing === 'compare'} onClick={() => (compare ? set({ compare: null }) : setChoosing(choosing === 'compare' ? null : 'compare'))}>{compare ? `Without ${compare.symbol}` : 'Compare'}</button>
      {lines.prices.length > 0 && <button type="button" onClick={() => saveLines(NO_LINES)}>Remove my lines</button>}
    </div>
    {choosing === 'studies' && <fieldset className="mb-pick"><legend>Shown on the chart</legend>{Object.entries(STUDIES).map(([id, text]) => <label key={id}><input type="checkbox" checked={studies.includes(id)} onChange={event => set({ studies: event.target.checked ? [...studies, id] : studies.filter(item => item !== id) })} />{text}</label>)}</fieldset>}
    {choosing === 'compare' && <Search autoFocus label="Compare with" placeholder="Compare with" onPick={item => { set({ compare: { key: item.key, symbol: item.symbol } }); setChoosing(null); }} />}
    <p className="mb-reading">
      {shown && !flat && !compare && <><span>O {formatPrice(shown.open, symbol)}</span><span>H {formatPrice(shown.high, symbol)}</span><span>L {formatPrice(shown.low, symbol)}</span><span>C {formatPrice(shown.close, symbol)}</span>{shown.volume > 0 && <span>Vol {formatCount(shown.volume)}</span>}</>}
      {shown && (flat || compare) && <span>{formatPrice(shown.value ?? shown.close, symbol)}</span>}
      {compare && <><span><i data-colour="1" />{data?.about?.symbol}</span><span><i data-colour="2" />{compare.symbol}</span></>}
      {drawn.filter(line => line.id !== 'lower').map(line => <span key={line.id}><i data-colour={line.colour} />{line.id === 'upper' ? 'Bands' : line.name}</span>)}
    </p>
    <div className="mb-canvas" ref={box} data-drawing={drawing || undefined}>
      {!bars.length && (error ? <Problem error={error} /> : <Quiet>{data ? (DAYS_FOR[size] ? 'No minute prices for this one. Try D for days.' : 'No price history for this one.') : 'Getting prices'}</Quiet>)}
    </div>
  </div>;
}

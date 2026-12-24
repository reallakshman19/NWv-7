import React, { useEffect, useRef, useState } from 'react';
import { createChart, LineSeries } from 'lightweight-charts';
import { useMarketB } from '../context.js';
import { formatNumber } from '../format.js';
import { baseOptions, chartTheme } from './chartTheme.js';

const DASHES = [0, 2, 1];
/** A plain line chart. lines: [{ id, name, colour, dash, points: [{ time, value }] }]. The fifth line on repeats the colours with a dash. */
export function TimeLine({ lines, digits = 2, intraday, label, baseline, tall }) {
  const { theme } = useMarketB();
  const box = useRef(null);
  const [reading, setReading] = useState(null);
  useEffect(() => {
    const look = chartTheme(box.current), chart = createChart(box.current, baseOptions(look, { intraday, upright: false }));
    const drawn = lines.map((line, index) => {
      const series = chart.addSeries(LineSeries, { color: look.series(line.colour ?? index + 1), lineWidth: 2, lineStyle: DASHES[line.dash ?? 0], priceLineVisible: false, priceFormat: digits ? { type: 'price', precision: digits, minMove: 10 ** -digits } : { type: 'custom', minMove: 1, formatter: value => formatNumber(value, 0) }, lastValueVisible: lines.length <= 6 });
      series.setData(line.points);
      return [line, series];
    });
    if (baseline !== undefined && drawn[0]) drawn[0][1].createPriceLine({ price: baseline, color: look.text, lineWidth: 1, lineStyle: 1, axisLabelVisible: false, title: '' });
    chart.timeScale().fitContent();
    chart.subscribeCrosshairMove(event => setReading(event.time === undefined ? null : drawn.map(([line, series]) => [line.name, event.seriesData.get(series)?.value])));
    return () => chart.remove();
  }, [lines, digits, intraday, theme, baseline]);
  const shown = reading ?? lines.map(line => [line.name, line.points.at(-1)?.value]);
  return <figure className="mb-line" data-tall={tall || undefined}>
    <figcaption>{shown.map(([name, value], index) => <span key={name}>{lines.length > 1 && <i data-colour={lines[index]?.colour ?? index + 1} data-dash={lines[index]?.dash || undefined} />}{name} <strong>{formatNumber(value, digits)}</strong></span>)}</figcaption>
    <div ref={box} role="img" aria-label={label} />
  </figure>;
}

import React from 'react';

export function MarketTrendChart({ points, label, seriesLabel, formatValue, unit, tableLabel, children }) {
  const first = points[0], last = points.at(-1);
  const min = Math.min(...points.map(point => point.value));
  const max = Math.max(...points.map(point => point.value));
  const padding = Math.max((max - min) * .12, .005);
  const start = Date.parse(first.date), end = Date.parse(last.date);
  const xy = point => [
    12 + 576 * (Date.parse(point.date) - start) / (end - start),
    140 - 120 * (point.value - min + padding) / (max - min + 2 * padding)
  ];
  return <figure className="mt-chart">
    <div className="mt-chart-range"><span>Low {formatValue(min)}</span><span>High {formatValue(max)}</span></div>
    <svg viewBox="0 0 600 160" width="600" height="160" role="img"
      aria-label={`${label}: ${points.length} ${seriesLabel}, ${first.date} to ${last.date}. Low ${min}, high ${max}.`}>
      {[20, 60, 100, 140].map(y => <line key={y} x1="12" x2="588" y1={y} y2={y} className="mt-grid-line" />)}
      <polyline points={points.map(xy).map(point => point.join(',')).join(' ')} className="mt-chart-line" />
      {points.map(point => {
        const [x, y] = xy(point);
        return <circle key={point.date} cx={x} cy={y} r="2.8" className="mt-chart-dot" />;
      })}
    </svg>
    <div className="mt-chart-range"><time dateTime={first.date}>{first.date}</time><time dateTime={last.date}>{last.date}</time></div>
    <figcaption>{children}</figcaption>
    <details className="mt-chart-table"><summary>{tableLabel}</summary><table><thead><tr><th scope="col">Date</th><th scope="col">{unit}</th></tr></thead>
      <tbody>{points.map(point => <tr key={point.date}><td>{point.date}</td><td>{point.exact ?? point.value}</td></tr>)}</tbody>
    </table></details>
  </figure>;
}

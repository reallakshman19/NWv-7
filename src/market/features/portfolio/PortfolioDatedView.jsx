import {positionKeyLabel} from './listingIdentity.js';
import React, { useMemo, useState } from 'react';
import { replayPortfolioAsOf } from './portfolioValuation.js';

const format = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export function PortfolioDatedView({ portfolio, today }) {
  const [open, setOpen] = useState(false);
  const [chosenDay, setChosenDay] = useState(null);
  const date = chosenDay ?? today;
  const snapshot = useMemo(() => open
    ? replayPortfolioAsOf(portfolio.transactions, portfolio.manualPriceMarks, date, today) : null,
  [open, portfolio.transactions, portfolio.manualPriceMarks, date, today]);
  const positions = snapshot?.status === 'INVALID_LEDGER' ? [] : snapshot?.positions.filter(position => position.currentQty > 0) || [];
  const fmt = value => Number.isFinite(value) ? format.format(value) : 'Unavailable';
  return (
    <details className="portfolio-summary-card portfolio-dated-view" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>Holdings on a date</summary>
      <p>Replays saved trades through that day. Values need manual price marks from that exact date. Older or newer prices are not substituted.</p>
      <label>Valuation date <input type="date" value={date} max={today} onChange={event => setChosenDay(event.target.value)} /></label>
      {!snapshot ? <p role="status">Choose a valid date no later than today.</p> : (
        <>
          <p role="status"><time dateTime={date}>{date}</time> · {snapshot.status === 'INVALID_LEDGER' ? 'Ledger invalid'
            : positions.length === 0 ? 'No open holdings on this date'
              : `${positions.filter(position => position.hasValuation).length} of ${positions.length} holdings priced`}</p>
          {positions.length > 0 && (
            <>
              <p><strong>Total on this date:</strong> {fmt(snapshot.totalCurrentValue)}{snapshot.totalCurrentValue === null && ' (requires a valid ledger and every open holding priced)'}</p>
              <div className="portfolio-table-container" role="region" aria-label="Scrollable dated holdings">
                <table className="portfolio-table" aria-label="Dated holdings">
                  <thead><tr><th scope="col">Holding</th><th scope="col">Quantity</th><th scope="col">Value on this date</th></tr></thead>
                  <tbody>{positions.map(position => (
                    <tr key={position.positionKey}>
                      <th scope="row">{positionKeyLabel(position.positionKey)}</th>
                      <td>{position.currentQty.toLocaleString('en-IN', { maximumFractionDigits: 8 })}</td>
                      <td>{position.hasValuation ? fmt(position.currentValue) : 'No usable mark'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </details>
  );
}

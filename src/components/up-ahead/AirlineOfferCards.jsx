import React, { useState } from 'react';
import { airlineOfferPlannerItem, offerDay } from '../../services/airlines.js';
import PlanButton from '../planner/PlanButton.jsx';
import PlannableCard, { PlanMenuButton } from '../planner/PlannableCard.jsx';
import './RetailOffersPanel.css';

/** Offers read on the airlines' own pages. Each says when it was checked and when booking ends. */
export default function AirlineOfferCards({ items = [], onAddToPlan }) {
  const [saveError, setSaveError] = useState(null);
  if (!items.length) return null;
  return <section className="ua-retail-panel" aria-label="Airline offers">
    <div className="ua-retail-heading"><h3>Airline offers</h3></div>
    <p className="ua-retail-note">Read on each airline’s own page on the day shown. Fares and seats change, so check before you book.</p>
    {saveError && <p role="alert">{saveError}</p>}
    <div className="ua-retail-grid">{items.map(row => {
      const planItem = airlineOfferPlannerItem(row);
      return <PlannableCard key={row.id} item={planItem} onAddToPlan={onAddToPlan} footer={false}><article className="modern-card ua-retail-card ua-airline-card">
        <div className="ua-retail-meta"><strong>{row.airline.name}</strong><span>Airline</span></div>
        <h3>{row.title}</h3>
        <div className="ua-retail-prices"><span>{row.benefit}</span></div>
        <p className="ua-flyer-description">{row.terms}</p>
        <p className="ua-retail-validity">{row.bookBy ? <>Book by <time dateTime={row.bookBy}>{offerDay(row.bookBy)}</time></> : 'No end date given'}</p>
        <small>Checked <time dateTime={row.checkedOn}>{offerDay(row.checkedOn)}</time></small>
        <div className="ua-retail-actions"><a href={row.url} target="_blank" rel="noopener noreferrer">View offer ↗</a>
          {onAddToPlan && <PlanButton item={planItem} onAddToPlan={onAddToPlan} label="+ Plan today" anyDay onError={setSaveError}
            guard={() => row.endsAt <= Date.now() ? 'This offer has ended.' : null} />}
          {onAddToPlan && <PlanMenuButton item={planItem} />}
        </div>
      </article></PlannableCard>;
    })}</div>
  </section>;
}

import React from 'react';
import {
  ALL_RATES_TODAY_FX_CREDIT_URL, ALL_RATES_TODAY_FX_SOURCE_ID, CBO_OMR_PEG_SOURCE_URL, ECB_FX_SOURCE_ID
} from '../../registry/sourceRegistry.js';
import { formatFxReferenceSource } from './macroStore.js';

export function FxReferenceCredit({ rate, history = false }) {
  const basis = rate.base === 'EUR' ? 'ECB reference' : 'ECB-derived cross';
  const pegCredit = rate.pegDerived && (
    <> · <a href={CBO_OMR_PEG_SOURCE_URL} target="_blank" rel="noopener noreferrer">Central Bank of Oman peg</a></>
  );
  if (rate.deliverySource === ALL_RATES_TODAY_FX_SOURCE_ID) {
    return <>{basis} via <a href={ALL_RATES_TODAY_FX_CREDIT_URL} target="_blank" rel="noopener noreferrer">AllRatesToday</a>{pegCredit}</>;
  }
  if (history) {
    return rate.deliverySource === ECB_FX_SOURCE_ID
      ? 'ECB daily references · INR/EUR divided by USD/EUR'
      : 'ECB daily references via Frankfurter';
  }
  return <>{formatFxReferenceSource(rate)}{pegCredit}</>;
}

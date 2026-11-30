import React from 'react';
import {
  ALL_RATES_TODAY_FX_CREDIT_URL, ALL_RATES_TODAY_FX_SOURCE_ID, ECB_ARCHIVE_SOURCE_ID
} from './ecbFxDeliveries.js';
import { ECB_FX_SOURCE_ID } from './ecbFxReference.js';
import { formatFxReferenceSource } from './macroStore.js';

const ECB_REFERENCE_URL = 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html';

export function FxReferenceCredit({ rate, history = false }) {
  if (rate.deliverySource === ALL_RATES_TODAY_FX_SOURCE_ID) {
    return <>ECB-derived cross via <a href={ALL_RATES_TODAY_FX_CREDIT_URL} target="_blank" rel="noopener noreferrer">AllRatesToday</a></>;
  }
  if (rate.deliverySource === ECB_ARCHIVE_SOURCE_ID) {
    return <>Retained <a href={ECB_REFERENCE_URL} target="_blank" rel="noopener noreferrer">ECB reference</a> · INR/EUR divided by USD/EUR</>;
  }
  if (history) {
    return rate.deliverySource === ECB_FX_SOURCE_ID
      ? 'ECB daily references · INR/EUR divided by USD/EUR'
      : 'ECB daily references via Frankfurter';
  }
  return formatFxReferenceSource(rate);
}

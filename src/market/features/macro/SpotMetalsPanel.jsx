import React, { useEffect, useState } from 'react';
import { FiRefreshCw } from 'react-icons/fi';
import { CADENCE_TYPES } from '../../services/fallbackChain.js';
import {
  buildPlenitudeEmbedUrl,
  TRADINGVIEW_COMMODITIES_SOURCE_ID,
} from '../../registry/sourceRegistry.js';
import {
  SUPPORTED_METALS,
  convertUsdPerOzToInr,
  useCommoditiesStore,
} from './commoditiesClient.js';
import { useMacroStore } from './macroStore.js';
import { canConvertFxRate } from './fxFreshness.js';
import { useLiveFeedsPreference } from '../../services/liveFeedsPreference.js';
import { ObservationCadenceBadge } from '../../components/ObservationCadenceBadge.jsx';
import { MultiTierDeck } from '../../components/MultiTierDeck.jsx';

const usdFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
const inrFormat = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const istFormat = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
});

const WIDGET_SCRIPT_URL = 'https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js';
const GOLDPRICE_WIDGET_URL = 'https://goldprice.dev/embed/xau?currency=USD&unit=oz&karat=24&theme=auto&locale=en';

/**
 * Native NewsnWeather Bullion & Commodities Telemetry Panel.
 * Tier 1: Gold API (XAU & XAG live USD spot + live USD/INR Indian unit conversion)
 * Tier 2: Plenitude Commodities (INR Gold, Silver, Brent Crude, Natural Gas, Copper)
 * Tier 3: TradingView OANDA/Brent + GoldPrice.dev
 * Tier 4: Retained 72h local spot cache (LAST_TRADED) + Official IBJA/GoldBroker links
 */
export function SpotMetalsPanel({ compact = false, autoLoad = true }) {
  const { state: metalsState, actions: metalsActions } = useCommoditiesStore();
  const { state: macroState } = useMacroStore();
  const { liveFeedsEnabled, setLiveFeedsEnabled } = useLiveFeedsPreference();
  const [showFallbacks, setShowFallbacks] = useState(false);

  useEffect(() => {
    if (!autoLoad || !liveFeedsEnabled) return undefined;
    const lifecycle = new AbortController();
    const refresh = () => {
      if (!document.hidden) void metalsActions.fetchAllMetals({ signal: lifecycle.signal, force: true }).catch(() => {});
    };
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      lifecycle.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [autoLoad, liveFeedsEnabled, metalsActions]);

  const usdInrObs = macroState.ratesByPair['USD/INR']?.value || null;
  const usdInrRate = canConvertFxRate(usdInrObs) ? usdInrObs.rate : null;

  const tiers = [
    {
      id: 'gold-api-native',
      label: 'Gold API Live',
      shortLabel: 'Gold API',
      publisher: 'Gold API (Live Spot)',
      cadence: SUPPORTED_METALS.some((m) => metalsState.quotes[m.symbol]?.cadence === CADENCE_TYPES.LIVE)
        ? CADENCE_TYPES.LIVE
        : SUPPORTED_METALS.some((m) => metalsState.quotes[m.symbol]?.value)
          ? CADENCE_TYPES.LAST_TRADED
          : CADENCE_TYPES.UNAVAILABLE,
      kind: 'custom',
      render: () => (
        <div className="nw-metals-grid">
          {SUPPORTED_METALS.map((metal) => {
            const entry = metalsState.quotes[metal.symbol];
            const quote = entry?.value || null;
            const cadence = entry?.cadence || CADENCE_TYPES.UNAVAILABLE;
            const inrConverted = quote && usdInrRate
              ? convertUsdPerOzToInr(metal.symbol, quote.price, usdInrRate)
              : null;

            return (
              <div className="nw-metal-card" key={metal.symbol}>
                <div className="nw-metal-card__top">
                  <strong>{metal.name} ({metal.symbol})</strong>
                  <ObservationCadenceBadge
                    cadence={cadence}
                    compact
                    sourceLabel="Gold API"
                  />
                </div>
                <div className="nw-metal-card__price">
                  {inrConverted
                    ? `${inrFormat.format(inrConverted)} / ${metal.indianUnit}`
                    : quote
                      ? `${usdFormat.format(quote.price)} / oz`
                      : entry?.status === 'loading' ? 'Checking…' : 'Unavailable'}
                </div>
                <div className="nw-metal-card__sub">
                  {quote ? (
                    <>
                      <span>{usdFormat.format(quote.price)}/oz</span>
                      {inrConverted && <span> · Est. via USD/INR {usdInrRate.toFixed(2)}</span>}
                      <div>
                        <time dateTime={quote.collectedAt}>
                          {istFormat.format(quote.collectedMs)} IST
                        </time>
                      </div>
                    </>
                  ) : (
                    <span>
                      {entry?.error ||
                        (!liveFeedsEnabled
                          ? 'Live bullion polling paused (Live Feeds: Off). Click Refresh bullion or enable Live Feeds.'
                          : 'Check live quote or switch to Source 1.')}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ),
    },
    {
      id: 'plenitude-commodities',
      sourceId: 'plenitude-nse-indices',
      label: 'Plenitude Commodities',
      shortLabel: 'Plenitude INR',
      publisher: 'Plenitude Connect',
      cadence: CADENCE_TYPES.LIVE,
      kind: 'plenitude',
      frameHeight: 390,
      instrument: {
        type: 'COMMODITY',
        instrumentId: 'COMMODITY:XAU/USD',
        currency: 'USD',
        displayName: 'Commodities Basket',
      },
      disclaimer: 'INR-converted Gold, Silver, Crude Oil, Natural Gas, Copper',
      buildUrl: (look) => buildPlenitudeEmbedUrl('commodities', {
        list: ['gold', 'silver', 'crude-oil', 'natural-gas', 'copper'],
      }, look),
    },
    {
      id: 'tradingview-commodities',
      sourceId: TRADINGVIEW_COMMODITIES_SOURCE_ID,
      label: 'TradingView OANDA/Brent',
      shortLabel: 'TradingView',
      publisher: 'TradingView',
      cadence: CADENCE_TYPES.LIVE,
      kind: 'tradingview',
      frameHeight: 260,
      instrument: {
        type: 'COMMODITY',
        instrumentId: 'COMMODITY:XAU/USD',
        currency: 'USD',
        displayName: 'Gold, Silver & Brent Crude',
      },
      scriptUrl: WIDGET_SCRIPT_URL,
      config: {
        width: '100%',
        height: 260,
        locale: 'en',
        showChart: false,
        showTabs: false,
        showSymbolLogo: false,
        tabs: [{
          title: 'Commodities',
          symbols: [
            { s: 'OANDA:XAUUSD', d: 'Gold (XAU/USD)' },
            { s: 'OANDA:XAGUSD', d: 'Silver (XAG/USD)' },
            { s: 'TVC:UKOIL', d: 'Brent Crude Oil' },
          ],
        }],
      },
    },
    {
      id: 'commodities-official',
      label: 'GoldPrice & IBJA Links',
      shortLabel: 'IBJA / Links',
      publisher: 'IBJA & GoldPrice.dev',
      cadence: CADENCE_TYPES.EOD,
      kind: 'links',
      description: 'Verify Indian Gold 999 AM/PM benchmark on IBJA or open international spot charts.',
      links: [
        { label: 'IBJA India Gold 999 (AM/PM)', href: 'https://ibjarates.com/' },
        { label: 'GoldPrice.dev Spot Widget', href: 'https://goldprice.dev/widgets/gold-price' },
        { label: 'GoldBroker Charts', href: 'https://goldbroker.com/charts/gold-price' },
        { label: 'BullionVault Live', href: 'https://www.bullionvault.com/gold-price-chart.do' },
      ],
    },
  ];

  const fallbackLinks = [
    { label: 'IBJA India Gold 999', href: 'https://ibjarates.com/' },
    { label: 'Gold API', href: 'https://gold-api.com/assets/gold' },
    { label: 'GoldPrice.dev', href: GOLDPRICE_WIDGET_URL },
  ];

  if (compact && !showFallbacks) {
    return (
      <div className="nw-metals-compact">
        {tiers[0].render()}
        <div className="nw-deck__attribution" style={{ marginTop: 8, borderRadius: 8 }}>
          <button
            type="button"
            className="nw-inline-link-btn"
            onClick={() => void metalsActions.fetchAllMetals({ force: true }).catch(() => {})}
          >
            <FiRefreshCw aria-hidden="true" /> Refresh bullion
          </button>
          {!liveFeedsEnabled && (
            <button
              type="button"
              className="nw-inline-link-btn"
              onClick={() => {
                setLiveFeedsEnabled(true);
                void metalsActions.fetchAllMetals({ force: true }).catch(() => {});
              }}
            >
              Enable Live Feeds
            </button>
          )}
          <button
            type="button"
            className="nw-inline-link-btn"
            onClick={() => setShowFallbacks(true)}
          >
            Crude, Gas, Copper &amp; Sources →
          </button>
        </div>
      </div>
    );
  }

  return (
    <MultiTierDeck
      title="Precious Metals & Commodities"
      subtitle="Live spot Gold & Silver converted to INR, plus Brent Crude, Natural Gas & Copper sources"
      tiers={tiers}
      fallbackLinks={fallbackLinks}
      compact={compact}
    />
  );
}

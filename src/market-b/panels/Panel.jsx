import React from 'react';
import { useMarketB } from '../context.js';
import { PriceChart } from '../ui/PriceChart.jsx';
import { Breadth, Coming, DayFigures, Levels, News, Notes, OrderBook, SymbolHead } from './Market.jsx';
import { BriefPanel } from './Brief.jsx';
import { AlertsPanel, CurrencyPanel, FlowsPanel, FundsPanel, PortfolioPanel, SectorMap } from './Money.jsx';
import { OptionsPanel, PriceList, ScanPanel } from './Trading.jsx';

/** The inside of a panel. Panels in the same group follow the same symbol. */
export function PanelBody({ panel, onChange }) {
  const { groups, pick } = useMarketB();
  const group = panel.group ?? 'A', symbol = groups[group], choose = key => pick(group, key);
  switch (panel.type) {
    case 'prices': return <PriceList view={'panel-' + panel.id} listId={panel.list} onPick={choose} picked={symbol} />;
    case 'chart': return <><SymbolHead symbol={symbol} /><PriceChart symbol={symbol} settings={panel.chart ?? {}} onSettings={chart => onChange({ chart })} /></>;
    case 'book': return <OrderBook symbol={symbol} />;
    case 'day': return <DayFigures symbol={symbol} />;
    case 'levels': return <Levels symbol={symbol} />;
    case 'breadth': return <Breadth />;
    case 'brief': return <BriefPanel onPick={choose} />;
    case 'scan': return <ScanPanel scanId={panel.scan} onPick={choose} picked={symbol} />;
    case 'options': return <OptionsPanel symbol={symbol} />;
    case 'news': return <News symbol={symbol} all={panel.all} />;
    case 'coming': return <Coming />;
    case 'portfolio': return <PortfolioPanel onPick={choose} picked={symbol} />;
    case 'sectors': return <SectorMap onPick={choose} picked={symbol} />;
    case 'currency': return <CurrencyPanel view={'panel-' + panel.id} onPick={choose} picked={symbol} />;
    case 'funds': return <FundsPanel view={'panel-' + panel.id} />;
    case 'flows': return <FlowsPanel />;
    case 'alerts': return <AlertsPanel />;
    case 'notes': return <Notes id={panel.id} />;
    default: return <p className="ms-quiet">This panel is not known here. Remove it, or update Market(Desktop).</p>;
  }
}

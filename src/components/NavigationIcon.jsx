import React from 'react';
import { TbChartCandle } from 'react-icons/tb';

export default function NavigationIcon({ icon }) {
  return icon === 'candlestick' ? <TbChartCandle focusable="false" style={{ verticalAlign: '-0.13em' }} /> : icon;
}

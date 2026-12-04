// @vitest-environment jsdom
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CADENCE_TYPES } from '../services/fallbackChain.js';
import { ObservationCadenceBadge } from './ObservationCadenceBadge.jsx';

describe('ObservationCadenceBadge', () => {
  it('renders Live badge with pulsing indicator and optional tier fraction', () => {
    const { container } = render(
      <ObservationCadenceBadge
        cadence={CADENCE_TYPES.LIVE}
        tier={1}
        totalTiers={3}
        sourceLabel="Gold API"
      />
    );
    expect(screen.getByText('Live')).toBeTruthy();
    expect(screen.getByText('· T1/3')).toBeTruthy();
    expect(container.querySelector('.nw-cadence__pulse')).toBeTruthy();
    expect(container.firstChild.getAttribute('title')).toBe('Live · Gold API');
  });

  it('distinguishes End of Day and Last Traded in compact and standard forms', () => {
    const { container, rerender } = render(<ObservationCadenceBadge cadence={CADENCE_TYPES.EOD} />);
    expect(screen.getByText('End of Day')).toBeTruthy();

    rerender(<ObservationCadenceBadge cadence={CADENCE_TYPES.LAST_TRADED} compact />);
    expect(screen.getByText('LAST TRADED')).toBeTruthy();

    rerender(<ObservationCadenceBadge cadence={CADENCE_TYPES.UNAVAILABLE} compact />);
    expect(screen.getByText('OFFLINE')).toBeTruthy();

    rerender(<ObservationCadenceBadge cadence={CADENCE_TYPES.HOSTED} compact />);
    expect(screen.getByText('CONNECT')).toBeTruthy();
    expect(container.querySelector('.nw-cadence__pulse')).toBeNull();

    rerender(<ObservationCadenceBadge cadence={CADENCE_TYPES.CLOSED} labelOverride="After Hours" compact />);
    expect(screen.getByText('After Hours')).toBeTruthy();
    expect(container.querySelector('.nw-cadence__pulse')).toBeNull();

    rerender(<ObservationCadenceBadge cadence={CADENCE_TYPES.LIVE} pulse={false} compact />);
    expect(container.querySelector('.nw-cadence__pulse')).toBeNull();
  });
});

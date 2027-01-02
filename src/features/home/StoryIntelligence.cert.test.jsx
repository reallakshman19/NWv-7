// @vitest-environment jsdom
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import StoryIntelligence from './StoryIntelligence.jsx';

const article = {
  title: 'Waterfront road closure plan changes weekend traffic',
  url: 'https://bbc.com/road',
  source: 'BBC',
  publishedAt: 1700000000000,
};

describe('inline evidence controls shared by Timeline and Newspaper', () => {
  it('shows a count and disables views where there is no attributed contrast', async () => {
    render(<StoryIntelligence article={article} showCritique />);
    const sources = screen.getByRole('button', { name: /^Sources \(/ });
    expect(sources.textContent).toBe('1source');
    expect(screen.getByRole('button', { name: /no distinct viewpoints/ }).disabled).toBe(true);
    await userEvent.click(sources);
    expect(sources.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('region', { name: 'Sources' })).toBeTruthy();
    await userEvent.click(sources);
    expect(screen.queryByRole('region', { name: 'Sources' })).toBeNull();
  });

  it('opens an attributed opposing view independently of the source panel', async () => {
    render(<StoryIntelligence article={{
      ...article,
      summary: 'Muscat Municipality said road closure would ease traffic. However, Residents Association countered that road closure would push traffic into residential streets.',
    }} showCritique />);
    const sources = screen.getByRole('button', { name: /^Sources \(/ });
    const views = screen.getByRole('button', { name: 'Other views' });
    expect(views.disabled).toBe(false);
    await userEvent.click(sources);
    await userEvent.click(views);
    expect(sources.getAttribute('aria-expanded')).toBe('false');
    expect(views.getAttribute('aria-expanded')).toBe('true');
    expect(screen.queryByRole('region', { name: 'Sources' })).toBeNull();
    expect(screen.getByText('Residents Association')).toBeTruthy();
  });
});

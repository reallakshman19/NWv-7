import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import LanguageToggle from './LanguageToggle.jsx';

describe('language button', () => {
  it('shows the language a tap switches to', () => {
    expect(renderToStaticMarkup(<LanguageToggle language="en" onLanguageChange={() => {}} />)).toContain('>அ</button>');
    expect(renderToStaticMarkup(<LanguageToggle language="ta" onLanguageChange={() => {}} />)).toContain('>EN</button>');
  });

  it('asks for the other language', () => {
    const change = vi.fn();
    LanguageToggle({ language: 'en', onLanguageChange: change }).props.onClick();
    LanguageToggle({ language: 'ta', onLanguageChange: change }).props.onClick();
    expect(change.mock.calls).toEqual([['ta'], ['en']]);
  });

  it('stays hidden where the page cannot change the language', () => {
    expect(renderToStaticMarkup(<LanguageToggle />)).toBe('');
  });
});

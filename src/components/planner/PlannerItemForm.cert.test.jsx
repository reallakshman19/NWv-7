// @vitest-environment jsdom
import React, { useState } from 'react';
import { expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PlannerItemForm from './PlannerItemForm.jsx';

function Page() {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)}>+ Add item</button>
    {open && <PlannerItemForm date="2026-12-24" onSave={() => ({ ok: true })} onClose={() => setOpen(false)} />}</>;
}

it('returns keyboard focus to the button that opened the form', () => {
  render(<Page />);
  const opener = screen.getByRole('button', { name: '+ Add item' });
  opener.focus();
  fireEvent.click(opener);
  expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(document.activeElement).toBe(opener);
});

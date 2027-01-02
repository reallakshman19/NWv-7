import { createElement, lazy } from 'react';
import { FaRegUserCircle, FaUserCircle } from 'react-icons/fa';
import { hasPlannerAccount } from '../../services/plannerAccount/accountOption.js';

export { hasPlannerAccount };
const NotLoaded = ({ open, onClose }) => (open ? createElement('p', { className: 'nw-hint', role: 'alert' }, 'The account page could not be loaded. Check your connection. ',
  createElement('button', { type: 'button', className: 'nw-btn', onClick: onClose }, 'Close')) : null);

// Accounts are optional twice over. Without an address at build time they are
// left out of the app. With one, the only signs of them are an icon beside the
// menu and an entry at the end of Transfer: Planner never asks, and sign-in code
// is fetched when one of them is opened.
export const PlannerAccount = import.meta.env.VITE_PLANNER_ACCOUNTS_URL
  ? lazy(() => import('./PlannerAccount.jsx').catch(() => ({ default: NotLoaded }))) : null;
/** Outlined while signed out, filled while signed in. It carries no count, dot or message. */
export const PlannerAccountIcon = import.meta.env.VITE_PLANNER_ACCOUNTS_URL ? function PlannerAccountIcon({ onOpen }) {
  const signedIn = hasPlannerAccount();
  const label = signedIn ? 'Your account' : 'Account (optional)';
  return createElement('button', { type: 'button', className: 'header__action-btn', title: label, 'aria-label': label, onClick: onOpen },
    createElement(signedIn ? FaUserCircle : FaRegUserCircle, { 'aria-hidden': true }));
} : null;
export const PlannerAccountEntry = import.meta.env.VITE_PLANNER_ACCOUNTS_URL ? function PlannerAccountEntry({ onOpen }) {
  const signedIn = hasPlannerAccount();
  return createElement('section', null,
    createElement('h3', null, signedIn ? 'Your account' : 'Account (optional)'),
    createElement('p', { className: 'nw-hint' }, signedIn ? 'This plan is also saved in your account.' : 'Planner works fully without one. An account keeps your plan the same on all your devices.'),
    createElement('div', { className: 'nw-sheet__actions' }, createElement('button', { type: 'button', className: 'nw-btn', onClick: onOpen }, signedIn ? 'Account options' : 'Use an account')));
} : null;
export const accountTransferHint = () => (import.meta.env.VITE_PLANNER_ACCOUNTS_URL && hasPlannerAccount() ? 'Your plan is stored in this browser and in your account. You can also copy it with a file or a link.' : undefined);

import { useMaintenance } from '../hooks/useMaintenance.js';

/** Wraps a control that only someone who looks after the app needs. */
export default function Maintenance({ children }) {
  return useMaintenance() ? children : null;
}

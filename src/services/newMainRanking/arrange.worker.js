import { arrangeMain } from './arrange.js';

self.onmessage = ({ data }) => {
  try { self.postMessage({ lists: arrangeMain(data) }); } catch (error) { self.postMessage({ error: error?.message || String(error) }); }
};

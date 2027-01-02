// Lets plain Node run the app's own modules without npm install:
// extensionless imports, JSON imports, Vite's import.meta.env, and a stand-in for react.
import { register } from 'node:module';
register('./loader_hooks.mjs', import.meta.url);

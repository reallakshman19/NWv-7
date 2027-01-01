// Lets Node run the app's modules, Insight's TypeScript parts included. Use it with --experimental-transform-types.
import '../story-ranking/loader.mjs';
import { register } from 'node:module';

register(`data:text/javascript,${encodeURIComponent("export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(s.startsWith('.')&&s.endsWith('.js'))return n(s.slice(0,-3)+'.ts',c);if(s.startsWith('.')&&!/\\.\\w+$/.test(s))return n(s+'.ts',c);throw e}}")}`);

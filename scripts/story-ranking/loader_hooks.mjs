import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const REACT = `const none=()=>{};export default {};${['useState', 'useEffect', 'useMemo', 'useCallback', 'useRef', 'useSyncExternalStore', 'useContext', 'createContext', 'useLayoutEffect'].map(name => `export const ${name}=none;`).join('')}`;

export async function resolve(specifier, context, next) {
  if (specifier === 'react') return { url: `data:text/javascript,${encodeURIComponent(REACT)}`, shortCircuit: true };
  try { return await next(specifier, context); } catch (error) {
    if (specifier.startsWith('.')) return next(`${specifier}.js`, context);
    throw error;
  }
}

export async function load(url, context, next) {
  if (url.startsWith('file:')) {
    const path = fileURLToPath(url);
    if (path.endsWith('.json')) return { format: 'module', shortCircuit: true, source: `export default ${fs.readFileSync(path, 'utf8')}` };
    if (/\.m?js$/.test(path) && /[\\/]src[\\/]/.test(path)) {
      return { format: 'module', shortCircuit: true, source: fs.readFileSync(path, 'utf8').replaceAll('import.meta.env', '({BASE_URL:"/",PROD:true,MODE:"production"})') };
    }
  }
  return next(url, context);
}

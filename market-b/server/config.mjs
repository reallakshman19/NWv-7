/** Where Market_B listens and where it keeps its data. Nothing is stored inside the repository. */
import os from 'node:os';
import path from 'node:path';

export const HOST = '127.0.0.1';
export const PORT = 4310;
export const API = '/api/mb/v1';

export function homeFolder(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.MARKET_B_HOME) return path.resolve(env.MARKET_B_HOME);
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Market_B');
  return path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'market-b');
}

export const paths = home => ({
  home,
  database: path.join(home, 'market-b.sqlite'),
  secrets: path.join(home, 'private'),
  backups: path.join(home, 'backups'),
  exports: path.join(home, 'exports'),
  log: path.join(home, 'market-b.log'),
});

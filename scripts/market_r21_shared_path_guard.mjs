import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

// The sole reviewed integration delta is the reference refresh hook, already
// present in the sealed b73a3df reviewed head. Keep the *exact patch* bound
// to this path; all other protected files still require zero diff.
const REVIEWED_CONTEXT_DIFF_SHA256='c38eb57899a89765dfbedf1fa9466a1808a69abcd95043858024da4c7046a932';
export function permittedSharedDiff(path,diff,integrated){
  if(!diff.trim())return true;
  return integrated&&path==='src/context/MarketContext.jsx'&&
      createHash('sha256').update(diff).digest('hex')===REVIEWED_CONTEXT_DIFF_SHA256;
}
export function protectedMarketDiff(path,root,integrated,foundation){
  const base=integrated?execFileSync('git',['merge-base','origin/main','HEAD'],{cwd:root,encoding:'utf8'}).trim():foundation;
  return execFileSync('git',['diff','--no-ext-diff','--full-index',base,'--',path],{cwd:root,encoding:'utf8'});
}

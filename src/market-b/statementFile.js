/** Opens a CAMS or KFintech statement here in the page. The password and the personal details on it stay here. */
import { parseStatement } from '../../market-b/server/calc/statement.mjs';

const locked = message => Object.assign(new Error(message), { needsPassword: true });
export async function readStatement(bytes, password) {
  const { getDocumentProxy } = await import('unpdf');
  let file;
  try { file = await getDocumentProxy(new Uint8Array(bytes), { password: password || undefined, verbosity: 0 }); } catch (error) {
    if (error?.name === 'PasswordException') throw locked(password ? 'That password does not open this file' : 'This file has a password. It is the one you chose when you asked for the statement');
    throw new Error('That PDF is damaged');
  }
  try {
    const pages = [];
    for (let number = 1; number <= file.numPages; number += 1) {
      const { items } = await (await file.getPage(number)).getTextContent();
      // Words that stand at an angle are watermarks.
      pages.push(items.filter(item => item.str?.trim() && Math.abs(item.transform[1]) < 0.01).map(item => ({ text: item.str, x: item.transform[4], y: item.transform[5], w: item.width, h: item.height })));
    }
    return parseStatement(pages);
  } finally { await (file.loadingTask?.destroy?.() ?? file.destroy?.()); }
}

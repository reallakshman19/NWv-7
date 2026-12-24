/**
 * Shows the page in another language without changing the components.
 *
 * React writes English into the page. This watches what it writes and puts the translation in the same text
 * nodes, before the browser paints. It never adds, moves or removes a node, so React keeps working with its own.
 */
const ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'alt'];
const SKIP = 'script, style, code, pre, [translate="no"]';
/** On these pages only the menu and the page header are translated so far. */
const NOT_YET = /^#\/(?:insight|newspaper|market|data-health)/;
const EVERYWHERE = '.bottom-nav, .header';

export function watchPage(translate, { root = document.body, address = () => window.location.hash, buttons = {} } = {}) {
  const texts = new WeakMap();   // text node -> the English React wrote
  const attributes = new WeakMap(); // element -> { attribute: English }

  const wanted = element => element && !element.closest(SKIP) && (!NOT_YET.test(address()) || element.closest(EVERYWHERE));

  // React splits "3 items" into "3" and " items". Neighbouring text nodes are one text.
  function translateRun(run, onButton) {
    const english = run.map(node => texts.get(node) ?? node.nodeValue);
    const joined = english.join('');
    if (!joined.trim()) return;
    const result = (onButton && buttons[joined.trim()]) || translate(joined);
    if (result === joined) {
      run.forEach((node, i) => { if (texts.has(node) && node.nodeValue !== english[i]) node.nodeValue = english[i]; });
      return;
    }
    const first = Math.max(0, english.findIndex(text => text.trim()));
    run.forEach((node, i) => {
      if (!texts.has(node)) texts.set(node, english[i]);
      const next = i === first ? result : '';
      if (node.nodeValue !== next) node.nodeValue = next;
    });
  }

  function translateTexts(element) {
    if (element.tagName === 'TEXTAREA') return; // the reader's own words
    let run = [];
    for (let node = element.firstChild; ; node = node.nextSibling) {
      if (node?.nodeType === 3) { run.push(node); continue; }
      if (run.length) {
        // The browser takes an option's value from its words when it has none of its own.
        if (element.tagName === 'OPTION' && !element.hasAttribute('value')) element.setAttribute('value', element.text);
        translateRun(run, element.tagName === 'BUTTON');
        run = [];
      }
      if (!node) return;
    }
  }

  function translateAttribute(element, name, fresh) {
    const saved = attributes.get(element);
    const now = element.getAttribute(name);
    if (now == null) { if (saved) delete saved[name]; return; }
    const english = fresh || saved?.[name] == null ? now : saved[name];
    const result = ((name === 'aria-label' || element.tagName === 'BUTTON') && translate.label ? translate.label : translate)(english);
    if (result === english) { if (saved) delete saved[name]; if (now !== english) element.setAttribute(name, english); return; }
    if (saved) saved[name] = english;
    else attributes.set(element, { [name]: english });
    if (now !== result) element.setAttribute(name, result);
  }

  function translateTree(top) {
    if (!wanted(top)) {
      // A page that is not translated yet can still bring the menu or a header with it.
      if (!top.closest(SKIP)) top.querySelectorAll(EVERYWHERE).forEach(part => { if (!part.parentElement.closest(EVERYWHERE)) translateTree(part); });
      return;
    }
    const visit = element => {
      translateTexts(element);
      for (const name of ATTRIBUTES) if (element.hasAttribute(name)) translateAttribute(element, name, false);
      for (const child of element.children) if (!child.matches(SKIP)) visit(child);
    };
    visit(top);
  }

  function changed(records) {
    const trees = new Set();
    const parents = new Set();
    for (const { type, target, attributeName, addedNodes } of records) {
      if (type === 'attributes') { if (wanted(target)) translateAttribute(target, attributeName, true); continue; }
      if (type === 'characterData') { texts.delete(target); if (target.parentElement) parents.add(target.parentElement); continue; }
      if (target.nodeType === 1) parents.add(target);
      for (const node of addedNodes) if (node.nodeType === 1 && node.isConnected) trees.add(node);
    }
    for (const parent of parents) if (parent.isConnected && wanted(parent)) translateTexts(parent);
    for (const tree of trees) translateTree(tree);
    observer.takeRecords(); // what was just written here
  }

  const observer = new MutationObserver(changed);
  const watch = () => observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });

  translateTree(root);
  watch();

  return function stop() {
    observer.disconnect();
    const all = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = all.currentNode; node; node = all.nextNode()) {
      if (texts.has(node)) node.nodeValue = texts.get(node);
      for (const [name, english] of Object.entries(attributes.get(node) || {})) node.setAttribute(name, english);
    }
  };
}

import {useLayoutEffect,useRef} from 'react';

const controls='button:not([disabled]),a[href],input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';
const visible=element=>element.getClientRects().length>0&&!element.closest('[inert]')&&getComputedStyle(element).visibility!=='hidden';
const tabbable=dialog=>[...dialog.querySelectorAll(controls)].filter(e=>e.tabIndex>=0&&visible(e));

// Modal ownership stays local to the dialog. Capture the opener before moving
// focus, contain Tab/Shift+Tab and restore the actual opener on close.
export function usePortfolioDialogFocus(open,onClose){
  const ref=useRef(null),close=useRef(onClose);
  useLayoutEffect(()=>{close.current=onClose;},[onClose]);
  useLayoutEffect(()=>{
    if(!open||!ref.current)return;
    const dialog=ref.current,opener=document.activeElement;
    const focusFirst=()=>{(tabbable(dialog)[0]??dialog).focus();};
    const initial=dialog.querySelector('[data-initial-focus]');
    if(initial&&visible(initial))initial.focus();else focusFirst();
    const onKey=event=>{
      if(event.defaultPrevented)return;
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close.current?.();return;}
      if(event.key!=='Tab')return;
      const items=tabbable(dialog),first=items[0],last=items.at(-1),active=document.activeElement;
      if(!items.length||!dialog.contains(active)||event.shiftKey&&active===first||!event.shiftKey&&active===last){
        event.preventDefault();(event.shiftKey?last??dialog:first??dialog).focus();
      }
    };
    const onFocus=event=>{if(!dialog.contains(event.target))focusFirst();};
    dialog.addEventListener('keydown',onKey);
    document.addEventListener('focusin',onFocus);
    return ()=>{
      dialog.removeEventListener('keydown',onKey);document.removeEventListener('focusin',onFocus);
      const destination=opener?.isConnected&&visible(opener)?opener:document.querySelector('#portfolio-select');
      destination?.focus({preventScroll:true});
    };
  },[open]);
  return ref;
}

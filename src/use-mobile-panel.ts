import { useEffect, useRef } from 'react';

/** On small screens these panels cover the content that opened them. */
export function useMobilePanel(active: boolean, selector: string, maxWidth: number, close: () => void, restoreDesktopFocus = false) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!active) return;
    const media = window.matchMedia('(max-width: '+maxWidth+'px)');
    const panel = document.querySelector<HTMLElement>(selector);
    if (!panel) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = () => Array.from(panel.querySelectorAll<HTMLElement>(
      'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]'
    )).filter(item=>item.getClientRects().length);
    function enter() {
      if (media.matches) {
        panel!.setAttribute('role','dialog');
        panel!.setAttribute('aria-modal','true');
        const first = panel!.querySelector<HTMLElement>('button[aria-label^="Close"]') ?? focusable()[0];
        first?.focus();
      } else {
        panel!.removeAttribute('role'); panel!.removeAttribute('aria-modal');
      }
    }
    function handle(e: KeyboardEvent) {
      if (!media.matches || document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const targets = focusable();
      const edge = e.shiftKey ? targets[0] : targets.at(-1);
      if (!panel!.contains(document.activeElement) || document.activeElement === edge) {
        e.preventDefault(); (e.shiftKey ? targets.at(-1) : targets[0])?.focus();
      }
    }
    enter(); media.addEventListener('change', enter); document.addEventListener('keydown', handle);
    return () => {
      media.removeEventListener('change',enter); document.removeEventListener('keydown',handle);
      panel.removeAttribute('role'); panel.removeAttribute('aria-modal');
      if (media.matches || restoreDesktopFocus) {
        if (opener?.isConnected) opener.focus();
        else document.getElementById('main')?.focus({preventScroll:true});
      }
    };
  },[active,selector,maxWidth,restoreDesktopFocus]);
}

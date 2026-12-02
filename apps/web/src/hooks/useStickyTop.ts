'use client';

import { useEffect, useRef } from 'react';

/**
 * A sticky column that may be taller than the window (docs §172). It writes
 * `--sticky-top` on the element: the header offset while the column fits, a
 * negative offset when it does not — so the column scrolls with the page
 * until its last card is in view and holds there. The inner scroller this
 * replaces hid Home's events list at 1280×800 and 1440×900.
 */
export function useStickyTop<T extends HTMLElement>(topRem = 5, gapRem = 1.5) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      el.style.setProperty('--sticky-top', `${Math.round(Math.min(topRem * rem, window.innerHeight - el.offsetHeight - gapRem * rem))}px`);
    };
    apply();
    window.addEventListener('resize', apply);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    observer?.observe(el);
    return () => { window.removeEventListener('resize', apply); observer?.disconnect(); };
  }, [topRem, gapRem]);
  return ref;
}

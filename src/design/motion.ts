import { useEffect, useState } from 'react';

/**
 * Lets something animate OUT before it leaves the DOM. `mounted` says whether to render it, `shown` is the state to style:
 * it turns true one frame after mounting (so the enter transition runs) and false when `open` goes false (the exit runs for `ms`).
 */
export function usePresence(open: boolean, ms = 260) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      let b = 0;
      const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setShown(true)); });
      return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); };
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return { mounted, shown, state: shown ? 'open' : 'closed' } as const;
}

/** a light tap on devices that have a motor (Android); iOS ignores it */
export const haptic = (ms = 8) => { try { navigator.vibrate?.(ms); } catch { /* not available */ } };

export const prefersReducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

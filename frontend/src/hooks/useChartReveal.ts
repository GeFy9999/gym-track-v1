import { useCallback, useEffect, useRef, useState } from "react";

export const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// True once the element has scrolled into view (and stays true), so a
// chart plays its entrance when the user reaches it rather than off-screen
// on page load. Already true with reduced motion: nothing to wait for.
export function useInView<T extends Element>(threshold = 0.3) {
  const [inView, setInView] = useState(prefersReducedMotion);
  const observer = useRef<IntersectionObserver | null>(null);

  const ref = useCallback(
    (node: T | null) => {
      observer.current?.disconnect();
      observer.current = null;
      if (!node || inView) return;
      if (typeof IntersectionObserver === "undefined") {
        setInView(true);
        return;
      }
      observer.current = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setInView(true);
            observer.current?.disconnect();
          }
        },
        { threshold },
      );
      observer.current.observe(node);
    },
    [inView, threshold],
  );

  useEffect(() => () => observer.current?.disconnect(), []);

  return [ref, inView] as const;
}

// Rolls a number from 0 up to `target` (ease-out) once `active` turns true.
// It plays once: afterwards the exact target is returned, so picking another
// point on a chart shows its value at once instead of rolling again.
// Callers round/format the in-between values themselves.
export function useCountUp(target: number, active: boolean, durationMs = 900) {
  const [progress, setProgress] = useState(() =>
    prefersReducedMotion() ? 1 : 0,
  );

  useEffect(() => {
    if (!active || progress >= 1) return;
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      const t = Math.min(1, (now - start) / durationMs);
      setProgress(1 - Math.pow(1 - t, 3));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // Only (re)starts on activation; progress is driven from inside.
  }, [active, durationMs]);

  return progress >= 1 ? target : target * progress;
}

import { useEffect, useState } from 'react';

const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

/** How long ago, in words: "5 dakika önce", "2 days ago"; under a minute, "now". */
export function ago(at: number, lang: string, now = Date.now()): string {
  const format = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const gone = Math.max(0, now - at);
  for (const [unit, ms] of STEPS) if (gone >= ms) return format.format(-Math.floor(gone / ms), unit);
  return format.format(0, 'second');
}

/** Draws again now and then, for times that are told as "ago". */
export function useTick(ms: number): void {
  const [, set] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(timer);
  }, [ms]);
}

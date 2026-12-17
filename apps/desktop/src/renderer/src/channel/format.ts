// Small formatting helpers shared by the channel views.

import { useApp } from '../store';

/** The time of day as Settings asks: `16:05`, or `4:05` with the half of the day (`short` leaves that out). */
export function clock(ms: number, short = false): string {
  const d = new Date(ms);
  const minutes = String(d.getMinutes()).padStart(2, '0');
  if (useApp.getState().settings?.clock !== '12') return `${String(d.getHours()).padStart(2, '0')}:${minutes}`;
  const time = `${d.getHours() % 12 || 12}:${minutes}`;
  if (short) return time;
  const half = useApp.getState().settings?.language === 'tr' ? ['ÖÖ', 'ÖS'] : ['AM', 'PM'];
  return `${time} ${half[d.getHours() < 12 ? 0 : 1]}`;
}

export function elapsed(from: number, to: number): string {
  const s = Math.max(0, Math.floor((to - from) / 1000));
  const m = Math.floor(s / 60);
  return m >= 60
    ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    : `${m}:${String(s % 60).padStart(2, '0')}`;
}

/** A token count in short: `850`, `8.8k`, `420k`, `1.14M` (never `1,144k`, which reads as a decimal in Turkish). */
export function tokens(n: number, lang: string): string {
  if (n < 1000) return String(n);
  if (n >= 999_500) {
    return `${(Math.round(n / 10_000) / 100).toLocaleString(lang, { maximumFractionDigits: 2 })}M`;
  }
  const v = n >= 100_000 ? Math.round(n / 1000) : Math.round(n / 100) / 10;
  return `${v.toLocaleString(lang, { maximumFractionDigits: 1 })}k`;
}

/**
 * A job's tokens in words. What was written to the prompt cache is shown apart from the rest of the new input: a
 * conversation resumed after its cache expired writes all of it again, which reads as a huge new input otherwise.
 */
export function usageLine(
  t: (key: string, values: Record<string, string>) => string,
  usage: { in: number; cached: number; out: number; written?: number },
  lang: string,
): string {
  const written = Math.min(usage.written ?? 0, usage.in);
  const values = {
    in: tokens(usage.in - written, lang),
    written: tokens(written, lang),
    cached: tokens(usage.cached, lang),
    out: tokens(usage.out, lang),
  };
  return written > 0 ? t('job.usageWritten', values) : t('job.usage', values);
}

export function dayKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function dayLabel(ms: number, lang: string, today: string, yesterday: string): string {
  const now = new Date();
  const d = new Date(ms);
  if (dayKey(ms) === dayKey(now.getTime())) return today;
  if (dayKey(ms) === dayKey(now.getTime() - 86_400_000)) return yesterday;
  return d.toLocaleDateString(lang, {
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

// A login's quota as bars: the shell's corner, `/durum` and the profile cards all show it the same way.
import type { CliKind, Quota, WorkspaceState } from '@rumpus/protocol';
import { Track } from '@rumpus/ui';
import type { TFunction } from 'i18next';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { remoteOwner } from '../agents/owner';
import { useApp } from '../store';

/**
 * The windows worth a bar, in this order. Claude Code also reports bookkeeping windows (for example
 * `seven_day_overage_included`) that say nothing about how much is left; those are not shown.
 */
const SHOWN = ['five_hour', 'seven_day', 'seven_day_opus', 'seven_day_sonnet'];

/**
 * The CLI reports a login's quota only while one of its jobs runs, so the last report can outlive its window: a
 * window whose reset time has passed is shown as fresh (nothing used) until the next report says otherwise.
 */
export function quotaWindows(
  quota: Quota | undefined,
  now = Date.now(),
): [string, { used: number; resets?: number }][] {
  const windows = quota?.windows ?? {};
  return SHOWN.flatMap((name) => {
    const w = windows[name];
    if (!w) return [];
    const reset = w.resets !== undefined && w.resets * 1000 <= now;
    return [[name, reset ? { used: 0 } : w] as [string, { used: number; resets?: number }]];
  });
}

/** Time until a window resets (`resets` in Unix seconds), in days, hours and minutes: "1 g 19 sa 5 dk". */
export function untilText(resets: number, t: TFunction, now = Date.now()): string {
  let minutes = Math.max(1, Math.ceil((resets * 1000 - now) / 60_000));
  const days = Math.floor(minutes / 1440);
  minutes -= days * 1440;
  const hours = Math.floor(minutes / 60);
  minutes -= hours * 60;
  return [
    days > 0 && t('quota.unit.d', { n: days }),
    hours > 0 && t('quota.unit.h', { n: hours }),
    minutes > 0 && t('quota.unit.m', { n: minutes }),
  ]
    .filter(Boolean)
    .join(' ');
}

/** One window in words for a tooltip: "5 saat %43 (2 sa 19 dk)". */
export function windowText(name: string, w: { used: number; resets?: number }, t: TFunction): string {
  const left = w.resets !== undefined ? ` (${untilText(w.resets, t)})` : '';
  return `${t(`quota.window.${name}`, name)} %${Math.round(w.used * 100)}${left}`;
}

/** Names of this computer's agents in the workspace that run on a login (`claude-code` or `claude-code:<account>`). */
export function loginAgents(ws: WorkspaceState | undefined, key: string): string[] {
  const names = (ws?.agents ?? [])
    .filter((a) => !remoteOwner(a, ws) && (a.account ? `${a.kind}:${a.account}` : a.kind) === key)
    .map((a) => a.name);
  return [...new Set(names)];
}

/**
 * A login's title: the agents that run on it ("Nora, Felix kotası"), else the extra login's own name, with the CLI
 * beside it as a quieter note. A login nothing names is called by its CLI.
 */
export function loginTitle(
  t: TFunction,
  kind: CliKind,
  by: { agents?: string[] | undefined; account?: string | undefined },
): { title: string; cli?: string } {
  const cli = t(`agent.kind.${kind}`);
  const who = by.agents?.length ? by.agents.join(', ') : by.account;
  return who ? { title: t('quota.title', { cli: who }), cli } : { title: t('quota.title', { cli }) };
}

/** Renders again every minute, so a quota window that resets meanwhile shows it without a new report. */
export function useMinuteTick(): void {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 60_000);
    return () => clearInterval(timer);
  }, []);
}

export function QuotaBars({
  title,
  cli,
  quota,
  bare = false,
}: {
  title: string;
  cli?: string | undefined;
  /** Only the bars: what stands around them already says whose they are. */
  bare?: boolean;
  quota: Quota | undefined;
}) {
  const { t } = useTranslation();
  useMinuteTick();
  const windows = quotaWindows(quota);
  if (windows.length === 0) return null;
  return (
    <div className={`quota ${bare ? 'quota--bare' : ''}`}>
      {!bare && (
        <b>
          {title}
          {cli && <span className="quota__cli"> ({cli})</span>}
        </b>
      )}
      {windows.map(([name, w]) => (
        <div key={name} className="quota__row">
          <span className="quota__line">
            <span className="quota__name">
              {t(`quota.window.${name}`, name)}
              {w.resets !== undefined && <span className="quota__reset"> ({untilText(w.resets, t)})</span>}
            </span>
            <span className="quota__pct l-mono">%{Math.round(w.used * 100)}</span>
          </span>
          <Track value={Math.min(1, w.used)} />
        </div>
      ))}
    </div>
  );
}

/** One of this computer's logins by its quota key: `claude-code`, or `claude-code:<account>` for an extra login. */
export function QuotaBlock({ id, quota }: { id: string; quota: Quota | undefined }) {
  const { t } = useTranslation();
  const [kind, accountId] = id.split(':') as [CliKind, string | undefined];
  const account = useApp((s) => (accountId ? s.accounts.find((a) => a.id === accountId) : undefined));
  const workspace = useApp((s) => s.workspace);
  const agents = useMemo(() => loginAgents(workspace, id), [workspace, id]);
  return <QuotaBars {...loginTitle(t, kind, { agents, account: account?.name })} quota={quota} />;
}

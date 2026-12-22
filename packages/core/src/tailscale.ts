import type { TailscaleInfo } from '@rumpus/protocol';
import { run as defaultRun, type Runner, type RunResult, which } from './proc.js';

const WINDOWS_DIRS = ['C:\\Program Files\\Tailscale'];

export function parseTailscaleStatus(r: RunResult): TailscaleInfo {
  if (r.failed || r.timedOut) return { state: 'unknown' };
  try {
    const data = JSON.parse(r.stdout) as {
      BackendState?: string;
      Self?: { HostName?: string; DNSName?: string; TailscaleIPs?: string[] };
      CertDomains?: string[] | null;
      CurrentTailnet?: { Name?: string } | null;
      Peer?: Record<string, { HostName?: string; DNSName?: string; TailscaleIPs?: string[]; Online?: boolean }> | null;
    };
    switch (data.BackendState) {
      case 'Running': {
        const ip = data.Self?.TailscaleIPs?.find((a) => a.includes('.'));
        const peers = Object.values(data.Peer ?? {})
          .map((p) => ({
            name: String(p.HostName || p.DNSName?.split('.')[0] || '').slice(0, 60),
            ip: p.TailscaleIPs?.find((a) => a.includes('.')) ?? '',
            online: p.Online === true,
          }))
          .filter((p) => p.ip)
          .slice(0, 200);
        return {
          state: 'running',
          ...(ip ? { ip } : {}),
          ...(data.Self?.HostName ? { host: data.Self.HostName } : {}),
          ...(data.Self?.DNSName ? { dns: data.Self.DNSName.replace(/\.$/, '') } : {}),
          ...(data.CertDomains?.length ? { https: true } : {}),
          ...(data.CurrentTailnet?.Name ? { tailnet: String(data.CurrentTailnet.Name).slice(0, 80) } : {}),
          peers,
        };
      }
      case 'NeedsLogin':
      case 'NeedsMachineAuth':
        return { state: 'needs-login' };
      case 'Stopped':
      case 'NoState':
        return { state: 'stopped' };
      default:
        return { state: 'unknown' };
    }
  } catch {
    // The CLI exists but its service is not running: it prints an error instead of JSON.
    return { state: 'stopped' };
  }
}

export interface TailscaleOptions {
  runner?: Runner;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
}

function tailscalePath(opts: TailscaleOptions): string | undefined {
  const platform = opts.platform ?? process.platform;
  return which('tailscale', platform === 'win32' ? WINDOWS_DIRS : [], opts.env ?? process.env, platform);
}

export async function tailscaleStatus(opts: TailscaleOptions = {}): Promise<TailscaleInfo> {
  const path = tailscalePath(opts);
  if (!path) return { state: 'missing' };
  const result = await (opts.runner ?? defaultRun)(path, ['status', '--json'], { timeoutMs: 6000 });
  return parseTailscaleStatus(result);
}

/** An account signed in to Tailscale on this computer. Its id is only for `tailscale switch`. */
export interface TailscaleAccount {
  id: string;
  /** The network's name, as `tailscale status` also gives it. */
  tailnet: string;
}

/** What `tailscale switch --list --json` prints; anything unexpected in it is left out. */
export function parseTailscaleAccounts(r: RunResult): TailscaleAccount[] {
  if (r.failed || r.timedOut || r.code !== 0) return [];
  try {
    const list = JSON.parse(r.stdout) as unknown;
    if (!Array.isArray(list)) return [];
    return list.flatMap((a: { id?: unknown; tailnet?: unknown } | null) =>
      // The id becomes a command's argument: never something that could read as a flag.
      typeof a?.id === 'string' && /^\w[\w-]{0,63}$/.test(a.id) && typeof a.tailnet === 'string' && a.tailnet
        ? [{ id: a.id, tailnet: a.tailnet.slice(0, 80) }]
        : [],
    );
  } catch {
    return [];
  }
}

/** The accounts this computer is signed in to, one per network it can be switched to. */
export async function tailscaleAccounts(opts: TailscaleOptions = {}): Promise<TailscaleAccount[]> {
  const path = tailscalePath(opts);
  if (!path) return [];
  return parseTailscaleAccounts(
    await (opts.runner ?? defaultRun)(path, ['switch', '--list', '--json'], { timeoutMs: 6000 }),
  );
}

/**
 * Moves this computer to another saved account. Whatever runs over the present network stops, so it is only ever
 * called for a person's confirmed click. True once Tailscale says it is up on that network.
 */
export async function tailscaleSwitch(
  account: TailscaleAccount,
  opts: TailscaleOptions & { waitMs?: number } = {},
): Promise<boolean> {
  const path = tailscalePath(opts);
  if (!path) return false;
  const r = await (opts.runner ?? defaultRun)(path, ['switch', account.id], { timeoutMs: 10_000 });
  if (r.failed || r.timedOut || r.code !== 0) return false;
  const end = Date.now() + (opts.waitMs ?? 8000);
  for (;;) {
    const now = await tailscaleStatus(opts);
    if (now.state === 'running' && now.ip && now.tailnet === account.tailnet) return true;
    if (Date.now() > end || now.state === 'needs-login') return false;
    await new Promise((res) => setTimeout(res, 400));
  }
}

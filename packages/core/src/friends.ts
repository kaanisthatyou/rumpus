// Friends (PLAN.md 5.20): people added outside any workspace. A friend code names a person's computer (its
// device, its public key, its address on Tailscale); a request goes straight to that computer, and an accepted
// one becomes a workspace of two. This file keeps the requests on their way; the conversations themselves are
// ordinary synced workspaces.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { CoreError, friendCode, friendPayload, LIMITS, oneLine } from '@rumpus/protocol';
import type { TailscaleAccount } from './tailscale.js';

/** A request someone sent to this computer. */
export interface FriendAsk {
  id: string;
  device: string;
  publicKey: string;
  name: string;
  address: string;
  at: number;
  state: 'pending' | 'accepted' | 'denied';
  /** Once accepted: the workspace of the conversation, for the asker to take. */
  ws?: string;
}

/** A request this computer sent, until the other answers. */
export interface FriendSent {
  device: string;
  publicKey: string;
  name: string;
  address: string;
  request: string;
  at: number;
}

export interface FriendCard {
  device: string;
  publicKey: string;
  name: string;
  address: string;
}

const DEVICE = /^[\w-]{8,64}$/;
const ADDRESS = /^(?:\d{1,3}(?:\.\d{1,3}){3}|\[[0-9a-f:]{2,39}\]):\d{1,5}$/i;
/** Requests kept waiting at most; more are refused until some are answered. */
export const MAX_ASKS = 20;

/** A device, a key, a name and an address as a friend request or a friend code carries them; undefined when off. */
export function friendCard(raw: {
  device?: unknown;
  publicKey?: unknown;
  name?: unknown;
  address?: unknown;
}): FriendCard | undefined {
  const { device, publicKey, name, address } = raw;
  if (typeof device !== 'string' || !DEVICE.test(device)) return undefined;
  if (typeof publicKey !== 'string' || publicKey.length < 40 || publicKey.length > 200) return undefined;
  if (typeof address !== 'string' || !ADDRESS.test(address)) return undefined;
  return {
    device,
    publicKey,
    name: (typeof name === 'string' ? oneLine(name).slice(0, LIMITS.personName) : '') || '?',
    address,
  };
}

export function makeFriendCode(me: FriendCard): string {
  const payload = JSON.stringify({ d: me.device, k: me.publicKey, n: me.name, a: [me.address] });
  return friendCode(Buffer.from(payload).toString('base64url'));
}

/** Who a pasted friend code names; anything else is `bad_friend_code`. */
export function readFriendCode(code: unknown): FriendCard {
  const payload = typeof code === 'string' ? friendPayload(code) : undefined;
  if (!payload) throw new CoreError('bad_friend_code');
  try {
    const raw = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
    const card = friendCard({
      device: raw.d,
      publicKey: raw.k,
      name: raw.n,
      address: Array.isArray(raw.a) ? raw.a[0] : undefined,
    });
    if (card) return card;
  } catch {
    // not JSON
  }
  throw new CoreError('bad_friend_code');
}

export interface FriendData {
  asks: FriendAsk[];
  sent: FriendSent[];
  /** The person opened their friends once: from then on the app listens for requests whenever it runs. */
  on: boolean;
}

/** What this computer remembers of when and where it last met a friend; never sent to anyone. */
export interface Seen {
  /** When they were last shown online here. */
  at?: number;
  /** The Tailscale networks they were reached on: their app's address there, and when. */
  nets: Record<string, { address: string; at: number }>;
}

const MAX_NETS = 8;

/** `<app>/friends-seen.json`. A damaged file reads as empty. */
export class FriendsSeen {
  private data: { back?: string; seen: Record<string, Seen> } | undefined;

  constructor(private readonly file: string) {}

  private read(): { back?: string; seen: Record<string, Seen> } {
    if (this.data) return this.data;
    this.data = { seen: {} };
    try {
      const raw = JSON.parse(readFileSync(this.file, 'utf8')) as { back?: unknown; seen?: Record<string, Seen> };
      if (typeof raw.back === 'string') this.data.back = raw.back.slice(0, 80);
      for (const [device, s] of Object.entries(raw.seen ?? {})) {
        const nets = Object.entries(s?.nets ?? {}).filter(
          ([, n]) => typeof n?.address === 'string' && typeof n.at === 'number',
        );
        this.data.seen[device] = {
          nets: Object.fromEntries(nets),
          ...(typeof s?.at === 'number' ? { at: s.at } : {}),
        };
      }
    } catch {
      // none yet
    }
    return this.data;
  }

  private write(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify({ v: 1, ...this.read() }, null, 1));
    renameSync(tmp, this.file);
  }

  of(device: string): Seen {
    return this.read().seen[device] ?? { nets: {} };
  }

  /** The friend is (or was until now) shown online. */
  online(device: string, at: number): void {
    const data = this.read();
    data.seen[device] = { ...this.of(device), at };
    this.write();
  }

  /** The friend's app answered at `address` on `network`. Written when it changes, and now and then. */
  met(device: string, network: string, address: string, at: number): void {
    const data = this.read();
    const seen = this.of(device);
    const known = seen.nets[network];
    const latest = lastNetwork(seen) === network;
    if (known?.address === address && latest && at - known.at < 5 * 60_000) return;
    const nets = Object.entries({ ...seen.nets, [network]: { address, at } })
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, MAX_NETS);
    data.seen[device] = { ...seen, nets: Object.fromEntries(nets) };
    this.write();
  }

  forget(device: string): void {
    delete this.read().seen[device];
    this.write();
  }

  back(): string | undefined {
    return this.read().back;
  }

  setBack(network: string | undefined): void {
    const data = this.read();
    if (network) data.back = network;
    else delete data.back;
    this.write();
  }
}

/** The network a friend was last reached on. */
export function lastNetwork(seen: Seen): string | undefined {
  return Object.entries(seen.nets).sort((a, b) => b[1].at - a[1].at)[0]?.[0];
}

/**
 * Where an offline friend may be: the network they were last reached on when this computer is on another one now,
 * and whether an account for it is saved here. Nothing when the network is the same, or either is unknown.
 */
export function friendElsewhere(
  seen: Seen,
  current: string | undefined,
  accounts: readonly TailscaleAccount[],
): { network: string; saved: boolean } | undefined {
  const network = lastNetwork(seen);
  if (!network || !current || network === current) return undefined;
  return { network, saved: accounts.some((a) => a.tailnet === network) };
}

/** The requests on their way, in `<app>/friends.json`. A damaged file reads as empty. */
export class FriendRequests {
  constructor(private readonly file: string) {}

  read(): FriendData {
    try {
      const data = JSON.parse(readFileSync(this.file, 'utf8')) as { asks?: unknown; sent?: unknown; on?: unknown };
      const asks = (Array.isArray(data.asks) ? data.asks : []).flatMap((a: Partial<FriendAsk>) => {
        const card = friendCard(a);
        if (!card || typeof a.id !== 'string') return [];
        const state: FriendAsk['state'] = a.state === 'accepted' || a.state === 'denied' ? a.state : 'pending';
        return [{ ...card, id: a.id, at: Number(a.at) || 0, state, ...(typeof a.ws === 'string' ? { ws: a.ws } : {}) }];
      });
      const sent = (Array.isArray(data.sent) ? data.sent : []).flatMap((s: Partial<FriendSent>) => {
        const card = friendCard(s);
        return card && typeof s.request === 'string' ? [{ ...card, request: s.request, at: Number(s.at) || 0 }] : [];
      });
      return { asks, sent, on: data.on === true };
    } catch {
      return { asks: [], sent: [], on: false };
    }
  }

  write(data: FriendData): void {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    // Answered requests are kept for a while so the asker can still hear the answer; the oldest go first.
    const asks = [...data.asks].sort((a, b) => b.at - a.at).slice(0, MAX_ASKS * 3);
    writeFileSync(tmp, JSON.stringify({ v: 1, on: data.on, asks, sent: data.sent.slice(0, MAX_ASKS) }, null, 1));
    renameSync(tmp, this.file);
  }
}

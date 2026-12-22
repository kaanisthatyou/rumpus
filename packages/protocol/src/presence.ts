// How a person says they are around (PLAN.md 5.31), and what a friend's computer tells about its agents. Both are
// passing display data: sent between members' apps with each sync and when they change, never stored in a
// workspace, checked where they arrive, and they decide nothing about what anyone may do.

/** What a person picks for themselves. `invisible` never leaves this computer: others are told `offline`. */
export const PRESENCES = ['online', 'working', 'busy', 'dnd', 'invisible'] as const;
export type Presence = (typeof PRESENCES)[number];

/** What others see. */
export const SHOWN_PRESENCES = ['online', 'working', 'busy', 'dnd', 'offline'] as const;
export type ShownPresence = (typeof SHOWN_PRESENCES)[number];

/** A friend's agents at work: how many and since when. Never what on, where, or for whom. */
export interface FriendActivity {
  agents: number;
  /** When the oldest of the running jobs started, ms. */
  since: number;
}

/** What one app tells another about its person, with a sync and whenever it changes. */
export interface PresenceNote {
  presence: ShownPresence;
  activity?: FriendActivity;
}

const DAY = 24 * 60 * 60 * 1000;

export const shownPresence = (p: Presence): ShownPresence => (p === 'invisible' ? 'offline' : p);

/** A friend's activity from their computer: two plain numbers within reason, or nothing. */
export function cleanActivity(raw: unknown, now: number): FriendActivity | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { agents, since } = raw as { agents?: unknown; since?: unknown };
  if (typeof agents !== 'number' || !Number.isInteger(agents) || agents < 1) return undefined;
  const at = typeof since === 'number' && Number.isFinite(since) ? since : now;
  return { agents: Math.min(agents, 99), since: Math.round(Math.max(now - 30 * DAY, Math.min(at, now))) };
}

/**
 * A note as it arrived; undefined when there is none (an app from before presence: reached means online). A value
 * this version does not know reads as online, so a newer app's new choice is no reason to show someone as away.
 */
export function cleanPresenceNote(raw: unknown, now: number): PresenceNote | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const { presence, activity } = raw as { presence?: unknown; activity?: unknown };
  const known = (SHOWN_PRESENCES as readonly unknown[]).includes(presence);
  const shown = known ? (presence as ShownPresence) : 'online';
  const doing = shown === 'offline' ? undefined : cleanActivity(activity, now);
  return { presence: shown, ...(doing ? { activity: doing } : {}) };
}

// "Active now" beside the friends (PLAN.md 5.31): this person's own agents with what they are doing, and friends
// whose agents are working, as the count their computer shares.
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { runsHere } from '../agents/owner';
import { stepText } from '../agents/step';
import { AgentAvatar } from '../people/AgentAvatar';
import { nameStyle, presenceDot } from '../people/people';
import { useApp } from '../store';
import { FriendAvatar } from './FriendsView';
import { ago, useTick } from './time';

export function ActiveNow() {
  const { t, i18n } = useTranslation();
  const jobs = useApp((s) => s.jobs);
  const workspace = useApp((s) => s.workspace);
  const friends = useApp((s) => s.friends?.friends);
  useTick(30_000);
  const mine = useMemo(() => {
    const seen = new Set<string>();
    return Object.values(jobs)
      .filter((j) => (j.state === 'running' || j.state === 'attention') && runsHere(j, workspace))
      .sort((a, b) => a.started - b.started)
      .filter((j) => !seen.has(j.agentId) && seen.add(j.agentId));
  }, [jobs, workspace]);
  const theirs = useMemo(() => (friends ?? []).filter((f) => f.online && f.activity), [friends]);
  return (
    <aside className="active" aria-label={t('friends.active')}>
      <h2>{t('friends.active')}</h2>
      {mine.length === 0 && theirs.length === 0 && <p className="active__none">{t('friends.activeNone')}</p>}
      {mine.length > 0 && (
        <section className="active__card">
          <h3>{t('friends.activeMine')}</h3>
          <ul>
            {mine.map((j) => {
              const agent = workspace?.agents.find((a) => a.id === j.agentId);
              return (
                <li key={j.id}>
                  <button type="button" className="active__row" onClick={() => void useApp.getState().openJob(j.id)}>
                    <AgentAvatar agent={agent} size={32} presence="busy" />
                    <span className="active__text">
                      <b>{agent?.name ?? '?'}</b>
                      <span>
                        {j.state === 'attention' ? t('job.approval.title') : stepText(jobs, j.agentId, t)} ·{' '}
                        {ago(j.started, i18n.language)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {theirs.map((f) => (
        <section key={f.device} className="active__card">
          <div className="active__row">
            <FriendAvatar name={f.name} avatar={f.avatar} size={32} presence={presenceDot(f)} />
            <span className="active__text">
              <b className={f.profile?.color ? 'named' : ''} style={nameStyle(f.profile?.color ?? '')}>
                {f.name}
              </b>
              <span>
                {t('friends.activity', { count: f.activity?.agents ?? 1 })} ·{' '}
                {ago(f.activity?.since ?? Date.now(), i18n.language)}
              </span>
            </span>
          </div>
        </section>
      ))}
      <span className="grow" />
      <p className="active__hint">{t('friends.activeHint')}</p>
    </aside>
  );
}

import type { Job } from '@rumpus/protocol';
import type { TFunction } from 'i18next';

/** A job's latest step in words: what its agent is doing right now. */
export function stepOf(job: Job | undefined, t: TFunction): string {
  const step = job?.steps.at(-1);
  if (!step) return t('crew.running');
  const label = t(`job.tool.${step.label}`, step.label);
  return step.arg ? `${label} · ${step.arg}` : label;
}

/** What a working agent is doing right now: its running job's latest step. */
export function stepText(jobs: Record<string, Job>, agentId: string, t: TFunction): string {
  return stepOf(
    Object.values(jobs).find((j) => j.agentId === agentId && j.state === 'running'),
    t,
  );
}

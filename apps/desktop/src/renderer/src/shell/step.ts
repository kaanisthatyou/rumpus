import type { Job } from '@rumpus/protocol';
import type { TFunction } from 'i18next';

/** What a working agent is doing right now: its running job's latest step. */
export function stepText(jobs: Record<string, Job>, agentId: string, t: TFunction): string {
  const job = Object.values(jobs).find((j) => j.agentId === agentId && j.state === 'running');
  const step = job?.steps.at(-1);
  if (!step) return t('crew.running');
  const label = t(`job.tool.${step.label}`, step.label);
  return step.arg ? `${label} · ${step.arg}` : label;
}

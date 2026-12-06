// An agent's face: the picture its owner gave it, else its line icon (a specialist's own, or the terminal).
import type { Agent } from '@rumpus/protocol';
import { Avatar } from '@rumpus/ui';
import { useState } from 'react';
import { specialistIcon } from '../agents/SpecialistDialog';
import { useFace } from './people';

export function AgentAvatar({
  agent,
  size = 32,
  presence,
  play,
}: {
  agent: Pick<Agent, 'specialty' | 'avatar'> | undefined;
  size?: number;
  presence?: 'on' | 'busy' | 'off' | undefined;
  /** Plays a moving picture whatever the pointer does (an open card). */
  play?: boolean;
}) {
  const [over, setOver] = useState(false);
  const src = useFace(agent?.avatar, play ?? over);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the pointer only starts a moving picture; nothing to operate
    <span className="face" onMouseEnter={() => setOver(true)} onMouseLeave={() => setOver(false)}>
      <Avatar
        name=""
        icon={agent?.specialty ? specialistIcon(agent) : 'terminal'}
        size={size}
        src={src}
        {...(presence ? { presence } : {})}
      />
    </span>
  );
}

// Settings → Instructions: the editable layers of what agents are told (PLAN.md 5.14).
import type { InstructionLayers } from '@rumpus/protocol';
import { Button, Chip } from '@rumpus/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { core } from '../rpc';
import { useApp } from '../store';

export function InstructionsPanel() {
  const { t } = useTranslation();
  const agents = useApp((s) => s.workspace?.agents ?? []);
  const flash = useApp((s) => s.flash);
  const [layers, setLayers] = useState<InstructionLayers>();
  const [worker, setWorker] = useState('');
  const [workspace, setWorkspace] = useState('');
  const [agentId, setAgentId] = useState(agents[0]?.id ?? '');
  const [preview, setPreview] = useState('');

  const apply = (l: InstructionLayers) => {
    setLayers(l);
    setWorker(l.worker.text);
    setWorkspace(l.workspace);
  };

  useEffect(() => {
    void core.call('instructions.get').then((l) => {
      setLayers(l);
      setWorker(l.worker.text);
      setWorkspace(l.workspace);
    });
  }, []);

  // The preview follows the saved layers.
  const version = layers ? `${layers.worker.text}\u0000${layers.workspace}` : '';
  useEffect(() => {
    if (!agentId || !version) return;
    void core
      .call('instructions.preview', { agentId })
      .then(setPreview)
      .catch(() => setPreview(''));
  }, [agentId, version]);

  if (!layers) return null;
  const vars = layers.variables.map((v) => `{${v}}`).join(', ');
  const save = async (layer: 'worker' | 'workspace', text: string) => {
    apply(await core.call('instructions.save', { layer, text }));
    flash(t('instructions.saved'));
  };

  return (
    <div className="stack instructions">
      <section className="set">
        <h4>{t('instructions.core')}</h4>
        <p className="muted">{t('instructions.coreHint')}</p>
        <pre className="instructions__core l-selectable">{layers.core}</pre>
      </section>

      <section className="set">
        <h4>
          {t('instructions.worker')}{' '}
          <Chip>{layers.worker.isDefault ? t('instructions.isDefault') : t('instructions.edited')}</Chip>
        </h4>
        <p className="muted">{t('instructions.workerHint')}</p>
        {layers.worker.defaultChanged && (
          <p className="instructions__warn">
            {t('instructions.defaultChanged')}{' '}
            <Button size="sm" onClick={async () => apply(await core.call('instructions.reset', { layer: 'worker' }))}>
              {t('instructions.takeDefault')}
            </Button>
          </p>
        )}
        <textarea
          className="l-input instructions__text"
          value={worker}
          aria-label={t('instructions.worker')}
          onChange={(e) => setWorker(e.target.value)}
        />
        <p className="l-field__hint">{t('instructions.variables', { list: vars })}</p>
        <div className="instructions__bar">
          {!layers.worker.isDefault && (
            <Button
              variant="quiet"
              onClick={async () => apply(await core.call('instructions.reset', { layer: 'worker' }))}
            >
              {t('instructions.reset')}
            </Button>
          )}
          <Button
            variant="primary"
            disabled={worker === layers.worker.text}
            onClick={() => void save('worker', worker)}
          >
            {t('instructions.save')}
          </Button>
        </div>
      </section>

      <section className="set">
        <h4>{t('instructions.workspace')}</h4>
        <p className="muted">{t('instructions.workspaceHint')}</p>
        <textarea
          className="l-input instructions__text"
          value={workspace}
          aria-label={t('instructions.workspace')}
          onChange={(e) => setWorkspace(e.target.value)}
        />
        <div className="instructions__bar">
          <Button
            variant="primary"
            disabled={workspace === layers.workspace}
            onClick={() => void save('workspace', workspace)}
          >
            {t('instructions.save')}
          </Button>
        </div>
      </section>

      <section className="set">
        <h4>{t('instructions.preview')}</h4>
        <p className="muted">{t('instructions.previewHint')}</p>
        {agents.length === 0 ? (
          <p className="muted">{t('instructions.noAgent')}</p>
        ) : (
          <>
            <select
              className="instructions__agent"
              value={agentId}
              aria-label={t('instructions.preview')}
              onChange={(e) => setAgentId(e.target.value)}
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · @{a.handle}
                </option>
              ))}
            </select>
            <pre className="instructions__core l-selectable">{preview}</pre>
          </>
        )}
      </section>
    </div>
  );
}

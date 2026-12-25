// Settings → Storage: where the open workspace's files are kept on this computer, and where a download goes.
import { Button, Chip, Icon } from '@rumpus/ui';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { core, RpcError } from '../rpc';
import { useApp } from '../store';
import { loadDepot, sizeText, useFiles } from './state';

async function save(change: { folder?: string; downloads?: string; force?: boolean }): Promise<boolean> {
  const { flash } = useApp.getState();
  const { t } = (await import('../i18n')).default;
  try {
    useFiles.setState({ depot: await core.call('files.setDepot', change) });
    return true;
  } catch (err) {
    const code = err instanceof RpcError ? err.code : 'internal';
    if (code === 'folder_shared' && !change.force) {
      const said = (err as RpcError).message;
      const name = said && said !== code ? said : t('shell.workspace');
      useApp.setState({
        confirm: {
          title: t('files.shared.title'),
          body: t('files.shared.body', { name }),
          action: t('files.shared.use'),
          icon: 'folder',
          run: () => save({ ...change, force: true }),
        },
      });
      return false;
    }
    flash(t(`errors.${code}`, t('errors.internal')));
    return false;
  }
}

function Folder({
  path,
  note,
  onPick,
  onReset,
}: {
  path: string;
  note?: string;
  onPick: (dir: string) => void;
  onReset?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="folder">
      <div className="folder__path l-card">
        <Icon name="folder" />
        <span className="l-mono l-selectable">{path}</span>
        {note && <Chip>{note}</Chip>}
      </div>
      <div className="folder__actions">
        <Button
          icon="folder"
          onClick={async () => {
            const dir = await window.rumpus.shell.pickFolder();
            if (dir) onPick(dir);
          }}
        >
          {t('common.change')}
        </Button>
        {onReset && (
          <Button variant="quiet" onClick={onReset}>
            {t('common.useDefault')}
          </Button>
        )}
      </div>
    </div>
  );
}

export function StoragePanel() {
  const { t } = useTranslation();
  const depot = useFiles((s) => s.depot);
  const ws = useApp((s) => s.workspace);
  useEffect(() => void loadDepot(), []);
  if (!depot || !ws) return null;
  const name = ws.kind === 'team' ? ws.name : t('shell.workspace');
  return (
    <div className="stack">
      <p className="muted">{t('files.storage.of', { name })}</p>
      <section className="set">
        <h4>{t('files.storage.folder')}</h4>
        <Folder
          path={depot.folder}
          {...(depot.isDefault ? { note: t('launcher.data.isDefault') } : { onReset: () => void save({ folder: '' }) })}
          onPick={(folder) => void save({ folder })}
        />
        <p className="muted">{t('files.storage.folderHint')}</p>
        <Button variant="quiet" icon="external" onClick={() => void window.rumpus.shell.openFolder(depot.folder)}>
          {t('files.storage.open')}
        </Button>
      </section>
      <section className="set">
        <h4>{t('files.storage.downloads')}</h4>
        <Folder
          path={depot.downloads || depot.folder}
          {...(depot.downloads
            ? { onReset: () => void save({ downloads: '' }) }
            : { note: t('files.storage.sameFolder') })}
          onPick={(downloads) => void save({ downloads })}
        />
      </section>
      <section className="set">
        <h4>{t('files.storage.used')}</h4>
        <p>{t('files.storage.usedText', { count: depot.count, used: sizeText(depot.bytes) })}</p>
      </section>
    </div>
  );
}

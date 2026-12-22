// A workspace's right-click menu in the rail (PLAN.md 5.30): opening it, reading it, muting it, how it looks, and
// for a team inviting and deleting. What changes how it looks is there only for whoever may change it.
import type { WorkspaceSlot, WorkspaceSummary } from '@rumpus/protocol';
import type { TFunction } from 'i18next';
import type { MouseEvent } from 'react';
import { takePicture, workspaceTitle } from '../people/people';
import { askPicture } from '../people/pictures';
import { core } from '../rpc';
import { type MenuItem, useApp } from '../store';
import { menuAt, tidy } from './ContextMenu';
import { askDeleteWorkspace } from './WorkspaceDialog';

/** What needs the workspace on screen (its dialogs): opens it first. */
async function inside(id: string, then: () => void | Promise<void>): Promise<void> {
  await useApp.getState().openWorkspace(id);
  if (useApp.getState().workspace?.id === id) await then();
}

async function pick(id: string, slot: WorkspaceSlot): Promise<void> {
  await takePicture(await askPicture(), slot, (data) => useApp.getState().setWorkspacePicture(slot, data, id));
  // A menu has no line for an error: a refused picture is told in the workspace's dialog, where another can be picked.
  const { error } = useApp.getState();
  if (error !== 'picture_type' && error !== 'picture_too_large') return;
  await inside(id, () => useApp.setState({ workspaceDialog: true, error }));
}

export function workspaceMenu(t: TFunction, w: WorkspaceSummary): MenuItem[] {
  const app = useApp.getState();
  const { id } = w;
  const open = app.workspace?.id === id ? app.workspace : undefined;
  if (w.state === 'denied') {
    return [{ label: t('wsForm.delete'), icon: 'trash', danger: true, run: () => askDeleteWorkspace(t, w) }];
  }
  const muted = app.settings?.mutedWorkspaces?.includes(id) === true;
  const news = open ? Object.keys(app.unread).length > 0 : app.activity[id] === true;
  const team = w.kind === 'team' && !w.friend;
  const manage = w.manage === true && !w.friend;
  return tidy([
    ...(open ? [] : [{ label: t('groups.open'), icon: 'external' as const, run: () => void app.openWorkspace(id) }]),
    ...(news ? [{ label: t('groups.markRead'), icon: 'check' as const, run: () => void app.readWorkspace(id) }] : []),
    {
      label: t(muted ? 'wsMenu.unmute' : 'wsMenu.mute'),
      icon: muted ? 'bell' : 'bellOff',
      run: () => void app.muteWorkspace(id, !muted),
    },
    { rule: true },
    ...(manage
      ? [
          { label: t('wsMenu.icon'), icon: 'image' as const, run: () => void pick(id, 'icon') },
          ...(w.icon
            ? [{ label: t('wsMenu.iconRemove'), run: () => void app.setWorkspacePicture('icon', null, id) }]
            : []),
          { label: t('wsMenu.banner'), icon: 'panelTop' as const, run: () => void pick(id, 'banner') },
          ...(open?.banner
            ? [{ label: t('wsMenu.bannerRemove'), run: () => void app.setWorkspacePicture('banner', null, id) }]
            : []),
          {
            label: t('wsMenu.edit'),
            icon: 'pencil' as const,
            run: () => void inside(id, () => useApp.setState({ workspaceDialog: true })),
          },
          { rule: true as const },
        ]
      : []),
    ...(team && manage
      ? [
          {
            label: t('wsMenu.invite'),
            icon: 'userPlus' as const,
            run: () => void inside(id, () => useApp.setState({ inviteOpen: true })),
          },
          {
            // The invite dialog's own first choices: an editor, a day. An admin still approves whoever uses it.
            label: t('wsMenu.copyInvite'),
            icon: 'link' as const,
            run: () =>
              void inside(id, async () => {
                const made = await useApp.getState().createInvite('editor', 24);
                if (!made) return;
                await window.rumpus.shell.copy(made.link);
                useApp.getState().flash(t('wsMenu.inviteCopied'));
              }),
          },
          { rule: true as const },
        ]
      : []),
    ...(team
      ? [{ label: t('wsForm.delete'), icon: 'trash' as const, danger: true, run: () => askDeleteWorkspace(t, w) }]
      : []),
  ]);
}

/** Opens the menu where the pointer (or the focused icon) is, with what this person may do as the core knows it now. */
export function openWorkspaceMenu(e: MouseEvent<HTMLElement>, t: TFunction, w: WorkspaceSummary): void {
  if (w.state === 'joining') return;
  e.preventDefault();
  const at = menuAt(e);
  void core
    .call('workspaces.list', undefined)
    .catch(() => [] as WorkspaceSummary[])
    .then((list) => {
      const now = list.find((x) => x.id === w.id) ?? w;
      const name = now.friend?.name ?? workspaceTitle(t, now);
      useApp.setState({
        menu: { ...at, label: t('groups.menuOf', { name }), items: workspaceMenu(t, now) },
        profileCard: undefined,
      });
    });
}

import {
  AGENT_MODES,
  type Agent,
  type AgentAccess,
  type AgentMode,
  type CardDraft,
  type CliKind,
  DEFAULT_ACCESS,
  type InstructionLayers,
  LORE_LIMITS,
  type LoreEntry,
  SUMMARY_STYLES,
  type SummaryStyle,
} from '@rumpus/protocol';
import { Button, IconButton, Segmented, Switch, TextField } from '@rumpus/ui';
import type { TFunction } from 'i18next';
import { motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ErrorLine } from '../parts';
import { usePicture } from '../people/people';
import { core } from '../rpc';
import { useApp } from '../store';
import { cardText, type ReadCard, readCardFile, readCardText, saveCardFile } from './cardFiles';
import { FolderField, ModelField, SpareField, spareOf, TraitPicker } from './fields';
import './agentform.css';

/** CLIs Rumpus can run jobs with today. */
export const RUNNABLE: CliKind[] = ['claude-code', 'codex', 'antigravity'];

/** Asks before an agent is deleted: one stray click on the dialog's button deleted one once (2026-11-30). */
export function askDeleteAgent(agent: Agent, t: TFunction): void {
  useApp.setState({
    confirm: {
      title: t('agentForm.deleteTitle', { handle: agent.handle }),
      body: t('agentForm.deleteBody'),
      action: t('agentForm.deleteAction'),
      run: () => useApp.getState().deleteAgent(agent.id),
    },
    error: undefined,
  });
}

export const slug = (name: string) =>
  name
    .toLocaleLowerCase('tr')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);

const DEFAULT_NAMES: Partial<Record<CliKind, string>> = {
  'claude-code': 'Claude',
  codex: 'Codex',
  antigravity: 'Gemini',
};

/** The form's four parts (PLAN.md 5.28): who it is and what it may do, how it sounds, what it knows, how it works. */
type Tab = 'identity' | 'character' | 'knowledge' | 'working';
const TABS: readonly Tab[] = ['identity', 'character', 'knowledge', 'working'];

/** One knowledge book entry as the form edits it: the keys as typed, split on save. */
interface LoreRow {
  id: number;
  keys: string;
  text: string;
  on: boolean;
}

let rowIds = 0;
const toRows = (lore: readonly LoreEntry[] | undefined): LoreRow[] =>
  (lore ?? []).map((e) => ({ id: ++rowIds, keys: e.keys.join(', '), text: e.text, on: e.on }));
const fromRows = (rows: readonly LoreRow[]): LoreEntry[] =>
  rows
    .map((r) => ({
      keys: r.keys
        .split(',')
        .map((k) => k.trim().slice(0, LORE_LIMITS.key))
        .filter(Boolean)
        .slice(0, LORE_LIMITS.keys),
      text: r.text.trim().slice(0, LORE_LIMITS.text),
      on: r.on,
    }))
    .filter((e) => e.keys.length > 0 && e.text);

export function AgentDialog() {
  const { t } = useTranslation();
  const target = useApp((s) => s.agentDialog);
  const close = useCallback(() => useApp.getState().openAgentDialog(undefined), []);
  const clis = useApp((s) => s.clis);
  const saveAgent = useApp((s) => s.saveAgent);
  const existing: Agent | undefined = target && target !== 'new' && 'id' in target ? target : undefined;
  const available = useMemo(
    () => (clis ?? []).filter((c) => RUNNABLE.includes(c.kind) && c.state !== 'missing').map((c) => c.kind),
    [clis],
  );
  const initialKind: CliKind =
    existing?.kind ??
    (target && target !== 'new' && 'kind' in target ? target.kind : undefined) ??
    available[0] ??
    'claude-code';

  const [tab, setTab] = useState<Tab>('identity');
  const [kind, setKind] = useState<CliKind>(initialKind);
  const [name, setName] = useState(existing?.name ?? DEFAULT_NAMES[initialKind] ?? '');
  const [handle, setHandle] = useState(existing?.handle ?? slug(DEFAULT_NAMES[initialKind] ?? ''));
  const [handleTouched, setHandleTouched] = useState(Boolean(existing));
  const [folder, setFolder] = useState(existing?.folder ?? '');
  const [mode, setMode] = useState<AgentMode>(existing?.mode ?? 'read');
  const [model, setModel] = useState(existing?.model ?? '');
  const [instructions, setInstructions] = useState(existing?.instructions ?? '');
  const [traits, setTraits] = useState<string[]>(existing?.traits ?? []);
  const [access, setAccess] = useState<AgentAccess>(existing?.access ?? DEFAULT_ACCESS);
  const [account, setAccount] = useState(existing?.account ?? '');
  const [spare, setSpare] = useState<string | undefined>(existing?.spare);
  const [fresh, setFresh] = useState(existing?.fresh ?? false);
  const [nudges, setNudges] = useState(existing?.nudges === true);
  const [talk, setTalk] = useState(existing?.talk === true);
  const [summary, setSummary] = useState<SummaryStyle>(existing?.summary ?? 'work');
  const [ownTemplate, setOwnTemplate] = useState(Boolean(existing?.template?.trim()));
  const [template, setTemplate] = useState(existing?.template ?? '');
  const [greeting, setGreeting] = useState(existing?.greeting ?? '');
  const [examples, setExamples] = useState(existing?.examples ?? '');
  const [lore, setLore] = useState<LoreRow[]>(() => toRows(existing?.lore));
  // A card read into the form: its note and its picture wait for Save.
  const [card, setCard] = useState<{ note: string; picture?: string }>();
  const [importing, setImporting] = useState(false);
  const [pasted, setPasted] = useState('');
  const [badCard, setBadCard] = useState(false);
  const [copied, setCopied] = useState(false);
  const [layers, setLayers] = useState<InstructionLayers>();
  const [preview, setPreview] = useState<string>();
  const allAccounts = useApp((s) => s.accounts);
  const accounts = useMemo(() => allAccounts.filter((a) => a.kind === kind), [allAccounts, kind]);
  const team = useApp((s) => s.workspace?.kind === 'team');
  const taken = useApp((s) => s.workspace);
  const picture = usePicture(existing?.avatar);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  // The workspace's template: the starting text of an own one, and whether it still says `{summary}`.
  useEffect(() => {
    if (tab !== 'working' || layers) return;
    void core
      .call('instructions.get')
      .then(setLayers)
      .catch(() => {});
  }, [tab, layers]);

  if (!target) return null;
  const kinds = existing ? [existing.kind] : available;
  const isTalk = talk && kind === 'claude-code';

  const draft = (): CardDraft => ({
    name: name.trim(),
    handle,
    note: card?.note ?? '',
    traits,
    instructions,
    summary,
    ...(ownTemplate && template.trim() ? { template } : {}),
    greeting,
    examples,
    lore: fromRows(lore),
  });

  /** A card read from a file or the clipboard fills the form; nothing is saved until Save. */
  const take = (read: ReadCard | undefined) => {
    if (!read) {
      setBadCard(true);
      return;
    }
    const d = read.draft;
    const used = new Set([...(taken?.agents ?? []), ...(taken?.advisors ?? [])].map((a) => a.handle));
    const base = d.handle || slug(d.name) || 'agent';
    let free = base;
    for (let n = 2; used.has(free); n += 1) free = `${base.slice(0, 28)}-${n}`;
    setName(d.name);
    setHandle(free);
    setHandleTouched(true);
    setTraits(d.traits);
    setInstructions(d.instructions);
    setSummary(d.summary ?? 'work');
    setOwnTemplate(Boolean(d.template?.trim()));
    setTemplate(d.template ?? '');
    setGreeting(d.greeting);
    setExamples(d.examples);
    setLore(toRows(d.lore));
    setCard({ note: d.note, ...(read.picture ? { picture: read.picture } : {}) });
    setBadCard(false);
    setImporting(false);
    setPasted('');
    setTab('identity');
  };
  const pickFile = async (file: File | undefined) => {
    if (file) take(await readCardFile(file).catch(() => undefined));
  };

  const workspaceTemplate = layers?.worker.text ?? '';
  const summaryIgnored = ownTemplate
    ? !template.includes('{summary}')
    : Boolean(layers) && !workspaceTemplate.includes('{summary}');

  return (
    <motion.div
      className="l-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={(e) => e.target === e.currentTarget && close()}
    >
      <motion.form
        className="l-dialog agentform agentform--tabs"
        role="dialog"
        aria-modal="true"
        aria-label={existing ? t('agentForm.edit') : t('agentForm.new')}
        initial={{ opacity: 0, y: 12, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1, transition: { type: 'spring', stiffness: 460, damping: 34 } }}
        exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.15 } }}
        onDragOver={(e) => {
          if (!existing && e.dataTransfer.types.includes('Files')) e.preventDefault();
        }}
        onDrop={(e) => {
          if (existing) return;
          e.preventDefault();
          void pickFile(e.dataTransfer.files[0]);
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          await saveAgent(
            {
              ...(existing ? { id: existing.id } : {}),
              kind,
              name,
              handle,
              folder,
              mode,
              ...(model.trim() ? { model: model.trim() } : {}),
              ...(account && accounts.some((a) => a.id === account) ? { account } : {}),
              ...spareOf(spare, accounts.some((a) => a.id === account) ? account : '', accounts),
              fresh,
              nudges,
              talk: isTalk,
              instructions,
              traits,
              summary,
              ...(ownTemplate && template.trim() ? { template } : {}),
              ...(greeting.trim() ? { greeting } : {}),
              ...(examples.trim() ? { examples } : {}),
              lore: fromRows(lore),
              ...(team ? { access } : {}),
            },
            card?.picture,
          );
        }}
      >
        <header className="agentform__head">
          <h2>{existing ? t('agentForm.edit') : t('agentForm.new')}</h2>
          <span className="grow" />
          {!existing && kinds.length > 0 && (
            <Button
              variant="quiet"
              icon="upload"
              title={t('agentCard.importHint')}
              onClick={() => {
                setImporting((v) => !v);
                setBadCard(false);
              }}
            >
              {t('agentCard.import')}
            </Button>
          )}
          <IconButton icon="close" label={t('common.close')} onClick={close} />
        </header>
        {importing ? (
          <div className="agentform__body agentcard__import">
            <p className="muted">{t('agentCard.importBody')}</p>
            <input
              ref={fileInput}
              type="file"
              className="l-sr"
              accept=".png,.json,image/png,application/json"
              aria-label={t('agentCard.file')}
              onChange={(e) => void pickFile(e.target.files?.[0])}
            />
            <Button icon="folder" onClick={() => fileInput.current?.click()}>
              {t('agentCard.file')}
            </Button>
            <div className="l-field">
              <label className="l-field__label" htmlFor="card-paste">
                {t('agentCard.paste')}
              </label>
              <textarea
                id="card-paste"
                className="l-input agentform__text"
                value={pasted}
                onChange={(e) => {
                  setPasted(e.target.value);
                  setBadCard(false);
                }}
              />
              <span className={badCard ? 'l-field__error' : 'l-field__hint'}>
                {badCard ? t('agentCard.bad') : t('agentCard.pasteHint')}
              </span>
            </div>
            <div className="row-field">
              <span className="grow" />
              <Button variant="quiet" onClick={() => setImporting(false)}>
                {t('agentForm.cancel')}
              </Button>
              <Button
                variant="primary"
                disabled={!pasted.trim()}
                onClick={async () => take(await readCardText(pasted).catch(() => undefined))}
              >
                {t('agentCard.use')}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {kinds.length > 0 && (
              <div className="specform__tabs">
                <Segmented
                  layoutId="agent-tab"
                  label={existing ? t('agentForm.edit') : t('agentForm.new')}
                  value={tab}
                  onChange={setTab}
                  options={TABS.map((x) => ({
                    value: x,
                    label:
                      x === 'knowledge' && lore.length > 0
                        ? `${t('agentForm.tabs.knowledge')} · ${lore.length}`
                        : t(`agentForm.tabs.${x}`),
                  }))}
                />
              </div>
            )}
            <div className="agentform__body agentform__tabbody">
              {card && (
                <p className="agentcard__note">
                  {t(card.picture ? 'agentCard.loadedPicture' : 'agentCard.loaded')}
                  {card.note.trim() ? ` ${t('agentCard.note', { note: card.note.trim() })}` : ''}
                </p>
              )}
              {kinds.length === 0 ? (
                <p className="muted">{t('agentForm.noCli')}</p>
              ) : tab === 'identity' ? (
                <>
                  <div className="row-field">
                    <span className="row-field__label">{t('agentForm.cli')}</span>
                    <Segmented
                      layoutId="agent-cli"
                      label={t('agentForm.cli')}
                      value={kind}
                      onChange={(k) => {
                        setKind(k);
                        if (!existing && (!name || name === DEFAULT_NAMES[kind])) {
                          const n = DEFAULT_NAMES[k] ?? '';
                          setName(n);
                          if (!handleTouched) setHandle(slug(n));
                        }
                      }}
                      options={kinds.map((k) => ({ value: k, label: t(`agent.kind.${k}`) }))}
                    />
                  </div>
                  <div className="agentform__pair">
                    <TextField
                      label={t('agentForm.name')}
                      value={name}
                      maxLength={40}
                      required
                      onChange={(e) => {
                        setName(e.target.value);
                        if (!handleTouched) setHandle(slug(e.target.value));
                      }}
                    />
                    <TextField
                      label={t('agentForm.handle')}
                      value={handle}
                      maxLength={32}
                      required
                      pattern="[a-z0-9][a-z0-9\-]*"
                      hint={t('agentForm.handleHint', { handle: handle || '…' })}
                      onChange={(e) => {
                        setHandleTouched(true);
                        setHandle(slug(e.target.value));
                      }}
                    />
                  </div>
                  <FolderField value={folder} onChange={setFolder} />
                  {kind === 'claude-code' && (
                    <div className="l-field">
                      <div className="row-field">
                        <Switch checked={talk} onChange={setTalk} label={t('agentForm.talk')} />
                        <span>{t('agentForm.talk')}</span>
                      </div>
                      <span className="l-field__hint">{t('agentForm.talkHint')}</span>
                    </div>
                  )}
                  {!isTalk && (
                    <div className="l-field">
                      <span className="l-field__label">{t('agentForm.mode')}</span>
                      <Segmented
                        layoutId="agent-mode"
                        label={t('agentForm.mode')}
                        value={mode}
                        onChange={setMode}
                        options={AGENT_MODES.map((m) => ({ value: m, label: t(`agentForm.modes.${m}`) }))}
                      />
                      <span className={`l-field__hint ${mode === 'full' ? 'is-warn' : ''}`}>
                        {t(`agentForm.modeHint.${mode}`)}
                      </span>
                    </div>
                  )}
                  {team && (
                    <fieldset className="l-field agentform__access">
                      <legend className="l-field__label">{t('agentForm.access.title')}</legend>
                      <Segmented
                        layoutId="agent-who"
                        label={t('agentForm.access.title')}
                        value={access.who}
                        onChange={(who) => setAccess((a) => ({ ...a, who }))}
                        options={[
                          { value: 'me', label: t('agentForm.access.me') },
                          { value: 'members', label: t('agentForm.access.members') },
                        ]}
                      />
                      {access.who === 'members' && (
                        <>
                          <span className="l-field__label">{t('agentForm.access.maxMode')}</span>
                          <Segmented
                            layoutId="agent-max"
                            label={t('agentForm.access.maxMode')}
                            value={access.maxMode}
                            onChange={(maxMode) => setAccess((a) => ({ ...a, maxMode }))}
                            options={AGENT_MODES.map((m) => ({ value: m, label: t(`agentForm.modes.${m}`) }))}
                          />
                          <div className="row-field">
                            <Switch
                              checked={access.approveOthers}
                              onChange={(approveOthers) => setAccess((a) => ({ ...a, approveOthers }))}
                              label={t('agentForm.access.approve')}
                            />
                            <span>{t('agentForm.access.approve')}</span>
                          </div>
                        </>
                      )}
                      <span className="l-field__hint">{t(`agentForm.access.hint.${access.who}`)}</span>
                    </fieldset>
                  )}
                  {accounts.length > 0 && (
                    <div className="l-field">
                      <label className="l-field__label" htmlFor="agent-account">
                        {t('accounts.agentField')}
                      </label>
                      <select
                        id="agent-account"
                        className="l-input"
                        value={account}
                        onChange={(e) => setAccount(e.target.value)}
                      >
                        <option value="">{t('accounts.default')}</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                      <span className="l-field__hint">{t('accounts.agentHint')}</span>
                    </div>
                  )}
                  <SpareField
                    id="agent-spare"
                    account={account}
                    accounts={accounts}
                    value={spare}
                    onChange={setSpare}
                  />
                  <ModelField
                    id="agent-model"
                    kind={kind}
                    account={accounts.some((a) => a.id === account) ? account : ''}
                    value={model}
                    onChange={setModel}
                  />
                </>
              ) : tab === 'character' ? (
                <>
                  <TraitPicker value={traits} onChange={setTraits} />
                  <div className="l-field">
                    <label className="l-field__label" htmlFor="agent-instructions">
                      {t('agentForm.instructions')}
                    </label>
                    <textarea
                      id="agent-instructions"
                      className="l-input agentform__text agentform__text--tall"
                      value={instructions}
                      maxLength={20000}
                      onChange={(e) => setInstructions(e.target.value)}
                    />
                    <span className="l-field__hint">{t('agentForm.instructionsHint')}</span>
                  </div>
                  <div className="l-field">
                    <label className="l-field__label" htmlFor="agent-examples">
                      {t('agentForm.examples')}
                    </label>
                    <textarea
                      id="agent-examples"
                      className="l-input agentform__text"
                      value={examples}
                      maxLength={4000}
                      placeholder={t('agentForm.examplesPlaceholder')}
                      onChange={(e) => setExamples(e.target.value)}
                    />
                    <span className="l-field__hint">{t('agentForm.examplesHint')}</span>
                  </div>
                  <div className="l-field">
                    <label className="l-field__label" htmlFor="agent-greeting">
                      {t('agentForm.greeting')}
                    </label>
                    <textarea
                      id="agent-greeting"
                      className="l-input agentform__text agentform__text--short"
                      value={greeting}
                      maxLength={2000}
                      onChange={(e) => setGreeting(e.target.value)}
                    />
                    <span className="l-field__hint">
                      {t(existing ? 'agentForm.greetingHintSaved' : 'agentForm.greetingHint')}
                    </span>
                  </div>
                </>
              ) : tab === 'knowledge' ? (
                <LoreEditor rows={lore} onChange={setLore} />
              ) : (
                <>
                  {!isTalk && !existing?.specialty && (
                    <div className="l-field">
                      <span className="l-field__label">{t('agentForm.summary')}</span>
                      <Segmented
                        layoutId="agent-summary"
                        label={t('agentForm.summary')}
                        value={summary}
                        onChange={setSummary}
                        options={SUMMARY_STYLES.map((s) => ({ value: s, label: t(`agentForm.summaries.${s}`) }))}
                      />
                      <span className={`l-field__hint ${summaryIgnored ? 'is-warn' : ''}`}>
                        {summaryIgnored ? t('agentForm.summaryIgnored') : t(`agentForm.summaryHint.${summary}`)}
                      </span>
                    </div>
                  )}
                  {!isTalk && (
                    <div className="l-field">
                      <span className="l-field__label">{t('agentForm.template')}</span>
                      <Segmented
                        layoutId="agent-template"
                        label={t('agentForm.template')}
                        value={ownTemplate ? 'own' : 'shared'}
                        onChange={(v) => {
                          const own = v === 'own';
                          setOwnTemplate(own);
                          if (own && !template.trim() && workspaceTemplate) setTemplate(workspaceTemplate);
                        }}
                        options={[
                          { value: 'shared', label: t('agentForm.templateShared') },
                          { value: 'own', label: t('agentForm.templateOwn') },
                        ]}
                      />
                      {ownTemplate && (
                        <textarea
                          className="l-input agentform__text agentform__text--tall l-mono"
                          aria-label={t('agentForm.templateOwn')}
                          value={template}
                          maxLength={20000}
                          onChange={(e) => setTemplate(e.target.value)}
                        />
                      )}
                      <span className="l-field__hint">
                        {t(ownTemplate ? 'agentForm.templateOwnHint' : 'agentForm.templateSharedHint')}{' '}
                        <Button
                          size="sm"
                          variant="quiet"
                          onClick={() => {
                            close();
                            useApp.setState({ settingsTab: 'instructions' });
                          }}
                        >
                          {t('agentForm.openInstructions')}
                        </Button>
                      </span>
                    </div>
                  )}
                  <div className="l-field">
                    <div className="row-field">
                      <Switch checked={fresh} onChange={setFresh} label={t('agentForm.fresh')} />
                      <span>{t('agentForm.fresh')}</span>
                    </div>
                    <span className="l-field__hint">{t('agentForm.freshHint')}</span>
                  </div>
                  <div className="l-field">
                    <div className="row-field">
                      <Switch checked={nudges} onChange={setNudges} label={t('agentForm.nudges')} />
                      <span>{t('agentForm.nudges')}</span>
                    </div>
                    <span className="l-field__hint">{t('agentForm.nudgesHint')}</span>
                  </div>
                  {existing && (
                    <div className="l-field">
                      <div className="row-field">
                        <span className="l-field__label grow">{t('agentForm.preview')}</span>
                        <Button
                          variant="quiet"
                          icon="eye"
                          onClick={async () =>
                            setPreview(
                              preview === undefined
                                ? await core.call('instructions.preview', { agentId: existing.id }).catch(() => '')
                                : undefined,
                            )
                          }
                        >
                          {preview === undefined ? t('agentForm.previewShow') : t('agentForm.previewHide')}
                        </Button>
                      </div>
                      {preview !== undefined && <pre className="instructions__core l-selectable">{preview}</pre>}
                      <span className="l-field__hint">{t('agentForm.previewHint')}</span>
                    </div>
                  )}
                </>
              )}
              <ErrorLine />
            </div>
          </>
        )}
        <footer className="agentform__foot">
          {existing ? (
            <Button variant="danger" icon="close" onClick={() => askDeleteAgent(existing, t)}>
              {t('agentForm.delete')}
            </Button>
          ) : (
            <span />
          )}
          {existing && (
            <>
              <Button
                variant="quiet"
                icon="download"
                title={t('agentCard.saveHint')}
                onClick={() => void saveCardFile(draft(), picture)}
              >
                {t('agentCard.save')}
              </Button>
              <IconButton
                icon={copied ? 'check' : 'copy'}
                label={copied ? t('common.copied') : t('agentCard.copy')}
                onClick={async () => {
                  await window.rumpus.shell.copy(cardText(draft()));
                  setCopied(true);
                }}
              />
            </>
          )}
          <span className="grow" />
          <Button variant="quiet" onClick={close}>
            {t('agentForm.cancel')}
          </Button>
          <Button type="submit" variant="primary" disabled={importing || kinds.length === 0 || !name.trim() || !handle}>
            {t('agentForm.save')}
          </Button>
        </footer>
      </motion.form>
    </motion.div>
  );
}

/** The knowledge book: notes the agent gets in a turn only when one of their keys is in it. */
function LoreEditor({ rows, onChange }: { rows: LoreRow[]; onChange: (rows: LoreRow[]) => void }) {
  const { t } = useTranslation();
  const set = (id: number, patch: Partial<LoreRow>) =>
    onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <div className="lore">
      <p className="muted">{t('agentForm.lore.hint', { count: LORE_LIMITS.perTurn })}</p>
      {rows.length === 0 && <p className="lore__empty">{t('agentForm.lore.empty')}</p>}
      {rows.map((r, i) => (
        <fieldset key={r.id} className="lore__entry">
          <legend className="l-sr">{t('agentForm.lore.entry', { n: i + 1 })}</legend>
          <div className="row-field">
            <TextField
              label={t('agentForm.lore.keys')}
              value={r.keys}
              maxLength={LORE_LIMITS.keys * (LORE_LIMITS.key + 2)}
              placeholder={t('agentForm.lore.keysPlaceholder')}
              onChange={(e) => set(r.id, { keys: e.target.value })}
            />
            <Switch checked={r.on} onChange={(on) => set(r.id, { on })} label={t('agentForm.lore.on')} />
            <IconButton
              icon="trash"
              label={t('agentForm.lore.remove')}
              onClick={() => onChange(rows.filter((x) => x.id !== r.id))}
            />
          </div>
          <textarea
            className="l-input agentform__text agentform__text--short"
            aria-label={t('agentForm.lore.text')}
            placeholder={t('agentForm.lore.text')}
            value={r.text}
            maxLength={LORE_LIMITS.text}
            onChange={(e) => set(r.id, { text: e.target.value })}
          />
        </fieldset>
      ))}
      <div className="row-field">
        <Button
          icon="plus"
          disabled={rows.length >= LORE_LIMITS.entries}
          onClick={() => onChange([...rows, { id: ++rowIds, keys: '', text: '', on: true }])}
        >
          {t('agentForm.lore.add')}
        </Button>
        <span className="l-mono muted">
          {t('agentForm.lore.count', { count: rows.length, max: LORE_LIMITS.entries })}
        </span>
      </div>
    </div>
  );
}

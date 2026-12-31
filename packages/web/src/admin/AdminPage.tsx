import {
  cleanText,
  GAME_IDS,
  type GameId,
  PROMPT_RULES,
  type Prompt,
  type PromptKind,
} from '@mattbox/game';
import { type FormEvent, useEffect, useState } from 'react';
import { GAME_INFO } from '../games';
import { PromptForm } from './PromptForm';
import { TickedBar } from './TickedBar';
import { useAdmin } from './useAdmin';

type Filter = 'all' | PromptKind | 'off';
const FILTERS: Record<Filter, string> = {
  all: 'All',
  normal: 'Normal rounds',
  final: 'Final',
  off: 'Switched off',
};
const EMPTY: Prompt = { text: '', kind: 'normal', enabled: true };

function matches({ text, kind, enabled }: Prompt, filter: Filter, search: string): boolean {
  if (!text.toLowerCase().includes(search.trim().toLowerCase())) return false;
  if (filter === 'off') return !enabled;
  return filter === 'all' || (enabled && kind === filter);
}

export function AdminPage() {
  const admin = useAdmin();
  const { online, busy, expired, game, prompts, problem, saved, logIn, open } = admin;
  const hasAny = Object.keys(prompts).length > 0;
  return (
    <main className="admin">
      <h1>Mattbox prompts</h1>
      {(expired || !hasAny) && <LogIn busy={busy} onLogIn={logIn} />}
      {hasAny && !expired && (
        <nav className="admin-games" aria-label="Games">
          {GAME_IDS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === game}
              disabled={busy}
              onClick={() => open(id)}
            >
              {GAME_INFO[id].name}
            </button>
          ))}
        </nav>
      )}
      {/* Hidden rather than taken away, so that nothing half-typed is lost. */}
      {GAME_IDS.map((id) => {
        const list = prompts[id];
        return (
          list && (
            <div key={id} hidden={expired || id !== game}>
              <PromptList
                {...{ busy, saved }}
                game={id}
                prompts={list}
                onSave={admin.save}
                onSwitch={admin.switchMany}
              />
            </div>
          )
        );
      })}
      {!online && (
        <p className="toast" role="status">
          Connecting…
        </p>
      )}
      {online && problem && (
        <p className="toast toast-problem" role="alert">
          {problem}
        </p>
      )}
    </main>
  );
}

function LogIn({ busy, onLogIn }: { busy: boolean; onLogIn: (password: string) => void }) {
  const [password, setPassword] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onLogIn(password);
  };
  return (
    <form className="admin-card admin-login" onSubmit={submit}>
      <label>
        Password
        <input
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>
      <button type="submit" className="button-gold" disabled={busy}>
        Log in
      </button>
    </form>
  );
}

type ListProps = {
  game: GameId;
  /** While something is being saved. */
  busy: boolean;
  prompts: Prompt[];
  /** The IDs of the saves that have worked. */
  saved: string[];
  /** Returns the ID of the save. */
  onSave: (replaces: string | null, change: Partial<Prompt>) => string;
  /** The same, for all of these at once. */
  onSwitch: (prompts: Prompt[], enabled: boolean) => string;
};

/** A save of everything that was ticked, and the list as it was before. */
type Switching = { id: string; sent: Prompt[]; enabled: boolean; before: Prompt[] };

function PromptList({ game, busy, prompts, saved, onSave, onSwitch }: ListProps) {
  const { hasFinal, maxLength } = PROMPT_RULES[game];
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Prompt | null>(null);
  /** Every wording that the prompt being edited may have by now. */
  const [names, setNames] = useState<string[]>([]);
  const [added, setAdded] = useState(0);
  /** The wording of everything ticked, whether or not it is showing. */
  const [ticks, setTicks] = useState<string[]>([]);
  const [switching, setSwitching] = useState<Switching | null>(null);
  /** Still in the list, but someone else changed them just before they could be switched. */
  const [leftOut, setLeftOut] = useState<string[]>([]);
  /** Changes of wording sent from here that the list does not show yet. */
  const [rewordings, setRewordings] = useState<{ from: string; to: string }[]>([]);
  const shown = prompts.filter((prompt) => matches(prompt, filter, search));

  const isTicked = (text: string) => ticks.includes(text);
  const isInList = (text: string) => prompts.some((prompt) => prompt.text === text);
  const ticked = prompts.filter(({ text }) => isTicked(text));
  const shownTexts = shown.map(({ text }) => text);
  const shownTicked = shownTexts.filter(isTicked);
  const tick = (texts: string[], isOn: boolean) =>
    setTicks([...ticks.filter((text) => !texts.includes(text)), ...(isOn ? texts : [])]);

  useEffect(() => {
    if (busy || !switching) return;
    setSwitching(null);
    // Without the whole new list, because the connection dropped or it was refused, the ticks stay.
    if (!saved.includes(switching.id) || prompts === switching.before) return;
    // What was left out stays too, so that the bar can say so.
    const { sent, enabled } = switching;
    const isDone = ({ text, kind }: Prompt) =>
      prompts.some((now) => now.text === text && now.kind === kind && now.enabled === enabled);
    const done = sent.filter(isDone).map(({ text }) => text);
    setTicks((old) => old.filter((text) => !done.includes(text)));
    setLeftOut(sent.map(({ text }) => text).filter((text) => !done.includes(text)));
  }, [busy, switching, saved, prompts]);

  // A tick goes with its prompt to a new wording. The list says whether that was saved, because the
  // answer can get lost.
  useEffect(() => {
    const isHere = (text: string) => prompts.some((prompt) => prompt.text === text);
    const settled = rewordings.filter(({ from }) => !isHere(from));
    if (settled.length === 0) return;
    const latest = (text: string) =>
      settled.findLast(({ from, to }) => from === text && isHere(to))?.to ?? text;
    setTicks((old) => [...new Set(old.map(latest))]);
    // Another prompt may get the old wording later.
    setRewordings(rewordings.filter((rewording) => !settled.includes(rewording)));
  }, [prompts, rewordings]);

  const edit = (prompt: Prompt | null) => {
    setEditing(prompt);
    setNames(prompt ? [prompt.text] : []);
  };
  const saveEdit = (opened: Prompt, next: Pick<Prompt, 'text' | 'kind'>) => {
    // If the answer to an earlier save got lost, the prompt may already have its new wording.
    const from = names.find(isInList) ?? opened.text;
    const to = cleanText(next.text, maxLength) ?? next.text;
    setNames([...names, to]);
    // One that is already in the list is another prompt, so this will be refused.
    if (!isInList(to)) setRewordings([...rewordings, { from, to }]);
    return onSave(from, next);
  };

  return (
    <>
      <section className="admin-card">
        <h2>{game === 'sketch' ? 'Add something to draw' : 'Add a prompt'}</h2>
        <PromptForm
          key={added}
          game={game}
          start={EMPTY}
          button="Add prompt"
          busy={busy}
          onSave={(prompt) => onSave(null, prompt)}
          saved={saved}
          onSaved={() => setAdded(added + 1)}
        />
        {game === 'sketch' && (
          <p className="admin-hint">
            Up to {maxLength} characters, because it has to fit above a drawing on a phone.
          </p>
        )}
      </section>
      <section className="admin-tools">
        <input
          type="search"
          aria-label="Search prompts"
          placeholder="Search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          aria-label="Show"
          value={filter}
          onChange={(event) => setFilter(event.target.value as Filter)}
        >
          {Object.entries(FILTERS)
            .filter(([value]) => hasFinal || value === 'all' || value === 'off')
            .map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
        </select>
      </section>
      <p className="admin-count">
        {shown.length} of {prompts.length} prompts. Changes apply from the next game.
      </p>
      {shown.length > 0 && (
        <label className="admin-tick-all">
          <input
            type="checkbox"
            checked={shownTicked.length === shown.length}
            ref={(box) => {
              if (box) box.indeterminate = shownTicked.length % shown.length !== 0;
            }}
            onChange={(event) => tick(shownTexts, event.target.checked)}
          />
          Tick all {shown.length} showing
        </label>
      )}
      <div className="admin-sticky">
        <TickedBar
          count={ticked.length}
          hidden={ticked.length - shownTicked.length}
          leftOut={ticks.filter((text) => !isInList(text) || leftOut.includes(text))}
          busy={busy}
          onSwitch={(enabled) => {
            setLeftOut([]);
            setSwitching({ id: onSwitch(ticked, enabled), sent: ticked, enabled, before: prompts });
          }}
          onClear={() => setTicks([])}
        />
        {/* Kept apart from the list, which can change at any time and would take this with it. */}
        {editing && (
          <section className="admin-card admin-editing" aria-label="Edit a prompt">
            <PromptForm
              game={game}
              start={editing}
              button="Save"
              busy={busy}
              onSave={(next) => saveEdit(editing, next)}
              saved={saved}
              onSaved={() => edit(null)}
              onCancel={() => edit(null)}
            />
          </section>
        )}
      </div>
      <ul className="admin-list">
        {shown.map((prompt) => (
          <li key={prompt.text} className={prompt.enabled ? '' : 'admin-off'}>
            <label className="admin-tick">
              <input
                type="checkbox"
                aria-label={`Tick “${prompt.text}”`}
                checked={isTicked(prompt.text)}
                onChange={(event) => tick([prompt.text], event.target.checked)}
              />
              <span className="admin-text">
                {prompt.text}
                {prompt.kind === 'final' && <small>Final</small>}
                {!prompt.enabled && <small>Off</small>}
              </span>
            </label>
            <button
              type="button"
              disabled={editing !== null}
              aria-label={`Edit “${prompt.text}”`}
              onClick={() => edit(prompt)}
            >
              Edit
            </button>
            <button
              type="button"
              disabled={busy}
              aria-label={`Switch ${prompt.enabled ? 'off' : 'on'} “${prompt.text}”`}
              onClick={() => onSave(prompt.text, { enabled: !prompt.enabled })}
            >
              {prompt.enabled ? 'Switch off' : 'Switch on'}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

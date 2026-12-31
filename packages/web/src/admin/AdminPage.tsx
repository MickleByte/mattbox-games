import {
  cleanText,
  GAME_IDS,
  type GameId,
  PROMPT_RULES,
  type Prompt,
  type PromptKind,
} from '@mattbox/game';
import { type FormEvent, useState } from 'react';
import { GAME_INFO } from '../games';
import { PromptForm } from './PromptForm';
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
  const { online, busy, expired, game, prompts, problem, saved, logIn, open, save } = admin;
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
              <PromptList {...{ busy, saved }} game={id} prompts={list} onSave={save} />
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
};

function PromptList({ game, busy, prompts, saved, onSave }: ListProps) {
  const { hasFinal, maxLength } = PROMPT_RULES[game];
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Prompt | null>(null);
  /** Every wording that the prompt being edited may have by now. */
  const [names, setNames] = useState<string[]>([]);
  const [added, setAdded] = useState(0);
  const shown = prompts.filter((prompt) => matches(prompt, filter, search));

  const edit = (prompt: Prompt | null) => {
    setEditing(prompt);
    setNames(prompt ? [prompt.text] : []);
  };
  const saveEdit = (opened: Prompt, next: Pick<Prompt, 'text' | 'kind'>) => {
    // If the answer to an earlier save got lost, the prompt may already have its new wording.
    const name = names.find((text) => prompts.some((prompt) => prompt.text === text));
    setNames([...names, cleanText(next.text, maxLength) ?? next.text]);
    return onSave(name ?? opened.text, next);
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
      <ul className="admin-list">
        {shown.map((prompt) => (
          <li key={prompt.text} className={prompt.enabled ? '' : 'admin-off'}>
            <span className="admin-text">
              {prompt.text}
              {prompt.kind === 'final' && <small>Final</small>}
              {!prompt.enabled && <small>Off</small>}
            </span>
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

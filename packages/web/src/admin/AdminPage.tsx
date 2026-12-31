import { cleanText, type Prompt, type PromptKind, RULES } from '@mattbox/game';
import { type FormEvent, useState } from 'react';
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
  const { online, busy, expired, prompts, problem, saved, logIn, save } = useAdmin();
  return (
    <main className="admin">
      <h1>Mattbox prompts</h1>
      {(expired || !prompts) && <LogIn busy={busy} onLogIn={logIn} />}
      {prompts && (
        <div hidden={expired}>
          <PromptList busy={busy} prompts={prompts} saved={saved} onSave={save} />
        </div>
      )}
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
  /** While something is being saved. */
  busy: boolean;
  prompts: Prompt[];
  /** The IDs of the saves that have worked. */
  saved: string[];
  /** Returns the ID of the save. */
  onSave: (replaces: string | null, change: Partial<Prompt>) => string;
};

function PromptList({ busy, prompts, saved, onSave }: ListProps) {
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
    setNames([...names, cleanText(next.text, RULES.maxPromptLength) ?? next.text]);
    return onSave(name ?? opened.text, next);
  };

  return (
    <>
      <section className="admin-card">
        <h2>Add a prompt</h2>
        <PromptForm
          key={added}
          start={EMPTY}
          button="Add prompt"
          busy={busy}
          onSave={(prompt) => onSave(null, prompt)}
          saved={saved}
          onSaved={() => setAdded(added + 1)}
        />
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
          {Object.entries(FILTERS).map(([value, label]) => (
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

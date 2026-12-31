import type { Prompt, PromptKind } from '@mattbox/game';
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
  const { online, prompts, problem, saved, logIn, save } = useAdmin();
  return (
    <main className="admin">
      <h1>Mattbox prompts</h1>
      {prompts ? (
        <PromptList key="list" prompts={prompts} saved={saved} onSave={save} />
      ) : (
        <LogIn onLogIn={logIn} />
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

function LogIn({ onLogIn }: { onLogIn: (password: string) => void }) {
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
      <button type="submit" className="button-gold">
        Log in
      </button>
    </form>
  );
}

type ListProps = {
  prompts: Prompt[];
  /** The IDs of the saves that have worked. */
  saved: string[];
  /** Returns the ID of the save. */
  onSave: (replaces: string | null, change: Partial<Prompt>) => string;
};

function PromptList({ prompts, saved, onSave }: ListProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<{ text: string; id: string } | null>(null);
  const [adding, setAdding] = useState<string[]>([]);
  const shown = prompts.filter((prompt) => matches(prompt, filter, search));
  // Forms keep what was typed until the backend has accepted that very change.
  const editingText = editing && !saved.includes(editing.id) ? editing.text : null;
  const added = adding.filter((id) => saved.includes(id)).length;

  return (
    <>
      <section className="admin-card">
        <h2>Add a prompt</h2>
        <PromptForm
          key={added}
          start={EMPTY}
          button="Add prompt"
          onSave={(prompt) => setAdding([...adding, onSave(null, prompt)])}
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
      <ul className="admin-list">
        {shown.map((prompt) => (
          <li key={prompt.text} className={prompt.enabled ? '' : 'admin-off'}>
            {editingText === prompt.text ? (
              <PromptForm
                start={prompt}
                button="Save"
                onSave={(next) => setEditing({ text: prompt.text, id: onSave(prompt.text, next) })}
                onCancel={() => setEditing(null)}
              />
            ) : (
              <>
                <span className="admin-text">
                  {prompt.text}
                  {prompt.kind === 'final' && <small>Final</small>}
                  {!prompt.enabled && <small>Off</small>}
                </span>
                <button
                  type="button"
                  aria-label={`Edit “${prompt.text}”`}
                  onClick={() => setEditing({ text: prompt.text, id: '' })}
                >
                  Edit
                </button>
                <button
                  type="button"
                  aria-label={`Switch ${prompt.enabled ? 'off' : 'on'} “${prompt.text}”`}
                  onClick={() => onSave(prompt.text, { enabled: !prompt.enabled })}
                >
                  {prompt.enabled ? 'Switch off' : 'Switch on'}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

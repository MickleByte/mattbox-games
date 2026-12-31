import { type GameId, PROMPT_RULES, type Prompt, type PromptKind } from '@mattbox/game';
import { type FormEvent, useEffect, useState } from 'react';

type Props = {
  game: GameId;
  start: Prompt;
  button: string;
  /** While something is being saved. Nothing can be changed until it is known how that went. */
  busy: boolean;
  /** Returns the ID of the save. */
  onSave: (change: Pick<Prompt, 'text' | 'kind'>) => string;
  /** The IDs of the saves that have worked. */
  saved: string[];
  /** Called once the form has been saved. */
  onSaved: () => void;
  onCancel?: () => void;
};

export function PromptForm(props: Props) {
  const { game, start, button, busy, onSave, saved, onSaved, onCancel } = props;
  const { hasFinal, maxLength } = PROMPT_RULES[game];
  const [text, setText] = useState(start.text);
  const [kind, setKind] = useState<PromptKind>(start.kind);
  const [sent, setSent] = useState<string | null>(null);
  const isDone = sent !== null && saved.includes(sent);
  useEffect(() => {
    if (!isDone) return;
    setSent(null);
    onSaved();
  }, [isDone, onSaved]);
  // Only this form. What is being typed in another one can go on.
  const isLocked = busy && sent !== null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // All of it, changed or not. If an earlier answer got lost, we cannot tell what is already saved.
    setSent(onSave({ text, kind }));
  };
  return (
    <form className="prompt-form" onSubmit={submit}>
      <input
        aria-label="Prompt"
        value={text}
        disabled={isLocked}
        maxLength={maxLength}
        placeholder={game === 'sketch' ? 'An octopus learning to juggle' : undefined}
        onChange={(event) => setText(event.target.value)}
        autoComplete="off"
        required
      />
      {hasFinal && (
        <select
          aria-label="Used in"
          value={kind}
          disabled={isLocked}
          onChange={(event) => setKind(event.target.value as PromptKind)}
        >
          <option value="normal">Normal rounds</option>
          <option value="final">Final</option>
        </select>
      )}
      <button type="submit" className="button-gold" disabled={busy}>
        {button}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel} disabled={isLocked}>
          Cancel
        </button>
      )}
    </form>
  );
}

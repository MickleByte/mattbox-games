import { type Prompt, type PromptKind, RULES } from '@mattbox/game';
import { type FormEvent, useEffect, useState } from 'react';

type Props = {
  start: Prompt;
  button: string;
  /** While something is being saved. Nothing can be changed until it is known how that went. */
  busy: boolean;
  /** Gets only what was changed. Returns the ID of the save. */
  onSave: (change: Partial<Prompt>) => string;
  /** The IDs of the saves that have worked. */
  saved: string[];
  /** Called once the form has been saved. */
  onSaved: () => void;
  onCancel?: () => void;
};

export function PromptForm({ start, button, busy, onSave, saved, onSaved, onCancel }: Props) {
  // As it was when the form opened, even if someone else changes it meanwhile.
  const [opened] = useState(start);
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
    setSent(
      onSave({
        ...(text === opened.text ? {} : { text }),
        ...(kind === opened.kind ? {} : { kind }),
      }),
    );
  };
  return (
    <form className="prompt-form" onSubmit={submit}>
      <input
        aria-label="Prompt"
        value={text}
        disabled={isLocked}
        maxLength={RULES.maxPromptLength}
        onChange={(event) => setText(event.target.value)}
        autoComplete="off"
        required
      />
      <select
        aria-label="Used in"
        value={kind}
        disabled={isLocked}
        onChange={(event) => setKind(event.target.value as PromptKind)}
      >
        <option value="normal">Normal rounds</option>
        <option value="final">Final</option>
      </select>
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

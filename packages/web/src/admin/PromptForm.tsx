import { type Prompt, type PromptKind, RULES } from '@mattbox/game';
import { type FormEvent, useEffect, useState } from 'react';

type Props = {
  start: Prompt;
  button: string;
  /** Gets only what was changed. Returns the ID of the save. */
  onSave: (change: Partial<Prompt>) => string;
  /** The IDs of the saves that have worked. */
  saved: string[];
  /** Called once what the form holds has been saved. */
  onSaved: () => void;
  onCancel?: () => void;
};

export function PromptForm({ start, button, onSave, saved, onSaved, onCancel }: Props) {
  // As it was when the form opened, even if someone else changes it meanwhile.
  const [opened] = useState(start);
  const [text, setText] = useState(start.text);
  const [kind, setKind] = useState<PromptKind>(start.kind);
  const [sent, setSent] = useState<{ id: string; text: string; kind: PromptKind } | null>(null);
  const isDone = sent !== null && saved.includes(sent.id);
  useEffect(() => {
    if (!isDone) return;
    setSent(null);
    // Anything typed since then has not been saved.
    if (text === sent.text && kind === sent.kind) onSaved();
  }, [isDone, sent, text, kind, onSaved]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const id = onSave({
      ...(text === opened.text ? {} : { text }),
      ...(kind === opened.kind ? {} : { kind }),
    });
    setSent({ id, text, kind });
  };
  return (
    <form className="prompt-form" onSubmit={submit}>
      <input
        aria-label="Prompt"
        value={text}
        maxLength={RULES.maxPromptLength}
        onChange={(event) => setText(event.target.value)}
        autoComplete="off"
        required
      />
      <select
        aria-label="Used in"
        value={kind}
        onChange={(event) => setKind(event.target.value as PromptKind)}
      >
        <option value="normal">Normal rounds</option>
        <option value="final">Final</option>
      </select>
      <button type="submit" className="button-gold">
        {button}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      )}
    </form>
  );
}

import { type Prompt, type PromptKind, RULES } from '@mattbox/game';
import { type FormEvent, useState } from 'react';

type Props = {
  start: Prompt;
  button: string;
  /** Gets only what was changed. */
  onSave: (change: Partial<Prompt>) => void;
  onCancel?: () => void;
};

export function PromptForm({ start, button, onSave, onCancel }: Props) {
  // As it was when the form opened, even if someone else changes it meanwhile.
  const [opened] = useState(start);
  const [text, setText] = useState(start.text);
  const [kind, setKind] = useState<PromptKind>(start.kind);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave({
      ...(text === opened.text ? {} : { text }),
      ...(kind === opened.kind ? {} : { kind }),
    });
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

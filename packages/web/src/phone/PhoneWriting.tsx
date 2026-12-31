import { type PublicPlayer, RULES } from '@mattbox/game';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { read, write } from '../storage';
import { useCountdown } from '../useCountdown';
import { useVisibleHeight } from '../useVisibleHeight';
import { PhoneFrame } from './PhoneFrame';

type Draft = { id: string; text: string };
const DRAFT_KEY = 'mattbox-draft';

function savedDraft(id: string): string {
  const draft = read<Draft>(() => sessionStorage, DRAFT_KEY);
  return draft?.id === id ? draft.text : '';
}

type Props = {
  /** Tells this box from every other, so that a refresh brings back what was in it. */
  draftId: string;
  me: PublicPlayer;
  /** What to write about: a prompt, or a picture. */
  prompt?: string;
  picture?: ReactNode;
  label?: string;
  corner: string;
  endsAt: number;
  isUpToDate: boolean;
  onAnswer: (text: string) => void;
};

/** Give this a `key` per prompt, so that each one starts with its own box. */
export function PhoneWriting({
  draftId,
  me,
  prompt,
  picture,
  label = 'Your answer',
  corner,
  endsAt,
  isUpToDate,
  onAnswer,
}: Props) {
  const [text, setText] = useState(() => savedDraft(draftId));
  useEffect(() => write(() => sessionStorage, DRAFT_KEY, { id: draftId, text }), [draftId, text]);
  const seconds = useCountdown(endsAt);
  const form = useRef<HTMLFormElement>(null);
  useVisibleHeight(form);
  const hasText = text.trim() !== '';
  const isUp = seconds === 0;

  // Whatever is in the box when time runs out goes in, rather than being lost. If we are cut off
  // just then, it goes in when we are back.
  const sendDraft = useRef(() => {});
  sendDraft.current = () => {
    if (hasText) onAnswer(text);
  };
  useEffect(() => {
    if (isUp && isUpToDate) sendDraft.current();
  }, [isUp, isUpToDate]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (hasText) onAnswer(text);
  };

  return (
    <PhoneFrame {...(prompt ? { title: prompt } : {})} me={me} corner={corner}>
      <form ref={form} className="writing-form" onSubmit={submit}>
        {picture && <div className="writing-picture">{picture}</div>}
        <div className="phone-row">
          <label htmlFor="answer">{label}</label>
          <span className="phone-clock" role="timer">
            {seconds}
          </span>
        </div>
        <textarea
          id="answer"
          rows={2}
          maxLength={RULES.maxAnswerLength}
          value={text}
          onChange={(event) => setText(event.target.value.replace(/\n/g, ' '))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit(event);
          }}
          enterKeyHint="send"
          autoComplete="off"
        />
        <p className="counter">
          {text.length} of {RULES.maxAnswerLength}
        </p>
        <button
          type="submit"
          className="button-gold"
          disabled={!hasText}
          // Keeps the keyboard up while tapping, so the button cannot move out from under a thumb.
          onMouseDown={(event) => event.preventDefault()}
        >
          Send it
        </button>
      </form>
    </PhoneFrame>
  );
}

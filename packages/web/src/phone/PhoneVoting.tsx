import type { PublicPlayer } from '@mattbox/game';
import { useCountdown } from '../useCountdown';
import { PhoneFrame } from './PhoneFrame';

type Props = {
  me: PublicPlayer;
  prompt: string;
  corner: string;
  endsAt: number;
  question: string;
  choices: { label: string; text: string; isMine: boolean }[];
  onVote: (choice: number) => void;
};

export function PhoneVoting({ me, prompt, corner, endsAt, question, choices, onVote }: Props) {
  const seconds = useCountdown(endsAt);
  return (
    <PhoneFrame title={prompt} me={me} corner={corner}>
      <div className="phone-row">
        <span>{question}</span>
        <span className="phone-clock" role="timer">
          {seconds}
        </span>
      </div>
      <div className={`choices ${choices.length > 2 ? 'choices-many' : ''}`}>
        {choices.map(({ label, text, isMine }, i) => (
          <button key={label} type="button" disabled={isMine} onClick={() => onVote(i)}>
            <span className="choice-badge">{label}</span>
            <span className="choice-text">
              {text}
              {isMine && ' (yours)'}
            </span>
          </button>
        ))}
      </div>
    </PhoneFrame>
  );
}

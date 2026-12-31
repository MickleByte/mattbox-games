import { ROOM_CODE_LENGTH, RULES } from '@mattbox/game';
import { type FormEvent, useState } from 'react';
import { Art } from '../Art';
import type { SavedSeat } from '../seats';
import { PhoneFrame } from './PhoneFrame';

type Props = {
  roomInLink: string | null;
  savedSeat: SavedSeat | null;
  isEntering: boolean;
  onJoin: (code: string, name: string) => void;
  onRejoin: (seat: SavedSeat) => void;
  onHost: () => void;
};

export function JoinScreen(props: Props) {
  const { roomInLink, savedSeat, isEntering, onJoin, onRejoin, onHost } = props;
  const [code, setCode] = useState(roomInLink ?? '');
  const [name, setName] = useState('');
  const canRejoin = savedSeat && (!roomInLink || savedSeat.code === roomInLink);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onJoin(code, name);
  };

  return (
    <PhoneFrame title="Mattbox">
      {canRejoin && (
        <button
          type="button"
          className="button-white"
          disabled={isEntering}
          onClick={() => onRejoin(savedSeat)}
        >
          {savedSeat.role === 'host'
            ? `Back to show ${savedSeat.code}`
            : `Rejoin ${savedSeat.code} as ${savedSeat.name ?? 'you'}`}
        </button>
      )}
      <form className="join-form" onSubmit={submit}>
        <label>
          Room code
          <input
            className="input-code"
            value={code}
            onChange={(event) =>
              setCode(
                event.target.value
                  .toUpperCase()
                  .replace(/[^A-Z]/g, '')
                  .slice(0, 4),
              )
            }
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            required
            minLength={ROOM_CODE_LENGTH}
          />
        </label>
        <label>
          Your name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
            maxLength={RULES.maxNameLength}
            required
          />
        </label>
        <button
          type="submit"
          className="button-gold"
          // A code with a vowel cannot exist, but the backend says so more helpfully than a dead button.
          disabled={isEntering || code.length < ROOM_CODE_LENGTH || !name.trim()}
        >
          {isEntering ? 'Getting you in…' : 'Join the show'}
        </button>
      </form>
      {!roomInLink && (
        <button type="button" className="button-link" disabled={isEntering} onClick={onHost}>
          Hosting? Open the big screen
        </button>
      )}
      <Art name="bag-calm" className="phone-picture" />
    </PhoneFrame>
  );
}

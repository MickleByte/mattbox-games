import type { ClientMessage, PublicPlayer, RoomView } from '@mattbox/game';
import { useState, useSyncExternalStore } from 'react';
import { Art, monsterArt } from '../Art';
import { stillIn } from '../show';
import { sounds } from '../sound/sounds';

type Props = { view: RoomView; send: (message: ClientMessage) => void };
type Question = { ask: string; detail: string; yes: string; message: ClientMessage };

const removal = ({ id, name }: PublicPlayer, isPlaying: boolean): Question => ({
  ask: `Remove ${name}?`,
  detail: isPlaying ? 'They can’t come back until the next show.' : 'They can join again.',
  yes: `Remove ${name}`,
  message: { type: 'remove', player: id },
});

const END: Question = {
  ask: 'End the show?',
  detail: 'We’ll go straight to the winner, on the scores so far.',
  yes: 'End the show',
  message: { type: 'end-game' },
};

const END_EARLY: Question = {
  ...END,
  detail: 'We’ll go back to the lobby, because there’s nothing to show yet.',
};

const CLOSE_ROOM: Question = {
  ask: 'Close the room?',
  detail: 'Everyone will be sent out, and this room can’t be opened again.',
  yes: 'Close the room',
  message: { type: 'close-room' },
};

/** For when someone has gone home, or everyone wants to get on with it. */
export function HostMenu({ view, send }: Props) {
  const [isOpen, setOpen] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const sound = useSyncExternalStore(sounds.subscribe, sounds.getState);
  const { phase, step } = view;
  const players = stillIn(view.players);
  const isPlaying = phase.name !== 'lobby' && phase.name !== 'winner';
  const hasResult = phase.name !== 'sketching' && phase.name !== 'captioning';

  const close = () => {
    setOpen(false);
    setQuestion(null);
  };
  const act = (message: ClientMessage) => {
    send(message);
    close();
  };

  return (
    <>
      <div className="host-corner">
        <button type="button" aria-label="Host menu" onClick={() => setOpen(true)}>
          Menu
        </button>
        {!sound.ready && (
          <button type="button" onClick={() => sounds.unlock()}>
            Turn sound on
          </button>
        )}
      </div>
      {isOpen && (
        <dialog
          className="host-menu"
          aria-label="Host menu"
          ref={(dialog) => {
            if (dialog && !dialog.open) dialog.showModal();
          }}
          onClose={close}
        >
          {question ? (
            <>
              <h2>{question.ask}</h2>
              <p>{question.detail}</p>
              <div className="host-actions">
                <button type="button" onClick={() => setQuestion(null)}>
                  Never mind
                </button>
                <button type="button" className="button-red" onClick={() => act(question.message)}>
                  {question.yes}
                </button>
              </div>
            </>
          ) : (
            <>
              <h2>Host menu</h2>
              {isPlaying && (
                <div className="host-actions">
                  <button
                    type="button"
                    className="button-gold"
                    onClick={() => act({ type: 'skip', step })}
                  >
                    Skip ahead
                  </button>
                  <button type="button" onClick={() => setQuestion(hasResult ? END : END_EARLY)}>
                    End the show
                  </button>
                </div>
              )}
              <div className="host-sound">
                <button
                  type="button"
                  aria-pressed={sound.muted}
                  onClick={() => sounds.change({ muted: !sound.muted })}
                >
                  {sound.muted ? 'Unmute' : 'Mute'}
                </button>
                <label>
                  Volume
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={sound.volume}
                    onChange={(event) =>
                      sounds.change({ volume: Number(event.target.value), muted: false })
                    }
                  />
                </label>
              </div>
              {phase.name === 'winner' && <p>To remove someone, go back to the lobby first.</p>}
              {phase.name !== 'winner' && players.length > 0 && (
                <ul>
                  {players.map((player) => (
                    <li key={player.id}>
                      <Art name={monsterArt(player.monster, 'calm')} />
                      <span>
                        {player.name}
                        {!player.connected && ' (away)'}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${player.name}`}
                        onClick={() => setQuestion(removal(player, isPlaying))}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="host-actions">
                <button type="button" onClick={() => setQuestion(CLOSE_ROOM)}>
                  Close the room
                </button>
                <button type="button" onClick={close}>
                  Back to the show
                </button>
              </div>
            </>
          )}
        </dialog>
      )}
    </>
  );
}

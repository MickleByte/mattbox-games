import { canStart, type RoomView } from '@mattbox/game';
import { createContext, type ReactNode, useContext, useState } from 'react';
import { stillIn } from '../show';

const AskToLeave = createContext<(() => void) | null>(null);

/** For the top of every phone screen, away from anywhere that a player draws, writes or votes. */
export function LeaveButton() {
  const ask = useContext(AskToLeave);
  if (!ask) return null;
  return (
    <button type="button" className="phone-leave" onClick={ask}>
      Leave
    </button>
  );
}

export const CAN_JOIN_AGAIN = 'You can join again with the same code.';

export function whatLeavingMeans({ phase, players }: RoomView): string {
  if (phase.name === 'lobby') return CAN_JOIN_AGAIN;
  const back = 'You can come back on this phone with the same code, and keep your score.';
  if (phase.name === 'winner' || canStart(stillIn(players).length - 1)) return back;
  return 'There won’t be enough players left, so this will end the show for everyone.';
}

type Props = { name: string; detail: string; onLeave: () => void; children: ReactNode };

/** Stays put while the screens under it change, so that the question does not vanish mid-tap. */
export function LeaveRoom({ name, detail, onLeave, children }: Props) {
  const [isAsking, setAsking] = useState(false);
  return (
    <AskToLeave value={() => setAsking(true)}>
      {children}
      {isAsking && (
        <dialog
          className="phone-dialog"
          aria-label="Leave the room?"
          ref={(dialog) => {
            if (dialog && !dialog.open) dialog.showModal();
          }}
          onClose={() => setAsking(false)}
        >
          <h2>Off already, {name}?</h2>
          <p>{detail}</p>
          <button type="button" className="button-gold" onClick={() => setAsking(false)}>
            Stay
          </button>
          <button type="button" className="button-red" onClick={onLeave}>
            Leave the room
          </button>
        </dialog>
      )}
    </AskToLeave>
  );
}

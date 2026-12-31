import type { ClientMessage, RoomView } from '@mattbox/game';
import { useCallback, useEffect, useState } from 'react';
import { isIn } from '../show';
import { sounds } from '../sound/sounds';
import type { TuneName } from '../sound/tunes';
import { HostMenu } from './HostMenu';
import { TvFavourite, TvPicking, TvUnrolling } from './TvChain';
import { TvFinalReveal, TvFinalVoting } from './TvFinal';
import { TvLobby } from './TvLobby';
import { TvMaking } from './TvMaking';
import { TvReveal, TvVoting } from './TvMatchup';
import { TvScoreboard } from './TvScoreboard';
import { TvWinner } from './TvWinner';
import { TvWriting } from './TvWriting';

type Props = {
  view: RoomView;
  endsAt: number;
  isUpToDate: boolean;
  send: (message: ClientMessage) => void;
};

const MUSIC: Partial<Record<RoomView['phase']['name'], TuneName>> = {
  lobby: 'lobby',
  answering: 'writing',
  'final-answering': 'writing',
  sketching: 'sketching',
  captioning: 'sketching',
  unrolling: 'gallery',
  picking: 'gallery',
};

/** Sound comes from the TV only. */
function useShowSound(view: RoomView) {
  const tune = MUSIC[view.phase.name] ?? null;
  useEffect(() => sounds.music(tune), [tune]);
  useEffect(() => {
    // After a refresh, the browser wants another click before it will play anything.
    const unlock = () => sounds.unlock();
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
    return () => {
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
      sounds.music(null);
    };
  }, []);
}

export function TvShow({ view, endsAt, isUpToDate, send }: Props) {
  useShowSound(view);
  const { step } = view;
  const [shownStep, setShownStep] = useState<number | null>(null);
  const onShown = useCallback(() => setShownStep(step), [step]);
  // Said again after a drop, in case it got lost. Until it arrives, phones do not show the result.
  useEffect(() => {
    if (isUpToDate && shownStep === step) send({ type: 'shown', step });
  }, [isUpToDate, shownStep, step]);
  return (
    <>
      {/* A new key per step, so that every scene starts from its first beat. */}
      <Scene key={step} view={view} endsAt={endsAt} send={send} onShown={onShown} />
      <HostMenu view={view} send={send} />
    </>
  );
}

type SceneProps = Omit<Props, 'isUpToDate'> & { onShown: () => void };

function Scene({ view, endsAt, send, onShown }: SceneProps) {
  if (isIn(view, 'lobby')) return <TvLobby view={view} send={send} />;
  if (isIn(view, 'answering') || isIn(view, 'final-answering')) {
    return <TvWriting view={view} endsAt={endsAt} />;
  }
  if (isIn(view, 'voting')) return <TvVoting view={view} endsAt={endsAt} />;
  if (isIn(view, 'reveal')) return <TvReveal {...{ view, endsAt, onShown }} />;
  if (isIn(view, 'scoreboard')) return <TvScoreboard view={view} />;
  if (isIn(view, 'final-voting')) return <TvFinalVoting view={view} endsAt={endsAt} />;
  if (isIn(view, 'final-reveal')) return <TvFinalReveal {...{ view, endsAt, onShown }} />;
  if (isIn(view, 'sketching') || isIn(view, 'captioning')) {
    return <TvMaking view={view} endsAt={endsAt} />;
  }
  if (isIn(view, 'unrolling')) return <TvUnrolling view={view} />;
  if (isIn(view, 'picking')) return <TvPicking view={view} endsAt={endsAt} />;
  if (isIn(view, 'favourite')) return <TvFavourite {...{ view, endsAt, onShown }} />;
  if (isIn(view, 'winner')) {
    const onPlayAgain = () => send({ type: 'play-again' });
    return <TvWinner {...{ view, onShown, onPlayAgain }} />;
  }
  return null;
}

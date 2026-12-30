import type { ClientMessage, RoomView } from '@mattbox/game';
import { isIn } from '../show';
import { HostMenu } from './HostMenu';
import { TvFinalReveal, TvFinalVoting } from './TvFinal';
import { TvLobby } from './TvLobby';
import { TvReveal, TvVoting } from './TvMatchup';
import { TvScoreboard } from './TvScoreboard';
import { TvWinner } from './TvWinner';
import { TvWriting } from './TvWriting';

type Props = { view: RoomView; endsAt: number; send: (message: ClientMessage) => void };

export function TvShow(props: Props) {
  return (
    <>
      <Scene {...props} />
      <HostMenu view={props.view} send={props.send} />
    </>
  );
}

function Scene({ view, endsAt, send }: Props) {
  if (isIn(view, 'lobby')) return <TvLobby view={view} onStart={() => send({ type: 'start' })} />;
  if (isIn(view, 'answering') || isIn(view, 'final-answering')) {
    return <TvWriting view={view} endsAt={endsAt} />;
  }
  if (isIn(view, 'voting')) return <TvVoting view={view} endsAt={endsAt} />;
  if (isIn(view, 'reveal')) return <TvReveal view={view} />;
  if (isIn(view, 'scoreboard')) return <TvScoreboard view={view} />;
  if (isIn(view, 'final-voting')) return <TvFinalVoting view={view} endsAt={endsAt} />;
  if (isIn(view, 'final-reveal')) return <TvFinalReveal view={view} />;
  if (isIn(view, 'winner')) {
    return <TvWinner view={view} onPlayAgain={() => send({ type: 'play-again' })} />;
  }
  return null;
}

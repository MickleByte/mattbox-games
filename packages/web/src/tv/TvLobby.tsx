import { type ClientMessage, type GameId, type RoomView, RULES } from '@mattbox/game';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { monsterArt } from '../Art';
import { GAME_INFO, offersChoice } from '../games';
import { useSoundOnRise } from '../sound/useSound';
import { Cast } from './Cast';
import { TvFrame } from './TvFrame';
import { TvGames } from './TvGames';

function hint(count: number): string {
  const missing = RULES.minPlayers - count;
  if (missing > 0) return `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'}`;
  const room = RULES.maxPlayers - count;
  return room > 0 ? `Everyone in? Room for ${room} more` : 'Full house!';
}

type Props = { view: RoomView; send: (message: ClientMessage) => void };

export function TvLobby({ view, send }: Props) {
  const { code, game, players } = view;
  const [isChoosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState<GameId | null>(null);
  useSoundOnRise('join', players.length);
  const corner = { label: 'Players', value: `${players.length} of ${RULES.maxPlayers}` };

  // Stays open until the room has changed, so that nobody can start the old game by mistake.
  if (isChoosing && picked !== game) {
    return (
      <TvGames
        code={code}
        corner={corner}
        current={game}
        picked={picked}
        onChoose={(choice) => {
          // Sent again if it is tapped again, in case the first one got lost.
          if (choice !== game || picked) send({ type: 'choose-game', game: choice });
          setPicked(choice);
        }}
      />
    );
  }

  const chooseGame = () => {
    setPicked(null);
    setChoosing(true);
  };
  const canStart = players.length >= RULES.minPlayers;
  const hasChoice = offersChoice() || game !== 'bagheads';
  const startButton = (
    <button
      type="button"
      className="button-red"
      disabled={!canStart}
      onClick={() => send({ type: 'start', game })}
    >
      {hasChoice && !canStart ? hint(players.length) : 'Start the show'}
    </button>
  );
  return (
    <TvFrame title="Welcome to Mattbox" corner={corner} code={code}>
      <section className="lobby-card">
        <QRCodeSVG
          value={`${window.location.origin}/?room=${code}`}
          size={218}
          marginSize={1}
          fgColor="#1c0b2b"
          title="Scan to join"
        />
        <div className="lobby-code">
          <span>Scan to join, or type</span>
          <Address />
          <span>Room code</span>
          <strong data-testid="room-code">{code}</strong>
        </div>
        {hasChoice ? (
          <div className="lobby-start lobby-start-choice">
            <span>Tonight’s show</span>
            <strong>{GAME_INFO[game].name}</strong>
            {startButton}
            <button type="button" className="button-quiet" onClick={chooseGame}>
              Change game
            </button>
          </div>
        ) : (
          <div className="lobby-start">
            {startButton}
            <span>{hint(players.length)}</span>
          </div>
        )}
      </section>
      <Cast players={players} art={({ monster }) => monsterArt(monster, 'happy')} />
    </TvFrame>
  );
}

function Address() {
  return <span className="lobby-address">{window.location.host}</span>;
}

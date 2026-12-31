import { type ClientMessage, type RoomView, RULES } from '@mattbox/game';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { monsterArt } from '../Art';
import { GAME_INFO } from '../games';
import { useSoundOnRise } from '../sound/useSound';
import { Cast } from './Cast';
import { TvFrame } from './TvFrame';
import { TvGames } from './TvGames';

function missing(count: number): string {
  const more = RULES.minPlayers - count;
  return `Waiting for ${more} more ${more === 1 ? 'player' : 'players'}`;
}

type Props = { view: RoomView; send: (message: ClientMessage) => void };

export function TvLobby({ view, send }: Props) {
  const { code, game, players } = view;
  const [isChoosing, setChoosing] = useState(false);
  useSoundOnRise('join', players.length);
  const corner = { label: 'Players', value: `${players.length} of ${RULES.maxPlayers}` };

  if (isChoosing) {
    return (
      <TvGames
        code={code}
        corner={corner}
        current={game}
        onChoose={(choice) => {
          if (choice !== game) send({ type: 'choose-game', game: choice });
          setChoosing(false);
        }}
      />
    );
  }

  const canStart = players.length >= RULES.minPlayers;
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
        <div className="lobby-start">
          <span>Tonight’s show</span>
          <strong>{GAME_INFO[game].name}</strong>
          <button
            type="button"
            className="button-red"
            disabled={!canStart}
            onClick={() => send({ type: 'start' })}
          >
            {canStart ? 'Start the show' : missing(players.length)}
          </button>
          <button type="button" className="button-quiet" onClick={() => setChoosing(true)}>
            Change game
          </button>
        </div>
      </section>
      <Cast players={players} art={({ monster }) => monsterArt(monster, 'happy')} />
    </TvFrame>
  );
}

function Address() {
  return <span className="lobby-address">{window.location.host}</span>;
}

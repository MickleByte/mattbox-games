import { type RoomView, RULES } from '@mattbox/game';
import { QRCodeSVG } from 'qrcode.react';
import { monsterArt } from '../Art';
import { useSoundOnRise } from '../sound/useSound';
import { Cast } from './Cast';
import { TvFrame } from './TvFrame';

function hint(count: number): string {
  const missing = RULES.minPlayers - count;
  if (missing > 0) return `Waiting for ${missing} more ${missing === 1 ? 'player' : 'players'}`;
  const room = RULES.maxPlayers - count;
  return room > 0 ? `Everyone in? Room for ${room} more` : 'Full house!';
}

export function TvLobby({ view, onStart }: { view: RoomView; onStart: () => void }) {
  const { code, players } = view;
  useSoundOnRise('join', players.length);
  return (
    <TvFrame
      title="Welcome to Mattbox"
      corner={{ label: 'Players', value: `${players.length} of ${RULES.maxPlayers}` }}
      code={code}
    >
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
          <button
            type="button"
            className="button-red"
            disabled={players.length < RULES.minPlayers}
            onClick={onStart}
          >
            Start the show
          </button>
          <span>{hint(players.length)}</span>
        </div>
      </section>
      <Cast players={players} art={({ monster }) => monsterArt(monster, 'happy')} />
    </TvFrame>
  );
}

function Address() {
  return <span className="lobby-address">{window.location.host}</span>;
}

import { parseRoomCode, type RoomView } from '@mattbox/game';
import { useSyncExternalStore } from 'react';
import { Art, monsterArt } from './Art';
import { JoinScreen } from './phone/JoinScreen';
import { PhoneFrame } from './phone/PhoneFrame';
import { PhoneLobby } from './phone/PhoneLobby';
import type { ShowClient } from './ShowClient';
import { seats } from './seats';
import { Cast } from './tv/Cast';
import { TvFrame } from './tv/TvFrame';
import { TvLobby } from './tv/TvLobby';
import { useWakeLock } from './useWakeLock';

export function roomInLink(): string | null {
  return parseRoomCode(new URLSearchParams(window.location.search).get('room') ?? '');
}

/** Someone who corrects the code from a link must still be in the right room after a refresh. */
function followLink(code: string): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('room')) return;
  url.searchParams.set('room', code);
  window.history.replaceState(null, '', url);
}

export function App({ client }: { client: ShowClient }) {
  const { connection, view, isEntering, problem } = useSyncExternalStore(
    client.subscribe,
    client.getState,
  );
  useWakeLock(view !== null);

  if (connection === 'replaced') {
    return (
      <PhoneFrame title="You’re on another screen">
        <Art name="bag-flat" className="phone-picture" />
        <button type="button" className="button-gold" onClick={() => client.resume()}>
          Play here instead
        </button>
      </PhoneFrame>
    );
  }
  return (
    <>
      {view ? (
        <Show view={view} client={client} />
      ) : (
        <Welcome client={client} isEntering={isEntering} />
      )}
      {connection === 'offline' ? (
        <p className="toast" role="status">
          Reconnecting…
        </p>
      ) : (
        problem && (
          <p className="toast toast-problem" role="alert">
            {problem}
          </p>
        )
      )}
    </>
  );
}

function Welcome({ client, isEntering }: { client: ShowClient; isEntering: boolean }) {
  if (client.isReturning) {
    return (
      <PhoneFrame title="Mattbox">
        <Art name="bag-calm" className="phone-picture" />
        <p className="phone-note">Finding your seat…</p>
      </PhoneFrame>
    );
  }
  return (
    <JoinScreen
      roomInLink={roomInLink()}
      savedSeat={seats.forThisBrowser()}
      isEntering={isEntering}
      onJoin={(code, name) => {
        followLink(code);
        client.enter({ type: 'join', code, name });
      }}
      onRejoin={(seat) => client.takeSeat(seat)}
      onHost={() => client.enter({ type: 'create', timers: timersInLink() })}
    />
  );
}

/** Lets tests, and impatient hosts, ask for a faster game: /?answer=10&vote=5 */
function timersInLink() {
  const query = new URLSearchParams(window.location.search);
  const seconds = (name: string) => (query.has(name) ? { [name]: Number(query.get(name)) } : {});
  const { answer: answerSeconds, vote: voteSeconds } = { ...seconds('answer'), ...seconds('vote') };
  return {
    ...(answerSeconds === undefined ? {} : { answerSeconds }),
    ...(voteSeconds === undefined ? {} : { voteSeconds }),
  };
}

function Show({ view, client }: { view: RoomView; client: ShowClient }) {
  const { you, players, code, phase } = view;
  if (you.role === 'host') {
    return phase.name === 'lobby' ? (
      <TvLobby view={view} onStart={() => client.send({ type: 'start' })} />
    ) : (
      <TvFrame title="It’s showtime" corner={{ label: 'Round', value: '1 of 2' }} code={code}>
        <Cast players={players} art={({ monster }) => monsterArt(monster, 'happy')} />
      </TvFrame>
    );
  }
  const me = players.find((player) => player.id === you.id);
  if (!me) return null;
  return phase.name === 'lobby' ? (
    <PhoneLobby me={me} players={players} code={code} />
  ) : (
    <PhoneFrame title="It’s showtime" me={me} corner={code}>
      <Art name="bag-calm" className="phone-picture" />
    </PhoneFrame>
  );
}

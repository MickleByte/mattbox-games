import { type ClientMessage, parseRoomCode, type RoomView, type Timers } from '@mattbox/game';
import { useSyncExternalStore } from 'react';
import { Art } from './Art';
import { JoinScreen } from './phone/JoinScreen';
import { PhoneFrame } from './phone/PhoneFrame';
import { PhoneShow } from './phone/PhoneShow';
import type { ShowClient } from './ShowClient';
import { Drawings } from './StoredSketch';
import { seats } from './seats';
import { playerById } from './show';
import { sounds } from './sound/sounds';
import { TvShow } from './tv/TvShow';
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
  const { connection, view, drawings, isEntering, problem } = useSyncExternalStore(
    client.subscribe,
    client.getState,
  );
  useWakeLock(view !== null);

  if (connection === 'replaced') {
    return (
      <PhoneFrame title="You’re on another screen">
        <Art name="bag-flat" className="phone-picture" />
        <button
          type="button"
          className="button-gold"
          onClick={() => {
            if (view?.you.role === 'host') sounds.unlock();
            client.resume();
          }}
        >
          Play here instead
        </button>
      </PhoneFrame>
    );
  }
  return (
    <>
      {view ? (
        <Drawings value={drawings}>
          <Show view={view} client={client} />
        </Drawings>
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
      onRejoin={(seat) => {
        if (seat.role === 'host') sounds.unlock();
        client.takeSeat(seat);
      }}
      onHost={() => {
        sounds.unlock();
        client.enter({ type: 'create', timers: timersInLink() });
      }}
    />
  );
}

const TIMERS_IN_LINK = ['answer', 'vote', 'reveal', 'scoreboard', 'sketch', 'caption', 'link'];

/** Lets tests, and impatient hosts, ask for a faster game: /?answer=10&vote=5 */
function timersInLink(): Partial<Timers> {
  const query = new URLSearchParams(window.location.search);
  const names = TIMERS_IN_LINK.filter((name) => query.has(name));
  return Object.fromEntries(names.map((name) => [`${name}Seconds`, Number(query.get(name))]));
}

function Show({ view, client }: { view: RoomView; client: ShowClient }) {
  const { endsAt, isUpToDate } = client.getState();
  const send = (message: ClientMessage) => client.send(message);
  const { you, players } = view;
  if (you.role === 'host') return <TvShow {...{ view, endsAt, isUpToDate, send }} />;
  const me = playerById(players, you.id);
  return <PhoneShow view={view} me={me} endsAt={endsAt} isUpToDate={isUpToDate} send={send} />;
}

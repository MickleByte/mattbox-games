import type { ClientMessage, PublicPlayer, RevealedAnswer, RoomView } from '@mattbox/game';
import type { ReactNode } from 'react';
import { monsterArt } from '../Art';
import { isIn, namesOf, place, playerById, points, type ViewOf } from '../show';
import {
  FINAL_REVEAL_BEATS,
  msUntil,
  PHONES_WAIT_MS,
  REVEAL_BEATS,
  useBeats,
  WINNER_BEATS,
  WINNER_MS,
} from '../useBeats';
import { PhoneLobby } from './PhoneLobby';
import { PhoneMessage } from './PhoneMessage';
import { PhoneVoting } from './PhoneVoting';
import { PhoneWriting } from './PhoneWriting';

type Props = {
  view: RoomView;
  me: PublicPlayer;
  endsAt: number;
  isUpToDate: boolean;
  send: (message: ClientMessage) => void;
};

export function PhoneShow({ view, me, endsAt, isUpToDate, send }: Props) {
  const { code, step, players } = view;
  const common = { me, corner: code };
  const vote = (choice: number) => send({ type: 'vote', step, choice });

  if (isIn(view, 'lobby')) return <PhoneLobby me={me} players={view.players} code={code} />;

  if (isIn(view, 'answering')) {
    const { yours } = view.phase;
    const next = yours.find(({ answered }) => !answered);
    if (!next) return <Done {...common} />;
    return (
      <PhoneWriting
        key={`${step} ${next.index}`}
        me={me}
        prompt={next.prompt}
        corner={`${yours.indexOf(next) + 1} of ${yours.length}`}
        endsAt={endsAt}
        isUpToDate={isUpToDate}
        onAnswer={(text) => send({ type: 'answer', step, prompt: next.index, text })}
      />
    );
  }

  if (isIn(view, 'final-answering')) {
    if (view.phase.finished.includes(me.id)) return <Done {...common} />;
    return (
      <PhoneWriting
        key={step}
        me={me}
        prompt={view.phase.prompt}
        corner="Final"
        endsAt={endsAt}
        isUpToDate={isUpToDate}
        onAnswer={(text) => send({ type: 'answer', step, prompt: 0, text })}
      />
    );
  }

  if (isIn(view, 'voting')) {
    const { phase } = view;
    if (phase.youWroteOne) {
      return (
        <PhoneMessage
          {...common}
          title="You’re on stage"
          art="bag-flat"
          note="One of these is yours, so you can’t vote. Act natural."
        />
      );
    }
    if (phase.yourVote !== null) return <Voted {...common} />;
    return (
      <PhoneVoting
        {...common}
        prompt={phase.prompt}
        endsAt={endsAt}
        question="Which is funnier?"
        choices={phase.answers.map((text, i) => ({ label: 'AB'[i] ?? '', text, isMine: false }))}
        onVote={vote}
      />
    );
  }

  if (isIn(view, 'final-voting')) {
    const { phase } = view;
    if (phase.yourVote !== null) return <Voted {...common} />;
    return (
      <PhoneVoting
        {...common}
        prompt={phase.prompt}
        endsAt={endsAt}
        question="Pick your favourite"
        choices={phase.answers.map((text, i) => ({
          label: String(i + 1),
          text,
          isMine: i === phase.yourAnswer,
        }))}
        onVote={vote}
      />
    );
  }

  if (isIn(view, 'reveal')) {
    return (
      <Suspense key={step} {...common} beats={REVEAL_BEATS} lengthMs={msUntil(endsAt)}>
        <MatchupResult {...common} view={view} />
      </Suspense>
    );
  }

  if (isIn(view, 'final-reveal')) {
    const mine = view.phase.answers.find(({ author }) => author === me.id);
    return (
      <Suspense key={step} {...common} beats={FINAL_REVEAL_BEATS} lengthMs={msUntil(endsAt)}>
        <PhoneMessage
          {...common}
          title={mine ? 'Your final answer' : 'You sat that one out'}
          big={mine && `+${points(mine.points)}`}
          art={monsterArt(me.monster, mine && mine.points > 0 ? 'happy' : 'sad')}
          note={mine ? votesNote(mine, players) : 'The results are on the big screen.'}
        />
      </Suspense>
    );
  }

  if (isIn(view, 'scoreboard')) return <Place {...common} view={view} />;
  if (isIn(view, 'winner')) {
    return (
      <Suspense key={step} {...common} beats={WINNER_BEATS} lengthMs={WINNER_MS}>
        <Place {...common} view={view} />
      </Suspense>
    );
  }
  return null;
}

type Common = { me: PublicPlayer; corner: string };

type SuspenseProps = Common & { beats: number[]; lengthMs: number; children: ReactNode };

/** Keeps a result back until the TV has shown it. */
function Suspense({ me, corner, beats, lengthMs, children }: SuspenseProps) {
  const beat = useBeats(beats, lengthMs, PHONES_WAIT_MS);
  if (beat >= beats.length) return children;
  return (
    <PhoneMessage
      me={me}
      corner={corner}
      title="Drum roll…"
      art="bag-flat"
      note="Eyes on the big screen."
    />
  );
}

const Done = (common: Common) => (
  <PhoneMessage
    {...common}
    title="Bag on. You’re done"
    art="bag-calm"
    note="Waiting for the others. No peeking."
  />
);

const Voted = (common: Common) => (
  <PhoneMessage
    {...common}
    title="Your vote is in"
    art={monsterArt(common.me.monster, 'happy')}
    note="Watch the big screen."
  />
);

const votesNote = ({ voters }: RevealedAnswer, players: PublicPlayer[]) =>
  voters.length > 0 ? `${namesOf(players, voters)} voted for you.` : 'Nobody voted for you. Harsh.';

function MatchupResult({ me, corner, view }: Common & { view: ViewOf<'reveal'> }) {
  const { phase, players } = view;
  const [a, b] = phase.answers;
  const mine = [a, b].find(({ author }) => author === me.id);
  const theirs = mine === a ? b : a;

  if (!mine) {
    const best = [a, b].filter(
      ({ points }) => points > 0 && points === Math.max(a.points, b.points),
    );
    const names = namesOf(
      players,
      best.map(({ author }) => author),
    );
    return (
      <PhoneMessage
        me={me}
        corner={corner}
        title={best.length === 1 ? `${names} takes it` : 'All square'}
        art={monsterArt(me.monster, 'calm')}
        note={best.length === 0 ? 'Nobody voted. Tough crowd.' : 'Get ready for the next one.'}
      />
    );
  }

  let title = 'You lost that one';
  if (mine.points > theirs.points) title = 'You won that one';
  else if (mine.points === theirs.points) title = 'All square';
  let note = votesNote(mine, players);
  if (mine.text === null) note = 'You didn’t send an answer in time.';
  else if (theirs.text === null) {
    note = `${playerById(players, theirs.author).name} never answered. Easy.`;
  }
  return (
    <PhoneMessage
      me={me}
      corner={corner}
      title={title}
      big={`+${points(mine.points)}`}
      art={monsterArt(
        me.monster,
        mine.points >= theirs.points && mine.points > 0 ? 'happy' : 'sad',
      )}
      note={note}
    />
  );
}

function Place({ me, corner, view }: Common & { view: ViewOf<'scoreboard'> | ViewOf<'winner'> }) {
  const { phase, players } = view;
  const { standings } = phase;
  const mine = standings.find(({ id }) => id === me.id);
  if (!mine) return null;
  const isOver = phase.name === 'winner';
  const isShared = standings.filter(({ rank }) => rank === mine.rank).length > 1;
  const ahead = standings.filter(({ rank }) => rank < mine.rank).at(-1);

  let note = isShared ? 'It’s neck and neck.' : 'Everyone is chasing you.';
  if (ahead) {
    note = `${points(ahead.score - mine.score)} behind ${playerById(players, ahead.id).name}.`;
  } else if (isOver) {
    note = 'Take a bow.';
  }
  if (isOver) note += ' Stay put for another show.';
  return (
    <PhoneMessage
      me={me}
      corner={corner}
      title={isOver && mine.rank === 1 && !isShared ? 'You win!' : place(mine.rank, isShared)}
      big={points(mine.score)}
      art={monsterArt(me.monster, mine.rank === 1 ? 'happy' : 'calm')}
      note={note}
    />
  );
}

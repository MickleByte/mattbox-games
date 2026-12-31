import type { ClientMessage, PublicPlayer, RevealedAnswer, RoomView } from '@mattbox/game';
import { monsterArt } from '../Art';
import { StoredSketch } from '../StoredSketch';
import { isIn, namesOf, place, playerById, points, type ViewOf } from '../show';
import { PhoneChain } from './PhoneChain';
import { PhoneDrawing } from './PhoneDrawing';
import { PhoneLobby } from './PhoneLobby';
import { PhoneMessage } from './PhoneMessage';
import { PhonePicking } from './PhonePicking';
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

  if (isIn(view, 'lobby')) return <PhoneLobby me={me} view={view} />;

  if (isIn(view, 'answering')) {
    const { yours } = view.phase;
    const next = yours.find(({ answered }) => !answered);
    if (!next) return <Done {...common} />;
    return (
      <PhoneWriting
        key={`${step} ${next.index}`}
        draftId={`${code} ${me.id} ${step} ${next.index}`}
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
        draftId={`${code} ${me.id} ${step}`}
        me={me}
        prompt={view.phase.prompt}
        corner="Final"
        endsAt={endsAt}
        isUpToDate={isUpToDate}
        onAnswer={(text) => send({ type: 'answer', step, prompt: 0, text })}
      />
    );
  }

  if (isIn(view, 'sketching')) {
    const { yours, turn, of } = view.phase;
    if (!yours || yours.sent) return <PassedOn me={me} corner={`Step ${turn} of ${of}`} />;
    return (
      <PhoneDrawing
        key={step}
        draftId={`${code} ${me.id} ${step}`}
        me={me}
        prompt={yours.line}
        endsAt={endsAt}
        isUpToDate={isUpToDate}
        onDraw={(drawing) => send({ type: 'draw', step, drawing })}
      />
    );
  }

  if (isIn(view, 'captioning')) {
    const { yours, turn, of } = view.phase;
    const corner = `Step ${turn} of ${of}`;
    if (!yours) return <SitOut me={me} corner={corner} />;
    if (yours.sent) return <PassedOn me={me} corner={corner} />;
    return (
      <PhoneWriting
        key={step}
        draftId={`${code} ${me.id} ${step}`}
        me={me}
        picture={<StoredSketch id={yours.sketch} label="The sketch you were passed" />}
        label="What’s going on here?"
        corner={corner}
        endsAt={endsAt}
        isUpToDate={isUpToDate}
        onAnswer={(text) => send({ type: 'answer', step, prompt: 0, text })}
      />
    );
  }

  if (isIn(view, 'unrolling')) {
    const { starter } = view.phase;
    if (starter === me.id) {
      return <PhoneChain me={me} view={view} onNext={() => send({ type: 'next', step })} />;
    }
    return <WatchTv {...common} note={`This is ${playerById(players, starter).name}’s chain.`} />;
  }

  if (isIn(view, 'picking')) {
    const { starter } = view.phase;
    if (starter === me.id) return <PhonePicking {...{ me, view, endsAt }} onPick={vote} />;
    const { name } = playerById(players, starter);
    return <WatchTv {...common} note={`${name} is picking a favourite.`} />;
  }

  if (isIn(view, 'favourite')) return <FavouriteResult {...common} view={view} />;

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

  if (isIn(view, 'suspense')) return <Suspense {...common} hasTv={view.hostConnected} />;
  if (isIn(view, 'reveal')) {
    return <MatchupResult {...common} view={view} />;
  }

  if (isIn(view, 'final-reveal')) {
    const mine = view.phase.answers.find(({ author }) => author === me.id);
    return (
      <PhoneMessage
        {...common}
        title={mine ? 'Your final answer' : 'You sat that one out'}
        big={mine && `+${points(mine.points)}`}
        art={monsterArt(me.monster, mine && mine.points > 0 ? 'happy' : 'sad')}
        note={mine ? votesNote(mine, players) : 'The results are on the big screen.'}
      />
    );
  }

  if (isIn(view, 'scoreboard') || isIn(view, 'winner')) return <Place {...common} view={view} />;
  return null;
}

type Common = { me: PublicPlayer; corner: string };

const Suspense = ({ hasTv, ...common }: Common & { hasTv: boolean }) => (
  <PhoneMessage
    {...common}
    title={hasTv ? 'Drum roll…' : 'Hold that thought…'}
    art="bag-flat"
    note={hasTv ? 'Eyes on the big screen.' : 'The big screen has dropped out. Waiting for it.'}
  />
);

const Done = (common: Common) => (
  <PhoneMessage
    {...common}
    title="Bag on. You’re done"
    art="bag-calm"
    note="Waiting for the others. No peeking."
  />
);

const PassedOn = (common: Common) => (
  <PhoneMessage
    {...common}
    title="Lovely. Passing it on"
    art={monsterArt(common.me.monster, 'happy')}
    note="Waiting for the others. No peeking."
  />
);

const WatchTv = ({ note, ...common }: Common & { note: string }) => (
  <PhoneMessage
    {...common}
    title="Eyes on the big screen"
    art={monsterArt(common.me.monster, 'calm')}
    note={note}
  />
);

const SitOut = (common: Common) => (
  <PhoneMessage
    {...common}
    title="Sit this one out"
    art={monsterArt(common.me.monster, 'calm')}
    note="Nobody sketched anything for you to describe. Back in a moment."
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

function FavouriteResult({ view, ...common }: Common & { view: ViewOf<'favourite'> }) {
  const { me } = common;
  const { phase, players } = view;
  const { starter, links, authors, pick } = phase;
  const isStarter = starter === me.id;
  const starterName = playerById(players, starter).name;
  const picked = pick === null ? undefined : links[pick];
  const author = pick === null ? undefined : authors[pick];
  const calm = monsterArt(me.monster, 'calm');
  if (!picked || !author) {
    return (
      <PhoneMessage
        {...common}
        title="No favourite this time"
        art={calm}
        note={isStarter ? 'You didn’t pick one in time.' : `${starterName} didn’t pick one.`}
      />
    );
  }
  if (author === me.id) {
    return (
      <PhoneMessage
        {...common}
        title={`${starterName} picked yours!`}
        big={`+${points(phase.points)}`}
        made={picked}
        art={monsterArt(me.monster, 'happy')}
      />
    );
  }
  const { name } = playerById(players, author);
  return (
    <PhoneMessage
      {...common}
      title={isStarter ? 'Good choice' : `${name} takes it`}
      art={calm}
      note={
        isStarter
          ? `${name} gets ${points(phase.points)} points.`
          : `${starterName} liked ${name}’s ${'sketch' in picked ? 'sketch' : 'line'} best.`
      }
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

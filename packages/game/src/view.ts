import type { Side } from './matchup';
import { sideOf } from './matchup';
import { movesOnAt } from './phase';
import { activePlayers, type Member, type Room } from './room';
import { RULES } from './rules';
import { awaitsTv, hidesVotes, isPlayed, matchupAt, revealMs, waitingFor } from './show';
import { type Standing, standings } from './standings';

export type PublicPlayer = {
  id: string;
  name: string;
  monster: number;
  connected: boolean;
  /** Removed by the host. Still listed, because an answer of theirs may be on screen. */
  gone: boolean;
};

export type RevealedAnswer = {
  text: string | null;
  author: string;
  voters: string[];
  points: number;
  sweep: boolean;
};

/** Times are sent as lengths, in milliseconds, because screens' own clocks differ. */
type Clock = {
  /** Until the clock on screen reaches zero. */
  remainingMs: number;
  /** Until the show can move on. */
  movesOnInMs: number;
};

/** Without `movesOnInMs`, the show waits for the TV. */
type RevealClock = Pick<Clock, 'remainingMs'> & Partial<Clock>;

type Matchup = { round: number; number: number; of: number; prompt: string };

export type PhaseView =
  | { name: 'lobby' }
  | (Clock & {
      name: 'answering';
      round: number;
      finished: string[];
      /** Only the prompts this player must answer. Empty for the TV. */
      yours: { index: number; prompt: string; answered: boolean }[];
    })
  | (Clock &
      Matchup & {
        name: 'voting';
        answers: [string, string];
        /** Null when the count would give something away. */
        votes: { in: number; needed: number } | null;
        youWroteOne: boolean;
        yourVote: Side | null;
      })
  | (RevealClock & Matchup & { name: 'reveal'; answers: [RevealedAnswer, RevealedAnswer] })
  | (Clock & { name: 'scoreboard'; round: number; standings: Standing[] })
  | (Clock & { name: 'final-answering'; prompt: string; finished: string[] })
  | (Clock & {
      name: 'final-voting';
      prompt: string;
      answers: string[];
      votes: { in: number; needed: number };
      yourAnswer: number | null;
      yourVote: number | null;
    })
  | (RevealClock & { name: 'final-reveal'; prompt: string; answers: RevealedAnswer[] })
  | { name: 'winner'; standings: Standing[] }
  /** What phones get instead of a result that the TV is still building up to. */
  | { name: 'suspense' };

export type RoomView = {
  code: string;
  you: Member;
  step: number;
  hostConnected: boolean;
  players: PublicPlayer[];
  phase: PhaseView;
};

/** What one screen may see. Tokens, connections and unrevealed authors never leave the backend. */
export function viewFor(room: Room, member: Member, now: number): RoomView {
  return {
    code: room.code,
    you: member,
    step: room.step,
    hostConnected: room.host.connectionId !== null,
    players: room.players.map(({ id, name, monster, connectionId, gone = false }) => ({
      id,
      name,
      monster,
      connected: connectionId !== null,
      gone,
    })),
    phase: phaseView(room, member.role === 'player' ? member.id : null, now),
  };
}

function tally(room: Room, votes: object) {
  const count = Object.keys(votes).length;
  return { in: count, needed: count + waitingFor(room).length };
}

function phaseView(room: Room, me: string | null, now: number): PhaseView {
  const { phase } = room;
  const clock = (deadline: number): Clock => ({
    remainingMs: Math.max(0, deadline - now - RULES.graceMs),
    movesOnInMs: Math.max(0, movesOnAt(phase.name, deadline) - now),
  });
  /** Until the TV has shown a result, it has the full time for it, however late it is. */
  const revealClock = (deadline: number): RevealClock =>
    awaitsTv(room)
      ? { remainingMs: Math.max(0, (revealMs(room) ?? 0) - RULES.graceMs) }
      : clock(deadline);
  const finalPrompt = room.deck?.final ?? '';
  const isSecret = me !== null && room.shownStep !== room.step;

  switch (phase.name) {
    case 'lobby':
      return { name: 'lobby' };

    case 'answering': {
      const { round, matchups, deadline } = phase;
      const assigned = (id: string) =>
        matchups.flatMap((matchup, index) => {
          const side = sideOf(matchup, id);
          if (side === null) return [];
          return [{ index, prompt: matchup.prompt, answered: matchup.answers[side] !== null }];
        });
      const yours = me ? assigned(me) : [];
      return { name: 'answering', round, finished: finished(room), yours, ...clock(deadline) };
    }

    case 'voting':
    case 'reveal': {
      const { round, matchups, index, deadline } = phase;
      const { prompt, answers, authors, votes } = matchupAt(phase);
      const played = matchups.filter(isPlayed);
      const place = {
        round,
        number: played.indexOf(matchupAt(phase)) + 1,
        of: played.length,
        prompt,
      };
      if (phase.name === 'voting') {
        return {
          name: 'voting',
          ...place,
          ...clock(deadline),
          answers: answers as [string, string],
          votes: hidesVotes(room) ? null : tally(room, votes),
          youWroteOne: me !== null && sideOf(matchups[index] ?? matchupAt(phase), me) !== null,
          yourVote: me ? (votes[me] ?? null) : null,
        };
      }
      if (isSecret) return { name: 'suspense' };
      const revealed = (side: Side): RevealedAnswer => ({
        text: answers[side],
        author: authors[side],
        voters: whoVotedFor(votes, side),
        ...phase.results[side],
      });
      return {
        name: 'reveal',
        ...place,
        ...revealClock(deadline),
        answers: [revealed(0), revealed(1)],
      };
    }

    case 'scoreboard':
      return {
        name: 'scoreboard',
        round: phase.round,
        standings: standings(activePlayers(room)),
        ...clock(phase.deadline),
      };

    case 'final-answering':
      return {
        name: 'final-answering',
        prompt: finalPrompt,
        finished: finished(room),
        ...clock(phase.deadline),
      };

    case 'final-voting': {
      const mine = phase.entries.findIndex(({ author }) => author === me);
      return {
        name: 'final-voting',
        prompt: finalPrompt,
        answers: phase.entries.map(({ text }) => text),
        votes: tally(room, phase.votes),
        yourAnswer: mine === -1 ? null : mine,
        yourVote: me ? (phase.votes[me] ?? null) : null,
        ...clock(phase.deadline),
      };
    }

    case 'final-reveal':
      if (isSecret) return { name: 'suspense' };
      return {
        name: 'final-reveal',
        prompt: finalPrompt,
        answers: phase.entries.map(({ author, text }, i) => ({
          text,
          author,
          voters: whoVotedFor(phase.votes, i),
          points: phase.points[i] ?? 0,
          sweep: false,
        })),
        ...revealClock(phase.deadline),
      };

    case 'winner':
      if (isSecret) return { name: 'suspense' };
      return { name: 'winner', standings: standings(activePlayers(room)) };
  }
}

function finished(room: Room): string[] {
  const waiting = waitingFor(room);
  return activePlayers(room)
    .map(({ id }) => id)
    .filter((id) => !waiting.includes(id));
}

function whoVotedFor(votes: Record<string, number>, choice: number): string[] {
  return Object.entries(votes)
    .filter(([, vote]) => vote === choice)
    .map(([id]) => id);
}

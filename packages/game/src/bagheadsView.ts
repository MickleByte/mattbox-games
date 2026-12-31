import type { Side } from './matchup';
import { isPlayed, matchupAt, sideOf } from './matchup';
import { activePlayers, type Room } from './room';
import { standings } from './standings';
import type { ClocksView, PhaseView, RevealedAnswer } from './view';

type Progress = { waiting: string[]; hidesVotes: boolean };

/** What a player may see of Bagheads, or the TV if `me` is null. */
export function bagheadsView(
  room: Room,
  me: string | null,
  { clock, revealClock }: ClocksView,
  { waiting, hidesVotes }: Progress,
): PhaseView {
  const { phase } = room;
  const finalPrompt = room.deck?.final ?? '';
  const finished = activePlayers(room)
    .map(({ id }) => id)
    .filter((id) => !waiting.includes(id));
  const tally = (votes: object) => {
    const count = Object.keys(votes).length;
    return { in: count, needed: count + waiting.length };
  };

  switch (phase.name) {
    case 'answering': {
      const { round, matchups } = phase;
      const assigned = (id: string) =>
        matchups.flatMap((matchup, index) => {
          const side = sideOf(matchup, id);
          if (side === null) return [];
          return [{ index, prompt: matchup.prompt, answered: matchup.answers[side] !== null }];
        });
      const yours = me ? assigned(me) : [];
      return { name: 'answering', round, finished, yours, ...clock };
    }

    case 'voting':
    case 'reveal': {
      const { round, matchups, index } = phase;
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
          ...clock,
          answers: answers as [string, string],
          votes: hidesVotes ? null : tally(votes),
          youWroteOne: me !== null && sideOf(matchups[index] ?? matchupAt(phase), me) !== null,
          yourVote: me ? (votes[me] ?? null) : null,
        };
      }
      const revealed = (side: Side): RevealedAnswer => ({
        text: answers[side],
        author: authors[side],
        voters: whoVotedFor(votes, side),
        ...phase.results[side],
      });
      return {
        name: 'reveal',
        ...place,
        ...revealClock,
        answers: [revealed(0), revealed(1)],
      };
    }

    case 'scoreboard':
      return {
        name: 'scoreboard',
        round: phase.round,
        standings: standings(activePlayers(room)),
        ...clock,
      };

    case 'final-answering':
      return {
        name: 'final-answering',
        prompt: finalPrompt,
        finished,
        ...clock,
      };

    case 'final-voting': {
      const mine = phase.entries.findIndex(({ author }) => author === me);
      return {
        name: 'final-voting',
        prompt: finalPrompt,
        answers: phase.entries.map(({ text }) => text),
        votes: tally(phase.votes),
        yourAnswer: mine === -1 ? null : mine,
        yourVote: me ? (phase.votes[me] ?? null) : null,
        ...clock,
      };
    }

    case 'final-reveal':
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
        ...revealClock,
      };

    default:
      throw new Error(`Bagheads has no ${phase.name}`);
  }
}

function whoVotedFor(votes: Record<string, number>, choice: number): string[] {
  return Object.entries(votes)
    .filter(([, vote]) => vote === choice)
    .map(([id]) => id);
}

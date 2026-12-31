export const RULES = {
  minPlayers: 3,
  maxPlayers: 8,
  normalRounds: 2,
  maxAnswerLength: 45,
  maxNameLength: 12,

  answerSeconds: 90,
  voteSeconds: 20,
  revealSeconds: 9,
  scoreboardSeconds: 9,
  /** Clocks on screen reach zero this long before time is really up, so last-gasp answers count. */
  graceMs: 1000,
  /** Then the show waits this long before moving on, while answers that made it are being saved. */
  settleMs: 500,

  /** Shared between two answers in proportion to their votes. */
  matchupPoints: 1000,
  /** For winning every vote, when there were enough of them to mean something. */
  sweepBonus: 250,
  sweepMinVotes: 2,
  finalMultiplier: 3,
} as const;

export function canStart(playerCount: number): boolean {
  return playerCount >= RULES.minPlayers && playerCount <= RULES.maxPlayers;
}

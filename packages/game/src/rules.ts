export const RULES = {
  minPlayers: 3,
  maxPlayers: 8,
  normalRounds: 2,
  maxAnswerLength: 45,
  maxNameLength: 12,
  /** The most that fits on the sign. */
  maxPromptLength: 90,
  /** Keeps the whole list within one message to the admin panel. */
  maxPrompts: 600,

  /** The most people who work on one chain in Sketchy Lines. */
  maxTurns: 5,

  answerSeconds: 90,
  voteSeconds: 20,
  revealSeconds: 9,
  scoreboardSeconds: 9,
  sketchSeconds: 75,
  captionSeconds: 40,
  linkSeconds: 15,
  /**
   * Clocks on screen reach zero this long before time is really up, so that last-gasp answers count.
   * Phones allow for the delay they have measured, so this only has to cover a sudden slowdown.
   */
  graceMs: 2000,
  /**
   * Then the show waits this long for answers and votes that made it to be saved. Saving one takes
   * a few hundredths of a second, even when it has to try again.
   */
  settleMs: 1500,

  /** Shared between two answers in proportion to their votes. */
  matchupPoints: 1000,
  /** For winning every vote, when there were enough of them to mean something. */
  sweepBonus: 250,
  sweepMinVotes: 2,
  finalMultiplier: 3,
  /** For making the starter's favourite in Sketchy Lines. */
  favouritePoints: 1000,
} as const;

export function canStart(playerCount: number): boolean {
  return playerCount >= RULES.minPlayers && playerCount <= RULES.maxPlayers;
}

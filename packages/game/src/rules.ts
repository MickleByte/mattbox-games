export const RULES = {
  minPlayers: 3,
  maxPlayers: 8,
  normalRounds: 2,
  promptsPerPlayer: 2,
  maxAnswerLength: 45,
  maxNameLength: 12,
  answerSeconds: 90,
  voteSeconds: 20,
} as const;

export function canStart(playerCount: number): boolean {
  return playerCount >= RULES.minPlayers && playerCount <= RULES.maxPlayers;
}

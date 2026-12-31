export type Standing = { id: string; score: number; rank: number };

/** Best first. Equal scores share a rank, and the next rank skips past them: 1, 2, 2, 4. */
export function standings(players: readonly { id: string; score: number }[]): Standing[] {
  return players
    .map(({ id, score }) => ({
      id,
      score,
      rank: 1 + players.filter((other) => other.score > score).length,
    }))
    .sort((a, b) => a.rank - b.rank);
}

# Scope

Party games for 3-8 people in one room. A TV or laptop shows the host screen, and players join from a phone browser with a room code. The host chooses the game in the lobby.

- **Bagheads:** players write funny answers to prompts, two answers go head to head, and everyone else votes.
- **Sketchy Lines:** players draw a prompt, the next player says what they see, someone else draws that, and so on. The technical design is in [sketchy-lines.md](sketchy-lines.md).

**Out of scope:** player accounts, saved history, audience mode, voice narration, matchmaking, remote play.

## Architecture

- **UI:** static site in S3 behind CloudFront, using the CloudFront URL.
- **Backend:** API Gateway WebSocket API and Lambda (Node).
- **Storage:** DynamoDB on-demand, with TTL on room data.
- **Infrastructure:** AWS CDK in TypeScript. One stack definition, parameterised by stage, in eu-west-2.
- **Cost:** nothing with a standing charge, so no NAT, Secrets Manager, provisioned capacity or containers.
- **Game rules** live in `packages/game`, which never imports AWS code.
- **Timers:** the phase deadline is stored in DynamoDB. Clients report when it passes; the backend checks the deadline and advances exactly once.
- **Rooms:** each room is one DynamoDB item with a version number. Every change is saved only if the version has not moved, and retried if it has, so simultaneous taps are never lost.
- **Views:** after each change, every screen is sent its own view of the room, holding only what it may see.
- **Seats:** a private token in the browser lets a phone or TV take its place again after a refresh or a lost connection.
- **Leaving:** a player can leave at any time. The show goes on as if the host had removed them, but while the show is on, the same phone can join with the same code and get its place and score back. Once there is a winner, it can join the next show. Someone the host removed cannot come back until then.
- **Closing:** the host can close the room at any time. The room is deleted, and every phone is told and goes back to the join screen.
- **One UI build** serves every environment. The backend URL comes from a runtime config file.

## Bagheads rules

- Two normal rounds, then a final.
- **Normal round:** as many prompts as players. Each prompt goes to two players, and each player gets two prompts.
- Only players who did not write either answer vote.
- Points are the share of votes x 1000, doubled in round two. Winning every vote, with at least two cast, adds a bonus.
- Clocks on screen reach zero two seconds early, and anything still in a phone's answer box is sent then, so last-gasp answers count.
- A missing answer loses to a submitted one. If both are missing, the matchup is skipped.
- **Final:** everyone answers the same prompt, then votes for one answer that is not their own. Points are tripled. Ties are joint wins.
- The host can skip ahead, end the show, or remove a player. Answers a removed player already sent still count, and nobody waits for them. For the rest of that round the vote count is hidden and each vote runs its full time, because either could give away who wrote what. The same goes for a player who leaves, even if they come back. With fewer than three players left, the show goes to the winner.
- Default timers are 90 seconds to answer and 20 to vote. All timers are configurable so tests run quickly.

## Sketchy Lines rules

A **line** is words and a **sketch** is a drawing. A **chain** is a starting prompt and everything that grew from it.

### Making the chains

- Everyone gets a different starting prompt and sketches it. That starts their chain.
- Each chain then passes to someone new at every step, who writes a line for the sketch or sketches the line. They see only the step before theirs. Everyone works at once, on a different chain each.
- A full chain is the starting prompt and its first sketch, then line, sketch, line, sketch from other players. That is five steps, each by a different person.
- With three or four players, a chain has as many steps as there are players. Nobody works on the same chain twice.
- The passing order is shuffled, so a chain does not always pass between the same two people.
- 75 seconds to sketch and 40 to write a line. Whatever is on the phone when time runs out is sent, two seconds early as in Bagheads.
- If someone sends nothing, the next player gets the latest sketch or line that the chain does have. The starting prompt counts as a line. If they need a sketch and there is none, they sit that step out.

### The reveal

- One chain at a time. The TV shows it as one board, in order: the starting prompt, then every sketch and line. It opens on the starting prompt and the first sketch, with an empty space for each step to come.
- The player who started the chain fills the next space from their phone. After 15 seconds it fills by itself, so a dead phone cannot stall the show.
- A step that nobody sent has no space on the board.
- Then they have 20 seconds to pick a favourite from the lines and sketches that other players made. They cannot pick the starting prompt or their own sketch. Its author gets 1,000 points. No pick, no points. If other players added nothing, there is no pick.
- Until the pick, the TV says whose chain it is, and nothing about who made the rest. Then the same board shows who made each sketch and line, and who got the points.
- Names come out after each chain, not after the last one, because finding out is half the fun. So a sharp player can work out some of the later ones: everyone adds one thing at every step, and nobody gets the same chain twice. With three players, the first chain gives away the rest. That is part of the game, and nothing is sent that says so.
- Most points wins. Ties are joint wins.

### How long it takes

Worked out from the clocks. Nobody has timed a game with real people yet, so whether the timers are right is still open: see [the party test](party-test.md).

| Players | Making the chains, at most | Reveal, at an easy pace | Whole game | If every clock runs out |
| ------- | -------------------------- | ----------------------- | ---------- | ----------------------- |
| 3       | 3 minutes                  | 1 to 2 minutes          | 3 to 5     | 7                       |
| 5       | 5 minutes                  | 3 minutes               | 6 to 8     | 14                      |
| 8       | 5 minutes                  | 5 minutes               | 8 to 10    | 19                      |

An easy pace is four seconds a step, eight to pick and nine to see who made what. Bagheads with eight players takes 13 minutes if every clock runs out. More players make only the reveal longer, because everyone works at once.

### Leaving early

- The host can skip ahead, end the show, or remove a player. What a removed player already sent stays in its chain, and nobody waits for them. Their own chain is still revealed, by the clock and with no pick.
- If the show ends, or drops below three players, before the first reveal, it goes back to the lobby. After that it goes to the winner, on the scores so far.

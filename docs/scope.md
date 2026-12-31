# MVP scope

A party game for 3-8 people in one room. A TV or laptop shows the host screen, and players join from a phone browser with a room code. Players write funny answers to prompts, two answers go head to head, and everyone else votes.

**Out of scope:** drawing game, player accounts, saved history, audience mode, voice narration, matchmaking, remote play.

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
- **One UI build** serves every environment. The backend URL comes from a runtime config file.

## Game rules

- Two normal rounds, then a final.
- **Normal round:** as many prompts as players. Each prompt goes to two players, and each player gets two prompts.
- Only players who did not write either answer vote.
- Points are the share of votes x 1000, doubled in round two. Winning every vote, with at least two cast, adds a bonus.
- Clocks on screen reach zero two seconds early, and anything still in a phone's answer box is sent then, so last-gasp answers count.
- A missing answer loses to a submitted one. If both are missing, the matchup is skipped.
- **Final:** everyone answers the same prompt, then votes for one answer that is not their own. Points are tripled. Ties are joint wins.
- The host can skip ahead, end the show, or remove a player. Answers a removed player already sent still count, and nobody waits for them. For the rest of that round the vote count is hidden and each vote runs its full time, because either could give away who wrote what. With fewer than three players left, the show goes to the winner.
- Default timers are 90 seconds to answer and 20 to vote. All timers are configurable so tests run quickly.

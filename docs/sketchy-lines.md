# Sketchy Lines: technical design

The rules are in [scope.md](scope.md) and the screens are in [design](design/README.md). In code this game is `sketch`, and the first one is `bagheads`.

**Verdict:** it fits what is there. No new AWS resources, permissions or packages.

## Drawings are strokes, not images

A drawing is a list of strokes: a colour number, a width number, and points on a 0-1000 grid. The code is in `packages/game/src/drawing.ts`.

- Safe: the backend checks a few whole numbers and strings of letters and digits. There is no image or SVG from a stranger to decode, and the content security policy stays as it is.
- Sharp on a phone and a 1080p TV, and the TV can replay it being drawn.
- Small. Points that add nothing are left out, and the rest are packed into four characters each. As plain numbers, 75 seconds of non-stop circles came to 35 KB. Packed, it is 18 KB, plus about 10 bytes for each stroke. Ordinary drawings are a few KB.
- The pad must take at most 60 points a second, because some phones report more. The cap is 24 KB, and the pad says when the drawing is full.

The cap matters: API Gateway closes a connection that sends a frame over 32 KB, and browsers give no control over frames.

## Where drawings live

- Each drawing is its own item, `ROOM#<code>` / `DRAWING#<id>`, and is deleted after a day. The room holds only its ID. A room goes six hours after its last change, and a drawing never changes, so it needs longer than that to outlast a show with a long break in it.
- They cannot go in the room item. It is rewritten on every tap, and an eight-player game has up to 24 drawings, which at the cap is well over DynamoDB's 400 KB limit.
- They do not go in views either. Every screen gets a new view on every change and every ping. A view names a drawing, and the screen asks for it once with `get-drawing` and keeps it.
- The backend hands a drawing over only if its ID is in that member's current view, so the rule about who sees what stays in one place. Otherwise the answer is null, not an error, because the view may just have changed.

## More than one game

- `room.game` says which game it is. Rooms without it are Bagheads.
- `show.ts` runs a show, whichever game it is: start, skip, time up, remove, end. It asks the game in `game.ts` for everything else. A game is one object that says how to start and move on, who we are waiting for, how to take an answer or a vote, and what each screen may see. Bagheads is in `bagheads.ts`.
- Every phase has to say in `phase.ts` whether players send things in it, because then the show waits for the last of them to be saved.
- The TV and phones choose a scene by phase name already, so new scenes slot in.

## Messages

| Message       | From            | Carries                                      |
| ------------- | --------------- | -------------------------------------------- |
| `choose-game` | TV, in lobby    | game                                         |
| `draw`        | phone           | step, drawing                                |
| `answer`      | phone           | as now, for lines                            |
| `next`        | starter's phone | step                                         |
| `vote`        | starter's phone | as now, for the favourite                    |
| `get-drawing` | any screen      | drawing ID. The reply is a `drawing` message |

Only `draw` may be over today's 4 KB limit, up to 28 KB. Sending one twice is harmless, because the first one counts.

## Prompts

Drawing prompts get their own item, `PROMPTS` / `SKETCH`. The current version rewrites the whole Bagheads item on every edit and drops fields it does not know. After a rollback, one admin edit would wipe any drawing prompts kept in there. The deploy's prompt filler can already write to that key.

## Screens

| Where | New                                     | Changed                                        |
| ----- | --------------------------------------- | ---------------------------------------------- |
| TV    | Pick a game, reveal, picking, favourite | Lobby (tonight's game), writing, scenes, sound |
| Phone | Sketch, write, run the reveal, pick one | Lobby (tonight's game), results                |
| Admin | None                                    | Prompts page gets a tab per game               |

## Fitting the delivery loop

- **Every merge goes to prod.** While it was being built, the game showed only when the TV's link had `?try=sketch`. It worked in prod too, so the same E2E tests ran on the local stack, the PR stack and prod.
- **One PR at a time.** Recent runs took about 4 minutes on a PR stack and 4 to 5 for prod. Stacked PRs still merge one by one, so small issues matter more than parallel ones.
- **PR stacks** need no change, because there is nothing new for their role to create. An S3 bucket for images would have changed that.
- **Rollback:** a room in the middle of the new game would break if prod rolled back. That is one party's game, not lost data. Everything else stored works with the version before.
- **Automatic rollback is unproven** while [#5](https://github.com/MickleByte/mattbox-games/issues/5) is open, so take most care with changes that Bagheads shares.
- **The reviewer reads `docs/scope.md`,** so a change to the rules goes there first, in its own PR or the same one.
- **E2E time:** the test job may take 15 minutes. One three-player game with short timers, plus one test for refreshing mid-drawing, is enough. The eight-player game goes in the party test.
- **What tests cannot tell us:** Playwright draws with a mouse in Chromium. Scrolling, back-swipes and stray palms on an iPhone need a real phone.

The work is in the [Second game](https://github.com/MickleByte/mattbox-games/milestone/3) milestone, in order.

## Still to decide

- Whether three players is enough. Their chains have only three steps, so there are two things to pick from. [#54](https://github.com/MickleByte/mattbox-games/issues/54) should settle it.

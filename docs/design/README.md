# Design: the comedy club

Every player is a monster. The screens in [screens](screens) are the target for layout, wording and tone. Names, scores, prompts, sketches and the QR code in them are samples.

## Bagheads

When a player finishes writing, a paper bag goes over their head, and it stays on until the reveal.

| Moment | TV | Phone |
|---|---|---|
| Lobby | [lobby](screens/1-lobby-tv.png) | [join](screens/1-join-phone.png), [waiting](screens/1-waiting-phone.png) |
| Writing | [writing](screens/2-writing-tv.png) | [writing](screens/2-writing-phone.png), [done](screens/2-done-phone.png) |
| Voting | [voting](screens/3-voting-tv.png) | [voting](screens/3-voting-phone.png), [own matchup](screens/3-own-matchup-phone.png) |
| Reveal | [reveal](screens/4-reveal-tv.png) | [result](screens/4-result-phone.png) |
| Scoreboard | [scoreboard](screens/5-scoreboard-tv.png) | |
| Final vote | [final](screens/6-final-tv.png) | [final](screens/6-final-phone.png) |
| Winner | [winner](screens/7-winner-tv.png) | [end](screens/7-end-phone.png) |

## Sketchy Lines

No bags here: they belong to Bagheads. Players are on the TV in the lobby and while they work. The pictures also show "Done" tags and a count of who has finished. Both were left out: when someone misses a turn, they can give away who made the sketch that is passed on. Then they leave the stage, and the reveal is a board that fills up one step at a time.

| Moment | TV | Phone |
|---|---|---|
| Lobby | [tonight's game](screens/sketchy-lines/1-lobby-tv.png), [choosing a game](screens/sketchy-lines/1-choose-game-tv.png) | As in Bagheads, plus the name of the game |
| Sketching | [sketching](screens/sketchy-lines/2-drawing-tv.png) | [sketching](screens/sketchy-lines/2-drawing-phone.png) |
| Writing a line | As for sketching | [writing](screens/sketchy-lines/2-naming-phone.png), [with the keyboard open](screens/sketchy-lines/2-naming-keyboard-phone.png) |
| Reveal | [opening](screens/sketchy-lines/3-reveal-start-tv.png), [filling up](screens/sketchy-lines/3-reveal-tv.png) | [the chain's starter](screens/sketchy-lines/3-reveal-phone.png). Everyone else watches the TV |
| Picking | [picking](screens/sketchy-lines/4-picking-tv.png) | [picking](screens/sketchy-lines/4-picking-phone.png) |
| Favourite | [who made what](screens/sketchy-lines/5-favourite-tv.png) | [the winner of the points](screens/sketchy-lines/5-favourite-phone.png) |
| Winner | As in Bagheads | As in Bagheads |

The [prompt admin page](screens/sketchy-lines/6-admin-prompts.png) has a tab for each game. Its prompts also have tick boxes, which came later, and a bar that stays in view to switch everything ticked on or off.

- The choices on the phone are in chain order, with the same numbers as on the TV.
- The board must work with three, four and five steps.

## Rules

- **Never give the author away.** No player colours, names or join order near an answer, line or sketch until its author is revealed.
  - Bagheads: bagged players look identical, with the same bag, same tuxedo and same `bag-calm` face.
  - Sketchy Lines: no monsters on the TV from the reveal until the favourite is picked. The marquee says whose chain it is, which gives away only its first sketch.
- **TV:** drawn at 1280x720, and must work at 1920x1080. Readable from across a room, so nothing smaller than 24px at 1280 wide.
- **Phone:** drawn at 390x844. Touch targets are at least 44px, and "Send it" must stay visible above the open keyboard.
- **Eight players:** the screens show six. Every screen must also work with three and eight, and with 45-character answers and 12-character names.
- **Buttons that run the show** ("Start the show", "Play again") are on the TV screen. The one exception is the reveal in Sketchy Lines, which the chain's starter runs from their phone.
- **The way out:** "Leave" is at the top of every phone screen, away from anything a player taps in a hurry, and "Close the room" is in the TV's menu. Both ask first. The pictures were made before these.
- Respect `prefers-reduced-motion`.

## Movement and sound

- Results wait for a beat: a drum roll, then the votes, then the bags come off. The beats are in `useBeats.ts`. The TV says when it is done, and only then are phones sent the result, so no phone gives it away.
- Movement is in the last part of `tv.css`. It is switched off by `prefers-reduced-motion`.
- In Sketchy Lines, an arrow draws itself to the next space, and then the sketch there draws itself line by line. What was rubbed out never shows. The times are in `movement.ts`.
- Sound plays on the TV only. Every effect and tune is made in code in `packages/web/src/sound`, written for this game, so there are no audio files and nothing to license.

## Style

Colours and fonts are variables in `packages/web/src/theme.css`. Shrikhand is for marquee signs only; Grandstander is for everything else.

Artwork is in `packages/web/public/art`: eight monsters (`bunny`, `spike`, `cyclops`, `horns`, `stalks`, `cloud`, `chomp`, `fringe`) in `calm`, `happy` and `sad`; the bag in `calm`, `flat` and `sad`; and two tuxedos to stand below a head, `tux` and `tux-cheer`. Show it with the `Art` component.

# Design: the comedy club

Every player is a monster. When they finish writing, a paper bag goes over their head, and it stays on until the reveal. The screens in [screens](screens) are the target for layout, wording and tone. Names, scores, prompts and the QR code in them are samples.

| Moment | TV | Phone |
|---|---|---|
| Lobby | [lobby](screens/1-lobby-tv.png) | [join](screens/1-join-phone.png), [waiting](screens/1-waiting-phone.png) |
| Writing | [writing](screens/2-writing-tv.png) | [writing](screens/2-writing-phone.png), [done](screens/2-done-phone.png) |
| Voting | [voting](screens/3-voting-tv.png) | [voting](screens/3-voting-phone.png), [own matchup](screens/3-own-matchup-phone.png) |
| Reveal | [reveal](screens/4-reveal-tv.png) | [result](screens/4-result-phone.png) |
| Scoreboard | [scoreboard](screens/5-scoreboard-tv.png) | |
| Final vote | [final](screens/6-final-tv.png) | [final](screens/6-final-phone.png) |
| Winner | [winner](screens/7-winner-tv.png) | [end](screens/7-end-phone.png) |

## Rules

- **Never give the author away.** Bagged players look identical: same bag, same tuxedo, same `bag-calm` face. No player colours, names or join order near an answer until the reveal.
- **TV:** drawn at 1280x720, and must work at 1920x1080. Readable from across a room, so nothing smaller than 24px at 1280 wide.
- **Phone:** drawn at 390x844. Touch targets are at least 44px, and "Send it" must stay visible above the open keyboard.
- **Eight players:** the screens show six. Every screen must also work with three and eight, and with 45-character answers and 12-character names.
- **Buttons that run the show** ("Start the show", "Play again") are on the TV screen.
- Respect `prefers-reduced-motion`.

## Style

Colours and fonts are variables in `packages/web/src/theme.css`. Shrikhand is for marquee signs only; Grandstander is for everything else.

Artwork is in `packages/web/public/art`: eight monsters (`bunny`, `spike`, `cyclops`, `horns`, `stalks`, `cloud`, `chomp`, `fringe`) in `calm`, `happy` and `sad`; the bag in `calm`, `flat` and `sad`; and two tuxedos to stand below a head, `tux` and `tux-cheer`. Show it with the `Art` component.

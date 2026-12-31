# Before a party

## Automated: eight players

`npm run party` plays a full game with eight players in about three minutes. Along the way players refresh, close the tab, wander off, double-tap everything, send an answer with one second to go and leave another unsent until the clock runs out. It checks that no answer is lost, everyone's vote counts once, and the scoreboard adds up.

It plays Sketchy Lines with eight players at the same time. There, someone never draws or picks, someone is removed, and phones and the TV refresh or close part-way. It checks that every sketch and line sent turns up once, under the right name, and that the scores add up.

It runs against the local stack. To use a deployed one, set its address:

```bash
BASE_URL=https://example.cloudfront.net npm run party
```

On GitHub, run the **Party test** workflow and give it the address. A pull request that changes the test runs it on prod.

## By hand: real phones

The automated test uses Chromium pretending to be an iPhone, so it cannot find problems that only Safari or a real keyboard has. Use at least one iPhone and one Android phone, on the party's Wi-Fi, with the TV you will use.

1. **Join** by scanning the QR code with the phone's camera.
2. **Write** an answer. "Send it" stays visible above the keyboard, and the page does not zoom in.
3. **Lock** the phone for a minute while writing, then unlock it. You are still in, and the clock is right.
4. **Switch** to another app and back during a vote.
5. **Drop the Wi-Fi** for ten seconds, then use mobile data.
6. **Close the tab**, scan the code again and rejoin with the button that has your name on it.
7. **Leave an answer unsent** until the clock stops. It appears on the TV.
8. **Listen** from the back of the room, and set the volume in the host menu.
9. **Read** the TV from the furthest seat.
10. Check that the TV or laptop **does not go to sleep** during a round.

For Sketchy Lines, also:

1. **Draw** with a finger, right up to the edges of the pad. The page does not scroll, zoom or go back, and the line keeps up with your finger.
2. **Rest your palm** on the screen while you draw, and use a second finger. Neither spoils the drawing.
3. **Turn** the phone on its side and back. The drawing is still there.
4. **Lock** the phone halfway through a drawing, then unlock it and carry on.
5. **Leave a drawing unsent** until the clock stops. It gets passed on.
6. **Tap through** your own chain while you watch the TV. It keeps up with you.
7. **Time a whole game**, and note where people wait or run out of time. Change the timers if it drags, and put the real times in [the rules](scope.md#how-long-it-takes).
8. **Play one game with three people**, with only two things to pick from. Is it still fun?

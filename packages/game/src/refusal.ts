const MESSAGES = {
  'no-room': 'There’s no show with that code. Check the TV and try again.',
  'code-taken': 'That didn’t work. Try again.',
  'room-full': 'This show is full. Eight is the limit.',
  'in-progress': 'This show has already started. You can join the next one.',
  'name-taken': 'Someone already has that name. Try another.',
  'name-invalid': 'Pick a name of 1 to 12 characters.',
  'lost-seat': 'We couldn’t find your seat. Join again.',
  'not-host': 'Only the big screen can do that.',
  'too-few': 'You need at least three players to start.',
  'too-late': 'Too late! Time ran out on that one.',
  'answer-invalid': 'Write something first, in 45 characters or fewer.',
  'cannot-vote': 'You can’t vote for that one.',
  'wrong-password': 'That’s not the password.',
  'too-many-tries': 'Too many tries. Wait 15 minutes and try again.',
  'admin-expired': 'Please log in again.',
  'prompt-invalid': 'A prompt needs 1 to 90 characters.',
  'sketch-prompt-invalid': 'Something to draw needs 1 to 45 characters.',
  'prompt-taken': 'There’s already a prompt like that.',
  'prompt-gone': 'Someone else has changed that prompt. Have another look.',
  'prompts-full': 'That’s the limit: 600 prompts.',
  'prompts-needed': 'A full game needs at least 16 normal prompts and one final.',
  'sketch-prompts-needed': 'A full game needs at least eight things to draw.',
  'bad-message': 'That didn’t work. Refresh and try again.',
} as const;

export type RefusalReason = keyof typeof MESSAGES;

/** Something the rules do not allow. The message is safe and friendly enough to show a player. */
export class Refusal extends Error {
  constructor(
    readonly reason: RefusalReason,
    message: string = MESSAGES[reason],
  ) {
    super(message);
  }
}

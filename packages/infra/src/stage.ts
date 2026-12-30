export const REGION = 'eu-west-2';

/** `prod`, or `pr-<number>` for the temporary stack that belongs to a pull request. */
export type Stage = 'prod' | `pr-${number}`;

export function parseStage(value: string | undefined): Stage {
  if (value === 'prod' || (value && /^pr-[1-9]\d*$/.test(value))) return value as Stage;
  throw new Error(`Stage must be "prod" or "pr-<number>", got ${JSON.stringify(value)}`);
}

export function stackName(stage: Stage): string {
  return `mattbox-${stage}`;
}

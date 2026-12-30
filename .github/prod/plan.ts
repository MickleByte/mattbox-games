/** Decides whether there is anything to deploy, and marks it as under way. */
import { appendFileSync } from 'node:fs';
import { env } from '../review/github.ts';
import { readHistory, setStatus, updateGate } from './prod.ts';
import { planRelease } from './rules.ts';

const frozen = process.env.FROZEN === 'true';
const { release, lastGood } = planRelease(await readHistory(), {
  frozen,
  forced: env('FORCED') === 'true',
});
appendFileSync(env('GITHUB_OUTPUT'), `release=${release}\nlast-good=${lastGood}\n`);

if (release) {
  console.log(`Deploying ${release}. Last good version: ${lastGood || 'none'}`);
  await setStatus(release, 'prod', { state: 'pending', description: 'Deploying' });
  await updateGate();
} else {
  console.log(frozen ? 'Deploys are frozen' : 'Prod is up to date');
}

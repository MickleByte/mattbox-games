/** Decides whether there is anything to deploy, and marks it as under way. */
import { appendFileSync } from 'node:fs';
import { env } from '../review/github.ts';
import { findLastGood, isFrozen, readHead, setStatus, updateGate } from './prod.ts';
import { shouldDeploy } from './rules.ts';

const { sha, state } = await readHead();
const frozen = isFrozen();

if (shouldDeploy({ state, frozen, forced: env('FORCED') === 'true' })) {
  const lastGood = await findLastGood();
  console.log(`Deploying ${sha}. Last good version: ${lastGood || 'none'}`);
  await setStatus(sha, 'prod', { state: 'pending', description: 'Deploying' });
  await updateGate();
  appendFileSync(env('GITHUB_OUTPUT'), `release=${sha}\nlast-good=${lastGood}\n`);
} else {
  console.log(frozen ? 'Deploys are frozen' : 'Prod is up to date');
  // Only one run happens at a time, so the run that was deploying this has died.
  if (state === 'pending') {
    await setStatus(sha, 'prod', { state: 'error', description: 'The deploy did not finish' });
  }
  // The freeze may be new, and changing it does not start a run.
  await updateGate();
}

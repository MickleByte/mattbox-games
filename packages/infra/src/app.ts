import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import { MattboxStack } from './MattboxStack';
import { parseStage, REGION, stackName } from './stage';

const app = new App();
const stage = parseStage(app.node.tryGetContext('stage'));

new MattboxStack(app, stackName(stage), {
  env: { region: REGION },
  webDist: join(import.meta.dirname, '../../web/dist'),
  keepData: stage === 'prod',
  tags: { app: 'mattbox', stage },
});

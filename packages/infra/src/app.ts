import { join } from 'node:path';
import { hashPassword } from '@mattbox/backend/password';
import { App } from 'aws-cdk-lib';
import { MattboxStack } from './MattboxStack';
import { previewLimits } from './preview';
import { parseStage, REGION, stackName } from './stage';

const app = new App();
const password = process.env.ADMIN_PASSWORD;
const stage = parseStage(app.node.tryGetContext('stage'));

new MattboxStack(app, stackName(stage), {
  env: { region: REGION },
  webDist: join(import.meta.dirname, '../../web/dist'),
  ...(stage === 'prod' ? { keepData: true } : previewLimits()),
  ...(password ? { adminPasswordHash: hashPassword(password) } : {}),
  tags: { app: 'mattbox', stage },
});

import { randomInt, randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import type { ClientMessage, PromptPack, RoomView, ServerMessage } from '@mattbox/game';
import { createHandler } from '../src/createHandler';
import { hashPassword } from '../src/password';
import { dynamoStore } from '../src/store';
import { startDatabase } from './database';

export const TEST_PASSWORD = 'open sesame';

export type TestScreen = Awaited<ReturnType<TestBackend['connect']>>;
export type TestBackend = Awaited<ReturnType<typeof startTestBackend>>;

/** Each screen brings its own token, so tests only mention it when it matters. */
type TestMessage = ClientMessage extends infer M
  ? M extends { type: 'create' | 'join' }
    ? Omit<M, 'token'> & { token?: string }
    : M
  : never;
type Reply<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

/** The real handler on a real local database, with the sockets and the clock under test control. */
export async function startTestBackend() {
  const database = await startDatabase('test');
  const db = DynamoDBDocumentClient.from(new DynamoDBClient(database.config));
  const store = dynamoStore(db, 'test');
  const inboxes = new Map<string, ServerMessage[]>();
  const clock = { now: Date.parse('2026-12-31T19:00:00Z') };
  const handler = createHandler({
    store,
    send: async (connectionId, message) => {
      const inbox = inboxes.get(connectionId);
      inbox?.push(message);
      return inbox !== undefined;
    },
    now: () => clock.now,
    randomInt: (max) => randomInt(max),
    newId: randomUUID,
    passwordHash: hashPassword(TEST_PASSWORD),
  });
  let connections = 0;

  async function connect(sourceIp = '192.0.2.1') {
    const connectedAt = ++connections;
    const connectionId = `c${connectedAt}`;
    const token = randomUUID();
    const inbox: ServerMessage[] = [];
    inboxes.set(connectionId, inbox);
    await handler({ requestContext: { connectionId, connectedAt, eventType: 'CONNECT' } });
    const last = <T extends ServerMessage['type']>(type: T) =>
      inbox.findLast((message): message is Reply<T> => message.type === type);
    return {
      connectionId,
      inbox,
      last,
      send: (message: TestMessage) =>
        handler({
          requestContext: {
            connectionId,
            connectedAt,
            eventType: 'MESSAGE',
            identity: { sourceIp },
          },
          body: JSON.stringify({ token, ...message }),
        }),
      sendRaw: (body: string | undefined) =>
        handler({ requestContext: { connectionId, connectedAt, eventType: 'MESSAGE' }, body }),
      /** Goes away without the backend being told. */
      vanish: () => inboxes.delete(connectionId),
      disconnect: async () => {
        inboxes.delete(connectionId);
        await handler({ requestContext: { connectionId, connectedAt, eventType: 'DISCONNECT' } });
      },
      /** The newest view, which is what a real screen would be showing. */
      view: (): RoomView => {
        const views = inbox.filter((message) => message.type === 'view');
        const newest = views.reduce((a, b) => (b.version >= a.version ? b : a));
        return newest.view;
      },
      seat: () => {
        const seated = last('seated');
        if (!seated) throw new Error('Never seated');
        return seated;
      },
    };
  }

  async function openRoom(names: string[] = [], timers = {}) {
    const tv = await connect();
    await tv.send({ type: 'create', timers });
    const { code } = tv.seat();
    const phones = [];
    for (const name of names) {
      const phone = await connect();
      await phone.send({ type: 'join', code, name });
      phones.push(phone);
    }
    return { tv, phones, code };
  }

  /** Stands in for someone editing the prompts. */
  const overwritePrompts = (pack: PromptPack) =>
    db.send(new PutCommand({ TableName: 'test', Item: { pk: 'PROMPTS', sk: 'META', ...pack } }));

  return { connect, openRoom, clock, store, overwritePrompts, stop: database.stop };
}

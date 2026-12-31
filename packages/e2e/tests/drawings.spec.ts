import type { Drawing, RoomView, ServerMessage } from '@mattbox/game';
import { expect, test } from './room';

/** Runs in the browser. Plays the first turn on bare sockets, with the biggest drawings there are. */
async function passOneRound(drawings: Drawing[]) {
  const { wsUrl } = await (await fetch('/config.json')).json();

  async function connect() {
    const socket = new WebSocket(wsUrl);
    const inbox: ServerMessage[] = [];
    let isClosed = false;
    socket.addEventListener('message', ({ data }) => inbox.push(JSON.parse(data)));
    socket.addEventListener('close', () => {
      isClosed = true;
    });
    async function until<T>(what: string, find: () => T | undefined): Promise<T> {
      for (let tries = 0; tries < 200; tries++) {
        const found = find();
        if (found !== undefined) return found;
        const refused = inbox.find((each) => each.type === 'refused');
        if (refused) throw new Error(`${refused.reason} while waiting for ${what}`);
        if (isClosed) throw new Error(`Closed while waiting for ${what}`);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`Never got ${what}`);
    }
    await until('a connection', () => (socket.readyState === WebSocket.OPEN ? true : undefined));
    const send = (message: object) => socket.send(JSON.stringify(message));
    const viewWhere = (what: string, test: (view: RoomView) => boolean) =>
      until(what, () => {
        const found = inbox.find((each) => each.type === 'view' && test(each.view));
        return found?.type === 'view' ? found.view : undefined;
      });
    const reply = <T extends ServerMessage['type']>(type: T) =>
      until(type, () =>
        inbox.find((each): each is Extract<ServerMessage, { type: T }> => each.type === type),
      );
    return { send, viewWhere, reply };
  }

  const token = () => crypto.randomUUID();
  const tv = await connect();
  tv.send({ type: 'create', token: token(), timers: {} });
  const { code } = await tv.reply('seated');
  const phones = [];
  for (const i of drawings.keys()) {
    const phone = await connect();
    phone.send({ type: 'join', token: token(), code, name: `P${i}` });
    await phone.reply('seated');
    phones.push(phone);
  }
  tv.send({ type: 'choose-game', game: 'sketch' });
  await tv.viewWhere('the new game', ({ game }) => game === 'sketch');
  tv.send({ type: 'start' });
  return Promise.all(
    phones.map(async (phone, i) => {
      const { step } = await phone.viewWhere('its turn', ({ phase }) => phase.name === 'sketching');
      phone.send({ type: 'draw', step, drawing: drawings[i] });
      const { phase } = await phone.viewWhere(
        'a sketch',
        (view) => view.phase.name === 'captioning',
      );
      if (phase.name !== 'captioning' || !phase.yours) throw new Error('Nothing to describe');
      phone.send({ type: 'get-drawing', id: phase.yours.sketch });
      return (await phone.reply('drawing')).drawing;
    }),
  );
}

test('the biggest drawings get from each phone to the next in one piece', async ({ page }) => {
  // 5 strokes of 4,800 characters each, which is just under the limit of 24 KB.
  const drawings = [1, 2, 3].map((colour): Drawing => {
    const points = 'AbCdEfGh'.repeat(600);
    return Array.from({ length: 5 }, () => [colour, 2, points]);
  });
  await page.goto('/');
  const received = await page.evaluate(passOneRound, drawings);
  expect(received).toEqual(expect.arrayContaining(drawings));
});

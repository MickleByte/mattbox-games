import { type ClientMessage, type RoomView, RULES, type ServerMessage } from '@mattbox/game';
import { type SavedSeat, seats } from './seats';

export type ShowState = {
  connection: 'connecting' | 'online' | 'offline' | 'replaced';
  /** What this screen should show, or null when it has no seat. */
  view: RoomView | null;
  /** When the clock on screen reaches zero, on `performance.now()`'s scale. */
  endsAt: number;
  /** The last thing the backend refused, in words for the player. */
  problem: string | null;
};

const PING_EVERY_MS = 60_000;
const PONG_WITHIN_MS = 5_000;
const PROBLEM_SHOWN_FOR_MS = 5_000;
/** Spreads out the reports that time is up, which every screen sends. */
const REPORT_SPREAD_MS = 400;
const WITHOUT_A_SEAT = new Set<ClientMessage['type']>(['ping', 'create', 'join', 'rejoin']);
/** On a bad network, a browser can sit on a dead attempt for minutes. Trying again is quicker. */
export const CONNECT_WITHIN_MS = 8_000;
const RETRY_DELAYS_MS = [300, 1000, 2000, 4000];

/** Each deployment serves its own config.json, so one build works everywhere. */
async function loadBackendUrl(): Promise<string> {
  const response = await fetch('/config.json');
  if (!response.ok) throw new Error(`config.json: ${response.status}`);
  return ((await response.json()) as { wsUrl: string }).wsUrl;
}

type Entry = Extract<ClientMessage, { type: 'create' | 'join' }>;
type WithoutToken<T> = T extends unknown ? Omit<T, 'token'> : never;

/** Not `randomUUID`, which browsers only offer on https and localhost. */
const createToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

/** Keeps one screen connected to its room, through locked phones, refreshes and dropped wifi. */
export class ShowClient {
  private state: ShowState = { connection: 'connecting', view: null, endsAt: 0, problem: null };
  private readonly listeners = new Set<() => void>();
  private socket: WebSocket | null = null;
  private seat: SavedSeat | null = seats.forThisTab();
  /** False until the backend has given this connection its seat. Playing before that is refused. */
  private isSeated = false;
  /** Sent again after every reconnect until the backend answers it. */
  private entering: Entry | null = null;
  private version = 0;
  private failures = 0;
  private attempt = 0;
  private connectTimer: ReturnType<typeof setTimeout> | undefined;
  private pongTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private timeUpTimer: ReturnType<typeof setTimeout> | undefined;
  private problemTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(roomInLink: string | null) {
    // A link to another room wins over the seat this tab had before.
    if (roomInLink && this.seat?.code !== roomInLink) this.seat = null;
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  readonly getState = () => this.state;

  /** True while we are finding our way back to a seat, so the join form does not flash up. */
  get isReturning(): boolean {
    return this.seat !== null && this.state.view === null;
  }

  start(): void {
    this.connect();
    setInterval(() => this.checkAlive(), PING_EVERY_MS);
    // A phone that wakes up may be holding a socket that died while it slept.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.checkAlive();
    });
    window.addEventListener('online', () => this.checkAlive());
  }

  send(message: ClientMessage): void {
    this.update({ problem: null });
    if (!this.trySend(message)) {
      this.showProblem('Hang on, we’re reconnecting. Try again in a moment.');
    }
  }

  private trySend(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    if (!this.isSeated && !WITHOUT_A_SEAT.has(message.type)) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  private showProblem(problem: string): void {
    this.update({ problem });
    clearTimeout(this.problemTimer);
    this.problemTimer = setTimeout(() => this.update({ problem: null }), PROBLEM_SHOWN_FOR_MS);
  }

  /** Opens a room, or joins one. On a slow network, people tap this before we are connected. */
  enter(entry: WithoutToken<Entry>): void {
    this.update({ problem: null });
    // One token until there is an answer, so that tapping twice does not take two seats.
    this.entering = { ...entry, token: this.entering?.token ?? createToken() };
    this.trySend(this.entering);
  }

  takeSeat(seat: SavedSeat): void {
    this.seat = seat;
    this.entering = null;
    // Otherwise the seat is taken as soon as the connection opens.
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.send({ type: 'rejoin', code: seat.code, token: seat.token });
    }
  }

  /** Takes the seat back from whichever tab replaced this one. */
  resume(): void {
    this.connect();
  }

  private update(change: Partial<ShowState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  private async connect(): Promise<void> {
    clearTimeout(this.retryTimer);
    const attempt = ++this.attempt;
    if (this.state.connection !== 'offline') this.update({ connection: 'connecting' });
    clearTimeout(this.connectTimer);
    this.connectTimer = setTimeout(() => {
      this.attempt++;
      const stalled = this.socket;
      this.retry();
      stalled?.close();
    }, CONNECT_WITHIN_MS);
    let url: string;
    try {
      url = await loadBackendUrl();
    } catch {
      if (attempt === this.attempt) this.retry();
      return;
    }
    if (attempt !== this.attempt) return;
    const socket = new WebSocket(url);
    this.socket = socket;
    this.isSeated = false;
    // The view that comes with the seat starts the clock again.
    clearTimeout(this.timeUpTimer);
    // Events from a socket we have already given up on are ignored.
    const current = (handle: (event: MessageEvent) => void) => (event: Event) => {
      if (this.socket === socket) handle(event as MessageEvent);
    };
    socket.addEventListener(
      'open',
      current(() => {
        clearTimeout(this.connectTimer);
        this.failures = 0;
        this.update({ connection: 'online' });
        if (this.entering) this.send(this.entering);
        else if (this.seat) this.takeSeat(this.seat);
      }),
    );
    socket.addEventListener(
      'message',
      current(({ data }) => this.receive(JSON.parse(data))),
    );
    socket.addEventListener(
      'close',
      current(() => this.retry()),
    );
  }

  private retry(): void {
    this.socket = null;
    this.isSeated = false;
    clearTimeout(this.timeUpTimer);
    clearTimeout(this.connectTimer);
    clearTimeout(this.pongTimer);
    clearTimeout(this.retryTimer);
    if (this.state.connection === 'replaced') return;
    this.update({ connection: 'offline' });
    const delay = RETRY_DELAYS_MS[Math.min(this.failures++, RETRY_DELAYS_MS.length - 1)];
    this.retryTimer = setTimeout(() => this.connect(), delay);
  }

  private checkAlive(): void {
    if (this.state.connection === 'replaced') return;
    const socket = this.socket;
    if (socket?.readyState === WebSocket.CONNECTING) return;
    if (socket?.readyState !== WebSocket.OPEN) {
      this.connect();
      return;
    }
    this.trySend({ type: 'ping', id: String(Date.now()) });
    clearTimeout(this.pongTimer);
    this.pongTimer = setTimeout(() => {
      socket.close();
      if (this.socket === socket) this.retry();
    }, PONG_WITHIN_MS);
  }

  private receive(message: ServerMessage): void {
    switch (message.type) {
      case 'pong':
        clearTimeout(this.pongTimer);
        return;
      case 'seated': {
        const { code, token, role } = message;
        this.entering = null;
        if (this.seat?.token !== token) this.version = 0;
        this.seat = { ...(this.seat?.token === token ? this.seat : {}), code, token, role };
        seats.save(this.seat);
        this.isSeated = true;
        return;
      }
      case 'view':
        this.show(message.version, message.view);
        return;
      case 'refused':
        this.entering = null;
        if (message.reason === 'lost-seat' || message.reason === 'removed') {
          this.seat = null;
          this.isSeated = false;
          clearTimeout(this.timeUpTimer);
          seats.clear();
          this.update({ view: null });
        }
        this.showProblem(message.message);
        return;
      case 'replaced':
        this.update({ connection: 'replaced' });
        this.socket?.close();
        this.socket = null;
        return;
    }
  }

  private show(version: number, view: RoomView): void {
    // Views can arrive out of order when several things happen at once.
    if (version < this.version) return;
    this.version = version;
    const { you } = view;
    const name = you.role === 'player' && view.players.find(({ id }) => id === you.id)?.name;
    if (name && this.seat && this.seat.name !== name) {
      this.seat = { ...this.seat, name };
      seats.save(this.seat);
    }
    const remainingMs = 'remainingMs' in view.phase ? view.phase.remainingMs : null;
    this.update({ view, endsAt: performance.now() + (remainingMs ?? 0) });

    clearTimeout(this.timeUpTimer);
    if (remainingMs !== null) {
      // If this turns out to be early, the backend sends the view again and we try once more.
      const wait = remainingMs + RULES.graceMs + Math.random() * REPORT_SPREAD_MS;
      this.timeUpTimer = setTimeout(() => this.trySend({ type: 'time-up', step: view.step }), wait);
    }
  }
}

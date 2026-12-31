import {
  type ClientMessage,
  type Drawing,
  drawingsIn,
  type RoomView,
  type ServerMessage,
} from '@mattbox/game';
import { loadBackendUrl } from './backendUrl';
import { dropLink } from './link';
import { type Entry, type SavedSeat, seats } from './seats';

export type ShowState = {
  connection: 'connecting' | 'online' | 'offline' | 'replaced';
  /** What this screen should show, or null when it has no seat. */
  view: RoomView | null;
  /** Every drawing that this room's views have mentioned, once it has got here. */
  drawings: Record<string, Drawing>;
  /** When the clock on screen reaches zero, on `performance.now()`'s scale. */
  endsAt: number;
  /** False from losing the connection until the backend has shown us where things are now. */
  isUpToDate: boolean;
  /** True from asking for a seat until there is an answer. */
  isEntering: boolean;
  /** The last thing the backend refused, in words for the player. */
  problem: string | null;
};

const PING_EVERY_MS = 60_000;
const PONG_WITHIN_MS = 5_000;
const PROBLEM_SHOWN_FOR_MS = 5_000;
/** Spreads out the reports that time is up, which every screen sends. */
const REPORT_SPREAD_MS = 400;
export const ASK_AGAIN_AFTER_MS = 5_000;
/** On a bad network, a browser can sit on a dead attempt for minutes. Trying again is quicker. */
export const CONNECT_WITHIN_MS = 8_000;
const RETRY_DELAYS_MS = [300, 1000, 2000, 4000];

type WithoutToken<T> = T extends unknown ? Omit<T, 'token'> : never;

/** Not `randomUUID`, which browsers only offer on https and localhost. */
const createToken = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

/** Keeps one screen connected to its room, through locked phones, refreshes and dropped wifi. */
export class ShowClient {
  private state: ShowState = {
    connection: 'connecting',
    view: null,
    drawings: {},
    endsAt: 0,
    isUpToDate: false,
    isEntering: false,
    problem: null,
  };
  private readonly listeners = new Set<() => void>();
  private socket: WebSocket | null = null;
  private seat: SavedSeat | null = seats.forThisTab();
  /** False until the backend has given this connection its seat. Playing before that is refused. */
  private isSeated = false;
  /** False until this connection has been sent a view. That can happen before we hear of the seat. */
  private hasView = false;
  /** Sent again until the backend answers it. Its token makes that safe. */
  private entry: Entry | null = seats.entry();
  /** Drawings that this connection has asked for. */
  private readonly asked = new Set<string>();
  private askTimer: ReturnType<typeof setTimeout> | undefined;
  /** Set from asking to leave until this screen has left. */
  private leaveTimer: ReturnType<typeof setTimeout> | undefined;
  private pingId = '';
  private pingedAt = 0;
  private askedAt = 0;
  /** How long the last message took to get there and be answered. */
  private roundTripMs = 0;
  private version = 0;
  private failures = 0;
  private attempt = 0;
  private connectTimer: ReturnType<typeof setTimeout> | undefined;
  private pongTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private timeUp: { step: number; at: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private problemTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(roomInLink: string | null) {
    // A link to another room wins over the seat this tab had before.
    if (roomInLink && this.seat?.code !== roomInLink) this.seat = null;
    const { entry } = this;
    const isElsewhere = entry?.type === 'create' || entry?.code !== roomInLink;
    this.setEntry(roomInLink && isElsewhere ? null : entry);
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

  /** Sends something that only a seated screen can do. */
  send(message: ClientMessage): void {
    if (this.isSeated && this.post(message)) this.update({ problem: null });
    else this.showProblem('Hang on, we’re reconnecting. Try again in a moment.');
  }

  private showProblem(problem: string): void {
    this.update({ problem });
    clearTimeout(this.problemTimer);
    this.problemTimer = setTimeout(() => this.update({ problem: null }), PROBLEM_SHOWN_FOR_MS);
  }

  /**
   * Opens a room, or joins one. On a slow network, people tap this before we are connected. Only
   * one request at a time, or a phone could end up in two rooms.
   */
  enter(entry: WithoutToken<Entry>): void {
    if (this.entry) return;
    this.update({ problem: null });
    const left = entry.type === 'join' ? seats.takeLeft(entry.code) : null;
    this.setEntry({ ...entry, token: left?.token ?? createToken() });
    this.askForSeat();
  }

  /** Gives up a player's seat. It always works on this phone, even if the backend cannot be told. */
  leave(): void {
    const { entry } = this;
    // Someone who has just joined can be shown the room before we hear of their seat.
    const joining: SavedSeat | null = entry?.type === 'join' ? { ...entry, role: 'player' } : null;
    const seat = this.seat ?? joining;
    if (!seat || this.leaveTimer) return;
    const { code, token, role } = seat;
    seats.saveLeft({ code, token, role });
    // Before the answer, so that a refresh in between does not ask for the seat back.
    seats.clear(seat);
    this.setEntry(null);
    dropLink();
    clearTimeout(this.askTimer);
    if (this.socket?.readyState !== WebSocket.OPEN) {
      this.finishLeaving();
      return;
    }
    this.leaveTimer = setTimeout(() => this.finishLeaving(), ASK_AGAIN_AFTER_MS);
    // A view can come before we hear of the seat. With neither yet, this waits for the seat.
    if (this.isSeated || this.hasView) this.post({ type: 'leave' });
  }

  /** For a screen whose seat another one has taken. That one keeps it. */
  startOver(): void {
    seats.clearForThisTab();
    this.seat = null;
    this.finishLeaving();
  }

  /** A connection belongs to one room, so the next room needs another one. */
  private finishLeaving(): void {
    this.forgetSeat();
    this.startAfresh();
  }

  /** Goes back to a seat, even if another tab has it. That takes a newer connection than its own. */
  takeSeat(seat: SavedSeat): void {
    this.seat = seat;
    seats.saveForThisTab(seat);
    this.update({ problem: null });
    this.connect();
  }

  private setEntry(entry: Entry | null): void {
    this.entry = entry;
    seats.saveEntry(entry);
    this.update({ isEntering: entry !== null });
  }

  /** Asks for a new seat, or for the old one back, until there is an answer. */
  private askForSeat(): void {
    clearTimeout(this.askTimer);
    const { entry, seat, isSeated } = this;
    if (entry) this.post(entry);
    else if (seat && !isSeated) this.post({ type: 'rejoin', code: seat.code, token: seat.token });
    else return;
    this.askedAt = performance.now();
    this.askTimer = setTimeout(() => {
      // No answer yet. A ping finds out whether the connection is any good.
      if (this.socket?.readyState === WebSocket.OPEN) this.checkAlive();
      this.askForSeat();
    }, ASK_AGAIN_AFTER_MS);
  }

  /** Returns false if there is no open connection. */
  private post(message: ClientMessage): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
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
    // The connection dropped before the answer came. Asking for the seat back would undo it.
    if (this.leaveTimer) this.forgetSeat();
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
    const previous = this.socket;
    const socket = new WebSocket(url);
    this.socket = socket;
    this.isSeated = false;
    // The view that comes with the seat starts the clock again.
    this.cancelTimeUp();
    previous?.close();
    this.hasView = false;
    this.asked.clear();
    this.update({ isUpToDate: false });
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
        this.askForSeat();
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
    this.cancelTimeUp();
    clearTimeout(this.connectTimer);
    clearTimeout(this.pongTimer);
    clearTimeout(this.retryTimer);
    if (this.state.connection === 'replaced') return;
    this.update({ connection: 'offline', isUpToDate: false });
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
    this.pingId = String(Number(this.pingId) + 1);
    this.pingedAt = performance.now();
    const seat = this.isSeated ? (this.seat?.token ?? null) : null;
    this.post({ type: 'ping', id: this.pingId, seat });
    clearTimeout(this.pongTimer);
    this.pongTimer = setTimeout(() => {
      socket.close();
      if (this.socket === socket) this.retry();
    }, PONG_WITHIN_MS);
  }

  private receive(message: ServerMessage): void {
    if (this.leaveTimer) {
      // Late news of the seat must not save it again.
      if (message.type === 'seated') this.post({ type: 'leave' });
      const isOut = message.type === 'refused' && message.reason === 'lost-seat';
      if (isOut) this.finishLeaving();
      if (['seated', 'view', 'refused'].includes(message.type)) return;
    }
    switch (message.type) {
      case 'pong':
        // A late answer to an earlier ping says nothing about how things are now.
        if (message.id !== this.pingId) return;
        clearTimeout(this.pongTimer);
        this.roundTripMs = performance.now() - this.pingedAt;
        return;
      case 'seated': {
        const { code, token, role } = message;
        clearTimeout(this.askTimer);
        this.roundTripMs = performance.now() - this.askedAt;
        this.isSeated = true;
        this.update({ isUpToDate: this.hasView });
        this.setEntry(null);
        this.seat = { ...(this.seat?.token === token ? this.seat : {}), code, token, role };
        seats.save(this.seat);
        return;
      }
      case 'view':
        this.show(message.version, message.view);
        return;
      case 'drawing': {
        const { id, drawing } = message;
        if (drawing) this.update({ drawings: { ...this.state.drawings, [id]: drawing } });
        // The view had moved on. If a later one brings it back, ask again.
        else this.asked.delete(id);
        return;
      }
      case 'refused': {
        const isLost = message.reason === 'lost-seat';
        if (isLost) this.forgetSeat();
        // A new connection for the next try, so that late answers to this one cannot reach it.
        if (isLost || this.entry) this.startAfresh();
        this.setEntry(null);
        this.showProblem(message.message);
        return;
      }
      case 'left':
        this.finishLeaving();
        return;
      case 'replaced':
        this.update({ connection: 'replaced' });
        this.socket?.close();
        this.socket = null;
        return;
    }
  }

  private forgetSeat(): void {
    clearTimeout(this.leaveTimer);
    this.leaveTimer = undefined;
    dropLink();
    if (this.seat) seats.clear(this.seat);
    this.seat = null;
    this.isSeated = false;
    this.cancelTimeUp();
    this.update({ view: null });
  }

  private startAfresh(): void {
    const old = this.socket;
    this.socket = null;
    old?.close();
    this.connect();
  }

  private show(version: number, view: RoomView): void {
    // Views can arrive out of order when several things happen at once.
    if (view.code === this.state.view?.code && version < this.version) return;
    this.version = version;
    const { you } = view;
    const name = you.role === 'player' && view.players.find(({ id }) => id === you.id)?.name;
    if (name && this.seat && this.seat.name !== name) {
      this.seat = { ...this.seat, name };
      if (this.isSeated) seats.save(this.seat);
    }
    const remainingMs = 'remainingMs' in view.phase ? view.phase.remainingMs : null;
    // The view was a while on its way here, and an answer will be a while on its way back.
    const endsAt = performance.now() + (remainingMs ?? 0) - this.roundTripMs;
    this.hasView = true;
    const drawings = view.phase.name === 'lobby' ? {} : this.state.drawings;
    this.update({ view, drawings, endsAt, isUpToDate: this.isSeated });
    this.fetchDrawings(view);

    this.scheduleTimeUp(view);
  }

  /** A view only names its drawings, so that each is sent once and not with every change. */
  private fetchDrawings(view: RoomView): void {
    for (const id of drawingsIn(view)) {
      if (this.state.drawings[id] || this.asked.has(id)) continue;
      if (!this.post({ type: 'get-drawing', id })) continue;
      this.asked.add(id);
      const { socket } = this;
      setTimeout(() => {
        // A new connection has asked for itself.
        if (this.socket !== socket || this.state.drawings[id]) return;
        this.asked.delete(id);
        if (this.state.view) this.fetchDrawings(this.state.view);
      }, ASK_AGAIN_AFTER_MS);
    }
  }

  /** Reports that time is up as soon as the show can move on. */
  private scheduleTimeUp({ step, phase }: RoomView): void {
    const movesOnInMs = 'movesOnInMs' in phase ? phase.movesOnInMs : undefined;
    const wait = movesOnInMs === undefined ? null : movesOnInMs + Math.random() * REPORT_SPREAD_MS;
    const at = performance.now() + (wait ?? 0);
    // Views can come at any moment, for example when someone reconnects. They must not put this off.
    if (wait !== null && this.timeUp?.step === step && this.timeUp.at <= at) return;
    this.cancelTimeUp();
    if (wait === null) return;
    // If this turns out to be early, the backend sends the view again and we try once more.
    const timer = setTimeout(() => {
      this.timeUp = null;
      if (this.isSeated) this.post({ type: 'time-up', step });
    }, wait);
    this.timeUp = { step, at, timer };
  }

  private cancelTimeUp(): void {
    clearTimeout(this.timeUp?.timer);
    this.timeUp = null;
  }
}

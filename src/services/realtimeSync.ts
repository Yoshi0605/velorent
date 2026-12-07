import { VeloRentDB } from '../types';
import { STORE_KEY } from '../store/velorentStore';

export interface SyncEventMeta {
  type: string;
  summary: string;
  at: string;
}

const CLIENT_ID = `vr-${Math.random().toString(36).slice(2, 10)}`;
const CHANNEL_NAME = 'velorent_realtime_v4';

interface WireMessage {
  type: 'state:init' | 'state:sync' | 'state:push' | 'state:bootstrap' | 'pong';
  version?: number;
  db?: VeloRentDB;
  event?: SyncEventMeta | null;
  senderClientId?: string | null;
}

function hasUserContent(db: VeloRentDB): boolean {
  return (
    db.vehicles.length > 0 ||
    db.reservations.length > 0 ||
    db.payments.length > 0 ||
    db.feedbacks.length > 0 ||
    db.users.length > 2
  );
}

export class RealtimeSyncClient {
  private ws: WebSocket | null = null;
  private channel: BroadcastChannel | null = null;
  private reconnectTimer: number | null = null;
  private retryAttempt = 0;
  private stopped = false;
  private wsSupported: boolean | null = null;

  constructor(
    private readonly getLocalDB: () => VeloRentDB,
    private readonly onRemoteDB: (db: VeloRentDB, event?: SyncEventMeta | null) => void,
  ) {}

  start(): () => void {
    this.stopped = false;

    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = (ev: MessageEvent<WireMessage>) => {
        const data = ev.data;
        if (!data || data.senderClientId === CLIENT_ID) return;
        if (data.type === 'state:sync' && data.db) {
          this.onRemoteDB(data.db, data.event);
        }
      };
    }

    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== STORE_KEY || !ev.newValue) return;
      try {
        const parsed = JSON.parse(ev.newValue) as VeloRentDB;
        if (parsed && Array.isArray(parsed.vehicles) && Array.isArray(parsed.users)) {
          this.onRemoteDB(parsed, null);
        }
      } catch {
        // ignore storage parse issue
      }
    };
    window.addEventListener('storage', onStorage);

    void this.initWebSocketIfSupported();

    return () => {
      this.stopped = true;
      window.removeEventListener('storage', onStorage);
      if (this.reconnectTimer !== null) {
        window.clearTimeout(this.reconnectTimer);
      }
      if (this.channel) {
        this.channel.close();
        this.channel = null;
      }
      if (this.ws) {
        this.ws.close();
        this.ws = null;
      }
    };
  }

  private async initWebSocketIfSupported(): Promise<void> {
    if (this.stopped) return;
    if (this.wsSupported === null) {
      try {
        const res = await fetch('/api/realtime', { method: 'GET' });
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          const json = (await res.json()) as { ws?: boolean };
          this.wsSupported = Boolean(json.ws);
        } else {
          this.wsSupported = false;
        }
      } catch {
        this.wsSupported = false;
      }
    }

    if (!this.wsSupported || this.stopped) return;
    this.connectWS();
  }

  private connectWS(): void {
    if (this.stopped) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;

    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        this.retryAttempt = 0;
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as WireMessage;
          if (msg.type === 'state:init' && msg.db) {
            const local = this.getLocalDB();
            if ((msg.version || 0) > 0) {
              this.onRemoteDB(msg.db, null);
            } else if (hasUserContent(local)) {
              ws.send(
                JSON.stringify({
                  type: 'state:bootstrap',
                  db: local,
                  clientId: CLIENT_ID,
                }),
              );
            }
            return;
          }

          if (msg.type === 'state:sync' && msg.db) {
            if (msg.senderClientId === CLIENT_ID) return;
            this.onRemoteDB(msg.db, msg.event);
          }
        } catch {
          // ignore malformed payload
        }
      };

      ws.onclose = () => {
        if (this.ws === ws) {
          this.ws = null;
        }
        if (!this.stopped) {
          const delay = Math.min(10000, 800 * Math.pow(2, this.retryAttempt));
          this.retryAttempt += 1;
          this.reconnectTimer = window.setTimeout(() => this.connectWS(), delay);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      // ignore ws connection error
    }
  }

  publish(db: VeloRentDB, event?: SyncEventMeta): void {
    if (this.channel) {
      this.channel.postMessage({
        type: 'state:sync',
        db,
        event: event || null,
        senderClientId: CLIENT_ID,
      });
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'state:push',
          db,
          event: event || null,
          clientId: CLIENT_ID,
        }),
      );
    }
  }
}

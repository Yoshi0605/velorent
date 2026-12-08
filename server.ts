import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { runVeloBotChat, type VeloBotRequestPayload } from './api/velobot.ts';
import { createSeedData } from './src/store/velorentStore.ts';
import type { VeloRentDB } from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STATE_FILE = '/tmp/velorent-realtime-state-v4.json';

interface SyncEventMeta {
  type: string;
  summary: string;
  at: string;
}

interface PersistedServerState {
  version: number;
  db: VeloRentDB;
}

function loadServerState(): PersistedServerState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as PersistedServerState;
      if (
        parsed &&
        typeof parsed.version === 'number' &&
        parsed.db &&
        Array.isArray(parsed.db.vehicles) &&
        Array.isArray(parsed.db.users)
      ) {
        return parsed;
      }
    }
  } catch {
    // ignore corrupt snapshot and start fresh
  }
  return { version: 0, db: createSeedData() };
}

function persistServerState(state: PersistedServerState): void {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state));
  } catch {
    // ignore ephemeral fs error
  }
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production';

  let serverState = loadServerState();

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/realtime', (_req, res) => {
    res.json({ ws: true, version: serverState.version });
  });

  app.get('/api/state', (_req, res) => {
    res.json({ version: serverState.version, db: serverState.db });
  });

  app.post('/api/velobot', async (req, res) => {
    const payload = (req.body ?? {}) as VeloBotRequestPayload;
    const result = await runVeloBotChat(payload);
    res.status(result.status).json(result.body);
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = request.url?.split('?')[0];
    if (reqUrl === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (isProd) {
      socket.destroy();
    }
  });

  const broadcast = (payload: unknown, exclude?: WebSocket) => {
    const encoded = JSON.stringify(payload);
    for (const client of wss.clients) {
      if (client !== exclude && client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    }
  };

  wss.on('connection', (ws) => {
    ws.send(
      JSON.stringify({
        type: 'state:init',
        version: serverState.version,
        db: serverState.db,
      }),
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          db?: VeloRentDB;
          clientId?: string;
          event?: SyncEventMeta;
        };

        if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong' }));
          return;
        }

        if (
          (msg.type === 'state:push' || msg.type === 'state:bootstrap') &&
          msg.db &&
          Array.isArray(msg.db.vehicles) &&
          Array.isArray(msg.db.users)
        ) {
          if (msg.type === 'state:bootstrap' && serverState.version > 0) {
            return;
          }
          serverState = {
            version: serverState.version + 1,
            db: msg.db,
          };
          persistServerState(serverState);
          broadcast(
            {
              type: 'state:sync',
              version: serverState.version,
              db: serverState.db,
              event: msg.event || null,
              senderClientId: msg.clientId || null,
            },
            ws,
          );
        }
      } catch {
        // ignore malformed client messages
      }
    });
  });

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`VeloRent server listening on http://0.0.0.0:${port}`);
  });
}

startServer();

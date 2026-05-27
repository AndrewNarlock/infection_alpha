# 2D Multiplayer Game Server

Express + MongoDB + WebSocket foundation for a real-time multiplayer 2D game.

## Stack
- **Express** — REST API (auth, game data)
- **MongoDB + Mongoose** — persistence (users, state, inventory, leaderboard)
- **ws** — WebSocket server for real-time world sync
- **JWT** — stateless auth for both HTTP and WS

---

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env — set MONGO_URI and JWT_SECRET

# 3. Start server
npm run dev       # development (nodemon)
npm start         # production
```

Open http://localhost:3000 to see the test client.

---

## Project Structure

```
game-server/
├── server.js           # Entry point — Express + HTTP + WS init
├── websocket.js        # WebSocket server + in-memory world state
├── middleware/
│   └── auth.js         # JWT middleware (HTTP + WS)
├── models/
│   ├── User.js         # Player accounts (bcrypt password)
│   ├── GameState.js    # Saved position, health, level
│   ├── Inventory.js    # Items + gold
│   └── Leaderboard.js  # Scores, kills, wins
├── routes/
│   ├── auth.js         # POST /register, POST /login, GET /me
│   └── game.js         # Leaderboard, state, inventory endpoints
└── public/
    └── index.html      # Browser test client
```

---

## REST API

### Auth
| Method | Route | Body | Description |
|--------|-------|------|-------------|
| POST | `/api/auth/register` | `{username, email, password}` | Create account |
| POST | `/api/auth/login` | `{email, password}` | Login, get JWT |
| GET | `/api/auth/me` | — (Bearer token) | Get own profile |

### Game
| Method | Route | Description |
|--------|-------|-------------|
| GET | `/api/game/leaderboard?limit=10` | Top scores |
| GET | `/api/game/state` | Load saved state |
| PUT | `/api/game/state` | Save state checkpoint |
| GET | `/api/game/inventory` | Get inventory |
| POST | `/api/game/inventory/add` | Add item |
| POST | `/api/game/inventory/remove` | Remove item |

---

## WebSocket Protocol

Connect: `ws://localhost:3000?token=YOUR_JWT`

### Client → Server
```json
{ "type": "move",   "position": { "x": 100, "y": 200 } }
{ "type": "action", "action":   { "name": "attack", "damage": 10 } }
{ "type": "sync" }
{ "type": "ping" }
```

### Server → Client
```json
{ "type": "init",          "self": {...}, "players": [...] }
{ "type": "player_joined", "player": {...} }
{ "type": "player_left",   "id": "..." }
{ "type": "player_moved",  "id": "...", "position": {...} }
{ "type": "player_action", "id": "...", "action": {...} }
{ "type": "sync",          "players": [...] }
{ "type": "pong" }
{ "type": "kicked",        "message": "..." }
```

---

## Adding Game Logic

The `world` Map in `websocket.js` is your in-memory game state:
```js
const { world } = require("./websocket");
// world.get(userId) → { ws, user, position, health, level }
```

Add a game loop:
```js
// In websocket.js or a separate gameLoop.js
setInterval(() => {
  // update physics, check collisions, etc.
  broadcast({ type: "world_tick", state: worldSnapshot() });
}, 1000 / 20); // 20 ticks/sec
```

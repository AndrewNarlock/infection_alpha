# Infection

Real-time multiplayer tag game. One player is infected and must tag everyone else before the 10-minute timer runs out. Survivors win if any of them make it to the end.

## Stack

- **Express** — REST API (auth, characters, friends)
- **MongoDB + Mongoose** — persistence (accounts, stats, conversations, game records)
- **ws** — WebSocket server for real-time world sync
- **JWT** — stateless auth for both HTTP and WebSocket connections

---

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
# Create a .env file with the following:
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_secret_key
PORT=3000

# 3. Start server
npm run dev       # development (nodemon)
npm start         # production
```

Open `http://localhost:3000`

---

## Project Structure

```
├── server.js               # Entry point — Express + HTTP + WebSocket init
├── websocket.js            # WebSocket server, connection lifecycle, mode switching
├── appState.js             # Shared in-memory state (users, world, lobbies)
├── middleware/
│   └── auth.js             # JWT verification (HTTP + WS)
├── models/
│   ├── Character.js        # Player account — auth, stats, friends, position
│   ├── Conversation.js     # Private messages between friends
│   └── GameRecord.js       # Completed game history + chat logs
├── routes/
│   ├── auth.js             # Register, login
│   ├── characters.js       # Profile updates (username, email, password)
│   └── friends.js          # Send/accept/decline friend requests
├── game/
│   ├── gameLoop.js         # Fixed-tick movement + infection check loop
│   ├── infectedGame.js     # Game session logic (roles, infection, timer, end conditions)
│   ├── lobbyManager.js     # Create/join/leave lobbies
│   ├── lobbyMessageHandler.js  # Lobby WebSocket messages
│   ├── messageHandler.js   # In-game WebSocket messages (move, ping)
│   ├── chatHandler.js      # Private friend messaging
│   ├── movement.js         # Player movement physics
│   ├── collision.js        # Map boundaries + building collision
│   ├── map.js              # World snapshot builders
│   └── playerState.js      # Player world-state constructor
└── public/                 # SPA frontend
    ├── index.html
    ├── scripts/
    │   ├── app.js          # SPA bootstrap
    │   ├── router.js       # View switching
    │   ├── ws.js           # Shared WebSocket connection
    │   ├── views/          # login, profile, lobby, game
    │   └── game/           # renderer, camera, state, socket, ui, buildings
    └── styles/
```

---

## Game Flow

1. Register / log in
2. Go to Lobby — create or join a lobby (up to 30 players)
3. Host starts the game — one player is randomly chosen as infected
4. 10-minute countdown begins; infected player moves faster
5. Infected tags survivors by touching them
6. **Infected win** if all survivors are tagged before time runs out
7. **Survivors win** if any survive the full 10 minutes

---

## REST API

### Auth
| Method | Route | Body | Description |
|--------|-------|------|-------------|
| POST | `/api/auth/register` | `{username, email, password}` | Create account |
| POST | `/api/auth/login` | `{email, password}` | Login, returns JWT |

### Characters
| Method | Route | Description |
|--------|-------|-------------|
| PUT | `/api/characters/me` | Update username, email, or password |

### Friends
| Method | Route | Body | Description |
|--------|-------|------|-------------|
| POST | `/api/friends/request` | `{username}` | Send friend request |
| POST | `/api/friends/respond` | `{requesterId, action}` | Accept or decline |

---

## WebSocket Protocol

Connect: `ws://localhost:3000?token=JWT&mode=lobby`

Modes: `profile`, `lobby`, `game` — the server swaps message handlers when the client switches views.

### Client → Server (game mode)
```json
{ "type": "move",           "destination": { "x": 100, "y": 200 } }
{ "type": "game_chat",      "content": "hello" }
{ "type": "switch_to_lobby" }
{ "type": "ping" }
```

### Client → Server (lobby mode)
```json
{ "type": "lobby_create" }
{ "type": "lobby_join",          "lobbyId": "..." }
{ "type": "lobby_leave" }
{ "type": "lobby_start" }
{ "type": "lobby_invite",        "targetUserId": "..." }
{ "type": "lobby_invite_accept", "fromCharId": "..." }
{ "type": "lobby_invite_decline","fromCharId": "..." }
{ "type": "chat_send",           "recipientUserId": "...", "content": "..." }
{ "type": "switch_to_game",      "lobbyId": "..." }
{ "type": "switch_to_profile" }
```

### Server → Client
```json
{ "type": "init",             "self": {...}, "map": {...}, "gameState": {...} }
{ "type": "players_update",   "players": [...] }
{ "type": "player_infected",  "charId": "...", "name": "...", "survivorsLeft": 3 }
{ "type": "player_left_game", "charId": "...", "name": "...", "survivorsLeft": 3 }
{ "type": "game_ended",       "reason": "time_up|infected_left|all_infected", "survivors": [...] }
{ "type": "game_chat",        "charId": "...", "name": "...", "content": "..." }
{ "type": "game_starting",    "lobbyId": "...", "infectedId": "...", "countdown": 5 }
{ "type": "lobby_state",      "lobby": {...} }
{ "type": "lobby_list",       "lobbies": [...] }
{ "type": "chat_message",     "message": {...} }
{ "type": "stats_update",     "delta": { "wins": 1 } }
{ "type": "kicked",           "message": "..." }
{ "type": "pong" }
```

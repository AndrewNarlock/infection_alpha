const { WebSocketServer } = require("ws");
const { decodeWsToken } = require("./middleware/auth");
const Character = require("./models/Character");
const Conversation = require("./models/Conversation");
const { buildFullMap } = require("./game/map");
const { MOVE_SPEED } = require("./game/movement");
const { handleMessage } = require("./game/messageHandler");
const { buildPlayerState } = require("./game/playerState");
const { getLobbyById, getLobbyForPlayer, getLobbyList, leaveLobby, serializeLobby } = require("./game/lobbyManager");
const { applySessionToPlayer, handlePlayerLeave, saveGameRecord } = require("./game/infectedGame");
const { appState, sendTo, broadcastToLobby, broadcastLobbyListToAll,
        buildFriendsList, buildPendingList, formatChatHistory, notifyFriendsOfStatusChange } = require("./appState");
const { handleChatSend } = require("./game/chatHandler");
const { handleLobbyMessage } = require("./game/lobbyMessageHandler");
const { startGameLoop } = require("./game/gameLoop");

// Start the server-side game loop — this runs continuously at a fixed tick rate,
// moving players toward their destinations and checking for infection collisions.
startGameLoop();

// Called whenever a player disconnects from any mode.
// Stats (wins, gamesPlayed, etc.) are accumulated in memory during the session
// and only written to the DB here, in a single $inc operation, to avoid
// hammering the DB every time a game event happens.
// The player's last known map position is also saved if provided.
function flushSession(charId, position) {
    const session = appState.users.get(charId);
    appState.users.delete(charId);
    if (!session) return;
    const { wins, gamesPlayed, infections, timesInfected } = session.stats;
    const inc = {};
    if (wins)          inc['stats.wins'] = wins;
    if (gamesPlayed)   inc['stats.gamesPlayed'] = gamesPlayed;
    if (infections)    inc['stats.infections'] = infections;
    if (timesInfected) inc['stats.timesInfected'] = timesInfected;
    const update = {};
    if (Object.keys(inc).length) update.$inc = inc;
    if (position) update.position = position;
    if (Object.keys(update).length) Character.findByIdAndUpdate(charId, update).catch(console.error);
}

// ── WebSocket server ──────────────────────────────────────────────────────────

const initWebSocket = (server) => {
    const wss = new WebSocketServer({ server });

    // Every time a client opens a WebSocket connection, this callback fires.
    // Everything inside here is scoped to that single connection — character,
    // charId, currentLobbyId, and all the handler functions below are private
    // to this one player. Closing variables from the outer function is how
    // each connection keeps its own state without a shared object.
    wss.on("connection", async (ws, req) => {
        const url   = new URL(req.url, "http://localhost");
        const token = url.searchParams.get("token");
        const mode  = url.searchParams.get("mode") || "profile";

        // ── Authenticate and load session data ────────────────────────────────
        // Verify the JWT and load the character + conversations in parallel.
        // If anything fails (bad token, deleted account), we close immediately.
        // Friends and pending requests are read from the embedded Character.friends
        // array — no separate DB query needed.
        let character, friends, pendingRequests, chatHistory;
        try {
            const decoded = decodeWsToken(token);
            const jwtId   = decoded.id;

            const [char, conversations] = await Promise.all([
                Character.findById(jwtId),
                Conversation.find({ participants: jwtId }, { messages: { $slice: -100 } })
                    .populate("participants", "name"),
            ]);

            if (!char) throw new Error("Not found");
            character       = char;
            friends         = buildFriendsList(character.friends);
            pendingRequests = buildPendingList(character.friends);
            chatHistory     = formatChatHistory(conversations, jwtId);
        } catch {
            sendTo(ws, { type: "error", message: "Unauthorized" });
            return ws.close(1008, "Unauthorized");
        }

        const charId = character._id.toString();

        // currentLobbyId tracks which lobby this player is in while in game mode.
        // It's null when in lobby or profile mode.
        let currentLobbyId = null;

        // If this character already has an open connection (e.g. opened a second tab),
        // boot the old one so only one session per character exists at a time.
        const existing = appState.users.get(charId);
        if (existing) {
            sendTo(existing.ws, { type: "kicked", message: "Connected from another location" });
            existing.ws.close();
        }

        // ── Message handlers ──────────────────────────────────────────────────
        // Each mode (game / lobby / profile) has its own message handler.
        // When the player switches modes, we swap out the "message" listener
        // on the socket so only the relevant handler runs.

        // Handles all messages received while the player is actively in a game.
        function onGameMessage(raw) {
            let msg;
            try { msg = JSON.parse(raw); }
            catch { return sendTo(ws, { type: "error", message: "Invalid JSON" }); }

            // Player hit Leave — clean up world state and move them back to lobby.
            if (msg.type === "switch_to_lobby") { switchToLobby(); return; }

            // In-game chat: store the message in the session's chatLog (written to
            // DB at game end via saveGameRecord) and broadcast it to all lobby players
            // so it shows above the sender's head on everyone's canvas.
            if (msg.type === "game_chat") {
                const content = msg.content?.trim().slice(0, 80);
                if (!content || !currentLobbyId) return;
                const lobby = getLobbyById(currentLobbyId);
                if (!lobby?.gameSession || lobby.gameSession.status !== "active") return;
                const entry = { charId, name: character.name, content, timestamp: new Date() };
                lobby.gameSession.chatLog.push(entry);
                broadcastToLobby(lobby, { type: "game_chat", charId, name: character.name, content });
                return;
            }

            // Everything else (movement clicks, etc.) goes to the generic message handler.
            const player = appState.world.get(charId);
            if (!player) return;
            handleMessage(msg, player, charId, appState.world, sendTo, ws);
        }

        // Handles messages received while the player is in the lobby screen.
        function onLobbyMessage(raw) {
            let msg;
            try { msg = JSON.parse(raw); } catch { return; }
            if (msg.type === "chat_send") {
                // Private message to a friend — persisted to DB via Conversation model.
                handleChatSend(msg, character._id, charId, character.name, ws).catch(console.error);
            } else if (msg.type === "switch_to_game") {
                // Lobby countdown ended — transition this connection into game mode.
                switchToGame(msg.lobbyId);
            } else if (msg.type === "switch_to_profile") {
                // Player navigated back to profile page.
                switchToProfile();
            } else {
                // Everything else (create lobby, join lobby, invite friend, etc.)
                handleLobbyMessage(msg, ws, charId, character.name);
            }
        }

        // Handles messages received while the player is on the profile/profile screen.
        // This is a lightweight mode — the player is connected but not in a lobby or game.
        function onProfileMessage(raw) {
            let msg;
            try { msg = JSON.parse(raw); } catch { return; }
            switch (msg.type) {
                case "chat_send":
                    handleChatSend(msg, character._id, charId, character.name, ws).catch(console.error);
                    break;
                // Lobby invite responses are handled by the lobby system even from the profile page.
                case "lobby_invite_accept":
                case "lobby_invite_decline":
                    handleLobbyMessage(msg, ws, charId, character.name);
                    break;
                case "switch_to_lobby":
                    switchToLobby();
                    break;
                case "ping":
                    // Keepalive from client — respond so the connection doesn't time out.
                    sendTo(ws, { type: "pong" });
                    break;
            }
        }

        // ── Close handlers ────────────────────────────────────────────────────
        // Each mode also has its own close handler so cleanup matches what was set up.

        // Removes charId from lobby.inGame. When the last in-game player returns,
        // resets the lobby back to "waiting" so a new game can be started.
        function _leaveInGame(lobby) {
            if (!lobby.inGame) return;
            lobby.inGame.delete(charId);
            if (lobby.inGame.size === 0 && lobby.status === 'ended') {
                lobby.status = 'waiting';
                lobby.gameSession = null;
                lobby.inGame = null;
                broadcastToLobby(lobby, { type: 'lobby_state', lobby: serializeLobby(lobby) });
                broadcastLobbyListToAll();
            } else if (lobby.status === 'ended') {
                // Still waiting for other players — push updated inGameCount to everyone
                broadcastToLobby(lobby, { type: 'lobby_state', lobby: serializeLobby(lobby) });
            }
        }

        // Called when a player disconnects mid-game (browser closed, lost connection, etc.)
        function onGameClose() {
            const player   = appState.world.get(charId);
            const position = player?.position ?? null;

            // Tell the lobby that this player left. If that makes the infected player
            // count drop to zero (everyone dead or they left), end the game and save the record.
            if (currentLobbyId) {
                const lobby = getLobbyById(currentLobbyId);
                if (lobby) {
                    const result = handlePlayerLeave(lobby, charId, broadcastToLobby);
                    if (result?.ended) saveGameRecord(lobby);
                    _leaveInGame(lobby);
                }
            }

            appState.world.delete(charId);
            // Tell online friends this player went offline.
            notifyFriendsOfStatusChange(charId, character.name, false);
            // Write accumulated stats + last position to DB in one shot.
            flushSession(charId, position);
            console.log(`🔴 "${character.name}" disconnected (${appState.world.size} online)`);
        }

        // Called when a player disconnects from the lobby screen.
        function onLobbyClose() {
            appState.lobby.users.delete(charId);
            notifyFriendsOfStatusChange(charId, character.name, false);

            // Edge case: player refreshed the lobby page while their game was still active.
            // Don't remove them from the lobby in that case — they'll reconnect into the game.
            const existingLobby = getLobbyForPlayer(charId);
            if (existingLobby && existingLobby.status === "active") {
                broadcastLobbyListToAll();
                flushSession(charId, null);
                return;
            }

            // Normal case: remove from lobby and notify remaining players.
            const lobby = leaveLobby(charId);
            if (lobby) broadcastToLobby(lobby, { type: "lobby_state", lobby: serializeLobby(lobby) });
            broadcastLobbyListToAll();
            flushSession(charId, null);
            console.log(`🏛  "${character.name}" left lobby`);
        }

        // Called when a player disconnects from the profile/profile screen.
        // Simplest cleanup — they weren't in a world or lobby.
        function onProfileClose() {
            appState.profile.delete(charId);
            notifyFriendsOfStatusChange(charId, character.name, false);
            flushSession(charId, null);
            console.log(`👤 "${character.name}" left profile`);
        }

        // ── Mode switches ─────────────────────────────────────────────────────
        // The same WebSocket connection lives for the player's entire session.
        // Switching modes just swaps the "message" and "close" listeners on the socket —
        // no reconnect needed. This is why the client can go profile → lobby → game
        // without tearing down the connection.

        // Shared setup used both on initial lobby connection and when returning from a game.
        // Sends the current lobby list and friend list, then wires up lobby handlers.
        function enterLobbyMode() {
            const session = appState.users.get(charId);
            if (session) session.mode = "lobby";
            appState.profile.delete(charId);     // leaving profile page
            appState.lobby.users.add(charId);    // entering lobby page
            const existingLobby = getLobbyForPlayer(charId);
            sendTo(ws, {
                type: "lobby_init",
                lobbies: getLobbyList(),
                currentLobby: existingLobby ? serializeLobby(existingLobby) : null,
            });
            // Friend online status is computed fresh each time using the userIdToCharId map.
            sendTo(ws, {
                type: "friend_list_update",
                friends: (session?.friends || []).map(f => ({ ...f, online: appState.users.has(f.userId) })),
                pendingRequests: session?.pendingRequests || [],
            });
            ws.removeAllListeners("message");
            ws.removeAllListeners("close");
            ws.on("message", onLobbyMessage);
            ws.on("close", onLobbyClose);
            console.log(`🏛  "${character.name}" → lobby (${appState.users.size} online)`);
        }

        // Transitions this connection from lobby mode into an active game.
        // Validates the player is actually in the target lobby, builds their world
        // state (position, speed, infected status), then sends the full map snapshot
        // so the client can render everyone immediately on load.
        function switchToGame(targetLobbyId) {
            const lobby = getLobbyById(targetLobbyId);
            if (!lobby || !lobby.players.has(charId) || !lobby.gameSession) {
                return sendTo(ws, { type: "error", message: "Not in a valid active game" });
            }

            const session = appState.users.get(charId);
            if (session) session.mode = "game";
            appState.lobby.users.delete(charId);
            currentLobbyId = targetLobbyId;

            // Build the player's entry in the world map and apply game session state
            // (position, infected status, speed multiplier).
            const { playerState } = buildPlayerState(ws, charId, character, MOVE_SPEED);
            appState.world.set(charId, playerState);
            applySessionToPlayer(playerState, charId, lobby.gameSession, MOVE_SPEED);

            // Increment in-memory stats — these will be flushed to DB on disconnect.
            if (session) {
                session.stats.gamesPlayed++;
                if (playerState.isInfected) session.stats.timesInfected++;
            }

            // Send the full initial game state: who you are, where everyone is,
            // and whether you're the infected player.
            sendTo(ws, {
                type: "init",
                self: { id: charId, name: character.name, position: playerState.position },
                map: buildFullMap(appState.world, lobby.players),
                gameState: {
                    lobbyId: targetLobbyId,
                    isInfected: playerState.isInfected,
                    infectedId: lobby.gameSession.infectedId,
                    survivorsLeft: lobby.gameSession.survivors.size,
                    endsAt: lobby.gameSession.endsAt,
                },
            });

            ws.removeAllListeners("message");
            ws.removeAllListeners("close");
            ws.on("message", onGameMessage);
            ws.on("close", onGameClose);
            console.log(`🎮 "${character.name}" → game (${appState.world.size} online)`);
        }

        // Transitions from game back to lobby. Saves current position, removes the
        // player from the world map, and notifies any remaining game players.
        function switchToLobby() {
            const player = appState.world.get(charId);
            // Persist map position so the player spawns in the same spot next game.
            if (player) Character.findByIdAndUpdate(charId, { position: player.position }).catch(console.error);
            if (currentLobbyId) {
                const lobby = getLobbyById(currentLobbyId);
                if (lobby) {
                    // Only notify the game session if the game is still running (mid-game leave).
                    if (lobby.gameSession?.status === 'active') {
                        handlePlayerLeave(lobby, charId, broadcastToLobby);
                    }
                    _leaveInGame(lobby);
                }
            }
            appState.world.delete(charId);
            currentLobbyId = null;
            enterLobbyMode();
        }

        // Transitions from lobby back to the profile/profile screen.
        // Also flushes any stat delta earned during the session to the client
        // (e.g. wins gained while the profile page was not listening).
        function switchToProfile() {
            const session = appState.users.get(charId);
            if (session) session.mode = "profile";
            appState.lobby.users.delete(charId); // leaving lobby page
            appState.profile.add(charId);        // entering profile page

            sendTo(ws, {
                type: "friend_list_update",
                friends: (session?.friends || []).map(f => ({ ...f, online: appState.users.has(f.userId) })),
                pendingRequests: session?.pendingRequests || [],
            });

            // statsClientOffset tracks what stats the client already knows about.
            // The delta is the difference between what happened this session and what
            // was already sent — prevents double-counting on the profile stats panel.
            if (session) {
                const delta = {};
                for (const k of ["wins", "gamesPlayed", "infections", "timesInfected"]) {
                    const diff = session.stats[k] - session.statsClientOffset[k];
                    if (diff) delta[k] = diff;
                    session.statsClientOffset[k] = session.stats[k];
                }
                if (Object.keys(delta).length) sendTo(ws, { type: "stats_update", delta });
            }

            ws.removeAllListeners("message");
            ws.removeAllListeners("close");
            ws.on("message", onProfileMessage);
            ws.on("close", onProfileClose);
            console.log(`👤 "${character.name}" ← lobby → profile`);
        }

        // ── Initial connection setup ───────────────────────────────────────────
        // Register this player in the global appState so other connections can
        // find and message them (friend status updates, lobby invites, kicks, etc.)
        appState.users.set(charId, {
            ws, charId, name: character.name, userId: charId, mode,
            // Session stats start at zero and accumulate throughout the session.
            stats:             { wins: 0, gamesPlayed: 0, infections: 0, timesInfected: 0 },
            // Mirrors stats but only updated when a stats_update packet is sent to client.
            statsClientOffset: { wins: 0, gamesPlayed: 0, infections: 0, timesInfected: 0 },
            friends,
            pendingRequests,
        });
        // Tell this player's online friends they just came online.
        notifyFriendsOfStatusChange(charId, character.name, true);
        // Single error listener attached once — avoids the MaxListeners warning.
        ws.on("error", (err) => console.error(`WS error ["${character.name}"]:`, err.message));

        // Route to the correct initial mode based on what the client requested.
        if (mode === "profile") {
            appState.profile.add(charId);
            console.log(`👤 ${character.name} → profile (${appState.users.size} online)`);
            // Send the profile snapshot: stats from DB + friends list + chat history.
            sendTo(ws, {
                type: "profile_init",
                character: {
                    name: character.name,
                    wins:          character.stats?.wins          ?? 0,
                    gamesPlayed:   character.stats?.gamesPlayed   ?? 0,
                    infections:    character.stats?.infections     ?? 0,
                    timesInfected: character.stats?.timesInfected  ?? 0,
                },
                friends,
                pendingRequests,
            });
            sendTo(ws, { type: "chat_history", messages: chatHistory });
            ws.on("message", onProfileMessage);
            ws.on("close", onProfileClose);
            return;
        }

        // Fallback: player navigated directly to the lobby page or refreshed it.
        enterLobbyMode();
        sendTo(ws, { type: "chat_history", messages: chatHistory });
    });

    console.log("🔌 WebSocket server ready");
    return wss;
};

module.exports = { initWebSocket };

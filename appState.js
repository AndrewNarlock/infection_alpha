const { WebSocket } = require("ws");

const MAX_PLAYERS = 30;

const appState = {
    // Connection registry — every connected player lives here regardless of where they are
    users: new Map(),

    // charIds of players currently on the profile page
    profile: new Set(),

    // Lobby page state
    lobby: {
        users:       new Set(), // charIds browsing the lobby page (not inside any game lobby)
        gameLobbies: new Map(), // lobbyId → { id, host, players, status, gameSession }
    },

    // In-game world state used by the physics/movement loop
    world: new Map(),
};

// ── WS helpers ────────────────────────────────────────────────────────────────

const sendTo = (ws, data) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
};

const broadcastToLobby = (lobby, data) => {
    const msg = JSON.stringify(data);
    for (const charId of lobby.players.keys()) {
        const client = appState.users.get(charId);
        if (client && client.ws.readyState === WebSocket.OPEN) client.ws.send(msg);
    }
};

const broadcastLobbyListToAll = () => {
    const list = Array.from(appState.lobby.gameLobbies.values())
        .filter(l => l.status === "waiting")
        .map(l => ({
            id: l.id,
            playerCount: l.players.size,
            maxPlayers: MAX_PLAYERS,
            hostName: l.players.get(l.hostCharId)?.name || "?",
        }));
    const msg = JSON.stringify({ type: "lobby_list", lobbies: list });
    for (const charId of appState.lobby.users) {
        const client = appState.users.get(charId);
        if (client?.ws.readyState === WebSocket.OPEN) client.ws.send(msg);
    }
};

// ── Session data builders ─────────────────────────────────────────────────────

function buildFriendsList(friends) {
    return friends
        .filter(f => f.status === "accepted")
        .map(f => ({
            userId:   f.charId.toString(),
            username: f.username,
            online:   appState.users.has(f.charId.toString()),
        }));
}

function buildPendingList(friends) {
    return friends
        .filter(f => f.status === "pending" && f.direction === "incoming")
        .map(f => ({
            _id:  f.charId.toString(),
            from: { _id: f.charId.toString(), username: f.username },
        }));
}

function formatChatHistory(conversations, userId) {
    const messages = [];
    for (const conv of conversations) {
        const p0 = conv.participants[0];
        const p1 = conv.participants[1];
        if (!p0 || !p1) continue;
        for (const m of conv.messages) {
            const senderIsP0 = p0._id.equals(m.sender);
            const sender    = senderIsP0 ? p0 : p1;
            const recipient = senderIsP0 ? p1 : p0;
            messages.push({
                _id:           m._id.toString(),
                senderId:      sender._id.toString(),
                senderName:    sender.name,
                recipientId:   recipient._id.toString(),
                recipientName: recipient.name,
                content:       m.content,
                createdAt:     m.createdAt,
            });
        }
    }
    messages.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    return messages;
}

// ── Social notifications ──────────────────────────────────────────────────────

// Sends a friend_status_change packet to all of this player's online friends.
function notifyFriendsOfStatusChange(charId, username, online) {
    const session = appState.users.get(charId);
    if (!session) return;
    const msg = JSON.stringify({ type: "friend_status_change", userId: charId, username, online });
    for (const friend of session.friends) {
        const client = appState.users.get(friend.userId);
        if (client?.ws.readyState === WebSocket.OPEN) client.ws.send(msg);
    }
}

// Pushes a fresh friend_list_update to a connected player.
function pushFriendUpdate(charId) {
    const session = appState.users.get(charId);
    if (!session) return;
    sendTo(session.ws, {
        type: "friend_list_update",
        friends: session.friends.map(f => ({ ...f, online: appState.users.has(f.userId) })),
        pendingRequests: session.pendingRequests,
    });
}

module.exports = {
    MAX_PLAYERS,
    appState,
    sendTo,
    broadcastToLobby,
    broadcastLobbyListToAll,
    buildFriendsList,
    buildPendingList,
    formatChatHistory,
    notifyFriendsOfStatusChange,
    pushFriendUpdate,
};

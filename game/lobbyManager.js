const { appState, MAX_PLAYERS } = require("../appState");

let _counter = 0;

function createLobby(charId, name) {
    const id = `L${Date.now()}${++_counter}`;
    const lobby = {
        id,
        hostCharId: charId,
        players: new Map([[charId, { charId, name }]]),
        status: "waiting",
        gameSession: null,
        inGame: null, // Set<charId> of players still on the game screen; null when no game active
    };
    appState.lobby.gameLobbies.set(id, lobby);
    return lobby;
}

function joinLobby(lobbyId, charId, name) {
    const lobby = appState.lobby.gameLobbies.get(lobbyId);
    if (!lobby) return { error: "Lobby not found" };
    if (lobby.status !== "waiting") return { error: "Game already in progress" };
    if (lobby.players.size >= MAX_PLAYERS) return { error: `Lobby is full (max ${MAX_PLAYERS})` };
    lobby.players.set(charId, { charId, name });
    return { lobby };
}

function leaveLobby(charId) {
    for (const [id, lobby] of appState.lobby.gameLobbies) {
        if (!lobby.players.has(charId)) continue;
        lobby.players.delete(charId);
        if (lobby.players.size === 0) {
            appState.lobby.gameLobbies.delete(id);
            return null;
        }
        if (lobby.hostCharId === charId) {
            lobby.hostCharId = lobby.players.keys().next().value;
        }
        return lobby;
    }
    return null;
}

function getLobbyForPlayer(charId) {
    for (const lobby of appState.lobby.gameLobbies.values()) {
        if (lobby.players.has(charId)) return lobby;
    }
    return null;
}

function getLobbyById(lobbyId) {
    return appState.lobby.gameLobbies.get(lobbyId) || null;
}

function getLobbyList() {
    return Array.from(appState.lobby.gameLobbies.values())
        .filter(l => l.status === "waiting")
        .map(l => ({
            id: l.id,
            playerCount: l.players.size,
            maxPlayers: MAX_PLAYERS,
            hostName: l.players.get(l.hostCharId)?.name || "?",
        }));
}

function serializeLobby(lobby) {
    return {
        id: lobby.id,
        hostCharId: lobby.hostCharId,
        status: lobby.status,
        players: Array.from(lobby.players.values()),
        maxPlayers: MAX_PLAYERS,
        inGameCount: lobby.inGame?.size ?? 0,
    };
}

module.exports = { createLobby, joinLobby, leaveLobby, getLobbyForPlayer, getLobbyById, getLobbyList, serializeLobby };

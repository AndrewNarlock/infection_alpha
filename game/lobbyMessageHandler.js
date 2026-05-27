const { appState, sendTo, broadcastToLobby, broadcastLobbyListToAll } = require("../appState");
const { createLobby, joinLobby, leaveLobby, getLobbyForPlayer, getLobbyById, getLobbyList, serializeLobby } = require("./lobbyManager");
const { prepareGameSession, startGameTimer } = require("./infectedGame");

function handleLobbyMessage(msg, ws, charId, charName) {
  switch (msg.type) {
    case "lobby_list":
      sendTo(ws, { type: "lobby_list", lobbies: getLobbyList() });
      break;

    case "lobby_create": {
      const old = getLobbyForPlayer(charId);
      if (old) {
        leaveLobby(charId);
        broadcastToLobby(old, { type: "lobby_state", lobby: serializeLobby(old) });
      }
      const lobby = createLobby(charId, charName);
      broadcastLobbyListToAll();
      sendTo(ws, { type: "lobby_state", lobby: serializeLobby(lobby) });
      break;
    }

    case "lobby_join": {
      const old = getLobbyForPlayer(charId);
      if (old) {
        leaveLobby(charId);
        broadcastToLobby(old, { type: "lobby_state", lobby: serializeLobby(old) });
      }
      const { lobby, error } = joinLobby(msg.lobbyId, charId, charName);
      if (error) { sendTo(ws, { type: "error", message: error }); break; }
      broadcastToLobby(lobby, { type: "lobby_state", lobby: serializeLobby(lobby) });
      broadcastLobbyListToAll();
      break;
    }

    case "lobby_leave": {
      const lobby = leaveLobby(charId);
      if (lobby) broadcastToLobby(lobby, { type: "lobby_state", lobby: serializeLobby(lobby) });
      // Player returned from game lobby back to browsing
      appState.lobby.users.add(charId);
      sendTo(ws, { type: "lobby_left" });
      broadcastLobbyListToAll();
      break;
    }

    case "lobby_start": {
      const lobby = getLobbyForPlayer(charId);
      if (!lobby) { sendTo(ws, { type: "error", message: "Not in a lobby" }); break; }
      if (lobby.hostCharId !== charId) { sendTo(ws, { type: "error", message: "Only the host can start" }); break; }
      if (lobby.players.size < 2) { sendTo(ws, { type: "error", message: "Need at least 2 players to start" }); break; }
      if (lobby.inGame?.size > 0) { sendTo(ws, { type: "error", message: "Waiting for all players to return from the last game" }); break; }

      const { infectedId, error } = prepareGameSession(lobby);
      if (error) { sendTo(ws, { type: "error", message: error }); break; }

      startGameTimer(lobby, broadcastToLobby, ({ survivorIds }) => {
        for (const id of survivorIds) {
          const s = appState.users.get(id);
          if (s) { s.stats.wins++; sendTo(s.ws, { type: "stats_update", delta: { wins: 1 } }); }
        }
      });

      broadcastToLobby(lobby, {
        type: "game_starting",
        lobbyId: lobby.id,
        infectedId,
        infectedName: lobby.players.get(infectedId)?.name,
        countdown: 5,
      });
      break;
    }

    case "lobby_invite": {
      const target = appState.users.get(msg.targetUserId);
      if (!target || target.mode === "game") { sendTo(ws, { type: "error", message: "That friend is not online" }); break; }
      sendTo(target.ws, { type: "lobby_invite", fromCharId: charId, fromName: charName });
      break;
    }

    case "lobby_invite_accept": {
      const inviter = appState.users.get(msg.fromCharId);
      if (!inviter) { sendTo(ws, { type: "error", message: "Inviter is no longer in the lobby" }); break; }

      const existingB = getLobbyForPlayer(charId);
      if (existingB) {
        leaveLobby(charId);
        broadcastToLobby(existingB, { type: "lobby_state", lobby: serializeLobby(existingB) });
      }

      let lobby = getLobbyForPlayer(msg.fromCharId);
      if (!lobby) lobby = createLobby(msg.fromCharId, inviter.name);

      const { error } = joinLobby(lobby.id, charId, charName);
      if (error) { sendTo(ws, { type: "error", message: error }); break; }

      broadcastToLobby(lobby, { type: "lobby_state", lobby: serializeLobby(lobby) });
      broadcastLobbyListToAll();
      break;
    }

    case "lobby_invite_decline": {
      const inviter = appState.users.get(msg.fromCharId);
      if (inviter) sendTo(inviter.ws, { type: "lobby_invite_declined", byName: charName });
      break;
    }

    default:
      sendTo(ws, { type: "error", message: `Unknown type: ${msg.type}` });
  }
}

module.exports = { handleLobbyMessage };

const { appState, sendTo, broadcastToLobby } = require("../appState");
const { startMovementLoop, MOVE_SPEED } = require("./movement");
const { checkInfections, saveGameRecord } = require("./infectedGame");
const { buildLobbyPlayersUpdate } = require("./map");

function startGameLoop() {
  startMovementLoop(appState.world, () => {
    for (const lobby of appState.lobby.gameLobbies.values()) {
      if (lobby.status !== "active" || !lobby.gameSession) continue;
      broadcastToLobby(lobby, buildLobbyPlayersUpdate(appState.world, lobby.players));
    }
  }, () => {
    for (const lobby of appState.lobby.gameLobbies.values()) {
      if (lobby.status !== "active" || !lobby.gameSession) continue;
      const result = checkInfections(appState.world, lobby, MOVE_SPEED, broadcastToLobby);
      if (result.ended) saveGameRecord(lobby);
      for (const { survId, infId } of result.infectEvents) {
        const tagger = appState.users.get(infId);
        if (tagger) { tagger.stats.infections++; sendTo(tagger.ws, { type: "stats_update", delta: { infections: 1 } }); }
        const tagged = appState.users.get(survId);
        if (tagged) { tagged.stats.timesInfected++; sendTo(tagged.ws, { type: "stats_update", delta: { timesInfected: 1 } }); }
      }
    }
  });
}

module.exports = { startGameLoop };

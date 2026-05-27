// Build the lobby-scoped player list from the live world map.
// lobbyPlayers is the lobby.players Map (charId → { charId, name }).

function buildLobbyPlayersUpdate(world, lobbyPlayers) {
    const players = [];
    for (const charId of lobbyPlayers.keys()) {
        const p = world.get(charId);
        if (p) players.push({
            id: charId,
            name: p.character.name,
            position: { x: p.position.x, y: p.position.y },
            isInfected: p.isInfected,
        });
    }
    return { type: "players_update", players };
}

// Full snapshot sent once on connect (same data, no type field).
function buildFullMap(world, lobbyPlayers) {
    const { players } = buildLobbyPlayersUpdate(world, lobbyPlayers);
    return { players };
}

module.exports = { buildLobbyPlayersUpdate, buildFullMap };

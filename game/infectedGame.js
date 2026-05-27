const GameRecord = require("../models/GameRecord");

const INFECTION_RADIUS = 20; // pixels — two player radii overlapping
const INFECTED_SPEED_MULTIPLIER = 1.4;
const GAME_DURATION_MS = 1 * 60 * 1000; // 10 minutes

function prepareGameSession(lobby) {
    const charIds = Array.from(lobby.players.keys());
    if (charIds.length < 2) return { error: 'Need at least 2 players to start' };

    const infectedIdx = Math.floor(Math.random() * charIds.length);
    const infectedId = charIds[infectedIdx];

    // Spread players in a circle around the map centre
    const spawnPositions = {};
    charIds.forEach((charId, i) => {
        const angle = (i / charIds.length) * Math.PI * 2;
        spawnPositions[charId] = {
            x: Math.round(3000 + Math.cos(angle) * 900 + (Math.random() - 0.5) * 300),
            y: Math.round(2000 + Math.sin(angle) * 700 + (Math.random() - 0.5) * 300),
        };
    });

    const session = {
        gameId: lobby.id + '_' + Date.now(),
        infectedId,
        infected: new Set([infectedId]),
        survivors: new Set(charIds.filter(id => id !== infectedId)),
        spawnPositions,
        chatLog: [],
        startedAt: new Date(),
        endsAt: Date.now() + GAME_DURATION_MS,
        timerHandle: null,
        status: 'active',
        saved: false,
    };

    lobby.gameSession = session;
    lobby.status = 'active';
    lobby.inGame = new Set(lobby.players.keys());

    return { session, infectedId };
}

function applySessionToPlayer(player, charId, session, MOVE_SPEED) {
    const pos = session.spawnPositions[charId];
    if (pos) {
        player.position = { ...pos };
        player.destination = { ...pos };
    }
    player.isInfected = session.infected.has(charId);
    player.speed = player.isInfected ? MOVE_SPEED * INFECTED_SPEED_MULTIPLIER : MOVE_SPEED;
}

function checkInfections(world, lobby, MOVE_SPEED, broadcastToLobby) {
    const session = lobby.gameSession;
    if (!session || session.status !== 'active') return false;

    const newlyInfected = []; // { survId, infId }

    for (const infId of session.infected) {
        const infP = world.get(infId);
        if (!infP) continue;
        for (const survId of session.survivors) {
            const survP = world.get(survId);
            if (!survP) continue;
            const dx = infP.position.x - survP.position.x;
            const dy = infP.position.y - survP.position.y;
            if (Math.sqrt(dx * dx + dy * dy) <= INFECTION_RADIUS) {
                newlyInfected.push({ survId, infId });
            }
        }
    }

    const infectEvents = [];
    for (const { survId, infId } of newlyInfected) {
        if (!session.survivors.has(survId)) continue; // guard double-infection in same tick
        session.survivors.delete(survId);
        session.infected.add(survId);
        const player = world.get(survId);
        if (player) {
            player.isInfected = true;
            player.speed = MOVE_SPEED * INFECTED_SPEED_MULTIPLIER;
        }
        infectEvents.push({ survId, infId });
        broadcastToLobby(lobby, {
            type: 'player_infected',
            charId: survId,
            name: lobby.players.get(survId)?.name || 'Unknown',
            survivorsLeft: session.survivors.size,
        });
    }

    if (session.survivors.size === 0) {
        session.status = 'ended';
        lobby.status = 'ended';
        if (session.timerHandle) { clearTimeout(session.timerHandle); session.timerHandle = null; }
        broadcastToLobby(lobby, {
            type: 'game_ended',
            winnerId: null,
            winnerName: null,
        });
        return { ended: true, infectEvents };
    }

    return { ended: false, infectEvents };
}

function handlePlayerLeave(lobby, leavingCharId, broadcastToLobby) {
    const session = lobby.gameSession;
    if (!session || session.status !== 'active') return null;

    const wasInfected = session.infected.delete(leavingCharId);
    const wasSurvivor = session.survivors.delete(leavingCharId);
    if (!wasInfected && !wasSurvivor) return null;

    const name = lobby.players.get(leavingCharId)?.name || 'Unknown';

    broadcastToLobby(lobby, {
        type: 'player_left_game',
        charId: leavingCharId,
        name,
        survivorsLeft: session.survivors.size,
    });

    // End if no infected remain or all players are infected
    const shouldEnd = session.infected.size === 0 || session.survivors.size === 0;
    if (!shouldEnd) return { ended: false };

    session.status = 'ended';
    lobby.status = 'ended';
    if (session.timerHandle) { clearTimeout(session.timerHandle); session.timerHandle = null; }

    broadcastToLobby(lobby, {
        type: 'game_ended',
        winnerId: null,
        winnerName: null,
        reason: wasInfected ? 'infected_left' : 'all_infected',
    });

    return { ended: true };
}

// Starts the 10-minute game timer. Calls onEnd({ survivorIds }) if time expires
// with survivors still alive so the caller can award wins/stats.
function startGameTimer(lobby, broadcastToLobby, onEnd) {
    const session = lobby.gameSession;
    if (!session) return;
    const delay = session.endsAt - Date.now();
    session.timerHandle = setTimeout(() => {
        if (session.status !== 'active') return;
        session.status = 'ended';
        lobby.status = 'ended';
        session.timerHandle = null;
        const survivorIds = Array.from(session.survivors);
        const survivors = survivorIds.map(id => ({
            charId: id,
            name: lobby.players.get(id)?.name || 'Unknown',
        }));
        broadcastToLobby(lobby, { type: 'game_ended', reason: 'time_up', survivors });
        saveGameRecord(lobby);
        onEnd?.({ survivorIds });
    }, delay);
}

function saveGameRecord(lobby) {
    const session = lobby.gameSession;
    if (!session || session.saved) return;
    session.saved = true;

    const players = Array.from(lobby.players.values()).map(p => ({
        charId: p.charId,
        name: p.name,
        wasInfected: !session.survivors.has(p.charId),
    }));

    GameRecord.create({
        gameId: session.gameId,
        startedAt: session.startedAt,
        endedAt: new Date(),
        players,
        chatLog: session.chatLog,
    }).catch(console.error);
}

module.exports = { prepareGameSession, applySessionToPlayer, checkInfections, handlePlayerLeave, saveGameRecord, startGameTimer };

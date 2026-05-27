import { players, selfId, setPlayers, setSelfId, setGameState } from './state.js';
import { camera } from './camera.js';
import { addLog, setStatus, updateSelfPanel, renderSidebar, setRole, showGameOver, startCountdown, stopCountdown } from './ui.js';
import { send } from '../ws.js';

const canvas = document.getElementById("world");

// Called by views/game.js message listener for each incoming WS message
export function handleGameMessage(msg) {
    switch (msg.type) {
        case "init": {
            setSelfId(msg.self.id);
            for (const p of msg.map.players) {
                p.renderPos = { x: p.position.x, y: p.position.y };
            }
            _applyMap(msg.map);
            updateSelfPanel(msg.self);
            addLog(`Entered the world as ${msg.self.name}`, "join");

            if (msg.gameState) {
                setGameState(msg.gameState);
                setRole(msg.gameState.isInfected, msg.gameState.infectedId, msg.map.players);
                if (msg.gameState.endsAt) startCountdown(msg.gameState.endsAt);
            }
            setStatus("connected", "Connected");
            break;
        }
        case "players_update": {
            _applyMap(msg);
            break;
        }
        case "player_infected": {
            addLog(`${msg.name} has been INFECTED! (${msg.survivorsLeft} survivors left)`, "infected");
            break;
        }
        case "player_left_game": {
            addLog(`${msg.name} left the game. (${msg.survivorsLeft} survivors left)`, "leave");
            break;
        }
        case "game_ended": {
            let endMsg;
            if (msg.reason === "time_up") {
                const names = msg.survivors?.map(s => s.name).join(", ") || "Survivors";
                endMsg = `Time's up! ${names} reached the evacuation helicopter!`;
            } else if (msg.reason === "infected_left") {
                endMsg = "The infected player left. Survivors win!";
            } else if (msg.winnerName) {
                endMsg = `${msg.winnerName} survived! Game over.`;
            } else {
                endMsg = "Everyone was infected! Game over.";
            }
            addLog(endMsg, "sys");
            showGameOver(msg);
            break;
        }
        case "game_chat": {
            if (players[msg.charId]) {
                players[msg.charId].bubble = { content: msg.content, expiresAt: Date.now() + 4000 };
            }
            break;
        }
        case "kicked": {
            addLog(msg.message, "sys");
            setStatus("disconnected", "Disconnected");
            break;
        }
    }
}

function _applyMap(map) {
    const next = {};
    const currentPlayers = players;

    for (const p of map.players) {
        const isSelf   = p.id === selfId;
        const existing = currentPlayers[p.id];
        const color    = p.isInfected ? "#ff4444" : "#5b9bd5";

        next[p.id] = {
            ...p,
            color,
            isSelf,
            renderPos: existing?.renderPos ?? { x: p.position.x, y: p.position.y },
            bubble: existing?.bubble,
        };
    }

    for (const id of Object.keys(next)) {
        if (!currentPlayers[id] && id !== selfId) addLog(`${next[id].name} joined`, "join");
    }
    for (const id of Object.keys(currentPlayers)) {
        if (!next[id] && id !== selfId) addLog(`${currentPlayers[id].name} left`, "leave");
    }

    setPlayers(next);
    if (next[selfId]) updateSelfPanel(next[selfId]);
    renderSidebar();
}

// Click-to-move: converts screen coords → world coords and sends move command
canvas.addEventListener("click", (e) => {
    const rect = canvas.getBoundingClientRect();
    const destination = {
        x: Math.round((e.clientX - rect.left) / camera.zoom + camera.x),
        y: Math.round((e.clientY - rect.top)  / camera.zoom + camera.y),
    };
    send({ type: "move", destination });
});

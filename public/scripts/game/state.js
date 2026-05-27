export let players = {};
export let selfId = null;
export let gameState = null;

export function setPlayers(val) { players = val; }
export function setSelfId(val) { selfId = val; }
export function setGameState(val) { gameState = val; }

export function resetState() {
    players = {};
    selfId = null;
    gameState = null;
}
function buildPlayerState(ws, charId, character, MOVE_SPEED) {
    const rawPos = character.position || {};
    const position = { x: rawPos.x || 350, y: rawPos.y || 300 };

    const playerState = {
        ws,
        charId,
        character,
        position,
        destination: { x: position.x, y: position.y },
        speed: MOVE_SPEED,
        isInfected: false,
    };

    return { playerState, position };
}

module.exports = { buildPlayerState };

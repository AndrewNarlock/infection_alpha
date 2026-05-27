const { resolveCollision } = require("./collision");

function handleMessage(msg, player, charId, world, sendTo, ws) {
    switch (msg.type) {
        case "move": {
            const dest = resolveCollision(msg.destination.x, msg.destination.y);
            player.destination = { x: dest.x, y: dest.y };
            break;
        }
        case "ping":
            sendTo(ws, { type: "pong" });
            break;

        default:
            sendTo(ws, { type: "error", message: `Unknown type: ${msg.type}` });
    }
}

module.exports = { handleMessage };
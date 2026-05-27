const { resolveCollision } = require("./collision");

const TICK_RATE = 20;
const MOVE_SPEED = 20;

function startMovementLoop(world, broadcast, onTick) {
    setInterval(() => {
        if (world.size === 0) return;

        for (const player of world.values()) {
            const dx = player.destination.x - player.position.x;
            const dy = player.destination.y - player.position.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist > player.speed) {
                player.position.x += (dx / dist) * player.speed;
                player.position.y += (dy / dist) * player.speed;
            } else if (dist > 0) {
                player.position.x = player.destination.x;
                player.position.y = player.destination.y;
            }

            const resolved = resolveCollision(player.position.x, player.position.y);
            player.position.x = resolved.x;
            player.position.y = resolved.y;
        }

        broadcast();
        if (onTick) onTick();
    }, 1000 / TICK_RATE);
}

module.exports = { startMovementLoop, MOVE_SPEED };

// ── Collision / Blocked Zones ─────────────────────────────────────────────────
// Each rect is { x1, y1, x2, y2 } in world-pixel coordinates (inclusive).
// Add more entries here for additional buildings or blocked areas.

const MAP_WIDTH  = 6000;
const MAP_HEIGHT = 4000;

// Inset from map edge — players can't walk right to the pixel boundary
const BORDER = 20;

const BLOCKED_RECTS = [
    { x1: 4840, y1:  790, x2: 5510, y2: 1027 }, // Apartment
    { x1: 2250, y1:  450, x2: 3100, y2:  930 }, // Casino
    { x1: 3847, y1:  450, x2: 4508, y2:  780 }, // Gym
    { x1: 1610, y1:  450, x2: 2043, y2:  780 }, // Bank
];

// Player collision radius — treat the player as a circle of this size
const PLAYER_RADIUS = 12;

/**
 * Clamps a proposed (x, y) position so the player stays within the map
 * boundary and does not overlap any blocked rect.
 * Returns the corrected { x, y }.
 */
function resolveCollision(x, y) {
    // Map boundary
    x = Math.max(BORDER + PLAYER_RADIUS, Math.min(MAP_WIDTH  - BORDER - PLAYER_RADIUS, x));
    y = Math.max(BORDER + PLAYER_RADIUS, Math.min(MAP_HEIGHT - BORDER - PLAYER_RADIUS, y));

    // Blocked rects — push the player out of whichever edge they entered from
    for (const r of BLOCKED_RECTS) {
        const expanded = {
            x1: r.x1 - PLAYER_RADIUS,
            y1: r.y1 - PLAYER_RADIUS,
            x2: r.x2 + PLAYER_RADIUS,
            y2: r.y2 + PLAYER_RADIUS,
        };

        if (x >= expanded.x1 && x <= expanded.x2 &&
            y >= expanded.y1 && y <= expanded.y2) {

            // Find nearest exit edge and push to it
            const dLeft  = x - expanded.x1;
            const dRight = expanded.x2 - x;
            const dTop   = y - expanded.y1;
            const dBot   = expanded.y2 - y;
            const min    = Math.min(dLeft, dRight, dTop, dBot);

            if (min === dLeft)  x = expanded.x1;
            else if (min === dRight) x = expanded.x2;
            else if (min === dTop)   y = expanded.y1;
            else                     y = expanded.y2;
        }
    }

    return { x, y };
}

module.exports = { resolveCollision };

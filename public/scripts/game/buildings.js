// Building definitions.
// sx/sy/sw/sh — source rect in BuildingSprites.png
// x/y          — world position of the top-left corner
// backY        — world Y of the collision box top (y1); fade triggers between y and backY
// frontY       — world Y of the building's front face; players south of this are
//                drawn in front of the building, players north are drawn behind it
//                (matches the collision rect y2 for each building)
// alpha        — current opacity, mutated by the renderer every frame

export const buildings = [
    { sx:    0, sy: 0, sw: 690, sh: 1060, x: 4830, y:   30, backY:  790, frontY: 1020, alpha: 1 }, // Apartment
    { sx:  690, sy: 0, sw: 862, sh:  911, x: 2243, y:   71, backY:  450, frontY:  900, alpha: 1 }, // Casino
    { sx: 1552, sy: 0, sw: 675, sh:  570, x: 3837, y:  230, backY:  450, frontY:  780, alpha: 1 }, // Gym
    { sx: 2228, sy: 0, sw: 535, sh:  489, x: 1558, y:  315, backY:  450, frontY:  780, alpha: 1 }, // Bank
];

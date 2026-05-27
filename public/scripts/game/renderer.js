import { players } from './state.js';
import { updateCamera, toScreen, camera } from './camera.js';
import { buildings } from './buildings.js';

const canvas = document.getElementById("world");
const ctx = canvas.getContext("2d");

const mapImage = new Image();
mapImage.src = "/assets/Map1.png";

const offscreen = document.createElement("canvas");
let mapLoaded = false;

mapImage.onload = () => {
    offscreen.width = mapImage.width;
    offscreen.height = mapImage.height;
    offscreen.getContext("2d").drawImage(mapImage, 0, 0);
    mapLoaded = true;
};

const buildingSprites = new Image();
buildingSprites.src = "/assets/BuildingSprites.png";
let spritesLoaded = false;
buildingSprites.onload = () => { spritesLoaded = true; };

let _tick = 0;

export function render() {
    _tick++;

    for (const p of Object.values(players)) {
        if (!p.renderPos || !p.position) continue;
        const dx = p.position.x - p.renderPos.x;
        const dy = p.position.y - p.renderPos.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > 0.5) {
            p.renderPos.x += dx * 0.2;
            p.renderPos.y += dy * 0.2;
        } else {
            p.renderPos.x = p.position.x;
            p.renderPos.y = p.position.y;
        }
    }

    updateCamera();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawMap();
    _updateBuildingFade();
    _drawYSorted();

    document.getElementById("online-badge").textContent =
        `${Object.keys(players).length} online`;
}

function drawMap() {
    if (!mapLoaded) {
        ctx.fillStyle = "#0a0a0f";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#444";
        ctx.font = "14px monospace";
        ctx.textAlign = "center";
        ctx.fillText("Loading map...", canvas.width / 2, canvas.height / 2);
        return;
    }
    ctx.drawImage(
        offscreen,
        camera.x, camera.y,
        canvas.width / camera.zoom, canvas.height / camera.zoom,
        0, 0,
        canvas.width, canvas.height
    );
}

function _updateBuildingFade() {
    const self = Object.values(players).find(p => p.isSelf);
    for (const b of buildings) {
        // Fade only in the strip between the sprite top (b.y) and the collision
        // box top (b.backY) — the roof/back region before the solid walls begin.
        const behind = self?.renderPos &&
            self.renderPos.x > b.x && self.renderPos.x < b.x + b.sw &&
            self.renderPos.y > b.y && self.renderPos.y < b.backY;
        const target = behind ? 0.3 : 1;
        b.alpha += (target - b.alpha) * 0.12;
    }
}

// Draw buildings and players together in ascending Y order so objects with a
// higher world-Y (closer to the viewer) always appear on top.
function _drawYSorted() {
    const z = camera.zoom;
    const pulse = 0.5 + 0.5 * Math.sin(_tick * 0.08);

    const items = [];
    if (spritesLoaded) {
        for (const b of buildings) {
            items.push({ kind: 'building', data: b, sortY: b.frontY });
        }
    }
    for (const p of Object.values(players)) {
        if (!p.renderPos) continue;
        items.push({ kind: 'player', data: p, sortY: p.renderPos.y });
    }
    items.sort((a, b) => a.sortY - b.sortY);

    for (const item of items) {
        if (item.kind === 'building') {
            _drawBuilding(item.data);
        } else {
            _drawPlayer(item.data, z, pulse);
        }
    }
    ctx.globalAlpha = 1;
}

function _drawBuilding(b) {
    const { x, y } = toScreen(b.x, b.y);
    ctx.globalAlpha = b.alpha;
    ctx.drawImage(
        buildingSprites,
        b.sx, b.sy, b.sw, b.sh,
        x, y, b.sw * camera.zoom, b.sh * camera.zoom
    );
}

function _drawPlayer(p, z, pulse) {
    ctx.globalAlpha = 1;
    const { x, y } = toScreen(p.renderPos.x, p.renderPos.y);

    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath();
    ctx.ellipse(x, y + 13 * z, 10 * z, 4 * z, 0, 0, Math.PI * 2);
    ctx.fill();

    if (p.isInfected) {
        const auraAlpha = 0.15 + 0.2 * pulse;
        const auraRadius = (20 + 6 * pulse) * z;
        ctx.fillStyle = `rgba(231, 76, 60, ${auraAlpha})`;
        ctx.beginPath();
        ctx.arc(x, y, auraRadius, 0, Math.PI * 2);
        ctx.fill();
    }

    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y, 12 * z, 0, Math.PI * 2);
    ctx.fill();

    if (p.isSelf) {
        ctx.strokeStyle = p.isInfected
            ? `rgba(255, 68, 68, ${0.4 + 0.3 * pulse})`
            : "rgba(91,155,213,0.4)";
        ctx.lineWidth = 2 * z;
        ctx.beginPath();
        ctx.arc(x, y, 17 * z, 0, Math.PI * 2);
        ctx.stroke();
    }

    if (p.isInfected && !p.isSelf) {
        ctx.strokeStyle = `rgba(231, 76, 60, ${0.5 + 0.3 * pulse})`;
        ctx.lineWidth = 1.5 * z;
        ctx.beginPath();
        ctx.arc(x, y, 15 * z, 0, Math.PI * 2);
        ctx.stroke();
    }

    ctx.fillStyle = p.isInfected ? "#ff6b6b" : "#5b9bd5";
    ctx.font = `bold ${11 * z}px monospace`;
    ctx.textAlign = "center";
    ctx.fillText(p.name, x, y - 18 * z);

    if (p.bubble && Date.now() < p.bubble.expiresAt) {
        ctx.font = `bold ${26 * z}px monospace`;
        ctx.textAlign = "center";
        ctx.shadowColor = "rgba(0,0,0,0.85)";
        ctx.shadowBlur = 4 * z;
        ctx.fillStyle = "#ffffff";
        ctx.fillText(p.bubble.content, x, y - 34 * z);
        ctx.shadowBlur = 0;
    }
}

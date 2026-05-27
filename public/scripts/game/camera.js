import { players, selfId } from './state.js';

export const camera = { x: 0, y: 0, zoom: 1 };

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;

const canvas = document.getElementById("world");

canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    camera.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.zoom * factor));
}, { passive: false });

export function resizeCanvas() {
    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;
}

export function updateCamera() {
    const self = players[selfId];
    if (!self?.renderPos) return;
    camera.x = self.renderPos.x - (canvas.width / 2) / camera.zoom;
    camera.y = self.renderPos.y - (canvas.height / 2) / camera.zoom;
}

export function toScreen(worldX, worldY) {
    return {
        x: (worldX - camera.x) * camera.zoom,
        y: (worldY - camera.y) * camera.zoom,
    };
}
import { navigate } from '../router.js';
import { send, addMessageListener, removeMessageListener } from '../ws.js';
import { render } from '../game/renderer.js';
import { resizeCanvas } from '../game/camera.js';
import { handleGameMessage } from '../game/socket.js';
import { resetState } from '../game/state.js';
import { players } from '../game/state.js';
import { stopCountdown } from '../game/ui.js';

const FADE_DELAY   = 7000;
const REMOVE_DELAY = 8000;

let _rafId         = null;
let _isActive      = false;
let _chatInputOpen = false;
let _chatHistory   = []; // { charId, name, content, timestamp } — last 10, never expires
let _chatLog       = []; // { el, fadeTimer, removeTimer, timestamp } — live DOM entries

// ── Chat helpers ──────────────────────────────────────────────────────────────

function _nameClass(charId) {
    const p = players[charId];
    return p?.isSelf ? "self" : (p?.isInfected ? "infected" : "other");
}

function _makeMsgEl(charId, name, content) {
    const el = document.createElement("div");
    el.className = "game-chat-msg";
    const nameEl = document.createElement("span");
    nameEl.className = `chat-msg-name ${_nameClass(charId)}`;
    nameEl.textContent = name + ":";
    el.appendChild(nameEl);
    el.appendChild(document.createTextNode(" " + content));
    return el;
}

function _spawnLiveEl(charId, name, content, timestamp, fadeIn, removeIn) {
    const log = document.getElementById("game-chat-log");
    if (!log) return;
    const el = _makeMsgEl(charId, name, content);
    log.appendChild(el);
    const fadeTimer   = setTimeout(() => el.classList.add("fading"), fadeIn);
    const removeTimer = setTimeout(() => {
        el.parentNode?.removeChild(el);
        _chatLog = _chatLog.filter(e => e.el !== el);
    }, removeIn);
    _chatLog.push({ el, fadeTimer, removeTimer, timestamp });
}

// ── Chat log ──────────────────────────────────────────────────────────────────

function _addChatMessage(charId, name, content) {
    const timestamp = Date.now();

    _chatHistory.push({ charId, name, content, timestamp });
    if (_chatHistory.length > 10) _chatHistory.shift();

    if (_chatInputOpen) {
        // History mode — just append without a timer
        const log = document.getElementById("game-chat-log");
        if (log) log.appendChild(_makeMsgEl(charId, name, content));
    } else {
        _spawnLiveEl(charId, name, content, timestamp, FADE_DELAY, REMOVE_DELAY);
    }
}

function _openChat() {
    _chatInputOpen = true;

    // Cancel all live timers and wipe DOM
    for (const { el, fadeTimer, removeTimer } of _chatLog) {
        clearTimeout(fadeTimer);
        clearTimeout(removeTimer);
        el.parentNode?.removeChild(el);
    }
    _chatLog = [];

    // Re-render all history at full opacity
    const log = document.getElementById("game-chat-log");
    if (log) {
        log.innerHTML = "";
        for (const { charId, name, content } of _chatHistory) {
            log.appendChild(_makeMsgEl(charId, name, content));
        }
    }

    document.getElementById("game-chat-input-row").classList.remove("hidden");
    document.getElementById("game-chat-input").focus();
}

function _closeChat() {
    _chatInputOpen = false;
    const input = document.getElementById("game-chat-input");
    input.value = "";
    input.blur();
    document.getElementById("game-chat-input-row").classList.add("hidden");

    // Wipe DOM, then restore only messages that haven't fully expired
    const log = document.getElementById("game-chat-log");
    if (log) log.innerHTML = "";
    _chatLog = [];

    const now = Date.now();
    for (const { charId, name, content, timestamp } of _chatHistory) {
        const age = now - timestamp;
        if (age < REMOVE_DELAY) {
            _spawnLiveEl(
                charId, name, content, timestamp,
                Math.max(0, FADE_DELAY - age),
                REMOVE_DELAY - age,
            );
        }
    }
}

function _clearChat() {
    for (const { fadeTimer, removeTimer } of _chatLog) {
        clearTimeout(fadeTimer);
        clearTimeout(removeTimer);
    }
    _chatLog = [];
    _chatHistory = [];
    const log = document.getElementById("game-chat-log");
    if (log) log.innerHTML = "";
}

// ── Event handlers ────────────────────────────────────────────────────────────

function _onKeyDown(e) {
    if (_chatInputOpen) return;
    if (e.key === "Enter") {
        e.preventDefault();
        _openChat();
    }
}

function _onChatMessage(msg) {
    if (msg.type === "game_chat") {
        _addChatMessage(msg.charId, msg.name, msg.content);
    }
}

// ── View lifecycle ────────────────────────────────────────────────────────────

function _togglePanel() {
    const panel = document.getElementById("panel");
    const btn   = document.getElementById("panel-toggle");
    const collapsed = panel.classList.toggle("collapsed");
    btn.textContent = collapsed ? "❯" : "❮";
}

export function initGame() {
    document.getElementById("btn-leave-game").addEventListener("click",   leaveGame);
    document.getElementById("btn-return-lobby").addEventListener("click", leaveGame);
    document.getElementById("panel-toggle").addEventListener("click", _togglePanel);

    const input = document.getElementById("game-chat-input");
    input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
            const content = input.value.trim();
            if (content) send({ type: "game_chat", content });
            _closeChat();
        }
        if (e.key === "Escape") {
            _closeChat();
        }
    });
}

export function onEnter() {
    resetState();
    _clearChat();
    _chatInputOpen = false;
    document.getElementById("game-over-overlay").classList.remove("show");
    document.getElementById("game-chat-input-row").classList.add("hidden");

    document.getElementById("panel").classList.add("collapsed");
    document.getElementById("panel-toggle").textContent = "❯";

    _isActive = true;
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    window.addEventListener("keydown", _onKeyDown);
    addMessageListener(handleGameMessage);
    addMessageListener(_onChatMessage);
    _startRenderLoop();
}

export function onLeave() {
    _isActive = false;
    _clearChat();
    _closeChat();
    stopCountdown();
    window.removeEventListener("resize", resizeCanvas);
    window.removeEventListener("keydown", _onKeyDown);
    removeMessageListener(handleGameMessage);
    removeMessageListener(_onChatMessage);
    _stopRenderLoop();
    send({ type: "switch_to_lobby" });
}

function leaveGame() {
    navigate("lobby");
}

function _startRenderLoop() {
    function loop() {
        if (!_isActive) return;
        render();
        _rafId = requestAnimationFrame(loop);
    }
    _rafId = requestAnimationFrame(loop);
}

function _stopRenderLoop() {
    if (_rafId !== null) {
        cancelAnimationFrame(_rafId);
        _rafId = null;
    }
}

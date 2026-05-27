import { navigate } from '../router.js';
import { connect, send, isOpen, addMessageListener, removeMessageListener } from '../ws.js';
import { Chat } from '../chat.js';

let _token       = null;
let _user        = null;
let _characterId = null;
let _currentLobby  = null;
let _friends       = {};      // userId → { userId, username, online }
let _pendingInvite = null;    // { fromCharId, fromName }
let _countdownId   = null;

export function initLobby() {
    document.getElementById("btn-create-lobby").addEventListener("click",  () => { _clearError(); send({ type: "lobby_create" }); });
    document.getElementById("btn-back-profile").addEventListener("click",  goToProfile);
    document.getElementById("btn-invite-accept").addEventListener("click",  acceptInvite);
    document.getElementById("btn-invite-decline").addEventListener("click", declineInvite);
}

export async function onEnter() {
    _token       = localStorage.getItem("token");
    _user        = JSON.parse(localStorage.getItem("user") || "null");
    _characterId = localStorage.getItem("characterId");

    document.getElementById("lobby-nav-charname").textContent = _user?.username || "";

    if (!isOpen()) {
        // Fallback for direct navigation (page refresh edge case)
        _setStatus("", "Connecting...");
        await connect(_token, _characterId, "lobby");
    }

    _setStatus("connected", "Connected");
    Chat.init(_user._id);
    addMessageListener(_handleMessage);
}

export function onLeave() {
    removeMessageListener(_handleMessage);
    if (_countdownId) { clearInterval(_countdownId); _countdownId = null; }
    // Don't close WS — it transitions directly to game mode via switch_to_game
}

// ── Message handling ──────────────────────────────────────────────────────────

function _handleMessage(msg) {
    switch (msg.type) {
        case "lobby_init":
            if (msg.currentLobby) _setCurrentLobby(msg.currentLobby);
            _renderLobbyList(msg.lobbies);
            break;
        case "lobby_list":
            _renderLobbyList(msg.lobbies);
            break;
        case "lobby_state":
            _setCurrentLobby(msg.lobby);
            break;
        case "lobby_left":
            _setCurrentLobby(null);
            send({ type: "lobby_list" });
            break;
        case "game_starting":
            _startCountdown(msg.countdown, msg.lobbyId, msg.infectedName);
            break;
        case "kicked":
            alert(msg.message);
            navigate("profile");
            break;
        case "friend_list_update":
            _friends = {};
            for (const f of msg.friends) _friends[f.userId] = f;
            _renderFriends();
            break;
        case "friend_status_change":
            if (_friends[msg.userId]) {
                _friends[msg.userId].online = msg.online;
            } else {
                _friends[msg.userId] = { userId: msg.userId, username: msg.username, online: msg.online };
            }
            _renderFriends();
            break;
        case "lobby_invite":
            _pendingInvite = { fromCharId: msg.fromCharId, fromName: msg.fromName };
            _showInviteToast(msg.fromName);
            break;
        case "lobby_invite_declined":
            _showError(`${escHtml(msg.byName)} declined your invite.`);
            break;
        case "chat_history":
        case "chat_message":
            Chat.handle(msg);
            break;
        case "error":
            _showError(msg.message);
            break;
    }
}

// ── Lobby list rendering ──────────────────────────────────────────────────────

function _renderLobbyList(lobbies) {
    const el = document.getElementById("lobby-list");
    if (!lobbies || lobbies.length === 0) {
        el.innerHTML = `<div class="empty-state">No open lobbies. Create one to get started.</div>`;
        return;
    }
    const inLobby = !!_currentLobby;
    el.innerHTML = lobbies.map(l => `
        <div class="lobby-item">
            <div class="lobby-item-info">
                <div class="lobby-host">${escHtml(l.hostName)}'s lobby</div>
                <div class="lobby-count">${l.playerCount} / ${l.maxPlayers} players</div>
            </div>
            <button class="btn-join" data-id="${escHtml(l.id)}" ${inLobby ? "disabled" : ""}>Join</button>
        </div>
    `).join("");
    el.querySelectorAll(".btn-join").forEach(b =>
        b.addEventListener("click", () => { if (_currentLobby) return; _clearError(); send({ type: "lobby_join", lobbyId: b.dataset.id }); }));
}

// ── Current lobby ─────────────────────────────────────────────────────────────

function _setCurrentLobby(lobby) {
    _currentLobby = lobby;
    const el = document.getElementById("lobby-content");
    if (!lobby) {
        el.innerHTML = `<div class="lobby-empty-msg">Join or create a lobby to get started.</div>`;
        return;
    }

    const isHost      = lobby.hostCharId === _characterId;
    const inGame      = (lobby.inGameCount ?? 0) > 0;
    const canStart    = isHost && lobby.players.length >= 2 && !inGame;

    const playersHtml = lobby.players.map(p => {
        const isHostPlayer = p.charId === lobby.hostCharId;
        const isSelf       = p.charId === _characterId;
        return `
            <div class="lobby-player">
                <div class="lobby-player-dot ${isHostPlayer ? "host" : ""}"></div>
                <div class="lobby-player-name">${escHtml(p.name)}${isSelf ? " (you)" : ""}</div>
                ${isHostPlayer ? `<div class="lobby-player-badge">Host</div>` : ""}
            </div>`;
    }).join("");

    el.innerHTML = `
        <div class="lobby-id">Lobby #${escHtml(lobby.id.slice(-6))}</div>
        <div class="lobby-count">${lobby.players.length} / ${lobby.maxPlayers} players</div>
        <div id="lobby-players">${playersHtml}</div>
        ${isHost ? `
            <p class="start-hint">${
                inGame
                    ? `Waiting for ${lobby.inGameCount} player${lobby.inGameCount === 1 ? "" : "s"} to return...`
                    : canStart ? "Ready to start!" : "Need at least 2 players."
            }</p>
            <button class="btn-start" id="btn-start-game" ${canStart ? "" : "disabled"}>Start Game</button>
        ` : `<p class="start-hint">${inGame ? `Waiting for ${lobby.inGameCount} player${lobby.inGameCount === 1 ? "" : "s"} to return...` : "Waiting for host to start..."}</p>`}
        <button class="btn-leave-lobby" id="btn-leave-lobby">Leave Lobby</button>
    `;

    el.querySelector("#btn-start-game")?.addEventListener("click", () => { _clearError(); send({ type: "lobby_start" }); });
    el.querySelector("#btn-leave-lobby")?.addEventListener("click", () => { _clearError(); send({ type: "lobby_leave" }); });
}

// ── Countdown then switch to game (no reconnect) ──────────────────────────────

function _startCountdown(seconds, lobbyId, infectedName) {
    const overlay = document.getElementById("countdown-overlay");
    const numEl   = document.getElementById("countdown-number");
    const msgEl   = document.getElementById("countdown-infected-msg");

    msgEl.textContent = `${escHtml(infectedName)} is INFECTED!`;
    numEl.textContent = seconds;
    overlay.classList.add("show");

    let remaining = seconds;
    _countdownId = setInterval(() => {
        remaining--;
        numEl.textContent = remaining;
        if (remaining <= 0) {
            clearInterval(_countdownId);
            _countdownId = null;
            overlay.classList.remove("show");
            // Tell the server to switch this WS connection into game mode
            send({ type: "switch_to_game", lobbyId });
            navigate("game");
        }
    }, 1000);
}

// ── Profile navigation ────────────────────────────────────────────────────────

function goToProfile() {
    send({ type: "switch_to_profile" });
    navigate("profile");
}

// ── Friends panel ─────────────────────────────────────────────────────────────

function _renderFriends() {
    const el = document.getElementById("lobby-friends-list");
    const list = Object.values(_friends);
    const onlineList  = list.filter(f =>  f.online).sort((a, b) => a.username.localeCompare(b.username));
    const offlineList = list.filter(f => !f.online).sort((a, b) => a.username.localeCompare(b.username));

    document.getElementById("lobby-friends-count").textContent =
        onlineList.length > 0 ? `${onlineList.length} online` : "";

    if (list.length === 0) {
        el.innerHTML = `<div class="friends-empty-state">No friends yet.<br>Add them from your profile.</div>`;
        return;
    }

    const row = (f) => `
        <div class="friends-entry">
            <span class="friends-dot ${f.online ? "online" : "offline"}"></span>
            <span class="friends-entry-name">${escHtml(f.username)}</span>
            ${f.online ? `
                <button class="btn-invite-friend" data-uid="${escHtml(f.userId)}">Invite</button>
                <button class="btn-msg-lobby" data-uid="${escHtml(f.userId)}" data-name="${escHtml(f.username)}">Chat</button>
            ` : ""}
        </div>`;

    el.innerHTML = [
        onlineList.length  ? `<div class="friends-group-label">Online</div>`  : "",
        ...onlineList.map(row),
        offlineList.length ? `<div class="friends-group-label">Offline</div>` : "",
        ...offlineList.map(row),
    ].join("");

    el.querySelectorAll(".btn-invite-friend").forEach(b =>
        b.addEventListener("click", () => { _clearError(); send({ type: "lobby_invite", targetUserId: b.dataset.uid }); }));
    el.querySelectorAll(".btn-msg-lobby").forEach(b =>
        b.addEventListener("click", () => Chat.openWith(b.dataset.uid, b.dataset.name)));
}

// ── Invite toast ──────────────────────────────────────────────────────────────

function _showInviteToast(fromName) {
    document.getElementById("invite-toast-msg").textContent = `${fromName} invited you to a lobby`;
    document.getElementById("invite-toast").classList.remove("hidden");
}

function acceptInvite() {
    if (!_pendingInvite) return;
    send({ type: "lobby_invite_accept", fromCharId: _pendingInvite.fromCharId });
    document.getElementById("invite-toast").classList.add("hidden");
    _pendingInvite = null;
}

function declineInvite() {
    if (!_pendingInvite) return;
    send({ type: "lobby_invite_decline", fromCharId: _pendingInvite.fromCharId });
    document.getElementById("invite-toast").classList.add("hidden");
    _pendingInvite = null;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function _setStatus(cls, label) {
    const el = document.getElementById("lobby-status-pill");
    el.className = cls;
    el.textContent = label;
}

function _showError(msg) {
    const el = document.getElementById("lobby-error-banner");
    el.textContent = msg;
    el.classList.add("show");
    setTimeout(() => el.classList.remove("show"), 4000);
}

function _clearError() {
    document.getElementById("lobby-error-banner").classList.remove("show");
}

function escHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

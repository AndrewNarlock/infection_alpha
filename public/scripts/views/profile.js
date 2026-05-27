import { navigate } from '../router.js';
import { connect, close, send, isOpen, addMessageListener, removeMessageListener } from '../ws.js';
import { Chat } from '../chat.js';

let _token = null;
let _user  = null;
let _stats = { wins: 0, gamesPlayed: 0, infections: 0, timesInfected: 0 };
let _pendingInvite = null;

export function initProfile() {
    document.getElementById("btn-logout").addEventListener("click", logout);
    document.getElementById("btn-save").addEventListener("click", saveSettings);
    document.getElementById("btn-add-friend").addEventListener("click", sendFriendRequest);
    document.getElementById("btn-go-lobby").addEventListener("click", goToLobby);
    document.getElementById("btn-invite-accept").addEventListener("click", acceptInvite);
    document.getElementById("btn-invite-decline").addEventListener("click", declineInvite);

    // Inline-edit wiring
    ["username", "email", "password"].forEach(f => {
        document.getElementById(`disp-${f}`).addEventListener("click", () => startEdit(f));
        const input = document.getElementById(`edit-${f}`);
        input.addEventListener("blur",    () => endEdit(f));
        input.addEventListener("keydown", (e) => fieldKey(e, f));
        input.addEventListener("input", markDirty);
    });
}

export async function onEnter() {
    _token = localStorage.getItem("token");
    _user  = JSON.parse(localStorage.getItem("user") || "null");

    document.getElementById("btn-go-lobby").disabled = false;
    _populateUI();

    if (isOpen()) {
        // Returning from lobby — WS already connected, server will send friend_list_update
        Chat.init(_user._id);
        addMessageListener(_handleMessage);
    } else {
        await _connectProfile();
    }
}

export function onLeave() {
    removeMessageListener(_handleMessage);
    // Don't close WS — lobby view reuses the same connection via switch_to_lobby
}

// ── UI population ─────────────────────────────────────────────────────────────

function _populateUI() {
    document.getElementById("nav-username").textContent       = _user.username;
    document.getElementById("avatar").textContent             = _user.username.charAt(0).toUpperCase();
    document.getElementById("disp-username").textContent      = _user.username;
    document.getElementById("disp-email").textContent         = _user.email;
    document.getElementById("edit-username").value            = _user.username;
    document.getElementById("edit-email").value               = _user.email;
    document.getElementById("chat-widget").classList.remove("hidden");
}

function _renderStats() {
    document.getElementById("stat-wins").textContent          = _stats.wins          ?? 0;
    document.getElementById("stat-games").textContent         = _stats.gamesPlayed   ?? 0;
    document.getElementById("stat-infections").textContent    = _stats.infections    ?? 0;
    document.getElementById("stat-timesinfected").textContent = _stats.timesInfected ?? 0;
}

function _renderFriendsList(friends, pendingRequests) {
    const reqSection = document.getElementById("section-requests");
    const reqEl      = document.getElementById("friends-requests");
    if (pendingRequests && pendingRequests.length > 0) {
        reqSection.classList.remove("hidden");
        reqEl.innerHTML = pendingRequests.map(r => `
            <div class="friend-row" id="req-${r._id}">
                <span class="friend-name">${escHtml(r.from.username)}</span>
                <div class="friend-actions">
                    <button class="btn-accept" data-id="${r._id}">Accept</button>
                    <button class="btn-decline" data-id="${r._id}">Decline</button>
                </div>
            </div>
        `).join("");
        reqEl.querySelectorAll(".btn-accept").forEach(b => b.addEventListener("click", () => acceptRequest(b.dataset.id)));
        reqEl.querySelectorAll(".btn-decline").forEach(b => b.addEventListener("click", () => declineRequest(b.dataset.id)));
    } else {
        reqSection.classList.add("hidden");
        reqEl.innerHTML = "";
    }

    const listEl = document.getElementById("profile-friends-list");
    if (friends && friends.length > 0) {
        listEl.innerHTML = friends.map(f => `
            <div class="friend-row" id="friend-${f.userId}">
                <span class="friend-online-dot ${f.online ? "online" : "offline"}" id="dot-${f.userId}"></span>
                <span class="friend-name">${escHtml(f.username)}</span>
                <div class="friend-actions">
                    <button class="btn-msg-friend" data-uid="${f.userId}" data-name="${escHtml(f.username)}">Message</button>
                    <button class="btn-remove-friend" data-uid="${f.userId}">Remove</button>
                </div>
            </div>
        `).join("");
        listEl.querySelectorAll(".btn-msg-friend").forEach(b =>
            b.addEventListener("click", () => Chat.openWith(b.dataset.uid, b.dataset.name)));
        listEl.querySelectorAll(".btn-remove-friend").forEach(b =>
            b.addEventListener("click", () => removeFriend(b.dataset.uid)));
    } else {
        listEl.innerHTML = `<span class="friends-empty">No friends yet.</span>`;
    }
}

// ── Inline editing ────────────────────────────────────────────────────────────

function startEdit(field) {
    document.getElementById(`disp-${field}`).classList.add("hidden");
    const input = document.getElementById(`edit-${field}`);
    input.classList.remove("hidden");
    input.focus();
    if (field !== "password") input.select();
}

function endEdit(field) {
    const input = document.getElementById(`edit-${field}`);
    const disp  = document.getElementById(`disp-${field}`);
    input.classList.add("hidden");
    disp.classList.remove("hidden");
    if (field === "username") disp.textContent = input.value.trim() || _user.username;
    if (field === "email")    disp.textContent = input.value.trim() || _user.email;
    if (field === "password") disp.textContent = "●●●●●●●●";
    markDirty();
}

function fieldKey(e, field) {
    if (e.key === "Enter") { e.preventDefault(); endEdit(field); }
    if (e.key === "Escape") {
        const input = document.getElementById(`edit-${field}`);
        if (field === "username") input.value = _user.username;
        if (field === "email")    input.value = _user.email;
        if (field === "password") input.value = "";
        endEdit(field);
    }
}

function markDirty() {
    const username = document.getElementById("edit-username").value.trim();
    const email    = document.getElementById("edit-email").value.trim();
    const password = document.getElementById("edit-password").value;
    const dirty = username !== _user.username || email !== _user.email || password.length > 0;
    document.getElementById("save-row").classList.toggle("hidden", !dirty);
}

async function saveSettings() {
    const username        = document.getElementById("edit-username").value.trim();
    const email           = document.getElementById("edit-email").value.trim();
    const newPassword     = document.getElementById("edit-password").value;
    const currentPassword = document.getElementById("set-currentpassword").value;

    _setMsg("", "");
    document.getElementById("btn-save").disabled = true;
    try {
        const res = await fetch("/api/auth/me", {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${_token}` },
            body: JSON.stringify({ username, email, newPassword: newPassword || undefined, currentPassword }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to save");

        _user.username = data.user.username;
        _user.email    = data.user.email;
        localStorage.setItem("user", JSON.stringify(_user));

        document.getElementById("nav-username").textContent  = _user.username;
        document.getElementById("disp-username").textContent = _user.username;
        document.getElementById("disp-email").textContent    = _user.email;
        document.getElementById("disp-password").textContent = "●●●●●●●●";
        document.getElementById("edit-password").value       = "";
        document.getElementById("set-currentpassword").value = "";
        document.getElementById("avatar").textContent        = _user.username.charAt(0).toUpperCase();
        document.getElementById("save-row").classList.add("hidden");
        _setMsg("Changes saved.", "success");
    } catch (err) {
        _setMsg(err.message, "error");
    } finally {
        document.getElementById("btn-save").disabled = false;
    }
}

function _setMsg(msg, type) {
    const el = document.getElementById("settings-msg");
    el.textContent = msg;
    el.className = "settings-msg" + (type ? ` settings-msg--${type}` : "");
}

// ── Lobby navigation ──────────────────────────────────────────────────────────

async function getOrCreateCharacter() {
    const res = await fetch("/api/characters", { headers: { Authorization: `Bearer ${_token}` } });
    if (res.status === 401) { logout(); return null; }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to get character");
    return data._id;
}

async function goToLobby() {
    document.getElementById("btn-go-lobby").disabled = true;
    _setProfileError("");
    try {
        const charId = await getOrCreateCharacter();
        if (!charId) return;
        localStorage.setItem("characterId", charId);
        send({ type: "switch_to_lobby" });
        navigate("lobby");
    } catch (err) {
        _setProfileError(err.message);
        document.getElementById("btn-go-lobby").disabled = false;
    }
}

function _setProfileError(msg) {
    document.getElementById("profile-error").textContent = msg;
}

// ── WebSocket profile ────────────────────────────────────────────────────────

async function _connectProfile(charId) {
    try {
        let cid = charId || localStorage.getItem("characterId");
        if (!cid) {
            cid = await getOrCreateCharacter();
            if (cid) localStorage.setItem("characterId", cid);
        }
        if (!cid) return;
        await connect(_token, cid, "profile");
        Chat.init(_user._id);
        addMessageListener(_handleMessage);
    } catch (err) {
        console.error("Profile connect failed:", err);
    }
}

function _handleMessage(msg) {
    switch (msg.type) {
        case "profile_init":
            _stats = { ...msg.character };
            _renderStats();
            _renderFriendsList(msg.friends, msg.pendingRequests);
            break;
        case "stats_update":
            for (const [key, val] of Object.entries(msg.delta)) {
                _stats[key] = (_stats[key] || 0) + val;
            }
            _renderStats();
            break;
        case "friend_list_update":
            _renderFriendsList(msg.friends, msg.pendingRequests);
            break;
        case "friend_status_change":
            _applyFriendStatusDot(msg.userId, msg.online);
            break;
        case "chat_history":
        case "chat_message":
            Chat.handle(msg);
            break;
        case "lobby_invite":
            _pendingInvite = { fromCharId: msg.fromCharId, fromName: msg.fromName };
            _showInviteToast(msg.fromName);
            break;
        case "lobby_invite_declined":
            _setFriendsMsg(`${escHtml(msg.byName)} declined your invite.`, "error");
            break;
        case "lobby_state":
            navigate("lobby");
            break;
        case "kicked":
            close();
            break;
    }
}

function _applyFriendStatusDot(userId, online) {
    const dot = document.getElementById(`dot-${userId}`);
    if (dot) dot.className = `friend-online-dot ${online ? "online" : "offline"}`;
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

// ── Friends ───────────────────────────────────────────────────────────────────

async function sendFriendRequest() {
    const input    = document.getElementById("profile-friends-input");
    const username = input.value.trim();
    if (!username) return;
    _setFriendsMsg("", "");
    try {
        const res  = await fetch("/api/friends/request", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${_token}` },
            body: JSON.stringify({ username }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to send request");
        input.value = "";
        _setFriendsMsg(data.message, "success");
    } catch (err) {
        _setFriendsMsg(err.message, "error");
    }
}

async function acceptRequest(id) {
    try {
        const res = await fetch(`/api/friends/accept/${id}`, {
            method: "POST", headers: { Authorization: `Bearer ${_token}` }
        });
        if (!res.ok) throw new Error((await res.json()).error);
        // WS push (friend_list_update) handles the UI refresh
    } catch (err) { _setFriendsMsg(err.message, "error"); }
}

async function declineRequest(id) {
    try {
        const res = await fetch(`/api/friends/decline/${id}`, {
            method: "POST", headers: { Authorization: `Bearer ${_token}` }
        });
        if (!res.ok) throw new Error((await res.json()).error);
        // WS push (friend_list_update) handles the UI refresh
    } catch (err) { _setFriendsMsg(err.message, "error"); }
}

async function removeFriend(userId) {
    try {
        const res = await fetch(`/api/friends/${userId}`, {
            method: "DELETE", headers: { Authorization: `Bearer ${_token}` }
        });
        if (!res.ok) throw new Error((await res.json()).error);
        // WS push (friend_list_update) handles the UI refresh
    } catch (err) { _setFriendsMsg(err.message, "error"); }
}

function _setFriendsMsg(msg, type) {
    const el = document.getElementById("profile-friends-msg");
    el.textContent = msg;
    el.className = "friends-msg" + (type ? ` friends-msg--${type}` : "");
}

// ── Misc ──────────────────────────────────────────────────────────────────────

function logout() {
    close();
    localStorage.clear();
    document.getElementById("chat-widget").classList.add("hidden");
    navigate("login");
}

function escHtml(str) {
    return String(str)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

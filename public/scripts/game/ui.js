import { players, selfId } from './state.js';
import { escHtml } from './utils.js';

export function renderSidebar() {
    const list = document.getElementById("players-list");
    list.innerHTML = "";
    for (const p of Object.values(players)) {
        const el = document.createElement("div");
        el.className = "player-entry";
        const badge = p.isInfected
            ? `<span class="infected-badge">infected</span>`
            : "";
        el.innerHTML = `
            <div class="player-dot" style="background:${p.color}"></div>
            <div class="player-entry-name ${p.isSelf ? "self" : ""}">
                ${escHtml(p.name)}${p.isSelf ? " (you)" : ""}
            </div>
            ${badge}
        `;
        list.appendChild(el);
    }
}

export function updateSelfPanel(p) {
    if (!p) return;
    const el = document.getElementById("game-nav-charname");
    if (el) el.textContent = p.name;
    const sn = document.getElementById("stat-name");
    if (sn) sn.textContent = p.name;
}

export function setStatus(cls, label) {
    const el = document.getElementById("game-status-pill");
    if (!el) return;
    el.className = cls;
    el.textContent = label;
}

export function addLog(msg, type = "sys") {
    const wrap = document.getElementById("log-wrap");
    const el = document.createElement("div");
    el.className = `log-entry ${type}`;
    el.textContent = msg;
    wrap.appendChild(el);
    wrap.scrollTop = wrap.scrollHeight;
    while (wrap.children.length > 50) wrap.removeChild(wrap.firstChild);
}

// Shows the role-reveal overlay and sets the persistent role badge
export function setRole(isInfected, infectedId, allPlayers) {
    const badge = document.getElementById("role-badge");
    const reveal = document.getElementById("role-reveal");
    const revealTitle = document.getElementById("reveal-title");
    const revealSub = document.getElementById("reveal-sub");

    if (isInfected) {
        badge.textContent = "INFECTED";
        badge.className = "role-badge infected";
        revealTitle.textContent = "YOU ARE INFECTED!";
        revealTitle.style.color = "#ff4444";
        revealSub.textContent = "Tag everyone to win. You move faster.";
    } else {
        badge.textContent = "SURVIVOR";
        badge.className = "role-badge survivor";
        const infectedPlayer = allPlayers?.find(p => p.id === infectedId);
        const infectedName = infectedPlayer?.name || "Someone";
        revealTitle.textContent = "YOU ARE A SURVIVOR!";
        revealTitle.style.color = "#7ee8a2";
        revealSub.textContent = `${infectedName} is infected — run and hide!`;
    }

    badge.style.display = "block";
    reveal.classList.add("show");
    setTimeout(() => reveal.classList.remove("show"), 3500);
}

// Shows the game-over screen. msg is the raw game_ended socket message.
export function showGameOver(msg) {
    const overlay = document.getElementById("game-over-overlay");
    const msgEl   = document.getElementById("game-over-msg");
    const sub     = document.getElementById("game-over-sub");

    if (msg.reason === 'time_up') {
        const names = msg.survivors?.map(s => s.name).join(", ") || "The survivors";
        msgEl.textContent = "Survivors reached the evacuation helicopter!";
        sub.textContent   = `${names} made it out alive!`;
    } else if (msg.reason === 'infected_left') {
        msgEl.textContent = "The infected player fled!";
        sub.textContent   = "Survivors win!";
    } else if (msg.winnerName) {
        msgEl.textContent = `${msg.winnerName} survived!`;
        sub.textContent   = "Last survivor wins the round.";
    } else {
        msgEl.textContent = "Everyone was infected!";
        sub.textContent   = "The infected team wins.";
    }

    stopCountdown();
    overlay.classList.add("show");
}

let _countdownInterval = null;

export function startCountdown(endsAt) {
    stopCountdown();
    const el = document.getElementById("game-timer");
    if (!el) return;
    el.style.display = 'block';
    el.classList.remove("urgent");

    function tick() {
        const remaining = Math.max(0, endsAt - Date.now());
        const totalSec  = Math.ceil(remaining / 1000);
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        el.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
        if (totalSec <= 60) el.classList.add("urgent");
        if (remaining === 0) stopCountdown();
    }

    tick();
    _countdownInterval = setInterval(tick, 500);
}

export function stopCountdown() {
    if (_countdownInterval !== null) {
        clearInterval(_countdownInterval);
        _countdownInterval = null;
    }
    const el = document.getElementById("game-timer");
    if (el) el.style.display = 'none';
}

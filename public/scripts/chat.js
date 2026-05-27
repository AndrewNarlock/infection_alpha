import { send } from './ws.js';

export const Chat = (() => {
    let _selfUserId = null;
    let _messages = [];
    let _activeUserId = null;
    let _isOpen = false;
    let _unreadCount = 0;

    function init(selfUserId) {
        _selfUserId = selfUserId;
        const input = document.getElementById("chat-input");
        if (input) {
            input.addEventListener("keydown", (e) => {
                if (e.key === "Enter") { e.preventDefault(); submit(); }
            });
        }
        document.getElementById("btn-chat-send")?.addEventListener("click", submit);
        document.getElementById("chat-toggle-btn")?.addEventListener("click", toggle);
        document.getElementById("chat-close-btn")?.addEventListener("click", toggle);
        document.getElementById("chat-back-btn")?.addEventListener("click", showList);
    }

    function handle(msg) {
        if (msg.type === "chat_history") {
            _messages = msg.messages;
            _renderList();
            _updateBadge();
        } else if (msg.type === "chat_message") {
            _messages.push(msg.message);
            _renderList();
            if (_activeUserId) {
                const m = msg.message;
                if (m.senderId === _activeUserId || m.recipientId === _activeUserId) {
                    _renderThread(_activeUserId);
                }
            }
            const isFromOther = msg.message.senderId !== _selfUserId;
            const isNotViewing = !_isOpen || _activeUserId !== msg.message.senderId;
            if (isFromOther && isNotViewing) {
                _unreadCount++;
                _updateBadge();
            }
        }
    }

    function toggle() {
        _isOpen = !_isOpen;
        document.getElementById("chat-widget-panel").classList.toggle("hidden", !_isOpen);
        if (_isOpen) {
            _unreadCount = 0;
            _updateBadge();
            _renderList();
        }
    }

    function showList() {
        _activeUserId = null;
        document.getElementById("chat-thread").classList.add("hidden");
        document.getElementById("chat-conv-list").classList.remove("hidden");
        document.getElementById("chat-input-row").classList.add("hidden");
        document.getElementById("chat-back-btn").classList.add("hidden");
        document.getElementById("chat-header-title").textContent = "Messages";
        _renderList();
    }

    function openWith(userId, username) {
        _activeUserId = userId;
        if (!_isOpen) {
            _isOpen = true;
            document.getElementById("chat-widget-panel").classList.remove("hidden");
        }
        document.getElementById("chat-conv-list").classList.add("hidden");
        document.getElementById("chat-thread").classList.remove("hidden");
        document.getElementById("chat-input-row").classList.remove("hidden");
        document.getElementById("chat-back-btn").classList.remove("hidden");
        document.getElementById("chat-header-title").textContent = username;
        _renderThread(userId);
        document.getElementById("chat-input").focus();
    }

    function submit() {
        if (!_activeUserId) return;
        const input = document.getElementById("chat-input");
        const content = input.value.trim();
        if (!content) return;
        send({ type: "chat_send", recipientUserId: _activeUserId, content });
        input.value = "";
    }

    function _getConversations() {
        const map = {};
        for (const m of _messages) {
            const otherId   = m.senderId === _selfUserId ? m.recipientId   : m.senderId;
            const otherName = m.senderId === _selfUserId ? m.recipientName : m.senderName;
            if (!map[otherId]) map[otherId] = { userId: otherId, username: otherName || otherId, messages: [] };
            map[otherId].messages.push(m);
        }
        return Object.values(map).sort((a, b) => {
            const aTime = new Date(a.messages[a.messages.length - 1]?.createdAt || 0);
            const bTime = new Date(b.messages[b.messages.length - 1]?.createdAt || 0);
            return bTime - aTime;
        });
    }

    function _renderList() {
        const el = document.getElementById("chat-conv-list");
        if (!el || _activeUserId) return;
        const convs = _getConversations();
        if (convs.length === 0) {
            el.innerHTML = `<div class="chat-empty">No messages yet.</div>`;
            return;
        }
        el.innerHTML = convs.map(c => {
            const last = c.messages[c.messages.length - 1];
            const preview = last ? _esc(last.content).slice(0, 38) + (last.content.length > 38 ? "…" : "") : "";
            return `
                <div class="chat-conv-item" data-userid="${_esc(c.userId)}" data-username="${_esc(c.username)}">
                    <div class="chat-conv-name">${_esc(c.username)}</div>
                    <div class="chat-conv-preview">${preview}</div>
                </div>`;
        }).join("");
        el.querySelectorAll(".chat-conv-item").forEach(item => {
            item.addEventListener("click", () => openWith(item.dataset.userid, item.dataset.username));
        });
    }

    function _renderThread(userId) {
        const el = document.getElementById("chat-thread-messages");
        if (!el) return;
        const msgs = _messages.filter(m => m.senderId === userId || m.recipientId === userId);
        if (msgs.length === 0) {
            el.innerHTML = `<div class="chat-empty">Say hello!</div>`;
        } else {
            el.innerHTML = msgs.map(m => {
                const isSelf = m.senderId === _selfUserId;
                const time = new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                return `
                    <div class="chat-msg ${isSelf ? "self" : "other"}">
                        <div class="chat-msg-bubble">${_esc(m.content)}</div>
                        <div class="chat-msg-time">${time}</div>
                    </div>`;
            }).join("");
        }
        el.scrollTop = el.scrollHeight;
    }

    function _updateBadge() {
        const badge = document.getElementById("chat-unread-badge");
        if (!badge) return;
        if (_unreadCount > 0) {
            badge.textContent = _unreadCount > 99 ? "99+" : _unreadCount;
            badge.classList.remove("hidden");
        } else {
            badge.classList.add("hidden");
        }
    }

    function _esc(str) {
        return String(str)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;")
            .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    }

    return { init, handle, toggle, showList, openWith };
})();

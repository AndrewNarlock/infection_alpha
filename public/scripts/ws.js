// Shared WebSocket — one persistent connection for the whole SPA.
// Views add/remove listeners; the connection itself is managed here.

let _ws = null;
const _msgListeners = new Set();
const _closeListeners = new Set();

export function connect(token, characterId, mode) {
    _silentClose(); // close previous connection without firing close listeners
    return new Promise((resolve, reject) => {
        const protocol = location.protocol === "https:" ? "wss" : "ws";
        const params = new URLSearchParams({ token, characterId, mode });
        _ws = new WebSocket(`${protocol}://${location.host}?${params}`);
        _ws.onopen = () => resolve();
        _ws.onerror = (e) => reject(e);
        _ws.onmessage = ({ data }) => {
            try {
                const msg = JSON.parse(data);
                for (const fn of _msgListeners) fn(msg);
            } catch { /* ignore malformed frames */ }
        };
        _ws.onclose = () => {
            for (const fn of _closeListeners) fn();
        };
    });
}

function _silentClose() {
    if (!_ws) return;
    _ws.onclose = null; // suppress listener callbacks
    _ws.close();
    _ws = null;
}

export function close() {
    if (!_ws) return;
    _ws.close();
    _ws = null;
}

export function send(data) {
    if (_ws?.readyState === WebSocket.OPEN) _ws.send(JSON.stringify(data));
}

export function isOpen() { return _ws !== null && _ws.readyState === WebSocket.OPEN; }
export function addMessageListener(fn) { _msgListeners.add(fn); }
export function removeMessageListener(fn) { _msgListeners.delete(fn); }
export function addCloseListener(fn) { _closeListeners.add(fn); }
export function removeCloseListener(fn) { _closeListeners.delete(fn); }

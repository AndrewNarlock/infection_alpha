// Client-side view router for the SPA.
// Each view is a full-height div toggled via the "active" class.

const _views = {};       // name → DOM element
const _onEnter = {};     // name → function(params)
const _onLeave = {};     // name → function()
let _current = null;

export function registerView(name, { onEnter, onLeave } = {}) {
    const el = document.getElementById(`view-${name}`);
    if (el) _views[name] = el;
    if (onEnter) _onEnter[name] = onEnter;
    if (onLeave) _onLeave[name] = onLeave;
}

export function navigate(name, params = {}) {
    if (_current === name) return;

    // Leave current view
    if (_current) {
        _views[_current]?.classList.remove("active");
        _onLeave[_current]?.();
    }

    // Enter new view
    _current = name;
    _views[name]?.classList.add("active");
    _onEnter[name]?.(params);
}

export function getCurrent() { return _current; }

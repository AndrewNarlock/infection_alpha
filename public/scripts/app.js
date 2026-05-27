// SPA entry point — registers all views and routes to the correct initial view.

import { registerView, navigate } from './router.js';
import { initAuth }    from './views/auth.js';
import { initProfile, onEnter as profileEnter, onLeave as profileLeave } from './views/profile.js';
import { initLobby,   onEnter as lobbyEnter,   onLeave as lobbyLeave   } from './views/lobby.js';
import { initGame,    onEnter as gameEnter,     onLeave as gameLeave    } from './views/game.js';

// ── One-time setup for each view (attach event listeners, etc.) ───────────────
initAuth();
initProfile();
initLobby();
initGame();

// ── Register views with the router ────────────────────────────────────────────
registerView("login",   {});
registerView("profile", { onEnter: profileEnter, onLeave: profileLeave });
registerView("lobby",   { onEnter: lobbyEnter,   onLeave: lobbyLeave   });
registerView("game",    { onEnter: gameEnter,     onLeave: gameLeave    });

// ── Route to the correct initial view ────────────────────────────────────────
const token = localStorage.getItem("token");
const user  = JSON.parse(localStorage.getItem("user") || "null");

navigate(token && user ? "profile" : "login");

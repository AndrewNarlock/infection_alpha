import { navigate } from '../router.js';

export function initAuth() {
    const tabLogin    = document.getElementById("tab-login");
    const tabRegister = document.getElementById("tab-register");
    const loginForm   = document.getElementById("login-form");
    const regForm     = document.getElementById("register-form");

    tabLogin.addEventListener("click",    () => _switchTab("login"));
    tabRegister.addEventListener("click", () => _switchTab("register"));
    loginForm.addEventListener("submit",  handleLogin);
    regForm.addEventListener("submit",    handleRegister);
}

function _switchTab(tab) {
    const isLogin = tab === "login";
    document.getElementById("tab-login").classList.toggle("active", isLogin);
    document.getElementById("tab-register").classList.toggle("active", !isLogin);
    document.getElementById("login-form").classList.toggle("active", isLogin);
    document.getElementById("register-form").classList.toggle("active", !isLogin);
    _hideError();
}

function _showError(msg) {
    const el = document.getElementById("auth-error");
    el.textContent = msg;
    el.classList.add("show");
}

function _hideError() {
    document.getElementById("auth-error").classList.remove("show");
}

async function handleLogin(e) {
    e.preventDefault();
    _hideError();
    const btn = document.getElementById("login-btn");
    btn.disabled = true;
    btn.textContent = "Logging in...";

    try {
        const res = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                email:    document.getElementById("login-email").value,
                password: document.getElementById("login-password").value,
            }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        localStorage.setItem("token", data.token);
        localStorage.setItem("user",  JSON.stringify(data.user));
        navigate("profile");
    } catch (err) {
        _showError(err.message);
        btn.disabled = false;
        btn.textContent = "Login";
    }
}

async function handleRegister(e) {
    e.preventDefault();
    _hideError();
    const btn = document.getElementById("reg-btn");
    btn.disabled = true;
    btn.textContent = "Creating account...";

    try {
        const res = await fetch("/api/auth/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                username: document.getElementById("reg-username").value,
                email:    document.getElementById("reg-email").value,
                password: document.getElementById("reg-password").value,
            }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);

        localStorage.setItem("token", data.token);
        localStorage.setItem("user",  JSON.stringify(data.user));
        navigate("profile");
    } catch (err) {
        _showError(err.message);
        btn.disabled = false;
        btn.textContent = "Create Account";
    }
}

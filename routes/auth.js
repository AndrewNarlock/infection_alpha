const router = require("express").Router();
const jwt = require("jsonwebtoken");
const Character = require("../models/Character");
const { requireAuth } = require("../middleware/auth");

const signToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "7d" });

// POST /api/auth/register
router.post("/register", async (req, res) => {
    try {
        const { username, email, password } = req.body;
        if (!username || !email || !password)
            return res.status(400).json({ error: "All fields required" });

        const character = await Character.create({ name: username.trim(), email, password });
        res.status(201).json({ token: signToken(character._id), user: character });
    } catch (err) {
        if (err.code === 11000) {
            const field = Object.keys(err.keyPattern)[0];
            const label = field === "name" ? "username" : field;
            return res.status(409).json({ error: `${label} already in use` });
        }
        res.status(500).json({ error: err.message });
    }
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password)
            return res.status(400).json({ error: "Email and password required" });

        const character = await Character.findOne({ email }).select("+password");
        if (!character || !(await character.comparePassword(password)))
            return res.status(401).json({ error: "Invalid credentials" });

        character.lastSeen = new Date();
        await character.save();

        res.json({ token: signToken(character._id), user: character });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/auth/me
router.get("/me", requireAuth, (req, res) => {
    res.json({ user: req.user });
});

// PATCH /api/auth/me
router.patch("/me", requireAuth, async (req, res) => {
    try {
        const { username, email, newPassword, currentPassword } = req.body;
        if (!currentPassword)
            return res.status(400).json({ error: "Current password is required" });

        const character = await Character.findById(req.user._id).select("+password");
        if (!(await character.comparePassword(currentPassword)))
            return res.status(401).json({ error: "Current password is incorrect" });

        if (username) character.name  = username.trim();
        if (email)    character.email = email.trim().toLowerCase();
        if (newPassword) {
            if (newPassword.length < 6)
                return res.status(400).json({ error: "Password must be at least 6 characters" });
            character.password = newPassword;
        }

        await character.save();
        res.json({ user: character });
    } catch (err) {
        if (err.code === 11000) {
            const field = Object.keys(err.keyPattern)[0];
            const label = field === "name" ? "username" : field;
            return res.status(409).json({ error: `${label} already in use` });
        }
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;

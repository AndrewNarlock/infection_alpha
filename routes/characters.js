const router = require("express").Router();
const { requireAuth } = require("../middleware/auth");

// GET /api/characters — return the authenticated user's character profile
router.get("/", requireAuth, (req, res) => {
    res.json(req.user);
});

// GET /api/characters/:id — verify ownership (used by WebSocket auth)
router.get("/:id", requireAuth, (req, res) => {
    if (!req.user._id.equals(req.params.id))
        return res.status(404).json({ error: "Character not found" });
    res.json(req.user);
});

module.exports = router;

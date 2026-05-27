const jwt = require("jsonwebtoken");
const Character = require("../models/Character");

const requireAuth = async (req, res, next) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer "))
        return res.status(401).json({ error: "No token provided" });

    const token = header.split(" ")[1];
    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = await Character.findById(decoded.id);
        if (!req.user) return res.status(401).json({ error: "User not found" });
        next();
    } catch {
        res.status(401).json({ error: "Invalid or expired token" });
    }
};

const decodeWsToken = (token) => {
    return jwt.verify(token, process.env.JWT_SECRET); // { id, iat, exp }
};

module.exports = { requireAuth, decodeWsToken };

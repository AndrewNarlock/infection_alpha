require("dotenv").config();
const express = require("express");
const http = require("http");
const mongoose = require("mongoose");
const authRoutes = require("./routes/auth");
const characterRoutes = require("./routes/characters");
const friendRoutes = require("./routes/friends");
const { initWebSocket } = require("./websocket");

const app = express();
const server = http.createServer(app);

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.static("public"));

// ── Routes ────────────────────────────────────────────────────────────────────
app.use("/api/auth", authRoutes);
app.use("/api/characters", characterRoutes);
app.use("/api/friends", friendRoutes);

// ── WebSocket ─────────────────────────────────────────────────────────────────
initWebSocket(server);

// ── Database + Start ──────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;

mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("✅ MongoDB connected");
    server.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("❌ MongoDB connection failed:", err.message);
    process.exit(1);
  });

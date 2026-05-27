const mongoose = require("mongoose");

const gameRecordSchema = new mongoose.Schema({
    gameId:    { type: String, required: true, unique: true },
    startedAt: { type: Date, required: true },
    endedAt:   { type: Date, required: true },
    players:   [{ charId: String, name: String, wasInfected: Boolean }],
    chatLog:   [{ charId: String, name: String, content: String, timestamp: Date }],
});

module.exports = mongoose.model("GameRecord", gameRecordSchema);

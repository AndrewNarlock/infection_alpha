const mongoose = require("mongoose");

const messageSubSchema = new mongoose.Schema({
    sender:    { type: mongoose.Schema.Types.ObjectId, ref: "Character", required: true },
    content:   { type: String, required: true, maxlength: 500 },
    createdAt: { type: Date, default: Date.now },
});

const conversationSchema = new mongoose.Schema({
    participants: [{ type: mongoose.Schema.Types.ObjectId, ref: "Character", required: true }],
    messages:     [messageSubSchema],
}, { timestamps: true });

conversationSchema.index({ participants: 1 });

module.exports = mongoose.model("Conversation", conversationSchema);

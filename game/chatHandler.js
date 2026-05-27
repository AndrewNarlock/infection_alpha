const mongoose = require("mongoose");
const Conversation = require("../models/Conversation");
const { appState, sendTo } = require("../appState");

async function handleChatSend(msg, senderId, senderCharId, senderName, ws) {
    const { recipientUserId, content } = msg;
    if (!content?.trim() || !recipientUserId) return;

    const session = appState.users.get(senderCharId);
    const friend = session?.friends.find(f => f.userId === recipientUserId);
    if (!friend) return sendTo(ws, { type: "error", message: "Not friends with this user" });

    const text = content.trim().slice(0, 500);
    const recipientId = new mongoose.Types.ObjectId(recipientUserId);

    let conv = await Conversation.findOne({
        $and: [
            { participants: { $all: [senderId, recipientId] } },
            { participants: { $size: 2 } },
        ],
    });
    if (!conv) {
        conv = new Conversation({ participants: [senderId, recipientId], messages: [] });
    }

    conv.messages.push({ sender: senderId, content: text });
    await conv.save();
    const saved = conv.messages[conv.messages.length - 1];

    const packet = {
        type: "chat_message",
        message: {
            _id:           saved._id.toString(),
            senderId:      senderId.toString(),
            senderName,
            recipientId:   recipientUserId,
            recipientName: friend.username,
            content:       saved.content,
            createdAt:     saved.createdAt,
        },
    };

    sendTo(ws, packet);

    const recipientSession = appState.users.get(recipientUserId);
    if (recipientSession) sendTo(recipientSession.ws, packet);
}

module.exports = { handleChatSend };

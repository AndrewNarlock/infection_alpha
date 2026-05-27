const router = require("express").Router();
const { requireAuth } = require("../middleware/auth");
const Character = require("../models/Character");
const { appState, pushFriendUpdate } = require("../appState");

// GET /api/friends
router.get("/", requireAuth, (req, res) => {
    const friends = req.user.friends
        .filter(f => f.status === "accepted")
        .map(f => ({ _id: f.charId, username: f.username }));
    res.json(friends);
});

// GET /api/friends/requests
router.get("/requests", requireAuth, (req, res) => {
    const requests = req.user.friends
        .filter(f => f.status === "pending" && f.direction === "incoming")
        .map(f => ({ _id: f.charId, from: { _id: f.charId, username: f.username } }));
    res.json(requests);
});

// POST /api/friends/request — send by username
router.post("/request", requireAuth, async (req, res) => {
    try {
        const { username } = req.body;
        if (!username) return res.status(400).json({ error: "Username required" });

        const target = await Character.findOne({ name: username.trim() });
        if (!target) return res.status(404).json({ error: "User not found" });
        if (target._id.equals(req.user._id))
            return res.status(400).json({ error: "You can't add yourself" });

        const targetId = target._id.toString();
        const existing = req.user.friends.find(f => f.charId.toString() === targetId);
        if (existing) {
            const msg = existing.status === "accepted" ? "Already friends" : "Request already sent";
            return res.status(409).json({ error: msg });
        }

        await Character.findByIdAndUpdate(req.user._id, {
            $push: { friends: { charId: target._id, username: target.name, status: "pending", direction: "outgoing" } },
        });
        await Character.findByIdAndUpdate(target._id, {
            $push: { friends: { charId: req.user._id, username: req.user.name, status: "pending", direction: "incoming" } },
        });

        const s = appState.users.get(targetId);
        if (s) {
            s.pendingRequests.push({
                _id: req.user._id.toString(),
                from: { _id: req.user._id.toString(), username: req.user.name },
            });
            pushFriendUpdate(targetId);
        }

        res.status(201).json({ message: `Friend request sent to ${target.name}` });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/friends/accept/:requesterId
router.post("/accept/:requesterId", requireAuth, async (req, res) => {
    try {
        const requesterId = req.params.requesterId;
        const myId = req.user._id.toString();

        const myEntry = req.user.friends.find(
            f => f.charId.toString() === requesterId && f.status === "pending" && f.direction === "incoming"
        );
        if (!myEntry) return res.status(404).json({ error: "Request not found" });

        await Character.findOneAndUpdate(
            { _id: req.user._id, "friends.charId": myEntry.charId },
            { $set: { "friends.$.status": "accepted" } }
        );
        await Character.findOneAndUpdate(
            { _id: requesterId, "friends.charId": req.user._id },
            { $set: { "friends.$.status": "accepted" } }
        );

        const requesterSession = appState.users.get(requesterId);
        if (requesterSession) {
            requesterSession.friends.push({ userId: myId, username: req.user.name, online: appState.users.has(myId) });
            pushFriendUpdate(requesterId);
        }

        const recipientSession = appState.users.get(myId);
        if (recipientSession) {
            recipientSession.pendingRequests = recipientSession.pendingRequests.filter(r => r._id !== requesterId);
            recipientSession.friends.push({ userId: requesterId, username: myEntry.username, online: appState.users.has(requesterId) });
            pushFriendUpdate(myId);
        }

        res.json({ message: "Friend request accepted" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/friends/decline/:requesterId
router.post("/decline/:requesterId", requireAuth, async (req, res) => {
    try {
        const requesterId = req.params.requesterId;
        const myId = req.user._id.toString();

        const myEntry = req.user.friends.find(
            f => f.charId.toString() === requesterId && f.status === "pending" && f.direction === "incoming"
        );
        if (!myEntry) return res.status(404).json({ error: "Request not found" });

        await Character.findByIdAndUpdate(req.user._id, { $pull: { friends: { charId: myEntry.charId } } });
        await Character.findByIdAndUpdate(requesterId,   { $pull: { friends: { charId: req.user._id } } });

        const s = appState.users.get(myId);
        if (s) {
            s.pendingRequests = s.pendingRequests.filter(r => r._id !== requesterId);
            pushFriendUpdate(myId);
        }

        res.json({ message: "Friend request declined" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/friends/:charId
router.delete("/:charId", requireAuth, async (req, res) => {
    try {
        const otherId = req.params.charId;
        const myId    = req.user._id.toString();

        const myEntry = req.user.friends.find(
            f => f.charId.toString() === otherId && f.status === "accepted"
        );
        if (!myEntry) return res.status(404).json({ error: "Friend not found" });

        await Character.findByIdAndUpdate(req.user._id, { $pull: { friends: { charId: myEntry.charId } } });
        await Character.findByIdAndUpdate(otherId,       { $pull: { friends: { charId: req.user._id } } });

        const mySession = appState.users.get(myId);
        if (mySession) {
            mySession.friends = mySession.friends.filter(f => f.userId !== otherId);
            pushFriendUpdate(myId);
        }

        const otherSession = appState.users.get(otherId);
        if (otherSession) {
            otherSession.friends = otherSession.friends.filter(f => f.userId !== myId);
            pushFriendUpdate(otherId);
        }

        res.json({ message: "Friend removed" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;

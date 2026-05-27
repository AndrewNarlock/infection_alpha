const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const friendSubSchema = new mongoose.Schema({
    charId:    { type: mongoose.Schema.Types.ObjectId, ref: "Character", required: true },
    username:  { type: String, required: true },
    status:    { type: String, enum: ["pending", "accepted"], default: "pending" },
    direction: { type: String, enum: ["incoming", "outgoing"], required: true },
}, { _id: false });

const characterSchema = new mongoose.Schema({
    name: {
        type: String, required: true, unique: true,
        trim: true, minlength: 2, maxlength: 20,
    },
    email: {
        type: String, required: true, unique: true,
        lowercase: true, trim: true,
    },
    password: {
        type: String, required: true, minlength: 6, select: false,
    },
    role:     { type: String, enum: ["player", "admin"], default: "player" },
    lastSeen: { type: Date, default: Date.now },
    position: {
        x: { type: Number, default: 250 },
        y: { type: Number, default: 250 },
    },
    stats: {
        wins:         { type: Number, default: 0 },
        gamesPlayed:  { type: Number, default: 0 },
        infections:   { type: Number, default: 0 },
        timesInfected:{ type: Number, default: 0 },
    },
    friends: [friendSubSchema],
}, { timestamps: true });

characterSchema.pre("save", async function (next) {
    if (!this.isModified("password")) return next();
    this.password = await bcrypt.hash(this.password, 12);
    next();
});

characterSchema.methods.comparePassword = function (plaintext) {
    return bcrypt.compare(plaintext, this.password);
};

characterSchema.methods.toJSON = function () {
    const obj = this.toObject();
    delete obj.password;
    obj.username = obj.name;
    return obj;
};

module.exports = mongoose.model("Character", characterSchema);

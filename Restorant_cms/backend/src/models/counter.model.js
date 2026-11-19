import mongoose from "mongoose";

/**
 * Monotonic document-number counters (e.g. "sales" -> SL0015). `seq` = highest number ever issued.
 * It only moves forward, so a number that was used once (even if that document was deleted later)
 * is never handed out again.
 */
const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  { versionKey: false, timestamps: true }
);

export const Counter = mongoose.model("Counter", counterSchema);

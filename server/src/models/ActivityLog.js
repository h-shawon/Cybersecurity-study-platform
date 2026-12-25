import mongoose from 'mongoose';

// One document per user per calendar day (UTC). Powers streaks + the activity heatmap.
const activityLogSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    date: { type: String, required: true }, // YYYY-MM-DD (UTC)
    sections: { type: Number, default: 0 },
  },
  { timestamps: true }
);

activityLogSchema.index({ user: 1, date: 1 }, { unique: true });

export default mongoose.model('ActivityLog', activityLogSchema);

import mongoose from 'mongoose';

const progressSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Progress is keyed by the module's IDENTITY (baseSlug), so it is shared across
    // every learning path that contains the same module. `module`/`path` below are a
    // representative instance (the one first touched), kept only for display/linking.
    baseSlug: { type: String, required: true, index: true },
    // null = shared across all paths; a path id = path-local copy created by a path reset.
    scope: { type: mongoose.Schema.Types.ObjectId, ref: 'LearningPath', default: null },
    module: { type: mongoose.Schema.Types.ObjectId, ref: 'Module', index: true },
    path: { type: mongoose.Schema.Types.ObjectId, ref: 'LearningPath', index: true },

    sectionsCompleted: { type: [String], default: [] }, // section anchors
    read: { type: Boolean, default: false }, // every section checked
    completed: { type: Boolean, default: false }, // every section finished

    lastSectionAnchor: { type: String, default: '' },
    scrollPct: { type: Number, default: 0 },

    bookmarked: { type: Boolean, default: false },
    note: { type: String, default: '' },

    startedAt: { type: Date, default: Date.now },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

progressSchema.index({ user: 1, baseSlug: 1, scope: 1 }, { unique: true });

export default mongoose.model('Progress', progressSchema);

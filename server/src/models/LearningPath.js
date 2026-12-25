import mongoose from 'mongoose';

const learningPathSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    title: { type: String, required: true },
    kind: { type: String, default: 'path' }, // path | category
    description: { type: String, default: '' },
    order: { type: Number, default: 0 },
    moduleCount: { type: Number, default: 0 },
    totalWordCount: { en: { type: Number, default: 0 }, bn: { type: Number, default: 0 } },
    sourceDir: { type: String, default: '' }, // relative to MODULES_ROOT
  },
  { timestamps: true }
);

export default mongoose.model('LearningPath', learningPathSchema);

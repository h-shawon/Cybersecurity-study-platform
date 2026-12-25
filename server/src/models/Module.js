import mongoose from 'mongoose';

const sectionSchema = new mongoose.Schema(
  {
    idx: { type: Number, required: true },
    anchor: { type: String, required: true }, // stable slug used for progress + deep links
    title: { type: String, required: true },
    markdown: { type: String, required: true },
    wordCount: { type: Number, default: 0 },
  },
  { _id: false }
);

const moduleSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, unique: true, index: true }, // composite, per-path: <pathSlug>--<baseSlug>
    baseSlug: { type: String, required: true, index: true }, // the module's own slug; same module across paths shares it (progress key)
    title: { type: String, required: true },
    course: { type: String, default: '' }, // HTB academy course id from the <!-- htb-academy-module: N --> marker
    path: { type: mongoose.Schema.Types.ObjectId, ref: 'LearningPath', required: true, index: true },
    order: { type: Number, default: 0 },
    mediaPath: { type: String, default: '' }, // relative dir from MODULES_ROOT, for serving images
    wordCount: { type: Number, default: 0 },
    sectionCount: { type: Number, default: 0 },
    sections: { type: [sectionSchema], default: [] },
  },
  { timestamps: true }
);

// Full-text search across title + content.
moduleSchema.index({ title: 'text', 'sections.title': 'text', 'sections.markdown': 'text' });

export default mongoose.model('Module', moduleSchema);

import mongoose from 'mongoose';

// One value per lesson language. Never name a field `language`: MongoDB's text
// index reads it as its own setting.
const bilingual = (type, fallback) => ({
  en: { type, default: fallback },
  bn: { type, default: fallback },
});

const sectionSchema = new mongoose.Schema(
  {
    idx: { type: Number, required: true },
    anchor: { type: String, required: true }, // English slug: used for progress + deep links
    aliases: { type: [String], default: [] }, // the Bangla site's anchor, for imports + old links
    title: bilingual(String, ''),
    markdown: bilingual(String, ''),
    wordCount: bilingual(Number, 0),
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
    wordCount: bilingual(Number, 0),
    sectionCount: { type: Number, default: 0 },
    sections: { type: [sectionSchema], default: [] },
  },
  { timestamps: true }
);

// Full-text search across title + content.
moduleSchema.index({
  title: 'text',
  'sections.title.en': 'text',
  'sections.title.bn': 'text',
  'sections.markdown.en': 'text',
  'sections.markdown.bn': 'text',
});

export default mongoose.model('Module', moduleSchema);

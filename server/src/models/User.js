import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    // The username is what the user types to sign in and is also shown as
    // their display name. `usernameKey` is its case-folded form, kept unique
    // so "Alice" and "alice" can't both exist.
    displayName: { type: String, required: true, trim: true, maxlength: 30 },
    usernameKey: { type: String, unique: true, sparse: true, index: true },
    preferences: {
      theme: { type: String, enum: ['dark', 'light'], default: 'dark' },
      readingWidth: { type: String, enum: ['narrow', 'normal', 'wide'], default: 'normal' },
      fontScale: { type: Number, default: 1, min: 0.8, max: 1.4 },
      contentLang: { type: String, enum: ['en', 'bn'], default: 'bn' }, // lesson language
    },
    dailyGoalSections: { type: Number, default: 5, min: 1, max: 100 },
  },
  { timestamps: true }
);

export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _.-]{1,28}[A-Za-z0-9]$/;

export function normalizeUsername(raw) {
  return String(raw || '').trim().replace(/\s+/g, ' ');
}

export function usernameKeyOf(raw) {
  return normalizeUsername(raw).toLowerCase();
}

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id,
    email: this.email,
    username: this.displayName,
    displayName: this.displayName,
    preferences: this.preferences,
    dailyGoalSections: this.dailyGoalSections,
    createdAt: this.createdAt,
  };
};

const User = mongoose.model('User', userSchema);

/**
 * One-time migration for accounts created before username sign-in:
 * give each one a unique usernameKey derived from its old display name and
 * drop the stored password hash and the old admin/user role (there are no
 * roles any more). Progress stays attached to the same user.
 */
export async function migrateUsers() {
  await User.collection.updateMany({ passwordHash: { $exists: true } }, { $unset: { passwordHash: '' } });
  await User.collection.updateMany({ role: { $exists: true } }, { $unset: { role: '' } });
  const legacy = await User.find({ $or: [{ usernameKey: { $exists: false } }, { usernameKey: null }] });
  for (const u of legacy) {
    let base = normalizeUsername(u.displayName).replace(/[^A-Za-z0-9 _.-]/g, '').slice(0, 26);
    if (base.length < 3) base = (u.email.split('@')[0].replace(/[^A-Za-z0-9_.-]/g, '') + 'user').slice(0, 26);
    let name = base;
    for (let n = 2; await User.exists({ usernameKey: name.toLowerCase(), _id: { $ne: u._id } }); n += 1) {
      name = `${base}${n}`;
    }
    u.displayName = name;
    u.usernameKey = name.toLowerCase();
    await u.save();
    console.log(`[migrate] ${u.email} -> username "${name}"`);
  }
}

export default User;

import User, { USERNAME_RE, normalizeUsername, usernameKeyOf } from '../models/User.js';
import {
  signAccessToken,
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  refreshCookieOptions,
} from '../utils/tokens.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RULE =
  'username must be 3-30 characters: letters, numbers, spaces, "_", "." or "-", starting and ending with a letter or number';

async function startSession(res, user, status = 200) {
  const accessToken = signAccessToken(user);
  const { token: refreshToken } = await issueRefreshToken(user);
  res.cookie('bilingual_refreshToken', refreshToken, refreshCookieOptions);
  return res.status(status).json({ user: user.toSafeJSON(), accessToken });
}

// Sign up with an email + username. The email identifies the account (all
// progress hangs off it); the username is used to sign in and is shown as
// the display name.
export async function signup(req, res) {
  const { email, username } = req.body || {};
  if (!email || !EMAIL_RE.test(String(email))) return res.status(400).json({ error: 'a valid email is required' });
  const name = normalizeUsername(username);
  if (!USERNAME_RE.test(name)) return res.status(400).json({ error: USERNAME_RULE });

  const emailKey = String(email).trim().toLowerCase();
  if (await User.exists({ email: emailKey })) {
    return res.status(409).json({ error: 'an account with that email already exists' });
  }
  if (await User.exists({ usernameKey: usernameKeyOf(name) })) {
    return res.status(409).json({ error: 'that username is taken' });
  }

  const user = new User({
    email: emailKey,
    displayName: name,
    usernameKey: usernameKeyOf(name),
  });
  try {
    await user.save();
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ error: 'that email or username is already registered' });
    throw err;
  }
  return startSession(res, user, 201);
}

// Sign in with the username only.
export async function login(req, res) {
  const { username } = req.body || {};
  const key = usernameKeyOf(username);
  if (!key) return res.status(400).json({ error: 'username is required' });

  const user = await User.findOne({ usernameKey: key });
  if (!user) return res.status(401).json({ error: 'no account with that username' });
  return startSession(res, user);
}

export async function refresh(req, res) {
  const token = req.cookies?.bilingual_refreshToken;
  if (!token) return res.status(401).json({ error: 'no refresh token' });
  try {
    const userId = await rotateRefreshToken(token);
    const user = await User.findById(userId);
    if (!user) return res.status(401).json({ error: 'user no longer exists' });
    const accessToken = signAccessToken(user);
    const { token: newRefresh } = await issueRefreshToken(user);
    res.cookie('bilingual_refreshToken', newRefresh, refreshCookieOptions);
    return res.json({ user: user.toSafeJSON(), accessToken });
  } catch {
    res.clearCookie('bilingual_refreshToken', { path: refreshCookieOptions.path });
    return res.status(401).json({ error: 'refresh token invalid or expired' });
  }
}

export async function logout(req, res) {
  const token = req.cookies?.bilingual_refreshToken;
  if (token) await revokeRefreshToken(token);
  res.clearCookie('bilingual_refreshToken', { path: refreshCookieOptions.path });
  return res.json({ ok: true });
}

export async function me(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: 'user not found' });
  return res.json({ user: user.toSafeJSON() });
}

export async function updatePreferences(req, res) {
  const user = await User.findById(req.user.id);
  if (!user) return res.status(404).json({ error: 'user not found' });
  const { theme, readingWidth, fontScale, dailyGoalSections, contentLang } = req.body || {};
  if (['en', 'bn'].includes(contentLang)) user.preferences.contentLang = contentLang;
  if (theme && ['dark', 'light'].includes(theme)) user.preferences.theme = theme;
  if (readingWidth && ['narrow', 'normal', 'wide'].includes(readingWidth)) {
    user.preferences.readingWidth = readingWidth;
  }
  if (typeof fontScale === 'number') {
    user.preferences.fontScale = Math.min(1.4, Math.max(0.8, fontScale));
  }
  if (typeof dailyGoalSections === 'number') {
    user.dailyGoalSections = Math.min(100, Math.max(1, Math.round(dailyGoalSections)));
  }
  await user.save();
  return res.json({ user: user.toSafeJSON() });
}

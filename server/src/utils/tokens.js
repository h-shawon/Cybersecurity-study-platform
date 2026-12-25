import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';
import RefreshToken from '../models/RefreshToken.js';

function ttlToMs(ttl) {
  const m = String(ttl).match(/^(\d+)([smhd])$/);
  if (!m) return 7 * 24 * 60 * 60 * 1000;
  const n = parseInt(m[1], 10);
  const unit = { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2]];
  return n * unit;
}

export function signAccessToken(user) {
  return jwt.sign(
    { sub: String(user._id), name: user.displayName },
    env.jwtAccessSecret,
    { expiresIn: env.accessTokenTtl }
  );
}

export async function issueRefreshToken(user) {
  const jti = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + ttlToMs(env.refreshTokenTtl));
  await RefreshToken.create({ user: user._id, jti, expiresAt });
  const token = jwt.sign({ sub: String(user._id), jti }, env.jwtRefreshSecret, {
    expiresIn: env.refreshTokenTtl,
  });
  return { token, expiresAt };
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwtAccessSecret);
}

export async function rotateRefreshToken(token) {
  const payload = jwt.verify(token, env.jwtRefreshSecret);
  const record = await RefreshToken.findOne({ jti: payload.jti });
  if (!record || record.revoked) {
    throw new Error('refresh token revoked or unknown');
  }
  record.revoked = true;
  await record.save();
  return payload.sub;
}

export async function revokeRefreshToken(token) {
  try {
    const payload = jwt.verify(token, env.jwtRefreshSecret);
    await RefreshToken.updateOne({ jti: payload.jti }, { revoked: true });
  } catch {
    /* ignore malformed token on logout */
  }
}

export const refreshCookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: env.nodeEnv === 'production' ? false : false, // local http; set true behind HTTPS
  path: '/api/auth',
  maxAge: ttlToMs(env.refreshTokenTtl),
};

import dotenv from 'dotenv';

dotenv.config();

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5070', 10),
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27019/cyberstudy_bilingual',

  jwtAccessSecret: process.env.JWT_ACCESS_SECRET || 'dev_access_secret_change_me',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_refresh_secret_change_me',
  accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '15m',
  refreshTokenTtl: process.env.REFRESH_TOKEN_TTL || '7d',

  modulesRoot: process.env.MODULES_ROOT || '/data/modules',
  // Extra courses (same folder layout as Modules).
  contentRoot: process.env.CONTENT_ROOT || '/data/content',
  // Learning paths as lists of category modules (written by tools/build_library.py).
  pathsFile: process.env.PATHS_FILE || '/data/paths.json',

  // Listen button (read aloud).
  ttsEnUrl: process.env.TTS_EN_URL || '',
  ttsCacheDir: process.env.TTS_CACHE_DIR || '/data/tts',
  ttsCacheMb: Number(process.env.TTS_CACHE_MB) || 5120,

  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:8100',
};

export default env;

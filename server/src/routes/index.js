import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth, asyncHandler } from '../middleware/auth.js';

import * as auth from '../controllers/authController.js';
import * as content from '../controllers/contentController.js';
import * as progress from '../controllers/progressController.js';
import * as tts from '../controllers/ttsController.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'too many attempts, try again later' },
});

// ---- Auth ----
router.post('/auth/signup', authLimiter, asyncHandler(auth.signup));
router.post('/auth/login', authLimiter, asyncHandler(auth.login));
router.post('/auth/refresh', asyncHandler(auth.refresh));
router.post('/auth/logout', asyncHandler(auth.logout));
router.get('/auth/me', requireAuth, asyncHandler(auth.me));
router.patch('/auth/preferences', requireAuth, asyncHandler(auth.updatePreferences));

// ---- Content ----
router.get('/paths', requireAuth, asyncHandler(content.listPaths));
router.get('/paths/:slug', requireAuth, asyncHandler(content.getPath));
router.get('/modules/:slug', requireAuth, asyncHandler(content.getModule));
router.get('/search', requireAuth, asyncHandler(content.search));

// ---- Progress ----
router.get('/me/dashboard', requireAuth, asyncHandler(progress.dashboard));
router.post('/modules/:slug/section', requireAuth, asyncHandler(progress.toggleSection));
router.post('/modules/:slug/position', requireAuth, asyncHandler(progress.setPosition));
router.post('/modules/:slug/bookmark', requireAuth, asyncHandler(progress.toggleBookmark));
router.put('/modules/:slug/note', requireAuth, asyncHandler(progress.saveNote));
router.post('/modules/:slug/reset', requireAuth, asyncHandler(progress.resetModule));
router.post('/paths/:slug/reset', requireAuth, asyncHandler(progress.resetPath));
router.get('/me/export', requireAuth, asyncHandler(progress.exportProgress));
router.post('/me/import', requireAuth, asyncHandler(progress.importProgress));

// ---- Read aloud ----
router.get('/tts/voices', requireAuth, tts.voices);
router.post('/tts', requireAuth, asyncHandler(tts.speech));

export default router;

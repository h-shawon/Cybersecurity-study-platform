export const API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:5070';

let accessToken = null;
let onAuthLost = null;

export function setAccessToken(token) {
  accessToken = token;
}
export function getAccessToken() {
  return accessToken;
}
export function setAuthLostHandler(fn) {
  onAuthLost = fn;
}

// Build a URL to a module image served from the read-only Modules mount.
export function mediaUrl(mediaPath, file) {
  const rel = `${mediaPath}/images/${file}`.replace(/\/+/g, '/');
  // Encode each part: encodeURI would leave "#" ("Introduction to C#") as is.
  return `${API_BASE}/media/${rel.split('/').map(encodeURIComponent).join('/')}`;
}

async function doFetch(path, options = {}, retry = true) {
  const headers = { ...(options.headers || {}) };
  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await fetch(`${API_BASE}/api${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && retry && path !== '/auth/refresh' && path !== '/auth/login') {
    // Try a silent refresh once, then replay the request.
    const refreshed = await tryRefresh();
    if (refreshed) return doFetch(path, options, false);
    if (onAuthLost) onAuthLost();
    throw new ApiError('session expired', 401);
  }

  const text = await res.text();
  const data = text ? safeJSON(text) : null;
  if (!res.ok) {
    throw new ApiError((data && data.error) || res.statusText, res.status, data);
  }
  return data;
}

function safeJSON(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// Requests that run at the same time share one refresh: the server replaces the
// refresh token each time, so a second call with the old one would sign out.
let refreshing = null;
function tryRefresh() {
  refreshing ||= refreshOnce().finally(() => { refreshing = null; });
  return refreshing;
}

async function refreshOnce() {
  try {
    const res = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!res.ok) return false;
    const data = await res.json();
    if (data.accessToken) {
      accessToken = data.accessToken;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

// Speech for the Listen button: the answer is an MP3, not text.
async function fetchAudio(body, signal, retry = true) {
  const headers = { 'Content-Type': 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const res = await fetch(`${API_BASE}/api/tts`, {
    method: 'POST', headers, body: JSON.stringify(body), signal, credentials: 'include',
  });
  if (res.status === 401 && retry) {
    if (await tryRefresh()) return fetchAudio(body, signal, false);
    if (onAuthLost) onAuthLost();
    throw new ApiError('session expired', 401);
  }
  if (!res.ok) {
    const data = safeJSON(await res.text());
    throw new ApiError((data && data.error) || res.statusText, res.status, data);
  }
  return res.blob();
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export const api = {
  get: (p) => doFetch(p, { method: 'GET' }),
  post: (p, body) => doFetch(p, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
  put: (p, body) => doFetch(p, { method: 'PUT', body: body ? JSON.stringify(body) : undefined }),
  patch: (p, body) => doFetch(p, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined }),
  refresh: tryRefresh,
  audio: (body, signal) => fetchAudio(body, signal),
};

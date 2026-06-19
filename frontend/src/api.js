// In production (Vercel), set VITE_API_BASE to your deployed backend URL
// (e.g. https://statgram-backend.up.railway.app). Falls back to localhost
// for local dev.
const BASE = (import.meta.env.VITE_API_BASE || 'http://localhost:3001').replace(/\/$/, '');

export function imgProxy(url) {
  if (!url) return '';
  if (url.startsWith(BASE) || url.startsWith('/api/')) return url;
  return `${BASE}/api/proxy-image?url=${encodeURIComponent(url)}`;
}

async function post(path, body) {
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!data) return { ok: false, error: 'network_error', message: 'Empty response.' };
    return data;
  } catch (e) {
    return { ok: false, error: 'network_error', message: e.message || 'Connection failed.' };
  }
}

export const ERROR_MESSAGES = {
  private_account: 'This account is private. Only public accounts can be analyzed.',
  not_found: 'No Instagram account found with this username, or it is not a Business/Creator account.',
  rate_limited: 'Instagram has rate-limited your IP. Wait a few minutes before trying again. (Identical lookups within 5 minutes are served from cache automatically.)',
  login_wall: 'Instagram is requiring login to view this content. Public scraping has limits.',
  network_error: 'Connection failed. Please check your internet connection.',
  bad_request: 'Please check your input and try again.',
  empty_posts: 'No posts found on this profile.',
  token_invalid: 'Your Instagram Graph API token is invalid or expired. Regenerate it via Graph API Explorer.',
  permissions: 'Your Instagram Graph API token is missing required permissions.',
};

export function discover({ usernames }) {
  return post('/api/discovery', { usernames });
}

export function insights(username, targetPosts = 30) {
  return post('/api/insights', { username, targetPosts });
}

export async function getAuthStatus() {
  try {
    const res = await fetch(`${BASE}/api/auth/status`);
    return await res.json();
  } catch {
    return { ok: false };
  }
}

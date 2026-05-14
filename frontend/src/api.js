const BASE = 'http://localhost:3001';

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
  not_found: 'No Instagram account found with this username.',
  rate_limited: 'Instagram is rate limiting requests. Please wait 60 seconds and try again.',
  login_wall: 'Instagram is requiring login to view this content. Public scraping has limits.',
  network_error: 'Connection failed. Please check your internet connection.',
  bad_request: 'Please check your input and try again.',
  empty_posts: 'No posts found on this profile.',
};

export function discover({ usernames, hashtag, minFollowers, maxFollowers }) {
  return post('/api/discovery', { usernames, hashtag, minFollowers, maxFollowers });
}

export function insights(username) {
  return post('/api/insights', { username });
}

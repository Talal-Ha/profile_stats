import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { withPage, closeBrowser, randomDelay } from './scrapers/browser.js';
import { fetchProfileViaJsonApi } from './scrapers/jsonApi.js';
import { computeAggregates } from './scrapers/postsScraper.js';
import { makeGraphClient } from './graph/client.js';

const graph = makeGraphClient({
  accessToken: process.env.IG_ACCESS_TOKEN,
  igUserId: process.env.IG_USER_ID,
  apiVersion: process.env.IG_API_VERSION || 'v18.0',
});
if (graph) {
  console.log('[graph] Graph API client enabled (IG_USER_ID set, token present)');
} else {
  console.log('[graph] No credentials; using JSON API scraping only');
}

const app = express();
app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json({ limit: '256kb' }));

function normalizeUsername(input) {
  let s = String(input || '').trim();
  if (!s) return '';
  s = s.replace(/^@/, '');
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      s = u.pathname.replace(/^\/+|\/+$/g, '').split('/')[0] || '';
    } catch {
      return '';
    }
  }
  return s.split('?')[0].split('/')[0];
}

app.get('/api/health', (_req, res) => res.json({ ok: true, graphEnabled: !!graph }));

app.get('/api/auth/status', async (_req, res) => {
  if (!graph) return res.json({ ok: true, enabled: false });
  const check = await graph.healthCheck().catch((e) => ({ ok: false, error: 'network_error', message: String(e.message || e) }));
  if (!check.ok) {
    return res.json({ ok: true, enabled: true, valid: false, error: check.error, message: check.message });
  }
  res.json({ ok: true, enabled: true, valid: true, igUsername: check.igUsername });
});

// Image proxy — Instagram CDN URLs are signed and often fail to load directly
// from another origin's <img> tag. Proxy them through the backend with the
// browser UA + referer that Instagram expects.
const CDN_HOST_OK = /^https?:\/\/[^/]*(cdninstagram\.com|fbcdn\.net)\//;
app.get('/api/proxy-image', async (req, res) => {
  const url = String(req.query.url || '');
  if (!CDN_HOST_OK.test(url)) {
    return res.status(400).send('invalid url');
  }
  try {
    const r = await fetch(url, {
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        referer: 'https://www.instagram.com/',
      },
    });
    if (!r.ok) return res.status(r.status).end();
    res.setHeader('content-type', r.headers.get('content-type') || 'image/jpeg');
    res.setHeader('cache-control', 'public, max-age=3600');
    const buf = Buffer.from(await r.arrayBuffer());
    res.end(buf);
  } catch (e) {
    res.status(502).send('proxy failed: ' + (e.message || ''));
  }
});

async function getInsightsViaJsonApi(username, targetPosts) {
  return withPage(async (page) => {
    const r = await fetchProfileViaJsonApi(page, username);
    if (!r.ok) return r;
    // Limit posts to the requested count (the API may return more than we want).
    const posts = r.posts.slice(0, targetPosts);
    return { ok: true, profile: r.profile, posts };
  });
}

app.post('/api/discovery', async (req, res) => {
  const { usernames = [] } = req.body || {};
  const cleanUsernames = (Array.isArray(usernames) ? usernames : [])
    .map(normalizeUsername)
    .filter(Boolean);

  if (!cleanUsernames.length) {
    return res.status(400).json({ ok: false, error: 'bad_request', message: 'Provide usernames[]' });
  }

  const results = [];
  for (let i = 0; i < cleanUsernames.length; i++) {
    const u = cleanUsernames[i];

    // Graph API first when set (faster, more stable when target is a Business account).
    if (graph) {
      const r = await graph.getProfileOnly(u).catch((e) => ({ ok: false, error: 'network_error', message: String(e.message || e) }));
      if (r.ok) {
        results.push({ ok: true, username: u, profile: r.profile, source: 'graph' });
        continue;
      }
      if (r.error === 'token_invalid' || r.error === 'rate_limited') {
        results.push({ ok: false, username: u, error: r.error, message: r.message, source: 'graph' });
        continue;
      }
    }

    if (i > 0) await randomDelay(1500, 2500);
    try {
      const r = await getInsightsViaJsonApi(u, 12);
      if (!r.ok) {
        results.push({ ok: false, username: u, error: r.error, message: r.message, source: 'json_api' });
      } else {
        results.push({ ok: true, username: u, profile: r.profile, source: 'json_api' });
      }
    } catch (e) {
      results.push({ ok: false, username: u, error: 'network_error', message: String(e.message || e), source: 'json_api' });
    }
  }

  res.json({ ok: true, results });
});

app.post('/api/insights', async (req, res) => {
  const raw = normalizeUsername(req.body?.username);
  const targetPosts = Number(req.body?.targetPosts) || 30;
  if (!raw) return res.status(400).json({ ok: false, error: 'bad_request', message: 'username required' });

  req.setTimeout(0);
  res.setTimeout(0);

  // Try Graph API first when configured (1 request, official, stable).
  if (graph) {
    const r = await graph.getProfileAndMedia(raw, targetPosts).catch((e) => ({ ok: false, error: 'network_error', message: String(e.message || e) }));
    if (r.ok) {
      const metrics = computeAggregates(r.posts, r.profile.followers);
      return res.json({ ok: true, profile: r.profile, posts: r.posts, metrics, source: 'graph' });
    }
    if (r.error === 'token_invalid' || r.error === 'rate_limited') {
      return res.json({ ok: false, error: r.error, message: r.message, source: 'graph' });
    }
    console.log(`[insights:${raw}] graph returned ${r.error}; falling back to JSON API`);
  }

  try {
    const r = await getInsightsViaJsonApi(raw, targetPosts);
    if (!r.ok) {
      return res.json({ ok: false, error: r.error, message: r.message, source: 'json_api' });
    }
    const metrics = computeAggregates(r.posts, r.profile.followers);
    res.json({ ok: true, profile: r.profile, posts: r.posts, metrics, source: 'json_api' });
  } catch (e) {
    res.status(500).json({ ok: false, error: 'network_error', message: String(e.message || e), source: 'json_api' });
  }
});

const PORT = process.env.PORT || 3001;
const server = app.listen(PORT, () => {
  console.log(`backend listening on http://localhost:${PORT}`);
});
server.requestTimeout = 0;
server.headersTimeout = 0;
server.timeout = 0;

async function shutdown() {
  console.log('\nshutting down...');
  await closeBrowser();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

export default app;

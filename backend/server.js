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
// In production (Railway) set CORS_ORIGIN to your Vercel URL,
// e.g. https://statgram.vercel.app. Comma-separated for multiple origins.
const corsOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({ origin: corsOrigins }));
app.use(express.json({ limit: '256kb' }));

// In-memory result cache. Repeating a lookup for the same username within
// the TTL serves the cached payload instead of burning a fresh Instagram
// API call — important because Instagram aggressively rate-limits our IP.
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const cache = new Map();
function cacheGet(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}
function cacheSet(key, value) {
  cache.set(key, { at: Date.now(), value });
  // Trim oldest entries if cache grows large.
  if (cache.size > 200) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0]?.[0];
    if (oldest) cache.delete(oldest);
  }
}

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
    const r = await fetchProfileViaJsonApi(page, username, { targetPosts });
    if (!r.ok) return r;
    return { ok: true, profile: r.profile, posts: r.posts };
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
  let madeApiCall = false;
  for (let i = 0; i < cleanUsernames.length; i++) {
    const u = cleanUsernames[i];

    // Serve from cache when fresh.
    const cached = cacheGet(`discovery:${u}`);
    if (cached) {
      results.push({ ...cached, cached: true });
      continue;
    }

    // Graph API first when set (faster, more stable when target is a Business account).
    if (graph) {
      const r = await graph.getProfileOnly(u).catch((e) => ({ ok: false, error: 'network_error', message: String(e.message || e) }));
      if (r.ok) {
        const entry = { ok: true, username: u, profile: r.profile, source: 'graph' };
        cacheSet(`discovery:${u}`, entry);
        results.push(entry);
        continue;
      }
      if (r.error === 'token_invalid' || r.error === 'rate_limited') {
        results.push({ ok: false, username: u, error: r.error, message: r.message, source: 'graph' });
        continue;
      }
    }

    if (madeApiCall) await randomDelay(1500, 2500);
    madeApiCall = true;
    try {
      const r = await getInsightsViaJsonApi(u, 1); // discovery only needs profile fields
      if (!r.ok) {
        results.push({ ok: false, username: u, error: r.error, message: r.message, source: 'json_api' });
      } else {
        const entry = { ok: true, username: u, profile: r.profile, source: 'json_api' };
        cacheSet(`discovery:${u}`, entry);
        results.push(entry);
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

  // Cache hit?
  const cached = cacheGet(`insights:${raw}:${targetPosts}`);
  if (cached) {
    return res.json({ ...cached, cached: true });
  }

  // Try Graph API first when configured (1 request, official, stable).
  if (graph) {
    const r = await graph.getProfileAndMedia(raw, targetPosts).catch((e) => ({ ok: false, error: 'network_error', message: String(e.message || e) }));
    if (r.ok) {
      const metrics = computeAggregates(r.posts, r.profile.followers);
      const payload = { ok: true, profile: r.profile, posts: r.posts, metrics, source: 'graph' };
      cacheSet(`insights:${raw}:${targetPosts}`, payload);
      return res.json(payload);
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
    const payload = { ok: true, profile: r.profile, posts: r.posts, metrics, source: 'json_api' };
    cacheSet(`insights:${raw}:${targetPosts}`, payload);
    res.json(payload);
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

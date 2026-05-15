import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { withPage, closeBrowser, randomDelay } from './scrapers/browser.js';
import { scrapeProfile } from './scrapers/profileScraper.js';
import { scrapePosts, enrichPostsWithDetails, computeAggregates } from './scrapers/postsScraper.js';
import { makeGraphClient } from './graph/client.js';

const graph = makeGraphClient({
  accessToken: process.env.IG_ACCESS_TOKEN,
  igUserId: process.env.IG_USER_ID,
  apiVersion: process.env.IG_API_VERSION || 'v18.0',
});
if (graph) {
  console.log('[graph] Graph API client enabled (IG_USER_ID set, token present)');
} else {
  console.log('[graph] No credentials; using scraping only');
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

    // Try Graph API first when enabled.
    if (graph) {
      const r = await graph.getProfileOnly(u).catch((e) => ({ ok: false, error: 'network_error', message: String(e.message || e) }));
      if (r.ok) {
        results.push({ ok: true, username: u, profile: r.profile, source: 'graph' });
        continue;
      }
      // Fall through to scrape on not_found / permissions / network errors.
      // For token_invalid we surface the error directly so the user knows.
      if (r.error === 'token_invalid' || r.error === 'rate_limited') {
        results.push({ ok: false, username: u, error: r.error, message: r.message, source: 'graph' });
        continue;
      }
    }

    if (i > 0) await randomDelay(2000, 3000);
    try {
      const r = await withPage((page) => scrapeProfile(page, u));
      if (!r.ok) {
        results.push({ ok: false, username: u, error: r.error, message: r.message, source: 'scrape' });
      } else {
        results.push({ ok: true, username: u, profile: r.profile, source: 'scrape' });
      }
    } catch (e) {
      results.push({ ok: false, username: u, error: 'network_error', message: String(e.message || e), source: 'scrape' });
    }
  }

  res.json({ ok: true, results });
});

app.post('/api/insights', async (req, res) => {
  const raw = normalizeUsername(req.body?.username);
  const targetPosts = Number(req.body?.targetPosts) || 50;
  if (!raw) return res.status(400).json({ ok: false, error: 'bad_request', message: 'username required' });

  // Disable Node's request/response timeouts because the scrape fallback can take minutes.
  req.setTimeout(0);
  res.setTimeout(0);

  // Try Graph API first (fast, one round-trip).
  if (graph) {
    const r = await graph.getProfileAndMedia(raw, targetPosts).catch((e) => ({ ok: false, error: 'network_error', message: String(e.message || e) }));
    if (r.ok) {
      const metrics = computeAggregates(r.posts, r.profile.followers);
      return res.json({ ok: true, profile: r.profile, posts: r.posts, metrics, source: 'graph' });
    }
    // For invalid token or rate limit, surface immediately rather than burning time scraping.
    if (r.error === 'token_invalid' || r.error === 'rate_limited') {
      return res.json({ ok: false, error: r.error, message: r.message, source: 'graph' });
    }
    // Otherwise fall through and try scraping.
    console.log(`[insights:${raw}] graph returned ${r.error}; falling back to scrape`);
  }

  try {
    const out = await withPage(async (page) => {
      const prof = await scrapeProfile(page, raw);
      if (!prof.ok) return { ...prof, source: 'scrape' };
      const posts = await scrapePosts(page, targetPosts);
      await enrichPostsWithDetails(page, posts, (done, total) => {
        if (done === 1 || done === total || done % 10 === 0) {
          console.log(`[insights:${raw}] enriched ${done}/${total} posts`);
        }
      });
      const metrics = computeAggregates(posts, prof.profile.followers);
      return { ok: true, profile: prof.profile, posts, metrics, source: 'scrape' };
    });
    res.json(out);
  } catch (e) {
    res.status(500).json({ ok: false, error: 'network_error', message: String(e.message || e), source: 'scrape' });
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

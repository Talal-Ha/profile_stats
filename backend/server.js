import express from 'express';
import cors from 'cors';
import { withPage, closeBrowser, randomDelay } from './scrapers/browser.js';
import { scrapeProfile } from './scrapers/profileScraper.js';
import { scrapePosts, enrichPostsWithDetails, computeAggregates } from './scrapers/postsScraper.js';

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

app.get('/api/health', (_req, res) => res.json({ ok: true }));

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
    if (i > 0) await randomDelay(2000, 3000);
    try {
      const r = await withPage((page) => scrapeProfile(page, u));
      if (!r.ok) {
        results.push({ ok: false, username: u, error: r.error, message: r.message });
      } else {
        results.push({ ok: true, username: u, profile: r.profile });
      }
    } catch (e) {
      results.push({ ok: false, username: u, error: 'network_error', message: String(e.message || e) });
    }
  }

  res.json({ ok: true, results });
});

app.post('/api/insights', async (req, res) => {
  const raw = normalizeUsername(req.body?.username);
  const targetPosts = Number(req.body?.targetPosts) || 50;
  if (!raw) return res.status(400).json({ ok: false, error: 'bad_request', message: 'username required' });

  // Per-post detail scraping can take several minutes; disable Node's default timeouts.
  req.setTimeout(0);
  res.setTimeout(0);

  try {
    const out = await withPage(async (page) => {
      const prof = await scrapeProfile(page, raw);
      if (!prof.ok) return prof;
      const posts = await scrapePosts(page, targetPosts);
      await enrichPostsWithDetails(page, posts, (done, total) => {
        if (done === 1 || done === total || done % 10 === 0) {
          console.log(`[insights:${raw}] enriched ${done}/${total} posts`);
        }
      });
      const metrics = computeAggregates(posts, prof.profile.followers);
      return { ok: true, profile: prof.profile, posts, metrics };
    });
    res.json(out);
  } catch (e) {
    res.status(500).json({ ok: false, error: 'network_error', message: String(e.message || e) });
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

# Instagram Intelligence Tool — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a two-tab React+Vite frontend and Node+Express+Playwright backend that scrapes publicly visible Instagram profile and post data and renders engagement metrics in a polished dark UI.

**Architecture:** Express on :3001 owns a singleton headless Chromium via Playwright; scraper modules are pure functions on top of a Playwright `Page`. Vite/React on :5173 calls Express; never Instagram directly. No persistence. Typed error envelopes surface scraping failures (private_account, not_found, rate_limited, login_wall, network_error) as first-class UI states.

**Tech Stack:** Node 20+, Express, Playwright (Chromium), Vitest (backend pure-function tests), React 18, Vite, TailwindCSS, lucide-react, Sora + DM Sans (Google Fonts).

**Path note:** All paths in this plan are relative to the project root (the working directory `6. influencer Statgram/`). Tests are colocated next to source where practical, suffixed `.test.js`.

---

## Task 1: Backend project scaffold

**Files:**
- Create: `backend/package.json`
- Create: `backend/.gitignore`

- [ ] **Step 1: Create `backend/package.json`**

```json
{
  "name": "instagram-intel-backend",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "node --watch server.js",
    "start": "node server.js",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "cors": "^2.8.5",
    "express": "^4.19.2",
    "playwright": "^1.45.0"
  },
  "devDependencies": {
    "vitest": "^1.6.0",
    "supertest": "^7.0.0"
  }
}
```

- [ ] **Step 2: Create `backend/.gitignore`**

```
node_modules
.env
.DS_Store
```

- [ ] **Step 3: Install dependencies and Playwright Chromium**

Run from `backend/`:
```
npm install
npx playwright install chromium
```

Expected: `node_modules/` created, Chromium downloads. Run output ends with no error.

- [ ] **Step 4: Commit**

```
git init   # if not already a repo
git add backend/package.json backend/package-lock.json backend/.gitignore
git commit -m "chore: scaffold backend package"
```

---

## Task 2: parseShorthand utility (TDD)

**Files:**
- Create: `backend/scrapers/parsers.js`
- Create: `backend/scrapers/parsers.test.js`

- [ ] **Step 1: Write the failing test**

`backend/scrapers/parsers.test.js`:
```js
import { describe, it, expect } from 'vitest';
import { parseShorthand } from './parsers.js';

describe('parseShorthand', () => {
  it('returns null for null/undefined/empty', () => {
    expect(parseShorthand(null)).toBeNull();
    expect(parseShorthand(undefined)).toBeNull();
    expect(parseShorthand('')).toBeNull();
  });
  it('parses bare integers and commas', () => {
    expect(parseShorthand('0')).toBe(0);
    expect(parseShorthand('42')).toBe(42);
    expect(parseShorthand('1,234')).toBe(1234);
    expect(parseShorthand('1,234,567')).toBe(1234567);
  });
  it('parses K shorthand', () => {
    expect(parseShorthand('1K')).toBe(1000);
    expect(parseShorthand('10.5K')).toBe(10500);
    expect(parseShorthand('45.3K')).toBe(45300);
  });
  it('parses M shorthand', () => {
    expect(parseShorthand('1M')).toBe(1000000);
    expect(parseShorthand('1.2M')).toBe(1200000);
  });
  it('parses B shorthand', () => {
    expect(parseShorthand('3.4B')).toBe(3400000000);
  });
  it('is case-insensitive and trims whitespace', () => {
    expect(parseShorthand(' 1.2k ')).toBe(1200);
    expect(parseShorthand('2m')).toBe(2000000);
  });
  it('returns null for garbage', () => {
    expect(parseShorthand('hello')).toBeNull();
    expect(parseShorthand('--')).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```
cd backend && npm test
```
Expected: FAIL — `parseShorthand` is not exported.

- [ ] **Step 3: Implement `parseShorthand`**

`backend/scrapers/parsers.js`:
```js
export function parseShorthand(input) {
  if (input === null || input === undefined) return null;
  const s = String(input).trim();
  if (!s) return null;
  const m = s.match(/^([0-9]+(?:[.,][0-9]+)?)\s*([KMB])?$/i);
  if (!m) {
    const plain = Number(s.replace(/,/g, ''));
    return Number.isFinite(plain) ? plain : null;
  }
  const num = Number(m[1].replace(/,/g, '.'));
  if (!Number.isFinite(num)) return null;
  const suffix = (m[2] || '').toUpperCase();
  const mult = suffix === 'K' ? 1e3 : suffix === 'M' ? 1e6 : suffix === 'B' ? 1e9 : 1;
  return Math.round(num * mult);
}
```

- [ ] **Step 4: Run tests to verify they pass**

```
cd backend && npm test
```
Expected: all `parseShorthand` tests PASS.

- [ ] **Step 5: Commit**

```
git add backend/scrapers/parsers.js backend/scrapers/parsers.test.js
git commit -m "feat(backend): parseShorthand parses Instagram number formats"
```

---

## Task 3: Playwright browser singleton

**Files:**
- Create: `backend/scrapers/browser.js`

- [ ] **Step 1: Write `browser.js`**

```js
import { chromium } from 'playwright';

let browserPromise = null;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
          '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

export function getBrowser() {
  if (!browserPromise) {
    browserPromise = chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
  }
  return browserPromise;
}

export async function withPage(fn) {
  const browser = await getBrowser();
  const context = await browser.newContext({
    userAgent: UA,
    viewport: { width: 1280, height: 900 },
    locale: 'en-US',
  });
  const page = await context.newPage();
  try {
    return await fn(page);
  } finally {
    await context.close().catch(() => {});
  }
}

export async function closeBrowser() {
  if (!browserPromise) return;
  try {
    const b = await browserPromise;
    await b.close();
  } catch {}
  browserPromise = null;
}

export function randomDelay(min = 1500, max = 3500) {
  const ms = Math.floor(min + Math.random() * (max - min));
  return new Promise((r) => setTimeout(r, ms));
}
```

- [ ] **Step 2: Smoke-test it from a REPL or temp script**

Create `backend/scratch/browser-smoke.js`:
```js
import { withPage, closeBrowser } from '../scrapers/browser.js';
const title = await withPage(async (page) => {
  await page.goto('https://example.com', { waitUntil: 'networkidle' });
  return page.title();
});
console.log('title:', title);
await closeBrowser();
```

Run: `node backend/scratch/browser-smoke.js`
Expected: prints `title: Example Domain`. Delete `backend/scratch/` after.

- [ ] **Step 3: Commit**

```
git add backend/scrapers/browser.js
git commit -m "feat(backend): Playwright singleton with withPage helper"
```

---

## Task 4: Profile scraper

**Files:**
- Create: `backend/scrapers/profileScraper.js`

- [ ] **Step 1: Implement `scrapeProfile`**

`backend/scrapers/profileScraper.js`:
```js
import { parseShorthand } from './parsers.js';
import { randomDelay } from './browser.js';

const PROFILE_URL = (u) => `https://www.instagram.com/${encodeURIComponent(u)}/`;

function classifyResponseStatus(status) {
  if (status === 404) return 'not_found';
  if (status === 429) return 'rate_limited';
  return null;
}

async function detectLoginWall(page) {
  const url = page.url();
  if (url.includes('/accounts/login')) return true;
  const loginForm = await page.$('input[name="username"][type="text"]');
  return !!loginForm;
}

async function detectPrivate(page) {
  const text = await page.locator('main').innerText().catch(() => '');
  return /this account is private/i.test(text);
}

async function readMeta(page, property) {
  return page.$$eval(`meta[property="${property}"], meta[name="${property}"]`,
    (els) => els[0]?.getAttribute('content') || null).catch(() => null);
}

async function readLdJson(page) {
  const blocks = await page.$$eval('script[type="application/ld+json"]',
    (els) => els.map((e) => e.textContent)).catch(() => []);
  for (const block of blocks) {
    try {
      const data = JSON.parse(block);
      if (data && (data['@type'] === 'ProfilePage' || data.mainEntityOfPage || data.author)) {
        return data;
      }
    } catch {}
  }
  return null;
}

export async function scrapeProfile(page, username) {
  let response;
  try {
    response = await page.goto(PROFILE_URL(username), {
      waitUntil: 'domcontentloaded',
      timeout: 20000,
    });
  } catch (e) {
    return { ok: false, error: 'network_error', message: String(e.message || e) };
  }

  const statusErr = classifyResponseStatus(response?.status());
  if (statusErr) return { ok: false, error: statusErr, message: `HTTP ${response.status()}` };

  try { await page.waitForLoadState('networkidle', { timeout: 10000 }); } catch {}
  await randomDelay();

  if (await detectLoginWall(page)) {
    return { ok: false, error: 'login_wall', message: 'Instagram is requiring login.' };
  }
  if (await detectPrivate(page)) {
    return { ok: false, error: 'private_account', message: 'Account is private.' };
  }

  const ogTitle = await readMeta(page, 'og:title');
  const ogDescription = await readMeta(page, 'og:description');
  const ogImage = await readMeta(page, 'og:image');
  const ld = await readLdJson(page);

  // og:description format: "1.2M Followers, 345 Following, 678 Posts - See Instagram photos..."
  const desc = ogDescription || '';
  const followersMatch = desc.match(/([0-9.,]+\s*[KMB]?)\s+Followers/i);
  const followingMatch = desc.match(/([0-9.,]+\s*[KMB]?)\s+Following/i);
  const postsMatch = desc.match(/([0-9.,]+\s*[KMB]?)\s+Posts?/i);

  // og:title: "Full Name (@username) • Instagram photos and videos"
  const titleMatch = (ogTitle || '').match(/^(.*?)\s*\(@([^)]+)\)/);
  const fullName = titleMatch?.[1]?.trim() || ld?.name || null;
  const resolvedUsername = titleMatch?.[2] || username;

  // Bio: try DOM header section
  const bio = await page.$$eval('header section', (sections) => {
    for (const s of sections) {
      const span = s.querySelector('h1 + div, div > span');
      if (span && span.textContent) return span.textContent;
    }
    return null;
  }).catch(() => null);

  const isVerified = await page.$('svg[aria-label="Verified"]')
    .then((el) => !!el).catch(() => false);

  const externalUrl = await page.$$eval('header a[href^="https://l.instagram.com/"], header a[rel*="me"]',
    (anchors) => {
      const a = anchors[0];
      if (!a) return null;
      try {
        const url = new URL(a.href);
        const u = url.searchParams.get('u');
        return u ? decodeURIComponent(u) : a.href;
      } catch {
        return a.href || null;
      }
    }).catch(() => null);

  return {
    ok: true,
    profile: {
      username: resolvedUsername,
      fullName,
      bio,
      profilePicUrl: ogImage || null,
      followers: parseShorthand(followersMatch?.[1]),
      following: parseShorthand(followingMatch?.[1]),
      postsCount: parseShorthand(postsMatch?.[1]),
      isVerified,
      externalUrl,
      category: null,
    },
  };
}
```

- [ ] **Step 2: Smoke-test against a real public profile**

Create `backend/scratch/profile-smoke.js`:
```js
import { withPage, closeBrowser } from '../scrapers/browser.js';
import { scrapeProfile } from '../scrapers/profileScraper.js';
const result = await withPage((page) => scrapeProfile(page, 'instagram'));
console.log(JSON.stringify(result, null, 2));
await closeBrowser();
```

Run: `node backend/scratch/profile-smoke.js`
Expected: prints `{ ok: true, profile: {...} }` OR an `ok: false` error envelope. Either is fine — the typed envelope must be correct. Delete `backend/scratch/` after.

- [ ] **Step 3: Commit**

```
git add backend/scrapers/profileScraper.js
git commit -m "feat(backend): scrapeProfile extracts public Instagram profile data"
```

---

## Task 5: Posts scraper

**Files:**
- Create: `backend/scrapers/postsScraper.js`

- [ ] **Step 1: Implement `scrapePosts` and `computeAggregates`**

`backend/scrapers/postsScraper.js`:
```js
import { parseShorthand } from './parsers.js';
import { randomDelay } from './browser.js';

function inferType(tile) {
  if (tile.querySelector('svg[aria-label="Reel"]')) return 'reel';
  if (tile.querySelector('svg[aria-label="Carousel"], svg[aria-label*="Carousel"]')) return 'carousel';
  if (tile.querySelector('svg[aria-label="Video"], svg[aria-label*="Clip"]')) return 'video';
  return 'image';
}

export async function scrapePosts(page, limit = 18) {
  await randomDelay(1000, 2000);
  const tiles = await page.$$eval(
    'main article a[href*="/p/"], main article a[href*="/reel/"]',
    (anchors, max) => {
      const out = [];
      const seen = new Set();
      for (const a of anchors) {
        if (out.length >= max) break;
        const href = a.getAttribute('href');
        if (!href || seen.has(href)) continue;
        seen.add(href);
        const img = a.querySelector('img');
        const thumb = img?.getAttribute('src') || null;
        const caption = (img?.getAttribute('alt') || '').slice(0, 100) || null;
        const html = a.innerHTML;
        const hasReel = /aria-label="Reel"/i.test(html);
        const hasCarousel = /aria-label="Carousel"|aria-label="[^"]*Carousel"/i.test(html);
        const hasVideo = /aria-label="Video"|aria-label="[^"]*Clip"/i.test(html);
        const type = hasReel ? 'reel' : hasCarousel ? 'carousel' : hasVideo ? 'video' : 'image';
        out.push({
          postUrl: 'https://www.instagram.com' + href,
          thumbnailUrl: thumb,
          captionSnippet: caption,
          type,
          likes: null,
          comments: null,
          views: null,
        });
      }
      return out;
    },
    limit
  ).catch(() => []);

  return tiles;
}

export function computeAggregates(posts, followers) {
  const totalLikes = posts.reduce((s, p) => s + (p.likes || 0), 0);
  const totalComments = posts.reduce((s, p) => s + (p.comments || 0), 0);
  const totalViews = posts.reduce((s, p) => s + (p.views || 0), 0);
  const n = posts.length || 1;
  const avgLikesPerPost = Math.round(totalLikes / n);
  const avgCommentsPerPost = Math.round(totalComments / n);
  const engagementRate = followers && followers > 0
    ? Number((((totalLikes + totalComments) / followers) * 100).toFixed(2))
    : null;
  const topPost = posts.reduce((best, p) => {
    if (!best) return p;
    return (p.likes || 0) > (best.likes || 0) ? p : best;
  }, null);
  return {
    totalLikes,
    totalComments,
    totalViews,
    avgLikesPerPost,
    avgCommentsPerPost,
    engagementRate,
    topPost,
    postsScraped: posts.length,
  };
}
```

- [ ] **Step 2: Commit**

```
git add backend/scrapers/postsScraper.js
git commit -m "feat(backend): scrapePosts + computeAggregates from posts grid"
```

> Note: Instagram now renders like/comment counts only on the post detail page or on hover for logged-in users. `likes/comments/views` are intentionally `null` here; the UI shows "—" for null values. Visiting each detail page would multiply rate-limit risk and is out of scope for this prototype.

---

## Task 6: Express server with routes

**Files:**
- Create: `backend/server.js`

- [ ] **Step 1: Write `server.js`**

```js
import express from 'express';
import cors from 'cors';
import { withPage, closeBrowser, randomDelay } from './scrapers/browser.js';
import { scrapeProfile } from './scrapers/profileScraper.js';
import { scrapePosts, computeAggregates } from './scrapers/postsScraper.js';

const app = express();
app.use(cors({ origin: 'http://localhost:5173' }));
app.use(express.json({ limit: '256kb' }));

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.post('/api/discovery', async (req, res) => {
  const { usernames = [], hashtag = null, minFollowers = null, maxFollowers = null } = req.body || {};
  const cleanUsernames = (Array.isArray(usernames) ? usernames : [])
    .map((u) => String(u || '').trim().replace(/^@/, ''))
    .filter(Boolean);

  if (!cleanUsernames.length && !hashtag) {
    return res.status(400).json({ ok: false, error: 'bad_request', message: 'Provide usernames[] or hashtag.' });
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
        const followers = r.profile.followers;
        const inRange =
          (minFollowers == null || (followers != null && followers >= Number(minFollowers))) &&
          (maxFollowers == null || (followers != null && followers <= Number(maxFollowers)));
        if (inRange) results.push({ ok: true, username: u, profile: r.profile });
      }
    } catch (e) {
      results.push({ ok: false, username: u, error: 'network_error', message: String(e.message || e) });
    }
  }

  if (hashtag) {
    results.push({
      ok: false,
      hashtag,
      error: 'login_wall',
      message: 'Hashtag pages typically require login. Public scraping is not available.',
    });
  }

  res.json({ ok: true, results });
});

app.post('/api/insights', async (req, res) => {
  const raw = String(req.body?.username || '').trim().replace(/^@/, '');
  if (!raw) return res.status(400).json({ ok: false, error: 'bad_request', message: 'username required' });

  try {
    const out = await withPage(async (page) => {
      const prof = await scrapeProfile(page, raw);
      if (!prof.ok) return prof;
      const posts = await scrapePosts(page, 18);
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

async function shutdown() {
  console.log('\nshutting down...');
  await closeBrowser();
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

export default app;
```

- [ ] **Step 2: Manual smoke test**

In one terminal: `cd backend && npm run dev`
In another:
```
curl -s http://localhost:3001/api/health
```
Expected: `{"ok":true}`.

Then:
```
curl -s -X POST http://localhost:3001/api/insights -H "content-type: application/json" -d "{\"username\":\"instagram\"}"
```
Expected: JSON with `ok: true` and profile data, OR `ok: false` with a typed error code. Either confirms the route works.

- [ ] **Step 3: Commit**

```
git add backend/server.js
git commit -m "feat(backend): Express server with /api/discovery and /api/insights"
```

---

## Task 7: Frontend project scaffold

**Files:**
- Create: `frontend/package.json`
- Create: `frontend/vite.config.js`
- Create: `frontend/tailwind.config.js`
- Create: `frontend/postcss.config.js`
- Create: `frontend/index.html`
- Create: `frontend/.gitignore`
- Create: `frontend/src/main.jsx`
- Create: `frontend/src/index.css`
- Create: `frontend/src/App.jsx` (placeholder)

- [ ] **Step 1: Create `frontend/package.json`**

```json
{
  "name": "instagram-intel-frontend",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "test": "vitest run"
  },
  "dependencies": {
    "lucide-react": "^0.400.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.3.1",
    "autoprefixer": "^10.4.19",
    "postcss": "^8.4.38",
    "tailwindcss": "^3.4.4",
    "vite": "^5.3.1",
    "vitest": "^1.6.0"
  }
}
```

- [ ] **Step 2: Create `frontend/vite.config.js`**

```js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
});
```

- [ ] **Step 3: Create `frontend/tailwind.config.js`**

```js
/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        base: '#0a0a0f',
        surface: '#15151c',
        surface2: '#1d1d27',
        ig: { pink: '#E1306C', orange: '#F77737' },
      },
      fontFamily: {
        heading: ['Sora', 'system-ui', 'sans-serif'],
        body: ['"DM Sans"', 'system-ui', 'sans-serif'],
      },
      backgroundImage: {
        'ig-gradient': 'linear-gradient(135deg, #E1306C 0%, #F77737 100%)',
      },
    },
  },
  plugins: [],
};
```

- [ ] **Step 4: Create `frontend/postcss.config.js`**

```js
export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
```

- [ ] **Step 5: Create `frontend/index.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Statgram — Instagram Intelligence</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Sora:wght@500;600;700&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet" />
  </head>
  <body class="bg-base text-white font-body antialiased">
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
```

- [ ] **Step 6: Create `frontend/src/index.css`**

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

html, body, #root { height: 100%; }
body { background: #0a0a0f; }

.gradient-text {
  background: linear-gradient(135deg, #E1306C 0%, #F77737 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.gradient-border {
  position: relative;
}
.gradient-border::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1px;
  background: linear-gradient(135deg, #E1306C 0%, #F77737 100%);
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
          mask-composite: exclude;
  opacity: 0;
  transition: opacity 200ms ease;
  pointer-events: none;
}
.gradient-border:hover::before { opacity: 1; }
```

- [ ] **Step 7: Create `frontend/src/main.jsx`**

```jsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

- [ ] **Step 8: Create placeholder `frontend/src/App.jsx`**

```jsx
export default function App() {
  return <div className="p-10 font-heading text-3xl gradient-text">Statgram</div>;
}
```

- [ ] **Step 9: Create `frontend/.gitignore`**

```
node_modules
dist
.vite
.DS_Store
```

- [ ] **Step 10: Install and verify dev server**

```
cd frontend && npm install && npm run dev
```
Expected: Vite starts on http://localhost:5173, page shows the gradient "Statgram" header. Stop the server.

- [ ] **Step 11: Commit**

```
git add frontend/
git commit -m "chore: scaffold Vite+React+Tailwind frontend"
```

---

## Task 8: extractUsername utility (TDD)

**Files:**
- Create: `frontend/src/utils/extractUsername.js`
- Create: `frontend/src/utils/extractUsername.test.js`

- [ ] **Step 1: Write the failing test**

```js
import { describe, it, expect } from 'vitest';
import { extractUsername } from './extractUsername.js';

describe('extractUsername', () => {
  it('passes through bare usernames', () => {
    expect(extractUsername('cristiano')).toBe('cristiano');
  });
  it('strips leading @', () => {
    expect(extractUsername('@cristiano')).toBe('cristiano');
  });
  it('extracts from instagram.com URL', () => {
    expect(extractUsername('https://instagram.com/cristiano')).toBe('cristiano');
    expect(extractUsername('https://www.instagram.com/cristiano/')).toBe('cristiano');
  });
  it('strips query string', () => {
    expect(extractUsername('https://instagram.com/cristiano/?utm=foo')).toBe('cristiano');
  });
  it('trims whitespace', () => {
    expect(extractUsername('  cristiano  ')).toBe('cristiano');
  });
  it('returns empty string for empty/null input', () => {
    expect(extractUsername('')).toBe('');
    expect(extractUsername(null)).toBe('');
    expect(extractUsername(undefined)).toBe('');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

```
cd frontend && npm test
```
Expected: FAIL — `extractUsername` not exported.

- [ ] **Step 3: Implement**

```js
export function extractUsername(input) {
  if (!input) return '';
  let s = String(input).trim();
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
```

- [ ] **Step 4: Run tests to verify they pass**

```
cd frontend && npm test
```
Expected: all PASS.

- [ ] **Step 5: Commit**

```
git add frontend/src/utils/extractUsername.js frontend/src/utils/extractUsername.test.js
git commit -m "feat(frontend): extractUsername normalizes URLs and handles"
```

---

## Task 9: Frontend API client

**Files:**
- Create: `frontend/src/api.js`

- [ ] **Step 1: Implement `api.js`**

```js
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
```

- [ ] **Step 2: Commit**

```
git add frontend/src/api.js
git commit -m "feat(frontend): api client with typed error messages"
```

---

## Task 10: Shared UI primitives (ErrorState, SkeletonCard)

**Files:**
- Create: `frontend/src/components/ErrorState.jsx`
- Create: `frontend/src/components/SkeletonCard.jsx`

- [ ] **Step 1: Implement `ErrorState.jsx`**

```jsx
import { Lock, SearchX, Timer, WifiOff, ShieldAlert, AlertCircle } from 'lucide-react';
import { ERROR_MESSAGES } from '../api.js';

const ICONS = {
  private_account: Lock,
  not_found: SearchX,
  rate_limited: Timer,
  login_wall: ShieldAlert,
  network_error: WifiOff,
};

export default function ErrorState({ error, message, compact = false }) {
  const Icon = ICONS[error] || AlertCircle;
  const text = message || ERROR_MESSAGES[error] || 'Something went wrong.';
  return (
    <div className={`flex ${compact ? 'flex-row items-center gap-3 p-4' : 'flex-col items-center gap-3 p-8 text-center'} rounded-2xl bg-surface border border-white/5`}>
      <Icon className={compact ? 'w-5 h-5 text-ig-orange shrink-0' : 'w-10 h-10 text-ig-orange'} />
      <div className={compact ? 'text-sm text-white/80' : 'text-base text-white/80 max-w-sm'}>{text}</div>
    </div>
  );
}
```

- [ ] **Step 2: Implement `SkeletonCard.jsx`**

```jsx
export default function SkeletonCard() {
  return (
    <div className="rounded-2xl bg-surface border border-white/5 p-5 animate-pulse">
      <div className="flex items-center gap-3">
        <div className="w-14 h-14 rounded-full bg-white/10" />
        <div className="flex-1 space-y-2">
          <div className="h-3 w-2/3 bg-white/10 rounded" />
          <div className="h-3 w-1/3 bg-white/10 rounded" />
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <div className="h-3 w-full bg-white/10 rounded" />
        <div className="h-3 w-5/6 bg-white/10 rounded" />
      </div>
      <div className="mt-4 flex gap-2">
        <div className="h-7 w-20 bg-white/10 rounded-full" />
        <div className="h-7 w-16 bg-white/10 rounded-full" />
        <div className="h-7 w-24 bg-white/10 rounded-full" />
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```
git add frontend/src/components/ErrorState.jsx frontend/src/components/SkeletonCard.jsx
git commit -m "feat(frontend): ErrorState and SkeletonCard primitives"
```

---

## Task 11: InfluencerCard

**Files:**
- Create: `frontend/src/components/InfluencerCard.jsx`

- [ ] **Step 1: Implement**

```jsx
import { BadgeCheck } from 'lucide-react';

function fmt(n) {
  if (n == null) return '—';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

export default function InfluencerCard({ profile, onViewInsights }) {
  const er = profile.engagementRate;
  return (
    <div className="gradient-border relative rounded-2xl bg-surface border border-white/5 p-5 flex flex-col">
      <div className="flex items-center gap-3">
        <img
          src={profile.profilePicUrl || ''}
          alt=""
          referrerPolicy="no-referrer"
          className="w-14 h-14 rounded-full object-cover bg-white/5"
          onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1 font-heading font-semibold truncate">
            <span className="truncate">{profile.fullName || profile.username}</span>
            {profile.isVerified && <BadgeCheck className="w-4 h-4 text-ig-pink shrink-0" />}
          </div>
          <div className="text-sm text-white/60 truncate">@{profile.username}</div>
        </div>
      </div>
      <p className="mt-3 text-sm text-white/70 line-clamp-2 min-h-[2.5rem]">
        {profile.bio || <span className="text-white/30">No bio</span>}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <span className="px-3 py-1 rounded-full bg-white/5 text-xs">
          <span className="text-white/50">Followers</span> <span className="font-medium">{fmt(profile.followers)}</span>
        </span>
        <span className="px-3 py-1 rounded-full bg-white/5 text-xs">
          <span className="text-white/50">Posts</span> <span className="font-medium">{fmt(profile.postsCount)}</span>
        </span>
        <span className="px-3 py-1 rounded-full bg-white/5 text-xs">
          <span className="text-white/50">ER</span> <span className="font-medium">{er == null ? '—' : `${er}%`}</span>
        </span>
      </div>
      <div className="mt-3 text-xs italic text-white/40">Region: Not publicly available</div>
      <button
        onClick={() => onViewInsights(profile.username)}
        className="mt-4 self-start rounded-full px-4 py-2 text-sm font-semibold bg-ig-gradient hover:opacity-90 transition"
      >
        View Insights
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```
git add frontend/src/components/InfluencerCard.jsx
git commit -m "feat(frontend): InfluencerCard with gradient hover border"
```

---

## Task 12: MetricCard

**Files:**
- Create: `frontend/src/components/MetricCard.jsx`

- [ ] **Step 1: Implement**

```jsx
export default function MetricCard({ icon: Icon, label, value, hint, children }) {
  return (
    <div className="gradient-border relative rounded-2xl bg-surface border border-white/5 p-5">
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-wide text-white/50">{label}</div>
        {Icon && <Icon className="w-4 h-4 text-ig-orange" />}
      </div>
      <div className="mt-2 font-heading text-3xl font-bold">{value}</div>
      {hint && <div className="mt-1 text-xs text-white/40">{hint}</div>}
      {children}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```
git add frontend/src/components/MetricCard.jsx
git commit -m "feat(frontend): MetricCard with gradient hover border"
```

---

## Task 13: ProfileHeader

**Files:**
- Create: `frontend/src/components/ProfileHeader.jsx`

- [ ] **Step 1: Implement**

```jsx
import { BadgeCheck, ExternalLink } from 'lucide-react';

function fmt(n) {
  if (n == null) return '—';
  return new Intl.NumberFormat().format(n);
}

export default function ProfileHeader({ profile, engagementRate }) {
  return (
    <div className="rounded-2xl bg-surface border border-white/5 p-6 flex flex-col sm:flex-row gap-6 items-center sm:items-start">
      <img
        src={profile.profilePicUrl || ''}
        referrerPolicy="no-referrer"
        alt=""
        className="w-28 h-28 rounded-full object-cover bg-white/5"
        onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
      />
      <div className="flex-1 text-center sm:text-left">
        <div className="flex items-center gap-2 justify-center sm:justify-start">
          <h2 className="font-heading text-2xl font-bold">{profile.fullName || profile.username}</h2>
          {profile.isVerified && <BadgeCheck className="w-5 h-5 text-ig-pink" />}
        </div>
        <div className="text-white/60">@{profile.username}</div>
        {profile.bio && <p className="mt-3 text-white/80 whitespace-pre-line">{profile.bio}</p>}
        {profile.externalUrl && (
          <a href={profile.externalUrl} target="_blank" rel="noreferrer"
             className="mt-2 inline-flex items-center gap-1 text-sm gradient-text font-medium">
            {profile.externalUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')} <ExternalLink className="w-3 h-3" />
          </a>
        )}
        <div className="mt-4 flex flex-wrap gap-4 justify-center sm:justify-start">
          <Stat label="Followers" value={fmt(profile.followers)} />
          <Stat label="Following" value={fmt(profile.following)} />
          <Stat label="Posts" value={fmt(profile.postsCount)} />
          <div className="px-3 py-1 rounded-full bg-ig-gradient text-sm font-semibold">
            ER {engagementRate == null ? '—' : `${engagementRate}%`}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <div className="font-heading font-bold text-lg leading-none">{value}</div>
      <div className="text-xs text-white/50 mt-1">{label}</div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```
git add frontend/src/components/ProfileHeader.jsx
git commit -m "feat(frontend): ProfileHeader with stats and ER badge"
```

---

## Task 14: PostsGrid

**Files:**
- Create: `frontend/src/components/PostsGrid.jsx`

- [ ] **Step 1: Implement**

```jsx
import { Heart, MessageCircle, Eye, Image as ImageIcon, Video, Film, Layers } from 'lucide-react';

const TYPE_ICON = { image: ImageIcon, video: Video, reel: Film, carousel: Layers };

function fmt(n) {
  if (n == null) return '—';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

export default function PostsGrid({ posts }) {
  if (!posts?.length) {
    return <div className="text-white/50 text-sm p-6 rounded-2xl bg-surface border border-white/5">No posts found on this profile.</div>;
  }
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {posts.map((p) => {
        const TypeIcon = TYPE_ICON[p.type] || ImageIcon;
        return (
          <a
            key={p.postUrl}
            href={p.postUrl}
            target="_blank"
            rel="noreferrer"
            className="group relative aspect-square rounded-xl overflow-hidden bg-surface border border-white/5"
          >
            {p.thumbnailUrl ? (
              <img src={p.thumbnailUrl} alt="" referrerPolicy="no-referrer"
                   className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full grid place-items-center text-white/30">
                <TypeIcon className="w-8 h-8" />
              </div>
            )}
            <div className="absolute top-2 right-2 px-2 py-0.5 text-[10px] uppercase tracking-wide rounded-full bg-black/60 backdrop-blur flex items-center gap-1">
              <TypeIcon className="w-3 h-3" /> {p.type}
            </div>
            <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-4 text-sm">
              <span className="flex items-center gap-1"><Heart className="w-4 h-4" /> {fmt(p.likes)}</span>
              <span className="flex items-center gap-1"><MessageCircle className="w-4 h-4" /> {fmt(p.comments)}</span>
              {p.views != null && <span className="flex items-center gap-1"><Eye className="w-4 h-4" /> {fmt(p.views)}</span>}
            </div>
          </a>
        );
      })}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```
git add frontend/src/components/PostsGrid.jsx
git commit -m "feat(frontend): PostsGrid with hover overlay"
```

---

## Task 15: DiscoveryTab

**Files:**
- Create: `frontend/src/components/DiscoveryTab.jsx`

- [ ] **Step 1: Implement**

```jsx
import { useState } from 'react';
import { Search, Filter } from 'lucide-react';
import { discover } from '../api.js';
import InfluencerCard from './InfluencerCard.jsx';
import SkeletonCard from './SkeletonCard.jsx';
import ErrorState from './ErrorState.jsx';

const POST_TYPES = ['All', 'Images', 'Videos', 'Reels'];

export default function DiscoveryTab({ onViewInsights }) {
  const [usernamesRaw, setUsernamesRaw] = useState('');
  const [hashtag, setHashtag] = useState('');
  const [minF, setMinF] = useState('');
  const [maxF, setMaxF] = useState('');
  const [postType, setPostType] = useState('All');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [topError, setTopError] = useState(null);

  async function onScan() {
    const usernames = usernamesRaw.split(',').map((s) => s.trim()).filter(Boolean);
    if (!usernames.length && !hashtag) {
      setTopError({ error: 'bad_request', message: 'Enter at least one username or a hashtag.' });
      return;
    }
    setTopError(null);
    setLoading(true);
    setResults(null);
    const body = {
      usernames,
      hashtag: hashtag || null,
      minFollowers: minF ? Number(minF) : null,
      maxFollowers: maxF ? Number(maxF) : null,
    };
    const res = await discover(body);
    setLoading(false);
    if (!res.ok) {
      setTopError({ error: res.error, message: res.message });
      return;
    }
    setResults(res.results);
  }

  return (
    <div>
      <div className="rounded-2xl bg-surface border border-white/5 p-5">
        <label className="block text-xs uppercase text-white/50 mb-2">Usernames (comma-separated)</label>
        <textarea
          value={usernamesRaw}
          onChange={(e) => setUsernamesRaw(e.target.value)}
          placeholder="cristiano, leomessi, neymarjr"
          rows={2}
          className="w-full rounded-xl bg-base border border-white/10 px-4 py-3 outline-none focus:border-ig-pink"
        />
        <div className="mt-4 grid sm:grid-cols-2 gap-3">
          <input
            value={hashtag}
            onChange={(e) => setHashtag(e.target.value.replace(/^#/, ''))}
            placeholder="Optional hashtag (e.g. travel)"
            className="rounded-xl bg-base border border-white/10 px-4 py-3 outline-none focus:border-ig-pink"
          />
          <div className="flex gap-2 items-center">
            <Filter className="w-4 h-4 text-white/40" />
            <input
              type="number"
              value={minF}
              onChange={(e) => setMinF(e.target.value)}
              placeholder="Min followers"
              className="w-full rounded-xl bg-base border border-white/10 px-4 py-3 outline-none focus:border-ig-pink"
            />
            <input
              type="number"
              value={maxF}
              onChange={(e) => setMaxF(e.target.value)}
              placeholder="Max followers"
              className="w-full rounded-xl bg-base border border-white/10 px-4 py-3 outline-none focus:border-ig-pink"
            />
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex gap-2">
            {POST_TYPES.map((t) => (
              <button
                key={t}
                onClick={() => setPostType(t)}
                className={`px-3 py-1.5 rounded-full text-sm border ${postType === t ? 'bg-ig-gradient border-transparent' : 'border-white/10 text-white/70 hover:border-white/30'}`}
              >
                {t}
              </button>
            ))}
          </div>
          <button
            disabled={loading}
            onClick={onScan}
            className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-semibold bg-ig-gradient disabled:opacity-50"
          >
            <Search className="w-4 h-4" />
            {loading ? 'Scanning…' : 'Scan Profiles'}
          </button>
        </div>
      </div>

      {topError && <div className="mt-6"><ErrorState error={topError.error} message={topError.message} /></div>}

      {loading && (
        <div className="mt-6 grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {[0,1,2,3,4,5].map((i) => <SkeletonCard key={i} />)}
        </div>
      )}

      {results && (
        <div className="mt-6 grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((r, i) =>
            r.ok ? (
              <InfluencerCard key={r.username + i} profile={r.profile} onViewInsights={onViewInsights} />
            ) : (
              <ErrorState key={(r.username || r.hashtag || 'err') + i} compact error={r.error}
                          message={`${r.username ? '@'+r.username : '#'+r.hashtag}: ${r.message || ''}`} />
            )
          )}
          {results.length === 0 && (
            <div className="col-span-full text-white/50 text-sm">No matching profiles.</div>
          )}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```
git add frontend/src/components/DiscoveryTab.jsx
git commit -m "feat(frontend): DiscoveryTab with batch scan and filters"
```

---

## Task 16: InsightsTab

**Files:**
- Create: `frontend/src/components/InsightsTab.jsx`

- [ ] **Step 1: Implement**

```jsx
import { useEffect, useState } from 'react';
import { Search, Heart, MessageCircle, Eye, BarChart3, TrendingUp, Hash, Trophy, Activity } from 'lucide-react';
import { insights } from '../api.js';
import { extractUsername } from '../utils/extractUsername.js';
import ProfileHeader from './ProfileHeader.jsx';
import MetricCard from './MetricCard.jsx';
import PostsGrid from './PostsGrid.jsx';
import ErrorState from './ErrorState.jsx';

function fmt(n) {
  if (n == null) return '—';
  return new Intl.NumberFormat().format(n);
}

export default function InsightsTab({ prefillUsername, onPrefillConsumed }) {
  const [input, setInput] = useState(prefillUsername || '');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  async function run(username) {
    const u = extractUsername(username);
    if (!u) {
      setError({ error: 'bad_request', message: 'Enter a username or profile URL.' });
      return;
    }
    setError(null);
    setLoading(true);
    setData(null);
    const res = await insights(u);
    setLoading(false);
    if (!res.ok) {
      setError({ error: res.error, message: res.message });
      return;
    }
    setData(res);
  }

  useEffect(() => {
    if (prefillUsername) {
      setInput(prefillUsername);
      run(prefillUsername);
      onPrefillConsumed?.();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillUsername]);

  return (
    <div>
      <div className="rounded-2xl bg-surface border border-white/5 p-5 flex flex-col sm:flex-row gap-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && run(input)}
          placeholder="Instagram username or profile URL"
          className="flex-1 rounded-xl bg-base border border-white/10 px-4 py-3 outline-none focus:border-ig-pink"
        />
        <button
          disabled={loading}
          onClick={() => run(input)}
          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-semibold bg-ig-gradient disabled:opacity-50"
        >
          <Search className="w-4 h-4" />
          {loading ? 'Loading…' : 'Get Insights'}
        </button>
      </div>

      {error && <div className="mt-6"><ErrorState error={error.error} message={error.message} /></div>}

      {loading && (
        <div className="mt-6 space-y-4">
          <div className="h-40 rounded-2xl bg-surface border border-white/5 animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[0,1,2,3,4,5,6,7].map((i) => <div key={i} className="h-28 rounded-2xl bg-surface border border-white/5 animate-pulse" />)}
          </div>
        </div>
      )}

      {data && (
        <div className="mt-6 space-y-6">
          <ProfileHeader profile={data.profile} engagementRate={data.metrics.engagementRate} />

          <div>
            <h3 className="font-heading text-lg font-semibold mb-3">Aggregated Post Metrics</h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <MetricCard icon={Heart} label="Total Likes" value={fmt(data.metrics.totalLikes)} />
              <MetricCard icon={MessageCircle} label="Total Comments" value={fmt(data.metrics.totalComments)} />
              <MetricCard icon={Eye} label="Total Video Views" value={fmt(data.metrics.totalViews)} />
              <MetricCard icon={BarChart3} label="Avg Likes / Post" value={fmt(data.metrics.avgLikesPerPost)} />
              <MetricCard icon={Activity} label="Avg Comments / Post" value={fmt(data.metrics.avgCommentsPerPost)} />
              <MetricCard icon={TrendingUp} label="Engagement Rate" value={data.metrics.engagementRate == null ? '—' : `${data.metrics.engagementRate}%`} />
              <MetricCard icon={Hash} label="Posts Scraped" value={fmt(data.metrics.postsScraped)} />
              <MetricCard icon={Trophy} label="Top Post" value={data.metrics.topPost ? fmt(data.metrics.topPost.likes) : '—'} hint="Highest likes">
                {data.metrics.topPost?.thumbnailUrl && (
                  <a href={data.metrics.topPost.postUrl} target="_blank" rel="noreferrer"
                     className="mt-3 block aspect-video rounded-lg overflow-hidden bg-base">
                    <img src={data.metrics.topPost.thumbnailUrl} alt="" referrerPolicy="no-referrer"
                         className="w-full h-full object-cover" />
                  </a>
                )}
              </MetricCard>
            </div>
          </div>

          <div>
            <h3 className="font-heading text-lg font-semibold mb-3">Posts</h3>
            <PostsGrid posts={data.posts} />
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```
git add frontend/src/components/InsightsTab.jsx
git commit -m "feat(frontend): InsightsTab with profile, metrics, and posts grid"
```

---

## Task 17: App shell with tab switching

**Files:**
- Modify: `frontend/src/App.jsx`

- [ ] **Step 1: Replace `App.jsx` with full shell**

```jsx
import { useState } from 'react';
import { Compass, Sparkles } from 'lucide-react';
import DiscoveryTab from './components/DiscoveryTab.jsx';
import InsightsTab from './components/InsightsTab.jsx';

const TABS = [
  { id: 'discovery', label: 'Influencer Discovery', Icon: Compass },
  { id: 'insights', label: 'Account Insights', Icon: Sparkles },
];

export default function App() {
  const [active, setActive] = useState('discovery');
  const [prefillUsername, setPrefillUsername] = useState(null);

  function viewInsights(username) {
    setPrefillUsername(username);
    setActive('insights');
  }

  return (
    <div className="min-h-screen bg-base text-white">
      <header className="border-b border-white/5 sticky top-0 z-10 backdrop-blur bg-base/80">
        <div className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
          <div className="font-heading font-bold text-xl tracking-tight">
            <span className="gradient-text">Statgram</span>
            <span className="text-white/40 ml-2 text-sm font-body">Instagram Intelligence</span>
          </div>
        </div>
        <nav className="max-w-6xl mx-auto px-6 flex gap-1">
          {TABS.map(({ id, label, Icon }) => {
            const on = active === id;
            return (
              <button
                key={id}
                onClick={() => setActive(id)}
                className={`relative inline-flex items-center gap-2 px-4 py-3 text-sm font-medium transition ${on ? 'text-white' : 'text-white/50 hover:text-white/80'}`}
              >
                <Icon className="w-4 h-4" />
                {label}
                {on && <span className="absolute left-2 right-2 -bottom-px h-0.5 bg-ig-gradient rounded-full" />}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        <div key={active} className="animate-[fade_200ms_ease]">
          {active === 'discovery' && <DiscoveryTab onViewInsights={viewInsights} />}
          {active === 'insights' && (
            <InsightsTab
              prefillUsername={prefillUsername}
              onPrefillConsumed={() => setPrefillUsername(null)}
            />
          )}
        </div>
      </main>

      <footer className="max-w-6xl mx-auto px-6 py-8 text-xs text-white/40 leading-relaxed">
        Data shown is publicly visible only. Shares, saves, impressions, reach, and region require official Instagram API access with account owner authorization.
      </footer>

      <style>{`
        @keyframes fade {
          from { opacity: 0; transform: translateY(4px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
```

- [ ] **Step 2: Verify in browser**

In two terminals:
1. `cd backend && npm run dev`
2. `cd frontend && npm run dev`

Open http://localhost:5173. Expected:
- Header with Statgram brand and two tabs.
- Discovery tab is active by default.
- Enter `instagram` in the username field, click Scan Profiles.
- Either a card renders OR a typed error appears (login_wall / rate_limited / etc.). Both are acceptable — the UI plumbing is what we're verifying.
- Click "View Insights" on a card (if any) → switches tab and triggers /api/insights.

- [ ] **Step 3: Commit**

```
git add frontend/src/App.jsx
git commit -m "feat(frontend): tab shell with cross-tab prefill"
```

---

## Task 18: README

**Files:**
- Create: `README.md`

- [ ] **Step 1: Write `README.md`**

```markdown
# Statgram — Instagram Intelligence Tool

A two-tab web app for inspecting publicly visible Instagram profile and post data. Influencer Discovery scrapes a batch of usernames; Account Insights deep-dives a single profile and computes engagement metrics.

## Tech Stack
- Frontend: React 18, Vite, TailwindCSS, lucide-react
- Backend: Node 20+, Express, Playwright (headless Chromium)
- No database — everything in-memory

## Setup

```bash
# Backend
cd backend
npm install
npx playwright install chromium

# Frontend
cd ../frontend
npm install
```

## Run (two terminals)

```bash
# Terminal 1
cd backend && npm run dev    # http://localhost:3001

# Terminal 2
cd frontend && npm run dev   # http://localhost:5173
```

## Known Limitations

- **Private data is not accessible.** Shares, saves, impressions, reach, and demographics require the official Instagram Graph API with the account owner's authorization.
- **Region is not publicly available.** All cards display "Region: Not publicly available".
- **Instagram aggressively blocks scrapers.** You will see `login_wall` and `rate_limited` errors quickly, especially on hashtag pages. The UI surfaces these as typed error states.
- **Like/comment counts in the posts grid may be null.** Instagram only renders these on the post detail page or hover for logged-in users. Aggregate metrics that depend on them will be `0` or `—`.
- **Headless browser detection.** Instagram can identify Playwright; expect intermittent failures.

## Legal

Instagram's Terms of Service prohibit automated scraping. This project is intended for educational and prototype purposes only. Do not use it to harvest data at scale, redistribute scraped data, or for any commercial purpose without obtaining proper authorization through the Instagram Graph API.

## Project Structure

```
backend/
  server.js                  Express + routes
  scrapers/
    browser.js               Playwright singleton + withPage helper
    profileScraper.js        scrapeProfile(page, username)
    postsScraper.js          scrapePosts(page) + computeAggregates
    parsers.js               parseShorthand("1.2K" → 1200)
frontend/
  src/
    App.jsx                  Tab shell + cross-tab prefill
    api.js                   fetch wrappers, typed errors
    utils/extractUsername.js URL/handle normalization
    components/              UI components
```
```

- [ ] **Step 2: Commit**

```
git add README.md
git commit -m "docs: README with setup, limitations, legal note"
```

---

## Task 19: End-to-end verification

- [ ] **Step 1: Run backend tests**

```
cd backend && npm test
```
Expected: all `parseShorthand` tests pass.

- [ ] **Step 2: Run frontend tests**

```
cd frontend && npm test
```
Expected: all `extractUsername` tests pass.

- [ ] **Step 3: Manual UI verification**

Start backend (`cd backend && npm run dev`) and frontend (`cd frontend && npm run dev`).

In the browser at http://localhost:5173, exercise:
1. **Discovery tab — happy path:** enter `instagram, nasa` and click Scan. Watch loading skeletons, then either profile cards or typed error cards appear.
2. **Discovery tab — validation:** click Scan with all fields empty → top-level bad_request error appears.
3. **Filter behavior:** Set min followers absurdly high (e.g. 1000000000); rerun. Verify in-range filter excludes results that have a `followers` value below it.
4. **Cross-tab prefill:** click "View Insights" on a card → tab switches to Insights and request auto-fires.
5. **Insights tab — URL input:** paste `https://instagram.com/nasa/` → username normalizes and runs.
6. **Insights tab — error state:** enter a random nonsense username (e.g. `zxcvbnm_qwertyuiop_98745321`). Verify a not_found / login_wall error renders.
7. **Posts grid hover:** hover any post tile → overlay with likes/comments shows (likes/comments may be "—").
8. **Footer disclaimer:** verify the disclaimer is visible on both tabs.

- [ ] **Step 4: Final commit (if any tweaks)**

```
git status
# If clean, no commit needed. Otherwise:
git add -A
git commit -m "chore: post-verification tweaks"
```

---

## Self-Review

**Spec coverage check:**
- Backend `/api/discovery` accepting `{ usernames, hashtag, minFollowers, maxFollowers }` → Task 6 ✓
- Backend `/api/insights` returning profile + metrics + posts → Task 6 ✓
- `parseShorthand` for K/M/B → Task 2 ✓
- Profile fields: username, fullName, bio, profilePicUrl, followers/following/posts, isVerified, externalUrl, category → Task 4 ✓
- Posts fields + aggregates → Task 5 ✓
- Browser singleton with viewport 1280x900, no-sandbox, realistic UA, random delays → Task 3 ✓
- 2-second minimum delay between sequential profile scrapes → Task 6 ✓
- Typed error envelopes (private_account, not_found, rate_limited, login_wall, network_error) → Tasks 4 and 6 ✓
- Dark theme with #0a0a0f, IG gradient, Sora/DM Sans → Task 7 ✓
- Two tabs with smooth transitions → Task 17 ✓
- DiscoveryTab with username list + optional hashtag + filters → Task 15 ✓
- InsightsTab with URL/username input → Task 16 ✓
- InfluencerCard with avatar, name, verified, bio, pills, region note, gradient button → Task 11 ✓
- MetricCard with icon, label, value, gradient hover → Task 12 ✓
- ProfileHeader with stats and ER badge → Task 13 ✓
- PostsGrid with hover overlay and post-type badge → Task 14 ✓
- ErrorState with code-specific icons → Task 10 ✓
- Disclaimer footer → Task 17 ✓
- Public-data only, no login → enforced by absence of login code; documented in README → Task 18 ✓
- README with setup, run, limitations, legal → Task 18 ✓

**Placeholder scan:** No TBDs, no "implement later", no missing code blocks.

**Type consistency:**
- `scrapeProfile` returns `{ ok: true, profile }` or `{ ok: false, error, message }` — used consistently in Task 6.
- `computeAggregates` field names (`totalLikes`, `totalComments`, etc.) match consumption in `InsightsTab` Task 16.
- `topPost` is the full post object (with `thumbnailUrl`, `postUrl`, `likes`) — matches both producer (Task 5) and consumer (Task 16).
- `engagementRate` is a number or null — handled consistently in `InfluencerCard` (Task 11), `ProfileHeader` (Task 13), `InsightsTab` (Task 16).
- `discover` request body in Task 9 matches handler in Task 6 (`usernames`, `hashtag`, `minFollowers`, `maxFollowers`).
- `ERROR_MESSAGES` keys in Task 9 cover all error codes returned by backend (Tasks 4 and 6).

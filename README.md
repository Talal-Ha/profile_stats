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

## Deployment

The frontend is a static Vite build → **Vercel**. The backend runs Playwright → **Railway** (Vercel serverless can't host Chromium).

### Backend on Railway

1. Push this repo to GitHub (already done).
2. At <https://railway.app>, create a new project from your GitHub repo.
3. Set **Root Directory** to `backend`.
4. Add env vars (Railway → Variables):
   - `CORS_ORIGIN` = `https://<your-vercel-app>.vercel.app` (set after Vercel deploy below)
   - `IG_ACCESS_TOKEN` = your long-lived Graph API token (optional)
   - `IG_USER_ID` = your IG Business User ID (optional)
5. Deploy. Nixpacks installs the Chromium system deps from `nixpacks.toml` and the `postinstall` script downloads the Chromium binary.
6. Once live, copy the public URL (e.g. `https://statgram-backend.up.railway.app`).

### Frontend on Vercel

1. At <https://vercel.com>, **Add New Project** → import your GitHub repo.
2. Set **Root Directory** to `frontend`.
3. Add env var (Vercel → Environment Variables):
   - `VITE_API_BASE` = the Railway URL from step 6 above (no trailing slash).
4. Deploy.
5. After deploy, go back to Railway and update `CORS_ORIGIN` to the Vercel URL.

### Local dev still works

Neither env var is required locally — defaults fall back to `localhost:3001` and `localhost:5173`.

## Graph API setup (optional but recommended)

When configured, the backend uses Instagram's official Graph API as the primary data source via the Business Discovery endpoint, and falls back to scraping only when the API can't return data. With the API:
- Profile + media calls finish in ~1 second instead of 3-6 minutes.
- Like and comment counts are real (not derived from per-post scraping).
- No `login_wall` errors from Instagram's anti-bot heuristics.

Constraints you can't work around:
- The querying account (`IG_USER_ID`) must be an **Instagram Business or Creator account** that owns a linked Facebook Page.
- The target account being analyzed must **also** be a Business or Creator account. Personal accounts return `not_found` and the backend falls back to scraping.
- Shares, saves, region, impressions, and reach are **never** exposed for accounts you don't own, by either the API or scraping.

### One-time setup

1. **Convert your IG to a Business/Creator account.** In the Instagram app: *Settings → Account → Switch to Professional Account*.
2. **Create a Facebook Page** if you don't have one: <https://facebook.com/pages/create>.
3. **Link your IG account to the Page.** Instagram app: *Settings → Account → Sharing to other apps → Facebook*.
4. **In your Meta Developer App** (<https://developers.facebook.com/apps/>):
   - Add product **"Instagram Graph API"** (the Facebook-Login variant).
   - Under *App Roles → Roles*, add your Facebook Page.
5. **Generate a long-lived access token:**
   - Open <https://developers.facebook.com/tools/explorer/>, select your app.
   - Click *Generate Access Token* and grant: `pages_show_list`, `pages_read_engagement`, `instagram_basic`, `instagram_manage_insights`, `business_management`.
   - You get a short-lived token (~1 hour). Exchange it for a long-lived (~60-day) one by visiting:
     ```
     https://graph.facebook.com/v18.0/oauth/access_token?grant_type=fb_exchange_token&client_id={APP_ID}&client_secret={APP_SECRET}&fb_exchange_token={SHORT_LIVED_TOKEN}
     ```
6. **Find your IG Business User ID:**
   - In Graph API Explorer: `GET me/accounts` → copy your Page's `id`.
   - Then: `GET {PAGE_ID}?fields=instagram_business_account` → copy `instagram_business_account.id`.
7. **Drop the values into `backend/.env`:**
   ```
   IG_ACCESS_TOKEN=<your long-lived token>
   IG_USER_ID=<your IG business user id>
   ```
   See `backend/.env.example` for the template.
8. Restart `cd backend && npm run dev`. You'll see `[graph] Graph API client enabled` in the console, and a green "Graph API · @yourhandle" pill in the UI header.

When the token expires (after ~60 days), you'll see a yellow "Graph API token issue" pill in the header. Regenerate following step 5.

## Known Limitations

- **Private data is not accessible.** Shares, saves, impressions, reach, and demographics require the official Instagram Graph API with the account owner's authorization.
- **Region is not publicly available.** All cards display "Region: Not publicly available".
- **Instagram aggressively blocks scrapers.** You will see `login_wall` and `rate_limited` errors quickly, especially on hashtag pages. The UI surfaces these as typed error states.
- **Like/comment counts in the posts grid may be null.** Instagram only renders these on the post detail page or hover for logged-in users. Aggregate metrics that depend on them will be `0` or `—`.
- **Headless browser detection.** Instagram can identify Playwright; expect intermittent failures.
- **The post-type filter on Discovery is a UI affordance only.** Discovery is profile-only (it does not fetch posts), so no post-type data exists to filter by at this stage.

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

## API

### `POST /api/discovery`

Request body:
```json
{
  "usernames": ["cristiano", "nasa"],
  "hashtag": "travel",
  "minFollowers": 10000,
  "maxFollowers": 50000000
}
```

Response: `{ ok: true, results: [...] }` where each result is either
`{ ok: true, username, profile }` or `{ ok: false, username|hashtag, error, message }`.

### `POST /api/insights`

Request body: `{ "username": "cristiano" }` (URLs accepted; the client normalizes them).

Response: `{ ok: true, profile, posts, metrics }` or
`{ ok: false, error, message }` with one of: `private_account`, `not_found`,
`rate_limited`, `login_wall`, `network_error`.

### Error codes

| Code              | Meaning                                                            |
|-------------------|--------------------------------------------------------------------|
| `private_account` | Profile is private; nothing public to read.                        |
| `not_found`       | Instagram returned 404 for the URL.                                |
| `rate_limited`    | Instagram returned 429; back off and retry later.                  |
| `login_wall`      | Instagram redirected to /accounts/login or showed a login modal.   |
| `network_error`   | Playwright threw before a response (DNS, timeout, browser crash).  |
| `bad_request`     | Missing required fields in the request body.                       |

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

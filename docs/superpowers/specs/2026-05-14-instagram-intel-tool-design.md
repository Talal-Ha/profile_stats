# Instagram Intelligence Tool — Design

**Date:** 2026-05-14
**Status:** Approved

## Overview

A two-tab web app that scrapes publicly-visible Instagram profile and post data via headless Playwright. No login, no persistence, no third-party APIs. Frontend is a polished dark-themed React app; backend is a thin Express service wrapping Playwright.

This is a **functional prototype**. Instagram's anti-scraping measures (login walls, rate limits, headless detection) will frequently cause failures. The design treats these as first-class error states surfaced through the UI.

## Goals

- Two-tab UI: **Influencer Discovery** (batch profile lookup + optional hashtag search) and **Account Insights** (single profile deep-dive).
- Scrape only publicly visible data from `instagram.com/{username}`. No login.
- Compute engagement metrics from the visible posts grid.
- Surface scraping failures as clear, user-friendly error states.

## Non-Goals

- No data persistence (no DB, no disk writes).
- No login flow, session reuse, or cookie management.
- No Instagram Graph API integration.
- No region/geo filtering — not exposed publicly by Instagram.
- No shares / saves / impressions / reach — not exposed publicly.

## Architecture

```
┌──────────────────┐         ┌──────────────────┐         ┌────────────────┐
│  React + Vite    │ ──────► │  Express :3001   │ ──────► │  Playwright    │
│  Tailwind :5173  │  fetch  │  + CORS          │  drives │  headless      │
│                  │ ◄────── │                  │ ◄────── │  Chromium      │
└──────────────────┘  JSON   └──────────────────┘ scrapes └────────────────┘
                                                                  │
                                                                  ▼
                                                          instagram.com
```

- **Frontend** makes all requests to its own Express backend; never to Instagram directly.
- **Backend** holds a single Playwright browser instance (singleton) launched lazily on first request and torn down on `SIGINT`.
- **Scrapers** are pure functions that take a Playwright `Page` and return parsed data or a typed error.

## Backend

### File layout

```
backend/
├── server.js
├── scrapers/
│   ├── browser.js          # Singleton browser launcher + shutdown
│   ├── profileScraper.js   # scrapeProfile(page, username)
│   ├── postsScraper.js     # scrapePosts(page) — assumes profile page is loaded
│   └── parsers.js          # parseShorthand("1.2K") → 1200
└── package.json
```

### Browser singleton (`scrapers/browser.js`)

- Exports `getBrowser()` returning a memoized `Promise<Browser>`.
- Launch args: `headless: true`, `args: ['--no-sandbox', '--disable-setuid-sandbox']`.
- Each request creates a fresh `context` with viewport `1280x900` and a realistic Chrome user-agent string, then disposes it after.
- On `process.on('SIGINT')`, close the browser and exit.

### Routes (`server.js`)

| Method | Path             | Body                                                                 | Returns                          |
|--------|------------------|----------------------------------------------------------------------|----------------------------------|
| POST   | `/api/discovery` | `{ usernames: string[], hashtag?: string, minFollowers?, maxFollowers? }` | `{ ok, results: ProfileSummary[] }` |
| POST   | `/api/insights`  | `{ username: string }`                                               | `{ ok, profile, metrics, posts }` |

**Response envelope** (all routes):
```json
{ "ok": true, "data": { ... } }
// or
{ "ok": false, "error": "private_account" | "not_found" | "rate_limited" | "login_wall" | "network_error", "message": "human readable" }
```

For `/api/discovery`, individual per-username failures are returned inline:
```json
{
  "ok": true,
  "results": [
    { "ok": true, "username": "...", "profile": {...} },
    { "ok": false, "username": "...", "error": "private_account", "message": "..." }
  ]
}
```

### Discovery flow

1. Validate body. At least one of `usernames[]` or `hashtag` must be present.
2. If `usernames[]`: scrape each in sequence with a **2-second minimum delay** between requests. Profile-only — no posts scrape (faster, less rate-limit risk).
3. If `hashtag`: attempt to load `instagram.com/explore/tags/{hashtag}/`. Expected to hit the login wall in most cases — return `login_wall` for the hashtag, plus any username results.
4. Filter results server-side by `minFollowers` / `maxFollowers`.
5. `region` is silently ignored if provided. Card UI shows "Region: Not publicly available".

### Insights flow

1. Navigate to `instagram.com/{username}`.
2. Detect 404 → return `not_found`.
3. Detect "This account is private" → return `private_account`.
4. Detect login wall (`/accounts/login/` redirect or login modal) → return `login_wall`.
5. `scrapeProfile(page)` → profile fields.
6. `scrapePosts(page)` → first 12–18 posts visible on the grid + aggregates.
7. Return `{ profile, metrics, posts }`.

### Profile fields (`profileScraper.js`)

Extract via multiple selector fallbacks (Instagram changes DOM often). Prefer reading the embedded JSON in `<script type="application/ld+json">` and the `meta` tags, falling back to DOM selectors.

- `username`, `fullName`, `bio`
- `profilePicUrl`
- `followers`, `following`, `postsCount` (parsed via `parseShorthand`)
- `isVerified`
- `externalUrl`
- `category` (if present in meta)

### Posts fields (`postsScraper.js`)

For each visible post tile:
- `postUrl`, `thumbnailUrl`
- `likes`, `comments`, `views` (likes/comments often only visible on hover or on the post detail page — accept that these may be null and surface as "—" in UI)
- `type`: `image | video | carousel | reel` (inferred from icon overlays)
- `captionSnippet` (first 100 chars from `alt` attribute when available)

**Aggregates**:
- `totalLikes`, `totalComments`, `totalViews`
- `avgLikesPerPost`, `avgCommentsPerPost`
- `engagementRate = ((totalLikes + totalComments) / followers) * 100` (rounded to 2 decimals)
- `topPost` = post with max likes (object reference, not just URL)
- `postsScraped` = count

### Number parsing (`parsers.js`)

```
parseShorthand("1,234")     → 1234
parseShorthand("10.5K")     → 10500
parseShorthand("1.2M")      → 1200000
parseShorthand("3.4B")      → 3400000000
parseShorthand(null|"")     → null
```

### Scraping hygiene

- Random delay 1500–3500ms between `goto` and data extraction within a single scrape.
- 2000ms minimum delay between sequential profile scrapes (discovery batch).
- `page.waitForLoadState('networkidle')` before extraction, with a 10s timeout.
- On any thrown Playwright error: classify and return typed error, never crash the server.

## Frontend

### File layout

```
frontend/
├── index.html
├── vite.config.js
├── tailwind.config.js
├── postcss.config.js
├── package.json
└── src/
    ├── main.jsx
    ├── App.jsx                  # Tab state + prefillUsername state
    ├── api.js                   # fetch wrappers, error normalization
    ├── index.css                # Tailwind + Google Fonts
    ├── utils/
    │   └── extractUsername.js   # URL or @handle → "username"
    └── components/
        ├── DiscoveryTab.jsx
        ├── InsightsTab.jsx
        ├── InfluencerCard.jsx
        ├── MetricCard.jsx
        ├── PostsGrid.jsx
        ├── ProfileHeader.jsx
        ├── ErrorState.jsx
        └── SkeletonCard.jsx
```

### Visual system

- **Background:** `#0a0a0f` base, with subtle elevated surfaces at `#15151c`.
- **Accent gradient:** `linear-gradient(135deg, #E1306C 0%, #F77737 100%)` — used for buttons, focus rings, gradient borders.
- **Fonts:** Sora (700/600 for headings), DM Sans (400/500 for body). Imported via Google Fonts in `index.css`.
- **Icons:** `lucide-react`.
- **Tab transitions:** Tailwind transition utilities on opacity + translate-y.

### Component contracts

**`App.jsx`**
- State: `activeTab: 'discovery' | 'insights'`, `prefillUsername: string | null`.
- Passes `prefillUsername` to `InsightsTab` and clears it after one render.
- Passes `onViewInsights(username)` to `DiscoveryTab`.

**`DiscoveryTab.jsx`**
- Inputs: `usernames` (textarea, comma-separated), `hashtag` (optional), `minFollowers`, `maxFollowers`, `postType` (All/Images/Videos/Reels — client-side filter on results).
- "Scan Profiles" button. Disabled when both `usernames` and `hashtag` are empty.
- Renders `SkeletonCard` × 6 during load.
- Renders grid of `InfluencerCard`. Per-result errors render as `ErrorState` inside a card slot.

**`InfluencerCard.jsx`**
- Props: `profile`, `onViewInsights`.
- Circular avatar, name + `@username` + verified badge (lucide `BadgeCheck`).
- 2-line truncated bio.
- Stat pills: Followers · Posts · ER (note: ER may show "—" since discovery doesn't fetch posts).
- "Region: Not publicly available" small italic note.
- Gradient "View Insights" button → `onViewInsights(profile.username)`.

**`InsightsTab.jsx`**
- Single input accepting username OR full URL → `extractUsername` normalizes.
- "Get Insights" button.
- Auto-fires on mount if `prefillUsername` is set.
- Layout: `ProfileHeader`, then `MetricCard` grid (8 cards), then `PostsGrid`.

**`MetricCard.jsx`**
- Props: `icon`, `label`, `value`, `hint?`.
- Gradient border appears on hover via `::before` pseudo-element with `mask`.

**`PostsGrid.jsx`**
- 3-column responsive grid.
- Each tile: thumbnail with hover overlay showing likes/comments/views + post-type badge.
- Click opens `postUrl` in new tab.

**`ErrorState.jsx`**
- Props: `error: string` (the code), `message: string`.
- Maps codes to icons (lucide `Lock` for private, `SearchX` for not_found, `Timer` for rate_limited, `WifiOff` for network_error, `ShieldAlert` for login_wall).

### `extractUsername` rules

- `"cristiano"` → `"cristiano"`
- `"@cristiano"` → `"cristiano"`
- `"https://instagram.com/cristiano"` → `"cristiano"`
- `"https://www.instagram.com/cristiano/"` → `"cristiano"`
- `"https://instagram.com/cristiano/?utm=..."` → `"cristiano"`
- Strip leading `@`, strip protocol/host, strip trailing slash, strip query string.

### Disclaimer

A persistent footer line on both tabs:
> "Data shown is publicly visible only. Shares, saves, impressions, reach, and region require official Instagram API access with account owner authorization."

## Error handling matrix

| Backend `error` code | User-facing message                                                                          |
|----------------------|----------------------------------------------------------------------------------------------|
| `private_account`    | This account is private. Only public accounts can be analyzed.                               |
| `not_found`          | No Instagram account found with this username.                                               |
| `rate_limited`       | Instagram is rate limiting requests. Please wait 60 seconds and try again.                   |
| `login_wall`         | Instagram is requiring login to view this content. Public scraping has limits.               |
| `network_error`      | Connection failed. Please check your internet connection.                                    |
| (empty posts)        | No posts found on this profile.                                                              |

## Out-of-scope (explicitly)

- Authentication, sessions, cookies, login.
- Proxy rotation, residential IPs, anti-detect browser hardening.
- Persistence (DB, disk cache, localStorage of results).
- Pagination beyond the initially-visible posts grid.
- Real-time updates, websockets, polling.
- Comparison views, history, exports.

## Legal note

Instagram's Terms of Service prohibit automated scraping. This tool is built as a functional prototype for educational purposes. The README must call this out explicitly along with the public-data limitations.

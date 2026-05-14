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

function extractCount(text, label) {
  // Matches "16.4K followers", "1,171 posts", "0 following" etc.
  const re = new RegExp(`([0-9][0-9.,]*\\s*[KMB]?)\\s+${label}\\b`, 'i');
  const m = text.match(re);
  return m?.[1] || null;
}

function extractBio(headerText) {
  // <header> innerText is delimited by newlines:
  //   username
  //   fullName
  //   N posts
  //   N followers
  //   N following
  //   <bio lines...>
  // Take everything after the "following" line.
  const followingLine = headerText.match(/\n[^\n]*\bfollowing\b[^\n]*/i);
  if (!followingLine) return null;
  const idx = followingLine.index + followingLine[0].length;
  const bio = headerText.slice(idx).trim();
  return bio || null;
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

  try { await page.waitForLoadState('networkidle', { timeout: 4000 }); } catch {}
  await randomDelay(400, 900);

  if (await detectLoginWall(page)) {
    return { ok: false, error: 'login_wall', message: 'Instagram is requiring login.' };
  }
  if (await detectPrivate(page)) {
    return { ok: false, error: 'private_account', message: 'Account is private.' };
  }

  const ogTitle = await readMeta(page, 'og:title');
  const ogDescription = await readMeta(page, 'og:description');
  const ogImage = await readMeta(page, 'og:image');

  // og:title: "Full Name (@username) • Instagram photos and videos"
  const titleMatch = (ogTitle || '').match(/^(.*?)\s*\(@([^)]+)\)/);
  const fullName = titleMatch?.[1]?.trim() || null;
  const resolvedUsername = titleMatch?.[2] || username;

  // Live rendered <header> text is the most reliable source for counts and bio.
  // og:description is often stale (saw "16K Followers, 1 Following" while live was 16.4K/0).
  const headerText = await page.locator('header').innerText().catch(() => '');

  let followersRaw = extractCount(headerText, 'followers');
  let followingRaw = extractCount(headerText, 'following');
  let postsRaw = extractCount(headerText, 'posts?');

  // Fall back to og:description if the live header didn't yield anything.
  if (!followersRaw && ogDescription) {
    followersRaw = extractCount(ogDescription, 'Followers');
    followingRaw = followingRaw || extractCount(ogDescription, 'Following');
    postsRaw = postsRaw || extractCount(ogDescription, 'Posts?');
  }

  const bio = extractBio(headerText);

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
      followers: parseShorthand(followersRaw),
      following: parseShorthand(followingRaw),
      postsCount: parseShorthand(postsRaw),
      isVerified,
      externalUrl,
      category: null,
    },
  };
}

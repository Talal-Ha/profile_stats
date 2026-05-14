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

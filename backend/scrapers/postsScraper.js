import { parseShorthand } from './parsers.js';
import { randomDelay } from './browser.js';

async function scrollToLoadPosts(page, target) {
  let lastCount = 0;
  let staleRounds = 0;
  for (let i = 0; i < 12; i++) {
    const count = await page
      .$$eval('main article a[href*="/p/"], main article a[href*="/reel/"]', (els) => els.length)
      .catch(() => 0);
    if (count >= target) return;
    if (count === lastCount) {
      staleRounds++;
      if (staleRounds >= 2) return; // page won't load more
    } else {
      staleRounds = 0;
      lastCount = count;
    }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await new Promise((r) => setTimeout(r, 1500));
  }
}

export async function scrapePosts(page, limit = 50) {
  await randomDelay(1000, 2000);
  if (limit > 12) await scrollToLoadPosts(page, limit);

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

function parsePostMeta(ogDescription) {
  if (!ogDescription) return { likes: null, comments: null, views: null };
  const likes = ogDescription.match(/([0-9][0-9.,]*\s*[KMB]?)\s+likes?/i);
  const comments = ogDescription.match(/([0-9][0-9.,]*\s*[KMB]?)\s+comments?/i);
  const views = ogDescription.match(/([0-9][0-9.,]*\s*[KMB]?)\s+views?/i);
  return {
    likes: parseShorthand(likes?.[1]),
    comments: parseShorthand(comments?.[1]),
    views: parseShorthand(views?.[1]),
  };
}

export async function scrapePostDetail(page, postUrl) {
  try {
    await page.goto(postUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
  } catch {
    return { likes: null, comments: null, views: null, error: 'network_error' };
  }
  try { await page.waitForLoadState('networkidle', { timeout: 8000 }); } catch {}
  if (page.url().includes('/accounts/login')) {
    return { likes: null, comments: null, views: null, error: 'login_wall' };
  }
  const ogDescription = await page
    .$eval('meta[property="og:description"]', (el) => el.getAttribute('content'))
    .catch(() => null);
  return parsePostMeta(ogDescription);
}

export async function enrichPostsWithDetails(page, posts, onProgress) {
  for (let i = 0; i < posts.length; i++) {
    if (i > 0) await randomDelay(2000, 3500);
    const detail = await scrapePostDetail(page, posts[i].postUrl);
    posts[i].likes = detail.likes;
    posts[i].comments = detail.comments;
    if (detail.views != null) posts[i].views = detail.views;
    if (onProgress) onProgress(i + 1, posts.length);
  }
  return posts;
}

export function computeAggregates(posts, followers) {
  const withLikes = posts.filter((p) => p.likes != null);
  const totalLikes = withLikes.reduce((s, p) => s + p.likes, 0);
  const totalComments = posts.reduce((s, p) => s + (p.comments || 0), 0);
  const totalViews = posts.reduce((s, p) => s + (p.views || 0), 0);
  const denom = withLikes.length || posts.length || 1;
  const avgLikesPerPost = Math.round(totalLikes / denom);
  const avgCommentsPerPost = Math.round(totalComments / denom);
  // Engagement rate = (avgLikes + avgComments) / followers * 100
  const engagementRate =
    followers && followers > 0 && withLikes.length > 0
      ? Number((((avgLikesPerPost + avgCommentsPerPost) / followers) * 100).toFixed(2))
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
    postsWithLikes: withLikes.length,
  };
}

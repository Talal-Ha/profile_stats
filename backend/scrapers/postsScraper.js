import { parseShorthand } from './parsers.js';
import { randomDelay } from './browser.js';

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

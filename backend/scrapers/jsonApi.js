// Uses Instagram's internal JSON APIs (the same ones the official web app
// uses). Two endpoints:
//   1. /api/v1/users/web_profile_info/?username=X
//      → profile fields + business_address_json + first 12 posts inline.
//      Reliably works without auth.
//   2. /api/v1/feed/user/{user_id}/?count=30&max_id={cursor}
//      → paginated post list. Returns up to 12 items per call + next_max_id.
//      Works without auth but is more aggressively rate-limited than #1.
//
// Strategy: always read profile + 12 posts from web_profile_info (the safe
// path). If the caller asked for more posts, paginate via the feed endpoint,
// catching 401/429 silently and returning what we already have.

const IG_APP_ID = '936619743392459';

function mapMediaTypeNum(media_type) {
  if (media_type === 8) return 'carousel';
  if (media_type === 2) return 'video';
  return 'image';
}

function typeFromFeed(item) {
  if (item.product_type === 'clips') return 'reel';
  return mapMediaTypeNum(item.media_type);
}

function typeFromWeb(node) {
  if (node.product_type === 'clips') return 'reel';
  if (node.__typename === 'GraphSidecar') return 'carousel';
  if (node.is_video) return 'video';
  return 'image';
}

function mapFeedItem(item) {
  const type = typeFromFeed(item);
  const isVideoish = type === 'video' || type === 'reel';
  const path = isVideoish ? `/reel/${item.code}/` : `/p/${item.code}/`;
  const thumb = item.image_versions2?.candidates?.[0]?.url
    || item.carousel_media?.[0]?.image_versions2?.candidates?.[0]?.url
    || null;
  return {
    postUrl: `https://www.instagram.com${path}`,
    thumbnailUrl: thumb,
    captionSnippet: (item.caption?.text || '').slice(0, 100) || null,
    type,
    likes: item.like_count ?? null,
    comments: item.comment_count ?? null,
    views: isVideoish ? (item.play_count ?? item.ig_play_count ?? item.view_count ?? null) : null,
    timestamp: item.taken_at ? item.taken_at * 1000 : null,
    _id: item.pk || item.id, // for dedup vs web_profile_info posts
  };
}

function mapWebPost(node) {
  const type = typeFromWeb(node);
  const isVideoish = type === 'video' || type === 'reel';
  const path = isVideoish ? `/reel/${node.shortcode}/` : `/p/${node.shortcode}/`;
  const caption = node.edge_media_to_caption?.edges?.[0]?.node?.text || '';
  return {
    postUrl: `https://www.instagram.com${path}`,
    thumbnailUrl: node.thumbnail_src || node.display_url || null,
    captionSnippet: caption.slice(0, 100) || null,
    type,
    likes: node.edge_liked_by?.count ?? node.edge_media_preview_like?.count ?? null,
    comments: node.edge_media_to_comment?.count ?? null,
    views: isVideoish ? (node.video_view_count ?? null) : null,
    timestamp: node.taken_at_timestamp ? node.taken_at_timestamp * 1000 : null,
    _id: node.id,
  };
}

function parseAddress(business_address_json) {
  if (!business_address_json) return null;
  try {
    const data = typeof business_address_json === 'string'
      ? JSON.parse(business_address_json)
      : business_address_json;
    return data.city_name || null;
  } catch {
    return null;
  }
}

function shapeProfile(user) {
  return {
    username: user.username,
    fullName: user.full_name || null,
    bio: user.biography || null,
    profilePicUrl: user.profile_pic_url_hd || user.profile_pic_url || null,
    followers: user.edge_followed_by?.count ?? null,
    following: user.edge_follow?.count ?? null,
    postsCount: user.edge_owner_to_timeline_media?.count ?? null,
    isVerified: !!user.is_verified,
    externalUrl: user.external_url || null,
    category: user.business_category_name || user.category_name || null,
    accountBasedIn: parseAddress(user.business_address_json),
    isBusiness: !!user.is_business_account,
    isPrivate: !!user.is_private,
    userId: user.id || null,
  };
}

async function fetchProfileAndInitialPosts(page, username) {
  let response;
  try {
    response = await page.goto(`https://www.instagram.com/${encodeURIComponent(username)}/`, {
      waitUntil: 'domcontentloaded',
      timeout: 15000,
    });
  } catch (e) {
    return { ok: false, error: 'network_error', message: String(e.message || e) };
  }
  if (response?.status() === 404) return { ok: false, error: 'not_found', message: 'HTTP 404' };
  if (response?.status() === 429) return { ok: false, error: 'rate_limited', message: 'HTTP 429' };

  let apiRes;
  try {
    apiRes = await page.request.get(
      `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`,
      { headers: { 'x-ig-app-id': IG_APP_ID, accept: 'application/json' } }
    );
  } catch (e) {
    return { ok: false, error: 'network_error', message: String(e.message || e) };
  }

  const status = apiRes.status();
  if (status === 404) return { ok: false, error: 'not_found', message: 'Account not found.' };
  if (status === 429) return { ok: false, error: 'rate_limited', message: 'Instagram has rate-limited your IP. Wait a few minutes and try again.' };
  if (status === 401 || status === 403) {
    // Instagram often returns 401 with body {"message":"Please wait a few minutes...","require_login":true}
    // when the IP has been making too many requests. Treat as rate_limited (the recovery is the same: wait).
    let body = '';
    try { body = await apiRes.text(); } catch {}
    const looksRateLimited = /please wait|few minutes|require_login/i.test(body);
    return {
      ok: false,
      error: looksRateLimited ? 'rate_limited' : 'login_wall',
      message: looksRateLimited
        ? 'Instagram has rate-limited your IP. Wait a few minutes and try again.'
        : 'Instagram is requiring login for this profile.',
    };
  }
  if (status >= 500) return { ok: false, error: 'network_error', message: `Instagram server error (${status}).` };

  let json;
  try { json = await apiRes.json(); }
  catch { return { ok: false, error: 'rate_limited', message: 'Instagram returned non-JSON (likely a rate-limit notice). Wait a few minutes.' }; }

  const user = json?.data?.user;
  if (!user) return { ok: false, error: 'not_found', message: 'User not in response.' };
  if (user.is_private) return { ok: false, error: 'private_account', message: 'Account is private.' };

  const profile = shapeProfile(user);
  const initialPosts = (user.edge_owner_to_timeline_media?.edges || []).map((e) => mapWebPost(e.node));
  return { ok: true, profile, initialPosts };
}

async function fetchFeedPage(page, userId, maxId = null) {
  const url = new URL(`https://www.instagram.com/api/v1/feed/user/${userId}/`);
  url.searchParams.set('count', '30');
  if (maxId) url.searchParams.set('max_id', maxId);
  try {
    const r = await page.request.get(url.toString(), {
      headers: { 'x-ig-app-id': IG_APP_ID, accept: 'application/json' },
    });
    if (r.status() >= 400) {
      return { ok: false, status: r.status() };
    }
    const json = await r.json();
    return {
      ok: true,
      items: (json.items || []).map(mapFeedItem),
      nextMaxId: json.next_max_id || null,
      hasMore: !!json.more_available,
    };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export async function fetchProfileViaJsonApi(page, username, { targetPosts = 30 } = {}) {
  const result = await fetchProfileAndInitialPosts(page, username);
  if (!result.ok) return result;

  const { profile, initialPosts } = result;
  const posts = [...initialPosts];

  // If the caller wants more than the inline 12, try paginating via feed.
  // Tolerate failures (rate limit) — we already have 12 good posts.
  if (targetPosts > posts.length && profile.userId) {
    // Use the last (oldest) initial post's id as the cursor for the next page.
    let maxId = posts.length ? `${posts[posts.length - 1]._id}_${profile.userId}` : null;
    let attempts = 0;
    const seen = new Set(posts.map((p) => p._id));

    while (posts.length < targetPosts && attempts < 4) {
      attempts++;
      const fp = await fetchFeedPage(page, profile.userId, maxId);
      if (!fp.ok || !fp.items?.length) break;
      for (const item of fp.items) {
        if (!seen.has(item._id)) {
          seen.add(item._id);
          posts.push(item);
        }
      }
      if (!fp.hasMore || !fp.nextMaxId) break;
      maxId = fp.nextMaxId;
      await new Promise((r) => setTimeout(r, 600 + Math.random() * 600));
    }
  }

  // Strip internal _id field before returning.
  const cleanPosts = posts.slice(0, targetPosts).map(({ _id, ...rest }) => rest);
  return { ok: true, profile, posts: cleanPosts };
}

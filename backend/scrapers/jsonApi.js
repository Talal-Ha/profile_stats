// Uses Instagram's internal JSON API at /api/v1/users/web_profile_info/.
// This endpoint backs the public profile page itself, so it returns the same
// data Instagram serves to non-logged-in viewers — but as structured JSON
// (with exact counts, video views, and business address) instead of stale
// og:meta tags.
//
// Why this is preferred over HTML scraping:
//   - exact follower/following/post counts (16,427 vs "16K")
//   - video_view_count per post (not exposed anywhere in HTML anymore)
//   - business_address_json gives the "Account based in" city
//   - one request returns 12 posts with all metrics → no per-post navigation
//
// Caveat: this is an undocumented internal endpoint. Instagram can change or
// gate it at any time. If it returns an error envelope or HTML, we surface
// a typed error.

const IG_APP_ID = '936619743392459'; // The x-ig-app-id header Instagram's web client sends.

function mapPost(node, ownerUsername) {
  const isVideo = !!node.is_video;
  const isClip = node.product_type === 'clips';
  const isCarousel = node.__typename === 'GraphSidecar' || node.product_type === 'carousel';
  const type = isClip ? 'reel' : isCarousel ? 'carousel' : isVideo ? 'video' : 'image';
  const caption = node.edge_media_to_caption?.edges?.[0]?.node?.text || '';
  const path = isClip || isVideo ? `/reel/${node.shortcode}/` : `/p/${node.shortcode}/`;
  return {
    postUrl: `https://www.instagram.com${path}`,
    thumbnailUrl: node.thumbnail_src || node.display_url || null,
    captionSnippet: caption.slice(0, 100) || null,
    type,
    likes: node.edge_liked_by?.count ?? node.edge_media_preview_like?.count ?? null,
    comments: node.edge_media_to_comment?.count ?? null,
    views: isVideo ? (node.video_view_count ?? null) : null,
    timestamp: node.taken_at_timestamp ? node.taken_at_timestamp * 1000 : null,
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

function shapeUser(user) {
  const media = user.edge_owner_to_timeline_media || {};
  const posts = (media.edges || []).map((e) => mapPost(e.node, user.username));
  const profile = {
    username: user.username,
    fullName: user.full_name || null,
    bio: user.biography || null,
    profilePicUrl: user.profile_pic_url_hd || user.profile_pic_url || null,
    followers: user.edge_followed_by?.count ?? null,
    following: user.edge_follow?.count ?? null,
    postsCount: media.count ?? null,
    isVerified: !!user.is_verified,
    externalUrl: user.external_url || null,
    category: user.business_category_name || user.category_name || null,
    accountBasedIn: parseAddress(user.business_address_json),
    isBusiness: !!user.is_business_account,
    isPrivate: !!user.is_private,
  };
  return { profile, posts };
}

export async function fetchProfileViaJsonApi(page, username) {
  // We need cookies + a session, so visit the profile page first.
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

  // Now hit the JSON API. page.request inherits cookies + UA from the context.
  let apiRes;
  try {
    apiRes = await page.request.get(
      `https://www.instagram.com/api/v1/users/web_profile_info/?username=${encodeURIComponent(username)}`,
      { headers: { 'x-ig-app-id': IG_APP_ID, accept: 'application/json' } }
    );
  } catch (e) {
    return { ok: false, error: 'network_error', message: String(e.message || e) };
  }

  if (apiRes.status() === 404) return { ok: false, error: 'not_found', message: 'API 404' };
  if (apiRes.status() === 429) return { ok: false, error: 'rate_limited', message: 'API 429' };
  if (apiRes.status() === 401 || apiRes.status() === 403) {
    return { ok: false, error: 'login_wall', message: `API ${apiRes.status()}` };
  }
  if (apiRes.status() >= 500) {
    return { ok: false, error: 'network_error', message: `API ${apiRes.status()}` };
  }

  let json;
  try {
    json = await apiRes.json();
  } catch {
    // Got HTML instead of JSON → login wall or rate limited
    return { ok: false, error: 'login_wall', message: 'Non-JSON response (likely login wall).' };
  }

  const user = json?.data?.user;
  if (!user) return { ok: false, error: 'not_found', message: 'User not in response.' };
  if (user.is_private) return { ok: false, error: 'private_account', message: 'Account is private.' };

  const { profile, posts } = shapeUser(user);
  return { ok: true, profile, posts };
}

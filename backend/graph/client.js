// Wrapper around Instagram Graph API Business Discovery.
// Used when IG_ACCESS_TOKEN + IG_USER_ID env vars are set; otherwise the
// caller falls back to scraping. Business Discovery only works when:
//   - the querying account (IG_USER_ID) is a Business/Creator account, AND
//   - the target account being queried is also Business/Creator.

const PROFILE_FIELDS = [
  'biography',
  'followers_count',
  'follows_count',
  'media_count',
  'name',
  'profile_picture_url',
  'username',
  'website',
].join(',');

const MEDIA_FIELDS = [
  'id',
  'caption',
  'media_type',
  'media_url',
  'thumbnail_url',
  'permalink',
  'timestamp',
  'like_count',
  'comments_count',
].join(',');

function mapMediaType(t) {
  if (t === 'VIDEO') return 'video';
  if (t === 'CAROUSEL_ALBUM') return 'carousel';
  return 'image';
}

export function makeGraphClient({ accessToken, igUserId, apiVersion = 'v18.0' }) {
  if (!accessToken || !igUserId) return null;
  const base = `https://graph.facebook.com/${apiVersion}`;

  async function call(path, params = {}) {
    const url = new URL(`${base}${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set('access_token', accessToken);
    const res = await fetch(url);
    return res.json();
  }

  function classifyError(err) {
    if (!err) return 'network_error';
    if (err.code === 190) return 'token_invalid';
    if ([4, 17, 32, 613].includes(err.code)) return 'rate_limited';
    if (err.code === 200) return 'permissions';
    if (err.code === 100) return 'not_found';
    return 'network_error';
  }

  function shape(bd) {
    const profile = {
      username: bd.username,
      fullName: bd.name || null,
      bio: bd.biography || null,
      profilePicUrl: bd.profile_picture_url || null,
      followers: bd.followers_count ?? null,
      following: bd.follows_count ?? null,
      postsCount: bd.media_count ?? null,
      isVerified: null,
      externalUrl: bd.website || null,
      category: null,
    };
    const posts = (bd.media?.data || []).map((m) => ({
      postUrl: m.permalink,
      thumbnailUrl: m.thumbnail_url || m.media_url || null,
      captionSnippet: (m.caption || '').slice(0, 100) || null,
      type: mapMediaType(m.media_type),
      likes: m.like_count ?? null,
      comments: m.comments_count ?? null,
      views: null,
      timestamp: m.timestamp || null,
    }));
    return { profile, posts };
  }

  async function getProfileOnly(targetUsername) {
    const fields = `business_discovery.username(${targetUsername}){${PROFILE_FIELDS}}`;
    const out = await call(`/${igUserId}`, { fields });
    if (out.error) {
      return { ok: false, error: classifyError(out.error), message: out.error.message };
    }
    if (!out.business_discovery) {
      return { ok: false, error: 'not_found', message: 'Target is not a Business/Creator account, or does not exist.' };
    }
    const { profile } = shape(out.business_discovery);
    return { ok: true, profile };
  }

  async function getProfileAndMedia(targetUsername, mediaLimit = 50) {
    const fields = `business_discovery.username(${targetUsername}){${PROFILE_FIELDS},media.limit(${mediaLimit}){${MEDIA_FIELDS}}}`;
    const out = await call(`/${igUserId}`, { fields });
    if (out.error) {
      return { ok: false, error: classifyError(out.error), message: out.error.message };
    }
    if (!out.business_discovery) {
      return { ok: false, error: 'not_found', message: 'Target is not a Business/Creator account, or does not exist.' };
    }
    const { profile, posts } = shape(out.business_discovery);
    return { ok: true, profile, posts };
  }

  async function healthCheck() {
    const out = await call(`/${igUserId}`, { fields: 'username' });
    if (out.error) return { ok: false, error: classifyError(out.error), message: out.error.message };
    return { ok: true, igUsername: out.username };
  }

  return { getProfileOnly, getProfileAndMedia, healthCheck, enabled: true };
}

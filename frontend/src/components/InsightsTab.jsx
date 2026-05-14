import { useEffect, useState } from 'react';
import { Search, Heart, MessageCircle, Eye, BarChart3, TrendingUp, Hash, Trophy, Activity } from 'lucide-react';
import { insights } from '../api.js';
import { extractUsername } from '../utils/extractUsername.js';
import ProfileHeader from './ProfileHeader.jsx';
import MetricCard from './MetricCard.jsx';
import PostsGrid from './PostsGrid.jsx';
import ErrorState from './ErrorState.jsx';

function fmt(n) {
  if (n == null) return '—';
  return new Intl.NumberFormat().format(n);
}

export default function InsightsTab({ prefillUsername, onPrefillConsumed }) {
  const [input, setInput] = useState(prefillUsername || '');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  async function run(username) {
    const u = extractUsername(username);
    if (!u) {
      setError({ error: 'bad_request', message: 'Enter a username or profile URL.' });
      return;
    }
    setError(null);
    setLoading(true);
    setData(null);
    const res = await insights(u);
    setLoading(false);
    if (!res.ok) {
      setError({ error: res.error, message: res.message });
      return;
    }
    setData(res);
  }

  useEffect(() => {
    if (prefillUsername) {
      setInput(prefillUsername);
      run(prefillUsername);
      onPrefillConsumed?.();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillUsername]);

  return (
    <div>
      <div className="rounded-2xl bg-surface border border-white/5 p-5 flex flex-col sm:flex-row gap-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && run(input)}
          placeholder="Instagram username or profile URL"
          className="flex-1 rounded-xl bg-base border border-white/10 px-4 py-3 outline-none focus:border-ig-pink"
        />
        <button
          disabled={loading}
          onClick={() => run(input)}
          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-semibold bg-ig-gradient disabled:opacity-50"
        >
          <Search className="w-4 h-4" />
          {loading ? 'Loading…' : 'Get Insights'}
        </button>
      </div>

      {error && <div className="mt-6"><ErrorState error={error.error} message={error.message} /></div>}

      {loading && (
        <div className="mt-6 space-y-4">
          <div className="h-40 rounded-2xl bg-surface border border-white/5 animate-pulse" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[0,1,2,3,4,5,6,7].map((i) => <div key={i} className="h-28 rounded-2xl bg-surface border border-white/5 animate-pulse" />)}
          </div>
        </div>
      )}

      {data && (
        <div className="mt-6 space-y-6">
          <ProfileHeader profile={data.profile} engagementRate={data.metrics.engagementRate} />

          <div>
            <h3 className="font-heading text-lg font-semibold mb-3">Aggregated Post Metrics</h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <MetricCard icon={Heart} label="Total Likes" value={fmt(data.metrics.totalLikes)} />
              <MetricCard icon={MessageCircle} label="Total Comments" value={fmt(data.metrics.totalComments)} />
              <MetricCard icon={Eye} label="Total Video Views" value={fmt(data.metrics.totalViews)} />
              <MetricCard icon={BarChart3} label="Avg Likes / Post" value={fmt(data.metrics.avgLikesPerPost)} />
              <MetricCard icon={Activity} label="Avg Comments / Post" value={fmt(data.metrics.avgCommentsPerPost)} />
              <MetricCard icon={TrendingUp} label="Engagement Rate" value={data.metrics.engagementRate == null ? '—' : `${data.metrics.engagementRate}%`} />
              <MetricCard icon={Hash} label="Posts Scraped" value={fmt(data.metrics.postsScraped)} />
              <MetricCard icon={Trophy} label="Top Post" value={data.metrics.topPost ? fmt(data.metrics.topPost.likes) : '—'} hint="Highest likes">
                {data.metrics.topPost?.thumbnailUrl && (
                  <a href={data.metrics.topPost.postUrl} target="_blank" rel="noreferrer"
                     className="mt-3 block aspect-video rounded-lg overflow-hidden bg-base">
                    <img src={data.metrics.topPost.thumbnailUrl} alt="" referrerPolicy="no-referrer"
                         className="w-full h-full object-cover" />
                  </a>
                )}
              </MetricCard>
            </div>
          </div>

          <div>
            <h3 className="font-heading text-lg font-semibold mb-3">Posts</h3>
            <PostsGrid posts={data.posts} />
          </div>
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { Search, Filter } from 'lucide-react';
import { discover } from '../api.js';
import InfluencerCard from './InfluencerCard.jsx';
import SkeletonCard from './SkeletonCard.jsx';
import ErrorState from './ErrorState.jsx';

const POST_TYPES = ['All', 'Images', 'Videos', 'Reels'];

export default function DiscoveryTab({ onViewInsights }) {
  const [usernamesRaw, setUsernamesRaw] = useState('');
  const [hashtag, setHashtag] = useState('');
  const [minF, setMinF] = useState('');
  const [maxF, setMaxF] = useState('');
  const [postType, setPostType] = useState('All');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [topError, setTopError] = useState(null);

  async function onScan() {
    const usernames = usernamesRaw.split(',').map((s) => s.trim()).filter(Boolean);
    if (!usernames.length && !hashtag) {
      setTopError({ error: 'bad_request', message: 'Enter at least one username or a hashtag.' });
      return;
    }
    setTopError(null);
    setLoading(true);
    setResults(null);
    const body = {
      usernames,
      hashtag: hashtag || null,
      minFollowers: minF ? Number(minF) : null,
      maxFollowers: maxF ? Number(maxF) : null,
    };
    const res = await discover(body);
    setLoading(false);
    if (!res.ok) {
      setTopError({ error: res.error, message: res.message });
      return;
    }
    setResults(res.results);
  }

  return (
    <div>
      <div className="rounded-2xl bg-surface border border-white/5 p-5">
        <label className="block text-xs uppercase text-white/50 mb-2">Usernames (comma-separated)</label>
        <textarea
          value={usernamesRaw}
          onChange={(e) => setUsernamesRaw(e.target.value)}
          placeholder="cristiano, leomessi, neymarjr"
          rows={2}
          className="w-full rounded-xl bg-base border border-white/10 px-4 py-3 outline-none focus:border-ig-pink"
        />
        <div className="mt-4 grid sm:grid-cols-2 gap-3">
          <input
            value={hashtag}
            onChange={(e) => setHashtag(e.target.value.replace(/^#/, ''))}
            placeholder="Optional hashtag (e.g. travel)"
            className="rounded-xl bg-base border border-white/10 px-4 py-3 outline-none focus:border-ig-pink"
          />
          <div className="flex gap-2 items-center">
            <Filter className="w-4 h-4 text-white/40" />
            <input
              type="number"
              value={minF}
              onChange={(e) => setMinF(e.target.value)}
              placeholder="Min followers"
              className="w-full rounded-xl bg-base border border-white/10 px-4 py-3 outline-none focus:border-ig-pink"
            />
            <input
              type="number"
              value={maxF}
              onChange={(e) => setMaxF(e.target.value)}
              placeholder="Max followers"
              className="w-full rounded-xl bg-base border border-white/10 px-4 py-3 outline-none focus:border-ig-pink"
            />
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex gap-2">
            {POST_TYPES.map((t) => (
              <button
                key={t}
                onClick={() => setPostType(t)}
                className={`px-3 py-1.5 rounded-full text-sm border ${postType === t ? 'bg-ig-gradient border-transparent' : 'border-white/10 text-white/70 hover:border-white/30'}`}
              >
                {t}
              </button>
            ))}
          </div>
          <button
            disabled={loading}
            onClick={onScan}
            className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-semibold bg-ig-gradient disabled:opacity-50"
          >
            <Search className="w-4 h-4" />
            {loading ? 'Scanning…' : 'Scan Profiles'}
          </button>
        </div>
      </div>

      {topError && <div className="mt-6"><ErrorState error={topError.error} message={topError.message} /></div>}

      {loading && (
        <div className="mt-6 grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {[0,1,2,3,4,5].map((i) => <SkeletonCard key={i} />)}
        </div>
      )}

      {results && (
        <div className="mt-6 grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((r, i) =>
            r.ok ? (
              <InfluencerCard key={r.username + i} profile={r.profile} onViewInsights={onViewInsights} />
            ) : (
              <ErrorState key={(r.username || r.hashtag || 'err') + i} compact error={r.error}
                          message={`${r.username ? '@'+r.username : '#'+r.hashtag}: ${r.message || ''}`} />
            )
          )}
          {results.length === 0 && (
            <div className="col-span-full text-white/50 text-sm">No matching profiles.</div>
          )}
        </div>
      )}
    </div>
  );
}

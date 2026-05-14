import { useState } from 'react';
import { Search } from 'lucide-react';
import { discover } from '../api.js';
import { extractUsername } from '../utils/extractUsername.js';
import InfluencerCard from './InfluencerCard.jsx';
import SkeletonCard from './SkeletonCard.jsx';
import ErrorState from './ErrorState.jsx';

export default function DiscoveryTab({ onViewInsights }) {
  const [usernamesRaw, setUsernamesRaw] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState(null);
  const [topError, setTopError] = useState(null);

  async function onScan() {
    const usernames = usernamesRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map(extractUsername)
      .filter(Boolean);

    if (!usernames.length) {
      setTopError({ error: 'bad_request', message: 'Enter at least one username or profile URL.' });
      return;
    }
    setTopError(null);
    setLoading(true);
    setResults(null);
    const res = await discover({ usernames });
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
        <label className="block text-xs uppercase text-white/50 mb-2">Usernames or URLs (comma-separated)</label>
        <textarea
          value={usernamesRaw}
          onChange={(e) => setUsernamesRaw(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onScan(); }}
          placeholder="cristiano, https://instagram.com/nasa, @neymarjr"
          rows={2}
          className="w-full rounded-xl bg-base border border-white/10 px-4 py-3 outline-none focus:border-ig-pink"
        />
        <div className="mt-4 flex justify-end">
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
              <ErrorState key={(r.username || 'err') + i} compact error={r.error}
                          message={`@${r.username}: ${r.message || ''}`} />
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

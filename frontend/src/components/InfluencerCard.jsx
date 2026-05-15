import { BadgeCheck, MapPin } from 'lucide-react';
import { imgProxy } from '../api.js';

function fmt(n) {
  if (n == null) return '—';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

export default function InfluencerCard({ profile, onViewInsights }) {
  const er = profile.engagementRate;
  return (
    <div className="gradient-border relative rounded-2xl bg-surface border border-white/5 p-5 flex flex-col">
      <div className="flex items-center gap-3">
        <img
          src={imgProxy(profile.profilePicUrl)}
          alt=""
          className="w-14 h-14 rounded-full object-cover bg-white/5"
          onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1 font-heading font-semibold truncate">
            <span className="truncate">{profile.fullName || profile.username}</span>
            {profile.isVerified && <BadgeCheck className="w-4 h-4 text-ig-pink shrink-0" />}
          </div>
          <div className="text-sm text-white/60 truncate">@{profile.username}</div>
        </div>
      </div>
      <p className="mt-3 text-sm text-white/70 line-clamp-2 min-h-[2.5rem]">
        {profile.bio || <span className="text-white/30">No bio</span>}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <span className="px-3 py-1 rounded-full bg-white/5 text-xs">
          <span className="text-white/50">Followers</span> <span className="font-medium">{fmt(profile.followers)}</span>
        </span>
        <span className="px-3 py-1 rounded-full bg-white/5 text-xs">
          <span className="text-white/50">Posts</span> <span className="font-medium">{fmt(profile.postsCount)}</span>
        </span>
        <span className="px-3 py-1 rounded-full bg-white/5 text-xs">
          <span className="text-white/50">ER</span> <span className="font-medium">{er == null ? '—' : `${er}%`}</span>
        </span>
      </div>
      {profile.accountBasedIn && (
        <div className="mt-3 inline-flex items-center gap-1 text-xs text-white/60">
          <MapPin className="w-3 h-3" /> {profile.accountBasedIn}
        </div>
      )}
      <button
        onClick={() => onViewInsights(profile.username)}
        className="mt-4 self-start rounded-full px-4 py-2 text-sm font-semibold bg-ig-gradient hover:opacity-90 transition"
      >
        View Insights
      </button>
    </div>
  );
}

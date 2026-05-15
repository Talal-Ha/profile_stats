import { BadgeCheck, ExternalLink, MapPin } from 'lucide-react';
import { imgProxy } from '../api.js';

function fmt(n) {
  if (n == null) return '—';
  return new Intl.NumberFormat().format(n);
}

export default function ProfileHeader({ profile, engagementRate }) {
  return (
    <div className="rounded-2xl bg-surface border border-white/5 p-6 flex flex-col sm:flex-row gap-6 items-center sm:items-start">
      <img
        src={imgProxy(profile.profilePicUrl)}
        alt=""
        className="w-28 h-28 rounded-full object-cover bg-white/5"
        onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }}
      />
      <div className="flex-1 text-center sm:text-left">
        <div className="flex items-center gap-2 justify-center sm:justify-start">
          <h2 className="font-heading text-2xl font-bold">{profile.fullName || profile.username}</h2>
          {profile.isVerified && <BadgeCheck className="w-5 h-5 text-ig-pink" />}
        </div>
        <div className="text-white/60">@{profile.username}</div>
        {profile.bio && <p className="mt-3 text-white/80 whitespace-pre-line">{profile.bio}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          {profile.externalUrl && (
            <a href={profile.externalUrl} target="_blank" rel="noreferrer"
               className="inline-flex items-center gap-1 text-sm gradient-text font-medium">
              {profile.externalUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')} <ExternalLink className="w-3 h-3" />
            </a>
          )}
          {profile.accountBasedIn && (
            <span className="inline-flex items-center gap-1 text-sm text-white/60">
              <MapPin className="w-3 h-3" /> {profile.accountBasedIn}
            </span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 justify-center sm:justify-start">
          <Stat label="Followers" value={fmt(profile.followers)} />
          <Stat label="Following" value={fmt(profile.following)} />
          <Stat label="Posts" value={fmt(profile.postsCount)} />
          <div className="inline-flex items-center justify-center rounded-full bg-ig-gradient px-5 py-2 text-base font-bold leading-none">
            ER {engagementRate == null ? '—' : `${engagementRate}%`}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <div className="font-heading font-bold text-lg leading-none">{value}</div>
      <div className="text-xs text-white/50 mt-1">{label}</div>
    </div>
  );
}

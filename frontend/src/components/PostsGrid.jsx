import { Heart, MessageCircle, Eye, Image as ImageIcon, Video, Film, Layers } from 'lucide-react';
import { imgProxy } from '../api.js';

const TYPE_ICON = { image: ImageIcon, video: Video, reel: Film, carousel: Layers };

function fmt(n) {
  if (n == null) return '—';
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

export default function PostsGrid({ posts }) {
  if (!posts?.length) {
    return <div className="text-white/50 text-sm p-6 rounded-2xl bg-surface border border-white/5">No posts found on this profile.</div>;
  }
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
      {posts.map((p) => {
        const TypeIcon = TYPE_ICON[p.type] || ImageIcon;
        return (
          <a
            key={p.postUrl}
            href={p.postUrl}
            target="_blank"
            rel="noreferrer"
            className="group relative aspect-square rounded-xl overflow-hidden bg-surface border border-white/5"
          >
            {p.thumbnailUrl ? (
              <img src={imgProxy(p.thumbnailUrl)} alt=""
                   className="w-full h-full object-cover"
                   onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            ) : (
              <div className="w-full h-full grid place-items-center text-white/30">
                <TypeIcon className="w-8 h-8" />
              </div>
            )}
            <div className="absolute top-2 right-2 px-2 py-0.5 text-[10px] uppercase tracking-wide rounded-full bg-black/60 backdrop-blur flex items-center gap-1">
              <TypeIcon className="w-3 h-3" /> {p.type}
            </div>
            <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-4 text-sm">
              <span className="flex items-center gap-1"><Heart className="w-4 h-4" /> {fmt(p.likes)}</span>
              <span className="flex items-center gap-1"><MessageCircle className="w-4 h-4" /> {fmt(p.comments)}</span>
              {p.views != null && <span className="flex items-center gap-1"><Eye className="w-4 h-4" /> {fmt(p.views)}</span>}
            </div>
          </a>
        );
      })}
    </div>
  );
}

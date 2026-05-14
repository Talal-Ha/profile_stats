export default function SkeletonCard() {
  return (
    <div className="rounded-2xl bg-surface border border-white/5 p-5 animate-pulse">
      <div className="flex items-center gap-3">
        <div className="w-14 h-14 rounded-full bg-white/10" />
        <div className="flex-1 space-y-2">
          <div className="h-3 w-2/3 bg-white/10 rounded" />
          <div className="h-3 w-1/3 bg-white/10 rounded" />
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <div className="h-3 w-full bg-white/10 rounded" />
        <div className="h-3 w-5/6 bg-white/10 rounded" />
      </div>
      <div className="mt-4 flex gap-2">
        <div className="h-7 w-20 bg-white/10 rounded-full" />
        <div className="h-7 w-16 bg-white/10 rounded-full" />
        <div className="h-7 w-24 bg-white/10 rounded-full" />
      </div>
    </div>
  );
}

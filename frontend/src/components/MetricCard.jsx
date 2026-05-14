import { Info } from 'lucide-react';

export default function MetricCard({ icon: Icon, label, value, hint, tooltip, children }) {
  return (
    <div className="gradient-border relative rounded-2xl bg-surface border border-white/5 p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-white/50">
          {label}
          {tooltip && (
            <span className="group/tip relative inline-flex">
              <Info className="w-3 h-3 text-white/30 hover:text-white/60 transition cursor-help" />
              <span className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-full mt-1 z-20 w-56 text-[11px] normal-case tracking-normal text-white/80 bg-black/90 border border-white/10 rounded-lg p-2 opacity-0 group-hover/tip:opacity-100 transition">
                {tooltip}
              </span>
            </span>
          )}
        </div>
        {Icon && <Icon className="w-4 h-4 text-ig-orange" />}
      </div>
      <div className="mt-2 font-heading text-3xl font-bold">{value}</div>
      {hint && <div className="mt-1 text-xs text-white/40">{hint}</div>}
      {children}
    </div>
  );
}

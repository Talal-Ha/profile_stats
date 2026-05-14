export default function MetricCard({ icon: Icon, label, value, hint, children }) {
  return (
    <div className="gradient-border relative rounded-2xl bg-surface border border-white/5 p-5">
      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-wide text-white/50">{label}</div>
        {Icon && <Icon className="w-4 h-4 text-ig-orange" />}
      </div>
      <div className="mt-2 font-heading text-3xl font-bold">{value}</div>
      {hint && <div className="mt-1 text-xs text-white/40">{hint}</div>}
      {children}
    </div>
  );
}

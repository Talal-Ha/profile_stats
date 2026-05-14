import { Lock, SearchX, Timer, WifiOff, ShieldAlert, AlertCircle } from 'lucide-react';
import { ERROR_MESSAGES } from '../api.js';

const ICONS = {
  private_account: Lock,
  not_found: SearchX,
  rate_limited: Timer,
  login_wall: ShieldAlert,
  network_error: WifiOff,
};

export default function ErrorState({ error, message, compact = false }) {
  const Icon = ICONS[error] || AlertCircle;
  const text = message || ERROR_MESSAGES[error] || 'Something went wrong.';
  return (
    <div className={`flex ${compact ? 'flex-row items-center gap-3 p-4' : 'flex-col items-center gap-3 p-8 text-center'} rounded-2xl bg-surface border border-white/5`}>
      <Icon className={compact ? 'w-5 h-5 text-ig-orange shrink-0' : 'w-10 h-10 text-ig-orange'} />
      <div className={compact ? 'text-sm text-white/80' : 'text-base text-white/80 max-w-sm'}>{text}</div>
    </div>
  );
}

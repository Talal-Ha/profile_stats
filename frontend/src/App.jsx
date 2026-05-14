import { useState } from 'react';
import { Compass, Sparkles } from 'lucide-react';
import DiscoveryTab from './components/DiscoveryTab.jsx';
import InsightsTab from './components/InsightsTab.jsx';

const TABS = [
  { id: 'discovery', label: 'Influencer Discovery', Icon: Compass },
  { id: 'insights', label: 'Account Insights', Icon: Sparkles },
];

export default function App() {
  const [active, setActive] = useState('discovery');
  const [prefillUsername, setPrefillUsername] = useState(null);

  function viewInsights(username) {
    setPrefillUsername(username);
    setActive('insights');
  }

  return (
    <div className="min-h-screen bg-base text-white">
      <header className="border-b border-white/5 sticky top-0 z-10 backdrop-blur bg-base/80">
        <div className="max-w-6xl mx-auto px-6 py-5 flex items-center justify-between">
          <div className="font-heading font-bold text-xl tracking-tight">
            <span className="gradient-text">Statgram</span>
            <span className="text-white/40 ml-2 text-sm font-body">Instagram Intelligence</span>
          </div>
        </div>
        <nav className="max-w-6xl mx-auto px-6 flex gap-1">
          {TABS.map(({ id, label, Icon }) => {
            const on = active === id;
            return (
              <button
                key={id}
                onClick={() => setActive(id)}
                className={`relative inline-flex items-center gap-2 px-4 py-3 text-sm font-medium transition ${on ? 'text-white' : 'text-white/50 hover:text-white/80'}`}
              >
                <Icon className="w-4 h-4" />
                {label}
                {on && <span className="absolute left-2 right-2 -bottom-px h-0.5 bg-ig-gradient rounded-full" />}
              </button>
            );
          })}
        </nav>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        <div key={active} className="animate-[fade_200ms_ease]">
          {active === 'discovery' && <DiscoveryTab onViewInsights={viewInsights} />}
          {active === 'insights' && (
            <InsightsTab
              prefillUsername={prefillUsername}
              onPrefillConsumed={() => setPrefillUsername(null)}
            />
          )}
        </div>
      </main>

      <footer className="max-w-6xl mx-auto px-6 py-8 text-xs text-white/40 leading-relaxed">
        Data shown is publicly visible only. Shares, saves, impressions, reach, and region require official Instagram API access with account owner authorization.
      </footer>

      <style>{`
        @keyframes fade {
          from { opacity: 0; transform: translateY(4px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}

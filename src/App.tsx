import { useEffect, useState } from 'react';
import { Eye, EyeOff, Maximize2, Minimize2 } from 'lucide-react';
import { SkeletonStage, type MirrorStats } from './components/SkeletonStage';
import { SKELETON_THEMES, type SkeletonThemeId } from './utils/skeletonRenderer';

function App() {
  const [themeId, setThemeId] = useState<SkeletonThemeId>('ivory');
  const [showBodyGhost, setShowBodyGhost] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [stats, setStats] = useState<MirrorStats>({ fps: 0, poses: 0, hands: 0 });

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  return (
    <main className="relative h-[100dvh] w-[100dvw] bg-[#05070c] overflow-hidden select-none text-slate-100">
      <SkeletonStage
        themeId={themeId}
        showBodyGhost={showBodyGhost}
        onStats={setStats}
      />

      {/* Minimal Top-Right Controls */}
      <header className="absolute top-3 right-3 z-20 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#090d16]/85 border border-slate-800 backdrop-blur-md">
        {(Object.values(SKELETON_THEMES)).map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={themeId === t.id}
            onClick={() => setThemeId(t.id)}
            className={`px-2.5 py-1 rounded text-xs font-mono transition ${
              themeId === t.id
                ? 'bg-slate-100 text-[#05070c] font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}

        <span className="w-px h-4 bg-slate-800 mx-0.5" aria-hidden="true" />

        <button
          type="button"
          aria-pressed={showBodyGhost}
          aria-label={showBodyGhost ? 'Hide faint camera ghost' : 'Show faint camera ghost'}
          onClick={() => setShowBodyGhost((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono transition ${
            showBodyGhost ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {showBodyGhost ? <Eye className="w-3.5 h-3.5" aria-hidden="true" /> : <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />}
          <span className="hidden sm:inline">Ghost</span>
        </button>

        <button
          type="button"
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          onClick={toggleFullscreen}
          className="p-1.5 rounded text-slate-400 hover:text-slate-200 transition"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" aria-hidden="true" /> : <Maximize2 className="w-4 h-4" aria-hidden="true" />}
        </button>
      </header>

      {/* Subtle Bottom-Left Telemetry */}
      <footer className="absolute bottom-3 left-3 z-20 pointer-events-none px-3 py-1 rounded-md bg-[#090d16]/80 border border-slate-800 font-mono text-[11px] text-slate-400 flex items-center gap-2.5">
        <span className="text-slate-200">{stats.fps} FPS</span>
        <span className="text-slate-700">|</span>
        <span>{stats.poses > 0 ? `${stats.poses} BODY` : 'STEP INTO FRAME'}</span>
        {stats.hands > 0 && (
          <>
            <span className="text-slate-700">|</span>
            <span className="text-sky-300">{stats.hands} HANDS</span>
          </>
        )}
      </footer>
    </main>
  );
}

export default App;


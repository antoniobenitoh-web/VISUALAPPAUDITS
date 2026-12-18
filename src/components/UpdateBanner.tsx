import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, X, Sparkles } from 'lucide-react';
import { SheetsService } from '../services/sheetsService';

export const UpdateBanner: React.FC = () => {
  const [availableVersion, setAvailableVersion] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const lastCheckRef = useRef<number>(0);

  const currentVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.4.2';

  const checkForUpdate = async () => {
    if (!navigator.onLine) return;
    const now = Date.now();
    if (now - lastCheckRef.current < 120_000) return; // máximo 1 comprobación cada 2 minutos
    lastCheckRef.current = now;

    try {
      const res = await fetch(`./version.json?t=${now}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const serverVersion = typeof data?.version === 'string' ? data.version.trim() : '';
      if (serverVersion && serverVersion !== currentVersion) {
        setAvailableVersion(serverVersion);
      }
    } catch {
      // Silencioso si no hay red o falla el fetch
    }
  };

  useEffect(() => {
    checkForUpdate();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const handleUpdateNow = async () => {
    setIsUpdating(true);
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.update();
        }
      }
      if ('caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((name) => caches.delete(name)));
      }
      if (navigator.onLine) {
        try {
          await SheetsService.refreshCatalogFromSheets();
        } catch {}
      }
      window.location.href = `${window.location.origin}${window.location.pathname}?v=${Date.now()}`;
    } catch {
      window.location.reload();
    }
  };

  if (!availableVersion || dismissed) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-1.5rem)] max-w-md animate-fadeIn">
      <div className="bg-[#072431] text-white border border-teal-400/40 rounded-2xl px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-[#00c4cc]" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-white leading-tight truncate">
              Nueva versión disponible (v{availableVersion})
            </p>
            <p className="text-[10px] text-teal-200/90 leading-tight truncate">
              Actualiza sin perder tu progreso guardado
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleUpdateNow}
            disabled={isUpdating}
            className="px-3 py-1.5 rounded-xl bg-[#009ca6] hover:bg-[#00b4bf] active:scale-95 text-white text-[11px] font-black flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60 shadow-sm"
          >
            <RefreshCw className={`w-3 h-3 ${isUpdating ? 'animate-spin' : ''}`} />
            <span>{isUpdating ? 'Actualizando...' : 'Actualizar'}</span>
          </button>
          {!isUpdating && (
            <button
              type="button"
              onClick={() => setDismissed(true)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
              title="Más tarde"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

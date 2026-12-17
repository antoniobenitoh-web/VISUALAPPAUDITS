import React, { useState } from 'react';
import { DbService } from '../services/dbService';
import { SheetsService } from '../services/sheetsService';
import { UserProfile } from '../types';
import {
  X,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  LogOut,
  User,
  Store,
  Smartphone,
  UploadCloud
} from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser?: UserProfile;
  assignedStoreName?: string;
  onLogout?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  assignedStoreName,
  onLogout
}) => {
  const [isUpdating, setIsUpdating] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!isOpen) return null;

  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.3.7';
  const pendingCount = DbService.getSyncQueue().length;

  const initials = (currentUser?.nombre || 'US')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || '')
    .join('');

  // Actualizar la aplicación limpiando service worker y caché para descargar la última versión
  const handleUpdateApp = async () => {
    setIsUpdating(true);
    setStatusMsg({ type: 'ok', text: 'Comprobando última versión disponible...' });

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
        } catch (e) {
          console.warn('Aviso al refrescar catálogos:', e);
        }
      }

      setStatusMsg({
        type: 'ok',
        text: '¡Aplicación actualizada! Reiniciando...'
      });

      setTimeout(() => {
        const refreshUrl = window.location.origin + window.location.pathname + '?v=' + Date.now();
        window.location.href = refreshUrl;
      }, 900);
    } catch (err) {
      console.error('Error durante la actualización:', err);
      setStatusMsg({
        type: 'err',
        text: 'Recargando la aplicación...'
      });
      setTimeout(() => {
        window.location.reload();
      }, 900);
    } finally {
      setIsUpdating(false);
    }
  };

  // Enviar reportes pendientes guardados sin conexión
  const handleSyncPending = async () => {
    setIsSyncing(true);
    setStatusMsg(null);
    try {
      const count = await SheetsService.processPendingQueue();
      setStatusMsg({
        type: 'ok',
        text: `Enviados ${count} ${count === 1 ? 'reporte pendiente' : 'reportes pendientes'}.`
      });
    } catch {
      setStatusMsg({
        type: 'err',
        text: 'No se pudieron enviar los reportes. Comprueba tu conexión.'
      });
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-2xl flex flex-col">
        {/* Cabecera corporativa limpia */}
        <div className="px-5 py-4 bg-gradient-to-r from-[#072431] via-[#104a60] to-[#0a3343] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center">
              <User className="w-4 h-4 text-[#00c4cc]" />
            </div>
            <h2 className="text-sm sm:text-base font-black tracking-tight">Mi Cuenta</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
            title="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Contenido */}
        <div className="p-5 space-y-4 bg-slate-50/50">
          {/* 1. Tarjeta de Cuenta de Usuario */}
          {currentUser && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#009ca6] to-[#104a60] text-white font-black text-sm flex items-center justify-center shrink-0 shadow-xs">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-slate-900 truncate">{currentUser.nombre}</p>
                  <p className="text-[11px] text-slate-500 truncate">{currentUser.email}</p>
                </div>
                <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-teal-50 text-[#009ca6] border border-teal-200/80 shrink-0">
                  {currentUser.rol}
                </span>
              </div>

              {assignedStoreName && (
                <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-600">
                  <Store className="w-3.5 h-3.5 text-[#009ca6] shrink-0" />
                  <span className="truncate font-semibold">{assignedStoreName}</span>
                </div>
              )}

              {onLogout && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLogout();
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 font-bold text-xs transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Cerrar sesión</span>
                </button>
              )}
            </div>
          )}

          {/* 2. Envío pendiente (solo visible si hay reportes pendientes sin sincronizar) */}
          {pendingCount > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-black text-amber-900 flex items-center gap-1.5">
                  <UploadCloud className="w-4 h-4 text-amber-600" />
                  Reportes sin enviar
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-200/70 text-amber-950 font-black text-[10px]">
                  {pendingCount} {pendingCount === 1 ? 'pendiente' : 'pendientes'}
                </span>
              </div>
              <button
                type="button"
                onClick={handleSyncPending}
                disabled={isSyncing}
                className="w-full py-2.5 px-3 bg-amber-600 hover:bg-amber-700 active:scale-[0.98] text-white font-black rounded-xl text-xs transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-xs"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Enviando...' : 'Enviar reportes pendientes'}</span>
              </button>
            </div>
          )}

          {/* 3. Actualizar Aplicación */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-[#009ca6]" />
                Versión de la app
              </span>
              <span className="text-xs font-black px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 font-mono">
                v{appVersion}
              </span>
            </div>

            <button
              type="button"
              onClick={handleUpdateApp}
              disabled={isUpdating}
              className="w-full py-3 px-4 bg-gradient-to-r from-[#009ca6] to-[#104a60] hover:brightness-110 active:scale-[0.98] text-white font-black rounded-xl shadow-md shadow-[#009ca6]/20 transition flex items-center justify-center gap-2 text-xs sm:text-sm cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isUpdating ? 'animate-spin' : ''}`} />
              <span>{isUpdating ? 'Actualizando...' : 'Actualizar aplicación'}</span>
            </button>
          </div>

          {/* Mensaje de estado */}
          {statusMsg && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              {statusMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span className="font-semibold leading-tight">{statusMsg.text}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

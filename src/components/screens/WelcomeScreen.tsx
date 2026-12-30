import React, { useState } from 'react';
import { StoreCenter, UserProfile } from '../../types';
import { AuthService } from '../../services/authService';
import { SheetsService } from '../../services/sheetsService';
import { DbService } from '../../services/dbService';
import { SaleslandLogo, XiaomiLogo } from '../SaleslandBrandLogos';
import { Lock, Eye, EyeOff, Loader2 } from 'lucide-react';

interface WelcomeScreenProps {
  currentUser: UserProfile;
  users: UserProfile[];
  onSelectUser: (user: UserProfile) => void;
  onCatalogSynced?: (users: UserProfile[], stores: StoreCenter[]) => void;
  onStart: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  currentUser,
  users,
  onSelectUser,
  onCatalogSynced,
  onStart
}) => {
  const hasSavedSession = AuthService.hasSavedActiveUser();
  const [username, setUsername] = useState(hasSavedSession ? (currentUser?.email || '') : '');
  const [password, setPassword] = useState(hasSavedSession ? (currentUser?.password || '') : '');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isCheckingUsers, setIsCheckingUsers] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCheckingUsers) return;
    setLoginError(null);

    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser) {
      setLoginError('Por favor introduce tu usuario o email');
      return;
    }

    const findUserInList = (list: UserProfile[]) =>
      list.find(
        u => u.email.toLowerCase() === cleanUser || u.nombre.toLowerCase() === cleanUser
      );

    // Buscar si existe en la lista de usuarios cargada de Google Sheets
    let matchedUser = findUserInList(users);

    // Si es un móvil nuevo y aún no han terminado de bajar los usuarios de Sheets, sincronizar antes de rechazar
    if (!matchedUser && navigator.onLine) {
      setIsCheckingUsers(true);
      try {
        const data = await SheetsService.refreshCatalogFromSheets();
        const freshUsers = data?.users && data.users.length > 0 ? data.users : DbService.getUsers();
        const freshStores = data?.stores && data.stores.length > 0 ? DbService.mergeBuiltInStores(data.stores) : DbService.getStores();
        onCatalogSynced?.(freshUsers, freshStores);
        matchedUser = findUserInList(freshUsers);
      } catch {
        // continuar con la lista local
      } finally {
        setIsCheckingUsers(false);
      }
    }

    if (matchedUser) {
      const uName = (matchedUser.nombre || '').toLowerCase();
      const uEmail = (matchedUser.email || '').toLowerCase();
      const isProtectedLeader =
        uName.includes('antonio') || uEmail.includes('antonio') ||
        uName.includes('ricardo') || uEmail.includes('ricardo') ||
        uName.includes('miguel') || uEmail.includes('miguel');

      const isFontanellaAlejandro = uEmail === 'mmfontanella2@salesland.net';

      // Exigir contraseña obligatoria si el usuario tiene contraseña configurada o es responsable (AM/GPV)
      if (isFontanellaAlejandro) {
        if (!password || password !== 'Alejandro123') {
          setLoginError('Contraseña incorrecta');
          return;
        }
        onSelectUser({ ...matchedUser, password: 'Alejandro123' });
      } else {
        if (matchedUser.password) {
          const expectedPass = isProtectedLeader && !matchedUser.password.endsWith('*')
            ? `${matchedUser.password}*`
            : matchedUser.password;
          if (!password || password !== expectedPass) {
            setLoginError('Contraseña incorrecta');
            return;
          }
        } else if (isProtectedLeader) {
          if (!password || !password.endsWith('*')) {
            setLoginError('Contraseña incorrecta');
            return;
          }
        }
        onSelectUser(matchedUser);
      }
    } else {
      setLoginError('Usuario no reconocido. Comprueba tu correo o contacta con tu responsable.');
      return;
    }

    onStart();
  };

  return (
    <div className="w-full min-h-[100dvh] flex items-center justify-center p-0 sm:p-6 md:p-8 bg-gradient-to-b from-[#041d27] via-[#07303e] to-[#031720]">
      
      {/* Contenedor Adaptativo: En móvil pantalla completa (100dvh), en PC tarjeta elegante y proporcionada (sin estirarse al 100vh) */}
      <div 
        className="w-full h-[100dvh] sm:h-auto sm:min-h-[620px] sm:max-h-[min(740px,90vh)] sm:max-w-[410px] flex flex-col justify-between p-6 xs:p-7 sm:p-8 bg-gradient-to-b from-[#084859] via-[#09576a] to-[#036074] text-white rounded-none sm:rounded-[32px] shadow-2xl relative overflow-hidden border-0 sm:border sm:border-white/15 transition-all"
      >
        
        {/* Ondas decorativas de fondo vectoriales como en el diseño de referencia */}
        <div className="absolute inset-0 pointer-events-none overflow-hidden select-none">
          <svg viewBox="0 0 360 640" className="w-full h-full object-cover" preserveAspectRatio="none">
            <path d="M-50 490 Q 90 420 240 470 T 420 450 L 420 640 L -50 640 Z" fill="#00808b" opacity="0.45" />
            <path d="M-50 540 Q 120 470 260 530 T 420 510 L 420 640 L -50 640 Z" fill="#009ca6" opacity="0.5" />
            <path d="M-50 590 Q 140 530 280 580 T 420 570 L 420 640 L -50 640 Z" fill="#00b8c4" opacity="0.35" />
          </svg>
        </div>

        {/* 1. CABECERA: LOGO OFICIAL SALESLAND Y LOGO DE MARCA XIAOMI */}
        <div className="relative z-10 flex items-center justify-between pt-2">
          {/* Logo Salesland Oficial Integrado */}
          <div className="flex items-center">
            <SaleslandLogo className="h-8" />
          </div>

          <div className="flex items-center gap-3">
            <div 
              className="h-7 w-px bg-white/25" 
              style={{ height: '28px', width: '1px', backgroundColor: 'rgba(255,255,255,0.25)' }} 
            />
            {/* Logo Xiaomi Squircle Naranja */}
            <XiaomiLogo className="w-10 h-10" />
          </div>
        </div>

        {/* 2. TEXTO EXPLICATIVO CENTRAL */}
        <div className="relative z-10 space-y-3.5 my-auto py-8">
          <h1 
            className="text-3xl sm:text-4xl font-black text-white tracking-tight leading-[1.12]"
            style={{ color: '#ffffff', fontWeight: 900, fontSize: '34px', lineHeight: 1.15 }}
          >
            Auditoría<br />Espacios de Marca
          </h1>
          <p 
            className="text-xs sm:text-sm text-slate-100/90 font-medium leading-relaxed max-w-[280px]"
            style={{ color: 'rgba(255, 255, 255, 0.9)', fontSize: '13.5px', maxWidth: '280px' }}
          >
            Controla, verifica y registra los terminales de tu espacio de marca.
          </p>
        </div>

        {/* 3. FORMULARIO DE ACCESO: CAMPOS ESCRIBIBLES DE USUARIO Y CONTRASEÑA */}
        <form onSubmit={handleSubmit} className="relative z-10 space-y-3 pb-2">
          
          {/* Cuadro escribible para introducir el Usuario */}
          <div className="relative">
            <div 
              className="w-full bg-white text-slate-800 rounded-2xl px-4 py-3.5 text-xs sm:text-sm font-semibold flex items-center shadow-lg border border-white/20 transition-all focus-within:ring-2 focus-within:ring-[#00c4cc]"
              style={{
                backgroundColor: '#ffffff',
                color: '#1e293b',
                borderRadius: '16px',
                minHeight: '52px',
                padding: '10px 16px',
                boxShadow: '0 4px 15px rgba(0,0,0,0.1)'
              }}
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                {/* Icono Google oficial de la maqueta */}
                <svg className="w-5 h-5 shrink-0" style={{ width: '20px', height: '20px' }} viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                </svg>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setLoginError(null);
                  }}
                  placeholder="antonio@empresa.com"
                  className="w-full bg-transparent text-slate-800 placeholder-slate-400 focus:outline-none text-xs sm:text-sm font-medium"
                  style={{ 
                    backgroundColor: 'transparent', 
                    color: '#1e293b', 
                    border: 'none', 
                    outline: 'none', 
                    width: '100%', 
                    fontSize: '14px' 
                  }}
                />
              </div>
            </div>
          </div>

          {/* Cuadro escribible para introducir la Contraseña */}
          <div className="relative">
            <div 
              className="w-full bg-white text-slate-800 rounded-2xl px-4 py-3.5 text-xs sm:text-sm font-semibold flex items-center justify-between shadow-lg border border-white/20 transition-all focus-within:ring-2 focus-within:ring-[#00c4cc]"
              style={{
                backgroundColor: '#ffffff',
                color: '#1e293b',
                borderRadius: '16px',
                minHeight: '52px',
                padding: '10px 16px',
                boxShadow: '0 4px 15px rgba(0,0,0,0.1)'
              }}
            >
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <Lock className="w-5 h-5 text-slate-400 shrink-0" style={{ width: '18px', height: '18px', color: '#94a3b8' }} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setLoginError(null);
                  }}
                  placeholder="Contraseña"
                  className="w-full bg-transparent text-slate-800 placeholder-slate-400 focus:outline-none text-xs sm:text-sm font-medium"
                  style={{ 
                    backgroundColor: 'transparent', 
                    color: '#1e293b', 
                    border: 'none', 
                    outline: 'none', 
                    width: '100%', 
                    fontSize: '14px' 
                  }}
                />
              </div>

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 transition cursor-pointer shrink-0"
                title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Mensaje de error si falla la validación */}
          {loginError && (
            <div className="text-[11px] font-bold text-rose-200 bg-rose-950/60 border border-rose-500/40 px-3 py-1.5 rounded-xl text-center animate-fadeIn">
              {loginError}
            </div>
          )}

          {/* Botón de Acceso / Comenzar en Turquesa */}
          <button
            type="submit"
            disabled={isCheckingUsers}
            className="w-full bg-[#009ca6] hover:bg-[#008992] active:scale-[0.98] disabled:opacity-75 text-white font-extrabold py-4 px-6 rounded-2xl shadow-xl shadow-[#009ca6]/30 transition-all text-sm sm:text-base flex items-center justify-center gap-2 cursor-pointer mt-2"
            style={{
              backgroundColor: '#00a2ac',
              color: '#ffffff',
              borderRadius: '16px',
              minHeight: '52px',
              fontWeight: 800,
              fontSize: '16px',
              border: 'none',
              cursor: isCheckingUsers ? 'wait' : 'pointer',
              boxShadow: '0 6px 20px rgba(0, 162, 172, 0.35)'
            }}
          >
            {isCheckingUsers ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Conectando...</span>
              </>
            ) : (
              'Comenzar'
            )}
          </button>
        </form>

      </div>
    </div>
  );
};

import React, { useState, useRef, useEffect } from 'react';
import {
  PlanogramPosition,
  PositionSwapState,
  StoreCenter,
  SwapCampaignAssignment,
  SwapOutIncidentMotivo,
  SwapInIncidentMotivo,
  UserProfile
} from '../../types';
import { ScannerModal } from '../ScannerModal';
import { ImageCompressionService } from '../../services/imageCompressionService';
import { DbService } from '../../services/dbService';
import { getStoreModelMemorizedImei } from '../../data/implantationCampaignData';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Edit3,
  Lock,
  PackageMinus,
  PackagePlus,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  AlertTriangle,
  X
} from 'lucide-react';

interface SwapDeviceScreenProps {
  position: PlanogramPosition;
  assignment: SwapCampaignAssignment;
  store: StoreCenter;
  currentUser: UserProfile;
  currentState?: PositionSwapState;
  onConfirmSwap: (state: PositionSwapState) => void;
  onBack: () => void;
}

type CameraTarget = 'out_photo' | 'in_photo' | null;
type KeypadTarget = 'out_imei' | 'in_imei' | null;

// Opciones de incidencias para RETIRADA (APARTADO 2 · RETIRADA)
const SWAP_OUT_INCIDENT_MOTIVOS: SwapOutIncidentMotivo[] = [
  'Terminal ausente / Posible robo',
  'Terminal bloqueado / Sin encendido (Imei ilegible)',
  'Daño físico estético o funcional',
  'Alarma dañada'
];

// Opciones de incidencias para INSTALACIÓN (APARTADO 1 · INSTALACIÓN)
const SWAP_IN_INCIDENT_MOTIVOS: SwapInIncidentMotivo[] = [
  'Material no recibido en tienda',
  'Caja dañada / Terminal defectuoso de origen',
  'Fallo en alarmado',
  'Falta Cartela especificaciones',
  'Falta ficha energética',
  'Modo demo / Mi show no responde'
];

export const SwapDeviceScreen: React.FC<SwapDeviceScreenProps> = ({
  position,
  assignment,
  store,
  currentUser,
  currentState,
  onConfirmSwap,
  onBack
}) => {
  // Apartado activo: 1. Instalación (Nuevo IMEI) | 2. Retirada (IMEI Saliente)
  const [activePhase, setActivePhase] = useState<'step1_in' | 'step2_out'>('step1_in');

  // Detectar si estamos en la sustitución de Table 1: quitar Xiaomi Smart Band 10 Pro e instalar el mismo Xiaomi Watch 5 del otro display (P05)
  const isSmartBandToWatch5Swap =
    (assignment?.modeloSaliente || '').toLowerCase().includes('smart band 10 pro') &&
    (assignment?.modeloEntrante || '').toLowerCase().includes('watch 5');

  // Detectar si estamos reubicando la Xiaomi Smart Band 10 Pro desde Mesa 1 hacia el WALL (P11)
  const isWallBand10ProRelocation =
    (assignment?.mesaId || '').toUpperCase() === 'WALL' &&
    (assignment?.modeloEntrante || '').toLowerCase().includes('smart band 10 pro');

  // Buscar IMEI previo memorizado en la última auditoría previa de la tienda (o en SEED_AUDITS)
  const memorizedPreviousImei = React.useMemo(() => {
    try {
      const latest =
        DbService.getPreImplantationAuditForStore(store.tiendaId) ||
        DbService.getLatestAuditForStore(store.tiendaId);

      // 1. Si hay un modelo saliente específico definido en la asignación, buscar por ese modelo en Mesa 1
      if (assignment?.modeloSaliente) {
        const fromHelper = getStoreModelMemorizedImei(store, assignment.modeloSaliente, latest);
        if (fromHelper) return fromHelper;
      }

      if (!latest || !latest.positions) return '';

      // 2. Fallback a coincidencia por número de posición directa
      const match = latest.positions.find(
        (p) =>
          p.posicionNumero === position.posicionNumero &&
          (p.mesaId === position.mesaId || p.posicionId === position.id)
      );
      if (match && match.imeiSerial && match.imeiSerial !== '-' && !match.esMaqueta) {
        return match.imeiSerial;
      }
    } catch {}
    return '';
  }, [store, position, assignment]);

  // Si el modelo entrante se reubica desde otro display (Xiaomi Watch 5 en Table 1 desde P05, o Xiaomi Smart Band 10 Pro en WALL desde Mesa 1), recuperar su IMEI
  const memorizedRelocatedInImei = React.useMemo(() => {
    try {
      const targetEntrante = (assignment?.modeloEntrante || '').trim().toLowerCase();
      if (targetEntrante !== 'xiaomi watch 5' && !isWallBand10ProRelocation) return '';
      const latest =
        DbService.getPreImplantationAuditForStore(store.tiendaId) ||
        DbService.getLatestAuditForStore(store.tiendaId);
      return getStoreModelMemorizedImei(
        store,
        isWallBand10ProRelocation ? 'Xiaomi Smart Band 10 Pro' : 'Xiaomi Watch 5',
        latest
      );
    } catch {
      return '';
    }
  }, [store, assignment, isWallBand10ProRelocation]);

  // Estado previo de retirada de la Smart Band 10 Pro (por si ya la verificó en "1. Material a Retirar")
  const existingSmartBandReturnState = React.useMemo(() => {
    if (!isSmartBandToWatch5Swap) return undefined;
    try {
      const draft = DbService.getImplantationDraft(store.tiendaId);
      return draft?.returnStates?.['RET-T1-M1C1-P9'];
    } catch {
      return undefined;
    }
  }, [isSmartBandToWatch5Swap, store.tiendaId]);

  // APARTADO 1 · INSTALACIÓN (NUEVO DISPOSITIVO)
  const [tipoIn, setTipoIn] = useState<'LDU' | 'DUMMY'>(
    currentState
      ? currentState.esDummyNuevo
        ? 'DUMMY'
        : 'LDU'
      : assignment.esDummyEntrante
      ? 'DUMMY'
      : 'LDU'
  );
  const esDummyNuevo = tipoIn === 'DUMMY';
  const [imeiIn, setImeiIn] = useState<string>(
    currentState?.imeiNuevo && currentState.imeiNuevo !== '-' && currentState.imeiNuevo !== 'Pendiente'
      ? currentState.imeiNuevo
      : memorizedRelocatedInImei || ''
  );
  const [fotoInUrl, setFotoInUrl] = useState<string | undefined>(currentState?.fotoInUrl);

  // APARTADO 2 · RETIRADA (DISPOSITIVO ANTERIOR: p. ej. Xiaomi Smart Band 10 Pro en Table 1)
  const [tipoOut, setTipoOut] = useState<'LDU' | 'DUMMY'>(
    currentState
      ? currentState.esDummyRetirado
        ? 'DUMMY'
        : 'LDU'
      : existingSmartBandReturnState
      ? existingSmartBandReturnState.esDummy
        ? 'DUMMY'
        : 'LDU'
      : assignment.esDummySaliente
      ? 'DUMMY'
      : 'LDU'
  );
  const esDummyRetirado = tipoOut === 'DUMMY';
  const [imeiOut, setImeiOut] = useState<string>(
    (currentState?.imeiRetirado &&
      currentState.imeiRetirado !== '-' &&
      currentState.imeiRetirado !== 'No registrado'
      ? currentState.imeiRetirado
      : existingSmartBandReturnState?.imeiMemorizado || memorizedPreviousImei) || ''
  );
  const [fotoOutUrl, setFotoOutUrl] = useState<string | undefined>(currentState?.fotoOutUrl);
  const [outRetiradaConfirmed, setOutRetiradaConfirmed] = useState<boolean>(
    Boolean(
      currentState?.estadoSwap === 'OK' ||
        currentState?.estadoSwap === 'Incidencia' ||
        existingSmartBandReturnState?.estadoRetirada === 'Retirado' ||
        existingSmartBandReturnState?.estadoRetirada === 'Incidencia'
    )
  );
  const [editingOutDiscrepancy, setEditingOutDiscrepancy] = useState<boolean>(false);
  const [showOutIncidentDrawer, setShowOutIncidentDrawer] = useState<boolean>(
    Boolean(currentState?.motivoIncidenciaOut)
  );

  // INCIDENCIAS
  const [motivoIncidenciaIn, setMotivoIncidenciaIn] = useState<SwapInIncidentMotivo | ''>(
    currentState?.motivoIncidenciaIn || ''
  );
  const [motivoIncidenciaOut, setMotivoIncidenciaOut] = useState<SwapOutIncidentMotivo | ''>(
    currentState?.motivoIncidenciaOut || ''
  );
  const [showIncidentDrawer, setShowIncidentDrawer] = useState<boolean>(
    Boolean(currentState?.motivoIncidenciaOut || currentState?.motivoIncidenciaIn || currentState?.incidenciaActiva)
  );

  const incidenciaActiva = Boolean(motivoIncidenciaOut || motivoIncidenciaIn);

  // Escáner y Teclado Manual
  const [scannerTarget, setScannerTarget] = useState<'out' | 'in' | null>(null);
  const [keypadTarget, setKeypadTarget] = useState<KeypadTarget>(null);
  const [keypadMode, setKeypadMode] = useState<'123' | 'ABC'>('123');

  // Cámara con marco oficial
  const [cameraTarget, setCameraTarget] = useState<CameraTarget>(null);
  const [tempCapturedPhoto, setTempCapturedPhoto] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isCompressing, setIsCompressing] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const isSmartphone = assignment.categoria === 'Smartphone';
  const isXiaomiClip =
    (assignment.modeloEntrante || '').toLowerCase().includes('xiaomi clip') ||
    assignment.categoria === 'Audio';

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const startCamera = async (mode: 'environment' | 'user' = facingMode) => {
    stopCamera();
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Cámara web directa no disponible. Adjunta foto con el botón inferior.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1920 },
          height: { ideal: 1440 }
        },
        audio: false
      });
      try {
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.applyConstraints === 'function') {
          await track.applyConstraints({ advanced: [{ zoom: 1 } as any] });
        }
      } catch {}
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraActive(false);
      setCameraError('No se pudo iniciar la cámara en directo.');
    }
  };

  useEffect(() => {
    if (cameraTarget && !tempCapturedPhoto) {
      startCamera(facingMode);
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [cameraTarget, tempCapturedPhoto]);

  const captureFromVideo = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

    try {
      setIsCompressing(true);
      const compressed = await ImageCompressionService.compressImage(dataUrl);
      setTempCapturedPhoto(compressed);
      stopCamera();
    } catch {
      setTempCapturedPhoto(dataUrl);
      stopCamera();
    } finally {
      setIsCompressing(false);
    }
  };

  const handleFilePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsCompressing(true);
      const compressed = await ImageCompressionService.compressImage(file);
      setTempCapturedPhoto(compressed);
      stopCamera();
    } catch {
      alert('Error al procesar la imagen seleccionada.');
    } finally {
      setIsCompressing(false);
    }
  };

  // Validación de IMEI del nuevo dispositivo
  const validateNewImeiFormat = (val: string): { valid: boolean; reason?: string } => {
    if (esDummyNuevo) return { valid: true };
    const clean = val.trim();
    if (clean.length < 4) {
      return {
        valid: false,
        reason: 'Introduce o escanea el IMEI del nuevo dispositivo.'
      };
    }
    return { valid: true };
  };

  const inValidation = validateNewImeiFormat(imeiIn);
  const isStep1Complete = esDummyNuevo || inValidation.valid || Boolean(motivoIncidenciaIn);

  // Validación de retirada (obligatoria cuando sustituimos la Smart Band 10 Pro por el Xiaomi Watch 5 en Table 1)
  const isOutExemptFromImei =
    esDummyRetirado ||
    motivoIncidenciaOut === 'Terminal ausente / Posible robo' ||
    motivoIncidenciaOut === 'Terminal bloqueado / Sin encendido (Imei ilegible)';

  const isOutStepComplete = !isSmartBandToWatch5Swap
    ? true
    : Boolean(motivoIncidenciaOut) ||
      (outRetiradaConfirmed && (isOutExemptFromImei || imeiOut.trim().length >= 4));

  const isPhotoExempt = motivoIncidenciaIn === 'Material no recibido en tienda';
  const isPhotoComplete = Boolean(fotoInUrl) || isPhotoExempt;

  const canSaveFinal = isStep1Complete && isOutStepComplete && isPhotoComplete;

  const handleSaveAndFinishPosition = () => {
    if (isSmartBandToWatch5Swap && !isOutStepComplete) {
      alert(
        'Primero comprueba el IMEI de la Xiaomi Smart Band 10 Pro y confirma que la retiras (o indica la incidencia correspondiente).'
      );
      return;
    }

    if (!esDummyNuevo && !motivoIncidenciaIn && !inValidation.valid) {
      alert('Introduce, escanea o confirma el IMEI del Xiaomi Watch 5 / dispositivo instalado.');
      return;
    }

    if (!isPhotoComplete) {
      alert('Debes tomar la fotografía de evidencia del dispositivo instalado antes de guardar el puesto.');
      return;
    }

    const nowFormatted = new Date().toLocaleString('es-ES', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    const hasInstallIncident = Boolean(motivoIncidenciaIn);
    const hasOutIncident = Boolean(motivoIncidenciaOut);
    const combinedIncident = motivoIncidenciaIn || motivoIncidenciaOut || '';

    const swapState: PositionSwapState = {
      posicionId: position.id,
      mesaId: position.mesaId,
      posicionNumero: position.posicionNumero,
      categoria: assignment.categoria,
      modeloRetirado: assignment.modeloSaliente,
      esDummyRetirado,
      imeiRetirado: esDummyRetirado ? 'DUMMY' : imeiOut.trim() || memorizedPreviousImei || 'No registrado',
      fotoOutUrl,
      modeloNuevo: assignment.modeloEntrante,
      esDummyNuevo,
      imeiNuevo: esDummyNuevo
        ? 'DUMMY'
        : imeiIn.trim() || (motivoIncidenciaIn ? `No instalado (${motivoIncidenciaIn})` : 'Pendiente'),
      fotoInUrl,
      estadoSwap: hasInstallIncident ? 'Incidencia' : 'OK',
      incidenciaActiva: hasInstallIncident || hasOutIncident,
      motivoIncidencia: combinedIncident as any,
      motivoIncidenciaOut: motivoIncidenciaOut || '',
      motivoIncidenciaIn,
      observacionesIncidencia: '',
      auditadoPor: currentUser.nombre,
      usuarioEmail: currentUser.email,
      fechaHora: nowFormatted
    };

    onConfirmSwap(swapState);
  };

  const handleKeypadPress = (key: string) => {
    const isOut = keypadTarget === 'out_imei';
    const currentVal = isOut ? imeiOut : imeiIn;
    const setter = isOut ? setImeiOut : setImeiIn;

    if (key === 'backspace') {
      setter(currentVal.slice(0, -1));
      return;
    }

    if (!isOut && isSmartphone) {
      if (currentVal.length < 15 && /\d/.test(key)) {
        setter(currentVal + key);
      }
    } else {
      const maxLen = isSmartphone ? 15 : 20;
      if (currentVal.length < maxLen) {
        setter((currentVal + key).toUpperCase());
      }
    }
  };

  // ---------------------------------------------------------------------------
  // MODAL DE CÁMARA
  // ---------------------------------------------------------------------------
  if (cameraTarget) {
    const isOutCamera = cameraTarget === 'out_photo';
    return (
      <div className="w-full max-w-xl mx-auto min-h-[92dvh] sm:min-h-[640px] flex flex-col justify-between p-4 sm:p-6 bg-slate-950 text-white rounded-none sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-800">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setCameraTarget(null);
              setTempCapturedPhoto(null);
            }}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer transition"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="text-center">
            <h2 className="text-sm sm:text-base font-black text-white">Foto de Evidencia</h2>
            <span className="text-[10px] text-teal-400 font-bold uppercase tracking-wider block">
              {isOutCamera ? `Retirada: ${assignment.modeloSaliente}` : `Instalación: ${assignment.modeloEntrante}`}
            </span>
          </div>
          <div className="w-9 flex justify-end">
            <button
              type="button"
              onClick={() => {
                if (tempCapturedPhoto) {
                  setTempCapturedPhoto(null);
                  startCamera(facingMode);
                } else {
                  const next = facingMode === 'environment' ? 'user' : 'environment';
                  setFacingMode(next);
                  startCamera(next);
                }
              }}
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="my-auto py-2 flex flex-col items-center">
          <div className="relative w-full max-w-[310px] sm:max-w-[340px] aspect-[3/4] bg-slate-900 rounded-3xl overflow-hidden shadow-2xl border-2 border-slate-700 flex items-center justify-center">
            {tempCapturedPhoto ? (
              <img src={tempCapturedPhoto} alt="Evidencia" className="w-full h-full object-cover" />
            ) : (
              <>
                <video
                  ref={(el) => {
                    videoRef.current = el;
                    if (el && streamRef.current && el.srcObject !== streamRef.current) {
                      el.srcObject = streamRef.current;
                      el.play().catch(() => {});
                    }
                  }}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                />
                {!cameraActive && (
                  <div className="p-6 text-center space-y-3 z-10">
                    <Camera className="w-12 h-12 text-slate-500 mx-auto animate-pulse" />
                    <p className="text-xs text-slate-400">
                      {cameraError || 'Iniciando cámara en directo...'}
                    </p>
                    <label className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#009ca6] text-white rounded-xl text-xs font-bold cursor-pointer hover:bg-[#008992] transition">
                      <Upload className="w-4 h-4" />
                      <span>Abrir Cámara / Galería</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleFilePhotoUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
              </>
            )}

            {/* OVERLAY DEL MARCO GUÍA SEGÚN DIRECTRIZ (IDÉNTICO A AUDITORÍA COMPLETA PARA DISPOSITIVO + CARTELA) */}
            <div className="absolute inset-3 sm:inset-4 pointer-events-none border-2 border-dashed border-teal-400/80 rounded-2xl flex flex-col justify-between p-2 shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]">
              <div className="absolute -top-1 -left-1 w-4 h-4 border-t-2 border-l-2 border-teal-300 rounded-tl-sm" />
              <div className="absolute -top-1 -right-1 w-4 h-4 border-t-2 border-r-2 border-teal-300 rounded-tr-sm" />
              <div className="absolute -bottom-1 -left-1 w-4 h-4 border-b-2 border-l-2 border-teal-300 rounded-bl-sm" />
              <div className="absolute -bottom-1 -right-1 w-4 h-4 border-b-2 border-r-2 border-teal-300 rounded-br-sm" />

              {/* Zona Superior: Dispositivo en Peana (60%) */}
              <div className="flex-[60] border border-dashed border-teal-400/40 rounded-xl flex flex-col items-center justify-center p-2 bg-teal-500/10 backdrop-blur-[0.5px]">
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-950/80 text-teal-300 text-[10px] font-black border border-teal-400/40 shadow-xs mb-1">
                  <Smartphone className="w-3 h-3" />
                  <span>1. Dispositivo en Soporte</span>
                </div>
                <span className="text-[9px] text-teal-200/80 font-medium">Encuadrar terminal erguido</span>
              </div>

              {/* Separador con etiqueta */}
              <div className="my-1 border-t border-teal-400/50 border-dashed relative">
                <span className="absolute left-1/2 -top-2 -translate-x-1/2 px-2 py-0.2 bg-slate-950/90 text-[8px] font-bold text-teal-300 uppercase tracking-widest rounded-full">
                  Base de Mesa
                </span>
              </div>

              {/* Zona Inferior: Cartela de Precio y Ficha Técnica (40%) */}
              <div className="flex-[40] border border-dashed border-amber-400/50 rounded-xl flex flex-col items-center justify-center p-2 bg-amber-500/10 backdrop-blur-[0.5px]">
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-950/80 text-amber-300 text-[10px] font-black border border-amber-400/40 shadow-xs mb-1">
                  <span>2. Ficha Técnica y Precio</span>
                </div>
                <span className="text-[9px] text-amber-200/90 font-medium">Cartela frontal y etiqueta visible</span>
              </div>
            </div>

            {/* Indicador superior directo */}
            <div className="absolute top-2 left-2 right-2 flex justify-between pointer-events-none">
              <span className="px-2 py-0.5 bg-slate-950/80 text-teal-300 text-[9px] font-bold rounded-md border border-teal-500/30">
                Formato 3:4 · 1x
              </span>
              {tempCapturedPhoto && (
                <span className="px-2 py-0.5 bg-emerald-500 text-white text-[9px] font-black rounded-md flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  Capturada
                </span>
              )}
            </div>
          </div>

          <p className="text-[11px] text-slate-400 mt-2 text-center max-w-xs">
            Alinea el dispositivo colocado en el soporte arriba y su cartela/etiqueta en la parte inferior.
          </p>
        </div>

        <div className="pt-3 border-t border-slate-800 flex flex-col gap-2.5">
          {!tempCapturedPhoto ? (
            <div className="flex items-center gap-2.5">
              <label
                className="w-12 h-12 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer transition shrink-0"
                title="Abrir cámara nativa o galería"
              >
                <Upload className="w-5 h-5" />
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFilePhotoUpload}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={captureFromVideo}
                disabled={isCompressing}
                className="flex-1 py-4 bg-gradient-to-r from-[#009ca6] to-[#00b4bf] text-white font-black rounded-2xl shadow-lg cursor-pointer"
              >
                {isCompressing ? 'Procesando...' : 'Capturar Foto de Evidencia'}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setTempCapturedPhoto(null);
                  startCamera(facingMode);
                }}
                className="py-3.5 bg-slate-800 text-slate-200 font-bold rounded-2xl cursor-pointer"
              >
                Repetir
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isOutCamera) {
                    setFotoOutUrl(tempCapturedPhoto);
                  } else {
                    setFotoInUrl(tempCapturedPhoto);
                  }
                  setCameraTarget(null);
                  setTempCapturedPhoto(null);
                  stopCamera();
                }}
                className="py-3.5 bg-emerald-600 text-white font-black rounded-2xl shadow-lg cursor-pointer"
              >
                Guardar Foto
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // TECLADO MANUAL
  // ---------------------------------------------------------------------------
  if (keypadTarget) {
    const isOutKeypad = keypadTarget === 'out_imei';
    const currentVal = isOutKeypad ? imeiOut : imeiIn;
    const strict15Digits = !isOutKeypad && isSmartphone;

    return (
      <div className="w-full max-w-xl mx-auto min-h-[92dvh] sm:min-h-[640px] flex flex-col justify-between bg-white text-slate-800 rounded-none sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
        <div className="px-5 py-4 bg-gradient-to-r from-[#072431] via-[#104a60] to-[#0a3343] text-white flex items-center justify-between">
          <button
            type="button"
            onClick={() => setKeypadTarget(null)}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="text-center">
            <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300 block">
              {isOutKeypad ? '2. Retirada (OUT)' : '1. Instalación (IN)'}
            </span>
            <h2 className="text-sm sm:text-base font-black text-white">
              {isOutKeypad ? 'IMEI / S.N. Retirado' : 'Nuevo IMEI Instalado'}
            </h2>
          </div>
          <div className="w-9" />
        </div>

        <div className="p-5 space-y-3 flex-1 flex flex-col justify-center max-w-md mx-auto w-full">
          <div className="text-center">
            <span className="text-[10px] font-bold uppercase text-slate-400 block">
              {isOutKeypad ? 'Modelo Retirado' : 'Modelo Nuevo Instalado'}
            </span>
            <h3 className="text-base font-black text-slate-900">
              {isOutKeypad ? assignment.modeloSaliente : assignment.modeloEntrante}
            </h3>
          </div>

          <div className="bg-slate-50 border-2 border-[#009ca6] rounded-2xl p-3.5 flex items-center justify-between">
            <input
              type="text"
              readOnly
              value={currentVal}
              placeholder={strict15Digits ? '863142080419480 (15 dígitos)' : 'Introduce IMEI o N.º de Serie'}
              className="w-full bg-transparent font-mono text-base sm:text-lg font-black text-slate-900 tracking-wider focus:outline-none"
            />
            {currentVal && (
              <button
                type="button"
                onClick={() => (isOutKeypad ? setImeiOut('') : setImeiIn(''))}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between text-[11px] px-1">
            <span className="text-slate-500">
              {strict15Digits
                ? 'Validación: 15 dígitos numéricos (Smartphone)'
                : 'Formato S/N o IMEI (ej. 89924/CEAGDF6WC00945)'}
            </span>
            <span className="font-mono font-black text-[#009ca6]">
              {currentVal.length} / {strict15Digits ? 15 : 20}
            </span>
          </div>

          {!strict15Digits && (
            <div className="flex items-center justify-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setKeypadMode('123')}
                className={`px-3 py-1 rounded-xl text-xs font-black border transition cursor-pointer ${
                  keypadMode === '123'
                    ? 'bg-[#009ca6] text-white border-[#009ca6]'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                123 / Barra (/)
              </button>
              <button
                type="button"
                onClick={() => setKeypadMode('ABC')}
                className={`px-3 py-1 rounded-xl text-xs font-black border transition cursor-pointer ${
                  keypadMode === 'ABC'
                    ? 'bg-[#009ca6] text-white border-[#009ca6]'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                Letras (A-Z)
              </button>
            </div>
          )}

          {strict15Digits || keypadMode === '123' ? (
            <div className="grid grid-cols-3 gap-2 max-w-sm mx-auto w-full pt-1">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => handleKeypadPress(digit)}
                  className="py-3.5 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200/80 text-slate-800 font-black text-xl rounded-2xl shadow-2xs cursor-pointer"
                >
                  {digit}
                </button>
              ))}
              {!strict15Digits ? (
                <button
                  type="button"
                  onClick={() => handleKeypadPress('/')}
                  className="py-3.5 bg-teal-50 hover:bg-teal-100 border border-teal-200 text-[#009ca6] font-black text-xl rounded-2xl shadow-2xs cursor-pointer"
                >
                  /
                </button>
              ) : (
                <div />
              )}
              <button
                type="button"
                onClick={() => handleKeypadPress('0')}
                className="py-3.5 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200/80 text-slate-800 font-black text-xl rounded-2xl shadow-2xs cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => handleKeypadPress('backspace')}
                className="py-3.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-xl rounded-2xl shadow-2xs cursor-pointer"
              >
                ⌫
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-7 gap-1.5 max-w-sm mx-auto w-full pt-1">
              {'ABCDEFGHIJKLMNOPQRSTUVWXYZ/'.split('').map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => handleKeypadPress(ch)}
                  className="py-2.5 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200/80 text-slate-800 font-black text-sm rounded-xl shadow-2xs cursor-pointer"
                >
                  {ch}
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleKeypadPress('backspace')}
                className="py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-black text-sm rounded-xl shadow-2xs cursor-pointer"
              >
                ⌫
              </button>
            </div>
          )}
        </div>

        <div className="p-5 bg-white border-t border-slate-200">
          <button
            type="button"
            onClick={() => setKeypadTarget(null)}
            className="w-full bg-[#009ca6] hover:bg-[#008892] text-white font-black py-4 rounded-2xl shadow-lg text-sm cursor-pointer"
          >
            Confirmar Código
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // PANTALLA PRINCIPAL: PLANOGRAMA NUEVO (INSTALACIÓN DEL NUEVO DISPOSITIVO)
  // ---------------------------------------------------------------------------
  return (
    <div className="w-full max-w-2xl mx-auto min-h-[92dvh] sm:min-h-[620px] flex flex-col bg-white text-slate-800 rounded-none sm:rounded-3xl shadow-2xl relative overflow-hidden border border-slate-200/80">
      {/* HEADER COMPACTO */}
      <div className="px-4 sm:px-5 py-3.5 bg-gradient-to-r from-[#072431] via-[#104a60] to-[#0a3343] text-white flex items-center justify-between sticky top-0 z-20 shadow-md">
        <button
          type="button"
          onClick={onBack}
          className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition active:scale-95 cursor-pointer"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="text-center">
          <span className="text-[10px] font-black text-[#00c4cc] uppercase tracking-wider block">
            Planograma Nuevo · Puesto {String(position.posicionNumero).padStart(2, '0')}
          </span>
          <h2 className="text-sm sm:text-base font-black text-white">
            {assignment.modeloEntrante} • {position.mesaId}
          </h2>
        </div>

        <div className="w-9 flex justify-end">
          <img
            src="./images/xiaomi_logo.png"
            alt="Xiaomi"
            className="w-6 h-6 rounded-md object-cover shadow-xs"
          />
        </div>
      </div>

      {/* CONTENIDO: SUSTITUCIÓN (PASO 1 RETIRADA SMART BAND 10 PRO + PASO 2 INSTALACIÓN WATCH 5) O INSTALACIÓN DIRECTA */}
      <div className="p-4 sm:p-6 space-y-5 flex-1 overflow-y-auto">
        {isSmartBandToWatch5Swap && (
          <div className="p-4 sm:p-5 rounded-3xl border-2 border-amber-300 bg-amber-50/60 space-y-4 animate-fadeIn">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <PackageMinus className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 block">
                    Paso 1 de 2 · Dispositivo a retirar de este soporte
                  </span>
                  <h3 className="text-sm sm:text-base font-black text-slate-900">
                    {assignment.modeloSaliente}
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <div className="flex items-center bg-white p-0.5 rounded-xl border border-amber-300">
                  <button
                    type="button"
                    onClick={() => {
                      setTipoOut('LDU');
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-black transition cursor-pointer ${
                      !esDummyRetirado
                        ? 'bg-[#009ca6] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    LDU
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTipoOut('DUMMY');
                      setEditingOutDiscrepancy(false);
                    }}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-black transition cursor-pointer ${
                      esDummyRetirado
                        ? 'bg-orange-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Maqueta
                  </button>
                </div>
              </div>
            </div>

            {!esDummyRetirado ? (
              <div className="p-3.5 rounded-2xl bg-white border border-amber-200 shadow-2xs space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#009ca6] shrink-0" />
                    IMEI registrado de la {assignment.modeloSaliente} a comprobar
                  </span>
                  {outRetiradaConfirmed && !editingOutDiscrepancy && (
                    <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                      Retirada Confirmada ✓
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  <span className="font-mono text-xs sm:text-sm font-black text-slate-800 tracking-wide select-all">
                    {imeiOut || memorizedPreviousImei || 'Sin IMEI previo registrado'}
                  </span>
                </div>

                <div className="space-y-2 pt-0.5">
                  <span className="block text-[11px] font-black text-slate-800">
                    ¿Es correcto el IMEI de la {assignment.modeloSaliente} que estás retirando?
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (!imeiOut && memorizedPreviousImei) {
                          setImeiOut(memorizedPreviousImei);
                        }
                        setEditingOutDiscrepancy(false);
                        setMotivoIncidenciaOut('');
                        setOutRetiradaConfirmed(true);
                      }}
                      className={`py-2.5 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                        outRetiradaConfirmed && !editingOutDiscrepancy && !motivoIncidenciaOut
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300'
                      }`}
                    >
                      <Check className="w-4 h-4 shrink-0" />
                      <span>Sí, confirmar retirada</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingOutDiscrepancy(true);
                      }}
                      className={`py-2.5 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 border transition cursor-pointer ${
                        editingOutDiscrepancy
                          ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                          : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                      }`}
                    >
                      <Camera className="w-3.5 h-3.5 shrink-0" />
                      <span>No, escanear / manual</span>
                    </button>
                  </div>
                </div>

                {editingOutDiscrepancy && (
                  <div className="p-3 rounded-2xl bg-amber-50/90 border border-amber-300 space-y-2.5 animate-fadeIn">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setScannerTarget('out')}
                        className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#009ca6] to-[#00b4bf] text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>Escanear Cámara</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setKeypadTarget('out_imei')}
                        className="py-2.5 px-3 rounded-xl bg-white border border-amber-400 text-slate-900 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Teclado Manual</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={imeiOut}
                        onChange={(e) => setImeiOut(e.target.value.slice(0, 24))}
                        placeholder="Escribe el IMEI o N.º de Serie de la Smart Band 10 Pro..."
                        className="flex-1 bg-white text-slate-900 font-mono text-xs sm:text-sm font-bold px-3 py-2 rounded-xl border border-amber-400 focus:outline-none focus:border-[#009ca6]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (imeiOut.trim().length < 4) {
                            alert('Introduce o escanea el IMEI de la Smart Band 10 Pro antes de confirmar.');
                            return;
                          }
                          setEditingOutDiscrepancy(false);
                          setMotivoIncidenciaOut('');
                          setOutRetiradaConfirmed(true);
                        }}
                        className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs flex items-center gap-1 shadow-xs cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Confirmar</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-3.5 rounded-2xl bg-orange-50/90 border border-orange-200 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-orange-950">
                  Maqueta seleccionada (exenta de IMEI)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMotivoIncidenciaOut('');
                    setOutRetiradaConfirmed(true);
                  }}
                  className={`py-2 px-3 rounded-xl font-black text-xs flex items-center gap-1.5 transition cursor-pointer ${
                    outRetiradaConfirmed
                      ? 'bg-emerald-600 text-white'
                      : 'bg-emerald-500 hover:bg-emerald-600 text-white'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{outRetiradaConfirmed ? 'Retirada Confirmada ✓' : 'Confirmar retirada'}</span>
                </button>
              </div>
            )}

            {/* Incidencia opcional en la retirada de la Smart Band 10 Pro */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowOutIncidentDrawer(!showOutIncidentDrawer)}
                className={`w-full rounded-xl p-2.5 border text-left flex items-center justify-between transition cursor-pointer ${
                  motivoIncidenciaOut
                    ? 'bg-rose-50 border-rose-400 text-rose-900'
                    : 'bg-white/80 hover:bg-white border-amber-200 text-slate-700'
                }`}
              >
                <span className="text-[11px] font-black flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  <span>
                    {motivoIncidenciaOut
                      ? `Incidencia en retirada: ${motivoIncidenciaOut}`
                      : `¿Incidencia al retirar la ${assignment.modeloSaliente}?`}
                  </span>
                </span>
                <span className="text-[10px] font-bold underline">
                  {showOutIncidentDrawer ? 'Ocultar' : 'Elegir'}
                </span>
              </button>

              {showOutIncidentDrawer && (
                <div className="mt-2 p-2.5 bg-white border border-amber-200 rounded-xl space-y-1">
                  {([...SWAP_OUT_INCIDENT_MOTIVOS, 'Correa robada o rota'] as SwapOutIncidentMotivo[]).map(
                    (motivo) => {
                      const isSel = motivoIncidenciaOut === motivo;
                      return (
                        <button
                          key={motivo}
                          type="button"
                          onClick={() => {
                            const next = isSel ? '' : motivo;
                            setMotivoIncidenciaOut(next);
                            if (next) setOutRetiradaConfirmed(true);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-between cursor-pointer ${
                            isSel
                              ? 'bg-rose-600 text-white'
                              : 'hover:bg-slate-100 text-slate-800'
                          }`}
                        >
                          <span>{motivo}</span>
                          {isSel && <Check className="w-3.5 h-3.5 text-white" />}
                        </button>
                      );
                    }
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="space-y-4 animate-fadeIn">
          {/* Tarjeta del nuevo modelo a instalar */}
          <div className="p-4 bg-teal-50/70 border border-teal-200 rounded-2xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-white border border-teal-200 flex items-center justify-center text-[#009ca6] shrink-0">
                <PackagePlus className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-[#009ca6] block">
                  {isSmartBandToWatch5Swap
                    ? 'Paso 2 de 2 · Instalar el mismo Watch 5 sacado del otro display (P05)'
                    : isWallBand10ProRelocation
                    ? 'Reubicación desde Mesa 1 ➔ WALL (Misma unidad)'
                    : 'Nuevo dispositivo a instalar'}
                </span>
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  {assignment.modeloEntrante}
                </h3>
                {isSmartBandToWatch5Swap && (
                  <p className="text-[11px] font-bold text-teal-900 mt-0.5">
                    Coloca en esta posición el mismo <strong>Xiaomi Watch 5</strong> retirado del otro display (Puesto 05).
                  </p>
                )}
                {isWallBand10ProRelocation && (
                  <p className="text-[11px] font-bold text-teal-900 mt-0.5">
                    Coloca en el WALL la misma <strong>Xiaomi Smart Band 10 Pro</strong> retirada de la Mesa 1 (no se devuelve).
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Si es dispositivo reubicado (Watch 5 de P05 o Smart Band 10 Pro de Mesa 1 hacia WALL), mostrar su S/N memorizado */}
          {(isSmartBandToWatch5Swap || isWallBand10ProRelocation) && memorizedRelocatedInImei && tipoIn === 'LDU' && (
            <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800 block">
                  {isWallBand10ProRelocation
                    ? 'IMEI / S.N. de la Xiaomi Smart Band 10 Pro retirada de Mesa 1'
                    : 'IMEI / S.N. del Xiaomi Watch 5 del otro display (Puesto 05)'}
                </span>
                <span className="font-mono text-xs sm:text-sm font-black text-emerald-950">
                  {memorizedRelocatedInImei}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setImeiIn(memorizedRelocatedInImei)}
                className={`px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                  imeiIn.trim() === memorizedRelocatedInImei
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-white hover:bg-emerald-100 text-emerald-900 border border-emerald-400'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>
                  {imeiIn.trim() === memorizedRelocatedInImei
                    ? isWallBand10ProRelocation
                      ? 'Misma Band 10 Pro aplicada ✓'
                      : 'Mismo Watch 5 aplicado ✓'
                    : isWallBand10ProRelocation
                    ? 'Usar esta Band 10 Pro'
                    : 'Usar este Watch 5'}
                </span>
              </button>
            </div>
          )}

          {/* Selección LDU vs DUMMY */}
          <div className="space-y-2">
            <label className="block text-xs font-black text-slate-700 uppercase tracking-wider">
              Tipo de terminal nuevo
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setTipoIn('LDU')}
                className={`py-3 px-4 rounded-2xl font-black text-sm border-2 transition flex items-center justify-center gap-2 cursor-pointer ${
                  tipoIn === 'LDU'
                    ? 'bg-[#009ca6] text-white border-[#009ca6] shadow-md'
                    : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
                }`}
              >
                <span>LDU (Operativo)</span>
                {tipoIn === 'LDU' && <CheckCircle2 className="w-4 h-4 text-white" />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setTipoIn('DUMMY');
                  setScannerTarget(null);
                  setKeypadTarget(null);
                }}
                className={`py-3 px-4 rounded-2xl font-black text-sm border-2 transition flex items-center justify-center gap-2 cursor-pointer ${
                  tipoIn === 'DUMMY'
                    ? 'bg-orange-600 text-white border-orange-600 shadow-md'
                    : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
                }`}
              >
                <span>DUMMY (Maqueta)</span>
                {tipoIn === 'DUMMY' && <CheckCircle2 className="w-4 h-4 text-white" />}
              </button>
            </div>
          </div>

          {/* Entrada del nuevo IMEI o Número de Serie instalado */}
          {tipoIn === 'LDU' && (
            <div className="space-y-2.5 pt-2 border-t border-slate-100 animate-fadeIn">
              {isXiaomiClip && (
                <div className="p-3.5 rounded-2xl bg-sky-50/90 border border-sky-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-sky-800 block">
                      Guía de Escaneo · Xiaomi Clip (LDU)
                    </span>
                    <p className="text-xs font-bold text-slate-800 leading-snug">
                      Escanea el <strong>1.er código de barras superior (SN)</strong> de la etiqueta de la caja (ej.{' '}
                      <span className="font-mono text-[#009ca6] font-black">89924/CEAGDF6WC00945</span>).
                    </p>
                  </div>
                  <img
                    src="./images/posm/xiaomi_clip_sn_barcode.jpg"
                    alt="Ejemplo código de barras SN Xiaomi Clip"
                    className="w-28 h-20 object-cover rounded-xl border border-sky-300 shrink-0 shadow-xs"
                  />
                </div>
              )}

              <label className="block text-xs font-black text-slate-700 uppercase tracking-wider">
                {isSmartphone
                  ? 'IMEI del nuevo terminal instalado'
                  : isXiaomiClip
                  ? 'Número de Serie (SN) · 1.er código de barras de la caja'
                  : 'Número de Serie (S/N) / IMEI del dispositivo instalado'}
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setScannerTarget('in')}
                  className="bg-white hover:bg-slate-50 border border-slate-200 hover:border-[#009ca6] rounded-2xl p-3 text-left flex items-center gap-2.5 transition shadow-2xs cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-500 to-[#009ca6] text-white flex items-center justify-center shrink-0">
                    <Camera className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-black text-slate-900">
                    {isSmartphone
                      ? 'Escanear Cámara / OCR'
                      : isXiaomiClip
                      ? 'Escanear Código de Barras S/N'
                      : 'Escanear S/N en Pantalla'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setKeypadTarget('in_imei')}
                  className="bg-white hover:bg-slate-50 border border-slate-200 hover:border-[#009ca6] rounded-2xl p-3 text-left flex items-center gap-2.5 transition shadow-2xs cursor-pointer"
                >
                  <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                    <Edit3 className="w-4 h-4" />
                  </div>
                  <span className="text-xs font-black text-slate-900">Teclado Manual</span>
                </button>
              </div>

              <div className="relative">
                <input
                  type="text"
                  value={imeiIn}
                  onChange={(e) => setImeiIn(e.target.value.slice(0, 24))}
                  placeholder={
                    isSmartphone
                      ? 'Escribe o escanea el nuevo IMEI aquí...'
                      : isXiaomiClip
                      ? 'Escanea o escribe el S/N (ej. 89924/CEAGDF6WC00945)...'
                      : 'Escanea o escribe el Número de Serie (ej. 58891/DPAK6H5RH00440)...'
                  }
                  className={`w-full rounded-2xl px-4 py-3 text-sm font-mono font-black transition ${
                    imeiIn && inValidation.valid
                      ? 'bg-emerald-50/70 border-2 border-emerald-500/80 text-emerald-950'
                      : 'bg-slate-50 border border-slate-300 text-slate-800'
                  }`}
                />
                {imeiIn && (
                  <button
                    type="button"
                    onClick={() => setImeiIn('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 p-1.5 rounded-xl cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              {imeiIn && inValidation.valid && (
                <div className="text-[11px] flex items-center gap-1.5 text-emerald-700 font-bold">
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>
                    {isSmartphone ? 'Nuevo IMEI' : 'Número de Serie'} registrado correctamente ({imeiIn})
                  </span>
                </div>
              )}
            </div>
          )}

          {tipoIn === 'DUMMY' && (
            <div className="p-4 bg-orange-50/80 border border-orange-200 rounded-2xl text-xs text-orange-950 font-bold flex items-center gap-3 animate-fadeIn">
              <CheckCircle2 className="w-5 h-5 text-orange-600 shrink-0" />
              <div>
                <span className="block font-black">Maqueta DUMMY seleccionada (Exenta de IMEI)</span>
                <span className="text-[11px] font-medium text-orange-800">
                  Las maquetas no requieren escanear ni introducir IMEI. Si es un dispositivo funcional, pulsa en "LDU (Operativo)" arriba para habilitar el escáner.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* ================================================================
            SECCIÓN DE INCIDENCIAS DE INSTALACIÓN
            ================================================================ */}
        <div className="pt-3 border-t border-slate-200 space-y-3">
          {(() => {
            const currentMotivo = motivoIncidenciaIn;
            const hasCurrentPhaseIncident = Boolean(currentMotivo);
            const isWatchPosition =
              assignment.categoria === 'Wearable' ||
              position.categoria === 'Wearable' ||
              /watch|reloj|band/i.test(assignment.modeloEntrante || position.modeloOficial || '');
            const incidentMotivosList: SwapInIncidentMotivo[] = isWatchPosition
              ? [...SWAP_IN_INCIDENT_MOTIVOS, 'Correa robada o rota']
              : SWAP_IN_INCIDENT_MOTIVOS;

            return (
              <>
                <div
                  onClick={() => setShowIncidentDrawer(!showIncidentDrawer)}
                  className={`w-full rounded-2xl p-3.5 border flex items-center justify-between transition cursor-pointer ${
                    hasCurrentPhaseIncident
                      ? 'bg-rose-50/50 border-rose-400 ring-2 ring-rose-200'
                      : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        hasCurrentPhaseIncident ? 'bg-rose-600 text-white' : 'bg-rose-100 text-rose-600'
                      }`}
                    >
                      <AlertTriangle className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs sm:text-sm font-black text-slate-900">
                        Reportar incidencia en Instalación
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {currentMotivo || 'Pulsa aquí si hay algún problema'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {hasCurrentPhaseIncident && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMotivoIncidenciaIn('');
                        }}
                        className="text-xs font-bold text-rose-600 hover:underline px-2 py-1"
                      >
                        Quitar
                      </button>
                    )}
                    <span className="text-xs font-bold text-slate-500">
                      {showIncidentDrawer ? 'Ocultar' : 'Elegir'}
                    </span>
                  </div>
                </div>

                {showIncidentDrawer && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-1.5 animate-fadeIn">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 block mb-1">
                      Motivos oficiales de incidencia de instalación
                    </span>
                    {incidentMotivosList.map((motivo) => {
                      const isSelected = motivoIncidenciaIn === motivo;
                      return (
                        <button
                          key={motivo}
                          type="button"
                          onClick={() => {
                            setMotivoIncidenciaIn(isSelected ? '' : (motivo as SwapInIncidentMotivo));
                          }}
                          className={`w-full text-left p-3 rounded-xl text-xs font-bold transition flex items-center justify-between cursor-pointer ${
                            isSelected
                              ? 'bg-rose-600 text-white shadow-sm'
                              : 'bg-white hover:bg-slate-100 text-slate-800 border border-slate-200/80'
                          }`}
                        >
                          <span>{motivo}</span>
                          {isSelected && <Check className="w-4 h-4 text-white" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            );
          })()}
        </div>

        {/* ================================================================
            SECCIÓN OBLIGATORIA: FOTO DE EVIDENCIA DEL DISPOSITIVO COLOCADO
            (IDÉNTICA A AUDITORÍA COMPLETA · SOLO DISPOSITIVO NUEVO)
            ================================================================ */}
        <div className="pt-3 border-t border-slate-200 space-y-3">
          {!fotoInUrl ? (
            <div className="space-y-2.5">
              <div className="p-3.5 bg-amber-50 border border-amber-200/90 rounded-2xl flex items-center gap-3 text-left shadow-2xs">
                <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Camera className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h5 className="text-xs font-black text-amber-900 leading-tight">
                    {isPhotoExempt
                      ? 'Foto de Evidencia (Opcional por material no recibido)'
                      : 'Foto de Evidencia Obligatoria (Dispositivo Colocado)'}
                  </h5>
                  <p className="text-[11px] text-amber-700 mt-0.5 leading-snug">
                    Haz la fotografía del nuevo <strong>{assignment.modeloEntrante}</strong> colocado y su cartela para que quede registrada en la Auditoría Completa.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setTempCapturedPhoto(null);
                  setCameraTarget('in_photo');
                }}
                className="w-full py-3.5 bg-gradient-to-r from-[#104a60] to-[#009ca6] hover:from-[#0a3343] hover:to-[#008992] text-white font-black rounded-2xl text-xs sm:text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-teal-900/20 active:scale-[0.98] cursor-pointer"
              >
                <Camera className="w-4 h-4 text-teal-200" />
                <span>
                  {isPhotoExempt
                    ? 'Tomar Foto de Evidencia (Opcional)'
                    : 'Tomar Foto de Evidencia (Obligatoria)'}
                </span>
              </button>
            </div>
          ) : (
            <div className="p-3.5 bg-emerald-50/90 border border-emerald-200 rounded-2xl flex items-center justify-between gap-3 text-left shadow-2xs">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-16 rounded-xl overflow-hidden border border-emerald-300 shrink-0 bg-black flex items-center justify-center shadow-xs">
                  <img src={fotoInUrl} alt="Evidencia" className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-emerald-800 font-black text-xs">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Foto de Evidencia Adjuntada</span>
                  </div>
                  <p className="text-[11px] text-emerald-700 mt-0.5 truncate">
                    Se guardará automáticamente en Auditoría Completa
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setTempCapturedPhoto(fotoInUrl);
                      setCameraTarget('in_photo');
                    }}
                    className="text-[11px] text-[#009ca6] hover:underline font-bold mt-1 inline-block cursor-pointer"
                  >
                    Ver / Cambiar Foto
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFotoInUrl(undefined)}
                className="p-2 text-rose-500 hover:bg-rose-50 rounded-xl transition cursor-pointer"
                title="Eliminar foto"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* FOOTER GUARDADO DIRECTO */}
      <div className="p-4 sm:p-5 bg-white border-t border-slate-200">
        <button
          type="button"
          onClick={handleSaveAndFinishPosition}
          disabled={!canSaveFinal}
          className={`w-full py-4 px-5 font-black rounded-2xl shadow-xl text-xs sm:text-sm flex items-center justify-center gap-2 transition ${
            !canSaveFinal
              ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
              : Boolean(motivoIncidenciaIn || motivoIncidenciaOut)
              ? 'bg-gradient-to-r from-amber-600 to-rose-600 text-white cursor-pointer hover:brightness-110'
              : 'bg-gradient-to-r from-[#009ca6] to-[#00b4bf] text-white cursor-pointer hover:brightness-110'
          }`}
        >
          {!isPhotoComplete ? (
            <>
              <Lock className="w-4 h-4" />
              <span>Guardar y Validar (Requiere Foto de Evidencia)</span>
            </>
          ) : (
            <>
              <ShieldCheck className="w-5 h-5" />
              <span>
                {isSmartBandToWatch5Swap
                  ? `Confirmar Retirada de Smart Band 10 Pro e Instalación de Watch 5 (P${String(position.posicionNumero).padStart(2, '0')})`
                  : `Confirmar Instalación Puesto ${String(position.posicionNumero).padStart(2, '0')}`}
              </span>
            </>
          )}
        </button>
      </div>

      {/* ESCÁNER DE CÁMARA INTELIGENTE (BARCODE / OCR) */}
      <ScannerModal
        isOpen={scannerTarget !== null}
        initialMode={isSmartphone || isXiaomiClip ? 'barcode' : 'ocr'}
        deviceCategory={assignment.categoria}
        onClose={() => setScannerTarget(null)}
        onScanSuccess={(code) => {
          if (scannerTarget === 'out') {
            setImeiOut(code.trim().slice(0, 24));
            setEditingOutDiscrepancy(false);
            setOutRetiradaConfirmed(true);
          } else if (scannerTarget === 'in') {
            setImeiIn(code.trim().slice(0, 24));
          }
          setScannerTarget(null);
        }}
      />
    </div>
  );
};

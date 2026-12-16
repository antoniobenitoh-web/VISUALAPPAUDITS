import React, { useState, useRef, useEffect, useMemo } from 'react';
import { PlanogramPosition, PositionAuditState, StoreCenter, UserProfile, IncidentCategory, PositionStatus } from '../../types';
import { ScannerModal } from '../ScannerModal';
import { ImageCompressionService } from '../../services/imageCompressionService';
import { DbService } from '../../services/dbService';
import { 
  ArrowLeft, 
  Barcode, 
  Edit3, 
  CheckCircle2, 
  Camera, 
  Smartphone, 
  Trash2, 
  X, 
  AlertTriangle, 
  RotateCcw, 
  ShieldCheck, 
  ChevronRight,
  Upload,
  Check,
  ShieldAlert,
  Search,
  Copy,
  Watch,
  Headphones,
  Tablet
} from 'lucide-react';
import { validateImeiLuhn, validateSerialFormat } from '../../services/ocrService';

// Helper para clasificar por categoría con icono visual cada modelo
const getDeviceCategoryIcon = (deviceName: string) => {
  const d = (deviceName || '').toLowerCase();
  if (d.includes('watch') || d.includes('band')) {
    return <Watch className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
  }
  if (d.includes('buds') || d.includes('openwear') || d.includes('audio')) {
    return <Headphones className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
  }
  if (d.includes('pad') || d.includes('tablet')) {
    return <Tablet className="w-3.5 h-3.5 text-purple-500 shrink-0" />;
  }
  return <Smartphone className="w-3.5 h-3.5 text-blue-500 shrink-0" />;
};

// Resaltado visual sutil de coincidencias en el buscador de modelos
const highlightModelMatch = (text: string, query: string) => {
  const clean = (query || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!clean) return text;
  const tokens = clean.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return text;
  const escaped = tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  try {
    const regex = new RegExp(`(${escaped})`, 'gi');
    const parts = text.split(regex);
    return parts.map((part, i) =>
      regex.test(part) ? (
        <mark key={i} className="bg-amber-200 text-amber-950 font-black px-0.5 rounded">
          {part}
        </mark>
      ) : (
        part
      )
    );
  } catch {
    return text;
  }
};

export type IncidentType = 'no_coincide' | 'robo' | 'fallo_alarmado' | 'dispositivo_danado' | 'correa_rota' | null;

interface DeviceIdentifyScreenProps {
  position: PlanogramPosition;
  store: StoreCenter;
  currentUser: UserProfile;
  currentState?: PositionAuditState;
  nextPositionLabel?: string;
  onConfirmSuccess: (state: PositionAuditState, andNext: boolean) => void;
  onBack: () => void;
}

type SubStep = 'identify' | 'manual_keypad' | 'camera_photo';

export const DeviceIdentifyScreen: React.FC<DeviceIdentifyScreenProps> = ({
  position,
  store,
  currentUser,
  currentState,
  nextPositionLabel,
  onConfirmSuccess,
  onBack
}) => {
  const [subStep, setSubStep] = useState<SubStep>('identify');
  const [imei, setImei] = useState(currentState?.imeiSerial || '');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(currentState?.fotoEvidenciaUrl);
  const [isDummy, setIsDummy] = useState(currentState?.esMaqueta ?? position.esDummy);
  const [showScanner, setShowScanner] = useState(false);
  const [scannerMode, setScannerMode] = useState<'barcode' | 'ocr'>(
    position.categoria === 'Wearable' || position.categoria === 'Tablet' ? 'ocr' : 'barcode'
  );
  const [isCompressing, setIsCompressing] = useState(false);
  const [keypadMode, setKeypadMode] = useState<'123' | 'ABC'>('123');

  // Estados de Gestión de Incidencias
  const initialIncidentType: IncidentType = currentState?.estadoPosicion === 'Incidencia'
    ? (currentState.tipoIncidencia === 'No coincide' || currentState.tipoIncidencia === 'Modelo incorrecto' ? 'no_coincide'
      : currentState.tipoIncidencia === 'Robo' || currentState.tipoIncidencia === 'Material faltante' ? 'robo'
      : currentState.tipoIncidencia === 'Fallo alarmado' || currentState.tipoIncidencia === 'Alarma defectuosa' ? 'fallo_alarmado'
      : currentState.tipoIncidencia === 'Dispositivo dañado' || currentState.tipoIncidencia === 'Terminal apagado/roto' ? 'dispositivo_danado'
      : currentState.tipoIncidencia === 'Correa robada/dañada' || currentState.tipoIncidencia === 'Correa robada o rota' ? 'correa_rota'
      : null)
    : null;

  const [incidentType, setIncidentType] = useState<IncidentType>(initialIncidentType);
  const [showValidationErrors, setShowValidationErrors] = useState<boolean>(false);
  const [damageNote, setDamageNote] = useState<string>('');
  const [replacedModel, setReplacedModel] = useState<string>(
    currentState?.tipoIncidencia === 'No coincide' || currentState?.tipoIncidencia === 'Modelo incorrecto'
      ? (currentState.modeloDetectado || '')
      : ''
  );
  const [modelSearch, setModelSearch] = useState<string>('');
  const [hasDeviceWithAlarmFault, setHasDeviceWithAlarmFault] = useState<boolean>(
    currentState?.comentarios?.includes('Dispositivo ausente') ? false : true
  );
  const [copiedImei, setCopiedImei] = useState<boolean>(false);

  // Detección de IMEI / Serial previo auditado en este centro y posición (para casos de robo)
  const previousImei = useMemo(() => {
    if (currentState?.imeiSerial && currentState.imeiSerial !== '-' && !currentState.imeiSerial.includes('Robo')) {
      return currentState.imeiSerial;
    }
    const history = DbService.getHistory();
    for (const record of history) {
      if (record.tiendaId === store.tiendaId) {
        const match = record.positions?.find(
          p => p.posicionId === position.id || (p.mesaId === position.mesaId && p.posicionNumero === position.posicionNumero)
        );
        if (match?.imeiSerial && match.imeiSerial !== '-' && !match.imeiSerial.includes('Robo')) {
          return match.imeiSerial;
        }
      }
    }
    return null;
  }, [currentState, position, store.tiendaId]);

  // Catálogo completo de dispositivos (Planogramas Columna D) sin duplicados
  const catalogModels = useMemo(() => {
    return DbService.getCatalogDevices();
  }, []);

  // Modelos filtrados interactivamente para el selector de "No coincide"
  const filteredCatalogModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    if (!q) return catalogModels;
    const tokens = q.split(/\s+/).filter(Boolean);
    return catalogModels.filter(m => {
      const normM = m.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return tokens.every(token => normM.includes(token));
    });
  }, [catalogModels, modelSearch]);

  // Estados de cámara con marco de directriz
  const [tempCapturedPhoto, setTempCapturedPhoto] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const isSmartphone = position.categoria === 'Smartphone';
  const isWatch =
    position.categoria === 'Wearable' ||
    /watch|reloj|band/i.test(position.modeloOficial || '');

  const attachStreamToVideo = (videoEl: HTMLVideoElement | null, stream: MediaStream | null) => {
    if (!videoEl || !stream) return;
    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
    videoEl.play().catch(() => {});
  };

  const startCamera = async (mode: 'environment' | 'user' = facingMode) => {
    stopCamera();
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Cámara web directa no disponible. Puedes usar el botón para abrir la cámara nativa de tu dispositivo.');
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
      streamRef.current = stream;
      setCameraActive(true);
      attachStreamToVideo(videoRef.current, stream);
    } catch (err: any) {
      console.warn('Error starting camera stream:', err);
      setCameraActive(false);
      setCameraError('No se pudo acceder a la cámara en directo. Pulsa en "Abrir Cámara del Dispositivo" para capturar la evidencia.');
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (subStep === 'camera_photo' && !tempCapturedPhoto) {
      startCamera(facingMode);
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [subStep, tempCapturedPhoto]);

  // Asegurar que si el elemento video se monta tras recibir el stream, se vincule al instante
  useEffect(() => {
    if (cameraActive && streamRef.current && videoRef.current) {
      attachStreamToVideo(videoRef.current, streamRef.current);
    }
  }, [cameraActive, subStep]);

  const toggleFacingMode = () => {
    const nextMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    startCamera(nextMode);
  };

  const captureFromVideo = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

    try {
      setIsCompressing(true);
      const compressed = await ImageCompressionService.compressImage(dataUrl);
      setTempCapturedPhoto(compressed);
      stopCamera();
    } catch (err) {
      setTempCapturedPhoto(dataUrl);
      stopCamera();
    } finally {
      setIsCompressing(false);
    }
  };

  const cleanImei = imei.trim();
  const imeiRequired = !isDummy && incidentType === null;
  const imeiMissing = imeiRequired && (!cleanImei || cleanImei === '-');
  const imeiTooShort =
    !isDummy &&
    incidentType !== 'robo' &&
    cleanImei.length > 0 &&
    cleanImei !== '-' &&
    ((isSmartphone && cleanImei.length < 15) || (!isSmartphone && cleanImei.length < 6));
  const hasImeiError = imeiMissing || imeiTooShort;
  const hasPhotoError = !photoUrl;
  const hasReplacedModelError = incidentType === 'no_coincide' && !replacedModel.trim();

  const missingItems: string[] = [];
  if (imeiMissing) {
    missingItems.push(isSmartphone ? 'IMEI (15 dígitos)' : 'Número de Serie');
  } else if (imeiTooShort) {
    missingItems.push(isSmartphone ? 'IMEI incompleto (15 dígitos)' : 'N.º de Serie incompleto (mín. 6 caracteres)');
  }
  if (hasPhotoError) {
    missingItems.push('Foto de evidencia');
  }
  if (hasReplacedModelError) {
    missingItems.push('Modelo colocado en su lugar');
  }

  const handleConfirmManualKeypad = () => {
    if (isSmartphone && imei.trim().length > 0 && imei.trim().length < 15) {
      alert('Por favor introduce un IMEI válido de 15 dígitos numéricos (ej. 863142080419480).');
      return;
    }
    if (!isSmartphone && imei.trim().length > 0 && imei.trim().length < 6) {
      alert('Por favor introduce un número de serie válido (ej. 68707/EFAPBS6QD00345).');
      return;
    }
    setSubStep('identify');
  };

  const handleSaveAllInOne = (andNext: boolean) => {
    if (missingItems.length > 0) {
      setShowValidationErrors(true);
      return;
    }
    setShowValidationErrors(false);
    finalizeAudit(andNext);
  };

  const handleKeypadPress = (val: string) => {
    if (val === 'backspace') {
      setImei(prev => prev.slice(0, -1));
    } else if (isSmartphone) {
      if (imei.length < 15 && /\d/.test(val)) {
        setImei(prev => prev + val);
      }
    } else {
      if (imei.length < 30) {
        setImei(prev => (prev + val).toUpperCase());
      }
    }
  };

  const handleCapturePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setIsCompressing(true);
      const compressed = await ImageCompressionService.compressImage(file);
      setTempCapturedPhoto(compressed);
      stopCamera();
    } catch (err) {
      alert('Error al procesar la foto.');
    } finally {
      setIsCompressing(false);
    }
  };

  const finalizeAudit = (andNext = true) => {
    if (!photoUrl) {
      alert('La fotografía de evidencia es obligatoria según la directriz de auditoría.');
      return;
    }

    const isIncident = incidentType !== null;
    let estadoPos: PositionStatus = isIncident ? 'Incidencia' : 'OK';
    let tipoInc: IncidentCategory | '' = '';
    let finalDetectedModel = position.modeloOficial;
    let finalImei = imei.trim();
    let comments = '';

    if (incidentType === 'no_coincide') {
      tipoInc = 'No coincide';
      finalDetectedModel = replacedModel.trim() || '(Modelo no coincidente)';
      comments = `NO COINCIDE: Modelo oficial esperado ${position.modeloOficial}. En su lugar está colocado: ${finalDetectedModel}.`;
    } else if (incidentType === 'robo') {
      tipoInc = 'Robo';
      finalDetectedModel = '(Terminal Robado)';
      finalImei = previousImei || (finalImei ? finalImei : 'Sin IMEI previo');
      comments = `ROBO: Terminal sustraído. IMEI anterior registrado para baja/auditoría: ${finalImei}.`;
    } else if (incidentType === 'fallo_alarmado') {
      tipoInc = 'Fallo alarmado';
      if (hasDeviceWithAlarmFault) {
        finalDetectedModel = position.modeloOficial;
        comments = 'FALLO ALARMADO: Dispositivo presente en tienda. Acción: Enviar únicamente alarmado nuevo.';
      } else {
        finalDetectedModel = '(Falta terminal por fallo de alarma)';
        comments = 'FALLO ALARMADO: Dispositivo ausente. Acción: Enviar alarmado nuevo + dispositivo de reposición.';
      }
    } else if (incidentType === 'dispositivo_danado') {
      tipoInc = 'Dispositivo dañado';
      finalDetectedModel = position.modeloOficial;
      const detail = damageNote.trim();
      comments = detail
        ? `DISPOSITIVO DAÑADO: ${detail}. Acción: Solicitar revisión o reposición del terminal.`
        : 'DISPOSITIVO DAÑADO: Terminal con daños físicos o fallo de funcionamiento en tienda. Acción: Solicitar revisión o reposición.';
    } else if (incidentType === 'correa_rota') {
      tipoInc = 'Correa robada/dañada';
      finalDetectedModel = position.modeloOficial;
      comments = 'CORREA ROBADA/DAÑADA: Reloj con correa deteriorada o sustraída. Acción: Enviar correa de reposición.';
    }

    const state: PositionAuditState = {
      posicionId: position.id,
      mesaId: position.mesaId,
      posicionNumero: position.posicionNumero,
      modeloOficial: position.modeloOficial,
      modeloDetectado: finalDetectedModel,
      imeiSerial: isDummy && incidentType !== 'robo' ? 'Maqueta (Exento)' : (finalImei || '-'),
      estadoPosicion: estadoPos,
      tipoIncidencia: tipoInc,
      esMaqueta: isDummy,
      fotoEvidenciaUrl: photoUrl,
      comentarios: comments,
      auditadoPor: currentUser.nombre,
      fechaHora: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    onConfirmSuccess(state, andNext);
  };

  // Helper para convertir el tipo interno de incidencia a IncidentCategory oficial
  const mapIncidentCategory = (type: IncidentType): IncidentCategory | '' => {
    if (type === 'no_coincide') return 'No coincide';
    if (type === 'robo') return 'Robo';
    if (type === 'fallo_alarmado') return 'Fallo alarmado';
    if (type === 'dispositivo_danado') return 'Dispositivo dañado';
    if (type === 'correa_rota') return 'Correa robada/dañada';
    return '';
  };

  // Guarda automáticamente el estado en el borrador si hay un IMEI introducido antes de volver atrás
  const handleSafeBack = () => {
    const cleanImei = (imei || '').trim();
    if (!isDummy && cleanImei && cleanImei !== '-') {
      const isIncident = incidentType !== null;
      const estadoPos: PositionStatus = photoUrl 
        ? (isIncident ? 'Incidencia' : 'OK') 
        : (currentState?.estadoPosicion || 'Pendiente');

      const draftState: PositionAuditState = {
        posicionId: position.id,
        mesaId: position.mesaId,
        posicionNumero: position.posicionNumero,
        modeloOficial: position.modeloOficial,
        modeloDetectado: replacedModel.trim() || position.modeloOficial,
        imeiSerial: cleanImei,
        estadoPosicion: estadoPos,
        tipoIncidencia: mapIncidentCategory(incidentType),
        esMaqueta: isDummy,
        fotoEvidenciaUrl: photoUrl,
        comentarios: 'Borrador: IMEI guardado',
        auditadoPor: currentUser.nombre,
        fechaHora: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      };
      onConfirmSuccess(draftState, false);
    } else {
      onBack();
    }
  };

  return (
    <div className="w-full max-w-xl mx-auto min-h-[92dvh] sm:min-h-[640px] flex flex-col bg-white text-slate-800 rounded-none sm:rounded-3xl shadow-2xl relative overflow-hidden border border-slate-200/80 transition-all duration-300">
      
      {/* 1. SUBPASO: VERIFICACIÓN TODO EN 1 (COMPACTA SIN SCROLL) */}
      {subStep === 'identify' && (
        <div className="flex-1 flex flex-col justify-between bg-slate-50/40">
          {/* Header Compacto */}
          <div className="px-4 py-2.5 bg-gradient-to-r from-[#072431] via-[#104a60] to-[#0a3343] text-white flex items-center justify-between sticky top-0 z-10 shadow-md">
            <button
              onClick={handleSafeBack}
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0"
              title="Volver al planograma"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="text-center min-w-0 px-2">
              <span className="block text-[9px] font-bold text-teal-300 uppercase tracking-wider leading-tight">
                Auditoría de Puesto
              </span>
              <h2 className="text-xs sm:text-sm font-black text-white truncate">
                P{String(position.posicionNumero).padStart(2, '0')} · {store.nombreTienda}
              </h2>
            </div>
            <div className="w-8 flex justify-end shrink-0">
              <img src="./images/xiaomi_logo.png" alt="Xiaomi" className="w-6 h-6 rounded-md object-cover shadow-xs" />
            </div>
          </div>

          <div className="p-3.5 sm:p-5 space-y-3 flex-1 overflow-y-auto">
            {/* 1. TARJETA UNIFICADA: MODELO + LDU/MAQUETA */}
            <div className="bg-white border border-slate-200/90 rounded-2xl p-3 shadow-xs space-y-2.5">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  isDummy
                    ? 'bg-orange-50 border-orange-200 text-orange-600'
                    : 'bg-teal-50 border-teal-200 text-[#009ca6]'
                }`}>
                  {position.categoria === 'Wearable' ? (
                    <Watch className="w-5 h-5" />
                  ) : position.categoria === 'Audio' ? (
                    <Headphones className="w-5 h-5" />
                  ) : position.categoria === 'Tablet' ? (
                    <Tablet className="w-5 h-5" />
                  ) : (
                    <Smartphone className="w-5 h-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
                    <span className="text-[#ff6900]">{position.categoria}</span>
                    <span className="text-slate-300">·</span>
                    <span className="text-teal-700 truncate">{position.mesaId} #{position.posicionNumero}</span>
                  </div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900 leading-tight truncate">
                    {position.modeloOficial}
                  </h3>
                </div>
              </div>

              {/* Selector Compacto LDU / Maqueta */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span className="text-[11px] font-bold text-slate-500">
                  {isDummy ? 'Expositor sin electrónica' : 'Live Demo Unit funcional'}
                </span>
                <div className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200/80 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsDummy(false)}
                    className={`px-3.5 py-1 text-[11px] font-black rounded-lg transition cursor-pointer ${
                      !isDummy ? 'bg-[#009ca6] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    LDU
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsDummy(true);
                      setShowScanner(false);
                    }}
                    className={`px-3.5 py-1 text-[11px] font-black rounded-lg transition cursor-pointer ${
                      isDummy ? 'bg-orange-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Maqueta
                  </button>
                </div>
              </div>
            </div>

            {/* 2. IDENTIFICACIÓN (IMEI / N.º DE SERIE) */}
            {!isDummy ? (
              <div
                className={`rounded-2xl p-3 border transition ${
                  showValidationErrors && hasImeiError
                    ? 'bg-rose-50/70 border-rose-400 ring-2 ring-rose-200'
                    : imei && !hasImeiError
                    ? 'bg-emerald-50/70 border-emerald-300'
                    : 'bg-white border-slate-200/90 shadow-xs'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                    1. {isSmartphone ? 'IMEI del Smartphone' : 'Número de Serie (S/N)'}
                  </span>
                  {showValidationErrors && hasImeiError ? (
                    <span className="text-[10px] font-black text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full border border-rose-300 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" />
                      {imeiTooShort ? 'Incompleto' : 'Obligatorio'}
                    </span>
                  ) : imei && !hasImeiError ? (
                    <span className="text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <Check className="w-3 h-3" />
                      {validateImeiLuhn(imei) || validateSerialFormat(imei) ? 'Validado' : 'Registrado'}
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-slate-400">
                      {incidentType ? 'Opcional con incidencia' : 'Obligatorio'}
                    </span>
                  )}
                </div>

                {imei ? (
                  <div className="flex items-center justify-between gap-2 bg-white border border-emerald-200 rounded-xl px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-sm font-black text-slate-900 tracking-wide block truncate">
                        {imei}
                      </span>
                      {imeiTooShort && (
                        <span className="text-[10px] font-bold text-rose-600 block">
                          {isSmartphone
                            ? `Faltan ${15 - cleanImei.length} dígitos (requiere 15)`
                            : 'Mínimo 6 caracteres'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setScannerMode(isSmartphone ? 'barcode' : 'ocr');
                          setShowScanner(true);
                        }}
                        className="p-1.5 rounded-lg bg-teal-50 text-[#009ca6] hover:bg-teal-100 transition cursor-pointer"
                        title="Reescanear"
                      >
                        <Barcode className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubStep('manual_keypad')}
                        className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 transition cursor-pointer"
                        title="Editar manualmente"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setImei('')}
                        className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 transition cursor-pointer"
                        title="Borrar"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setScannerMode(isSmartphone ? 'barcode' : 'ocr');
                        setShowScanner(true);
                      }}
                      className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#009ca6] to-[#00b4bf] hover:from-[#008992] hover:to-[#00a3ad] active:scale-[0.98] text-white font-black text-xs shadow-sm transition cursor-pointer"
                    >
                      <Barcode className="w-4 h-4 shrink-0" />
                      <span className="truncate">{isSmartphone ? 'Escanear IMEI' : 'Escanear N.º Serie'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSubStep('manual_keypad')}
                      className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-slate-800 font-bold text-xs border border-slate-200/80 transition cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4 shrink-0 text-slate-600" />
                      <span className="truncate">Introducir manual</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="px-3 py-2 bg-orange-50/90 border border-orange-200 rounded-xl flex items-center gap-2 text-[11px] text-orange-900 font-bold">
                <CheckCircle2 className="w-4 h-4 text-orange-600 shrink-0" />
                <span>Maqueta · No requiere IMEI ni número de serie</span>
              </div>
            )}

            {/* 3. FOTO DE EVIDENCIA (INTEGRADA EN LA MISMA PANTALLA) */}
            <div
              className={`rounded-2xl p-3 border transition ${
                showValidationErrors && hasPhotoError
                  ? 'bg-rose-50/70 border-rose-400 ring-2 ring-rose-200'
                  : photoUrl
                  ? 'bg-emerald-50/70 border-emerald-300'
                  : 'bg-white border-slate-200/90 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
                  {isDummy ? '1.' : '2.'} Foto de Evidencia
                </span>
                {showValidationErrors && hasPhotoError ? (
                  <span className="text-[10px] font-black text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full border border-rose-300 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    Falta foto
                  </span>
                ) : photoUrl ? (
                  <span className="text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    Adjuntada
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-slate-400">Obligatoria</span>
                )}
              </div>

              {!photoUrl ? (
                <button
                  type="button"
                  onClick={() => {
                    setTempCapturedPhoto(null);
                    setSubStep('camera_photo');
                  }}
                  className={`w-full py-2.5 px-3 rounded-xl font-black text-xs flex items-center justify-between transition active:scale-[0.98] cursor-pointer ${
                    showValidationErrors && hasPhotoError
                      ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-sm'
                      : 'bg-[#104a60] hover:bg-[#0a3343] text-white shadow-sm'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
                      <Camera className="w-4 h-4 text-teal-200" />
                    </div>
                    <div className="text-left min-w-0">
                      <span className="block font-black leading-tight">Hacer foto de evidencia</span>
                      <span className="block text-[10px] font-medium text-white/75 truncate">
                        Encuadre dispositivo + cartela de precio
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 shrink-0 text-white/80" />
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2.5 bg-white border border-emerald-200 rounded-xl p-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => {
                        setTempCapturedPhoto(photoUrl);
                        setSubStep('camera_photo');
                      }}
                      className="w-9 h-12 rounded-lg overflow-hidden border border-emerald-300 shrink-0 bg-black cursor-pointer"
                      title="Ver foto"
                    >
                      <img src={photoUrl} alt="Evidencia" className="w-full h-full object-cover" />
                    </button>
                    <div className="min-w-0">
                      <span className="text-xs font-black text-emerald-900 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        Foto adjuntada
                      </span>
                      <span className="text-[10px] text-emerald-700 block">Formato 3:4 listo</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setTempCapturedPhoto(null);
                        setSubStep('camera_photo');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition cursor-pointer"
                    >
                      Repetir
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoUrl(undefined)}
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition cursor-pointer"
                      title="Eliminar foto"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 4. INCIDENCIAS COMPACTAS (SELECCIÓN DIRECTA EN 1 TOQUE) */}
            <div
              className={`rounded-2xl p-3 border transition ${
                showValidationErrors && hasReplacedModelError
                  ? 'bg-rose-50/70 border-rose-400 ring-2 ring-rose-200'
                  : incidentType
                  ? 'bg-rose-50/40 border-rose-300'
                  : 'bg-white border-slate-200/90 shadow-xs'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-600 flex items-center gap-1">
                  <AlertTriangle className={`w-3 h-3 ${incidentType ? 'text-rose-600' : 'text-slate-400'}`} />
                  Incidencias (Opcional)
                </span>
                {incidentType && (
                  <button
                    type="button"
                    onClick={() => {
                      setIncidentType(null);
                      setReplacedModel('');
                    }}
                    className="text-[10px] font-bold text-rose-600 hover:text-rose-800 underline cursor-pointer"
                  >
                    Quitar incidencia
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setIncidentType(prev => (prev === 'no_coincide' ? null : 'no_coincide'))}
                  className={`py-2 px-2 rounded-xl border text-center text-[11px] font-black transition cursor-pointer ${
                    incidentType === 'no_coincide'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  No coincide
                </button>
                <button
                  type="button"
                  onClick={() => setIncidentType(prev => (prev === 'robo' ? null : 'robo'))}
                  className={`py-2 px-2 rounded-xl border text-center text-[11px] font-black transition cursor-pointer ${
                    incidentType === 'robo'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  Robo
                </button>
                <button
                  type="button"
                  onClick={() => setIncidentType(prev => (prev === 'fallo_alarmado' ? null : 'fallo_alarmado'))}
                  className={`py-2 px-2 rounded-xl border text-center text-[11px] font-black transition cursor-pointer ${
                    incidentType === 'fallo_alarmado'
                      ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  Fallo alarma
                </button>
                <button
                  type="button"
                  onClick={() => setIncidentType(prev => (prev === 'dispositivo_danado' ? null : 'dispositivo_danado'))}
                  className={`py-2 px-2 rounded-xl border text-center text-[11px] font-black transition cursor-pointer ${
                    incidentType === 'dispositivo_danado'
                      ? 'bg-orange-600 text-white border-orange-600 shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  Dispositivo dañado
                </button>
                {isWatch && (
                  <button
                    type="button"
                    onClick={() => setIncidentType(prev => (prev === 'correa_rota' ? null : 'correa_rota'))}
                    className={`col-span-2 py-2 px-2 rounded-xl border text-center text-[11px] font-black transition cursor-pointer ${
                      incidentType === 'correa_rota'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    Correa robada/dañada
                  </button>
                )}
              </div>

              {/* DETALLE EXPANDIBLE SOLO CUANDO HAY INCIDENCIA ACTIVA */}
              {incidentType === 'no_coincide' && (
                <div className="mt-2.5 p-3 bg-white border border-rose-200 rounded-xl space-y-2.5 animate-fadeIn">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black text-slate-900">
                      Modelo colocado en su lugar:
                    </span>
                    {showValidationErrors && hasReplacedModelError && (
                      <span className="text-[10px] font-black text-rose-600">Obligatorio</span>
                    )}
                  </div>

                  {replacedModel && (
                    <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="text-xs font-black text-emerald-950 truncate">{replacedModel}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setReplacedModel('');
                          setModelSearch('');
                        }}
                        className="text-[10px] font-bold text-emerald-800 px-2 py-0.5 bg-white rounded-lg border border-emerald-200 cursor-pointer shrink-0"
                      >
                        Cambiar
                      </button>
                    </div>
                  )}

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={modelSearch}
                      onChange={(e) => setModelSearch(e.target.value)}
                      placeholder="Buscar modelo en catálogo..."
                      className="w-full pl-8 pr-7 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#009ca6] focus:bg-white"
                    />
                    {modelSearch && (
                      <button
                        type="button"
                        onClick={() => setModelSearch('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 p-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="max-h-36 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
                    {filteredCatalogModels.length === 0 ? (
                      <div className="p-3 text-center text-slate-400 text-[11px]">
                        Sin resultados para "{modelSearch}". Escríbelo abajo.
                      </div>
                    ) : (
                      filteredCatalogModels.map((m) => {
                        const isSelected = replacedModel === m;
                        return (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setReplacedModel(m)}
                            className={`w-full px-3 py-1.5 text-left text-xs transition flex items-center justify-between gap-2 cursor-pointer ${
                              isSelected
                                ? 'bg-sky-50 text-sky-950 font-bold border-l-4 border-l-[#009ca6]'
                                : 'hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {getDeviceCategoryIcon(m)}
                              <span className="truncate">{highlightModelMatch(m, modelSearch)}</span>
                            </div>
                            {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-[#009ca6] shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>

                  <input
                    type="text"
                    value={replacedModel}
                    onChange={(e) => setReplacedModel(e.target.value)}
                    placeholder="O escribe manualmente el modelo expuesto..."
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#009ca6] focus:bg-white"
                  />
                </div>
              )}

              {incidentType === 'robo' && (
                <div className="mt-2.5 p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-2 animate-fadeIn">
                  <div className="flex items-center gap-1.5 text-rose-900 font-black text-xs">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Terminal sustraído (Robo)</span>
                  </div>
                  {previousImei ? (
                    <div className="bg-white p-2.5 rounded-xl border border-rose-200 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[9px] font-bold text-slate-500 uppercase block">IMEI previo registrado</span>
                        <span className="font-mono text-xs font-black text-rose-900">{previousImei}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(previousImei);
                          setCopiedImei(true);
                          setTimeout(() => setCopiedImei(false), 2000);
                        }}
                        className="px-2 py-1 bg-rose-100 text-rose-800 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {copiedImei ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedImei ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={imei}
                      onChange={(e) => setImei(e.target.value)}
                      placeholder="IMEI previo conocido para bloqueo (opcional)"
                      className="w-full px-3 py-2 bg-white border border-rose-200 rounded-xl text-xs font-mono text-slate-800"
                    />
                  )}
                </div>
              )}

              {incidentType === 'fallo_alarmado' && (
                <div className="mt-2.5 p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2 animate-fadeIn">
                  <span className="text-[11px] font-bold text-amber-950 block">
                    ¿Está el dispositivo físicamente en la mesa?
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setHasDeviceWithAlarmFault(true)}
                      className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                        hasDeviceWithAlarmFault
                          ? 'bg-white border-teal-600 ring-2 ring-teal-500/20'
                          : 'bg-white/70 border-slate-200 text-slate-600'
                      }`}
                    >
                      <span className="text-[11px] font-black text-slate-900 block">Sí, presente</span>
                      <span className="text-[9px] text-teal-700 font-bold">Enviar solo alarma</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setHasDeviceWithAlarmFault(false)}
                      className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                        !hasDeviceWithAlarmFault
                          ? 'bg-white border-rose-600 ring-2 ring-rose-500/20'
                          : 'bg-white/70 border-slate-200 text-slate-600'
                      }`}
                    >
                      <span className="text-[11px] font-black text-slate-900 block">No, ausente</span>
                      <span className="text-[9px] text-rose-700 font-bold">Alarma + terminal</span>
                    </button>
                  </div>
                </div>
              )}

              {incidentType === 'dispositivo_danado' && (
                <div className="mt-2.5 p-2.5 bg-orange-50 border border-orange-200 rounded-xl space-y-2 animate-fadeIn">
                  <span className="text-[11px] font-bold text-orange-950 block">
                    Se registrará <strong>{position.modeloOficial}</strong> como dispositivo dañado para revisión/reposición.
                  </span>
                  <input
                    type="text"
                    value={damageNote}
                    onChange={(e) => setDamageNote(e.target.value)}
                    placeholder="Detalle del daño (opcional: pantalla rota, golpe, no enciende...)"
                    className="w-full px-3 py-2 bg-white border border-orange-200 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
              )}

              {incidentType === 'correa_rota' && (
                <div className="mt-2.5 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 animate-fadeIn">
                  Se registrará <strong>correa robada/dañada</strong> para solicitar recambio de <strong>{position.modeloOficial}</strong>.
                </div>
              )}
            </div>
          </div>

          {/* FOOTER FIJO CON VALIDACIÓN INTELIGENTE Y BOTÓN GUARDAR */}
          <div className="p-3 sm:p-4 bg-white border-t border-slate-200 space-y-2">
            {showValidationErrors && missingItems.length > 0 && (
              <div className="px-3 py-2 bg-rose-50 border border-rose-300 rounded-xl flex items-center gap-2 text-rose-800 animate-fadeIn">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <p className="text-[11px] font-bold leading-snug">
                  Falta completar: <span className="font-black">{missingItems.join(' · ')}</span>
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => handleSaveAllInOne(Boolean(nextPositionLabel))}
              className={`w-full active:scale-[0.98] font-black py-3.5 px-5 rounded-2xl shadow-lg transition text-sm flex items-center justify-center gap-2 cursor-pointer ${
                missingItems.length > 0
                  ? 'bg-slate-800 hover:bg-slate-900 text-white shadow-slate-900/15'
                  : incidentType
                  ? 'bg-gradient-to-r from-rose-600 to-rose-500 hover:brightness-110 text-white shadow-rose-500/25'
                  : 'bg-gradient-to-r from-[#009ca6] to-[#00b4bf] hover:from-[#008992] hover:to-[#00a3ad] text-white shadow-[#009ca6]/25'
              }`}
            >
              {incidentType ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <ShieldCheck className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">
                {nextPositionLabel
                  ? `Guardar y siguiente (${nextPositionLabel})`
                  : 'Guardar y volver al planograma'}
              </span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>

            {nextPositionLabel && (
              <button
                type="button"
                onClick={() => handleSaveAllInOne(false)}
                className="w-full py-1.5 text-[11px] font-bold text-[#104a60] hover:text-[#009ca6] transition cursor-pointer text-center"
              >
                Guardar y volver al planograma
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. SUBPASO: TECLADO NUMÉRICO TÁCTIL */}
      {subStep === 'manual_keypad' && (
        <div className="flex-1 flex flex-col justify-between">
          <div className="px-5 py-4 bg-gradient-to-r from-[#072431] via-[#104a60] to-[#0a3343] text-white flex items-center justify-between sticky top-0 z-10 shadow-md">
            <button
              onClick={() => setSubStep('identify')}
              className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition active:scale-95 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h2 className="text-sm sm:text-base font-black text-white">
              Entrada Manual {isSmartphone ? 'IMEI' : 'Número de Serie'}
            </h2>
            <div className="w-9" />
          </div>

          <div className="p-4 sm:p-6 space-y-3 flex-1 flex flex-col justify-center max-w-md mx-auto w-full">
            <div className="text-center">
              <span className="text-[10px] text-teal-700 font-bold uppercase tracking-wider block">Dispositivo</span>
              <h3 className="text-base font-black text-slate-900">{position.modeloOficial}</h3>
            </div>

            {/* Display / Input editable de IMEI o Serial */}
            <div className="bg-slate-50 border-2 border-[#009ca6] rounded-2xl p-3 sm:p-4 flex items-center justify-between shadow-xs">
              <input
                type="text"
                readOnly
                inputMode="none"
                value={imei}
                placeholder={isSmartphone ? '863142080419480' : '68707/EFAPBS6QD00345'}
                className="w-full bg-transparent font-mono text-base sm:text-lg font-black text-slate-900 tracking-wider focus:outline-none placeholder:text-slate-400 placeholder:font-normal placeholder:text-xs sm:placeholder:text-sm cursor-default"
              />
              {imei && (
                <button
                  type="button"
                  onClick={() => setImei('')}
                  className="text-slate-400 hover:text-slate-600 p-1 shrink-0 ml-2 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            <p className="text-[11px] text-slate-500 text-center">
              {isSmartphone 
                ? 'Introduce los 15 dígitos numéricos (ej. 863142080419480)' 
                : 'Introduce el número de serie (ej. 68707/EFAPBS6QD00345)'}
            </p>

            {/* Selector de modo 123 / ABC para no-smartphones */}
            {!isSmartphone && (
              <div className="flex items-center justify-center pt-1">
                <div className="inline-flex bg-slate-200/90 p-1 rounded-xl shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setKeypadMode('123')}
                    className={`px-5 py-1.5 text-xs font-black rounded-lg transition cursor-pointer ${
                      keypadMode === '123' 
                        ? 'bg-[#009ca6] text-white shadow-xs' 
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    123 Números
                  </button>
                  <button
                    type="button"
                    onClick={() => setKeypadMode('ABC')}
                    className={`px-5 py-1.5 text-xs font-black rounded-lg transition cursor-pointer ${
                      keypadMode === 'ABC' 
                        ? 'bg-[#009ca6] text-white shadow-xs' 
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ABC Letras
                  </button>
                </div>
              </div>
            )}

            {/* TECLADO */}
            {isSmartphone || keypadMode === '123' ? (
              /* MODO NUMÉRICO 123 */
              <div className="space-y-2 pt-1 max-w-sm mx-auto w-full">
                <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onClick={() => handleKeypadPress(digit)}
                      className="py-3.5 sm:py-4 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 text-slate-800 font-black text-xl rounded-2xl shadow-xs transition cursor-pointer"
                    >
                      {digit}
                    </button>
                  ))}
                  {!isSmartphone ? (
                    <button
                      type="button"
                      onClick={() => setKeypadMode('ABC')}
                      className="py-3.5 sm:py-4 bg-slate-200/80 hover:bg-slate-300 active:bg-slate-400 text-slate-800 font-black text-sm rounded-2xl shadow-xs transition cursor-pointer"
                    >
                      ABC
                    </button>
                  ) : (
                    <div />
                  )}
                  <button
                    type="button"
                    onClick={() => handleKeypadPress('0')}
                    className="py-3.5 sm:py-4 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 text-slate-800 font-black text-xl rounded-2xl shadow-xs transition cursor-pointer"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={() => handleKeypadPress('backspace')}
                    className="py-3.5 sm:py-4 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 font-black text-xl rounded-2xl shadow-xs flex items-center justify-center transition cursor-pointer"
                  >
                    ⌫
                  </button>
                </div>

                {!isSmartphone && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleKeypadPress('/')}
                      className="flex-1 py-3 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-800 font-black text-base rounded-xl shadow-xs transition cursor-pointer font-mono"
                    >
                      Barra diagonal ( / )
                    </button>
                  </div>
                )}
              </div>
            ) : (
              /* MODO ALFANUMÉRICO ABC (QWERTY) */
              <div className="space-y-1.5 pt-1 w-full">
                {/* Fila 1 Q-P */}
                <div className="flex justify-center gap-1 sm:gap-1.5">
                  {['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'].map((letter) => (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => handleKeypadPress(letter)}
                      className="flex-1 py-3 sm:py-3.5 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200/90 text-slate-800 font-black text-sm sm:text-base rounded-xl shadow-2xs transition active:scale-95 cursor-pointer text-center"
                    >
                      {letter}
                    </button>
                  ))}
                </div>

                {/* Fila 2 A-L */}
                <div className="flex justify-center gap-1 sm:gap-1.5 px-3">
                  {['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'].map((letter) => (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => handleKeypadPress(letter)}
                      className="flex-1 py-3 sm:py-3.5 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200/90 text-slate-800 font-black text-sm sm:text-base rounded-xl shadow-2xs transition active:scale-95 cursor-pointer text-center"
                    >
                      {letter}
                    </button>
                  ))}
                </div>

                {/* Fila 3 Z-M + / + ⌫ */}
                <div className="flex justify-center gap-1 sm:gap-1.5">
                  <button
                    type="button"
                    onClick={() => setKeypadMode('123')}
                    className="px-2.5 sm:px-3 py-3 sm:py-3.5 bg-slate-200 hover:bg-slate-300 active:bg-slate-400 text-slate-800 font-black text-xs sm:text-sm rounded-xl shadow-2xs transition active:scale-95 cursor-pointer shrink-0"
                  >
                    123
                  </button>
                  {['Z', 'X', 'C', 'V', 'B', 'N', 'M'].map((letter) => (
                    <button
                      key={letter}
                      type="button"
                      onClick={() => handleKeypadPress(letter)}
                      className="flex-1 py-3 sm:py-3.5 bg-slate-50 hover:bg-slate-100 active:bg-slate-200 border border-slate-200/90 text-slate-800 font-black text-sm sm:text-base rounded-xl shadow-2xs transition active:scale-95 cursor-pointer text-center"
                    >
                      {letter}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => handleKeypadPress('/')}
                    className="px-2.5 sm:px-3 py-3 sm:py-3.5 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-800 font-black text-sm sm:text-base rounded-xl shadow-2xs transition active:scale-95 cursor-pointer font-mono shrink-0"
                  >
                    /
                  </button>
                  <button
                    type="button"
                    onClick={() => handleKeypadPress('backspace')}
                    className="px-2.5 sm:px-3 py-3 sm:py-3.5 bg-slate-200 hover:bg-slate-300 active:bg-slate-400 text-slate-700 font-black text-sm sm:text-base rounded-xl shadow-2xs flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0"
                  >
                    ⌫
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="p-5 bg-white border-t border-slate-200">
            <button
              type="button"
              onClick={handleConfirmManualKeypad}
              className="w-full bg-[#009ca6] hover:bg-[#008892] active:scale-[0.98] text-white font-black py-4 rounded-2xl shadow-lg transition text-sm cursor-pointer"
            >
              Confirmar {isSmartphone ? 'IMEI' : 'Número de Serie'}
            </button>
          </div>
        </div>
      )}

      {/* 3. SUBPASO: FOTOGRAFÍA DE EVIDENCIA CON MARCO GUÍA */}
      {subStep === 'camera_photo' && (
        <div className="flex-1 flex flex-col justify-between p-4 sm:p-6 bg-slate-950 text-white min-h-[580px]">
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <button
              onClick={() => {
                stopCamera();
                setSubStep('identify');
              }}
              className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer transition"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="text-center">
              <h2 className="text-sm sm:text-base font-black text-white">Foto de Evidencia</h2>
              <span className="text-[10px] text-teal-400 font-bold uppercase tracking-wider block">
                Directriz Oficial Xiaomi
              </span>
            </div>
            <div className="w-9 flex justify-end">
              {tempCapturedPhoto ? (
                <button
                  type="button"
                  onClick={() => {
                    setTempCapturedPhoto(null);
                    startCamera(facingMode);
                  }}
                  className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
                  title="Repetir Foto"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={toggleFacingMode}
                  className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
                  title="Girar Cámara"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* VISOR DE CÁMARA CON MARCO GUÍA (FORMATO 3:4) */}
          <div className="my-auto py-2 flex flex-col items-center">
            <div className="relative w-full max-w-[310px] sm:max-w-[340px] aspect-[3/4] bg-slate-900 rounded-3xl overflow-hidden shadow-2xl border-2 border-slate-700 flex items-center justify-center">
              {tempCapturedPhoto ? (
                <img
                  src={tempCapturedPhoto}
                  alt="Evidencia Capturada"
                  className="w-full h-full object-cover"
                />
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
                    <div className="p-6 text-center space-y-3">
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
                          onChange={handleCapturePhoto}
                          className="hidden"
                        />
                      </label>
                    </div>
                  )}
                </>
              )}

              {/* OVERLAY DEL MARCO GUÍA SEGÚN DIRECTRIZ */}
              <div className="absolute inset-3 sm:inset-4 pointer-events-none border-2 border-dashed border-teal-400/80 rounded-2xl flex flex-col justify-between p-2 shadow-[0_0_0_9999px_rgba(0,0,0,0.5)]">
                {/* 4 Esquinas sólidas */}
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
                  Formato 3:4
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
              Alinea el terminal en el soporte arriba y la etiqueta de precio/cartela en la parte inferior.
            </p>
          </div>

          {/* CONTROLES INFERIORES */}
          <div className="pt-2 max-w-sm mx-auto w-full">
            {tempCapturedPhoto ? (
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setTempCapturedPhoto(null);
                    startCamera(facingMode);
                  }}
                  className="flex-1 py-3.5 bg-slate-800 hover:bg-slate-700 active:scale-95 text-white font-bold rounded-2xl text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Repetir</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhotoUrl(tempCapturedPhoto);
                    stopCamera();
                    setSubStep('identify');
                  }}
                  className="flex-[2] py-3.5 bg-gradient-to-r from-[#009ca6] to-[#00b4bf] hover:from-[#008992] hover:to-[#00a3ad] active:scale-95 text-white font-black rounded-2xl text-xs sm:text-sm shadow-xl shadow-[#009ca6]/20 transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Aceptar y Adjuntar</span>
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-around">
                {/* Selector nativo / archivo */}
                <label
                  className="w-12 h-12 rounded-2xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-300 flex items-center justify-center cursor-pointer transition"
                  title="Abrir cámara del dispositivo / Galería"
                >
                  <Upload className="w-5 h-5" />
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleCapturePhoto}
                    className="hidden"
                  />
                </label>

                {/* Botón Disparador Principal */}
                <button
                  type="button"
                  onClick={captureFromVideo}
                  disabled={!cameraActive}
                  className={`w-20 h-20 rounded-full border-4 border-teal-400 p-1 flex items-center justify-center transition active:scale-90 ${
                    cameraActive ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
                  }`}
                  title="Disparar Fotografía"
                >
                  <div className="w-full h-full rounded-full bg-white hover:bg-teal-50 transition flex items-center justify-center shadow-lg">
                    <div className="w-6 h-6 rounded-full bg-[#009ca6]" />
                  </div>
                </button>

                {/* Botón Girar Cámara */}
                <button
                  type="button"
                  onClick={toggleFacingMode}
                  className="w-12 h-12 rounded-2xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-300 flex items-center justify-center cursor-pointer transition"
                  title="Cambiar Cámara"
                >
                  <RotateCcw className="w-5 h-5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL SCANNER BARCODE & OCR PANTALLA */}
      {showScanner && (
        <ScannerModal
          isOpen={showScanner}
          initialMode={scannerMode}
          deviceCategory={position.categoria}
          onClose={() => setShowScanner(false)}
          onScanSuccess={(detectedCode) => {
            setImei(detectedCode);
            setShowScanner(false);
          }}
        />
      )}

    </div>
  );
};

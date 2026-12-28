import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  X,
  Camera,
  AlertCircle,
  Barcode,
  ScanText,
  CheckCircle2,
  Sparkles,
  Loader2,
  Zap,
  RotateCcw
} from 'lucide-react';
import {
  ocrService,
  computeConsensusSerial,
  formatSerialGrouped,
  validateImeiLuhn
} from '../services/ocrService';

interface ScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScanSuccess: (scannedText: string) => void;
  initialMode?: 'barcode' | 'ocr';
  deviceCategory?: string;
}

export const ScannerModal: React.FC<ScannerModalProps> = ({
  isOpen,
  onClose,
  onScanSuccess,
  initialMode,
  deviceCategory
}) => {
  // Determinar modo inicial: para Wearable o Tablet por defecto OCR si no se especifica
  const defaultMode =
    initialMode ||
    (deviceCategory === 'Wearable' || deviceCategory === 'Tablet' ? 'ocr' : 'barcode');

  const [mode, setMode] = useState<'barcode' | 'ocr'>(defaultMode);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ocrFeedback, setOcrFeedback] = useState<string>('Enfoca el número de serie...');
  const [isOcrWorkerLoading, setIsOcrWorkerLoading] = useState<boolean>(false);
  const [matchedCode, setMatchedCode] = useState<string | null>(null);
  const [pendingConfirmCode, setPendingConfirmCode] = useState<string | null>(null);
  const [ocrZoom, setOcrZoom] = useState<number>(deviceCategory === 'Wearable' ? 2 : 1);
  const [ocrZoomCaps, setOcrZoomCaps] = useState<{ min: number; max: number } | null>(null);
  const [barcodeZoom, setBarcodeZoom] = useState<number>(1.5);
  const [barcodeZoomCaps, setBarcodeZoomCaps] = useState<{ min: number; max: number } | null>(null);
  const [isBarcodeOcrCapturing, setIsBarcodeOcrCapturing] = useState<boolean>(false);
  const [isInstantCapturing, setIsInstantCapturing] = useState<boolean>(false);
  const [barcodeHint, setBarcodeHint] = useState<string | null>(null);

  // Sincronizar modo cuando se abre el modal para un nuevo dispositivo
  useEffect(() => {
    if (isOpen) {
      const nextMode =
        initialMode ||
        (deviceCategory === 'Wearable' || deviceCategory === 'Tablet' ? 'ocr' : 'barcode');
      setMode(nextMode);
      setOcrZoom(deviceCategory === 'Wearable' ? 2 : 1);
      setPendingConfirmCode(null);
      ocrCandidatesRef.current = [];
    }
  }, [isOpen, initialMode, deviceCategory]);

  // Precalentar el motor OCR en segundo plano nada más montar el componente
  useEffect(() => {
    ocrService.getWorker().catch(() => {});
  }, []);

  // Referencias para Barcode (Html5Qrcode)
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scannerElementId = 'html5-qrcode-reader-modal';

  // Referencias para OCR en vídeo continuo de alta velocidad
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isOcrProcessingRef = useRef<boolean>(false);
  const ocrIntervalRef = useRef<any>(null);
  const ocrPassIndexRef = useRef<number>(0);
  const ocrCandidatesRef = useRef<string[]>([]);
  const ocrZoomRef = useRef<number>(deviceCategory === 'Wearable' ? 2 : 1);
  const ocrHasHardwareZoomRef = useRef<boolean>(false);
  const ReusableCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Detener todos los flujos de cámara y escáner
  const stopAll = async () => {
    if (scannerRef.current && scannerRef.current.isScanning) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch (e) {
        // Ignorar cleanup errors
      }
    }
    if (ocrIntervalRef.current) {
      clearInterval(ocrIntervalRef.current);
      ocrIntervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    isOcrProcessingRef.current = false;
  };

  // Inicializar escáner según el modo activo
  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setMatchedCode(null);
    setPendingConfirmCode(null);
    ocrCandidatesRef.current = [];

    if (mode === 'barcode') {
      startBarcodeScanner();
    } else {
      startOcrScanner();
    }

    return () => {
      stopAll();
    };
  }, [isOpen, mode]);

  // 1. INICIAR ESCÁNER DE CÓDIGOS DE BARRA (DEDICADO A CODE-128 PARA CAJAS Y PANTALLAS *#06#)
  const startBarcodeScanner = async () => {
    await stopAll();
    setBarcodeHint(null);
    setBarcodeZoomCaps(null);
    setBarcodeZoom(1.5);
    try {
      const formats =
        deviceCategory === 'Smartphone'
          ? [Html5QrcodeSupportedFormats.CODE_128]
          : [
              Html5QrcodeSupportedFormats.CODE_128,
              Html5QrcodeSupportedFormats.CODE_39,
              Html5QrcodeSupportedFormats.EAN_13,
              Html5QrcodeSupportedFormats.QR_CODE
            ];

      const html5QrCode = new Html5Qrcode(scannerElementId, {
        verbose: false,
        formatsToSupport: formats,
        useBarCodeDetectorIfSupported: true,
        experimentalFeatures: { useBarCodeDetectorIfSupported: true }
      });
      scannerRef.current = html5QrCode;

      const normalizeAndValidateScannedBarcode = (rawDecoded: string): string | null => {
        let clean = rawDecoded
          .trim()
          .replace(/^(?:S\/?N|IMEI\s*1?|EID)\s*[:.\-]?\s*/i, '')
          .trim();

        // Ignorar códigos QR con URLs (p. ej. "More info on mi.com" o descarga de app en cajas Xiaomi)
        if (/^https?:\/\//i.test(clean) || /mi\.com/i.test(clean)) {
          setBarcodeHint(
            deviceCategory === 'Smartphone'
              ? 'Código QR ignorado · Apunta al código de barras central (IMEI1)'
              : 'Código QR ignorado · Enfoca el 1.er código de barras superior (SN)'
          );
          return null;
        }

        // Ignorar códigos EAN-13 (13 dígitos numéricos), UPC-12 y EAN-8
        if (/^\d{13}$/.test(clean) || /^\d{12}$/.test(clean) || /^\d{8}$/.test(clean)) {
          setBarcodeHint(
            deviceCategory === 'Smartphone'
              ? `Código EAN (${clean}) ignorado · Apunta al código central (IMEI1)`
              : `Código inferior (${clean}) ignorado · Apunta al 1.er código de barras superior (SN)`
          );
          return null;
        }

        // Ignorar EID (>20 dígitos, ej. 89033023553429008800050315610141)
        if (/^\d{16,}$/.test(clean)) {
          setBarcodeHint(
            deviceCategory === 'Smartphone'
              ? 'Código EID ignorado · Apunta al código de barras del medio (IMEI1)'
              : 'Código EID ignorado · Apunta al 1.er código de barras superior (SN)'
          );
          return null;
        }

        // En Smartphone solo aceptamos IMEI válido de 15 dígitos (Luhn), descartando el SN superior de la caja
        if (deviceCategory === 'Smartphone') {
          if (/^\d{15}$/.test(clean) && validateImeiLuhn(clean)) {
            return clean;
          }
          setBarcodeHint('Código SN ignorado · Apunta al código central (IMEI1 de 15 dígitos)');
          return null;
        }

        // Si el código de barras de S/N viene sin la barra '/' (5 dígitos + 9..15 alfanuméricos), insertar '/'
        if (/^\d{5}[A-Z0-9]{9,15}$/i.test(clean) && /[A-Z]/i.test(clean)) {
          clean = `${clean.slice(0, 5)}/${clean.slice(5)}`.toUpperCase();
        }

        // En Audio / Wearable / Tablet ignorar un IMEI puro de 15 dígitos si rozara el código central
        if (/^\d{15}$/.test(clean) && validateImeiLuhn(clean)) {
          setBarcodeHint('Código IMEI ignorado · Apunta al código superior (SN)');
          return null;
        }

        // Si es Audio (Xiaomi Clip), requerir formato de Número de Serie (con '/' o alfanumérico)
        if (deviceCategory === 'Audio') {
          if (clean.includes('/') || (clean.length >= 10 && /[A-Z]/i.test(clean))) {
            return clean.toUpperCase();
          }
          setBarcodeHint(
            'Apunta al 1.er código de barras superior donde indica SN: (ej. 89924/CEAGDF6WC00945)'
          );
          return null;
        }

        return clean;
      };

      await html5QrCode.start(
        { facingMode: 'environment' },
        {
          fps: 25,
          qrbox: { width: 290, height: deviceCategory === 'Smartphone' ? 95 : 105 },
          disableFlip: true,
          videoConstraints: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 }
          }
        },
        (decodedText) => {
          const validCode = normalizeAndValidateScannedBarcode(decodedText);
          if (!validCode) return;

          if (navigator.vibrate) {
            navigator.vibrate(70);
          }
          onScanSuccess(validCode);
          stopAll();
          onClose();
        },
        () => {
          // Ignorar frames sin código
        }
      );

      // Activar enfoque continuo y zoom óptico 1.5x (si la cámara lo soporta) para leer barras finas de cajas al instante
      try {
        const container = document.getElementById(scannerElementId);
        const videoEl = container?.querySelector('video') as HTMLVideoElement | null;
        const stream = videoEl?.srcObject as MediaStream | null;
        const track = stream?.getVideoTracks?.()[0];
        if (track && typeof track.applyConstraints === 'function') {
          const caps = typeof track.getCapabilities === 'function' ? (track.getCapabilities() as any) : null;
          const advanced: any[] = [{ focusMode: 'continuous' }];
          if (caps?.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number') {
            setBarcodeZoomCaps({ min: caps.zoom.min, max: caps.zoom.max });
            const initialZ = deviceCategory === 'Smartphone' ? 1.5 : 1;
            const clamped = Math.max(caps.zoom.min, Math.min(caps.zoom.max, initialZ));
            setBarcodeZoom(clamped);
            advanced.push({ zoom: clamped });
          }
          await track.applyConstraints({ advanced });
        }
      } catch {
        // Ignorar si el dispositivo no soporta focusMode/zoom
      }

      // En Smartphone NO competimos con Tesseract OCR en segundo plano (deja el 100% de CPU al código de barras Code-128).
      // Solo mantenemos asistencia OCR continua para cajas de Audio (Xiaomi Clip).
      if (deviceCategory === 'Audio') {
        ocrIntervalRef.current = setInterval(async () => {
          if (isOcrProcessingRef.current) return;
          const container = document.getElementById(scannerElementId);
          const videoEl = container?.querySelector('video') as HTMLVideoElement | null;
          if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0) return;

          isOcrProcessingRef.current = true;
          try {
            const canvas = buildCroppedFrameCanvas(videoEl, false);
            if (!canvas) return;
            const { detected } = await ocrService.recognizeSnippet(canvas, 'SN');
            if (detected && detected.type === 'SN') {
              if (navigator.vibrate) {
                navigator.vibrate(70);
              }
              onScanSuccess(detected.value);
              stopAll();
              onClose();
            }
          } catch {
            // Ignorar errores puntuales de frame
          } finally {
            isOcrProcessingRef.current = false;
          }
        }, 320);
      }
    } catch (err: any) {
      console.error('Error al inicializar cámara de código de barras:', err);
      setErrorMsg('No se pudo acceder a la cámara. Revisa los permisos en tu navegador.');
    }
  };

  // 2. INICIAR ESCÁNER OCR EN TIEMPO REAL (ULTRA-RÁPIDO PARA RELOJES Y TABLETS)
  const startOcrScanner = async () => {
    await stopAll();
    setIsOcrWorkerLoading(true);
    setOcrFeedback('Activando cámara y lector rápido...');

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMsg('Tu navegador no soporta captura de vídeo en directo.');
        return;
      }

      // Abrir cámara Full HD y calentar worker de Tesseract en paralelo
      const [stream] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1920 },
            height: { ideal: 1080 }
          },
          audio: false
        }),
        ocrService.getWorker()
      ]);

      // Intentar activar autoenfoque continuo y zoom óptico (2x en relojes/bands para máxima nitidez)
      const desiredZoom = deviceCategory === 'Wearable' ? 2 : 1;
      ocrZoomRef.current = desiredZoom;
      setOcrZoom(desiredZoom);
      ocrHasHardwareZoomRef.current = false;
      setOcrZoomCaps(null);

      try {
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          const caps =
            typeof videoTrack.getCapabilities === 'function'
              ? (videoTrack.getCapabilities() as any)
              : null;
          const advancedConstraints: any[] = [{ focusMode: 'continuous' }];
          if (caps?.zoom && typeof caps.zoom.min === 'number' && typeof caps.zoom.max === 'number') {
            setOcrZoomCaps({ min: caps.zoom.min, max: caps.zoom.max });
            ocrHasHardwareZoomRef.current = true;
            const clamped = Math.max(caps.zoom.min, Math.min(caps.zoom.max, desiredZoom));
            advancedConstraints.push({ zoom: clamped });
          }
          if (typeof videoTrack.applyConstraints === 'function') {
            await videoTrack.applyConstraints({ advanced: advancedConstraints });
          }
        }
      } catch {
        // Ignorar si el navegador no expone focusMode/zoom
      }

      streamRef.current = stream;
      setIsOcrWorkerLoading(false);
      setOcrFeedback('Enfoca el Número de Serie en el recuadro...');

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }

      // Iniciar bucle continuo de alta velocidad
      startOcrLoop();
    } catch (err: any) {
      console.error('Error al inicializar OCR:', err);
      setIsOcrWorkerLoading(false);
      setErrorMsg(
        'No se pudo iniciar el escáner OCR. Asegúrate de permitir el acceso a la cámara.'
      );
    }
  };

  const applyOcrZoom = async (targetZoom: number) => {
    setOcrZoom(targetZoom);
    ocrZoomRef.current = targetZoom;
    ocrCandidatesRef.current = [];
    const track = streamRef.current?.getVideoTracks()[0];
    if (track && ocrZoomCaps && typeof track.applyConstraints === 'function') {
      const clamped = Math.max(ocrZoomCaps.min, Math.min(ocrZoomCaps.max, targetZoom));
      try {
        await track.applyConstraints({ advanced: [{ zoom: clamped } as any] });
      } catch {
        // Fallback digital zoom
      }
    }
  };

  /**
   * Calcula umbral óptimo de Otsu sobre un array de luminancias (0-255)
   */
  const computeOtsuThreshold = (hist: Uint32Array, total: number): number => {
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0;
    let wB = 0;
    let maxVar = 0;
    let threshold = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF === 0) break;
      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const between = wB * wF * (mB - mF) * (mB - mF);
      if (between > maxVar) {
        maxVar = between;
        threshold = t;
      }
    }
    return threshold;
  };

  /**
   * Extrae un recorte de alta nitidez (hasta 960px) estrictamente del recuadro guía central.
   * Aplica binarización adaptativa Otsu para pantallas OLED oscuras (texto blanco -> negro puro sobre blanco)
   * y modo claro para tablets.
   */
  const buildCroppedFrameCanvas = (
    video: HTMLVideoElement,
    passMode: boolean | 'oled' | 'light' | 'natural'
  ): HTMLCanvasElement | null => {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;

    const isLegacyBarcodeCall = typeof passMode === 'boolean';
    const digitalZoom = !isLegacyBarcodeCall && !ocrHasHardwareZoomRef.current ? ocrZoomRef.current : 1;

    // Recorte ajustado al bastidor central (evita dedos/mesa alrededor del reloj o smart band)
    const baseW = isLegacyBarcodeCall ? 0.9 : 0.76;
    const baseH = isLegacyBarcodeCall ? 0.55 : 0.48;
    const srcW = Math.max(120, Math.round((vw * baseW) / digitalZoom));
    const srcH = Math.max(80, Math.round((vh * baseH) / digitalZoom));
    const srcX = Math.round((vw - srcW) / 2);
    const srcY = Math.round((vh - srcH) / 2);

    const targetW = Math.min(isLegacyBarcodeCall ? 640 : 960, srcW);
    const scale = targetW / srcW;
    const targetH = Math.round(srcH * scale);

    if (!ReusableCanvasRef.current) {
      ReusableCanvasRef.current = document.createElement('canvas');
    }
    const canvas = ReusableCanvasRef.current;
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(video, srcX, srcY, srcW, srcH, 0, 0, targetW, targetH);

    const resolvedMode: 'oled' | 'light' | 'natural' =
      passMode === true ? 'oled' : passMode === false ? 'natural' : passMode;

    if (resolvedMode === 'oled' || resolvedMode === 'light') {
      const imgData = ctx.getImageData(0, 0, targetW, targetH);
      const d = imgData.data;
      const totalPx = d.length / 4;
      const hist = new Uint32Array(256);
      const grays = new Uint8Array(totalPx);

      for (let p = 0, i = 0; i < d.length; i += 4, p++) {
        const g = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
        grays[p] = g;
        hist[g]++;
      }

      const otsu = computeOtsuThreshold(hist, totalPx);
      // En OLED (texto blanco brillante sobre negro), sesgar ligeramente hacia arriba para eliminar reflejos grises
      const thr = resolvedMode === 'oled' ? Math.min(220, Math.round(otsu * 1.08)) : otsu;

      for (let p = 0, i = 0; i < d.length; i += 4, p++) {
        const isBright = grays[p] >= thr;
        // Tesseract rinde al máximo con texto NEGRO (0) sobre fondo BLANCO (255)
        const val = resolvedMode === 'oled' ? (isBright ? 0 : 255) : isBright ? 255 : 0;
        d[i] = val;
        d[i + 1] = val;
        d[i + 2] = val;
      }
      ctx.putImageData(imgData, 0, 0);
    } else if (!isLegacyBarcodeCall) {
      // Escala de grises con ligero refuerzo de contraste para pasada natural
      const imgData = ctx.getImageData(0, 0, targetW, targetH);
      const d = imgData.data;
      for (let i = 0; i < d.length; i += 4) {
        const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const adj = Math.min(255, Math.max(0, (g - 128) * 1.35 + 128));
        d[i] = adj;
        d[i + 1] = adj;
        d[i + 2] = adj;
      }
      ctx.putImageData(imgData, 0, 0);
    }

    return canvas;
  };

  // Fijar código verificado por consenso y mostrar confirmación instantánea al promotor
  const lockVerifiedCode = (code: string) => {
    setPendingConfirmCode(code);
    setMatchedCode(code);
    if (navigator.vibrate) {
      navigator.vibrate([50, 30, 50]);
    }
    if (ocrIntervalRef.current) {
      clearInterval(ocrIntervalRef.current);
      ocrIntervalRef.current = null;
    }
  };

  const handleConfirmPendingCode = () => {
    if (!pendingConfirmCode) return;
    onScanSuccess(pendingConfirmCode);
    stopAll();
    onClose();
  };

  const handleRescanOcr = () => {
    setPendingConfirmCode(null);
    setMatchedCode(null);
    ocrCandidatesRef.current = [];
    setOcrFeedback('Enfoca el Número de Serie en el recuadro...');
    startOcrLoop();
  };

  // Bucle de análisis continuo con consenso multi-frame (evita lecturas erróneas de un solo frame)
  const startOcrLoop = () => {
    if (ocrIntervalRef.current) clearInterval(ocrIntervalRef.current);

    const passOrder: Array<'oled' | 'light' | 'natural'> =
      deviceCategory === 'Tablet' ? ['light', 'oled', 'natural'] : ['oled', 'oled', 'natural'];

    ocrIntervalRef.current = setInterval(async () => {
      if (isOcrProcessingRef.current || !videoRef.current || pendingConfirmCode) return;
      const video = videoRef.current;
      if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return;

      isOcrProcessingRef.current = true;

      try {
        const passMode = passOrder[ocrPassIndexRef.current % passOrder.length];
        ocrPassIndexRef.current++;

        const canvas = buildCroppedFrameCanvas(video, passMode);
        if (!canvas) return;

        const { rawText, detected } = await ocrService.recognizeSnippet(canvas);

        if (detected) {
          const buf = [...ocrCandidatesRef.current, detected.value].slice(-6);
          ocrCandidatesRef.current = buf;

          const consensus = computeConsensusSerial(buf);
          if (consensus) {
            lockVerifiedCode(consensus);
            return;
          }

          setOcrFeedback(`Verificando lectura (${detected.value})...`);
          return;
        }

        if (rawText && rawText.trim().length > 3) {
          const cleanPreview = rawText
            .trim()
            .replace(/[\r\n]+/g, ' ')
            .replace(/\s+/g, ' ')
            .slice(0, 26);
          setOcrFeedback(`Leyendo: ${cleanPreview}...`);
        } else {
          setOcrFeedback('Mantén firme el Número de Serie en el recuadro...');
        }
      } catch (err) {
        console.warn('Error en frame OCR:', err);
      } finally {
        isOcrProcessingRef.current = false;
      }
    }, 200);
  };

  // Botón de "Capturar Ahora" para forzar lectura en triple pasada sobre el frame actual
  const handleInstantCaptureNow = async () => {
    if (!videoRef.current || pendingConfirmCode || isInstantCapturing) return;
    setIsInstantCapturing(true);
    setOcrFeedback('Analizando captura en alta precisión...');

    try {
      const video = videoRef.current;
      const passes: Array<'oled' | 'light' | 'natural'> = ['oled', 'light', 'natural'];
      const found: string[] = [];

      for (const p of passes) {
        const c = buildCroppedFrameCanvas(video, p);
        if (!c) continue;
        const res = await ocrService.recognizeSnippet(c);
        if (res.detected) {
          found.push(res.detected.value);
          const consensus = computeConsensusSerial([...ocrCandidatesRef.current, ...found]);
          if (consensus) {
            lockVerifiedCode(consensus);
            return;
          }
        }
      }

      if (found.length > 0) {
        // Si solo 1 pasada leyó un candidato válido, mostrarlo igualmente en la tarjeta de confirmación visual
        lockVerifiedCode(found[0]);
        return;
      }

      setOcrFeedback('No se detectó el S/N completo · Prueba acercar o activar 2x');
    } catch {
      // Ignorar
    } finally {
      setIsInstantCapturing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/90 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col">
        {/* Header con Pestañas de Modo */}
        <div className="p-3 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center justify-between mb-2 px-1">
            <div className="flex items-center gap-2 text-white font-bold text-xs sm:text-sm">
              <Camera className="w-4 h-4 text-[#009ca6]" />
              <span>Escáner Rápido S/N e IMEI</span>
            </div>
            <button
              onClick={() => {
                stopAll();
                onClose();
              }}
              className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Selector de Modo: Código de Barras vs OCR Pantalla */}
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-800/80 rounded-2xl border border-slate-700/60">
            <button
              type="button"
              onClick={() => setMode('ocr')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                mode === 'ocr'
                  ? 'bg-gradient-to-r from-teal-500 to-[#009ca6] text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <ScanText className="w-4 h-4" />
              <span>Lector Pantalla (S/N)</span>
              {deviceCategory === 'Wearable' || deviceCategory === 'Tablet' ? (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setMode('barcode')}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-bold transition cursor-pointer ${
                mode === 'barcode'
                  ? 'bg-gradient-to-r from-teal-500 to-[#009ca6] text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Barcode className="w-4 h-4" />
              <span>Código Barras (IMEI)</span>
            </button>
          </div>
        </div>

        {/* Viewport del Escáner */}
        <div className="p-4 flex flex-col items-center">
          {/* Instrucciones según modo */}
          {mode === 'ocr' ? (
            <div className="text-center mb-3">
              <p className="text-xs font-semibold text-slate-200">
                Apunta al <strong className="text-teal-400">Número de Serie</strong> del reloj o
                tablet (en <span className="text-white">Acerca de</span>)
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Lectura automática en 1 o 2 líneas (ej.{' '}
                <span className="font-mono text-teal-300 font-bold">58891/DPAK6H5RH00440</span>)
              </p>
            </div>
          ) : (
            <div className="text-center mb-3">
              <p className="text-xs font-semibold text-slate-200">
                {deviceCategory === 'Audio' ? (
                  <>
                    Apunta al <strong className="text-sky-300">1.er código de barras superior (SN)</strong> de la caja de{' '}
                    <strong className="text-white">Xiaomi Clip</strong>
                  </>
                ) : deviceCategory === 'Smartphone' ? (
                  <>
                    Apunta al <strong className="text-sky-300">código central (IMEI1)</strong> de la caja o a la pantalla <strong className="text-white">*#06#</strong>
                  </>
                ) : (
                  <>
                    Apunta al <strong className="text-sky-300">código de barras</strong> de la caja o etiqueta
                  </>
                )}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {deviceCategory === 'Audio' ? (
                  <>
                    Lee automáticamente el Serial Number (ej.{' '}
                    <span className="font-mono text-teal-300 font-bold">89924/CEAGDF6WC00945</span>) e ignora el EAN inferior
                  </>
                ) : deviceCategory === 'Smartphone' ? (
                  'Ignora automáticamente SN (arriba) y EID (abajo) para capturar el IMEI1 sin fallos'
                ) : (
                  'Lectura instantánea de IMEI o Número de Serie (S/N)'
                )}
              </p>
              {barcodeHint && (
                <p className="text-[11px] font-bold text-amber-300 bg-amber-500/15 border border-amber-400/30 rounded-xl px-2.5 py-1 mt-1.5">
                  {barcodeHint}
                </p>
              )}
            </div>
          )}

          {/* Contenedor Visual de Cámara */}
          <div className="relative w-full overflow-hidden rounded-2xl bg-black border border-slate-700 min-h-[280px] max-h-[340px] flex items-center justify-center">
            {/* 1. MODO OCR: Video Stream Directo + Guía Central + Zoom 1x/2x */}
            {mode === 'ocr' && (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={!ocrZoomCaps && ocrZoom > 1 ? { transform: `scale(${ocrZoom})` } : undefined}
                  className="w-full h-full object-cover min-h-[280px] transition-transform duration-200"
                />

                {/* Selector rápido de Zoom 1x / 2x en esquina superior derecha */}
                {!pendingConfirmCode && (
                  <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1 bg-black/65 backdrop-blur-md p-1 rounded-full border border-white/15">
                    {[1, 2].map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => applyOcrZoom(z)}
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-black transition cursor-pointer ${
                          ocrZoom === z
                            ? 'bg-[#ff6900] text-white shadow-xs'
                            : 'text-white/75 hover:text-white'
                        }`}
                      >
                        {z}x
                      </button>
                    ))}
                  </div>
                )}

                {/* Overlay Guía Central para OCR */}
                <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
                  {/* Recuadro de Enfoque Adaptado a S/N de Relojes / Smart Band (2 líneas) y Tablets */}
                  <div
                    className={`relative w-[78%] h-[135px] sm:h-[150px] rounded-2xl border-2 transition-all duration-200 flex items-center justify-center ${
                      matchedCode
                        ? 'border-emerald-400 bg-emerald-500/20 shadow-[0_0_25px_rgba(52,211,153,0.6)]'
                        : 'border-[#ff6900]/90 bg-transparent shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]'
                    }`}
                  >
                    {/* Esquinas decorativas iluminadas */}
                    <div className="absolute -top-1 -left-1 w-4 h-4 border-t-3 border-l-3 border-white rounded-tl-md" />
                    <div className="absolute -top-1 -right-1 w-4 h-4 border-t-3 border-r-3 border-white rounded-tr-md" />
                    <div className="absolute -bottom-1 -left-1 w-4 h-4 border-b-3 border-l-3 border-white rounded-bl-md" />
                    <div className="absolute -bottom-1 -right-1 w-4 h-4 border-b-3 border-r-3 border-white rounded-br-md" />

                    {!matchedCode && (
                      <span className="absolute -bottom-6 text-[10px] font-bold text-white/90 tracking-wide drop-shadow whitespace-nowrap">
                        Encuadra solo el Número de Serie
                      </span>
                    )}
                  </div>

                  {/* Estado en directo debajo del visor */}
                  {!pendingConfirmCode && (
                    <div className="mt-8 px-3 py-1 rounded-full bg-slate-900/85 border border-slate-700/80 backdrop-blur-xs flex items-center gap-2 text-[11px] text-slate-300">
                      {isOcrWorkerLoading ? (
                        <>
                          <Loader2 className="w-3 h-3 text-teal-400 animate-spin" />
                          <span>Iniciando lector de alta precisión...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3 h-3 text-[#ff6900] shrink-0" />
                          <span className="truncate max-w-[250px]">{ocrFeedback}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* 2. MODO BARCODE: Html5QrCode Container + Zoom óptico si disponible */}
            {mode === 'barcode' && (
              <>
                <div id={scannerElementId} className="w-full" />
                {barcodeZoomCaps && (
                  <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1 bg-black/65 backdrop-blur-md p-1 rounded-full border border-white/15">
                    {[1, 1.5, 2].map((z) => {
                      const active = Math.abs(barcodeZoom - z) < 0.2;
                      return (
                        <button
                          key={z}
                          type="button"
                          onClick={async () => {
                            const container = document.getElementById(scannerElementId);
                            const videoEl = container?.querySelector('video') as HTMLVideoElement | null;
                            const stream = videoEl?.srcObject as MediaStream | null;
                            const track = stream?.getVideoTracks?.()[0];
                            if (track && typeof track.applyConstraints === 'function') {
                              const clamped = Math.max(barcodeZoomCaps.min, Math.min(barcodeZoomCaps.max, z));
                              setBarcodeZoom(clamped);
                              try {
                                await track.applyConstraints({ advanced: [{ zoom: clamped } as any] });
                              } catch {}
                            }
                          }}
                          className={`px-2 py-0.5 rounded-full text-[11px] font-black transition cursor-pointer ${
                            active ? 'bg-[#ff6900] text-white shadow-xs' : 'text-white/75 hover:text-white'
                          }`}
                        >
                          {z}x
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Botón de respaldo puntual OCR solo si el usuario lo pulsa (no roba CPU mientras lee barras) */}
          {mode === 'barcode' && deviceCategory === 'Smartphone' && (
            <button
              type="button"
              disabled={isBarcodeOcrCapturing}
              onClick={async () => {
                const container = document.getElementById(scannerElementId);
                const videoEl = container?.querySelector('video') as HTMLVideoElement | null;
                if (!videoEl || videoEl.readyState < 2 || videoEl.videoWidth === 0) return;
                setIsBarcodeOcrCapturing(true);
                setBarcodeHint('Leyendo texto IMEI1 de la etiqueta...');
                try {
                  const canvas = buildCroppedFrameCanvas(videoEl, false);
                  if (canvas) {
                    const { detected } = await ocrService.recognizeSnippet(canvas, 'IMEI');
                    if (detected && detected.type === 'IMEI') {
                      if (navigator.vibrate) navigator.vibrate(70);
                      onScanSuccess(detected.value);
                      stopAll();
                      onClose();
                      return;
                    }
                  }
                  setBarcodeHint('No se leyó el IMEI impreso. Apunta recto a las barras de IMEI1.');
                } catch {
                  setBarcodeHint('Error al leer texto. Sigue apuntando al código de barras.');
                } finally {
                  setIsBarcodeOcrCapturing(false);
                }
              }}
              className="mt-2.5 w-full py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer border border-slate-700"
            >
              <Zap className="w-3.5 h-3.5 text-teal-400" />
              <span>
                {isBarcodeOcrCapturing
                  ? 'Leyendo IMEI1 impreso...'
                  : '¿No lee las barras? Leer IMEI1 impreso'}
              </span>
            </button>
          )}

          {/* TARJETA DE VERIFICACIÓN RÁPIDA EN 1 TOQUE (CUANDO EL CONSENSO FIJA EL S/N) */}
          {mode === 'ocr' && pendingConfirmCode ? (
            <div className="mt-3 w-full bg-emerald-950/80 border border-emerald-400/70 rounded-2xl p-3.5 space-y-3 animate-fadeIn">
              <div className="text-center">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
                  Número de Serie verificado · Comprueba y confirma
                </span>
                <p className="font-mono text-base sm:text-lg font-black text-white tracking-wider mt-1 select-all">
                  {formatSerialGrouped(pendingConfirmCode)}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleRescanOcr}
                  className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-[0.98] text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reescanear</span>
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPendingCode}
                  className="py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-lg cursor-pointer transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirmar</span>
                </button>
              </div>
            </div>
          ) : mode === 'ocr' && !matchedCode ? (
            <button
              type="button"
              onClick={handleInstantCaptureNow}
              disabled={isOcrWorkerLoading || isInstantCapturing}
              className="mt-3 w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-[#009ca6] to-teal-500 hover:brightness-110 active:scale-[0.99] text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer transition"
            >
              <Zap className="w-4 h-4" />
              <span>
                {isInstantCapturing
                  ? 'Analizando alta precisión...'
                  : 'Capturar Número de Serie Ahora'}
              </span>
            </button>
          ) : null}

          {errorMsg && (
            <div className="mt-3 p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-950/70 border-t border-slate-800 flex items-center justify-between">
          <div className="text-[10px] text-slate-400 flex items-center gap-1.5 pl-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>
              {mode === 'ocr' ? 'Detección rápida S/N activa' : 'Escáner Barcode activo'}
            </span>
          </div>
          <button
            onClick={() => {
              stopAll();
              onClose();
            }}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
};

import { createWorker, PSM } from 'tesseract.js';

/**
 * Validador del algoritmo Luhn para IMEIs de 15 dígitos (módulo 10)
 */
export function validateImeiLuhn(imei: string): boolean {
  const clean = (imei || '').replace(/\D/g, '');
  if (clean.length !== 15) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let d = parseInt(clean[i], 10);
    // Posición impar (índice 1, 3, 5... 0-based) se multiplica por 2
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

/**
 * Validador del formato oficial de Número de Serie Xiaomi / Redmi (Relojes, Smart Bands y Tablets):
 * - Formato estándar Xiaomi (19-20 caracteres): 5 dígitos + '/' (o '-') + 13-15 caracteres alfanuméricos
 *   Ejemplos: 58891/DPAK6H5RH00440, 65343/CRAG525ZK01403, 68707/EFAPBS6QD00345
 * - Formato compacto Watch / Band (15 caracteres): 5 dígitos + '/' (o '-') + 9 caracteres alfanuméricos
 *   Ejemplos: 75789/05Z400407, 70399/Y5VW00838, 65573/W5RA01635
 */
export function validateSerialFormat(serial: string): boolean {
  const clean = (serial || '').trim().toUpperCase().replace(/-/g, '/');
  return /^\d{5}\/[A-Z0-9]{9,16}$/.test(clean);
}

export interface ExtractedCode {
  value: string;
  type: 'SN' | 'IMEI';
  rawText: string;
}

/**
 * Helper para corregir confusiones típicas de OCR en los primeros 5 dígitos numéricos (O->0, S->5, I/l->1, B->8, Z->2, G->6)
 */
function fixDigitPrefix(str: string): string {
  return str
    .replace(/[OQ]/gi, '0')
    .replace(/[I|l!]/g, '1')
    .replace(/[Z]/gi, '2')
    .replace(/[S$]/gi, '5')
    .replace(/[G]/gi, '6')
    .replace(/[B]/gi, '8');
}

/**
 * Limpia y normaliza el sufijo alfanumérico del número de serie.
 * En los números de serie Xiaomi (ej. 58891/DPAK6H5RH00440 o 75789/05Z400407),
 * los últimos 5 caracteres suelen ser dígitos numéricos correlativos (ej. 00440, 01403, 00345)
 * donde la cámara a menudo confunde el '0' con la letra 'O'.
 */
function normalizeSerialSuffix(rawSuffix: string): string {
  const clean = rawSuffix.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  if (clean.length < 9) return clean;

  // En los últimos 5 caracteres, si son mayoritariamente numéricos o 'O'/'I'/'S'/'B', corregir 'O' -> '0'
  const head = clean.slice(0, -5);
  const tail = clean
    .slice(-5)
    .replace(/O/g, '0')
    .replace(/[Il]/g, '1');

  return head + tail;
}

/**
 * Construye y valida un candidato de Número de Serie a partir de prefijo (5 dígitos) y sufijo.
 * Exige las longitudes reales oficiales de Xiaomi para evitar aceptar seriales cortados en 2 líneas:
 * - 14 caracteres tras '/' (20 totales): Watch, Smart Band, Audio y Tablets largas (ej. 58891/DPAK6H5RH00440, 55453/DYAMJQ4TR19230)
 * - 9 caracteres tras '/' (15 totales): Tablets compactas (ej. 75789/05Z400407, 65573/W5RA01635)
 */
function buildValidSerialCandidate(rawPrefix: string, rawSuffix: string): string | null {
  const prefix = fixDigitPrefix(rawPrefix);
  if (!/^\d{5}$/.test(prefix)) return null;

  const suffix = normalizeSerialSuffix(rawSuffix);
  if (suffix.length !== 14 && suffix.length !== 9) {
    return null;
  }

  // En los seriales Xiaomi reales de 14 o 9 chars, el sufijo contiene al menos 2 letras y 2 dígitos
  const letterCount = (suffix.match(/[A-Z]/g) || []).length;
  const digitCount = (suffix.match(/\d/g) || []).length;
  if (letterCount < 2 || digitCount < 2) {
    return null;
  }

  const candidate = `${prefix}/${suffix}`;
  if (validateSerialFormat(candidate)) {
    return candidate;
  }
  return null;
}

/**
 * Consenso multi-frame para evitar errores de un solo frame borroso:
 * - Devuelve inmediatamente si 2 lecturas coinciden al 100%.
 * - Con 3 lecturas de igual longitud y mismo prefijo, aplica votación mayoría carácter a carácter.
 */
export function computeConsensusSerial(candidates: string[]): string | null {
  if (candidates.length < 2) return null;

  // 1. Coincidencia exacta (2 o más frames idénticos)
  const freq: Record<string, number> = {};
  for (const c of candidates) {
    freq[c] = (freq[c] || 0) + 1;
    if (freq[c] >= 2) return c;
  }

  // 2. Votación carácter a carácter con 3+ frames del mismo formato y prefijo
  if (candidates.length >= 3) {
    const latest = candidates[candidates.length - 1];
    const prefix = latest.slice(0, 6); // "58891/"
    const sameGroup = candidates.filter((c) => c.length === latest.length && c.startsWith(prefix));
    if (sameGroup.length >= 3) {
      const sample = sameGroup.slice(-4);
      let voted = '';
      for (let i = 0; i < latest.length; i++) {
        const counts: Record<string, number> = {};
        let bestChar = '';
        let bestCount = 0;
        for (const s of sample) {
          const ch = s[i];
          counts[ch] = (counts[ch] || 0) + 1;
          if (counts[ch] > bestCount) {
            bestCount = counts[ch];
            bestChar = ch;
          }
        }
        // Exigir mayoría clara (>= 2 coincidencias en cada posición)
        if (bestCount < 2) return null;
        voted += bestChar;
      }
      if (validateSerialFormat(voted)) return voted;
    }
  }

  return null;
}

/**
 * Formatea un Número de Serie en bloques legibles de un vistazo (ej. "58891 / DPAK6 H5RH0 0440")
 */
export function formatSerialGrouped(serial: string): string {
  const clean = (serial || '').trim().toUpperCase();
  const slashIdx = clean.indexOf('/');
  if (slashIdx === -1) return clean;
  const pref = clean.slice(0, slashIdx);
  const suf = clean.slice(slashIdx + 1);
  if (suf.length === 14) {
    return `${pref} / ${suf.slice(0, 5)} ${suf.slice(5, 10)} ${suf.slice(10)}`;
  }
  if (suf.length === 9) {
    return `${pref} / ${suf.slice(0, 4)} ${suf.slice(4)}`;
  }
  return `${pref} / ${suf}`;
}

/**
 * Analiza un texto obtenido por OCR y extrae instantáneamente el Número de Serie (S/N) de Reloj/Band/Tablet o IMEI.
 * Optimizado para pantallas OLED de Xiaomi Watch, Smart Band y Tablets donde el número de serie aparece en 1, 2 o 3 líneas:
 * - Watch:      "58891/DPAK6H5RH0" + "\n0440"       -> "58891/DPAK6H5RH00440"
 * - Smart Band: "55453/DYAM"       + "\nJQ4TR19230" -> "55453/DYAMJQ4TR19230"
 * - Tablet:     "75789/05Z400407"                   -> "75789/05Z400407"
 */
export function findSerialOrImeiInText(
  rawText: string,
  preferredType?: 'IMEI' | 'SN'
): ExtractedCode | null {
  if (!rawText) return null;

  const cleanedText = rawText
    .replace(/[|\\]/g, '/')
    .replace(/[“”"«»~_]/g, ' ');

  const UI_NOISE_RE = /^(NORMATIVA|ACERCA|NUMERO|SERIE|MODELO|ESTADO|VERSION|SISTEMA|BATERIA)$/i;

  const lines = cleanedText
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Si se solicita explícitamente IMEI (Smartphone en caja o pantalla *#06#),
  // priorizar IMEI1 / IMEI e ignorar por completo SN y EID (números >15 dígitos).
  if (preferredType === 'IMEI') {
    const labeledImeiMatch = cleanedText.match(/IMEI\s*1?\s*[:.\-]?\s*(\d{15})\b/i);
    if (labeledImeiMatch && validateImeiLuhn(labeledImeiMatch[1])) {
      return { value: labeledImeiMatch[1], type: 'IMEI', rawText };
    }

    // Eliminar bloques EID o cadenas >=16 dígitos para no extraer falsos IMEIs del EID
    const textWithoutLongNumbers = cleanedText
      .replace(/\bEID\b\s*[:.\-]?\s*\d{16,40}/gi, ' ')
      .replace(/\b\d{16,40}\b/g, ' ')
      .toUpperCase()
      .replace(/[\r\n]+/g, ' ');

    const exact15Matches = textWithoutLongNumbers.match(/\b\d{15}\b/g);
    if (exact15Matches) {
      for (const cand of exact15Matches) {
        if (validateImeiLuhn(cand)) {
          return { value: cand, type: 'IMEI', rawText };
        }
      }
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // 1. DETECCIÓN MULTI-LÍNEA (PRIORIZA UNIR LÍNEA 1 + LÍNEA 2 ANTES DE CORTAR)
  // ---------------------------------------------------------------------------
  for (let i = 0; i < lines.length; i++) {
    const lineClean = lines[i].replace(/\s+/g, '');
    const prefixSlashMatch = lineClean.match(/([0-9OQIl!ZSBG]{5})[/\-]([A-Z0-9]{0,16})/i);
    if (!prefixSlashMatch) continue;

    const rawPref = prefixSlashMatch[1];
    const firstPart = prefixSlashMatch[2] || '';

    // 1A. Primero: si ya tiene 14 caracteres exactos en la misma línea
    if (firstPart.length === 14) {
      const cand = buildValidSerialCandidate(rawPref, firstPart);
      if (cand) return { value: cand, type: 'SN', rawText };
    }

    // 1B. Intentar unir con la siguiente línea (Watch: 10+4=14; Smart Band: 4+10=14)
    if (i + 1 < lines.length) {
      const nextLineTokens = (lines[i + 1].match(/[A-Z0-9]{2,14}/gi) || []).filter(
        (t) => !UI_NOISE_RE.test(t)
      );
      for (const token of nextLineTokens) {
        const combined = firstPart + token;
        if (combined.length === 14 || combined.length === 9) {
          const cand = buildValidSerialCandidate(rawPref, combined);
          if (cand) return { value: cand, type: 'SN', rawText };
        }
        // Si se pasó por 1-2 chars de ruido de borde en la 2ª línea
        if (combined.length > 14 && combined.length <= 16) {
          const cand14 = buildValidSerialCandidate(rawPref, combined.slice(0, 14));
          if (cand14) return { value: cand14, type: 'SN', rawText };
        }

        // 1C. Caso excepcional: partido en 3 líneas (Smart Band muy estrecha)
        if (combined.length < 14 && i + 2 < lines.length) {
          const thirdTokens = (lines[i + 2].match(/[A-Z0-9]{2,10}/gi) || []).filter(
            (t) => !UI_NOISE_RE.test(t)
          );
          for (const t3 of thirdTokens) {
            const combined3 = combined + t3;
            if (combined3.length === 14) {
              const cand3 = buildValidSerialCandidate(rawPref, combined3);
              if (cand3) return { value: cand3, type: 'SN', rawText };
            }
          }
        }
      }
    }

    // 1D. Solo si NO formó 14 chars con la línea siguiente, aceptar tablet compacta de 9 chars exactos
    if (firstPart.length === 9) {
      const cand9 = buildValidSerialCandidate(rawPref, firstPart);
      if (cand9) return { value: cand9, type: 'SN', rawText };
    }
  }

  // ---------------------------------------------------------------------------
  // 2. EXPRESIÓN REGULAR GLOBAL MULTILÍNEA (ADMITE LETRAS Y DÍGITOS EN LÍNEA 2)
  // ---------------------------------------------------------------------------
  const splitSerialRegex =
    /([0-9OQIl!ZSBG]{5})\s*[/\-]\s*([A-Z0-9]{3,14})(?:[\s\r\n~—\-]+([A-Z0-9]{2,11}))?/gi;
  let match: RegExpExecArray | null;
  while ((match = splitSerialRegex.exec(cleanedText)) !== null) {
    const rawPref = match[1];
    const part1 = match[2] || '';
    const part2 = match[3] && !UI_NOISE_RE.test(match[3]) ? match[3] : '';

    if (part2) {
      const joined = part1 + part2;
      const candJoined = buildValidSerialCandidate(
        rawPref,
        joined.length > 14 && joined.length <= 16 ? joined.slice(0, 14) : joined
      );
      if (candJoined) return { value: candJoined, type: 'SN', rawText };
    }

    const candSingle = buildValidSerialCandidate(rawPref, part1);
    if (candSingle) return { value: candSingle, type: 'SN', rawText };
  }

  if (preferredType === 'SN') {
    return null;
  }

  // ---------------------------------------------------------------------------
  // 3. BÚSQUEDA DE IMEIs DE 15 DÍGITOS (CON VALIDACIÓN MATEMÁTICA LUHN)
  // ---------------------------------------------------------------------------
  const normalized = cleanedText
    .replace(/\bEID\b\s*[:.\-]?\s*\d{16,40}/gi, ' ')
    .replace(/\b\d{16,40}\b/g, ' ')
    .toUpperCase()
    .replace(/[\r\n]+/g, ' ');
  const candidateDigits = normalized.match(/\b\d{15}\b/g);
  if (candidateDigits) {
    for (const cand of candidateDigits) {
      if (validateImeiLuhn(cand)) {
        return { value: cand, type: 'IMEI', rawText };
      }
    }
  }

  return null;
}

// Gestor de Worker de Tesseract optimizado para velocidad en móviles
class OcrService {
  private worker: any = null;
  private isInitializing = false;
  private initPromise: Promise<any> | null = null;

  public async getWorker() {
    if (this.worker) return this.worker;
    if (this.initPromise) return this.initPromise;

    this.isInitializing = true;
    this.initPromise = (async () => {
      try {
        const worker = await createWorker('eng');
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
          tessedit_char_whitelist:
            '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ/- \n\r'
        });
        this.worker = worker;
        this.isInitializing = false;
        return worker;
      } catch (err) {
        console.error('Error al inicializar Tesseract OCR Worker:', err);
        this.isInitializing = false;
        this.initPromise = null;
        throw err;
      }
    })();

    return this.initPromise;
  }

  /**
   * Procesa un canvas o imagen con OCR y busca automáticamente el S/N o IMEI
   */
  public async recognizeSnippet(
    canvasOrBlob: HTMLCanvasElement | Blob | string,
    preferredType?: 'IMEI' | 'SN'
  ): Promise<{
    rawText: string;
    detected: ExtractedCode | null;
  }> {
    const worker = await this.getWorker();
    const result = await worker.recognize(canvasOrBlob);
    const rawText = result?.data?.text || '';
    const detected = findSerialOrImeiInText(rawText, preferredType);
    return { rawText, detected };
  }

  public async terminate() {
    if (this.worker) {
      try {
        await this.worker.terminate();
      } catch (e) {
        // Ignorar cleanup errors
      }
      this.worker = null;
      this.initPromise = null;
    }
  }
}

export const ocrService = new OcrService();

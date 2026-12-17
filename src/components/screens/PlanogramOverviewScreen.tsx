import React, { useState, useMemo, useEffect, useRef } from 'react';
import { StoreCenter, PlanogramPosition, PositionAuditState, UserProfile, VisualElementAuditState } from '../../types';
import { DbService } from '../../services/dbService';
import { getPositionsForSpace } from '../../data/defaultData';
import { getImplantationPlanogramImageKeyForStore, getX18StoreCampaignConfig } from '../../data/implantationCampaignData';
import { PLANOGRAM_IMAGES, getStoreSpecificPlanogramImage } from '../../data/planogramImages';
import { getStorePosmConfig, StorePosmItem } from '../../data/storePosmData';
import { InteractiveColumnCanvas } from '../3d/InteractiveColumnCanvas';
import { PosmInspectModal } from '../PosmInspectModal';
import { RetailerLogo } from '../RetailerLogos';
import { 
  ArrowLeft, 
  HelpCircle, 
  Layers, 
  ChevronRight, 
  CheckCircle2, 
  AlertTriangle, 
  Clock, 
  Smartphone,
  Watch,
  Headphones,
  Tablet,
  Maximize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Sparkles,
  ShieldCheck,
  Building2,
  Ruler,
  Eye,
  Check,
  X,
  RotateCcw as ResetIcon
} from 'lucide-react';

interface PlanogramOverviewScreenProps {
  store: StoreCenter;
  currentUser?: UserProfile;
  auditStates: Record<string, PositionAuditState>;
  initialActiveSpace?: string;
  onActiveSpaceChange?: (space: string) => void;
  initialSelectedPositionId?: string | null;
  onSelectPositionIdChange?: (posId: string) => void;
  initialViewMode?: 'visual' | 'list';
  onViewModeChange?: (mode: 'visual' | 'list') => void;
  onSelectPosition: (pos: PlanogramPosition) => void;
  onFinishAudit: () => void;
  onBack: () => void;
  onResetAudit?: () => void;
}

export const PlanogramOverviewScreen: React.FC<PlanogramOverviewScreenProps> = ({
  store,
  currentUser,
  auditStates,
  initialActiveSpace,
  onActiveSpaceChange,
  initialSelectedPositionId,
  onSelectPositionIdChange,
  initialViewMode,
  onViewModeChange,
  onSelectPosition,
  onFinishAudit,
  onBack,
  onResetAudit
}) => {
  const [viewMode, setViewModeState] = useState<'visual' | 'list'>(initialViewMode || 'visual');
  const setViewMode = (mode: 'visual' | 'list') => {
    setViewModeState(mode);
    if (onViewModeChange) onViewModeChange(mode);
  };
  const [showLegend, setShowLegend] = useState(false);
  const [listFilter, setListFilter] = useState<'all' | 'pending' | 'ok' | 'incident'>('all');
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);

  const handleCanvasTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchStartDistRef.current = Math.hypot(dx, dy);
      pinchStartZoomRef.current = zoomLevel;
    }
  };

  const handleCanvasTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / pinchStartDistRef.current;
      const nextZoom = Math.min(2.0, Math.max(0.85, pinchStartZoomRef.current * ratio));
      setZoomLevel(nextZoom);
    }
  };

  const handleCanvasTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchStartDistRef.current = null;
    }
  };

  const posmConfig = useMemo(() => getStorePosmConfig(store.tiendaId), [store.tiendaId]);
  const posmItems = useMemo(() => posmConfig?.elementos || [], [posmConfig]);

  const availableSpaces = useMemo(() => {
    const raw = store.availableSpaces && store.availableSpaces.length > 0
      ? store.availableSpaces
      : ['MESA 1 · Cara 1', 'MESA 1 · Cara 2', 'WALL', 'LINEAL SMARTWATCH'];

    const list: string[] = [];

    // 1. Unificar mesas en pestañas limpias: MESA 1, MESA 2, MESA 3
    const hasMesa1 = raw.some(s => s.toUpperCase().includes('MESA 1'));
    const hasMesa2 = raw.some(s => s.toUpperCase().includes('MESA 2'));
    const hasMesa3 = raw.some(s => s.toUpperCase().includes('MESA 3'));

    if (hasMesa1) list.push('MESA 1');
    if (hasMesa2) list.push('MESA 2');
    if (hasMesa3) list.push('MESA 3');

    // 2. Otros espacios (Wall, Lineal, Miniwall)
    raw.forEach(s => {
      const u = s.toUpperCase();
      if (u.includes('MESA')) return; // Ya unificadas
      if (u.includes('COLUMNA')) return; // Se gestiona dentro de POSM
      // En tiendas con Columna y Miniwall, el miniwall también debe auditarse en smartphones (balda)
      if (!list.includes(s)) list.push(s);
    });

    // Si la tienda tiene Miniwall en su configuración y no está en la lista, añadirlo para auditar los productos de su balda
    if (posmConfig?.hasMiniwall && !list.includes('MINIWALL')) {
      list.push('MINIWALL');
    }

    // 3. Pestaña unificada POSM (deshabilitada temporalmente para priorizar recogida de datos de dispositivos)
    const ENABLE_POSM_AUDIT: boolean = false;
    const hasPosm = ENABLE_POSM_AUDIT && ((posmItems && posmItems.length > 0) || posmConfig?.hasColumnas || posmConfig?.hasWall || posmConfig?.hasMiniwall);
    if (hasPosm && !list.includes('POSM')) {
      list.push('POSM');
    }

    return list.length > 0 ? list : ['MESA 1'];
  }, [store.availableSpaces, posmConfig, posmItems]);

  const [activeSpace, setActiveSpaceState] = useState<string>(() => {
    if (initialActiveSpace) {
      // Normalizar si venía de un formato anterior con cara (ej. 'MESA 1 · Cara 1' -> 'MESA 1')
      const normalized = initialActiveSpace.includes('MESA 1') ? 'MESA 1'
        : initialActiveSpace.includes('MESA 2') ? 'MESA 2'
        : initialActiveSpace.includes('MESA 3') ? 'MESA 3'
        : initialActiveSpace.includes('COLUMNA') ? 'POSM'
        : initialActiveSpace;
      if (availableSpaces.includes(normalized)) return normalized;
    }
    return availableSpaces[0];
  });
  const setActiveSpace = (space: string) => {
    setActiveSpaceState(space);
    if (onActiveSpaceChange) onActiveSpaceChange(space);
  };
  const isPosmActive = activeSpace.toUpperCase() === 'POSM' || activeSpace.toUpperCase().includes('COLUMNA');
  const isColumnaActive = isPosmActive && Boolean(posmConfig?.hasColumnas);
  const isMesaActive = activeSpace.toUpperCase().startsWith('MESA');
  const isPosmTabActive = isPosmActive;
  const positions = isPosmActive ? [] : getPositionsForSpace(store.tipoEspacioId, activeSpace, store);

  const [posmStates, setPosmStates] = useState<Record<string, VisualElementAuditState>>(() => {
    return DbService.getAuditPosmDraft(store.tiendaId) || {};
  });
  const [inspectingPosmItem, setInspectingPosmItem] = useState<StorePosmItem | null>(null);
  const [selectedColumnFace, setSelectedColumnFace] = useState<number>(1);
  const [showPosmDrawer, setShowPosmDrawer] = useState<boolean>(false);

  const handleSavePosmState = (st: VisualElementAuditState) => {
    const updated = { ...posmStates, [st.elementoId]: st };
    setPosmStates(updated);
    DbService.saveAuditPosmDraft(store.tiendaId, updated);
  };

  const auditedPosmCount = useMemo(() => {
    return posmItems.filter((it) => {
      const st = posmStates[it.id];
      return st && (st.estadoVisual === 'OK' || st.estadoVisual === 'Incidencia');
    }).length;
  }, [posmItems, posmStates]);

  const hasWall = Boolean(store.availableSpaces && store.availableSpaces.some(s => s.toUpperCase().includes('WALL') && !s.toUpperCase().includes('MINIWALL')));
  const hasMiniwall = Boolean(store.availableSpaces && store.availableSpaces.some(s => s.toUpperCase().includes('MINIWALL')));
  const hasWallOrMiniwall = Boolean(hasWall || hasMiniwall || posmConfig?.hasWall || posmConfig?.hasMiniwall);

  // Clasificación de los 4 escenarios de tienda para la auditoría de POSM
  const isColumnaStore = Boolean(posmConfig?.hasColumnas);
  const isOnlyMiniwallStore = !isColumnaStore && Boolean(posmConfig?.hasMiniwall || hasMiniwall) && !hasWall && !posmConfig?.hasWall;
  const isOnlyWallStore = !isColumnaStore && !posmConfig?.hasMiniwall && !hasMiniwall && (hasWall || Boolean(posmConfig?.hasWall));
  const isOnlyTopTablesStore = !isColumnaStore && !isOnlyMiniwallStore && !isOnlyWallStore;
  const isDiagonalMar = store.tiendaId === 'MIESS00026' || store.nombreTienda.toLowerCase().includes('diagonal mar');
  // Si la tienda NO tiene columna de 4 lados, solo tiene 1 lado y la lona de Xiaomi 17 Ultra es la minilona del MiniWall
  const isMiniwallX17 = Boolean(
    !isColumnaStore && (
      isDiagonalMar ||
      isOnlyMiniwallStore ||
      posmItems.some(it => it.tipo === 'miniwall' && it.campanaOficial.toUpperCase().includes('17 ULTRA'))
    )
  );

  // Elementos Top Table (Duratrans / Filminas) para tiendas sin columna ni wall
  const topTableItems = useMemo(() => {
    return posmItems.filter(it => it.tipo === 'top_table');
  }, [posmItems]);

  const [selectedTopTableId, setSelectedTopTableId] = useState<string>(() => {
    return topTableItems[0]?.id || '';
  });

  useEffect(() => {
    if (topTableItems.length > 0 && (!selectedTopTableId || !topTableItems.some(it => it.id === selectedTopTableId))) {
      setSelectedTopTableId(topTableItems[0].id);
    }
  }, [topTableItems, selectedTopTableId]);

  const activeTopTableItem = useMemo(() => {
    return topTableItems.find(it => it.id === selectedTopTableId) || topTableItems[0];
  }, [topTableItems, selectedTopTableId]);

  const getTopTableVisualImage = (item?: StorePosmItem) => {
    if (!item) return PLANOGRAM_IMAGES.table2Mesa1Cara1NoWall;

    const ubic = (item.ubicacion || '').toUpperCase();
    const nom = (item.nombre || '').toUpperCase();
    const caraNum = item.caraNumero || 1;

    // Si es Mesa 2:
    if (ubic.includes('MESA 2') || nom.includes('MESA 2') || caraNum === 3 || caraNum === 4) {
      if (caraNum === 4 || ubic.includes('CARA B') || ubic.includes('CARA 2')) {
        return PLANOGRAM_IMAGES.table2Mesa2Pad8ProCara2;
      }
      return PLANOGRAM_IMAGES.table2Mesa2Cara1NoWall;
    }

    // Si es Mesa 3 (ej. Media Girona):
    if (ubic.includes('MESA 3') || nom.includes('MESA 3') || caraNum === 5 || caraNum === 6) {
      if (caraNum === 6 || ubic.includes('CARA B') || ubic.includes('CARA 2')) {
        return PLANOGRAM_IMAGES.table1Cara2;
      }
      return PLANOGRAM_IMAGES.table1Cara1;
    }

    // Mesa 1:
    if (caraNum === 2 || ubic.includes('CARA B') || ubic.includes('CARA 2') || nom.includes('CARA 2') || nom.includes('CARA B')) {
      return store.tipoEspacioId.includes('Table 1') ? PLANOGRAM_IMAGES.table1Cara2 : PLANOGRAM_IMAGES.table2Mesa1Cara2NoWall;
    }
    return store.tipoEspacioId.includes('Table 1') ? PLANOGRAM_IMAGES.table1Cara1 : PLANOGRAM_IMAGES.table2Mesa1Cara1NoWall;
  };
  const isTable1 = store.tipoEspacioId.includes('Table 1');
  const isTable2 = store.tipoEspacioId.includes('Table 2');
  const isTableCrf = store.tipoEspacioId.includes('Table CRF');
  const isLinealActive = activeSpace.toUpperCase().includes('LINEAL') || activeSpace.toUpperCase().includes('SMARTWATCH');
  const isMiniWallActive = activeSpace.toUpperCase().includes('MINIWALL');
  const isWallActive = activeSpace.toUpperCase().includes('WALL') && !isMiniWallActive;
  const isMesa2Active = activeSpace.toUpperCase().includes('MESA 2');

  // Sub-selector Cara 1 y Cara 2 en mesas unificadas con números correlativos
  const [selectedCara, setSelectedCara] = useState<'Cara 1' | 'Cara 2'>('Cara 1');

  useEffect(() => {
    setSelectedCara('Cara 1');
  }, [activeSpace]);

  const isCara2Active = isMesaActive
    ? selectedCara === 'Cara 2'
    : (activeSpace.includes('Cara 2') || activeSpace.includes('Cara B'));

  const cara1Positions = useMemo(() => {
    return positions.filter(p => p.cara === 'Cara 1');
  }, [positions]);

  const cara2Positions = useMemo(() => {
    return positions.filter(p => p.cara === 'Cara 2');
  }, [positions]);

  const hasMultipleCaras = isMesaActive && cara1Positions.length > 0 && cara2Positions.length > 0;

  // En la vista visual de la mesa mostramos únicamente los puestos de la cara activa
  const visiblePositions = hasMultipleCaras
    ? (selectedCara === 'Cara 2' ? cara2Positions : cara1Positions)
    : positions;

  const relevantTopTable = useMemo(() => {
    if (!posmItems || posmItems.length === 0) return undefined;
    const isMesa2 = activeSpace.toUpperCase().includes('MESA 2');
    const isMesa3 = activeSpace.toUpperCase().includes('MESA 3');
    const mesaNum = isMesa3 ? 3 : isMesa2 ? 2 : 1;
    const isCaraB = isCara2Active;
    const caraLetra = isCaraB ? 'B' : 'A';

    return (
      posmItems.find(
        (it) => it.tipo === 'top_table' && it.nombre.includes(`Mesa ${mesaNum} Cara ${caraLetra}`)
      ) ||
      posmItems.find(
        (it) => it.tipo === 'top_table' && (isCaraB ? it.caraNumero % 2 === 0 : it.caraNumero % 2 === 1)
      )
    );
  }, [posmItems, activeSpace, isCara2Active]);

  const relevantMiniwallPosm = useMemo(() => {
    if (!isMiniWallActive) return undefined;
    // En tiendas con columna de 4 lados, la lona de Xiaomi 17 Ultra es Columna Cara 1 y las 4 caras ya se auditan en Columna;
    // si se muestra referencia POSM en la pestaña MiniWall, corresponde a la cara de columna donde apoya el MiniWall (esMiniwall).
    // En tiendas sin columna de 4 lados (solo 1 lado), la lona de Xiaomi 17 Ultra es la minilona del MiniWall.
    if (isColumnaStore) {
      return posmItems.find((it) => it.esMiniwall);
    }
    return (
      posmItems.find((it) => it.tipo === 'miniwall') || {
        id: `${store.tiendaId}-POSM-MINIWALL`,
        tipo: 'miniwall' as const,
        material: 'Lona / Textil' as const,
        nombre: 'Minilona (MiniWall)',
        ubicacion: 'MINIWALL · Minilona Bastidor Textil',
        caraNumero: 1,
        medida: '650x460 mm',
        campanaOficial: 'Xiaomi 17 Ultra',
        activo: true
      }
    );
  }, [isMiniWallActive, isColumnaStore, posmItems, store.tiendaId]);

  const useX18Planogram = useMemo(
    () => Boolean(getX18StoreCampaignConfig(store)?.active),
    [store]
  );
  const isMesa1Active = activeSpace.toUpperCase().includes('MESA 1');

  const storeSpecificBg = getStoreSpecificPlanogramImage(store.tiendaId, activeSpace, isCara2Active);

  let bgImage = PLANOGRAM_IMAGES.table1Cara1;
  if (storeSpecificBg) {
    bgImage = storeSpecificBg;
  } else if (isLinealActive) {
    const linealCount = store.linealWearablesCount || positions.length;
    if (linealCount === 9) bgImage = PLANOGRAM_IMAGES.lineal9Img;
    else if (linealCount === 8) bgImage = PLANOGRAM_IMAGES.lineal8Img;
    else if (linealCount === 7) bgImage = PLANOGRAM_IMAGES.lineal7Img;
    else if (linealCount === 6) bgImage = PLANOGRAM_IMAGES.lineal6Img;
    else bgImage = PLANOGRAM_IMAGES.linealSmartwatchImg;
  } else if (isMiniWallActive) {
    bgImage = isMiniwallX17 ? PLANOGRAM_IMAGES.miniwallX17Img : PLANOGRAM_IMAGES.miniwallImg;
  } else if (isWallActive) {
    bgImage = useX18Planogram ? PLANOGRAM_IMAGES.wallX18Img : PLANOGRAM_IMAGES.wallImg;
  } else if (isTableCrf) {
    bgImage = isCara2Active
      ? PLANOGRAM_IMAGES.tableCrfCara2
      : PLANOGRAM_IMAGES.tableCrfCara1;
  } else if (isMesa2Active) {
    bgImage = isCara2Active
      ? (store.hasPad8Pro ? PLANOGRAM_IMAGES.table2Mesa2Pad8ProCara2 : PLANOGRAM_IMAGES.table2Mesa2Cara2)
      : (store.hasPad8Pro
          ? PLANOGRAM_IMAGES.table2Mesa2Pad8ProCara1
          : (hasWallOrMiniwall ? PLANOGRAM_IMAGES.table2Mesa2Cara1 : PLANOGRAM_IMAGES.table2Mesa2Cara1NoWall));
  } else if (isMesa1Active && !isCara2Active && useX18Planogram) {
    bgImage = PLANOGRAM_IMAGES[getImplantationPlanogramImageKeyForStore(store)];
  } else if (isTable2) {
    bgImage = isCara2Active
      ? (hasWallOrMiniwall ? PLANOGRAM_IMAGES.table2Mesa1Cara2 : PLANOGRAM_IMAGES.table2Mesa1Cara2NoWall)
      : (hasWallOrMiniwall ? PLANOGRAM_IMAGES.table2Mesa1Cara1Xiaomi18 : PLANOGRAM_IMAGES.table2Mesa1Cara1NoWall);
  } else if (isTable1 && hasWall) {
    bgImage = isCara2Active
      ? PLANOGRAM_IMAGES.table1WallCara2
      : PLANOGRAM_IMAGES.table1WallCara1;
  } else {
    bgImage = isCara2Active
      ? PLANOGRAM_IMAGES.table1Cara2
      : PLANOGRAM_IMAGES.table1Cara1;
  }

  const containerBgColor = isMiniWallActive ? '#c8cbcf' : isWallActive ? '#9c9b99' : isLinealActive ? '#ded6ca' : '#c5c6c8';

  const [selectedPos, setSelectedPosState] = useState<PlanogramPosition>(() => {
    if (initialSelectedPositionId) {
      const found = positions.find(p => p.id === initialSelectedPositionId);
      if (found) return found;
    }
    return positions[0] || null;
  });
  const setSelectedPos = (pos: PlanogramPosition) => {
    setSelectedPosState(pos);
    if (pos?.cara && isMesaActive) {
      setSelectedCara(pos.cara as 'Cara 1' | 'Cara 2');
    }
    if (pos && onSelectPositionIdChange) onSelectPositionIdChange(pos.id);
  };

  const totalPositions = useMemo(() => {
    let sum = 0;
    availableSpaces.forEach(sp => {
      if (sp.toUpperCase() === 'POSM' || sp.toUpperCase().includes('COLUMNA')) return;
      const p = getPositionsForSpace(store.tipoEspacioId, sp, store);
      sum += p.length;
    });
    return sum > 0 ? sum : (store.totalPuestos || positions.length);
  }, [availableSpaces, store, positions.length, useX18Planogram]);
  const getPosAuditState = (pos: PlanogramPosition | null): PositionAuditState | undefined => {
    if (!pos) return undefined;
    if (auditStates[pos.id]) return auditStates[pos.id];
    return Object.values(auditStates).find(
      a => a.posicionId === pos.id ||
           (a.mesaId?.startsWith(pos.mesaId) && a.posicionNumero === pos.posicionNumero)
    );
  };

  const auditedCount = useMemo(() => {
    return Object.values(auditStates).filter(
      s => s.estadoPosicion === 'OK' || s.estadoPosicion === 'Incidencia' || (s.imeiSerial && s.imeiSerial !== '-')
    ).length;
  }, [auditStates]);

  const currentPosState = getPosAuditState(selectedPos);
  const isPosOk = currentPosState?.estadoPosicion === 'OK';
  const isPosIncident = currentPosState?.estadoPosicion === 'Incidencia';
  const progressPercent = Math.min(100, Math.round((auditedCount / totalPositions) * 100));
  const latestAudit = useMemo(() => DbService.getLatestAuditForStore(store.tiendaId), [store.tiendaId]);
  const hasDraft = useMemo(() => {
    const d = DbService.getDraft(store.tiendaId);
    return Boolean(d && d.length > 0);
  }, [store.tiendaId]);
  const isVigenteActive = Boolean(latestAudit && !hasDraft && auditedCount > 0);
  const isPromotor = (currentUser?.rol || '').toLowerCase().includes('promotor');

  return (
    <div className="w-full min-h-[92dvh] sm:min-h-[80vh] flex flex-col bg-white text-slate-800 rounded-none sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200/80 transition-all duration-300">
      
      {/* HEADER CORPORATIVO SALESLAND CON DETALLES DE TIENDA Y XIAOMI */}
      <div className="px-3.5 sm:px-6 py-3 bg-gradient-to-r from-[#072431] via-[#104a60] to-[#0a3343] text-white flex items-center justify-between sticky top-0 z-20 shadow-md">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <button
            onClick={onBack}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition active:scale-95 shrink-0 cursor-pointer"
            title="Volver a la selección de tienda"
          >
            <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
          
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className={`text-[10px] font-bold uppercase tracking-wider ${isVigenteActive ? 'text-emerald-300' : 'text-teal-300'}`}>
                {isVigenteActive ? 'Reporte Vigente' : hasDraft ? 'Borrador en Curso' : 'Auditoría en Curso'}
              </span>
              <span className="w-1.5 h-1.5 rounded-full bg-[#ff6900]" />
              <span className="text-[10px] text-slate-300 truncate hidden xs:inline">
                {store.retailer}
              </span>
            </div>
            <h1 className="text-xs sm:text-base font-black text-white truncate tracking-tight max-w-[170px] xs:max-w-[260px] sm:max-w-none">
              {store.nombreTienda}
            </h1>
          </div>
        </div>

        {/* Progreso y Leyenda */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Badge de Progreso Circular */}
          <div className="flex items-center gap-2 bg-black/25 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-2xl border border-white/10">
            <div className="text-right hidden sm:block">
              <span className="block text-[9px] font-medium text-slate-300 uppercase">Auditados</span>
              <span className="text-xs font-black text-white">{auditedCount} / {totalPositions}</span>
            </div>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 border-[#009ca6] flex items-center justify-center font-bold text-[10px] sm:text-[11px] text-[#00c4cc] bg-[#009ca6]/20">
              {progressPercent}%
            </div>
          </div>

          <button
            onClick={() => setShowLegend(!showLegend)}
            className="p-1.5 sm:p-2 rounded-xl bg-white/10 hover:bg-white/20 text-teal-200 transition text-xs font-semibold flex items-center gap-1 cursor-pointer"
            title="Ver leyenda de colores"
          >
            <HelpCircle className="w-4 h-4" />
            <span className="hidden md:inline">Leyenda</span>
          </button>
        </div>
      </div>

      {/* Banner Informativo si hay Reporte Vigente Activo */}
      {latestAudit && auditedCount > 0 && (
        <div className="bg-sky-50 border-b border-sky-200/80 px-4 py-2 flex items-center justify-between gap-3 text-xs text-sky-950 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#009ca6] shrink-0" />
            <span className="truncate">
              <strong>Reporte vigente ({latestAudit.fechaHora}):</strong> {auditedCount} puestos registrados. Pulsa en cualquier posición para actualizar datos o resolver incidencias.
            </span>
          </div>
          {onResetAudit && !isPromotor && (
            <button
              onClick={() => {
                if (window.confirm('¿Seguro que deseas reiniciar y comenzar una auditoría limpia desde cero para esta tienda?')) {
                  onResetAudit();
                }
              }}
              className="text-[11px] font-bold text-rose-600 hover:text-rose-800 underline cursor-pointer shrink-0 ml-auto"
            >
              Empezar auditoría de cero
            </button>
          )}
        </div>
      )}

      {/* BARRA DE SUPERFICIES CON PROGRESO + SELECTOR DE CARA FUERA DE LA IMAGEN */}
      <div className="px-3 sm:px-6 py-2 bg-slate-50 border-b border-slate-200 space-y-2">
        {/* Fila 1: Pestañas de Espacio / Mesa / POSM con progreso en vivo */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none max-w-full">
            {availableSpaces.map((space) => {
              const isSelected = activeSpace === space;
              const isSpacePosm = space.toUpperCase() === 'POSM';
              const spPositions = isSpacePosm ? [] : getPositionsForSpace(store.tipoEspacioId, space, store);
              const spAudited = isSpacePosm
                ? auditedPosmCount
                : spPositions.filter((p) => {
                    const st = getPosAuditState(p);
                    return st && st.estadoPosicion !== 'Pendiente';
                  }).length;
              const spTotal = isSpacePosm ? posmItems.length : spPositions.length;
              const isDone = spTotal > 0 && spAudited >= spTotal;

              return (
                <button
                  key={space}
                  onClick={() => {
                    setActiveSpace(space);
                    const newPositions = getPositionsForSpace(store.tipoEspacioId, space, store);
                    if (newPositions.length > 0) setSelectedPos(newPositions[0]);
                  }}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 shrink-0 ${
                    isSelected
                      ? 'bg-[#104a60] text-white shadow-xs ring-2 ring-[#009ca6]/40'
                      : 'bg-white text-slate-600 hover:bg-slate-200/70 border border-slate-200'
                  }`}
                >
                  <Layers className={`w-3.5 h-3.5 ${isSelected ? 'text-[#00c4cc]' : 'text-slate-400'}`} />
                  <span>{space}</span>
                  {spTotal > 0 && (
                    <span
                      className={`text-[10px] font-black px-1.5 py-0.2 rounded-md ${
                        isDone
                          ? 'bg-emerald-500 text-white'
                          : isSelected
                          ? 'bg-white/15 text-teal-200'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {isDone ? '✓' : `${spAudited}/${spTotal}`}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Switch compacto Mesa / Lista cuando NO hay múltiples caras */}
          {!isPosmActive && !hasMultipleCaras && (
            <div className="bg-white border border-slate-200 p-0.5 rounded-xl flex text-[11px] font-bold shadow-2xs shrink-0">
              <button
                onClick={() => setViewMode('visual')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'visual' ? 'bg-[#009ca6] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Mesa
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'list' ? 'bg-[#009ca6] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lista
              </button>
            </div>
          )}
        </div>

        {/* Fila 2 (fuera de la foto!): Selector Cara 1 / Cara 2 con progreso + Switch Mesa / Lista */}
        {!isPosmActive && hasMultipleCaras && (
          <div className="flex items-center justify-between gap-2">
            {(() => {
              const c1Audited = cara1Positions.filter((p) => {
                const st = getPosAuditState(p);
                return st && st.estadoPosicion !== 'Pendiente';
              }).length;
              const c2Audited = cara2Positions.filter((p) => {
                const st = getPosAuditState(p);
                return st && st.estadoPosicion !== 'Pendiente';
              }).length;
              const c1Done = cara1Positions.length > 0 && c1Audited >= cara1Positions.length;
              const c2Done = cara2Positions.length > 0 && c2Audited >= cara2Positions.length;

              return (
                <div className="bg-white border border-slate-200 p-0.5 rounded-xl flex items-center gap-0.5 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCara('Cara 1');
                      setViewMode('visual');
                      const firstC1 = cara1Positions[0];
                      if (firstC1 && selectedPos?.cara !== 'Cara 1') {
                        setSelectedPos(firstC1);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                      selectedCara === 'Cara 1' && viewMode === 'visual'
                        ? 'bg-[#009ca6] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>Cara 1</span>
                    <span className={`text-[10px] font-bold px-1 rounded ${
                      c1Done ? 'bg-emerald-500 text-white' : selectedCara === 'Cara 1' && viewMode === 'visual' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                    }`}>
                      {c1Done ? '✓' : `${c1Audited}/${cara1Positions.length}`}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCara('Cara 2');
                      setViewMode('visual');
                      const firstC2 = cara2Positions[0];
                      if (firstC2 && selectedPos?.cara !== 'Cara 2') {
                        setSelectedPos(firstC2);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                      selectedCara === 'Cara 2' && viewMode === 'visual'
                        ? 'bg-[#009ca6] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>Cara 2</span>
                    <span className={`text-[10px] font-bold px-1 rounded ${
                      c2Done ? 'bg-emerald-500 text-white' : selectedCara === 'Cara 2' && viewMode === 'visual' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                    }`}>
                      {c2Done ? '✓' : `${c2Audited}/${cara2Positions.length}`}
                    </span>
                  </button>
                </div>
              );
            })()}

            <div className="bg-white border border-slate-200 p-0.5 rounded-xl flex text-[11px] font-bold shadow-2xs shrink-0">
              <button
                onClick={() => setViewMode('visual')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'visual' ? 'bg-[#104a60] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Mesa
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  viewMode === 'list' ? 'bg-[#104a60] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Lista
              </button>
            </div>
          </div>
        )}
      </div>

      {/* LEYENDA DESPLEGABLE */}
      {showLegend && (
        <div className="bg-[#104a60]/10 border-b border-[#009ca6]/20 px-4 py-2 flex flex-wrap items-center justify-around text-xs font-bold text-slate-700 animate-fadeIn gap-2">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-xs"></span>
            <span>OK (Correcto)</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#104a60] border border-[#009ca6] shadow-xs"></span>
            <span>Pendiente</span>
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-xs"></span>
            <span>Incidencia</span>
          </span>
          <span className="flex items-center gap-1.5 text-slate-500 font-normal">
            <span className="w-2.5 h-2.5 rounded-full bg-[#ff6900] shadow-xs"></span>
            <span>Xiaomi Brand Space</span>
          </span>
        </div>
      )}

      {/* CUERPO PRINCIPAL ADAPTATIVO: En PC split 70%/30%, en Smartphone apilado de forma ordenada */}
      <div 
        className="flex-1 lg:grid lg:grid-cols-12 flex flex-col overflow-y-auto lg:overflow-hidden transition-colors duration-300"
        style={{ backgroundColor: containerBgColor }}
      >
        
        {/* COLUMNA VISUAL: FOTO DE LA MESA Y PINES INTERACTIVOS SIN MÁRGENES NEGROS */}
        <div 
          className="lg:col-span-7 xl:col-span-8 shrink-0 w-full relative flex flex-col justify-center items-center min-h-[240px] xs:min-h-[290px] sm:min-h-[400px] lg:min-h-full lg:h-[calc(100vh-140px)] overflow-hidden p-0 transition-colors duration-300"
          style={{ backgroundColor: containerBgColor }}
        >
          
          {isPosmActive ? (
            isColumnaStore ? (
              <div className="w-full h-full p-2 sm:p-4 flex flex-col justify-center items-center">
                <InteractiveColumnCanvas
                  store={store}
                  selectedFace={selectedColumnFace}
                  onSelectFace={setSelectedColumnFace}
                  posmStates={posmStates}
                  onInspectElement={(item) => setInspectingPosmItem(item)}
                />
              </div>
            ) : isOnlyMiniwallStore ? (
              /* Caso Espacios de marca con solo Miniwall: Eliminar 3D y auditar cara Miniwall como Wall */
              <div className="w-full h-full p-4 flex flex-col justify-center items-center bg-[#07111e]">
                <div className="relative max-w-2xl w-full bg-slate-900 rounded-2xl p-4 sm:p-6 border border-teal-500/30 text-white shadow-2xl flex flex-col items-center gap-4 animate-scaleUp">
                  <div className="flex items-center justify-between w-full">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-teal-400 bg-teal-950 px-2.5 py-0.5 rounded-full border border-teal-800">
                        {isDiagonalMar ? 'Minilona · Bastidor Textil Lateral' : 'Lona de MiniWall · Bastidor Textil Lateral'}
                      </span>
                      <h3 className="text-base sm:text-lg font-black text-white mt-1">
                        {isDiagonalMar ? 'Minilona Oficial de MiniWall' : 'Lona Textil Oficial de MiniWall'}
                      </h3>
                      <p className="text-xs text-teal-300 font-semibold">
                        Campaña vigente: {posmItems.find(it => it.tipo === 'miniwall')?.campanaOficial || (isDiagonalMar ? 'Xiaomi 17 Ultra' : 'Xiaomi Pad 8 Series')}
                      </p>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-400">
                      {posmItems.find(it => it.tipo === 'miniwall')?.medida || (isDiagonalMar ? '650x460 mm' : '1000x1100 mm')}
                    </span>
                  </div>

                  <div className="relative rounded-xl overflow-hidden border border-slate-700 w-full bg-black shadow-inner flex justify-center">
                    <img
                      src={isMiniwallX17 ? "./images/posm/miniwall_x17_render.jpg" : "./images/posm/miniwall_render.jpg"}
                      alt={isDiagonalMar ? "Render Oficial Minilona MiniWall (Xiaomi 17 Ultra)" : "Render Oficial de MiniWall"}
                      className="w-full h-56 sm:h-72 object-contain"
                    />
                  </div>

                  {(() => {
                    const miniwallItem = posmItems.find(it => it.tipo === 'miniwall') || {
                      id: `${store.tiendaId}-POSM-MINIWALL`,
                      tipo: 'miniwall' as const,
                      material: 'Lona / Textil' as const,
                      nombre: isDiagonalMar ? 'Minilona (MiniWall)' : 'Lona de MiniWall',
                      ubicacion: isDiagonalMar ? 'MINIWALL · Minilona Bastidor Textil' : 'MINIWALL · Bastidor Textil',
                      caraNumero: 1,
                      medida: isDiagonalMar ? '650x460 mm' : '1000x1100 mm',
                      campanaOficial: isDiagonalMar ? 'Xiaomi 17 Ultra' : 'Xiaomi Pad 8 Series',
                      activo: true
                    };
                    const st = posmStates[miniwallItem.id];
                    return (
                      <div className="w-full flex items-center justify-between pt-2 border-t border-slate-800">
                        <span className={`text-xs font-black px-3 py-1 rounded-full ${
                          st?.estadoVisual === 'OK' ? 'bg-emerald-500 text-white' :
                          st?.estadoVisual === 'Incidencia' ? 'bg-rose-500 text-white' :
                          'bg-amber-500 text-white'
                        }`}>
                          {st?.estadoVisual || 'Pendiente'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setInspectingPosmItem(miniwallItem)}
                          className="px-4 py-2 rounded-xl bg-[#009ca6] hover:bg-[#008992] text-white font-black text-xs transition cursor-pointer flex items-center gap-1.5 shadow-md"
                        >
                          <Eye className="w-4 h-4" />
                          <span>
                            {st
                              ? (isDiagonalMar ? 'Editar Auditoría Minilona' : 'Editar Auditoría Lona')
                              : (isDiagonalMar ? 'Auditar Minilona' : 'Auditar Lona MiniWall')}
                          </span>
                        </button>
                      </div>
                    );
                  })()}
                </div>
              </div>
            ) : isOnlyWallStore ? (
              /* Caso Espacios de marca con solamente Wall */
              <div className="w-full h-full p-4 flex flex-col justify-center items-center bg-[#07111e]">
                <div className="relative max-w-2xl w-full bg-slate-900 rounded-2xl p-4 sm:p-6 border border-teal-500/30 text-white shadow-2xl flex flex-col items-center gap-4 animate-scaleUp">
                  <div className="flex items-center justify-between w-full">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-teal-400 bg-teal-950 px-2.5 py-0.5 rounded-full border border-teal-800">
                        Lona de Wall · Retroiluminada
                      </span>
                      <h3 className="text-base sm:text-lg font-black text-white mt-1">Lona Textil Oficial de Wall</h3>
                      <p className="text-xs text-teal-300 font-semibold">Campaña vigente: Xiaomi 17 Ultra</p>
                    </div>
                    <span className="text-xs font-mono font-bold text-slate-400">
                      {posmItems.find(it => it.tipo === 'wall')?.medida || 'Gran Formato'}
                    </span>
                  </div>

                  <div className="relative rounded-xl overflow-hidden border border-slate-700 w-full bg-black shadow-inner">
                    <img
                      src="./images/tables/wall.jpg"
                      alt="Render Oficial de Wall (Xiaomi 17 Ultra)"
                      className="w-full h-56 sm:h-72 object-contain"
                    />
                  </div>

                  {(() => {
                    const wallItem = posmItems.find(it => it.tipo === 'wall');
                    const st = wallItem ? posmStates[wallItem.id] : undefined;
                    return (
                      <div className="w-full flex items-center justify-between pt-2 border-t border-slate-800">
                        <span className={`text-xs font-black px-3 py-1 rounded-full ${
                          st?.estadoVisual === 'OK' ? 'bg-emerald-500 text-white' :
                          st?.estadoVisual === 'Incidencia' ? 'bg-rose-500 text-white' :
                          'bg-amber-500 text-white'
                        }`}>
                          {st?.estadoVisual || 'Pendiente'}
                        </span>
                        <button
                          type="button"
                          onClick={() => wallItem && setInspectingPosmItem(wallItem)}
                          className="px-4 py-2 rounded-xl bg-[#009ca6] hover:bg-[#008992] text-white font-black text-xs transition cursor-pointer flex items-center gap-1.5 shadow-md"
                        >
                          <Eye className="w-4 h-4" />
                          <span>{st ? 'Editar Auditoría Lona' : 'Auditar Lona Wall'}</span>
                        </button>
                      </div>
                    );
                  })()}
                </div>
              </div>
            ) : (
              /* Caso Espacios sin columna ni wall (ej. Media Girona): Duratrans / Filminas de Mesa con Top Table */
              <div className="relative w-full h-full flex flex-col justify-center items-center bg-[#07111e] p-2 sm:p-4 overflow-hidden">
                {/* Selector superior de Caras de Top Table */}
                <div className="absolute top-3 left-3 right-3 z-30 flex items-center justify-between gap-2 pointer-events-none">
                  {topTableItems.length > 0 ? (
                    <div className="bg-slate-950/85 backdrop-blur-md p-1 rounded-2xl border border-white/10 shadow-xl flex items-center gap-1 pointer-events-auto overflow-x-auto max-w-full scrollbar-none">
                      {topTableItems.map((tt) => {
                        const isSel = activeTopTableItem?.id === tt.id;
                        const st = posmStates[tt.id];
                        const isOk = st?.estadoVisual === 'OK';
                        const isInc = st?.estadoVisual === 'Incidencia';
                        const shortLabel = tt.nombre.replace('Top Table · ', '');

                        return (
                          <button
                            key={tt.id}
                            type="button"
                            onClick={() => setSelectedTopTableId(tt.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                              isSel
                                ? 'bg-[#104a60] text-white ring-2 ring-[#009ca6]/60 shadow-md'
                                : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                            }`}
                          >
                            <span>{shortLabel}</span>
                            <span className={`w-2 h-2 rounded-full ${
                              isOk ? 'bg-emerald-400' : isInc ? 'bg-rose-400' : 'bg-amber-400'
                            }`} />
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div />
                  )}

                  {/* Badge Flotante del Duratrans Seleccionado */}
                  {activeTopTableItem && (
                    <div className="bg-slate-950/85 backdrop-blur-md px-3.5 py-1.5 rounded-2xl border border-purple-500/30 shadow-xl text-white flex items-center gap-2 pointer-events-auto shrink-0">
                      <span className="text-[9px] font-black uppercase tracking-wider bg-purple-600 text-white px-2 py-0.5 rounded shadow-sm shrink-0">
                        Duratrans / Filmina
                      </span>
                      <span className="text-xs font-bold text-purple-200 truncate hidden sm:inline">
                        {activeTopTableItem.campanaOficial}
                      </span>
                    </div>
                  )}
                </div>

                {/* Render Oficial de la Mesa Ampliando la Filmina de Top Table */}
                <div className="relative inline-block max-w-full max-h-full">
                  <img
                    src={getTopTableVisualImage(activeTopTableItem)}
                    alt={activeTopTableItem?.nombre || 'Top Table'}
                    className="w-full h-auto max-h-[calc(100vh-220px)] object-contain select-none block rounded-2xl shadow-2xl"
                  />

                  {/* Hotspot Interactivo central sobre la filmina iluminada de la mesa */}
                  {activeTopTableItem && (
                    <div
                      className="absolute z-20 pointer-events-auto"
                      style={{ left: '50%', top: '38%', transform: 'translate(-50%, -50%)' }}
                    >
                      <button
                        type="button"
                        onClick={() => setInspectingPosmItem(activeTopTableItem)}
                        className={`group px-3.5 py-2 rounded-xl border-2 shadow-2xl backdrop-blur-md transition-all cursor-pointer flex items-center gap-2 hover:scale-105 ${
                          posmStates[activeTopTableItem.id]?.estadoVisual === 'OK'
                            ? 'bg-emerald-800/90 hover:bg-emerald-700 text-white border-emerald-400 ring-2 ring-emerald-400/40'
                            : posmStates[activeTopTableItem.id]?.estadoVisual === 'Incidencia'
                            ? 'bg-rose-800/90 hover:bg-rose-700 text-white border-rose-400 ring-2 ring-rose-400/40'
                            : 'bg-slate-900/90 hover:bg-slate-800 text-white border-purple-400 ring-2 ring-purple-400/40'
                        }`}
                        title="Auditar Filmina / Duratrans"
                      >
                        <Sparkles className="w-4 h-4 text-purple-300" />
                        <div className="text-left">
                          <span className="block text-[8px] font-medium text-purple-200 uppercase leading-none">
                            Duratrans {activeTopTableItem.medida || '1150x275 mm'}
                          </span>
                          <span className="text-xs font-black leading-tight">
                            {posmStates[activeTopTableItem.id]?.estadoVisual
                              ? `Filmina: ${posmStates[activeTopTableItem.id]?.estadoVisual}`
                              : 'Auditar Filmina'}
                          </span>
                        </div>
                      </button>
                    </div>
                  )}
                </div>

                {/* Barra inferior de estado y acción directa */}
                {activeTopTableItem && (
                  <div className="w-full max-w-xl bg-slate-900/90 backdrop-blur-md border border-purple-500/30 rounded-2xl p-3 px-4 mt-3 flex items-center justify-between shadow-xl">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-white truncate">{activeTopTableItem.nombre}</span>
                        <span className="text-[10px] font-mono font-bold text-slate-400">{activeTopTableItem.medida}</span>
                      </div>
                      <p className="text-[11px] text-purple-300 truncate">Campaña: {activeTopTableItem.campanaOficial}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-[10px] font-black px-2.5 py-1 rounded-full ${
                        posmStates[activeTopTableItem.id]?.estadoVisual === 'OK' ? 'bg-emerald-500 text-white' :
                        posmStates[activeTopTableItem.id]?.estadoVisual === 'Incidencia' ? 'bg-rose-500 text-white' :
                        'bg-amber-500 text-white'
                      }`}>
                        {posmStates[activeTopTableItem.id]?.estadoVisual || 'Pendiente'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInspectingPosmItem(activeTopTableItem)}
                        className="px-3.5 py-1.5 rounded-xl bg-[#009ca6] hover:bg-[#008992] text-white font-black text-xs transition cursor-pointer flex items-center gap-1.5 shadow-md"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{posmStates[activeTopTableItem.id] ? 'Editar' : 'Auditar Filmina'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          ) : viewMode === 'visual' ? (
            <div 
              className="relative w-full lg:h-full flex items-center justify-center overflow-hidden transition-colors duration-300 touch-pan-x touch-pan-y"
              style={{ backgroundColor: containerBgColor }}
              onTouchStart={handleCanvasTouchStart}
              onTouchMove={handleCanvasTouchMove}
              onTouchEnd={handleCanvasTouchEnd}
            >
              {/* Imagen Real de la Mesa Oficial 100% limpia y sin barras flotantes encima */}
              <div 
                className="relative w-full lg:h-full flex items-center justify-center transition-transform duration-200 ease-out"
                style={{ transform: `scale(${zoomLevel})` }}
              >
                <div className="relative inline-block w-full lg:w-auto lg:max-w-full lg:max-h-full">
                  <img
                    src={bgImage}
                    alt={activeSpace}
                    className="w-full lg:w-auto h-auto lg:max-w-full lg:max-h-[calc(100vh-145px)] object-contain select-none block"
                    draggable={false}
                  />

                  {/* Hotspots / Pines Interactivos Lineales que no tapan los dispositivos */}
                  <div className="absolute inset-0 pointer-events-none">
                  {/* Hotspot de auditoría directa sobre la Lona del MiniWall (oculto mientras POSM esté deshabilitado) */}
                  {(() => {
                    const showMiniwallLonaHotspot: boolean = false;
                    return showMiniwallLonaHotspot && isMiniWallActive && relevantMiniwallPosm ? (
                    <div 
                      className="absolute z-20 pointer-events-auto"
                      style={{ left: '50%', top: '34%', transform: 'translate(-50%, -50%)' }}
                    >
                      <button
                        type="button"
                        onClick={() => setInspectingPosmItem(relevantMiniwallPosm)}
                        className={`group px-3 py-1.5 rounded-xl border-2 shadow-2xl backdrop-blur-md transition-all cursor-pointer flex items-center gap-2 ${
                          posmStates[relevantMiniwallPosm.id]?.estadoVisual === 'OK'
                            ? 'bg-emerald-700/90 hover:bg-emerald-600 text-white border-emerald-400 ring-2 ring-emerald-400/40'
                            : posmStates[relevantMiniwallPosm.id]?.estadoVisual === 'Incidencia'
                            ? 'bg-rose-700/90 hover:bg-rose-600 text-white border-rose-400 ring-2 ring-rose-400/40'
                            : 'bg-slate-900/90 hover:bg-slate-900 text-white border-[#00c4cc] hover:scale-105'
                        }`}
                        title={isDiagonalMar ? "Auditar Minilona de MiniWall" : "Auditar Lona de MiniWall"}
                      >
                        <Layers className="w-3.5 h-3.5 text-[#00c4cc]" />
                        <div className="text-left">
                          <span className="block text-[8px] font-medium text-slate-300 uppercase leading-none">
                            {isDiagonalMar ? 'Minilona' : 'Lona MiniWall'}
                          </span>
                          <span className="text-xs font-black leading-tight">
                            {posmStates[relevantMiniwallPosm.id]?.estadoVisual || (isDiagonalMar ? 'Auditar Minilona' : 'Auditar')}
                          </span>
                        </div>
                      </button>
                    </div>
                  ) : null;
                  })()}

                  {visiblePositions.map((pos, idx) => {
                    const pState = getPosAuditState(pos);
                    const isOk = pState?.estadoPosicion === 'OK';
                    const isInc = pState?.estadoPosicion === 'Incidencia';
                    const isSel = selectedPos?.id === pos.id;

                    let pinColor = 'bg-[#104a60] text-white border-white ring-1 ring-[#009ca6]/60 shadow-lg';
                    if (isOk) {
                      pinColor = 'bg-emerald-500 text-white border-white ring-2 ring-emerald-500/40 shadow-emerald-500/30';
                    } else if (isInc) {
                      pinColor = 'bg-rose-500 text-white border-white ring-2 ring-rose-500/40 shadow-rose-500/30 animate-pulse';
                    }

                    const hasCoords = typeof pos.pinX === 'number' && typeof pos.pinY === 'number';
                    const inlineStyle: React.CSSProperties = hasCoords
                      ? {
                          position: 'absolute',
                          left: `${pos.pinX}%`,
                          top: `${pos.pinY}%`,
                          transform: 'translate(-50%, 0)',
                          pointerEvents: 'auto'
                        }
                      : {
                          position: 'absolute',
                          left: `${((idx + 0.5) / visiblePositions.length) * 100}%`,
                          top: '55%',
                          transform: 'translate(-50%, 0)',
                          pointerEvents: 'auto'
                        };

                    return (
                      <div
                        key={pos.id}
                        style={inlineStyle}
                        className="flex flex-col items-center pointer-events-auto group z-20"
                      >
                        {/* Línea indicadora vertical sutil hacia arriba que conecta con el dispositivo sin taparlo */}
                        <div 
                          className={`w-[1.5px] sm:w-[2px] h-3 sm:h-4 transition-all ${
                            isSel 
                              ? 'bg-[#00c4cc] shadow-sm shadow-[#00c4cc]' 
                              : 'bg-white/60 group-hover:bg-[#00c4cc]'
                          }`} 
                        />

                        {/* Botón con el número de posición en fila lineal */}
                        <button
                          onClick={() => setSelectedPos(pos)}
                          className={`rounded-full font-black shadow-2xl flex items-center justify-center transition-all cursor-pointer border-2 ${pinColor} ${
                            isSel 
                              ? 'w-7 h-7 xs:w-8 xs:h-8 sm:w-9 sm:h-9 scale-110 sm:scale-120 ring-3 ring-[#00c4cc] z-30 shadow-[#009ca6]/80' 
                              : 'w-5 h-5 xs:w-6 xs:h-6 sm:w-7 sm:h-7 hover:scale-115'
                          }`}
                          title={`Puesto ${pos.posicionNumero}: ${pos.modeloOficial} (${pos.esDummy ? 'Maqueta' : 'LDU'})`}
                        >
                          {isOk ? (
                            <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white" />
                          ) : isInc ? (
                            <AlertTriangle className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white" />
                          ) : (
                            <span className="text-[9px] xs:text-[10px] sm:text-[11px] font-black">{String(pos.posicionNumero).padStart(2, '0')}</span>
                          )}

                          {/* Tooltip flotante hacia abajo en PC para no tapar los dispositivos */}
                          <div className="absolute top-full mt-1.5 hidden lg:group-hover:block bg-black/95 text-white text-[10px] font-bold px-2 py-1 rounded-md whitespace-nowrap pointer-events-none shadow-xl border border-white/20 z-40">
                            P{String(pos.posicionNumero).padStart(2, '0')} · {pos.modeloOficial} ({pos.esDummy ? 'Maqueta' : 'LDU'})
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

              {/* Controles de Zoom discretos: en móvil solo aparece botón reset al hacer pinch-to-zoom; en PC barra completa */}
              {zoomLevel !== 1 && (
                <button
                  type="button"
                  onClick={() => setZoomLevel(1)}
                  className="sm:hidden absolute bottom-2 right-2 bg-black/75 backdrop-blur-md border border-white/15 rounded-xl px-2.5 py-1 flex items-center gap-1.5 z-20 text-white text-[10px] font-bold shadow-lg cursor-pointer"
                  title="Restablecer zoom"
                >
                  <span className="font-mono">{Math.round(zoomLevel * 100)}%</span>
                  <RotateCcw className="w-3 h-3 text-teal-300" />
                </button>
              )}
              <div className="hidden sm:flex absolute bottom-3 left-3 bg-black/70 backdrop-blur-md border border-white/10 rounded-xl p-1 items-center gap-1 z-20 text-white text-xs shadow-lg">
                <button
                  onClick={() => setZoomLevel(prev => Math.max(0.85, Number((prev - 0.15).toFixed(2))))}
                  className="p-1.5 hover:bg-white/20 rounded-lg cursor-pointer"
                  title="Reducir zoom"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="font-mono text-[10px] px-1">{Math.round(zoomLevel * 100)}%</span>
                <button
                  onClick={() => setZoomLevel(prev => Math.min(2.0, Number((prev + 0.15).toFixed(2))))}
                  className="p-1.5 hover:bg-white/20 rounded-lg cursor-pointer"
                  title="Aumentar zoom"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setZoomLevel(1)}
                  className="p-1.5 hover:bg-white/20 rounded-lg cursor-pointer text-teal-300"
                  title="Restablecer zoom"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

            </div>
          ) : (
            /* Vista Lista de Posiciones (Estilo Claro Profesional + Filtros + Agrupación por Cara) */
            <div className="w-full h-full bg-slate-50 p-3 sm:p-5 overflow-y-auto space-y-3">
              {(() => {
                const okCount = positions.filter((p) => getPosAuditState(p)?.estadoPosicion === 'OK').length;
                const incCount = positions.filter((p) => getPosAuditState(p)?.estadoPosicion === 'Incidencia').length;
                const pendingCount = positions.length - okCount - incCount;

                const matchesFilter = (p: PlanogramPosition) => {
                  const st = getPosAuditState(p)?.estadoPosicion;
                  if (listFilter === 'ok') return st === 'OK';
                  if (listFilter === 'incident') return st === 'Incidencia';
                  if (listFilter === 'pending') return st !== 'OK' && st !== 'Incidencia';
                  return true;
                };

                const filtered = positions.filter(matchesFilter);

                const hasCaras =
                  isMesaActive &&
                  positions.some((p) => p.cara === 'Cara 1') &&
                  positions.some((p) => p.cara === 'Cara 2');

                const sections: Array<{ title: string; done: number; total: number; items: PlanogramPosition[] }> = hasCaras
                  ? [
                      {
                        title: 'Cara 1',
                        done: positions.filter((p) => p.cara === 'Cara 1' && (getPosAuditState(p)?.estadoPosicion === 'OK' || getPosAuditState(p)?.estadoPosicion === 'Incidencia')).length,
                        total: positions.filter((p) => p.cara === 'Cara 1').length,
                        items: filtered.filter((p) => p.cara === 'Cara 1')
                      },
                      {
                        title: 'Cara 2',
                        done: positions.filter((p) => p.cara === 'Cara 2' && (getPosAuditState(p)?.estadoPosicion === 'OK' || getPosAuditState(p)?.estadoPosicion === 'Incidencia')).length,
                        total: positions.filter((p) => p.cara === 'Cara 2').length,
                        items: filtered.filter((p) => p.cara === 'Cara 2')
                      }
                    ].filter((s) => s.items.length > 0)
                  : [
                      {
                        title: activeSpace,
                        done: okCount + incCount,
                        total: positions.length,
                        items: filtered
                      }
                    ];

                return (
                  <>
                    {/* Barra de filtros rápidos */}
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {(
                        [
                          { id: 'all', label: 'Todos', count: positions.length },
                          { id: 'pending', label: 'Pendientes', count: pendingCount },
                          { id: 'ok', label: 'OK', count: okCount },
                          { id: 'incident', label: 'Incidencias', count: incCount }
                        ] as const
                      ).map((tab) => {
                        const active = listFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setListFilter(tab.id)}
                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition whitespace-nowrap flex items-center gap-1.5 cursor-pointer border ${
                              active
                                ? 'bg-[#104a60] text-white border-[#104a60] shadow-xs'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <span>{tab.label}</span>
                            <span
                              className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${
                                active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {tab.count}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {filtered.length === 0 ? (
                      <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-1.5">
                        <CheckCircle2 className="w-7 h-7 text-emerald-500 mx-auto" />
                        <p className="text-xs font-black text-slate-800">
                          {listFilter === 'pending'
                            ? '¡Todos los puestos están auditados!'
                            : 'No hay puestos en este filtro'}
                        </p>
                        <button
                          type="button"
                          onClick={() => setListFilter('all')}
                          className="text-[11px] font-bold text-[#009ca6] hover:underline cursor-pointer"
                        >
                          Ver todos los puestos
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {sections.map((section) => (
                          <div key={section.title} className="space-y-2">
                            <div className="flex items-center justify-between px-1">
                              <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                                {section.title}
                              </span>
                              <span
                                className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                  section.done === section.total && section.total > 0
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-slate-200/80 text-slate-600'
                                }`}
                              >
                                {section.done}/{section.total}
                              </span>
                            </div>

                            <div className="space-y-1.5">
                              {section.items.map((p) => {
                                const pState = getPosAuditState(p);
                                const isOk = pState?.estadoPosicion === 'OK';
                                const isInc = pState?.estadoPosicion === 'Incidencia';

                                return (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedPos(p);
                                      onSelectPosition(p);
                                    }}
                                    className={`w-full text-left px-3 py-2.5 rounded-2xl border transition active:scale-[0.99] cursor-pointer flex items-center justify-between gap-2.5 shadow-2xs ${
                                      isOk
                                        ? 'bg-emerald-50/40 border-emerald-200/90 hover:border-emerald-400'
                                        : isInc
                                        ? 'bg-rose-50/40 border-rose-200/90 hover:border-rose-400'
                                        : 'bg-white border-slate-200/90 hover:border-[#009ca6]'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                      <span
                                        className={`w-9 h-9 rounded-xl font-black text-xs flex items-center justify-center shrink-0 ${
                                          isOk
                                            ? 'bg-emerald-500 text-white shadow-xs'
                                            : isInc
                                            ? 'bg-rose-500 text-white shadow-xs'
                                            : 'bg-[#104a60] text-white'
                                        }`}
                                      >
                                        P{String(p.posicionNumero).padStart(2, '0')}
                                      </span>
                                      <div className="min-w-0 flex-1">
                                        <p className="text-xs sm:text-sm font-black text-slate-900 truncate leading-tight">
                                          {p.modeloOficial}
                                        </p>
                                        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                          <span
                                            className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md ${
                                              p.esDummy
                                                ? 'bg-orange-100 text-orange-800'
                                                : 'bg-teal-100 text-teal-800'
                                            }`}
                                          >
                                            {p.esDummy ? 'Maqueta' : 'LDU'}
                                          </span>
                                          <span className="text-[10px] font-semibold text-slate-500">
                                            {p.categoria}
                                          </span>
                                          {isInc && pState?.tipoIncidencia && (
                                            <span className="text-[10px] font-bold text-rose-600 truncate">
                                              · {pState.tipoIncidencia}
                                            </span>
                                          )}
                                        </div>
                                        {pState?.imeiSerial &&
                                          pState.imeiSerial !== '-' &&
                                          !pState.imeiSerial.includes('Maqueta') && (
                                            <p className="text-[10px] font-mono font-bold text-slate-600 mt-0.5 truncate">
                                              {pState.imeiSerial}
                                            </p>
                                          )}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {isOk ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                                          <CheckCircle2 className="w-3 h-3" />
                                          OK
                                        </span>
                                      ) : isInc ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-black">
                                          <AlertTriangle className="w-3 h-3" />
                                          Inc.
                                        </span>
                                      ) : null}
                                      <ChevronRight className="w-4 h-4 text-slate-400" />
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* COLUMNA LATERAL (PC) / INFERIOR (SMARTPHONE): INSPECTOR Y CONTROL */}
        <div className="lg:col-span-5 xl:col-span-4 p-3 sm:p-5 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col justify-between space-y-3">
          
          {isColumnaActive ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                  Columna · 4 Caras de Lona
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#104a60]/10 text-[#104a60]">
                  Lona / Textil Perimetral
                </span>
              </div>

              {/* Selector de Caras de la Columna — con badge MiniWall si aplica */}
              <div className="grid grid-cols-4 gap-2">
                {[1, 2, 3, 4].map((faceNum) => {
                  const it = posmItems.find((p) => p.tipo === 'columna' && p.caraNumero === faceNum);
                  const st = it ? posmStates[it.id] : undefined;
                  const isOk = st?.estadoVisual === 'OK';
                  const isInc = st?.estadoVisual === 'Incidencia';
                  const isSel = selectedColumnFace === faceNum;
                  const isMiniwall = Boolean(it?.esMiniwall);

                  return (
                    <button
                      key={faceNum}
                      type="button"
                      onClick={() => setSelectedColumnFace(faceNum)}
                      className={`p-2.5 rounded-xl border text-center transition cursor-pointer flex flex-col items-center gap-1 ${
                        isSel
                          ? 'bg-[#104a60] text-white border-[#009ca6] ring-2 ring-[#009ca6]/40 shadow-sm'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span className="text-xs font-black">Cara {faceNum}</span>
                      {isMiniwall && (
                        <span className="text-[8px] font-black px-1 py-0.5 rounded bg-orange-100 text-orange-700 leading-none">
                          MiniWall
                        </span>
                      )}
                      <span
                        className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${
                          isOk
                            ? 'bg-emerald-500 text-white'
                            : isInc
                            ? 'bg-rose-500 text-white'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {isOk ? 'OK' : isInc ? 'Inc' : 'Pend'}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Ficha de detalle de la cara seleccionada */}
              {(() => {
                const activeColItem = posmItems.find(
                  (p) => p.tipo === 'columna' && p.caraNumero === selectedColumnFace
                );
                const activeState = activeColItem ? posmStates[activeColItem.id] : undefined;
                const isOk = activeState?.estadoVisual === 'OK';
                const isInc = activeState?.estadoVisual === 'Incidencia';
                const isMiniwall = Boolean(activeColItem?.esMiniwall);

                return (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3.5 shadow-xs">
                    <div className="flex items-center justify-between flex-wrap gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-teal-800 bg-teal-100 px-2.5 py-0.5 rounded-full">
                          Cara {selectedColumnFace} · Lona Textil
                        </span>
                        {isMiniwall && (
                          <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-orange-500 text-white">
                            = MiniWall
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-bold text-slate-500 font-mono">
                        {activeColItem?.medida || 'Sin medida'}
                      </span>
                    </div>

                    {isMiniwall && (
                      <div className="text-[10px] font-semibold text-orange-700 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
                        ⚠️ Esta cara actúa como <strong>MiniWall</strong>: lona de menor tamaño que cubre el bastidor textil lateral.
                      </div>
                    )}

                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Campaña Oficial Requerida
                      </span>
                      <h3 className="text-base font-black text-slate-900 leading-tight mt-0.5">
                        {activeColItem?.campanaOficial || 'Xiaomi 17 Ultra'}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {activeColItem?.ubicacion || `COLUMNA · Cara ${selectedColumnFace}`}
                      </p>
                    </div>

                    {/* Estado actual */}
                    <div className="p-2.5 rounded-xl flex items-center justify-between text-xs font-bold border bg-white">
                      {isOk ? (
                        <div className="flex items-center gap-2 text-emerald-700">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Lona conforme con campaña oficial</span>
                        </div>
                      ) : isInc ? (
                        <div className="flex items-center gap-2 text-rose-700">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                          <span>Incidencia: {activeState?.motivoIncidencia || 'Reportada'}</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 text-amber-700">
                          <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Pendiente de auditar en tienda</span>
                        </div>
                      )}
                    </div>

                    {activeState?.fotoNuevaUrl && (
                      <div className="relative h-32 rounded-xl overflow-hidden border border-emerald-300 bg-black">
                        <img
                          src={activeState.fotoNuevaUrl}
                          alt="Foto Cara Columna"
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-1.5 left-1.5 bg-emerald-600 text-white text-[9px] font-black px-2 py-0.5 rounded shadow-sm">
                          ✓ Evidencia fotográfica adjuntada
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (activeColItem) setInspectingPosmItem(activeColItem);
                      }}
                      className="w-full py-3.5 bg-gradient-to-r from-[#009ca6] to-[#00b4bf] hover:brightness-110 text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      <span>
                        {activeState
                          ? `Editar Auditoría Cara ${selectedColumnFace}`
                          : `Auditar Cara ${selectedColumnFace}`}
                      </span>
                    </button>
                  </div>
                );
              })()}
            </div>

          ) : isPosmTabActive ? (
            /* ── TAB POSM: Wall / MiniWall / Top Table ── */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                  POSM · Extravisibilidad
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#ff6900]/10 text-[#ff6900]">
                  {auditedPosmCount}/{posmItems.length} auditados
                </span>
              </div>

              <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1 scrollbar-none">
                {posmItems
                  .filter(it => it.tipo !== 'columna') // columnas se auditan en su propio tab
                  .map((item) => {
                    const st = posmStates[item.id];
                    const isOk = st?.estadoVisual === 'OK';
                    const isInc = st?.estadoVisual === 'Incidencia';
                    const isTT = item.tipo === 'top_table';
                    const isMW = item.tipo === 'miniwall';
                    const isWall = item.tipo === 'wall';

                    const isSelectedTT = isTT && item.id === selectedTopTableId;

                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          if (isTT) setSelectedTopTableId(item.id);
                        }}
                        className={`p-3.5 rounded-2xl border space-y-2.5 transition cursor-pointer ${
                          isSelectedTT
                            ? 'border-purple-500 bg-purple-50/60 ring-2 ring-purple-400/40 shadow-sm'
                            : 'border-slate-200 bg-slate-50 hover:bg-slate-100/80'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                isTT ? 'bg-purple-100 text-purple-800'
                                     : isMW ? 'bg-orange-100 text-orange-800'
                                     : 'bg-blue-100 text-blue-800'
                              }`}>
                                {isTT ? 'Duratrans / Filmina' : 'Lona / Textil'}
                              </span>
                              <span className="text-[9px] font-mono font-bold text-slate-500">{item.medida}</span>
                            </div>
                            <h4 className="text-sm font-black text-slate-900 leading-tight">{item.nombre}</h4>
                            <p className="text-xs text-slate-500">
                              Campaña: <strong className="text-[#104a60]">{item.campanaOficial}</strong>
                            </p>
                          </div>
                          <span className={`shrink-0 text-[10px] font-black px-2.5 py-1 rounded-full flex items-center gap-1 ${
                            isOk
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                              : isInc
                              ? 'bg-rose-50 text-rose-700 border border-rose-300'
                              : 'bg-amber-50 text-amber-700 border border-amber-300'
                          }`}>
                            {isOk ? <Check className="w-3 h-3" /> : isInc ? <AlertTriangle className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                            {st?.estadoVisual || 'Pendiente'}
                          </span>
                        </div>

                        {/* Foto de evidencia si existe */}
                        {st?.fotoNuevaUrl && (
                          <div className="relative h-20 rounded-xl overflow-hidden border border-emerald-300 bg-black">
                            <img src={st.fotoNuevaUrl} alt="Evidencia POSM" className="w-full h-full object-cover" />
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => setInspectingPosmItem(item)}
                          className="w-full py-2.5 bg-gradient-to-r from-[#009ca6] to-[#00b4bf] hover:brightness-110 text-white font-black text-xs rounded-xl shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {st ? 'Editar Auditoría' : 'Auditar Elemento'}
                        </button>
                      </div>
                    );
                  })}

                {/* Si no hay elementos no-columna, mostrar mensaje */}
                {posmItems.filter(it => it.tipo !== 'columna').length === 0 && (
                  <div className="text-center text-xs text-slate-400 py-8">
                    No hay elementos POSM adicionales registrados para esta tienda.
                  </div>
                )}
              </div>
            </div>

          ) : (
            <div className="space-y-3.5">
            {/* Header del inspector */}
            <div className="flex items-center justify-between">
              <div>
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-400 block">
                  Puestos en {activeSpace}
                </span>
                {isMesaActive && positions.length > 0 && (
                  <span className="text-[10px] font-bold text-teal-700">
                    Cara 1 (P01-P{String(positions.filter(p => p.cara === 'Cara 1').length).padStart(2, '0')}) · Cara 2 (P{String(positions.filter(p => p.cara === 'Cara 1').length + 1).padStart(2, '0')}-P{String(positions.length).padStart(2, '0')})
                  </span>
                )}
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#104a60]/10 text-[#104a60]">
                {positions.length} posiciones
              </span>
            </div>

            {/* BARRA TÁCTIL RÁPIDA DE PUESTOS (Organizada linealmente) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              {positions.map((p, idx) => {
                const pState = getPosAuditState(p);
                const isOk = pState?.estadoPosicion === 'OK';
                const isInc = pState?.estadoPosicion === 'Incidencia';
                const isSel = selectedPos?.id === p.id;

                let badgeClass = 'bg-slate-100 text-slate-700 border-slate-200';
                if (isOk) badgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-300';
                else if (isInc) badgeClass = 'bg-rose-50 text-rose-700 border-rose-300';

                // Separador entre Cara 1 y Cara 2 en mesas unificadas
                const c1Count = positions.filter(pos => pos.cara === 'Cara 1').length;
                const isCaraChange = isMesaActive && idx === c1Count;

                return (
                  <React.Fragment key={p.id}>
                    {isCaraChange && (
                      <div className="h-6 px-1.5 flex items-center justify-center bg-teal-100/90 rounded-md border border-teal-300 text-[9px] font-black text-teal-900 shrink-0 select-none">
                        Cara 2 ➔
                      </div>
                    )}
                    <button
                      onClick={() => setSelectedPos(p)}
                      className={`px-2.5 py-1.5 rounded-xl font-bold text-xs shrink-0 transition-all border cursor-pointer flex items-center gap-1 ${badgeClass} ${
                        isSel ? 'ring-2 ring-[#009ca6] scale-105 shadow-sm font-black' : 'opacity-80 hover:opacity-100'
                      }`}
                    >
                      <span>P{String(p.posicionNumero).padStart(2, '0')}</span>
                      {isOk && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                      {isInc && <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />}
                    </button>
                  </React.Fragment>
                );
              })}
            </div>

            {/* Ficha compacta de detalle del puesto seleccionado (cabe completa en móvil sin scroll) */}
            {selectedPos && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 sm:p-4 space-y-2.5 shadow-xs">
                {/* Header compacto del dispositivo */}
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center p-2 shrink-0 shadow-2xs">
                    {selectedPos.categoria === 'Wearable' ? (
                      <Watch className="w-5 h-5 text-[#104a60]" />
                    ) : selectedPos.categoria === 'Audio' ? (
                      <Headphones className="w-5 h-5 text-[#104a60]" />
                    ) : selectedPos.categoria === 'Tablet' ? (
                      <Tablet className="w-5 h-5 text-[#104a60]" />
                    ) : (
                      <Smartphone className="w-5 h-5 sm:w-6 sm:h-6 text-[#104a60]" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[11px] font-black text-white bg-[#104a60] px-1.5 py-0.5 rounded">
                        P{String(selectedPos.posicionNumero).padStart(2, '0')}
                      </span>
                      <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${selectedPos.esDummy ? 'bg-amber-100 text-amber-800' : 'bg-teal-100 text-teal-800'}`}>
                        {selectedPos.esDummy ? 'Maqueta' : 'LDU'}
                      </span>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {selectedPos.categoria}
                      </span>
                      <span className="ml-auto">
                        {isPosOk ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-md">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" /> OK
                          </span>
                        ) : isPosIncident ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded-md">
                            <AlertTriangle className="w-3 h-3 text-rose-600" /> Incidencia
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md">
                            <Clock className="w-3 h-3 text-amber-600" /> Pendiente
                          </span>
                        )}
                      </span>
                    </div>
                    <h3 className="text-sm sm:text-base font-black text-slate-900 mt-0.5 leading-snug truncate">
                      {selectedPos.modeloOficial}
                    </h3>
                  </div>
                </div>

                {/* IMEI / S/N Registrado en la posición */}
                {currentPosState?.imeiSerial && currentPosState.imeiSerial !== '-' && (
                  <div className="p-3 bg-white rounded-xl border border-teal-200 shadow-2xs space-y-1">
                    <div className="flex items-center justify-between text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                      <span className="flex items-center gap-1 text-teal-800">
                        <Smartphone className="w-3.5 h-3.5 text-teal-600" />
                        <span>IMEI / Serial Registrado</span>
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                        isPosOk ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                        isPosIncident ? 'bg-rose-50 text-rose-700 border border-rose-200' :
                        'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}>
                        {currentPosState.estadoPosicion}
                      </span>
                    </div>
                    <div className="font-mono text-sm sm:text-base font-black text-slate-900 tracking-wider select-all">
                      {currentPosState.imeiSerial}
                    </div>
                    {currentPosState.fechaHora && (
                      <div className="text-[10px] text-slate-400">
                        Modificado: {currentPosState.fechaHora} {currentPosState.auditadoPor ? `· ${currentPosState.auditadoPor}` : ''}
                      </div>
                    )}
                  </div>
                )}

                {/* Botón Principal para auditar este puesto */}
                <button
                  onClick={() => {
                    if (onActiveSpaceChange) onActiveSpaceChange(activeSpace);
                    if (onSelectPositionIdChange) onSelectPositionIdChange(selectedPos.id);
                    onSelectPosition(selectedPos);
                  }}
                  className="w-full py-3.5 bg-gradient-to-r from-[#009ca6] to-[#00b4bf] hover:from-[#008992] hover:to-[#00a3ad] active:scale-[0.98] text-white font-black text-xs sm:text-sm rounded-xl shadow-lg shadow-[#009ca6]/20 transition flex items-center justify-center gap-2 cursor-pointer group"
                >
                  <span>
                    {currentPosState?.imeiSerial && currentPosState.imeiSerial !== '-'
                      ? `Editar Puesto ${String(selectedPos.posicionNumero).padStart(2, '0')}`
                      : `Auditar Puesto ${String(selectedPos.posicionNumero).padStart(2, '0')}`}
                  </span>
                  <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition" />
                </button>
              </div>
            )}
          </div>
          )}

          {/* ACCIÓN DE RESUMEN FINAL */}
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Progreso Total Tienda:</span>
              <span className="font-bold text-slate-900">{auditedCount} de {totalPositions} puestos</span>
            </div>

            <button
              onClick={onFinishAudit}
              className="w-full py-3 bg-[#104a60] hover:bg-[#093545] text-white font-black text-xs sm:text-sm rounded-xl shadow-md transition active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#00c4cc]" />
              <span>Ver Resumen y Finalizar Auditoría</span>
            </button>
          </div>

        </div>

      </div>

      {/* MODAL DE INSPECCIÓN DETALLADA POSM */}
      {inspectingPosmItem && (
        <PosmInspectModal
          item={inspectingPosmItem}
          initialState={posmStates[inspectingPosmItem.id]}
          currentUserEmail={currentUser?.email}
          currentUserName={currentUser?.nombre}
          onSave={handleSavePosmState}
          onClose={() => setInspectingPosmItem(null)}
        />
      )}

      {/* DRAWER / MODAL COMPLETO DE POSM & EXTRAVISIBILIDAD */}
      {showPosmDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-scaleUp">
            <div className="px-5 py-4 bg-gradient-to-r from-[#072431] via-[#104a60] to-[#0a3343] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center text-[#00c4cc] shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black">POSM & Extravisibilidad de Tienda</h3>
                  <p className="text-xs text-teal-200">
                    {store.nombreTienda} · {posmItems.length} elementos registrados
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowPosmDrawer(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3">
              {posmItems.map((item) => {
                const st = posmStates[item.id];
                const isOk = st?.estadoVisual === 'OK';
                const isInc = st?.estadoVisual === 'Incidencia';

                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl border border-slate-200 hover:border-[#009ca6] transition bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-teal-800 bg-teal-100 px-2 py-0.5 rounded-full">
                          {item.material}
                        </span>
                        <span className="text-xs font-mono font-bold text-slate-500">
                          {item.medida}
                        </span>
                      </div>
                      <h4 className="text-sm font-black text-slate-900">{item.nombre}</h4>
                      <p className="text-xs text-slate-600">
                        Campaña oficial: <strong className="text-[#104a60]">{item.campanaOficial}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <span
                        className={`text-[10px] font-black px-2.5 py-1 rounded-full flex items-center gap-1 ${
                          isOk
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                            : isInc
                            ? 'bg-rose-50 text-rose-700 border border-rose-300'
                            : 'bg-amber-50 text-amber-700 border border-amber-300'
                        }`}
                      >
                        {isOk ? (
                          <Check className="w-3 h-3" />
                        ) : isInc ? (
                          <AlertTriangle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        <span>{st?.estadoVisual || 'Pendiente'}</span>
                      </span>

                      <button
                        onClick={() => {
                          setShowPosmDrawer(false);
                          setInspectingPosmItem(item);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#009ca6] hover:bg-[#008992] text-white text-xs font-black transition cursor-pointer flex items-center gap-1 shadow-sm"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Auditar</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
              <button
                onClick={() => setShowPosmDrawer(false)}
                className="px-5 py-2 rounded-xl bg-[#104a60] text-white text-xs font-black hover:brightness-110 transition cursor-pointer shadow-sm"
              >
                Cerrar Checklist
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

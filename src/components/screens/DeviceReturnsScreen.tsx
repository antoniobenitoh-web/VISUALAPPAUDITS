import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DeviceReturnBatchItem,
  ProductCategory,
  ReturnMaterialType,
  StoreCenter,
  UserProfile
} from '../../types';
import { DbService } from '../../services/dbService';
import { ExcelService } from '../../services/excelService';
import { ScannerModal } from '../ScannerModal';
import {
  ArrowLeft,
  Barcode,
  Check,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  Package,
  PackageCheck,
  Pencil,
  Plus,
  RotateCcw,
  ScanLine,
  Search,
  Store,
  Trash2,
  User,
  X,
  AlertTriangle
} from 'lucide-react';

interface DeviceReturnsScreenProps {
  currentUser: UserProfile;
  stores: StoreCenter[];
  onBack: () => void;
}

const DEFAULT_GPV_OPTIONS = ['Ricardo Dahdah', 'Miguel Mata'];

function detectCategoryFromModel(modelName: string): ProductCategory {
  const low = (modelName || '').toLowerCase();
  if (/watch|reloj|band/.test(low)) return 'Wearable';
  if (/pad|tablet/.test(low)) return 'Tablet';
  if (/buds|clip|audio|openwear/.test(low)) return 'Audio';
  return 'Smartphone';
}

export const DeviceReturnsScreen: React.FC<DeviceReturnsScreenProps> = ({
  currentUser,
  stores,
  onBack
}) => {
  const [items, setItems] = useState<DeviceReturnBatchItem[]>(() => DbService.getReturnsBatchDraft());

  // Valores iniciales inteligentes de GPV
  const initialGpv = useMemo(() => {
    const draft = DbService.getReturnsBatchDraft();
    if (draft.length > 0 && draft[draft.length - 1].gpvNombre) {
      return draft[draft.length - 1].gpvNombre;
    }
    const nameLow = (currentUser?.nombre || '').toLowerCase();
    if (nameLow.includes('ricardo')) return 'Ricardo Dahdah';
    if (nameLow.includes('miguel')) return 'Miguel Mata';
    return '';
  }, [currentUser?.nombre]);

  const initialStore = useMemo(() => {
    const draft = DbService.getReturnsBatchDraft();
    if (draft.length > 0 && draft[draft.length - 1].tiendaNombre) {
      return {
        nombre: draft[draft.length - 1].tiendaNombre,
        id: draft[draft.length - 1].tiendaId || '',
        retailer: draft[draft.length - 1].retailer || ''
      };
    }
    return { nombre: '', id: '', retailer: '' };
  }, []);

  // Estado del formulario
  const [gpvNombre, setGpvNombre] = useState<string>(initialGpv);
  const [tiendaNombre, setTiendaNombre] = useState<string>(initialStore.nombre);
  const [selectedTiendaId, setSelectedTiendaId] = useState<string>(initialStore.id);
  const [selectedRetailer, setSelectedRetailer] = useState<string>(initialStore.retailer);
  const [tipoMaterial, setTipoMaterial] = useState<ReturnMaterialType>('LDU');
  const [modelo, setModelo] = useState<string>('');
  const [codeValue, setCodeValue] = useState<string>('');
  const [codeTypeOverride, setCodeTypeOverride] = useState<'imei' | 'serial' | null>(null);
  const [tieneCaja, setTieneCaja] = useState<boolean | null>(null);

  // Estado de edición y UI
  const [editingId, setEditingId] = useState<string | null>(null);
  const [openDropdown, setOpenDropdown] = useState<'gpv' | 'store' | 'model' | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const formRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Guardar borrador automáticamente cada vez que cambia el listado
  useEffect(() => {
    DbService.saveReturnsBatchDraft(items);
  }, [items]);

  // Cerrar desplegables al hacer clic fuera
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg(prev => (prev === msg ? null : prev));
    }, 2600);
  };

  // Catálogo ordenado de tiendas y modelos
  const sortedStores = useMemo(() => {
    return [...(stores || [])].sort((a, b) =>
      (a.nombreTienda || '').localeCompare(b.nombreTienda || '', 'es', { sensitivity: 'base' })
    );
  }, [stores]);

  const catalogModels = useMemo(() => DbService.getCatalogDevices(), []);

  // Filtrados en vivo para cada desplegable
  const filteredGpvOptions = useMemo(() => {
    const q = gpvNombre.trim().toLowerCase();
    if (!q) return DEFAULT_GPV_OPTIONS;
    const matches = DEFAULT_GPV_OPTIONS.filter(g => g.toLowerCase().includes(q));
    return matches.length > 0 ? matches : DEFAULT_GPV_OPTIONS;
  }, [gpvNombre]);

  const filteredStores = useMemo(() => {
    const q = tiendaNombre.trim().toLowerCase();
    if (!q) return sortedStores;
    return sortedStores.filter(s => {
      const text = `${s.nombreTienda} ${s.tiendaId} ${s.retailer} ${s.zona}`.toLowerCase();
      return text.includes(q);
    });
  }, [sortedStores, tiendaNombre]);

  const filteredModels = useMemo(() => {
    const q = modelo.trim().toLowerCase();
    if (!q) return catalogModels;
    return catalogModels.filter(m => m.toLowerCase().includes(q));
  }, [catalogModels, modelo]);

  const detectedCategory = useMemo(() => detectCategoryFromModel(modelo), [modelo]);
  const effectiveCodeMode: 'imei' | 'serial' =
    codeTypeOverride || (detectedCategory === 'Smartphone' ? 'imei' : 'serial');
  const isCodeExempt = tipoMaterial === 'Maqueta';

  const handleSelectStoreOption = (s: StoreCenter) => {
    setTiendaNombre(s.nombreTienda);
    setSelectedTiendaId(s.tiendaId);
    setSelectedRetailer(s.retailer);
    setOpenDropdown(null);
    setFormError(null);
  };

  const handleSelectModelOption = (m: string) => {
    setModelo(m);
    setCodeTypeOverride(null);
    setOpenDropdown(null);
    setFormError(null);
  };

  const resetDeviceFieldsOnly = () => {
    setTipoMaterial('LDU');
    setModelo('');
    setCodeValue('');
    setCodeTypeOverride(null);
    setTieneCaja(null);
    setEditingId(null);
    setFormError(null);
  };

  const handleSaveDevice = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setOpenDropdown(null);

    const cleanGpv = gpvNombre.trim();
    const cleanStore = tiendaNombre.trim();
    const cleanModel = modelo.trim();
    const cleanCode = codeValue.trim().toUpperCase();

    if (!cleanGpv) {
      setFormError('Selecciona o escribe el nombre del GPV responsable.');
      return;
    }
    if (!cleanStore) {
      setFormError('Selecciona o escribe la tienda a la que pertenece el dispositivo.');
      return;
    }
    if (!cleanModel) {
      setFormError('Selecciona o escribe la descripción del material a devolver.');
      return;
    }

    if (tipoMaterial === 'LDU') {
      if (!cleanCode) {
        setFormError(
          effectiveCodeMode === 'imei'
            ? 'Para material LDU (Smartphone) debes escanear o escribir el IMEI (15 dígitos).'
            : 'Para material LDU debes escanear o escribir el Número de Serie (mín. 6 caracteres).'
        );
        return;
      }
      if (effectiveCodeMode === 'imei' && !/^\d{15}$/.test(cleanCode)) {
        setFormError('El IMEI de un Smartphone debe tener exactamente 15 dígitos numéricos.');
        return;
      }
      if (effectiveCodeMode === 'serial' && cleanCode.length < 6) {
        setFormError('El Número de Serie debe tener al menos 6 caracteres.');
        return;
      }
    }

    if (tieneCaja === null) {
      setFormError('Indica si el dispositivo tiene caja (Sí o No).');
      return;
    }

    // Evitar duplicados de IMEI o N.º de Serie dentro del mismo lote
    if (cleanCode && tipoMaterial !== 'Maqueta') {
      const duplicate = items.find(it => {
        if (editingId && it.id === editingId) return false;
        return (
          (it.imei && it.imei.toUpperCase() === cleanCode) ||
          (it.serialNumber && it.serialNumber.toUpperCase() === cleanCode)
        );
      });
      if (duplicate) {
        setFormError(
          `El código ${cleanCode} ya está registrado en el lote (${duplicate.modelo} · ${duplicate.tiendaNombre}).`
        );
        return;
      }
    }

    const matchedStore =
      sortedStores.find(
        s =>
          (selectedTiendaId && s.tiendaId === selectedTiendaId) ||
          s.nombreTienda.toLowerCase() === cleanStore.toLowerCase()
      ) || null;

    const todayStr = new Date().toLocaleDateString('es-ES');
    const imeiVal = !isCodeExempt && effectiveCodeMode === 'imei' ? cleanCode : '';
    const serialVal = !isCodeExempt && effectiveCodeMode === 'serial' ? cleanCode : '';

    if (editingId) {
      setItems(prev =>
        prev.map(it =>
          it.id === editingId
            ? {
                ...it,
                gpvNombre: cleanGpv,
                tiendaNombre: cleanStore,
                tiendaId: matchedStore?.tiendaId || it.tiendaId,
                retailer: matchedStore?.retailer || it.retailer,
                tipoMaterial,
                modelo: cleanModel,
                categoria: detectedCategory,
                imei: imeiVal,
                serialNumber: serialVal,
                tieneCaja
              }
            : it
        )
      );
      resetDeviceFieldsOnly();
      showToast('✓ Cambios guardados en el listado');
    } else {
      const newItem: DeviceReturnBatchItem = {
        id: `RET_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        fecha: todayStr,
        gpvNombre: cleanGpv,
        tiendaNombre: cleanStore,
        tiendaId: matchedStore?.tiendaId,
        retailer: matchedStore?.retailer,
        tipoMaterial,
        modelo: cleanModel,
        categoria: detectedCategory,
        imei: imeiVal,
        serialNumber: serialVal,
        tieneCaja,
        createdAt: new Date().toISOString()
      };
      setItems(prev => [newItem, ...prev]);
      // Mantener GPV y Tienda en memoria rápida (modificables en cualquier momento) y limpiar datos del equipo
      resetDeviceFieldsOnly();
      showToast('✓ Dispositivo añadido al lote de devoluciones');
    }
  };

  const handleEditItem = (item: DeviceReturnBatchItem) => {
    setEditingId(item.id);
    setGpvNombre(item.gpvNombre);
    setTiendaNombre(item.tiendaNombre);
    setSelectedTiendaId(item.tiendaId || '');
    setSelectedRetailer(item.retailer || '');
    setTipoMaterial(item.tipoMaterial);
    setModelo(item.modelo);
    if (item.imei) {
      setCodeTypeOverride('imei');
      setCodeValue(item.imei);
    } else if (item.serialNumber) {
      setCodeTypeOverride('serial');
      setCodeValue(item.serialNumber);
    } else {
      setCodeTypeOverride(null);
      setCodeValue('');
    }
    setTieneCaja(item.tieneCaja);
    setFormError(null);
    setOpenDropdown(null);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDeleteItem = (id: string) => {
    if (editingId === id) {
      resetDeviceFieldsOnly();
    }
    setItems(prev => prev.filter(it => it.id !== id));
  };

  const handleClearAll = () => {
    if (items.length === 0) return;
    if (window.confirm(`¿Seguro que quieres vaciar los ${items.length} dispositivos del listado actual?`)) {
      setItems([]);
      DbService.clearReturnsBatchDraft();
      resetDeviceFieldsOnly();
    }
  };

  const handleExportExcel = async () => {
    if (items.length === 0) return;
    setIsExporting(true);
    try {
      // Exportar en orden cronológico de añadido (más antiguo arriba)
      const chronological = [...items].reverse();
      await ExcelService.exportReturnsBatchExcel(chronological, currentUser);
      showToast('✓ Excel de devoluciones descargado');
    } catch (err) {
      console.error('Error exportando Excel de devoluciones:', err);
      alert('No se pudo generar el archivo Excel. Inténtalo de nuevo.');
    } finally {
      setIsExporting(false);
    }
  };

  // Resumen agrupado por modelo (sumando cantidades)
  const modelSummary = useMemo(() => {
    const map: Record<string, { modelo: string; count: number; ldu: number; maqueta: number; otro: number }> = {};
    items.forEach(it => {
      const key = it.modelo.trim();
      if (!map[key]) {
        map[key] = { modelo: key, count: 0, ldu: 0, maqueta: 0, otro: 0 };
      }
      map[key].count += 1;
      if (it.tipoMaterial === 'LDU') map[key].ldu += 1;
      else if (it.tipoMaterial === 'Maqueta') map[key].maqueta += 1;
      else map[key].otro += 1;
    });
    return Object.values(map).sort((a, b) => b.count - a.count);
  }, [items]);

  const lduTotal = items.filter(i => i.tipoMaterial === 'LDU').length;
  const maquetaTotal = items.filter(i => i.tipoMaterial === 'Maqueta').length;
  const otroTotal = items.filter(i => i.tipoMaterial === 'Otro').length;
  const boxTotal = items.filter(i => i.tieneCaja).length;

  return (
    <div
      ref={containerRef}
      className="w-full max-w-4xl mx-auto min-h-[92dvh] sm:min-h-[640px] flex flex-col bg-slate-50 text-slate-800 rounded-none sm:rounded-3xl shadow-2xl overflow-hidden border border-slate-200/80"
    >
      {/* CABECERA CORPORATIVA */}
      <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-[#072431] via-[#104a60] to-[#0a3343] text-white flex items-center justify-between sticky top-0 z-30 shadow-md">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition active:scale-95 cursor-pointer shrink-0"
            title="Volver al directorio de tiendas"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-teal-300">
              Módulo GPV & Area Manager
            </span>
            <h1 className="text-sm sm:text-lg font-black text-white truncate">
              Gestión de Devoluciones
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-black text-white">
            {items.length} {items.length === 1 ? 'equipo' : 'equipos'}
          </span>
        </div>
      </div>

      {/* CONTENIDO PRINCIPAL */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 pb-28">
        {/* Toast confirmación */}
        {toastMsg && (
          <div className="bg-emerald-600 text-white text-xs sm:text-sm font-bold px-4 py-2.5 rounded-2xl shadow-md flex items-center gap-2 animate-fadeIn">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {/* TARJETA DE FORMULARIO */}
        <form
          ref={formRef as any}
          onSubmit={handleSaveDevice}
          className={`bg-white rounded-3xl border shadow-sm p-4 sm:p-6 space-y-4 ${
            editingId ? 'border-amber-400 ring-2 ring-amber-200/70' : 'border-slate-200/90'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                  editingId ? 'bg-amber-100 text-amber-700' : 'bg-[#009ca6]/15 text-[#009ca6]'
                }`}
              >
                {editingId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-black text-slate-900">
                  {editingId ? 'Editando dispositivo guardado' : 'Registrar dispositivo a devolver'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {editingId
                    ? 'Modifica cualquier dato y guarda para actualizar el listado.'
                    : 'Añade cada terminal al lote para generar el Excel final sin fotos.'}
                </p>
              </div>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetDeviceFieldsOnly}
                className="text-xs font-bold text-slate-500 hover:text-slate-800 px-2.5 py-1 rounded-lg bg-slate-100 cursor-pointer"
              >
                Cancelar
              </button>
            )}
          </div>

          {/* FILA 1: GPV Y TIENDA */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* 1. GPV DESPLEGABLE BUSCABLE Y ESCRIBIBLE */}
            <div className="relative">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                1. GPV Responsable
              </label>
              <div className="relative flex items-center">
                <User className="w-4 h-4 text-[#009ca6] absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={gpvNombre}
                  onFocus={() => setOpenDropdown('gpv')}
                  onChange={e => {
                    setGpvNombre(e.target.value);
                    setOpenDropdown('gpv');
                    setFormError(null);
                  }}
                  placeholder="Selecciona o escribe GPV..."
                  className="w-full bg-slate-50 focus:bg-white border border-slate-300 rounded-xl pl-9 pr-14 py-2.5 text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#009ca6] focus:border-transparent"
                />
                {gpvNombre && (
                  <button
                    type="button"
                    onClick={() => {
                      setGpvNombre('');
                      setOpenDropdown('gpv');
                    }}
                    className="absolute right-8 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title="Cambiar GPV"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpenDropdown(prev => (prev === 'gpv' ? null : 'gpv'))}
                  className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>

              {openDropdown === 'gpv' && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-40 max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {filteredGpvOptions.map(g => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => {
                        setGpvNombre(g);
                        setOpenDropdown(null);
                        setFormError(null);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 text-xs sm:text-sm font-bold hover:bg-teal-50 flex items-center justify-between cursor-pointer ${
                        gpvNombre === g ? 'bg-teal-50/70 text-[#009ca6]' : 'text-slate-800'
                      }`}
                    >
                      <span>{g}</span>
                      {gpvNombre === g && <Check className="w-4 h-4 text-[#009ca6]" />}
                    </button>
                  ))}
                  {gpvNombre.trim() &&
                    !DEFAULT_GPV_OPTIONS.some(g => g.toLowerCase() === gpvNombre.trim().toLowerCase()) && (
                      <button
                        type="button"
                        onClick={() => setOpenDropdown(null)}
                        className="w-full text-left px-3.5 py-2.5 text-xs font-bold text-[#104a60] bg-slate-50 hover:bg-teal-50 cursor-pointer"
                      >
                        Usar "{gpvNombre.trim()}"
                      </button>
                    )}
                </div>
              )}
            </div>

            {/* 2. TIENDA DE ORIGEN (TODAS LAS TIENDAS + ESCRITURA LIBRE) */}
            <div className="relative">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
                2. Tienda a la que pertenece
              </label>
              <div className="relative flex items-center">
                <Store className="w-4 h-4 text-[#009ca6] absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={tiendaNombre}
                  onFocus={() => setOpenDropdown('store')}
                  onChange={e => {
                    setTiendaNombre(e.target.value);
                    setSelectedTiendaId('');
                    setSelectedRetailer('');
                    setOpenDropdown('store');
                    setFormError(null);
                  }}
                  placeholder="Busca ECI, MediaMarkt, etc. o escribe..."
                  className="w-full bg-slate-50 focus:bg-white border border-slate-300 rounded-xl pl-9 pr-14 py-2.5 text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#009ca6] focus:border-transparent"
                />
                {tiendaNombre && (
                  <button
                    type="button"
                    onClick={() => {
                      setTiendaNombre('');
                      setSelectedTiendaId('');
                      setSelectedRetailer('');
                      setOpenDropdown('store');
                    }}
                    className="absolute right-8 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title="Cambiar tienda"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpenDropdown(prev => (prev === 'store' ? null : 'store'))}
                  className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <ChevronDown className="w-4 h-4" />
                </button>
              </div>

              {openDropdown === 'store' && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-40 max-h-60 overflow-y-auto divide-y divide-slate-100">
                  {filteredStores.length > 0 ? (
                    filteredStores.map(s => (
                      <button
                        key={s.tiendaId}
                        type="button"
                        onClick={() => handleSelectStoreOption(s)}
                        className={`w-full text-left px-3.5 py-2.5 hover:bg-teal-50 flex items-center justify-between gap-2 cursor-pointer ${
                          tiendaNombre === s.nombreTienda ? 'bg-teal-50/70' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="block text-xs font-bold text-slate-900 truncate">
                            {s.nombreTienda}
                          </span>
                          <span className="block text-[10px] text-slate-500">
                            {s.retailer} · {s.tiendaId}
                          </span>
                        </div>
                        {tiendaNombre === s.nombreTienda && (
                          <Check className="w-4 h-4 text-[#009ca6] shrink-0" />
                        )}
                      </button>
                    ))
                  ) : (
                    <div className="px-3.5 py-2.5 text-xs text-slate-500">
                      Sin coincidencias en catálogo. Se usará el texto escrito.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 3. TIPO DE MATERIAL */}
          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
              3. Tipo de material
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['LDU', 'Maqueta', 'Otro'] as ReturnMaterialType[]).map(tipo => {
                const active = tipoMaterial === tipo;
                return (
                  <button
                    key={tipo}
                    type="button"
                    onClick={() => {
                      setTipoMaterial(tipo);
                      setFormError(null);
                    }}
                    className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-black border transition cursor-pointer ${
                      active
                        ? 'bg-[#104a60] text-white border-[#104a60] shadow-sm ring-2 ring-[#009ca6]/30'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {tipo}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. DESCRIPCIÓN DEL MATERIAL A DEVOLVER (MODELO) */}
          <div className="relative">
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
              4. Descripción material a devolver (Modelo)
            </label>
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-[#009ca6] absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={modelo}
                onFocus={() => setOpenDropdown('model')}
                onChange={e => {
                  setModelo(e.target.value);
                  setCodeTypeOverride(null);
                  setOpenDropdown('model');
                  setFormError(null);
                }}
                placeholder="Ej. Redmi Note 17 Pro 5G, Xiaomi Watch 5... o escribe libremente"
                className="w-full bg-slate-50 focus:bg-white border border-slate-300 rounded-xl pl-9 pr-14 py-2.5 text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#009ca6] focus:border-transparent"
              />
              {modelo && (
                <button
                  type="button"
                  onClick={() => {
                    setModelo('');
                    setCodeTypeOverride(null);
                    setOpenDropdown('model');
                  }}
                  className="absolute right-8 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                  title="Limpiar modelo"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpenDropdown(prev => (prev === 'model' ? null : 'model'))}
                className="absolute right-2.5 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>

            {openDropdown === 'model' && (
              <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-40 max-h-56 overflow-y-auto divide-y divide-slate-100">
                {filteredModels.length > 0 ? (
                  filteredModels.map(m => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => handleSelectModelOption(m)}
                      className={`w-full text-left px-3.5 py-2 text-xs font-bold hover:bg-teal-50 flex items-center justify-between cursor-pointer ${
                        modelo === m ? 'bg-teal-50/70 text-[#009ca6]' : 'text-slate-800'
                      }`}
                    >
                      <span>{m}</span>
                      {modelo === m && <Check className="w-4 h-4 text-[#009ca6]" />}
                    </button>
                  ))
                ) : (
                  <div className="px-3.5 py-2.5 text-xs text-slate-500">
                    Modelo no listado. Pulsa añadir para guardar "{modelo.trim()}".
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 5. IMEI O NÚMERO DE SERIE */}
          <div>
            <div className="flex items-center justify-between mb-1.5 gap-2">
              <label className="text-[11px] font-black uppercase tracking-wider text-slate-600">
                5. {effectiveCodeMode === 'imei' ? 'IMEI (Smartphone · 15 dígitos)' : 'Número de Serie (S/N)'}
              </label>

              {!isCodeExempt && (
                <button
                  type="button"
                  onClick={() =>
                    setCodeTypeOverride(effectiveCodeMode === 'imei' ? 'serial' : 'imei')
                  }
                  className="text-[10px] font-bold text-[#009ca6] hover:underline cursor-pointer"
                >
                  Cambiar a {effectiveCodeMode === 'imei' ? 'N.º de Serie' : 'IMEI'}
                </button>
              )}
            </div>

            {isCodeExempt ? (
              <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-slate-500 shrink-0" />
                <span>Maqueta seleccionada — exento de IMEI / Número de Serie.</span>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Barcode className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    inputMode={effectiveCodeMode === 'imei' ? 'numeric' : 'text'}
                    maxLength={effectiveCodeMode === 'imei' ? 15 : 30}
                    value={codeValue}
                    onChange={e => {
                      const val =
                        effectiveCodeMode === 'imei'
                          ? e.target.value.replace(/\D/g, '').slice(0, 15)
                          : e.target.value.toUpperCase();
                      setCodeValue(val);
                      setFormError(null);
                    }}
                    placeholder={
                      tipoMaterial === 'Otro'
                        ? 'Opcional — Escanea o escribe código'
                        : effectiveCodeMode === 'imei'
                        ? 'Introduce o escanea los 15 dígitos...'
                        : 'Introduce o escanea el Número de Serie...'
                    }
                    className="w-full bg-slate-50 focus:bg-white border border-slate-300 rounded-xl pl-9 pr-9 py-2.5 font-mono text-xs sm:text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#009ca6] focus:border-transparent"
                  />
                  {codeValue && (
                    <button
                      type="button"
                      onClick={() => setCodeValue('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="px-4 py-2.5 rounded-xl bg-[#072431] hover:bg-[#104a60] text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer shrink-0 shadow-xs"
                >
                  <ScanLine className="w-4 h-4 text-[#00c4cc]" />
                  <span>{effectiveCodeMode === 'imei' ? 'Escanear IMEI' : 'Escanear S/N'}</span>
                </button>
              </div>
            )}
          </div>

          {/* 6. ¿TIENE CAJA? */}
          <div>
            <label className="block text-[11px] font-black uppercase tracking-wider text-slate-600 mb-1.5">
              6. ¿Tiene caja?
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setTieneCaja(true);
                  setFormError(null);
                }}
                className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-black border transition flex items-center justify-center gap-2 cursor-pointer ${
                  tieneCaja === true
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm ring-2 ring-emerald-300'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50/60'
                }`}
              >
                <PackageCheck className="w-4 h-4" />
                <span>Sí, con caja</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTieneCaja(false);
                  setFormError(null);
                }}
                className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-black border transition flex items-center justify-center gap-2 cursor-pointer ${
                  tieneCaja === false
                    ? 'bg-amber-600 text-white border-amber-600 shadow-sm ring-2 ring-amber-300'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50/60'
                }`}
              >
                <Package className="w-4 h-4" />
                <span>No, sin caja</span>
              </button>
            </div>
          </div>

          {/* ERROR DE VALIDACIÓN */}
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2 animate-fadeIn">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* BOTÓN AÑADIR / GUARDAR */}
          <button
            type="submit"
            className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-[#009ca6] to-[#104a60] hover:brightness-110 active:scale-[0.99] text-white font-black text-sm sm:text-base shadow-lg shadow-[#009ca6]/25 transition flex items-center justify-center gap-2 cursor-pointer"
          >
            {editingId ? <Check className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
            <span>{editingId ? 'Guardar cambios del dispositivo' : 'Añadir dispositivo al listado'}</span>
          </button>
        </form>

        {/* RESUMEN DE MODELOS SUMADOS + LISTADO COMPLETO */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm sm:text-base font-black text-slate-900">
                Resumen del lote ({items.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Todos los equipos guardados se mantienen listos para descargar en Excel.
              </p>
            </div>

            {items.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-black">
                <span className="px-2.5 py-1 rounded-full bg-teal-50 text-[#104a60] border border-teal-200">
                  {lduTotal} LDU
                </span>
                {maquetaTotal > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    {maquetaTotal} Maqueta
                  </span>
                )}
                {otroTotal > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 border border-sky-200">
                    {otroTotal} Otro
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {boxTotal} con caja
                </span>
              </div>
            )}
          </div>

          {items.length === 0 ? (
            <div className="py-10 text-center space-y-2 text-slate-400">
              <Package className="w-10 h-10 mx-auto text-slate-300" />
              <p className="text-xs font-bold text-slate-600">
                Todavía no has añadido ningún dispositivo a devolver
              </p>
              <p className="text-[11px] text-slate-400">
                Rellena el formulario de arriba y pulsa «Añadir dispositivo al listado».
              </p>
            </div>
          ) : (
            <>
              {/* Píldoras resumen por modelo sumado */}
              {modelSummary.length > 0 && (
                <div className="bg-slate-50/90 border border-slate-200/80 rounded-2xl p-3 space-y-2">
                  <span className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                    Totales por modelo
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {modelSummary.map(ms => (
                      <span
                        key={ms.modelo}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-[11px] font-bold text-slate-800 shadow-2xs"
                      >
                        <span className="px-1.5 py-0.2 rounded-md bg-[#104a60] text-white font-black text-[10px]">
                          {ms.count}×
                        </span>
                        <span>{ms.modelo}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Lista detallada editable */}
              <div className="space-y-2.5">
                {items.map((item, idx) => {
                  const num = items.length - idx;
                  const codeDisplay = item.imei || item.serialNumber || (item.tipoMaterial === 'Maqueta' ? 'Exento' : 'Sin código');
                  return (
                    <div
                      key={item.id}
                      className={`p-3.5 rounded-2xl border transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        editingId === item.id
                          ? 'bg-amber-50/60 border-amber-300'
                          : 'bg-slate-50/60 hover:bg-slate-50 border-slate-200/90'
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-md bg-[#072431] text-white font-mono">
                            #{num}
                          </span>
                          <span className="text-xs sm:text-sm font-black text-slate-900 truncate">
                            {item.modelo}
                          </span>
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                              item.tipoMaterial === 'LDU'
                                ? 'bg-teal-50 text-[#104a60] border-teal-200'
                                : item.tipoMaterial === 'Maqueta'
                                ? 'bg-slate-100 text-slate-700 border-slate-300'
                                : 'bg-sky-50 text-sky-700 border-sky-200'
                            }`}
                          >
                            {item.tipoMaterial}
                          </span>
                          <span
                            className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${
                              item.tieneCaja
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {item.tieneCaja ? 'Con caja' : 'Sin caja'}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                          <span>
                            <strong className="text-slate-700">Tienda:</strong> {item.tiendaNombre}
                          </span>
                          <span>•</span>
                          <span>
                            <strong className="text-slate-700">GPV:</strong> {item.gpvNombre}
                          </span>
                          <span>•</span>
                          <span className="font-mono font-bold text-slate-800">
                            {item.imei ? `IMEI: ${codeDisplay}` : item.serialNumber ? `S/N: ${codeDisplay}` : codeDisplay}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => handleEditItem(item)}
                          className="px-3 py-1.5 rounded-xl bg-white hover:bg-teal-50 border border-slate-200 text-[#104a60] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
                          title="Editar dispositivo"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-2 rounded-xl bg-white hover:bg-rose-50 border border-slate-200 text-slate-400 hover:text-rose-600 cursor-pointer transition"
                          title="Eliminar del listado"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* BARRA INFERIOR FIJA PARA DESCARGAR EXCEL */}
      <div className="px-4 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sticky bottom-0 z-20 shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
        <button
          type="button"
          onClick={handleClearAll}
          disabled={items.length === 0}
          className="px-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-rose-50 text-slate-600 hover:text-rose-700 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Vaciar listado</span>
        </button>

        <button
          type="button"
          onClick={handleExportExcel}
          disabled={items.length === 0 || isExporting}
          className="flex-1 sm:flex-none sm:min-w-[280px] py-3 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:cursor-not-allowed text-white font-black text-xs sm:text-sm shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer transition"
        >
          <FileSpreadsheet className="w-4 h-4 shrink-0" />
          <span>
            {isExporting
              ? 'Generando Excel...'
              : `Descargar Excel de Devoluciones (${items.length})`}
          </span>
        </button>
      </div>

      {/* MODAL ESCÁNER REUTILIZADO (IMEI BARCODE / SERIAL OCR) */}
      <ScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        initialMode={effectiveCodeMode === 'imei' ? 'barcode' : 'ocr'}
        deviceCategory={
          effectiveCodeMode === 'imei'
            ? 'Smartphone'
            : detectedCategory === 'Smartphone'
            ? 'Tablet'
            : detectedCategory
        }
        onScanSuccess={scanned => {
          const clean =
            effectiveCodeMode === 'imei'
              ? scanned.replace(/\D/g, '').slice(0, 15)
              : scanned.trim().toUpperCase();
          setCodeValue(clean);
          setScannerOpen(false);
          setFormError(null);
        }}
      />
    </div>
  );
};

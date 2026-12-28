import { StoreCenter, UserProfile, UserRole } from '../types';
import { DbService } from './dbService';

const ACTIVE_USER_KEY = 'brand_audit_active_user';

export class AuthService {
  static hasSavedActiveUser(): boolean {
    try {
      return Boolean(localStorage.getItem(ACTIVE_USER_KEY));
    } catch {
      return false;
    }
  }

  static getActiveUser(): UserProfile {
    const raw = localStorage.getItem(ACTIVE_USER_KEY);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {
        // fallback
      }
    }
    return DbService.getUsers()[0];
  }

  static setActiveUser(user: UserProfile) {
    localStorage.setItem(ACTIVE_USER_KEY, JSON.stringify(user));
  }

  static loginByEmail(email: string): UserProfile | null {
    const users = DbService.getUsers();
    const clean = email.trim().toLowerCase();
    const found = users.find(u => u.email.toLowerCase() === clean);
    if (found) {
      this.setActiveUser(found);
      return found;
    }
    return null;
  }

  /**
   * Normaliza los roles provenientes de Google Sheets (ej: "administradora", "trainer", "am", "gpv")
   * al estándar canónico RBAC del sistema.
   */
  static normalizeRole(rawRole?: string): UserRole {
    if (!rawRole) return 'Promotor';
    const r = rawRole.toLowerCase().trim();
    if (r.includes('admin') || r.includes('superadmin') || r.includes('coordin') || r.includes('director')) {
      return 'SuperAdmin';
    }
    if (r === 'am' || r.includes('area') || r.includes('trainer') || r.includes('formador') || r.includes('lead')) {
      return 'AM';
    }
    if (r === 'gpv') {
      return 'GPV';
    }
    return 'Promotor';
  }

  /**
   * Limpieza y normalización de cadenas de texto para comparaciones flexibles
   */
  static normalizeText(text: string): string {
    return text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '') // Quita tildes
      .replace(/[^a-z0-9]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Determina si el nombre de un centro asignado (Columna K) coincide con un centro del catálogo.
   * Regla de negocio: La parte inicial es completa y DEBE coincidir obligatoriamente (mismo retailer y localidad).
   * El nombre de la hoja solo puede estar acortado en su parte final (ej: "Media Barcelona 5 Fontane" -> "Media Barcelona 5 Fontanella").
   */
  static isStoreMatch(assignedName: string, store: StoreCenter): boolean {
    if (!assignedName) return false;
    const a = this.normalizeText(assignedName);
    const sName = this.normalizeText(store.nombreTienda);
    const sId = this.normalizeText(store.tiendaId);

    // 1. Coincidencia exacta con ID de tienda o Nombre completo
    if (a === sId || a === sName) return true;

    // 2. Coincidencia estricta desde el INICIO (prefijo):
    // La parte inicial debe coincidir íntegramente. El truncamiento solo se permite en la parte final.
    if (sName.startsWith(a)) {
      const remaining = sName.slice(a.length).trim();
      // Si la tienda oficial añade un número de centro diferente (ej: "2"), no coincide
      if (/^\d/.test(remaining)) {
        return false;
      }
      return true;
    }

    if (a.startsWith(sName)) {
      const remaining = a.slice(sName.length).trim();
      if (/^\d/.test(remaining)) {
        return false;
      }
      return true;
    }

    return false;
  }

  /**
   * Lógica de Acceso Jerárquico RBAC según Especificación:
   * - Promotor: Centros asignados en Columna K.
   * - GPV: Centros donde su nombre aparece en Columna F (asignados para él).
   * - AM: Centros donde su nombre aparece en Columna G (asignados para él).
   * - Administradora: Centros donde su nombre aparece en Columna J (o acceso global si es Nacional/Global).
   */
  static canAccessStore(user: UserProfile, store: StoreCenter): boolean {
    if (!user) return true;
    const role = this.normalizeRole(user.rol);

    // Acceso directo garantizado a Media Manresa (MIESD00199) para Miguel Mata, Antonio Benito y Ricardo Dahdah
    const storeIdUp = (store.tiendaId || '').trim().toUpperCase();
    const storeNameLow = (store.nombreTienda || '').trim().toLowerCase();
    if (storeIdUp === 'MIESD00199' || storeNameLow.includes('media manresa')) {
      const uName = (user.nombre || '').toLowerCase();
      const uEmail = (user.email || '').toLowerCase();
      if (
        uName.includes('miguel') || uEmail.includes('miguel') ||
        uName.includes('antonio') || uEmail.includes('antonio') ||
        uName.includes('ricardo') || uEmail.includes('ricardo')
      ) {
        return true;
      }
    }

    // 1. Recopilar centros asignados expresamente para este usuario
    const userCenters: string[] = [];
    if (user.centrosAsignados && Array.isArray(user.centrosAsignados)) {
      userCenters.push(...user.centrosAsignados);
    }
    if (user.tiendaAsignadaId) {
      user.tiendaAsignadaId.split(',').forEach(c => {
        const tr = c.trim();
        if (tr && !userCenters.includes(tr)) userCenters.push(tr);
      });
    }

    const hasGlobalFlag = userCenters.some(c => {
      const cl = c.toLowerCase();
      return cl === 'national' || cl === 'nacional' || cl === 'global' || cl === 'todos';
    });

    // 2. Administradora / SuperAdmin
    if (role === 'SuperAdmin') {
      if (hasGlobalFlag || userCenters.length === 0) return true;
      // Si la administradora tiene lista específica de centros asignados (Col J)
      return userCenters.some(assigned => this.isStoreMatch(assigned, store));
    }

    // 3. AM (Area Manager)
    if (role === 'AM') {
      if (hasGlobalFlag) return true;
      // Centros donde su nombre aparece en Col G
      if (userCenters.length > 0) {
        const matchesAssigned = userCenters.some(assigned => this.isStoreMatch(assigned, store));
        if (matchesAssigned) return true;
      }
      // Fallback a región si coincide
      if (!user.region || user.region === 'Nacional' || user.region === 'Global' || user.region === 'Todos') {
        return true;
      }
      return Boolean(store.region.toLowerCase() === user.region.toLowerCase());
    }

    // 4. GPV
    if (role === 'GPV') {
      if (hasGlobalFlag) return true;
      // Centros donde su nombre aparece en Col F
      if (userCenters.length > 0) {
        const matchesAssigned = userCenters.some(assigned => this.isStoreMatch(assigned, store));
        if (matchesAssigned) return true;
      }
      // Fallback a zona asignada
      if (user.zona && user.zona !== 'Todos' && user.zona !== 'Nacional' && user.zona !== 'Global') {
        return Boolean(store.zona.toLowerCase().includes(user.zona.toLowerCase()));
      }
      return true;
    }

    // 5. Promotor
    if (role === 'Promotor') {
      if (hasGlobalFlag) return true;
      if (userCenters.length > 0) {
        return userCenters.some(assigned => this.isStoreMatch(assigned, store));
      }
      // Si no tiene centro asignado pero su nombre coincide con la tienda
      if (user.nombre && store.nombreTienda.toLowerCase().includes(user.nombre.toLowerCase())) {
        return true;
      }
      return false;
    }

    return true;
  }

  static filterStoresForUser(user: UserProfile, stores: StoreCenter[]): StoreCenter[] {
    if (!stores || stores.length === 0) return [];
    if (!user) return stores;

    const filtered = stores.filter(store => this.canAccessStore(user, store));

    // Si el filtro no encuentra ninguna tienda asignada para este usuario (ej. usuario nuevo o tienda sin mapear),
    // devolvemos todas las tiendas para que nunca se quede la pantalla en blanco
    if (filtered.length === 0) {
      console.warn(`[AuthService] No se encontraron tiendas específicas para ${user.email}. Mostrando tiendas disponibles.`);
      return stores;
    }

    return filtered;
  }

  static getRoleBadgeColor(role: string): { bg: string; text: string; border: string } {
    const r = this.normalizeRole(role);
    switch (r) {
      case 'SuperAdmin':
        return { bg: 'bg-purple-500/10', text: 'text-purple-400', border: 'border-purple-500/30' };
      case 'AM':
        return { bg: 'bg-emerald-500/10', text: 'text-emerald-400', border: 'border-emerald-500/30' };
      case 'GPV':
        return { bg: 'bg-amber-500/10', text: 'text-amber-400', border: 'border-amber-500/30' };
      case 'Promotor':
      default:
        return { bg: 'bg-sky-500/10', text: 'text-sky-400', border: 'border-sky-500/30' };
    }
  }

  /**
   * Obtiene el nombre del GPV responsable del centro para los reportes oficiales.
   * Regla de negocio oficial:
   * El GPV responsable es aquel que en la data de usuarios aparece en la Columna F
   * de cada usuario de promotor. Se cruza cada store con su promotor asignado en la hoja de usuarios.
   */
  static getGpvForStore(store: StoreCenter, currentUser?: UserProfile): string {
    const users = DbService.getUsers();

    // 1. Filtrar los usuarios de rol Promotor (o cualquier usuario que tenga Columna F / gpv cargado)
    const promotersWithGpv = users.filter(u => u.gpv && u.gpv.trim() !== '');

    // 1.1 Cruce directo: comprobar si el centro asignado al promotor (Columna K) coincide con la tienda
    for (const p of promotersWithGpv) {
      const assignedCenters = (p.centrosAsignados || []).concat(
        p.tiendaAsignadaId ? p.tiendaAsignadaId.split(',').map(s => s.trim()) : []
      );
      for (const assigned of assignedCenters) {
        if (this.isStoreMatch(assigned, store)) {
          return p.gpv!.trim();
        }
      }
    }

    // 1.2 Cruce por coincidencia de tiendaId o nombre en el email/nombre del promotor
    const cleanStoreId = this.normalizeText(store.tiendaId);
    if (cleanStoreId) {
      for (const p of promotersWithGpv) {
        const cleanEmail = this.normalizeText(p.email || '');
        const cleanName = this.normalizeText(p.nombre || '');
        if (cleanEmail.includes(cleanStoreId) || cleanName.includes(cleanStoreId)) {
          return p.gpv!.trim();
        }
      }
    }

    // 2. Si el usuario actual tiene su gpv definido en su perfil y su tienda coincide con store
    if (currentUser?.gpv) {
      const currentCenters = (currentUser.centrosAsignados || []).concat(
        currentUser.tiendaAsignadaId ? currentUser.tiendaAsignadaId.split(',').map(s => s.trim()) : []
      );
      if (currentCenters.some(c => this.isStoreMatch(c, store))) {
        return currentUser.gpv.trim();
      }
    }

    // 3. Centros de otros retailers o sin promotor exclusivo directo:
    // Buscar si hay promotor en la misma localidad/ciudad para heredar el GPV de esa zona
    const storeWords = this.normalizeText(store.nombreTienda)
      .split(' ')
      .filter(w => !['media', 'markt', 'el', 'corte', 'ingles', 'eci', 'crf', 'carrefour', 'fnac', 'alcampo', 'c', 'cc'].includes(w) && w.length >= 4);

    for (const word of storeWords) {
      const localPromoter = promotersWithGpv.find(p => {
        const sameZone = !p.zona || !store.zona || this.normalizeText(p.zona).includes(this.normalizeText(store.zona)) || this.normalizeText(store.zona).includes(this.normalizeText(p.zona));
        if (!sameZone) return false;
        const centers = (p.centrosAsignados || []).concat(
          p.tiendaAsignadaId ? p.tiendaAsignadaId.split(',').map(s => s.trim()) : []
        );
        return centers.some(c => this.normalizeText(c).includes(word));
      });
      if (localPromoter?.gpv) {
        return localPromoter.gpv.trim();
      }
    }

    // 4. Si hay un usuario con rol 'GPV' cuyos centros asignados incluyan este centro
    const gpvs = users.filter(u => this.normalizeRole(u.rol) === 'GPV');
    const matchedGpv = gpvs.find(g =>
      (g.centrosAsignados || []).some(c => this.isStoreMatch(c, store))
    );
    if (matchedGpv) return matchedGpv.nombre.trim();

    // 5. Fallback por coincidencia de zona de GPV
    const matchedByZone = gpvs.find(g =>
      Boolean(g.zona && store.zona && g.zona.toLowerCase().includes(store.zona.toLowerCase()))
    );
    if (matchedByZone) return matchedByZone.nombre.trim();

    // 6. Si currentUser es GPV y pertenece a la zona
    if (currentUser && this.normalizeRole(currentUser.rol) === 'GPV') {
      return currentUser.nombre.trim();
    }

    return (currentUser?.gpv || 'Ricardo Dahdah').trim();
  }
}

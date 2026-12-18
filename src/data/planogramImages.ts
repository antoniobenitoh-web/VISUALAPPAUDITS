// Referencias estáticas a imágenes en public/images/tables/
// Se cargan bajo demanda (sin ?inline base64) para mantener el bundle JS ligero y rápido en móvil
export const PLANOGRAM_IMAGES = {
  table1Cara1: './images/tables/table1_cara1_render.jpg',
  table1Cara1Xiaomi18: './images/tables/table1_cara1_xiaomi18_render.jpg',
  mesa1Cara1X18Implantacion: './images/tables/mesa1_cara1_x18_implantacion.jpg',
  mesa1Cara1T1X18WithClip: './images/tables/mesa1_cara1_t1_x18_with_clip.jpg',
  mesa1Cara1T1X18NoClip: './images/tables/mesa1_cara1_t1_x18_no_clip.jpg',
  mesa1Cara1T2X18NoClipTt: './images/tables/mesa1_cara1_t2_x18_no_clip_tt.jpg',
  mesa1Cara1T2X18NoClipNoTt: './images/tables/mesa1_cara1_t2_x18_no_clip_no_tt.jpg',
  mesa1Cara1T3X18WithClip: './images/tables/mesa1_cara1_t3_x18_with_clip.jpg',
  // Media Lleida & Media El Prat
  lleidaM1C1: './images/tables/lleida_m1_c1.jpg',
  lleidaM1C2: './images/tables/lleida_m1_c2.jpg',
  lleidaM2C1: './images/tables/lleida_m2_c1.jpg',
  lleidaM2C2: './images/tables/lleida_m2_c2.jpg',
  pratM1C1: './images/tables/prat_m1_c1.jpg',
  pratM1C2: './images/tables/prat_m1_c2.jpg',
  pratM2C1: './images/tables/prat_m2_c1.jpg',
  // Nuevos renders específicos deduplicados (9 tiendas)
  eciCornellaM1C1: './images/tables/eci_cornella_m1_c1.jpg',
  eciCornellaM1C2: './images/tables/eci_cornella_m1_c2.jpg',
  eciDiagonalM1C1: './images/tables/eci_diagonal_m1_c1.jpg',
  eciDiagonalM1C2: './images/tables/eci_diagonal_m1_c2.jpg',
  eciDiagonalM2C1: './images/tables/eci_diagonal_m2_c1.jpg',
  eciDiagonalM2C2: './images/tables/eci_diagonal_m2_c2.jpg',
  mmDiagmarMiniwall: './images/tables/mm_diagmar_miniwall.jpg',
  mmDiagmarM1C1: './images/tables/mm_diagmar_m1_c1.jpg',
  mmDiagmarM1C2: './images/tables/mm_diagmar_m1_c2.jpg',
  mmDiagmarM2C1: './images/tables/mm_diagmar_m2_c1.jpg',
  mmDiagmarM2C2: './images/tables/mm_diagmar_m2_c2.jpg',
  mmDiagmarM3C1: './images/tables/mm_diagmar_m3_c1.jpg',
  mmDiagmarM3C2: './images/tables/mm_diagmar_m3_c2.jpg',
  mmVilScM1C1: './images/tables/mm_vil_sc_m1_c1.jpg',
  mmVilScM1C2: './images/tables/mm_vil_sc_m1_c2.jpg',
  mmVilScM2C1: './images/tables/mm_vil_sc_m2_c1.jpg',
  mmVilanovaM2C2: './images/tables/mm_vilanova_m2_c2.jpg',
  mmSantcugatM2C2: './images/tables/mm_santcugat_m2_c2.jpg',
  wallX183d: './images/tables/wall_x18_3d.jpg',
  mmFontanellaWall: './images/tables/mm_fontanella_wall.jpg',
  mmGavaM1C1: './images/tables/mm_gava_m1_c1.jpg',
  mmGavaM1C2: './images/tables/mm_gava_m1_c2.jpg',
  eciZgzM1C1: './images/tables/eci_zgz_m1_c1.jpg',
  eciZgzM1C2: './images/tables/eci_zgz_m1_c2.jpg',
  eciZgzMiniwall: './images/tables/eci_zgz_miniwall.jpg',
  mmEspluguesM1C1: './images/tables/mm_esplugues_m1_c1.jpg',
  mmEspluguesM1C2: './images/tables/mm_esplugues_m1_c2.jpg',
  mmZgzGcM1C1: './images/tables/mm_zgz_gc_m1_c1.jpg',
  mmZgzGcM1C2: './images/tables/mm_zgz_gc_m1_c2.jpg',
  mmZgzGcM2C1: './images/tables/mm_zgz_gc_m2_c1.jpg',
  mmZgzGcM2C2: './images/tables/mm_zgz_gc_m2_c2.jpg',
  // Table 1 invertidas (derecha -> izquierda): ECI Can Dragó, ECI Sabadell, Media Mataró, Media Girona 3
  t1InvClipNoTtM1C1: './images/tables/t1_inv_clip_nott_m1_c1.jpg',
  t1InvNoTtM1C2: './images/tables/t1_inv_nott_m1_c2.jpg',
  t1InvClipTtM1C1: './images/tables/t1_inv_clip_tt_m1_c1.jpg',
  t1InvNoClipTtM1C1: './images/tables/t1_inv_noclip_tt_m1_c1.jpg',
  t1InvTtM1C2: './images/tables/t1_inv_tt_m1_c2.jpg',
  // Media Girona (Table 3 con Top Table en Mesa 1)
  mmGironaM1C1: './images/tables/mm_girona_m1_c1.jpg',
  mmGironaM1C2: './images/tables/mm_girona_m1_c2.jpg',
  // Media Parets & ECI Meridiana (Table 1 Con Clip + Top Table, izq -> der)
  mmParetsM1C1: './images/tables/mm_parets_m1_c1.jpg',
  // Base / genéricos
  table2Mesa1Cara1: './images/tables/table2_mesa1_cara1_xiaomi18_render.jpg',
  table2Mesa1Cara1Xiaomi18: './images/tables/table2_mesa1_cara1_xiaomi18_render.jpg',
  table2Mesa1Cara1NoWall: './images/tables/table2_mesa1_cara1_no_wall.jpg',
  table2Mesa1Cara2: './images/tables/table2_mesa1_cara2_render.jpg',
  table2Mesa1Cara2NoWall: './images/tables/table2_mesa1_cara2_no_wall.jpg',
  table1Cara2: './images/tables/table1_cara2_render.jpg',
  table1WallCara1: './images/tables/table1_wall_cara1_render.jpg',
  table1WallCara2: './images/tables/table1_wall_cara2_render.jpg',
  table2Mesa2Cara1: './images/tables/table2_mesa2_cara1.jpg',
  table2Mesa2Cara1NoWall: './images/tables/table2_mesa2_cara1_no_wall.jpg',
  table2Mesa2Pad8ProCara1: './images/tables/table2_mesa2_pad8pro_cara1.jpg',
  table2Mesa2Cara2: './images/tables/table2_mesa2_cara2.jpg',
  table2Mesa2Pad8ProCara2: './images/tables/table2_mesa2_pad8pro_cara2.jpg',
  tableCrfCara1: './images/tables/table_crf_cara1_render.jpg',
  tableCrfCara2: './images/tables/table_crf_cara2_render.jpg',
  wallImg: './images/tables/wall.jpg',
  wallX18Img: './images/tables/wall_x18.jpg',
  miniwallImg: './images/tables/miniwall_render.jpg',
  miniwallX17Img: './images/tables/miniwall_x17_render.jpg',
  linealSmartwatchImg: './images/tables/lineal_smartwatch.jpg',
  lineal9Img: './images/tables/lineal_9.jpg',
  lineal8Img: './images/tables/lineal_8.jpg',
  lineal7Img: './images/tables/lineal_7.jpg',
  lineal6Img: './images/tables/lineal_6.jpg'
};

/**
 * Devuelve la imagen 3D específica de la tienda para un espacio/cara concreto, si existe.
 */
export const getStoreSpecificPlanogramImage = (
  tiendaId: string | undefined,
  activeSpace: string,
  isCara2: boolean
): string | null => {
  const id = (tiendaId || '').trim().toUpperCase();
  const sp = (activeSpace || '').toUpperCase();
  const isM1 = sp.includes('MESA 1');
  const isM2 = sp.includes('MESA 2');
  const isM3 = sp.includes('MESA 3');
  const isWall = sp.includes('WALL') && !sp.includes('MINIWALL');
  const isMiniwall = sp.includes('MINIWALL');

  switch (id) {
    case 'MIESD00187': // Media Lleida
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.lleidaM1C2 : PLANOGRAM_IMAGES.lleidaM1C1;
      if (isM2) return isCara2 ? PLANOGRAM_IMAGES.lleidaM2C2 : PLANOGRAM_IMAGES.lleidaM2C1;
      return null;
    case 'MIESD00175': // Media El Prat
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.pratM1C2 : PLANOGRAM_IMAGES.pratM1C1;
      if (isM2) return isCara2 ? PLANOGRAM_IMAGES.lleidaM2C2 : PLANOGRAM_IMAGES.pratM2C1;
      return null;
    case 'MIESD00121': // ECI Cornellà
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.eciCornellaM1C2 : PLANOGRAM_IMAGES.eciCornellaM1C1;
      return null;
    case 'MIESS00003': // ECI Diagonal
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.eciDiagonalM1C2 : PLANOGRAM_IMAGES.eciDiagonalM1C1;
      if (isM2) return isCara2 ? PLANOGRAM_IMAGES.eciDiagonalM2C2 : PLANOGRAM_IMAGES.eciDiagonalM2C1;
      return null;
    case 'MIESS00026': // Media Diagonal Mar (3 Mesas + Miniwall)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.mmDiagmarM1C2 : PLANOGRAM_IMAGES.mmDiagmarM1C1;
      if (isM2) return isCara2 ? PLANOGRAM_IMAGES.mmDiagmarM2C2 : PLANOGRAM_IMAGES.mmDiagmarM2C1;
      if (isM3) return isCara2 ? PLANOGRAM_IMAGES.mmDiagmarM3C2 : PLANOGRAM_IMAGES.mmDiagmarM3C1;
      if (isMiniwall) return PLANOGRAM_IMAGES.mmDiagmarMiniwall;
      return null;
    case 'MIESD00182': // Media Girona (3 Mesas: Mesa 1 propia con Top Table; Mesa 2 y 3 reutilizan Diagonal Mar)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.mmGironaM1C2 : PLANOGRAM_IMAGES.mmGironaM1C1;
      if (isM2) return isCara2 ? PLANOGRAM_IMAGES.mmDiagmarM2C2 : PLANOGRAM_IMAGES.mmDiagmarM2C1;
      if (isM3) return isCara2 ? PLANOGRAM_IMAGES.mmDiagmarM3C2 : PLANOGRAM_IMAGES.mmDiagmarM3C1;
      return null;
    case 'MIESD02181': // MM Vilanova (invertida, comparte M1 y M2C1 y Wall con Sant Cugat)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.mmVilScM1C2 : PLANOGRAM_IMAGES.mmVilScM1C1;
      if (isM2) return isCara2 ? PLANOGRAM_IMAGES.mmVilanovaM2C2 : PLANOGRAM_IMAGES.mmVilScM2C1;
      if (isWall) return PLANOGRAM_IMAGES.wallX183d;
      return null;
    case 'MIESD00180': // MM Sant Cugat (invertida)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.mmVilScM1C2 : PLANOGRAM_IMAGES.mmVilScM1C1;
      if (isM2) return isCara2 ? PLANOGRAM_IMAGES.mmSantcugatM2C2 : PLANOGRAM_IMAGES.mmVilScM2C1;
      if (isWall) return PLANOGRAM_IMAGES.wallX183d;
      return null;
    case 'MIESO00033': // Media Gavà
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.mmGavaM1C2 : PLANOGRAM_IMAGES.mmGavaM1C1;
      if (isWall) return PLANOGRAM_IMAGES.wallX183d;
      return null;
    case 'MIESD00104': // ECI Zaragoza Sagasta
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.eciZgzM1C2 : PLANOGRAM_IMAGES.eciZgzM1C1;
      if (isMiniwall) return PLANOGRAM_IMAGES.eciZgzMiniwall;
      return null;
    case 'MIESO00034': // Media Esplugues (Table 1 Sin Clip + Top Table, izq -> der)
    case 'MIESP00034': // Media Badalona (mismas imágenes y planograma que Media Esplugues)
    case 'MIESD00575': // Media Sant Antoni (reutiliza Esplugues)
    case 'MIESO00036': // Media Diagonal Digital 1 (exactamente igual que Sant Antoni / Esplugues)
    case 'MIESP00037': // Media Girona 2 (reutiliza Esplugues)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.mmEspluguesM1C2 : PLANOGRAM_IMAGES.mmEspluguesM1C1;
      return null;
    case 'MIESD00178': // Media Parets (Table 1 Con Clip + Top Table izq -> der)
    case 'MIESD00113': // ECI Meridiana (Table 1 Con Clip + Top Table izq -> der, reutiliza Parets)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.mmEspluguesM1C2 : PLANOGRAM_IMAGES.mmParetsM1C1;
      return null;
    case 'MIESD00203': // Media Zaragoza (Gran Casa · Table 2 Sin Clip + Top Table, izq -> der)
    case 'MIESP03781': // Media Sabadell (reutiliza Media Zaragoza Gran Casa)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.mmZgzGcM1C2 : PLANOGRAM_IMAGES.mmZgzGcM1C1;
      if (isM2) return isCara2 ? PLANOGRAM_IMAGES.mmZgzGcM2C2 : PLANOGRAM_IMAGES.mmZgzGcM2C1;
      return null;
    case 'MIESD00179': // Media Terrassa (Table 2 Con Clip Sin Pad 8 Pro + Wall, der -> izq, reutiliza Vilanova)
    case 'MIESD00204': // Media Zaragoza 2 (Table 2 Con Clip Sin Pad 8 Pro + Wall, der -> izq, reutiliza Vilanova)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.mmVilScM1C2 : PLANOGRAM_IMAGES.mmVilScM1C1;
      if (isM2) return isCara2 ? PLANOGRAM_IMAGES.mmVilanovaM2C2 : PLANOGRAM_IMAGES.mmVilScM2C1;
      if (isWall) return PLANOGRAM_IMAGES.wallX183d;
      return null;
    case 'MIESD00174': // Media Barcelona 5 Fontanella (Table 2 Con Clip Con Pad 8 Pro + Wall propio, der -> izq)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.mmVilScM1C2 : PLANOGRAM_IMAGES.mmVilScM1C1;
      if (isM2) return isCara2 ? PLANOGRAM_IMAGES.lleidaM2C2 : PLANOGRAM_IMAGES.lleidaM2C1;
      if (isWall) return PLANOGRAM_IMAGES.mmFontanellaWall;
      return null;
    case 'MIESD00114': // ECI Can Dragó (Table 1 Con Clip Sin Top Table invertida + Wall 3D)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.t1InvNoTtM1C2 : PLANOGRAM_IMAGES.t1InvClipNoTtM1C1;
      if (isWall) return PLANOGRAM_IMAGES.wallX183d;
      return null;
    case 'MIESD00076': // ECI Sabadell (Table 1 Con Clip Sin Top Table invertida)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.t1InvNoTtM1C2 : PLANOGRAM_IMAGES.t1InvClipNoTtM1C1;
      return null;
    case 'MIESD00177': // Media Mataró (Table 1 Con Clip Con Top Table invertida)
    case 'MIESD00199': // Media Manresa (Table 1 Con Clip Con Top Table invertida, reutiliza Mataró)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.t1InvTtM1C2 : PLANOGRAM_IMAGES.t1InvClipTtM1C1;
      return null;
    case 'MIESM00438': // Media Girona 3 (Table 1 Sin Clip Con Top Table invertida)
      if (isM1) return isCara2 ? PLANOGRAM_IMAGES.t1InvTtM1C2 : PLANOGRAM_IMAGES.t1InvNoClipTtM1C1;
      return null;
    default:
      return null;
  }
};

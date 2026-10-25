/**
 * Dónde cae cada cosa del N4 en la ventana (T32, T42): la foto, la columna de los cristales y el centro de
 * la meseta. Es matemática pura: el controlador la calcula con el tamaño de la ventana y se la pasa al mundo WebGL.
 *
 * Hay dos armados (`n4Apilado` en `lib/unidad.ts`, autor 2026-10-18/19):
 * - Computador (el rem del N4, `remN4`): la columna de los cristales va de 2 a 62 rem y el centro de cada cristal en x
 *   `31,5 rem + 50·xₖ rem`; la meseta cae al centro de la ventana. Toda la composición (150 rem a 1440 × 900) se
 *   corre `desplazamientoN4` a la derecha para quedar centrada cuando la pantalla es más ancha.
 *   Desde 2560 de ancho (`aperturaN4`) la columna se corre menos que el centrado y el cristal crece.
 * - Apilado (parado y de hasta 1024 de ancho): la foto arriba (16:10, como antes de T42, sin crecer en alto) y los
 *   cristales debajo, en el centro del espacio que deja; el cristal activo queda al menos `HUECO_FOTO_CRISTAL` px
 *   bajo la foto y el más alto todavía cabe en la pantalla.
 */
import { aperturaN4, desplazamientoN4, N4_COMPOSICION_REM, n4Apilado, remN4 } from '@/lib/unidad';
import { N4_MEDIO, N4_TITULO, type RectPortada } from './portada';

/** Centro de la columna de los cristales, en rem (escritorio). */
export const COLUMNA_X_REM = 31.5;
/** Cuánto vale 1 en `X_CRISTAL`, en rem (escritorio). */
export const ESCALA_X_REM = 50;
/** Ancho base del cristal, en rem (escritorio). */
export const ANCHO_CRISTAL_REM = 44;
/** El título: ancho máximo y tamaño máximo de letra, en rem (escritorio). */
export const TITULO_ANCHO_REM = N4_TITULO.anchoRem;
export const TITULO_TAMANO_REM = N4_TITULO.tamanoRem;
/** Cuánto más ancha que el cristal puede llegar a ser su caja proyectada al girar (medido sobre las formas). */
const CRECE_AL_GIRAR = 1.16;
/** Lo que más se acerca la caja del cristal a la foto en el armado de computador (px). */
const SEPARACION_FOTO = 8;
/** En apilado: margen a los lados, 1 rem del N4 y borde de arriba de la foto, en px. */
export const MARGEN_APILADO = 16;
const REM_APILADO = 16;
const FOTO_ARRIBA = 64;
/** En apilado: la foto no pasa de esta fracción del alto de la ventana de ancho (la tablet no se llena de foto). */
const FOTO_ANCHO_MAX_ALTO = 0.64;
/** En apilado: lo mínimo que queda entre el borde de abajo de la foto y el de arriba del cristal activo (la regla pide ≥ 8). */
export const HUECO_FOTO_CRISTAL = 28;
/** En apilado: lo que sobra bajo el cristal más alto. */
const MARGEN_ABAJO = 8;
/**
 * Alto de la caja proyectada del cristal más alto de la historia, en anchos del cristal: 0,864 (la forma del paso 1) ×
 * 1,15 por el giro, medido en el paso 1 de la Guía (283 px de alto a 286 de ancho en 390 × 844).
 */
const ALTO_CRISTAL_REL = 1.0;
/** El cristal apilado no baja de este ancho (px). */
const ANCHO_CRISTAL_MIN = 120;

export interface Disposicion {
  /** true en el armado apilado (el nombre viene del N4 angosto de T32). */
  angosto: boolean;
  ancho: number;
  alto: number;
  /** 1 rem del N4, en px. */
  remPx: number;
  /** La foto (el rectángulo del DOM). */
  foto: RectPortada;
  /** Centro de la columna de los cristales (px). */
  columnaX: number;
  /** Altura del centro de la meseta (px desde arriba): donde se centra el título. */
  mesetaY: number;
  /** Ancho base del cristal (px). */
  anchoCristal: number;
  /** Cuántos px vale 1 en `X_CRISTAL`. */
  escalaX: number;
  /** Ancho base del cristal para el design system (px): el de antes de la apertura de los ultraanchos. */
  anchoCristalDS: number;
  /** Cuánto se corre a la derecha la composición para quedar centrada (px; 0 en apilado). */
  desp: number;
  /** Cuánto se corren la columna de los cristales y el título (px): `desp`, o menos desde 2560 de ancho. */
  columna: number;
  /** El ancho de la composición (px): el de la pantalla, o menos si sobra espacio a los lados. */
  anchoComp: number;
  /**
   * En apilado: dónde queda el borde de arriba del cristal activo en la meseta (px desde arriba); el mundo alinea
   * por él a todos los cristales, sean más o menos altos. Sin valor en el armado de computador.
   */
  cristalArriba: number | null;
}

/** La foto y el cristal del armado apilado para una ventana (px CSS). La foto es la de antes de T42: 16:10, arriba. */
export function armadoApilado(ancho: number, alto: number): { foto: RectPortada; anchoCristal: number; cristalArriba: number; mesetaY: number } {
  const anchoFoto = Math.max(1, Math.min(ancho - 2 * MARGEN_APILADO, FOTO_ANCHO_MAX_ALTO * alto));
  const altoFoto = anchoFoto / N4_MEDIO.proporcion;
  // El cristal más ancho cabe en la pantalla (con su descentrado)
  const cabe = (ancho - 2 * MARGEN_APILADO) / (CRECE_AL_GIRAR + (0.08 * ESCALA_X_REM) / ANCHO_CRISTAL_REM);
  const abajo = FOTO_ARRIBA + altoFoto;
  const libreAbajo = alto - HUECO_FOTO_CRISTAL - MARGEN_ABAJO;
  // El cristal más alto cabe bajo la foto; si no cabe con todo su ancho, se achica
  const anchoCristal = Math.max(ANCHO_CRISTAL_MIN, Math.min(cabe, (libreAbajo - abajo) / ALTO_CRISTAL_REL));
  const espacioArriba = abajo + MARGEN_APILADO;
  const mesetaY = espacioArriba + Math.max(1, alto - espacioArriba) / 2;
  return {
    foto: { x: (ancho - anchoFoto) / 2, y: FOTO_ARRIBA, width: anchoFoto, height: altoFoto },
    anchoCristal,
    // El cristal queda en el centro del espacio bajo la foto (el hueco de siempre), nunca a menos del mínimo de ella
    cristalArriba: Math.max(abajo + HUECO_FOTO_CRISTAL, mesetaY - (ALTO_CRISTAL_REL * anchoCristal) / 2),
    mesetaY,
  };
}

/** `foto` es el rectángulo real de la foto en la ventana (px CSS); en apilado la foto sale de `armadoApilado`. */
export function disposicion(ancho: number, alto: number, foto: RectPortada): Disposicion {
  if (n4Apilado(ancho, alto)) {
    const a = armadoApilado(ancho, alto);
    return {
      angosto: true,
      ancho,
      alto,
      remPx: REM_APILADO,
      foto: a.foto,
      columnaX: ancho / 2,
      mesetaY: a.mesetaY,
      anchoCristal: a.anchoCristal,
      anchoCristalDS: a.anchoCristal,
      escalaX: (a.anchoCristal * ESCALA_X_REM) / ANCHO_CRISTAL_REM,
      desp: 0,
      columna: 0,
      anchoComp: ancho,
      cristalArriba: a.cristalArriba,
    };
  }
  const rem = remN4(ancho, alto);
  const desp = desplazamientoN4(ancho, alto);
  const ap = aperturaN4(ancho, alto);
  const escalaX = ESCALA_X_REM * rem;
  const columnaX = COLUMNA_X_REM * rem + ap.columna;
  // El cristal activo no toca la foto: si la caja que ocupa al girar llega a ella (con el piso del rem, en 667 × 375),
  // se achica. En 1440 × 900 y todo lo que escala con el rem no cambia nada.
  const libre = foto.x - SEPARACION_FOTO - (columnaX + 0.08 * escalaX);
  const tope = Math.max(ANCHO_CRISTAL_MIN / 2, (2 * libre) / CRECE_AL_GIRAR);
  const anchoCristal = Math.min(ANCHO_CRISTAL_REM * rem * ap.cristal, tope);
  return {
    angosto: false,
    ancho,
    alto,
    remPx: rem,
    foto,
    columnaX,
    mesetaY: alto / 2,
    anchoCristal,
    anchoCristalDS: Math.min(ANCHO_CRISTAL_REM * rem, tope),
    escalaX,
    desp,
    columna: ap.columna,
    anchoComp: Math.min(ancho, N4_COMPOSICION_REM * rem),
    cristalArriba: null,
  };
}

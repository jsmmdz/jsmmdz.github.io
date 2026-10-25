/**
 * Dónde cae el medio del caso de estudio (N4) en escritorio, en el rem del N4 (`remN4`).
 *
 * Una sola fuente para dos lectores: `N4CasoDeEstudio.astro` la vuelca a variables CSS y maqueta con
 * ellas, y el vuelo del N3 (`lib/three/n3/controlador.ts`) calcula con las mismas cifras el
 * rectángulo adonde tiene que llegar la pieza antes de que exista la página del caso. Si se cambia
 * una cifra aquí, cambian las dos cosas a la vez (T31: x 63 rem, y 6 rem, 70 rem de ancho y 16:10).
 *
 * El rem del N3 es el de Landberg (`remLandberg`, `--rem-landberg`); el del N4 en computador es `remN4`: el mismo hasta
 * 2560 de ancho y sin el tope de ahí en adelante (T42, 2026-10-21). En CSS el N4 lo recibe como `--rem-n4`.
 */
import { aperturaN4, desplazamientoN4, fotoCentradaN4, n4Apilado, remLandberg, remN4 } from '@/lib/unidad';

/** Medidas del medio del N4 en el armado de computador (el apilado las calcula `armadoApilado`, en `geometria.ts`). */
export const N4_MEDIO = {
  /** Esquina izquierda del medio, en rem. */
  xRem: 63,
  /** Borde de arriba del medio, en rem. */
  yRem: 6,
  /** Ancho del medio, en rem. */
  anchoRem: 70,
  /** Proporción del medio (ancho / alto). */
  proporcion: 16 / 10,
} as const;

export interface RectPortada {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** El título del caso en el armado de computador (2026-10-24): x, tope de letra y ancho, en rem. */
export const N4_TITULO = {
  /** Su x de siempre y la que toma cuando no cabe antes de la foto. */
  xRem: 9,
  xAnchoRem: 3,
  /** El tope de la letra (× la `tituloEscala` del caso): 4,5 rem × 1,6 (autor, 2026-10-24). */
  tamanoRem: 7.2,
  /** El ancho del título de texto (en hasta dos renglones). */
  anchoRem: 44,
  /** El aire entre el título y la foto, y lo más que se corre la foto. */
  huecoRem: 8,
  corrimientoMaxRem: 11,
  /** Alto del logo en tamaños de letra (`height: 3em`). */
  altoLogoEm: 3,
} as const;

/**
 * Cómo va el título del caso y cuánto se corre la foto (rem del N4; 2026-10-24). El título de texto va en x 9 rem,
 * en hasta dos renglones de 44 rem y nunca corre la foto. El logo (de proporción ancho / alto conocida) crece hasta
 * su tope; si no cabe antes de la foto con 8 rem de aire, arranca en x 3 rem y la foto se corre lo que falte, hasta
 * 11 rem; si ni así cabe, se achica. No lee el DOM: la usan el N4 y el vuelo del N3, que no tiene la página del caso.
 */
export function tituloN4(proporcionLogo: number | null, escala = 1): { xRem: number; anchoMaxRem: number; tamanoMaxRem: number; corrimientoRem: number } {
  const t = N4_TITULO;
  const tamano = t.tamanoRem * escala;
  if (!proporcionLogo) return { xRem: t.xRem, anchoMaxRem: t.anchoRem, tamanoMaxRem: tamano, corrimientoRem: 0 };
  const ancho = t.altoLogoEm * tamano * proporcionLogo;
  const libre = N4_MEDIO.xRem - t.huecoRem - t.xRem;
  if (ancho <= libre) return { xRem: t.xRem, anchoMaxRem: libre, tamanoMaxRem: tamano, corrimientoRem: 0 };
  const libreAncho = N4_MEDIO.xRem - t.huecoRem - t.xAnchoRem;
  const corrimiento = Math.min(t.corrimientoMaxRem, Math.max(0, ancho - libreAncho));
  return { xRem: t.xAnchoRem, anchoMaxRem: libreAncho + corrimiento, tamanoMaxRem: tamano, corrimientoRem: corrimiento };
}

/** 1 rem del N3 (px CSS; el del N4 en computador es `remN4`, sin el tope de 2560) para una ventana (`innerWidth` e `innerHeight`, que cuentan la barra como el CSS). */
export function remDeVentana(anchoVentana: number, altoVentana: number): number {
  return remLandberg(anchoVentana, altoVentana);
}

/** Variables CSS con las que el N4 maqueta su medio (sin unidad: se multiplican por 1 rem). */
export function variablesCssPortada(): string {
  const m = N4_MEDIO;
  return [
    `--n4-medio-x: ${m.xRem}`,
    `--n4-medio-y: ${m.yRem}`,
    `--n4-medio-ancho: ${m.anchoRem}`,
    `--n4-proporcion: ${m.proporcion}`,
  ].join('; ');
}

/**
 * Rectángulo (px CSS de la ventana) del medio del N4 en el armado de computador, o null si el caso se arma apilado
 * (`n4Apilado`, T42): ahí no hay vuelo y el clic navega directo. Es lo que escribe el CSS con las variables que fija
 * el controlador: rem del N4 (`remN4`, sin el tope de 2560), x corrida lo del centrado (`desplazamientoN4`), ancho
 * mayor desde 2560 (`aperturaN4`), centrada en el alto (`fotoCentradaN4`) y corrida `corrimientoRem` si el título del
 * caso no cabe antes de ella (`tituloN4`). No lee el DOM: sirve antes de que la página del caso exista.
 */
export function rectPortadaN4(anchoVentana: number, altoVentana: number, corrimientoRem = 0): RectPortada | null {
  if (n4Apilado(anchoVentana, altoVentana)) return null;
  const m = N4_MEDIO;
  const rem = remN4(anchoVentana, altoVentana);
  const width = m.anchoRem * rem * aperturaN4(anchoVentana, altoVentana).foto;
  const height = width / m.proporcion;
  const y = fotoCentradaN4(anchoVentana, altoVentana) ? (altoVentana - height) / 2 : m.yRem * rem;
  return { x: (m.xRem + corrimientoRem) * rem + desplazamientoN4(anchoVentana, altoVentana), y, width, height };
}

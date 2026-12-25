/**
 * Dónde queda la tarjeta de un caso en el N3 cuando el mundo está centrado en ella: en la cinta (acostado) o en la
 * columna (vertical, `enColumna`, T40).
 *
 * El regreso del N4 (la pieza vuela de vuelta a su sitio) necesita ese rectángulo antes de que el mundo exista. Son las
 * mismas cifras que `.n3-tarjeta` en `N3PlanoInfinito.astro`: en la cinta `height: min(43.5svh, 55 rem)`, centrada en la
 * ventana; en la columna `width: min(100vw, 640px) − 4 rem` (rem de la columna) con su proporción, centrada en la
 * ventana (D6 de T40: al volver, el caso queda al centro). Si cambian allí, cambian aquí.
 */
import { remDeVentana, type RectPortada } from '@/lib/n4/portada';
import { COLUMNA_ANCHO_MAX, enColumna, remColumna } from '@/lib/unidad';

/** Alto de la tarjeta en la cinta: 43,5 % del alto de la ventana (K1), con tope de 55 rem. */
const ALTO_TARJETA_VH = 0.435;
const ALTO_TARJETA_REM = 55;
/** En la columna, la tarjeta mide el ancho de la columna menos 4 rem (K1 de T40). */
const MARGEN_COLUMNA_REM = 4;

/** Esquina de la tarjeta: 2 rem en la cinta y 1,5 rem de la columna en la columna (K1 de T40). */
export const ESQUINA_CINTA_REM = 2;
export const ESQUINA_COLUMNA_REM = 1.5;

/** Rectángulo (px CSS de la ventana) de una tarjeta de proporción `aspecto` centrada en la cinta o en la columna. */
export function rectTarjetaCentrada(anchoVentana: number, altoVentana: number, aspecto: number): RectPortada {
  if (enColumna(anchoVentana, altoVentana)) {
    const width = Math.min(anchoVentana, COLUMNA_ANCHO_MAX) - MARGEN_COLUMNA_REM * remColumna(anchoVentana);
    const height = width / aspecto;
    return { x: (anchoVentana - width) / 2, y: (altoVentana - height) / 2, width, height };
  }
  const rem = remDeVentana(anchoVentana, altoVentana);
  const height = Math.min(ALTO_TARJETA_VH * altoVentana, ALTO_TARJETA_REM * rem);
  const width = height * aspecto;
  return { x: (anchoVentana - width) / 2, y: (altoVentana - height) / 2, width, height };
}

/**
 * La esquina (px) de la tarjeta donde aterriza el regreso: en la columna, 1,5 rem de la columna; en la cinta, 2 rem del
 * rem que da quien llama (el N4 pasa el suyo, como hasta ahora).
 */
export function esquinaTarjetaCentrada(anchoVentana: number, altoVentana: number, remCinta: number): number {
  return enColumna(anchoVentana, altoVentana) ? ESQUINA_COLUMNA_REM * remColumna(anchoVentana) : ESQUINA_CINTA_REM * remCinta;
}

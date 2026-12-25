import type { DisciplineSlug } from '@/lib/navigation/types';
import { conMedia } from '@/lib/rutas';
import { modoN2 } from '@/lib/unidad';

export const ORDERED_SLUGS: readonly DisciplineSlug[] = [
  'web',
  'motion',
  '3d',
  'videojuegos',
  'editorial'
] as const;

/**
 * Los ocho clips del outfit: los cuatro pasos hacia adelante y luego hacia atrás. El preloader los
 * descarga en segundo plano para que el clip arranque de una al cambiar de disciplina (autor, 2026-10-03).
 * Se calcula al cargar la página en el navegador: con la pantalla parada (N2 `vertical`, T41) son los
 * recortes 3:4 (`-vertical.mp4`), que son los que el N2 va a pedir; si después se gira, el otro juego
 * se descarga al usarlo.
 */
const SUFIJO_CLIPS =
  typeof window !== 'undefined' && modoN2(window.innerWidth, window.innerHeight) === 'vertical' ? '-vertical' : '';
export const CLIPS_OUTFIT: readonly string[] = ['adelante', 'atras'].flatMap((sentido) =>
  ['t1-azul-ambar', 't2-ambar-verde', 't3-verde-rojo', 't4-rojo-editorial'].map((paso) =>
    conMedia(`transiciones/${paso}-${sentido}${SUFIJO_CLIPS}.mp4`)
  )
);

/**
 * Retorna el clip y posición correspondiente al estado de reposo de cada área.
 * - web: t1-adelante en su primer cuadro (0.0s).
 * - motion a editorial: el clip que entra en su último cuadro (al final).
 */
export function obtenerClipReposo(slug: DisciplineSlug, vertical: boolean = false): { src: string; seekEnd: boolean } {
  const sufijo = vertical ? '-vertical' : '';
  switch (slug) {
    case 'web':
      return { src: conMedia(`transiciones/t1-azul-ambar-adelante${sufijo}.mp4`), seekEnd: false };
    case 'motion':
      return { src: conMedia(`transiciones/t1-azul-ambar-adelante${sufijo}.mp4`), seekEnd: true };
    case '3d':
      return { src: conMedia(`transiciones/t2-ambar-verde-adelante${sufijo}.mp4`), seekEnd: true };
    case 'videojuegos':
      return { src: conMedia(`transiciones/t3-verde-rojo-adelante${sufijo}.mp4`), seekEnd: true };
    case 'editorial':
      return { src: conMedia(`transiciones/t4-rojo-editorial-adelante${sufijo}.mp4`), seekEnd: true };
    default:
      return { src: conMedia(`transiciones/t1-azul-ambar-adelante${sufijo}.mp4`), seekEnd: false };
  }
}

/** Geometría fija del N2: radio del cilindro y distancia de la cámara (unidades de la escena). */
export const N2_CILINDRO_RADIO = 1.3;
export const N2_CAMARA_DISTANCIA = 4.4;

/**
 * El titular de «PORTAFOLIO» en vertical (T41): la letra mide `N2_TITULAR_LETRA_VW` vw y se sube `N2_TITULAR_SUBIDA_EM` em
 * para que la parte de arriba de las mayúsculas quede en `N2_TITULAR_ARRIBA` (unidad.ts). FilmLayout las pasa al CSS
 * (`--n2-titular-letra`, `--n2-titular-subida`).
 */
export const N2_TITULAR_LETRA_VW = 12.65;
export const N2_TITULAR_SUBIDA_EM = 0.055;

/**
 * En vertical, el alto de la mayúscula de «PORTAFOLIO» sobre el ancho de la pantalla. Sale de `N2_TITULAR_LETRA_VW`
 * (12,65 vw = 0,1265 del ancho) por el alto de la mayúscula sobre el em de la fuente: 0,091 / 0,1265 ≈ 0,72. Es la cifra con
 * que se calibró la monta; con `actualBoundingBoxAscent` la mayúscula mide ≈ 0,0975 del ancho (38 px a 390), por eso la monta
 * medida sale 0,11–0,13 y no 0,08 (dentro de la tolerancia de las pruebas). Si cambia la letra del titular, cambia esta cifra.
 */
export const N2_MAYUSCULA_SOBRE_ANCHO = 0.091;

/**
 * Difuminado de los lados de la caja 3:4 del video en vertical (autor, 2026-12-03, `E3`): en el reposo de «3D» la pierna
 * se corta con una línea recta (los píxeles que faltan no existen) y a 768 se adivina el borde de la caja. Cuatro cortes de
 * una máscara horizontal, en fracción del ancho de la caja: transparente hasta `transparenteHasta`, opaca de `opacoDesde` a
 * `opacoHasta`, transparente desde `transparenteDesde`. Solo en vertical; vale para el póster y el video.
 * (Va aquí y no en `N2_VIDEO_VERTICAL` de unidad.ts porque ese archivo es del contrato y T41 no lo edita.)
 */
export const N2_VIDEO_VERTICAL_DIFUMINADO = {
  transparenteHasta: 0.04,
  opacoDesde: 0.16,
  opacoHasta: 0.84,
  transparenteDesde: 0.96,
} as const;

/**
 * El color de la página copia el del video durante el cambio de disciplina (T41 · E1, decisión del autor, 2026-12-04): en
 * vertical y acostado, mientras corre el clip, el fondo de la capa del video toma el color de una zona del cuadro que es solo
 * fondo. `zona` va en fracción del cuadro del video (arriba a la izquierda, lejos del personaje y dentro de la parte opaca de
 * la máscara de `N2_VIDEO_VERTICAL_DIFUMINADO`); `ladoPx` es el lado del canvas donde se dibuja esa zona (se promedian sus
 * píxeles); `maxPorSegundo` es el tope de lecturas por segundo (los clips son de 30 cuadros). `respaldoMargenMs` es el margen que
 * se suma a la duración del clip antes de soltar la copia si no llegó `ended` (play rechazado, clip trabado); `respaldoSinDuracionMs`
 * es el tope mientras el video todavía no informa su duración.
 */
export const N2_COPIA_COLOR = {
  zona: { x: 0.18, y: 0, ancho: 0.1, alto: 0.05 },
  ladoPx: 4,
  maxPorSegundo: 60,
  respaldoMargenMs: 1500,
  respaldoSinDuracionMs: 6000,
} as const;

/** Cuánto vive la bandera que se come el clic sintético de un toque (ms): ese clic llega a los pocos milisegundos de soltar. */
export const N2_CLIC_SINTETICO_MS = 500;

/** Póster 3:4 de cada disciplina para el modo vertical del N2. */
export function obtenerPosterVertical(slug: DisciplineSlug): string {
  return conMedia(`personaje/${slug}-poster-vertical.jpg`);
}

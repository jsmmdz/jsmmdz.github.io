/**
 * La unidad del responsive y las reglas de toque y letra (T39).
 *
 * Decisiones del autor del 2026-10-08 y del 2026-10-09 (`docs/1-PRODUCTO.md` § 7, «Responsive · T39–T43» y
 * «la base común · T39»; `docs/2-TECNICO.md` § Frontend, «Responsive»). Es la única fuente de estas cifras: la
 * leen el CSS (por el layout), el JS y las pruebas. La escribe el orquestador y los agentes no la editan
 * (`fabrica/proyecto/compuertas.json`, rutas protegidas): cambiar una cifra es cambiar una decisión del autor.
 */

/** Tamaño de referencia: a 1440 × 900 la unidad vale 1 y todo se ve como se calibró. */
export const UNIDAD_REF = { ancho: 1440, alto: 900 } as const;

/** Ancho desde el que la unidad deja de crecer: más allá, las escenas 3D muestran más mundo. */
export const UNIDAD_TOPE_ANCHO = 2560;

/**
 * La unidad: el lado que más aprieta, con tope en 2560 de ancho.
 * `u = min(ancho / 1440, alto / 900, 2560 / 1440)`. Ancho y alto en px CSS de la ventana (`innerWidth`, `innerHeight`).
 */
export function unidad(ancho: number, alto: number): number {
  return Math.min(ancho / UNIDAD_REF.ancho, alto / UNIDAD_REF.alto, UNIDAD_TOPE_ANCHO / UNIDAD_REF.ancho);
}

/** Bajo este ancho de pantalla la página se arma a 360 (`<meta name="viewport" content="width=360">`). */
export const PISO_PX = 360;

/** Área de toque mínima con dedo (`any-pointer: coarse`) y con ratón, en px CSS. */
export const TOQUE_TACTIL_PX = 44;
export const TOQUE_RATON_PX = 24;

/** Letra mínima de todo texto del DOM, y la de los campos del formulario (con 14 iOS hace zoom). */
export const LETRA_MIN_PX = 12;
export const LETRA_CAMPO_PX = 16;

/** El rem de Landberg en N3 y N4 a 1440 × 900 (0,6667 vw) y su piso, que se conserva en angosto. */
export const REM_LANDBERG_REF_PX = 9.6;
export const REM_LANDBERG_MIN_PX = 5;

/** 1 rem del N3 y del N4 (desde 1024 de ancho) para una ventana: el de 1440 × 900 escalado por la unidad. */
export function remLandberg(ancho: number, alto: number): number {
  return Math.max(REM_LANDBERG_MIN_PX, REM_LANDBERG_REF_PX * unidad(ancho, alto));
}

/**
 * La columna del N3 (T40; `docs/1-PRODUCTO.md` § 7, 2026-10-08 y 2026-10-15): en toda pantalla más alta que ancha
 * de hasta 1024 de ancho el mundo es una columna vertical, calcada de Landberg en celular. Acostado sigue la cinta.
 */
export const COLUMNA_HASTA_ANCHO = 1024;

export function enColumna(ancho: number, alto: number): boolean {
  return alto > ancho && ancho <= COLUMNA_HASTA_ANCHO;
}

/** Ancho máximo de la columna con sus márgenes: en tablet queda centrada, como un celular grande (autor, 2026-10-15). */
export const COLUMNA_ANCHO_MAX = 640;

/**
 * 1 rem de la columna: el de Landberg en celular (ancho / 39: 10 px a 390), medido con el ancho de la columna. Bajo
 * 360 la página se arma a 360, así que no baja de 9,23 px. Mide todo lo de la columna: márgenes, ranura, esquinas,
 * títulos y HUD (que no baja de la letra mínima).
 */
export function remColumna(ancho: number): number {
  return Math.min(ancho, COLUMNA_ANCHO_MAX) / 39;
}

/**
 * El modo del home (T43; `docs/1-PRODUCTO.md` § 7, 2026-10-18). Cada modo arma el N1 distinto; acostado, el
 * celular es un «computador» (la composición de escritorio, con el personaje de alto completo).
 * - `celular`: parado y de menos de 600 de ancho. Columnas arriba, el personaje debajo, el botón «Contacto» solo con
 *   la cara y las redes a las dos orillas.
 * - `tablet`: parado, de 600 a 768. Columnas arriba y el personaje debajo, como un celular grande.
 * - `tablet-grande`: parado, de 769 a 1024. La composición de escritorio con la letra más grande.
 * - `ultraancho`: de 1920 en adelante y más ancho que 2:1. La composición de escritorio en un marco de 16:9 centrado.
 * - `computador`: el resto, también el celular y la tablet acostados.
 */
export type ModoHome = 'celular' | 'tablet' | 'tablet-grande' | 'computador' | 'ultraancho';

export const HOME_CELULAR_HASTA = 599;
export const HOME_TABLET_HASTA = 768;
export const HOME_TABLET_GRANDE_HASTA = 1024;
export const HOME_ULTRAANCHO_DESDE = 1920;
/** La proporción desde la que una pantalla es ultraancha, y la del marco donde se centra el home. */
export const HOME_ULTRAANCHO_PROPORCION = 2;
export const HOME_MARCO_PROPORCION = 16 / 9;

export function modoHome(ancho: number, alto: number): ModoHome {
  if (alto > ancho) {
    if (ancho <= HOME_CELULAR_HASTA) return 'celular';
    if (ancho <= HOME_TABLET_HASTA) return 'tablet';
    if (ancho <= HOME_TABLET_GRANDE_HASTA) return 'tablet-grande';
  }
  if (ancho >= HOME_ULTRAANCHO_DESDE && ancho > HOME_ULTRAANCHO_PROPORCION * alto) return 'ultraancho';
  return 'computador';
}

/** Ancho del home: la ventana, o en ultraancho el marco de 16:9 para su alto. */
export function anchoHome(ancho: number, alto: number): number {
  return modoHome(ancho, alto) === 'ultraancho' ? Math.round(alto * HOME_MARCO_PROPORCION) : ancho;
}

/** Cuánto crece la letra chica del home en la tablet grande parada (autor: «un poco más grande» que 1,35). */
export const HOME_LETRA_TABLET_GRANDE = 1.55;
/** Cuánto crecen los títulos de las columnas dentro del marco ultraancho (autor: «un poco más grandes»). */
export const HOME_TITULOS_ULTRAANCHO = 1.2;

/**
 * El N4 en todas las pantallas (T42; `docs/1-PRODUCTO.md` § 7, 2026-10-18/19). Se apila (la foto arriba y los
 * cristales debajo) en las mismas pantallas en que el N3 va en columna: `enColumna`. En el resto se arma como el
 * computador, también el celular acostado.
 */
export function n4Apilado(ancho: number, alto: number): boolean {
  return enColumna(ancho, alto);
}

/** El ancho de la composición del N4 a 1440 × 900, en rem de Landberg (1440 / 9,6). */
export const N4_COMPOSICION_REM = 150;

/**
 * 1 rem del N4 en el armado de computador (2026-10-21): el de Landberg **sin el tope de 2560** de la unidad, para que
 * en 4K la composición llene el alto. Hasta 2560 de ancho es igual a `remLandberg`; los demás niveles conservan el tope.
 */
export function remN4(ancho: number, alto: number): number {
  return Math.max(REM_LANDBERG_MIN_PX, REM_LANDBERG_REF_PX * Math.min(ancho / UNIDAD_REF.ancho, alto / UNIDAD_REF.alto));
}

/**
 * Cuánto se corre a la derecha la composición del N4 en el armado de computador para quedar centrada: lo que sobra
 * a los lados cuando la pantalla es más ancha que la composición (150 rem del N4). 0 si no sobra.
 */
export function desplazamientoN4(ancho: number, alto: number): number {
  if (n4Apilado(ancho, alto)) return 0;
  return Math.max(0, (ancho - N4_COMPOSICION_REM * remN4(ancho, alto)) / 2);
}

/** Desde este ancho el N4 se abre a los lados (2026-10-21: todos los ultraanchos, el 4K y el 2560 × 1440). */
export const N4_ABIERTO_DESDE = 2560;
/** Entre estos dos anchos la apertura pasa de la del 4K a la del caso extremo (5120 × 1440). */
export const N4_ABIERTO_GRADUAL = [3840, 5120] as const;

/**
 * El armado de computador del N4 abierto a los lados (2026-10-21, maquetas `d5` y `d6` de T42), en px y factores:
 * - `columna`: cuánto se corren a la derecha la columna de los cristales (centro en `31,5 rem + columna`) y el título
 *   (`9 rem + columna`). Bajo 2560 de ancho es `desplazamientoN4`; desde 2560, solo el 30 % de él.
 * - `foto`: el factor del ancho de la foto (70 rem × foto; x sigue en `63 rem + desplazamientoN4`): 1 bajo 2560;
 *   1,2 de 2560 a 3840 y sube parejo hasta 1,6 en 5120 o más.
 * - `cristal`: el factor del ancho máximo del cristal (44 rem × cristal): 1 bajo 2560; 1,3 de 2560 a 3840 y baja
 *   parejo hasta 1,1 en 5120 o más.
 * En apilado: `{ columna: 0, foto: 1, cristal: 1 }`.
 */
export function aperturaN4(ancho: number, alto: number): { columna: number; foto: number; cristal: number } {
  if (n4Apilado(ancho, alto)) return { columna: 0, foto: 1, cristal: 1 };
  const d = desplazamientoN4(ancho, alto);
  if (ancho < N4_ABIERTO_DESDE) return { columna: d, foto: 1, cristal: 1 };
  const [de, a] = N4_ABIERTO_GRADUAL;
  const t = Math.min(1, Math.max(0, (ancho - de) / (a - de)));
  return { columna: 0.3 * d, foto: 1.2 + 0.4 * t, cristal: 1.3 - 0.2 * t };
}

/**
 * La foto del N4 centrada en el alto de la pantalla: en todo el armado de computador (2026-10-24, maqueta `d7`; antes,
 * solo en las más altas que 16:10 y desde 2560). En el apilado va arriba.
 */
export function fotoCentradaN4(ancho: number, alto: number): boolean {
  return !n4Apilado(ancho, alto);
}

/**
 * El N2 en todas las pantallas (T41; `docs/1-PRODUCTO.md` § 7, «el N2 en todas las pantallas · T41», y la ficha
 * `fabrica/proyecto/referentes/T41.json`). El modo arma el N2 distinto en cada pantalla:
 * - `vertical`: toda pantalla parada (alto > ancho). El cilindro y el titular calcados de Aikawa en celular, el video
 *   recortado a 3:4 abajo, sobre la barra, y la barra en una fila.
 * - `acostado`: acostada y de menos de 1180 de ancho (667 × 375, 844 × 390, 1024 × 768). La composición del
 *   computador con el video entero pegado a la orilla izquierda del cilindro.
 * - `ultraancho`: más ancha que 3:1 (5120 × 1440). La composición de 3440 × 1440, centrada.
 * - `computador`: el resto. Queda como hoy (de 1180 de ancho para arriba).
 */
export type ModoN2 = 'vertical' | 'acostado' | 'computador' | 'ultraancho';

export const N2_ACOSTADO_HASTA = 1179;
export const N2_ULTRAANCHO_PROPORCION = 3;

export function modoN2(ancho: number, alto: number): ModoN2 {
  if (alto > ancho) return 'vertical';
  if (ancho > N2_ULTRAANCHO_PROPORCION * alto) return 'ultraancho';
  if (ancho <= N2_ACOSTADO_HASTA) return 'acostado';
  return 'computador';
}

/** En vertical, el ancho de la silueta del cilindro (`data-cilindro`) sobre el de la pantalla (cilindro 4, autor). */
export const N2_CILINDRO_VERTICAL = 0.88;

/**
 * En vertical, la parte de arriba de las mayúsculas de «PORTAFOLIO», en fracción del alto (Aikawa: A2 de la ficha),
 * y cuánto le monta el borde de arriba de la silueta del cilindro, en fracción del alto de la mayúscula (D4).
 */
export const N2_TITULAR_ARRIBA = { celular: 0.347, tablet: 0.302 } as const;
export const N2_CILINDRO_MONTA = { celular: 0.08, tablet: 0.3 } as const;
/** En vertical, «PORTAFOLIO» ocupa este ancho de la pantalla (Aikawa: el titular llena el ancho). */
export const N2_TITULAR_ANCHO_VERTICAL = 0.97;

/** Desde este ancho, una pantalla parada es tablet: la barra y la letra chica del HUD × 1,55 (`d4`, autor). */
export const N2_TABLET_DESDE = 769;
export const N2_FACTOR_TABLET = 1.55;
/** El factor de la barra y del HUD del N2 vertical: 1 en el celular, 1,55 en la tablet. */
export function factorN2Vertical(ancho: number): number {
  return ancho >= N2_TABLET_DESDE ? N2_FACTOR_TABLET : 1;
}

/**
 * La barra en una fila (`d3`, opción B), en px CSS antes del factor: alto de la miniatura, flecha, letra del nombre y
 * de «Entrar», rellenos, separación y distancia al borde de abajo. Las áreas de toque de 44 px de T39 rigen igual.
 */
export const N2_BARRA_FILA = { miniatura: 34, flecha: 32, letra: 12, rellenoV: 6, rellenoIzq: 6, rellenoDer: 16, separacion: 10, abajo: 28 } as const;

/**
 * En vertical, el video recortado a 3:4: su alto en fracción del alto de la pantalla y cuánto queda su borde de abajo
 * por encima del borde de abajo de la barra (px CSS antes del factor). Centrado en el ancho (versión C, autor).
 */
export const N2_VIDEO_VERTICAL = { alto: 0.52, sobreBarra: 64, proporcion: 3 / 4 } as const;

/** Acostado de menos de 1180: el video 16:9 entero (encajado), corrido a la derecha este tanto del ancho (personaje 2). */
export const N2_VIDEO_ACOSTADO_CORRIDO = 0.07;

/** En ultraancho, el video toma el ancho de 3440 × 1440 para su alto y queda centrado (opción A, autor). */
export const N2_VIDEO_ULTRAANCHO_PROPORCION = 3440 / 1440;

/**
 * El giro con el dedo, calcado de Aikawa (K4–K6 de la ficha; autor, 2026-11-01). La cara de frente se mueve
 * `factor` veces lo que se mueve el dedo en x: Δángulo (rad) = factor · Δx / (ancho de la silueta / 2). El ángulo
 * mostrado sigue al del dedo con `1 − e^(−seguimiento·dt)` (dt en s). Al soltar, tras `esperaMs`, va a la cara más
 * cercana en `snapMs` con power2.out; sin inercia ni salto por velocidad. Bajo `umbralPx` en x es un toque.
 */
export const N2_DEDO = { factor: 1.28, seguimiento: 6, esperaMs: 160, snapMs: 500, umbralPx: 12 } as const;

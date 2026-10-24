// Textos y datos de la sección «Sobre mí y contacto», calcada de Tonami & Ayano (T45; docs/1-PRODUCTO.md § 7,
// decisiones del autor del 2026-10-14). Los textos son del autor, de la entrevista del 2026-10-22/23 (§ 7): la
// historia va por **ciclos**, nunca «semestres», y no dice que es estudiante. El ciclo 2025-1 queda pendiente: hasta
// tenerlo, la historia empieza en 2025-2. Las imágenes de la historia están en `src/assets/sobre-mi/historia/`,
// cuadradas (la película las dibuja en un lienzo cuadrado) y sin recortar la obra; la del personaje es la del home.

import { execFileSync } from 'node:child_process';
import { conMedia } from '@/lib/rutas';
import { bloquear } from '@/lib/sobre-mi/bloqueo';
import { SOBRE_MI_BLOQUEADA } from '@/lib/sobre-mi/visible';
import { home } from '@/data/home';
import puntoDeQuiebre from '@/assets/sobre-mi/historia/2025-2-punto-de-quiebre.webp';
import grandBudapest from '@/assets/sobre-mi/historia/2025-2-grand-budapest.webp';
import nuevaYork from '@/assets/sobre-mi/historia/2025-2-nueva-york.webp';
import bauhaus from '@/assets/sobre-mi/historia/2025-2-bauhaus.webp';
import elenitaPortada from '@/assets/sobre-mi/historia/2026-1-elenita-portada.webp';
import elenitaEspecial from '@/assets/sobre-mi/historia/2026-1-elenita-especial.webp';
import composicion3d from '@/assets/sobre-mi/historia/2026-1-composicion-3d.webp';
import pendulo from '@/assets/sobre-mi/historia/2026-1-pendulo.webp';
import malcriadoTrono from '@/assets/sobre-mi/historia/2026-2-malcriado-trono.webp';
import malcriadoAvatar from '@/assets/sobre-mi/historia/2026-2-malcriado-avatar.webp';
import bernarte from '@/assets/sobre-mi/historia/2026-2-bernarte.webp';
import guia from '@/assets/sobre-mi/historia/2026-2-guia.webp';

/**
 * Los commits del portafolio, para el «¿Sabías que?» de 2026-2 (autor: «que se actualice» al publicar). En GitHub
 * Pages el repo es otro, así que `tools/publicar.mjs` deja la cifra en `PUBLIC_COMMITS_PORTAFOLIO`; en local se
 * cuenta aquí. Sin ninguna de las dos, la frase va sin la cifra.
 */
function commitsPortafolio(): number | null {
  const env = Number(import.meta.env.PUBLIC_COMMITS_PORTAFOLIO);
  if (Number.isFinite(env) && env > 0) return env;
  try {
    return Number(execFileSync('git', ['rev-list', '--count', 'HEAD'], { encoding: 'utf8' }).trim()) || null;
  } catch {
    return null;
  }
}
const COMMITS = commitsPortafolio();

export interface ImagenHistoria {
  src: string;
  /** Dimensiones reales: el shader de película las usa para recortar (cover) y el <img> reserva su alto. */
  ancho: number;
  alto: number;
  alt: string;
  /** El pie de foto, en la placa junto al círculo. */
  pie: string;
}

export interface Capitulo {
  /** El ciclo, como lo nombran los botones: «2025-2». */
  id: string;
  /** El ciclo grande, con un dígito por columna: «2025.2». */
  digitos: string;
  /** El rótulo con la banda: «(2025-1) Los primeros pasos». */
  rotulo: string;
  texto: string;
  /** El segundo texto, abajo a la derecha (en Tonami, el inglés). */
  extra: string;
  /** El dato de «¿Sabías que?». */
  sabias: string;
  /** De 1 a 4 imágenes de proyectos de ese ciclo. */
  imagenes: readonly ImagenHistoria[];
}

const imagen = (m: ImageMetadata, alt: string, pie: string): ImagenHistoria => ({ src: m.src, ancho: m.width, alto: m.height, alt, pie });

const CORREO = 'juniiormejia04@gmail.com';

const datos = {
  /** El rótulo vertical de cada riel, por bloque (K7, en español). */
  rieles: {
    portada: { izquierdo: 'Bienvenida', derecho: 'Portafolio de creación digital' },
    'sobre-mi': { izquierdo: 'Perfil', derecho: 'Quién soy' },
    historia: { izquierdo: 'Historia', derecho: 'De 2025 a hoy' },
    contacto: { izquierdo: 'Contacto', derecho: 'Escríbeme' },
  },
  interruptor: { nombre: 'Modo noche', dia: 'Día', noche: 'Noche' },

  portada: {
    /** La palabra gigante, de lado a lado (en Tonami, «WEDDING»). */
    palabra: 'CREADOR',
    nombre: ['junior', 'mejía'],
    imagen: {
      src: conMedia('home/personaje/personaje-home-poster.webp'),
      alt: 'El personaje del portafolio, de pie, con un puffer negro con panel azul y la correa ámbar.',
      ancho: home.personaje.ancho,
      alto: home.personaje.alto,
    },
    anios: ['2025', '2026'],
    /** La fecha y el lugar, dispersos en escalera (K5). `yCel` es la altura a 390: «en» y «bogotá» van bajo la píldora
     *  de 2025, que a esa altura cae encima. */
    dispersos: [
      { lineas: ['20', '26'], x: 2.8, y: 34, yCel: 34 },
      { lineas: ['(creación)'], x: 7, y: 43, yCel: 43 },
      { lineas: ['en'], x: 15, y: 61.5, yCel: 66 },
      { lineas: ['bogotá'], x: 19, y: 66.5, yCel: 70 },
    ],
    /** La invitación, en placa. */
    invitacion: 'Aquí está lo que he aprendido creando, ciclo a ciclo.',
    codigo: { rotulo: 'JSMMDZ-2026' },
    baja: 'Baja',
    interaccion: 'Sigue bajando para conocerme',
  },

  sobre: {
    titulo: 'Sobre mí',
    rotulo: '(Quién soy)',
    rol: 'Creador digital',
    nombre: 'Junior',
    apellido: 'Mejía',
    foto: {
      src: conMedia('home/personaje/personaje-home-poster.webp'),
      alt: 'El personaje del portafolio, de cuerpo entero, sobre un fondo ciruela.',
      ancho: home.personaje.ancho,
      alto: home.personaje.alto,
    },
    perfil: {
      rotulo: 'Perfil',
      lineas: [
        'Creador digital en Bogotá.',
        'Diseño, ilustro, animo y construyo webs.',
        'Mezclo foto, ilustración, 3D e IA, con la calle y la música de fondo.',
      ],
    },
    personalidad: {
      rotulo: 'Personalidad',
      puntos: ['Aprendo haciendo, no leyendo el manual.', 'Si sale una herramienta nueva, ya la estoy probando.'],
    },
  },

  puente: {
    /** Las siete palabras que se dispersan; «mi historia» es el título (K12). */
    palabras: ['lo que sigue', 'es', 'mi historia', 'desde', '2025', 'hasta', 'hoy'],
    titulo: 3,
  },

  historia: {
    titulo: 'Mi historia',
    rotulo: '(Ciclo a ciclo)',
    anioEtiqueta: 'Ciclo',
    sabiasRotulo: '¿Sabías que?',
    botones: { anterior: 'Anterior', siguiente: 'Siguiente', saltar: 'Saltar' },
    aniosTitulo: 'Ciclos',
    /** El interludio del cierre (K18). Cuenta los ciclos publicados: «Tres» mientras falta 2025-1. */
    interludio: 'Tres ciclos, y ahora, escríbeme',
    capitulos: [
      {
        id: '2025-2',
        digitos: '2025.2',
        rotulo: '(2025-2) Las herramientas',
        texto: 'Este fue el ciclo de aprender a usar Illustrator y Photoshop, un póster a la vez.',
        extra: 'Cada póster partió de un referente distinto.',
        sabias: '49 archivos en un ciclo: 38 de Illustrator y 11 de Photoshop.',
        imagenes: [
          imagen(puntoDeQuiebre, 'Póster de cine: retratos partidos en fragmentos de colores sobre gris oscuro, con el título en blanco abajo.', 'Punto de quiebre · key visual'),
          imagen(grandBudapest, 'Tres pósteres del Grand Budapest Hotel: el mismo edificio ilustrado en rosa, aguamarina y amarillo.', 'Grand Budapest Hotel · 3 pósteres'),
          imagen(nuevaYork, 'Póster negro con frases sobre Nueva York en letras blancas inclinadas, como edificios en perspectiva.', 'Nueva York · póster tipográfico'),
          imagen(bauhaus, 'Póster lila con un disco de vinilo morado y formas geométricas en diagonal.', 'Ritmo en el espacio · póster Bauhaus'),
        ],
      },
      {
        id: '2026-1',
        digitos: '2026.1',
        rotulo: '(2026-1) Mi primer trabajo real',
        texto: 'Ilustré Elenita y sus manchitas, un libro de María Paula Torres sobre el vitíligo. Fue mi primer trabajo para alguien más.',
        extra: 'El mismo ciclo abrí Blender por primera vez.',
        sabias: 'Guardé 60 archivos de Blender en un ciclo.',
        imagenes: [
          imagen(elenitaPortada, 'Un mockup del libro en tapa dura sobre una mesa clara; en la portada, Elenita y Pecas en el pasto bajo un sol sonriente.', 'Elenita y sus manchitas · portada'),
          imagen(elenitaEspecial, 'Elenita mira los escarabajos al atardecer; la palabra «ESPECIAL» va grande y escrita a mano.', 'Elenita y sus manchitas · ilustración'),
          imagen(composicion3d, 'Una banca, bloques con textura y una caja amarilla sobre un piso claro, en 3D.', 'Composición · primer 3D'),
          imagen(pendulo, 'Un péndulo de Newton en 3D sobre fondo gris, con la primera bola en el aire.', 'Péndulo de Newton · animación 3D'),
        ],
      },
      {
        id: '2026-2',
        digitos: '2026.2',
        rotulo: '(2026-2) Todo junto',
        texto: 'Junté todo lo aprendido: 3D, color y composición, ahora en proyectos para artistas y marcas.',
        extra: 'Publiqué mi primera web y aprendí a dirigir la IA en imagen, video y código.',
        sabias: COMMITS
          ? `Mi primera web publicada tomó 42 commits. Este portafolio ya lleva ${COMMITS}.`
          : 'Mi primera web publicada tomó 42 commits.',
        imagenes: [
          imagen(malcriadoTrono, 'El artista sentado en un sillón de cuero rojo, en un club con luces de neón, ajustándose las gafas.', 'MALCRIADO · visual para shows'),
          imagen(malcriadoAvatar, 'La cabeza 3D del artista, estilo juguete, con banda en la frente, gafas y expansores, flotando sobre un fondo claro.', 'MALCRIADO · avatar 3D'),
          imagen(bernarte, 'Un modelo de frente con la bufanda crema al cuello, bajo luces frías en un lugar de concreto.', 'Bernarte · campaña'),
          imagen(guia, 'El sitio publicado en una MacBook, abierto en el Umbral con el título «Creador Digital».', 'Guía del Creador Digital · sitio web'),
        ],
      },
    ] satisfies readonly Capitulo[],
  },

  contacto: {
    titulo: 'Escríbeme',
    subtitulo: 'Cuéntame qué tienes en mente',
    tarjeta: {
      texto: [
        'Si hay algo que quieras construir, animar o diseñar, escríbeme.',
        'Te respondo en uno o dos días.',
      ],
      correoRotulo: 'Correo',
      redesRotulo: 'Redes',
    },
    /** El correo se ve como texto que se copia: nunca como enlace `mailto:` (decisión del autor, T35). */
    correo: CORREO,
    redes: [
      { texto: home.linkedin.texto, href: home.linkedin.href },
      { texto: home.instagram.texto, href: home.instagram.href },
    ],
    formulario: {
      etiquetas: { nombre: '1. Nombre*', empresa: '2. Empresa', correo: '3. Correo*', mensaje: '4. Mensaje*' },
      opcional: '(opcional)',
      autorizacion: 'Autorizo el uso de mis datos personales para que me respondas, según la Ley 1581 de 2012.',
      boton: 'Enviar',
      /** El resumen de errores que lee el lector de pantalla (K23): «4 campos por corregir. Te llevé a Nombre.» */
      resumen: { uno: 'campo por corregir', varios: 'campos por corregir', llevar: 'Te llevé a' },
      campos: { name: 'Nombre', email: 'Correo', message: 'Mensaje', autorizacion: 'la autorización' },
      errores: {
        nombre: 'Escribe tu nombre, de 2 caracteres o más.',
        correoVacio: 'Escribe tu correo.',
        correoInvalido: 'Revisa el correo: parece incompleto.',
        mensaje: 'El mensaje necesita 10 caracteres o más.',
        autorizacion: 'Marca la autorización de datos para poder responderte.',
      },
      enviando: { titulo: 'Enviando tu mensaje…', texto: 'Un momento, por favor.' },
      gracias: {
        titulo: '¡Gracias!',
        texto: 'Recibí tu mensaje. Te respondo en breve.',
        cerrar: 'Cerrar',
        palabras: ['¡Gracias!', '¡Listo!', '¡Genial!', '¡Un abrazo!', '¡Hasta pronto!'],
      },
      fallo: {
        titulo: 'No se pudo enviar',
        texto: 'Hubo un problema al enviar tu mensaje. Puedes intentarlo otra vez o escribirme a',
        reintentar: 'Intentar otra vez',
        cerrar: 'Cerrar',
      },
    },
  },

  /**
   * Web3Forms: `endpoint` y `claveAcceso`. La clave es pública por diseño del servicio (queda en el HTML a
   * propósito). Es la del autor desde el pulido de T35 (2026-10-05). Las pruebas interceptan el envío: ninguna
   * manda correos.
   */
  web3forms: {
    endpoint: 'https://api.web3forms.com/submit',
    claveAcceso: 'ee2f73e0-f311-4a85-b06a-7408d3cca2a2',
    asunto: 'Mensaje nuevo desde el portafolio',
    remitente: 'Portafolio JSMMDZ',
  },
} as const;

/** Bloqueada en GitHub Pages (autor, 2026-10-15): el mismo objeto con el texto en «X» (`lib/sobre-mi/bloqueo.ts`). */
export const sobreMi: typeof datos = SOBRE_MI_BLOQUEADA ? bloquear(datos) : datos;

export type DatosSobreMi = typeof sobreMi;

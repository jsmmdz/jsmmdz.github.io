/**
 * El caso de estudio (N4) como plantilla (T32): la historia contada en cristales de vidrio por la mitad
 * izquierda y, a la derecha, la foto de cada paso fundida con la siguiente al ritmo del scroll (la
 * sección roja de Zero, su capítulo 2). Une el scroll virtual, el título, el anillo, los cristales y la
 * foto en WebGL, y la entrada y el regreso de la pieza en un solo reloj (`gsap.ticker`).
 *
 * Funciona sin WebGL (la historia se lee en HTML y la foto es una imagen con fundido de opacidad), con
 * movimiento reducido (los cristales no suben: se funden en su sitio) y en pantalla angosta (la misma
 * escena con la foto arriba). Esta clase no importa three: el mundo WebGL llega después con
 * `adjuntarMundo`.
 */
import gsap from 'gsap';
import { ro } from '@/lib/n3/curva-ro';
import { esquinaTarjetaCentrada, rectTarjetaCentrada } from '@/lib/n3/medidas';
import {
  alEntregarVueloIda,
  llegueVolandoA,
  marcarRegreso,
  olvidarLlegada,
  terminarVueloIda,
  tomarRelevo,
  vueloIdaEnCurso,
} from '@/lib/navigation/vuelo';
import type { ConfigMundo, EstadoMundo, MundoN4 } from '@/lib/three/n4/mundo';
import { Anillo } from './anillo';
import { barrer, quitarBarrido } from './barrido';
import { opacidadDelPaso } from './cristales';
import { aperturaN4, desplazamientoN4, enColumna, fotoCentradaN4, n4Apilado, remN4 } from '@/lib/unidad';
import { armadoApilado, disposicion, type Disposicion } from './geometria';
import { TIPOS_PASO, type PasoVista } from './historia';
import { LARGO_DS, LARGO_GALERIA, posHistoria, presenciaDS, primerResultadoFinal, tamanoTituloDSApilado, totalTramos, tramoDelPaso, tramosDeAnclas } from './design-system';
import { estadoDelMedio } from './medios';
import { N4_MEDIO, N4_TITULO, tituloN4 } from './portada';
import { pasoEn, ScrollCaso } from './scroll';
import { ajustarTituloLogo, ajustarTituloRenglones, fuenteDelTituloLista } from './titulo';
import { rectDelMedio } from './video';

// La entrada, contada desde el clic que abrió el caso (K14 y ZK3): el título desde 0,44 s; «← Volver»
// desde 0,5 s; el anillo desde 0,575 s. Las cortinas esperan a que aterrice la pieza (1,0 s) para que el
// vuelo se siga viendo sobre negro; en enlace directo entran con el caso.
const ENTRADA = {
  titulo: 0.44,
  volver: { desde: 0.5, duracion: 0.85 },
  anillo: { desde: 0.575, duracion: 0.85 },
  fondo: { despuesDelVuelo: 1.0, duracion: 0.4 },
};
// Regreso (K14): la pieza vuela 1,0 s con «ro»; lo demás se apaga en 0,3 s
const DURACION_REGRESO = 1.0;
const APAGADO_REGRESO = 0.3;
// El título se va cuando la posición cruza 0,5·P (en 0,3 s) y vuelve al regresar
const TITULO_SE_VA_EN = 0.5;
const TITULO_FUNDIDO = 0.3;
// El ratón mueve el paralaje con una constante de tiempo de 0,12 s (K9)
const TAU_RATON = 0.12;
// Con la escena animándose sola (balanceo y grano), se dibuja a 30 cuadros por segundo
const INTERVALO_ANIMADO_MS = 1000 / 30 - 2;
// Toda espera tiene salida
const ESPERA_MEDIO_MAX_MS = 6000;
const ESPERA_RELEVO_MAX_MS = 1800;

/** Lado mínimo (px de la ventana) del área que recibe el clic de «Ver completo ↗»: un blanco cómodo para el dedo. */
const TOQUE_MIN_PX = 64;
const CONTROLES = 'a[href], button, input, select, textarea, [contenteditable]';

/** Publica en la copia del DOM cuánto se ve su cristal (`data-alfa`), solo cuando cambia: lo leen las pruebas (T37). */
function escribirAlfa(el: HTMLElement, alfa: number): void {
  const a = alfa.toFixed(2);
  if (el.dataset.alfa !== a) el.dataset.alfa = a;
}

export interface OpcionesCaso {
  /** Contenedor del canvas persistente (donde se publica `data-vuelo`). */
  contenedor: HTMLElement | null;
}

export class CasoN4 {
  private readonly control = new AbortController();
  private readonly pasosDom: HTMLElement[];
  /** Dónde va el design system (índice del primer resultado final de la serie), o null si el caso no lo trae. */
  private readonly dsEn: number | null;
  /** Cuántos tramos dura la sección: la del design system o la de resultados, más corta. */
  private readonly largo: number;
  /** El enlace «Ver completo» de cada paso (null si no trae video) y el área del clic sobre la foto del corto. */
  private readonly enlaces: Array<HTMLAnchorElement | null>;
  private readonly clicFoto: HTMLElement | null;
  private enlaceActivo: HTMLAnchorElement | null = null;
  /** El paso del enlace activo (-1 sin enlace): su cristal es el único que no tapa el clic de la foto. */
  private pasoEnlace = -1;
  private claveEnlace = '';
  /** Sube cada vez que la ventana cambia de tamaño: el área del clic se vuelve a medir. */
  private versionMedidas = 0;
  /** El design system (antes del resultado), si el caso lo trae: la sección, su título, cada color y las fuentes. */
  private readonly dsDom: HTMLElement | null;
  private readonly tituloDS: HTMLElement | null;
  private readonly coloresDom: HTMLElement[];
  private readonly fuentesDom: HTMLElement | null;
  private readonly fuentesLis: HTMLElement[];
  private tituloDSEscrito = '';
  private cajaFuentesEscrita = '';
  /**
   * La sección de resultados (autor, 2026-10-06; hoy solo Bernarte): la copia de cada marco sigue su caja y su
   * enlace abre el video completo; los enlaces solo reciben clics y foco mientras la sección se ve.
   */
  private readonly galeriaDom: HTMLElement | null;
  private readonly galeriaItems: HTMLElement[];
  private readonly enlacesGaleria: HTMLAnchorElement[];
  private cajasGaleriaEscritas: string[] = [];
  private tamanoGaleria: { w: number; h: number } | null = null;
  private galeriaActiva = false;
  /** `data-n4-sin-cristales` en el acto (solo lo pone una prueba): los cristales de la historia no se dibujan. */
  private sinCristales = false;
  private tamanoFuentes: { w: number; h: number } | null = null;
  private readonly titulo: HTMLElement | null;
  /** Las fotos: la portada (medio −1) y la de cada paso, en ese orden. */
  private readonly medios: HTMLImageElement[];
  private readonly volver: HTMLElement | null;
  private readonly contAnillo: HTMLElement | null;
  private readonly anillo: Anillo | null;
  private readonly scroll: ScrollCaso;
  private readonly mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly escrito: Record<string, string> = {};
  private readonly cajasEscritas: string[] = [];
  /** Lo último que se escribió en el enlace de cada paso (posición y tamaño), para no reescribirlo si no cambia. */
  private readonly enlaceEscrito: string[] = [];
  /** El tamaño fijo (CSS) de la copia de cada paso: se mide al montar y al cambiar la ventana, no por cuadro. */
  private tamanosCopia: Array<{ w: number; h: number }> = [];
  private tamanosColor: Array<{ w: number; h: number }> = [];
  private readonly cajasColorEscritas: string[] = [];
  /** Lo que animan los fundidos de entrada y de salida: la opacidad de las cortinas y de los cristales. */
  private readonly alfas = { fondo: 0, cristales: 1 };
  private readonly raton = { x: 0, y: 0, objX: 0, objY: 0 };
  private mundo: MundoN4 | null = null;
  private conWebgl = false;
  private primerDibujo = false;
  private esperandoRelevo = false;
  private quitarEscucha: (() => void) | null = null;
  private tramoPrevio = 0;
  private ultimo = 0;
  private ultimoDibujo = 0;
  private tiempo = 0;
  private cuadro = 0;
  private tituloVisible = true;
  private tweenTitulo: gsap.core.Tween | null = null;
  private volando = false;
  private promesaRegreso: Promise<void> | null = null;
  private readonly llamadas: gsap.core.Tween[] = [];
  private entradaLista = false;
  private medioListo = false;
  /** Las cortinas ya entraron (o no hay): en enlace directo arrancan con el primer dibujo. */
  private fondoListo = false;
  private fondoPorArrancar = false;
  private destruido = false;
  private iniciado = false;

  constructor(
    private readonly act: HTMLElement,
    private readonly opc: OpcionesCaso,
  ) {
    this.pasosDom = Array.from(act.querySelectorAll<HTMLElement>('[data-n4-paso]'));
    this.dsDom = act.querySelector<HTMLElement>('[data-n4-ds]');
    this.galeriaDom = act.querySelector<HTMLElement>('[data-n4-galeria]');
    this.galeriaItems = Array.from(act.querySelectorAll<HTMLElement>('[data-n4-galeria-item]'));
    this.enlacesGaleria = Array.from(act.querySelectorAll<HTMLAnchorElement>('a[data-n4-galeria-enlace]'));
    for (const a of this.enlacesGaleria) a.tabIndex = -1;
    // La sección (la del design system o la de resultados) va antes del paso `dsEn`
    const galeriaEn = Number(this.galeriaDom?.dataset.n4En ?? NaN);
    this.dsEn = this.dsDom ? primerResultadoFinal(this.pasosDom.map((li) => li.dataset.tipo ?? '')) : Number.isInteger(galeriaEn) && galeriaEn >= 0 ? galeriaEn : null;
    this.enlaces = this.pasosDom.map((li) => li.querySelector<HTMLAnchorElement>('a[data-n4-ver-completo]'));
    this.clicFoto = act.querySelector<HTMLElement>('[data-n4-clic-foto]');
    // El enlace de un paso solo entra en el orden de Tab mientras su paso es el activo
    for (const a of this.enlaces) a?.setAttribute('tabindex', '-1');
    this.tituloDS = act.querySelector<HTMLElement>('[data-n4-ds-titulo]');
    this.coloresDom = Array.from(act.querySelectorAll<HTMLElement>('[data-n4-color]'));
    this.fuentesDom = act.querySelector<HTMLElement>('[data-n4-fuentes]');
    this.fuentesLis = Array.from(act.querySelectorAll<HTMLElement>('[data-n4-fuente]'));
    this.titulo = act.querySelector<HTMLElement>('h1');
    this.medios = Array.from(act.querySelectorAll<HTMLImageElement>('img[data-n4-medio]')).sort((a, b) => Number(a.dataset.n4Medio) - Number(b.dataset.n4Medio));
    this.volver = act.querySelector<HTMLElement>('a[data-n4-volver]');
    this.contAnillo = act.querySelector<HTMLElement>('[data-n4-anillo]');
    // Las anclas de AvPág: un cristal por paso y, con design system, el centro de la sección
    this.largo = this.dsDom ? LARGO_DS : LARGO_GALERIA;
    const anclas = tramosDeAnclas(Math.max(1, this.pasosDom.length), this.dsEn, this.largo);
    this.scroll = new ScrollCaso({
      alto: () => window.innerHeight,
      pasos: () => Math.max(1, this.pasosDom.length),
      tramos: () => anclas,
      bloqueado: () => this.volando || this.enVueloDeIda,
      // «Ver completo» no consume las teclas del caso: con el foco en él, AvPág y las flechas siguen moviendo la historia
      focoEnControl: () => document.activeElement?.closest(CONTROLES) != null && document.activeElement.closest('[data-n4-ver-completo], [data-n4-galeria-enlace]') === null,
      esControl: (destino) => destino instanceof Element && destino.closest(CONTROLES) != null,
    });
    this.anillo = this.contAnillo ? new Anillo(this.contAnillo) : null;
  }

  /** La pieza todavía vuela desde el mundo hasta la foto: los controles esperan su aterrizaje. */
  private get enVueloDeIda(): boolean {
    const v = vueloIdaEnCurso();
    return v !== null && !v.entregado && !v.cancelado;
  }

  /** 1 rem del N4 en px. */
  private remPx(): number {
    return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  }

  get reducido(): boolean {
    return this.mq.matches;
  }

  /** El caso se arma apilado (la foto arriba y los cristales debajo): parado y de hasta 1024 de ancho (T42). */
  get angosto(): boolean {
    return n4Apilado(window.innerWidth, window.innerHeight);
  }

  /** La posición de la historia sin el tramo del design system (la foto y el paso activo salen de ella). */
  private posHistoria(): number {
    return posHistoria(this.scroll.pos, this.scroll.tramo, this.dsEn, this.largo);
  }

  /** Cuánto se ve el design system (0 a 1). */
  private presenciaDS(): number {
    return presenciaDS(this.scroll.pos, this.scroll.tramo, this.dsEn, this.largo);
  }

  /** Las fotos de respaldo (la portada y una por paso), de donde el mundo WebGL saca sus texturas. */
  get imagenesDeMedios(): HTMLImageElement[] {
    return this.medios;
  }

  /** Lo que el mundo necesita saber del caso: los pasos que se imprimen, el color de fondo y el del texto. */
  configMundo(): ConfigMundo {
    const pasos: PasoVista[] = this.pasosDom.map((li) => ({
      tipo: TIPOS_PASO.find((t) => t === li.dataset.tipo) ?? 'idea',
      destacado: li.querySelector('.n4-paso-destacado')?.textContent?.trim() || undefined,
      texto: li.querySelector('.n4-paso-texto')?.textContent?.trim() ?? '',
      video: this.videoDe(li),
    }));
    const hex = /^#([0-9a-f]{6})$/i.exec(this.act.dataset.fondo ?? '')?.[1] ?? '000000';
    const canal = (i: number) => parseInt(hex.slice(2 * i, 2 * i + 2), 16) / 255;
    const estilo = getComputedStyle(this.act);
    return {
      pasos,
      fondo: [canal(0), canal(1), canal(2)],
      colorTexto: estilo.getPropertyValue('--color-texto-claro').trim() || estilo.color,
      colorOscuro: estilo.getPropertyValue('--color-texto-oscuro').trim() || 'black',
      designSystem: this.dsDom
        ? {
            paleta: this.coloresDom.map((li) => li.dataset.hex ?? ''),
            fuentes: this.fuentesLis.map((li) => ({ nombre: li.dataset.nombre ?? '', uso: li.dataset.uso ?? '' })),
          }
        : null,
      galeria:
        this.galeriaDom && this.dsEn !== null
          ? {
              en: this.dsEn,
              items: this.galeriaItems.flatMap((li) => {
                const img = li.querySelector<HTMLImageElement>('img');
                const corto = li.dataset.n4Video;
                return img && corto ? [{ img, corto }] : [];
              }),
            }
          : null,
    };
  }

  /** El corto de un paso (su URL ya resuelta, su enlace y si el marco es vertical), si lo trae. */
  private videoDe(li: HTMLElement): PasoVista['video'] {
    const corto = li.dataset.n4Video;
    const enlace = li.querySelector<HTMLAnchorElement>('a[data-n4-ver-completo]')?.href;
    if (!corto || !enlace) return undefined;
    return { corto, enlace, vertical: li.dataset.n4Vertical === 'true' };
  }

  /**
   * «Ver completo ↗» (T38): el enlace del paso activo entra en el orden de Tab y recibe los clics (de su cristal
   * y de la foto del corto, cuyo área sigue la forma del marco); con cualquier otro paso no es alcanzable.
   */
  private actualizarEnlaces(): void {
    this.actualizarGaleria();
    const k = pasoEn(this.posHistoria(), this.scroll.tramo, this.pasosDom.length);
    const enlace = this.volando || this.presenciaDS() > 0.5 ? null : (this.enlaces[k] ?? null);
    // Solo se vuelve a medir cuando cambia el paso, el enlace o el tamaño de la ventana (no por cuadro)
    const clave = `${k}|${enlace ? 1 : 0}|${this.versionMedidas}`;
    if (clave === this.claveEnlace) return;
    this.claveEnlace = clave;
    const vertical = enlace ? this.pasosDom[k].dataset.n4Vertical === 'true' : false;
    const caja = this.clicFoto && enlace ? rectDelMedio(this.rectFoto(), vertical) : null;
    if (enlace !== this.enlaceActivo) {
      const previo = this.enlaceActivo;
      let tieneElFoco = false;
      if (previo) {
        previo.tabIndex = -1;
        previo.removeAttribute('data-activo');
        // Si el foco estaba en ese enlace, el paso nuevo lo hereda (su enlace o, sin él, la lista de la historia)
        // para que quien navega con el teclado no quede en <body> ni en un control que se coma las teclas
        tieneElFoco = document.activeElement === previo;
      }
      if (enlace) {
        enlace.tabIndex = 0;
        enlace.setAttribute('data-activo', '');
      }
      this.enlaceActivo = enlace;
      this.pasoEnlace = enlace ? k : -1;
      if (tieneElFoco) (enlace ?? this.act.querySelector<HTMLElement>('[data-n4-historia]'))?.focus({ preventScroll: true });
      if (enlace) this.colocarEnlace(k);
    }
    const area = this.clicFoto;
    if (!area) return;
    if (caja && enlace) {
      area.style.left = `${caja.x}px`;
      area.style.top = `${caja.y}px`;
      area.style.width = `${caja.width}px`;
      area.style.height = `${caja.height}px`;
      area.setAttribute('data-activo', '');
    } else {
      area.removeAttribute('data-activo');
    }
  }

  /**
   * Con WebGL, el enlace del paso k se pone exactamente sobre la línea «Ver completo ↗» que dibuja el cristal: el
   * mundo proyecta esa línea a la ventana (`cajasEnlace`, desde la misma geometría con que se dibujó) y aquí se
   * pasa a las coordenadas de la copia, que está trasladada y escalada sobre la caja del cristal.
   */
  private colocarEnlace(k: number): void {
    const enlace = this.enlaces[k];
    const mundo = this.mundo;
    const linea = mundo?.cajasEnlace[k];
    const caja = mundo?.cajas[k];
    const copia = this.tamanosCopia[k];
    if (!enlace || !linea || !caja || !copia || caja.ancho <= 0 || caja.alto <= 0) return;
    const sx = caja.ancho / copia.w;
    const sy = caja.alto / copia.h;
    // El anillo de foco rodea el texto dibujado; el área que recibe el clic o el toque se agranda con un ::after
    // hasta TOQUE_MIN_PX de la ventana (la palabra mide ~10 px en un celular y el cristal se mueve)
    const tocaX = Math.max(0, (TOQUE_MIN_PX - linea.ancho) / 2);
    const tocaY = Math.max(0, (TOQUE_MIN_PX - linea.alto) / 2);
    const v = [(linea.x - caja.x) / sx, (linea.y - caja.y) / sy, linea.ancho / sx, linea.alto / sy, tocaX / sx, tocaY / sy].map((n) => n.toFixed(2)).join('|');
    if (this.enlaceEscrito[k] === v) return;
    this.enlaceEscrito[k] = v;
    const [x, y, w, h, tx, ty] = v.split('|');
    enlace.style.left = `${x}px`;
    enlace.style.top = `${y}px`;
    enlace.style.width = `${w}px`;
    enlace.style.height = `${h}px`;
    enlace.style.bottom = 'auto';
    enlace.style.setProperty('--n4-toque-x', `${tx}px`);
    enlace.style.setProperty('--n4-toque-y', `${ty}px`);
  }

  /**
   * La sección de resultados: sus enlaces entran en el orden de Tab y reciben clics mientras se ve. Si al salir
   * uno tenía el foco, pasa a la lista de la historia (no a <body> ni a un control que se coma las teclas).
   */
  private actualizarGaleria(): void {
    if (this.enlacesGaleria.length === 0) return;
    const activa = !this.volando && this.presenciaDS() > 0.5;
    if (activa === this.galeriaActiva) return;
    this.galeriaActiva = activa;
    const conFoco = this.enlacesGaleria.some((a) => a === document.activeElement);
    for (const a of this.enlacesGaleria) {
      a.tabIndex = activa ? 0 : -1;
      a.toggleAttribute('data-activo', activa);
    }
    if (!activa && conFoco) this.act.querySelector<HTMLElement>('[data-n4-historia]')?.focus({ preventScroll: true });
  }

  /**
   * ¿Otro cristal tapa este punto de la foto? Solo puede pasar en el armado de computador, y ahí la caja del cristal
   * activo no toca la foto. Apilado, la foto va por encima de los cristales (T42): ninguno la tapa.
   */
  private tapa(x: number, y: number): boolean {
    return !this.angosto && !!this.mundo?.cristalTapa(x, y, this.pasoEnlace);
  }

  /**
   * El clic en la foto del corto abre el video completo, igual que su enlace, salvo donde la tapa otro cristal a la
   * vista (E1 de la auditoría final r4 de T38).
   */
  private alClicFoto = (ev: MouseEvent): void => {
    if (this.tapa(ev.clientX, ev.clientY)) return;
    this.enlaceActivo?.click();
  };

  /** Donde otro cristal tapa la foto, el cursor no ofrece el clic. */
  private alRatonFoto = (ev: PointerEvent): void => {
    this.clicFoto?.toggleAttribute('data-tapado', this.tapa(ev.clientX, ev.clientY));
  };

  /** ¿Se puede volar de regreso a la cinta? Con WebGL, sin movimiento reducido y si se llegó volando. */
  puedeVolarAl(destino: URL): boolean {
    if (!this.mundo || !this.iniciado || this.reducido || this.destruido) return false;
    if (!llegueVolandoA(this.act.dataset.project ?? '')) return false;
    const mundoUrl = this.volver ? new URL(this.volver.getAttribute('href') ?? '', window.location.href) : null;
    const norm = (p: string) => p.replace(/\/+$/, '');
    return mundoUrl !== null && norm(mundoUrl.pathname) === norm(destino.pathname);
  }

  // ---------- Arranque ----------

  iniciar(): void {
    const act = this.act;
    this.iniciado = true;
    act.classList.add('n4-iniciado');
    this.aplicarArmado();
    // Si la pieza viene volando, el canvas ya está dibujándola: la foto HTML no puede taparla
    if (vueloIdaEnCurso()) act.classList.add('n4-con-webgl');
    this.tramoPrevio = this.scroll.tramo;
    this.medios.forEach((m, k) => {
      m.style.opacity = k === 0 ? '1' : '0';
    });
    this.alfas.fondo = this.reducido ? 1 : 0;
    this.anillo?.progreso(0);
    this.publicar(true);

    const { signal } = this.control;
    this.scroll.conectar(signal);
    this.clicFoto?.addEventListener('click', this.alClicFoto, { signal });
    this.clicFoto?.addEventListener('pointermove', this.alRatonFoto, { signal });
    window.addEventListener('resize', this.alRedimensionar, { signal });
    window.addEventListener('pointermove', this.alRaton, { signal });
    document.documentElement.addEventListener('mouseleave', this.alSalirRaton, { signal });
    gsap.ticker.add(this.tick);

    this.entrar();
    void fuenteDelTituloLista().then(() => {
      if (!this.destruido) this.ajustarTitulo();
    });
    document.fonts?.addEventListener?.('loadingdone', this.ajustarTitulo, { signal });
    // Toda espera tiene salida: sin la foto cargada (o sin el primer dibujo) se declara listo igual
    this.llamadas.push(
      gsap.delayedCall(ESPERA_MEDIO_MAX_MS / 1000, () => {
        this.medioCargado();
        if (this.fondoPorArrancar) this.entrarFondo(0);
      }),
    );
  }

  /** Cómo va el título de este caso (`tituloN4`): su `tituloEscala` (autor, 2026-10-16) y, si es logo, su proporción. */
  private tituloDelCaso() {
    const d = this.titulo?.dataset;
    return tituloN4(Number(d?.n4LogoProporcion) || null, Number(d?.n4Escala) || 1);
  }

  private ajustarTitulo = (): void => {
    if (!this.titulo) return;
    if (this.angosto) {
      // En angosto el título puede ocupar más de una línea: el CSS fija su tamaño
      this.titulo.style.removeProperty('font-size');
      this.titulo.style.removeProperty('width');
      return;
    }
    const rem = this.remPx();
    // 2026-10-24: el tope × 1,6, el texto en hasta dos renglones y el logo hasta donde quepa (corriendo la foto)
    const t = this.tituloDelCaso();
    const proporcion = Number(this.titulo.dataset.n4LogoProporcion) || 0;
    if (proporcion) ajustarTituloLogo(this.titulo, proporcion, N4_TITULO.altoLogoEm, t.anchoMaxRem * rem, t.tamanoMaxRem * rem);
    else ajustarTituloRenglones(this.titulo, t.anchoMaxRem * rem, t.tamanoMaxRem * rem);
  };

  /** La entrada: título, «← Volver», anillo y cortinas, contados desde el clic que abrió el caso. */
  private entrar(): void {
    const vuelo = vueloIdaEnCurso();
    const transcurrido = vuelo ? Math.max(0, (performance.now() - vuelo.tClic) / 1000) : 0;
    // Si la página monta después de lo previsto, cada entrada arranca al montar
    const e = (desde: number) => Math.max(0, desde - transcurrido);
    const remPx = this.remPx();

    if (this.reducido) {
      this.anillo?.entrar(0, 0, true);
      this.fondoListo = true;
      this.entradaLista = true;
      this.intentarListo();
      return;
    }

    const fines: number[] = [];
    if (this.titulo) {
      this.tweenTitulo = barrer(this.titulo, e(ENTRADA.titulo), remPx);
      fines.push(e(ENTRADA.titulo) + this.tweenTitulo.duration());
    }
    if (this.volver) {
      const el = this.volver;
      gsap.fromTo(
        el,
        { opacity: 0 },
        {
          opacity: 1,
          duration: ENTRADA.volver.duracion,
          delay: e(ENTRADA.volver.desde),
          ease: 'expo.out',
          onComplete: () => {
            gsap.set(el, { clearProps: 'opacity' });
          },
        },
      );
      fines.push(e(ENTRADA.volver.desde) + ENTRADA.volver.duracion);
    }
    this.anillo?.entrar(e(ENTRADA.anillo.desde), ENTRADA.anillo.duracion, false);
    fines.push(e(ENTRADA.anillo.desde) + ENTRADA.anillo.duracion);
    // Las cortinas: tras el aterrizaje de la pieza o, en enlace directo, con el primer dibujo
    if (vuelo) this.entrarFondo(e(ENTRADA.fondo.despuesDelVuelo));
    else this.fondoPorArrancar = true;
    this.llamadas.push(
      gsap.delayedCall(Math.max(...fines), () => {
        this.entradaLista = true;
        this.intentarListo();
      }),
    );
  }

  /** Las cortinas entran con un fundido de 0,4 s, `espera` segundos después de ahora. */
  private entrarFondo(espera: number): void {
    this.fondoPorArrancar = false;
    gsap.to(this.alfas, {
      fondo: 1,
      duration: ENTRADA.fondo.duracion,
      delay: espera,
      ease: 'none',
      onUpdate: () => {
        if (this.mundo) this.mundo.sucio = true;
      },
      onComplete: () => {
        this.fondoListo = true;
        this.intentarListo();
      },
    });
  }

  private intentarListo(): void {
    if (this.entradaLista && this.medioListo && this.fondoListo) this.act.dataset.listo = '1';
  }

  /** La portada está cargada (imagen o primer dibujo del plano). */
  private medioCargado(): void {
    if (this.medioListo) return;
    this.medioListo = true;
    this.intentarListo();
  }

  // ---------- El mundo WebGL ----------

  /** Sin WebGL: la historia se lee en HTML y la foto es la imagen con fundido de opacidad. */
  sinWebgl(): void {
    this.act.classList.add('n4-sin-webgl');
    this.act.classList.remove('n4-con-webgl');
    this.mundo = null;
    this.conWebgl = false;
    terminarVueloIda();
    for (const li of [...this.pasosDom, ...this.coloresDom, ...(this.fuentesDom ? [this.fuentesDom] : []), ...this.galeriaItems]) li.style.removeProperty('transform');
    this.cajasEscritas.length = 0;
    this.enlaceEscrito.length = 0;
    this.cajasColorEscritas.length = 0;
    this.cajasGaleriaEscritas.length = 0;
    // Sin escena, el fondo es el color plano del caso y el título se ve de una vez
    this.alfas.fondo = 1;
    this.fondoListo = true;
    this.fondoPorArrancar = false;
    // Apilado, el texto del respaldo se centra bajo la foto (de tamaño fijo): la meseta se mide también sin mundo
    this.medirMundo();
    this.aplicarRespaldoDom();
    const img = this.medios[0];
    if (!img || (img.complete && img.naturalWidth > 0)) {
      this.medioCargado();
      return;
    }
    img.addEventListener('load', () => this.medioCargado(), { once: true, signal: this.control.signal });
    img.addEventListener('error', () => this.medioCargado(), { once: true, signal: this.control.signal });
  }

  /** El mundo WebGL ya existe: se le da su disposición y se espera el relevo del vuelo, si lo hay. */
  adjuntarMundo(mundo: MundoN4): void {
    if (this.destruido) return;
    this.mundo = mundo;
    this.conWebgl = true;
    // Con WebGL la opacidad de las secciones la manda el mundo: se quita la que dejó el respaldo mientras se esperaba
    for (const seccion of [this.dsDom, this.galeriaDom]) seccion?.style.removeProperty('opacity');
    this.medirMundo();
    const vuelo = vueloIdaEnCurso();
    if (vuelo) {
      // La pieza todavía vuela (o aterrizó) sobre el canvas: la foto HTML no puede taparla
      this.act.classList.add('n4-con-webgl');
      if (vuelo.entregado) {
        this.aplicarRelevo();
      } else {
        this.esperandoRelevo = true;
        this.quitarEscucha = alEntregarVueloIda(() => {
          this.aplicarRelevo();
        });
      }
    }
    void mundo.cargar().then(() => {
      if (this.destruido) return;
      mundo.sucio = true;
    });
  }

  private aplicarRelevo(): void {
    this.quitarEscucha?.();
    this.quitarEscucha = null;
    const relevo = tomarRelevo();
    if (relevo && this.mundo) this.mundo.recibirRelevo(relevo);
    else relevo?.textura.dispose();
    terminarVueloIda();
    this.esperandoRelevo = false;
    if (this.mundo) this.mundo.sucio = true;
    this.enfocarAlAterrizar();
  }

  /**
   * En vertical, al terminar el vuelo de ida el foco llega al caso (T50): al artículo, que no se recorre con Tab y no
   * dibuja anillo, así el primer Tab sigue llevando a «← Volver». No se lo quita a un control del caso que ya lo tenga.
   * En horizontal el vuelo queda como estaba (T50, «nada cambia en horizontal»).
   */
  private enfocarAlAterrizar(): void {
    if (this.destruido || !this.angosto || this.act.contains(document.activeElement)) return;
    if (!this.act.hasAttribute('tabindex')) this.act.tabIndex = -1;
    this.act.focus({ preventScroll: true });
  }

  private rectFoto() {
    const r = (this.medios[0] ?? this.act).getBoundingClientRect();
    return { x: r.left, y: r.top, width: r.width, height: r.height };
  }

  private calcularDisposicion(): Disposicion {
    return disposicion(this.act.clientWidth || window.innerWidth, this.act.clientHeight || window.innerHeight, this.rectFoto());
  }

  /**
   * El armado de la ventana (T42): `data-n4-armado` («apilado» o «computador»), la clase `n4-angosto` que lo sigue y lo
   * que el CSS lee de él. Apilado: la foto (su caja la calcula `armadoApilado`) y el tamaño del título del design
   * system. Computador: el rem del N4 sin el tope de 2560 (`--rem-n4`, en la raíz), lo que se corre la composición para
   * quedar centrada, lo que se corre la columna y cuánto crece la foto desde 2560, y su y si va centrada en el alto.
   * Cambia al girar el celular o redimensionar, con el caso donde estaba.
   */
  private aplicarArmado(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const apilado = n4Apilado(w, h);
    const act = this.act;
    act.dataset.n4Armado = apilado ? 'apilado' : 'computador';
    act.classList.toggle('n4-angosto', apilado);
    const estilo = act.style;
    const px = (v: number) => `${v.toFixed(2)}px`;
    if (apilado) {
      const { foto } = armadoApilado(act.clientWidth || w, act.clientHeight || h);
      estilo.setProperty('--n4-foto-x', px(foto.x));
      estilo.setProperty('--n4-foto-y', px(foto.y));
      estilo.setProperty('--n4-foto-ancho', px(foto.width));
      estilo.setProperty('--n4-ds-titulo', px(tamanoTituloDSApilado(act.clientWidth || w)));
      for (const v of ['--n4-desp', '--n4-columna', '--n4-foto-k', '--n4-titulo-x', '--n4-foto-extra']) estilo.removeProperty(v);
      document.documentElement.style.removeProperty('--rem-n4');
    } else {
      const rem = remN4(w, h);
      const ap = aperturaN4(w, h);
      document.documentElement.style.setProperty('--rem-n4', px(rem));
      estilo.setProperty('--n4-desp', px(desplazamientoN4(w, h)));
      estilo.setProperty('--n4-columna', px(ap.columna));
      estilo.setProperty('--n4-foto-k', ap.foto.toFixed(4));
      // Centrada en el alto en todo el computador (2026-10-24): su borde de arriba
      if (fotoCentradaN4(w, h)) estilo.setProperty('--n4-foto-y', px((h - (N4_MEDIO.anchoRem * rem * ap.foto) / N4_MEDIO.proporcion) / 2));
      else estilo.removeProperty('--n4-foto-y');
      // El título que no cabe antes de la foto arranca en 3 rem y corre la foto (2026-10-24)
      const t = this.tituloDelCaso();
      estilo.setProperty('--n4-titulo-x', px(t.xRem * rem));
      estilo.setProperty('--n4-foto-extra', px(t.corrimientoRem * rem));
      for (const v of ['--n4-foto-x', '--n4-foto-ancho', '--n4-ds-titulo']) estilo.removeProperty(v);
    }
  }

  private medirMundo(): void {
    this.aplicarArmado();
    const d = this.calcularDisposicion();
    // En angosto el título se centra en el espacio de debajo de la foto: el CSS lo lee de aquí
    if (d.angosto) this.act.style.setProperty('--n4-meseta-y', `${d.mesetaY.toFixed(1)}px`);
    else this.act.style.removeProperty('--n4-meseta-y');
    this.mundo?.ajustar(d);
  }

  private estadoMundo(): EstadoMundo {
    const m = estadoDelMedio(this.posHistoria(), this.scroll.tramo, this.pasosDom.length);
    return {
      medio: m.medio,
      mezcla: m.mezcla,
      pos: this.scroll.pos,
      tramo: this.scroll.tramo,
      reducido: this.reducido,
      alfaFondo: this.alfas.fondo,
      alfaCristales: this.alfas.cristales,
      sinCristales: this.sinCristales,
      tiempo: this.tiempo,
      cuadro: this.cuadro,
      raton: { x: this.raton.x, y: this.raton.y },
    };
  }

  private dibujarAhora(): void {
    if (!this.mundo) return;
    this.mundo.actualizar(this.estadoMundo());
    this.mundo.dibujar();
    this.aplicarCajas();
  }

  // ---------- Un cuadro del reloj único ----------

  private tick = (): void => {
    if (this.destruido) return;
    const ahora = performance.now();
    const dt = this.ultimo === 0 ? 1 / 60 : Math.min(0.25, (ahora - this.ultimo) / 1000);
    this.ultimo = ahora;
    if (!this.reducido) {
      this.tiempo += dt;
      this.cuadro++;
      const k = 1 - Math.exp(-dt / TAU_RATON);
      this.raton.x += (this.raton.objX - this.raton.x) * k;
      this.raton.y += (this.raton.objY - this.raton.y) * k;
    }
    let cambio = false;
    if (!this.volando && this.scroll.update(dt)) {
      this.alCambiarPosicion();
      cambio = true;
    }
    this.publicar(false);
    const mundo = this.mundo;
    // El gancho de las pruebas (T42): sin los cristales de la historia; el resto de la escena sigue igual
    const sin = this.act.hasAttribute('data-n4-sin-cristales');
    if (sin !== this.sinCristales) {
      this.sinCristales = sin;
      if (mundo) mundo.sucio = true;
    }
    if (!mundo || this.esperandoRelevo || !mundo.medioListo) return;
    const animandose = mundo.animado && ahora - this.ultimoDibujo >= INTERVALO_ANIMADO_MS;
    if (cambio || mundo.sucio || this.volando || animandose) {
      this.ultimoDibujo = ahora;
      this.dibujarAhora();
      if (!this.primerDibujo) {
        this.primerDibujo = true;
        this.act.classList.add('n4-con-webgl');
        this.medioCargado();
        if (this.fondoPorArrancar) this.entrarFondo(0);
      }
    }
  };

  /** La posición cambió: título, anillo y respaldo DOM. */
  private alCambiarPosicion(): void {
    const debeVerse = this.scroll.pos < TITULO_SE_VA_EN * this.scroll.tramo;
    if (debeVerse !== this.tituloVisible) {
      this.tituloVisible = debeVerse;
      this.moverTitulo(debeVerse);
    }
    this.anillo?.progreso(this.scroll.progreso);
    if (!this.conWebgl || !this.primerDibujo) this.aplicarRespaldoDom();
  }

  /** El título se va (o vuelve) con un fundido de 0,3 s; sigue en el DOM. */
  private moverTitulo(ver: boolean): void {
    const el = this.titulo;
    if (!el) return;
    // Un barrido de entrada a medias se corta: el título vuelve entero
    this.tweenTitulo?.kill();
    this.tweenTitulo = null;
    quitarBarrido(el);
    gsap.to(el, { opacity: ver ? 1 : 0, duration: this.reducido ? 0 : TITULO_FUNDIDO, ease: 'power1.out', overwrite: true });
  }

  /** Escribe la caja proyectada de cada cristal en su copia del DOM (solo cuando cambia). */
  private aplicarCajas(): void {
    const mundo = this.mundo;
    if (!mundo) return;
    if (this.tamanosCopia.length !== this.pasosDom.length) this.medirCopias();
    this.pasosDom.forEach((li, k) => {
      const c = mundo.cajas[k];
      if (!c) return;
      // La copia tiene un tamaño fijo (CSS): se escala para que su caja sea la del cristal
      const { w: w0, h: h0 } = this.tamanosCopia[k];
      const v = `translate3d(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px, 0) scale(${(c.ancho / w0).toFixed(4)}, ${(c.alto / h0).toFixed(4)})`;
      if (this.cajasEscritas[k] !== v) {
        this.cajasEscritas[k] = v;
        li.style.transform = v;
      }
      escribirAlfa(li, c.opacidad);
      // Solo el enlace activo importa (los demás no reciben clics ni foco); la caja del cristal cambia con su giro
      if (this.enlaces[k] && this.enlaces[k] === this.enlaceActivo) this.colocarEnlace(k);
    });
    // La copia de cada color de la paleta sigue la caja de su cristal, igual que los pasos
    if (this.tamanosColor.length !== this.coloresDom.length) this.tamanosColor = this.coloresDom.map((li) => ({ w: li.offsetWidth || 1, h: li.offsetHeight || 1 }));
    this.coloresDom.forEach((li, i) => {
      const c = mundo.cajasPaleta[i];
      if (!c) return;
      const { w: w0, h: h0 } = this.tamanosColor[i];
      const v = c.opacidad > 0 ? `translate3d(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px, 0) scale(${(c.ancho / w0).toFixed(4)}, ${(c.alto / h0).toFixed(4)})` : '';
      if (this.cajasColorEscritas[i] !== v) {
        this.cajasColorEscritas[i] = v;
        if (v) li.style.transform = v;
        else li.style.removeProperty('transform');
      }
      escribirAlfa(li, c.opacidad);
    });
    // Las tipografías: su copia sigue la caja de su cristal
    if (this.fuentesDom) {
      const c = mundo.cajaFuentes;
      if (!this.tamanoFuentes) this.tamanoFuentes = { w: this.fuentesDom.offsetWidth || 1, h: this.fuentesDom.offsetHeight || 1 };
      const { w: w0, h: h0 } = this.tamanoFuentes;
      const v = c.opacidad > 0 ? `translate3d(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px, 0) scale(${(c.ancho / w0).toFixed(4)}, ${(c.alto / h0).toFixed(4)})` : '';
      if (v !== this.cajaFuentesEscrita) {
        this.cajaFuentesEscrita = v;
        if (v) this.fuentesDom.style.transform = v;
        else this.fuentesDom.style.removeProperty('transform');
      }
      escribirAlfa(this.fuentesDom, c.opacidad);
    }
    // La sección de resultados: la copia de cada marco sigue su caja (como las de los pasos)
    if (this.galeriaItems.length > 0) {
      if (!this.tamanoGaleria) this.tamanoGaleria = { w: this.galeriaItems[0].offsetWidth || 1, h: this.galeriaItems[0].offsetHeight || 1 };
      const { w: w0, h: h0 } = this.tamanoGaleria;
      this.galeriaItems.forEach((li, i) => {
        const c = mundo.cajasGaleria[i];
        if (!c) return;
        const v = c.opacidad > 0 ? `translate3d(${c.x.toFixed(2)}px, ${c.y.toFixed(2)}px, 0) scale(${(c.ancho / w0).toFixed(4)}, ${(c.alto / h0).toFixed(4)})` : '';
        if (this.cajasGaleriaEscritas[i] !== v) {
          this.cajasGaleriaEscritas[i] = v;
          if (v) li.style.transform = v;
          else li.style.removeProperty('transform');
        }
        escribirAlfa(li, c.opacidad);
      });
    }
    // «Design system»: encima de la sección, alineado con el borde izquierdo de la paleta; aparece con ella
    if (this.tituloDS) {
      const visibles = [...mundo.cajasPaleta, mundo.cajaFuentes].filter((c) => c.opacidad > 0);
      const alfa = visibles.length > 0 ? this.presenciaDS() : 0;
      const colores = mundo.cajasPaleta.filter((c) => c.opacidad > 0);
      const el0 = this.tituloDS;
      // Entero en la pantalla (T42): ni pasa del borde de la derecha ni queda a la izquierda del margen
      const margen = this.angosto ? 16 : 8;
      const ancho = el0.offsetWidth;
      const x0 = colores.length ? Math.min(...colores.map((c) => c.x)) : 0;
      const x = Math.max(margen, Math.min(x0, window.innerWidth - margen - ancho));
      const yMin = visibles.length ? Math.min(...visibles.map((c) => c.y)) : 0;
      // Encima de lo de más arriba: a 5 rem en computador; apilado (rem de 16 px), su alto más 16 px
      const y = this.angosto ? yMin - el0.offsetHeight - 16 : yMin - 5 * this.remPx();
      const v = alfa > 0 ? `${x.toFixed(1)}|${y.toFixed(1)}|${alfa.toFixed(3)}` : '';
      if (v !== this.tituloDSEscrito) {
        this.tituloDSEscrito = v;
        const el = this.tituloDS;
        if (v) {
          const [tx, ty, ta] = v.split('|');
          el.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
          el.style.opacity = ta;
        } else {
          el.style.removeProperty('transform');
          el.style.removeProperty('opacity');
        }
      }
    }
  }

  private medirCopias(): void {
    this.tamanosCopia = this.pasosDom.map((li) => ({ w: li.offsetWidth || 1, h: li.offsetHeight || 1 }));
  }

  /** Respaldo sin WebGL: la foto base opaca y la siguiente encima, y cada paso con la opacidad de su fundido. */
  private aplicarRespaldoDom(): void {
    const n = this.pasosDom.length;
    const ds = this.dsEn;
    const { medio, mezcla } = estadoDelMedio(this.posHistoria(), this.scroll.tramo, n);
    const visible = 1 - this.presenciaDS();
    this.medios.forEach((m, i) => {
      // La imagen i es el medio i − 1 (la portada es el medio −1); se desvanece con el design system
      const k = i - 1;
      const v = (k === medio ? 1 : k === medio + 1 ? mezcla : 0) * visible;
      const s = String(Math.round(v * 1000) / 1000);
      if (m.style.opacity !== s) m.style.opacity = s;
    });
    if (!this.conWebgl) {
      // Con design system, el resultado se corre un tramo y la sección tiene el suyo
      const tramos = totalTramos(n, ds, this.largo);
      this.pasosDom.forEach((li, k) => {
        const s = String(Math.round(opacidadDelPaso(tramoDelPaso(k, ds, this.largo), this.scroll.pos, this.scroll.tramo, tramos) * 1000) / 1000);
        if (li.style.opacity !== s) li.style.opacity = s;
      });
      for (const seccion of [this.dsDom, this.galeriaDom]) {
        if (!seccion) continue;
        const s = String(Math.round((1 - visible) * 1000) / 1000);
        if (seccion.style.opacity !== s) seccion.style.opacity = s;
      }
    }
  }

  /** Escribe los `data-*` del caso solo cuando cambian (con la escena quieta no hay escrituras). */
  private publicar(forzar: boolean): void {
    this.actualizarEnlaces();
    const posH = this.posHistoria();
    const { medio, mezcla } = estadoDelMedio(posH, this.scroll.tramo, this.pasosDom.length);
    const valores: Record<string, string> = {
      posicion: this.scroll.pos.toFixed(2),
      objetivo: this.scroll.objetivo.toFixed(2),
      paso: String(pasoEn(posH, this.scroll.tramo, this.pasosDom.length)),
      ds: this.presenciaDS().toFixed(3),
      // La transición entre fotos (1 si no hay ninguna en curso)
      transicion: (this.mundo?.progresoTransicion ?? 1).toFixed(3),
      // Cuánto se inclina la foto con el scroll (rad)
      giro: (this.mundo?.giroFoto ?? 0).toFixed(3),
      // Cuánto se ve la foto (se desvanece con el design system)
      foto: (this.mundo?.alfaFoto ?? 1).toFixed(3),
      progreso: this.scroll.progreso.toFixed(4),
      medio: String(medio),
      mezcla: mezcla.toFixed(3),
    };
    for (const [k, v] of Object.entries(valores)) {
      if (forzar || this.escrito[k] !== v) {
        this.escrito[k] = v;
        this.act.dataset[k] = v;
      }
    }
  }

  // ---------- Ratón y ventana ----------

  private alRaton = (ev: PointerEvent): void => {
    if (ev.pointerType !== 'mouse' || this.reducido) return;
    this.raton.objX = (ev.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.raton.objY = (ev.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  };

  private alSalirRaton = (): void => {
    this.raton.objX = 0;
    this.raton.objY = 0;
  };

  /**
   * La ventana cambió de tamaño (también cuando cruza los 1024 px con el caso abierto, E2): se vuelve a
   * medir todo y el modo que toque (escritorio o angosto) sigue con el caso donde estaba.
   */
  private alRedimensionar = (): void => {
    if (this.destruido) return;
    this.aplicarArmado();
    this.scroll.reescalar(this.tramoPrevio);
    this.tramoPrevio = this.scroll.tramo;
    this.ajustarTitulo();
    this.anillo?.medir();
    this.cajasEscritas.length = 0;
    this.enlaceEscrito.length = 0;
    this.cajasColorEscritas.length = 0;
    this.tituloDSEscrito = '';
    this.cajaFuentesEscrita = '';
    this.cajasGaleriaEscritas.length = 0;
    this.tamanoGaleria = null;
    this.versionMedidas++;
    this.tamanoFuentes = null;
    this.tamanosCopia = [];
    this.tamanosColor = [];
    this.medirMundo();
    this.alCambiarPosicion();
    this.publicar(false);
  };

  // ---------- El regreso: la pieza vuela de vuelta a su sitio en la cinta ----------

  /** Espera (con tope) a que el N3 entregue el relevo del vuelo de ida, si todavía vuela. */
  private esperarRelevo(): Promise<void> {
    if (!this.esperandoRelevo) return Promise.resolve();
    return new Promise<void>((listo) => {
      const inicio = performance.now();
      const revisar = () => {
        if (!this.esperandoRelevo || performance.now() - inicio > ESPERA_RELEVO_MAX_MS) listo();
        else this.llamadas.push(gsap.delayedCall(0.05, revisar));
      };
      revisar();
    });
  }

  /**
   * «← Volver», Esc o el atrás del navegador: la foto vuela hasta la pose de su tarjeta en la cinta (o en la
   * columna, en vertical) en 1,0 s con la curva «ro», recalculando la pose cada cuadro; el texto, los cristales, el anillo y las
   * cortinas se apagan en 0,3 s. Se resuelve al aterrizar; después se navega al mundo.
   */
  volarDeRegreso(): Promise<void> {
    if (this.promesaRegreso) return this.promesaRegreso;
    this.promesaRegreso = (async () => {
      await this.esperarRelevo();
      const mundo = this.mundo;
      if (!mundo || this.destruido) return;
      this.volando = true;
      this.tweenTitulo?.kill();
      const apagables = [this.titulo, this.contAnillo, this.volver].filter((el): el is HTMLElement => el !== null);
      gsap.to(apagables, { opacity: 0, duration: APAGADO_REGRESO, ease: 'power1.out', overwrite: true });
      gsap.to(this.alfas, { fondo: 0, cristales: 0, duration: APAGADO_REGRESO, ease: 'power1.out', overwrite: true });
      const aspecto = Number(this.act.dataset.aspectoPortada) || N4_MEDIO.proporcion;
      // A la tarjeta centrada en la cinta o, en vertical, en la columna (T50): el caso queda al centro al volver (D6 de T40)
      const [w, h] = [window.innerWidth, window.innerHeight];
      mundo.prepararRegreso(rectTarjetaCentrada(w, h, aspecto), esquinaTarjetaCentrada(w, h, this.remPx()), enColumna(w, h));
      const contenedor = this.opc.contenedor;
      await new Promise<void>((resolver) => {
        const estado = { v: 0 };
        const poner = () => {
          const p = ro(estado.v);
          mundo.ponerRegreso(p);
          if (contenedor) contenedor.dataset.vuelo = p.toFixed(3);
        };
        poner();
        gsap.to(estado, {
          v: 1,
          duration: DURACION_REGRESO,
          ease: 'none',
          onUpdate: poner,
          onComplete: () => {
            poner();
            // El último cuadro se dibuja antes de navegar: el canvas lo conserva hasta que el mundo monte
            this.dibujarAhora();
            if (contenedor) delete contenedor.dataset.vuelo;
            resolver();
          },
        });
      });
      marcarRegreso(this.act.dataset.project ?? '');
    })();
    return this.promesaRegreso;
  }

  // ---------- Fin ----------

  destruir(): void {
    if (this.destruido) return;
    this.destruido = true;
    olvidarLlegada();
    this.control.abort();
    gsap.ticker.remove(this.tick);
    this.quitarEscucha?.();
    this.quitarEscucha = null;
    for (const l of this.llamadas) l.kill();
    this.tweenTitulo?.kill();
    this.anillo?.destruir();
    const objetivos = [this.titulo, this.volver, this.contAnillo].filter((el): el is HTMLElement => el !== null);
    gsap.killTweensOf(objetivos);
    gsap.killTweensOf(this.alfas);
    if (this.opc.contenedor) delete this.opc.contenedor.dataset.vuelo;
    document.documentElement.style.removeProperty('--rem-n4');
  }
}

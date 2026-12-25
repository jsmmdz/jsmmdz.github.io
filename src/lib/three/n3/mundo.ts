/**
 * El mundo del N3: la cinta de tarjetas de Landberg dibujada en WebGL.
 *
 * Cada tarjeta es un plano de 24×24 segmentos cuya posición y escala salen de su rectángulo DOM en
 * z = 0 (K2), así que sin deformación coincide píxel a píxel con la pista. Todas se doblan con la
 * misma función de la x del mundo (K3), con la luz, la bruma y las esquinas por SDF en el fragment.
 * El mundo se dibuja en un render target de 4 muestras que se copia a pantalla (D4 de T28).
 *
 * Este módulo no lee el DOM cada cuadro: recibe los rectángulos de la pista y la velocidad.
 */
import * as THREE from 'three';
import gsap from 'gsap';
import type { Pista, RectTarjeta } from '@/lib/n3/pista';
import { ESQUINA_CINTA_REM, ESQUINA_COLUMNA_REM } from '@/lib/n3/medidas';
import type { RelevoVuelo } from '@/lib/navigation/vuelo';
import { CAM_Z, FOV, SEMIALTO } from '../camara';
import { ALTO_TARJETA, CintasDeTarjeta, type Disposicion } from '../cinta-obra';
import { CINTA_FRAGMENT, CINTA_N3_VERTEX } from '../cinta-obra/glsl';
import { PASE_FRAGMENT, PASE_VERTEX, TARJETA_FRAGMENT, TARJETA_VERTEX, VELO_FRAGMENT, VELO_VERTEX } from './glsl';
import { Piso } from './piso';
import { dibujarFondo, dibujarOverlay, leerColoresN3, type ColoresN3 } from './textura-tarjeta';
import { Vuelo } from './vuelo';

// Muestras del render target del mundo (D4: el antialias de Landberg)
const MUESTRAS = 4;
// K11: concavidad del hover (× alto de la tarjeta) y su duración
const HUECO_HOVER = 0.1;
const DURACION_HOVER = 0.5;
// K19: entrada al montar
const ENTRADA_DURACION = 1.25;
const ENTRADA_COLUMNA_DURACION = 0.4;
const ENTRADA_ARRANQUE = 0.1;
const ENTRADA_ESCALONADO = 0.05;
const PISO_ENTRADA = { duracion: 1.1, retraso: 0.15 };
// K16: lo demás se apaga al volar
const APAGADO_TARJETAS = 0.3;
const APAGADO_PISO = 0.45;
// Cuánto reacciona la cinta al scroll frente a Landberg: torsión, ola y rear-up con un 25 % menos
// (autor, 2026-10-01). La forma en reposo y la velocidad (data-velocidad, la inercia) no cambian.
const INTENSIDAD_SCROLL = 0.75;
// K4 de T40: abultamiento máximo de Landberg (5,92) con el 25 % menos (autor, 2026-10-15)
export const ABULTAMIENTO_MAX = INTENSIDAD_SCROLL * 5.92;
// K7 de T40: rapidez de entrada del velo negro (8 por segundo)
const VELO_RAPIDEZ = 8;
// Toda espera tiene salida: si una portada no carga en este tiempo, se sigue con el color de respaldo
const TIEMPO_MAX_CARGA_MS = 6000;

export interface DatosTarjeta {
  /** null en las tarjetas «Próximamente». */
  slug: string | null;
  titulo: string;
  img: HTMLImageElement | null;
  /** Ruta absoluta del video de portada (opcional). */
  video: string | null;
  /** Proporción ancho / alto de la portada. */
  aspecto: number;
}

interface Carta {
  datos: DatosTarjeta;
  malla: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  hover: { v: number };
  entrada: { x: number };
  alfa: { v: number };
  texturas: THREE.Texture[];
  /** Título y disco: se rehace al cambiar el tamaño de la tarjeta. */
  overlay: THREE.Texture | null;
  video: HTMLVideoElement | null;
  /** La cinta de obra de las tarjetas «Próximamente» y los uniformes que copia de su tarjeta. */
  cintas: { obra: CintasDeTarjeta; u: Record<string, THREE.IUniform> } | null;
}

/** Medio grueso de la tarjeta para el doblez de la cinta (el N3 no tiene grosor: el doblez es fino). */
const R_CANTO_N3 = 0.04;

const esperar = (ms: number) => new Promise<void>((listo) => window.setTimeout(listo, ms));

function textura(fuente: TexImageSource): THREE.Texture {
  // Sin decodificar: el mundo trabaja con el color ya codificado (ver glsl.ts)
  const t = new THREE.Texture(fuente);
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export class MundoN3 {
  readonly escena = new THREE.Scene();
  readonly camara = new THREE.PerspectiveCamera(FOV, 1, 0.1, 2000);
  /** true cuando hay algo nuevo que dibujar; `dibujar()` lo baja. */
  sucio = true;
  /** Las texturas de las tarjetas cargaron y terminó la entrada. */
  listo = false;

  private readonly cartas: Carta[] = [];
  private readonly geometria = new THREE.PlaneGeometry(1, 1, 24, 24);
  private readonly uW: THREE.IUniform<number> = { value: 1 };
  private readonly uV: THREE.IUniform<number> = { value: 0 };
  private readonly uBulgeA: THREE.IUniform<number> = { value: 0 };
  private readonly uBulgeH: THREE.IUniform<number> = { value: SEMIALTO };
  private readonly uRes: THREE.IUniform<THREE.Vector2> = { value: new THREE.Vector2(1, 1) };
  private readonly piso: Piso;
  private readonly veloGeo = new THREE.PlaneGeometry(2, 2);
  private readonly veloMat: THREE.ShaderMaterial;
  private readonly veloMalla: THREE.Mesh;
  private veloAlfa = 0;
  private veloObjetivo = 0;
  private readonly vacia = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
  private colores: ColoresN3 = leerColoresN3();
  private mundoRT: THREE.WebGLRenderTarget | null = null;
  private pase: { escena: THREE.Scene; camara: THREE.OrthographicCamera; geometria: THREE.PlaneGeometry; material: THREE.ShaderMaterial } | null = null;
  private tam = new THREE.Vector2();
  private W = 1;
  private H = 1;
  private hoverActual = -1;
  private vuelo: Vuelo | null = null;
  private destruido = false;
  /** El mundo no se dibuja hasta que empieza la entrada: así las tarjetas no aparecen en su sitio un instante. */
  private iniciado = false;
  /** Un video por portada, aunque la tarjeta del caso vaya dos veces en el bucle (T46). */
  private readonly videos = new Map<string, { video: HTMLVideoElement; textura: THREE.VideoTexture | null }>();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly pista: Pista,
    datos: DatosTarjeta[],
    private readonly reducido: () => boolean,
  ) {
    this.vacia.needsUpdate = true;
    this.camara.position.set(0, 0, CAM_Z);
    this.camara.updateMatrixWorld(true);
    this.piso = new Piso(this.uW);
    this.escena.add(this.piso.malla);
    // Velo negro arriba y abajo en modo columna (K7): plano a pantalla completa encima de las tarjetas
    this.veloMat = new THREE.ShaderMaterial({
      uniforms: { u_alfa: { value: 0 } },
      vertexShader: VELO_VERTEX,
      fragmentShader: VELO_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.veloMalla = new THREE.Mesh(this.veloGeo, this.veloMat);
    this.veloMalla.frustumCulled = false;
    this.veloMalla.renderOrder = 4;
    this.veloMalla.visible = false;
    this.escena.add(this.veloMalla);
    // La cinta de obra va en las tarjetas «Próximamente»: cada una toma otra disposición que la anterior y el
    // texto sigue alternándose de una cinta a la siguiente
    let anterior: Disposicion | null = null;
    let texto = 0;
    datos.forEach((d, i) => {
      const c = this.crearCarta(d);
      if (d.slug === null) {
        c.cintas = this.crearCintas(d, i, anterior, texto);
        anterior = c.cintas.obra.disposicion;
        texto += c.cintas.obra.textos.length;
      }
      this.cartas.push(c);
    });
    this.ajustar();
  }

  private crearCintas(datos: DatosTarjeta, i: number, anterior: Disposicion | null, texto: number): NonNullable<Carta['cintas']> {
    const u: Record<string, THREE.IUniform> = {
      u_sheetP: { value: 1 },
      u_hover: { value: 0 },
      u_dent: { value: 0 },
      u_escala: { value: 1 },
      u_centro: { value: new THREE.Vector2() },
      u_size: { value: new THREE.Vector2(1, 1) },
      u_alpha: { value: 1 },
    };
    const obra = new CintasDeTarjeta({
      aspecto: datos.aspecto,
      semilla: 4049 + i * 7919,
      anterior,
      texto,
      rCanto: R_CANTO_N3,
      anisotropia: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()),
      crearMaterial: (propios) =>
        new THREE.ShaderMaterial({
          uniforms: {
            ...u,
            ...propios,
            u_W: this.uW,
            u_V: this.uV,
            u_bulgeA: this.uBulgeA,
            u_bulgeH: this.uBulgeH,
            u_res: this.uRes,
            u_ocultarDetras: { value: 1 },
            u_frente: { value: 1 },
          },
          vertexShader: CINTA_N3_VERTEX,
          fragmentShader: CINTA_FRAGMENT,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      alCargar: () => {
        this.sucio = true;
      },
    });
    for (const m of obra.mallas) {
      // Encima de su tarjeta (sin profundidad, manda el orden de dibujo)
      m.renderOrder = 1;
      m.visible = false;
      this.escena.add(m);
    }
    return { obra, u };
  }

  /** Cuántas cintas de obra hay en el mundo (para `data-cintas`). */
  get numeroCintas(): number {
    return this.cartas.reduce((n, c) => n + (c.cintas ? c.cintas.obra.mallas.length : 0), 0);
  }

  /**
   * La física de las cintas en este cuadro, con el puntero (px CSS) o null. Devuelve si alguna se movió (hay
   * que dibujar). Con movimiento reducido las cintas se quedan quietas.
   */
  moverCintas(dt: number, puntero: { x: number; y: number } | null): boolean {
    if (this.reducido() || this.vuelo) return false;
    let movio = false;
    for (let i = 0; i < this.cartas.length; i++) {
      const c = this.cartas[i];
      if (!c.cintas) continue;
      const local = puntero ? this.punteroEnTarjeta(i, puntero.x, puntero.y) : null;
      if (c.cintas.obra.paso(dt, local)) movio = true;
    }
    if (movio) this.sucio = true;
    return movio;
  }

  /** El puntero (px CSS) pasado a la tarjeta plana i (alto = ALTO_TARJETA), desde su rectángulo DOM. */
  private punteroEnTarjeta(i: number, x: number, y: number): { x: number; y: number } | null {
    const base = this.pista.rects[i];
    if (!base || base.ancho <= 0 || base.alto <= 0) return null;
    const izq = base.izq + this.cartas[i].entrada.x;
    return {
      x: ((x - izq) / base.ancho - 0.5) * ALTO_TARJETA * (base.ancho / base.alto),
      y: (0.5 - (y - base.arriba) / base.alto) * ALTO_TARJETA,
    };
  }

  /**
   * Agarra la cinta que está bajo el puntero (px CSS), si hay: al jalarla se estira y, si se jala de más, se
   * rompe (autor, 2026-10-04). Con movimiento reducido no se agarra.
   */
  agarrarCinta(x: number, y: number): boolean {
    if (this.reducido() || this.vuelo) return false;
    for (let i = 0; i < this.cartas.length; i++) {
      const c = this.cartas[i];
      if (!c.cintas || !c.malla.visible) continue;
      const local = this.punteroEnTarjeta(i, x, y);
      if (local && c.cintas.obra.agarrar(local)) {
        this.sucio = true;
        return true;
      }
    }
    return false;
  }

  /** El estado de las cintas para `data-*`: si hay una agarrada y cuántas están rotas. */
  get estadoCintas(): { agarrada: boolean; rotas: number } {
    let agarrada = false;
    let rotas = 0;
    for (const c of this.cartas) {
      if (!c.cintas) continue;
      agarrada ||= c.cintas.obra.agarrada;
      rotas += c.cintas.obra.rotas;
    }
    return { agarrada, rotas };
  }

  /** La mano suelta la cinta que tuviera. */
  soltarCinta(): void {
    for (const c of this.cartas) c.cintas?.obra.soltar();
    this.sucio = true;
  }

  private crearCarta(datos: DatosTarjeta): Carta {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        u_map: { value: this.vacia },
        u_overlay: { value: this.vacia },
        u_mapAspect: { value: datos.aspecto },
        u_planeAspect: { value: datos.aspecto },
        u_size: { value: new THREE.Vector2(1, 1) },
        u_corner: { value: 0 },
        u_W: this.uW,
        u_V: this.uV,
        u_bulgeA: this.uBulgeA,
        u_bulgeH: this.uBulgeH,
        u_sheetP: { value: 1 },
        u_shade: { value: 1 },
        u_scrim: { value: datos.slug ? 1 : 0 },
        u_overlayA: { value: 1 },
        u_alpha: { value: 1 },
        u_hover: { value: 0 },
        u_dent: { value: 0 },
      },
      vertexShader: TARJETA_VERTEX,
      fragmentShader: TARJETA_FRAGMENT,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const malla = new THREE.Mesh(this.geometria, material);
    malla.frustumCulled = false; // la deformación ocurre en el shader: la esfera de la malla no vale
    malla.visible = false;
    this.escena.add(malla);
    return { datos, malla, hover: { v: 0 }, entrada: { x: 0 }, alfa: { v: 1 }, texturas: [], overlay: null, video: null, cintas: null };
  }

  // ---------- Carga ----------

  /** Prepara las texturas de todas las tarjetas. Siempre termina: hay tiempo máximo de respaldo. */
  async cargar(): Promise<void> {
    this.colores = leerColoresN3();
    try {
      await Promise.race([document.fonts.load(`600 16px ${this.colores.fuente}`), esperar(1500)]);
    } catch {
      // sin la fuente se dibuja con la de respaldo
    }
    await Promise.all(this.cartas.map((c, i) => this.cargarCarta(c, i)));
    this.sucio = true;
  }

  /** Dibuja (o vuelve a dibujar) el título y el disco de una tarjeta al tamaño que tiene ahora. */
  private hacerOverlay(c: Carta, i: number): void {
    const u = c.malla.material.uniforms;
    const dpr = Math.min(this.renderer.getPixelRatio(), 2);
    const r = this.pista.rects[i];
    const anterior: THREE.Texture | null = c.overlay;
    const nuevo = textura(
      dibujarOverlay(
        { ancho: r.ancho, alto: r.alto, rem: this.pista.rem, dpr, columna: this.pista.modo === 'columna' },
        this.colores,
        c.datos.titulo,
        c.datos.slug === null,
      ),
    );
    c.overlay = nuevo;
    u.u_overlay.value = nuevo;
    anterior?.dispose();
  }

  private async cargarCarta(c: Carta, i: number): Promise<void> {
    const u = c.malla.material.uniforms;
    const r = this.pista.rects[i];
    this.hacerOverlay(c, i);

    if (c.datos.slug === null || !c.datos.img) {
      // «Próximamente»: fondo oscuro sin recorte (la textura cubre el plano entero)
      const fondo = textura(dibujarFondo(this.colores.oscuro));
      c.texturas.push(fondo);
      u.u_map.value = fondo;
      u.u_mapAspect.value = r.ancho / r.alto;
      return;
    }

    const img = c.datos.img;
    if (!(img.complete && img.naturalWidth > 0)) {
      await Promise.race([
        new Promise<void>((listo) => {
          img.addEventListener('load', () => listo(), { once: true });
          img.addEventListener('error', () => listo(), { once: true });
        }),
        esperar(TIEMPO_MAX_CARGA_MS),
      ]);
    }
    if (this.destruido) return;
    if (img.naturalWidth > 0) {
      const t = textura(img);
      c.texturas.push(t);
      u.u_map.value = t;
      u.u_mapAspect.value = img.naturalWidth / img.naturalHeight;
    } else {
      const fondo = textura(dibujarFondo(this.colores.oscuro));
      c.texturas.push(fondo);
      u.u_map.value = fondo;
    }
    if (c.datos.video) this.cargarVideo(c);
  }

  /** Portada en video: si falla o no llega a tiempo, se queda la imagen. */
  private cargarVideo(c: Carta): void {
    const url = c.datos.video;
    if (!url) return;
    // El original y su copia en el bucle (T46) comparten el video y su textura: se decodifica y se sube una vez
    let compartido = this.videos.get(url);
    if (!compartido) {
      const nuevo = document.createElement('video');
      nuevo.muted = true;
      nuevo.loop = true;
      nuevo.playsInline = true;
      nuevo.preload = 'auto';
      nuevo.src = url;
      compartido = { video: nuevo, textura: null };
      this.videos.set(url, compartido);
    }
    const { video } = compartido;
    c.video = video;
    const u = c.malla.material.uniforms;
    const ponerTextura = () => {
      if (this.destruido || c.video !== video || !compartido) return;
      if (!compartido.textura) {
        compartido.textura = new THREE.VideoTexture(video);
        compartido.textura.colorSpace = THREE.NoColorSpace;
      }
      c.texturas.push(compartido.textura);
      u.u_map.value = compartido.textura;
      if (video.videoWidth > 0) u.u_mapAspect.value = video.videoWidth / video.videoHeight;
      void video.play().catch(() => undefined);
      this.sucio = true;
    };
    if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) ponerTextura();
    else video.addEventListener('canplay', ponerTextura, { once: true });
    video.addEventListener('error', () => {
      c.video = null; // la imagen de portada ya está puesta
    });
  }

  /** Hay un video reproduciéndose en alguna tarjeta: hay que dibujar cada cuadro. */
  get hayVideo(): boolean {
    return this.cartas.some((c) => c.video !== null && !c.video.paused);
  }

  // ---------- Medidas ----------

  /** Ajusta cámara, piso y render targets al tamaño de la ventana. */
  ajustar(): void {
    const ww = this.pista.ancho;
    const wh = this.pista.alto;
    const columna = this.pista.modo === 'columna';
    this.camara.aspect = ww / wh;
    this.camara.updateProjectionMatrix();
    this.camara.updateMatrixWorld(true);
    this.H = SEMIALTO;
    this.W = this.H * (ww / wh);
    this.uW.value = this.W;
    this.uBulgeH.value = this.H;
    const r = this.pista.rects[0];
    const abajoPx = r && r.alto > 0 ? r.arriba + r.alto : wh * 0.7175;
    const yAbajo = ((wh / 2 - abajoPx) / (wh / 2)) * this.H;
    this.piso.ajustar(this.W, this.H, yAbajo, ww, wh, this.renderer.getPixelRatio());
    if (columna) {
      this.veloObjetivo = this.iniciado ? 1 : 0;
      if (this.iniciado && this.reducido()) this.veloAlfa = 1;
    } else {
      this.veloObjetivo = 0;
      this.veloAlfa = 0;
      this.uBulgeA.value = 0;
      if (this.iniciado) this.piso.aparicion.v = 1;
    }
    this.ajustarRT();
    // Con las texturas ya cargadas, el título y el disco se rehacen al nuevo tamaño de las tarjetas
    if (this.iniciado) this.cartas.forEach((c, i) => this.hacerOverlay(c, i));
    this.sucio = true;
  }

  private ajustarRT(): THREE.WebGLRenderTarget {
    this.renderer.getDrawingBufferSize(this.tam);
    const ancho = Math.max(1, this.tam.x);
    const alto = Math.max(1, this.tam.y);
    this.uRes.value.set(ancho, alto);
    if (!this.mundoRT) {
      this.mundoRT = new THREE.WebGLRenderTarget(ancho, alto, { samples: MUESTRAS, depthBuffer: false });
    } else if (this.mundoRT.width !== ancho || this.mundoRT.height !== alto) {
      this.mundoRT.setSize(ancho, alto);
    }
    return this.mundoRT;
  }

  private asegurarPase(rt: THREE.WebGLRenderTarget) {
    if (this.pase) return this.pase;
    const geometria = new THREE.PlaneGeometry(2, 2);
    const material = new THREE.ShaderMaterial({
      uniforms: { tMundo: { value: rt.texture } },
      vertexShader: PASE_VERTEX,
      fragmentShader: PASE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    const malla = new THREE.Mesh(geometria, material);
    malla.frustumCulled = false;
    const escena = new THREE.Scene();
    escena.add(malla);
    this.pase = { escena, camara: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), geometria, material };
    return this.pase;
  }

  // ---------- Cuadro ----------

  /** Avanza el fundido del velo en columna (K7: rapidez 8/s). Devuelve true si cambió. */
  avanzarVelo(dt: number): boolean {
    if (this.veloAlfa === this.veloObjetivo) return false;
    if (this.reducido()) {
      this.veloAlfa = this.veloObjetivo;
    } else {
      const paso = 1 - Math.exp(-VELO_RAPIDEZ * Math.min(Math.max(dt, 0.001), 0.25));
      this.veloAlfa += (this.veloObjetivo - this.veloAlfa) * paso;
      if (Math.abs(this.veloObjetivo - this.veloAlfa) < 0.001) this.veloAlfa = this.veloObjetivo;
    }
    this.sucio = true;
    return true;
  }

  /** Pone la pose y los uniformes de cada tarjeta a partir de la pista, la velocidad |V| y el abultamiento A. */
  actualizar(velocidad: number, abultamiento = 0): void {
    const ww = this.pista.ancho;
    const wh = this.pista.alto;
    const columna = this.pista.modo === 'columna';
    const vuelo = this.vuelo;
    this.uV.value = columna ? 0 : (vuelo ? vuelo.velocidad0 : velocidad) * INTENSIDAD_SCROLL;
    // En columna la pieza arranca con el abultamiento que tenga y llega plana a la portada (T50): baja con el progreso
    this.uBulgeA.value = columna ? abultamiento * (vuelo ? 1 - vuelo.p : 1) : 0;
    if (columna) {
      this.piso.malla.visible = false;
    } else {
      this.piso.sincronizar();
    }
    this.veloMat.uniforms.u_alfa.value = this.veloAlfa;
    this.veloMalla.visible = columna && this.veloAlfa > 0.001;
    // Esquina: 2 rem en cinta, 1,5 rem en columna (K1 de T40); las mismas cifras usa el regreso del N4 (medidas.ts)
    const esquinaRem = columna ? ESQUINA_COLUMNA_REM : ESQUINA_CINTA_REM;
    for (let i = 0; i < this.cartas.length; i++) {
      const c = this.cartas[i];
      const volando = vuelo !== null && vuelo.indice === i;
      const base = this.pista.rects[i];
      const r: RectTarjeta = volando && vuelo ? vuelo.rect() : { izq: base.izq + c.entrada.x, arriba: base.arriba, ancho: base.ancho, alto: base.alto };
      // En cinta se estacionan fuera de ±0,5 ventanas en x (K19); en columna, fuera de ±0,25 alto en y (K9 de T40)
      const visible =
        volando ||
        (columna ? r.arriba + r.alto > -0.25 * wh && r.arriba < 1.25 * wh : r.izq + r.ancho > -0.5 * ww && r.izq < 1.5 * ww);
      c.malla.visible = visible && c.alfa.v > 0.001;
      if (c.cintas) for (const m of c.cintas.obra.mallas) m.visible = c.malla.visible;
      if (!visible) continue;
      const cx = ((r.izq + r.ancho / 2 - ww / 2) / (ww / 2)) * this.W;
      const cy = ((wh / 2 - (r.arriba + r.alto / 2)) / (wh / 2)) * this.H;
      const sx = (r.ancho / ww) * 2 * this.W;
      const sy = (r.alto / wh) * 2 * this.H;
      c.malla.position.set(cx, cy, 0);
      c.malla.scale.set(sx, sy, 1);
      c.malla.renderOrder = volando ? 5 : 0;
      const u = c.malla.material.uniforms;
      const p = volando && vuelo ? vuelo.p : 0;
      const factorCinta = columna ? 0 : 1 - p;
      u.u_size.value.set(sx, sy);
      u.u_planeAspect.value = r.ancho / r.alto;
      u.u_corner.value = (esquinaRem * this.pista.rem * (1 - p)) / r.alto;
      u.u_dent.value = HUECO_HOVER * sy;
      u.u_hover.value = columna ? 0 : c.hover.v;
      u.u_sheetP.value = factorCinta;
      u.u_shade.value = factorCinta;
      u.u_scrim.value = c.datos.slug ? 1 - p : 0;
      u.u_overlayA.value = 1 - p;
      u.u_alpha.value = volando ? 1 : c.alfa.v;
      if (c.cintas) {
        // La cinta copia la pose de su tarjeta: centro, tamaño, hueco del hover y apagado
        const uc = c.cintas.u;
        (uc.u_centro.value as THREE.Vector2).set(cx, cy);
        (uc.u_size.value as THREE.Vector2).set(sx, sy);
        uc.u_escala.value = sy / ALTO_TARJETA;
        uc.u_hover.value = columna ? 0 : c.hover.v;
        uc.u_dent.value = HUECO_HOVER * sy;
        uc.u_sheetP.value = factorCinta;
        uc.u_alpha.value = u.u_alpha.value;
      }
    }
  }

  /** Dibuja el mundo: reflejo del piso a 1/10, escena al render target de 4 muestras y copia a pantalla. */
  dibujar(): void {
    const renderer = this.renderer;
    if (this.destruido || !this.iniciado) return;
    this.sucio = false;
    const rt = this.ajustarRT();
    const pase = this.asegurarPase(rt);
    if (this.pista.modo !== 'columna' && this.piso.visible) this.piso.dibujarReflejo(renderer, this.escena, this.camara);
    renderer.setRenderTarget(rt);
    renderer.render(this.escena, this.camara);
    renderer.setRenderTarget(null);
    renderer.render(pase.escena, pase.camara);
  }

  // ---------- Animaciones ----------

  /**
   * Entrada de K19: en cinta las tarjetas llegan desde ±0,5 ventanas; en columna entran con fundido
   * escalonado desde el centro vertical, sin piso y con el velo entrando (K7).
   * `quieta` es la tarjeta que acaba de volar de regreso desde el caso: se queda en su sitio.
   */
  entrar(quieta = -1): Promise<void> {
    const ww = this.pista.ancho;
    const wh = this.pista.alto;
    const columna = this.pista.modo === 'columna';
    this.iniciado = true;
    if (columna) {
      this.piso.aparicion.v = 1;
      this.veloObjetivo = 1;
      if (this.reducido()) {
        this.veloAlfa = 1;
        this.sucio = true;
        return Promise.resolve();
      }
      const orden = this.cartas
        .map((_, i) => ({ i, d: Math.abs(this.pista.rects[i].arriba + this.pista.rects[i].alto / 2 - wh / 2) }))
        .filter(({ i }) => i !== quieta)
        .sort((a, b) => a.d - b.d);
      return new Promise<void>((listo) => {
        if (orden.length === 0) {
          this.sucio = true;
          listo();
          return;
        }
        orden.forEach(({ i }, lugar) => {
          const c = this.cartas[i];
          c.alfa.v = 0;
          gsap.to(c.alfa, {
            v: 1,
            duration: ENTRADA_COLUMNA_DURACION,
            delay: ENTRADA_ESCALONADO * lugar,
            ease: 'power1.out',
            onUpdate: () => {
              this.sucio = true;
            },
            onComplete: lugar === orden.length - 1 ? listo : undefined,
          });
        });
        this.sucio = true;
      });
    }
    if (this.reducido()) {
      // Sin entrada: todo queda en su sitio de una vez
      this.piso.aparicion.v = 1;
      this.sucio = true;
      return Promise.resolve();
    }
    gsap.to(this.piso.aparicion, {
      v: 1,
      duration: PISO_ENTRADA.duracion,
      delay: PISO_ENTRADA.retraso,
      ease: 'power2.out',
      onUpdate: () => {
        this.sucio = true;
      },
    });
    const orden = this.cartas
      .map((_, i) => ({ i, d: Math.abs(this.pista.rects[i].izq + this.pista.rects[i].ancho / 2 - ww / 2) }))
      .filter(({ i }) => i !== quieta)
      .sort((a, b) => a.d - b.d);
    return new Promise<void>((listo) => {
      if (orden.length === 0) {
        this.sucio = true;
        listo();
        return;
      }
      orden.forEach(({ i }, lugar) => {
        const c = this.cartas[i];
        const r = this.pista.rects[i];
        const signo = r.izq + r.ancho / 2 < ww / 2 ? -1 : 1;
        c.entrada.x = signo * 0.5 * ww;
        gsap.to(c.entrada, {
          x: 0,
          duration: ENTRADA_DURACION,
          delay: ENTRADA_ARRANQUE + ENTRADA_ESCALONADO * lugar,
          ease: 'expo.out',
          onUpdate: () => {
            this.sucio = true;
          },
          onComplete: lugar === orden.length - 1 ? listo : undefined,
        });
      });
      this.sucio = true;
    });
  }

  /** La pieza bajo el puntero se ahueca (K11); -1 para ninguna. */
  ponerHover(indice: number): void {
    if (indice === this.hoverActual || this.reducido()) return;
    const anterior = this.hoverActual;
    this.hoverActual = indice;
    const mover = (c: Carta, v: number) =>
      gsap.to(c.hover, {
        v,
        duration: DURACION_HOVER,
        ease: 'expo.out',
        overwrite: true,
        onUpdate: () => {
          this.sucio = true;
        },
      });
    if (anterior >= 0) mover(this.cartas[anterior], 0);
    if (indice >= 0) mover(this.cartas[indice], 1);
  }

  get volando(): boolean {
    return this.vuelo !== null;
  }

  get vueloTerminado(): boolean {
    return this.vuelo?.terminado === true;
  }

  /** Progreso 0..1 del vuelo (con la curva «ro»); 0 si no hay vuelo. */
  get progresoVuelo(): number {
    return this.vuelo?.p ?? 0;
  }

  /**
   * Entrega la textura de la pieza que aterrizó para que el caso la dibuje sin un cuadro negro: sale
   * de la tarjeta (ya no se libera con ella) y su dueño pasa a ser quien la reciba. Null si la pieza
   * no tiene una imagen ya cargada (o es un video): el caso carga la suya.
   */
  entregarRelevo(indice: number): RelevoVuelo | null {
    const c = this.cartas[indice];
    const img = c?.datos.img;
    if (!c || !img || img.naturalWidth === 0) return null;
    const tex = c.malla.material.uniforms.u_map.value;
    if (!(tex instanceof THREE.Texture) || tex instanceof THREE.VideoTexture) return null;
    const i = c.texturas.indexOf(tex);
    if (i < 0) return null;
    c.texturas.splice(i, 1);
    return { textura: tex, fuente: img.currentSrc || img.src, aspecto: img.naturalWidth / img.naturalHeight };
  }

  /** Inicia el vuelo de la tarjeta `indice` hasta `destino` (px CSS). */
  volar(indice: number, destino: RectTarjeta, velocidad: number): void {
    if (this.vuelo) return;
    const base = this.pista.rects[indice];
    const c = this.cartas[indice];
    const origen: RectTarjeta = { izq: base.izq + c.entrada.x, arriba: base.arriba, ancho: base.ancho, alto: base.alto };
    this.ponerHover(-1);
    this.vuelo = new Vuelo(indice, origen, destino, velocidad);
    // Lo demás se apaga: tarjetas en 0,3 s y piso en 0,45 s (power1.out)
    const marcar = () => {
      this.sucio = true;
    };
    this.cartas.forEach((otra, i) => {
      if (i === indice) return;
      gsap.to(otra.alfa, { v: 0, duration: APAGADO_TARJETAS, ease: 'power1.out', onUpdate: marcar });
    });
    gsap.to(this.piso.aparicion, { v: 0, duration: APAGADO_PISO, ease: 'power1.out', overwrite: true, onUpdate: marcar });
    this.vuelo.iniciar(() => {
      this.sucio = true;
    });
    this.sucio = true;
  }

  /** Cancela el vuelo y deja la cinta como estaba. */
  cancelarVuelo(): void {
    if (!this.vuelo) return;
    this.vuelo.cancelar();
    this.vuelo = null;
    const marcar = () => {
      this.sucio = true;
    };
    for (const c of this.cartas) {
      gsap.to(c.alfa, { v: 1, duration: APAGADO_TARJETAS, ease: 'power1.out', overwrite: true, onUpdate: marcar });
    }
    gsap.to(this.piso.aparicion, { v: 1, duration: APAGADO_PISO, ease: 'power1.out', overwrite: true, onUpdate: marcar });
    this.sucio = true;
  }

  dispose(): void {
    this.destruido = true;
    this.vuelo?.cancelar();
    for (const c of this.cartas) {
      gsap.killTweensOf([c.hover, c.entrada, c.alfa]);
      c.malla.material.dispose();
      c.cintas?.obra.dispose();
      for (const t of c.texturas) t.dispose();
      c.overlay?.dispose();
      if (c.video) {
        c.video.pause();
        c.video.removeAttribute('src');
        c.video.load();
        c.video = null;
      }
    }
    gsap.killTweensOf(this.piso.aparicion);
    this.geometria.dispose();
    this.veloGeo.dispose();
    this.veloMat.dispose();
    this.vacia.dispose();
    this.piso.dispose();
    if (this.pase) {
      this.pase.geometria.dispose();
      this.pase.material.dispose();
      this.pase = null;
    }
    this.mundoRT?.dispose();
    this.mundoRT = null;
  }
}

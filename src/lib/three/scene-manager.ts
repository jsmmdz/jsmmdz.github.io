/**
 * Gestor de escena Three.js: el renderer, el reloj único y el menú circular (N2).
 *
 * Una escena persistente en #webgl-canvas-container:
 * - N2 (Aikawa): el cilindro de tarjetas de vidrio, dibujado directo a pantalla, sin antialias.
 * - N3 (Landberg): el mundo de la disciplina vive en `lib/three/n3/` (la cinta, el piso y el vuelo);
 *   aquí solo se monta, se le da el reloj y se desmonta. No se cambia nada del N2 para eso.
 * - N4 (caso de estudio): la foto, las cortinas y los cristales del caso viven en `lib/three/n4/`; los
 *   dibuja el controlador del caso (`lib/n4/caso.ts`) con su propio paso del reloj único. Aquí solo se
 *   monta y se desmonta. Mientras la pieza todavía vuela del N3 al N4 conviven los dos mundos: el N3 se
 *   suelta al aterrizar.
 * - Un solo reloj: gsap.ticker mueve el render (y Lenis, en el home); no hay rAF propio.
 * - Antialias por nivel (D4): el contexto se crea sin antialias (N2, como Aikawa) y el mundo N3 se
 *   dibuja en un render target de 4 muestras que se copia a pantalla (como Landberg).
 * - Sin hex suelto: colores tomados de tokens CSS o rgb().
 * - El ratón en el N2 (pulido del 2026-10-03, calcado de Aikawa): el cilindro se inclina, el vidrio se
 *   ilumina alrededor del cursor y el titular, dibujado en WebGL, se deforma con un fluido y toma un filo de
 *   arcoíris. Todo corre en este mismo reloj y solo dibuja mientras algo se mueve.
 */
import * as THREE from 'three';
import gsap from 'gsap';
import { tomarRegreso } from '@/lib/navigation/vuelo';
import type { CasoN4 } from '@/lib/n4/caso';
import { N2_CAMARA_DISTANCIA, N2_CILINDRO_RADIO, N2_MAYUSCULA_SOBRE_ANCHO } from '@/lib/n2/config';
import { N2_CILINDRO_MONTA, N2_DEDO, N2_TABLET_DESDE, N2_TITULAR_ARRIBA, modoN2 } from '@/lib/unidad';
import type { N2TarjetasManager, UniformesRaton } from './n2-tarjetas';
import { ajustarCamaraN2 } from './n2/camara-unidad';
import { FluidoN2 } from './n2/fluido';
import { TitularN2 } from './n2/titular';
import type { ControladorN3, EntradaControlador } from './n3/controlador';
import type { MundoN4 } from './n4/mundo';

/** Cada cuántos grados se muestrea el borde de una tapa del cilindro para hallar su silueta. */
const PASO_SILUETA_GRADOS = 15;
/** Cuánto se sube la tapa (unidades de la escena) para medir cuántos píxeles baja el borde alto. */
const PASO_ALINEAR_UNIDADES = 0.01;

// La inclinación con el ratón de Aikawa (rad) y cuánto tarda en seguirlo: 1 − e^(−3,2·dt)
const INCLINACION = { x: 0.075, y: 0.15, z: 0.035 };
const SEGUIR_INCLINACION = 3.2;
// El centro de la luz del ratón sigue al cursor con lerp 0,08 por cuadro a 60 fps
const SEGUIR_LUZ = 0.08;
// El cilindro se inclina sobre su centro, no sobre el origen del grupo
const PIVOTE_N2 = new THREE.Vector3(0, 0.2, 0);

export interface N2DisciplinaItem {
  slug: string;
  nombre: string;
  orden: number;
  texturaSrc: string;
  posterSrc: string;
  tieneMundo: boolean;
}

export class ThreeSceneManager {
  private container: HTMLElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private relojActivo: boolean = false;
  // Movimiento reducido: se lee una vez y se escucha su cambio, no en cada cuadro
  private mqReducido: MediaQueryList | null = null;
  private reducido: boolean = false;
  private isDisposed: boolean = false;
  private isPaused: boolean = false;
  private isN3Active: boolean = false;
  // El mundo de la disciplina (N3) y su montaje en curso
  private n3: ControladorN3 | null = null;
  private montajeN3: number = 0;
  // El N3 espera a soltarse hasta que su pieza termine de volar al caso (la página N4 ya montó)
  private n3SoltarAlTerminar: boolean = false;
  // El medio del caso (N4)
  private mundoN4: MundoN4 | null = null;
  private montajeN4: number = 0;

  // Estado y objetos de N2 (Menú circular Aikawa)
  private n2IsActive: boolean = false;
  private n2Camera: THREE.PerspectiveCamera | null = null;
  private n2Group: THREE.Group | null = null;
  private n2CylinderGroup: THREE.Group | null = null;
  private n2TarjetasManager: N2TarjetasManager | null = null;
  private n2TarjetasCargando: boolean = false;
  private n2CurrentAngle: number = 0;
  private n2TargetAngle: number = 0;
  private n2AnimStartTime: number = 0;
  private n2AnimStartAngle: number = 0;
  private n2IsAnimating: boolean = false;
  private n2OnSettledCallback: (() => void) | null = null;
  private n2TouchFollow: boolean = false;
  private n2TouchReleased: boolean = false;
  private n2SnapTimer: number | null = null;
  private n2SnapAnim: {
    inicio: number;
    desde: number;
    hasta: number;
    duracion: number;
    alTerminar?: () => void;
  } | null = null;
  private n2RingToCylinderAnimating: boolean = false;
  private n2RingAnimStartTime: number = 0;
  private n2RingAnimDuration: number = 1600;

  // El ratón en el N2: posición en px CSS (null hasta que se mueve; solo ratón, no dedo)
  private raton: { x: number; y: number } | null = null;
  private inclinacion = { x: 0, y: 0, z: 0 };
  private inclinacionEscrita = '';
  private readonly uniformesRaton: UniformesRaton = {
    uRaton: { value: new THREE.Vector2(0.5, 0.5) },
    uRatonActivo: { value: 0 },
    uResolucion: { value: new THREE.Vector2(1, 1) },
    uDpr: { value: 1 },
  };
  // La luz salta al cursor la primera vez (no viaja desde el centro de la pantalla)
  private luzSinPosicion: boolean = true;
  private titularN2: TitularN2 | null = null;
  private fluidoN2: FluidoN2 | null = null;
  private ultimoCuadro: number = 0;
  private pivoteTemp: THREE.Vector3 = new THREE.Vector3();

  private tempVec: THREE.Vector3 = new THREE.Vector3();
  private onContextLostCallback?: () => void;
  private eventsAttached: boolean = false;
  private needsRender: number = 3;

  public requestRender(frames: number = 3): void {
    this.needsRender = Math.max(this.needsRender, frames);
  }

  private iniciarReloj(): void {
    if (this.relojActivo) return;
    this.relojActivo = true;
    // Sin suavizado de lag: el tiempo de la animación sale de performance.now(), no del ticker
    gsap.ticker.lagSmoothing(0);
    gsap.ticker.add(this.tick);
  }

  private detenerReloj(): void {
    if (!this.relojActivo) return;
    this.relojActivo = false;
    gsap.ticker.remove(this.tick);
  }

  private tick = (): void => {
    this.animate(performance.now());
  };

  private ensureRenderer(container: HTMLElement): boolean {
    this.container = container;
    this.isDisposed = false;
    this.isPaused = false;
    this.attachEvents();
    this.iniciarReloj();

    if (this.renderer && container.contains(this.renderer.domElement)) {
      return true;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    try {
      let canvas = container.querySelector('canvas') as HTMLCanvasElement | null;
      if (!canvas) {
        canvas = document.createElement('canvas');
        container.innerHTML = '';
        container.appendChild(canvas);
      }

      // Los atributos del contexto se fijan aquí y en ningún otro lugar: nada llama a getContext
      // antes (un getContext previo crearía el contexto con antialias y esto se ignoraría).
      if (!this.renderer) {
        this.renderer = new THREE.WebGLRenderer({
          canvas,
          antialias: false,
          alpha: true,
          powerPreference: 'high-performance',
        });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.setSize(width, height);
      }

      canvas.style.display = 'block';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.pointerEvents = 'auto';

      if (!this.scene) {
        this.scene = new THREE.Scene();
        this.scene.fog = null;
      }

      if (!this.n2Camera) {
        this.n2Camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
        ajustarCamaraN2(this.n2Camera, width, height);
        this.n2Camera.position.set(0, 0.25, N2_CAMARA_DISTANCIA); // pulido: más cerca, el cilindro ocupa ≈ 40 % del alto como en aikawa-05
        this.n2Camera.lookAt(0, 0.12, 0);
      }

      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        if (this.onContextLostCallback) this.onContextLostCallback();
      });

      return true;
    } catch {
      return false;
    }
  }

  /**
   * Monta el mundo de la disciplina (N3) sobre el canvas persistente. Devuelve el controlador o null
   * si no hay WebGL (el llamador cae al respaldo DOM). Las texturas cargan y la entrada corre sola:
   * el controlador declara `data-listo` cuando termina.
   */
  public async montarN3(
    container: HTMLElement,
    entrada: Omit<EntradaControlador, 'reducido' | 'regresoDe' | 'alTerminarVuelo'>,
    onContextLost?: () => void,
  ): Promise<ControladorN3 | null> {
    this.onContextLostCallback = onContextLost;
    this.desmontarN3();
    const turno = this.montajeN3;
    if (!this.ensureRenderer(container) || !this.renderer) return null;

    // Este contexto dibuja ahora el mundo N3 y no el cilindro de N2
    this.n2IsActive = false;
    if (this.n2Group) this.n2Group.visible = false;
    this.renderer.setClearColor(0x000000, 1);
    this.desmontarN4();

    const { ControladorN3 } = await import('./n3/controlador');
    // El visitante se fue mientras cargaba el módulo: no se monta nada
    if (turno !== this.montajeN3 || this.isDisposed || !this.renderer) return null;
    let controlador: ControladorN3;
    try {
      controlador = new ControladorN3(this.renderer, {
        ...entrada,
        // Si se viene de un caso, su pieza volvió volando: queda quieta en su sitio
        regresoDe: tomarRegreso(),
        reducido: () => this.reducido,
        alTerminarVuelo: () => this.alTerminarVueloN3(),
      });
    } catch {
      return null;
    }
    this.n3 = controlador;
    this.isN3Active = true;
    this.resume();
    void controlador.iniciar();
    return controlador;
  }

  /** Suelta el mundo N3 (listeners, tweens y recursos de GPU). */
  public desmontarN3(): void {
    this.montajeN3++;
    this.n3SoltarAlTerminar = false;
    if (this.n3) {
      this.n3.destruir();
      this.n3 = null;
    }
    this.isN3Active = false;
  }

  /**
   * Al irse de la página del mundo: si la pieza todavía vuela al caso, el mundo sigue vivo hasta que
   * aterrice (dibuja el vuelo sobre la página del caso, que ya montó); si no, se suelta ya.
   */
  public soltarN3(): void {
    if (this.n3?.vueloPendiente) {
      this.n3SoltarAlTerminar = true;
      return;
    }
    this.desmontarN3();
  }

  /** La pieza aterrizó y su textura ya se entregó al caso: si la página del mundo ya se fue, se suelta. */
  private alTerminarVueloN3(): void {
    if (this.n3SoltarAlTerminar) this.desmontarN3();
  }

  /**
   * Monta el mundo del caso (N4) sobre el canvas persistente. Devuelve false si no hay WebGL (el caso
   * cae al respaldo DOM). Si la pieza todavía vuela desde el N3, ese mundo sigue dibujándola y el caso
   * espera su relevo antes de dibujar.
   */
  public async montarN4(container: HTMLElement, caso: CasoN4, onContextLost?: () => void): Promise<boolean> {
    this.onContextLostCallback = onContextLost;
    this.desmontarN4();
    const turno = this.montajeN4;
    if (!this.ensureRenderer(container) || !this.renderer) return false;

    this.n2IsActive = false;
    if (this.n2Group) this.n2Group.visible = false;
    if (!this.n3?.volando) this.desmontarN3();
    this.renderer.setClearColor(0x000000, 1);

    const { MundoN4 } = await import('./n4/mundo');
    // El visitante se fue mientras cargaba el módulo: no se monta nada
    if (turno !== this.montajeN4 || this.isDisposed || !this.renderer) return false;
    let mundo: MundoN4;
    try {
      mundo = new MundoN4(
        this.renderer,
        caso.imagenesDeMedios.map((img) => ({ img })),
        caso.configMundo(),
      );
    } catch {
      return false;
    }
    this.mundoN4 = mundo;
    this.resume();
    caso.adjuntarMundo(mundo);
    return true;
  }

  /** Suelta el mundo del caso (texturas, render targets y geometrías). */
  public desmontarN4(): void {
    this.montajeN4++;
    if (this.mundoN4) {
      this.mundoN4.dispose();
      this.mundoN4 = null;
    }
  }

  public setupN2Menu(
    container: HTMLElement,
    disciplinas: N2DisciplinaItem[],
    initialSlug: string = 'web',
    onSettled?: () => void
  ): boolean {
    if (!this.ensureRenderer(container)) {
      return false;
    }

    this.setN2Active(true);

    if (!this.n2Group && this.scene) {
      this.n2Group = new THREE.Group();
      this.n2CylinderGroup = new THREE.Group();
      this.n2CylinderGroup.position.set(0, 0.2, 0); // pulido: sobre la base del titular (aikawa-05)
      this.n2Group.add(this.n2CylinderGroup);
      this.scene.add(this.n2Group);
    }
    if (!this.titularN2 && this.n2Group) {
      this.titularN2 = new TitularN2();
      this.n2Group.add(this.titularN2.malla);
    }
    if (!this.fluidoN2 && this.renderer) {
      try {
        this.fluidoN2 = new FluidoN2(this.renderer);
        this.fluidoN2.redimensionar(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
      } catch {
        this.fluidoN2 = null; // sin texturas de media precisión: el titular queda sin fluido
      }
    }

    const initialIdx = disciplinas.findIndex((d) => d.slug === initialSlug);
    const targetDeg = (initialIdx >= 0 ? initialIdx : 0) * 72;
    this.n2CurrentAngle = targetDeg;
    this.n2TargetAngle = targetDeg;
    this.n2IsAnimating = false;
    this.n2OnSettledCallback = onSettled || null;

    const hash = typeof window !== 'undefined' ? window.location.hash.slice(1) : '';
    if (document.body?.dataset.currentLevel === 'N2' || /^(web|motion|3d|videojuegos|editorial|disciplinas)$/.test(hash)) {
      this.setCylinderFormedImmediate();
    } else {
      this.prepareRingInitialState();
    }

    this.syncN2Angle();
    this.requestRender(4);

    // Pulido (auditoría T27 · E2): las tarjetas de vidrio se cargan y compilan sin bloquear. Si
    // quien llama esperara esta carga, el control del menú no respondería mientras compilan los
    // shaders (segundos en un equipo lento) y los clics en las flechas se perdían.
    if (this.n2TarjetasManager) {
      this.n2TarjetasManager.resetToReposo();
    } else {
      void this.cargarTarjetasN2(disciplinas);
    }
    return true;
  }

  private async cargarTarjetasN2(disciplinas: N2DisciplinaItem[]): Promise<void> {
    if (this.n2TarjetasCargando || !this.n2CylinderGroup || !this.renderer) return;
    this.n2TarjetasCargando = true;
    const { N2TarjetasManager } = await import('./n2-tarjetas');
    this.n2TarjetasCargando = false;
    if (this.isDisposed || this.n2TarjetasManager || !this.n2CylinderGroup || !this.renderer) return;
    this.n2TarjetasManager = new N2TarjetasManager(this.n2CylinderGroup, { raton: this.uniformesRaton });
    this.n2TarjetasManager.setupCards(disciplinas, this.renderer, (frames) => {
      this.requestRender(frames);
    });
    this.n2TarjetasManager.ordenarProfundidad(this.n2CurrentAngle);
    if (this.scene && this.n2Camera) {
      this.renderer.compile(this.scene, this.n2Camera);
    }
    this.requestRender(5);
  }

  private syncN2Angle(): void {
    if (this.n2CylinderGroup) {
      this.n2CylinderGroup.rotation.y = -THREE.MathUtils.degToRad(this.n2CurrentAngle);
    }
    this.n2TarjetasManager?.ordenarProfundidad(this.n2CurrentAngle);
    // Se escribe solo si el ángulo, redondeado como se publica, cambió: con el cilindro quieto no se toca el DOM
    const angulo = this.n2CurrentAngle.toFixed(2);
    const actN2 = document.getElementById('act-n2');
    if (actN2 && actN2.dataset.angulo !== angulo) actN2.dataset.angulo = angulo;
  }

  public updateCylinderBoundingBox(): void {
    if (!this.n2Camera || !this.container) return;
    if (this.n2TarjetasManager?.getIsExitAnimating()) {
      this.n2TarjetasManager.updateActiveCardBoundingBox(this.n2Camera, this.container);
      return;
    }
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    ajustarCamaraN2(this.n2Camera, width, height);
    // `lookAt` no actualiza la matriz inversa que usa `project`: hasta el primer cuadro dibujado vale la identidad, y la
    // alineación del cilindro y `data-cilindro` se calculaban con una cámara que no era la que se dibuja (E2). Solo en
    // vertical: en los demás modos `data-cilindro` no cambia (T27 mide con él y lo calibró con ese valor; ver la entrega)
    if (modoN2(width, height) === 'vertical') this.n2Camera.updateMatrixWorld();

    const scaleY = this.n2CylinderGroup?.scale.y ?? 1;
    const R = N2_CILINDRO_RADIO;
    const H = 0.95 * scaleY;

    // En vertical (T41), el cilindro se alinea para montar N2_CILINDRO_MONTA sobre el pie de «PORTAFOLIO»
    if (this.n2CylinderGroup) {
      if (modoN2(width, height) === 'vertical' && !this.n2RingToCylinderAnimating && scaleY > 0.99) {
        const tablet = width >= N2_TABLET_DESDE;
        const arribaFrac = tablet ? N2_TITULAR_ARRIBA.tablet : N2_TITULAR_ARRIBA.celular;
        const montaFrac = tablet ? N2_CILINDRO_MONTA.tablet : N2_CILINDRO_MONTA.celular;
        const mayusculaPx = N2_MAYUSCULA_SOBRE_ANCHO * width;
        const targetTopPx = arribaFrac * height + (1 - montaFrac) * mayusculaPx;
        let yC = this.n2CylinderGroup.position.y;
        // Se alinea el borde más alto de la silueta, no el punto de arriba de adelante. El error de E2 no era qué borde
        // queda más alto (medido con la cámara viva a 390 × 844, el de adelante, 308,5 px, queda sobre el de atrás,
        // 352,9 px) sino la matriz de la cámara sin actualizar, que se arregla arriba con `updateMatrixWorld()`. El borde
        // de la tapa es un círculo y se muestrea entero (360°) para no depender de cuál de sus puntos quede más alto.
        const camara = this.n2Camera;
        const bordeAltoPx = (yTapa: number): number => {
          let masAlto = Infinity;
          for (let a = 0; a < 360; a += PASO_SILUETA_GRADOS) {
            const rad = (a * Math.PI) / 180;
            this.tempVec.set(R * Math.sin(rad), yTapa, R * Math.cos(rad)).project(camara);
            masAlto = Math.min(masAlto, (-this.tempVec.y * 0.5 + 0.5) * height);
          }
          return masAlto;
        };
        // Newton con la pendiente medida: el borde más alto está a otra profundidad que el de adelante, así que la
        // equivalencia px/unidad no es la del frente
        for (let iter = 0; iter < 5; iter++) {
          const topPx = bordeAltoPx(yC + H / 2);
          const errPx = targetTopPx - topPx;
          if (Math.abs(errPx) < 0.5) break;
          const pendiente = (bordeAltoPx(yC + H / 2 + PASO_ALINEAR_UNIDADES) - topPx) / PASO_ALINEAR_UNIDADES;
          if (!Number.isFinite(pendiente) || pendiente === 0) break;
          yC += errPx / pendiente;
        }
        this.n2CylinderGroup.position.y = yC;
      } else if (width >= height && this.n2CylinderGroup.position.y !== 0.2) {
        this.n2CylinderGroup.position.y = 0.2;
      }
    }

    const yCenter = this.n2CylinderGroup?.position.y ?? 0.2; // sigue la posición real del cilindro
    const yMin = yCenter - H / 2;
    const yMax = yCenter + H / 2;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    // Puntos extremos de la silueta entera (los dos semicírculos de cada tapa, no solo los de adelante), con la
    // inclinación del ratón (la matriz del grupo)
    this.n2Group?.updateMatrixWorld(true);
    for (let a = -180; a < 180; a += PASO_SILUETA_GRADOS) {
      const rad = (a * Math.PI) / 180;
      const x = R * Math.sin(rad);
      const z = R * Math.cos(rad);
      for (const y of [yMin, yMax]) {
        this.tempVec.set(x, y, z);
        if (this.n2Group) this.tempVec.applyMatrix4(this.n2Group.matrixWorld);
        this.tempVec.project(this.n2Camera);
        const sx = (this.tempVec.x * 0.5 + 0.5) * width;
        const sy = (-this.tempVec.y * 0.5 + 0.5) * height;
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
    }

    const ancho = Math.round(maxX - minX);
    const alto = Math.round(maxY - minY);
    const x = Math.round(minX);
    const y = Math.round(minY);

    const actN2 = document.getElementById('act-n2');
    const cilindro = `${x},${y},${ancho},${alto}`;
    if (actN2 && actN2.dataset.cilindro !== cilindro) {
      actN2.dataset.cilindro = cilindro;
    }
  }

  /**
   * Transforma el anillo plano en cilindro en ≈ 1,6 s con curva ease-in-out (Aikawa paso 5 / T25).
   */
  public startRingToCylinderAnimation(durationMs: number = 1600): void {
    if (!this.n2CylinderGroup) return;
    this.n2RingToCylinderAnimating = true;
    this.n2TarjetasManager?.resetToReposo();
    this.n2RingAnimDuration = durationMs;
    this.n2RingAnimStartTime = performance.now();
    this.n2CylinderGroup.scale.y = 0.2;
    this.updateCylinderBoundingBox();

    const titular = document.querySelector<HTMLElement>('[data-n2-titular]');
    if (titular) {
      titular.style.opacity = '0';
    }
    this.resume();
    this.requestRender(120);
  }

  /**
   * Fija el cilindro ya formado (alto 100 %) y el titular visible al entrar directo o desde mundos.
   */
  public setCylinderFormedImmediate(): void {
    this.n2RingToCylinderAnimating = false;
    this.n2TarjetasManager?.resetToReposo();
    if (this.n2CylinderGroup) {
      this.n2CylinderGroup.scale.y = 1.0;
    }
    this.updateCylinderBoundingBox();

    const titular = document.querySelector<HTMLElement>('[data-n2-titular]');
    if (titular) {
      titular.style.opacity = '1';
    }
    this.requestRender(5);
  }

  /**
   * Prepara el estado inicial como anillo plano (< 35 % de alto) mientras se está en el home.
   */
  public prepareRingInitialState(): void {
    this.n2RingToCylinderAnimating = false;
    this.n2TarjetasManager?.resetToReposo();
    if (this.n2CylinderGroup) {
      this.n2CylinderGroup.scale.y = 0.2;
    }
    this.updateCylinderBoundingBox();

    const titular = document.querySelector<HTMLElement>('[data-n2-titular]');
    if (titular) {
      titular.style.opacity = '0';
    }
    this.requestRender(5);
  }

  public rotateN2ToAngle(targetAngleDeg: number, onSettled?: () => void): void {
    if (!this.n2CylinderGroup) return;
    this.cancelarGiroDedoN2();
    this.n2AnimStartAngle = this.n2CurrentAngle;
    this.n2TargetAngle = targetAngleDeg;
    this.n2AnimStartTime = performance.now();
    this.n2IsAnimating = true;
    this.n2OnSettledCallback = onSettled || null;
    this.resume();
    this.requestRender(90);
  }

  private cancelarGiroDedoN2(): void {
    if (this.n2SnapTimer !== null) {
      window.clearTimeout(this.n2SnapTimer);
      this.n2SnapTimer = null;
    }
    this.n2SnapAnim = null;
    this.n2TouchFollow = false;
    this.n2TouchReleased = false;
  }

  /**
   * Inicia el seguimiento continuo del dedo (K4): detiene animaciones previas y fija target = actual.
   * Si interrumpe un giro de flecha o de tarjeta (`rotateN2ToAngle`), ese giro cierra lo que abrió: se corre su
   * callback en vez de tirarlo, porque es el único que deja la barra, el video y el candado de la navegación en la
   * disciplina donde queda el cilindro (E1). Se corre al final, con el estado del dedo ya puesto.
   */
  public iniciarGiroDedoN2(): void {
    this.cancelarGiroDedoN2();
    const cierreDelGiroInterrumpido = this.n2OnSettledCallback;
    this.n2IsAnimating = false;
    this.n2OnSettledCallback = null;
    this.n2TargetAngle = this.n2CurrentAngle;
    this.n2TouchFollow = true;
    this.n2TouchReleased = false;
    this.resume();
    cierreDelGiroInterrumpido?.();
  }

  /** Actualiza el ángulo objetivo mientras el dedo se mueve en horizontal. */
  public moverGiroDedoN2(targetAngleDeg: number): void {
    this.n2TargetAngle = targetAngleDeg;
    this.n2TouchFollow = true;
    this.n2TouchReleased = false;
    this.resume();
    this.requestRender(60);
  }

  /** Al soltar el dedo (K5): tras esperaMs (160 ms), ajusta a la cara más cercana en snapMs (500 ms, power2.out). */
  public soltarGiroDedoN2(alAsentarse?: (targetAngleDeg: number) => void): void {
    const targetSnap = Math.round(this.n2TargetAngle / 72) * 72;
    this.n2TouchReleased = true;

    if (this.reducido) {
      this.cancelarGiroDedoN2();
      this.n2CurrentAngle = targetSnap;
      this.n2TargetAngle = targetSnap;
      this.syncN2Angle();
      this.updateCylinderBoundingBox();
      this.requestRender(2);
      alAsentarse?.(targetSnap);
      return;
    }

    if (this.n2SnapTimer !== null) {
      window.clearTimeout(this.n2SnapTimer);
    }
    this.n2SnapTimer = window.setTimeout(() => {
      this.n2SnapTimer = null;
      this.n2SnapAnim = {
        inicio: performance.now(),
        desde: this.n2TargetAngle,
        hasta: targetSnap,
        duracion: N2_DEDO.snapMs,
        alTerminar: () => alAsentarse?.(targetSnap),
      };
      this.resume();
      this.requestRender(90);
    }, N2_DEDO.esperaMs);
  }

  public getN2CurrentAngle(): number {
    return this.n2CurrentAngle;
  }

  /** La tarjeta bajo el puntero (px CSS), con el giro y la inclinación reales; su slug o null. */
  public tarjetaBajo(x: number, y: number): string | null {
    if (!this.n2TarjetasManager || !this.n2Camera || !this.container) return null;
    const ancho = this.container.clientWidth || window.innerWidth;
    const alto = this.container.clientHeight || window.innerHeight;
    return this.n2TarjetasManager.tarjetaBajo(x, y, this.n2Camera, ancho, alto, this.n2CurrentAngle);
  }

  /** El hover de las tarjetas vale en reposo y durante el giro, no al formarse el cilindro ni en la salida. */
  public hoverDisponible(): boolean {
    return (
      this.n2IsActive &&
      !!this.n2TarjetasManager &&
      !this.n2RingToCylinderAnimating &&
      !this.n2TarjetasManager.getIsExitAnimating()
    );
  }

  public getCylinderBox(): { x: number; y: number; ancho: number; alto: number } {
    const p = (document.getElementById('act-n2')?.dataset.cilindro ?? '371,212,698,336').split(',').map(Number);
    return { x: p[0], y: p[1], ancho: p[2], alto: p[3] };
  }

  public startN2ExitAnimation(activeSlug: string, onComplete?: () => void): void {
    if (!this.n2TarjetasManager) {
      if (onComplete) onComplete();
      return;
    }
    this.n2TarjetasManager.startExitAnimation(activeSlug, onComplete);
    this.resume();
    this.requestRender(120);
  }

  private attachEvents(): void {
    if (this.eventsAttached) return;
    this.eventsAttached = true;

    this.mqReducido = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.reducido = this.mqReducido.matches;
    this.mqReducido.addEventListener('change', this.handleReducidoChange);

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  // Solo el ratón: con el dedo Aikawa no inclina, no ilumina ni riega el fluido
  private handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    this.raton = { x: e.clientX, y: e.clientY };
    if (!this.n2IsActive) return;
    if (!this.reducido) this.fluidoN2?.mover(e.clientX, e.clientY);
    this.requestRender(2);
  };

  private handleReducidoChange = (e: MediaQueryListEvent): void => {
    this.reducido = e.matches;
  };

  private handleResize = (): void => {
    if (!this.container || !this.renderer) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    if (this.n2Camera) {
      ajustarCamaraN2(this.n2Camera, width, height);
      this.updateCylinderBoundingBox();
    }
    this.renderer.setSize(width, height);
    this.fluidoN2?.redimensionar(width, height);
    this.n3?.alRedimensionar();
    this.requestRender(30);
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.pause();
    } else if (this.isN3Active || this.n2IsActive) {
      this.resume();
      this.requestRender(30);
    }
  };

  private animate = (now: number): void => {
    if (this.isDisposed) return;

    if (this.isPaused || document.hidden) return;
    // T35: con la sección «Sobre mí» encima del N2 no se dibuja nada, ni con el ratón moviéndose. Se sale
    // antes de tocar `ultimoCuadro`: al volver al N2 el primer paso sale acotado a 0,1 s, no a todo el tiempo
    // que estuvo tapado, y los cuadros pendientes de `needsRender` se dibujan entonces.
    if (document.body?.dataset.currentLevel === 'SM') return;
    const dt = this.ultimoCuadro ? Math.min(0.1, Math.max(0, (now - this.ultimoCuadro) / 1000)) : 1 / 60;
    this.ultimoCuadro = now;

    if (this.n2IsActive) {
      this.actualizarRaton(dt);

      if (this.n2SnapAnim) {
        const elapsed = now - this.n2SnapAnim.inicio;
        const p = Math.min(1, Math.max(0, elapsed / this.n2SnapAnim.duracion));
        const ease = 1 - Math.pow(1 - p, 2); // power2.out
        this.n2TargetAngle = this.n2SnapAnim.desde + (this.n2SnapAnim.hasta - this.n2SnapAnim.desde) * ease;
        if (p >= 1) {
          this.n2TargetAngle = this.n2SnapAnim.hasta;
          const cb = this.n2SnapAnim.alTerminar;
          this.n2SnapAnim = null;
          cb?.();
        }
        this.needsRender = Math.max(this.needsRender, 15);
      }

      if (this.n2TouchFollow) {
        const k = 1 - Math.exp(-N2_DEDO.seguimiento * dt);
        this.n2CurrentAngle += (this.n2TargetAngle - this.n2CurrentAngle) * k;
        const dif = Math.abs(this.n2TargetAngle - this.n2CurrentAngle);
        if (dif < 0.02) {
          this.n2CurrentAngle = this.n2TargetAngle;
          if (this.n2TouchReleased && !this.n2SnapAnim && this.n2SnapTimer === null) {
            this.n2TouchFollow = false;
            this.updateCylinderBoundingBox();
          }
        } else {
          this.needsRender = Math.max(this.needsRender, 2);
        }
        this.syncN2Angle();
      }

      if (this.n2IsAnimating) {
        const elapsed = now - this.n2AnimStartTime;
        const duration = 800;
        const progress = Math.min(1, Math.max(0, elapsed / duration));
        const ease = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
        this.n2CurrentAngle = this.n2AnimStartAngle + (this.n2TargetAngle - this.n2AnimStartAngle) * ease;
        if (progress >= 1 || Math.abs(this.n2CurrentAngle - this.n2TargetAngle) < 0.04) {
          this.n2CurrentAngle = this.n2TargetAngle;
          this.n2IsAnimating = false;
          this.updateCylinderBoundingBox();
          if (this.n2OnSettledCallback) {
            const cb = this.n2OnSettledCallback;
            this.n2OnSettledCallback = null;
            cb();
          }
        }
        this.syncN2Angle();
        this.needsRender = Math.max(this.needsRender, 15);
      }

      if (this.n2RingToCylinderAnimating) {
        const elapsed = now - this.n2RingAnimStartTime;
        const duration = this.n2RingAnimDuration;
        const progress = Math.min(1, Math.max(0, elapsed / duration));
        // Curva ease-in-out cúbica con pico de velocidad hacia los ~0.75 s (Aikawa / T25)
        const ease = progress < 0.5
          ? 4 * progress * progress * progress
          : 1 - Math.pow(-2 * progress + 2, 3) / 2;
        const currentScale = 0.2 + (1.0 - 0.2) * ease;
        if (this.n2CylinderGroup) {
          this.n2CylinderGroup.scale.y = currentScale;
        }
        this.updateCylinderBoundingBox();

        // Pulido (spec § 4.0 Aikawa): el titular entra de 3,2 a 3,8 s en una transformación de 2,5 a
        // 4,1 s, es decir, entre 0,7 y 1,3 s de los 1,6 s (progreso 0,4375–0,8125), no durante toda.
        const titular = document.querySelector<HTMLElement>('[data-n2-titular]');
        if (titular) {
          const tramo = Math.min(1, Math.max(0, (progress - 0.4375) / 0.375));
          titular.style.opacity = (tramo * tramo * (3 - 2 * tramo)).toFixed(3);
        }

        if (progress >= 1) {
          this.n2RingToCylinderAnimating = false;
          if (this.n2CylinderGroup) {
            this.n2CylinderGroup.scale.y = 1.0;
          }
          this.updateCylinderBoundingBox();
          if (titular) {
            titular.style.opacity = '1';
          }
        }
        this.needsRender = Math.max(this.needsRender, 3);
      }

      if (this.n2TarjetasManager?.getIsExitAnimating()) {
        this.requestRender(10);
        const sigue = this.n2TarjetasManager.updateExitAnimation(
          now,
          this.n2Camera!,
          this.container!
        );
        if (sigue) {
          this.needsRender = Math.max(this.needsRender, 10);
        }
      }

      if (this.needsRender > 0) {
        this.needsRender--;
        if (this.n2Camera && this.renderer && this.scene) {
          this.actualizarTitular();
          this.renderer.render(this.scene, this.n2Camera);
        }
      }
      return;
    }

    // N3: el controlador lleva su propio estado y solo dibuja cuando algo cambió
    if (this.isN3Active) this.n3?.tick(now);
  };

  /**
   * La inclinación, la luz del ratón y el fluido, en cada cuadro del N2. Pide cuadros mientras algo se
   * mueve; con todo quieto no dibuja.
   */
  private actualizarRaton(dt: number): void {
    if (!this.container || !this.n2Group) return;
    const ancho = this.container.clientWidth || window.innerWidth;
    const alto = this.container.clientHeight || window.innerHeight;
    const saliendo = !!this.n2TarjetasManager?.getIsExitAnimating();
    const raton = saliendo ? null : this.raton;

    // 1. Inclinación (Aikawa la quita al formarse el cilindro y al salir; con movimiento reducido no hay)
    const inclina = !!raton && !this.reducido && !this.n2RingToCylinderAnimating;
    const m = raton && inclina ? THREE.MathUtils.clamp((raton.x / ancho) * 2 - 1, -1, 1) : 0;
    const g = raton && inclina ? THREE.MathUtils.clamp((raton.y / alto) * 2 - 1, -1, 1) : 0;
    const objetivo = { x: g * INCLINACION.x, y: -m * INCLINACION.y, z: -m * INCLINACION.z };
    const seguir = 1 - Math.exp(-SEGUIR_INCLINACION * dt);
    const inc = this.inclinacion;
    inc.x += (objetivo.x - inc.x) * seguir;
    inc.y += (objetivo.y - inc.y) * seguir;
    inc.z += (objetivo.z - inc.z) * seguir;
    const falta = Math.max(Math.abs(objetivo.x - inc.x), Math.abs(objetivo.y - inc.y), Math.abs(objetivo.z - inc.z));
    if (falta < 1e-5) Object.assign(inc, objetivo);
    this.n2Group.rotation.set(inc.x, inc.y, inc.z);
    this.pivoteTemp.copy(PIVOTE_N2).applyEuler(this.n2Group.rotation);
    this.n2Group.position.copy(PIVOTE_N2).sub(this.pivoteTemp);
    const escrita = `${inc.x.toFixed(3)},${inc.y.toFixed(3)},${inc.z.toFixed(3)}`;
    if (escrita !== this.inclinacionEscrita) {
      this.inclinacionEscrita = escrita;
      const actN2 = document.getElementById('act-n2');
      if (actN2) actN2.dataset.inclinacion = escrita;
      if (!saliendo) this.updateCylinderBoundingBox();
      this.needsRender = Math.max(this.needsRender, 2);
    }

    // 2. La luz del ratón sobre el vidrio
    const u = this.uniformesRaton;
    u.uResolucion.value.set(ancho, alto);
    u.uDpr.value = this.renderer?.getPixelRatio() ?? 1;
    u.uRatonActivo.value = raton ? 1 : 0;
    if (raton) {
      const tx = raton.x / ancho;
      const ty = 1 - raton.y / alto;
      const luz = u.uRaton.value;
      if (this.luzSinPosicion) {
        luz.set(tx, ty);
        this.luzSinPosicion = false;
      }
      const k = 1 - Math.pow(1 - SEGUIR_LUZ, dt * 60);
      luz.x += (tx - luz.x) * k;
      luz.y += (ty - luz.y) * k;
      if (Math.abs(tx - luz.x) > 1e-4 || Math.abs(ty - luz.y) > 1e-4) {
        this.needsRender = Math.max(this.needsRender, 2);
      }
    }

    // 3. El fluido del titular
    if (this.fluidoN2 && !this.reducido && this.fluidoN2.activo) {
      this.fluidoN2.paso(dt);
      this.needsRender = Math.max(this.needsRender, 2);
    }

    // 4. La cinta de obra de las disciplinas sin casos (con movimiento reducido se queda quieta; el cursor no
    //    la toca mientras el cilindro gira o se forma)
    if (this.n2TarjetasManager && this.n2Camera && !this.reducido) {
      const tocable = !this.n2IsAnimating && !this.n2RingToCylinderAnimating ? raton : null;
      const dpr = this.renderer?.getPixelRatio() ?? 1;
      if (this.n2TarjetasManager.moverCintas(dt, tocable, this.n2Camera, ancho, alto, this.n2CurrentAngle, dpr)) {
        this.needsRender = Math.max(this.needsRender, 2);
      }
    }
  }

  /** Agarra la cinta de obra bajo el puntero (px CSS), si hay. Con movimiento reducido no se agarra. */
  public agarrarCintaN2(x: number, y: number): boolean {
    if (!this.n2TarjetasManager || !this.n2Camera || !this.container || this.reducido) return false;
    if (this.n2IsAnimating || this.n2RingToCylinderAnimating) return false;
    const ancho = this.container.clientWidth || window.innerWidth;
    const alto = this.container.clientHeight || window.innerHeight;
    const agarro = this.n2TarjetasManager.agarrarCinta(x, y, this.n2Camera, ancho, alto, this.n2CurrentAngle);
    if (agarro) {
      this.raton = { x, y };
      this.requestRender(4);
    }
    return agarro;
  }

  /** La mano suelta la cinta de obra. */
  public soltarCintaN2(): void {
    this.n2TarjetasManager?.soltarCinta();
    this.requestRender(4);
  }

  /** El clic en la tarjeta de frente de una disciplina sin casos: su cinta brinca («aquí no se entra»). */
  public golpearCintaN2(slug: string, x: number, y: number): void {
    if (!this.n2TarjetasManager || !this.n2Camera || !this.container || this.reducido) return;
    const ancho = this.container.clientWidth || window.innerWidth;
    const alto = this.container.clientHeight || window.innerHeight;
    this.n2TarjetasManager.golpearCinta(slug, x, y, this.n2Camera, ancho, alto);
    this.requestRender(4);
  }

  /** El titular sigue a su h1 (posición, opacidad y color) justo antes de dibujar. */
  private actualizarTitular(): void {
    if (!this.titularN2 || !this.container || !this.renderer) return;
    const h1 = document.querySelector<HTMLElement>('[data-n2-titular]');
    if (!h1) {
      this.titularN2.malla.visible = false;
      return;
    }
    if (!h1.hasAttribute('data-n2-titular-gl')) h1.setAttribute('data-n2-titular-gl', '');
    const ancho = this.container.clientWidth || window.innerWidth;
    const alto = this.container.clientHeight || window.innerHeight;
    const saliendo = !!this.n2TarjetasManager?.getIsExitAnimating();
    // El efecto del cursor usa el mismo centro con retardo que la luz del vidrio, como Aikawa
    const luz = this.uniformesRaton.uRaton.value;
    const puntero = this.raton && !saliendo ? { x: luz.x * ancho, y: (1 - luz.y) * alto } : null;
    const fluido = this.fluidoN2 && !this.reducido && this.fluidoN2.activo ? this.fluidoN2.textura : null;
    this.titularN2.actualizar(h1, ancho, alto, this.renderer.getPixelRatio(), puntero, fluido);
  }

  public pause(): void {
    this.isPaused = true;
  }

  public resume(): void {
    this.isPaused = false;
  }

  public setN2Active(active: boolean): void {
    this.n2IsActive = active;
    if (active) {
      // Se sale del mundo N3 (o del caso): sus recursos se sueltan antes de que N2 use el mismo contexto
      this.desmontarN3();
      this.desmontarN4();
      if (this.scene) this.scene.background = null;
      if (this.renderer) {
        this.renderer.setRenderTarget(null);
        this.renderer.setClearColor(0x000000, 0);
      }
      if (this.n2Group) this.n2Group.visible = true;
      this.resume();
      this.requestRender(60);
    } else {
      // Un ajuste del dedo pendiente no debe reanudar el bucle con el N2 ya fuera de vista
      this.cancelarGiroDedoN2();
      if (this.n2Group) this.n2Group.visible = false;
    }
  }

  private detachEvents(): void {
    if (!this.eventsAttached) return;

    this.mqReducido?.removeEventListener('change', this.handleReducidoChange);
    this.mqReducido = null;

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('pointermove', this.handlePointerMove);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.eventsAttached = false;
  }

  public destroy(): void {
    this.isDisposed = true;
    this.cancelarGiroDedoN2();
    this.detenerReloj();
    this.detachEvents();
    this.desmontarN3();
    this.desmontarN4();
    if (this.n2TarjetasManager) {
      this.n2TarjetasManager.dispose();
      this.n2TarjetasManager = null;
    }
    this.titularN2?.dispose();
    this.titularN2 = null;
    this.fluidoN2?.dispose();
    this.fluidoN2 = null;
    document.querySelector('[data-n2-titular]')?.removeAttribute('data-n2-titular-gl');
    if (this.n2Group && this.scene) {
      this.scene.remove(this.n2Group);
      this.n2Group = null;
      this.n2CylinderGroup = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
      this.renderer = null;
    }
    this.scene = null;
    this.n2Camera = null;
    this.container = null;
  }
}

let instance: ThreeSceneManager | null = null;

export function getThreeSceneManager(): ThreeSceneManager {
  if (!instance) {
    instance = new ThreeSceneManager();
  }
  return instance;
}

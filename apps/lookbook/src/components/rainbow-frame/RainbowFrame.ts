import fragmentShader from './rainbow-frame.frag.glsl?raw';

// a triangle that covers the canvas
const VERTEX_SHADER = `#version 300 es
void main() {
  gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0);
}`;

const FADE_SEC = 0.6;

// the content is not painted yet in the first frames after an opening; a browser that never paints it
// gets the plain frame
const MAX_MISSED_PAINTS = 30;

const STYLE = `
  :host { display: block; position: relative; }
  .content { display: flex; flex-direction: column; box-sizing: border-box; width: 100%; max-height: var(--rainbow-frame-max-height, none); }
  .content.plain { box-shadow: inset 0 0 0 1px var(--rainbow-frame-fallback-color, #e5e500); border-radius: inherit; }
  canvas { display: block; width: 100%; }
  canvas.over { position: absolute; inset: 0; height: 100%; pointer-events: none; }
`;

/** The part of the HTML-in-Canvas API used here (Chrome 157), which the DOM types do not know yet. */
interface DrawableCanvas extends HTMLCanvasElement {
  onpaint: (() => void) | null;
  requestPaint(): void;
  getElementImageDefaultSize(element: Element): {width: number; height: number};
  updateElementGeometry(element: Element, geometry: {canvasTransform: DOMMatrix}): void;
}
interface ElementTextureContext extends WebGL2RenderingContext {
  texElementSubImage2D(
    target: GLenum,
    level: GLint,
    x: GLint,
    y: GLint,
    element: Element,
    size: {width: number; height: number},
  ): void;
}

const canDrawHtml = () =>
  'content' in HTMLCanvasElement.prototype &&
  'getElementImageDefaultSize' in HTMLCanvasElement.prototype &&
  'texElementSubImage2D' in WebGL2RenderingContext.prototype;

/**
 * `<rainbow-frame>` burns a frame of rainbow flames around its content.
 *
 * Where the browser draws HTML into a canvas, the content goes through the shader as well and
 * glitches in a few patches; it stays the real, interactive HTML. Elsewhere, and under
 * `prefers-reduced-motion`, the canvas lies over the content and draws the frame alone, under
 * reduced motion as a still. Without WebGL 2, or when anything of it fails, a plain line is left.
 *
 * It draws only while it is laid out, so inside a closed `<dialog>` it costs nothing, not even a
 * WebGL context before the first opening. `--rainbow-frame-max-height` limits the height of the
 * content, which is a flex column: a child with `min-height: 0` can scroll. The box around the
 * frame clips its corners; the frame takes its `border-radius` from `inherit`.
 */
export class RainbowFrame extends HTMLElement {
  #still = false;
  #glitch = false;
  #content!: HTMLDivElement;
  #canvas: HTMLCanvasElement | undefined;
  #gl: WebGL2RenderingContext | undefined;
  #uniforms: Record<string, WebGLUniformLocation | null> = {};
  #textureWidth = 0;
  #textureHeight = 0;
  #frame = 0;
  #openedAt = 0;
  #missedPaints = 0;
  #open = false;
  readonly #resizeObserver = new ResizeObserver(() => this.#onResize());

  connectedCallback() {
    if (!this.shadowRoot) this.#build();
    this.#resizeObserver.observe(this.#content);
  }

  disconnectedCallback() {
    this.#resizeObserver.disconnect();
    this.#open = false;
    cancelAnimationFrame(this.#frame);
  }

  #build() {
    this.#still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.#glitch = !this.#still && canDrawHtml();

    const style = document.createElement('style');
    style.textContent = STYLE;
    this.#content = document.createElement('div');
    this.#content.className = 'content';
    this.#content.append(document.createElement('slot'));
    const canvas = document.createElement('canvas');
    this.#canvas = canvas;

    const root = this.attachShadow({mode: 'open'});
    if (this.#glitch) {
      canvas.setAttribute('content', 'drawable');
      this.#content.setAttribute('drawable', '');
      canvas.append(this.#content);
      root.append(style, canvas);
    } else {
      canvas.className = 'over';
      canvas.setAttribute('aria-hidden', 'true');
      root.append(style, this.#content, canvas);
    }
  }

  /** Without the canvas: the content, with a line around it. */
  #fallBack(reason: unknown) {
    // biome-ignore lint/suspicious/noConsole: the frame goes on without its canvas, the reason belongs in the console
    console.warn('<rainbow-frame>: drawing a plain frame,', reason);
    cancelAnimationFrame(this.#frame);
    this.#content.removeAttribute('drawable');
    this.#content.classList.add('plain');
    this.#canvas?.before(this.#content);
    this.#canvas?.remove();
    this.#canvas = undefined;
    this.#gl = undefined;
  }

  #onResize() {
    const canvas = this.#canvas;
    if (!canvas) return;

    const wasOpen = this.#open;
    this.#open = this.#content.offsetHeight > 0;
    if (!this.#open) {
      cancelAnimationFrame(this.#frame);
      return;
    }
    // what is inside a canvas does not stretch it
    if (this.#glitch) canvas.style.height = `${this.#content.offsetHeight}px`;
    if (!wasOpen) this.#openedAt = performance.now();

    try {
      if (!this.#gl) this.#initGl(canvas);
      this.#fitCanvas(canvas);
    } catch (error) {
      this.#fallBack(error);
      return;
    }
    if (this.#still) this.#draw();
    else if (!wasOpen) this.#nextFrame();
  }

  #nextFrame() {
    if (!this.#open) return;
    if (this.#glitch) {
      (this.#canvas as DrawableCanvas | undefined)?.requestPaint();
    } else {
      this.#frame = requestAnimationFrame(() => {
        this.#draw();
        this.#nextFrame();
      });
    }
  }

  #initGl(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {antialias: false, depth: false});
    if (!gl) throw new Error('there is no WebGL 2');

    const program = gl.createProgram();
    const fragment = this.#glitch ? fragmentShader.replace('\n', '\n#define GLITCH\n') : fragmentShader;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX_SHADER],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type);
      if (!shader) throw new Error('the WebGL context is lost');
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader) ?? 'a shader does not compile');
      }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) ?? 'the shaders do not link');
    }
    gl.useProgram(program);
    for (const name of ['uSize', 'uScale', 'uRadius', 'uTime', 'uFade']) {
      this.#uniforms[name] = gl.getUniformLocation(program, name);
    }

    if (this.#glitch) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      (canvas as DrawableCanvas).onpaint = () => {
        if (!this.#open) return;
        try {
          if (this.#uploadContent()) this.#draw();
          this.#missedPaints = 0;
        } catch (error) {
          const isUnpainted = error instanceof DOMException && error.name === 'InvalidStateError';
          if (!isUnpainted || ++this.#missedPaints > MAX_MISSED_PAINTS) this.#fallBack(error);
        }
        this.#nextFrame();
      };
    }
    // a lost context would take the content with it
    canvas.addEventListener('webglcontextlost', () => this.#fallBack('the WebGL context is lost'));
    this.#gl = gl;
  }

  /** As many pixels as the canvas covers on the screen, so the text in it stays sharp. */
  #fitCanvas(canvas: HTMLCanvasElement) {
    const {left, right, top, bottom} = canvas.getBoundingClientRect();
    const width = Math.round(right * devicePixelRatio) - Math.round(left * devicePixelRatio);
    const height = Math.round(bottom * devicePixelRatio) - Math.round(top * devicePixelRatio);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }

  /** Copies the content into the texture; `false` when it is not laid out any more. */
  #uploadContent(): boolean {
    const canvas = this.#canvas as DrawableCanvas | undefined;
    const gl = this.#gl as ElementTextureContext | undefined;
    if (!canvas || !gl) return false;

    const size = canvas.getElementImageDefaultSize(this.#content);
    const width = Math.ceil(size.width);
    const height = Math.ceil(size.height);
    if (!width || !height) return false;

    if (width !== this.#textureWidth || height !== this.#textureHeight) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.#textureWidth = width;
      this.#textureHeight = height;
    }
    gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.#content, {width, height});
    // the content is drawn where it is laid out, so pointers find it there
    canvas.updateElementGeometry(this.#content, {canvasTransform: new DOMMatrix()});
    return true;
  }

  #draw() {
    const canvas = this.#canvas;
    const gl = this.#gl;
    if (!canvas || !gl) return;

    this.#fitCanvas(canvas);
    const now = performance.now();
    const {uSize, uScale, uRadius, uTime, uFade} = this.#uniforms;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uSize ?? null, canvas.width / devicePixelRatio, canvas.height / devicePixelRatio);
    gl.uniform1f(uScale ?? null, devicePixelRatio);
    gl.uniform1f(uRadius ?? null, Number.parseFloat(getComputedStyle(this).borderTopLeftRadius) || 0);
    gl.uniform1f(uTime ?? null, now / 1000);
    gl.uniform1f(uFade ?? null, this.#still ? 1 : Math.min((now - this.#openedAt) / 1000 / FADE_SEC, 1));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

customElements.define('rainbow-frame', RainbowFrame);

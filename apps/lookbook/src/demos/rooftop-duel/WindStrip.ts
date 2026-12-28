import type {Storm} from './Storm';

const BARS = 30;
/** how far upwind the strip looks, in metres */
const AHEAD = 34;

/**
 * The gusts on their way here: `gustAt()` asked along a line upwind of the fighter. The bar at the inner end is the
 * gust on the skin, those beyond it are still over the roofs behind.
 */
export class WindStrip {
  readonly #canvas: HTMLCanvasElement;
  readonly #pen: CanvasRenderingContext2D;

  constructor(canvas: HTMLCanvasElement) {
    const pen = canvas.getContext('2d');
    if (pen == null) throw new Error('WindStrip: the canvas gives no 2d context');
    this.#canvas = canvas;
    this.#pen = pen;
    canvas.width = BARS * 8;
    canvas.height = 48;
  }

  draw(storm: Storm, x: number): void {
    const {width, height} = this.#canvas;
    const pen = this.#pen;
    pen.clearRect(0, 0, width, height);
    const isRight = storm.heading === 'right';
    const strength = 0.3 + 0.7 * storm.strength;
    for (let i = 0; i < BARS; i++) {
      const gust = storm.gustAhead(x, 0, (i / BARS) * AHEAD) * strength;
      const tall = 3 + gust * (height - 6);
      // the wind comes from the left when it blows to the right, and the strip fills from there
      const at = isRight ? BARS - 1 - i : i;
      pen.fillStyle = i === 0 ? '#fff6e4' : gust > 0.45 ? '#ff4326' : '#7fa6b5';
      pen.beginPath();
      const lean = (isRight ? 1 : -1) * tall * 0.22;
      pen.moveTo(at * 8 + 1, height);
      pen.lineTo(at * 8 + 6, height);
      pen.lineTo(at * 8 + 6 + lean, height - tall);
      pen.lineTo(at * 8 + 1 + lean, height - tall);
      pen.fill();
    }
  }
}

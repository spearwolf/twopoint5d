#version 300 es
precision highp float;

// The frame of <rainbow-frame>: a conic rainbow that turns around the middle of the box, bent by
// noise, with flames that rise from the edge inwards. With GLITCH defined it draws the content of
// the box as well, its red and blue torn apart in a few drifting patches.
//
// All lengths are CSS pixels. The colours are premultiplied. The corners outside the radius are
// painted too: the box around the canvas clips them.

uniform vec2 uSize; // CSS pixels
uniform float uScale; // device pixels per CSS pixel
uniform float uRadius;
uniform float uTime; // seconds
uniform float uFade; // 0..1, the frame and the glitch fade in as the box opens
#ifdef GLITCH
uniform sampler2D uContent;
#endif

out vec4 fragColor;

const float BORDER = 2.0;
const float GLOW = 5.0; // reach of the inner glow
const float SPIN_SEC = 6.0; // one turn of the rainbow
const float PULSE_SEC = 2.4; // one breath
const float PASTEL = 0.2; // share of white

// noise of its own bends the hue and gives every place a phase of the pulse
const float HUE_SCALE = 250.0;
const float HUE_DRIFT = 0.03;
const float HUE_WARP = 0.6;
const float PULSE_PHASE = 1.5;

// bright and dark stretches wander along the frame
const float LUMA_MIN = 0.4;
const float LUMA_MAX = 1.0;
const float LUMA_SCALE = 175.0;
const float LUMA_DRIFT = 0.04;

const float FLAME = 20.0; // height of the large flames
const float FLAME_MIN = 1.5; // the hem everywhere else
const float FLAME_GAP = 4.0; // distance of the large flames, in tongues
const float FLAME_SPARSE = 0.5; // 0..1, higher = fewer large flames
const float FLAME_LIFE = 0.2; // how fast they come and go (1/s)
const float FLAME_DRIFT = 12.0; // the flames wander along the edge (px/s)
const float FLAME_WANDER = 6.0; // the tongues against them (px/s)
const float FLAME_SWAY = 5.0;
const float FLAME_SWAY_SEC = 14.0;
const float FLAME_SCALE = 7.0; // width of a tongue
const float FLAME_DETAIL = 5.0; // grain inwards
const float FLAME_RISE = 5.0; // px/s
const float FLAME_ALPHA = 0.85;

const float TAU = 6.2831853;

vec3 hue(float h) {
  return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
}

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float vnoise3(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    v += amp * vnoise(p);
    p = p * 2.03 + 17.0;
    amp *= 0.5;
  }
  return v / 0.875;
}

float fbm3(vec3 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 3; i++) {
    v += amp * vnoise3(p);
    p = p * 2.03 + 17.0;
    amp *= 0.5;
  }
  return v / 0.875;
}

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

#ifdef GLITCH
const float SHIFT = 10.0; // the furthest a channel moves, the noise reaches 30 to 60 % of it
const float SHIFT_Y = 0.3; // share of it that goes up and down
const float WARP = 70.0; // cell of the shift field
const float WARP_SPEED = 0.35;
const float PATCH = 300.0; // size of a patch
const float PATCH_LIFE = 0.08;
const float PATCH_DRIFT = 0.02;
const float PATCH_ON = 0.72; // 0..1, higher = fewer patches
const float PATCH_SOFT = 0.05;

// the first row of the texture is the top of the content
vec4 contentAt(vec2 at) {
  return texture(uContent, vec2(at.x, uSize.y - at.y) / uSize);
}

vec4 glitchedContent(vec2 at) {
  vec4 color = contentAt(at);
  vec3 q = vec3(at / PATCH + vec2(1.0, 0.6) * uTime * PATCH_DRIFT, uTime * PATCH_LIFE);
  float n = 0.7 * vnoise3(q) + 0.3 * vnoise3(q * 2.3 + 11.0);
  float mask = smoothstep(PATCH_ON, PATCH_ON + PATCH_SOFT, n) * uFade;
  if (mask <= 0.0) return color;

  vec3 w = vec3(at / WARP, uTime * WARP_SPEED);
  vec2 shift = vec2(vnoise3(w), vnoise3(w + vec3(31.7, 17.3, 5.1))) * 2.0 - 1.0;
  shift *= SHIFT * mask * vec2(1.0, SHIFT_Y);
  vec4 red = contentAt(at + shift);
  vec4 blue = contentAt(at - shift);
  return vec4(red.r, color.g, blue.b, max(color.a, max(red.a, blue.a)));
}
#endif

void main() {
  vec2 at = gl_FragCoord.xy / uScale;
#ifdef GLITCH
  fragColor = glitchedContent(at);
#else
  fragColor = vec4(0.0);
#endif

  vec2 half_ = uSize * 0.5;
  vec2 p = at - half_;
  float d = -sdRoundBox(p, half_, uRadius); // inwards from the edge
  if (d > BORDER + FLAME + 4.0 * GLOW) return;

  float t = uTime;
  float hn = fbm(at / HUE_SCALE + vec2(-0.6, 0.8) * t * HUE_DRIFT);
  float pulse = 0.5 + 0.5 * sin(t * TAU / PULSE_SEC + hn * TAU * PULSE_PHASE);
  float ang = atan(p.y, p.x) / TAU;
  vec3 color = mix(hue(ang + t / SPIN_SEC + (hn - 0.5) * HUE_WARP), vec3(1.0), PASTEL);

  float n = smoothstep(0.2, 0.8, fbm(at / LUMA_SCALE + vec2(1.0, -0.7) * t * LUMA_DRIFT));
  float luma = mix(LUMA_MIN, LUMA_MAX, n) * (0.9 + 0.1 * pulse);

  // "along the edge" runs as a circle through 3D noise, so there is no seam where the angle jumps;
  // "inwards" scrolls with the time, and the tongues rise
  float perimeter = (uSize.x + uSize.y) * 2.0;
  float ringRadius = perimeter / (TAU * FLAME_SCALE);
  float sway = FLAME_SWAY * sin(t * TAU / FLAME_SWAY_SEC + ang * TAU * 3.0);
  float tongueAngle = (ang + (t * (FLAME_WANDER - FLAME_DRIFT) + sway) / perimeter) * TAU;
  float fieldAngle = (ang - t * FLAME_DRIFT / perimeter) * TAU;
  vec2 tongues = vec2(cos(tongueAngle), sin(tongueAngle)) * ringRadius;
  vec2 field = vec2(cos(fieldAngle), sin(fieldAngle)) * ringRadius;
  float fd = max(d - (BORDER - 1.0), 0.0);
  float fn = fbm3(vec3(tongues, (fd - t * FLAME_RISE) / FLAME_DETAIL));
  float large = smoothstep(FLAME_SPARSE, FLAME_SPARSE + 0.2, vnoise3(vec3(field / FLAME_GAP, t * FLAME_LIFE)));
  float height = mix(FLAME_MIN, FLAME, large) * (0.6 + 0.4 * n);
  float flame = smoothstep(0.0, 0.3, fn - fd / height) * (1.0 - 0.7 * smoothstep(0.0, height, fd)) * FLAME_ALPHA;

  float edge = 1.0 - smoothstep(BORDER - 1.0, BORDER, d);
  float a = max(edge, flame) * luma * uFade;
  float glow = exp(-d / (GLOW * (0.6 + 0.4 * pulse))) * (0.04 + 0.06 * pulse) * mix(0.3, 1.0, n) * (1.0 - edge) * uFade;

  fragColor = min(fragColor * (1.0 - a) + vec4(color, 1.0) * (a + glow), 1.0);
}

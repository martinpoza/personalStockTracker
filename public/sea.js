// The world behind the page. Every stock is an island whose ridge is its price
// over the past year, and sea level is the average price you paid: a gain stands
// above the water, a loss lies under it. The sky follows the last market day.
// Scrolling past the first screen takes the page below the surface.
import { isStill } from './motion.js';

const TAN = 0.5; // half the vertical field of view
const EYE_HEIGHT = 1.25;
const FLOOR = -3.2;
const COLUMNS = 160;
const ROWS = 27; // odd, so that one row runs exactly along the ridge

// Where islands stand, biggest first: sideways as a share of the screen, and distance.
const LAND_PLACES = [
  [0.4, 15], [-0.24, 18], [0.86, 22], [-0.7, 22], [0.06, 30], [0.62, 33], [-0.46, 34],
  [0.28, 39], [-0.9, 38], [0.96, 40], [-0.12, 43], [0.5, 46], [-0.62, 47], [0.8, 49],
];
// Losses lie near the shore, where the reef shows through the water.
const REEF_PLACES = [[-0.6, 10.5], [0.12, 11], [0.74, 11.5], [-0.2, 14], [-0.92, 14.5], [0.44, 13]];

const COMMON = `#version 300 es
precision highp float;
uniform float time, mood, aspect, shift, line, scroll;
uniform vec2 size;
uniform vec3 eye;
const vec3 SUN = normalize(vec3(.36, .075, -1.));

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= .5; } return v; }

vec3 rayAt(vec2 pixel) {
  vec2 n = pixel / size * 2. - 1.;
  return vec3(n.x * aspect * ${TAN}, (n.y - shift) * ${TAN}, -1.);
}
vec3 air(vec3 d) { // The sky without clouds or stars, which is also the haze over the water.
  float y = max(d.y, 0.);
  float side = max(dot(normalize(d.xz), normalize(SUN.xz)), 0.);
  vec3 zenith = mix(vec3(.040, .052, .074), vec3(.020, .058, .100), mood);
  vec3 middle = mix(vec3(.105, .135, .170), vec3(.075, .175, .245), mood);
  vec3 edge = mix(vec3(.30, .345, .39), vec3(.96, .56, .34), mood);
  edge = mix(middle * 1.45, edge, pow(side, 5.));
  vec3 c = mix(edge, middle, smoothstep(0., .17, y));
  c = mix(c, zenith, smoothstep(.10, .52, y));
  float s = max(dot(d, SUN), 0.);
  return c + mix(vec3(.10, .11, .12), vec3(1., .62, .32), mood) * (pow(s, 90.) * .55 + pow(s, 14.) * .16);
}
vec3 sky(vec3 d) {
  d = normalize(d);
  vec3 c = air(d);
  float y = max(d.y, 0.);
  float side = max(dot(normalize(d.xz), normalize(SUN.xz)), 0.);
  vec2 p = d.xz / (y + .10);
  float cloud = y > .5 ? 0. : smoothstep(.46, .82, fbm(mat2(.8, .6, -.6, .8) * (p * vec2(.5, 1.3) + vec2(time * .012, 0.))));
  vec3 lit = mix(vec3(.24, .275, .315), mix(vec3(.17, .26, .33), vec3(1., .60, .44), pow(side, 6.)), mood);
  c = mix(c, lit, cloud * mix(.62, .5, mood) * smoothstep(.01, .10, y) * (1. - smoothstep(.22, .5, y)));
  float s = max(dot(d, SUN), 0.);
  c += vec3(1., .86, .66) * smoothstep(.99955, .9998, s) * smoothstep(.45, .8, mood);
  vec2 grid = d.xy / -d.z * 120.;
  float star = y < .2 ? 0. : step(.991, hash(floor(grid))) * smoothstep(.2, .0, length(fract(grid) - .5));
  return c + star * smoothstep(.2, .5, y) * (1. - cloud) * .5;
}
// The surface where it cuts the screen, in pixels from the bottom.
float edgeAt(float x) {
  float u = x / size.y;
  return line + size.y * (.007 * sin(u * 7. + time * .9) + .004 * sin(u * 17. - time * 1.4));
}
`;

const FULL = `#version 300 es
in vec2 at; void main() { gl_Position = vec4(at, .9999, 1.); }`;

const SKY = `${COMMON}
uniform float flip; out vec4 color;
void main() { vec3 d = rayAt(gl_FragCoord.xy); d.y *= flip;
  // Below the horizon is open water, as dark as the foot of the islands.
  vec3 deep = mix(vec3(.040, .075, .098), vec3(.018, .100, .135), mood);
  float below = -normalize(d).y;
  color = vec4(below > 0. ? mix(air(normalize(vec3(d.x, .012, d.z))), deep * .6, smoothstep(.025, .09, below)) : sky(d), 1.); }`;

const LAND_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 place; layout(location = 1) in vec3 facing; layout(location = 2) in vec2 across;
uniform vec3 origin, eye; uniform float rise, flip, aspect, shift, stretch;
out vec3 world, normal; out float ridge, crest;
void main() {
  world = place * vec3(stretch, 1., 1.) + origin; world.y -= (1. - rise) * 4.5;
  normal = facing; ridge = across.x; crest = across.y;
  vec3 p = vec3(world.x, world.y * flip, world.z) - eye;
  float near = .1, far = 120.;
  gl_Position = vec4(p.x / (aspect * ${TAN}), p.y / ${TAN} - p.z * shift, (-p.z * (far + near) - 2. * far * near) / (far - near), -p.z);
}`;

const LAND = `${COMMON}
in vec3 world, normal; in float ridge, crest;
uniform float flip, under, light; out vec4 color;
void main() {
  if (flip < 0. && world.y < 0.) discard;
  if (under > .5 && gl_FragCoord.y > edgeAt(gl_FragCoord.x)) discard;
  vec3 n = normalize(normal);
  vec3 to = world - eye;
  float far = length(to);
  vec2 g = world.xz * 3.1 + world.y * 1.7;
  float grain = .6 * noise(g) + .34 * noise(g * 2.7 + 7.1);
  float line1 = smoothstep(2.2, .6, abs(ridge) / max(fwidth(ridge), 1e-5));
  float sun = max(dot(n, normalize(vec3(.55, .42, -.35))), 0.);
  float front = max(dot(n, normalize(vec3(-.35, .55, .8))), 0.);

  vec3 grass = mix(vec3(.17, .36, .20), vec3(.50, .74, .36), grain);
  vec3 rock = mix(vec3(.13, .22, .18), vec3(.36, .47, .32), grain);
  vec3 ground = mix(rock, grass, smoothstep(.15, .6, n.y + grain * .3));
  ground = mix(vec3(.50, .45, .36), ground, smoothstep(.02, .12, world.y + grain * .05));
  vec3 warm = mix(vec3(.62, .68, .74), vec3(1.25, .86, .58), mood);
  vec3 land = ground * (warm * sun * 1.15 + mix(vec3(.42), vec3(.36, .47, .55), mood) * (.55 + front * 1.05));
  land += line1 * vec3(.66, 1., .60) * .85;

  float reef = smoothstep(.25, -.05, crest);
  vec3 coral = mix(vec3(.95, .26, .27), vec3(1.6, .74, .58), grain) * (.7 + front * .7);
  // Only what lies near its own ridge is reef; the foot of an island is lost in the dark.
  coral *= mix(.05, 1., reef);
  coral = mix(coral, .6 * mix(vec3(.040, .075, .098), vec3(.018, .100, .135), mood), smoothstep(-.05, -1.5, world.y - min(crest, 0.)));
  coral += line1 * vec3(1., .62, .52) * .9;
  vec3 c = mix(coral, land, smoothstep(-.03, .03, world.y));

  if (under > .5) {
    vec3 deep = mix(vec3(.030, .165, .205), vec3(.010, .050, .078), clamp(scroll, 0., 1.));
    float glow = smoothstep(-3., 0., world.y);
    vec3 stone = mix(vec3(.10, .30, .32), vec3(.24, .50, .48), grain) * (.35 + front * .9);
    c = mix(mix(deep * .6, stone, glow * (1. - .75 * clamp(scroll, 0., 1.))), deep, 1. - exp(-far * .085));
  } else {
    vec3 haze = air(normalize(vec3(to.x, .012 * far, to.z)));
    c = mix(haze, c, exp(-max(far - 7., 0.) * .024));
  }
  color = vec4(mix(c * .35, c, light), 1.);
}`;

const WATER_VERTEX = `#version 300 es
precision highp float;
in vec2 at; uniform vec3 eye; uniform float aspect, shift; out vec3 world;
void main() {
  world = vec3(at.x * 160. + eye.x, 0., eye.z - .3 - (at.y * .5 + .5) * 118.);
  vec3 p = world - eye; float near = .1, far = 120.;
  gl_Position = vec4(p.x / (aspect * ${TAN}), p.y / ${TAN} - p.z * shift, (-p.z * (far + near) - 2. * far * near) / (far - near), -p.z);
}`;

const WATER = `${COMMON}
in vec3 world; uniform sampler2D mirror; out vec4 color;
float swell(vec2 p) {
  vec2 q = p * vec2(.55, 1.1) + vec2(time * .10, time * .16);
  return .5 * noise(q) + .27 * noise(q * 2.1 + 7.1) + .23 * noise(p * vec2(1.9, 3.4) - vec2(time * .22, time * .09)) + .14 * noise(p * vec2(4.6, 7.4) + time * .2);
}
void main() {
  vec3 to = world - eye; float far = length(to);
  float calm = 1. / (1. + far * .10);
  float h = swell(world.xz), e = .06;
  vec2 slope = vec2(swell(world.xz + vec2(e, 0.)) - h, swell(world.xz + vec2(0., e)) - h) / e * calm;
  vec3 n = normalize(vec3(-slope.x * .30, 1., -slope.y * .30));
  vec3 v = normalize(to);
  float facing = pow(1. - max(dot(-v, n), 0.), 4.);
  vec2 uv = gl_FragCoord.xy / size + vec2(slope.x * .045, -abs(slope.y) * .035);
  vec3 seen = texture(mirror, clamp(uv, .002, .998)).rgb;
  vec3 deep = mix(vec3(.040, .075, .098), vec3(.018, .100, .135), mood);
  vec3 c = mix(deep, seen, .16 + .76 * facing);
  float glint = pow(max(dot(reflect(v, n), SUN), 0.), 180.);
  c += mix(vec3(.12), vec3(1., .72, .44), mood) * glint * 1.5;
  vec3 haze = air(normalize(vec3(to.x, .012 * far, to.z)));
  float fog = 1. - exp(-max(far - 12., 0.) * .026);
  color = vec4(mix(c, haze, fog), mix(.42, 1., max(facing * .62, fog)));
}`;

const DEEP = `${COMMON}
out vec4 color;
void main() {
  vec2 px = gl_FragCoord.xy; float edge = edgeAt(px.x);
  if (px.y > edge) discard;
  vec2 p = px / size.y;
  float below = (edge - px.y) / size.y;
  vec3 top = mix(vec3(.055, .185, .225), vec3(.045, .255, .290), mood);
  vec3 c = mix(top, vec3(.028, .130, .165), smoothstep(0., .45, below));
  c = mix(c, vec3(.010, .050, .078), clamp(scroll * .9 + below * .25, 0., 1.));
  // Light falling from the surface.
  float slant = p.x + below * .32;
  float rays = fbm(vec2(slant * 5.5 + time * .035, time * .06)) * fbm(vec2(slant * 13. - time * .05, 3.));
  c += vec3(.20, .50, .48) * smoothstep(.16, .48, rays) * exp(-below * 1.7) * .42 * (1. - .7 * clamp(scroll, 0., 1.));
  // Specks that drift past, nearer ones faster.
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    vec2 q = (p + vec2(sin(time * .1 + k) * .02, scroll * (.25 + k * .22) - time * .006 * (k + 1.))) * (17. - k * 4.) + k * 31.7;
    vec2 cell = floor(q); float r = hash(cell);
    vec2 spot = fract(q) - .5 - .32 * vec2(sin(r * 40.), cos(r * 71.));
    c += vec3(.45, .75, .72) * step(.72, r) * smoothstep(.05 + k * .012, 0., length(spot)) * (.12 + .06 * k);
  }
  c += vec3(.62, .86, .82) * exp(-(edge - px.y) / size.y * 420.) * .85;
  color = vec4(c, clamp((edge - px.y) / 1.5, 0., 1.));
}`;

/* Shape of an island */
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const grit = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function rough(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return mix(mix(grit(i, j), grit(i + 1, j), u), mix(grit(i, j + 1), grit(i + 1, j + 1), u), v);
}

/** Height above the sea for a gain of `g` (0.2 is +20%). Big gains flatten, so no island hides the rest. */
export const heightOf = (g) => (g >= 0 ? 2.7 * (1 - Math.exp(-g * 1.35)) : Math.max(-2.4, g * 2.6));

function build(gains, length, seed) {
  const depth = 1.5 + length * 0.16;
  const heightAt = (t) => {
    const k = Math.min(1, Math.max(0, t)) * (gains.length - 1);
    const i = Math.floor(k);
    return heightOf(mix(gains[i], gains[Math.min(i + 1, gains.length - 1)], k - i));
  };
  const at = (i, j) => {
    const u = -0.2 + (1.4 * i) / (COLUMNS - 1);
    const v = -1 + (2 * j) / (ROWS - 1);
    const away = Math.abs(v);
    // Past the first and last day the land runs down into the sea.
    const ends = smooth(-0.2, 0, u) * smooth(1.2, 1, u);
    const top = mix(FLOOR, heightAt(u), ends);
    const crags = (rough(u * length * 2.3 + seed, v * 5 + seed) - 0.5) * 1.1 + (rough(u * length * 6 + seed, v * 13) - 0.5) * 0.45;
    const slope = Math.pow(1 - away, 1.55);
    const y = FLOOR + (top - FLOOR) * slope + crags * Math.min(1, away * 3.2) * (1 - away) * ends;
    const bend = (rough(u * 3 + seed, 9) - 0.5) * 0.7;
    return [(u - 0.5) * length, y, v * depth + bend, v, heightAt(u)];
  };
  const data = new Float32Array(COLUMNS * ROWS * 8);
  for (let i = 0; i < COLUMNS; i++) {
    for (let j = 0; j < ROWS; j++) {
      const p = at(i, j);
      const a = at(i + 1, j), b = at(i - 1, j), c = at(i, Math.min(j + 1, ROWS - 1)), d = at(i, Math.max(j - 1, 0));
      const x = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], z = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
      const n = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      const size = Math.hypot(...n) || 1;
      data.set([p[0], p[1], p[2], n[0] / size, n[1] / size, n[2] / size, p[3], p[4]], (i * ROWS + j) * 8);
    }
  }
  const bendEnd = (rough(3 + seed, 9) - 0.5) * 0.7;
  return { data, heightAt, end: [length / 2, heightAt(1), bendEnd], peak: Math.max(...gains.map(heightOf), 0.4) };
}

export function createSea(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' });
  const nothing = { setStocks() {}, setView() {}, refresh() {} };
  if (!gl) return nothing; // The plain gradient of the page stays.

  const programs = {};
  for (const [name, vertex, fragment] of [
    ['sky', FULL, SKY], ['land', LAND_VERTEX, LAND], ['water', WATER_VERTEX, WATER], ['deep', FULL, DEEP],
  ]) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(name, gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    if (name !== 'land') gl.bindAttribLocation(program, 0, 'at');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return nothing;
    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name: key } = gl.getActiveUniform(program, i);
      uniforms[key] = gl.getUniformLocation(program, key);
    }
    programs[name] = { program, uniforms };
  }

  const plane = gl.createVertexArray();
  gl.bindVertexArray(plane);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const order = [];
  for (let i = 0; i < COLUMNS - 1; i++) {
    for (let j = 0; j < ROWS - 1; j++) {
      const a = i * ROWS + j;
      order.push(a, a + 1, a + ROWS, a + 1, a + ROWS + 1, a + ROWS);
    }
  }
  gl.bindVertexArray(null);
  const indexes = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexes);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(order), gl.STATIC_DRAW);

  const mirror = gl.createTexture();
  const mirrorDepth = gl.createRenderbuffer();
  const mirrorFrame = gl.createFramebuffer();

  const islands = new Map();
  let view = { place: null, hero: null, labels: [], focus: null };
  let mood = 0.6;
  const now = { x: 0, z: 6, high: EYE_HEIGHT, mood: 0.6, mouseX: 0, mouseY: 0 };
  const mouse = { x: 0, y: 0 };
  let time = 40;
  let before = 0;
  let frame = 0;
  let ratio = 1;
  let mirrorSize = [1, 1];
  let stretch = 1; // islands are shorter on narrow screens
  let quality = 1; // lowered by itself on slower computers
  let slowness = 0;
  let called = 0;
  let lively = 0; // until when to draw at full speed

  function use(name, extra) {
    const { program, uniforms } = programs[name];
    gl.useProgram(program);
    for (const [key, value] of Object.entries(extra)) {
      if (!(key in uniforms)) continue;
      if (Array.isArray(value)) gl[`uniform${value.length}fv`](uniforms[key], value);
      else gl.uniform1f(uniforms[key], value);
    }
    return uniforms;
  }
  function drawPlane() {
    gl.bindVertexArray(plane);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function drawLand(shared, extra) {
    const uniforms = use('land', { ...shared, ...extra });
    for (const island of islands.values()) {
      if (island.rise <= 0) continue;
      gl.uniform3fv(uniforms.origin, island.origin);
      gl.uniform1f(uniforms.rise, 1 - (1 - island.rise) ** 3);
      gl.uniform1f(uniforms.light, island.light);
      gl.uniform1f(uniforms.stretch, stretch);
      gl.bindVertexArray(island.shape);
      gl.drawElements(gl.TRIANGLES, order.length, gl.UNSIGNED_SHORT, 0);
    }
  }

  function draw(ease, step) {
    const width = innerWidth, height = innerHeight;
    const aspect = width / height;
    const place = view.place?.getBoundingClientRect();
    const target = view.focus && islands.get(view.focus);
    stretch = Math.min(1, aspect / 1.25);
    for (const island of islands.values()) {
      const [side, distance] = island.place;
      const away = distance * (stretch < 1 ? 1.25 : 1);
      island.origin = [side * away * TAN * aspect, 0, 6 - away];
    }
    const sunk = target && target.end[1] < 0; // look down into the water, where that one is
    const horizon = place ? place.top + place.height * (sunk ? 0.42 : 0.62) : height * 0.55;
    const surface = view.hero ? view.hero.getBoundingClientRect().bottom : height * 2;

    let x = 0, high = EYE_HEIGHT, z = 6;
    if (target) {
      const room = Math.max(150, place?.height ?? 200);
      const back = Math.max(target.length * stretch * 1.35 / (2 * TAN * aspect), (target.peak * height) / (room * 1.1), sunk ? 14 : 8);
      high = sunk ? 1.6 : 0.8;
      x = target.origin[0];
      z = target.origin[2] + back;
    }
    const slow = ease === 1 ? 1 : ease * 0.45; // sailing is slower than looking around
    now.x += (x - now.x) * slow;
    now.z += (z - now.z) * slow;
    now.high += (high - now.high) * slow;
    now.mood += (mood - now.mood) * slow;
    now.mouseX += (mouse.x - now.mouseX) * ease;
    now.mouseY += (mouse.y - now.mouseY) * ease;
    for (const [symbol, island] of islands) {
      // Islands between you and the one you visit sink out of the way.
      const up = !target || island === target || island.origin[2] < target.origin[2] - 1;
      island.rise = isStill() ? Number(up) : up ? Math.min(1, island.rise + step / 2.6) : Math.max(0, island.rise - step / 1.2);
      const light = !view.focus || view.focus === symbol ? 1 : 0.35;
      island.light += (light - island.light) * ease;
    }

    const eye = [now.x + now.mouseX * 0.7, now.high - now.mouseY * 0.2, now.z];
    const shift = 1 - (2 * horizon) / height;
    const shared = {
      time, mood: now.mood, aspect, shift, eye,
      size: [canvas.width, canvas.height],
      line: (height - surface + 12) * ratio,
      scroll: Math.max(0, (height - surface) / height - 0.1) * 0.55,
    };

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    if (surface > 0) {
      const half = [mirrorSize[0], mirrorSize[1]];
      gl.bindFramebuffer(gl.FRAMEBUFFER, mirrorFrame);
      gl.viewport(0, 0, ...half);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      drawLand({ ...shared, size: half }, { flip: -1, under: 0 });
      use('sky', { ...shared, size: half, flip: -1 });
      drawPlane();

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const seam = Math.max(0, Math.floor(shared.line - 16 * ratio));
      gl.enable(gl.SCISSOR_TEST); // Nothing is drawn where the depths will cover it.
      gl.scissor(0, seam, canvas.width, canvas.height - Math.min(seam, canvas.height));
      drawLand(shared, { flip: 1, under: 0 });
      use('sky', { ...shared, flip: 1 });
      drawPlane();
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.bindTexture(gl.TEXTURE_2D, mirror);
      use('water', shared);
      drawPlane();
      gl.disable(gl.BLEND);
      gl.disable(gl.SCISSOR_TEST);
    }
    if (surface < height + 20) {
      gl.clear(gl.DEPTH_BUFFER_BIT);
      // Seen from below, the islands' roots stand around you.
      const low = { ...shared, eye: [eye[0], -1.9, eye[2] - 1], shift: 1 - (2 * (surface + height * 0.42)) / height };
      if (surface < height * 0.85) drawLand(low, { flip: 1, under: 1 });
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      use('deep', shared);
      drawPlane();
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    if (place) placeLabels(place, eye, shift, aspect, width, height);
  }

  function placeLabels(place, eye, shift, aspect, width, height) {
    const taken = [];
    for (const label of view.labels) {
      const island = islands.get(label.dataset.symbol);
      let visible = false;
      if (island && place.bottom > 0) {
        const rise = 1 - (1 - island.rise) ** 3;
        const px = island.origin[0] + island.end[0] * stretch - eye[0];
        const pz = eye[2] - island.origin[2] - island.end[2];
        const py = Math.max(island.end[1] - (1 - rise) * 4.5, 0) - eye[1];
        const sx = (px / (pz * aspect * TAN) + 1) * width / 2;
        const sy = (1 - (py / (pz * TAN) + shift)) * height / 2;
        const w = label.offsetWidth, h = label.offsetHeight;
        const left = sx - w / 2;
        const top = Math.max(sy - h - 14, place.top);
        const clash = taken.some((r) => left < r.right + 10 && left + w > r.left - 10 && top < r.bottom + 4 && top + h > r.top - 4);
        // Hidden when a nearer island stands in front of its tip.
        const covered = [...islands.values()].some((other) => {
          const oz = eye[2] - other.origin[2];
          if (other === island || oz >= pz) return false;
          const t = (eye[0] + (px / pz) * oz - other.origin[0]) / (other.length * stretch) + 0.5;
          return t > -0.05 && t < 1.05 && (other.heightAt(t) - eye[1]) / oz > py / pz + 0.004;
        });
        visible = rise > 0.9 && !covered && pz > 1 && left > 6 && left + w < width - 6 && top + h < place.bottom && !clash;
        if (visible) {
          taken.push({ left, right: left + w, top, bottom: top + h });
          label.style.transform = `translate(${(left - place.left).toFixed(1)}px, ${(top - place.top).toFixed(1)}px)`;
        }
      }
      label.toggleAttribute('data-shown', visible);
    }
  }

  function resize() {
    ratio = Math.min(devicePixelRatio || 1, innerWidth < 700 ? 2 : 1.25) * quality;
    canvas.width = Math.round(innerWidth * ratio);
    canvas.height = Math.round(innerHeight * ratio);
    const [w, h] = mirrorSize = [Math.ceil(canvas.width * 0.4), Math.ceil(canvas.height * 0.4)];
    gl.bindTexture(gl.TEXTURE_2D, mirror);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) gl.texParameteri(gl.TEXTURE_2D, key, value);
    gl.bindRenderbuffer(gl.RENDERBUFFER, mirrorDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, mirrorFrame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mirror, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, mirrorDepth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    refresh();
  }

  function loop(at) {
    frame = requestAnimationFrame(loop);
    const wait = at - before;
    const gap = at - called;
    called = at;
    // Slow frames in a row mean the picture is too big for this computer. Waits over
    // 150 ms are something else, such as a browser that holds back a hidden window.
    if (gap > 24 && gap < 150) slowness++;
    else if (slowness > 0) slowness -= 0.5;
    if (slowness > 40 && quality > 0.5) {
      quality *= 0.8;
      slowness = 0;
      return resize();
    }
    // A calm sea needs 30 pictures a second; following your hand needs all of them.
    if (wait < 30 && at > lively) return;
    const step = Math.min(0.1, wait / 1000);
    before = at;
    time += step;
    draw(1 - Math.exp(-step * 5), step);
  }
  /** With motion off, one still picture is drawn whenever something changes. */
  function refresh() {
    cancelAnimationFrame(frame);
    if (document.hidden) return;
    if (isStill()) {
      mouse.x = mouse.y = 0;
      frame = requestAnimationFrame(() => draw(1, 0));
    } else {
      before = performance.now();
      frame = requestAnimationFrame(loop);
    }
  }

  addEventListener('resize', resize);
  addEventListener('scroll', () => { lively = performance.now() + 400; if (isStill()) refresh(); }, { passive: true });
  addEventListener('motion', refresh);
  document.addEventListener('visibilitychange', refresh);
  addEventListener('pointermove', (event) => {
    if (isStill() || event.pointerType === 'touch') return;
    lively = performance.now() + 700;
    mouse.x = (event.clientX / innerWidth) * 2 - 1;
    mouse.y = (event.clientY / innerHeight) * 2 - 1;
  }, { passive: true });
  resize();

  return {
    refresh,
    /** stocks: [{ symbol, gains, weight }], biggest first. day: change of the last market day (0.01 is +1%). */
    setStocks(stocks, day) {
      mood = Math.min(1, Math.max(0, 0.6 + day / 0.02));
      const shown = stocks.slice(0, LAND_PLACES.length);
      let lands = 0, reefs = 0;
      for (const [symbol, island] of islands) {
        if (shown.some((s) => s.symbol === symbol)) continue;
        gl.deleteBuffer(island.buffer);
        gl.deleteVertexArray(island.shape);
        islands.delete(symbol);
      }
      shown.forEach(({ symbol, gains, weight }, index) => {
        const place = (gains.at(-1) < 0 && REEF_PLACES[reefs++]) || LAND_PLACES[lands++];
        const old = islands.get(symbol);
        const length = 4 + 6 * Math.sqrt(weight);
        const seed = [...symbol].reduce((t, c) => (t * 31 + c.charCodeAt(0)) % 997, 7);
        const { data, heightAt, end, peak } = build(gains, length, seed);
        const shape = old?.shape ?? gl.createVertexArray();
        const buffer = old?.buffer ?? gl.createBuffer();
        gl.bindVertexArray(shape);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([slot, count, offset]) => {
          gl.enableVertexAttribArray(slot);
          gl.vertexAttribPointer(slot, count, gl.FLOAT, false, 32, offset);
        });
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexes);
        gl.bindVertexArray(null);
        islands.set(symbol, {
          shape, buffer, length, heightAt, end, peak, place,
          origin: [0, 0, 0],
          rise: old?.rise ?? -index * 0.12,
          light: old?.light ?? 1,
        });
      });
      refresh();
    },
    /** place: the gap in the page the islands show through. hero: ends at the surface. */
    setView(next) {
      view = next;
      lively = performance.now() + 3500;
      refresh();
    },
  };
}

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

const POLE = '-.25, .95';
const SKY_REACH = 2.4; // how far from the pole there are stars
const STARS = 17000;

const COMMON = `#version 300 es
precision highp float;
uniform float time, mood, aspect, shift, line, scroll;
uniform vec2 size;
uniform vec3 eye;
uniform float turn; uniform vec4 streak; uniform sampler2D milky, grain4;
const vec3 SUN = normalize(vec3(.36, .075, -1.));

// For whole numbers only. Integer arithmetic, so that neighbours agree exactly and no seams appear.
float hash(vec2 p) {
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u; n ^= n >> 15;
  return float((n * 2246822519u) >> 8) / 16777216.;
}
float noise(vec2 p) {
  vec2 f = fract(p); f = f * f * (3. - 2. * f);
  vec4 corner = texelFetch(grain4, ivec2(floor(p)) & 255, 0); // all four corners in one look
  return mix(mix(corner.x, corner.y, f.x), mix(corner.z, corner.w, f.x), f.y);
}
float fbm(vec2 p) { float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= .5; } return v; }

// The whole sky turns slowly around a pole above the page.
const vec2 POLE = vec2(${POLE});
vec2 turned(vec2 p) { p -= POLE; float c = cos(turn), s = sin(turn); return vec2(c * p.x + s * p.y, c * p.y - s * p.x); }
vec3 rayAt(vec2 pixel) {
  vec2 n = pixel / size * 2. - 1.;
  return vec3(n.x * aspect * ${TAN}, (n.y - shift) * ${TAN}, -1.);
}
vec3 air(vec3 d) { // The sky without clouds or stars, which is also the haze over the water.
  float y = max(d.y, 0.);
  float side = max(dot(normalize(d.xz), normalize(SUN.xz)), 0.);
  vec3 zenith = mix(vec3(.030, .040, .066), vec3(.012, .022, .068), mood);
  vec3 middle = mix(vec3(.095, .120, .165), vec3(.100, .125, .275), mood);
  vec3 edge = mix(vec3(.30, .345, .39), vec3(1., .57, .36), mood);
  edge = mix(middle * 1.45, edge, pow(side, 5.));
  vec3 rose = mix(middle * 1.25, vec3(.56, .27, .40), mood * (.35 + .65 * pow(side, 3.)));
  vec3 c = mix(edge, rose, smoothstep(0., .11, y));
  c = mix(c, middle, smoothstep(.07, .24, y));
  c = mix(c, zenith, smoothstep(.16, .50, y));
  float s = max(dot(d, SUN), 0.);
  return c + mix(vec3(.10, .11, .12), vec3(1., .62, .32), mood) * (pow(s, 90.) * .55 + pow(s, 14.) * .16);
}
vec3 sky(vec3 d) {
  d = normalize(d);
  vec3 c = air(d);
  float y = max(d.y, 0.);
  float side = max(dot(normalize(d.xz), normalize(SUN.xz)), 0.);
  vec2 at = d.xy / max(-d.z, .05);
  // The Milky Way turns with the stars, and drowns in the light near the horizon.
  float night = smoothstep(.10, .42, y) * mix(.25, 1., smoothstep(.2, .6, mood));
  if (night > 0.) c += texture(milky, turned(at) / ${2 * SKY_REACH} + .5).rgb * night;
  // Low clouds: thin wisps on a good day, a thick cover on a bad one.
  if (y < .42) {
    vec2 p = vec2(at.x * 1.6, y * 9.) + vec2(time * .008, 0.);
    float cover = mix(.20, .56, smoothstep(.15, .65, mood));
    float cloud = smoothstep(cover, cover + .34, fbm(p + noise(p * .7) * .8));
    cloud *= smoothstep(.015, .07, y) * (1. - smoothstep(mix(.30, .14, mood), .42, y));
    vec3 lit = mix(vec3(.20, .235, .28), mix(vec3(.22, .19, .34), vec3(1., .55, .46), pow(side, 5.)), mood);
    c = mix(c, lit, cloud * mix(.88, .55, mood));
  }
  if (streak.w > 0.) { // A shooting star
    vec2 tail = streak.xy - normalize(vec2(.86, -.42)) * .17;
    vec2 pa = at - tail, ba = streak.xy - tail;
    float along = clamp(dot(pa, ba) / dot(ba, ba), 0., 1.);
    c += vec3(.85, .92, 1.) * smoothstep(.0022, 0., length(pa - ba * along)) * along * along * streak.w;
  }
  float s = max(dot(d, SUN), 0.);
  c += vec3(1., .86, .66) * smoothstep(.99955, .9998, s) * smoothstep(.45, .8, mood);
  return c;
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

// Painted once, when the page opens.
const MILKY = `${COMMON}
out vec4 color;
void main() {
  vec2 p = (gl_FragCoord.xy / size - .5) * ${2 * SKY_REACH};
  float bend = (fbm(p * 1.1 + 3.) - .5) * .5;
  float off = dot(p, vec2(.75, -.66)) - .80 + bend; // distance to the middle of the band
  float band = exp(-off * off * 9.);
  float core = exp(-off * off * 60.);
  float mist = fbm(p * 3.2 + 11.) * .65 + fbm(p * 9. + 5.) * .35;
  float dust = smoothstep(.42, .72, fbm(p * vec2(4.2, 5.) + 23.)) * exp(-off * off * 38.);
  vec3 c = mix(vec3(.10, .13, .34), vec3(.42, .26, .46), fbm(p * 1.7 + 40.)) * band * mist * .95;
  c += vec3(.72, .62, .66) * core * mist * mist * .85;
  c *= 1. - dust * .8;
  c += vec3(.55, .60, .80) * step(.82, hash(floor(gl_FragCoord.xy))) * band * mist * .16;
  color = vec4(c * smoothstep(${SKY_REACH.toFixed(1)}, 2., length(p)), 1.);
}`;

const STAR_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 star; // place around the pole, brightness, twinkle
layout(location = 1) in vec3 tint;
uniform float aspect, shift, flip, turn, time, mood, dot1; uniform vec2 quiet, size;
out vec3 light; out float big;
void main() {
  float c = cos(turn), s = sin(turn);
  vec2 p = vec2(c * star.x - s * star.y, s * star.x + c * star.y) + vec2(${POLE});
  vec2 at = vec2(p.x / (${TAN} * aspect), p.y * flip / ${TAN} + shift);
  gl_Position = vec4(at, .9998, 1.);
  float height = p.y / length(vec3(p, 1.));
  float shown = smoothstep(.05, .30, height) * mix(.16, 1., smoothstep(.2, .6, mood));
  shown *= 1. - .8 * exp(-3.2 * dot(p - vec2(.36, .075), p - vec2(.36, .075)) * 4.); // lost in the dawn
  float beat = 1. - .38 * star.z * (.5 + .5 * sin(time * (.7 + 2.3 * star.w) + star.w * 90.));
  // Dimmer behind the words, so a star is never read as a dot of the text.
  vec2 px = vec2(at.x * .5 + .5, .5 - at.y * .5) * size;
  float calm = (1. - smoothstep(quiet.x - 20., quiet.x + 60., px.x)) * (1. - smoothstep(quiet.y - 10., quiet.y + 40., px.y));
  shown *= 1. - .78 * calm * step(0., flip);
  light = tint * star.z * beat * shown;
  big = star.z;
  gl_PointSize = dot1 * mix(2.4, 19., star.z * star.z);
  if (p.y < .02) gl_Position = vec4(2., 2., 2., 1.);
}`;

const STAR = `#version 300 es
precision highp float;
in vec3 light; in float big; out vec4 color;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  float heart = exp(-d * d * mix(3., 60., big * big)), halo = exp(-d * d * 7.) * .20 * big;
  color = vec4(light * (heart * 2.6 + halo * 1.4) * smoothstep(1., .7, d), 1.);
}`;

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
    vec3 deep = mix(vec3(.022, .195, .285), vec3(.012, .078, .165), clamp(scroll, 0., 1.));
    float glow = smoothstep(-2.6, 0., world.y);
    vec3 stone = mix(vec3(.08, .30, .34), vec3(.26, .56, .50), grain) * (.4 + front * .9);
    float ripple = abs(noise(world.xy * 2.6 + time * .2) - noise(world.xy * 2.9 + 9. - time * .17));
    stone += vec3(.30, .62, .55) * pow(1. - min(ripple * 2.1, 1.), 6.) * .5;
    c = mix(mix(deep * .6, stone, glow * (1. - .75 * clamp(scroll, 0., 1.))), deep, 1. - exp(-far * .07));
    // The foot of an island melts into the blue instead of ending.
    color = vec4(c, smoothstep(-2.5, -.5, world.y) * .85);
    return;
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
uniform float bed, room; out vec4 color;
float web(vec2 p) { // The net of light that waves throw on what lies below.
  float a = abs(noise(p + time * .22) - noise(p * 1.13 + 9. - time * .18));
  return pow(1. - min(a * 2.1, 1.), 7.);
}
void main() {
  vec2 px = gl_FragCoord.xy; float edge = edgeAt(px.x);
  if (px.y > edge) discard;
  vec2 p = px / size.y;
  float below = (edge - px.y) / size.y;
  float deepness = clamp(scroll * .9 + below * .25, 0., 1.);
  vec3 bright = mix(vec3(.075, .285, .345), vec3(.045, .385, .430), mood);
  vec3 c = mix(bright, vec3(.022, .195, .285), smoothstep(0., .5, below));
  c = mix(c, vec3(.012, .078, .165), smoothstep(.05, 1., deepness));
  c *= 1. + .25 * (noise(p * vec2(1.6, 2.2) + vec2(time * .03, scroll * 3.)) - .5);

  // Light falling from the surface, in wide soft shafts that fan out from the sun.
  float fan = (p.x - aspect * .72) / (below + .75);
  float shafts = noise(vec2(fan * 5. + time * .05, time * .07)) * .6 + noise(vec2(fan * 12. - time * .04, 4.)) * .4;
  c += mix(vec3(.16, .34, .36), vec3(.24, .56, .50), mood) * smoothstep(.48, .92, shafts) * exp(-below * 1.5) * (1. - .8 * deepness);
  if (below < .35) c += vec3(.35, .72, .66) * web(vec2(p.x * 7. / (below * 2. + .5), below * 26.)) * exp(-below * 13.) * smoothstep(0., .05, below) * .3;

  // The seabed, at the end of the page: dunes and rocks, each row nearer and clearer.
  for (int i = 0; i < 3; i++) {
    float k = float(i), lag = .62 + k * .19;
    float v = (px.y - bed * lag) / size.y;
    if (v > (.36 - k * .085) * room) continue; // above the highest dune
    float x = p.x * (1.5 + k * .5) + k * 17.3;
    float top = (.235 - k * .085 + (noise(vec2(x, 2.)) - .5) * .17 + (noise(vec2(x * 5.5, 6.)) - .5) * (.05 - k * .017)) * room;
    if (v > top) continue;
    float inside = smoothstep(0., .0025, top - v);
    float down = clamp((top - v) * 5., 0., 1.);
    vec3 sand = mix(vec3(.040, .200, .285), vec3(.170, .330, .345), k * .5);
    sand = mix(sand, sand * .42, down);
    vec2 lie = vec2(p.x * (5. + k * 3.), (top - v) * (34. - k * 6.));
    sand += vec3(.20, .42, .40) * web(lie) * (.16 + .17 * k) * (1. - down * .7);
    sand += vec3(.12, .30, .30) * smoothstep(.012, 0., top - v) * .6;
    sand *= .9 + .2 * noise(p * vec2(60., 150.));
    c = mix(c, sand, inside);
  }

  // Specks that drift past, nearer ones faster.
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    vec2 q = (p + vec2(sin(time * .1 + k) * .02, scroll * (.25 + k * .22) - time * .006 * (k + 1.))) * (17. - k * 4.) + k * 31.7;
    vec2 cell = floor(q); float n = hash(cell);
    vec2 spot = fract(q) - .5 - .32 * vec2(sin(n * 40.), cos(n * 71.));
    c += vec3(.45, .80, .76) * step(.72, n) * smoothstep(.05 + k * .012, 0., length(spot)) * (.16 + .07 * k);
  }
  // Bubbles on their way up: a bright rim and a glint.
  for (int i = 0; i < 2; i++) {
    float k = float(i);
    vec2 q = (p + vec2(0., scroll * (.5 + k * .4) - time * (.030 + .022 * k))) * (6.5 - k * 2.) + k * 13.1;
    vec2 cell = floor(q); float n = hash(cell + 91.);
    if (n < .80) continue;
    vec2 spot = fract(q) - .5 - vec2(.22 * sin(n * 60.) + .06 * sin(time * 1.6 + n * 50.), .2 * cos(n * 90.));
    float size1 = .025 + .05 * fract(n * 37.), d = length(spot) / size1;
    float rim = smoothstep(1.05, .92, d) * (.12 + .88 * smoothstep(.55, 1., d));
    c += vec3(.55, .88, .86) * (rim * .42 + smoothstep(.28, .0, length(spot / size1 - vec2(-.35, .4))) * .8);
  }
  c += vec3(.62, .90, .86) * exp(-(edge - px.y) / size.y * 420.) * .85;
  color = vec4(c, clamp((edge - px.y) / 1.5, 0., 1.));
}`;

// Plants of the seabed: a ribbon each, bent by the current.
const PLANT_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 root; // sideways, height, width, phase
layout(location = 1) in vec4 kind; // color, and how much it bends (0 is stiff coral)
uniform float aspect, time, bed; uniform vec2 size;
out vec3 tint; out vec2 leaf; out float bends;
void main() {
  float t = float(gl_VertexID / 2) / 15., side = float(gl_VertexID % 2) * 2. - 1.;
  float sway = kind.w * t * t * (sin(time * .7 + root.w + t * 2.6) * .035 + sin(time * .31 + root.w * 2.) * .03);
  float lean = (1. - kind.w) * sin(root.w * 9.) * .35 * root.y * t * t;
  float wide = root.z * mix(1. + .35 * t, sqrt(1.02 - t) * (.75 + .25 * sin(t * 28. + root.w)), step(.5, kind.w));
  vec2 p = vec2(root.x * aspect + sway + lean + side * wide, root.y * t + bed / size.y - .01);
  gl_Position = vec4(p.x / aspect * 2. - 1., p.y * 2. - 1., 0., 1.);
  tint = kind.rgb; leaf = vec2(side, t); bends = kind.w;
}`;
const PLANT = `#version 300 es
precision highp float;
in vec3 tint; in vec2 leaf; in float bends; out vec4 color;
void main() {
  float round1 = bends > .5 ? 1. : smoothstep(1., .97, length(vec2(leaf.x, max(0., leaf.y - .93) / .07)));
  vec3 c = tint * (.28 + .95 * leaf.y) * (1.12 - .45 * abs(leaf.x + .25));
  c += tint * .5 * smoothstep(.16, .0, abs(leaf.x)) * bends * .5;
  c = mix(c, vec3(.022, .150, .225), .34 * (1. - leaf.y) + .12);
  color = vec4(c, round1 * smoothstep(1., .82, abs(leaf.x)));
}`;

// One school for each stock.
const FISH_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 school; // start, depth, which way, speed
layout(location = 1) in vec4 one;    // place in the school, size, phase
layout(location = 2) in vec4 look;   // color, nearness
uniform float aspect, time, line, reach; uniform vec2 size;
out vec2 at; out vec3 tint; out float phase, near;
void main() {
  vec2 corner = vec2(gl_VertexID % 2, gl_VertexID / 2) * 2. - 1.;
  float span = aspect + 1.;
  float along = mod(school.x * span + school.z * school.w * (time - 40.0) + .5, span) - .5;
  vec2 drift = vec2(sin(time * .43 + one.w * 6.), sin(time * .61 + one.w * 11.)) * .012;
  float wave = sin(along * 2.6 + school.x * 40.) * .045;
  float s = line / size.y;
  float y = (s - mix(.42, max(reach, .7), school.y)) * look.w;
  float slope = cos(along * 2.6 + school.x * 40.) * .117 * school.z;
  vec2 body = corner * vec2(one.z, one.z * .56);
  body = vec2(body.x - body.y * slope, body.y + body.x * slope);
  body.x *= school.z;
  vec2 p = vec2(along + one.x, y + wave + one.y) + drift + body;
  gl_Position = vec4(p.x / aspect * 2. - 1., p.y * 2. - 1., 0., 1.);
  at = corner * vec2(1., .56); tint = look.rgb; phase = one.w * 40.; near = look.w;
}`;
const FISH = `${COMMON}
in vec2 at; in vec3 tint; in float phase, near; out vec4 color;
void main() {
  if (gl_FragCoord.y > edgeAt(gl_FragCoord.x) - 4.) discard;
  vec2 q = at;
  q.y += .10 * sin(time * 7. + phase + q.x * 2.6) * (1. - q.x) * .5; // the tail beats, the head stays
  float t = clamp((q.x + .62) / 1.56, 0., 1.);
  float body = .62 * pow(t, .62) * pow(1. - t, .52) - abs(q.y);
  float fork = min(.03 + .72 * (-.46 - q.x), q.x + .98 - .24 * (1. - min(abs(q.y) / .3, 1.))) - max(abs(q.y) - .02, 0.) * step(q.x, -.46);
  float tail = q.x < -.46 ? fork : -1.;
  float fin = q.x > -.28 && q.x < .3 && q.y > 0. ? .62 * pow(t, .62) * pow(1. - t, .52) + .13 * (1. - (q.x + .28) / .58) - q.y : -1.;
  float shape = max(max(body, tail), fin);
  float soft = fwidth(at.x) * 1.3;
  float a = smoothstep(0., soft, shape);
  if (a < .01) discard;
  vec3 c = tint * mix(.42, 1.25, smoothstep(.22, -.16, q.y)); // dark back, pale belly
  c += vec3(.55, .70, .66) * smoothstep(.05, .0, abs(q.y - .03)) * step(0., body) * .45;
  c = mix(c, vec3(.02, .06, .08), smoothstep(.055, .035, length(q - vec2(.62, .06))));
  c = mix(vec3(.022, .175, .260), c, .35 + .65 * smoothstep(.55, 1., near));
  color = vec4(c, a * .96);
}`;

/* Shape of an island */
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const grit = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function rough(x, y) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return mix(mix(grit(i, j), grit(i + 1, j), u), mix(grit(i, j + 1), grit(i + 1, j + 1), u), v);
}

/** A random generator that repeats itself for the same seed (mulberry32). */
const randomFrom = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** Place around the pole, brightness, twinkle and color of every star. Always the same sky. */
function scatterStars() {
  const random = randomFrom(20261228);
  const tints = [[0.72, 0.82, 1], [0.88, 0.93, 1], [1, 1, 1], [1, 0.93, 0.8], [1, 0.8, 0.62]];
  const data = new Float32Array(STARS * 7);
  for (let i = 0; i < STARS; i++) {
    const angle = random() * Math.PI * 2, far = Math.sqrt(random()) * SKY_REACH;
    let x = Math.cos(angle) * far, y = Math.sin(angle) * far;
    if (i % 5 < 2) { // Two in five crowd into the Milky Way.
      const along = (random() * 2 - 1) * SKY_REACH, off = (random() + random() + random() - 1.5) * 0.36 + 0.8;
      x = 0.75 * off + 0.66 * along;
      y = -0.66 * off + 0.75 * along;
    }
    const bright = 0.26 + 0.74 * random() ** 8; // many faint ones, very few bright
    data.set([x, y, bright, random(), ...tints[Math.floor(random() * tints.length)]], i * 7);
  }
  return data;
}

/** Kelp and coral in clumps, back ones first. */
function growPlants() {
  const random = randomFrom(41);
  const greens = [[0.16, 0.52, 0.36], [0.30, 0.60, 0.30], [0.10, 0.44, 0.42]];
  const corals = [[0.62, 0.40, 0.78], [0.92, 0.66, 0.34], [0.40, 0.62, 0.86]];
  const rows = [];
  for (const [middle, spread, blades, tall] of [
    [0.03, 0.05, 13, 0.42], [0.17, 0.03, 6, 0.24], [0.36, 0.03, 7, 0.17],
    [0.61, 0.03, 6, 0.2], [0.80, 0.04, 9, 0.3], [0.97, 0.05, 14, 0.46],
  ]) {
    for (let i = 0; i < blades; i++) {
      const x = middle + (random() + random() - 1) * spread * 1.4;
      rows.push([x, tall * (0.45 + 0.55 * random()), 0.006 + 0.006 * random(), random() * 6.3, ...greens[Math.floor(random() * 3)], 1]);
    }
  }
  corals.forEach((color, c) => {
    for (const middle of [0.11 + c * 0.31, 0.27 + c * 0.29]) {
      for (let i = 0; i < 9; i++) {
        const shade = 0.7 + 0.45 * random();
        rows.push([middle + (random() - 0.5) * 0.045, 0.035 + 0.06 * random(), 0.0055 + 0.004 * random(), random() * 6.3, ...color.map((v) => v * shade), 0]);
      }
    }
  });
  return rows;
}

/** A school for each stock: bigger for a bigger share, and to the right when it rose on the last market day. */
function gatherFish(stocks) {
  const random = randomFrom(5);
  const up = [[0.62, 0.86, 0.62], [0.80, 0.90, 0.58], [0.50, 0.82, 0.74]];
  const down = [[1, 0.62, 0.52], [1, 0.74, 0.52], [0.92, 0.56, 0.62]];
  const rows = [];
  stocks.forEach(({ weight, day }, index) => {
    const colors = day < 0 ? down : up;
    const color = colors[index % 3];
    const near = [1, 0.8, 0.9, 0.7][index % 4];
    const depth = stocks.length === 1 ? 0.12 : 0.1 + (0.78 * ((index * 0.382 + 0.12) % 1));
    const school = [(index * 0.618 + 0.6) % 1, depth, day < 0 ? -1 : 1, 0.022 + 0.014 * random()];
    const count = Math.round(7 + 34 * weight);
    const wide = 0.046 * Math.sqrt(count);
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2, far = Math.sqrt(random());
      const size = (0.0185 + 0.011 * random()) * near * (weight > 0.25 ? 1.1 : 1);
      const shade = 0.82 + 0.3 * random();
      rows.push([...school, Math.cos(angle) * far * wide, Math.sin(angle) * far * wide * 0.42, size, random(), ...color.map((v) => v * shade), near]);
    }
  });
  return rows;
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
    ['milky', FULL, MILKY], ['stars', STAR_VERTEX, STAR],
    ['plant', PLANT_VERTEX, PLANT], ['fish', FISH_VERTEX, FISH],
  ]) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) console.error(name, gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    if (vertex === FULL || name === 'water') gl.bindAttribLocation(program, 0, 'at');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return nothing;
    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name: key } = gl.getActiveUniform(program, i);
      uniforms[key] = gl.getUniformLocation(program, key);
    }
    gl.useProgram(program);
    if (uniforms.milky) gl.uniform1i(uniforms.milky, 1);
    if (uniforms.grain4) gl.uniform1i(uniforms.grain4, 2);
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

  const starField = gl.createVertexArray();
  gl.bindVertexArray(starField);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, scatterStars(), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
  gl.bindVertexArray(null);

  /** Things drawn many times: `sizes` are the numbers each one has, per slot. */
  function crowd(sizes) {
    const shape = gl.createVertexArray();
    const buffer = gl.createBuffer();
    const all = sizes.reduce((t, n) => t + n, 0);
    gl.bindVertexArray(shape);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    let offset = 0;
    sizes.forEach((count, slot) => {
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, count, gl.FLOAT, false, all * 4, offset * 4);
      gl.vertexAttribDivisor(slot, 1);
      offset += count;
    });
    gl.bindVertexArray(null);
    return {
      shape,
      count: 0,
      fill(rows) {
        this.count = rows.length;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rows.flat()), gl.STATIC_DRAW);
      },
    };
  }
  const plants = crowd([4, 4]);
  plants.fill(growPlants());
  const fish = crowd([4, 4, 4]);

  const mirror = gl.createTexture();
  const mirrorDepth = gl.createRenderbuffer();
  const mirrorFrame = gl.createFramebuffer();

  const islands = new Map();
  let view = { place: null, hero: null, words: null, labels: [], focus: null };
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
  function drawStars(shared, flip, dot1) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    use('stars', { ...shared, flip, dot1 });
    gl.bindVertexArray(starField);
    gl.drawArrays(gl.POINTS, 0, STARS);
    gl.disable(gl.BLEND);
  }
  /** Random values, with the four corners of a cell packed in one pixel. Far quicker than computing them. */
  function scatterGrain() {
    const side = 256;
    const random = randomFrom(7);
    const values = Uint8Array.from({ length: side * side }, () => random() * 256);
    const data = new Uint8Array(side * side * 4);
    const at = (x, y) => values[(y % side) * side + (x % side)];
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) data.set([at(x, y), at(x + 1, y), at(x, y + 1), at(x + 1, y + 1)], (y * side + x) * 4);
    }
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.activeTexture(gl.TEXTURE0);
  }
  function paintMilkyWay() {
    const side = 1536;
    const picture = gl.createTexture();
    const canvasFrame = gl.createFramebuffer();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, picture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, side, side, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, canvasFrame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, picture, 0);
    gl.viewport(0, 0, side, side);
    use('milky', { size: [side, side] });
    drawPlane();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(canvasFrame);
    gl.activeTexture(gl.TEXTURE0);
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
    const words = view.words?.getBoundingClientRect();
    const page = document.documentElement.scrollHeight - scrollY; // where the page ends, on the screen
    const water = (page - surface) / height; // how much water there is, in screens
    const shared = {
      time, mood: now.mood, aspect, shift, eye,
      size: [canvas.width, canvas.height],
      line: (height - surface + 12) * ratio,
      bed: (height - page) * ratio,
      reach: water,
      room: Math.min(1, Math.max(0, water / 0.7)),
      turn: time * 0.0012,
      streak: shootingStar(),
      quiet: words ? [words.right * ratio, words.bottom * ratio] : [0, 0],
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
      drawStars({ ...shared, size: half }, -1, ratio * 0.62);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const seam = Math.max(0, Math.floor(shared.line - 16 * ratio));
      gl.enable(gl.SCISSOR_TEST); // Nothing is drawn where the depths will cover it.
      gl.scissor(0, seam, canvas.width, canvas.height - Math.min(seam, canvas.height));
      drawLand(shared, { flip: 1, under: 0 });
      use('sky', { ...shared, flip: 1 });
      drawPlane();
      drawStars(shared, 1, ratio);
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
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      use('deep', shared);
      gl.depthMask(false);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, canvas.width, Math.max(0, Math.ceil(shared.line + 16 * ratio)));
      drawPlane();
      gl.disable(gl.SCISSOR_TEST);
      gl.depthMask(true);
      // Seen from below, the islands' roots stand around you.
      const low = { ...shared, eye: [eye[0], -1.9, eye[2] - 1], shift: 1 - (2 * (surface + height * 0.42)) / height };
      if (surface < height * 0.85) drawLand(low, { flip: 1, under: 1 });
      gl.disable(gl.DEPTH_TEST);
      if (shared.room > 0.9) {
        use('plant', shared);
        gl.bindVertexArray(plants.shape);
        if (shared.bed > -0.7 * canvas.height) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 32, plants.count);
        use('fish', shared);
        gl.bindVertexArray(fish.shape);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, fish.count);
      }
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    if (place) placeLabels(place, eye, shift, aspect, width, height);
  }

  let nextStreak = 46;
  let streak = [0, 0];
  /** One crosses the sky now and then: [x, y, unused, brightness]. */
  function shootingStar() {
    const age = time - nextStreak;
    if (isStill() || age < 0) return [0, 0, 0, 0];
    if (age === 0 || !streak[1]) streak = [-0.1 + Math.random() * 0.6, 0.42 + Math.random() * 0.12];
    if (age > 1.1) {
      nextStreak = time + 9 + Math.random() * 14;
      streak = [0, 0];
      return [0, 0, 0, 0];
    }
    return [streak[0] + age * 0.43, streak[1] - age * 0.21, 0, Math.sin((age / 1.1) * Math.PI) * now.mood];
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
  scatterGrain();
  paintMilkyWay();
  resize();

  return {
    refresh,
    /** stocks: [{ symbol, gains, weight, day }], biggest first. day: change of the last market day (0.01 is +1%). */
    setStocks(stocks, day) {
      fish.fill(gatherFish(stocks.slice(0, 24)));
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
    /** words: what the stars stay dim behind. place: the gap in the page the islands show through. hero: ends at the surface. */
    setView(next) {
      view = next;
      lively = performance.now() + 3500;
      refresh();
    },
  };
}

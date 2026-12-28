/**
 * The 3D signature: the platform as an isometric city, one block per service.
 *   height      requests per second
 *   sunk + red  the service that is down
 *   amber       degraded; an amber outline that dips = calls something that is down
 *   red ring    the failure travelling outwards
 * Instanced boxes in plain WebGL. `layoutCity` is pure and unit-tested.
 */
import { createStage, buildProgram, hexToRgb, token } from './stage.js';

const GRID = 5;
const PIT = 0.62;
const FOOT = 0.64;
const KIND = { ok: 0, impacted: 1, degraded: 2, down: 3, ground: 4, floor: 5, link: 6 };

export const blockHeight = (rps) => 0.12 + 1.35 * Math.sqrt(rps / 9200);

/** One block per service: position, height, state and how many hops it is from the failure. */
export function layoutCity(services, health) {
  return services.map((x) => {
    const h = health.get(x.id);
    const height = blockHeight(x.rps);
    return { id: x.id, rps: x.rps, state: h.state, from: h.from, hops: h.hops, recovering: h.recovering, x: x.cell[0] - (GRID - 1) / 2, z: x.cell[1] - (GRID - 1) / 2, height, base: h.state === 'down' ? -PIT : 0, top: h.state === 'down' ? -0.2 : height };
  });
}

const VERTEX = `
attribute vec3 aPos; attribute vec3 aNormal; attribute vec2 aUv;
attribute vec3 iAt; attribute vec3 iSize; attribute vec2 iData; // kind, block index
uniform vec2 uRot; uniform vec4 uView;
varying vec3 vNormal, vWorld; varying vec2 vData, vUv, vSpan;
void main() {
  vec3 p = vec3(aPos.x * iSize.x + iAt.x, aPos.y * iSize.y + iAt.y, aPos.z * iSize.z + iAt.z);
  vNormal = aNormal; vWorld = p; vData = iData; vUv = aUv;
  vSpan = abs(aNormal.y) > .5 ? iSize.zx : abs(aNormal.x) > .5 ? iSize.zy : iSize.xy;
  float c = cos(uRot.x), s = sin(uRot.x);
  vec3 q = vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
  float cp = cos(uRot.y), sp = sin(uRot.y);
  gl_Position = vec4(q.x * uView.x, (cp * q.y - sp * q.z) * uView.y + uView.z, -(sp * q.y + cp * q.z) * .06, 1.);
}`;

const FRAGMENT = `
precision highp float;
uniform vec3 uBlock, uGround, uLine, uOk, uWarn, uCrit; uniform float uTime, uHover, uLight; uniform vec4 uOrigin; uniform float uPixel;
varying vec3 vNormal, vWorld; varying vec2 vData, vUv, vSpan;
float hash(vec3 p) { return fract(sin(dot(p, vec3(17.1, 113.5, 271.9))) * 43758.5453); }
float is(float k) { return step(abs(vData.x - k), .1); }
void main() {
  float up = step(.5, vNormal.y);
  float face = up + (1. - up) * (abs(vNormal.x) > .5 ? .42 : .66);
  vec2 d = min(vUv, 1. - vUv) * vSpan;
  float edge = 1. - smoothstep(uPixel * .6, uPixel * 1.7, min(d.x, d.y));
  float down = is(3.), degraded = is(2.), impacted = is(1.);
  vec3 tone = is(0.) * uOk + impacted * uWarn + degraded * uWarn + down * uCrit;
  vec3 col;
  if (vData.x < 3.5) {
    float tint = down * .8 + degraded * .55;
    col = mix(uBlock, tone, tint) * mix(face, 1., uLight * .45);
    // Rack lights: a healthy service blinks quietly, a dead one is dark.
    vec2 cell = vec2(floor(vUv.x * 7.), floor(vWorld.y * 11.));
    vec2 inner = vec2(fract(vUv.x * 7.), fract(vWorld.y * 11.));
    float seed = hash(vec3(cell, vData.y + vNormal.x * 5.));
    float lamp = step(.24, inner.x) * step(inner.x, .76) * step(.36, inner.y) * step(inner.y, .66) * (1. - up) * step(.72, seed);
    lamp *= .45 + .55 * step(.3, fract(seed * 7. + uTime * (.15 + seed * .3)));
    col = mix(col, mix(tone, uLine, .15), lamp * (1. - down) * (1. - degraded) * .8);
    col = mix(col, mix(uLine, tone, impacted + degraded + down + is(0.) * .25 * up), edge * (.4 + .6 * max(up, impacted)));
    col += tone * up * (impacted * .14 + is(0.) * .03) * (1. - uLight);
    if (abs(vData.y - uHover) < .1) col = mix(col, uLine, .22);
  } else if (vData.x < 4.5) {
    col = uGround * mix(face * .8, 1., uLight * .4);
    col = mix(col, uLine, edge * up * .22);
    if (uOrigin.w > .5) {
      float r = distance(vWorld.xz, uOrigin.xy);
      float front = uOrigin.z;
      float ring = smoothstep(.34, 0., abs(r - front)) * (1. - smoothstep(1.2, 3.8, front));
      col = mix(col, uCrit, up * (ring * .62 + .34 * smoothstep(1.15, .45, r)));
      if (up < .5) col = mix(col, uCrit, .5 * smoothstep(1.05, .3, r) * smoothstep(.1, -.6, vWorld.y));
    }
  } else if (vData.x < 5.5) col = uCrit * .55;
  else {
    float dash = smoothstep(.0, .15, fract((vWorld.x + vWorld.z) * 1.4 - uTime * .7) - .45);
    col = mix(uGround, uWarn, .35 + .6 * dash);
  }
  gl_FragColor = vec4(col, 1.);
}`;

/** Unit cube standing on y = 0: position, normal, uv. */
function cube() {
  const out = [];
  const faces = [[[0, 1, 0], [-1, 0, -1], [0, 0, 2], [2, 0, 0], 1], [[1, 0, 0], [1, 0, 1], [0, 0, -2], [0, 1, 0], 0], [[-1, 0, 0], [-1, 0, -1], [0, 0, 2], [0, 1, 0], 0], [[0, 0, 1], [-1, 0, 1], [2, 0, 0], [0, 1, 0], 0], [[0, 0, -1], [1, 0, -1], [-2, 0, 0], [0, 1, 0], 0]];
  for (const [n, o, a, b, y] of faces) for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
    out.push((o[0] + a[0] * u + b[0] * v) / 2, y + a[1] * u + b[1] * v, (o[2] + a[2] * u + b[2] * v) / 2, ...n, u, v);
  }
  return new Float32Array(out);
}

let blocks = [];
let handlers = {};
let program;
let ext;
let meshBuffer;
let instanceBuffer;
let stage;
let wrap;
let labels;
let vertexCount = 0;

const angles = (view) => [Math.PI / 4 + view.pointer[0] * 0.09, 0.72 + view.pointer[1] * 0.04];
/** Orthographic fit: the diamond plus the tallest block must be inside the canvas. */
function fit(view) {
  const scale = Math.min(view.width / 7.6, view.height / 6.35);
  return [(2 * scale) / view.width, (2 * scale) / view.height, -0.1, scale];
}
function project([x, y, z], view) {
  const [yaw, pitch] = angles(view);
  const [sx, sy, dy] = fit(view);
  const qx = Math.cos(yaw) * x - Math.sin(yaw) * z;
  const qz = Math.sin(yaw) * x + Math.cos(yaw) * z;
  return [((qx * sx + 1) * view.width) / 2, ((1 - ((Math.cos(pitch) * y - Math.sin(pitch) * qz) * sy + dy)) * view.height) / 2, qz];
}

const PERIOD = 4.2;
const front = (view) => (view.still ? 1.25 : (view.time % PERIOD) * 1.15);
/** Dip of a block when the wave reaches it, later for services further from the failure. */
function dip(block, view) {
  if (block.state !== 'impacted') return 0;
  if (view.still) return 0.1;
  const t = (view.time % PERIOD) - block.hops * 0.75;
  return t < 0 || t > 2 ? 0 : 0.26 * Math.exp(-t * 1.6) * Math.abs(Math.cos(t * 5));
}

function instances(view) {
  const out = [];
  const pits = new Set(blocks.filter((b) => b.state === 'down').map((b) => `${b.x},${b.z}`));
  const half = (GRID - 1) / 2;
  for (let x = -half; x <= half; x++) for (let z = -half; z <= half; z++) {
    if (pits.has(`${x},${z}`)) out.push([x, -PIT - 0.1, z, 1, 0.1, 1, KIND.floor, -1]);
    else out.push([x, -PIT, z, 1, PIT, 1, KIND.ground, -1]);
  }
  const rim = GRID / 2 + 0.11;
  for (const [x, z, w, d] of [[0, rim, GRID + 0.44, 0.22], [0, -rim, GRID + 0.44, 0.22], [rim, 0, 0.22, GRID], [-rim, 0, 0.22, GRID]]) out.push([x, -PIT, z, w, PIT, d, KIND.ground, -1]);
  blocks.forEach((b, i) => {
    out.push([b.x, b.base - dip(b, view), b.z, FOOT, b.top - b.base, FOOT, KIND[b.state], i]);
    if (b.state !== 'impacted') return;
    const a = blocks.find((o) => o.id === b.from);
    if (!a || b.hops !== 1) return;
    // Route along the streets, like a cable: out of the pit's row, then down the column.
    const street = a.z + 0.5 * Math.sign(b.z - a.z || 1);
    const x0 = a.x + 0.5 * Math.sign(b.x - a.x || 1);
    out.push([(x0 + b.x) / 2, 0.004, street, Math.abs(b.x - x0) + 0.05, 0.012, 0.05, KIND.link, i]);
    out.push([b.x, 0.004, (street + b.z) / 2, 0.05, 0.012, Math.abs(b.z - street) + 0.05, KIND.link, i]);
  });
  return new Float32Array(out.flat());
}

const scene = {
  init(gl) {
    ext = gl.getExtension('ANGLE_instanced_arrays');
    if (!ext) throw new Error('instancing unavailable');
    program = buildProgram(gl, VERTEX, FRAGMENT);
    gl.useProgram(program.program);
    gl.enable(gl.DEPTH_TEST);
    const mesh = cube();
    vertexCount = mesh.length / 8;
    meshBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
    instanceBuffer = gl.createBuffer();
    const bind = (name, size, stride, offset, divisor) => {
      const at = gl.getAttribLocation(program.program, name);
      if (at < 0) return;
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4);
      ext.vertexAttribDivisorANGLE(at, divisor);
    };
    bind('aPos', 3, 8, 0, 0); bind('aNormal', 3, 8, 3, 0); bind('aUv', 2, 8, 6, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    bind('iAt', 3, 8, 0, 1); bind('iSize', 3, 8, 3, 1); bind('iData', 2, 8, 6, 1);
  },
  theme(gl) {
    for (const [uniform, name] of [['uBlock', '--city-block'], ['uGround', '--city-ground'], ['uLine', '--city-line'], ['uOk', '--ok'], ['uWarn', '--warn'], ['uCrit', '--crit']]) gl.uniform3fv(program.at(uniform), hexToRgb(token(name)));
    gl.uniform1f(program.at('uLight'), document.documentElement.dataset.theme === 'light' ? 1 : 0);
  },
  draw(gl, view) {
    const data = instances(view);
    const [sx, sy, dy, scale] = fit(view);
    const down = blocks.find((b) => b.state === 'down');
    gl.uniform2fv(program.at('uRot'), angles(view));
    gl.uniform4f(program.at('uView'), sx, sy, dy, 0);
    gl.uniform4f(program.at('uOrigin'), down?.x ?? 0, down?.z ?? 0, front(view), down ? 1 : 0);
    gl.uniform1f(program.at('uTime'), view.time);
    gl.uniform1f(program.at('uPixel'), 1 / scale);
    gl.uniform1f(program.at('uHover'), view.hover ?? -9);
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, vertexCount, data.length / 8);
    placeLabels(view);
  },
  hit(x, y, view) {
    let best = null;
    blocks.forEach((b, i) => {
      const r = FOOT / 2;
      const corners = [b.base, b.top].flatMap((h) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([dx, dz]) => project([b.x + dx, h, b.z + dz], view)));
      if (!insideHull(x, y, corners)) return;
      const [, , depth] = project([b.x, 0, b.z], view);
      if (!best || depth > best.depth) best = { i, depth };
    });
    return best?.i ?? null;
  },
  onHover: (i, x, y) => handlers.onHover?.(i == null ? null : { ...blocks[i], px: x, py: y }),
  onPick: (i) => handlers.onPick?.(blocks[i]),
};

/** Point in convex hull: inside when no line through the point has every corner on one side. */
export function insideHull(x, y, points) {
  const angle = points.map(([px, py]) => Math.atan2(py - y, px - x)).sort((a, b) => a - b);
  return angle.every((a, i) => (i + 1 < angle.length ? angle[i + 1] - a : angle[0] + 2 * Math.PI - a) < Math.PI);
}

function placeLabels(view) {
  for (const el of labels.children) {
    const b = blocks.find((o) => o.id === el.dataset.id);
    if (!b) continue;
    const [x, y] = project([b.x, Math.max(0.05, b.top), b.z], view);
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }
}

/**
 * One canvas for the whole session: views re-render often, a WebGL context should not.
 * @returns the element to place on the page, or null when WebGL is not available.
 */
export function serviceCity(services, health, { named, onHover, onPick }) {
  handlers = { onHover, onPick };
  blocks = layoutCity(services, health);
  if (stage === undefined) {
    labels = document.createElement('div');
    labels.className = 'city__labels';
    try { stage = createStage(scene); } catch { stage = null; }
    if (stage) {
      wrap = document.createElement('div');
      wrap.className = 'city__stage';
      wrap.setAttribute('aria-hidden', 'true');
      wrap.append(stage.canvas, labels);
    }
  }
  if (!stage) return null;
  labels.replaceChildren(...named.map(({ id, text }) => {
    const el = document.createElement('div');
    el.className = `city__label city__label--${blocks.find((b) => b.id === id)?.state}`;
    el.dataset.id = id;
    const tag = document.createElement('span');
    tag.textContent = text;
    el.append(tag);
    return el;
  }));
  requestAnimationFrame(() => stage.paint());
  return wrap;
}

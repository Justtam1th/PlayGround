import * as THREE from 'three';

/* ================================================================== */
/*  STOCHASTIC 3D L-SYSTEM                                             */
/*  Context-free string rewriting → bracket turtle (F, f, + - & ^ / \  */
/*  | [ ]). Used to grow the sakura crowns so no two trees share the   */
/*  same branching language.                                           */
/* ================================================================== */

const _fwd = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _trop = new THREE.Vector3();

/** Expand an L-system string with optional stochastic, weighted rules. */
export function expandLSystem({ axiom, rules, iterations = 4, rng = Math.random }) {
  let symbols = [...axiom].map((ch) => ({ ch, gen: 0 }));
  for (let g = 0; g < iterations; g++) {
    const next = [];
    for (const sym of symbols) {
      const rule = rules[sym.ch];
      if (rule === undefined) { next.push(sym); continue; }
      let out;
      if (typeof rule === 'function') out = rule({ rng, gen: g, sym });
      else if (Array.isArray(rule) && Array.isArray(rule[0])) {
        // weighted list: [[weight, string], ...]
        let roll = rng(), acc = 0;
        out = rule[rule.length - 1][1];
        for (const [w, str] of rule) { acc += w; if (roll <= acc) { out = str; break; } }
      } else out = rule;
      for (const ch of out) next.push({ ch, gen: g + 1 });
    }
    symbols = next;
  }
  return symbols;
}

/**
 * Interpret an expanded L-system as a 3D turtle, collecting branch
 * segments (for merged cylinder meshes) and terminal tips (for blossoms).
 *
 * Symbols:
 *   F  draw forward, taper and shrink length
 *   G  draw a thin twig (no taper)
 *   f  move forward without drawing
 *   +- turn left / right (yaw)       &^ pitch down / up
 *   /\ roll                          |  turn around
 *   [] push / pop turtle state
 */
export function interpretLSystem(symbols, opts) {
  const {
    start = new THREE.Vector3(),
    dir = new THREE.Vector3(0, 1, 0),
    length = 1.0, radius = 0.2,
    lengthDecay = 0.74, radiusDecay = 0.72,
    angle = 0.46, angleJitter = 0.35, jitter = 0.16,
    tropism = null, tropismStrength = 0.06,
    minRadius = 0.012, tipGen = 4, rng = Math.random,
    maxSegments = 600,
  } = opts;

  const segments = [], tips = [];
  const pos = start.clone();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const stack = [];
  let len = length, rad = radius, gen = 0;

  const rot = (axis, a) => {
    _axis.set(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0);
    _q.setFromAxisAngle(_axis, a);
    q.multiply(_q); // local rotation
  };
  const jitterRot = () => {
    if (jitter <= 0) return;
    rot('x', (rng() - 0.5) * jitter * 2.0);
    rot('z', (rng() - 0.5) * jitter * 2.0);
  };
  const jitterAngle = () => angle * (1 - angleJitter + rng() * angleJitter * 2);

  for (const { ch, gen: g } of symbols) {
    gen = g;
    switch (ch) {
      case 'F': case 'G': {
        _fwd.set(0, 1, 0).applyQuaternion(q);
        const step = ch === 'G' ? len * 0.5 : len;
        const r0 = ch === 'G' ? rad * 0.45 : rad;
        const r1 = ch === 'G' ? r0 * 0.6 : rad * radiusDecay;
        const nx = pos.x + _fwd.x * step, ny = pos.y + _fwd.y * step, nz = pos.z + _fwd.z * step;
        if (segments.length < maxSegments && r0 > minRadius) {
          segments.push({
            a: pos.clone(), b: new THREE.Vector3(nx, ny, nz),
            r0: Math.max(minRadius, r0), r1: Math.max(minRadius * 0.6, r1),
          });
        }
        pos.set(nx, ny, nz);
        if (ch === 'F') {
          len *= lengthDecay;
          rad *= radiusDecay;
          if (tropism && tropismStrength > 0) {
            _fwd.set(0, 1, 0).applyQuaternion(q);
            _trop.copy(tropism).multiplyScalar(tropismStrength).addScaledVector(_fwd, 1 - tropismStrength).normalize();
            _q.setFromUnitVectors(_fwd, _trop);
            q.premultiply(_q);
          }
          jitterRot();
        }
        if (g >= tipGen) tips.push({ p: pos.clone(), dir: _fwd.clone(), gen: g });
        break;
      }
      case 'f': {
        _fwd.set(0, 1, 0).applyQuaternion(q);
        pos.addScaledVector(_fwd, len * 0.6);
        break;
      }
      case '+': rot('z', jitterAngle()); break;
      case '-': rot('z', -jitterAngle()); break;
      case '&': rot('x', -jitterAngle()); break;
      case '^': rot('x', jitterAngle()); break;
      case '/': rot('y', jitterAngle()); break;
      case '\\': rot('y', -jitterAngle()); break;
      case '|': rot('y', Math.PI); break;
      case '[': stack.push({ pos: pos.clone(), q: q.clone(), len, rad }); break;
      case ']': {
        const s = stack.pop();
        if (s) { pos.copy(s.pos); q.copy(s.q); len = s.len; rad = s.rad; }
        break;
      }
      default: break; // nonterminals / layout chars are ignored
    }
  }
  return { segments, tips };
}

/** One-call helper: expand + interpret. */
export function growLSystem(config) {
  const symbols = expandLSystem(config);
  return interpretLSystem(symbols, config);
}

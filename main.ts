import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// -----------------------------------------------------------------------------
// Cube model (Kociemba facelet order: U, R, F, D, L, B; 18 half-turn metric moves)
// -----------------------------------------------------------------------------

const FACES = 'URFDLB';
const MOVE_NAMES: string[] = [];
for (let f = 0; f < 6; f++) {
  MOVE_NAMES.push(FACES[f], FACES[f] + '2', FACES[f] + "'");
}

// Corner facelets: URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB
const CORNER_FACELETS = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const CORNER_COLORS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];

// Edge facelets: UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR
const EDGE_FACELETS = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const EDGE_COLORS = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Basic quarter turns for U, R, F, D, L, B
const BASIC_CP = [
  [3, 0, 1, 2, 4, 5, 6, 7],
  [4, 1, 2, 0, 7, 5, 6, 3],
  [1, 5, 2, 3, 0, 4, 6, 7],
  [0, 1, 2, 3, 5, 6, 7, 4],
  [0, 2, 6, 3, 4, 1, 5, 7],
  [0, 1, 3, 7, 4, 5, 2, 6],
];
const BASIC_CO = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const BASIC_EP = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11],
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11],
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11],
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
];
const BASIC_EO = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

interface Cubie {
  cp: Uint8Array;
  co: Uint8Array;
  ep: Uint8Array;
  eo: Uint8Array;
}

function makeSolvedCubie(): Cubie {
  return {
    cp: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]),
    co: new Uint8Array(8),
    ep: new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    eo: new Uint8Array(12),
  };
}

function multiplyCubie(a: Cubie, b: Cubie): Cubie {
  const cp = new Uint8Array(8);
  const co = new Uint8Array(8);
  for (let i = 0; i < 8; i++) {
    const f = b.cp[i];
    cp[i] = a.cp[f];
    co[i] = (a.co[f] + b.co[i]) % 3;
  }
  const ep = new Uint8Array(12);
  const eo = new Uint8Array(12);
  for (let i = 0; i < 12; i++) {
    const f = b.ep[i];
    ep[i] = a.ep[f];
    eo[i] = (a.eo[f] + b.eo[i]) & 1;
  }
  return { cp, co, ep, eo };
}

function invertCubie(a: Cubie): Cubie {
  const cp = new Uint8Array(8);
  const co = new Uint8Array(8);
  for (let i = 0; i < 8; i++) {
    const p = a.cp[i];
    cp[p] = i;
    co[p] = (3 - a.co[i]) % 3;
  }
  const ep = new Uint8Array(12);
  const eo = new Uint8Array(12);
  for (let i = 0; i < 12; i++) {
    const p = a.ep[i];
    ep[p] = i;
    eo[p] = a.eo[i];
  }
  return { cp, co, ep, eo };
}

function parseFacelets(s: string): Cubie {
  const cp = new Uint8Array(8);
  const co = new Uint8Array(8);
  for (let i = 0; i < 8; i++) {
    const f0 = CORNER_FACELETS[i];
    let ori = 0;
    while (ori < 3 && s[f0[ori]] !== 'U' && s[f0[ori]] !== 'D') ori++;
    const name = s[f0[ori]] + s[f0[(ori + 1) % 3]] + s[f0[(ori + 2) % 3]];
    cp[i] = CORNER_COLORS.indexOf(name);
    co[i] = ori;
  }
  const ep = new Uint8Array(12);
  const eo = new Uint8Array(12);
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELETS[i][0]];
    const b = s[EDGE_FACELETS[i][1]];
    const idx = EDGE_COLORS.indexOf(a + b);
    if (idx >= 0) {
      ep[i] = idx;
      eo[i] = 0;
    } else {
      ep[i] = EDGE_COLORS.indexOf(b + a);
      eo[i] = 1;
    }
  }
  return { cp, co, ep, eo };
}

function isSolvedCubie(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

const MOVE_CUBIES: Cubie[] = [];
for (let f = 0; f < 6; f++) {
  const base: Cubie = {
    cp: new Uint8Array(BASIC_CP[f]),
    co: new Uint8Array(BASIC_CO[f]),
    ep: new Uint8Array(BASIC_EP[f]),
    eo: new Uint8Array(BASIC_EO[f]),
  };
  const m2 = multiplyCubie(base, base);
  MOVE_CUBIES.push(base, m2, multiplyCubie(m2, base));
}

// -----------------------------------------------------------------------------
// Symmetries: 3-axis URF3 rotations + 16-fold D4h subgroup preserving U-D axis
// -----------------------------------------------------------------------------

const AXIS_FACE_MAP = [
  [0, 1, 2, 3, 4, 5],
  [1, 2, 0, 4, 5, 3],
  [2, 0, 1, 5, 3, 4],
];

const FACE_NORMALS = [
  [0, 1, 0],
  [1, 0, 0],
  [0, 0, 1],
  [0, -1, 0],
  [-1, 0, 0],
  [0, 0, -1],
];

function buildProperRotationCubie(rot: (x: number, y: number, z: number) => [number, number, number]): Cubie {
  const rotFaceIdx = (idx: number): number => {
    const [x, y, z] = FACE_NORMALS[idx];
    const [rx, ry, rz] = rot(x, y, z);
    for (let f = 0; f < 6; f++) {
      if (FACE_NORMALS[f][0] === rx && FACE_NORMALS[f][1] === ry && FACE_NORMALS[f][2] === rz) return f;
    }
    return idx;
  };
  const invFace = new Int8Array(6);
  for (let f = 0; f < 6; f++) invFace[rotFaceIdx(f)] = f;
  const invRotFace = (ch: string): string => FACES[invFace[FACES.indexOf(ch)]];

  const cp = new Uint8Array(8);
  const co = new Uint8Array(8);
  const ep = new Uint8Array(12);
  const eo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) {
    const t = CORNER_COLORS[i];
    const s0 = invRotFace(t[0]);
    const s1 = invRotFace(t[1]);
    const s2 = invRotFace(t[2]);
    for (let j = 0; j < 8; j++) {
      const c = CORNER_COLORS[j];
      if (c === s0 + s1 + s2) { cp[i] = j; co[i] = 0; break; }
      if (c === s1 + s2 + s0) { cp[i] = j; co[i] = 1; break; }
      if (c === s2 + s0 + s1) { cp[i] = j; co[i] = 2; break; }
    }
  }
  for (let i = 0; i < 12; i++) {
    const t = EDGE_COLORS[i];
    const s0 = invRotFace(t[0]);
    const s1 = invRotFace(t[1]);
    for (let j = 0; j < 12; j++) {
      const e = EDGE_COLORS[j];
      if (e === s0 + s1) { ep[i] = j; eo[i] = 0; break; }
      if (e === s1 + s0) { ep[i] = j; eo[i] = 1; break; }
    }
  }
  return { cp, co, ep, eo };
}

const S_URF1 = buildProperRotationCubie((x, y, z) => [z, x, y]);
const S_URF2 = multiplyCubie(S_URF1, S_URF1);
const AXIS_SYM = [makeSolvedCubie(), S_URF1, S_URF2];
const AXIS_SYM_INV = [makeSolvedCubie(), S_URF2, S_URF1];

// Mirror across L-R plane
const MLR_CP = new Uint8Array([1, 0, 3, 2, 5, 4, 7, 6]);
const MLR_EP = new Uint8Array([2, 1, 0, 3, 6, 5, 4, 7, 9, 8, 11, 10]);

function mirrorLR(c: Cubie): Cubie {
  const cp = new Uint8Array(8);
  const co = new Uint8Array(8);
  for (let i = 0; i < 8; i++) {
    const j = MLR_CP[i];
    cp[i] = MLR_CP[c.cp[j]];
    co[i] = (3 - c.co[j]) % 3;
  }
  const ep = new Uint8Array(12);
  const eo = new Uint8Array(12);
  for (let i = 0; i < 12; i++) {
    const j = MLR_EP[i];
    ep[i] = MLR_EP[c.ep[j]];
    eo[i] = c.eo[j];
  }
  return { cp, co, ep, eo };
}

// 16 D4h symmetries preserving U-D axis: s = (properIdx << 1) | mirrorBit
const S_U4 = buildProperRotationCubie((x, y, z) => [-z, y, x]);
const S_F2 = buildProperRotationCubie((x, y, z) => [-x, -y, z]);
const D4_PROPER: Cubie[] = [];
const D4_PROPER_INV: Cubie[] = [];
{
  let cur = makeSolvedCubie();
  for (let f2 = 0; f2 < 2; f2++) {
    let u = cur;
    for (let u4 = 0; u4 < 4; u4++) {
      D4_PROPER.push(u);
      D4_PROPER_INV.push(invertCubie(u));
      u = multiplyCubie(u, S_U4);
    }
    cur = multiplyCubie(cur, S_F2);
  }
}

function conjD4h(c: Cubie, s: number): Cubie {
  const p = s >> 1;
  let res = multiplyCubie(D4_PROPER_INV[p], multiplyCubie(c, D4_PROPER[p]));
  if (s & 1) res = mirrorLR(res);
  return res;
}

function invConjD4h(c: Cubie, s: number): Cubie {
  const p = s >> 1;
  const res = (s & 1) ? mirrorLR(c) : c;
  return multiplyCubie(D4_PROPER[p], multiplyCubie(res, D4_PROPER_INV[p]));
}

// -----------------------------------------------------------------------------
// Coordinate encodings
// -----------------------------------------------------------------------------

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_FS = N_SLICE * N_FLIP; // 1,013,760
const N_CP = 40320;
const N_UDEP = 40320;
const N_SP = 24;

const CNK = new Int32Array(13 * 5);
for (let n = 0; n <= 12; n++) {
  CNK[n * 5] = 1;
  for (let k = 1; k <= 4 && k <= n; k++) {
    CNK[n * 5 + k] = CNK[(n - 1) * 5 + (k - 1)] + CNK[(n - 1) * 5 + k];
  }
}

function getTwist(co: Uint8Array): number {
  let r = 0;
  for (let i = 0; i < 7; i++) r = r * 3 + co[i];
  return r;
}

function setTwist(co: Uint8Array, twist: number): void {
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    const v = twist % 3;
    co[i] = v;
    sum += v;
    twist = (twist / 3) | 0;
  }
  co[7] = (3 - (sum % 3)) % 3;
}

function getFlip(eo: Uint8Array): number {
  let r = 0;
  for (let i = 0; i < 11; i++) r = (r << 1) | eo[i];
  return r;
}

function setFlip(eo: Uint8Array, flip: number): void {
  let parity = 0;
  for (let i = 10; i >= 0; i--) {
    const v = flip & 1;
    eo[i] = v;
    parity ^= v;
    flip >>= 1;
  }
  eo[11] = parity;
}

function getSlice(ep: Uint8Array): number {
  let idx = 0;
  let k = 0;
  for (let i = 11; i >= 0; i--) {
    if (ep[i] >= 8) {
      idx += CNK[(11 - i) * 5 + (k + 1)];
      k++;
    }
  }
  return idx;
}

function setSlice(ep: Uint8Array, idx: number): void {
  let k = 4;
  let sliceEdge = 8;
  let otherEdge = 0;
  for (let i = 0; i < 12; i++) {
    const c = CNK[(11 - i) * 5 + k];
    if (k > 0 && idx >= c) {
      idx -= c;
      ep[i] = sliceEdge++;
      k--;
    } else {
      ep[i] = otherEdge++;
    }
  }
}

function getPerm8(arr: Uint8Array): number {
  let idx = 0;
  for (let i = 0; i < 7; i++) {
    let c = 0;
    const v = arr[i];
    for (let j = i + 1; j < 8; j++) {
      if (arr[j] < v) c++;
    }
    idx = (idx + c) * (7 - i);
  }
  return idx;
}

const FACT8 = [5040, 720, 120, 24, 6, 2, 1, 1];
function setPerm8(arr: Uint8Array, idx: number): void {
  let avail = 0xff;
  for (let i = 0; i < 8; i++) {
    const f = FACT8[i];
    let q = (idx / f) | 0;
    idx -= q * f;
    let v = 0;
    for (; ; v++) {
      if (avail & (1 << v)) {
        if (q === 0) break;
        q--;
      }
    }
    arr[i] = v;
    avail ^= 1 << v;
  }
}

function getSlicePerm(ep: Uint8Array): number {
  let idx = 0;
  for (let i = 0; i < 3; i++) {
    let c = 0;
    const v = ep[8 + i];
    for (let j = i + 1; j < 4; j++) {
      if (ep[8 + j] < v) c++;
    }
    idx = (idx + c) * (3 - i);
  }
  return idx;
}

const FACT4 = [6, 2, 1, 1];
function setSlicePerm(ep: Uint8Array, idx: number): void {
  let avail = 0x0f;
  for (let i = 0; i < 4; i++) {
    const f = FACT4[i];
    let q = (idx / f) | 0;
    idx -= q * f;
    let v = 0;
    for (; ; v++) {
      if (avail & (1 << v)) {
        if (q === 0) break;
        q--;
      }
    }
    ep[8 + i] = 8 + v;
    avail ^= 1 << v;
  }
}

// -----------------------------------------------------------------------------
// Move Tables & Pruning Tables
// -----------------------------------------------------------------------------

const P2_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const P2_MOVE_FACE = [0, 0, 0, 1, 2, 3, 3, 3, 4, 5];
const IS_G1_MOVE = new Uint8Array(18);
for (const m of P2_MOVES) IS_G1_MOVE[m] = 1;

const moveTwist = new Uint16Array(N_TWIST * 18);
const moveFlip = new Uint16Array(N_FLIP * 18);
const moveSlice = new Uint16Array(N_SLICE * 18);
const moveCp18 = new Uint16Array(N_CP * 18);
const moveCp = new Uint16Array(N_CP * 10);
const moveUdEp = new Uint16Array(N_UDEP * 10);
const moveSp = new Uint16Array(N_SP * 10);

// Phase 1 exact Depth-8 FlipSliceTwist pruning table (4-bit packed, 70.5 MB)
const twistConj = new Uint16Array(N_TWIST * 16);
const fsClassSym = new Int32Array(N_FS);
let prunFST = new Uint8Array(0);

// L1-cached 1D + L2/L3-cached 2D Phase 1 distance tables for pre-filtering prunFST lookups
const distTwist = new Uint8Array(N_TWIST);
const distFlip = new Uint8Array(N_FLIP);
const distSlice = new Uint8Array(N_SLICE);
const prunSliceTwist = new Uint8Array(N_SLICE * N_TWIST);
const prunSliceFlip = new Uint8Array(N_FS);

// Phase 2 pruning tables
const prunSliceCp = new Uint8Array(N_CP * N_SP);
const prunSliceUdEp = new Uint8Array(N_UDEP * N_SP);
const prunCp = new Uint8Array(N_CP);

// L1-cached fast-path masks for rem === 1 and rem === 2 in Phase 1
const twistZeroMask = new Int32Array(N_TWIST);
const flipZeroMask = new Int32Array(N_FLIP);
const sliceZeroMask = new Int32Array(N_SLICE);
const P1_LAST_MASK = new Int32Array(7);
for (let lf = 0; lf <= 6; lf++) {
  let mask = 0;
  for (let m = 0; m < 18; m++) {
    if (IS_G1_MOVE[m]) continue;
    const f = (m / 3) | 0;
    if (lf < 6 && (f === lf || f === lf - 3)) continue;
    mask |= 1 << m;
  }
  P1_LAST_MASK[lf] = mask;
}

function initTables(): void {
  const c = makeSolvedCubie();
  const tmp8 = new Uint8Array(8);
  const tmp12 = new Uint8Array(12);

  // Phase 1 move tables (6 basic quarter-turns + composition)
  for (let i = 0; i < N_TWIST; i++) {
    setTwist(c.co, i);
    for (let f = 0; f < 6; f++) {
      const mc = MOVE_CUBIES[f * 3];
      for (let k = 0; k < 8; k++) tmp8[k] = (c.co[mc.cp[k]] + mc.co[k]) % 3;
      moveTwist[i * 18 + f * 3] = getTwist(tmp8);
    }
  }
  for (let i = 0; i < N_TWIST; i++) {
    for (let f = 0; f < 6; f++) {
      const m1 = moveTwist[i * 18 + f * 3];
      const m2 = moveTwist[m1 * 18 + f * 3];
      moveTwist[i * 18 + f * 3 + 1] = m2;
      moveTwist[i * 18 + f * 3 + 2] = moveTwist[m2 * 18 + f * 3];
    }
  }

  for (let i = 0; i < N_FLIP; i++) {
    setFlip(c.eo, i);
    for (let f = 0; f < 6; f++) {
      const mc = MOVE_CUBIES[f * 3];
      for (let k = 0; k < 12; k++) tmp12[k] = (c.eo[mc.ep[k]] + mc.eo[k]) & 1;
      moveFlip[i * 18 + f * 3] = getFlip(tmp12);
    }
  }
  for (let i = 0; i < N_FLIP; i++) {
    for (let f = 0; f < 6; f++) {
      const m1 = moveFlip[i * 18 + f * 3];
      const m2 = moveFlip[m1 * 18 + f * 3];
      moveFlip[i * 18 + f * 3 + 1] = m2;
      moveFlip[i * 18 + f * 3 + 2] = moveFlip[m2 * 18 + f * 3];
    }
  }

  for (let i = 0; i < N_SLICE; i++) {
    setSlice(c.ep, i);
    for (let f = 0; f < 6; f++) {
      const mc = MOVE_CUBIES[f * 3];
      for (let k = 0; k < 12; k++) tmp12[k] = c.ep[mc.ep[k]];
      moveSlice[i * 18 + f * 3] = getSlice(tmp12);
    }
  }
  for (let i = 0; i < N_SLICE; i++) {
    for (let f = 0; f < 6; f++) {
      const m1 = moveSlice[i * 18 + f * 3];
      const m2 = moveSlice[m1 * 18 + f * 3];
      moveSlice[i * 18 + f * 3 + 1] = m2;
      moveSlice[i * 18 + f * 3 + 2] = moveSlice[m2 * 18 + f * 3];
    }
  }

  // Zero-masks for fast rem === 1 and rem === 2
  for (let i = 0; i < N_TWIST; i++) {
    let mask = 0;
    const off = i * 18;
    for (let m = 0; m < 18; m++) if (!IS_G1_MOVE[m] && moveTwist[off + m] === 0) mask |= 1 << m;
    twistZeroMask[i] = mask;
  }
  for (let i = 0; i < N_FLIP; i++) {
    let mask = 0;
    const off = i * 18;
    for (let m = 0; m < 18; m++) if (!IS_G1_MOVE[m] && moveFlip[off + m] === 0) mask |= 1 << m;
    flipZeroMask[i] = mask;
  }
  for (let i = 0; i < N_SLICE; i++) {
    let mask = 0;
    const off = i * 18;
    for (let m = 0; m < 18; m++) if (!IS_G1_MOVE[m] && moveSlice[off + m] === 0) mask |= 1 << m;
    sliceZeroMask[i] = mask;
  }

  // 1D Phase 1 distance tables (L1-cached pre-filter for prunFST)
  const buildDist1D = (dist: Uint8Array, moveTbl: Uint16Array, n: number): void => {
    dist.fill(255);
    dist[0] = 0;
    let done = 1;
    let d = 0;
    while (done < n) {
      for (let i = 0; i < n; i++) {
        if (dist[i] !== d) continue;
        const off = i * 18;
        for (let m = 0; m < 18; m++) {
          const nxt = moveTbl[off + m];
          if (dist[nxt] === 255) {
            dist[nxt] = d + 1;
            done++;
          }
        }
      }
      d++;
    }
  };
  buildDist1D(distTwist, moveTwist, N_TWIST);
  buildDist1D(distFlip, moveFlip, N_FLIP);
  buildDist1D(distSlice, moveSlice, N_SLICE);

  // D4h conjugation for twist, flip, slice
  const tmpC = makeSolvedCubie();
  for (let t = 0; t < N_TWIST; t++) {
    setTwist(tmpC.co, t);
    for (let s = 0; s < 16; s++) twistConj[(t << 4) | s] = getTwist(conjD4h(tmpC, s).co);
  }

  const conjSlice = new Uint16Array(N_SLICE * 16);
  const sliceFlipMask = new Uint16Array(N_SLICE * 16);
  const pureFlipConj = new Uint16Array(N_FLIP * 16);
  for (let sl = 0; sl < N_SLICE; sl++) {
    setSlice(tmpC.ep, sl);
    tmpC.eo.fill(0);
    for (let s = 0; s < 16; s++) {
      const cc = invConjD4h(tmpC, s);
      conjSlice[(sl << 4) | s] = getSlice(cc.ep);
      sliceFlipMask[(sl << 4) | s] = getFlip(cc.eo);
    }
  }
  tmpC.ep.set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  for (let fl = 0; fl < N_FLIP; fl++) {
    setFlip(tmpC.eo, fl);
    for (let s = 0; s < 16; s++) {
      pureFlipConj[(fl << 4) | s] = getFlip(invConjD4h(tmpC, s).eo);
    }
  }

  // Partition (slice, flip) into 64,430 D4h equivalence classes
  fsClassSym.fill(-1);
  const fsRepSlice = new Uint16Array(64430);
  const fsRepFlip = new Uint16Array(64430);
  const fsSelfSym = new Uint16Array(64430);
  let nFsClass = 0;
  for (let sl = 0; sl < N_SLICE; sl++) {
    const slBase = sl << 11;
    const slSymBase = sl << 4;
    for (let fl = 0; fl < N_FLIP; fl++) {
      const raw = slBase | fl;
      if (fsClassSym[raw] !== -1) continue;
      const cls = nFsClass++;
      fsRepSlice[cls] = sl;
      fsRepFlip[cls] = fl;
      let stab = 0;
      const flSymBase = fl << 4;
      for (let s = 0; s < 16; s++) {
        const csl = conjSlice[slSymBase | s];
        const cfl = pureFlipConj[flSymBase | s] ^ sliceFlipMask[slSymBase | s];
        const craw = (csl << 11) | cfl;
        if (craw === raw) stab |= 1 << s;
        if (fsClassSym[craw] === -1) fsClassSym[craw] = (cls << 4) | s;
      }
      fsSelfSym[cls] = stab;
    }
  }

  // Build 2D L2/L3-cached prunSliceTwist (1.08 MB) and prunSliceFlip (1.01 MB)
  {
    const q2 = new Int32Array(N_SLICE * N_TWIST);
    prunSliceTwist.fill(255);
    prunSliceTwist[0] = 0;
    let h = 0;
    let t = 0;
    q2[t++] = 0;
    while (h < t) {
      const cur = q2[h++];
      const d = prunSliceTwist[cur] + 1;
      const sl = (cur / N_TWIST) | 0;
      const tw = cur - sl * N_TWIST;
      const sOff = sl * 18;
      const tOff = tw * 18;
      for (let m = 0; m < 18; m++) {
        const nxt = moveSlice[sOff + m] * N_TWIST + moveTwist[tOff + m];
        if (prunSliceTwist[nxt] === 255) {
          prunSliceTwist[nxt] = d;
          q2[t++] = nxt;
        }
      }
    }

    prunSliceFlip.fill(255);
    prunSliceFlip[0] = 0;
    h = 0;
    t = 0;
    q2[t++] = 0;
    while (h < t) {
      const cur = q2[h++];
      const d = prunSliceFlip[cur] + 1;
      const sOff = (cur >> 11) * 18;
      const fOff = (cur & 2047) * 18;
      for (let m = 0; m < 18; m++) {
        const nxt = (moveSlice[sOff + m] << 11) | moveFlip[fOff + m];
        if (prunSliceFlip[nxt] === 255) {
          prunSliceFlip[nxt] = d;
          q2[t++] = nxt;
        }
      }
    }
  }

  // Precompute fsMove for fast sequential prunFST BFS
  const fsMove = new Int32Array(nFsClass * 18);
  for (let fc = 0; fc < nFsClass; fc++) {
    const sOff = fsRepSlice[fc] * 18;
    const fOff = fsRepFlip[fc] * 18;
    const dst = fc * 18;
    for (let m = 0; m < 18; m++) {
      fsMove[dst + m] = fsClassSym[(moveSlice[sOff + m] << 11) | moveFlip[fOff + m]];
    }
  }

  // Build Depth-8 exact FlipSliceTwist pruning table (4-bit packed: 70.5 MB)
  // Default value 9 means "distance >= 9"; distances 0..8 are 100% exact!
  const totalFST = nFsClass * N_TWIST;
  prunFST = new Uint8Array((totalFST + 1) >> 1);
  prunFST.fill(0x99);

  // Queue holds depths 0..7 (~851,310 states), packed as (fc << 12) | tw
  const queue = new Int32Array(900_000);
  let qHead = 0;
  let qTail = 0;
  prunFST[0] = 0x90; // idx 0 -> 0, idx 1 -> 9
  queue[qTail++] = 0;

  for (let d = 0; d <= 7; d++) {
    const nextD = d + 1;
    const pushNext = nextD <= 7;
    const levelEnd = qTail;
    while (qHead < levelEnd) {
      const cur = queue[qHead++];
      const fc = cur >> 12;
      const tw = cur & 4095;
      const fsOff = fc * 18;
      const tOff = tw * 18;
      for (let m = 0; m < 18; m++) {
        const cs = fsMove[fsOff + m];
        const nfc = cs >> 4;
        const ntw = twistConj[(moveTwist[tOff + m] << 4) | (cs & 15)];
        const nIdx = nfc * N_TWIST + ntw;
        const b = nIdx >> 1;
        const val = (nIdx & 1) ? (prunFST[b] >> 4) : (prunFST[b] & 15);
        if (val === 9) {
          if (nIdx & 1) prunFST[b] = (prunFST[b] & 0x0f) | (nextD << 4);
          else prunFST[b] = (prunFST[b] & 0xf0) | nextD;
          if (pushNext) queue[qTail++] = (nfc << 12) | ntw;
          let stab = fsSelfSym[nfc];
          if (stab > 1) {
            stab &= ~1;
            const ntwBase = ntw << 4;
            const nfcBase = nfc * N_TWIST;
            while (stab !== 0) {
              const s2 = 31 - Math.clz32(stab & -stab);
              stab &= stab - 1;
              const ntw2 = twistConj[ntwBase | s2];
              const nIdx2 = nfcBase + ntw2;
              const b2 = nIdx2 >> 1;
              const v2 = (nIdx2 & 1) ? (prunFST[b2] >> 4) : (prunFST[b2] & 15);
              if (v2 === 9) {
                if (nIdx2 & 1) prunFST[b2] = (prunFST[b2] & 0x0f) | (nextD << 4);
                else prunFST[b2] = (prunFST[b2] & 0xf0) | nextD;
                if (pushNext) queue[qTail++] = (nfc << 12) | ntw2;
              }
            }
          }
        }
      }
    }
  }

  // Phase 1+2 full 18-move CP table (6 quarter-turns + composition) and 10-move projection
  for (let i = 0; i < N_CP; i++) {
    setPerm8(c.cp, i);
    for (let f = 0; f < 6; f++) {
      const mc = MOVE_CUBIES[f * 3];
      for (let k = 0; k < 8; k++) tmp8[k] = c.cp[mc.cp[k]];
      moveCp18[i * 18 + f * 3] = getPerm8(tmp8);
    }
  }
  for (let i = 0; i < N_CP; i++) {
    const off18 = i * 18;
    for (let f = 0; f < 6; f++) {
      const m1 = moveCp18[off18 + f * 3];
      const m2 = moveCp18[m1 * 18 + f * 3];
      moveCp18[off18 + f * 3 + 1] = m2;
      moveCp18[off18 + f * 3 + 2] = moveCp18[m2 * 18 + f * 3];
    }
    const off10 = i * 10;
    for (let j = 0; j < 10; j++) moveCp[off10 + j] = moveCp18[off18 + P2_MOVES[j]];
  }

  // Phase 2 UD-EP move table (6 generators + composition)
  const P2_GENS = [0, 3, 4, 5, 8, 9];

  for (let i = 0; i < N_UDEP; i++) {
    setPerm8(c.ep, i);
    for (let g = 0; g < 6; g++) {
      const j = P2_GENS[g];
      const mc = MOVE_CUBIES[P2_MOVES[j]];
      for (let k = 0; k < 8; k++) tmp8[k] = c.ep[mc.ep[k]];
      moveUdEp[i * 10 + j] = getPerm8(tmp8);
    }
  }
  for (let i = 0; i < N_UDEP; i++) {
    const u1 = moveUdEp[i * 10 + 0];
    const u2 = moveUdEp[u1 * 10 + 0];
    moveUdEp[i * 10 + 1] = u2;
    moveUdEp[i * 10 + 2] = moveUdEp[u2 * 10 + 0];
    const d1 = moveUdEp[i * 10 + 5];
    const d2 = moveUdEp[d1 * 10 + 5];
    moveUdEp[i * 10 + 6] = d2;
    moveUdEp[i * 10 + 7] = moveUdEp[d2 * 10 + 5];
  }

  for (let i = 0; i < N_SP; i++) {
    setSlicePerm(c.ep, i);
    for (let j = 0; j < 10; j++) {
      const mc = MOVE_CUBIES[P2_MOVES[j]];
      for (let k = 8; k < 12; k++) tmp12[k] = c.ep[mc.ep[k]];
      moveSp[i * 10 + j] = getSlicePerm(tmp12);
    }
  }

  // Bidirectional BFS for Phase 2 pruning tables
  const buildPrunP2 = (table: Uint8Array, moveA: Uint16Array): void => {
    const total = N_CP * N_SP;
    table.fill(255);
    table[0] = 0;
    let done = 1;
    let depth = 0;
    while (done < total) {
      const nextD = depth + 1;
      if (done * 2 < total) {
        for (let a = 0; a < N_CP; a++) {
          const aBase = a * N_SP;
          const aOff = a * 10;
          for (let b = 0; b < N_SP; b++) {
            if (table[aBase + b] !== depth) continue;
            const bOff = b * 10;
            for (let m = 0; m < 10; m++) {
              const nxt = moveA[aOff + m] * N_SP + moveSp[bOff + m];
              if (table[nxt] === 255) {
                table[nxt] = nextD;
                done++;
              }
            }
          }
        }
      } else {
        for (let a = 0; a < N_CP; a++) {
          const aBase = a * N_SP;
          const aOff = a * 10;
          for (let b = 0; b < N_SP; b++) {
            const cur = aBase + b;
            if (table[cur] !== 255) continue;
            const bOff = b * 10;
            for (let m = 0; m < 10; m++) {
              if (table[moveA[aOff + m] * N_SP + moveSp[bOff + m]] === depth) {
                table[cur] = nextD;
                done++;
                break;
              }
            }
          }
        }
      }
      depth = nextD;
    }
  };

  buildPrunP2(prunSliceCp, moveCp);
  buildPrunP2(prunSliceUdEp, moveUdEp);

  // 40 KB min-over-slice CP pruning table for fast leaf pre-filtering
  for (let a = 0; a < N_CP; a++) {
    let mn = 255;
    const base = a * N_SP;
    for (let b = 0; b < N_SP; b++) {
      const v = prunSliceCp[base + b];
      if (v < mn) mn = v;
    }
    prunCp[a] = mn;
  }
}

// -----------------------------------------------------------------------------
// Two-Phase 6-View Search
// -----------------------------------------------------------------------------

const P1_VALID_NEXT: number[][] = [];
for (let lf = 0; lf <= 6; lf++) {
  const list: number[] = [];
  for (let m = 0; m < 18; m++) {
    const f = (m / 3) | 0;
    if (lf < 6 && (f === lf || f === lf - 3)) continue;
    list.push(m);
  }
  P1_VALID_NEXT.push(list);
}

const P2_VALID_NEXT: number[][] = [];
for (let lf = 0; lf <= 6; lf++) {
  const list: number[] = [];
  for (let j = 0; j < 10; j++) {
    const f = P2_MOVE_FACE[j];
    if (lf < 6 && (f === lf || f === lf - 3)) continue;
    list.push(j);
  }
  P2_VALID_NEXT.push(list);
}

const P2_FIRST_AFTER_P1: number[][] = [];
for (let lf = 0; lf <= 6; lf++) {
  const list: number[] = [];
  for (let j = 0; j < 10; j++) {
    const f = P2_MOVE_FACE[j];
    if (lf < 6 && f === lf) continue;
    list.push(j);
  }
  P2_FIRST_AFTER_P1.push(list);
}

function mapViewMovesToOriginal(moves: number[], axis: number, isInv: boolean): number[] {
  const faceMap = AXIS_FACE_MAP[axis];
  const out = new Array<number>(moves.length);
  if (!isInv) {
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      out[i] = faceMap[(m / 3) | 0] * 3 + (m % 3);
    }
  } else {
    for (let i = 0; i < moves.length; i++) {
      const m = moves[moves.length - 1 - i];
      out[i] = faceMap[(m / 3) | 0] * 3 + (2 - (m % 3));
    }
  }
  return out;
}

const NON_G1_MOVES = [3, 5, 6, 8, 12, 14, 15, 17];

function simplifyMoves(moves: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < moves.length; i++) {
    let m = moves[i];
    if (out.length > 0) {
      const prev = out[out.length - 1];
      if (((prev / 3) | 0) === ((m / 3) | 0)) {
        const sum = ((prev % 3) + 1 + (m % 3) + 1) % 4;
        out.pop();
        if (sum > 0) out.push(((m / 3) | 0) * 3 + (sum - 1));
        continue;
      }
      if (out.length > 1) {
        const prev2 = out[out.length - 2];
        const fPrev = (prev / 3) | 0;
        const fCur = (m / 3) | 0;
        if (((prev2 / 3) | 0) === fCur && (fPrev % 3) === (fCur % 3)) {
          const sum = ((prev2 % 3) + 1 + (m % 3) + 1) % 4;
          out.pop();
          out.pop();
          if (sum > 0) out.push(fCur * 3 + (sum - 1));
          out.push(prev);
          continue;
        }
      }
    }
    out.push(m);
  }
  return out;
}

interface ViewState {
  axis: number;
  isInv: boolean;
  postMove: number;
  extraLen: number;
  twist: number;
  flip: number;
  slice: number;
  cp0: number;
  ep0: Uint8Array;
}

const gCpStack = new Int32Array(25);
const gEpStack: Uint8Array[] = [];
for (let d = 0; d <= 24; d++) gEpStack.push(new Uint8Array(12));
let gSyncedCp = 0;
let gSyncedEp = 0;

const p1Moves = new Int32Array(25);
const p2Moves = new Int32Array(25);
let gBestMoves: number[] | null = null;
let gBestLen = 30;
let gTargetLen = 14;
let gNodes = 0;
let gViewLimit = 0;
let gLeafP2Limit = 0;
let gNextD1 = 0;
let gNextVi = 0;

function getFST(slice: number, flip: number, twist: number): number {
  const cs = fsClassSym[(slice << 11) | flip];
  const idx = (cs >> 4) * N_TWIST + twistConj[(twist << 4) | (cs & 15)];
  return (idx & 1) ? (prunFST[idx >> 1] >> 4) : (prunFST[idx >> 1] & 15);
}

function searchPhase2(
  cp: number,
  udEp: number,
  sp: number,
  rem: number,
  depth: number,
  lastFace: number,
  isFirst: boolean,
): boolean {
  gNodes++;
  if (gNodes >= gLeafP2Limit) return false;
  if (rem === 0) return cp === 0 && udEp === 0 && sp === 0;

  const valid = isFirst ? P2_FIRST_AFTER_P1[lastFace] : P2_VALID_NEXT[lastFace];
  const cpOff = cp * 10;
  const epOff = udEp * 10;
  const spOff = sp * 10;
  const rem1 = rem - 1;

  if (rem1 === 0) {
    for (let i = 0; i < valid.length; i++) {
      const j = valid[i];
      if (moveSp[spOff + j] === 0 && moveCp[cpOff + j] === 0 && moveUdEp[epOff + j] === 0) {
        p2Moves[depth] = P2_MOVES[j];
        return true;
      }
    }
    return false;
  }

  for (let i = 0; i < valid.length; i++) {
    const j = valid[i];
    const nSp = moveSp[spOff + j];
    const nCp = moveCp[cpOff + j];
    if (prunSliceCp[nCp * N_SP + nSp] > rem1) continue;
    const nEp = moveUdEp[epOff + j];
    if (prunSliceUdEp[nEp * N_SP + nSp] > rem1) continue;
    p2Moves[depth] = P2_MOVES[j];
    if (searchPhase2(nCp, nEp, nSp, rem1, depth + 1, P2_MOVE_FACE[j], false)) {
      return true;
    }
    if (gNodes >= gLeafP2Limit) return false;
  }
  return false;
}

function tryPhase2(v: ViewState, d1: number, lastFace: number): void {
  const p2Cap = gBestMoves === null ? 13 : 12;
  let maxD2 = gBestLen - 1 - d1 - v.extraLen;
  if (maxD2 > p2Cap) maxD2 = p2Cap;
  if (maxD2 < 0) return;

  let cp = gCpStack[gSyncedCp];
  for (let k = gSyncedCp; k < d1; k++) {
    cp = moveCp18[cp * 18 + p1Moves[k]];
    gCpStack[k + 1] = cp;
  }
  gSyncedCp = d1;

  if (prunCp[cp] > maxD2) return;

  for (let k = gSyncedEp; k < d1; k++) {
    const mc = MOVE_CUBIES[p1Moves[k]];
    const prevEp = gEpStack[k];
    const nextEp = gEpStack[k + 1];
    for (let i = 0; i < 12; i++) nextEp[i] = prevEp[mc.ep[i]];
  }
  gSyncedEp = d1;

  const sp = getSlicePerm(gEpStack[d1]);
  const hCp = prunSliceCp[cp * N_SP + sp];
  if (hCp > maxD2) return;

  const udEp = getPerm8(gEpStack[d1]);
  const hEp = prunSliceUdEp[udEp * N_SP + sp];
  const minD2 = hCp > hEp ? hCp : hEp;
  if (minD2 > maxD2) return;

  const perLeafCap = gBestMoves === null ? 50_000 : 12_000;
  gLeafP2Limit = gNodes + perLeafCap < gViewLimit ? gNodes + perLeafCap : gViewLimit;

  for (let d2 = minD2; d2 <= maxD2; d2++) {
    if (d1 + d2 + v.extraLen >= gBestLen) break;
    if (searchPhase2(cp, udEp, sp, d2, 0, lastFace, true)) {
      const combined: number[] = [];
      for (let i = 0; i < d1; i++) combined.push(p1Moves[i]);
      for (let i = 0; i < d2; i++) combined.push(p2Moves[i]);
      if (v.postMove >= 0) combined.push(v.postMove);
      const mapped = simplifyMoves(mapViewMovesToOriginal(combined, v.axis, v.isInv));
      if (mapped.length < gBestLen) {
        gBestMoves = mapped;
        gBestLen = mapped.length;
      }
      return;
    }
    if (gNodes >= gLeafP2Limit) return;
  }
}

function searchPhase1(
  v: ViewState,
  twist: number,
  flip: number,
  slice: number,
  rem: number,
  depth: number,
  lastFace: number,
): void {
  gNodes++;
  if (gNodes >= gViewLimit || gBestLen <= gTargetLen) return;

  if (rem === 0) {
    if (twist === 0 && flip === 0 && slice === 0) {
      tryPhase2(v, depth, lastFace);
    }
    return;
  }

  if (rem === 1) {
    let mask = twistZeroMask[twist] & flipZeroMask[flip] & sliceZeroMask[slice] & P1_LAST_MASK[lastFace];
    while (mask !== 0) {
      const m = 31 - Math.clz32(mask & -mask);
      mask &= mask - 1;
      p1Moves[depth] = m;
      if (gSyncedCp > depth) gSyncedCp = depth;
      if (gSyncedEp > depth) gSyncedEp = depth;
      tryPhase2(v, depth + 1, (m / 3) | 0);
      if (gNodes >= gViewLimit || gBestLen <= gTargetLen) return;
    }
    return;
  }

  const tOff = twist * 18;
  const fOff = flip * 18;
  const sOff = slice * 18;

  if (rem === 2) {
    const valid = P1_VALID_NEXT[lastFace];
    for (let i = 0; i < valid.length; i++) {
      const m = valid[i];
      const nTwist = moveTwist[tOff + m];
      const tm = twistZeroMask[nTwist];
      if (tm === 0) continue;
      const nFlip = moveFlip[fOff + m];
      let mask = tm & flipZeroMask[nFlip];
      if (mask === 0) continue;
      const nSlice = moveSlice[sOff + m];
      mask &= sliceZeroMask[nSlice];
      if (mask === 0) continue;
      mask &= P1_LAST_MASK[(m / 3) | 0];
      if (mask === 0) continue;
      if (nTwist === 0 && nFlip === 0 && nSlice === 0) continue;
      p1Moves[depth] = m;
      if (gSyncedCp > depth) gSyncedCp = depth;
      if (gSyncedEp > depth) gSyncedEp = depth;
      while (mask !== 0) {
        const m2 = 31 - Math.clz32(mask & -mask);
        mask &= mask - 1;
        p1Moves[depth + 1] = m2;
        if (gSyncedCp > depth + 1) gSyncedCp = depth + 1;
        if (gSyncedEp > depth + 1) gSyncedEp = depth + 1;
        tryPhase2(v, depth + 2, (m2 / 3) | 0);
        if (gNodes >= gViewLimit || gBestLen <= gTargetLen) return;
      }
    }
    return;
  }

  const valid = P1_VALID_NEXT[lastFace];
  const rem1 = rem - 1;

  if (rem1 >= 9) {
    for (let i = 0; i < valid.length; i++) {
      const m = valid[i];
      const nTwist = moveTwist[tOff + m];
      const nFlip = moveFlip[fOff + m];
      const nSlice = moveSlice[sOff + m];
      if (nTwist === 0 && nFlip === 0 && nSlice === 0) continue;
      p1Moves[depth] = m;
      if (gSyncedCp > depth) gSyncedCp = depth;
      if (gSyncedEp > depth) gSyncedEp = depth;
      searchPhase1(v, nTwist, nFlip, nSlice, rem1, depth + 1, (m / 3) | 0);
      if (gNodes >= gViewLimit || gBestLen <= gTargetLen) return;
    }
    return;
  }

  if (rem1 === 8) {
    for (let i = 0; i < valid.length; i++) {
      const m = valid[i];
      const nTwist = moveTwist[tOff + m];
      const nFlip = moveFlip[fOff + m];
      const nSlice = moveSlice[sOff + m];
      const cs = fsClassSym[(nSlice << 11) | nFlip];
      const idx = (cs >> 4) * N_TWIST + twistConj[(nTwist << 4) | (cs & 15)];
      const h = (idx & 1) ? (prunFST[idx >> 1] >> 4) : (prunFST[idx >> 1] & 15);
      if (h > 8 || h === 0) continue;

      p1Moves[depth] = m;
      if (gSyncedCp > depth) gSyncedCp = depth;
      if (gSyncedEp > depth) gSyncedEp = depth;
      searchPhase1(v, nTwist, nFlip, nSlice, 8, depth + 1, (m / 3) | 0);
      if (gNodes >= gViewLimit || gBestLen <= gTargetLen) return;
    }
    return;
  }

  if (rem1 >= 6) {
    for (let i = 0; i < valid.length; i++) {
      const m = valid[i];
      const nTwist = moveTwist[tOff + m];
      const nSlice = moveSlice[sOff + m];
      if (prunSliceTwist[nSlice * N_TWIST + nTwist] > rem1) continue;
      const nFlip = moveFlip[fOff + m];
      const sfIdx = (nSlice << 11) | nFlip;
      if (prunSliceFlip[sfIdx] > rem1) continue;

      const cs = fsClassSym[sfIdx];
      const idx = (cs >> 4) * N_TWIST + twistConj[(nTwist << 4) | (cs & 15)];
      const h = (idx & 1) ? (prunFST[idx >> 1] >> 4) : (prunFST[idx >> 1] & 15);
      if (h > rem1 || h === 0) continue;

      p1Moves[depth] = m;
      if (gSyncedCp > depth) gSyncedCp = depth;
      if (gSyncedEp > depth) gSyncedEp = depth;
      searchPhase1(v, nTwist, nFlip, nSlice, rem1, depth + 1, (m / 3) | 0);
      if (gNodes >= gViewLimit || gBestLen <= gTargetLen) return;
    }
    return;
  }

  for (let i = 0; i < valid.length; i++) {
    const m = valid[i];
    const nTwist = moveTwist[tOff + m];
    if (distTwist[nTwist] > rem1) continue;
    const nSlice = moveSlice[sOff + m];
    if (distSlice[nSlice] > rem1) continue;
    if (prunSliceTwist[nSlice * N_TWIST + nTwist] > rem1) continue;
    const nFlip = moveFlip[fOff + m];
    if (distFlip[nFlip] > rem1) continue;
    const sfIdx = (nSlice << 11) | nFlip;
    if (prunSliceFlip[sfIdx] > rem1) continue;

    const cs = fsClassSym[sfIdx];
    const idx = (cs >> 4) * N_TWIST + twistConj[(nTwist << 4) | (cs & 15)];
    const h = (idx & 1) ? (prunFST[idx >> 1] >> 4) : (prunFST[idx >> 1] & 15);
    if (h > rem1 || h === 0) continue;

    p1Moves[depth] = m;
    if (gSyncedCp > depth) gSyncedCp = depth;
    if (gSyncedEp > depth) gSyncedEp = depth;
    searchPhase1(v, nTwist, nFlip, nSlice, rem1, depth + 1, (m / 3) | 0);
    if (gNodes >= gViewLimit || gBestLen <= gTargetLen) return;
  }
}

function makeView(conj: Cubie, axis: number, isInv: boolean, postMove: number): ViewState {
  const ep0 = new Uint8Array(12);
  ep0.set(conj.ep);
  return {
    axis,
    isInv,
    postMove,
    extraLen: postMove >= 0 ? 1 : 0,
    twist: getTwist(conj.co),
    flip: getFlip(conj.eo),
    slice: getSlice(conj.ep),
    cp0: getPerm8(conj.cp),
    ep0,
  };
}

function runViewSet(
  views: ViewState[],
  budget: number,
  targetLen: number,
  startD1: number,
  maxD1 = 20,
  startVi = 0,
): number {
  gNodes = 0;
  gTargetLen = targetLen;
  gNextD1 = startD1;
  gNextVi = startVi;
  let vi0 = startVi;
  for (let d1 = startD1; d1 <= maxD1 && d1 < gBestLen && gNodes < budget && gBestLen > targetLen; d1++) {
    for (let vi = vi0; vi < views.length; vi++) {
      const v = views[vi];
      if (d1 + v.extraLen >= gBestLen) {
        gNextD1 = d1;
        gNextVi = vi + 1;
        continue;
      }
      const h1 = getFST(v.slice, v.flip, v.twist);
      if (h1 > d1 || (d1 > 0 && h1 === 0)) {
        gNextD1 = d1;
        gNextVi = vi + 1;
        continue;
      }
      const remViews = views.length - vi;
      const fairSlice = Math.ceil((budget - gNodes) / remViews);
      gViewLimit = gNodes + fairSlice;
      if (gViewLimit > budget) gViewLimit = budget;
      gCpStack[0] = v.cp0;
      gEpStack[0].set(v.ep0);
      gSyncedCp = 0;
      gSyncedEp = 0;
      searchPhase1(v, v.twist, v.flip, v.slice, d1, 0, 6);
      if (gNodes >= budget || gBestLen <= targetLen) {
        gNextD1 = d1;
        gNextVi = vi;
        return gNodes;
      }
      gNextD1 = d1;
      gNextVi = vi + 1;
    }
    vi0 = 0;
    gNextD1 = d1 + 1;
    gNextVi = 0;
  }
  return gNodes;
}

interface CubeJob {
  id: string;
  baseConjs: Cubie[];
  baseViews: ViewState[];
  bestMoves: number[];
  bestLen: number;
  nodesUsed: number;
  baseNextD1: number;
  baseNextVi: number;
}

// -----------------------------------------------------------------------------
// Main entrypoint
// -----------------------------------------------------------------------------

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const AVG_BUDGET_PER_CUBE = 2_500_000;
const PASS1_BUDGET = 1_500_000;
const S1_CAP = 1_200_000;
const D13_CAP = 3_500_000;
const DEEP_CAP = 2_500_000;
const TARGET_LEN = 14;

initTables();

const ids = readdirSync(INPUT_DIR).sort();
const totalBudget = AVG_BUDGET_PER_CUBE * ids.length;
let totalUsed = 0;

const jobs: CubeJob[] = [];
for (const id of ids) {
  const facelets = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
  const cube = parseFacelets(facelets);
  if (isSolvedCubie(cube)) {
    jobs.push({ id, baseConjs: [], baseViews: [], bestMoves: [], bestLen: 0, nodesUsed: 0, baseNextD1: 99, baseNextVi: 0 });
    continue;
  }
  const invCube = invertCubie(cube);
  const baseConjs: Cubie[] = [];
  const baseViews: ViewState[] = [];
  for (let axis = 0; axis < 3; axis++) {
    for (let inv = 0; inv < 2; inv++) {
      const base = inv === 0 ? cube : invCube;
      const conj = multiplyCubie(AXIS_SYM_INV[axis], multiplyCubie(base, AXIS_SYM[axis]));
      baseConjs.push(conj);
      baseViews.push(makeView(conj, axis, inv === 1, -1));
    }
  }
  gBestMoves = null;
  gBestLen = 30;
  // Pass 1: complete Phase 1 depth <= 12 cleanly on all 6 base views
  const used = runViewSet(baseViews, PASS1_BUDGET, 16, 0, 12, 0);
  totalUsed += used;
  jobs.push({
    id,
    baseConjs,
    baseViews,
    bestMoves: gBestMoves ?? [],
    bestLen: gBestLen,
    nodesUsed: used,
    baseNextD1: gNextD1,
    baseNextVi: gNextVi,
  });
}

// Pass 2: Fair per-stage budget reallocation (19-move cubes first, then 18, then 17, then deeper)
const stages: Array<['s1' | 'd13' | 'deep', number, number]> = [
  ['s1', 19, 17],
  ['d13', 19, 17],
  ['s1', 18, 17],
  ['d13', 18, 17],
  ['s1', 17, 16],
  ['d13', 17, 16],
  ['deep', 16, TARGET_LEN],
];

const doneStage = jobs.map(() => ({ s1: false, d13: false, deep: false }));

for (const [kind, minLen, stopLen] of stages) {
  while (totalUsed < totalBudget) {
    let pick = -1;
    let eligCount = 0;
    for (let i = 0; i < jobs.length; i++) {
      const j = jobs[i];
      if (j.bestLen < minLen || doneStage[i][kind]) continue;
      if (kind === 'd13' && j.baseNextD1 > 13) {
        doneStage[i].d13 = true;
        continue;
      }
      eligCount++;
      if (
        pick === -1 ||
        j.bestLen > jobs[pick].bestLen ||
        (j.bestLen === jobs[pick].bestLen && j.nodesUsed < jobs[pick].nodesUsed)
      ) {
        pick = i;
      }
    }
    if (pick === -1) break;
    doneStage[pick][kind] = true;
    const job = jobs[pick];
    const rem = totalBudget - totalUsed;
    const cap = kind === 's1' ? S1_CAP : kind === 'd13' ? D13_CAP : DEEP_CAP;
    const fair = Math.ceil(rem / eligCount);
    const budget = rem < (cap < fair ? cap : fair) ? rem : cap < fair ? cap : fair;
    gBestMoves = job.bestMoves;
    gBestLen = job.bestLen;

    if (kind === 's1') {
      const shiftedViews: ViewState[] = [];
      for (let b = 0; b < 6; b++) {
        const axis = b >> 1;
        const isInv = (b & 1) === 1;
        const conj = job.baseConjs[b];
        for (let mi = 0; mi < NON_G1_MOVES.length; mi++) {
          const m = NON_G1_MOVES[mi];
          shiftedViews.push(makeView(multiplyCubie(MOVE_CUBIES[m], conj), axis, isInv, m));
        }
      }
      const used = runViewSet(shiftedViews, budget, stopLen, 0, 12, 0);
      totalUsed += used;
      job.nodesUsed += used;
    } else if (kind === 'd13') {
      const used = runViewSet(job.baseViews, budget, stopLen, job.baseNextD1, 13, job.baseNextVi);
      job.baseNextD1 = gNextD1;
      job.baseNextVi = gNextVi;
      totalUsed += used;
      job.nodesUsed += used;
    } else {
      const used = runViewSet(job.baseViews, budget, stopLen, job.baseNextD1, 20, job.baseNextVi);
      job.baseNextD1 = gNextD1;
      job.baseNextVi = gNextVi;
      totalUsed += used;
      job.nodesUsed += used;
    }
    job.bestMoves = gBestMoves ?? job.bestMoves;
    job.bestLen = gBestLen;
  }
}

for (const job of jobs) {
  mkdirSync(join(OUTPUT_DIR, job.id), { recursive: true });
  writeFileSync(join(OUTPUT_DIR, job.id, 'solution.txt'), job.bestMoves.map((m) => MOVE_NAMES[m]).join(' ') + '\n');
}

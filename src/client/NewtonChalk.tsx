import React, { useEffect, useRef, useState } from 'react';
import type { DailyPuzzle, MedalTier } from '../shared/physics';
import { soundEngine } from './audio';
import newtonPortraitUrl from './assets/newton-portrait.jpg';

export type NewtonMood = 'challenge' | 'quizzical' | 'impressed';

/** One-line kit / fragile-span rule appended to the daily briefing. */
function getKitBriefing(puzzle: DailyPuzzle): string {
  const parts: string[] = [];
  if (puzzle.kit === 'iron-cedar') {
    parts.push('Iron & Cedar day: no DMP damper, no LED lead. Stack on Cast Iron.');
  } else if (puzzle.kit === 'heavy-foundry') {
    parts.push('Heavy Foundry day: only BRS, IRN and LED. Counterweight leverage wins.');
  }
  if (puzzle.fragileZone) {
    parts.push(
      `Fragile span: over ${puzzle.fragileZone.maxMass}kg inside the timber and it cracks.`
    );
  }
  return parts.join(' ');
}

export function getNewtonChallengeLine(puzzle: DailyPuzzle): string {
  const kitLine = getKitBriefing(puzzle);
  const base = getBaseChallengeLine(puzzle);
  if (!kitLine) return base;
  // Pure kit days lead with the kit rule; modifier days keep their hook and add the rule.
  return puzzle.wind || puzzle.ballast || puzzle.noBuildZones?.length
    ? `${base} ${kitLine}`
    : kitLine;
}

function getBaseChallengeLine(puzzle: DailyPuzzle): string {
  if (puzzle.modifierLabel?.includes('COMMUNITY PICK')) {
    return 'A fellow architect drafted this rig. Prove it obeys ∑τ = 0.';
  }
  if (puzzle.wind && puzzle.noBuildZones?.length) {
    return 'An apple falls straight. Today, crosswind and a no-build gap disagree.';
  }
  if (puzzle.ballast && puzzle.noBuildZones?.length) {
    return 'Objects in motion stay in motion. Bridge the gap and tame the steel sphere.';
  }
  if (puzzle.ballast) {
    return 'Objects in motion stay in motion. Trap the rolling steel ballast at 0°.';
  }
  if (puzzle.wind) {
    return 'Crosswind adds unseen torque. Anchor a Rubber Damper—or watch it sway.';
  }
  if (puzzle.noBuildZones?.length) {
    return 'No footing on the hatched span. Cantilever Hollow Cedar across the void.';
  }
  return 'Gravity never negotiates. Hold ∑τ = 0 within ±1.5° for 2.5 seconds.';
}

export function getNewtonWinLine(tiltDeg: number, tier: MedalTier): string {
  const formatted = Math.abs(tiltDeg).toFixed(2);
  if (tier === 'gold') {
    return `Dead-level at ${formatted}°. Even I cannot argue with that equilibrium.`;
  }
  if (tier === 'silver') {
    return `${formatted}° tilt—sharp work. Nudge Machined Brass 0.05m for Gold.`;
  }
  return `Certified at ${formatted}°. Gravity yields—for now. Can you chase ±0.05°?`;
}

/* -------------------------------------------------------------------------- */
/*  Curated Biographical & Physics Corpus Forming Newton's Typographic Face   */
/* -------------------------------------------------------------------------- */

interface FactItem {
  text: string;
  detail: string;
  gold?: boolean;
}

const HERO_WORDS: FactItem[] = [
  { text: 'NEWTON', detail: 'Sir Isaac Newton (1643–1727) · English physicist & mathematician', gold: true },
  { text: 'PRINCIPIA', detail: 'Philosophiæ Naturalis Principia Mathematica (1687)', gold: true },
  { text: 'GRAVITY', detail: 'Universal Gravitation · F = G(m₁m₂)/r²', gold: true },
  { text: '∑τ = 0', detail: 'Rotational Equilibrium · Sum of all torques equals zero', gold: true },
  { text: 'F = ma', detail: "Newton's Second Law · Force equals mass times acceleration", gold: true },
  { text: '1643–1727', detail: 'Born Woolsthorpe, Lincolnshire · Buried Westminster Abbey' },
  { text: 'OPTICKS', detail: 'Opticks (1704) · White light disperses into the full spectrum' },
  { text: 'CALCULUS', detail: 'Co-invented differential & integral calculus (Method of Fluxions)' },
  { text: 'INERTIA', detail: "First Law · An object at rest or in motion stays so unless acted on" },
  { text: 'TORQUE', detail: 'Rotational force · τ = r × F · Governs every cantilever beam', gold: true },
  { text: 'MOTION', detail: 'Three Laws of Motion · Foundation of classical mechanics' },
  { text: 'PRISM', detail: 'Glass prism experiment proving color is intrinsic to light' },
];

const MEDIUM_WORDS: FactItem[] = [
  { text: 'TRINITY COLLEGE', detail: 'Studied and taught at Trinity College, Cambridge (1661–1696)' },
  { text: 'WOOLSTHORPE', detail: 'Woolsthorpe Manor · Birthplace & site of the 1666 apple orchard' },
  { text: 'τ = r × F', detail: 'Torque equals lever arm distance crossed with applied force', gold: true },
  { text: 'F = Gm₁m₂/r²', detail: 'Inverse-square law of universal gravitation', gold: true },
  { text: 'FLUXIONS', detail: "Newton's original name for derivatives in calculus (1666)" },
  { text: 'ROYAL MINT', detail: 'Warden (1696) & Master (1699) of the Royal Mint · Fought counterfeiters' },
  { text: 'ROYAL SOCIETY', detail: 'President of the Royal Society (1703–1727)' },
  { text: 'LUCASIAN CHAIR', detail: 'Second Lucasian Professor of Mathematics at Cambridge (1669)' },
  { text: 'FIRST LAW', detail: 'Objects maintain constant velocity unless net external force acts' },
  { text: 'SECOND LAW', detail: 'Net force equals rate of change of momentum: F = dp/dt' },
  { text: 'THIRD LAW', detail: 'Every action has an equal and opposite reaction' },
  { text: 'EQUILIBRIUM', detail: 'Static balance requires ∑F = 0 and ∑τ = 0', gold: true },
  { text: 'TELESCOPE', detail: 'Built the first practical reflecting telescope (1668)' },
  { text: 'KNIGHTED 1705', detail: 'Knighted by Queen Anne at Trinity College in April 1705' },
  { text: 'Iα = τ', detail: 'Moment of inertia times angular acceleration equals net torque', gold: true },
  { text: 'APPLE 1666', detail: 'Annus Mirabilis · Plague lockdown breakthroughs in gravity & optics' },
  { text: 'CAMBRIDGE', detail: 'University of Cambridge · 35 years of foundational research' },
  { text: 'SIR ISAAC', detail: 'Sir Isaac Newton · Natural philosopher, astronomer & alchemist' },
  { text: 'SPECTRUM', detail: 'Named the visible rainbow bands refracted through glass' },
  { text: 'ORBITS', detail: 'Proved planetary orbits are ellipses governed by central gravity' },
  { text: 'g = 9.81m/s²', detail: 'Standard acceleration of gravity at Earth surface', gold: true },
  { text: 'CANTILEVER', detail: 'Overhanging beam balanced solely by torque equilibrium', gold: true },
];

const MICRO_FACTS: FactItem[] = [
  { text: 'PHILOSOPHIAE·NATURALIS·PRINCIPIA·MATHEMATICA·1687·', detail: 'Principia Mathematica (1687) — unified celestial & terrestrial physics' },
  { text: 'BORN·DEC·25·1642·WOOLSTHORPE·LINCOLNSHIRE·ENGLAND·', detail: 'Born Christmas Day (Old Style), Jan 4 1643 (New Style)' },
  { text: 'ANNUS·MIRABILIS·1665·1666·GRAVITY·OPTICS·CALCULUS·', detail: 'Two plague-year summers produced calculus, optics, and gravitation' },
  { text: 'EVERY·ACTION·HAS·AN·EQUAL·AND·OPPOSITE·REACTION·', detail: "Newton's Third Law of Motion" },
  { text: 'OBJECTS·IN·MOTION·STAY·IN·MOTION·LAW·OF·INERTIA·', detail: "Newton's First Law — Law of Inertia" },
  { text: 'SUM·OF·TORQUES·EQUALS·ZERO·AT·STATIC·EQUILIBRIUM·', detail: '∑τ = 0 · Core law of every CANTILEVER rig' },
  { text: 'STANDING·ON·THE·SHOULDERS·OF·GIANTS·1675·HOOKE·', detail: 'Famous 1675 letter to Robert Hooke on scientific progress' },
  { text: 'WARDEN·OF·THE·ROYAL·MINT·1696·MASTER·1699·COINAGE·', detail: 'Reformed British currency & prosecuted counterfeiter William Chaloner' },
  { text: 'WHITE·LIGHT·CONTAINS·ALL·COLORS·OF·THE·SPECTRUM·', detail: 'Experimentum Crucis — Opticks (1704)' },
  { text: 'BINOMIAL·THEOREM·INFINITE·SERIES·METHOD·OF·FLUXIONS·', detail: 'Generalized the binomial theorem for fractional & negative powers' },
  { text: 'REFLECTING·TELESCOPE·1668·CURVED·MIRROR·OPTICS·', detail: 'Eliminated chromatic aberration using parabolic mirrors' },
  { text: 'F=G·M1·M2/R²·UNIVERSAL·GRAVITATION·LAWS·OF·MOTION·', detail: 'Same force pulls an apple down and keeps the Moon in orbit' },
  { text: 'CENTER·OF·MASS·ALIGNED·DIRECTLY·OVER·THE·FULCRUM·', detail: 'Zero net lever arm yields 0.00° dead-level balance' },
  { text: 'TRINITY·COLLEGE·CAMBRIDGE·LUCASIAN·PROFESSOR·1669·', detail: 'Appointed Lucasian Chair of Mathematics at age 26' },
  { text: 'WESTMINSTER·ABBEY·1727·NATURE·AND·NATURES·LAWS·', detail: 'First scientist buried with royal honours in Westminster Abbey' },
  { text: 'MOMENT·OF·INERTIA·I=SUM·M·R²·ANGULAR·TORQUE·τ=Iα·', detail: 'Mass farther from the pivot resists rotation quadratically' },
];

interface WordHitbox {
  text: string;
  detail: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: number;
  weight: number;
  vertical: boolean;
  isMicro: boolean;
  gold: boolean;
}

const PORTRAIT_W = 420;
const PORTRAIT_H = 560;

/* ---- Portrait underlay + text-contrast tuning knobs ---- */
/** Global opacity of the brass underlay drawn behind the formulas (0.38-0.45 recommended). */
const UNDERLAY_OPACITY = 0.42;
/** Extra per-pixel alpha multiplier inside the inner face region (eyes/nose/mouth). 1 = none. */
const UNDERLAY_FACE_BOOST = 1.35;
/** S-curve steepness for underlay chiaroscuro (higher = harder contrast). */
const UNDERLAY_CONTRAST = 5.2;
/** Unsharp-mask strength for underlay edges (pupils, lids, mouth line, curls). */
const UNDERLAY_SHARPEN = 1.1;
/** Formula text: minimum alpha multiplier in deep shadows (lower = darker eyes/mouth). */
const TEXT_SHADOW_FLOOR = 0.16;
/** Formula text: S-curve steepness mapping portrait brightness to letter alpha. */
const TEXT_CONTRAST = 4.4;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Tightly crops the Kneller portrait onto Newton's head, curls, face, and white cravat,
 * boosts facial clarity & local eye/nose/lip edge contrast, and returns a [0..1] luminance buffer.
 */
function buildPortraitLuminance(img: HTMLImageElement | null): Float32Array {
  const raw = new Float32Array(PORTRAIT_W * PORTRAIT_H);
  const out = new Float32Array(PORTRAIT_W * PORTRAIT_H);

  if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
    const off = document.createElement('canvas');
    off.width = PORTRAIT_W;
    off.height = PORTRAIT_H;
    const octx = off.getContext('2d', { willReadFrequently: true });
    if (octx) {
      // Tight portrait crop focused on Newton's face, silver curls, and collar
      const sx = img.naturalWidth * 0.20;
      const sy = img.naturalHeight * 0.01;
      const sw = img.naturalWidth * 0.46;
      const sh = img.naturalHeight * 0.63;
      octx.drawImage(img, sx, sy, sw, sh, 0, 0, PORTRAIT_W, PORTRAIT_H);

      const px = octx.getImageData(0, 0, PORTRAIT_W, PORTRAIT_H).data;

      for (let y = 0; y < PORTRAIT_H; y++) {
        const ny = y / PORTRAIT_H;
        for (let x = 0; x < PORTRAIT_W; x++) {
          const nx = x / PORTRAIT_W;
          const idx = (y * PORTRAIT_W + x) * 4;
          const r = px[idx] ?? 0;
          const g = px[idx + 1] ?? 0;
          const b = px[idx + 2] ?? 0;

          // Slightly warmer skin-channel weighting makes Newton's face pop clearly against grey curls
          let l = (0.36 * r + 0.54 * g + 0.10 * b) / 255;

          // Anatomical mask isolating head, curls & upper shoulders from background scribbles
          const headEll = Math.hypot((nx - 0.50) / 0.45, (ny - 0.37) / 0.37);
          const headMask = clamp((1.06 - headEll) / 0.24, 0, 1);

          const bodyEll = Math.hypot((nx - 0.48) / 0.56, (ny - 0.94) / 0.38);
          const bodyMask = clamp((1.05 - bodyEll) / 0.26, 0, 1);

          const bottomFade = ny > 0.86 ? clamp((1 - ny) / 0.14, 0, 1) : 1;
          const mask = Math.max(headMask, bodyMask) * bottomFade;

          // Suppress stray high-brightness neutral-white diagram slivers in top outer corners
          const chroma = Math.max(r, g, b) - Math.min(r, g, b);
          const inTopCorner =
            (ny < 0.26 && nx < 0.20) || (ny < 0.32 && nx > 0.82);
          if (inTopCorner && chroma < 24) {
            l *= 0.06;
          }

          // Subtle velvet coat shoulder framing
          if (ny > 0.66 && bodyMask > 0.25 && l < 0.20) {
            l = Math.max(l, 0.16 * bodyMask * bottomFade);
          }

          // Face-priority exposure lift (brightens lit skin planes without washing out dark eyes)
          const faceDist = Math.hypot((nx - 0.53) / 0.24, (ny - 0.40) / 0.22);
          if (faceDist < 1 && l > 0.22) {
            l = clamp(l * (1 + (1 - faceDist) * 0.22), 0, 1);
          }

          // Gently tame lower cravat brightness so the viewer's eye locks onto Newton's gaze first
          if (ny > 0.72) {
            l *= 0.84;
          }

          raw[y * PORTRAIT_W + x] = l * mask;
        }
      }

      // 4px local unsharp contrast boost for razor-crisp eyelids, irises, nose bridge, lips & curls
      const radius = 4;
      for (let y = 0; y < PORTRAIT_H; y++) {
        for (let x = 0; x < PORTRAIT_W; x++) {
          const i = y * PORTRAIT_W + x;
          const center = raw[i] ?? 0;
          const left = raw[y * PORTRAIT_W + Math.max(0, x - radius)] ?? 0;
          const right = raw[y * PORTRAIT_W + Math.min(PORTRAIT_W - 1, x + radius)] ?? 0;
          const up = raw[Math.max(0, y - radius) * PORTRAIT_W + x] ?? 0;
          const down = raw[Math.min(PORTRAIT_H - 1, y + radius) * PORTRAIT_W + x] ?? 0;
          const localAvg = (left + right + up + down) * 0.25;

          const sharpened = center + (center - localAvg) * 0.92;
          const contrasted =
            sharpened < 0.09
              ? 0
              : clamp(Math.pow((sharpened - 0.065) / 0.84, 1.08), 0, 1);
          out[i] = contrasted;
        }
      }
      return out;
    }
  }

  // Fallback procedural bust if image fails to load
  for (let y = 0; y < PORTRAIT_H; y++) {
    const ny = y / PORTRAIT_H;
    for (let x = 0; x < PORTRAIT_W; x++) {
      const nx = x / PORTRAIT_W;
      const fd = Math.hypot((nx - 0.5) / 0.27, (ny - 0.42) / 0.29);
      let v = fd < 1 ? Math.pow(1 - fd * fd * 0.72, 1.1) : 0;
      const wd = Math.hypot((nx - 0.5) / 0.46, (ny - 0.42) / 0.36);
      if (wd < 1 && fd >= 0.92) {
        v = Math.max(v, (1 - wd) * (0.55 + 0.4 * Math.sin(ny * 46)));
      }
      const le = Math.hypot((nx - 0.41) / 0.055, (ny - 0.38) / 0.028);
      const re = Math.hypot((nx - 0.59) / 0.055, (ny - 0.38) / 0.028);
      if (le < 1 || re < 1) v *= 0.12;
      out[y * PORTRAIT_W + x] = clamp(v, 0, 1);
    }
  }
  return out;
}

function sCurve(v: number, k: number): number {
  const lo = 1 / (1 + Math.exp(k * 0.5));
  const hi = 1 / (1 + Math.exp(-k * 0.5));
  return clamp((1 / (1 + Math.exp(-k * (v - 0.5))) - lo) / (hi - lo), 0, 1);
}

/**
 * Builds a warm brass/ivory duotone chiaroscuro rendition of the same portrait crop used by the
 * formula renderer. Dark pixels are fully transparent, so no rectangular halo appears.
 */
function buildPortraitUnderlay(img: HTMLImageElement | null): HTMLCanvasElement | null {
  if (!img || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
  const out = document.createElement('canvas');
  out.width = PORTRAIT_W;
  out.height = PORTRAIT_H;
  const octx = out.getContext('2d', { willReadFrequently: true });
  if (!octx) return null;

  octx.drawImage(
    img,
    img.naturalWidth * 0.20,
    img.naturalHeight * 0.01,
    img.naturalWidth * 0.46,
    img.naturalHeight * 0.63,
    0,
    0,
    PORTRAIT_W,
    PORTRAIT_H
  );
  const imgData = octx.getImageData(0, 0, PORTRAIT_W, PORTRAIT_H);
  const px = imgData.data;
  const n = PORTRAIT_W * PORTRAIT_H;

  const base = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const l = (0.36 * (px[i * 4] ?? 0) + 0.54 * (px[i * 4 + 1] ?? 0) + 0.1 * (px[i * 4 + 2] ?? 0)) / 255;
    base[i] = sCurve(l, UNDERLAY_CONTRAST);
  }

  // Separable box blur (radius 3) for the unsharp mask
  const blur = (src: Float32Array): Float32Array => {
    const r = 3;
    const tmp = new Float32Array(n);
    const dst = new Float32Array(n);
    for (let y = 0; y < PORTRAIT_H; y++) {
      for (let x = 0; x < PORTRAIT_W; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) {
          s += src[y * PORTRAIT_W + clamp(x + k, 0, PORTRAIT_W - 1)] ?? 0;
        }
        tmp[y * PORTRAIT_W + x] = s / (2 * r + 1);
      }
    }
    for (let y = 0; y < PORTRAIT_H; y++) {
      for (let x = 0; x < PORTRAIT_W; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) {
          s += tmp[clamp(y + k, 0, PORTRAIT_H - 1) * PORTRAIT_W + x] ?? 0;
        }
        dst[y * PORTRAIT_W + x] = s / (2 * r + 1);
      }
    }
    return dst;
  };
  const soft = blur(base);

  for (let y = 0; y < PORTRAIT_H; y++) {
    const ny = y / PORTRAIT_H;
    for (let x = 0; x < PORTRAIT_W; x++) {
      const nx = x / PORTRAIT_W;
      const i = y * PORTRAIT_W + x;
      const b = base[i] ?? 0;
      const v = clamp(b + (b - (soft[i] ?? 0)) * UNDERLAY_SHARPEN, 0, 1);

      // Same anatomical mask as the formula layer, feathered to 0 at outer edges
      const headEll = Math.hypot((nx - 0.5) / 0.45, (ny - 0.37) / 0.37);
      const headMask = clamp((1.06 - headEll) / 0.24, 0, 1);
      const bodyEll = Math.hypot((nx - 0.48) / 0.56, (ny - 0.94) / 0.38);
      const bodyMask = clamp((1.05 - bodyEll) / 0.26, 0, 1);
      const bottomFade = ny > 0.86 ? clamp((1 - ny) / 0.14, 0, 1) : 1;
      const mask = Math.max(headMask, bodyMask) * bottomFade;

      const faceDist = Math.hypot((nx - 0.53) / 0.24, (ny - 0.4) / 0.22);
      const face = 1 + (UNDERLAY_FACE_BOOST - 1) * clamp(1 - faceDist, 0, 1);

      // Dark -> fully transparent; light -> opaque
      const a = clamp(((v - 0.1) / 0.9) * face * mask, 0, 1);
      const p = i * 4;
      px[p] = Math.round(120 + 126 * v);
      px[p + 1] = Math.round(86 + 124 * v);
      px[p + 2] = Math.round(38 + 98 * v);
      px[p + 3] = Math.round(a * 255);
    }
  }
  octx.putImageData(imgData, 0, 0);
  return out;
}

/**
 * Generates a high-density typographic poster (tight condensed micro-text over the core face +
 * bold display headlines framing the curls & collar) composited with a subtle 22% chalk chiaroscuro
 * under-glow so Newton's likeness registers instantaneously.
 */
function bakeTypographicPortrait(lum: Float32Array): {
  canvas: HTMLCanvasElement;
  hitboxes: WordHitbox[];
} {
  const whiteCanvas = document.createElement('canvas');
  whiteCanvas.width = PORTRAIT_W;
  whiteCanvas.height = PORTRAIT_H;
  const wctx = whiteCanvas.getContext('2d', { willReadFrequently: true });

  const goldCanvas = document.createElement('canvas');
  goldCanvas.width = PORTRAIT_W;
  goldCanvas.height = PORTRAIT_H;
  const gctx = goldCanvas.getContext('2d', { willReadFrequently: true });

  const outCanvas = document.createElement('canvas');
  outCanvas.width = PORTRAIT_W;
  outCanvas.height = PORTRAIT_H;
  const octx = outCanvas.getContext('2d');

  const hitboxes: WordHitbox[] = [];
  if (!wctx || !gctx || !octx) return { canvas: outCanvas, hitboxes };

  const cell = 2;
  const occW = Math.ceil(PORTRAIT_W / cell);
  const occH = Math.ceil(PORTRAIT_H / cell);
  const occ = new Uint8Array(occW * occH);

  const sampleAvgLum = (x: number, y: number, w: number, h: number): number => {
    let sum = 0;
    let count = 0;
    const stepX = Math.max(2, Math.floor(w / 6));
    const stepY = Math.max(2, Math.floor(h / 4));
    for (let sy = y; sy < y + h; sy += stepY) {
      const py = clamp(Math.floor(sy), 0, PORTRAIT_H - 1);
      for (let sx = x; sx < x + w; sx += stepX) {
        const px = clamp(Math.floor(sx), 0, PORTRAIT_W - 1);
        sum += lum[py * PORTRAIT_W + px] ?? 0;
        count += 1;
      }
    }
    return count > 0 ? sum / count : 0;
  };

  const isFree = (x: number, y: number, w: number, h: number, pad = 1): boolean => {
    const x0 = Math.floor((x - pad) / cell);
    const y0 = Math.floor((y - pad) / cell);
    const x1 = Math.ceil((x + w + pad) / cell);
    const y1 = Math.ceil((y + h + pad) / cell);
    if (x0 < 0 || y0 < 0 || x1 >= occW || y1 >= occH) return false;
    for (let cy = y0; cy <= y1; cy++) {
      const row = cy * occW;
      for (let cx = x0; cx <= x1; cx++) {
        if ((occ[row + cx] ?? 0) !== 0) return false;
      }
    }
    return true;
  };

  const markOcc = (x: number, y: number, w: number, h: number): void => {
    const x0 = clamp(Math.floor(x / cell), 0, occW - 1);
    const y0 = clamp(Math.floor(y / cell), 0, occH - 1);
    const x1 = clamp(Math.ceil((x + w) / cell), 0, occW - 1);
    const y1 = clamp(Math.ceil((y + h) / cell), 0, occH - 1);
    for (let cy = y0; cy <= y1; cy++) {
      const row = cy * occW;
      for (let cx = x0; cx <= x1; cx++) {
        occ[row + cx] = 1;
      }
    }
  };

  // Keep the entire core face (forehead, brows, eyes, nose, lips, cheeks) exclusively ultra-dense
  // micro-typography so zero large display gaps ever break up Newton's facial features
  const isCoreFaceBox = (x: number, y: number, w: number, h: number): boolean => {
    const fx0 = PORTRAIT_W * 0.29;
    const fx1 = PORTRAIT_W * 0.77;
    const fy0 = PORTRAIT_H * 0.19;
    const fy1 = PORTRAIT_H * 0.61;
    return x < fx1 && x + w > fx0 && y < fy1 && y + h > fy0;
  };

  const drawWord = (
    item: FactItem,
    x: number,
    y: number,
    fontSize: number,
    weight: number,
    vertical = false,
    avoidFace = true,
    minAvgLum = 0.08
  ): boolean => {
    const ctx = item.gold ? gctx : wctx;
    ctx.font = `${weight} ${fontSize}px "Arial Narrow", "Impact", "Segoe UI", system-ui, sans-serif`;
    ctx.textBaseline = 'top';

    const textW = Math.ceil(ctx.measureText(item.text).width);
    const textH = Math.ceil(fontSize * 0.88);
    const boxW = vertical ? textH : textW;
    const boxH = vertical ? textW : textH;

    if (x < 2 || y < 2 || x + boxW > PORTRAIT_W - 2 || y + boxH > PORTRAIT_H - 2) return false;
    if (avoidFace && isCoreFaceBox(x, y, boxW, boxH)) return false;
    if (!isFree(x, y, boxW, boxH, 1)) return false;
    if (sampleAvgLum(x, y, boxW, boxH) < minAvgLum) return false;

    ctx.fillStyle = '#FFFFFF';
    if (vertical) {
      ctx.save();
      ctx.translate(x + boxW, y);
      ctx.rotate(Math.PI / 2);
      ctx.fillText(item.text, 0, 0);
      ctx.restore();
    } else {
      ctx.fillText(item.text, x, y);
    }

    markOcc(x, y, boxW, boxH);
    hitboxes.push({
      text: item.text,
      detail: item.detail,
      x,
      y,
      w: boxW,
      h: boxH,
      fontSize,
      weight,
      vertical,
      isMicro: false,
      gold: Boolean(item.gold),
    });
    return true;
  };

  // Pass 1: Bold Display Headlines Framing the Hair Crown, Curls & Cravat
  let heroIdx = 0;
  for (let y = 8; y < PORTRAIT_H - 22; y += 20) {
    for (let x = 8; x < PORTRAIT_W - 50; x += 16) {
      const item = HERO_WORDS[heroIdx % HERO_WORDS.length];
      if (!item) continue;
      const fs = heroIdx % 3 === 0 ? 20 : 16;
      if (drawWord(item, x, y, fs, 900, false, true, 0.30)) {
        heroIdx += 1;
        x += 38;
      }
    }
  }

  // Pass 2: Vertical Editorial Columns Along Side Curls & Shoulders
  let vertIdx = 0;
  for (let x = 12; x < PORTRAIT_W - 16; x += 26) {
    for (let y = 16; y < PORTRAIT_H - 64; y += 24) {
      const item = MEDIUM_WORDS[vertIdx % MEDIUM_WORDS.length];
      if (!item) continue;
      if (drawWord(item, x, y, 12, 800, true, true, 0.22)) {
        vertIdx += 1;
        y += 60;
      }
    }
  }

  // Pass 3: Medium Facts Filling Hair Waves & Collar
  let medIdx = 0;
  for (let y = 6; y < PORTRAIT_H - 12; y += 11) {
    for (let x = 6; x < PORTRAIT_W - 30; x += 12) {
      const item = MEDIUM_WORDS[medIdx % MEDIUM_WORDS.length];
      if (!item) continue;
      const fs = medIdx % 2 === 0 ? 11 : 9.5;
      if (drawWord(item, x, y, fs, 800, false, true, 0.16)) {
        medIdx += 1;
        x += 24;
      }
    }
  }

  // Pass 4: Ultra-Dense Bold Condensed Micro-Typography (Zero Gaps Across Face, Eyes, Nose & Lips!)
  const microSize = 8;
  const lineStep = 6.5;
  wctx.font = `900 ${microSize}px "Arial Narrow", "Segoe UI", system-ui, sans-serif`;
  wctx.textBaseline = 'top';
  wctx.fillStyle = '#FFFFFF';

  let factIdx = 0;
  let charCursor = 0;

  for (let y = 2; y < PORTRAIT_H - lineStep; y += lineStep) {
    let x = 2;
    while (x < PORTRAIT_W - 8) {
      if (!isFree(x, y, 8, lineStep, 0)) {
        x += 3;
        continue;
      }

      let spanEnd = x;
      while (spanEnd < PORTRAIT_W - 4 && isFree(spanEnd, y, 4, lineStep, 0)) {
        spanEnd += 4;
      }

      const spanW = spanEnd - x;
      if (spanW >= 10 && sampleAvgLum(x, y, spanW, lineStep) >= 0.04) {
        const fact = MICRO_FACTS[factIdx % MICRO_FACTS.length];
        if (fact) {
          let chunk = '';
          let chunkW = 0;
          while (chunkW < spanW - 4) {
            const ch = fact.text[charCursor % fact.text.length] ?? '·';
            const nextW = wctx.measureText(chunk + ch).width;
            if (nextW > spanW) break;
            chunk += ch;
            chunkW = nextW;
            charCursor += 1;
            if (charCursor >= fact.text.length) {
              charCursor = 0;
              factIdx += 1;
            }
          }

          if (chunk.length >= 2) {
            wctx.fillText(chunk, x, y);
            markOcc(x, y, chunkW, lineStep);
            hitboxes.push({
              text: chunk,
              detail: fact.detail,
              x,
              y,
              w: chunkW,
              h: lineStep,
              fontSize: microSize,
              weight: 900,
              vertical: false,
              isMicro: true,
              gold: false,
            });
          }
        }
      }

      x = spanEnd + 2;
    }
  }

  // Pixel-composite crisp typographic strokes over a subtle 22% chalk chiaroscuro under-glow
  const whiteData = wctx.getImageData(0, 0, PORTRAIT_W, PORTRAIT_H).data;
  const goldData = gctx.getImageData(0, 0, PORTRAIT_W, PORTRAIT_H).data;
  const outImg = octx.createImageData(PORTRAIT_W, PORTRAIT_H);
  const dst = outImg.data;

  for (let i = 0; i < PORTRAIT_W * PORTRAIT_H; i++) {
    const L = lum[i] ?? 0;
    if (L <= 0.05) continue;

    const p = i * 4;
    const wAlpha = (whiteData[p + 3] ?? 0) / 255;
    const gAlpha = (goldData[p + 3] ?? 0) / 255;
    const letterAlpha = Math.max(wAlpha, gAlpha);

    // Subtle chalk-smudge luminance base (keeps Newton's eyes, nose & cheeks instantly legible)
    const underA = L > 0.10 ? clamp(Math.pow(L, 1.05) * 0.24, 0, 0.24) : 0;

    // Bright, crisp typographic strokes carrying the full highlight detail
    const curve = sCurve(L, TEXT_CONTRAST);
    const textShade = TEXT_SHADOW_FLOOR + (1 - TEXT_SHADOW_FLOOR) * curve;
    const textA = letterAlpha > 0.01 ? clamp(letterAlpha * textShade, 0, 1) : 0;

    const finalA = textA + underA * (1 - textA);
    if (finalA <= 0.005) continue;

    const isGold = gAlpha > wAlpha;
    // Bright planes -> crisp warm ivory/gold, mid-tones lean brass
    const tR = isGold ? 252 : Math.round(236 + 18 * curve);
    const tG = isGold ? 212 : Math.round(212 + 40 * curve);
    const tB = isGold ? 118 : Math.round(150 + 96 * curve);

    // Warm alabaster chalk tint for subtle chiaroscuro under-layer
    const uR = 228;
    const uG = 222;
    const uB = 212;

    const rem = underA * (1 - textA);
    dst[p] = Math.round((tR * textA + uR * rem) / finalA);
    dst[p + 1] = Math.round((tG * textA + uG * rem) / finalA);
    dst[p + 2] = Math.round((tB * textA + uB * rem) / finalA);
    dst[p + 3] = Math.round(clamp(finalA, 0, 1) * 255);
  }

  octx.putImageData(outImg, 0, 0);
  return { canvas: outCanvas, hitboxes };
}

/* -------------------------------------------------------------------------- */
/*  Compact Corner Badge SVG (Used During Gameplay in Top-Right)              */
/* -------------------------------------------------------------------------- */

type NewtonBustProps = {
  mood?: NewtonMood;
  /** Live beam tilt in degrees (positive = clockwise). */
  angleDeg?: number;
  /** True while the 2.5s equilibrium hold is filling. */
  squint?: boolean;
  /** True once certified at <= 0.05 deg. */
  gold?: boolean;
  /** Changes (non-zero) whenever a block tumbles or timber snaps; 0 clears. */
  bonkKey?: number;
};

const CHALK = '#F7F5EE';
const BRASS = '#D9B27A';
const BRASS_HI = '#FCE09B';
const BONK_MS = 900;

function CompactNewtonSvg({
  mood = 'challenge',
  angleDeg = 0,
  squint = false,
  gold = false,
  bonkKey = 0,
}: NewtonBustProps): React.JSX.Element {
  // Apple bonk: self-timed ~900ms window, cleared on unmount or when bonkKey resets to 0.
  const [expiredKey, setExpiredKey] = useState<number>(0);
  useEffect(() => {
    if (bonkKey <= 0) return;
    const tid = window.setTimeout(() => setExpiredKey(bonkKey), BONK_MS);
    return () => window.clearTimeout(tid);
  }, [bonkKey]);

  const bonkActive = bonkKey > 0 && expiredKey !== bonkKey ? bonkKey : 0;
  const bonk = bonkActive > 0;
  const tension = Math.abs(angleDeg) > 12;
  const mode = bonk ? 'bonk' : gold ? 'gold' : squint ? 'squint' : tension ? 'tension' : 'track';

  const pupilDx = clamp(angleDeg / 15, -1, 1) * 1.7;
  const pupilDy = mode === 'tension' ? -0.5 : 0;
  const lean = mode === 'tension' ? -Math.sign(angleDeg) * 3 : 0;
  const browLift = mode === 'tension' || mode === 'bonk' ? -2.4 : mode === 'squint' ? 1.2 : 0;
  const eyeScaleY = mode === 'bonk' ? 1.3 : mode === 'squint' ? 0.5 : 1;
  const monocleEyeScaleY = mode === 'squint' ? 0.36 : eyeScaleY;

  const browPaths =
    mood === 'quizzical'
      ? ['M 38 37.5 Q 43 35 47.5 37.5', 'M 52.5 36 Q 57 32 62 35']
      : mood === 'impressed'
        ? ['M 38 37 Q 43 34.5 47.5 36.5', 'M 52.5 36.5 Q 57 34.5 62 37']
        : ['M 38 36.5 Q 43 36 47.5 38', 'M 52.5 38 Q 57 36 62 36.5'];

  const mouth =
    mode === 'bonk'
      ? null
      : mode === 'gold'
        ? 'M 44.5 59.5 Q 50 60.5 56.5 55.5'
        : mode === 'tension'
          ? 'M 44.5 60 Q 47 58.4 50 60 Q 53 61.6 56 59.6'
          : mode === 'squint'
            ? 'M 45.5 59.5 L 54.5 59.5'
            : mood === 'impressed'
              ? 'M 44.5 58 Q 50 62 55.5 58'
              : 'M 45 59.5 Q 50 60.8 55 59';

  return (
    <svg
      viewBox="0 0 100 100"
      className="h-11 w-11 overflow-visible"
      aria-label="Sir Isaac Newton badge"
      data-newton-mode={mode}
    >
      {/* Brass laurel glint behind the bust (gold approval) */}
      <g
        className="nw-ease"
        style={{ opacity: mode === 'gold' ? 1 : 0 }}
        fill="none"
        stroke={BRASS_HI}
        strokeLinecap="round"
      >
        <path d="M 14 70 C 6 52 8 34 20 20" strokeWidth="2.4" />
        <path d="M 86 70 C 94 52 92 34 80 20" strokeWidth="2.4" />
        <path d="M 10 56 l -5 -3 M 9 44 l -5 -4 M 13 32 l -4 -4 M 90 56 l 5 -3 M 91 44 l 5 -4 M 87 32 l 4 -4" strokeWidth="1.8" />
        <path d="M 88 14 l 0 7 M 84.5 17.5 l 7 0" strokeWidth="1.4" />
      </g>

      <g className="nw-ease-slow" style={{ transform: `rotate(${lean}deg)`, transformOrigin: '50px 95px' }}>
        <g key={mode === 'gold' ? 'nod' : 'still'} className={mode === 'gold' ? 'nw-nod' : undefined}>
          <g fill="none" stroke={CHALK} strokeLinecap="round" strokeLinejoin="round">
            {/* Shoulders and coat */}
            <path d="M 12 100 C 14 84 30 78 50 78 C 70 78 86 84 88 100 Z" fill="#151C26" strokeWidth="2" />
            {/* Brass buttons / cravat */}
            <path d="M 44 78 L 50 90 L 56 78" stroke={BRASS} strokeWidth="1.8" />
            <circle cx="50" cy="94" r="1.2" fill={BRASS} stroke="none" />
            {/* Wig */}
            <path
              d="M 50 7 C 26 7 15 26 17 48 C 15 64 19 78 28 85 C 34 79 36 70 36 62 L 64 62 C 64 70 66 79 72 85 C 81 78 85 64 83 48 C 85 26 74 7 50 7 Z"
              fill="#1A212C"
              strokeWidth="2.2"
            />
            <path d="M 24 40 C 22 54 26 66 31 74 M 76 40 C 78 54 74 66 69 74" strokeWidth="1.2" strokeOpacity="0.55" />
            {/* Face */}
            <path
              d="M 34 44 C 34 28 42 24 50 24 C 58 24 66 28 66 44 C 66 58 60 69 50 69 C 40 69 34 58 34 44 Z"
              fill="#222C3B"
              strokeWidth="1.8"
            />
            {/* Brows */}
            {browPaths.map((d) => (
              <g key={d} className="nw-ease" style={{ transform: `translateY(${browLift}px)` }}>
                <path d={d} strokeWidth="1.9" />
              </g>
            ))}
            {/* Eyes: sockets with clamped tracking pupils */}
            {[43, 57].map((cx) => {
              const sy = cx === 57 ? monocleEyeScaleY : eyeScaleY;
              return (
                <g key={cx} className="nw-ease nw-box" style={{ transform: `scaleY(${sy})` }}>
                  <ellipse cx={cx} cy="44" rx="4.6" ry="3.7" fill="#0b0e14" strokeWidth="1.1" />
                  <circle
                    className="nw-ease"
                    cx={cx}
                    cy="44"
                    r="1.9"
                    fill={BRASS_HI}
                    stroke="none"
                    style={{ transform: `translate(${pupilDx}px, ${pupilDy}px)` }}
                  />
                </g>
              );
            })}
            {/* Nose */}
            <path d="M 50 45 L 48.4 54 C 48 56 51 57 53 55.4" strokeWidth="1.6" />
            {/* Mouth */}
            {mouth ? (
              <path d={mouth} strokeWidth="1.8" />
            ) : (
              <ellipse cx="50" cy="60" rx="2.6" ry="3.2" fill="#0b0e14" strokeWidth="1.5" />
            )}
          </g>

          {/* Brass monocle drops over the right eye while the hold fills */}
          <g
            className="nw-ease-slow"
            style={{ transform: `translateY(${mode === 'squint' ? 0 : -16}px)`, opacity: mode === 'squint' ? 1 : 0 }}
          >
            <circle cx="57" cy="44" r="7.2" fill={BRASS_HI} fillOpacity="0.12" stroke={BRASS} strokeWidth="1.9" />
            <path d="M 57 51.2 C 60 58 66 62 68 72" fill="none" stroke={BRASS} strokeWidth="1" strokeOpacity="0.8" />
            <path d="M 53 40.5 Q 55 39 57.5 39.4" fill="none" stroke={CHALK} strokeWidth="1" strokeOpacity="0.8" strokeLinecap="round" />
          </g>

          {/* Tension: sweat drop with glint */}
          <g className="nw-ease" style={{ opacity: mode === 'tension' ? 1 : 0, transform: `translateY(${mode === 'tension' ? 0 : -3}px)` }}>
            <path d="M 69 30 C 66.2 34.4 65.4 36.4 65.4 38 A 3.6 3.6 0 0 0 72.6 38 C 72.6 36.4 71.8 34.4 69 30 Z" fill="#CFE8F5" fillOpacity="0.9" stroke={CHALK} strokeWidth="0.8" />
            <path d="M 67.6 38 Q 67.6 39.8 69.2 40.4" fill="none" stroke="#fff" strokeWidth="0.9" strokeLinecap="round" />
          </g>

          {/* Apple bonk: red-brass apple lands on the wig */}
          {bonk && (
            <g key={bonkActive} className="nw-apple">
              <path d="M 50 7.4 C 43 1.8 36 6 37 12.5 C 38 19 44 22 50 19.8 C 56 22 62 19 63 12.5 C 64 6 57 1.8 50 7.4 Z" fill="#B8432F" stroke={BRASS_HI} strokeWidth="1.6" strokeLinejoin="round" />
              <path d="M 50 7.4 C 50 4.6 51 2.6 53 1.2" fill="none" stroke={BRASS} strokeWidth="1.8" strokeLinecap="round" />
              <path d="M 53 3.4 C 56 0.6 60 1.2 61 3 C 58.6 5 55 5 53 3.4 Z" fill="#7F9A4B" stroke={BRASS} strokeWidth="0.8" />
              <path d="M 42 11 Q 42.6 8.6 45 8" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.2" strokeLinecap="round" />
            </g>
          )}
        </g>
      </g>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*  Full-Screen Interactive Typographic Portrait Intro Modal                  */
/* -------------------------------------------------------------------------- */

export function NewtonIntroModal({
  puzzle,
  onAccept,
}: {
  puzzle: DailyPuzzle;
  onAccept: () => void;
}): React.JSX.Element {
  const fullLine = getNewtonChallengeLine(puzzle);
  const [typed, setTyped] = useState<{ text: string; count: number }>({ text: '', count: 0 });
  const typedCount = typed.text === fullLine ? typed.count : 0;
  const [inspectedFact, setInspectedFact] = useState<string>(
    'HOVER OVER NEWTON TO INSPECT HIS BIOGRAPHY & LAWS'
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitboxesRef = useRef<WordHitbox[]>([]);
  const pointerRef = useRef<{ x: number; y: number; active: boolean }>({
    x: -999,
    y: -999,
    active: false,
  });
  const lastFactRef = useRef<string>('');

  // Typewriter voice effect for Newton's challenge quote
  useEffect(() => {
    let idx = 0;
    const timer = window.setInterval(() => {
      idx += 1;
      setTyped({ text: fullLine, count: idx });
      if (idx % 2 === 1) {
        soundEngine.playChalkVoice(idx);
      }
      if (idx >= fullLine.length) {
        window.clearInterval(timer);
      }
    }, 24);
    return () => window.clearInterval(timer);
  }, [fullLine]);

  // Enter / Space / Escape dismisses instantly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        onAccept();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onAccept]);

  // Bake luminance-masked typographic portrait & animate scanner reveal + brass hover spotlight
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let rafId = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = PORTRAIT_W * dpr;
    canvas.height = PORTRAIT_H * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const startRender = (img: HTMLImageElement | null) => {
      if (cancelled) return;
      const lum = buildPortraitLuminance(img);
      const { canvas: baked, hitboxes } = bakeTypographicPortrait(lum);
      hitboxesRef.current = hitboxes;
      const underlay = buildPortraitUnderlay(img);

      const startTime = performance.now();

      const draw = (now: number) => {
        if (cancelled) return;
        const elapsed = (now - startTime) / 1000;
        const revealFrac = clamp(elapsed / 1.05, 0, 1);
        const revealY = Math.round(revealFrac * PORTRAIT_H);
        const ptr = pointerRef.current;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = '#05070B';
        ctx.fillRect(0, 0, PORTRAIT_W, PORTRAIT_H);

        // Subtle warm backlighting behind the typographic bust
        const halo = ctx.createRadialGradient(
          PORTRAIT_W * 0.5,
          PORTRAIT_H * 0.38,
          18,
          PORTRAIT_W * 0.5,
          PORTRAIT_H * 0.44,
          PORTRAIT_W * 0.62
        );
        halo.addColorStop(0, 'rgba(224, 176, 79, 0.09)');
        halo.addColorStop(1, 'rgba(5, 7, 11, 0)');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, PORTRAIT_W, PORTRAIT_H);

        // Draw baked typographic portrait clipped to scanning reveal height
        if (revealY > 0 && underlay) {
          ctx.save();
          ctx.globalAlpha = UNDERLAY_OPACITY;
          ctx.drawImage(underlay, 0, 0, PORTRAIT_W, revealY, 0, 0, PORTRAIT_W, revealY);
          ctx.restore();
        }
        if (revealY > 0) {
          ctx.drawImage(baked, 0, 0, PORTRAIT_W, revealY, 0, 0, PORTRAIT_W, revealY);
        }

        // Crisp brass drafting scanner beam during initial 1.05s reveal
        if (revealFrac < 1) {
          const scanGrad = ctx.createLinearGradient(0, revealY - 14, 0, revealY + 2);
          scanGrad.addColorStop(0, 'rgba(224, 176, 79, 0)');
          scanGrad.addColorStop(1, 'rgba(252, 224, 155, 0.45)');
          ctx.fillStyle = scanGrad;
          ctx.fillRect(0, revealY - 14, PORTRAIT_W, 16);
          ctx.fillStyle = 'rgba(252, 224, 155, 0.85)';
          ctx.fillRect(0, revealY, PORTRAIT_W, 1.5);
        }

        // Interactive brass spotlight + fact inspector under cursor
        if (ptr.active && revealFrac >= 0.85) {
          const spot = ctx.createRadialGradient(ptr.x, ptr.y, 4, ptr.x, ptr.y, 68);
          spot.addColorStop(0, 'rgba(252, 224, 155, 0.22)');
          spot.addColorStop(1, 'rgba(252, 224, 155, 0)');
          ctx.fillStyle = spot;
          ctx.beginPath();
          ctx.arc(ptr.x, ptr.y, 68, 0, Math.PI * 2);
          ctx.fill();

          let bestHit: WordHitbox | null = null;
          let bestDist = 36;
          for (const hb of hitboxesRef.current) {
            if (
              ptr.x >= hb.x - 4 &&
              ptr.x <= hb.x + hb.w + 4 &&
              ptr.y >= hb.y - 4 &&
              ptr.y <= hb.y + hb.h + 4
            ) {
              bestHit = hb;
              break;
            }
            const dist = Math.hypot(hb.x + hb.w * 0.5 - ptr.x, hb.y + hb.h * 0.5 - ptr.y);
            if (dist < bestDist) {
              bestDist = dist;
              bestHit = hb;
            }
          }

          if (bestHit) {
            ctx.save();
            ctx.font = bestHit.isMicro
              ? `${bestHit.weight} ${bestHit.fontSize}px "Arial Narrow", "Segoe UI", system-ui, sans-serif`
              : `${bestHit.weight} ${bestHit.fontSize}px "Arial Narrow", "Impact", "Segoe UI", system-ui, sans-serif`;
            ctx.textBaseline = 'top';
            ctx.fillStyle = '#FCE09B';
            ctx.shadowColor = 'rgba(224, 176, 79, 0.85)';
            ctx.shadowBlur = 8;
            if (bestHit.vertical) {
              ctx.translate(bestHit.x + bestHit.w, bestHit.y);
              ctx.rotate(Math.PI / 2);
              ctx.fillText(bestHit.text, 0, 0);
            } else {
              ctx.fillText(bestHit.text, bestHit.x, bestHit.y);
            }
            ctx.restore();

            if (bestHit.detail !== lastFactRef.current) {
              lastFactRef.current = bestHit.detail;
              setInspectedFact(bestHit.detail);
            }
          }
        }

        rafId = requestAnimationFrame(draw);
      };

      rafId = requestAnimationFrame(draw);
    };

    const img = new Image();
    if (newtonPortraitUrl.startsWith('http')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => startRender(img);
    img.onerror = () => startRender(null);
    img.src = newtonPortraitUrl;

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, []);

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    pointerRef.current = {
      x: ((e.clientX - rect.left) / rect.width) * PORTRAIT_W,
      y: ((e.clientY - rect.top) / rect.height) * PORTRAIT_H,
      active: true,
    };
  };

  const handleCanvasPointerLeave = () => {
    pointerRef.current = { x: -999, y: -999, active: false };
  };

  const dayTag = String(puzzle.dayNumber).padStart(2, '0');

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#05070B] text-[#F5F2EB] md:flex-row"
      onClick={onAccept}
    >
      {/* Subtle Architectural Framing Lines */}
      <div className="pointer-events-none absolute inset-3 border border-white/10" />
      <div className="pointer-events-none absolute top-3 left-3 h-4 w-4 border-t-2 border-l-2 border-[#E0B04F]/70" />
      <div className="pointer-events-none absolute top-3 right-3 h-4 w-4 border-t-2 border-r-2 border-[#E0B04F]/70" />
      <div className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 border-b-2 border-l-2 border-[#E0B04F]/70" />
      <div className="pointer-events-none absolute right-3 bottom-3 h-4 w-4 border-r-2 border-b-2 border-[#E0B04F]/70" />

      {/* Left / Top: Full-Height Luminance-Masked Typographic Portrait of Sir Isaac Newton */}
      <div
        className="relative flex h-[56vh] w-full items-center justify-center p-2 md:h-full md:w-[54%] md:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <canvas
          ref={canvasRef}
          onPointerMove={handleCanvasPointerMove}
          onPointerLeave={handleCanvasPointerLeave}
          className="h-full max-h-[88vh] w-auto max-w-full cursor-crosshair object-contain"
          aria-label="Typographic portrait of Sir Isaac Newton built from his biography, laws of motion, and physics equations"
        />

        {/* Live Fact Inspector Bar */}
        <div className="tabular-mono pointer-events-none absolute right-5 bottom-2 left-5 flex items-center justify-center">
          <div className="truncate rounded border border-[#E0B04F]/35 bg-black/85 px-3 py-1 text-[9.5px] tracking-wide text-[#FCE09B] backdrop-blur-xs sm:text-[10.5px]">
            {inspectedFact}
          </div>
        </div>
      </div>

      {/* Right / Bottom: Editorial Challenge Panel */}
      <div
        className="relative flex w-full max-w-md flex-col items-center justify-center px-6 pb-6 text-center md:h-full md:w-[46%] md:items-start md:pr-10 md:pb-0 md:pl-2 md:text-left"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="tabular-mono flex flex-wrap items-center justify-center gap-2 text-[10px] font-bold tracking-[0.24em] text-[#E0B04F] md:justify-start">
          <span>SIR ISAAC NEWTON</span>
          <span className="opacity-40">·</span>
          <span>1643–1727</span>
        </div>

        <h1 className="tabular-mono mt-1.5 text-2xl font-bold tracking-[0.26em] text-white sm:text-3xl md:text-4xl">
          CANTILEVER
        </h1>

        <div className="tabular-mono mt-2 flex flex-wrap items-center justify-center gap-2 text-[10.5px] md:justify-start">
          <span className="rounded border border-white/20 px-2 py-0.5 text-white/80">
            RIG #{dayTag} · {puzzle.title.toUpperCase()}
          </span>
          {puzzle.modifierLabel && (
            <span className="rounded border border-[#E36A4F]/65 px-2 py-0.5 font-bold text-[#F4937D]">
              {puzzle.modifierLabel}
            </span>
          )}
        </div>

        {/* Typed Challenge Quote */}
        <div className="mt-4 min-h-[56px] w-full rounded-lg border border-white/15 bg-white/[0.03] px-4 py-3">
          <p className="tabular-mono text-xs leading-relaxed text-[#F5F2EB] sm:text-[13px]">
            &ldquo;{fullLine.slice(0, typedCount)}
            {typedCount < fullLine.length && (
              <span className="inline-block animate-pulse text-[#E0B04F]">▍</span>
            )}
            &rdquo;
          </p>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={() => {
            soundEngine.playNudge(true);
            onAccept();
          }}
          className="tabular-mono mt-5 w-full cursor-pointer rounded-lg py-3 text-xs font-bold tracking-[0.22em] text-[#0C0F14] transition hover:brightness-110 active:scale-[0.985]"
          style={{
            background: 'linear-gradient(180deg, #F5CD72 0%, #D9A135 100%)',
            boxShadow:
              '0 10px 26px -6px rgba(224, 176, 79, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.55)',
          }}
        >
          ACCEPT CHALLENGE →
        </button>

        <div className="tabular-mono mt-2.5 text-[9.5px] tracking-wider text-white/45">
          EVERY LINE IN HIS FACE IS A REAL LAW OR BIOGRAPHY FACT · PRESS SPACE TO BEGIN
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Reactive Top-Right Corner Quip Badge (During Active Gameplay)             */
/* -------------------------------------------------------------------------- */

export function NewtonCornerQuip({
  line,
  mood,
  visible,
  onToggle,
  angleDeg,
  squint,
  gold,
  bonkKey,
}: {
  line: string;
  mood: NewtonMood;
  visible: boolean;
  onToggle: () => void;
  angleDeg?: number;
  squint?: boolean;
  gold?: boolean;
  bonkKey?: number;
}): React.JSX.Element {
  const [typed, setTyped] = useState<{ text: string; count: number }>({
    text: line,
    count: line.length,
  });
  const typedCount = typed.text === line ? typed.count : 0;

  useEffect(() => {
    if (!visible || !line) return;
    let idx = 0;
    const timer = window.setInterval(() => {
      idx += 1;
      setTyped({ text: line, count: idx });
      if (idx % 3 === 1) {
        soundEngine.playChalkVoice(idx);
      }
      if (idx >= line.length) {
        window.clearInterval(timer);
      }
    }, 20);
    return () => {
      window.clearInterval(timer);
      // Rewind so the next reveal starts from an empty line
      setTyped({ text: line, count: 0 });
    };
  }, [line, visible]);

  return (
    <div className="absolute top-2.5 right-3 z-20 flex items-start gap-2">
      {visible && line && (
        <div
          onClick={onToggle}
          title="Click to dismiss"
          className="chalkboard-slate max-w-[210px] cursor-pointer rounded-lg border border-[#E0B04F]/45 px-2.5 py-1.5 text-left text-[#F5F2EB] shadow-xl sm:max-w-[250px]"
        >
          <div className="tabular-mono flex items-center justify-between text-[8.5px] font-bold tracking-[0.16em] text-[#FCE09B]">
            <span>NEWTON · ∑τ=0</span>
            <span className="opacity-60">✕</span>
          </div>
          <p className="tabular-mono mt-0.5 text-[10px] leading-snug">
            &ldquo;{line.slice(0, typedCount)}&rdquo;
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={onToggle}
        title="Sir Isaac Newton — toggle physics hint"
        className="chalkboard-slate flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-[#E0B04F]/85 shadow-lg transition hover:scale-105 active:scale-95"
        style={{
          boxShadow: '0 6px 16px rgba(0,0,0,0.45), inset 0 0 10px rgba(224,176,79,0.22)',
        }}
      >
        <CompactNewtonSvg
          mood={mood}
          {...(angleDeg !== undefined ? { angleDeg } : {})}
          {...(squint !== undefined ? { squint } : {})}
          {...(gold !== undefined ? { gold } : {})}
          {...(bonkKey !== undefined ? { bonkKey } : {})}
        />
      </button>
    </div>
  );
}
import React, { useEffect, useState } from 'react';
import type { DailyPuzzle, MedalTier } from '../shared/physics';
import { soundEngine } from './audio';
import newtonBustUrl from './assets/newton-portrait.webp';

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

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/* -------------------------------------------------------------------------- */
/*  Intro portrait callouts (hover / tap to inspect biography & laws)         */
/* -------------------------------------------------------------------------- */

type IntroChip = { label: string; detail: string; side: 'l' | 'r'; top: number };

// Chips hug the left/right edges; Newton's face sits in the central ~40-70% band.
const INTRO_CHIPS: readonly IntroChip[] = [
  { label: 'NEWTON', detail: 'Sir Isaac Newton (1643–1727) · English physicist & mathematician', side: 'l', top: 5 },
  { label: 'PRINCIPIA', detail: 'Philosophiæ Naturalis Principia Mathematica (1687)', side: 'r', top: 5 },
  { label: 'F = ma', detail: "Second Law · Net force equals mass times acceleration", side: 'l', top: 36 },
  { label: 'GRAVITY', detail: 'Universal Gravitation · F = G(m₁m₂)/r²', side: 'r', top: 36 },
  { label: '∑τ = 0', detail: 'Rotational equilibrium · the sum of all torques equals zero', side: 'l', top: 60 },
  { label: 'OPTICKS', detail: 'Opticks (1704) · White light disperses into the full spectrum', side: 'r', top: 60 },
  { label: 'INERTIA', detail: 'First Law · Objects keep their motion unless a net force acts', side: 'l', top: 74 },
  { label: '1643–1727', detail: 'Born Woolsthorpe, Lincolnshire · Buried Westminster Abbey', side: 'r', top: 74 },
];

export type IntroTheme = 'slate' | 'paper' | 'blueprint';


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

const BRASS = '#D9B27A';
const BRASS_HI = '#FCE09B';
const BONK_MS = 900;

// Head-and-shoulders crop of the copperplate: eyes land at ~(40, 44) and ~(61, 44) of the 100-unit frame.
const BUST_CROP = { left: '-37%', top: '-2%', size: '150%' } as const;
const LAUREL_ARCS = [
  'M 12 74 C 2 54 4 32 18 16',
  'M 88 74 C 98 54 96 32 82 16',
] as const;
const LAUREL_LEAVES =
  'M 6 60 l -5 -3 M 4 48 l -5 -4 M 8 36 l -4 -4 M 94 60 l 5 -3 M 96 48 l 5 -4 M 92 36 l 4 -4';

function CompactNewtonBust({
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

  // Tracking: head follows the beam tilt (clamped); tension leans away from it.
  const track = clamp(angleDeg / 3, -5, 5);
  const lean = mode === 'tension' ? -Math.sign(angleDeg) * 4 : 0;
  const headRot = mode === 'tension' ? lean : track;
  const headShift = mode === 'tension' ? lean * 0.25 : clamp(angleDeg / 15, -1, 1) * 1.2;

  return (
    <div
      className="relative h-full w-full"
      aria-label="Sir Isaac Newton badge"
      data-newton-mode={mode}
      data-newton-mood={mood}
    >
      {/* Rim effects: amber tension pulse, emerald-to-gold squint ring */}
      <div
        className={`pointer-events-none absolute inset-0 rounded-full ${mode === 'tension' ? 'nw-rim-amber' : ''}`}
      />
      <div
        className="nw-ease pointer-events-none absolute -inset-[3px] rounded-full"
        style={{
          opacity: mode === 'squint' ? 1 : 0,
          background: 'conic-gradient(from 200deg, #34D399, #FCD34D, #34D399, #FCD34D, #34D399)',
          WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))',
          mask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px))',
          boxShadow: '0 0 8px 1px rgba(52, 211, 153, 0.5)',
        }}
      />

      {/* Portrait, clipped to the medallion */}
      <div className="absolute inset-0 overflow-hidden rounded-full">
        <div
          className="nw-ease-slow absolute inset-0"
          style={{
            transform: `translateX(${headShift}px) rotate(${headRot}deg)`,
            transformOrigin: '50% 95%',
          }}
        >
          <div
            key={mode === 'gold' ? 'nod' : mode === 'bonk' ? `bonk-${bonkActive}` : 'still'}
            className={`absolute inset-0 ${mode === 'gold' ? 'nw-nod-box' : mode === 'bonk' ? 'nw-recoil' : ''}`}
          >
            <img
              src={newtonBustUrl}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none"
              style={{
                left: BUST_CROP.left,
                top: BUST_CROP.top,
                width: BUST_CROP.size,
                height: BUST_CROP.size,
              }}
            />
          </div>
        </div>
      </div>

      <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        {/* Gold approval: shimmering laurel arcs framing the rim */}
        <g
          className={`nw-ease ${mode === 'gold' ? 'nw-shimmer' : ''}`}
          style={{ opacity: mode === 'gold' ? 1 : 0 }}
          fill="none"
          stroke={BRASS_HI}
          strokeLinecap="round"
        >
          {LAUREL_ARCS.map((d) => (
            <path key={d} d={d} strokeWidth="4" />
          ))}
          <path d={LAUREL_LEAVES} strokeWidth="3.2" />
        </g>

        {/* Monocle over his right eye (viewer's left) with chain */}
        <g
          className="nw-ease-slow"
          style={{ transform: `translateY(${mode === 'squint' ? 0 : -20}px)`, opacity: mode === 'squint' ? 1 : 0 }}
        >
          <circle cx="40" cy="44" r="11" fill={BRASS_HI} fillOpacity="0.14" stroke={BRASS} strokeWidth="3" />
          <circle cx="40" cy="44" r="11" fill="none" stroke="#34D399" strokeOpacity="0.55" strokeWidth="1" />
          <path d="M 40 55 C 36 66 30 74 32 92" fill="none" stroke={BRASS} strokeWidth="1.6" strokeDasharray="1.8 1.6" />
          <path d="M 33 38 Q 36 34.5 41 34.5" fill="none" stroke="#fff" strokeOpacity="0.85" strokeWidth="1.6" strokeLinecap="round" />
        </g>

        {/* Tension: sweat drop with glint at the temple */}
        {mode === 'tension' && (
          <g className="nw-sweat">
            <path d="M 70 28 C 66 34 65 37 65 39.5 A 5 5 0 0 0 75 39.5 C 75 37 74 34 70 28 Z" fill="#CFE8F5" fillOpacity="0.95" stroke="#fff" strokeWidth="0.9" />
            <path className="nw-glint" d="M 68 39 Q 68 41.6 70.4 42.4" fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
          </g>
        )}

        {/* Apple bonk: red-brass apple lands on the top of the wig */}
        {bonk && (
          <g key={bonkActive} className="nw-apple">
            <path d="M 50 7.4 C 43 1.8 36 6 37 12.5 C 38 19 44 22 50 19.8 C 56 22 62 19 63 12.5 C 64 6 57 1.8 50 7.4 Z" fill="#B8432F" stroke={BRASS_HI} strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M 50 7.4 C 50 4.6 51 2.6 53 1.2" fill="none" stroke={BRASS} strokeWidth="1.8" strokeLinecap="round" />
            <path d="M 53 3.4 C 56 0.6 60 1.2 61 3 C 58.6 5 55 5 53 3.4 Z" fill="#7F9A4B" stroke={BRASS} strokeWidth="0.8" />
            <path d="M 42 11 Q 42.6 8.6 45 8" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.2" strokeLinecap="round" />
          </g>
        )}
      </svg>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Full-Screen Interactive Typographic Portrait Intro Modal                  */
/* -------------------------------------------------------------------------- */

export function NewtonIntroModal({
  puzzle,
  onAccept,
  theme = 'slate',
}: {
  puzzle: DailyPuzzle;
  onAccept: () => void;
  theme?: IntroTheme;
}): React.JSX.Element {
  const paper = theme === 'paper';
  const fullLine = getNewtonChallengeLine(puzzle);
  const [typed, setTyped] = useState<{ text: string; count: number }>({ text: '', count: 0 });
  const typedCount = typed.text === fullLine ? typed.count : 0;
  const [inspectedFact, setInspectedFact] = useState<string>(
    'HOVER OVER NEWTON TO INSPECT HIS BIOGRAPHY & LAWS'
  );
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

  const dayTag = String(puzzle.dayNumber).padStart(2, '0');

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden text-[#F5F2EB] md:flex-row"
      style={{ backgroundColor: theme === 'blueprint' ? '#08193A' : '#05070B' }}
      onClick={onAccept}
    >
      {/* Subtle Architectural Framing Lines */}
      <div className="pointer-events-none absolute inset-3 border border-white/10" />
      <div className="pointer-events-none absolute top-3 left-3 h-4 w-4 border-t-2 border-l-2 border-[#E0B04F]/70" />
      <div className="pointer-events-none absolute top-3 right-3 h-4 w-4 border-t-2 border-r-2 border-[#E0B04F]/70" />
      <div className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 border-b-2 border-l-2 border-[#E0B04F]/70" />
      <div className="pointer-events-none absolute right-3 bottom-3 h-4 w-4 border-r-2 border-b-2 border-[#E0B04F]/70" />

      {/* Left / Top: Copperplate engraving of Sir Isaac Newton in a brass vignette */}
      <div
        className="relative flex h-[56vh] w-full items-center justify-center p-2 md:h-full md:w-[54%] md:p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="relative aspect-[3/4] h-full max-h-[88vh] max-w-full overflow-hidden rounded-[22px]"
          style={{
            border: '2px solid #E0B04F',
            boxShadow:
              'inset 0 0 0 4px #05070B, inset 0 0 0 5px rgba(224,176,79,0.7), 0 10px 30px rgba(0,0,0,0.5)',
            background: paper
              ? 'radial-gradient(circle at 50% 38%, #F7EED6 0%, #E4D5AE 100%)'
              : 'radial-gradient(circle at 50% 38%, rgba(224,176,79,0.4) 0%, rgba(224,176,79,0.12) 50%, rgba(5,7,11,0.95) 100%)',
          }}
        >
          <img
            src={newtonBustUrl}
            alt="Sir Isaac Newton, copperplate engraving"
            draggable={false}
            className={`pointer-events-none absolute inset-0 h-full w-full object-contain p-[6%] ${paper ? 'nw-ink-paper' : ''}`}
          />
          {INTRO_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onPointerEnter={() => setInspectedFact(chip.detail)}
              onFocus={() => setInspectedFact(chip.detail)}
              onClick={() => setInspectedFact(chip.detail)}
              className="tabular-mono absolute cursor-pointer whitespace-nowrap rounded-full border border-[#E0B04F]/70 bg-[#05070B]/80 px-2 py-0.5 text-[8.5px] font-bold tracking-wide text-[#FCE09B] hover:bg-[#E0B04F] hover:text-[#05070B] sm:text-[10px]"
              style={{
                top: `${chip.top}%`,
                ...(chip.side === 'l' ? { left: '3%' } : { right: '3%' }),
              }}
            >
              {chip.label}
            </button>
          ))}
        </div>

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
        className="chalkboard-slate relative h-[52px] w-[52px] shrink-0 cursor-pointer rounded-full border-2 border-[#E0B04F]/85 shadow-lg transition hover:scale-105 active:scale-95"
        style={{
          boxShadow: '0 6px 16px rgba(0,0,0,0.45), inset 0 0 10px rgba(224,176,79,0.22)',
          backgroundImage: 'radial-gradient(circle at 50% 42%, rgba(224,176,79,0.32), rgba(224,176,79,0) 72%)',
        }}
      >
        <CompactNewtonBust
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
import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import React, { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GlobalCounterStrip, LiveTicker } from './CommunityStats';
import { type DailyStateResponse, getMechanicLabel, promotedRigToPuzzle } from '../shared/api';
import { generateDailyPuzzle, getUtcDateKey } from '../shared/physics';
import newtonBustUrl from './assets/newton-portrait.webp';

type NewtonChip = { label: string; detail: string; pos: string };

const NEWTON_CHIPS: readonly NewtonChip[] = [
  {
    label: 'PRINCIPIA',
    detail: 'Principia Mathematica (1687) unified celestial and terrestrial physics.',
    pos: '-top-1 left-[52px]',
  },
  {
    label: 'F = ma',
    detail: "Second Law: net force equals mass times acceleration.",
    pos: '-bottom-1 -left-1',
  },
  {
    label: '?? = 0',
    detail: 'Static equilibrium: all torques about the pivot cancel. Your rig, daily.',
    pos: '-bottom-1 left-[46px]',
  },
];

type SplashTheme = 'slate' | 'paper' | 'blueprint';

function readStoredTheme(): SplashTheme | null {
  try {
    const v = window.localStorage.getItem('cantilever:theme');
    return v === 'slate' || v === 'paper' || v === 'blueprint' ? v : null;
  } catch {
    return null;
  }
}

/** Copperplate Newton medallion. Fixed 68px square, so the splash layout height is stable. */
const NewtonMedallion = ({
  paper,
  onInspect,
}: {
  paper: boolean;
  onInspect: (detail: string | null) => void;
}): React.JSX.Element => (
  <div className="relative h-[68px] w-[68px] shrink-0">
    <div
      className="absolute inset-0 overflow-hidden rounded-full"
      style={{
        border: '2px solid var(--accent-brass)',
        boxShadow:
          'inset 0 0 0 2px var(--paper-bg), inset 0 0 0 3px var(--accent-brass), 0 2px 8px rgba(0,0,0,0.3)',
        background: paper
          ? 'radial-gradient(circle at 50% 42%, #F7EED6 0%, #E8DBB8 100%)'
          : 'radial-gradient(circle at 50% 42%, rgba(224,176,79,0.42) 0%, rgba(224,176,79,0.1) 55%, rgba(8,12,20,0.9) 100%)',
      }}
    >
      <img
        src={newtonBustUrl}
        alt="Sir Isaac Newton, copperplate engraving"
        draggable={false}
        className={`pointer-events-none absolute max-w-none ${paper ? 'nw-ink-paper' : ''}`}
        style={{ left: '-31%', top: '-1%', width: '140%', height: '140%' }}
      />
    </div>
    {NEWTON_CHIPS.map((chip) => (
      <button
        key={chip.label}
        type="button"
        onPointerEnter={() => onInspect(chip.detail)}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') onInspect(null);
        }}
        onFocus={() => onInspect(chip.detail)}
        onBlur={() => onInspect(null)}
        onClick={() => onInspect(chip.detail)}
        className={`tabular-mono absolute ${chip.pos} cursor-pointer whitespace-nowrap rounded-full border px-1.5 py-px text-[8px] font-bold leading-tight tracking-wide`}
        style={{
          backgroundColor: 'var(--paper-surface)',
          borderColor: 'var(--accent-brass)',
          color: 'var(--accent-brass)',
        }}
      >
        {chip.label}
      </button>
    ))}
  </div>
);

export const Splash = (): React.JSX.Element => {
  const fallbackDateKey = useMemo(() => getUtcDateKey(), []);
  const [state, setState] = useState<DailyStateResponse | null>(null);
  const [swayDeg, setSwayDeg] = useState(5.5);

  const storedTheme = useMemo(() => readStoredTheme(), []);
  const darkMode = useMemo(
    () =>
      storedTheme
        ? storedTheme !== 'paper'
        : typeof window !== 'undefined' &&
          window.matchMedia?.('(prefers-color-scheme: dark)').matches,
    [storedTheme]
  );
  const [inspected, setInspected] = useState<string | null>(null);

  // Touch has no hover-out: auto-restore the subtitle after a few seconds.
  useEffect(() => {
    if (!inspected) return;
    const tid = window.setTimeout(() => setInspected(null), 4500);
    return () => window.clearTimeout(tid);
  }, [inspected]);

  // Fetch this post's locked archive date & any promoted Community Pick rig
  useEffect(() => {
    let active = true;
    fetch('/api/state')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: DailyStateResponse | null) => {
        if (active && data && data.type === 'state') {
          setState(data);
        }
      })
      .catch(() => {
        // Offline / preview fallback keeps local puzzle summary visible
      });
    return () => {
      active = false;
    };
  }, []);

  // Subtle living sway on the inline preview beam
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const animate = (now: number) => {
      const t = (now - start) / 1000;
      setSwayDeg(Math.sin(t * 1.35) * 6.5);
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(raf);
  }, []);

  const dateKey = state?.dateKey ?? fallbackDateKey;
  const puzzle = useMemo(() => {
    const base = generateDailyPuzzle(dateKey);
    if (state?.featuredRig) {
      return promotedRigToPuzzle(state.featuredRig, dateKey, state.dayNumber ?? base.dayNumber);
    }
    return base;
  }, [dateKey, state]);

  const dayTag = String(puzzle.dayNumber).padStart(2, '0');
  const totalSolvers = state?.community.totalSolvers ?? 15;
  const mechanic = puzzle.modifierLabel ? puzzle.modifierLabel : getMechanicLabel(puzzle);
  const streakDays = state?.streak.current ?? 0;
  const alreadySolved = Boolean(state?.userSolution);
  const leader = state?.community.precisionLeader ?? null;
  const pivotX = 210 + puzzle.pivotX * 28;
  const load = puzzle.fixedLoads[0];
  const isCommunityPick = Boolean(state?.featuredRig);

  // Animate steel ballast rolling subtly with the preview sway
  const previewBallastX = puzzle.ballast
    ? puzzle.pivotX + (alreadySolved ? 0 : (swayDeg / 6.5) * 1.15)
    : 0;

  return (
    <div
      className={`drafting-grid flex h-screen w-screen flex-col justify-between gap-1.5 overflow-hidden p-3 sm:p-5 ${
        darkMode ? 'dark-drafting' : ''
      }`}
      {...(storedTheme === 'blueprint' ? { 'data-theme': 'blueprint' } : {})}
    >
      {/* Top Meta Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="tabular-mono rounded px-2 py-0.5 text-[10px] font-bold tracking-[0.18em] text-white"
            style={{ backgroundColor: isCommunityPick ? 'var(--accent-gold)' : 'var(--accent-brass)' }}
          >
            DAILY #{dayTag}
          </span>
          <span className="tabular-mono hidden text-xs opacity-70 sm:inline">{dateKey} UTC</span>
          <span
            className="tabular-mono inline-block rounded border px-1.5 py-0.5 text-[9.5px] font-bold sm:text-[10.5px]"
            style={{
              borderColor: isCommunityPick ? 'var(--accent-gold)' : 'var(--accent-terracotta)',
              color: isCommunityPick ? 'var(--accent-gold)' : 'var(--accent-terracotta)',
            }}
          >
            {mechanic}
          </span>        </div>

        <div className="tabular-mono flex items-center gap-2 text-xs">
          {streakDays > 0 && (
            <span
              className="rounded border px-2 py-0.5 font-semibold"
              style={{ borderColor: 'var(--accent-brass)', color: 'var(--accent-brass)' }}
            >
              {streakDays}D STREAK
            </span>
          )}
        </div>
      </div>

      {/* Center Interactive Blueprint Preview */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 sm:gap-1.5">
        <div className="flex max-w-full items-center justify-center gap-3.5 sm:gap-5">
          <NewtonMedallion paper={!darkMode} onInspect={setInspected} />
          <div className="min-w-0 text-left">
            <h1 className="tabular-mono text-xl font-bold tracking-[0.26em] sm:text-3xl">
              CANTILEVER
            </h1>
            <p
              className="tabular-mono mt-0.5 h-[28px] overflow-hidden text-[10.5px] leading-[14px] sm:mt-1 sm:text-xs"
              style={
                inspected
                  ? { color: 'var(--accent-brass)' }
                  : { opacity: 0.7 }
              }
            >
              {inspected ?? `${puzzle.title.toUpperCase()} ? 5 BLOCKS ? ?1.5? EQUILIBRIUM`}
            </p>
          </div>
        </div>

        <svg
          viewBox="0 0 420 135"
          preserveAspectRatio="xMidYMid meet"
          className="min-h-0 w-full max-w-[420px] flex-1 overflow-visible"
          style={{ maxHeight: 128 }}
        >
          <defs>
            <pattern
              id="splash-no-build"
              width="6"
              height="6"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="6"
                stroke="var(--accent-terracotta)"
                strokeWidth="2"
                strokeOpacity="0.65"
              />
            </pattern>
          </defs>

          {/* Level reference */}
          <line
            x1={25}
            y1={86}
            x2={395}
            y2={86}
            stroke="currentColor"
            strokeOpacity={0.22}
            strokeDasharray="4 5"
          />

          {/* Brass Fulcrum */}
          <g transform={`translate(${pivotX}, 90)`}>
            <polygon
              points="0,0 -13,26 13,26"
              fill={darkMode ? '#27303D' : '#DFD7C5'}
              stroke="var(--accent-brass)"
              strokeWidth={1.75}
            />
            <line
              x1={-24}
              y1={26}
              x2={24}
              y2={26}
              stroke="currentColor"
              strokeOpacity={0.35}
              strokeWidth={1.5}
            />
          </g>

          {/* Swaying Rig Preview */}
          <g transform={`translate(${pivotX}, 86) rotate(${alreadySolved ? 0 : swayDeg})`}>
            <g transform={`translate(${-puzzle.pivotX * 28}, 0)`}>
              {/* Beam */}
              <rect
                x={-140}
                y={-5}
                width={280}
                height={10}
                rx={2}
                fill={darkMode ? '#2C3542' : '#262420'}
                stroke={darkMode ? '#67778C' : '#0F0E0C'}
                strokeWidth={1.25}
              />

              {/* Rolling Steel Ballast Rail Preview */}
              {puzzle.ballast && (
                <g>
                  <rect
                    x={puzzle.ballast.railStartX * 28}
                    y={5}
                    width={(puzzle.ballast.railEndX - puzzle.ballast.railStartX) * 28}
                    height={6}
                    rx={3}
                    fill={darkMode ? '#1A222D' : '#CFC7B6'}
                    stroke="var(--accent-brass)"
                    strokeWidth={1}
                  />
                  <circle
                    cx={previewBallastX * 28}
                    cy={8}
                    r={5}
                    fill="#9BA7B6"
                    stroke="#2B3340"
                    strokeWidth={1.2}
                  />
                </g>
              )}

              {/* No-Build Zone Preview */}
              {(puzzle.noBuildZones ?? []).map((zone) => (
                <rect
                  key={zone.id}
                  x={zone.startX * 28}
                  y={-8}
                  width={(zone.endX - zone.startX) * 28}
                  height={13}
                  rx={1.5}
                  fill="url(#splash-no-build)"
                  stroke="var(--accent-terracotta)"
                  strokeWidth={1}
                />
              ))}

              {/* Fixed Load Preview */}
              {load && (
                <rect
                  x={load.x * 28 - 14}
                  y={-25}
                  width={28}
                  height={20}
                  rx={2}
                  fill={darkMode ? '#434D5B' : '#B5ADA0'}
                  stroke="currentColor"
                  strokeWidth={1.25}
                />
              )}

              {/* Target line */}
              <line
                x1={puzzle.targetX * 28}
                y1={-44}
                x2={puzzle.targetX * 28}
                y2={18}
                stroke={alreadySolved ? 'var(--accent-emerald)' : 'var(--accent-brass)'}
                strokeWidth={1.5}
                strokeDasharray="4 3"
              />
            </g>
          </g>
        </svg>

        {/* Live Record + Architect Count */}
        <div className="tabular-mono flex max-w-full flex-wrap items-center justify-center gap-1.5 text-[10px] sm:text-[10.5px]">
          {leader && (
            <span
              className="flex items-center gap-1.5 rounded-full border px-2.5 py-0.5"
              style={{ backgroundColor: 'var(--paper-surface)', borderColor: 'var(--accent-gold)' }}
            >
              <span style={{ color: 'var(--accent-gold)' }}>★</span>
              <span className="opacity-70">#1</span>
              <span className="max-w-[7rem] truncate font-bold">u/{leader.username}</span>
              <span className="font-bold" style={{ color: 'var(--accent-emerald)' }}>
                {leader.tiltDeg.toFixed(2)}°
              </span>
            </span>
          )}
          <span
            className="flex items-center gap-1.5 rounded-full border border-current/20 px-2.5 py-0.5"
            style={{ backgroundColor: 'var(--paper-surface)' }}
          >
            <span
              className="inline-block h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: 'var(--accent-emerald)' }}
            />
            <span className="font-bold">{totalSolvers.toLocaleString()}</span>
            <span className="opacity-70">ARCHITECTS TODAY</span>
          </span>
        </div>
        <GlobalCounterStrip stats={state?.globalStats} />
      </div>
      {/* Bottom Launch Action */}
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
          className="tabular-mono cursor-pointer rounded-md px-7 py-2.5 text-xs font-bold tracking-[0.16em] text-white shadow-md transition hover:opacity-90 active:scale-[0.99]"
          style={{
            backgroundColor: alreadySolved ? 'var(--accent-emerald)' : 'var(--accent-brass)',
          }}
        >
          {alreadySolved
            ? `SOLVED (${state?.userSolution?.tiltDeg.toFixed(2)}°) · OPTIMIZE OR VIEW GHOSTS →`
            : `PLAY RIG #${dayTag} →`}
        </button>
        <div className="tabular-mono hidden text-[10px] opacity-55 [@media(min-height:340px)]:block">
          {context.username ? `u/${context.username}` : 'ARCHITECT'} · CHASE ±0.05° GOLD · COMPARE GHOST BLUEPRINTS
        </div>
      </div>
      <LiveTicker feed={state?.globalStats?.recentFeed} />
    </div>
  );
};

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Splash />
    </StrictMode>
  );
}
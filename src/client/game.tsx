import './index.css';
import { MiniBlueprintSvg } from './MiniBlueprintSvg';

import { telemetry } from '@devvit/analytics/client/reddit';
import { connectRealtime, context } from '@devvit/web/client';
import React, {
  StrictMode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import { GlobalCounterStrip, LiveTicker } from './CommunityStats';
import {
  type CommunityInsight,
  type CommunityRig,
  type CommunitySummary,
  type CreateRigResponse,
  type DailyStateResponse,
  type GhostBlueprint,
  type GlobalStats,
  getPunchTier,
  type ListRigsResponse,
  type NextRigPreview,
  type PlayerStreak,
  type PunchCardSlot,
  type PunchTier,
  promotedRigToPuzzle,
  type RealtimeSolvePulse,
  type ShareCommentResponse,
  shiftDateKey,
  type SubmitSolutionResponse,
  type SubscribeResponse,
  type VoteRigResponse,
} from '../shared/api';
import {
  BALANCE_TOLERANCE_DEG,
  buildParGhosts,
  createInitialPhysicsState,
  type DailyPuzzle,
  FIXED_DT,
  generateDailyPuzzle,
  generatePracticeRig,
  getFragileMass,
  getFragileOverload,
  getKitBadge,
  getMaxOverhang,
  getMedalInfo,
  getUtcDateKey,
  GOLD_TOLERANCE_DEG,
  HOLD_REQUIRED_SECONDS,
  KITS,
  MATERIALS,
  type MaterialType,
  type PhysicsState,
  type ParTier,
  type PlacedBlock,
  PRACTICE_RIGS,
  resolveBlockPlacement,
  resolveFragileSpan,
  spawnTumbleBody,
  stepBlockSlip,
  stepPhysics,
  stepTumbleBody,
  type TumbleBody,
} from '../shared/physics';
import {
  compareFeatherweight,
  computeTotalMassKg,
  formatFeatherBadge,
  getEntryMassKg,
  getNewtonVerdict,
  getPuzzleHazards,
} from '../shared/receipt';
import { soundEngine } from './audio';
import {
  capped,
  EquilibriumHalo,
  type FloatPopup,
  FxLayer,
  makeConfetti,
  makeDustPuff,
  MAX_POPUPS,
  MAX_SPARKS,
  nextFxId,
  type PopupTone,
  type Spark,
  useBoardShake,
} from './juice';
import {
  getNewtonChallengeLine,
  getNewtonWinLine,
  NewtonCornerQuip,
  NewtonIntroModal,
  type NewtonMood,
} from './NewtonChalk';

const PODIUM_RIBBONS = [
  { label: '1ST', bg: '#d4a843', fg: '#0b0e14' },
  { label: '2ND', bg: '#c3cad3', fg: '#0b0e14' },
  { label: '3RD', bg: '#b87333', fg: '#0b0e14' },
] as const;
type DraftingTheme = 'slate' | 'paper' | 'blueprint';
const THEME_STORAGE_KEY = 'cantilever:theme';
const THEME_LABEL: Record<DraftingTheme, string> = {
  slate: 'SLATE',
  paper: 'PAPER',
  blueprint: 'BLUE',
};
function nextTheme(current: DraftingTheme): DraftingTheme {
  return current === 'slate' ? 'paper' : current === 'paper' ? 'blueprint' : 'slate';
}
function readStoredTheme(): DraftingTheme {
  try {
    const v = window.localStorage.getItem(THEME_STORAGE_KEY);
    return v === 'paper' || v === 'blueprint' ? v : 'slate';
  } catch {
    return 'slate';
  }
}
function writeStoredTheme(theme: DraftingTheme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage can be blocked inside the iframe; the theme still applies for this session.
  }
}
const GHOST_HINT_STORAGE_KEY = 'cantilever:ghost-hint-seen';

function readGhostHintSeen(): boolean {
  try {
    return window.localStorage.getItem(GHOST_HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function markGhostHintSeen(): void {
  try {
    window.localStorage.setItem(GHOST_HINT_STORAGE_KEY, '1');
  } catch {
    // Storage can be blocked inside the iframe; in-memory state still hides the hint.
  }
}

/** Beam-local x (metres) for the ghost silhouette: opposite the fixed pier, outside any no-build zone. */
function getGhostHintX(puzzle: DailyPuzzle): number {
  const load = puzzle.fixedLoads[0];
  const loadSide = load && Math.abs(load.x - puzzle.pivotX) > 0.2 ? Math.sign(load.x - puzzle.pivotX) : 0;
  const side = loadSide !== 0 ? -loadSide : puzzle.targetSide === 'right' ? -1 : 1;
  const zones = puzzle.noBuildZones ?? [];
  for (const dist of [2.2, 1.8, 2.6, 1.4, 3.0]) {
    const x = Math.max(-4, Math.min(4, puzzle.pivotX + side * dist));
    if (!zones.some((z) => x >= z.startX - 0.5 && x <= z.endX + 0.5)) return x;
  }
  return Math.max(-4, Math.min(4, puzzle.pivotX + side * 2.2));
}

const VIEW_W = 800;
const VIEW_H = 400;
const PX_PER_M = 64;
const PIVOT_SCREEN_Y = 236;
const BEAM_THICKNESS_PX = 16;

type GhostOverlayMode = 'off' | 'all' | 'precision' | 'overhang';
type PlayMode = 'daily' | 'community' | 'creator-test' | 'practice';
type StudioTab = 'browse' | 'create';

interface DraftRigConfig {
  title: string;
  pivotX: number;
  targetSide: 'left' | 'right';
  targetDist: number;
  fixedLoadX: number;
  fixedLoadMass: number;
}

/** Touch drags lift the held block this many screen px above the thumb. */
const TOUCH_LIFT_PX = 56;

interface DragSession {
  touch: boolean;
  blockId: string;
  material: MaterialType;
  pointerX: number;
  pointerY: number;
  preview: PlacedBlock | null;
  /** Placed block this drag started from (null for dock drags). */
  origin: PlacedBlock | null;
  /** Pointer start in SVG units; a tap that never leaves this radius only selects. */
  startX: number;
  startY: number;
  moved: boolean;
}

/** Pointer travel (SVG units) before a tap on a placed block becomes a drag. */
const TAP_SLOP_SVG = 7;

/** Vernier nudge steps in beam units. */
const NUDGE_FINE = 0.05;
const NUDGE_COARSE = 0.25;
const FLEX_MAX_PX = 6;

interface SnapFx {
  id: number;
  xMeters: number;
  tier: 0 | 1;
  isMagLock?: boolean;
  material?: MaterialType | undefined;
}

/** Display name for a duel/replay opponent: Reddit users get u/, Master Architects do not. */
function ghostName(ghost: { username: string; isPar?: boolean }): string {
  return ghost.isPar ? ghost.username : `u/${ghost.username}`;
}

/** Closed band along the beam that follows the quadratic flex curve y = a * (x - pivot)^2. */
function flexBandPath(
  x0: number,
  x1: number,
  yTop: number,
  yBot: number,
  pivotPx: number,
  a: number
): string {
  const u0 = x0 - pivotPx;
  const u1 = x1 - pivotPx;
  const xm = (x0 + x1) / 2;
  const f = (n: number) => n.toFixed(2);
  return (
    `M${f(x0)},${f(yTop + a * u0 * u0)} Q${f(xm)},${f(yTop + a * u0 * u1)} ${f(x1)},${f(yTop + a * u1 * u1)} ` +
    `L${f(x1)},${f(yBot + a * u1 * u1)} Q${f(xm)},${f(yBot + a * u0 * u1)} ${f(x0)},${f(yBot + a * u0 * u0)} Z`
  );
}

const DEFAULT_DRAFT_RIG: DraftRigConfig = {
  title: 'Arch Pier Alpha',
  pivotX: 0.6,
  targetSide: 'left',
  targetDist: 3.4,
  fixedLoadX: 3.2,
  fixedLoadMass: 2.8,
};

function customConfigToPuzzle(
  id: string,
  title: string,
  pivotX: number,
  targetSide: 'left' | 'right',
  targetX: number,
  fixedLoadX: number,
  fixedLoadMass: number,
  referenceSolution: PlacedBlock[] = []
): DailyPuzzle {
  return {
    dateKey: id,
    dayNumber: 0,
    title,
    beamHalfLength: 5.0,
    beamMass: 2.0,
    pivotX,
    targetSide,
    targetX,
    fixedLoads: [
      {
        id: 'pier-1',
        x: fixedLoadX,
        width: 0.95,
        height: 0.62,
        mass: fixedLoadMass,
        label: `${fixedLoadMass.toFixed(1)}kg`,
      },
    ],
    inventory: [
      { id: 'blk-1', material: 'cedar' },
      { id: 'blk-2', material: 'brass' },
      { id: 'blk-3', material: 'iron' },
      { id: 'blk-4', material: 'rubber' },
      { id: 'blk-5', material: 'lead' },
    ],
    parBlocks: 3,
    referenceSolution,
  };
}

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, '0');
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

const PUNCH_TIER_LABEL: Record<PunchTier, string> = {
  gold: 'GOLD',
  silver: 'SILVER',
  pass: 'PASS',
  none: 'NO SOLVE',
};

const MATERIAL_ORDER: MaterialType[] = ['cedar', 'brass', 'iron', 'rubber', 'lead'];

const PAR_TIER_COLOR: Record<ParTier, string> = {
  bronze: '#C47F4A',
  silver: '#BCC6D3',
  gold: '#E8B93F',
};

/** Compass badge marking a permanent Master Architect benchmark (staff ghost, not a player). */
function renderParBadge(tier: ParTier): React.JSX.Element {
  const color = PAR_TIER_COLOR[tier];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-0.5 rounded-full border px-1 py-px"
      style={{ borderColor: color }}
      title="Master Architect par benchmark"
    >
      <svg width={14} height={14} viewBox="-8 -8 16 16" aria-hidden="true">
        <circle r={6.6} fill="none" stroke={color} strokeWidth={1.2} />
        <path d="M0,-5.4 L1.7,0 L0,5.4 L-1.7,0 Z" fill={color} />
        <path d="M-5.4,0 L0,-1.2 L5.4,0 L0,1.2 Z" fill={color} fillOpacity={0.45} />
        <circle r={0.9} fill="#1c1b18" />
      </svg>
      <span className="tabular-mono text-[8px] font-extrabold tracking-[0.14em]" style={{ color }}>
        PAR
      </span>
    </span>
  );
}

/** 24px circular Snoovatar; falls back to a brass monograph initial (Par Ghosts, old solves, load errors). */
function PlayerAvatar({ name, url }: { name: string; url?: string | undefined }): React.JSX.Element {
  const [failed, setFailed] = useState(false);
  if (url && !failed) {
    return (
      <img
        src={url}
        alt=""
        width={24}
        height={24}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-6 w-6 shrink-0 rounded-full border object-cover object-top"
        style={{ borderColor: 'var(--accent-brass)' }}
      />
    );
  }
  const initial = (name.replace(/[^A-Za-z0-9]/g, '').charAt(0) || '?').toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="tabular-mono flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[10px] font-extrabold"
      style={{
        borderColor: 'var(--accent-brass)',
        color: 'var(--accent-brass)',
        backgroundColor: 'var(--paper-surface)',
      }}
    >
      {initial}
    </span>
  );
}

function PunchStamp({ tier }: { tier: PunchTier }): React.JSX.Element {
  const base: React.CSSProperties = {
    width: 22,
    height: 22,
    borderRadius: '9999px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 11,
    fontWeight: 800,
  };
  if (tier === 'gold') {
    return (
      <span
        style={{
          ...base,
          background: 'radial-gradient(circle at 32% 28%, #fff1b8 0%, #e0b04f 42%, #8a5a0b 100%)',
          boxShadow: '0 1px 2px rgba(0,0,0,0.45), inset 0 0 0 1px rgba(255,236,170,0.55)',
          color: '#4a2f05',
        }}
      >
        ★
      </span>
    );
  }
  if (tier === 'silver') {
    return (
      <span
        style={{
          ...base,
          border: '2.5px solid #c3cbd6',
          boxShadow: '0 0 0 1px rgba(80,92,108,0.55), inset 0 0 0 1px rgba(255,255,255,0.35)',
        }}
      />
    );
  }
  if (tier === 'pass') {
    return (
      <span
        style={{
          ...base,
          width: 12,
          height: 12,
          backgroundColor: 'var(--accent-brass)',
          opacity: 0.65,
        }}
      />
    );
  }
  return (
    <span
      style={{
        ...base,
        width: 10,
        height: 10,
        border: '1px solid currentColor',
        opacity: 0.25,
      }}
    />
  );
}

function PunchCardStrip({ slots }: { slots: PunchCardSlot[] }): React.JSX.Element {
  return (
    <div
      className="mb-2.5 rounded border px-2 py-1.5"
      style={{ borderColor: 'var(--accent-brass)' }}
      aria-label="7-day engineer's punch card"
    >
      <div className="tabular-mono mb-1 flex items-center justify-between text-[9px] tracking-[0.16em] opacity-70">
        <span>ENGINEER'S PUNCH CARD</span>
        <span>
          {slots.filter((s) => s.tier === 'gold').length}★ ·{' '}
          {slots.filter((s) => s.tier === 'silver').length}○
        </span>
      </div>
      <div className="flex items-end justify-between gap-1">
        {slots.map((slot, i) => {
          const isToday = i === slots.length - 1;
          return (
            <div
              key={slot.dateKey}
              className="flex flex-1 flex-col items-center gap-1"
              title={`${slot.dateKey} · ${PUNCH_TIER_LABEL[slot.tier]}`}
            >
              <div className="flex h-6 w-full items-center justify-center">
                <PunchStamp tier={slot.tier} />
              </div>
              <span
                className="tabular-mono text-[8px] font-semibold"
                style={{ color: isToday ? 'var(--accent-brass)' : undefined, opacity: isToday ? 1 : 0.6 }}
              >
                {isToday ? 'TODAY' : `D-${slots.length - 1 - i}`}
              </span>
            </div>
          );
        })}
        <div className="flex flex-1 flex-col items-center gap-1" title="Tomorrow's slot">
          <div className="flex h-6 w-full items-center justify-center">
            <span
              style={{
                width: 20,
                height: 20,
                borderRadius: '9999px',
                border: '1.5px dashed var(--accent-brass)',
                opacity: 0.7,
              }}
            />
          </div>
          <span className="tabular-mono text-[8px] font-semibold opacity-60">NEXT</span>
        </div>
      </div>
    </div>
  );
}

function CantileverGame(): React.JSX.Element {
  const [baseDateKey, setBaseDateKey] = useState<string>(() => getUtcDateKey(0));
  const [featuredDailyRig, setFeaturedDailyRig] = useState<CommunityRig | null>(null);
  const [dayOffset, setDayOffset] = useState(0);
  const [playMode, setPlayMode] = useState<PlayMode>('daily');
  const [practiceIndex, setPracticeIndex] = useState(0);
  const [activeCommunityRig, setActiveCommunityRig] = useState<CommunityRig | null>(null);
  const [draftRig, setDraftRig] = useState<DraftRigConfig>(DEFAULT_DRAFT_RIG);

  const activeDateKey = useMemo(
    () => shiftDateKey(baseDateKey, dayOffset),
    [baseDateKey, dayOffset]
  );

  const puzzle = useMemo<DailyPuzzle>(() => {
    if (playMode === 'community' && activeCommunityRig) {
      return customConfigToPuzzle(
        activeCommunityRig.id,
        activeCommunityRig.title,
        activeCommunityRig.pivotX,
        activeCommunityRig.targetSide,
        activeCommunityRig.targetX,
        activeCommunityRig.fixedLoadX,
        activeCommunityRig.fixedLoadMass,
        activeCommunityRig.verifiedBlocks
      );
    }
    if (playMode === 'creator-test') {
      const signedTargetX =
        draftRig.targetSide === 'right' ? draftRig.targetDist : -draftRig.targetDist;
      return customConfigToPuzzle(
        'creator-draft',
        draftRig.title.trim() || 'Custom Cantilever',
        draftRig.pivotX,
        draftRig.targetSide,
        signedTargetX,
        draftRig.fixedLoadX,
        draftRig.fixedLoadMass
      );
    }
    if (playMode === 'practice') {
      return generatePracticeRig(practiceIndex);
    }
    const base = generateDailyPuzzle(activeDateKey);
    if (dayOffset === 0 && featuredDailyRig) {
      return promotedRigToPuzzle(featuredDailyRig, baseDateKey, base.dayNumber);
    }
    return base;
  }, [
    playMode,
    practiceIndex,
    activeCommunityRig,
    draftRig,
    dayOffset,
    featuredDailyRig,
    baseDateKey,
    activeDateKey,
  ]);

  const [theme, setTheme] = useState<DraftingTheme>(readStoredTheme);
  const darkMode = theme !== 'paper';
  useEffect(() => {
    writeStoredTheme(theme);
  }, [theme]);
  const [soundOn, setSoundOn] = useState(true);
  const [placed, setPlaced] = useState<PlacedBlock[]>([]);
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragSession | null>(null);
  const [physics, setPhysics] = useState<PhysicsState>(() => createInitialPhysicsState(puzzle));
  const [showReceipt, setShowReceipt] = useState(false);
  const [certifiedTiltDeg, setCertifiedTiltDeg] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [snapFx, setSnapFx] = useState<SnapFx | null>(null);
  const [recentDropId, setRecentDropId] = useState<string | null>(null);

  // Isaac Newton typographic intro + reactive corner quips
  const [showNewtonIntro, setShowNewtonIntro] = useState(true);
  const [newtonLine, setNewtonLine] = useState<string>(() => getNewtonChallengeLine(puzzle));
  const [newtonMood, setNewtonMood] = useState<NewtonMood>('challenge');
  const [newtonBubbleOpen, setNewtonBubbleOpen] = useState(false);

  // Sprint D: Sliding, Tumbling, and Braking Game-Feel State
  const [warningIds, setWarningIds] = useState<string[]>([]);
  const [brakedIds, setBrakedIds] = useState<string[]>([]);
  const [fallingBlocks, setFallingBlocks] = useState<TumbleBody[]>([]);
  // v0.0.22: fragile span snap flash, LAB / RIGS drawer, replay opponent
  const [fragileSnapAt, setFragileSnapAt] = useState<number>(0);
  const [labOpen, setLabOpen] = useState(false);
  const [replayGhost, setReplayGhost] = useState<GhostBlueprint | null>(null);
  const [tumbleToast, setTumbleToast] = useState<string | null>(null);

  // Upgrade 2/3: visual-only juice (floating callouts, dust, confetti, shake, Newton apple bonk)
  const [popups, setPopups] = useState<FloatPopup[]>([]);
  const [sparks, setSparks] = useState<Spark[]>([]);
  const [shakeId, setShakeId] = useState(0);
  const [bonkKey, setBonkKey] = useState(0);
  const seenTumbleIdsRef = useRef<Set<string>>(new Set());
  const lastLandingRef = useRef<{ id: string; at: number }>({ id: '', at: 0 });

  // Sprint F: Animated Ghost Replay + Live Head-to-Head Duel State
  const [replayActive, setReplayActive] = useState(false);
  const [replayDone, setReplayDone] = useState(false);
  const [replayStep, setReplayStep] = useState(0);
  const [replayTotal, setReplayTotal] = useState(0);
  const [duelActive, setDuelActive] = useState(false);
  const [awaitingOptimizeMove, setAwaitingOptimizeMove] = useState(false);
  const [optimizeLeaderVisible, setOptimizeLeaderVisible] = useState(false);

  // Community, persistence, flair & social state
  const [community, setCommunity] = useState<CommunitySummary | null>(null);
  const [streak, setStreak] = useState<PlayerStreak>({ current: 0, best: 0, lastSolvedDate: null });
  const [percentile, setPercentile] = useState<number | null>(null);
  const [rank, setRank] = useState<number | null>(null);
  const [flairAwarded, setFlairAwarded] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [ghostMode, setGhostMode] = useState<GhostOverlayMode>('off');
  const [shareStatus, setShareStatus] = useState<'idle' | 'posting' | 'shared' | 'error'>('idle');
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [livePulseText, setLivePulseText] = useState<string | null>(null);

  // v0.0.20: duel any architect, punch card, next-rig teaser, community insight
  const [duelTarget, setDuelTarget] = useState<GhostBlueprint | null>(null);
  const [duelVictory, setDuelVictory] = useState<{
    username: string;
    delta: number;
    isPar?: boolean;
  } | null>(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  // v0.0.30: leaderboard crown tab, inspected ghost overlay and Featherweight holder flag
  const [leaderboardTab, setLeaderboardTab] = useState<'precision' | 'feather'>('precision');
  const [inspectGhost, setInspectGhost] = useState<GhostBlueprint | null>(null);
  const [isFeatherRecord, setIsFeatherRecord] = useState(false);
  const droppedCountRef = useRef(0);
  const [nextRig, setNextRig] = useState<NextRigPreview | null>(null);
  const [punchCard, setPunchCard] = useState<PunchCardSlot[]>([]);
  const [insight, setInsight] = useState<CommunityInsight | null>(null);
  const [globalStats, setGlobalStats] = useState<GlobalStats | null>(null);
  // First-time ghost hint: visible -> fading (200ms) -> gone. Never returns once a block is placed.
  const [ghostHint, setGhostHint] = useState<'visible' | 'fading' | 'gone'>(() =>
    readGhostHintSeen() ? 'gone' : 'visible'
  );
  const ghostHintTriggered = placed.length > 0 || drag !== null;
  const ghostHintLatchedRef = useRef(false);
  useEffect(() => {
    if (!ghostHintTriggered || ghostHintLatchedRef.current) return;
    // Latch on the first drag/drop so the hint can never come back, even if the drag is cancelled.
    ghostHintLatchedRef.current = true;
    markGhostHintSeen();
    window.setTimeout(() => setGhostHint('fading'), 0);
    window.setTimeout(() => setGhostHint('gone'), 200);
  }, [ghostHintTriggered]);
  const [heatmapOn, setHeatmapOn] = useState(false);
  const [joinStatus, setJoinStatus] = useState<'idle' | 'joining' | 'joined' | 'error'>('idle');
  const [nowMs, setNowMs] = useState<number>(0);

  // Creator Studio state
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<StudioTab>('browse');
  const [communityRigs, setCommunityRigs] = useState<CommunityRig[]>([]);
  const [loadingRigs, setLoadingRigs] = useState(false);
  const [votingRigId, setVotingRigId] = useState<string | null>(null);
  const [publishStatus, setPublishStatus] = useState<'idle' | 'publishing' | 'published' | 'error'>('idle');
  const [publishMessage, setPublishMessage] = useState<string | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const placedRef = useRef<PlacedBlock[]>(placed);
  const puzzleRef = useRef<DailyPuzzle>(puzzle);
  const physicsRef = useRef<PhysicsState>(physics);
  const replayGhostRef = useRef<GhostBlueprint | null>(null);
  const fragileFlashTimerRef = useRef<number | null>(null);
  const playModeRef = useRef<PlayMode>(playMode);
  const draggingIdRef = useRef<string | null>(null);
  const introOpenRef = useRef<boolean>(showNewtonIntro);
  const replayActiveRef = useRef<boolean>(false);
  const savedRigRef = useRef<PlacedBlock[]>([]);
  const replayTimersRef = useRef<number[]>([]);
  const duelActiveRef = useRef<boolean>(false);
  const duelLeadRef = useRef<boolean>(false);
  const leaderTiltRef = useRef<number | null>(null);
  const duelFoeNameRef = useRef<string | null>(null);
  const duelFoeIsParRef = useRef<boolean>(false);
  const dragLiftRef = useRef<number>(0);
  const dayOffsetRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const winTriggeredRef = useRef<boolean>(false);
  const awaitingOptimizeMoveRef = useRef<boolean>(false);
  const firstBlockTelemetryRef = useRef<boolean>(false);
  const targetTelemetryRef = useRef<boolean>(false);
  const reachHintShownRef = useRef<boolean>(false);
  const pulseTimerRef = useRef<number | null>(null);
  const snapFxTimerRef = useRef<number | null>(null);
  const tumbleTimerRef = useRef<number | null>(null);
  const dropAnimTimerRef = useRef<number | null>(null);
  const newtonTimerRef = useRef<number | null>(null);
  const slipTimersRef = useRef<Record<string, number>>({});
  const placedTimestampsRef = useRef<Record<string, number>>({});
  const lastCreakTimeRef = useRef<number>(0);
  const lastHoldStepRef = useRef<number>(-1);
  const lastWarnSigRef = useRef<string>('');
  const lastBrakeSigRef = useRef<string>('');

  const clearJuice = useCallback(() => {
    setPopups([]);
    setSparks([]);
    setShakeId(0);
    setBonkKey(0);
    seenTumbleIdsRef.current = new Set();
    lastLandingRef.current = { id: '', at: 0 };
  }, []);
  const spawnPopup = useCallback((x: number, y: number, text: string, tone: PopupTone) => {
    const cx = Math.max(60, Math.min(VIEW_W - 60, x));
    setPopups((prev) => capped(prev, [{ id: nextFxId(), x: cx, y, text, tone }], MAX_POPUPS));
  }, []);
  const removePopup = useCallback((id: number) => {
    setPopups((prev) => prev.filter((p) => p.id !== id));
  }, []);
  const removeSpark = useCallback((id: number) => {
    setSparks((prev) => prev.filter((p) => p.id !== id));
  }, []);
  /** Landing callout + dust puff for a block that just touched the beam. Display only. */
  const spawnLanding = useCallback(
    (block: PlacedBlock, magLocked: boolean) => {
      const stamp = Date.now();
      const last = lastLandingRef.current;
      if (last.id === block.blockId && stamp - last.at < 150) return;
      lastLandingRef.current = { id: block.blockId, at: stamp };
      const cur = puzzleRef.current;
      const live = physicsRef.current;
      const rad = (live.angleDeg * Math.PI) / 180;
      const dxPx = (block.x - cur.pivotX) * PX_PER_M;
      const px = VIEW_W / 2 + cur.pivotX * PX_PER_M + dxPx * Math.cos(rad);
      const beamY = PIVOT_SCREEN_Y + dxPx * Math.sin(rad) - BEAM_THICKNESS_PX / 2;
      const topY = beamY - block.tier * 22;
      const mass = MATERIALS[block.material].mass;
      const torque = mass * 9.81 * (block.x - cur.pivotX);
      const gusting = Boolean(cur.wind) && live.windIntensity > 0.15;
      if (block.material === 'rubber' && gusting) {
        spawnPopup(px, topY - 30, 'DAMPED -72% WIND!', 'emerald');
      } else if (magLocked) {
        spawnPopup(px, topY - 30, 'MAG-LOCKED!', 'brass');
      } else {
        spawnPopup(
          px,
          topY - 30,
          `+${mass.toFixed(1)} kg · ${torque >= 0 ? '+' : '-'}${Math.abs(torque).toFixed(1)} N·m`,
          'brass'
        );
      }
      setSparks((prev) => capped(prev, makeDustPuff(px, topY), MAX_SPARKS));
      soundEngine.playClank(block.material);
    },
    [spawnPopup]
  );

  // Mirror latest render values into refs for the rAF loop and pointer handlers
  useLayoutEffect(() => {
    placedRef.current = placed;
    puzzleRef.current = puzzle;
    physicsRef.current = physics;
    replayGhostRef.current = replayGhost;
    playModeRef.current = playMode;
    dayOffsetRef.current = dayOffset;
    draggingIdRef.current = drag?.blockId ?? null;
    introOpenRef.current = showNewtonIntro;
    replayActiveRef.current = replayActive;
    duelActiveRef.current = duelActive;
  });

  const clearReplayTimers = useCallback(() => {
    for (const tid of replayTimersRef.current) {
      window.clearTimeout(tid);
    }
    replayTimersRef.current = [];
  }, []);

  const speakNewton = useCallback((line: string, mood: NewtonMood = 'challenge', durationMs = 5000) => {
    setNewtonLine(line);
    setNewtonMood(mood);
    setNewtonBubbleOpen(true);
    if (newtonTimerRef.current) window.clearTimeout(newtonTimerRef.current);
    newtonTimerRef.current = window.setTimeout(() => setNewtonBubbleOpen(false), durationMs);
  }, []);

  const triggerSnapFx = useCallback(
    (xMeters: number, tier: 0 | 1, isMagLock = false, material?: MaterialType) => {
    setSnapFx({ id: Date.now(), xMeters, tier, isMagLock, material });
    if (snapFxTimerRef.current) window.clearTimeout(snapFxTimerRef.current);
    snapFxTimerRef.current = window.setTimeout(() => setSnapFx(null), 430);
    },
    []
  );

  const triggerDropAnim = useCallback((blockId: string) => {
    setRecentDropId(blockId);
    if (dropAnimTimerRef.current) window.clearTimeout(dropAnimTimerRef.current);
    dropAnimTimerRef.current = window.setTimeout(() => setRecentDropId(null), 230);
  }, []);

  const showTumbleToast = useCallback((msg: string) => {
    setTumbleToast(msg);
    if (tumbleTimerRef.current) window.clearTimeout(tumbleTimerRef.current);
    tumbleTimerRef.current = window.setTimeout(() => setTumbleToast(null), 3000);
  }, []);

  const clearOptimizeWait = useCallback(() => {
    if (awaitingOptimizeMoveRef.current) {
      awaitingOptimizeMoveRef.current = false;
      setAwaitingOptimizeMove(false);
    }
  }, []);

  // Live 1Hz clock for the "next rig unlocks in" countdown while the receipt is open
  useEffect(() => {
    if (!showReceipt || !nextRig) return;
    const first = window.setTimeout(() => setNowMs(Date.now()), 0);
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [showReceipt, nextRig]);

  // Signal Devvit Journeys App Ready once on boot
  useEffect(() => {
    void telemetry.appReady().catch(() => {});
  }, []);

  const loadCommunityRigs = useCallback(async () => {
    setLoadingRigs(true);
    try {
      const res = await fetch('/api/rigs');
      if (!res.ok) return;
      const data = (await res.json()) as ListRigsResponse;
      if (data.type === 'rigs' && Array.isArray(data.rigs)) {
        setCommunityRigs(data.rigs);
      }
    } catch {
      // Non-blocking fallback
    } finally {
      setLoadingRigs(false);
    }
  }, []);

  // Load daily Redis state (respecting this post's locked archive date & promoted rig)
  useEffect(() => {
    let active = true;
    clearReplayTimers();
    // Intentional reset: switching puzzle/mode must clear all per-rig play state in one pass.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReplayActive(false);
    replayActiveRef.current = false;
    setReplayDone(false);
    setReplayStep(0);
    setReplayTotal(0);
    savedRigRef.current = [];
    setDuelActive(false);
    duelActiveRef.current = false;
    duelLeadRef.current = false;
    setDuelTarget(null);
    setDuelVictory(null);
    setLeaderboardOpen(false);
    setHeatmapOn(false);

    setPlaced([]);
    setSelectedBlockId(null);
    setDrag(null);
    setShowReceipt(false);
    setCertifiedTiltDeg(null);
    setElapsedSec(0);
    setPercentile(null);
    setRank(null);
    setFlairAwarded(null);
    setInspectGhost(null);
    setIsFeatherRecord(false);
    droppedCountRef.current = 0;
    setGhostMode('off');
    setShareStatus('idle');
    setShareNote(null);
    setPublishStatus('idle');
    setPublishMessage(null);
    setAwaitingOptimizeMove(false);
    setOptimizeLeaderVisible(false);
    setWarningIds([]);
    setBrakedIds([]);
    setFallingBlocks([]);
    setFragileSnapAt(0);
    setReplayGhost(null);
    setTumbleToast(null);
    clearJuice();
    slipTimersRef.current = {};
    placedTimestampsRef.current = {};
    lastHoldStepRef.current = -1;
    lastWarnSigRef.current = '';
    lastBrakeSigRef.current = '';
    awaitingOptimizeMoveRef.current = false;
    startTimeRef.current = Date.now();
    winTriggeredRef.current = false;
    firstBlockTelemetryRef.current = false;
    targetTelemetryRef.current = false;
    reachHintShownRef.current = false;
    setPhysics(createInitialPhysicsState(puzzle));

    const nextLine = getNewtonChallengeLine(puzzle);
    setNewtonLine(nextLine);
    setNewtonMood('challenge');
    if (!introOpenRef.current) {
      speakNewton(nextLine, 'challenge', 4500);
    }

    void telemetry.startJourney().catch(() => {});

    if (playMode === 'daily') {
      const url =
        dayOffset === 0
          ? '/api/state'
          : `/api/state?date=${encodeURIComponent(puzzle.dateKey)}`;

      fetch(url)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: DailyStateResponse | null) => {
          if (!active || !data || data.type !== 'state') return;
          if (dayOffset === 0) {
            setBaseDateKey((prev) => (prev === data.dateKey ? prev : data.dateKey));
            setFeaturedDailyRig((prev) => {
              const next = data.featuredRig ?? null;
              if ((prev?.id ?? null) === (next?.id ?? null)) return prev;
              return next;
            });
          }
          setCommunity(data.community);
          setStreak(data.streak);
          if (dayOffset === 0) {
            setNextRig(data.nextRigPreview ?? null);
            setPunchCard(data.punchCard ?? []);
          }
          setInsight(data.insight ?? null);
          if (data.globalStats) setGlobalStats(data.globalStats);
          if (data.userSolution) {
            // A previous solve exists, so this is not a first-time player.
            markGhostHintSeen();
            setGhostHint('gone');
            setPercentile(data.userPercentile ?? null);
          }
        })
        .catch(() => {
          // Playable offline fallback
        });
    }

    return () => {
      active = false;
      clearReplayTimers();
    };
  }, [puzzle, playMode, dayOffset, speakNewton, clearReplayTimers, clearJuice]);

  // Subscribe to Devvit Realtime solve pulses
  useEffect(() => {
    let cancelled = false;
    let disconnectFn: (() => Promise<void>) | null = null;

    const connect = async () => {
      try {
        const connection = await connectRealtime({
          channel: 'cantilever_live',
          onMessage: (raw: unknown) => {
            if (cancelled || !raw || typeof raw !== 'object') return;
            const msg = raw as Partial<RealtimeSolvePulse>;
            if (msg.type !== 'solve-pulse' || msg.dateKey !== puzzleRef.current.dateKey) return;

            if (typeof msg.totalSolvers === 'number') {
              const updatedCount = msg.totalSolvers;
              setCommunity((prev) => (prev ? { ...prev, totalSolvers: updatedCount } : prev));
            }
            if (msg.username && typeof msg.tiltDeg === 'number') {
              setLivePulseText(`u/${msg.username} balanced at ${msg.tiltDeg.toFixed(2)}°`);
              if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
              pulseTimerRef.current = window.setTimeout(() => setLivePulseText(null), 4500);
            }
          },
        });
        if (cancelled) {
          await connection.disconnect();
        } else {
          disconnectFn = () => connection.disconnect();
        }
      } catch {
        // Realtime unavailable in local standalone preview
      }
    };

    void connect();

    return () => {
      cancelled = true;
      clearReplayTimers();
      if (pulseTimerRef.current) window.clearTimeout(pulseTimerRef.current);
      if (snapFxTimerRef.current) window.clearTimeout(snapFxTimerRef.current);
      if (tumbleTimerRef.current) window.clearTimeout(tumbleTimerRef.current);
      if (dropAnimTimerRef.current) window.clearTimeout(dropAnimTimerRef.current);
      if (newtonTimerRef.current) window.clearTimeout(newtonTimerRef.current);
      if (fragileFlashTimerRef.current) window.clearTimeout(fragileFlashTimerRef.current);
      if (disconnectFn) void disconnectFn();
    };
  }, [clearReplayTimers]);

  const submitVerifiedSolution = useCallback(
    async (finalBlocks: PlacedBlock[], finalTiltDeg: number, durationSec: number) => {
      const approxScore = Math.max(
        10,
        Math.round(1000 - finalTiltDeg * 500 + (5 - finalBlocks.length) * 85)
      );

      if (playModeRef.current !== 'daily') {
        void telemetry
          .endJourney({
            complete: true,
            game: { win: true, score: approxScore },
          })
          .catch(() => {});
        return;
      }

      setSubmitting(true);
      try {
        const res = await fetch('/api/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dateKey: puzzleRef.current.dateKey,
            blocks: finalBlocks,
            tiltDeg: finalTiltDeg,
            elapsedSec: durationSec,
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as SubmitSolutionResponse;
        if (data.type === 'submit' && data.verified) {
          setPercentile(data.percentile);
          setRank(data.rank);
          setStreak(data.streak);
          setCommunity(data.community);
          setFlairAwarded(data.flairAwarded ?? null);
          setIsFeatherRecord(data.isFeatherweightRecord === true);
          if (data.punchCard && dayOffsetRef.current === 0) setPunchCard(data.punchCard);
          if (data.insight) setInsight(data.insight);
          if (data.globalStats) setGlobalStats(data.globalStats);
          setGhostMode('all');

          void telemetry
            .endJourney({
              complete: true,
              game: { win: true, score: data.solution.score },
            })
            .catch(() => {});
        }
      } catch {
        void telemetry
          .endJourney({
            complete: true,
            game: { win: true, score: approxScore },
          })
          .catch(() => {});
      } finally {
        setSubmitting(false);
      }
    },
    []
  );

  // Sprint F: Play Animated Ghost Replay of #1 Precision Leader
  const startGhostReplay = useCallback((leader: GhostBlueprint) => {
    if (leader.blocks.length === 0) return;
    setInspectGhost(null);

    setReplayGhost(leader);
    replayGhostRef.current = leader;
    clearReplayTimers();
    if (!replayActiveRef.current) {
      savedRigRef.current = [...placedRef.current];
    }

    const ordered = [...leader.blocks].sort((a, b) => a.tier - b.tier || a.x - b.x);
    setReplayActive(true);
    replayActiveRef.current = true;
    setReplayDone(false);
    setReplayStep(0);
    setReplayTotal(ordered.length);
    setShowReceipt(false);
    setGhostMode('off');
    setOptimizeLeaderVisible(false);
    setDuelActive(false);
    duelActiveRef.current = false;
    setDuelTarget(null);
    setAwaitingOptimizeMove(false);
    awaitingOptimizeMoveRef.current = false;
    setSelectedBlockId(null);
    setWarningIds([]);
    setBrakedIds([]);
    setTumbleToast(null);

    placedRef.current = [];
    setPlaced([]);
    setPhysics(createInitialPhysicsState(puzzleRef.current));

    void telemetry
      .interaction({ action: 'watch_ghost_replay', actionDetails: leader.username })
      .catch(() => {});

    const stepDelayMs = 430;
    ordered.forEach((blk, idx) => {
      const tid = window.setTimeout(() => {
        if (!replayActiveRef.current) return;
        const nextList = [...placedRef.current, blk];
        placedRef.current = nextList;
        setPlaced(nextList);
        setReplayStep(idx + 1);

        const onIron =
          blk.tier === 1 &&
          nextList.some(
            (b) =>
              b.tier === 0 &&
              b.material === 'iron' &&
              Math.abs(b.x - blk.x) <= MATERIALS.iron.width * 0.72
          );
        if (blk.material === 'iron' || onIron) {
          soundEngine.playMagneticLock();
        } else {
          soundEngine.playPlace(blk.material);
        }
        triggerSnapFx(blk.x, blk.tier, blk.material === 'iron' || onIron, blk.material);
        triggerDropAnim(blk.blockId);
      }, 320 + idx * stepDelayMs);
      replayTimersRef.current.push(tid);
    });

    const finishTid = window.setTimeout(() => {
      if (!replayActiveRef.current) return;
      setReplayDone(true);
      soundEngine.playHoldPulse(4, leader.tiltDeg <= GOLD_TOLERANCE_DEG);
      speakNewton(
        `${ghostName(leader)} locked ${leader.tiltDeg.toFixed(2)}°. Hit BEAT IT to take the crown.`,
        'challenge',
        5500
      );
    }, 320 + ordered.length * stepDelayMs + 1650);
    replayTimersRef.current.push(finishTid);
  }, [clearReplayTimers, triggerSnapFx, triggerDropAnim, speakNewton]);

  const exitReplay = useCallback(
    (enterDuel: boolean) => {
      clearReplayTimers();
      setReplayActive(false);
      replayActiveRef.current = false;
      setReplayDone(false);

      const restored = savedRigRef.current;
      placedRef.current = restored;
      setPlaced(restored);
      slipTimersRef.current = {};
      const now = Date.now();
      for (const b of restored) {
        placedTimestampsRef.current[b.blockId] = now;
      }

      if (enterDuel) {
        setShowReceipt(false);
        setCertifiedTiltDeg(null);
        setShareStatus('idle');
        setShareNote(null);
        winTriggeredRef.current = false;
        lastHoldStepRef.current = -1;
        awaitingOptimizeMoveRef.current = true;
        setAwaitingOptimizeMove(true);
        setDuelActive(true);
        duelActiveRef.current = true;
        duelLeadRef.current = false;
        // Duel whoever was just replayed (leader keeps the default null target).
        const foe = replayGhostRef.current;
        const foeIsLeader = Boolean(
          foe && community?.precisionLeader && foe.username === community.precisionLeader.username
        );
        setDuelTarget(foe && !foeIsLeader ? foe : null);
        setDuelVictory(null);
        setOptimizeLeaderVisible(Boolean(foe ?? community?.precisionLeader));
        setPhysics((prev) => ({
          ...prev,
          equilibriumSeconds: 0,
          isSolved: false,
        }));
        const brassBlock = restored.find((b) => b.material === 'brass');
        const fallbackBlock = restored[0];
        setSelectedBlockId(brassBlock?.blockId ?? fallbackBlock?.blockId ?? null);
        soundEngine.playNudge(true);
      } else {
        winTriggeredRef.current = true;
        setPhysics((prev) => ({
          ...prev,
          angleDeg: certifiedTiltDeg ?? prev.angleDeg,
          angularVelDeg: 0,
          equilibriumSeconds: HOLD_REQUIRED_SECONDS,
          isSolved: true,
        }));
        setGhostMode('precision');
      }
    },
    [clearReplayTimers, community, certifiedTiltDeg]
  );

  // Fixed-timestep 60Hz deterministic simulation + sliding/tumbling fail physics loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let accumulator = 0;

    const tick = (now: number) => {
      const frameDelta = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      accumulator += frameDelta;

      let steps = 0;
      while (accumulator >= FIXED_DT && steps < 4) {
        accumulator -= FIXED_DT;
        steps += 1;
      }

      // Ballistic tumbling debris: fixed 60Hz steps (vy += g*dt, rotation += omega*dt)
      if (steps > 0) {
        setFallingBlocks((prev) => {
          if (prev.length === 0) return prev;
          let bodies: TumbleBody[] = prev;
          for (let s = 0; s < steps; s++) {
            const advanced: TumbleBody[] = [];
            for (const body of bodies) {
              const nextBody = stepTumbleBody(body, FIXED_DT, PX_PER_M, VIEW_W, VIEW_H);
              if (nextBody) advanced.push(nextBody);
            }
            bodies = advanced;
          }
          return bodies;
        });
      }

      if (steps > 0) {
        const wallNow = Date.now();
        setPhysics((prev: PhysicsState) => {
          let next = prev;
          for (let i = 0; i < steps; i++) {
            next = stepPhysics(puzzleRef.current, placedRef.current, next, FIXED_DT);
            if (next.hitStop) {
              soundEngine.playThud();
            }
            if (next.hitBallastStop) {
              soundEngine.playBallastClink();
            }
          }

          // Animated Ghost Replay runs real 60Hz beam settle without sliding or fake win submission
          if (replayActiveRef.current) {
            const pivot = puzzleRef.current.pivotX;
            return {
              ...next,
              angularVelDeg: next.angularVelDeg * 0.92,
              ballastX: next.ballastX + (pivot - next.ballastX) * 0.08,
              ballastVel: next.ballastVel * 0.75,
              equilibriumSeconds: 0,
              isSolved: false,
            };
          }

          // Wooden beam strain creak when tilting hard under load
          if (
            !next.isSolved &&
            placedRef.current.length > 0 &&
            Math.abs(next.angleDeg) > 10.5 &&
            Math.abs(next.angularVelDeg) > 4.5 &&
            wallNow - lastCreakTimeRef.current > 650
          ) {
            lastCreakTimeRef.current = wallNow;
            soundEngine.playCreak(Math.min(1, (Math.abs(next.angleDeg) - 10) / 11));
          }

          // Live Head-to-Head Duel crossing audio + Newton reaction (velocity-gated)
          if (
            !next.isSolved &&
            duelActiveRef.current &&
            !awaitingOptimizeMoveRef.current &&
            leaderTiltRef.current !== null
          ) {
            const ballastCalm =
              !puzzleRef.current.ballast || Math.abs(next.ballastVel) <= 0.55;
            const beatingNow =
              next.targetReached &&
              ballastCalm &&
              next.equilibriumSeconds >= 0.35 &&
              Math.abs(next.angularVelDeg) <= 1.2 &&
              Math.abs(next.angleDeg) < leaderTiltRef.current;
            if (beatingNow && !duelLeadRef.current) {
              duelLeadRef.current = true;
              soundEngine.playHoldPulse(4, true);
              speakNewton(
                'You just crossed #1! Hold equilibrium for 2.5 seconds to claim the crown.',
                'impressed',
                4200
              );
            } else if (!beatingNow && Math.abs(next.angleDeg) > leaderTiltRef.current + 0.12) {
              duelLeadRef.current = false;
            }
          }

          // Newton quips once if player levels the beam without reaching the overhang target
          if (
            !next.isSolved &&
            !introOpenRef.current &&
            placedRef.current.length > 0 &&
            Math.abs(next.angleDeg) <= BALANCE_TOLERANCE_DEG &&
            Math.abs(next.angularVelDeg) <= 3.0 &&
            !next.targetReached &&
            !reachHintShownRef.current
          ) {
            reachHintShownRef.current = true;
            const hint = puzzleRef.current.noBuildZones?.length
              ? 'Level! Now bridge Hollow Cedar over the hatched gap to tag REACH.'
              : 'Level! Now extend a block across the dashed REACH line to lock in.';
            speakNewton(hint, 'quizzical', 6000);
          }

          // Gravity sliding & tumbling past friction limits
          if (!next.isSolved && placedRef.current.length > 0) {
            const slip = stepBlockSlip(
              puzzleRef.current,
              placedRef.current,
              next.angleDeg,
              FIXED_DT * steps,
              slipTimersRef.current,
              placedTimestampsRef.current,
              wallNow,
              draggingIdRef.current
            );

            const warnSig = slip.warningIds.join(',');
            if (warnSig !== lastWarnSigRef.current) {
              lastWarnSigRef.current = warnSig;
              setWarningIds(slip.warningIds);
            }

            const brakeSig = slip.brakedIds.join(',');
            if (brakeSig !== lastBrakeSigRef.current) {
              lastBrakeSigRef.current = brakeSig;
              setBrakedIds(slip.brakedIds);
            }

            if (slip.changed) {
              placedRef.current = slip.nextPlaced;
              setPlaced(slip.nextPlaced);
            }

            if (slip.slippedOut.length > 0) {
              const curPuzzle = puzzleRef.current;
              const geometry = {
                pivotScreenX: VIEW_W / 2 + curPuzzle.pivotX * PX_PER_M,
                pivotScreenY: PIVOT_SCREEN_Y,
                pxPerM: PX_PER_M,
                beamThicknessPx: BEAM_THICKNESS_PX,
              };

              const spawned: TumbleBody[] = [];
              for (const item of slip.slippedOut) {
                const slideSpeed =
                  1.15 + Math.max(0, Math.abs(next.angleDeg) - MATERIALS[item.block.material].slipThresholdDeg) * 0.28;
                spawned.push(
                  spawnTumbleBody({
                    id: `${item.block.blockId}-${wallNow}-${Math.random()}`,
                    block: item.block,
                    pivotX: curPuzzle.pivotX,
                    angleDeg: next.angleDeg,
                    angularVelDeg: next.angularVelDeg,
                    dir: item.dir,
                    slideSpeedMps: slideSpeed,
                    geometry,
                  })
                );

                soundEngine.playClatter(item.block.material);
                if (playModeRef.current === 'daily') {
                  // Fire-and-forget community "where Redditors failed" telemetry
                  void fetch('/api/telemetry/tip', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      dayKey: curPuzzle.dateKey,
                      side: item.dir > 0 ? 'right' : 'left',
                      material: item.block.material,
                    }),
                  }).catch(() => {});
                }
                setSelectedBlockId((sel) => (sel === item.block.blockId ? null : sel));
              }

              const firstMat = slip.slippedOut[0]?.block.material;
              if (firstMat) {
                showTumbleToast(
                  `${MATERIALS[firstMat].shortLabel} SLID OFF · RETURNED TO DOCK · COUNTERWEIGHT SOONER`
                );
                speakNewton(
                  'Too steep! Gravity collects its tax. Counterweight earlier or brake with DMP.',
                  'quizzical',
                  4800
                );
              }
      droppedCountRef.current += spawned.length;
      setFallingBlocks((existing) => [...existing, ...spawned]);
            }
          } else if (lastWarnSigRef.current || lastBrakeSigRef.current) {
            lastWarnSigRef.current = '';
            lastBrakeSigRef.current = '';
            setWarningIds([]);
            setBrakedIds([]);
          }

          if (awaitingOptimizeMoveRef.current) {
            lastHoldStepRef.current = -1;
            return {
              ...next,
              equilibriumSeconds: 0,
              isSolved: false,
            };
          }

          // Rising harmonic tension ticks during 2.5s equilibrium lock-in
          if (!next.isSolved && next.isBalanced) {
            const stepIdx = Math.floor((next.equilibriumSeconds / HOLD_REQUIRED_SECONDS) * 5);
            if (stepIdx > lastHoldStepRef.current && stepIdx < 5) {
              lastHoldStepRef.current = stepIdx;
              soundEngine.playHoldPulse(stepIdx, Math.abs(next.angleDeg) <= GOLD_TOLERANCE_DEG);
            }
          } else if (next.equilibriumSeconds < 0.08) {
            lastHoldStepRef.current = -1;
          }

          if (next.targetReached && !targetTelemetryRef.current) {
            targetTelemetryRef.current = true;
            void telemetry
              .progress({
                progress: 0.7,
                action: 'target_reached',
                actionDetails: puzzleRef.current.dateKey,
              })
              .catch(() => {});
          }

          if (next.isSolved && !winTriggeredRef.current) {
            winTriggeredRef.current = true;
            const lockedTilt = Number(Math.abs(next.angleDeg).toFixed(2));
            const duration = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
            setCertifiedTiltDeg(lockedTilt);
            setElapsedSec(duration);
            const medal = getMedalInfo(lockedTilt);
            soundEngine.playEquilibriumWin(medal.tier);
            speakNewton(getNewtonWinLine(lockedTilt, medal.tier), 'impressed', 6500);
            setShowReceipt(true);
            setOptimizeLeaderVisible(false);
            const foeTilt = leaderTiltRef.current;
            const foeName = duelFoeNameRef.current;
            if (duelActiveRef.current && foeTilt !== null && foeName && lockedTilt < foeTilt) {
              setDuelVictory({
                username: foeName,
                delta: Number((foeTilt - lockedTilt).toFixed(2)),
                ...(duelFoeIsParRef.current ? { isPar: true } : {}),
              });
            } else {
              setDuelVictory(null);
            }
            setDuelActive(false);
            duelActiveRef.current = false;
            void submitVerifiedSolution(placedRef.current, lockedTilt, duration);
          }
          return next;
        });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [submitVerifiedSolution, showTumbleToast, speakNewton]);

  /** Vernier micro-nudge: moves the selected block by `deltaUnits` on a 0.05 grid. */
  const nudgeSelectedBlock = useCallback(
    (deltaUnits: number) => {
      if (!selectedBlockId || physics.isSolved || studioOpen || showNewtonIntro || replayActive) return;
      const current = placedRef.current.find((b) => b.blockId === selectedBlockId);
      if (!current) return;

      const candidate = resolveBlockPlacement(
        puzzleRef.current,
        placedRef.current,
        current.blockId,
        current.material,
        current.x + deltaUnits,
        NUDGE_FINE
      );
      if (candidate && (candidate.x !== current.x || candidate.tier !== current.tier)) {
        clearOptimizeWait();
        placedTimestampsRef.current[candidate.blockId] = Date.now();
        slipTimersRef.current[candidate.blockId] = 0;
        const nextPlaced = placedRef.current.map((b) =>
          b.blockId === candidate.blockId ? candidate : b
        );
        placedRef.current = nextPlaced;
        setPlaced(nextPlaced);
        soundEngine.playVernierClick(Math.abs(deltaUnits) <= NUDGE_FINE + 1e-9);
      }
    },
    [selectedBlockId, physics.isSolved, studioOpen, showNewtonIntro, replayActive, clearOptimizeWait]
  );

  const removeSelectedBlock = useCallback(() => {
    if (!selectedBlockId || physics.isSolved || studioOpen || showNewtonIntro || replayActive) return;
    clearOptimizeWait();
    delete slipTimersRef.current[selectedBlockId];
    setPlaced((prev) => prev.filter((b) => b.blockId !== selectedBlockId));
    setSelectedBlockId(null);
    soundEngine.playRemove();
  }, [selectedBlockId, physics.isSolved, studioOpen, showNewtonIntro, replayActive, clearOptimizeWait]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!selectedBlockId || physics.isSolved || studioOpen || showNewtonIntro || replayActive) return;
      const target = e.target;
      if (target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const step = e.shiftKey ? NUDGE_FINE : NUDGE_COARSE;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nudgeSelectedBlock(-step);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nudgeSelectedBlock(step);
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        removeSelectedBlock();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedBlockId,
    physics.isSolved,
    studioOpen,
    showNewtonIntro,
    replayActive,
    nudgeSelectedBlock,
    removeSelectedBlock,
  ]);

  const pivotScreenX = VIEW_W / 2 + puzzle.pivotX * PX_PER_M;

  const clientToSvgCoords = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: VIEW_W / 2, y: PIVOT_SCREEN_Y };
    const rect = svg.getBoundingClientRect();
    const scaleX = VIEW_W / rect.width;
    const scaleY = VIEW_H / rect.height;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }, []);

  const svgPointToBeamMeters = useCallback(
    (svgX: number, svgY: number, angleDeg: number): { beamX: number; distFromBeam: number } => {
      const dx = svgX - pivotScreenX;
      const dy = svgY - PIVOT_SCREEN_Y;
      const rad = (-angleDeg * Math.PI) / 180;
      const localPxX = dx * Math.cos(rad) - dy * Math.sin(rad);
      const localPxY = dx * Math.sin(rad) + dy * Math.cos(rad);
      return {
        beamX: puzzle.pivotX + localPxX / PX_PER_M,
        distFromBeam: localPxY,
      };
    },
    [pivotScreenX, puzzle.pivotX]
  );

  const startDrag = useCallback(
    (
      blockId: string,
      material: MaterialType,
      clientX: number,
      clientY: number,
      pointerType: string = 'mouse'
    ) => {
      if (physics.isSolved || showNewtonIntro || replayActive) return;
      soundEngine.playPickup();
      const rawPt = clientToSvgCoords(clientX, clientY);
      // Touch only: hold the block above the thumb so it never covers the landing spot
      const isTouch = pointerType === 'touch';
      const rect = svgRef.current?.getBoundingClientRect();
      const liftSvg = isTouch && rect && rect.height > 0 ? TOUCH_LIFT_PX * (VIEW_H / rect.height) : 0;
      dragLiftRef.current = liftSvg;
      const pt = { x: rawPt.x, y: rawPt.y - liftSvg };
      const { beamX, distFromBeam } = svgPointToBeamMeters(pt.x, pt.y, physics.angleDeg);
      const isOverBeam = distFromBeam > -130 && distFromBeam < 70;
      const origin = placed.find((b) => b.blockId === blockId) ?? null;
      // A tap on a placed block must not shift it: keep the original spot until the pointer moves.
      const preview = origin
        ? origin
        : isOverBeam
          ? resolveBlockPlacement(puzzle, placed, blockId, material, beamX)
          : null;
      setSelectedBlockId(blockId);
      setDrag({
        touch: isTouch,
        blockId,
        material,
        pointerX: pt.x,
        pointerY: pt.y,
        preview,
        origin,
        startX: rawPt.x,
        startY: rawPt.y,
        moved: !origin,
      });
    },
    [
      clientToSvgCoords,
      physics.angleDeg,
      physics.isSolved,
      showNewtonIntro,
      replayActive,
      placed,
      puzzle,
      svgPointToBeamMeters,
    ]
  );

  const isDragging = drag !== null;

  useEffect(() => {
    if (!isDragging) return;

    const handleMove = (e: PointerEvent) => {
      const rawPt = clientToSvgCoords(e.clientX, e.clientY);
      const pt = { x: rawPt.x, y: rawPt.y - dragLiftRef.current };
      const { beamX, distFromBeam } = svgPointToBeamMeters(pt.x, pt.y, physics.angleDeg);
      const isOverBeam = distFromBeam > -140 && distFromBeam < 75;
      setDrag((prev) => {
        if (!prev) return null;
        const travelled = Math.hypot(rawPt.x - prev.startX, rawPt.y - prev.startY);
        const moved = prev.moved || travelled > TAP_SLOP_SVG;
        if (!moved) return { ...prev, pointerX: pt.x, pointerY: pt.y };
        const preview = isOverBeam
          ? resolveBlockPlacement(
              puzzleRef.current,
              placedRef.current,
              prev.blockId,
              prev.material,
              beamX
            )
          : null;
        return { ...prev, pointerX: pt.x, pointerY: pt.y, preview, moved: true };
      });
    };

    const handleUp = () => {
      setDrag((currentDrag) => {
        if (!currentDrag) return null;
        if (!currentDrag.moved && currentDrag.origin) {
          // Pure tap: just select the block so the Vernier bar appears.
          soundEngine.playPickup();
          return null;
        }
        if (currentDrag.preview) {
          const nextBlock = currentDrag.preview;
          clearOptimizeWait();
          const dropNow = Date.now();
          placedTimestampsRef.current[nextBlock.blockId] = dropNow;
          for (const existing of placedRef.current) {
            placedTimestampsRef.current[existing.blockId] = Math.max(
              placedTimestampsRef.current[existing.blockId] ?? 0,
              dropNow - 600
            );
            slipTimersRef.current[existing.blockId] = 0;
          }
          slipTimersRef.current[nextBlock.blockId] = 0;

          const stackedOnIron =
            nextBlock.tier === 1 &&
            placedRef.current.some(
              (b) =>
                b.tier === 0 &&
                b.material === 'iron' &&
                Math.abs(b.x - nextBlock.x) <= MATERIALS.iron.width * 0.72
            );

          setPlaced((prev) => {
            const exists = prev.some((b) => b.blockId === nextBlock.blockId);
            return exists
              ? prev.map((b) => (b.blockId === nextBlock.blockId ? nextBlock : b))
              : [...prev, nextBlock];
          });

          if (stackedOnIron || nextBlock.material === 'iron') {
            soundEngine.playMagneticLock();
          } else {
            soundEngine.playPlace(nextBlock.material);
          }

          triggerSnapFx(
            nextBlock.x,
            nextBlock.tier,
            stackedOnIron || nextBlock.material === 'iron',
            nextBlock.material
          );
          triggerDropAnim(nextBlock.blockId);
          spawnLanding(nextBlock, stackedOnIron || nextBlock.material === 'iron');

          if (!firstBlockTelemetryRef.current) {
            firstBlockTelemetryRef.current = true;
            void telemetry
              .progress({
                progress: 0.35,
                action: 'first_block',
                actionDetails: nextBlock.material,
              })
              .catch(() => {});
          }
        } else {
          clearOptimizeWait();
          delete slipTimersRef.current[currentDrag.blockId];
          setPlaced((prev) => prev.filter((b) => b.blockId !== currentDrag.blockId));
          setSelectedBlockId(null);
          soundEngine.playRemove();
        }
        return null;
      });
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [
    isDragging,
    clientToSvgCoords,
    svgPointToBeamMeters,
    physics.angleDeg,
    triggerSnapFx,
    triggerDropAnim,
    clearOptimizeWait,
    spawnLanding,
  ]);

  const handleReset = () => {
    setInspectGhost(null);
    setIsFeatherRecord(false);
    droppedCountRef.current = 0;
    clearReplayTimers();
    setReplayActive(false);
    replayActiveRef.current = false;
    setReplayDone(false);
    setDuelActive(false);
    duelActiveRef.current = false;
    duelLeadRef.current = false;
    setDuelTarget(null);
    setDuelVictory(null);

    setPlaced([]);
    setSelectedBlockId(null);
    setShowReceipt(false);
    setCertifiedTiltDeg(null);
    setGhostMode('off');
    setShareStatus('idle');
    setShareNote(null);
    setPublishStatus('idle');
    setPublishMessage(null);
    setAwaitingOptimizeMove(false);
    setOptimizeLeaderVisible(false);
    setWarningIds([]);
    setBrakedIds([]);
    setFallingBlocks([]);
    setFragileSnapAt(0);
    setReplayGhost(null);
    setTumbleToast(null);
    clearJuice();
    slipTimersRef.current = {};
    placedTimestampsRef.current = {};
    lastHoldStepRef.current = -1;
    reachHintShownRef.current = false;
    awaitingOptimizeMoveRef.current = false;
    winTriggeredRef.current = false;
    firstBlockTelemetryRef.current = false;
    targetTelemetryRef.current = false;
    startTimeRef.current = Date.now();
    setPhysics(createInitialPhysicsState(puzzle));
  };

  const beginDuel = (target: GhostBlueprint | null) => {
    setInspectGhost(null);
    setShowReceipt(false);
    setCertifiedTiltDeg(null);
    setShareStatus('idle');
    setShareNote(null);
    setDuelVictory(null);
    setDuelTarget(target);
    setLeaderboardOpen(false);
    winTriggeredRef.current = false;
    lastHoldStepRef.current = -1;
    awaitingOptimizeMoveRef.current = true;
    setAwaitingOptimizeMove(true);
    const hasDailyLeader = playMode === 'daily' && Boolean(target ?? leader);
    setDuelActive(hasDailyLeader);
    duelActiveRef.current = hasDailyLeader;
    duelLeadRef.current = false;
    setOptimizeLeaderVisible(hasDailyLeader);
    setPhysics((prev) => ({
      ...prev,
      equilibriumSeconds: 0,
      isSolved: false,
    }));

    const brassBlock = placed.find((b) => b.material === 'brass');
    const fallbackBlock = placed[0];
    setSelectedBlockId(brassBlock?.blockId ?? fallbackBlock?.blockId ?? null);

    void telemetry
      .interaction({
        action: target ? 'duel_architect' : 'optimize_retry',
        actionDetails: target ? target.username : puzzle.dateKey,
      })
      .catch(() => {});
  };

  const handleOptimize = () => beginDuel(null);

  const handleJoinSubreddit = async () => {
    if (joinStatus === 'joining' || joinStatus === 'joined') return;
    setJoinStatus('joining');
    try {
      const res = await fetch('/api/subscribe', { method: 'POST' });
      const data = res.ok ? ((await res.json()) as SubscribeResponse) : null;
      if (data?.subscribed) {
        setJoinStatus('joined');
        soundEngine.playNudge(true);
        void telemetry.interaction({ action: 'subscribe_subreddit' }).catch(() => {});
      } else {
        setJoinStatus('error');
      }
    } catch {
      setJoinStatus('error');
    }
  };

  const handleShareComment = async () => {
    if (shareStatus === 'posting' || shareStatus === 'shared') return;
    setShareStatus('posting');
    setShareNote(null);
    void telemetry
      .interaction({ action: 'share_comment', actionDetails: puzzle.dateKey })
      .catch(() => {});

    const finalTilt = certifiedTiltDeg ?? Math.abs(physics.angleDeg);
    const currentMedal = getMedalInfo(finalTilt).shortLabel;

    try {
      const res = await fetch('/api/share-comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateKey: puzzle.dateKey,
          dayNumber: puzzle.dayNumber,
          title: puzzle.title,
          tiltDeg: finalTilt,
          blockCount: placed.length,
          totalBlocks: puzzle.inventory.length,
          overhang: getMaxOverhang(puzzle, placed),
          percentile: percentile ?? 15,
          streak: Math.max(1, streak.current),
          medal: currentMedal,
          usedMaterials: placed.map((b) => b.material),
          kitMaterials: puzzle.inventory.map((item) => item.material),
          ...(duelVictory ? { duelVictory } : {}),
          hazards: getPuzzleHazards(puzzle),
          droppedBlocks: droppedCountRef.current,
          isFeatherweightRecord: isFeatherRecord,
        }),
      });
      const data = (await res.json()) as ShareCommentResponse;
      if (res.ok && data.ok) {
        setShareStatus('shared');
        setShareNote('Blueprint posted to comments');
      } else {
        setShareStatus('error');
        setShareNote(data.message ?? 'Could not post comment');
      }
    } catch {
      setShareStatus('error');
      setShareNote('Network error posting comment');
    }
  };

  const handlePublishCustomRig = async () => {
    if (publishStatus === 'publishing' || publishStatus === 'published') return;
    setPublishStatus('publishing');
    setPublishMessage(null);

    const signedTargetX =
      draftRig.targetSide === 'right' ? draftRig.targetDist : -draftRig.targetDist;
    const finalTilt = certifiedTiltDeg ?? Math.abs(physics.angleDeg);

    try {
      const res = await fetch('/api/rigs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: draftRig.title.trim() || 'Custom Cantilever',
          pivotX: draftRig.pivotX,
          targetSide: draftRig.targetSide,
          targetX: signedTargetX,
          fixedLoadX: draftRig.fixedLoadX,
          fixedLoadMass: draftRig.fixedLoadMass,
          verifiedBlocks: placed,
          verifiedTiltDeg: finalTilt,
        }),
      });
      const data = (await res.json()) as CreateRigResponse;
      if (res.ok && data.ok && data.rig) {
        setPublishStatus('published');
        setPublishMessage(`Published "${data.rig.title}" to Community Rigs`);
        void telemetry
          .interaction({ action: 'creator_rig_published', actionDetails: data.rig.id })
          .catch(() => {});
        void loadCommunityRigs();
      } else {
        setPublishStatus('error');
        setPublishMessage(data.message ?? 'Solver verification failed');
      }
    } catch {
      setPublishStatus('error');
      setPublishMessage('Network error publishing rig');
    }
  };

  const handleVoteRig = async (rigId: string) => {
    if (votingRigId === rigId) return;
    setVotingRigId(rigId);
    try {
      const res = await fetch(`/api/rigs/${encodeURIComponent(rigId)}/vote`, {
        method: 'POST',
      });
      if (!res.ok) return;
      const data = (await res.json()) as VoteRigResponse;
      if (data.type === 'rig-vote' && data.ok) {
        setCommunityRigs((prev) =>
          prev
            .map((r) =>
              r.id === rigId ? { ...r, votes: data.votes, hasVoted: data.hasVoted } : r
            )
            .sort((a, b) => b.votes - a.votes || b.createdAt.localeCompare(a.createdAt))
        );
        soundEngine.playNudge(true);
        void telemetry
          .interaction({ action: 'vote_community_rig', actionDetails: rigId })
          .catch(() => {});
      }
    } catch {
      // Non-blocking fallback
    } finally {
      setVotingRigId(null);
    }
  };

  const openStudio = (tab: StudioTab = 'browse') => {
    setStudioTab(tab);
    setStudioOpen(true);
    void loadCommunityRigs();
    void telemetry.interaction({ action: 'open_studio', actionDetails: tab }).catch(() => {});
  };

  const toggleSound = () => {
    const next = !soundOn;
    soundEngine.enabled = next;
    setSoundOn(next);
  };

  const placedIds = useMemo(() => new Set(placed.map((b) => b.blockId)), [placed]);
  const warningSet = useMemo(() => new Set(warningIds), [warningIds]);
  const brakedSet = useMemo(() => new Set(brakedIds), [brakedIds]);
  const selectedBlock = useMemo(
    () => placed.find((b) => b.blockId === selectedBlockId) ?? null,
    [placed, selectedBlockId]
  );

  const holdProgress = Math.min(1, physics.equilibriumSeconds / HOLD_REQUIRED_SECONDS);
  const absTilt = Math.abs(physics.angleDeg);
  const receiptTilt = certifiedTiltDeg ?? absTilt;
  const medalInfo = getMedalInfo(receiptTilt);
  const isDeadLevel = absTilt <= GOLD_TOLERANCE_DEG && physics.targetReached;
  const levelMissingTarget =
    !physics.isSolved &&
    !replayActive &&
    placed.length > 0 &&
    absTilt <= BALANCE_TOLERANCE_DEG &&
    !physics.targetReached;

  // Master Architect Par Ghosts: permanent benchmarks computed from the rig geometry itself
  const parGhosts = useMemo<GhostBlueprint[]>(
    () => (playMode === 'daily' || playMode === 'practice' ? buildParGhosts(puzzle) : []),
    [puzzle, playMode]
  );
  const newtonPar = parGhosts.find((g) => g.parTier === 'gold') ?? null;
  // #1 leader: best real/seeded Reddit solve, falling back to the NEWTON par ghost on a cold start
  const leader = community?.precisionLeader ?? (playMode === 'daily' ? newtonPar : null);
  // Featherweight crown: older payloads/solves lack mass fields, so derive everything defensively
  const featherRows = useMemo<GhostBlueprint[]>(() => {
    if (community?.featherweightLeaders && community.featherweightLeaders.length > 0) {
      return community.featherweightLeaders;
    }
    return [...(community?.sampleGhosts ?? [])].sort(compareFeatherweight);
  }, [community]);
  const featherLeader = community?.featherweightBest ?? featherRows[0] ?? null;
  const boardRows = leaderboardTab === 'feather' ? featherRows : (community?.sampleGhosts ?? []);
  const boardTabs: Array<{ id: 'precision' | 'feather'; label: string }> = [
    { id: 'precision', label: 'PRECISION' },
    { id: 'feather', label: '\u2696\uFE0F FEATHERWEIGHT' },
  ];
  const receiptMassKg = computeTotalMassKg(placed);
  const newtonVerdict = getNewtonVerdict({
    tiltDeg: receiptTilt,
    totalMassKg: receiptMassKg,
    blockCount: placed.length,
    hazards: getPuzzleHazards(puzzle),
    isFeatherweight: isFeatherRecord,
    droppedBlocks: droppedCountRef.current,
  });
  /** Tap a leaderboard row (or Par Ghost) to project its exact blocks onto the live beam; tap again to clear. */
  const toggleInspectGhost = (ghost: GhostBlueprint) => {
    if (inspectGhost && inspectGhost.username === ghost.username) {
      setInspectGhost(null);
      return;
    }
    if (ghost.blocks.length === 0) return;
    setInspectGhost(ghost);
    setShowReceipt(false);
    void telemetry
      .interaction({ action: 'inspect_ghost', actionDetails: ghost.username })
      .catch(() => {});
  };
  const startLeaderReplay = () => {
    if (leader) startGhostReplay(leader);
  };
  // Duel opponent: any chosen architect, otherwise the #1 precision leader
  const duelFoe = duelTarget ?? leader;
  const duelFoeIsLeader = Boolean(duelFoe && leader && duelFoe.username === leader.username);
  const duelFoeTilt = duelFoe?.tiltDeg ?? null;
  const duelFoeName = duelFoe?.username ?? null;
  const duelFoeIsPar = Boolean(duelFoe?.isPar);
  useEffect(() => {
    leaderTiltRef.current = duelFoeTilt;
    duelFoeNameRef.current = duelFoeName;
    duelFoeIsParRef.current = duelFoeIsPar;
  }, [duelFoeTilt, duelFoeName, duelFoeIsPar]);
  const showDuelBar =
    duelActive && playMode === 'daily' && Boolean(duelFoe) && !physics.isSolved && !replayActive;
  const beatingLeaderNow = Boolean(
    showDuelBar &&
      duelFoe &&
      physics.targetReached &&
      physics.equilibriumSeconds >= 0.35 &&
      Math.abs(physics.angularVelDeg) <= 1.2 &&
      (!puzzle.ballast || Math.abs(physics.ballastVel) <= 0.55) &&
      absTilt < duelFoe.tiltDeg &&
      !awaitingOptimizeMove
  );
  const duelProgressPct = duelFoe
    ? Math.max(
        5,
        Math.min(
          100,
          Math.round(
            (1 - Math.max(0, absTilt - duelFoe.tiltDeg) / Math.max(0.4, 2.0 - duelFoe.tiltDeg)) *
              100
          )
        )
      )
    : 0;

  // Static-friction tension: blocks at 80%+ of their slip tilt (display only; physics untouched)
  const strainSet = new Set<string>();
  if (!physics.isSolved && !replayActive && !drag) {
    for (const b of placed) {
      const slipDeg = MATERIALS[b.material].slipThresholdDeg;
      if (slipDeg > 90 || absTilt < slipDeg * 0.8) continue;
      const chockedByIron =
        b.tier === 1 &&
        placed.some(
          (o) =>
            o.tier === 0 &&
            o.material === 'iron' &&
            Math.abs(o.x - b.x) <= MATERIALS.iron.width * 0.72
        );
      if (!chockedByIron) strainSet.add(b.blockId);
    }
  }

  const subredditLabel =
    (context as { subredditName?: string }).subredditName ?? 'CantileverGame';
  const punchSlots: PunchCardSlot[] =
    punchCard.length === 0 || !physics.isSolved
      ? punchCard
      : punchCard.map((slot, i) =>
          i === punchCard.length - 1 && slot.tier === 'none'
            ? { ...slot, tier: getPunchTier(receiptTilt) }
            : slot
        );

  const tiltStatusColor = isDeadLevel
    ? 'var(--accent-gold)'
    : physics.isBalanced || physics.isSolved
      ? 'var(--accent-emerald)'
      : absTilt <= 4.5
        ? 'var(--accent-brass)'
        : 'var(--accent-terracotta)';

  const activeGhosts = useMemo<GhostBlueprint[]>(() => {
    if (playMode !== 'daily' || !community || replayActive) return [];
    if (!physics.isSolved) {
      const foe = duelTarget ?? community.precisionLeader;
      return optimizeLeaderVisible && foe ? [foe] : [];
    }
    if (ghostMode === 'off') return [];
    if (ghostMode === 'precision') {
      return community.precisionLeader ? [community.precisionLeader] : [];
    }
    if (ghostMode === 'overhang') {
      return community.wildestOverhang ? [community.wildestOverhang] : [];
    }
    return community.sampleGhosts;
  }, [
    community,
    ghostMode,
    physics.isSolved,
    playMode,
    optimizeLeaderVisible,
    replayActive,
    duelTarget,
  ]);

  const beamLeftPx = -puzzle.beamHalfLength * PX_PER_M;
  const beamWidthPx = puzzle.beamHalfLength * 2 * PX_PER_M;
  const targetLocalPx = (puzzle.targetX - puzzle.pivotX) * PX_PER_M;
  const ringRadius = 38;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const overhangValue = getMaxOverhang(puzzle, placed);

  // Dynamic beam flex: a quadratic Bezier droop y = a * (x - pivot)^2 that deepens with total
  // load and with the live angular acceleration (net torque). Capped so blocks ride cleanly.
  const pivotLocalPx = puzzle.pivotX * PX_PER_M;
  const beamHalfPx = puzzle.beamHalfLength * PX_PER_M;
  let totalLoadKg = puzzle.beamMass + (puzzle.ballast?.mass ?? 0);
  for (const load of puzzle.fixedLoads) totalLoadKg += load.mass;
  for (const b of placed) totalLoadKg += MATERIALS[b.material].mass;
  const flexPx = Math.min(
    FLEX_MAX_PX,
    Math.min(3.6, totalLoadKg * 0.2) + Math.min(2.2, Math.abs(physics.netTorque) * 0.012)
  );
  const flexA = flexPx / (beamHalfPx * beamHalfPx);
  const sagAt = (xPx: number): number => flexA * (xPx - pivotLocalPx) * (xPx - pivotLocalPx);
  const slopeDegAt = (xPx: number): number =>
    (Math.atan(2 * flexA * (xPx - pivotLocalPx)) * 180) / Math.PI;
  /** Transform that seats an element resting on the beam top at local x onto the flexed surface. */
  const rideAt = (xPx: number): string => {
    const sag = sagAt(xPx);
    return `rotate(${slopeDegAt(xPx).toFixed(3)} ${xPx.toFixed(2)} ${(-BEAM_THICKNESS_PX / 2 + sag).toFixed(2)}) translate(0 ${sag.toFixed(2)})`;
  };

  // Fragile Span: derived overload state drives the stress cracks; the snap itself is timed below
  const fragileZone = puzzle.fragileZone ?? null;
  const fragileOverloadIds = fragileZone && !replayActive ? getFragileOverload(puzzle, placed) : [];
  const fragileMassNow = fragileZone ? getFragileMass(puzzle, placed) : 0;
  const fragileOverloadSig = fragileOverloadIds.join(',');
  const fragileFlash = fragileSnapAt > 0;
  const kitBadge = getKitBadge(puzzle);

  // Overloading a Fragile Span: stress creak now, then the timber snaps and the heaviest
  // overloading block(s) tumble off the beam with inherited beam velocity.
  useEffect(() => {
    if (!fragileOverloadSig || physics.isSolved) return;
    soundEngine.playTimberCrack(false);
    const timer = window.setTimeout(() => {
      const cur = puzzleRef.current;
      const { nextPlaced, dropped } = resolveFragileSpan(cur, placedRef.current);
      if (dropped.length === 0) return;
      const live = physicsRef.current;
      const geometry = {
        pivotScreenX: VIEW_W / 2 + cur.pivotX * PX_PER_M,
        pivotScreenY: PIVOT_SCREEN_Y,
        pxPerM: PX_PER_M,
        beamThicknessPx: BEAM_THICKNESS_PX,
      };
      const stamp = Date.now();
      const spawned = dropped.map((block) =>
        spawnTumbleBody({
          id: `${block.blockId}-frag-${stamp}-${Math.random()}`,
          block,
          pivotX: cur.pivotX,
          angleDeg: live.angleDeg,
          angularVelDeg: live.angularVelDeg,
          dir: block.x >= cur.pivotX ? 1 : -1,
          slideSpeedMps: 0.25,
          geometry,
        })
      );
      for (const block of dropped) delete slipTimersRef.current[block.blockId];
      placedRef.current = nextPlaced;
      setPlaced(nextPlaced);
      droppedCountRef.current += spawned.length;
      setFallingBlocks((existing) => [...existing, ...spawned]);
      const droppedIds = new Set(dropped.map((b) => b.blockId));
      setSelectedBlockId((sel) => (sel && droppedIds.has(sel) ? null : sel));
      soundEngine.playTimberCrack(true);
      for (const block of dropped.slice(0, 2)) soundEngine.playClatter(block.material);
      setFragileSnapAt(stamp);
      if (fragileFlashTimerRef.current) window.clearTimeout(fragileFlashTimerRef.current);
      fragileFlashTimerRef.current = window.setTimeout(() => setFragileSnapAt(0), 1600);
      showTumbleToast(
        `FRAGILE SPAN SNAPPED · MAX ${cur.fragileZone?.maxMass ?? 2.5}kg · ${dropped
          .map((b) => MATERIALS[b.material].shortLabel)
          .join('+')} DROPPED`
      );
      speakNewton('Timber has a limit. Move the heavy mass inboard of the cracked span.', 'quizzical', 4800);
    }, 520);
    return () => window.clearTimeout(timer);
  }, [fragileOverloadSig, physics.isSolved, showTumbleToast, speakNewton]);

  useBoardShake(svgRef, shakeId);

  // Tumble / snap juice: fires once per newly spawned ballistic body. Visual and audio only.
  useEffect(() => {
    const seen = seenTumbleIdsRef.current;
    const fresh = fallingBlocks.filter((b) => !seen.has(b.id));
    seenTumbleIdsRef.current = new Set(fallingBlocks.map((b) => b.id));
    const first = fresh[0];
    if (!first) return;
    const snapped = fresh.some((b) => b.id.includes('-frag-'));
    const at = snapped ? (fresh.find((b) => b.id.includes('-frag-')) ?? first) : first;
    spawnPopup(at.x, at.y - 26, snapped ? 'TIMBER SNAPPED!' : 'TAX COLLECTED!', 'red');
    setShakeId(nextFxId());
    setBonkKey(nextFxId());
  }, [fallingBlocks, spawnPopup]);

  // Certification confetti from the fulcrum (24 sparks, 36 for GOLD). Auto-cleaned by each spark.
  useEffect(() => {
    if (certifiedTiltDeg === null) return;
    const cx = VIEW_W / 2 + puzzleRef.current.pivotX * PX_PER_M;
    setSparks((prev) =>
      capped(prev, makeConfetti(cx, PIVOT_SCREEN_Y, certifiedTiltDeg <= GOLD_TOLERANCE_DEG), MAX_SPARKS)
    );
  }, [certifiedTiltDeg]);

  const bubbleOffsetPx = Math.max(-72, Math.min(72, -physics.angleDeg * 7.2));
  const bubbleColor = isDeadLevel
    ? 'var(--accent-gold)'
    : absTilt <= BALANCE_TOLERANCE_DEG
      ? 'var(--accent-emerald)'
      : 'var(--accent-brass)';

  const ironHasStack = useMemo(() => {
    const iron = placed.find((b) => b.material === 'iron' && b.tier === 0);
    if (!iron) return false;
    return placed.some((b) => b.tier === 1 && Math.abs(b.x - iron.x) <= MATERIALS.iron.width * 0.72);
  }, [placed]);

  const damperActive =
    Math.abs(physics.angularVelDeg) > 1.6 ||
    (Boolean(puzzle.wind) && physics.windIntensity > 0.25) ||
    (Boolean(puzzle.ballast) && Math.abs(physics.ballastVel) > 0.25) ||
    brakedIds.length > 0;

  return (
    <div
      className={`drafting-grid relative flex h-screen w-screen flex-col justify-between overflow-hidden ${
        darkMode ? 'dark-drafting' : ''
      }`}
      data-theme={theme}
    >
      {/* Opening Full-Screen Typographic Sir Isaac Newton Challenge */}
      {showNewtonIntro && (
        <NewtonIntroModal
          puzzle={puzzle}
          onAccept={() => {
            setShowNewtonIntro(false);
            startTimeRef.current = Date.now();
          }}
        />
      )}

      {/* Top Architectural Header */}
      <header className="flex items-center justify-between border-b border-current/15 px-3 py-2 backdrop-blur-xs sm:px-4">
        <div className="flex items-center gap-2">
          <span className="tabular-mono text-sm font-bold tracking-[0.2em]">CANTILEVER</span>
          <span className="tabular-mono hidden text-xs opacity-65 sm:inline">
            {playMode === 'daily'
              ? `#${String(puzzle.dayNumber).padStart(2, '0')} · ${puzzle.title}`
              : playMode === 'community' && activeCommunityRig
                ? `COMMUNITY · ${activeCommunityRig.title} by u/${activeCommunityRig.author}`
                : `SOLVER CHECK · ${puzzle.title}`}
          </span>
          {playMode === 'practice' && (
            <span
              className="tabular-mono hidden rounded border px-1.5 py-0.5 text-[9.5px] font-bold sm:inline-block"
              style={{ borderColor: 'var(--accent-brass)', color: 'var(--accent-brass)' }}
            >
              LAB · {puzzle.title.toUpperCase()} · UNRANKED
            </span>
          )}
          {playMode === 'daily' && puzzle.modifierLabel && (
            <span
              className="tabular-mono hidden rounded border px-1.5 py-0.5 text-[9.5px] font-bold lg:inline-block"
              style={{
                borderColor:
                  dayOffset === 0 && featuredDailyRig
                    ? 'var(--accent-gold)'
                    : 'var(--accent-terracotta)',
                color:
                  dayOffset === 0 && featuredDailyRig
                    ? 'var(--accent-gold)'
                    : 'var(--accent-terracotta)',
              }}
            >
              {puzzle.modifierLabel}
            </span>
          )}
          {playMode === 'daily' && community && (
            <span className="tabular-mono hidden items-center gap-1 rounded border border-current/20 px-1.5 py-0.5 text-[10px] opacity-75 md:inline-flex">
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: 'var(--accent-emerald)' }}
              />
              {community.totalSolvers} SOLVED
            </span>
          )}
        </div>

        {/* Live Precision Telemetry & Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div
            className="tabular-mono flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold"
            style={{ borderColor: tiltStatusColor, color: tiltStatusColor }}
          >
            <span>{physics.angleDeg >= 0 ? '+' : ''}</span>
            <span>{physics.angleDeg.toFixed(2)}°</span>
          </div>

          {playMode !== 'daily' && (
            <button
              type="button"
              onClick={() => {
                setActiveCommunityRig(null);
                setPlayMode('daily');
              }}
              className="tabular-mono cursor-pointer rounded border border-current/25 px-2 py-1 text-xs font-semibold transition hover:bg-current/10"
            >
              DAILY
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setLabOpen(true);
              void telemetry.interaction({ action: 'open_lab_rigs' }).catch(() => {});
            }}
            title="LAB / RIGS: practice every mechanic without touching today's leaderboard"
            className="tabular-mono cursor-pointer rounded border px-2 py-1 text-xs font-semibold transition hover:opacity-90"
            style={{ borderColor: 'var(--accent-brass)', color: 'var(--accent-brass)' }}
          >
            LAB<span className="hidden sm:inline"> / RIGS</span>
          </button>

          <button
            type="button"
            onClick={() => openStudio('browse')}
            className="tabular-mono cursor-pointer rounded border px-2 py-1 text-xs font-semibold transition hover:opacity-90"
            style={{ borderColor: 'var(--accent-brass)', color: 'var(--accent-brass)' }}
          >
            STUDIO
          </button>

          {physics.isSolved && !replayActive && (
            <button
              type="button"
              onClick={() => setShowReceipt(true)}
              className="tabular-mono cursor-pointer rounded px-2 py-1 text-xs font-bold text-white transition hover:opacity-90"
              style={{ backgroundColor: medalInfo.accentVar }}
            >
              {playMode === 'creator-test' ? 'PUBLISH' : 'RECEIPT'}
            </button>
          )}

          <button
            type="button"
            onClick={handleReset}
            className="tabular-mono cursor-pointer rounded border border-current/25 px-2 py-1 text-xs font-medium transition hover:bg-current/10"
          >
            RESET
          </button>

          <button
            type="button"
            onClick={toggleSound}
            title="Toggle sound"
            className="tabular-mono hidden cursor-pointer rounded border border-current/25 px-2 py-1 text-xs transition hover:bg-current/10 sm:inline-block"
          >
            {soundOn ? 'SFX' : 'MUTE'}
          </button>

          <button
            type="button"
            onClick={() => setTheme(nextTheme)}
            title={`Drafting theme: ${THEME_LABEL[theme]}. Click to cycle SLATE / PAPER / BLUEPRINT`}
            className="tabular-mono cursor-pointer rounded border border-current/25 px-2 py-1 text-xs transition hover:bg-current/10"
          >
            {THEME_LABEL[theme]}
          </button>
        </div>
      </header>

      {/* Main Drafting Viewport */}
      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-2">
        {/* Reactive Top-Right Chalk Newton Corner Badge & Quip */}
        {!showNewtonIntro && !studioOpen && (
          <NewtonCornerQuip
            line={newtonLine}
            mood={newtonMood}
            visible={newtonBubbleOpen}
            onToggle={() => setNewtonBubbleOpen((v) => !v)}
            angleDeg={physics.angleDeg}
            squint={holdProgress > 0 && physics.isBalanced && !physics.isSolved}
            gold={certifiedTiltDeg !== null && certifiedTiltDeg <= GOLD_TOLERANCE_DEG}
            bonkKey={bonkKey}
          />
        )}

        {/* Live Crosswind / Ballast HUD Pills */}
        {!physics.isSolved && !replayActive && (puzzle.wind || puzzle.ballast) && (
          <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex flex-col gap-1.5">
            {puzzle.wind && (
              <div
                className="tabular-mono flex items-center gap-1.5 rounded border px-2 py-1 text-[9.5px] font-bold shadow-xs transition sm:px-2.5 sm:text-[10px]"
                style={{
                  backgroundColor: 'var(--paper-surface)',
                  borderColor: physics.windDamped
                    ? 'var(--accent-emerald)'
                    : physics.windIntensity > 0.2
                      ? 'var(--accent-terracotta)'
                      : 'currentColor',
                  color: physics.windDamped
                    ? 'var(--accent-emerald)'
                    : physics.windIntensity > 0.2
                      ? 'var(--accent-terracotta)'
                      : 'var(--ink-primary)',
                  opacity: physics.windDamped || physics.windIntensity > 0.2 ? 1 : 0.72,
                }}
              >
                <span>{puzzle.wind.direction > 0 ? 'GUST ↻' : 'GUST ↺'}</span>
                <span>
                  {physics.windDamped
                    ? 'DAMPED -72%'
                    : physics.windIntensity > 0.15
                      ? `${Math.abs(physics.currentWindTorque).toFixed(1)} N·m`
                      : 'CALM'}
                </span>
              </div>
            )}

            {puzzle.ballast && (
              <div
                className="tabular-mono flex items-center gap-1.5 rounded border px-2 py-1 text-[9.5px] font-bold shadow-xs transition sm:px-2.5 sm:text-[10px]"
                style={{
                  backgroundColor: 'var(--paper-surface)',
                  borderColor:
                    Math.abs(physics.ballastVel) <= 0.4 &&
                    Math.abs(physics.ballastX - puzzle.pivotX) <= 0.35
                      ? 'var(--accent-emerald)'
                      : 'var(--accent-brass)',
                  color:
                    Math.abs(physics.ballastVel) <= 0.4 &&
                    Math.abs(physics.ballastX - puzzle.pivotX) <= 0.35
                      ? 'var(--accent-emerald)'
                      : 'var(--accent-brass)',
                }}
              >
                <span>● BALLAST {puzzle.ballast.mass.toFixed(1)}kg</span>
                <span>
                  {Math.abs(physics.ballastVel) <= 0.35 &&
                  Math.abs(physics.ballastX - puzzle.pivotX) <= 0.25
                    ? 'SETTLED'
                    : physics.windDamped
                      ? 'DAMPED'
                      : `${physics.ballastX - puzzle.pivotX >= 0 ? '+' : ''}${(
                          physics.ballastX - puzzle.pivotX
                        ).toFixed(1)}m`}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Sprint F: Animated #1 Ghost Replay Control Bar */}
        {replayActive && replayGhost && (
          <div
            className="tabular-mono absolute top-14 left-1/2 z-20 flex w-[92%] max-w-md -translate-x-1/2 flex-wrap items-center justify-between gap-2 rounded-lg border-2 px-3 py-1.5 text-[10px] font-bold shadow-lg sm:top-2.5 sm:w-auto"
            style={{
              backgroundColor: 'var(--paper-surface)',
              borderColor: 'var(--accent-emerald)',
            }}
          >
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-2 w-2 animate-pulse rounded-full"
                style={{ backgroundColor: 'var(--accent-emerald)' }}
              />
              <span style={{ color: 'var(--accent-emerald)' }}>
                {replayDone
                  ? `${replayGhost.isPar ? replayGhost.parLabel : '#1'} ${ghostName(replayGhost)} · ${replayGhost.tiltDeg.toFixed(2)}°`
                  : `REPLAYING ${ghostName(replayGhost)} · ${replayStep}/${replayTotal}`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => startGhostReplay(replayGhost)}
                className="cursor-pointer rounded border border-current/25 px-2 py-0.5 transition hover:bg-current/10"
              >
                ↻ AGAIN
              </button>
              <button
                type="button"
                onClick={() => exitReplay(true)}
                className="cursor-pointer rounded px-2 py-0.5 text-[#11151B] transition hover:brightness-110"
                style={{ backgroundColor: 'var(--accent-gold)' }}
              >
                {replayGhost.isPar ? 'DUEL ⚔' : 'BEAT #1 ↑'}
              </button>
              <button
                type="button"
                onClick={() => exitReplay(false)}
                className="cursor-pointer rounded border border-current/25 px-2 py-0.5 opacity-80 transition hover:bg-current/10"
              >
                EXIT
              </button>
            </div>
          </div>
        )}

        {/* Sprint F: Live Head-to-Head Duel Meter (Optimize Mode) */}
        {showDuelBar && duelFoe && !tumbleToast && !levelMissingTarget && (
          <div
            className="tabular-mono absolute top-14 left-1/2 z-10 w-[92%] max-w-md -translate-x-1/2 rounded-lg border-2 px-3 py-1.5 text-[10px] shadow-md transition sm:top-2.5"
            style={{
              backgroundColor: 'var(--paper-surface)',
              borderColor: beatingLeaderNow ? 'var(--accent-gold)' : 'var(--accent-brass)',
              boxShadow: beatingLeaderNow ? '0 0 18px rgba(245, 196, 81, 0.35)' : undefined,
            }}
          >
            <div className="flex items-center justify-between gap-2 font-bold">
              <span style={{ color: 'var(--accent-emerald)' }}>
                {duelFoe.isPar ? 'PAR ' : duelFoeIsLeader && !duelTarget ? '#1 ' : 'DUEL '}
                {ghostName(duelFoe)} ·{' '}
                {duelFoe.tiltDeg.toFixed(2)}°
              </span>
              <span
                className={beatingLeaderNow ? 'target-pulse' : undefined}
                style={{
                  color: beatingLeaderNow ? 'var(--accent-gold)' : 'var(--ink-primary)',
                }}
              >
                {beatingLeaderNow
                  ? `⚡ BEATING ${duelFoeIsLeader && !duelTarget ? '#1' : ghostName(duelFoe)} (${absTilt.toFixed(2)}°) · HOLD!`
                  : awaitingOptimizeMove
                    ? 'NUDGE TO START DUEL'
                    : `YOU ${absTilt.toFixed(2)}° (${(absTilt - duelFoe.tiltDeg) >= 0 ? '+' : ''}${(absTilt - duelFoe.tiltDeg).toFixed(2)}°)`}
              </span>
            </div>

            <div className="mt-1 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-current/15">
                <div
                  className="h-full rounded-full transition-all duration-100"
                  style={{
                    width: `${duelProgressPct}%`,
                    backgroundColor: beatingLeaderNow
                      ? 'var(--accent-gold)'
                      : 'var(--accent-emerald)',
                  }}
                />
              </div>
              <button
                type="button"
                onClick={() => setOptimizeLeaderVisible((v) => !v)}
                className="cursor-pointer rounded border border-current/25 px-1.5 py-0.5 text-[9px] font-bold transition hover:bg-current/10"
              >
                {optimizeLeaderVisible ? 'HIDE GHOST' : 'GHOST'}
              </button>
              <button
                type="button"
                onClick={() => startGhostReplay(duelFoe)}
                className="cursor-pointer rounded border px-1.5 py-0.5 text-[9px] font-bold transition hover:opacity-90"
                style={{ borderColor: 'var(--accent-emerald)', color: 'var(--accent-emerald)' }}
              >
                {duelFoeIsLeader && !duelTarget ? '▶ WATCH #1' : '▶ WATCH'}
              </button>
            </div>
          </div>
        )}

        {/* Block Tumble Notification Toast */}
        {tumbleToast && !physics.isSolved && !replayActive && (
          <div
            className="tabular-mono pointer-events-none absolute top-14 left-1/2 z-20 max-w-[90%] -translate-x-1/2 rounded-md border px-3 py-1 text-center text-[10px] font-bold shadow-md sm:top-2.5"
            style={{
              backgroundColor: 'var(--paper-surface)',
              borderColor: 'var(--accent-terracotta)',
              color: 'var(--accent-terracotta)',
            }}
          >
            {tumbleToast}
          </div>
        )}

        {/* Unmistakable Level-Without-Reach Alert */}
        {levelMissingTarget && !tumbleToast && (
          <div
            className="target-pulse tabular-mono pointer-events-none absolute top-14 left-1/2 z-10 max-w-[90%] -translate-x-1/2 rounded-md border-2 px-3 py-1 text-center text-[10px] font-bold shadow-md sm:top-2.5 sm:text-[10.5px]"
            style={{
              backgroundColor: 'var(--paper-surface)',
              borderColor: 'var(--accent-gold)',
              color: 'var(--accent-gold)',
            }}
          >
            LEVEL! NOW EXTEND {puzzle.noBuildZones?.length ? 'CEDAR ' : 'A BLOCK '}TO{' '}
            {puzzle.targetSide === 'right' ? 'REACH →' : '← REACH'}
          </div>
        )}

        {/* Creator Test Banner */}
        {playMode === 'creator-test' && !physics.isSolved && !tumbleToast && !levelMissingTarget && (
          <div
            className="tabular-mono absolute top-14 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-md border px-3 py-1 text-[10px] font-semibold shadow-sm sm:top-2.5"
            style={{
              backgroundColor: 'var(--paper-surface)',
              borderColor: 'var(--accent-brass)',
              color: 'var(--accent-brass)',
            }}
          >
            <span>CREATOR SOLVER CHECK · BALANCE YOUR OWN RIG TO PUBLISH</span>
            <button
              type="button"
              onClick={() => openStudio('create')}
              className="cursor-pointer underline"
            >
              EDIT
            </button>
          </div>
        )}

        {/* Fallback Optimize Banner (when no #1 leader exists yet) */}
        {awaitingOptimizeMove &&
          !showDuelBar &&
          !physics.isSolved &&
          !replayActive &&
          !tumbleToast &&
          !levelMissingTarget && (
            <div
              className="tabular-mono absolute top-14 left-1/2 z-10 -translate-x-1/2 rounded-md border px-3 py-1 text-[10px] font-semibold shadow-sm sm:top-2.5"
              style={{
                backgroundColor: 'var(--paper-surface)',
                borderColor: 'var(--accent-gold)',
                color: 'var(--accent-gold)',
              }}
            >
              OPTIMIZE MODE · NUDGE OR REPOSITION A BLOCK FOR ±0.05° GOLD
            </div>
          )}

        {/* Live Realtime Solve Pulse Pill */}
        {livePulseText &&
          playMode === 'daily' &&
          !physics.isSolved &&
          !replayActive &&
          !showDuelBar &&
          !awaitingOptimizeMove &&
          !tumbleToast &&
          !levelMissingTarget && (
            <div
              className="tabular-mono pointer-events-none absolute top-14 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border border-current/20 px-3 py-1 text-[10px] shadow-sm sm:top-2"
              style={{ backgroundColor: 'var(--paper-surface)' }}
            >
              <span
                className="inline-block h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: 'var(--accent-emerald)' }}
              />
              <span>LIVE · {livePulseText}</span>
            </div>
          )}

        {/* Ghost Blueprint Overlay & Replay Toolbar (Unlocks on Daily Solve) */}
        {physics.isSolved && !replayActive && playMode === 'daily' && community && (
          <>
          <div
            className="tabular-mono absolute top-14 left-1/2 z-10 flex max-w-[94%] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-md border border-current/20 p-1 text-[9.5px] shadow-sm sm:top-2.5 sm:text-[10px]"
            style={{ backgroundColor: 'var(--paper-surface)' }}
          >
            {leader && (
              <button
                type="button"
                onClick={startLeaderReplay}
                className="cursor-pointer rounded px-2 py-1 font-bold text-white transition hover:opacity-90"
                style={{ backgroundColor: 'var(--accent-emerald)' }}
              >
                ▶ WATCH #1
              </button>
            )}
            {(
              [
                { id: 'off', label: 'OFF' },
                { id: 'all', label: `ALL (${community.sampleGhosts.length})` },
                {
                  id: 'precision',
                  label: community.precisionLeader
                    ? `BEST (${community.precisionLeader.tiltDeg.toFixed(2)}°)`
                    : 'BEST',
                },
                {
                  id: 'overhang',
                  label: community.wildestOverhang
                    ? `REACH (+${community.wildestOverhang.overhang.toFixed(1)}m)`
                    : 'REACH',
                },
              ] as Array<{ id: GhostOverlayMode; label: string }>
            ).map((opt) => {
              const active = ghostMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setGhostMode(opt.id);
                    void telemetry
                      .interaction({ action: 'ghost_overlay', actionDetails: opt.id })
                      .catch(() => {});
                  }}
                  className="cursor-pointer rounded px-2 py-1 font-semibold transition"
                  style={{
                    backgroundColor: active ? 'var(--accent-brass)' : 'transparent',
                    color: active ? '#FFFFFF' : 'var(--ink-primary)',
                    opacity: active ? 1 : 0.72,
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
            {insight && insight.density.some((d) => d > 0) && (
              <button
                type="button"
                onClick={() => {
                  setHeatmapOn((v) => !v);
                  void telemetry
                    .interaction({ action: 'heatmap_toggle', actionDetails: String(!heatmapOn) })
                    .catch(() => {});
                }}
                className="cursor-pointer rounded border px-2 py-1 font-semibold transition"
                style={{
                  borderColor: 'var(--accent-brass)',
                  backgroundColor: heatmapOn ? 'var(--accent-brass)' : 'transparent',
                  color: heatmapOn ? '#FFFFFF' : 'var(--accent-brass)',
                }}
              >
                HEATMAP
              </button>
            )}
          </div>
          {insight && insight.tipSide && insight.totalTips > 0 && (
            <div
              className="tabular-mono pointer-events-none absolute top-[5.9rem] left-1/2 z-10 max-w-[94%] -translate-x-1/2 truncate rounded-full border px-3 py-0.5 text-[9.5px] shadow-sm sm:top-11 sm:text-[10px]"
              style={{
                backgroundColor: 'var(--paper-surface)',
                borderColor: 'var(--accent-brass)',
                color: 'var(--accent-brass)',
              }}
            >
              {insight.tipPct}% of tips went {insight.tipSide} before architects found equilibrium
            </div>
          )}
          </>
        )}

        <svg
          ref={svgRef}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="h-full max-h-[430px] w-full max-w-[860px] overflow-visible"
          onPointerDown={() => {
            if (!drag) setSelectedBlockId(null);
          }}
        >
          {/* Patterns & Metallic Shading for No-Build & Rolling Steel Ballast */}
          <defs>
            <pattern
              id="no-build-hatch"
              width="8"
              height="8"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="8"
                stroke="var(--accent-terracotta)"
                strokeWidth="2.4"
                strokeOpacity="0.65"
              />
            </pattern>
            <pattern
              id="fragile-hatch"
              width="7"
              height="7"
              patternTransform="rotate(30 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="7" stroke="#D9B27A" strokeWidth="1.1" strokeOpacity="0.55" />
              <line x1="0" y1="3.5" x2="7" y2="3.5" stroke="#D9B27A" strokeWidth="0.8" strokeOpacity="0.4" />
            </pattern>
            <radialGradient id="steel-ball-grad" cx="35%" cy="32%" r="68%">
              <stop offset="0%" stopColor="#E9EFF5" />
              <stop offset="48%" stopColor="#8D9BAC" />
              <stop offset="100%" stopColor="#2B3340" />
            </radialGradient>
          </defs>

          {/* Animated Crosswind Gust Streaks */}
          {puzzle.wind && physics.windIntensity > 0.03 && !physics.isSolved && (() => {
            // Streak travel is the exact integral of the live gust envelope, so streak speed
            // tracks gust force and opacity tracks intensity (damper-reduced when damped).
            const wind = puzzle.wind;
            const period = wind.periodSec;
            const cycles = Math.floor(physics.simTime / period);
            const phase = (physics.simTime % period) / period;
            const inGust = Math.max(0, Math.min(phase, 0.64) - 0.14);
            const envelopeIntegral =
              phase <= 0.14
                ? 0
                : (0.5 / Math.PI) * (1 - Math.cos((Math.PI * inGust) / 0.5));
            const travelPx = (cycles / Math.PI + envelopeIntegral) * period * 560;
            const strength = physics.windIntensity * (physics.windDamped ? 0.32 : 1);
            const lanes = [74, 108, 142, 176, 210, 252, 284];
            return (
              <g pointerEvents="none" opacity={Math.min(0.85, strength * 0.85)}>
                {lanes.map((yPos, idx) => {
                  const span = VIEW_W + 280;
                  const offset = (idx * 173 + travelPx * (0.8 + (idx % 3) * 0.17)) % span;
                  const xStart = wind.direction > 0 ? offset - 140 : VIEW_W + 140 - offset;
                  const len = (46 + (idx % 3) * 26) * (0.55 + physics.windIntensity * 0.7);
                  return (
                    <path
                      key={yPos}
                      d={`M${xStart.toFixed(1)},${yPos} q${(wind.direction * len * 0.5).toFixed(1)},${idx % 2 === 0 ? -5 : 5} ${(wind.direction * len).toFixed(1)},${(idx % 2 === 0 ? -2 : 2)}`}
                      fill="none"
                      stroke={physics.windDamped ? 'var(--accent-emerald)' : 'var(--accent-terracotta)'}
                      strokeWidth={1.4 + (idx % 2) * 0.5}
                      strokeLinecap="round"
                    />
                  );
                })}
              </g>
            );
          })()}

          {/* Baseline horizontal level reference */}
          <line
            x1={40}
            y1={PIVOT_SCREEN_Y}
            x2={VIEW_W - 40}
            y2={PIVOT_SCREEN_Y}
            stroke="currentColor"
            strokeOpacity={0.22}
            strokeDasharray="4 6"
            strokeWidth={1}
          />

          {/* Protractor arc behind fulcrum */}
          <g transform={`translate(${pivotScreenX}, ${PIVOT_SCREEN_Y})`}>
            <circle
              r={ringRadius}
              fill="none"
              stroke="currentColor"
              strokeOpacity={0.14}
              strokeWidth={1.5}
            />
            {holdProgress > 0 && physics.isBalanced && !physics.isSolved && (
              <EquilibriumHalo progress={holdProgress} baseRadius={ringRadius} />
            )}
            {holdProgress > 0 && (
              <circle
                r={ringRadius}
                fill="none"
                stroke={isDeadLevel || beatingLeaderNow ? 'var(--accent-gold)' : 'var(--accent-emerald)'}
                strokeWidth={4}
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringCircumference * (1 - holdProgress)}
                strokeLinecap="round"
                transform="rotate(-90)"
              />
            )}
            <line x1={-52} y1={0} x2={-42} y2={0} stroke="var(--accent-emerald)" strokeWidth={1.5} />
            <line x1={42} y1={0} x2={52} y2={0} stroke="var(--accent-emerald)" strokeWidth={1.5} />
          </g>

          {/* Fulcrum Pedestal */}
          <g transform={`translate(${pivotScreenX}, ${PIVOT_SCREEN_Y + BEAM_THICKNESS_PX / 2})`}>
            <polygon
              points="0,0 -20,42 20,42"
              fill={darkMode ? '#27303D' : '#DFD7C5'}
              stroke="var(--accent-brass)"
              strokeWidth={2}
            />
            <line x1={-36} y1={42} x2={36} y2={42} stroke="currentColor" strokeOpacity={0.4} strokeWidth={2} />
            <circle cx={0} cy={2} r={4.5} fill="var(--accent-brass)" />
          </g>

          <FxLayer popups={popups} sparks={sparks} onPopupDone={removePopup} onSparkDone={removeSpark} />

          {/* Physical Carpenter's Spirit Level Mounted Below Fulcrum */}
          <g transform={`translate(${VIEW_W / 2}, 324)`} pointerEvents="none">
            <rect
              x={-114}
              y={-13}
              width={228}
              height={26}
              rx={13}
              fill={darkMode ? '#1F2631' : '#E7DFCE'}
              stroke={isDeadLevel || beatingLeaderNow ? 'var(--accent-gold)' : 'var(--accent-brass)'}
              strokeWidth={1.75}
            />
            <rect
              x={-94}
              y={-8.5}
              width={188}
              height={17}
              rx={8.5}
              fill={darkMode ? '#121A22' : '#D5E5D8'}
              fillOpacity={isDeadLevel ? 0.95 : 0.85}
              stroke="currentColor"
              strokeOpacity={0.22}
              strokeWidth={1}
            />
            <rect
              x={-11}
              y={-8}
              width={22}
              height={16}
              fill={isDeadLevel || beatingLeaderNow ? 'var(--accent-gold)' : 'var(--accent-emerald)'}
              fillOpacity={0.2}
            />
            <g transform={`translate(${bubbleOffsetPx}, 0)`}>
              <rect
                x={-13}
                y={-6.5}
                width={26}
                height={13}
                rx={6.5}
                fill={bubbleColor}
                fillOpacity={0.88}
                stroke="#FFFFFF"
                strokeOpacity={0.65}
                strokeWidth={1}
              />
              <ellipse cx={-3} cy={-2.5} rx={6.5} ry={2} fill="#FFFFFF" fillOpacity={0.5} />
            </g>
            <line x1={-11} y1={-9.5} x2={-11} y2={9.5} stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.25} />
            <line x1={11} y1={-9.5} x2={11} y2={9.5} stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.25} />
            <line
              x1={0}
              y1={-11}
              x2={0}
              y2={11}
              stroke={isDeadLevel || beatingLeaderNow ? 'var(--accent-gold)' : 'var(--accent-emerald)'}
              strokeOpacity={0.85}
              strokeWidth={1.2}
              strokeDasharray="2 2"
            />
            <text
              x={-104}
              y={3.5}
              textAnchor="middle"
              fill="currentColor"
              fillOpacity={0.5}
              fontSize={8}
              fontWeight={700}
              className="tabular-mono"
            >
              L
            </text>
            <text
              x={104}
              y={3.5}
              textAnchor="middle"
              fill="currentColor"
              fillOpacity={0.5}
              fontSize={8}
              fontWeight={700}
              className="tabular-mono"
            >
              R
            </text>
          </g>

          {/* Rotating Cantilever Beam Assembly */}
          <g transform={`translate(${pivotScreenX}, ${PIVOT_SCREEN_Y}) rotate(${physics.angleDeg})`}>
            {/* Overhang Target Vertical Guide */}
            <g
              transform={`translate(${targetLocalPx}, 0)`}
              className={levelMissingTarget ? 'target-pulse' : undefined}
            >
              <line
                x1={0}
                y1={-110}
                x2={0}
                y2={32}
                stroke={
                  physics.targetReached
                    ? 'var(--accent-emerald)'
                    : levelMissingTarget
                      ? 'var(--accent-gold)'
                      : 'var(--accent-brass)'
                }
                strokeWidth={levelMissingTarget ? 2.8 : 1.75}
                strokeDasharray="5 4"
              />
              <rect
                x={puzzle.targetSide === 'right' ? 2 : -72}
                y={-110}
                width={70}
                height={18}
                rx={3}
                fill={
                  physics.targetReached
                    ? 'var(--accent-emerald)'
                    : levelMissingTarget
                      ? 'var(--accent-gold)'
                      : 'var(--accent-brass)'
                }
              />
              <text
                x={puzzle.targetSide === 'right' ? 37 : -37}
                y={-98}
                textAnchor="middle"
                className="tabular-mono"
                fill="#FFFFFF"
                fontSize={9.5}
                fontWeight={700}
              >
                {physics.targetReached
                  ? 'REACHED ✓'
                  : puzzle.targetSide === 'right'
                    ? 'REACH →'
                    : '← REACH'}
              </text>
            </g>

            {/* Primary Architectural Beam */}
            <g transform={`translate(${-puzzle.pivotX * PX_PER_M}, 0)`}>
              <path
                d={flexBandPath(
                  beamLeftPx,
                  beamLeftPx + beamWidthPx,
                  -BEAM_THICKNESS_PX / 2,
                  BEAM_THICKNESS_PX / 2,
                  pivotLocalPx,
                  flexA
                )}
                strokeLinejoin="round"
                fill={darkMode ? '#2C3542' : '#262420'}
                stroke={
                  replayActive
                    ? 'var(--accent-emerald)'
                    : absTilt > 17.5
                      ? 'var(--accent-terracotta)'
                      : darkMode
                        ? '#67778C'
                        : '#0F0E0C'
                }
                strokeWidth={absTilt > 17.5 || replayActive ? 2.2 : 1.5}
              />

              {/* Fragile Span: timber cross-hatching, MAX stencil, stress cracks when overloaded */}
              {fragileZone && (() => {
                const fx0 = fragileZone.start * PX_PER_M;
                const fx1 = fragileZone.end * PX_PER_M;
                const stressed = fragileOverloadIds.length > 0 || fragileFlash;
                const mid = (fx0 + fx1) / 2;
                const top = -BEAM_THICKNESS_PX / 2;
                const crackY = (x: number): number => sagAt(x);
                // Deterministic jagged crack lines across the whole segment
                const crackSeeds = [0.08, 0.27, 0.46, 0.63, 0.81];
                const crackPath = (seed: number, row: number): string => {
                  let d = '';
                  const steps = 7;
                  for (let i = 0; i <= steps; i++) {
                    const t = i / steps;
                    const x = fx0 + (fx1 - fx0) * Math.min(1, Math.max(0, seed + (t - 0.5) * 0.28));
                    const zig = (i % 2 === 0 ? -1 : 1) * (3.2 + ((i * 7 + row * 3) % 4));
                    const y = top + 2 + t * (BEAM_THICKNESS_PX - 4) + zig * 0.5 + crackY(x);
                    d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)} `;
                  }
                  return d;
                };
                return (
                  <g pointerEvents="none">
                    <path
                      d={flexBandPath(fx0, fx1, top, BEAM_THICKNESS_PX / 2, pivotLocalPx, flexA)}
                      fill="url(#fragile-hatch)"
                      fillOpacity={stressed ? 0.95 : 0.7}
                      stroke="#D9B27A"
                      strokeOpacity={0.75}
                      strokeWidth={1}
                      strokeDasharray="5 3"
                    />
                    <text
                      x={mid}
                      y={3 + crackY(mid)}
                      textAnchor="middle"
                      fill={stressed ? '#FF8A6B' : '#F5E3C0'}
                      stroke="#1A1612"
                      strokeWidth={2.2}
                      paintOrder="stroke"
                      fontSize={8.5}
                      fontWeight={800}
                      letterSpacing={1.2}
                      className="tabular-mono"
                    >
                      MAX {fragileZone.maxMass}kg
                    </text>
                    <text
                      x={mid}
                      y={BEAM_THICKNESS_PX / 2 + (puzzle.ballast ? 33 : 23) + crackY(mid)}
                      textAnchor="middle"
                      fill={stressed ? 'var(--accent-terracotta)' : '#C9A56E'}
                      fontSize={8}
                      fontWeight={700}
                      className="tabular-mono"
                    >
                      ⚠ FRAGILE SPAN · {fragileMassNow.toFixed(1)}/{fragileZone.maxMass}kg
                    </text>
                    {stressed && (
                      <g className="stress-crack">
                        {crackSeeds.map((seed, row) => (
                          <path
                            key={seed}
                            d={crackPath(seed, row)}
                            fill="none"
                            stroke="#FFD9B8"
                            strokeWidth={1.4}
                            strokeLinejoin="miter"
                            strokeLinecap="square"
                          />
                        ))}
                        <path
                          d={crackPath(0.5, 9)}
                          fill="none"
                          stroke="var(--accent-terracotta)"
                          strokeWidth={2.2}
                          strokeLinejoin="miter"
                        />
                      </g>
                    )}
                  </g>
                );
              })()}

              {/* Recessed Rolling Steel Ballast Rail & Sphere */}
              {puzzle.ballast && (() => {
                const rx = puzzle.ballast.railStartX * PX_PER_M;
                const rw = (puzzle.ballast.railEndX - puzzle.ballast.railStartX) * PX_PER_M;
                const bx = physics.ballastX * PX_PER_M;
                const by = BEAM_THICKNESS_PX / 2 + 8;
                const rollDeg = (physics.ballastX - puzzle.ballast.initialX) * 240;
                return (
                  <g pointerEvents="none">
                    <path
                      d={flexBandPath(
                        rx - 6,
                        rx + rw + 6,
                        BEAM_THICKNESS_PX / 2 + 1,
                        BEAM_THICKNESS_PX / 2 + 15,
                        pivotLocalPx,
                        flexA
                      )}
                      strokeLinejoin="round"
                      fill={darkMode ? '#18202B' : '#DBD3C3'}
                      stroke="var(--accent-brass)"
                      strokeWidth={1.3}
                    />
                    <path
                      d={`M${rx},${by + sagAt(rx)} Q${rx + rw / 2},${by + flexA * (rx - pivotLocalPx) * (rx + rw - pivotLocalPx)} ${rx + rw},${by + sagAt(rx + rw)}`}
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity={0.35}
                      strokeWidth={2}
                      strokeLinecap="round"
                    />
                    <line
                      x1={puzzle.pivotX * PX_PER_M}
                      y1={BEAM_THICKNESS_PX / 2 + 2}
                      x2={puzzle.pivotX * PX_PER_M}
                      y2={BEAM_THICKNESS_PX / 2 + 14}
                      stroke="var(--accent-emerald)"
                      strokeWidth={1.4}
                    />
                    <rect
                      x={rx - 5}
                      y={BEAM_THICKNESS_PX / 2 + 3 + sagAt(rx)}
                      width={4}
                      height={10}
                      rx={1}
                      fill="var(--accent-terracotta)"
                    />
                    <rect
                      x={rx + rw + 1}
                      y={BEAM_THICKNESS_PX / 2 + 3 + sagAt(rx + rw)}
                      width={4}
                      height={10}
                      rx={1}
                      fill="var(--accent-terracotta)"
                    />
                    <g transform={`translate(${bx}, ${by + sagAt(bx)}) rotate(${rollDeg})`}>
                      <circle
                        r={8.5}
                        fill="url(#steel-ball-grad)"
                        stroke={darkMode ? '#CBD5E1' : '#1E242E'}
                        strokeWidth={1.25}
                      />
                      <line x1={-4.5} y1={0} x2={4.5} y2={0} stroke="#1E242E" strokeOpacity={0.45} strokeWidth={1.2} />
                      <circle cx={0} cy={0} r={1.8} fill="#1E242E" fillOpacity={0.5} />
                    </g>
                  </g>
                );
              })()}

              {/* Red-Hatched No-Build Exclusion Zones */}
              {(puzzle.noBuildZones ?? []).map((zone) => {
                const zx = zone.startX * PX_PER_M;
                const zw = (zone.endX - zone.startX) * PX_PER_M;
                return (
                  <g key={zone.id} pointerEvents="none">
                    <path
                      d={flexBandPath(
                        zx,
                        zx + zw,
                        -BEAM_THICKNESS_PX / 2 - 6,
                        BEAM_THICKNESS_PX / 2,
                        pivotLocalPx,
                        flexA
                      )}
                      strokeLinejoin="round"
                      fill="url(#no-build-hatch)"
                      stroke="var(--accent-terracotta)"
                      strokeWidth={1.25}
                      strokeDasharray="3 2"
                    />
                    <text
                      x={zx + zw / 2}
                      y={BEAM_THICKNESS_PX / 2 + (puzzle.ballast ? 33 : 23)}
                      textAnchor="middle"
                      fill="var(--accent-terracotta)"
                      fontSize={8}
                      fontWeight={700}
                      className="tabular-mono"
                    >
                      {zone.label} · SPAN OVER
                    </text>
                  </g>
                );
              })}

              {/* Meter Ruler Ticks Along Beam */}
              {[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((m) => (
                <g key={m} transform={`translate(${m * PX_PER_M}, ${sagAt(m * PX_PER_M).toFixed(2)})`}>
                  <line
                    x1={0}
                    y1={-BEAM_THICKNESS_PX / 2}
                    x2={0}
                    y2={-BEAM_THICKNESS_PX / 2 + 5}
                    stroke="#E8DFCE"
                    strokeOpacity={0.55}
                    strokeWidth={1}
                  />
                  <text
                    x={0}
                    y={BEAM_THICKNESS_PX / 2 + (puzzle.ballast ? 24 : 12)}
                    textAnchor="middle"
                    fill="currentColor"
                    fillOpacity={0.45}
                    fontSize={8.5}
                    className="tabular-mono"
                  >
                    {m === 0 ? '0' : `${m > 0 ? '+' : ''}${m}m`}
                  </text>
                </g>
              ))}

              {/* Center-of-Mass Plumb Marker */}
              <polygon
                transform={`translate(0 ${sagAt(physics.centerOfMassX * PX_PER_M).toFixed(2)})`}
                points={`${physics.centerOfMassX * PX_PER_M},${puzzle.ballast ? 25 : 10} ${physics.centerOfMassX * PX_PER_M - 5},${puzzle.ballast ? 33 : 18} ${physics.centerOfMassX * PX_PER_M + 5},${puzzle.ballast ? 33 : 18}`}
                fill={tiltStatusColor}
              />

              {/* Community Mass Heatmap (brass density strip under the beam) */}
              {heatmapOn &&
                insight &&
                physics.isSolved &&
                !replayActive &&
                playMode === 'daily' && (
                  <g pointerEvents="none">
                    {insight.density.map((d, i) => {
                      const binPx = ((insight.maxX - insight.minX) / insight.density.length) * PX_PER_M;
                      return (
                        <rect
                          key={`heat-${i}`}
                          x={insight.minX * PX_PER_M + i * binPx}
                          y={BEAM_THICKNESS_PX / 2 + 3}
                          width={binPx + 0.5}
                          height={9}
                          fill="var(--accent-brass)"
                          fillOpacity={d <= 0 ? 0 : 0.1 + d * 0.62}
                        />
                      );
                    })}
                    <rect
                      x={insight.minX * PX_PER_M}
                      y={BEAM_THICKNESS_PX / 2 + 3}
                      width={(insight.maxX - insight.minX) * PX_PER_M}
                      height={9}
                      fill="none"
                      stroke="var(--accent-brass)"
                      strokeOpacity={0.45}
                      strokeWidth={0.8}
                    />
                    <text
                      x={0}
                      y={BEAM_THICKNESS_PX / 2 + 23}
                      textAnchor="middle"
                      fill="var(--accent-brass)"
                      fontSize={8}
                      fontWeight={700}
                      className="tabular-mono"
                    >
                      COMMUNITY MASS DENSITY
                    </text>
                  </g>
                )}

              {/* Translucent Community Ghost Blueprint Overlays */}
              {activeGhosts.length > 0 && (
                <g pointerEvents="none">
                  {activeGhosts.map((ghost, gIdx) => {
                    const isSingleFocus =
                      ghostMode === 'precision' ||
                      ghostMode === 'overhang' ||
                      optimizeLeaderVisible;
                    const ghostStroke =
                      ghostMode === 'precision' || optimizeLeaderVisible
                        ? 'var(--accent-emerald)'
                        : ghostMode === 'overhang'
                          ? 'var(--accent-brass)'
                          : darkMode
                            ? '#60A5FA'
                            : '#2563EB';
                    return (
                      <g key={`${ghost.username}-${gIdx}`}>
                        {ghost.blocks.map((gb) => {
                          const spec = MATERIALS[gb.material];
                          const w = spec.width * PX_PER_M;
                          const h = spec.height * PX_PER_M;
                          const x = gb.x * PX_PER_M - w / 2;
                          const baseOffset = gb.tier === 0 ? 0 : 0.48 * PX_PER_M;
                          const y = -BEAM_THICKNESS_PX / 2 - h - baseOffset;
                          return (
                            <g key={`${ghost.username}-${gb.blockId}`} transform={rideAt(gb.x * PX_PER_M)}>
                              <rect
                                x={x}
                                y={y}
                                width={w}
                                height={h}
                                rx={3}
                                fill={ghostStroke}
                                fillOpacity={isSingleFocus ? 0.14 : 0.06}
                                stroke={ghostStroke}
                                strokeOpacity={isSingleFocus ? 0.85 : 0.28}
                                strokeDasharray={isSingleFocus ? '5 3' : '3 3'}
                                strokeWidth={isSingleFocus ? 1.8 : 1.1}
                              />
                              {isSingleFocus && (
                                <text
                                  x={gb.x * PX_PER_M}
                                  y={y - 5}
                                  textAnchor="middle"
                                  fill={ghostStroke}
                                  fontSize={8.5}
                                  fontWeight={700}
                                  className="tabular-mono"
                                >
                                  {spec.shortLabel}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Inspect Ghost: gold-blueprint projection of a leaderboard rig (visual only, no physics) */}
              {inspectGhost && !replayActive && (
                <g pointerEvents="none" data-testid="inspect-ghost">
                  {inspectGhost.blocks.map((gb) => {
                    const spec = MATERIALS[gb.material];
                    if (!spec) return null;
                    const w = spec.width * PX_PER_M;
                    const h = spec.height * PX_PER_M;
                    const x = gb.x * PX_PER_M - w / 2;
                    const baseOffset = gb.tier === 0 ? 0 : 0.48 * PX_PER_M;
                    const y = -BEAM_THICKNESS_PX / 2 - h - baseOffset;
                    return (
                      <g key={`inspect-${gb.blockId}`} transform={rideAt(gb.x * PX_PER_M)}>
                        <rect
                          x={x}
                          y={y}
                          width={w}
                          height={h}
                          rx={3}
                          fill="var(--accent-gold)"
                          fillOpacity={0.16}
                          stroke="var(--accent-brass)"
                          strokeOpacity={0.95}
                          strokeDasharray="6 3"
                          strokeWidth={1.8}
                        />
                        <text
                          x={gb.x * PX_PER_M}
                          y={y - 5}
                          textAnchor="middle"
                          fill="var(--accent-brass)"
                          fontSize={8.5}
                          fontWeight={700}
                          className="tabular-mono"
                        >
                          {spec.shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Fixed Dead Loads (Bolted Concrete Piers) */}
              {puzzle.fixedLoads.map((load) => {
                const w = load.width * PX_PER_M;
                const h = load.height * PX_PER_M;
                const x = load.x * PX_PER_M - w / 2;
                const y = -BEAM_THICKNESS_PX / 2 - h;
                return (
                  <g key={load.id} transform={rideAt(load.x * PX_PER_M)}>
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={2}
                      fill={darkMode ? '#3A4350' : '#B5ADA0'}
                      stroke="currentColor"
                      strokeWidth={1.5}
                    />
                    <line
                      x1={x + 6}
                      y1={y + h - 4}
                      x2={x + w - 6}
                      y2={y + 4}
                      stroke="currentColor"
                      strokeOpacity={0.22}
                    />
                    <text
                      x={load.x * PX_PER_M}
                      y={y + h / 2 + 3}
                      textAnchor="middle"
                      fill="currentColor"
                      fontSize={10}
                      fontWeight={700}
                      className="tabular-mono"
                    >
                      {load.label}
                    </text>
                    <text
                      x={load.x * PX_PER_M}
                      y={y - 5}
                      textAnchor="middle"
                      fill="currentColor"
                      fillOpacity={0.55}
                      fontSize={8}
                      className="tabular-mono"
                    >
                      FIXED
                    </text>
                  </g>
                );
              })}

              {/* Chalk-Dust & Magnetic Lock Spark Burst on Block Placement */}
              {snapFx && (
                <g
                  key={snapFx.id}
                  transform={`translate(${snapFx.xMeters * PX_PER_M}, ${
                    -BEAM_THICKNESS_PX / 2 - (snapFx.tier === 0 ? 4 : 0.48 * PX_PER_M + 4)
                  })`}
                  className="chalk-burst"
                  pointerEvents="none"
                >
                  <line
                    x1={-28}
                    y1={0}
                    x2={-14}
                    y2={-6}
                    stroke={snapFx.isMagLock ? 'var(--accent-gold)' : 'var(--accent-emerald)'}
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                  <line
                    x1={28}
                    y1={0}
                    x2={14}
                    y2={-6}
                    stroke={snapFx.isMagLock ? 'var(--accent-gold)' : 'var(--accent-emerald)'}
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                  <line
                    x1={-16}
                    y1={-12}
                    x2={-8}
                    y2={-18}
                    stroke={snapFx.isMagLock ? '#60A5FA' : 'var(--accent-brass)'}
                    strokeWidth={1.6}
                    strokeLinecap="round"
                  />
                  <line
                    x1={16}
                    y1={-12}
                    x2={8}
                    y2={-18}
                    stroke={snapFx.isMagLock ? '#60A5FA' : 'var(--accent-brass)'}
                    strokeWidth={1.6}
                    strokeLinecap="round"
                  />
                </g>
              )}

              {/* Heavy-Drop Chalk Dust (4-6 particles, scaled by mass) */}
              {snapFx && snapFx.material && (() => {
                const mass = MATERIALS[snapFx.material].mass;
                const count = mass >= 3.5 ? 6 : mass >= 2 ? 5 : 4;
                const spread = 0.8 + Math.min(1, mass / 4) * 0.5;
                const dust = [
                  [-20, -9],
                  [-11, -15],
                  [-4, -8],
                  [6, -14],
                  [13, -9],
                  [22, -12],
                ].slice(0, count);
                const baseY = -BEAM_THICKNESS_PX / 2 - (snapFx.tier === 0 ? 0 : 0.48 * PX_PER_M);
                return (
                  <g
                    key={`dust-${snapFx.id}`}
                    transform={`translate(${snapFx.xMeters * PX_PER_M}, ${baseY})`}
                    pointerEvents="none"
                  >
                    {dust.map(([dx, dy], i) => (
                      <circle
                        key={i}
                        className="chalk-dust"
                        cx={0}
                        cy={-1}
                        r={1.3 + (i % 3) * 0.45}
                        fill={darkMode ? '#E6E1D3' : '#6B6455'}
                        style={
                          {
                            '--dx': `${(dx ?? 0) * spread}px`,
                            '--dy': `${(dy ?? 0) * spread}px`,
                          } as React.CSSProperties
                        }
                      />
                    ))}
                  </g>
                );
              })()}

              {/* Magnetic Iron Weld Seam Ring Pulse (brass + cyan) */}
              {snapFx?.isMagLock && (
                <g
                  key={`ring-${snapFx.id}`}
                  transform={`translate(${snapFx.xMeters * PX_PER_M}, ${
                    -BEAM_THICKNESS_PX / 2 - (snapFx.tier === 0 ? 0 : 0.48 * PX_PER_M)
                  })`}
                  pointerEvents="none"
                >
                  <polygon
                    className="weld-ring"
                    points="0,-14 12,-7 12,7 0,14 -12,7 -12,-7"
                    fill="none"
                    stroke="#22D3EE"
                    strokeWidth={2}
                  />
                  <circle
                    className="weld-ring weld-ring-delay"
                    cx={0}
                    cy={0}
                    r={11}
                    fill="none"
                    stroke="var(--accent-brass)"
                    strokeWidth={2}
                  />
                </g>
              )}

              {/* First-time ghost hint: dashed brass counterweight silhouette, fades in 200ms on first touch */}
              {ghostHint !== 'gone' && !replayActive && !studioOpen && (() => {
                const hintSpec = MATERIALS.brass;
                const hw = hintSpec.width * PX_PER_M;
                const hh = hintSpec.height * PX_PER_M;
                const hx = getGhostHintX(puzzle) * PX_PER_M;
                return (
                  <g
                    pointerEvents="none"
                    data-testid="ghost-hint"
                    style={{ opacity: ghostHint === 'visible' ? 1 : 0, transition: 'opacity 200ms ease-out' }}
                  >
                    <g className="ghost-hint-pulse">
                      <rect
                        x={hx - hw / 2}
                        y={-BEAM_THICKNESS_PX / 2 - hh}
                        width={hw}
                        height={hh}
                        rx={3}
                        fill="var(--accent-brass)"
                        fillOpacity={0.14}
                        stroke="var(--accent-brass)"
                        strokeWidth={2.2}
                        strokeDasharray="6 4"
                      />
                      <text
                        x={hx}
                        y={-BEAM_THICKNESS_PX / 2 - hh - 10}
                        textAnchor="middle"
                        className="tabular-mono"
                        fill="var(--accent-brass)"
                        stroke="var(--paper-bg)"
                        strokeWidth={3}
                        paintOrder="stroke"
                        fontSize={15}
                        fontWeight={700}
                      >
                        DROP COUNTERWEIGHT HERE →
                      </text>
                    </g>
                  </g>
                );
              })()}
              {/* Player-Placed Blocks (or Replay Blocks during ▶ WATCH #1) */}
              {placed.map((block) => {
                const spec = MATERIALS[block.material];
                const w = spec.width * PX_PER_M;
                const h = spec.height * PX_PER_M;
                const x = block.x * PX_PER_M - w / 2;
                const baseOffset = block.tier === 0 ? 0 : 0.48 * PX_PER_M;
                const y = -BEAM_THICKNESS_PX / 2 - h - baseOffset;
                const isSelected = selectedBlockId === block.blockId;
                const isBeingDragged = drag?.blockId === block.blockId && drag.moved;
                const isSlipping = warningSet.has(block.blockId);
                const isBraked = brakedSet.has(block.blockId);
                const isDropping = recentDropId === block.blockId;
                const isStrained = !isSlipping && !isBeingDragged && strainSet.has(block.blockId);
                // Damped landing thud: 1.5px (CDR 1kg) up to 2.5px (LED 4kg)
                const thudPx = 1.5 + Math.max(0, Math.min(1, (spec.mass - 1) / 3));

                return (
                  <g key={block.blockId} transform={rideAt(block.x * PX_PER_M)}>
                  <g
                    className={
                      isSlipping
                        ? 'slip-shake'
                        : isDropping
                          ? 'block-drop'
                          : isStrained
                            ? 'friction-tremor'
                            : undefined
                    }

                    opacity={
                      isBeingDragged
                        ? 0.35
                        : replayActive
                          ? 0.92
                          : ghostMode !== 'off' && physics.isSolved
                            ? 0.85
                            : 1
                    }
                    style={
                      {
                        cursor: physics.isSolved || replayActive ? 'default' : 'grab',
                        ...(isDropping ? { '--thud': `${thudPx.toFixed(2)}px` } : {}),
                      } as React.CSSProperties
                    }
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      startDrag(block.blockId, block.material, e.clientX, e.clientY, e.pointerType);
                    }}
                  >
                    {block.material === 'rubber' && damperActive && (
                      <rect
                        x={x - 5}
                        y={y - 5}
                        width={w + 10}
                        height={h + 10}
                        rx={5}
                        fill="none"
                        stroke="var(--accent-emerald)"
                        strokeOpacity={0.75}
                        strokeDasharray="3 3"
                        strokeWidth={1.6}
                      />
                    )}

                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={3}
                      fill={darkMode ? spec.fillDark : spec.fillLight}
                      stroke={
                        replayActive
                          ? 'var(--accent-emerald)'
                          : isSlipping
                            ? 'var(--accent-terracotta)'
                            : darkMode
                              ? spec.strokeDark
                              : spec.strokeLight
                      }
                      strokeWidth={isSlipping || replayActive ? 2.5 : 1.5}
                    />

                    {/* Brass selection bracket: crisp corner brackets + center index ticks */}
                    {isSelected && !replayActive && !physics.isSolved && (
                      <g pointerEvents="none">
                        <path
                          d={`M${x - 4},${y + 7} V${y - 4} H${x + 7} M${x + w - 7},${y - 4} H${x + w + 4} V${y + 7} M${x + w + 4},${y + h - 7} V${y + h + 4} H${x + w - 7} M${x + 7},${y + h + 4} H${x - 4} V${y + h - 7}`}
                          fill="none"
                          stroke="var(--accent-brass)"
                          strokeWidth={2.6}
                          strokeLinecap="square"
                          strokeLinejoin="miter"
                        />
                        <path
                          d={`M${block.x * PX_PER_M},${y - 4} v-5 M${block.x * PX_PER_M},${y + h + 4} v5`}
                          stroke="var(--accent-brass)"
                          strokeWidth={1.6}
                          strokeLinecap="square"
                        />
                      </g>
                    )}

                    {block.material === 'brass' && (
                      <line
                        x1={block.x * PX_PER_M}
                        y1={y + h - 5}
                        x2={block.x * PX_PER_M}
                        y2={y + h}
                        stroke={darkMode ? '#FFF8E2' : '#2E2005'}
                        strokeWidth={1.5}
                      />
                    )}

                    {block.material === 'iron' && (
                      <>
                        <rect
                          x={x + 6}
                          y={y + h - 3}
                          width={w - 12}
                          height={3}
                          rx={1}
                          fill="#60A5FA"
                          fillOpacity={0.85}
                        />
                        {ironHasStack && (
                          <rect
                            x={x + 4}
                            y={y - 2}
                            width={w - 8}
                            height={3}
                            rx={1}
                            fill="var(--accent-emerald)"
                          />
                        )}
                      </>
                    )}

                    {block.material === 'rubber' && (
                      <line
                        x1={x + 6}
                        y1={y + h - 2}
                        x2={x + w - 6}
                        y2={y + h - 2}
                        stroke="#FFF6F4"
                        strokeOpacity={0.65}
                        strokeDasharray="4 3"
                        strokeWidth={2}
                      />
                    )}

                    {isStrained && (
                      <line
                        className="friction-warn"
                        x1={x + 2}
                        y1={y + h + 2.5}
                        x2={x + w - 2}
                        y2={y + h + 2.5}
                        stroke="#F59E0B"
                        strokeWidth={2}
                        strokeLinecap="round"
                        pointerEvents="none"
                      />
                    )}

                    {isSlipping && !isBraked && (
                      <text
                        x={block.x * PX_PER_M}
                        y={y - 5}
                        textAnchor="middle"
                        fill="var(--accent-terracotta)"
                        fontSize={8}
                        fontWeight={700}
                        className="tabular-mono"
                      >
                        SLIP!
                      </text>
                    )}

                    {isBraked && (
                      <text
                        x={block.x * PX_PER_M}
                        y={y - 5}
                        textAnchor="middle"
                        fill="var(--accent-emerald)"
                        fontSize={8}
                        fontWeight={700}
                        className="tabular-mono"
                      >
                        CHOCKED
                      </text>
                    )}

                    <text
                      x={block.x * PX_PER_M}
                      y={y + h / 2 + 3.5}
                      textAnchor="middle"
                      fill={darkMode ? spec.textDark : spec.textLight}
                      fontSize={10}
                      fontWeight={700}
                      className="tabular-mono"
                      pointerEvents="none"
                    >
                      {spec.shortLabel} {spec.mass}kg
                    </text>
                  </g>
                  </g>
                );
              })}

              {/* Live Blueprint Snap Preview */}
              {drag?.preview && (() => {
                const p = drag.preview;
                const spec = MATERIALS[p.material];
                const w = spec.width * PX_PER_M;
                const h = spec.height * PX_PER_M;
                const x = p.x * PX_PER_M - w / 2;
                const baseOffset = p.tier === 0 ? 0 : 0.48 * PX_PER_M;
                const y = -BEAM_THICKNESS_PX / 2 - h - baseOffset;
                const wouldCrack =
                  fragileZone !== null &&
                  getFragileOverload(puzzle, [
                    ...placed.filter((b) => b.blockId !== p.blockId),
                    p,
                  ]).length > 0;
                const previewColor = wouldCrack ? 'var(--accent-terracotta)' : 'var(--accent-emerald)';
                return (
                  <g pointerEvents="none" transform={rideAt(p.x * PX_PER_M)}>
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={3}
                      fill={previewColor}
                      fillOpacity={0.2}
                      stroke={previewColor}
                      strokeDasharray="4 3"
                      strokeWidth={2}
                    />
                    <text
                      x={p.x * PX_PER_M}
                      y={y - 6}
                      textAnchor="middle"
                      fill={previewColor}
                      fontSize={9.5}
                      fontWeight={700}
                      className="tabular-mono"
                    >
                      {wouldCrack ? 'OVER MAX · WILL SNAP · ' : ''}
                      {p.x >= 0 ? '+' : ''}
                      {p.x.toFixed(spec.snapStep < 0.1 ? 2 : 1)}m
                    </text>
                  </g>
                );
              })()}
            </g>
          </g>

          {/* Tumbling Blocks Falling Off the Beam Under Gravity */}
          {fallingBlocks.map((fb) => {
            const spec = MATERIALS[fb.material];
            const w = spec.width * PX_PER_M;
            const h = spec.height * PX_PER_M;
            return (
              <g
                key={fb.id}
                transform={`translate(${fb.x.toFixed(2)}, ${fb.y.toFixed(2)}) rotate(${fb.rot.toFixed(2)})`}
                opacity={Math.max(0, Math.min(1, fb.alpha))}
                pointerEvents="none"
              >
                <rect
                  x={-w / 2}
                  y={-h / 2}
                  width={w}
                  height={h}
                  rx={3}
                  fill={darkMode ? spec.fillDark : spec.fillLight}
                  stroke="var(--accent-terracotta)"
                  strokeWidth={1.75}
                />
                <text
                  x={0}
                  y={3.5}
                  textAnchor="middle"
                  fill={darkMode ? spec.textDark : spec.textLight}
                  fontSize={9.5}
                  fontWeight={700}
                  className="tabular-mono"
                >
                  {spec.shortLabel}
                </text>
              </g>
            );
          })}

          {/* Touch Only: Brass Plumb Line + Target Reticle from the lifted block to the beam */}
          {drag?.touch && drag.moved && (() => {
            const spec = MATERIALS[drag.material];
            const h = spec.height * PX_PER_M;
            const theta = (physics.angleDeg * Math.PI) / 180;
            const cosT = Math.cos(theta);
            const sinT = Math.sin(theta);
            if (Math.abs(cosT) < 0.05) return null;
            // Intersect the vertical line x = pointerX with the beam's top surface
            const halfT = BEAM_THICKNESS_PX / 2;
            const localX = (drag.pointerX - pivotScreenX - halfT * sinT) / cosT;
            const contactY = PIVOT_SCREEN_Y + localX * sinT - halfT * cosT;
            const beamLocalMin = (-puzzle.beamHalfLength - puzzle.pivotX) * PX_PER_M;
            const beamLocalMax = (puzzle.beamHalfLength - puzzle.pivotX) * PX_PER_M;
            const blockBottom = drag.pointerY + h / 2;
            if (localX < beamLocalMin || localX > beamLocalMax || contactY <= blockBottom) {
              return null;
            }
            return (
              <g pointerEvents="none">
                <line
                  x1={drag.pointerX}
                  y1={blockBottom}
                  x2={drag.pointerX}
                  y2={contactY}
                  stroke="var(--accent-brass)"
                  strokeWidth={1.75}
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                />
                <circle
                  cx={drag.pointerX}
                  cy={contactY}
                  r={5}
                  fill="none"
                  stroke="var(--accent-brass)"
                  strokeWidth={1.5}
                />
                <line
                  x1={drag.pointerX - 9}
                  y1={contactY}
                  x2={drag.pointerX + 9}
                  y2={contactY}
                  stroke="var(--accent-brass)"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                />
              </g>
            );
          })()}

          {/* Floating Block Following Pointer During Drag */}
          {drag && drag.moved && (() => {
            const spec = MATERIALS[drag.material];
            const w = spec.width * PX_PER_M;
            const h = spec.height * PX_PER_M;
            return (
              <g pointerEvents="none" opacity={0.85}>
                <rect
                  x={drag.pointerX - w / 2}
                  y={drag.pointerY - h / 2}
                  width={w}
                  height={h}
                  rx={3}
                  fill={darkMode ? spec.fillDark : spec.fillLight}
                  stroke={drag.preview ? 'var(--accent-emerald)' : 'var(--accent-terracotta)'}
                  strokeWidth={2}
                />
                <text
                  x={drag.pointerX}
                  y={drag.pointerY + 4}
                  textAnchor="middle"
                  fill={darkMode ? spec.textDark : spec.textLight}
                  fontSize={10}
                  fontWeight={700}
                  className="tabular-mono"
                >
                  {spec.shortLabel} {spec.mass}kg
                </text>
              </g>
            );
          })()}
        </svg>

        {/* On-Screen Mobile & Desktop Precision Nudge Bar */}
        {selectedBlock && !physics.isSolved && !replayActive && !drag ? (
          <div
            role="group"
            aria-label="Vernier micro-nudge caliper"
            className="tabular-mono absolute bottom-2 left-1/2 z-10 flex max-w-[98%] -translate-x-1/2 flex-col items-stretch gap-1 rounded-md border-2 px-2 py-1.5 shadow-lg sm:px-2.5"
            style={{
              backgroundColor: 'var(--paper-surface)',
              borderColor: 'var(--accent-brass)',
            }}
          >
            <div className="flex items-center justify-between gap-2 text-[10px] sm:text-[10.5px]">
              <span className="font-bold tracking-wide" style={{ color: 'var(--accent-brass)' }}>
                VERNIER · {MATERIALS[selectedBlock.material].shortLabel}
              </span>
              <span className="font-bold">
                {selectedBlock.x >= 0 ? '+' : ''}
                {selectedBlock.x.toFixed(2)}m
              </span>
              <span className="hidden opacity-60 sm:inline">← → 0.25 · SHIFT 0.05</span>
            </div>
            <svg viewBox="0 0 200 8" className="h-2 w-full" aria-hidden="true">
              {Array.from({ length: 41 }, (_, i) => (
                <line
                  key={i}
                  x1={i * 5}
                  y1={i % 5 === 0 ? 0 : 3}
                  x2={i * 5}
                  y2={8}
                  stroke="var(--accent-brass)"
                  strokeOpacity={i % 5 === 0 ? 0.9 : 0.45}
                  strokeWidth={i % 5 === 0 ? 1.2 : 0.8}
                />
              ))}
              <line
                x1={100 + Math.max(-95, Math.min(95, (selectedBlock.x / puzzle.beamHalfLength) * 95))}
                y1={0}
                x2={100 + Math.max(-95, Math.min(95, (selectedBlock.x / puzzle.beamHalfLength) * 95))}
                y2={8}
                stroke="var(--accent-emerald)"
                strokeWidth={2}
              />
            </svg>
            <div className="flex items-center justify-center gap-1 text-[12px] sm:gap-1.5 sm:text-[12.5px]">
              {(
                [
                  { label: '◀◀', delta: -NUDGE_COARSE, title: `Nudge -${NUDGE_COARSE}` },
                  { label: '◀', delta: -NUDGE_FINE, title: `Nudge -${NUDGE_FINE}` },
                  { label: '▶', delta: NUDGE_FINE, title: `Nudge +${NUDGE_FINE}` },
                  { label: '▶▶', delta: NUDGE_COARSE, title: `Nudge +${NUDGE_COARSE}` },
                ] as Array<{ label: string; delta: number; title: string }>
              ).map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  title={btn.title}
                  aria-label={btn.title}
                  onClick={() => nudgeSelectedBlock(btn.delta)}
                  className="min-w-[2.6rem] cursor-pointer rounded border-2 px-2.5 py-1 font-bold transition hover:bg-current/10 active:translate-y-px active:scale-95 sm:min-w-[2.9rem]"
                  style={{ borderColor: 'var(--accent-brass)', color: 'var(--accent-brass)' }}
                >
                  {btn.label}
                </button>
              ))}
              <button
                type="button"
                title="Remove block"
                aria-label="Remove block"
                onClick={removeSelectedBlock}
                className="min-w-[2.6rem] cursor-pointer rounded border-2 px-2.5 py-1 font-bold transition hover:opacity-85 active:scale-95"
                style={{
                  borderColor: 'var(--accent-terracotta)',
                  color: 'var(--accent-terracotta)',
                }}
              >
                ✕
              </button>
            </div>
          </div>
        ) : (
          <div className="tabular-mono pointer-events-none absolute bottom-2 left-1/2 w-[94%] -translate-x-1/2 text-center text-[10.5px] opacity-65 sm:text-[11px]">
            {replayActive && replayGhost
              ? `LIVE GHOST REPLAY · ${ghostName(replayGhost)} · ${replayGhost.blocks.length} BLOCKS · ${replayGhost.tiltDeg.toFixed(2)}°`
              : physics.isSolved
                ? playMode === 'creator-test'
                  ? 'SOLVER VERIFIED · READY TO PUBLISH TO COMMUNITY RIGS'
                  : ghostMode === 'precision' && community?.precisionLeader
                    ? `OVERLAY: u/${community.precisionLeader.username} · ${community.precisionLeader.tiltDeg.toFixed(2)}° TILT`
                    : ghostMode === 'overhang' && community?.wildestOverhang
                      ? `OVERLAY: u/${community.wildestOverhang.username} · +${community.wildestOverhang.overhang.toFixed(2)}m OVERHANG`
                      : ghostMode === 'all'
                        ? `OVERLAY: ${activeGhosts.length} VERIFIED COMMUNITY BLUEPRINTS`
                        : `${medalInfo.label}`
                : physics.isBalanced
                  ? `HOLDING ${isDeadLevel || beatingLeaderNow ? 'GOLD DEAD-LEVEL' : 'EQUILIBRIUM'} · ${(
                      HOLD_REQUIRED_SECONDS - physics.equilibriumSeconds
                    ).toFixed(1)}s`
                  : placed.length === 0
                    ? puzzle.kit && puzzle.kit !== 'standard'
                      ? `${KITS[puzzle.kit].name} · ${KITS[puzzle.kit].rule.toUpperCase()}`
                      : puzzle.fragileZone
                        ? `FRAGILE SPAN · MAX ${puzzle.fragileZone.maxMass}kg INSIDE THE TIMBER SEGMENT`
                        : puzzle.ballast
                      ? 'TAME THE ROLLING STEEL BALLAST · USE DMP TO DAMP SWAY'
                      : puzzle.noBuildZones?.length
                        ? 'BRIDGE OVER NO-BUILD WITH CEDAR · COUNTERWEIGHT TO CENTER BUBBLE'
                        : 'DRAG BLOCKS ONTO BEAM · REACH TARGET · CENTER THE BUBBLE'
                    : `TILT ${absTilt.toFixed(2)}° · TAP ANY BLOCK FOR PRECISION NUDGE`}
          </div>
        )}

        {/* Inspect Ghost label + tap-to-clear chip */}
        {inspectGhost && !replayActive && (
          <div className="absolute bottom-8 left-1/2 z-20 flex max-w-[94%] -translate-x-1/2 items-center gap-1.5 rounded-full border px-2.5 py-1 shadow-md"
            style={{
              borderColor: 'var(--accent-brass)',
              color: 'var(--accent-brass)',
              backgroundColor: 'var(--paper-surface)',
            }}
          >
            <span className="tabular-mono min-w-0 truncate text-[9.5px] font-bold sm:text-[10px]">
              GHOST: {ghostName(inspectGhost)} {'\u00B7'} {inspectGhost.tiltDeg.toFixed(2)}
              {'\u00B0'} {'\u00B7'} {getEntryMassKg(inspectGhost).toFixed(1)} kg
            </span>
            <button
              type="button"
              onClick={() => setInspectGhost(null)}
              className="tabular-mono shrink-0 cursor-pointer rounded border px-1.5 py-0.5 text-[9px] font-bold transition hover:opacity-90"
              style={{ borderColor: 'var(--accent-gold)', color: 'var(--accent-gold)' }}
            >
              CLEAR GHOST {'\u2715'}
            </button>
          </div>
        )}

        {/* End-State Receipt Modal (Uses Frozen certifiedTiltDeg + ▶ WATCH #1 Replay) */}
        {showReceipt && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div
              className="max-h-full w-full max-w-sm overflow-y-auto rounded-lg border border-current/25 p-5 shadow-2xl"
              style={{ backgroundColor: 'var(--paper-bg)', color: 'var(--ink-primary)' }}
            >
              {playMode === 'creator-test' ? (
                <>
                  <div className="flex items-start justify-between border-b border-current/15 pb-3">
                    <div>
                      <div className="tabular-mono text-[10px] tracking-[0.2em] opacity-60">
                        SOLVER PROOF VERIFIED
                      </div>
                      <h2 className="tabular-mono mt-0.5 text-base font-bold">{puzzle.title}</h2>
                    </div>
                    <span
                      className="stamp-slam tabular-mono rounded border-2 px-2 py-0.5 text-xs font-bold"
                      style={{
                        borderColor: 'var(--accent-emerald)',
                        color: 'var(--accent-emerald)',
                      }}
                    >
                      VALID
                    </span>
                  </div>

                  <p className="mt-3 text-xs opacity-80">
                    You balanced your own rig at <strong>{receiptTilt.toFixed(2)}°</strong> using{' '}
                    <strong>{placed.length} blocks</strong>. Publish it to the Community Rigs queue
                    so other architects can play and upvote it.
                  </p>

                  <button
                    type="button"
                    disabled={publishStatus === 'publishing' || publishStatus === 'published'}
                    onClick={() => void handlePublishCustomRig()}
                    className="tabular-mono mt-4 w-full cursor-pointer rounded py-2.5 text-xs font-bold tracking-[0.12em] text-white transition hover:opacity-90 disabled:cursor-default disabled:opacity-80"
                    style={{
                      backgroundColor:
                        publishStatus === 'published'
                          ? 'var(--accent-emerald)'
                          : 'var(--accent-brass)',
                    }}
                  >
                    {publishStatus === 'publishing'
                      ? 'VERIFYING & PUBLISHING...'
                      : publishStatus === 'published'
                        ? '✓ PUBLISHED TO COMMUNITY RIGS'
                        : 'PUBLISH VERIFIED RIG'}
                  </button>

                  {publishMessage && (
                    <div className="tabular-mono mt-2 text-center text-[10px] opacity-80">
                      {publishMessage}
                    </div>
                  )}

                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowReceipt(false);
                        openStudio('browse');
                      }}
                      className="tabular-mono flex-1 cursor-pointer rounded border border-current/25 py-2 text-xs font-semibold transition hover:bg-current/10"
                    >
                      BROWSE RIGS
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowReceipt(false);
                        setPlayMode('daily');
                      }}
                      className="tabular-mono flex-1 cursor-pointer rounded border border-current/25 py-2 text-xs font-semibold transition hover:bg-current/10"
                    >
                      BACK TO DAILY
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {globalStats && globalStats.recentFeed.length > 0 && (
                    <div className="mb-2.5">
                      <LiveTicker feed={globalStats.recentFeed} />
                    </div>
                  )}
                  <div className="flex items-start justify-between border-b border-current/15 pb-3">
                    <div>
                      <div className="tabular-mono text-[10px] tracking-[0.2em] opacity-60">
                        {playMode === 'daily'
                          ? 'BLUEPRINT CERTIFIED'
                          : playMode === 'practice'
                            ? 'PRACTICE RIG CLEARED · NOT ON LEADERBOARD'
                            : 'COMMUNITY RIG SOLVED'}
                      </div>
                      <h2 className="tabular-mono mt-0.5 text-base font-bold">
                        {playMode === 'daily'
                          ? `DAY #${String(puzzle.dayNumber).padStart(2, '0')} · ${puzzle.title}`
                          : puzzle.title}
                      </h2>
                    </div>
                    <span
                      className="stamp-slam tabular-mono rounded border-2 px-2 py-0.5 text-[11px] font-bold tracking-wider"
                      style={{
                        borderColor: medalInfo.accentVar,
                        color: medalInfo.accentVar,
                      }}
                    >
                      {submitting ? 'SYNCING' : medalInfo.shortLabel}
                    </span>
                  </div>

                  <div className="my-3 grid grid-cols-3 gap-2 text-center">
                    <div className="rounded border border-current/15 p-2">
                      <div className="tabular-mono text-[10px] opacity-60">FINAL TILT</div>
                      <div
                        className="tabular-mono mt-0.5 text-base font-bold"
                        style={{ color: medalInfo.accentVar }}
                      >
                        {receiptTilt.toFixed(2)}°
                      </div>
                    </div>
                    <div className="rounded border border-current/15 p-2">
                      <div className="tabular-mono text-[10px] opacity-60">STREAK</div>
                      <div
                        className="tabular-mono mt-0.5 text-base font-bold"
                        style={{ color: 'var(--accent-brass)' }}
                      >
                        {Math.max(1, streak.current)}D
                      </div>
                    </div>
                    <div className="rounded border border-current/15 p-2">
                      <div className="tabular-mono text-[10px] opacity-60">
                        {playMode === 'daily' ? 'RANK' : 'TIME'}
                      </div>
                      <div className="tabular-mono mt-0.5 text-base font-bold">
                        {playMode === 'daily' && rank && community
                          ? `#${rank}/${community.totalSolvers}`
                          : `${elapsedSec}s`}
                      </div>
                    </div>
                  </div>

                  <div className="tabular-mono mb-2.5 flex items-center justify-between rounded border border-current/15 px-3 py-1.5 text-xs">
                    <span className="opacity-70">
                      {placed.length}/{puzzle.inventory.length} BLOCKS · {receiptMassKg.toFixed(1)}kg ·{' '}
                      {elapsedSec}s
                    </span>
                    <span className="font-bold">
                      {playMode === 'daily' && percentile
                        ? `TOP ${percentile}% · +${overhangValue.toFixed(1)}m`
                        : `OVERHANG +${overhangValue.toFixed(2)}m`}
                    </span>
                  </div>

                  {playMode === 'daily' && isFeatherRecord && (
                    <div
                      className="stamp-slam tabular-mono mb-2.5 rounded border-2 px-2.5 py-1 text-center text-[11px] font-bold tracking-wide"
                      style={{
                        borderColor: 'var(--accent-gold)',
                        color: 'var(--accent-gold)',
                        backgroundColor: 'var(--paper-surface)',
                      }}
                    >
                      {formatFeatherBadge(receiptMassKg)}
                    </div>
                  )}

                  <div
                    className="mb-2.5 rounded border border-current/15 px-2.5 py-1.5 text-center text-[11px] italic leading-snug"
                    style={{ backgroundColor: 'var(--paper-surface)' }}
                  >
                    &ldquo;{newtonVerdict}&rdquo;
                    <span className="tabular-mono ml-1 text-[9px] not-italic opacity-60">
                      {'\u2014'} SIR ISAAC NEWTON
                    </span>
                  </div>

                  {medalInfo.nextHint && (
                    <div
                      className="tabular-mono mb-2.5 rounded border border-dashed px-2.5 py-1.5 text-center text-[10px] opacity-85"
                      style={{ borderColor: 'var(--accent-gold)' }}
                    >
                      {medalInfo.nextHint}
                    </div>
                  )}

                  {flairAwarded && (
                    <div
                      className="tabular-mono mb-2.5 rounded border px-2.5 py-1 text-center text-[10px] font-semibold"
                      style={{
                        borderColor: 'var(--accent-emerald)',
                        color: 'var(--accent-emerald)',
                      }}
                    >
                      FLAIR AWARDED · {flairAwarded}
                    </div>
                  )}

                  {playMode === 'daily' && duelVictory && (
                    <div
                      className="stamp-slam tabular-mono mb-2.5 rounded border-2 px-2.5 py-1.5 text-center text-[11px] font-bold tracking-wide"
                      style={{
                        borderColor: 'var(--accent-gold)',
                        color: 'var(--accent-gold)',
                        backgroundColor: 'var(--paper-surface)',
                      }}
                    >
                      ⚔️ VICTORY OVER {duelVictory.isPar ? duelVictory.username : `u/${duelVictory.username}`}{' '}
                      (-{duelVictory.delta.toFixed(2)}°)
                    </div>
                  )}

                  {globalStats && (
                    <div className="mb-2.5">
                      <GlobalCounterStrip stats={globalStats} />
                    </div>
                  )}
                  {playMode === 'daily' && dayOffset === 0 && punchSlots.length > 0 && (
                    <PunchCardStrip slots={punchSlots} />
                  )}

                  {playMode === 'daily' && dayOffset === 0 && nextRig && (
                    <div
                      className="tabular-mono mb-2.5 flex flex-col gap-1.5 rounded border border-current/15 px-2 py-1.5 text-[10px]"
                      style={{ backgroundColor: 'var(--paper-surface)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate font-semibold opacity-90">
                          NEXT RIG: {nextRig.mechanic} · UNLOCKS IN{' '}
                          <span style={{ color: 'var(--accent-brass)' }}>
                            {nowMs === 0 ? '--:--:--' : formatCountdown(nextRig.nextUtcResetMs - nowMs)}
                          </span>
                        </span>
                        <button
                          type="button"
                          disabled={joinStatus === 'joining' || joinStatus === 'joined'}
                          onClick={() => void handleJoinSubreddit()}
                          className="shrink-0 cursor-pointer rounded border px-2 py-0.5 text-[10px] font-bold transition hover:opacity-90 disabled:cursor-default"
                          style={{
                            borderColor:
                              joinStatus === 'joined'
                                ? 'var(--accent-emerald)'
                                : 'var(--accent-brass)',
                            color:
                              joinStatus === 'joined'
                                ? 'var(--accent-emerald)'
                                : 'var(--accent-brass)',
                          }}
                        >
                          {joinStatus === 'joined'
                            ? '✓ JOINED'
                            : joinStatus === 'joining'
                              ? 'JOINING...'
                              : joinStatus === 'error'
                                ? 'RETRY JOIN'
                                : `+ JOIN r/${subredditLabel}`}
                        </button>
                      </div>
                    </div>
                  )}

                  {playMode === 'daily' && (
                    <>
                      <div className="mb-1.5 flex justify-center">
                        <span
                          className="tabular-mono max-w-full truncate rounded-full border px-2.5 py-0.5 text-[9.5px] font-bold tracking-[0.12em]"
                          style={{
                            borderColor: 'var(--accent-brass)',
                            color: 'var(--accent-brass)',
                            backgroundColor: 'var(--paper-surface)',
                          }}
                        >
                          BEAT MY RIG · CHALLENGE THREAD
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={shareStatus === 'posting' || shareStatus === 'shared'}
                        onClick={() => void handleShareComment()}
                        className="tabular-mono mb-2 w-full cursor-pointer rounded py-2.5 text-xs font-bold tracking-[0.12em] text-white transition hover:opacity-90 disabled:cursor-default disabled:opacity-80"
                        style={{
                          backgroundColor:
                            shareStatus === 'shared'
                              ? 'var(--accent-emerald)'
                              : 'var(--accent-brass)',
                        }}
                      >
                        {shareStatus === 'posting'
                          ? 'POSTING BLUEPRINT...'
                          : shareStatus === 'shared'
                            ? '✓ BLUEPRINT POSTED TO COMMENTS'
                            : 'POST BLUEPRINT TO COMMENTS'}
                      </button>

                      {shareNote && (
                        <div className="tabular-mono mb-2 text-center text-[10px] opacity-75">
                          {shareNote}
                        </div>
                      )}

                      {leader && (
                        <button
                          type="button"
                          onClick={startLeaderReplay}
                          className="tabular-mono mb-2 w-full cursor-pointer rounded border py-2 text-xs font-bold tracking-[0.1em] transition hover:opacity-90"
                          style={{
                            borderColor: 'var(--accent-emerald)',
                            color: 'var(--accent-emerald)',
                          }}
                        >
                          ▶ WATCH {community?.precisionLeader ? '#1 ' : ''}REPLAY ({ghostName(leader)} ·{' '}
                          {leader.tiltDeg.toFixed(2)}°)
                        </button>
                      )}
                    </>
                  )}

                  {playMode === 'daily' && parGhosts.length > 0 && (
                    <div
                      className="mb-2 rounded border px-2 py-1.5"
                      style={{ borderColor: 'var(--accent-brass)', backgroundColor: 'var(--paper-surface)' }}
                    >
                      <div
                        className="tabular-mono mb-1 flex items-center justify-between text-[9px] font-bold tracking-[0.16em]"
                        style={{ color: 'var(--accent-brass)' }}
                      >
                        <span>MASTER ARCHITECT PAR · ALWAYS ON</span>
                        <span className="opacity-70">STAFF GHOSTS</span>
                      </div>
                      <ul>
                        {parGhosts.map((ghost) => (
                          <li
                            key={ghost.username}
                            className="flex items-center gap-1.5 border-b border-current/10 py-1 text-[10px] last:border-b-0"
                          >
                            {renderParBadge(ghost.parTier ?? 'bronze')}
                            <span className="tabular-mono min-w-0 flex-1 truncate font-bold">
                              {ghost.username}
                              <span className="ml-1 font-semibold opacity-60">
                                {ghost.parLabel} · ~{ghost.tiltDeg.toFixed(2)}°
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => startGhostReplay(ghost)}
                              className="tabular-mono cursor-pointer rounded border px-1.5 py-0.5 text-[9.5px] font-bold transition hover:opacity-90"
                              style={{ borderColor: 'var(--accent-emerald)', color: 'var(--accent-emerald)' }}
                            >
                              ▶ WATCH
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleInspectGhost(ghost)}
                              aria-pressed={inspectGhost?.username === ghost.username}
                              aria-label={`Inspect ${ghost.username} ghost on the beam`}
                              title="Inspect: project this blueprint on the beam"
                              className="tabular-mono cursor-pointer rounded border px-1.5 py-0.5 text-[9.5px] font-bold transition hover:opacity-90"
                              style={{
                                borderColor: 'var(--accent-brass)',
                                color: 'var(--accent-brass)',
                                backgroundColor:
                                  inspectGhost?.username === ghost.username ? 'var(--paper-surface)' : 'transparent',
                              }}
                            >
                              {inspectGhost?.username === ghost.username ? '\u2715' : '\u25CE'}
                            </button>
                            <button
                              type="button"
                              onClick={() => beginDuel(ghost)}
                              className="tabular-mono cursor-pointer rounded border px-1.5 py-0.5 text-[9.5px] font-bold transition hover:opacity-90"
                              style={{ borderColor: 'var(--accent-gold)', color: 'var(--accent-gold)' }}
                            >
                              ⚔ DUEL
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {playMode === 'daily' && community && community.sampleGhosts.length > 0 && (
                    <div className="mb-2">
                      <button
                        type="button"
                        onClick={() => setLeaderboardOpen((v) => !v)}
                        className="tabular-mono flex w-full cursor-pointer items-center justify-between rounded border-2 px-2.5 py-1.5 text-[10.5px] font-bold tracking-[0.06em] transition hover:opacity-90"
                        style={{
                          borderColor: 'var(--accent-brass)',
                          color: 'var(--accent-brass)',
                          backgroundColor: 'var(--paper-surface)',
                        }}
                        aria-expanded={leaderboardOpen}
                      >
                        <span>
                          ⚔️ DUEL ANY ARCHITECT (TOP {Math.min(12, community.sampleGhosts.length)})
                        </span>
                        <span>{leaderboardOpen ? '▴' : '▾'}</span>
                      </button>
                      {leaderboardOpen && (
                        <div className="mt-1">
                          <div
                            role="tablist"
                            aria-label="Leaderboard crown"
                            className="tabular-mono mb-1 grid grid-cols-2 gap-1 text-[9.5px] font-bold tracking-[0.06em]"
                          >
                            {boardTabs.map((tab) => {
                              const active = leaderboardTab === tab.id;
                              return (
                                <button
                                  key={tab.id}
                                  type="button"
                                  role="tab"
                                  aria-selected={active}
                                  onClick={() => setLeaderboardTab(tab.id)}
                                  className="cursor-pointer truncate rounded border px-1.5 py-1 transition hover:opacity-90"
                                  style={{
                                    borderColor: 'var(--accent-brass)',
                                    color: active ? '#fff' : 'var(--accent-brass)',
                                    backgroundColor: active ? 'var(--accent-brass)' : 'transparent',
                                  }}
                                >
                                  {tab.label}
                                </button>
                              );
                            })}
                          </div>
                          {leaderboardTab === 'feather' && featherLeader && (
                            <div
                              className="tabular-mono mb-1 truncate rounded border px-2 py-0.5 text-center text-[9.5px] font-bold"
                              style={{ borderColor: 'var(--accent-gold)', color: 'var(--accent-gold)' }}
                            >
                              {formatFeatherBadge(getEntryMassKg(featherLeader))} · {ghostName(featherLeader)}
                            </div>
                          )}
                          <ul className="max-h-72 overflow-y-auto rounded border border-current/15">
                            {boardRows.map((ghost, idx) => {
                              const isSelf =
                                Boolean(context.username) &&
                                ghost.username.toLowerCase() === context.username?.toLowerCase();
                              const ribbon = idx < 3 ? PODIUM_RIBBONS[idx] : undefined;
                              const massKg = getEntryMassKg(ghost);
                              const inspecting = inspectGhost?.username === ghost.username;
                              const holdsFeather = featherLeader?.username === ghost.username;
                              return (
                                <li key={ghost.username} className="border-b border-current/10 last:border-b-0">
                                  <div className="flex items-stretch">
                                    <button
                                      type="button"
                                      disabled={isSelf}
                                      onClick={() => beginDuel(ghost)}
                                      title={isSelf ? 'This is you' : `Duel u/${ghost.username}`}
                                      className="tabular-mono flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 px-2 py-1 text-left text-[10.5px] transition hover:bg-current/10 disabled:cursor-default disabled:hover:bg-transparent"
                                    >
                                      {ribbon ? (
                                        <span
                                          className="w-7 shrink-0 rounded-sm px-1 py-px text-center text-[8.5px] font-extrabold"
                                          style={{ backgroundColor: ribbon.bg, color: ribbon.fg }}
                                        >
                                          {ribbon.label}
                                        </span>
                                      ) : (
                                        <span className="w-7 shrink-0 text-center opacity-60">#{idx + 1}</span>
                                      )}
                                      <PlayerAvatar
                                        name={ghost.username}
                                        url={ghost.isPar ? undefined : ghost.snoovatarUrl}
                                      />
                                      <span className="min-w-0 flex-1 truncate font-semibold">
                                        {ghostName(ghost)}
                                        {holdsFeather && (
                                          <span title="Featherweight crown" className="ml-1">
                                            {'\u2696\uFE0F'}
                                          </span>
                                        )}
                                      </span>
                                      <span
                                        className="shrink-0 text-right"
                                        style={{
                                          color:
                                            leaderboardTab === 'feather'
                                              ? 'var(--accent-gold)'
                                              : 'var(--accent-emerald)',
                                        }}
                                      >
                                        {leaderboardTab === 'feather'
                                          ? `${massKg.toFixed(1)}kg`
                                          : `${ghost.tiltDeg.toFixed(2)}\u00B0`}
                                        <span className="block text-[8.5px] opacity-60">
                                          {leaderboardTab === 'feather'
                                            ? `${ghost.tiltDeg.toFixed(2)}\u00B0`
                                            : `${massKg.toFixed(1)}kg`}
                                        </span>
                                      </span>
                                      <span
                                        className="shrink-0 text-[9.5px] font-bold opacity-60"
                                        style={{ color: 'var(--accent-brass)' }}
                                      >
                                        {isSelf ? 'YOU' : '\u2694'}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => toggleInspectGhost(ghost)}
                                      aria-pressed={inspecting}
                                      title={inspecting ? 'Clear the ghost overlay' : 'Show this blueprint on the beam'}
                                      className="tabular-mono w-[4.25rem] shrink-0 cursor-pointer border-l border-current/10 px-1 text-[9px] font-bold tracking-[0.04em] transition hover:bg-current/10"
                                      style={{ color: inspecting ? 'var(--accent-gold)' : 'var(--accent-brass)' }}
                                    >
                                      {inspecting ? 'CLEAR \u2715' : '\u25CE INSPECT'}
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => toggleInspectGhost(ghost)}
                                    aria-label={`Inspect ${ghostName(ghost)} blueprint`}
                                    className={`block w-full cursor-pointer rounded-sm px-2.5 pb-1 transition hover:ring-1 hover:ring-inset hover:ring-[color:var(--accent-brass)] ${
                                      inspecting ? 'ring-1 ring-inset ring-[color:var(--accent-gold)]' : ''
                                    }`}
                                  >
                                    <MiniBlueprintSvg
                                      blocks={ghost.blocks}
                                      tiltDeg={ghost.tiltDeg}
                                      puzzle={puzzle}
                                      className="opacity-90"
                                    />
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleOptimize}
                      className="tabular-mono flex-1 cursor-pointer rounded border py-2 text-xs font-bold transition hover:opacity-90"
                      style={{
                        borderColor: 'var(--accent-gold)',
                        color: 'var(--accent-gold)',
                      }}
                    >
                      {playMode === 'daily' && leader ? 'DUEL #1 ↑' : 'OPTIMIZE ↑'}
                    </button>
                    {playMode === 'daily' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setGhostMode('all');
                            setShowReceipt(false);
                          }}
                          className="tabular-mono flex-1 cursor-pointer rounded border border-current/25 py-2 text-xs font-semibold transition hover:bg-current/10"
                        >
                          GHOSTS
                        </button>
                        <button
                          type="button"
                          onClick={() => setDayOffset((d) => d + 1)}
                          className="tabular-mono flex-1 cursor-pointer rounded border border-current/25 py-2 text-xs font-semibold transition hover:bg-current/10"
                        >
                          NEXT →
                        </button>
                      </>
                    ) : (
                      <>
                        {playMode === 'practice' && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowReceipt(false);
                              setPracticeIndex((i) => (i + 1) % PRACTICE_RIGS.length);
                            }}
                            className="tabular-mono flex-1 cursor-pointer rounded border border-current/25 py-2 text-xs font-semibold transition hover:bg-current/10"
                          >
                            NEXT RIG →
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setShowReceipt(false);
                            setActiveCommunityRig(null);
                            setPlayMode('daily');
                          }}
                          className="tabular-mono flex-1 cursor-pointer rounded border border-current/25 py-2 text-xs font-semibold transition hover:bg-current/10"
                        >
                          BACK TO DAILY
                        </button>
                      </>
                    )}
                  </div>

                  {(playMode === 'daily' || playMode === 'practice') && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowReceipt(false);
                        setLabOpen(true);
                      }}
                      className="tabular-mono mt-2 w-full cursor-pointer rounded border py-1.5 text-[10.5px] font-bold tracking-[0.12em] transition hover:opacity-90"
                      style={{ borderColor: 'var(--accent-brass)', color: 'var(--accent-brass)' }}
                    >
                      LAB / RIGS · PRACTICE ALL RIGS
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* LAB / RIGS: five curated showcase rigs, unranked */}
        {labOpen && (
          <div
            className="absolute inset-0 z-30 flex justify-end bg-black/45 backdrop-blur-xs"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) setLabOpen(false);
            }}
          >
            <aside
              aria-label="LAB / RIGS practice drawer"
              className="flex h-full w-full max-w-xs flex-col border-l-2 p-3 shadow-2xl"
              style={{
                backgroundColor: 'var(--paper-bg)',
                color: 'var(--ink-primary)',
                borderColor: 'var(--accent-brass)',
              }}
            >
              <div className="flex items-center justify-between border-b border-current/15 pb-2">
                <div>
                  <div className="tabular-mono text-xs font-bold tracking-[0.18em]">LAB / RIGS</div>
                  <div className="tabular-mono text-[9.5px] opacity-65">
                    PRACTICE ALL RIGS · NEVER AFFECTS TODAY&apos;S LEADERBOARD
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLabOpen(false)}
                  className="tabular-mono cursor-pointer rounded border border-current/20 px-2 py-0.5 text-[11px] hover:bg-current/10"
                >
                  CLOSE
                </button>
              </div>

              <ol className="mt-2.5 flex-1 space-y-2 overflow-y-auto pr-0.5">
                {PRACTICE_RIGS.map((rig, idx) => {
                  const active = playMode === 'practice' && practiceIndex === idx;
                  return (
                    <li
                      key={rig.id}
                      className="rounded border p-2"
                      style={{
                        borderColor: active ? 'var(--accent-emerald)' : 'var(--accent-brass)',
                        backgroundColor: 'var(--paper-surface)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="tabular-mono text-[11px] font-bold">
                          {idx + 1}. {rig.title.toUpperCase()}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setShowReceipt(false);
                            setLabOpen(false);
                            if (playMode === 'practice' && practiceIndex === idx) {
                              handleReset();
                            } else {
                              setPracticeIndex(idx);
                              setPlayMode('practice');
                            }
                            void telemetry
                              .interaction({ action: 'practice_rig', actionDetails: rig.id })
                              .catch(() => {});
                          }}
                          className="tabular-mono cursor-pointer rounded px-2.5 py-1 text-[10px] font-bold text-white transition hover:opacity-90"
                          style={{ backgroundColor: 'var(--accent-emerald)' }}
                        >
                          {active ? 'RESTART' : 'PLAY →'}
                        </button>
                      </div>
                      <p className="mt-1 text-[10.5px] leading-snug opacity-75">{rig.blurb}</p>
                    </li>
                  );
                })}
              </ol>

              {playMode !== 'daily' && (
                <button
                  type="button"
                  onClick={() => {
                    setLabOpen(false);
                    setActiveCommunityRig(null);
                    setPlayMode('daily');
                  }}
                  className="tabular-mono mt-2 w-full cursor-pointer rounded border py-2 text-[11px] font-bold transition hover:bg-current/10"
                  style={{ borderColor: 'var(--accent-brass)', color: 'var(--accent-brass)' }}
                >
                  ← BACK TO TODAY&apos;S RIG
                </button>
              )}
            </aside>
          </div>
        )}

        {/* Creator Studio & Community Rigs Modal */}
        {studioOpen && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-3 backdrop-blur-xs">
            <div
              className="flex max-h-[90%] w-full max-w-md flex-col rounded-lg border border-current/25 p-4 shadow-2xl"
              style={{ backgroundColor: 'var(--paper-bg)', color: 'var(--ink-primary)' }}
            >
              <div className="flex items-center justify-between border-b border-current/15 pb-2.5">
                <div className="tabular-mono text-xs font-bold tracking-[0.18em]">
                  CREATOR STUDIO
                </div>
                <button
                  type="button"
                  onClick={() => setStudioOpen(false)}
                  className="tabular-mono cursor-pointer rounded border border-current/20 px-2 py-0.5 text-[11px] hover:bg-current/10"
                >
                  CLOSE
                </button>
              </div>

              <div className="mt-3 flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setStudioTab('browse')}
                  className="tabular-mono flex-1 cursor-pointer rounded py-1.5 text-[11px] font-bold transition"
                  style={{
                    backgroundColor:
                      studioTab === 'browse' ? 'var(--accent-brass)' : 'var(--paper-surface)',
                    color: studioTab === 'browse' ? '#FFFFFF' : 'var(--ink-primary)',
                  }}
                >
                  COMMUNITY RIGS ({communityRigs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStudioTab('create')}
                  className="tabular-mono flex-1 cursor-pointer rounded py-1.5 text-[11px] font-bold transition"
                  style={{
                    backgroundColor:
                      studioTab === 'create' ? 'var(--accent-brass)' : 'var(--paper-surface)',
                    color: studioTab === 'create' ? '#FFFFFF' : 'var(--ink-primary)',
                  }}
                >
                  PROPOSE TOMORROW&apos;S RIG
                </button>
              </div>

              {studioTab === 'browse' ? (
                <div className="mt-3 flex-1 space-y-2 overflow-y-auto pr-1">
                  {loadingRigs ? (
                    <div className="tabular-mono py-8 text-center text-xs opacity-60">
                      LOADING COMMUNITY RIGS...
                    </div>
                  ) : communityRigs.length === 0 ? (
                    <div className="tabular-mono py-8 text-center text-xs opacity-60">
                      NO COMMUNITY RIGS YET — PROPOSE THE FIRST ONE!
                    </div>
                  ) : (
                    communityRigs.map((rig, idx) => (
                      <div
                        key={rig.id}
                        className="flex items-center justify-between gap-2 rounded border border-current/20 p-2.5"
                        style={{ backgroundColor: 'var(--paper-surface)' }}
                      >
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            disabled={votingRigId === rig.id}
                            onClick={() => void handleVoteRig(rig.id)}
                            className="tabular-mono flex min-w-[42px] cursor-pointer flex-col items-center rounded border px-1.5 py-1 text-[10px] font-bold transition hover:opacity-90 active:scale-95"
                            style={{
                              borderColor: rig.hasVoted ? 'var(--accent-gold)' : 'currentColor',
                              color: rig.hasVoted ? 'var(--accent-gold)' : 'var(--ink-primary)',
                              opacity: rig.hasVoted ? 1 : 0.72,
                            }}
                          >
                            <span>▲</span>
                            <span>{rig.votes ?? 1}</span>
                          </button>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="tabular-mono text-xs font-bold">{rig.title}</span>
                              {idx === 0 && (
                                <span
                                  className="tabular-mono rounded px-1.5 py-0.5 text-[8.5px] font-bold text-white"
                                  style={{ backgroundColor: 'var(--accent-gold)' }}
                                >
                                  COMMUNITY PICK
                                </span>
                              )}
                            </div>
                            <div className="tabular-mono mt-0.5 text-[10px] opacity-70">
                              by u/{rig.author} · Pier {rig.fixedLoadMass.toFixed(1)}kg · Verified{' '}
                              {rig.verifiedTiltDeg.toFixed(2)}°
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCommunityRig(rig);
                            setPlayMode('community');
                            setStudioOpen(false);
                          }}
                          className="tabular-mono cursor-pointer rounded px-3 py-1.5 text-[10px] font-bold text-white transition hover:opacity-90"
                          style={{ backgroundColor: 'var(--accent-emerald)' }}
                        >
                          PLAY →
                        </button>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="mt-3 space-y-2.5 overflow-y-auto pr-1 text-xs">
                  <div>
                    <label className="tabular-mono block text-[10px] opacity-70">RIG TITLE</label>
                    <input
                      type="text"
                      maxLength={28}
                      value={draftRig.title}
                      onChange={(e) => setDraftRig((r) => ({ ...r, title: e.target.value }))}
                      className="tabular-mono mt-1 w-full rounded border border-current/25 bg-transparent px-2.5 py-1.5 text-xs outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="tabular-mono flex justify-between text-[10px] opacity-70">
                        <span>FULCRUM</span>
                        <span>
                          {draftRig.pivotX >= 0 ? '+' : ''}
                          {draftRig.pivotX.toFixed(1)}m
                        </span>
                      </label>
                      <input
                        type="range"
                        min={-1.4}
                        max={1.4}
                        step={0.1}
                        value={draftRig.pivotX}
                        onChange={(e) =>
                          setDraftRig((r) => ({ ...r, pivotX: Number(e.target.value) }))
                        }
                        className="mt-1 w-full accent-amber-600"
                      />
                    </div>

                    <div>
                      <label className="tabular-mono flex justify-between text-[10px] opacity-70">
                        <span>TARGET SIDE</span>
                        <span>{draftRig.targetSide.toUpperCase()}</span>
                      </label>
                      <div className="mt-1 flex gap-1">
                        {(['left', 'right'] as const).map((side) => (
                          <button
                            key={side}
                            type="button"
                            onClick={() => setDraftRig((r) => ({ ...r, targetSide: side }))}
                            className="tabular-mono flex-1 cursor-pointer rounded border border-current/25 py-1 text-[10px] font-bold"
                            style={{
                              backgroundColor:
                                draftRig.targetSide === side
                                  ? 'var(--accent-brass)'
                                  : 'transparent',
                              color: draftRig.targetSide === side ? '#FFFFFF' : 'var(--ink-primary)',
                            }}
                          >
                            {side.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="tabular-mono flex justify-between text-[10px] opacity-70">
                        <span>PIER POS</span>
                        <span>
                          {draftRig.fixedLoadX >= 0 ? '+' : ''}
                          {draftRig.fixedLoadX.toFixed(1)}m
                        </span>
                      </label>
                      <input
                        type="range"
                        min={-4.0}
                        max={4.0}
                        step={0.1}
                        value={draftRig.fixedLoadX}
                        onChange={(e) =>
                          setDraftRig((r) => ({ ...r, fixedLoadX: Number(e.target.value) }))
                        }
                        className="mt-1 w-full accent-amber-600"
                      />
                    </div>

                    <div>
                      <label className="tabular-mono flex justify-between text-[10px] opacity-70">
                        <span>PIER MASS</span>
                        <span>{draftRig.fixedLoadMass.toFixed(1)}kg</span>
                      </label>
                      <input
                        type="range"
                        min={1.2}
                        max={4.2}
                        step={0.1}
                        value={draftRig.fixedLoadMass}
                        onChange={(e) =>
                          setDraftRig((r) => ({ ...r, fixedLoadMass: Number(e.target.value) }))
                        }
                        className="mt-1 w-full accent-amber-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="tabular-mono flex justify-between text-[10px] opacity-70">
                      <span>OVERHANG TARGET DISTANCE</span>
                      <span>{draftRig.targetDist.toFixed(1)}m</span>
                    </label>
                    <input
                      type="range"
                      min={3.0}
                      max={4.1}
                      step={0.1}
                      value={draftRig.targetDist}
                      onChange={(e) =>
                        setDraftRig((r) => ({ ...r, targetDist: Number(e.target.value) }))
                      }
                      className="mt-1 w-full accent-amber-600"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setPlayMode('creator-test');
                      setStudioOpen(false);
                    }}
                    className="tabular-mono mt-1 w-full cursor-pointer rounded py-2.5 text-xs font-bold tracking-[0.12em] text-white transition hover:opacity-90"
                    style={{ backgroundColor: 'var(--accent-emerald)' }}
                  >
                    TEST &amp; VERIFY ON BOARD →
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Bottom Material Dock */}
      <footer
        className="border-t border-current/15 px-3 py-2.5"
        style={{ backgroundColor: 'var(--paper-surface)' }}
      >
        {kitBadge && (
          <div
            className="tabular-mono mb-1.5 text-center text-[9.5px] font-bold tracking-[0.1em] sm:text-[10px]"
            style={{ color: 'var(--accent-terracotta)' }}
          >
            TODAY&apos;S KIT · {kitBadge}
            {puzzle.kit && puzzle.kit !== 'standard' ? ` · ${KITS[puzzle.kit].rule.toUpperCase()}` : ''}
          </div>
        )}
        <div className="mx-auto flex max-w-3xl items-center justify-center gap-2 sm:gap-3">
          {MATERIAL_ORDER.map((material) => {
            const item = puzzle.inventory.find((i) => i.material === material);
            const spec = MATERIALS[material];
            if (!item) {
              const kitName = puzzle.kit ? KITS[puzzle.kit].name : 'TODAY\'S KIT';
              return (
                <div
                  key={material}
                  role="img"
                  aria-label={`${spec.name} locked by ${kitName}`}
                  title={`${spec.shortLabel} locked · ${kitName}`}
                  className="relative flex flex-1 cursor-not-allowed flex-col items-center rounded border border-dashed border-current/20 px-2 py-1.5 opacity-45"
                  style={{ backgroundColor: 'transparent' }}
                >
                  <span
                    className="absolute -top-1.5 -right-1 flex h-4 w-4 items-center justify-center rounded-full border"
                    style={{
                      backgroundColor: 'var(--paper-surface)',
                      borderColor: 'var(--accent-terracotta)',
                    }}
                  >
                    <svg width={10} height={10} viewBox="0 0 12 12" aria-hidden="true">
                      <rect x={2} y={5.2} width={8} height={6} rx={1.2} fill="var(--accent-terracotta)" />
                      <path
                        d="M3.8,5.4 V3.8 a2.2,2.2 0 0 1 4.4,0 V5.4"
                        fill="none"
                        stroke="var(--accent-terracotta)"
                        strokeWidth={1.4}
                      />
                    </svg>
                  </span>
                  <div
                    className="mb-1 h-3 rounded-xs border border-dashed"
                    style={{
                      width: `${Math.min(64, Math.round(spec.width * 34))}px`,
                      borderColor: 'currentColor',
                      filter: 'grayscale(1)',
                    }}
                  />
                  <div className="tabular-mono text-[11px] font-bold line-through decoration-1">
                    {spec.shortLabel}
                  </div>
                  <div className="tabular-mono hidden text-[9px] font-bold sm:block" style={{ color: 'var(--accent-terracotta)' }}>
                    LOCKED
                  </div>
                </div>
              );
            }
            const isPlaced = placedIds.has(item.id);
            const dockDisabled = isPlaced || physics.isSolved || showNewtonIntro || replayActive;
            return (
              <button
                key={item.id}
                type="button"
                disabled={dockDisabled}
                onPointerDown={(e) => {
                  if (dockDisabled) return;
                  e.preventDefault();
                  startDrag(item.id, item.material, e.clientX, e.clientY, e.pointerType);
                }}
                className={`flex flex-1 flex-col items-center rounded border px-2 py-1.5 transition ${
                  dockDisabled
                    ? 'cursor-not-allowed border-current/10 opacity-35'
                    : 'cursor-grab border-current/25 hover:-translate-y-0.5 active:cursor-grabbing'
                }`}
                style={{
                  backgroundColor: dockDisabled
                    ? 'transparent'
                    : darkMode
                      ? 'rgba(255,255,255,0.03)'
                      : 'rgba(255,255,255,0.55)',
                }}
              >
                <div
                  className="mb-1 h-3 rounded-xs border"
                  style={{
                    width: `${Math.min(64, Math.round(spec.width * 34))}px`,
                    backgroundColor: darkMode ? spec.fillDark : spec.fillLight,
                    borderColor: darkMode ? spec.strokeDark : spec.strokeLight,
                  }}
                />
                <div className="tabular-mono text-[11px] font-bold">
                  {spec.shortLabel} · {spec.mass}kg
                </div>
                <div className="hidden text-[10px] opacity-65 sm:block">{spec.trait}</div>
              </button>
            );
          })}
        </div>
      </footer>
    </div>
  );
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <CantileverGame />
    </StrictMode>
  );
}

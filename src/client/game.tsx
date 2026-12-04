import './index.css';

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
import {
  type CommunityInsight,
  type CommunityRig,
  type CommunitySummary,
  type CreateRigResponse,
  type DailyStateResponse,
  type GhostBlueprint,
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
  createInitialPhysicsState,
  type DailyPuzzle,
  FIXED_DT,
  generateDailyPuzzle,
  getMaxOverhang,
  getMedalInfo,
  getUtcDateKey,
  GOLD_TOLERANCE_DEG,
  HOLD_REQUIRED_SECONDS,
  MATERIALS,
  type MaterialType,
  type PhysicsState,
  type PlacedBlock,
  resolveBlockPlacement,
  stepBlockSlip,
  stepPhysics,
} from '../shared/physics';
import { soundEngine } from './audio';
import {
  getNewtonChallengeLine,
  getNewtonWinLine,
  NewtonCornerQuip,
  NewtonIntroModal,
  type NewtonMood,
} from './NewtonChalk';

const VIEW_W = 800;
const VIEW_H = 400;
const PX_PER_M = 64;
const PIVOT_SCREEN_Y = 236;
const BEAM_THICKNESS_PX = 16;

type GhostOverlayMode = 'off' | 'all' | 'precision' | 'overhang';
type PlayMode = 'daily' | 'community' | 'creator-test';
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
}

interface SnapFx {
  id: number;
  xMeters: number;
  tier: 0 | 1;
  isMagLock?: boolean;
  material?: MaterialType | undefined;
}

interface FallingBlock {
  id: string;
  material: MaterialType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  life: number;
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
    const base = generateDailyPuzzle(activeDateKey);
    if (dayOffset === 0 && featuredDailyRig) {
      return promotedRigToPuzzle(featuredDailyRig, baseDateKey, base.dayNumber);
    }
    return base;
  }, [
    playMode,
    activeCommunityRig,
    draftRig,
    dayOffset,
    featuredDailyRig,
    baseDateKey,
    activeDateKey,
  ]);

  const [darkMode, setDarkMode] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
  );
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
  const [fallingBlocks, setFallingBlocks] = useState<FallingBlock[]>([]);
  const [tumbleToast, setTumbleToast] = useState<string | null>(null);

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
  const [duelVictory, setDuelVictory] = useState<{ username: string; delta: number } | null>(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [nextRig, setNextRig] = useState<NextRigPreview | null>(null);
  const [punchCard, setPunchCard] = useState<PunchCardSlot[]>([]);
  const [insight, setInsight] = useState<CommunityInsight | null>(null);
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

  // Mirror latest render values into refs for the rAF loop and pointer handlers
  useLayoutEffect(() => {
    placedRef.current = placed;
    puzzleRef.current = puzzle;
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
    setTumbleToast(null);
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
          if (data.userSolution) {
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
  }, [puzzle, playMode, dayOffset, speakNewton, clearReplayTimers]);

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
          if (data.punchCard && dayOffsetRef.current === 0) setPunchCard(data.punchCard);
          if (data.insight) setInsight(data.insight);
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
  const startLeaderReplay = useCallback(() => {
    const leader = community?.precisionLeader;
    if (!leader || leader.blocks.length === 0) return;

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
        `u/${leader.username} locked ${leader.tiltDeg.toFixed(2)}°. Hit BEAT #1 to take the crown.`,
        'challenge',
        5500
      );
    }, 320 + ordered.length * stepDelayMs + 1650);
    replayTimersRef.current.push(finishTid);
  }, [community, clearReplayTimers, triggerSnapFx, triggerDropAnim, speakNewton]);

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
        setDuelTarget(null);
        setDuelVictory(null);
        setOptimizeLeaderVisible(Boolean(community?.precisionLeader));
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

      // Advance tumbling debris particles smoothly
      setFallingBlocks((prev) => {
        if (prev.length === 0) return prev;
        const next: FallingBlock[] = [];
        for (const f of prev) {
          const life = f.life - frameDelta;
          if (life <= 0 || f.y > VIEW_H + 80) continue;
          next.push({
            ...f,
            x: f.x + f.vx * frameDelta,
            y: f.y + f.vy * frameDelta,
            vy: f.vy + 780 * frameDelta,
            rot: f.rot + f.vrot * frameDelta,
            life,
          });
        }
        return next;
      });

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
              const pScreenX = VIEW_W / 2 + curPuzzle.pivotX * PX_PER_M;
              const rad = (next.angleDeg * Math.PI) / 180;
              const cosT = Math.cos(rad);
              const sinT = Math.sin(rad);

              const spawned: FallingBlock[] = [];
              for (const item of slip.slippedOut) {
                const spec = MATERIALS[item.block.material];
                const localX = (item.block.x - curPuzzle.pivotX) * PX_PER_M;
                const localY =
                  -BEAM_THICKNESS_PX / 2 -
                  (spec.height * PX_PER_M) / 2 -
                  (item.block.tier === 1 ? 0.48 * PX_PER_M : 0);

                spawned.push({
                  id: `${item.block.blockId}-${wallNow}-${Math.random()}`,
                  material: item.block.material,
                  x: pScreenX + localX * cosT - localY * sinT,
                  y: PIVOT_SCREEN_Y + localX * sinT + localY * cosT,
                  vx: item.dir * 165,
                  vy: 45,
                  rot: next.angleDeg,
                  vrot: item.dir * 230,
                  life: 1.4,
                });

                soundEngine.playTumble(item.block.material);
                if (playModeRef.current === 'daily') {
                  // Fire-and-forget community "where Redditors failed" telemetry
                  void fetch('/api/telemetry/tip', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      dayKey: curPuzzle.dateKey,
                      side: item.dir > 0 ? 'right' : 'left',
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
              setDuelVictory({ username: foeName, delta: Number((foeTilt - lockedTilt).toFixed(2)) });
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

  const nudgeSelectedBlock = useCallback(
    (direction: -1 | 1) => {
      if (!selectedBlockId || physics.isSolved || studioOpen || showNewtonIntro || replayActive) return;
      const current = placedRef.current.find((b) => b.blockId === selectedBlockId);
      if (!current) return;

      const step = MATERIALS[current.material].snapStep;
      const candidate = resolveBlockPlacement(
        puzzleRef.current,
        placedRef.current,
        current.blockId,
        current.material,
        current.x + direction * step
      );
      if (candidate && (candidate.x !== current.x || candidate.tier !== current.tier)) {
        clearOptimizeWait();
        placedTimestampsRef.current[candidate.blockId] = Date.now();
        slipTimersRef.current[candidate.blockId] = 0;
        setPlaced((prev) => prev.map((b) => (b.blockId === candidate.blockId ? candidate : b)));
        soundEngine.playNudge(step < 0.1);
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
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nudgeSelectedBlock(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nudgeSelectedBlock(1);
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
      const preview = isOverBeam
        ? resolveBlockPlacement(puzzle, placed, blockId, material, beamX)
        : null;
      setSelectedBlockId(blockId);
      setDrag({ touch: isTouch, blockId, material, pointerX: pt.x, pointerY: pt.y, preview });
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
        const preview = isOverBeam
          ? resolveBlockPlacement(
              puzzleRef.current,
              placedRef.current,
              prev.blockId,
              prev.material,
              beamX
            )
          : null;
        return { ...prev, pointerX: pt.x, pointerY: pt.y, preview };
      });
    };

    const handleUp = () => {
      setDrag((currentDrag) => {
        if (!currentDrag) return null;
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
  ]);

  const handleReset = () => {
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
    setTumbleToast(null);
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
    const hasDailyLeader = playMode === 'daily' && Boolean(target ?? community?.precisionLeader);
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
          ...(duelVictory ? { duelVictory } : {}),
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

  const leader = community?.precisionLeader ?? null;
  // Duel opponent: any chosen architect, otherwise the #1 precision leader
  const duelFoe = duelTarget ?? leader;
  const duelFoeIsLeader = Boolean(duelFoe && leader && duelFoe.username === leader.username);
  const duelFoeTilt = duelFoe?.tiltDeg ?? null;
  const duelFoeName = duelFoe?.username ?? null;
  useEffect(() => {
    leaderTiltRef.current = duelFoeTilt;
    duelFoeNameRef.current = duelFoeName;
  }, [duelFoeTilt, duelFoeName]);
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
            onClick={() => setDarkMode((d) => !d)}
            title="Toggle drafting theme"
            className="tabular-mono cursor-pointer rounded border border-current/25 px-2 py-1 text-xs transition hover:bg-current/10"
          >
            {darkMode ? 'LIGHT' : 'DARK'}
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
        {replayActive && leader && (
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
                  ? `#1 u/${leader.username} · ${leader.tiltDeg.toFixed(2)}°`
                  : `REPLAYING #1 u/${leader.username} · ${replayStep}/${replayTotal}`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={startLeaderReplay}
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
                BEAT #1 ↑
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
                {duelFoeIsLeader && !duelTarget ? '#1 ' : 'DUEL '}u/{duelFoe.username} ·{' '}
                {duelFoe.tiltDeg.toFixed(2)}°
              </span>
              <span
                className={beatingLeaderNow ? 'target-pulse' : undefined}
                style={{
                  color: beatingLeaderNow ? 'var(--accent-gold)' : 'var(--ink-primary)',
                }}
              >
                {beatingLeaderNow
                  ? `⚡ BEATING ${duelFoeIsLeader && !duelTarget ? '#1' : `u/${duelFoe.username}`} (${absTilt.toFixed(2)}°) · HOLD!`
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
              {duelFoeIsLeader && (
                <button
                  type="button"
                  onClick={startLeaderReplay}
                  className="cursor-pointer rounded border px-1.5 py-0.5 text-[9px] font-bold transition hover:opacity-90"
                  style={{ borderColor: 'var(--accent-emerald)', color: 'var(--accent-emerald)' }}
                >
                  ▶ WATCH #1
                </button>
              )}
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
            <radialGradient id="steel-ball-grad" cx="35%" cy="32%" r="68%">
              <stop offset="0%" stopColor="#E9EFF5" />
              <stop offset="48%" stopColor="#8D9BAC" />
              <stop offset="100%" stopColor="#2B3340" />
            </radialGradient>
          </defs>

          {/* Animated Crosswind Gust Streaks */}
          {puzzle.wind && physics.windIntensity > 0.05 && (
            <g pointerEvents="none" opacity={physics.windIntensity * (physics.windDamped ? 0.32 : 0.78)}>
              {[86, 134, 178, 224].map((yPos, idx) => {
                const dir = puzzle.wind?.direction ?? 1;
                const speed = dir * ((physics.simTime * (260 + idx * 45)) % 920);
                const xStart =
                  dir > 0
                    ? ((speed + idx * 190) % 920) - 100
                    : 880 - ((-speed + idx * 190) % 920);
                const len = 72 + (idx % 2) * 34;
                return (
                  <g key={yPos}>
                    <line
                      x1={xStart}
                      y1={yPos}
                      x2={xStart + dir * len}
                      y2={yPos + 14}
                      stroke={physics.windDamped ? 'var(--accent-emerald)' : 'var(--accent-terracotta)'}
                      strokeWidth={1.6}
                      strokeLinecap="round"
                      strokeDasharray="18 10"
                    />
                  </g>
                );
              })}
            </g>
          )}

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
              <rect
                x={beamLeftPx}
                y={-BEAM_THICKNESS_PX / 2}
                width={beamWidthPx}
                height={BEAM_THICKNESS_PX}
                rx={2}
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

              {/* Recessed Rolling Steel Ballast Rail & Sphere */}
              {puzzle.ballast && (() => {
                const rx = puzzle.ballast.railStartX * PX_PER_M;
                const rw = (puzzle.ballast.railEndX - puzzle.ballast.railStartX) * PX_PER_M;
                const bx = physics.ballastX * PX_PER_M;
                const by = BEAM_THICKNESS_PX / 2 + 8;
                const rollDeg = (physics.ballastX - puzzle.ballast.initialX) * 240;
                return (
                  <g pointerEvents="none">
                    <rect
                      x={rx - 6}
                      y={BEAM_THICKNESS_PX / 2 + 1}
                      width={rw + 12}
                      height={14}
                      rx={7}
                      fill={darkMode ? '#18202B' : '#DBD3C3'}
                      stroke="var(--accent-brass)"
                      strokeWidth={1.3}
                    />
                    <line
                      x1={rx}
                      y1={by}
                      x2={rx + rw}
                      y2={by}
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
                      y={BEAM_THICKNESS_PX / 2 + 3}
                      width={4}
                      height={10}
                      rx={1}
                      fill="var(--accent-terracotta)"
                    />
                    <rect
                      x={rx + rw + 1}
                      y={BEAM_THICKNESS_PX / 2 + 3}
                      width={4}
                      height={10}
                      rx={1}
                      fill="var(--accent-terracotta)"
                    />
                    <g transform={`translate(${bx}, ${by}) rotate(${rollDeg})`}>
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
                    <rect
                      x={zx}
                      y={-BEAM_THICKNESS_PX / 2 - 6}
                      width={zw}
                      height={BEAM_THICKNESS_PX + 6}
                      rx={2}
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
                <g key={m} transform={`translate(${m * PX_PER_M}, 0)`}>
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
                            <g key={`${ghost.username}-${gb.blockId}`}>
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

              {/* Fixed Dead Loads (Bolted Concrete Piers) */}
              {puzzle.fixedLoads.map((load) => {
                const w = load.width * PX_PER_M;
                const h = load.height * PX_PER_M;
                const x = load.x * PX_PER_M - w / 2;
                const y = -BEAM_THICKNESS_PX / 2 - h;
                return (
                  <g key={load.id}>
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

              {/* Player-Placed Blocks (or Replay Blocks during ▶ WATCH #1) */}
              {placed.map((block) => {
                const spec = MATERIALS[block.material];
                const w = spec.width * PX_PER_M;
                const h = spec.height * PX_PER_M;
                const x = block.x * PX_PER_M - w / 2;
                const baseOffset = block.tier === 0 ? 0 : 0.48 * PX_PER_M;
                const y = -BEAM_THICKNESS_PX / 2 - h - baseOffset;
                const isSelected = selectedBlockId === block.blockId;
                const isBeingDragged = drag?.blockId === block.blockId;
                const isSlipping = warningSet.has(block.blockId);
                const isBraked = brakedSet.has(block.blockId);
                const isDropping = recentDropId === block.blockId;
                const isStrained = !isSlipping && !isBeingDragged && strainSet.has(block.blockId);
                // Damped landing thud: 1.5px (CDR 1kg) up to 2.5px (LED 4kg)
                const thudPx = 1.5 + Math.max(0, Math.min(1, (spec.mass - 1) / 3));

                return (
                  <g
                    key={block.blockId}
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
                            : isSelected
                              ? 'var(--accent-emerald)'
                              : darkMode
                                ? spec.strokeDark
                                : spec.strokeLight
                      }
                      strokeWidth={isSelected || isSlipping || replayActive ? 2.5 : 1.5}
                    />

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
                return (
                  <g pointerEvents="none">
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={3}
                      fill="var(--accent-emerald)"
                      fillOpacity={0.2}
                      stroke="var(--accent-emerald)"
                      strokeDasharray="4 3"
                      strokeWidth={2}
                    />
                    <text
                      x={p.x * PX_PER_M}
                      y={y - 6}
                      textAnchor="middle"
                      fill="var(--accent-emerald)"
                      fontSize={9.5}
                      fontWeight={700}
                      className="tabular-mono"
                    >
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
                transform={`translate(${fb.x}, ${fb.y}) rotate(${fb.rot})`}
                opacity={Math.max(0, Math.min(1, fb.life))}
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
          {drag?.touch && (() => {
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
          {drag && (() => {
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
            className="tabular-mono absolute bottom-2 left-1/2 z-10 flex max-w-[96%] -translate-x-1/2 items-center gap-1.5 rounded-md border border-current/25 px-2 py-1.5 text-[10.5px] shadow-md sm:px-2.5 sm:text-[11px]"
            style={{ backgroundColor: 'var(--paper-surface)' }}
          >
            <span className="font-bold opacity-80">
              {MATERIALS[selectedBlock.material].shortLabel}{' '}
              {selectedBlock.x >= 0 ? '+' : ''}
              {selectedBlock.x.toFixed(MATERIALS[selectedBlock.material].snapStep < 0.1 ? 2 : 1)}m
            </span>
            {MATERIALS[selectedBlock.material].snapStep < 0.1 && (
              <span
                className="hidden rounded px-1 py-0.5 text-[9px] font-bold text-white sm:inline"
                style={{ backgroundColor: 'var(--accent-gold)' }}
              >
                MICRO
              </span>
            )}
            <button
              type="button"
              onClick={() => nudgeSelectedBlock(-1)}
              className="cursor-pointer rounded border border-current/25 px-2 py-0.5 font-bold transition hover:bg-current/10 active:scale-95"
            >
              ◀ -{MATERIALS[selectedBlock.material].snapStep}m
            </button>
            <button
              type="button"
              onClick={() => nudgeSelectedBlock(1)}
              className="cursor-pointer rounded border border-current/25 px-2 py-0.5 font-bold transition hover:bg-current/10 active:scale-95"
            >
              +{MATERIALS[selectedBlock.material].snapStep}m ▶
            </button>
            <button
              type="button"
              onClick={removeSelectedBlock}
              className="cursor-pointer rounded border px-2 py-0.5 font-semibold transition hover:opacity-85"
              style={{
                borderColor: 'var(--accent-terracotta)',
                color: 'var(--accent-terracotta)',
              }}
            >
              REMOVE
            </button>
          </div>
        ) : (
          <div className="tabular-mono pointer-events-none absolute bottom-2 left-1/2 w-[94%] -translate-x-1/2 text-center text-[10.5px] opacity-65 sm:text-[11px]">
            {replayActive && leader
              ? `LIVE GHOST REPLAY · u/${leader.username} · ${leader.blocks.length} BLOCKS · ${leader.tiltDeg.toFixed(2)}°`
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
                    ? puzzle.ballast
                      ? 'TAME THE ROLLING STEEL BALLAST · USE DMP TO DAMP SWAY'
                      : puzzle.noBuildZones?.length
                        ? 'BRIDGE OVER NO-BUILD WITH CEDAR · COUNTERWEIGHT TO CENTER BUBBLE'
                        : 'DRAG BLOCKS ONTO BEAM · REACH TARGET · CENTER THE BUBBLE'
                    : `TILT ${absTilt.toFixed(2)}° · TAP ANY BLOCK FOR PRECISION NUDGE`}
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
                  <div className="flex items-start justify-between border-b border-current/15 pb-3">
                    <div>
                      <div className="tabular-mono text-[10px] tracking-[0.2em] opacity-60">
                        {playMode === 'daily' ? 'BLUEPRINT CERTIFIED' : 'COMMUNITY RIG SOLVED'}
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
                      {placed.length}/{puzzle.inventory.length} BLOCKS · {elapsedSec}s
                    </span>
                    <span className="font-bold">
                      {playMode === 'daily' && percentile
                        ? `TOP ${percentile}% · +${overhangValue.toFixed(1)}m`
                        : `OVERHANG +${overhangValue.toFixed(2)}m`}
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
                      USER FLAIR UPDATED · {flairAwarded}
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
                      ⚔️ VICTORY OVER u/{duelVictory.username} (-{duelVictory.delta.toFixed(2)}°)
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
                          ▶ WATCH #1 REPLAY (u/{leader.username} · {leader.tiltDeg.toFixed(2)}°)
                        </button>
                      )}
                    </>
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
                        <ul className="mt-1 max-h-36 overflow-y-auto rounded border border-current/15">
                          {community.sampleGhosts.map((ghost, idx) => {
                            const isSelf =
                              Boolean(context.username) &&
                              ghost.username.toLowerCase() === context.username?.toLowerCase();
                            return (
                              <li key={ghost.username} className="border-b border-current/10 last:border-b-0">
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={() => beginDuel(ghost)}
                                  title={isSelf ? 'This is you' : `Duel u/${ghost.username}`}
                                  className="tabular-mono group flex w-full cursor-pointer items-center gap-2 px-2.5 py-1 text-left text-[10.5px] transition hover:bg-current/10 disabled:cursor-default disabled:hover:bg-transparent"
                                >
                                  <span className="w-5 opacity-60">#{idx + 1}</span>
                                  <span className="min-w-0 flex-1 truncate font-semibold">
                                    u/{ghost.username}
                                  </span>
                                  <span style={{ color: 'var(--accent-emerald)' }}>
                                    {ghost.tiltDeg.toFixed(2)}°
                                  </span>
                                  <span
                                    className="w-14 text-right text-[9.5px] font-bold opacity-55 transition group-hover:opacity-100"
                                    style={{ color: 'var(--accent-brass)' }}
                                  >
                                    {isSelf ? 'YOU' : '⚔️ DUEL'}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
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
                    )}
                  </div>
                </>
              )}
            </div>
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
        <div className="mx-auto flex max-w-3xl items-center justify-center gap-2 sm:gap-3">
          {puzzle.inventory.map((item) => {
            const spec = MATERIALS[item.material];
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
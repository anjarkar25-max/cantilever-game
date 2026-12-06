import React, { memo, useEffect, useRef } from 'react';

/** Visual-only feedback layer. Nothing here reads or writes physics state. */

export type PopupTone = 'brass' | 'red' | 'emerald';

export type FloatPopup = {
  id: number;
  x: number;
  y: number;
  text: string;
  tone: PopupTone;
};

export type Spark = {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  rot: number;
  size: number;
  color: string;
  shape: 'diamond' | 'square' | 'tri';
  durationMs: number;
};

export const MAX_POPUPS = 5;
export const MAX_SPARKS = 48;

export const POPUP_DURATION_MS = 850;
export const CONFETTI_DURATION_MS = 1200;
export const SHAKE_DURATION_MS = 120;

const TONE_FILL: Record<PopupTone, string> = {
  brass: '#F2D48A',
  red: '#E8664F',
  emerald: '#6FE0B0',
};

const BRASS_PALETTE = ['#D9B27A', '#E0B04F', '#F5F2EB', '#FCE09B', '#B8862E'];
const CONFETTI_PALETTE = ['#E0B04F', '#FCE09B', '#F5F2EB', '#D9B27A', '#FFD54A'];

let fxSeq = 1;
export function nextFxId(): number {
  fxSeq += 1;
  return fxSeq;
}

/** Appends new items and keeps only the newest `cap`, so counts can never grow unbounded. */
export function capped<T>(prev: T[], added: T[], cap: number): T[] {
  const merged = prev.length === 0 ? added : [...prev, ...added];
  return merged.length > cap ? merged.slice(merged.length - cap) : merged;
}

/** 5-8 brass / chalk dust particles puffed upward from a landing point. */
export function makeDustPuff(x: number, y: number): Spark[] {
  const count = 5 + Math.floor(Math.random() * 4);
  const out: Spark[] = [];
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    out.push({
      id: nextFxId(),
      x,
      y,
      dx: side * (6 + Math.random() * 18),
      dy: -(6 + Math.random() * 16),
      rot: 0,
      size: 1.6 + Math.random() * 1.8,
      color: BRASS_PALETTE[i % BRASS_PALETTE.length] ?? '#D9B27A',
      shape: 'square',
      durationMs: 420 + Math.random() * 160,
    });
  }
  return out;
}

/** 24-36 geometric sparks fired radially from the fulcrum. */
export function makeConfetti(x: number, y: number, gold: boolean): Spark[] {
  const count = gold ? 36 : 24;
  const shapes: Spark['shape'][] = ['diamond', 'square', 'tri'];
  const out: Spark[] = [];
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + Math.random() * 0.3;
    const dist = 50 + Math.random() * 70;
    out.push({
      id: nextFxId(),
      x,
      y,
      dx: Math.cos(ang) * dist,
      dy: Math.sin(ang) * dist - 24,
      rot: (Math.random() - 0.5) * 540,
      size: 2.4 + Math.random() * 2.6,
      color: CONFETTI_PALETTE[i % CONFETTI_PALETTE.length] ?? '#E0B04F',
      shape: shapes[i % shapes.length] ?? 'diamond',
      durationMs: CONFETTI_DURATION_MS - Math.random() * 200,
    });
  }
  return out;
}

const PopupItem = memo(function PopupItem({
  popup,
  onDone,
}: {
  popup: FloatPopup;
  onDone: (id: number) => void;
}): React.JSX.Element {
  const ref = useRef<SVGGElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const anim = el.animate(
      [
        { transform: 'translateY(6px)', opacity: 0 },
        { transform: 'translateY(-4px)', opacity: 1, offset: 0.15 },
        { transform: 'translateY(-14px)', opacity: 1, offset: 0.6 },
        { transform: 'translateY(-34px)', opacity: 0 },
      ],
      { duration: POPUP_DURATION_MS, easing: 'ease-out', fill: 'forwards' }
    );
    anim.onfinish = () => onDone(popup.id);
    return () => {
      anim.onfinish = null;
      anim.cancel();
    };
  }, [popup.id, onDone]);
  const w = popup.text.length * 7.4 + 14;
  return (
    <g transform={`translate(${popup.x.toFixed(1)} ${popup.y.toFixed(1)})`}>
      <g ref={ref} opacity={0}>
        <rect
          x={-w / 2}
          y={-13}
          width={w}
          height={18}
          rx={4}
          fill="#0b0e14"
          fillOpacity={0.82}
          stroke={TONE_FILL[popup.tone]}
          strokeOpacity={0.7}
          strokeWidth={1}
        />
        <text
          textAnchor="middle"
          y={0}
          fill={TONE_FILL[popup.tone]}
          fontSize={11.5}
          fontWeight={800}
          letterSpacing="0.04em"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
        >
          {popup.text}
        </text>
      </g>
    </g>
  );
});

const SparkItem = memo(function SparkItem({
  spark,
  onDone,
}: {
  spark: Spark;
  onDone: (id: number) => void;
}): React.JSX.Element {
  const ref = useRef<SVGGElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const anim = el.animate(
      [
        { transform: 'translate(0px, 0px) rotate(0deg) scale(1)', opacity: 1 },
        {
          transform: `translate(${spark.dx}px, ${spark.dy + 26}px) rotate(${spark.rot}deg) scale(0.4)`,
          opacity: 0,
        },
      ],
      { duration: spark.durationMs, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)', fill: 'forwards' }
    );
    anim.onfinish = () => onDone(spark.id);
    return () => {
      anim.onfinish = null;
      anim.cancel();
    };
  }, [spark, onDone]);
  const s = spark.size;
  return (
    <g transform={`translate(${spark.x.toFixed(1)} ${spark.y.toFixed(1)})`}>
      <g ref={ref}>
        {spark.shape === 'diamond' ? (
          <polygon points={`0,${-s} ${s * 0.7},0 0,${s} ${-s * 0.7},0`} fill={spark.color} />
        ) : spark.shape === 'tri' ? (
          <polygon points={`0,${-s} ${s},${s * 0.8} ${-s},${s * 0.8}`} fill={spark.color} />
        ) : (
          <rect x={-s / 2} y={-s / 2} width={s} height={s} fill={spark.color} />
        )}
      </g>
    </g>
  );
});

export const FxLayer = memo(function FxLayer({
  popups,
  sparks,
  onPopupDone,
  onSparkDone,
}: {
  popups: FloatPopup[];
  sparks: Spark[];
  onPopupDone: (id: number) => void;
  onSparkDone: (id: number) => void;
}): React.JSX.Element {
  return (
    <g pointerEvents="none" aria-hidden="true">
      {sparks.map((s) => (
        <SparkItem key={s.id} spark={s} onDone={onSparkDone} />
      ))}
      {popups.map((p) => (
        <PopupItem key={p.id} popup={p} onDone={onPopupDone} />
      ))}
    </g>
  );
});

function mixHex(a: [number, number, number], b: [number, number, number], t: number): string {
  const c = a.map((v, i) => Math.round(v + ((b[i] ?? v) - v) * t));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Pulsing emerald-to-gold halo around the fulcrum that tightens as the hold fills. */
export function EquilibriumHalo({
  progress,
  baseRadius,
}: {
  progress: number;
  baseRadius: number;
}): React.JSX.Element {
  const t = Math.max(0, Math.min(1, progress));
  const color = mixHex([62, 207, 142], [255, 213, 74], t);
  const r = baseRadius + 30 - 24 * t;
  return (
    <g pointerEvents="none" aria-hidden="true" className="halo-pulse">
      <circle r={r + 5} fill="none" stroke={color} strokeOpacity={0.14 + 0.1 * t} strokeWidth={10} />
      <circle r={r} fill="none" stroke={color} strokeOpacity={0.55 + 0.3 * t} strokeWidth={2} />
    </g>
  );
}

/** Short damped 3px horizontal board shake. Re-triggers whenever `shakeId` changes. */
export function useBoardShake(target: React.RefObject<SVGSVGElement | null>, shakeId: number): void {
  useEffect(() => {
    const el = target.current;
    if (!el || shakeId <= 0) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const anim = el.animate(
      [
        { transform: 'translate(0px, 0px)' },
        { transform: 'translate(3px, -1px)', offset: 0.2 },
        { transform: 'translate(-2.4px, 1px)', offset: 0.45 },
        { transform: 'translate(1.2px, 0px)', offset: 0.7 },
        { transform: 'translate(0px, 0px)' },
      ],
      { duration: SHAKE_DURATION_MS, easing: 'ease-out' }
    );
    return () => anim.cancel();
  }, [target, shakeId]);
}

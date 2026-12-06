import { MATERIALS, type DailyPuzzle, type PlacedBlock } from '../shared/physics';

type MiniBlueprintProps = {
  /** Stored block placements. Older records may lack them; the rig then renders empty. */
  blocks?: readonly PlacedBlock[] | null | undefined;
  /** Final settled tilt of the solve in degrees. */
  tiltDeg?: number | null | undefined;
  puzzle: Pick<DailyPuzzle, 'beamHalfLength' | 'pivotX' | 'targetSide'>;
  className?: string;
};

const VIEW_W = 180;
const VIEW_H = 44;
const MARGIN_X = 8;
const BEAM_Y = 22;
const BEAM_H = 3;
const MAX_VISUAL_TILT_DEG = 12;

function isRenderableBlock(b: unknown): b is PlacedBlock {
  if (typeof b !== 'object' || b === null) return false;
  if (!('material' in b) || !('x' in b)) return false;
  const { material, x } = b;
  return typeof material === 'string' && material in MATERIALS && typeof x === 'number' && Number.isFinite(x);
}

export function MiniBlueprintSvg({ blocks, tiltDeg, puzzle, className }: MiniBlueprintProps) {
  const half = puzzle.beamHalfLength > 0 ? puzzle.beamHalfLength : 5;
  const pxPerM = (VIEW_W - MARGIN_X * 2) / (half * 2);
  const toX = (m: number) => VIEW_W / 2 + m * pxPerM;
  const pivotX = toX(puzzle.pivotX);
  const list = Array.isArray(blocks) ? blocks.filter(isRenderableBlock) : [];
  const tilt = Number.isFinite(tiltDeg)
    ? Math.min(MAX_VISUAL_TILT_DEG, Math.abs(tiltDeg ?? 0)) * (puzzle.targetSide === 'right' ? -1 : 1)
    : 0;
  const beamLeft = toX(-half);
  const beamWidth = half * 2 * pxPerM;

  return (
    <svg
      viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
      className={className}
      role="img"
      aria-label="Miniature blueprint of the solution"
      preserveAspectRatio="xMidYMid meet"
      style={{ display: 'block', width: '100%', height: 'auto', maxHeight: 52 }}
    >
      {/* Drafting baseline and fixed pier */}
      <line x1={4} y1={41} x2={VIEW_W - 4} y2={41} stroke="currentColor" strokeOpacity={0.28} strokeWidth={0.6} strokeDasharray="2 2" />
      <rect x={pivotX - 10} y={39.5} width={20} height={2.5} fill="currentColor" fillOpacity={0.35} />
      {/* Brass fulcrum */}
      <polygon
        points={`${pivotX},${BEAM_Y + BEAM_H} ${pivotX - 7},39.5 ${pivotX + 7},39.5`}
        fill="var(--paper-surface)"
        stroke="var(--accent-brass)"
        strokeWidth={1.1}
      />
      {/* Tilted beam with blocks */}
      <g transform={`rotate(${tilt.toFixed(3)} ${pivotX.toFixed(2)} ${BEAM_Y + BEAM_H / 2})`}>
        <rect
          x={beamLeft}
          y={BEAM_Y}
          width={beamWidth}
          height={BEAM_H}
          fill="currentColor"
          fillOpacity={0.22}
          stroke="currentColor"
          strokeOpacity={0.75}
          strokeWidth={0.7}
        />
        {list.map((b, i) => {
          const spec = MATERIALS[b.material];
          const w = Math.max(3, spec.width * pxPerM);
          const h = Math.max(3.5, spec.height * pxPerM * 1.2);
          const lift = b.tier === 1 ? h : 0;
          return (
            <rect
              key={`${b.blockId ?? 'b'}-${i}`}
              x={toX(b.x) - w / 2}
              y={BEAM_Y - h - lift}
              width={w}
              height={h}
              rx={0.6}
              fill={spec.fillDark}
              stroke={spec.strokeDark}
              strokeWidth={0.6}
            >
              <title>{spec.shortLabel}</title>
            </rect>
          );
        })}
      </g>
      <circle cx={pivotX} cy={BEAM_Y + BEAM_H / 2} r={1.6} fill="var(--accent-brass)" />
    </svg>
  );
}

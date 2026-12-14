import { cn } from "@/lib/utils";

export type DayState = "none" | "working" | "break" | "done";

const CX = 120;
const CY = 118;
const R = 98;

/** Position of a moment inside the shift as a 0..1 fraction (clamped). */
export function shiftFraction(t: number, start: number, end: number): number {
  if (!(end > start)) return 0;
  return Math.min(1, Math.max(0, (t - start) / (end - start)));
}

/** Point on the upper half circle: fraction 0 is the left end (shift start), 1 the right end. */
export function arcPoint(f: number): { x: number; y: number } {
  const a = Math.PI * (1 - f);
  return { x: CX + R * Math.cos(a), y: CY - R * Math.sin(a) };
}

function arcPath(f1: number, f2: number): string {
  const a = arcPoint(f1);
  const b = arcPoint(f2);
  return `M ${a.x.toFixed(2)} ${a.y.toFixed(2)} A ${R} ${R} 0 0 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}

const FILL: Record<DayState, string> = {
  none: "stroke-primary",
  working: "stroke-primary",
  break: "stroke-warning",
  done: "stroke-muted-foreground",
};

/**
 * The working day drawn as the sun's path: shift start on the left, shift end
 * on the right. The filled part is the time actually worked, the dot is now.
 */
export function ShiftArc({
  start,
  end,
  now,
  checkInAt,
  checkOutAt,
  state,
  startLabel,
  endLabel,
  children,
}: {
  start: number;
  end: number;
  now: number | null;
  checkInAt: number | null;
  checkOutAt: number | null;
  state: DayState;
  startLabel: string;
  endLabel: string;
  children?: React.ReactNode;
}) {
  const fNow = now === null ? null : shiftFraction(now, start, end);
  const fIn = checkInAt === null ? null : shiftFraction(checkInAt, start, end);
  const fOut = checkOutAt === null ? null : shiftFraction(checkOutAt, start, end);
  const fillTo = state === "done" ? fOut : fNow;
  const showFill = fIn !== null && fillTo !== null && fillTo > fIn;
  const dot = fNow === null ? null : arcPoint(fNow);
  const inPoint = fIn === null ? null : arcPoint(fIn);

  return (
    <div className="mx-auto w-full max-w-[18rem]">
      <div className="relative">
        <svg viewBox="0 0 240 132" className="w-full overflow-visible" aria-hidden>
          <path d={arcPath(0, 1)} className="fill-none stroke-border" strokeWidth={10} strokeLinecap="round" />
          {fNow !== null && state === "none" && fNow > 0 && (
            <path d={arcPath(0, fNow)} className="fill-none stroke-primary/25" strokeWidth={10} strokeLinecap="round" />
          )}
          {showFill && (
            <path
              d={arcPath(fIn, fillTo)}
              className={cn("fill-none transition-[d] duration-700", FILL[state])}
              strokeWidth={10}
              strokeLinecap="round"
            />
          )}
          {inPoint && <circle cx={inPoint.x} cy={inPoint.y} r={6.5} className="fill-surface stroke-primary" strokeWidth={2.5} />}
          {dot && state !== "done" && (
            <g>
              {state === "working" && (
                <circle
                  cx={dot.x}
                  cy={dot.y}
                  r={12}
                  className="fill-primary/20 motion-safe:animate-ping"
                  style={{
                    transformBox: "fill-box",
                    transformOrigin: "center",
                  }}
                />
              )}
              <circle
                cx={dot.x}
                cy={dot.y}
                r={7}
                className={cn(state === "break" ? "fill-warning" : "fill-primary", "stroke-surface")}
                strokeWidth={3}
              />
            </g>
          )}
        </svg>
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">{children}</div>
      </div>
      <div className="mt-1 flex justify-between px-1 text-[11px] text-muted-foreground tabular">
        <span>Masuk {startLabel}</span>
        <span>Pulang {endLabel}</span>
      </div>
    </div>
  );
}

import { Check, Clock3, Minus, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type WeekDayState = "ontime" | "late" | "absent" | "off" | "upcoming" | "today";

export interface WeekDay {
  date: string;
  weekdayShort: string;
  dayOfMonth: number;
  state: WeekDayState;
}

const META: Record<WeekDayState, { label: string; stamp: string; icon?: React.ReactNode }> = {
  ontime: {
    label: "Hadir tepat waktu",
    stamp: "bg-primary text-primary-foreground",
    icon: <Check className="size-3.5" strokeWidth={3} />,
  },
  late: {
    label: "Hadir terlambat",
    stamp: "bg-warning text-white dark:text-background",
    icon: <Clock3 className="size-3.5" strokeWidth={2.5} />,
  },
  absent: {
    label: "Tidak hadir",
    stamp: "border-2 border-danger text-danger",
    icon: <X className="size-3.5" strokeWidth={3} />,
  },
  off: {
    label: "Libur",
    stamp: "border border-dashed border-border text-muted-foreground",
    icon: <Minus className="size-3.5" />,
  },
  upcoming: {
    label: "Belum lewat",
    stamp: "bg-surface-muted text-muted-foreground",
  },
  today: {
    label: "Hari ini, belum absen",
    stamp: "border-2 border-primary text-primary",
  },
};

/** This week as a row of stamps, the way a paper time card fills up. */
export function WeekStrip({ days }: { days: WeekDay[] }) {
  return (
    <ol className="grid grid-cols-7 gap-1" aria-label="Kehadiran minggu ini">
      {days.map((d) => {
        const m = META[d.state];
        return (
          <li key={d.date} className="flex flex-col items-center gap-1.5" title={`${d.date}: ${m.label}`}>
            <span className="text-[11px] text-muted-foreground">{d.weekdayShort}</span>
            <span className={cn("flex size-9 items-center justify-center rounded-full text-xs font-semibold tabular", m.stamp)}>
              {m.icon ?? d.dayOfMonth}
              <span className="sr-only">{m.label}</span>
            </span>
            <span className="text-[11px] text-muted-foreground tabular">{d.dayOfMonth}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Pure: the state of each day Monday..Sunday of the week containing `today`. */
export function buildWeek(args: {
  today: string;
  workingDays: number[];
  sessions: { work_date: string; late_minutes: number }[];
}): WeekDay[] {
  const [y, m, d] = args.today.split("-").map(Number);
  const base = new Date(Date.UTC(y, m - 1, d));
  const isoDow = ((base.getUTCDay() + 6) % 7) + 1; // 1 = Monday
  const monday = new Date(base);
  monday.setUTCDate(base.getUTCDate() - (isoDow - 1));
  const byDate = new Map(args.sessions.map((s) => [s.work_date, s]));
  const short = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(monday);
    day.setUTCDate(monday.getUTCDate() + i);
    const date = day.toISOString().slice(0, 10);
    const s = byDate.get(date);
    let state: WeekDayState;
    if (s) state = s.late_minutes > 0 ? "late" : "ontime";
    else if (date === args.today) state = args.workingDays.includes(i + 1) ? "today" : "off";
    else if (!args.workingDays.includes(i + 1)) state = "off";
    else state = date > args.today ? "upcoming" : "absent";
    return {
      date,
      weekdayShort: short[i],
      dayOfMonth: day.getUTCDate(),
      state,
    };
  });
}

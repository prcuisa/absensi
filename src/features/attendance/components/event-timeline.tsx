import { Badge } from "@/components/ui/badge";
import { formatTime } from "@/lib/utils";
import { EVENT_LABELS, REVIEW_META, STATUS_META, WORK_MODE_SHORT } from "../labels";
import type { EventRow } from "../queries";

export function EventTimeline({ events, timezone }: { events: EventRow[]; timezone: string }) {
  return (
    <ol className="divide-y divide-border">
      {events.map((e) => {
        const risk = e.attendance_risk_assessments;
        return (
          <li key={e.id} className="px-5 py-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium">
                {EVENT_LABELS[e.event_type]} <span className="font-normal text-muted-foreground">· {WORK_MODE_SHORT[e.work_mode]}</span>
              </span>
              <span className="font-display tabular">{formatTime(e.occurred_at, timezone)}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <Badge tone={STATUS_META[e.status].tone}>{STATUS_META[e.status].label}</Badge>
              {risk && risk.review_status !== "not_required" && (
                <Badge tone={REVIEW_META[risk.review_status]?.tone}>{REVIEW_META[risk.review_status]?.label}</Badge>
              )}
              {e.submitted_offline && <Badge tone="info">Offline</Badge>}
              {e.distance_m !== null && (
                <span className="text-xs text-muted-foreground">
                  {e.within_geofence ? "Di dalam" : `${Math.round(e.distance_m)} m dari`} {e.geofences?.name ?? "lokasi"}
                </span>
              )}
              {e.accuracy_m !== null && <span className="text-xs text-muted-foreground">· GPS ±{Math.round(e.accuracy_m)} m</span>}
            </div>
            {risk && risk.triggered_rules.length > 0 && (
              <ul className="mt-1.5 list-disc pl-5 text-xs text-muted-foreground">
                {risk.triggered_rules.map((r) => (
                  <li key={r.code}>{r.detail}</li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ol>
  );
}

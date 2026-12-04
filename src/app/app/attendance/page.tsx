import type { Metadata } from "next";
import { MapPin, Navigation } from "lucide-react";
import { requireOrgContext } from "@/lib/auth/context";
import { getEmployeeToday } from "@/features/attendance/queries";
import { AttendancePanel } from "@/features/attendance/components/attendance-panel";
import { EventTimeline } from "@/features/attendance/components/event-timeline";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { NoEmployeeRecord } from "../no-employee";

export const metadata: Metadata = { title: "Absen" };

export default async function AttendancePage() {
  const ctx = await requireOrgContext();
  if (!ctx.employee) return <NoEmployeeRecord />;
  const today = await getEmployeeToday({
    orgId: ctx.org.id,
    employeeId: ctx.employee.id,
    shiftId: ctx.employee.shift_id,
    branchId: ctx.employee.branch_id,
    timezone: ctx.org.timezone,
  });

  return (
    <div className="space-y-5">
      <h1 className="font-display text-xl font-semibold tracking-tight">Absen</h1>
      <AttendancePanel
        serverNow={new Date().toISOString()}
        timezone={ctx.org.timezone}
        session={today.session}
        shiftLabel={today.shift ? `${today.shift.name} ${today.shift.start_time.slice(0, 5)}–${today.shift.end_time.slice(0, 5)}` : null}
        allowedWorkModes={today.allowedWorkModes}
        geofences={today.geofences}
        maxAccuracyM={today.maxAccuracyM}
      />

      <Card>
        <CardHeader title="Aktivitas sesi ini" description="Semua percobaan absen tercatat permanen, termasuk yang ditolak." />
        {today.events.length ? (
          <EventTimeline events={today.events} timezone={ctx.org.timezone} />
        ) : (
          <EmptyState title="Belum ada aktivitas" description="Check-in untuk memulai hari kerja." />
        )}
      </Card>

      <Card>
        <CardHeader title="Lokasi kerja kamu" description="Area geofence untuk absen WFO." />
        {today.geofences.length ? (
          <ul className="divide-y divide-border">
            {today.geofences.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="flex items-center gap-2">
                  <MapPin className="size-4 text-primary" aria-hidden />
                  <span>
                    <span className="font-medium">{g.name}</span>
                    <span className="block text-xs text-muted-foreground">Radius {g.radius_m} m</span>
                  </span>
                </span>
                <a
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  href={`https://www.google.com/maps/search/?api=1&query=${g.latitude},${g.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Navigation className="size-3.5" aria-hidden /> Peta
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="Belum ada lokasi kerja" description="HR belum menambahkan geofence. Absen WFO akan ditandai untuk direview." />
        )}
      </Card>
    </div>
  );
}

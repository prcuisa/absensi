import type { BadgeTone } from "@/components/ui/badge";
import type { AttendanceEventType, AttendanceStatus, RiskLevel, WorkMode } from "@/lib/domain/types";

export const WORK_MODE_LABELS: Record<WorkMode, string> = {
  wfo: "Kantor (WFO)",
  wfh: "Rumah (WFH)",
  wfa: "Di mana saja (WFA)",
  field: "Lapangan",
  business_trip: "Dinas",
};

export const WORK_MODE_SHORT: Record<WorkMode, string> = {
  wfo: "WFO",
  wfh: "WFH",
  wfa: "WFA",
  field: "Lapangan",
  business_trip: "Dinas",
};

export const EVENT_LABELS: Record<AttendanceEventType, string> = {
  check_in: "Check-in",
  check_out: "Check-out",
  break_start: "Mulai istirahat",
  break_end: "Selesai istirahat",
};

export const STATUS_META: Record<AttendanceStatus, { label: string; tone: BadgeTone }> = {
  accepted: { label: "Terverifikasi", tone: "success" },
  flagged: { label: "Perlu review", tone: "warning" },
  pending_review: { label: "Menunggu verifikasi", tone: "info" },
  rejected: { label: "Ditolak", tone: "danger" },
};

export const RISK_META: Record<RiskLevel, { label: string; tone: BadgeTone }> = {
  low: { label: "Risiko rendah", tone: "success" },
  medium: { label: "Risiko sedang", tone: "warning" },
  high: { label: "Risiko tinggi", tone: "danger" },
  critical: { label: "Kritis", tone: "danger" },
};

export const REVIEW_META: Record<string, { label: string; tone: BadgeTone }> = {
  not_required: { label: "—", tone: "neutral" },
  pending: { label: "Menunggu review", tone: "warning" },
  approved: { label: "Disetujui", tone: "success" },
  rejected: { label: "Ditolak HR", tone: "danger" },
};

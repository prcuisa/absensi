import type { BadgeTone } from "@/components/ui/badge";
import type { BiometricEnrollmentStatus, DeviceStatus } from "@/lib/domain/types";

export const DEVICE_STATUS_META: Record<DeviceStatus, { label: string; tone: BadgeTone }> = {
  approved: { label: "Disetujui", tone: "success" },
  pending: { label: "Menunggu HR", tone: "warning" },
  revoked: { label: "Dicabut", tone: "neutral" },
};

export const ENROLLMENT_STATUS_META: Record<BiometricEnrollmentStatus, { label: string; tone: BadgeTone }> = {
  active: { label: "Aktif", tone: "success" },
  pending: { label: "Menunggu HR", tone: "warning" },
  rejected: { label: "Ditolak", tone: "danger" },
  revoked: { label: "Dicabut", tone: "neutral" },
};

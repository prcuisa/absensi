import { z } from "zod";
import { ATTENDANCE_EVENT_TYPES, WORK_MODES } from "@/lib/domain/types";

/** Payload the browser sends. Everything here is a CLAIM to be verified server-side. */
export const attendanceSubmissionSchema = z.object({
  clientEventId: z.uuid(),
  eventType: z.enum(ATTENDANCE_EVENT_TYPES),
  workMode: z.enum(WORK_MODES),
  clientCapturedAt: z.iso.datetime({ offset: true }),
  submittedOffline: z.boolean().default(false),
  location: z
    .object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      accuracyM: z.number().min(0).max(100_000),
      capturedAt: z.iso.datetime({ offset: true }),
    })
    .nullable(),
  /** Phase 2: single-use face check id from /api/biometrics/verify. */
  biometricVerificationId: z.uuid().nullable().optional(),
  /** Phase 2: proof from this browser's non-extractable device key. */
  device: z
    .object({
      publicKey: z.object({ kty: z.string(), crv: z.string(), x: z.string().max(64), y: z.string().max(64) }),
      signature: z.string().max(200),
      label: z.string().max(120).optional(),
    })
    .nullable()
    .optional(),
});

export type AttendanceSubmission = z.infer<typeof attendanceSubmissionSchema>;

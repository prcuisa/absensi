import "server-only";
import { z } from "zod";
import { AwsRekognitionProvider } from "./aws-rekognition";
import type { BiometricProvider } from "./provider";

/**
 * Selects the biometric provider from server env. Returns null when none is
 * configured: face verification is then reported as unavailable, never faked.
 *
 * AWS_* names are reserved on Vercel, hence the BIOMETRIC_ prefix.
 */
const awsSchema = z.object({
  BIOMETRIC_PROVIDER: z.literal("aws-rekognition"),
  BIOMETRIC_AWS_REGION: z.string().regex(/^[a-z]{2}(-[a-z]+)+-\d$/),
  BIOMETRIC_AWS_ACCESS_KEY_ID: z.string().min(16),
  BIOMETRIC_AWS_SECRET_ACCESS_KEY: z.string().min(20),
  BIOMETRIC_COLLECTION_PREFIX: z
    .string()
    .regex(/^[a-zA-Z0-9_.-]{1,40}$/)
    .default("absensi"),
});

let cached: BiometricProvider | null | undefined;

export function getBiometricProvider(): BiometricProvider | null {
  if (cached !== undefined) return cached;
  if (!process.env.BIOMETRIC_PROVIDER) return (cached = null);
  const parsed = awsSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error("Biometric provider misconfigured", parsed.error.issues.map((i) => i.path.join(".")));
    return (cached = null);
  }
  const env = parsed.data;
  cached = new AwsRekognitionProvider({
    region: env.BIOMETRIC_AWS_REGION,
    accessKeyId: env.BIOMETRIC_AWS_ACCESS_KEY_ID,
    secretAccessKey: env.BIOMETRIC_AWS_SECRET_ACCESS_KEY,
    collectionPrefix: env.BIOMETRIC_COLLECTION_PREFIX,
  });
  return cached;
}

export function biometricProviderReady(): boolean {
  return getBiometricProvider() !== null;
}

export type { BiometricProvider } from "./provider";

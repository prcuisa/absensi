import "server-only";
import { z } from "zod";

/** Server-only secrets. Importing this from client code fails the build. */
const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, "SUPABASE_SERVICE_ROLE_KEY is required on the server"),
});

let cached: z.infer<typeof serverSchema> | null = null;

export function serverEnv() {
  cached ??= serverSchema.parse({ SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY });
  return cached;
}

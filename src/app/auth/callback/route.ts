import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/app";
  return next;
}

/**
 * PKCE code exchange for email confirmation and password recovery links.
 *
 * Supabase verifies the email link itself before redirecting here, so a `code`
 * means the link was valid. The exchange can still fail when the link is
 * opened in another browser or device (the PKCE verifier cookie lives in the
 * browser that started the flow). For sign-up that is harmless: the email is
 * already confirmed, so we send the user to log in instead of showing an error.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));
  const isRecovery = next === "/reset-password";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    return NextResponse.redirect(`${origin}/login?${isRecovery ? "error=recovery_device" : "confirmed=1"}`);
  }

  // Supabase rejected the link (expired / already used) and redirected with error params.
  return NextResponse.redirect(`${origin}/login?error=link`);
}

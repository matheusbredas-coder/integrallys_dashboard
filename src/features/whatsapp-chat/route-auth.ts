import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** The proxy already sends anonymous visitors to /login; this is the route's own check. */
export async function isSignedIn(): Promise<boolean> {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  return !!user;
}

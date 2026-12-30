import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseServerConfigured } from "./env";

let cachedAdmin: SupabaseClient | null = null;

/**
 * Server-only Supabase client using the Service Role key.
 * NEVER import this file in client components.
 */
export function getSupabaseAdmin(): SupabaseClient | null {
  if (!isSupabaseServerConfigured()) return null;
  if (!cachedAdmin) {
    cachedAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );
  }
  return cachedAdmin;
}

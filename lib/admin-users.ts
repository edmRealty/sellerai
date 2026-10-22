import { supabaseAdmin } from "./supabaseAdmin";

/**
 * Find an auth user by email, paging past the 1,000-user listUsers cap.
 * Returns null when no user matches (or lookup fails).
 */
export async function findAuthUserByEmail(email: string) {
  const needle = email.trim().toLowerCase();
  if (!needle) return null;
  const perPage = 1000;
  for (let page = 1; page <= 50; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage });
    if (error) return null;
    const match = data.users.find((user) => user.email?.toLowerCase() === needle);
    if (match) return match;
    if (data.users.length < perPage) return null;
  }
  return null;
}

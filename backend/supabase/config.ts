/** Both sign-in and refresh must apply the same session cookie protections. */
export const supabaseSessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
};

export function supabaseConfig() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

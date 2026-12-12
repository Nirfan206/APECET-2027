const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

export const config = {
  supabaseUrl,
  supabaseAnonKey,
  supabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
  apiBaseUrl:
    import.meta.env.VITE_API_BASE_URL?.trim() ||
    "https://ap-ecet-2027-api.onrender.com/api/v1",
};

// Fill both Supabase values to leave demo mode. The publishable key is safe in the browser:
// it can only call the functions allowed at the end of supabase/schema.sql. Never put a secret key here.
export const config = {
  supabaseUrl: '',
  supabaseKey: '',
  whatsapp: '212689380226',
};
export const demo = !config.supabaseUrl;

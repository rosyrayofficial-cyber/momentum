// Where to sync to. Until both are filled in, the app keeps everything on the phone.
//
// Both values are safe to publish: the database rules in supabase/schema.sql are what
// protect the data. NEVER put a key starting with "sb_secret_" or the "service_role" key here.

export const SUPABASE_URL = 'https://yagsuspgzpyeybjijogh.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_QYfRpuhy_XBleJyIux67pw_2MAHKdzj';

// The public half of the key that signs reminders; the private half is a server secret.
export const VAPID_PUBLIC_KEY = 'BHhjuAThAu-a0qeyfpgnf6XiLuVl7GKTGgL5D4mE_KXOsvvG4c7_LMKneZogShvV0a-kZLDGp7aVVVl0HsrKFX4';

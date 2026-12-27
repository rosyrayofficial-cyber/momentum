// Where to sync to. Until both are filled in, the app keeps everything on the phone.
//
// Both values are safe to publish: the database rules in supabase/schema.sql are what
// protect the data. NEVER put a key starting with "sb_secret_" or the "service_role" key here.

export const SUPABASE_URL = 'https://yagsuspgzpyeybjijogh.supabase.co';
export const SUPABASE_KEY = '';     // the publishable key, starts with sb_publishable_

import { createClient } from '@supabase/supabase-js'
// Publishable (public) values: safe to ship in the browser app.
const URL = import.meta.env.VITE_SUPABASE_URL || 'https://thghkvpgfdzznbjdianz.supabase.co'
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_hLFvJKGkNCY3O2LHZPjg7g_P7xsZOXI'
export const supabase = createClient(URL, KEY)

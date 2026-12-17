const SUPABASE_URL = "https://fnitbrcjtejvesizcxde.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_wlD2FCwcasRTnPHy9RgbdQ_YNyRQRcA";

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
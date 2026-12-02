```javascript
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

// ======================================
// SUPABASE PROJECT DETAILS
// ======================================

const SUPABASE_URL = "https://rpeyqeqipaphhcaldboa.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
    "sb_publishable_FZFDrXQ58z7dyYYuh_4H2A_bTAN1x0a";


// ======================================
// CREATE SUPABASE CLIENT
// ======================================

const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
        }
    }
);


// ======================================
// EXPORT SUPABASE CLIENT
// ======================================

export default supabase;
```
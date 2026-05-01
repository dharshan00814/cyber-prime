const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL?.trim();
const SUPABASE_KEY = process.env.SUPABASE_KEY?.trim();

let supabase = null;

function initSupabase() {
    if (!SUPABASE_URL || !SUPABASE_KEY) {
        throw new Error('SUPABASE_URL and SUPABASE_KEY must be set in the environment.');
    }
    
    supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
    return supabase;
}

function getSupabase() {
    if (!supabase) {
        return initSupabase();
    }
    return supabase;
}

module.exports = { getSupabase, initSupabase };

#!/usr/bin/env node
// Provision or reset the first store-owner account using the server-only Supabase key.
require('dotenv').config();

const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');
const [usernameArg, password, ...displayParts] = process.argv.slice(2);
const username = String(usernameArg || '').trim().toLowerCase();
const displayName = displayParts.join(' ').trim() || 'Store Owner';

if (!/^[a-z0-9._-]{3,64}$/.test(username)) {
    console.error("Usage: npm run bootstrap-owner -- <username> '<password-at-least-12-chars>' [display name]");
    process.exit(1);
}
if (String(password || '').length < 12 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    console.error('Password must be at least 12 characters and include letters and numbers.');
    process.exit(1);
}
if (!process.env.SUPABASE_URL?.trim() || !process.env.SUPABASE_SERVICE_KEY?.trim()) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_KEY in .env. Configure Supabase first.');
    process.exit(1);
}

(async () => {
    const supabase = createClient(process.env.SUPABASE_URL.trim(), process.env.SUPABASE_SERVICE_KEY.trim(), {
        auth: { persistSession: false, autoRefreshToken: false }
    });
    const { error } = await supabase.from('admin_users').upsert({
        username,
        display_name: displayName.slice(0, 100),
        role: 'admin',
        password_hash: await bcrypt.hash(password, 12),
        is_active: true,
        updated_at: new Date().toISOString()
    }, { onConflict: 'username' });
    if (error) throw error;
    console.log(`Owner account "${username}" is ready. Sign in at /admin.html with this password.`);
})().catch((error) => {
    console.error(`Could not provision owner account: ${error.message}`);
    process.exit(1);
});

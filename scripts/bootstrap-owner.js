#!/usr/bin/env node
// Creates or resets a store owner (admin) account that signs in with a password at /admin.html.
// This is the recovery path when the Developer passkey cannot be enrolled on the operator's device.
require('dotenv').config();

const bcrypt = require('bcryptjs');
const { createClient } = require('@supabase/supabase-js');

const [usernameArg, password, ...displayParts] = process.argv.slice(2);
const username = String(usernameArg || '').trim().toLowerCase();
const displayName = displayParts.join(' ').trim() || 'Store Owner';

if (!/^[a-z0-9._-]{3,64}$/.test(username)) {
    console.error('Usage: npm run bootstrap-owner -- <username> <password-at-least-12-chars> [display name]');
    process.exit(1);
}
if (String(password || '').length < 12 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    console.error('The password must be at least 12 characters and include letters and numbers.');
    process.exit(1);
}
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_KEY) {
    console.error('SUPABASE_URL and SUPABASE_SERVICE_KEY are required in .env.');
    process.exit(1);
}

(async () => {
    const supabase = createClient(process.env.SUPABASE_URL.trim(), process.env.SUPABASE_SERVICE_KEY.trim(), {
        auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: user, error } = await supabase.from('admin_users').upsert({
        username,
        display_name: displayName.slice(0, 100),
        role: 'admin',
        password_hash: await bcrypt.hash(password, 12),
        is_active: true,
        updated_at: new Date().toISOString()
    }, { onConflict: 'username' }).select('id').single();
    if (error) throw error;

    // An owner must never keep a passkey from an earlier Developer-era account.
    const cleaned = await supabase.from('webauthn_credentials').delete().eq('user_id', user.id);
    if (cleaned.error) throw cleaned.error;

    console.log(`Owner "${username}" is ready. Sign in at /admin.html with the password you just set.`);
    console.log('Store management is available immediately; creating further accounts needs a Developer device session.');
})().catch((error) => {
    console.error(`Could not create the owner: ${error.message}`);
    process.exit(1);
});

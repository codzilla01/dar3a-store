#!/usr/bin/env node
// Provision or reset the first store-owner account using the server-only Supabase key.
require('dotenv').config();

const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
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
const serviceKey = process.env.SUPABASE_SERVICE_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || process.env.SUPABASE_SECRET_KEY?.trim();
if (!process.env.SUPABASE_URL?.trim() || !serviceKey) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_KEY (or SUPABASE_SERVICE_ROLE_KEY) in .env. Configure Supabase first.');
    process.exit(1);
}

(async () => {
    const supabase = createClient(process.env.SUPABASE_URL.trim(), serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false }
    });
    const { data: user, error } = await supabase.from('admin_users').upsert({
        username,
        display_name: displayName.slice(0, 100),
        role: 'admin',
        password_hash: await bcrypt.hash(password, 12),
        must_change_password: true,
        is_active: true,
        totp_secret: null,
        totp_pending_secret: null,
        totp_enabled: false,
        updated_at: new Date().toISOString()
    }, { onConflict: 'username' }).select('id').single();
    if (error) throw error;
    const enrollmentCode = crypto.randomBytes(32).toString('hex');
    const { error: grantError } = await supabase.from('device_enrollments').upsert({
        user_id: user.id,
        code_hash: crypto.createHash('sha256').update(enrollmentCode).digest('hex'),
        expires_at: new Date(Date.now() + 24 * 60 * 60_000).toISOString()
    }, { onConflict: 'user_id' });
    if (grantError) throw grantError;
    console.log(`Owner account "${username}" is ready. Sign in at /admin.html with password + authenticator code.`);
    console.log(`One-time authenticator setup code (valid 24 hours): ${enrollmentCode}`);
})().catch((error) => {
    console.error(`Could not provision owner account: ${error.message}`);
    process.exit(1);
});

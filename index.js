// index.js — Dar3a Store production API
require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { generateSecret, generateURI, verifySync } = require('./lib/totp');
const QRCode = require('qrcode');
const {
    generateRegistrationOptions,
    verifyRegistrationResponse,
    generateAuthenticationOptions,
    verifyAuthenticationResponse
} = require('@simplewebauthn/server');

const security = require('./lib/security');
const { publicError } = security;

const production = process.env.NODE_ENV === 'production';
const allowDemoMode = !production && process.env.ALLOW_DEMO_MODE === 'true';
let db = require('./database');
if (!db.configured && allowDemoMode) db = require('./fallback-db');

const JWT_SECRET = process.env.ADMIN_JWT_SECRET;
// Customer deployments can require an active annual license before the storefront API serves data.
// Keep this true in a customer production deployment; developer/admin routes remain available to renew it.
const licenseRequired = production ? process.env.REQUIRE_STORE_LICENSE !== 'false' : process.env.REQUIRE_STORE_LICENSE === 'true';
const storeActivationKey = process.env.STORE_ACTIVATION_KEY?.trim();
const storeLicenseDomain = process.env.STORE_LICENSE_DOMAIN?.trim();
const licenseCache = { checkedAt: 0, valid: false, status: 'not_checked' };
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

const csp = {
    defaultSrc: ["'self'"],
    baseUri: ["'self'"],
    frameAncestors: ["'none'"],
    objectSrc: ["'none'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    fontSrc: ["'self'", 'data:'],
    imgSrc: ["'self'", 'data:', 'https:'],
    connectSrc: ["'self'"],
    formAction: ["'self'"],
    upgradeInsecureRequests: production ? [] : null
};
// Helmet treats a null directive as an explicit opt-out from its default value.
app.use(helmet({
    contentSecurityPolicy: { directives: csp },
    crossOriginEmbedderPolicy: false,
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

const defaultJsonParser = express.json({ limit: '100kb', strict: true });
const bulkProductsJsonParser = express.json({ limit: '1mb', strict: true });
const uploadJsonParser = express.json({ limit: '4mb', strict: true });
app.use((req, res, next) => {
    // Parse large image uploads only after authentication inside the route handler.
    if (req.method === 'POST' && req.path === '/api/uploads/image') return next();
    if (req.method === 'POST' && req.path === '/api/products') return bulkProductsJsonParser(req, res, next);
    return defaultJsonParser(req, res, next);
});
app.use(express.urlencoded({ extended: false, limit: '20kb' }));

const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'تم تجاوز الحد المسموح من الطلبات، حاول لاحقاً.' } });
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: allowDemoMode ? 100 : 10, standardHeaders: 'draft-8', legacyHeaders: false, skipSuccessfulRequests: true, message: { error: 'محاولات دخول كثيرة. حاول بعد 15 دقيقة.' } });
const publicWriteLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'طلبات كثيرة. حاول لاحقاً.' } });
app.use('/api', apiLimiter);

async function createEnrollmentCode(userId) {
    const code = crypto.randomBytes(32).toString('hex');
    const digest = security.enrollmentDigest(code);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60_000).toISOString();
    await db.issueEnrollment(userId, digest, expiresAt);
    return code;
}

function ensureConfigured(req, res, next) {
    if (!db.configured && !allowDemoMode) {
        return next(publicError('الخدمة غير مهيأة بعد: إعدادات Supabase ناقصة. أضف SUPABASE_URL وSUPABASE_SERVICE_KEY في إعدادات المشروع على Vercel، ثم أعد النشر. بعد ذلك أنشئ أول حساب مالك بالأمر npm run bootstrap-owner.', 503));
    }
    if (!JWT_SECRET || JWT_SECRET.length < 32) return next(publicError('إعدادات الحماية غير مكتملة: أضف ADMIN_JWT_SECRET بطول 32 حرفاً على الأقل في Vercel ثم أعد النشر.', 503));
    if (process.env.TOTP_ENCRYPTION_KEY?.trim() && process.env.TOTP_ENCRYPTION_KEY.trim().length < 32) {
        return next(publicError('إعدادات الحماية غير مكتملة: يجب أن يكون TOTP_ENCRYPTION_KEY بطول 32 حرفاً على الأقل.', 503));
    }
    next();
}

async function requireStoreLicense(req, res, next) {
    if (!licenseRequired) return next();
    if (!storeActivationKey || !storeLicenseDomain) return next(publicError('هذا المتجر يحتاج إلى مفتاح تفعيل صالح.', 402));
    try {
        const cacheIsFresh = Date.now() - licenseCache.checkedAt < 12 * 60 * 60 * 1000;
        if (!cacheIsFresh) {
            const result = await db.verifyActivation(storeActivationKey, security.cleanDomain(storeLicenseDomain));
            licenseCache.checkedAt = Date.now();
            licenseCache.valid = result.valid;
            licenseCache.status = result.status;
        }
        if (!licenseCache.valid) return next(publicError('اشتراك المتجر غير نشط. يرجى التواصل مع الدعم.', 402));
        next();
    } catch (error) {
        next(error);
    }
}

async function requireAuth(req, res, next) {
    try {
        const token = security.parseCookies(req.headers.cookie).dar3a_session;
        if (!token) throw publicError('تسجيل الدخول مطلوب.', 401);
        const payload = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'], issuer: 'dar3a-store', audience: 'dar3a-admin' });
        const user = await db.getUserById(payload.sub);
        if (!user || !user.is_active || user.role !== payload.role) throw publicError('الجلسة غير صالحة.', 401);
        if (Number(payload.tv ?? 0) !== Number(user.token_version ?? 0)) throw publicError('انتهت صلاحية الجلسة. سجّل الدخول مجدداً.', 401);
        if (user.role === 'admin' && (payload.totpVerified !== true || !user.totp_enabled)) throw publicError('سجّل الدخول مجدداً بكلمة المرور ورمز تطبيق المصادقة.', 401);
        const allowedDuringPasswordChange = (req.method === 'POST' && req.path === '/api/auth/change-password') ||
            (req.method === 'GET' && req.path === '/api/auth/me');
        if (user.must_change_password && !allowedDuringPasswordChange) throw publicError('غيّر كلمة المرور المؤقتة قبل استخدام لوحة الإدارة.', 403);
        // Legacy password-only developer sessions must not survive this policy change.
        if (user.role === 'developer') {
            const device = payload.credentialId && await db.getWebAuthnCredential(payload.credentialId);
            if (!security.isDeviceBound(device) || device.user_id !== user.id) throw publicError('سجّل الدخول بجهاز المطور المسجّل.', 401);
        }
        req.credentialId = payload.credentialId;
        req.user = db.withoutSecrets ? db.withoutSecrets(user) : (() => { const { password_hash, ...safe } = user; return safe; })();
        next();
    } catch (error) {
        if (error.public) return next(error);
        return next(publicError('الجلسة غير صالحة.', 401));
    }
}

function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) return next(publicError('ليس لديك الصلاحية المطلوبة.', 403));
        next();
    };
}

app.get('/api/health', (req, res) => {
    const healthy = (db.configured || allowDemoMode) && JWT_SECRET?.length >= 32;
    res.status(healthy ? 200 : 503).json({
        status: healthy ? 'ok' : 'configuration_required',
        database: db.configured ? 'supabase' : allowDemoMode ? 'demo' : 'not_configured',
        configuration: {
            supabaseUrl: Boolean(process.env.SUPABASE_URL?.trim()),
            supabaseServiceKey: Boolean(
                process.env.SUPABASE_SERVICE_KEY?.trim() ||
                process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
                process.env.SUPABASE_SECRET_KEY?.trim()
            ),
            adminJwtSecret: Boolean(JWT_SECRET && JWT_SECRET.length >= 32)
        },
        license: licenseRequired ? licenseCache.status : 'not_required',
        timestamp: new Date().toISOString()
    });
});

app.use('/api', ensureConfigured);

// Public storefront endpoints
app.get('/api/products', requireStoreLicense, async (req, res, next) => {
    try { res.json(await db.getProducts()); } catch (error) { next(error); }
});
app.get('/api/settings', requireStoreLicense, async (req, res, next) => {
    try { res.json(security.publicSettings(await db.getSettings() || {})); } catch (error) { next(error); }
});
app.post('/api/newsletter', requireStoreLicense, publicWriteLimiter, async (req, res, next) => {
    try { await db.addSubscriber(security.cleanEmail(req.body.email)); res.status(201).json({ success: true, message: 'تم الاشتراك بنجاح.' }); } catch (error) { next(error); }
});
app.post('/api/orders', requireStoreLicense, publicWriteLimiter, async (req, res, next) => {
    try {
        const order = await db.createOrder({
            customer_name: security.cleanText(req.body.customer_name, 'الاسم', { required: true, max: 120 }),
            customer_phone: security.cleanPhone(req.body.customer_phone),
            customer_address: security.cleanText(req.body.customer_address, 'العنوان', { max: 300 }) || null,
            notes: security.cleanText(req.body.notes, 'الملاحظات', { max: 1000 }) || null,
            payment_method: ['cash', 'bankak', 'fawry'].includes(req.body.payment_method) ? req.body.payment_method : 'cash',
            coupon: req.body.coupon ? security.cleanText(req.body.coupon, 'الكوبون', { max: 40 }).toUpperCase() : null,
            items: security.cleanItems(req.body.items)
        });
        res.status(201).json({ success: true, order });
    } catch (error) { next(error); }
});
app.post('/api/license/verify', publicWriteLimiter, async (req, res, next) => {
    try {
        const key = security.cleanText(req.body.activationKey, 'مفتاح التفعيل', { required: true, max: 100 });
        const result = await db.verifyActivation(key, security.cleanDomain(req.body.domain));
        res.status(result.valid ? 200 : 403).json(result);
    } catch (error) { next(error); }
});

// Admin sign-in requires password + authenticator code. Initial authenticator
// setup uses a separate one-time grant issued by a Developer/operator.
app.post('/api/auth/login', authLimiter, async (req, res, next) => {
    try {
        const username = security.canonicalUsername(req.body.username);
        const password = String(req.body.password || '');
        const user = await db.getUserByUsername(username);
        const valid = user?.role === 'admin' && user.is_active && password && await bcrypt.compare(password, user.password_hash);
        if (!valid) throw publicError('اسم المستخدم أو كلمة المرور غير صحيحين.', 401);

        if (!user.totp_enabled || !user.totp_secret) {
            return res.status(403).json({
                error: 'هذا الحساب لم يفعّل تطبيق المصادقة بعد. ابدأ الإعداد برمز التفعيل لمرة واحدة.',
                enrollmentRequired: true
            });
        }

        const token = String(req.body.code || '').replace(/\s/g, '');
        if (!/^\d{6}$/.test(token)) return res.status(401).json({ error: 'أدخل رمز التطبيق المكوّن من 6 أرقام.', totpRequired: true });
        const secret = security.decryptTotpSecret(user.totp_secret);
        const verified = verifySync({ token, secret });
        if (!verified.valid) return res.status(401).json({ error: 'رمز التطبيق غير صحيح أو انتهت صلاحيته.', totpRequired: true });
        if (typeof verified.timeStep === 'number' && !await db.consumeTotpStep(user.id, verified.timeStep)) {
            return res.status(401).json({ error: 'تم استخدام هذا الرمز مسبقاً. انتظر الرمز التالي وحاول مجدداً.', totpRequired: true });
        }
        if (typeof verified.timeStep !== 'number') await db.updateUserLogin(user.id);
        res.cookie('dar3a_session', security.signSession(user), security.sessionCookieOptions(production));
        res.json({ success: true, user: db.withoutSecrets ? db.withoutSecrets(user) : { id: user.id, username: user.username, role: user.role, display_name: user.display_name } });
    } catch (error) { next(error); }
});

app.post('/api/auth/totp/setup', authLimiter, async (req, res, next) => {
    try {
        const username = security.canonicalUsername(req.body.username);
        const enrollmentCode = String(req.body.enrollmentCode || '');
        if (!/^[a-f0-9]{64}$/.test(enrollmentCode)) throw publicError('رمز الإعداد غير صالح أو منتهي.', 401);
        const user = await db.getUserByUsername(username);
        if (!user?.is_active || user.role !== 'admin' || user.totp_enabled ||
            !await db.checkEnrollment(user.id, security.enrollmentDigest(enrollmentCode))) {
            throw publicError('رمز الإعداد غير صالح أو منتهي، أو أن المصادقة مفعّلة بالفعل.', 401);
        }
        const pending = user.totp_pending_secret ? security.decryptTotpSecret(user.totp_pending_secret) : generateSecret();
        if (!user.totp_pending_secret) await db.updateUser(user.id, { totp_pending_secret: security.encryptTotpSecret(pending) });
        const uri = generateURI({ issuer: 'Dar3a Store', label: `${user.display_name} (${user.username})`, secret: pending });
        res.set('Cache-Control', 'no-store');
        res.json({ success: true, qrCode: await QRCode.toDataURL(uri), manualKey: pending });
    } catch (error) { next(error); }
});

app.post('/api/auth/totp/confirm', authLimiter, async (req, res, next) => {
    try {
        const username = security.canonicalUsername(req.body.username);
        const enrollmentCode = String(req.body.enrollmentCode || '');
        const token = String(req.body.code || '').replace(/\s/g, '');
        const user = await db.getUserByUsername(username);
        if (!user?.is_active || user.role !== 'admin' || user.totp_enabled || !user.totp_pending_secret ||
            !/^[a-f0-9]{64}$/.test(enrollmentCode) || !await db.checkEnrollment(user.id, security.enrollmentDigest(enrollmentCode))) {
            throw publicError('تعذر تأكيد الإعداد. أعد طلب رمز إعداد جديد من المطور.', 401);
        }
        const secret = security.decryptTotpSecret(user.totp_pending_secret);
        const verified = /^\d{6}$/.test(token) ? verifySync({ token, secret }) : { valid: false };
        if (!verified.valid) throw publicError('الرمز غير صحيح. تأكد من وقت الهاتف وحاول بالرمز الحالي.', 401);
        await db.updateUser(user.id, {
            totp_secret: security.encryptTotpSecret(secret), totp_pending_secret: null,
            totp_enabled: true
        });
        await db.checkEnrollment(user.id, security.enrollmentDigest(enrollmentCode), true);
        res.json({ success: true, message: 'تم تفعيل التطبيق. سجّل الدخول الآن بكلمة المرور ورمز المصادقة.' });
    } catch (error) { next(error); }
});

// A provisioning code can authorize registration, never a dashboard session.
async function authorizeRegistration(req, res, next) {
    if (req.body?.enrollmentCode === undefined) return requireAuth(req, res, next);
    try {
        const code = req.body.enrollmentCode;
        const invalid = () => publicError('رمز إعداد الجهاز غير صالح أو منتهي.', 401);
        if (typeof code !== 'string' || !/^[a-f0-9]{64}$/.test(code)) throw invalid();
        const user = await db.getUserByUsername(security.canonicalUsername(req.body.username));
        const digest = security.enrollmentDigest(code);
        if (!user?.is_active || user.role !== 'developer' || !await db.checkEnrollment(user.id, digest)) throw invalid();
        req.enrollmentHash = digest;
        req.user = user;
        next();
    } catch (error) { next(error); }
}

// WebAuthn platform authenticators use the device's biometric/PIN system. Only
// Developer accounts can register and use a biometric credential.
app.post('/api/auth/webauthn/register/options', authLimiter, authorizeRegistration, requireRole('developer'), async (req, res, next) => {
    try {
        const config = security.getWebAuthnConfig(req, production);
        const credentials = await db.listWebAuthnCredentials(req.user.id);
        const options = await generateRegistrationOptions({
            rpName: config.rpName,
            rpID: config.rpID,
            userName: req.user.username,
            userID: new TextEncoder().encode(req.user.id),
            userDisplayName: req.user.display_name || req.user.username,
            attestationType: 'none',
            timeout: 60000,
            excludeCredentials: credentials.map((credential) => ({ id: credential.credential_id, transports: credential.transports || [] })),
            authenticatorSelection: {
                authenticatorAttachment: 'platform',
                residentKey: 'discouraged',
                userVerification: 'required'
            }
        });
        security.createWebAuthnChallenge(res, req.enrollmentHash || 'register', req.user.id, options.challenge, production);
        res.json(options);
    } catch (error) { next(error); }
});
app.post('/api/auth/webauthn/register/verify', authLimiter, authorizeRegistration, requireRole('developer'), async (req, res, next) => {
    try {
        const ceremony = security.readWebAuthnChallenge(req, req.enrollmentHash || 'register');
        security.clearWebAuthnChallenge(res, production);
        if (ceremony.userId !== req.user.id) throw publicError('جلسة البصمة لا تخص هذا الحساب.', 403);
        const config = security.getWebAuthnConfig(req, production);
        let verification;
        try {
            verification = await verifyRegistrationResponse({
                response: req.body.response,
                expectedChallenge: ceremony.challenge,
                expectedOrigin: config.expectedOrigin,
                expectedRPID: config.rpID,
                requireUserVerification: true
            });
        } catch {
            throw publicError('تعذر التحقق من بصمة الجهاز.', 400);
        }
        if (!verification.verified || !verification.registrationInfo) throw publicError('تعذر التحقق من بصمة الجهاز.', 400);
        const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
        if (credentialDeviceType !== 'singleDevice' || credentialBackedUp) throw publicError('اختر مفتاحاً محفوظاً على هذا الجهاز فقط؛ المفاتيح القابلة للمزامنة غير مقبولة.');
        if (req.enrollmentHash && !await db.checkEnrollment(req.user.id, req.enrollmentHash, true)) throw publicError('انتهت صلاحية رمز الإعداد.', 401);
        const saved = await db.saveWebAuthnCredential({
            user_id: req.user.id,
            credential_id: credential.id,
            public_key: Buffer.from(credential.publicKey).toString('base64url'),
            counter: credential.counter,
            transports: Array.isArray(req.body.response?.response?.transports) ? req.body.response.response.transports : [],
            device_type: credentialDeviceType,
            backed_up: credentialBackedUp,
            name: security.cleanText(req.body.name || 'بصمة هذا الجهاز', 'اسم الجهاز', { max: 80 }) || 'بصمة هذا الجهاز'
        });
        res.status(201).json({ success: true, credential: saved });
    } catch (error) { next(error); }
});
app.post('/api/auth/webauthn/authenticate/options', authLimiter, async (req, res, next) => {
    try {
        const username = security.canonicalUsername(req.body.username);
        const user = await db.getUserByUsername(username);
        if (!user || !user.is_active || user.role !== 'developer') throw publicError('بيانات دخول البصمة غير متاحة لهذا الحساب.', 401);
        const config = security.getWebAuthnConfig(req, production);
        const credentials = (await db.listWebAuthnCredentials(user.id)).filter(security.isDeviceBound);
        if (!credentials.length) throw publicError('لا يوجد مفتاح مرتبط بجهاز لهذا الحساب. استخدم رمز الإعداد من بوابة المطور.', 401);
        const options = await generateAuthenticationOptions({
            rpID: config.rpID,
            timeout: 60000,
            userVerification: 'required',
            allowCredentials: credentials.map((credential) => ({ id: credential.credential_id, transports: credential.transports || [] }))
        });
        security.createWebAuthnChallenge(res, 'authenticate', user.id, options.challenge, production);
        res.json(options);
    } catch (error) { next(error); }
});
app.post('/api/auth/webauthn/authenticate/verify', authLimiter, async (req, res, next) => {
    try {
        const ceremony = security.readWebAuthnChallenge(req, 'authenticate');
        security.clearWebAuthnChallenge(res, production);
        const credentialId = security.cleanText(req.body.response?.id, 'معرف البصمة', { required: true, max: 2048 });
        const credential = await db.getWebAuthnCredential(credentialId);
        if (!security.isDeviceBound(credential) || credential.user_id !== ceremony.userId) throw publicError('بصمة الجهاز غير معروفة.', 401);
        const user = await db.getUserById(ceremony.userId);
        if (!user || !user.is_active || user.role !== 'developer') throw publicError('الحساب غير متاح لدخول البصمة.', 401);
        const config = security.getWebAuthnConfig(req, production);
        let verification;
        try {
            verification = await verifyAuthenticationResponse({
                response: req.body.response,
                expectedChallenge: ceremony.challenge,
                expectedOrigin: config.expectedOrigin,
                expectedRPID: config.rpID,
                credential: {
                    id: credential.credential_id,
                    publicKey: new Uint8Array(Buffer.from(credential.public_key, 'base64url')),
                    counter: Number(credential.counter),
                    transports: credential.transports || []
                },
                requireUserVerification: true
            });
        } catch {
            throw publicError('تعذر التحقق من بصمة الجهاز.', 401);
        }
        if (!verification.verified || verification.authenticationInfo.credentialDeviceType !== 'singleDevice' || verification.authenticationInfo.credentialBackedUp) throw publicError('تعذر التحقق من بصمة الجهاز.', 401);
        await db.updateWebAuthnCredential(credential.credential_id, verification.authenticationInfo.newCounter);
        res.cookie('dar3a_session', security.signSession(user, credentialId), security.sessionCookieOptions(production));
        res.json({ success: true, user: db.withoutSecrets ? db.withoutSecrets(user) : { id: user.id, username: user.username, role: user.role, display_name: user.display_name } });
    } catch (error) { next(error); }
});
app.get('/api/auth/webauthn/credentials', requireAuth, requireRole('developer'), async (req, res, next) => {
    try { res.json(await db.listWebAuthnCredentials(req.user.id)); } catch (error) { next(error); }
});
app.delete('/api/auth/webauthn/credentials/:credentialId', requireAuth, requireRole('developer'), async (req, res, next) => {
    try {
        await db.deleteWebAuthnCredential(req.user.id, security.cleanText(req.params.credentialId, 'معرف البصمة', { required: true, max: 2048 }));
        res.json({ success: true });
    } catch (error) { next(error); }
});

app.post('/api/auth/change-password', requireAuth, async (req, res, next) => {
    try {
        const currentPassword = String(req.body.currentPassword || '');
        const newPassword = security.validPassword(req.body.newPassword);
        const user = await db.getUserById(req.user.id);
        if (!user || !await bcrypt.compare(currentPassword, user.password_hash)) {
            throw publicError('كلمة المرور الحالية غير صحيحة.', 401);
        }
        if (await bcrypt.compare(newPassword, user.password_hash)) {
            throw publicError('اختر كلمة مرور جديدة مختلفة عن الحالية.');
        }
        const updated = await db.updateUser(req.user.id, {
            password_hash: await bcrypt.hash(newPassword, 12),
            must_change_password: false,
            token_version: Number(user.token_version || 0) + 1
        });
        const refreshed = await db.getUserById(req.user.id);
        if (refreshed) res.cookie('dar3a_session', security.signSession(refreshed, req.credentialId), security.sessionCookieOptions(production));
        res.json({ success: true, user: updated, message: 'تم تغيير كلمة المرور بنجاح.' });
    } catch (error) { next(error); }
});
app.post('/api/auth/logout', (req, res) => {
    res.clearCookie('dar3a_session', { httpOnly: true, secure: production, sameSite: 'strict', path: '/' });
    res.json({ success: true });
});
app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: req.user }));

// Developer dashboard and store administration
app.get('/api/dashboard', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try { res.json(await db.getDashboardStats()); } catch (error) { next(error); }
});
app.post('/api/uploads/image', requireAuth, requireRole('developer', 'admin'), uploadJsonParser, async (req, res, next) => {
    try {
        const file = security.parseImageUpload(req.body?.dataUrl);
        const uploaded = await db.uploadProductImage(file);
        res.status(201).json({ success: true, ...uploaded });
    } catch (error) { next(error); }
});
app.post('/api/products', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try {
        if (!Array.isArray(req.body.products) || req.body.products.length > 1000) throw publicError('قائمة المنتجات غير صحيحة.');
        const products = req.body.products.map(security.cleanProduct);
        if (new Set(products.map((product) => product.id)).size !== products.length) throw publicError('معرفات المنتجات يجب أن تكون فريدة.');
        await db.replaceAllProducts(products);
        res.json({ success: true });
    } catch (error) { next(error); }
});
app.put('/api/products/:id', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try {
        const product = security.cleanProduct({ ...(req.body?.product || req.body), id: req.params.id });
        res.json({ success: true, product: await db.upsertProduct(product) });
    } catch (error) { next(error); }
});
app.delete('/api/products/:id', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try {
        const id = security.cleanText(req.params.id, 'معرف المنتج', { required: true, max: 100 });
        if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw publicError('معرف المنتج غير صحيح.');
        await db.deleteProduct(id);
        res.json({ success: true });
    } catch (error) { next(error); }
});
app.post('/api/settings', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try {
        const current = await db.getSettings() || {};
        await db.saveSettings({ ...current, ...security.cleanSettings(req.body) });
        res.json({ success: true });
    } catch (error) { next(error); }
});
app.get('/api/coupons', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try { res.json(await db.getCoupons()); } catch (error) { next(error); }
});
app.post('/api/coupons', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try {
        const coupon = {
            code: security.cleanText(req.body.coupon?.code ?? req.body.code, 'الكود', { required: true, max: 40 }).toUpperCase(),
            type: ['percent', 'fixed'].includes(req.body.coupon?.type ?? req.body.type) ? (req.body.coupon?.type ?? req.body.type) : 'percent',
            discount: security.positiveNumber(req.body.coupon?.discount ?? req.body.discount, 'قيمة الخصم', { min: 0.01 }),
            min_order: security.positiveNumber(req.body.coupon?.min_order ?? req.body.coupon?.minOrder ?? req.body.min_order ?? 0, 'الحد الأدنى'),
            active: (req.body.coupon?.active ?? req.body.active) !== false,
            expires_at: req.body.coupon?.expires_at ?? req.body.expires_at ?? null
        };
        if (coupon.type === 'percent' && coupon.discount > 100) throw publicError('نسبة الخصم لا يمكن أن تتجاوز 100%.');
        res.status(201).json({ success: true, coupon: await db.addCoupon(coupon) });
    } catch (error) { next(error); }
});
app.delete('/api/coupons', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try { await db.deleteCoupon(security.cleanText(req.body.couponCode, 'كود الكوبون', { required: true, max: 40 })); res.json({ success: true }); } catch (error) { next(error); }
});
app.get('/api/orders', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try { res.json(await db.getOrders()); } catch (error) { next(error); }
});
app.patch('/api/orders/:id/status', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try {
        const status = security.cleanText(req.body.status, 'حالة الطلب', { required: true, max: 20 });
        if (!['new', 'confirmed', 'delivered', 'cancelled'].includes(status)) throw publicError('حالة الطلب غير صحيحة.');
        res.json({ success: true, order: await db.updateOrderStatus(req.params.id, status) });
    } catch (error) { next(error); }
});
app.get('/api/newsletter', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try { res.json(await db.getSubscribers()); } catch (error) { next(error); }
});
app.delete('/api/newsletter', requireAuth, requireRole('developer', 'admin'), async (req, res, next) => {
    try { await db.deleteSubscriber(req.body.email === 'all' ? 'all' : security.cleanEmail(req.body.email)); res.json({ success: true }); } catch (error) { next(error); }
});
app.get('/api/users', requireAuth, requireRole('developer'), async (req, res, next) => {
    try { res.json(await db.listUsers()); } catch (error) { next(error); }
});
app.post('/api/users', requireAuth, requireRole('developer'), async (req, res, next) => {
    try {
        const role = security.cleanText(req.body.role, 'الدور', { required: true, max: 20 });
        if (!['developer', 'admin'].includes(role)) throw publicError('الدور غير صحيح.');
        const password = security.validPassword(req.body.password);
        const user = await db.createUser({
            username: security.canonicalUsername(req.body.username),
            display_name: security.cleanText(req.body.display_name, 'الاسم الظاهر', { required: true, max: 100 }),
            role,
            password_hash: await bcrypt.hash(password, 12)
        });
        const enrollmentCode = role === 'admin' ? await createEnrollmentCode(user.id) : undefined;
        res.status(201).json({ success: true, user, enrollmentCode });
    } catch (error) { next(error); }
});
app.patch('/api/users/:id', requireAuth, requireRole('developer'), async (req, res, next) => {
    try {
        if (req.params.id === req.user.id && (req.body.is_active === false || (req.body.role && req.body.role !== 'developer'))) throw publicError('لا يمكنك تعطيل أو خفض صلاحيات حساب المطور الحالي.');
        const target = await db.getUserById(req.params.id);
        if (!target) throw publicError('المستخدم غير موجود.', 404);
        const changes = {};
        let revokeSessions = false;
        if (req.body.resetTotp === true) {
            changes.totp_secret = null;
            changes.totp_pending_secret = null;
            changes.totp_enabled = false;
            changes.totp_last_step = null;
            revokeSessions = true;
        }
        if (req.body.display_name !== undefined) changes.display_name = security.cleanText(req.body.display_name, 'الاسم الظاهر', { required: true, max: 100 });
        if (req.body.is_active !== undefined) {
            changes.is_active = Boolean(req.body.is_active);
            if (!changes.is_active) revokeSessions = true;
        }
        if (req.body.role !== undefined) {
            if (!['developer', 'admin'].includes(req.body.role)) throw publicError('الدور غير صحيح.');
            changes.role = req.body.role;
            if (changes.role !== target.role) revokeSessions = true;
        }
        if (req.body.password !== undefined) {
            changes.password_hash = await bcrypt.hash(security.validPassword(req.body.password), 12);
            revokeSessions = true;
        }
        if (!Object.keys(changes).length) throw publicError('لا توجد تعديلات للحفظ.');
        if (revokeSessions) changes.token_version = Number(target.token_version || 0) + 1;
        const user = await db.updateUser(req.params.id, changes);
        const enrollmentCode = req.body.resetTotp === true && user.role === 'admin'
            ? await createEnrollmentCode(user.id)
            : undefined;
        res.json({ success: true, user, enrollmentCode });
    } catch (error) { next(error); }
});

// Developer portal: annual subscriptions, activation and renewal tracking.
app.get('/api/developer/subscriptions', requireAuth, requireRole('developer'), async (req, res, next) => {
    try { res.json(await db.listSubscriptions()); } catch (error) { next(error); }
});
app.post('/api/developer/subscriptions', requireAuth, requireRole('developer'), async (req, res, next) => {
    try {
        const subscription = await db.createSubscription({
            client_name: security.cleanText(req.body.client_name, 'اسم العميل', { required: true, max: 160 }),
            contact_name: security.cleanText(req.body.contact_name, 'اسم جهة الاتصال', { max: 160 }) || null,
            contact_email: req.body.contact_email ? security.cleanEmail(req.body.contact_email) : null,
            contact_phone: req.body.contact_phone ? security.cleanPhone(req.body.contact_phone) : null,
            domain: security.cleanDomain(req.body.domain),
            plan: 'annual', status: 'pending', notes: security.cleanText(req.body.notes, 'الملاحظات', { max: 2000 }) || null,
            starts_at: null, expires_at: null, activation_key_hash: null
        });
        await db.addSubscriptionEvent(subscription.id, 'created', req.user.id, { domain: subscription.domain });
        res.status(201).json({ success: true, subscription });
    } catch (error) { next(error); }
});
app.post('/api/developer/subscriptions/:id/action', requireAuth, requireRole('developer'), async (req, res, next) => {
    try {
        const action = security.cleanText(req.body.action, 'الإجراء', { required: true, max: 20 });
        const subscription = await db.getSubscription(req.params.id);
        if (!subscription) throw publicError('الاشتراك غير موجود.', 404);
        let changes;
        let key;
        if (action === 'activate') {
            key = security.activationKey();
            changes = { status: 'active', starts_at: new Date().toISOString(), expires_at: security.oneYearFrom(), activation_key_hash: security.hashActivationKey(key), activation_count: 0, last_activated_at: null };
        } else if (action === 'renew') {
            const base = subscription.expires_at && new Date(subscription.expires_at) > new Date() ? new Date(subscription.expires_at) : new Date();
            changes = { status: 'active', starts_at: subscription.starts_at || new Date().toISOString(), expires_at: security.oneYearFrom(base) };
            if (!subscription.activation_key_hash) { key = security.activationKey(); changes.activation_key_hash = security.hashActivationKey(key); }
        } else if (action === 'suspend') {
            changes = { status: 'suspended' };
        } else if (action === 'revoke') {
            changes = { status: 'revoked', activation_key_hash: null };
        } else {
            throw publicError('الإجراء غير مدعوم.');
        }
        const updated = await db.updateSubscription(subscription.id, changes);
        await db.addSubscriptionEvent(subscription.id, action, req.user.id, { status: updated.status });
        res.json({ success: true, subscription: updated, activationKey: key || undefined, message: key ? 'احفظ مفتاح التفعيل الآن؛ لن يظهر مرة أخرى.' : undefined });
    } catch (error) { next(error); }
});

app.use('/api', (req, res, next) => next(publicError('المسار غير موجود.', 404)));
app.use((error, req, res, next) => {
    const status = Number(error.status) || 500;
    if (status >= 500) console.error('API error:', error.message);
    res.status(status).json({ error: error.public ? error.message : 'حدث خطأ داخلي. حاول لاحقاً.' });
});

module.exports = app;

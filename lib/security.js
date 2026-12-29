// lib/security.js — validation, cryptography, cookies, and upload checks for Dar3a Store
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const ALLOWED_LOGO_ICONS = new Set(['fa-shield-halved', 'fa-store', 'fa-crown', 'fa-rocket', 'fa-star']);
const ALLOWED_PRODUCT_TYPES = ['movies', 'series', 'programs', 'pcgames', 'playstation', 'component'];
const ALLOWED_COMPONENT_TYPES = ['cpu', 'motherboard', 'gpu', 'ram', 'storage', 'psu', 'case'];

function publicError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    error.public = true;
    return error;
}

function getJwtSecret() {
    return process.env.ADMIN_JWT_SECRET;
}

function getTotpSecretBase() {
    return process.env.TOTP_ENCRYPTION_KEY?.trim() || getJwtSecret();
}

function totpCipherKey(secretBase) {
    return crypto.createHash('sha256').update(`${secretBase}:dar3a-totp:v1`).digest();
}

function encryptTotpSecret(secret) {
    const key = totpCipherKey(getTotpSecretBase());
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return `v1:${iv.toString('base64url')}:${cipher.getAuthTag().toString('base64url')}:${encrypted.toString('base64url')}`;
}

function decryptWithSecret(value, secretBase) {
    const [version, iv, tag, encrypted] = String(value).split(':');
    if (version !== 'v1' || !iv || !tag || !encrypted) throw new Error('Invalid encrypted TOTP secret format');
    const decipher = crypto.createDecipheriv('aes-256-gcm', totpCipherKey(secretBase), Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64url')), decipher.final()]).toString('utf8');
}

function decryptTotpSecret(value) {
    if (!value) return null;
    const primary = getTotpSecretBase();
    const fallback = getJwtSecret();
    try {
        return decryptWithSecret(value, primary);
    } catch (error) {
        if (primary !== fallback && fallback) return decryptWithSecret(value, fallback);
        throw error;
    }
}

function enrollmentDigest(code) {
    return crypto.createHash('sha256').update(code).digest('hex');
}

function parseCookies(header = '') {
    return header.split(';').reduce((cookies, piece) => {
        const index = piece.indexOf('=');
        if (index > -1) cookies[piece.slice(0, index).trim()] = decodeURIComponent(piece.slice(index + 1).trim());
        return cookies;
    }, {});
}

function sessionCookieOptions(production) {
    return {
        httpOnly: true,
        secure: production,
        sameSite: 'strict',
        path: '/',
        maxAge: 8 * 60 * 60 * 1000
    };
}

function webAuthnCookieOptions(production) {
    return {
        httpOnly: true,
        secure: production,
        sameSite: 'strict',
        path: '/api/auth/webauthn',
        maxAge: 5 * 60 * 1000
    };
}

function getWebAuthnConfig(req, production) {
    const rpID = (process.env.WEBAUTHN_RP_ID?.trim() || req.hostname).toLowerCase();
    const expectedOrigin = process.env.WEBAUTHN_ORIGIN?.trim() || `${req.protocol}://${req.get('host')}`;
    if (production && (!process.env.WEBAUTHN_RP_ID || !process.env.WEBAUTHN_ORIGIN)) {
        throw publicError('إعداد البصمة غير مكتمل في بيئة الإنتاج.', 503);
    }
    try {
        const origin = new URL(expectedOrigin);
        const originHost = origin.hostname.toLowerCase();
        const originIsExact = origin.origin === expectedOrigin;
        const rpMatchesOrigin = originHost === rpID || originHost.endsWith(`.${rpID}`);
        if (!rpID || !originIsExact || !rpMatchesOrigin || !['http:', 'https:'].includes(origin.protocol) || (production && origin.protocol !== 'https:')) {
            throw new Error('invalid WebAuthn configuration');
        }
    } catch {
        throw publicError('إعداد البصمة غير صحيح. راجع نطاق RP والأصل HTTPS.', 503);
    }
    return { rpID, expectedOrigin, rpName: process.env.WEBAUTHN_RP_NAME?.trim() || 'Dar3a Store' };
}

function createWebAuthnChallenge(res, action, userId, challenge, production) {
    const token = jwt.sign({ action, userId, challenge }, getJwtSecret(), {
        algorithm: 'HS256', issuer: 'dar3a-store', audience: 'dar3a-webauthn', expiresIn: '5m'
    });
    res.cookie('dar3a_webauthn', token, webAuthnCookieOptions(production));
}

function readWebAuthnChallenge(req, action) {
    try {
        const token = parseCookies(req.headers.cookie).dar3a_webauthn;
        if (!token) throw publicError('انتهت جلسة البصمة. حاول مرة أخرى.', 401);
        const payload = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'], issuer: 'dar3a-store', audience: 'dar3a-webauthn' });
        if (payload.action !== action || !payload.userId || !payload.challenge) throw publicError('جلسة البصمة غير صالحة.', 401);
        return payload;
    } catch (error) {
        if (error.public) throw error;
        throw publicError('جلسة البصمة غير صالحة.', 401);
    }
}

function clearWebAuthnChallenge(res, production) {
    res.clearCookie('dar3a_webauthn', { httpOnly: true, secure: production, sameSite: 'strict', path: '/api/auth/webauthn' });
}

function canonicalUsername(value) {
    const username = String(value || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,64}$/.test(username)) throw publicError('اسم المستخدم يجب أن يتكون من 3 إلى 64 حرفاً أو رقماً إنجليزياً.');
    return username;
}

function validPassword(value) {
    const password = String(value || '');
    if (password.length < 12 || password.length > 128 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        throw publicError('كلمة المرور يجب أن تكون 12 حرفاً على الأقل وتحتوي حروفاً وأرقاماً.');
    }
    return password;
}

function cleanText(value, field, { required = false, max = 500 } = {}) {
    const text = typeof value === 'string' ? value.trim() : '';
    if (required && !text) throw publicError(`${field} مطلوب.`);
    if (text.length > max) throw publicError(`${field} أطول من الحد المسموح.`);
    return text;
}

function cleanEmail(value) {
    const email = String(value || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u.test(email) || email.length > 254) throw publicError('البريد الإلكتروني غير صحيح.');
    return email;
}

function cleanPhone(value) {
    const phone = String(value || '').trim();
    if (!/^[+0-9][0-9\s-]{6,24}$/u.test(phone)) throw publicError('رقم الهاتف غير صحيح.');
    return phone;
}

function cleanDomain(value) {
    let domain = String(value || '').trim().toLowerCase();
    domain = domain.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '');
    if (!/^(localhost|[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+)$/u.test(domain) || domain.length > 253) {
        throw publicError('النطاق غير صحيح. أدخل النطاق فقط مثل store.example.com.');
    }
    return domain;
}

function positiveNumber(value, field, { min = 0, max = 1000000000 } = {}) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < min || number > max) throw publicError(`${field} غير صحيح.`);
    return number;
}

function cleanProduct(product) {
    if (!product || typeof product !== 'object' || Array.isArray(product)) throw publicError('بيانات المنتج غير صحيحة.');
    const id = cleanText(product.id, 'معرف المنتج', { required: true, max: 100 });
    if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw publicError('معرف المنتج غير صحيح.');
    const type = cleanText(product.type || 'movies', 'نوع المنتج', { required: true, max: 40 });
    if (!ALLOWED_PRODUCT_TYPES.includes(type)) throw publicError('نوع المنتج غير مدعوم.');
    const stock = positiveNumber(product.stock ?? 0, 'المخزون', { min: 0, max: 1000000 });
    if (!Number.isInteger(stock)) throw publicError('المخزون يجب أن يكون رقماً صحيحاً.');
    const componentType = product.component_type || product.componentType || null;
    if (componentType && !ALLOWED_COMPONENT_TYPES.includes(componentType)) throw publicError('نوع قطعة الكمبيوتر غير صحيح.');
    const specs = product.specs || {};
    if (typeof specs !== 'object' || Array.isArray(specs) || JSON.stringify(specs).length > 10000) throw publicError('مواصفات المنتج غير صحيحة.');
    const rawImage = typeof product.image === 'string' ? product.image.trim() : '';
    if (/^data:/i.test(rawImage)) throw publicError('لا يُسمح بحفظ الصور بصيغة Base64. استخدم أداة الرفع أو رابط HTTPS أو مساراً داخلياً آمناً.');
    const image = cleanText(rawImage, 'رابط الصورة', { max: 2000 }) || null;
    const isSafeHttpsImage = image && /^https:\/\/[a-zA-Z0-9.-]+(?::\d+)?(?:\/[^\s"'<>]*)?$/i.test(image);
    const isSafeLocalImage = image && !/^(?:\/\/|[a-zA-Z][a-zA-Z0-9+.-]*:)/.test(image) && !/[\\"'<>\u0000-\u001f\u007f]/.test(image);
    if (image && !isSafeHttpsImage && !isSafeLocalImage) {
        throw publicError('رابط الصورة يجب أن يكون HTTPS أو مساراً داخلياً آمناً.');
    }
    return {
        id,
        type,
        name: cleanText(product.name, 'اسم المنتج', { required: true, max: 160 }),
        price: positiveNumber(product.price, 'السعر'),
        brand: cleanText(product.brand, 'العلامة التجارية', { max: 100 }) || null,
        image,
        description: cleanText(product.description, 'الوصف', { max: 3000 }) || null,
        specs,
        stock,
        component_type: componentType
    };
}

function publicSettings(settings) {
    const fields = ['name', 'tagline', 'currency', 'phone', 'whatsapp', 'address', 'hours', 'website', 'primaryColor', 'secondaryColor', 'logoIcon', 'mainLogo', 'favicon', 'bgAnimation', 'developerName', 'developerUrl', 'copyright', 'chatbotUrl'];
    return Object.fromEntries(fields.filter((field) => settings?.[field] !== undefined).map((field) => [field, settings[field]]));
}

function cleanSettings(settings) {
    const clean = publicSettings(settings || {});
    for (const field of ['name', 'tagline', 'currency', 'phone', 'whatsapp', 'address', 'hours', 'website', 'logoIcon', 'mainLogo', 'favicon', 'bgAnimation', 'developerName', 'developerUrl', 'copyright', 'chatbotUrl']) {
        if (clean[field] !== undefined) clean[field] = cleanText(clean[field], field, { max: field === 'mainLogo' || field === 'favicon' || field === 'website' || field === 'developerUrl' ? 2000 : 180 });
    }
    if (clean.logoIcon !== undefined && clean.logoIcon && !ALLOWED_LOGO_ICONS.has(clean.logoIcon)) {
        throw publicError('أيقونة الشعار غير مدعومة.');
    }
    if (clean.bgAnimation !== undefined && clean.bgAnimation && !['particles', 'none'].includes(clean.bgAnimation)) {
        throw publicError('خيار الخلفية المتحركة غير صحيح.');
    }
    for (const field of ['primaryColor', 'secondaryColor']) {
        if (clean[field] !== undefined && clean[field] && !/^#[0-9a-fA-F]{6}$/.test(clean[field])) throw publicError('صيغة اللون غير صحيحة.');
    }
    if (clean.whatsapp) clean.whatsapp = clean.whatsapp.replace(/\D/g, '');
    for (const field of ['website', 'developerUrl', 'mainLogo', 'favicon', 'chatbotUrl']) {
        if (!clean[field]) continue;
        const value = clean[field];
        if (/^data:/i.test(value)) throw publicError('لا يُسمح بحفظ الصور بصيغة Base64. استخدم أداة الرفع أو رابط HTTPS أو مساراً داخلياً آمناً.');
        const isSafeRelativePath = /^(?:\.?\/)?[a-zA-Z0-9_./-]+(?:\?[a-zA-Z0-9_=&.-]+)?$/.test(value);
        const isSafeHttpsUrl = /^https:\/\/[a-zA-Z0-9.-]+(?:\/[^\s]*)?$/i.test(value);
        if (!isSafeRelativePath && !isSafeHttpsUrl) throw publicError('رابط الإعدادات يجب أن يكون HTTPS أو مساراً داخلياً آمناً.');
    }
    return clean;
}

function cleanItems(items) {
    if (!Array.isArray(items) || items.length < 1 || items.length > 30) throw publicError('السلة فارغة أو تحتوي عناصر كثيرة.');
    const merged = new Map();
    for (const item of items) {
        if (!item || typeof item !== 'object') throw publicError('عنصر السلة غير صحيح.');
        const quantity = Number(item.quantity);
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw publicError('كمية المنتج غير صحيحة.');
        if (item.type === 'custom_build' && Array.isArray(item.components)) {
            for (const component of item.components) {
                const id = cleanText(component.id, 'معرف القطعة', { required: true, max: 100 });
                merged.set(id, (merged.get(id) || 0) + quantity);
            }
        } else {
            const id = cleanText(item.id, 'معرف المنتج', { required: true, max: 100 });
            merged.set(id, (merged.get(id) || 0) + quantity);
        }
    }
    if (merged.size > 30 || [...merged.values()].some((quantity) => quantity > 20)) throw publicError('كمية المنتجات غير صحيحة.');
    return [...merged].map(([id, quantity]) => ({ id, quantity }));
}

function signSession(user, credentialId) {
    return jwt.sign({
        sub: user.id,
        role: user.role,
        username: user.username,
        credentialId,
        tv: Number(user.token_version || 0),
        totpVerified: user.role === 'admin' && user.totp_enabled === true
    }, getJwtSecret(), {
        algorithm: 'HS256', issuer: 'dar3a-store', audience: 'dar3a-admin', expiresIn: '8h'
    });
}

function isDeviceBound(credential) {
    return credential?.device_type === 'singleDevice' && credential.backed_up === false;
}

function activationKey() {
    return `DAR3A-${crypto.randomBytes(18).toString('hex').toUpperCase()}`;
}

function hashActivationKey(key) {
    return crypto.createHash('sha256').update(key).digest('hex');
}

function oneYearFrom(date = new Date()) {
    const result = new Date(date);
    result.setUTCFullYear(result.getUTCFullYear() + 1);
    return result.toISOString();
}

// Inspects magic bytes rather than trusting the client-declared MIME type.
// SVG is intentionally disallowed to prevent stored script execution.
function detectImageType(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
        buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a) {
        return { contentType: 'image/png', extension: 'png' };
    }
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        return { contentType: 'image/jpeg', extension: 'jpg' };
    }
    if (buffer.subarray(0, 6).toString('ascii') === 'GIF87a' || buffer.subarray(0, 6).toString('ascii') === 'GIF89a') {
        return { contentType: 'image/gif', extension: 'gif' };
    }
    if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
        return { contentType: 'image/webp', extension: 'webp' };
    }
    return null;
}

function parseImageUpload(dataUrl, maxBytes = 2 * 1024 * 1024) {
    const raw = typeof dataUrl === 'string' ? dataUrl.trim() : '';
    const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i.exec(raw);
    if (!match) throw publicError('صيغة الصورة غير مدعومة. استخدم PNG أو JPEG أو WebP أو GIF.');
    const buffer = Buffer.from(match[2], 'base64');
    if (!buffer.length || buffer.length > maxBytes) {
        throw publicError('حجم الصورة يتجاوز الحد المسموح (2 ميجابايت).');
    }
    const detected = detectImageType(buffer);
    if (!detected) throw publicError('ملف الصورة غير صالح أو تالف.');
    return { buffer, ...detected };
}

module.exports = {
    ALLOWED_LOGO_ICONS,
    publicError,
    encryptTotpSecret,
    decryptTotpSecret,
    enrollmentDigest,
    parseCookies,
    sessionCookieOptions,
    webAuthnCookieOptions,
    getWebAuthnConfig,
    createWebAuthnChallenge,
    readWebAuthnChallenge,
    clearWebAuthnChallenge,
    canonicalUsername,
    validPassword,
    cleanText,
    cleanEmail,
    cleanPhone,
    cleanDomain,
    positiveNumber,
    cleanProduct,
    publicSettings,
    cleanSettings,
    cleanItems,
    signSession,
    isDeviceBound,
    activationKey,
    hashActivationKey,
    oneYearFrom,
    detectImageType,
    parseImageUpload
};

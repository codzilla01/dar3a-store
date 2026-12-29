// database.js
// طبقة البيانات الإنتاجية. لا تستخدم إلا بمفتاح Supabase service_role داخل الخادم.
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL?.trim();
const serviceKey = (
    process.env.SUPABASE_SERVICE_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim()
);
const configured = Boolean(supabaseUrl && serviceKey);

const supabase = configured
    ? createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: (...args) => globalThis.fetch(...args) }
    })
    : null;

function configurationError() {
    const error = new Error('قاعدة البيانات غير مهيأة. أضف SUPABASE_URL و SUPABASE_SERVICE_KEY.');
    error.code = 'DATABASE_NOT_CONFIGURED';
    return error;
}

function client() {
    if (!supabase) throw configurationError();
    return supabase;
}

const DATABASE_ERRORS = {
    ORDER_ITEMS_REQUIRED: { status: 400, message: 'السلة فارغة أو عناصر الطلب غير صحيحة.' },
    INVALID_ITEM_QUANTITY: { status: 400, message: 'كمية المنتج غير صحيحة.' },
    PRODUCT_NOT_FOUND: { status: 404, message: 'أحد المنتجات المطلوبة غير موجود.' },
    INSUFFICIENT_STOCK: { status: 409, message: 'الكمية المطلوبة غير متوفرة في المخزون.' },
    INVALID_COUPON: { status: 400, message: 'كود الخصم غير صالح أو غير متاح لهذا الطلب.' },
    PRODUCTS_ARRAY_REQUIRED: { status: 400, message: 'قائمة المنتجات غير صحيحة.' }
};

function throwIfError(error, context) {
    if (!error) return;
    const rawMessage = String(error.message || '');
    for (const [token, mapped] of Object.entries(DATABASE_ERRORS)) {
        if (rawMessage.includes(token)) {
            const wrapped = new Error(mapped.message);
            wrapped.status = mapped.status;
            wrapped.public = true;
            wrapped.code = token;
            throw wrapped;
        }
    }
    if (error.code === '23505') {
        const wrapped = new Error(`${context}: السجل موجود بالفعل.`);
        wrapped.status = 409;
        wrapped.public = true;
        wrapped.code = error.code;
        throw wrapped;
    }
    if (error.code === '22P02') {
        const wrapped = new Error(`${context}: صيغة المعرف أو القيمة غير صحيحة.`);
        wrapped.status = 400;
        wrapped.public = true;
        wrapped.code = error.code;
        throw wrapped;
    }
    if (error.code === 'PGRST116') {
        const wrapped = new Error(`${context}: السجل غير موجود.`);
        wrapped.status = 404;
        wrapped.public = true;
        wrapped.code = error.code;
        throw wrapped;
    }
    const wrapped = new Error(`${context}: ${rawMessage}`);
    wrapped.code = error.code;
    throw wrapped;
}

function withoutSecrets(user) {
    if (!user) return null;
    const { password_hash, totp_secret, totp_pending_secret, totp_last_step, token_version, ...safeUser } = user;
    return safeUser;
}

const productFields = ['id', 'type', 'name', 'price', 'brand', 'image', 'description', 'specs', 'stock', 'component_type'];
function cleanProduct(product) {
    const clean = {};
    for (const field of productFields) {
        if (product[field] !== undefined) clean[field] = product[field];
    }
    if (product.componentType !== undefined && clean.component_type === undefined) {
        clean.component_type = product.componentType;
    }
    clean.updated_at = new Date().toISOString();
    return clean;
}

async function getProducts() {
    const { data, error } = await client().from('products').select('*').order('created_at', { ascending: false });
    throwIfError(error, 'تعذر جلب المنتجات');
    return data || [];
}

async function replaceAllProducts(products) {
    const cleaned = products.map(cleanProduct);
    const { error } = await client().rpc('replace_store_products', { p_products: cleaned });
    throwIfError(error, 'تعذر حفظ المنتجات');
    return true;
}

async function upsertProduct(product) {
    const cleaned = cleanProduct(product);
    const { data, error } = await client().from('products')
        .upsert(cleaned, { onConflict: 'id' }).select().single();
    throwIfError(error, 'تعذر حفظ المنتج');
    return data;
}

async function deleteProduct(id) {
    const { error } = await client().from('products').delete().eq('id', id);
    throwIfError(error, 'تعذر حذف المنتج');
    return true;
}

async function uploadProductImage({ buffer, contentType, extension }) {
    const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'product-images';
    const filePath = `products/${require('crypto').randomUUID()}.${extension}`;
    const storage = client().storage.from(bucket);
    const { error } = await storage.upload(filePath, buffer, {
        contentType,
        upsert: false,
        cacheControl: '31536000'
    });
    if (error) {
        const wrapped = new Error(
            /bucket/i.test(error.message || '')
                ? `مخزن الصور (${bucket}) غير مهيأ في Supabase Storage. أنشئه كـ public bucket أو أدخل رابط صورة HTTPS.`
                : `تعذر رفع الصورة: ${error.message}`
        );
        wrapped.status = /bucket/i.test(error.message || '') ? 503 : 500;
        wrapped.public = /bucket/i.test(error.message || '');
        throw wrapped;
    }
    const { data } = storage.getPublicUrl(filePath);
    return { url: data.publicUrl, path: filePath };
}

async function getSettings() {
    const { data, error } = await client().from('settings').select('value').eq('key', 'site_settings').maybeSingle();
    throwIfError(error, 'تعذر جلب الإعدادات');
    return data?.value || null;
}

async function saveSettings(settings) {
    const { error } = await client().from('settings').upsert({
        key: 'site_settings', value: settings, updated_at: new Date().toISOString()
    }, { onConflict: 'key' });
    throwIfError(error, 'تعذر حفظ الإعدادات');
    return true;
}

async function getCoupons() {
    const { data, error } = await client().from('coupons').select('*').order('created_at', { ascending: false });
    throwIfError(error, 'تعذر جلب الكوبونات');
    return data || [];
}

async function addCoupon(coupon) {
    const record = {
        code: String(coupon.code).trim().toUpperCase(),
        type: coupon.type,
        discount: coupon.discount,
        min_order: coupon.min_order ?? coupon.minOrder ?? 0,
        expires_at: coupon.expires_at || null,
        active: coupon.active !== false
    };
    const { data, error } = await client().from('coupons').insert(record).select().single();
    throwIfError(error, 'تعذر إضافة الكوبون');
    return data;
}

async function deleteCoupon(code) {
    const { error } = await client().from('coupons').delete().eq('code', String(code).toUpperCase());
    throwIfError(error, 'تعذر حذف الكوبون');
    return true;
}

async function createOrder(order) {
    const { data, error } = await client().rpc('create_store_order', {
        p_customer_name: order.customer_name,
        p_customer_phone: order.customer_phone,
        p_customer_address: order.customer_address || null,
        p_notes: order.notes || null,
        p_payment_method: order.payment_method,
        p_items: order.items,
        p_coupon: order.coupon || null
    });
    throwIfError(error, 'تعذر إنشاء الطلب');
    return data;
}

async function getOrders() {
    const { data, error } = await client().from('orders').select('*').order('created_at', { ascending: false });
    throwIfError(error, 'تعذر جلب الطلبات');
    return data || [];
}

async function updateOrderStatus(id, status) {
    const { data, error } = await client().from('orders').update({ status, updated_at: new Date().toISOString() }).eq('id', id).select().single();
    throwIfError(error, 'تعذر تحديث حالة الطلب');
    return data;
}

async function getSubscribers() {
    const { data, error } = await client().from('subscribers').select('*').order('created_at', { ascending: false });
    throwIfError(error, 'تعذر جلب المشتركين');
    return data || [];
}

async function addSubscriber(email) {
    const { error } = await client().from('subscribers').upsert({ email, created_at: new Date().toISOString() }, { onConflict: 'email', ignoreDuplicates: true });
    throwIfError(error, 'تعذر حفظ الاشتراك');
    return { success: true };
}

async function deleteSubscriber(email) {
    const query = client().from('subscribers').delete();
    const { error } = email === 'all' ? await query.not('email', 'is', null) : await query.eq('email', email);
    throwIfError(error, 'تعذر حذف المشترك');
    return true;
}

async function getUserByUsername(username) {
    const { data, error } = await client().from('admin_users').select('*').eq('username', username).maybeSingle();
    throwIfError(error, 'تعذر التحقق من الحساب');
    return data || null;
}

async function getUserById(id) {
    const { data, error } = await client().from('admin_users').select('*').eq('id', id).maybeSingle();
    throwIfError(error, 'تعذر التحقق من الحساب');
    return data || null;
}

async function updateUserLogin(id) {
    const { error } = await client().from('admin_users').update({ last_login_at: new Date().toISOString() }).eq('id', id);
    throwIfError(error, 'تعذر تحديث جلسة الحساب');
}

async function consumeTotpStep(id, timeStep) {
    const step = Number(timeStep);
    if (!Number.isSafeInteger(step) || step < 0) return false;
    const { data, error } = await client().from('admin_users')
        .update({ totp_last_step: step, last_login_at: new Date().toISOString() })
        .eq('id', id)
        .or(`totp_last_step.is.null,totp_last_step.lt.${step}`)
        .select('id')
        .maybeSingle();
    throwIfError(error, 'تعذر التحقق من رمز المصادقة');
    return Boolean(data);
}

async function listUsers() {
    const { data, error } = await client().from('admin_users')
.select('id, username, display_name, role, is_active, must_change_password, totp_enabled, created_at, updated_at, last_login_at')
        .order('created_at', { ascending: false });
    throwIfError(error, 'تعذر جلب المستخدمين');
    return data || [];
}

async function createUser(user) {
    const { data, error } = await client().from('admin_users').insert({
        username: user.username,
        display_name: user.display_name,
        role: user.role,
        password_hash: user.password_hash,
        is_active: true,
        must_change_password: user.must_change_password === true
    }).select('id, username, display_name, role, is_active, must_change_password, totp_enabled, created_at, updated_at, last_login_at').single();
    throwIfError(error, 'تعذر إنشاء المستخدم');
    return data;
}

async function updateUser(id, changes) {
    const { data, error } = await client().from('admin_users').update({ ...changes, updated_at: new Date().toISOString() })
        .eq('id', id).select('id, username, display_name, role, is_active, must_change_password, totp_enabled, created_at, updated_at, last_login_at').single();
    throwIfError(error, 'تعذر تحديث المستخدم');
    return data;
}

async function issueEnrollment(userId, digest, expiresAt) {
    const { error } = await client().from('device_enrollments').upsert({
        user_id: userId, code_hash: digest, expires_at: expiresAt
    }, { onConflict: 'user_id' });
    throwIfError(error, 'تعذر إصدار رمز الإعداد');
    return true;
}

async function checkEnrollment(userId, digest, consume = false) {
    const table = client().from('device_enrollments');
    let query = (consume ? table.delete() : table.select('user_id')).eq('user_id', userId)
        .eq('code_hash', digest).gt('expires_at', new Date().toISOString());
    if (consume) query = query.select('user_id');
    const { data, error } = await query.maybeSingle();
    throwIfError(error, 'تعذر التحقق من رمز إعداد الجهاز');
    return Boolean(data);
}

async function listWebAuthnCredentials(userId) {
    const { data, error } = await client().from('webauthn_credentials')
        .select('credential_id, name, transports, device_type, backed_up, created_at, last_used_at')
        .eq('user_id', userId).order('created_at', { ascending: false });
    throwIfError(error, 'تعذر جلب مفاتيح البصمة');
    return data || [];
}

async function getWebAuthnCredential(credentialId) {
    const { data, error } = await client().from('webauthn_credentials').select('*').eq('credential_id', credentialId).maybeSingle();
    throwIfError(error, 'تعذر التحقق من مفتاح البصمة');
    return data || null;
}

async function saveWebAuthnCredential(credential) {
    const { data, error } = await client().from('webauthn_credentials').insert({
        user_id: credential.user_id,
        credential_id: credential.credential_id,
        public_key: credential.public_key,
        counter: credential.counter,
        transports: credential.transports || [],
        device_type: credential.device_type || null,
        backed_up: Boolean(credential.backed_up),
        name: credential.name || null
    }).select('credential_id, name, transports, device_type, backed_up, created_at, last_used_at').single();
    throwIfError(error, 'تعذر حفظ مفتاح البصمة');
    return data;
}

async function updateWebAuthnCredential(credentialId, counter) {
    const { error } = await client().from('webauthn_credentials').update({
        counter,
        last_used_at: new Date().toISOString()
    }).eq('credential_id', credentialId);
    throwIfError(error, 'تعذر تحديث مفتاح البصمة');
}

async function deleteWebAuthnCredential(userId, credentialId) {
    const { error } = await client().from('webauthn_credentials').delete().eq('user_id', userId).eq('credential_id', credentialId);
    throwIfError(error, 'تعذر حذف مفتاح البصمة');
    return true;
}

async function getDashboardStats() {
    const db = client();
    const [products, orders, subscribers, subscriptions, recentOrders] = await Promise.all([
        db.from('products').select('*', { count: 'exact', head: true }),
        db.from('orders').select('*', { count: 'exact', head: true }),
        db.from('subscribers').select('*', { count: 'exact', head: true }),
        db.from('subscriptions').select('*', { count: 'exact', head: true }),
        db.from('orders').select('id, customer_name, total, status, created_at').order('created_at', { ascending: false }).limit(5)
    ]);
    for (const result of [products, orders, subscribers, subscriptions, recentOrders]) throwIfError(result.error, 'تعذر جلب إحصاءات لوحة التحكم');
    return {
        products: products.count || 0,
        orders: orders.count || 0,
        subscribers: subscribers.count || 0,
        subscriptions: subscriptions.count || 0,
        recentOrders: recentOrders.data || []
    };
}

async function listSubscriptions() {
    const { data, error } = await client().from('subscriptions').select('*').order('created_at', { ascending: false });
    throwIfError(error, 'تعذر جلب الاشتراكات');
    return data || [];
}

async function createSubscription(subscription) {
    const { data, error } = await client().from('subscriptions').insert(subscription).select().single();
    throwIfError(error, 'تعذر إنشاء الاشتراك');
    return data;
}

async function getSubscription(id) {
    const { data, error } = await client().from('subscriptions').select('*').eq('id', id).maybeSingle();
    throwIfError(error, 'تعذر جلب الاشتراك');
    return data || null;
}

async function updateSubscription(id, changes) {
    const { data, error } = await client().from('subscriptions').update({ ...changes, updated_at: new Date().toISOString() }).eq('id', id).select().single();
    throwIfError(error, 'تعذر تحديث الاشتراك');
    return data;
}

async function verifyActivation(activationKey, domain) {
    const keyHash = require('crypto').createHash('sha256').update(activationKey).digest('hex');
    const { data, error } = await client().rpc('verify_store_activation', {
        p_key_hash: keyHash,
        p_domain: domain
    });
    throwIfError(error, 'تعذر التحقق من التفعيل');
    return data || { valid: false, status: 'not_found' };
}

async function addSubscriptionEvent(subscriptionId, action, actorId, metadata = {}) {
    const { error } = await client().from('subscription_events').insert({
        subscription_id: subscriptionId, action, actor_id: actorId || null, metadata
    });
    throwIfError(error, 'تعذر حفظ سجل الاشتراك');
}

module.exports = {
    configured,
    supabase,
    withoutSecrets,
    getProducts,
    replaceAllProducts,
    upsertProduct,
    deleteProduct,
    uploadProductImage,
    getSettings,
    saveSettings,
    getCoupons,
    addCoupon,
    deleteCoupon,
    createOrder,
    getOrders,
    updateOrderStatus,
    getSubscribers,
    addSubscriber,
    deleteSubscriber,
    getUserByUsername,
    getUserById,
    updateUserLogin,
    consumeTotpStep,
    listUsers,
    createUser,
    updateUser,
    issueEnrollment,
    checkEnrollment,
    listWebAuthnCredentials,
    getWebAuthnCredential,
    saveWebAuthnCredential,
    updateWebAuthnCredential,
    deleteWebAuthnCredential,
    getDashboardStats,
    listSubscriptions,
    createSubscription,
    getSubscription,
    updateSubscription,
    verifyActivation,
    addSubscriptionEvent
};

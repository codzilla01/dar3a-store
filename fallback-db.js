// fallback-db.js
// وضع عرض محلي فقط. لا يتم اختياره إلا عند ALLOW_DEMO_MODE=true.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();

const demoUsername = String(process.env.DEMO_DEVELOPER_USERNAME || 'demo-admin').trim().toLowerCase();
const demoPassword = process.env.DEMO_DEVELOPER_PASSWORD || 'ChangeThisDemoPassword123!';
const demoOwnerUsername = String(process.env.DEMO_OWNER_USERNAME || 'demo-owner').trim().toLowerCase();
const demoOwnerPassword = process.env.DEMO_OWNER_PASSWORD || 'ChangeThisOwnerPassword123!';

// Sample data for browsing every department and trying a complete build locally.
// These items are never seeded into a configured store.
const demoProducts = [
    { id: 'demo_game_1', type: 'pcgames', name: 'Neon Circuit', price: 12000, stock: 20, image: 'images/store/neon.webp', specs: { النوع: 'سباقات', المنصة: 'PC' } },
    { id: 'demo_movie_2', type: 'movies', name: 'ما وراء المدار', price: 6500, stock: 12, image: 'images/store/space.webp', specs: { النوع: 'خيال علمي', الدقة: '4K' } },
    { id: 'demo_ps_1', type: 'playstation', name: 'ظلّ الساموراي', price: 18000, stock: 5, image: 'images/store/ronin.webp', specs: { النوع: 'مغامرات', المنصة: 'PS5' } },
    { id: 'demo_gpu_1', type: 'component', component_type: 'gpu', name: 'GeForce RTX 4070', price: 165000, stock: 8, image: 'images/Beast RTX 4070.png', specs: { الذاكرة: '12 GB' } },
    { id: 'demo_movie_1', type: 'movies', name: 'Fast & Furious 9', price: 5000, stock: 25, image: 'images/Fast & Furious 9.jpg', specs: { النوع: 'أكشن', الدقة: 'Full HD' } },
    { id: 'demo_app_1', type: 'programs', name: 'حزمة برامج التصميم', price: 22000, stock: 14, image: 'images/store/apps.webp', specs: { النظام: 'Windows' } },
    { id: 'demo_series_1', type: 'series', name: 'شوارع لندن', price: 9000, stock: 16, image: 'images/store/series.webp', specs: { النوع: 'دراما', الحلقات: 8 } },
    { id: 'demo_case_1', type: 'component', component_type: 'case', name: 'RGB Mid Tower', price: 30000, stock: 7, image: 'images/store/workstation.webp' },
    { id: 'demo_game_2', type: 'pcgames', name: 'سباق الغروب', price: 14000, stock: 12, image: 'images/store/racing.webp' },
    { id: 'demo_cpu_1', type: 'component', component_type: 'cpu', name: 'Ryzen 5 7600', price: 25000, stock: 10 },
    { id: 'demo_cpu_2', type: 'component', component_type: 'cpu', name: 'Ryzen 7 7700', price: 36000, stock: 4 },
    { id: 'demo_board_1', type: 'component', component_type: 'motherboard', name: 'B650 ATX', price: 32000, stock: 6 },
    { id: 'demo_ram_1', type: 'component', component_type: 'ram', name: '16 GB DDR5', price: 16000, stock: 18 },
    { id: 'demo_storage_1', type: 'component', component_type: 'storage', name: 'SSD NVMe 1 TB', price: 19500, stock: 14 },
    { id: 'demo_psu_1', type: 'component', component_type: 'psu', name: '750W Gold', price: 24500, stock: 10 }
];

const store = {
    products: demoProducts.map((product, index) => ({
        brand: 'Demo', image: '', specs: {}, description: 'بيانات عرض محلية فقط.',
        created_at: new Date(Date.now() - index * 3600000).toISOString(), updated_at: now(), ...product
    })),
    settings: {
        name: 'Dar3a Store', tagline: 'ألعاب، أفلام، مسلسلات، برامج وتجميعات كمبيوتر.', currency: 'ج.س',
        phone: '0922265656', whatsapp: '249922265656', address: 'السودان - أمدرمان',
        hours: 'يومياً 10 ص - 10 م', website: '', primaryColor: '#ef2d41', secondaryColor: '#ff6b6b',
        logoIcon: 'fa-shield-halved', mainLogo: '', favicon: '', bgAnimation: 'particles',
        developerName: 'Dar3a Developer', developerUrl: 'developer.html', copyright: '© 2026 Dar3a Store', chatbotUrl: 'chat-bot.html'
    },
    coupons: [{ code: 'DAR3A10', type: 'percent', discount: 10, min_order: 0, active: true, created_at: now() }],
    orders: [],
    subscribers: [],
    users: [
        { id: uid(), username: demoUsername, display_name: 'مطور العرض', role: 'developer', password_hash: bcrypt.hashSync(demoPassword, 12), is_active: true, token_version: 0, totp_last_step: null, created_at: now(), updated_at: now(), last_login_at: null },
        { id: uid(), username: demoOwnerUsername, display_name: 'مالك المتجر (عرض)', role: 'admin', password_hash: bcrypt.hashSync(demoOwnerPassword, 12), is_active: true, totp_enabled: false, totp_last_step: null, token_version: 0, created_at: now(), updated_at: now(), last_login_at: null }
    ],
    webauthnCredentials: [],
    subscriptions: [],
    events: []
};

const enrollmentGrants = new Map();
const demoCode = process.env.DEMO_ENROLLMENT_CODE;
if (demoCode) enrollmentGrants.set(store.users[0].id, {
    code_hash: crypto.createHash('sha256').update(demoCode).digest('hex'),
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString()
});
const demoOwnerCode = process.env.DEMO_OWNER_ENROLLMENT_CODE;
if (demoOwnerCode) enrollmentGrants.set(store.users[1].id, {
    code_hash: crypto.createHash('sha256').update(demoOwnerCode).digest('hex'),
    expires_at: new Date(Date.now() + 24 * 60 * 60_000).toISOString()
});

const copy = (value) => JSON.parse(JSON.stringify(value));
const safeUser = (user) => { const { password_hash, totp_secret, totp_pending_secret, totp_last_step, token_version, ...safe } = user; return copy(safe); };
function dbError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    error.public = true;
    return error;
}

function getProduct(id) { return store.products.find((product) => product.id === id); }

module.exports = {
    configured: false,
    withoutSecrets: safeUser,
    demoMode: true,
    async getProducts() { return copy(store.products); },
    async replaceAllProducts(products) {
        const existingCreated = new Map(store.products.map((product) => [product.id, product.created_at]));
        store.products = products.map((product) => ({
            ...copy(product),
            created_at: existingCreated.get(product.id) || product.created_at || now(),
            updated_at: now()
        }));
        return true;
    },
    async upsertProduct(product) {
        const index = store.products.findIndex((item) => item.id === product.id);
        const record = {
            ...(index >= 0 ? store.products[index] : {}),
            ...copy(product),
            created_at: index >= 0 ? store.products[index].created_at : (product.created_at || now()),
            updated_at: now()
        };
        if (index >= 0) store.products[index] = record;
        else store.products.unshift(record);
        return copy(record);
    },
    async deleteProduct(id) {
        store.products = store.products.filter((item) => item.id !== id);
        return true;
    },
    async uploadProductImage() {
        throw dbError('رفع الملفات يتطلب Supabase Storage. في وضع العرض استخدم رابط HTTPS أو مساراً محلياً مثل images/store/neon.webp.', 503);
    },
    async getSettings() { return copy(store.settings); },
    async saveSettings(settings) { store.settings = { ...store.settings, ...copy(settings) }; return true; },
    async getCoupons() { return copy(store.coupons); },
    async addCoupon(coupon) {
        const code = String(coupon.code).trim().toUpperCase();
        if (store.coupons.some((item) => item.code === code)) throw dbError('الكوبون موجود بالفعل.', 409);
        const item = { code, type: coupon.type, discount: coupon.discount, min_order: coupon.min_order ?? coupon.minOrder ?? 0, active: coupon.active !== false, expires_at: coupon.expires_at || null, created_at: now() };
        store.coupons.push(item); return copy(item);
    },
    async deleteCoupon(code) { store.coupons = store.coupons.filter((item) => item.code !== String(code).toUpperCase()); return true; },
    async createOrder(order) {
        let subtotal = 0;
        const items = [];
        for (const requested of order.items) {
            const product = getProduct(requested.id);
            const quantity = Number(requested.quantity);
            if (!product || !Number.isInteger(quantity) || quantity < 1 || product.stock < quantity) throw dbError('يوجد منتج غير متاح أو كمية غير صحيحة.', 409);
            subtotal += Number(product.price) * quantity;
            product.stock -= quantity;
            product.updated_at = now();
            items.push({ id: product.id, name: product.name, price: Number(product.price), quantity });
        }
        let discount = 0;
        let coupon = null;
        if (order.coupon) {
            coupon = store.coupons.find((item) => item.code === String(order.coupon).toUpperCase() && item.active);
            if (!coupon || (coupon.expires_at && new Date(coupon.expires_at) < new Date()) || subtotal < Number(coupon.min_order || 0)) throw dbError('الكوبون غير صالح.', 400);
            discount = coupon.type === 'percent' ? subtotal * Number(coupon.discount) / 100 : Number(coupon.discount);
            discount = Math.min(discount, subtotal);
        }
        const record = { id: uid(), customer_name: order.customer_name, customer_phone: order.customer_phone, customer_address: order.customer_address || null, notes: order.notes || null, payment_method: order.payment_method, items, subtotal, discount, total: subtotal - discount, coupon: coupon?.code || null, status: 'new', date: now(), created_at: now(), updated_at: now() };
        store.orders.push(record);
        return copy(record);
    },
    async getOrders() { return copy(store.orders).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
    async updateOrderStatus(id, status) { const item = store.orders.find((order) => order.id === id); if (!item) throw dbError('الطلب غير موجود.', 404); item.status = status; item.updated_at = now(); return copy(item); },
    async getSubscribers() { return copy(store.subscribers); },
    async addSubscriber(email) { if (!store.subscribers.some((item) => item.email === email)) store.subscribers.push({ email, created_at: now() }); return { success: true }; },
    async deleteSubscriber(email) { store.subscribers = email === 'all' ? [] : store.subscribers.filter((item) => item.email !== email); return true; },
    async getUserByUsername(username) { const item = store.users.find((user) => user.username === username); return item ? copy(item) : null; },
    async getUserById(id) { const item = store.users.find((user) => user.id === id); return item ? copy(item) : null; },
    async updateUserLogin(id) { const item = store.users.find((user) => user.id === id); if (item) item.last_login_at = now(); },
    async consumeTotpStep(id, timeStep) {
        const step = Number(timeStep);
        if (!Number.isSafeInteger(step) || step < 0) return false;
        const item = store.users.find((user) => user.id === id);
        if (!item) return false;
        if (item.totp_last_step !== null && item.totp_last_step !== undefined && step <= item.totp_last_step) return false;
        item.totp_last_step = step;
        item.last_login_at = now();
        return true;
    },
    async listUsers() { return store.users.map(safeUser); },
    async createUser(user) { const item = { id: uid(), ...copy(user), is_active: true, must_change_password: user.must_change_password === true, totp_enabled: false, totp_last_step: null, token_version: 0, created_at: now(), updated_at: now(), last_login_at: null }; store.users.push(item); return safeUser(item); },
    async updateUser(id, changes) { const item = store.users.find((user) => user.id === id); if (!item) throw dbError('المستخدم غير موجود.', 404); Object.assign(item, copy(changes), { updated_at: now() }); return safeUser(item); },
    async issueEnrollment(userId, digest, expiresAt) {
        enrollmentGrants.set(userId, { code_hash: digest, expires_at: expiresAt });
        return true;
    },
    async checkEnrollment(userId, digest, consume = false) {
        const grant = enrollmentGrants.get(userId);
        if (!grant || Date.now() >= Date.parse(grant.expires_at) || digest !== grant.code_hash) return false;
        if (consume) enrollmentGrants.delete(userId);
        return true;
    },
    async listWebAuthnCredentials(userId) { return copy(store.webauthnCredentials.filter((credential) => credential.user_id === userId).map(({ public_key, counter, user_id, ...safe }) => safe)); },
    async getWebAuthnCredential(credentialId) { const credential = store.webauthnCredentials.find((item) => item.credential_id === credentialId); return credential ? copy(credential) : null; },
    async saveWebAuthnCredential(credential) { if (store.webauthnCredentials.some((item) => item.credential_id === credential.credential_id)) throw dbError('مفتاح البصمة مسجل بالفعل.', 409); const item = { ...copy(credential), created_at: now(), last_used_at: null }; store.webauthnCredentials.push(item); const { public_key, counter, user_id, ...safe } = item; return copy(safe); },
    async updateWebAuthnCredential(credentialId, counter) { const credential = store.webauthnCredentials.find((item) => item.credential_id === credentialId); if (!credential) throw dbError('مفتاح البصمة غير موجود.', 404); credential.counter = counter; credential.last_used_at = now(); },
    async deleteWebAuthnCredential(userId, credentialId) { store.webauthnCredentials = store.webauthnCredentials.filter((item) => !(item.user_id === userId && item.credential_id === credentialId)); return true; },
    async getDashboardStats() { return { products: store.products.length, orders: store.orders.length, subscribers: store.subscribers.length, subscriptions: store.subscriptions.length, recentOrders: copy(store.orders.slice(-5).reverse()) }; },
    async listSubscriptions() { return copy(store.subscriptions).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
    async createSubscription(subscription) { const item = { id: uid(), activation_count: 0, last_activated_at: null, created_at: now(), updated_at: now(), ...copy(subscription) }; store.subscriptions.push(item); return copy(item); },
    async getSubscription(id) { const item = store.subscriptions.find((subscription) => subscription.id === id); return item ? copy(item) : null; },
    async updateSubscription(id, changes) { const item = store.subscriptions.find((subscription) => subscription.id === id); if (!item) throw dbError('الاشتراك غير موجود.', 404); Object.assign(item, copy(changes), { updated_at: now() }); return copy(item); },
    async verifyActivation(activationKey, domain) { const hash = crypto.createHash('sha256').update(activationKey).digest('hex'); const item = store.subscriptions.find((subscription) => subscription.activation_key_hash === hash && subscription.domain === domain); if (!item) return { valid: false, status: 'not_found' }; const expired = item.expires_at && new Date(item.expires_at) < new Date(); const valid = item.status === 'active' && !expired; if (valid) { item.last_activated_at = now(); item.activation_count += 1; } return { valid, status: expired ? 'expired' : item.status, expires_at: item.expires_at }; },
    async addSubscriptionEvent(subscriptionId, action, actorId, metadata = {}) { store.events.push({ id: uid(), subscription_id: subscriptionId, action, actor_id: actorId, metadata: copy(metadata), created_at: now() }); }
};

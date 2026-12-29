const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.ALLOW_DEMO_MODE = 'true';
process.env.ADMIN_JWT_SECRET = 'test-secret-that-is-longer-than-thirty-two-characters';
process.env.DEMO_DEVELOPER_USERNAME = 'owner';
process.env.DEMO_DEVELOPER_PASSWORD = 'StrongDemoPassword123!';

const crypto = require('node:crypto');
const { isoCBOR } = require('@simplewebauthn/server/helpers');
process.env.DEMO_ENROLLMENT_CODE = crypto.randomBytes(32).toString('hex');
const app = require('../index');
const demoDb = require('../fallback-db');
let server;
let baseUrl;

function cookieFrom(response) {
    const raw = response.headers.get('set-cookie');
    return raw ? raw.split(';')[0] : '';
}

async function request(path, options = {}) {
    const response = await fetch(baseUrl + path, options);
    const body = await response.json().catch(() => ({}));
    return { response, body };
}

test.before(async () => {
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
    developerCookie = await enrollAndAuthenticateDeveloper();
});

test.after(async () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

test('sensitive administration endpoints reject unauthenticated requests', async () => {
    for (const [method, path, body] of [
        ['GET', '/api/orders'], ['GET', '/api/newsletter'], ['GET', '/api/coupons'],
        ['POST', '/api/settings', {}], ['POST', '/api/products', { products: [] }]
    ]) {
        const { response } = await request(path, {
            method,
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined
        });
        assert.equal(response.status, 401, `${method} ${path}`);
    }
});

let developerCookie;
const post = (path, body, Cookie = '') => request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie }, body: JSON.stringify(body)
});
const totpSecrets = new Map();
const enrollmentCodes = new Map();
const totp = require('../lib/totp');
async function loginAdmin(username, password) {
    if (!totpSecrets.has(username)) {
        const enrollmentCode = enrollmentCodes.get(username);
        assert.ok(enrollmentCode, `missing one-time enrollment code for ${username}`);
        const setup = await post('/api/auth/totp/setup', { username, enrollmentCode });
        assert.equal(setup.response.status, 200);
        const secret = setup.body.manualKey;
        const confirmed = await post('/api/auth/totp/confirm', {
            username, enrollmentCode, code: totp.generateSync({ secret })
        });
        assert.equal(confirmed.response.status, 200);
        assert.equal(cookieFrom(confirmed.response), '');
        totpSecrets.set(username, secret);
    }
    return post('/api/auth/login', {
        username, password, code: totp.generateSync({ secret: totpSecrets.get(username) })
    });
}

async function enrollAndAuthenticateDeveloper() {
    const prefix = '/api/auth/webauthn/';
    const grant = { username: 'owner', enrollmentCode: process.env.DEMO_ENROLLMENT_CODE };
    const options = await post(prefix + 'register/options', grant);
    assert.equal(options.response.status, 200);
    const ceremony = cookieFrom(options.response);
    assert.equal((await request('/api/dashboard', { headers: { Cookie: ceremony } })).response.status, 401);

    // Test authenticator: none attestation, ES256 key and locally verified user.
    const {privateKey, publicKey} = crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
    const jwk = publicKey.export({format: 'jwk'});
    const key = isoCBOR.encode(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]));
    const id = crypto.randomBytes(32), id64 = id.toString('base64url');
    const hash = value => crypto.createHash('sha256').update(value).digest();
    const rpHash = hash(options.body.rp.id);
    const clientData = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin: baseUrl }));
    const credential = { id: id64, rawId: id64, type: 'public-key' };
    const register = flags => {
        const authData = Buffer.concat([rpHash, Buffer.from([flags]), Buffer.alloc(20), Buffer.from([0, id.length]), id, key]);
        const attestation = isoCBOR.encode(new Map([['fmt','none'], ['attStmt',new Map()], ['authData',authData]]));
        return post(prefix + 'register/verify', {...grant, response: {...credential, response: {
            clientDataJSON: clientData('webauthn.create', options.body.challenge).toString('base64url'),
            attestationObject: Buffer.from(attestation).toString('base64url')
        }}}, ceremony);
    };
    assert.equal((await register(0x4d)).response.status, 400); // backup-eligible key
    const enrolled = await register(0x45);
    assert.equal(enrolled.response.status, 201);
    assert.doesNotMatch(enrolled.response.headers.get('set-cookie'), /dar3a_session=/);
    assert.equal((await post(prefix + 'register/options', grant)).response.status, 401);

    const auth = await post(prefix + 'authenticate/options', {username: grant.username});
    assert.deepEqual(auth.body.allowCredentials.map(c => c.id), [id64]);
    const data = clientData('webauthn.get', auth.body.challenge);
    const authData = Buffer.concat([rpHash, Buffer.from([5,0,0,0,1])]);
    const signature = crypto.sign('sha256', Buffer.concat([authData, hash(data)]), privateKey);
    const verified = await post(prefix + 'authenticate/verify', {response: {...credential, response: {
        clientDataJSON: data.toString('base64url'), authenticatorData: authData.toString('base64url'), signature: signature.toString('base64url')
    }}}, cookieFrom(auth.response));
    assert.equal(verified.response.status, 200);
    const cookie = verified.response.headers.getSetCookie().find(c => c.startsWith('dar3a_session=')).split(';')[0];
    assert.match(verified.response.headers.get('set-cookie'), /HttpOnly/);
    assert.equal('password_hash' in verified.body.user, false);
    return cookie;
}

test('developer password and legacy sessions cannot access the dashboard', async () => {
    const login = await post('/api/auth/login', { username: 'owner', password: process.env.DEMO_DEVELOPER_PASSWORD });
    assert.equal(login.response.status, 401);
    assert.equal(cookieFrom(login.response), '');
    const {body} = await request('/api/auth/me', {headers: {Cookie: developerCookie}});
    assert.equal(body.user.role, 'developer');
    const legacyToken = require('jsonwebtoken').sign({sub: body.user.id, role: 'developer'}, process.env.ADMIN_JWT_SECRET,
        {issuer: 'dar3a-store', audience: 'dar3a-admin', expiresIn: '1h'});
    assert.equal((await request('/api/dashboard', {headers: {Cookie: `dar3a_session=${legacyToken}`}})).response.status, 401);
});

test('multiple Admin accounts enroll their own authenticator and must present a valid OTP', async () => {
    for (const username of ['admin.first', 'admin.second']) {
        const created = await post('/api/users', {
            username, display_name: username, role: 'admin', password: 'SecureAdminPassword123!'
        }, developerCookie);
        assert.equal(created.response.status, 201);
        enrollmentCodes.set(username, created.body.enrollmentCode);
        const passwordOnly = await post('/api/auth/login', { username, password: 'SecureAdminPassword123!' });
        assert.equal(passwordOnly.response.status, 403);
        assert.equal(passwordOnly.body.enrollmentRequired, true);
        assert.equal(cookieFrom(passwordOnly.response), '');
        const setup = await post('/api/auth/totp/setup', { username, enrollmentCode: created.body.enrollmentCode });
        assert.equal(setup.response.status, 200);
        assert.ok(setup.body.qrCode.startsWith('data:image/png;base64,'));
        const secret = setup.body.manualKey;
        const invalid = await post('/api/auth/totp/confirm', { username, enrollmentCode: created.body.enrollmentCode, code: 'ABCDEF' });
        assert.equal(invalid.response.status, 401);
        const code = totp.generateSync({ secret });
        const enrolled = await post('/api/auth/totp/confirm', { username, enrollmentCode: created.body.enrollmentCode, code });
        assert.equal(enrolled.response.status, 200);
        assert.equal(cookieFrom(enrolled.response), '');
        const missingCode = await post('/api/auth/login', { username, password: 'SecureAdminPassword123!' });
        assert.equal(missingCode.response.status, 401);
        assert.equal(missingCode.body.totpRequired, true);
        const authenticated = await post('/api/auth/login', {
            username, password: 'SecureAdminPassword123!',
            code: totp.generateSync({ secret })
        });
        assert.equal(authenticated.response.status, 200);
        assert.equal((await request('/api/dashboard', { headers: { Cookie: cookieFrom(authenticated.response) } })).response.status, 200);
    }
});

test('bootstrap Admin is forced to change the initial password before reaching the dashboard', async () => {
    const username = 'first.owner';
    const created = await post('/api/users', {
        username, display_name: 'First Owner', role: 'admin', password: 'InitialOwnerPassword123!'
    }, developerCookie);
    assert.equal(created.response.status, 201);
    enrollmentCodes.set(username, created.body.enrollmentCode);
    await demoDb.updateUser(created.body.user.id, { must_change_password: true });
    assert.equal((await demoDb.getUserById(created.body.user.id)).must_change_password, true);

    const login = await loginAdmin(username, 'InitialOwnerPassword123!');
    assert.equal(login.response.status, 200);
    assert.equal(login.body.user.must_change_password, true);
    const cookie = cookieFrom(login.response);
    assert.equal((await request('/api/dashboard', { headers: { Cookie: cookie } })).response.status, 403);
    const current = await request('/api/auth/me', { headers: { Cookie: cookie } });
    assert.equal(current.response.status, 200);
    assert.equal(current.body.user.must_change_password, true);

    const changed = await request('/api/auth/change-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ currentPassword: 'InitialOwnerPassword123!', newPassword: 'ChangedOwnerPassword123!' })
    });
    assert.equal(changed.response.status, 200);
    assert.equal(changed.body.user.must_change_password, false);
    assert.equal((await request('/api/dashboard', { headers: { Cookie: cookie } })).response.status, 401);
    const refreshedCookie = cookieFrom(changed.response);
    assert.ok(refreshedCookie.startsWith('dar3a_session='));
    assert.equal((await request('/api/dashboard', { headers: { Cookie: refreshedCookie } })).response.status, 200);
    // Simulate advancing to the next 30s TOTP step so replay protection stays enforced.
    await demoDb.updateUser(created.body.user.id, { totp_last_step: null });
    assert.equal((await loginAdmin(username, 'ChangedOwnerPassword123!')).response.status, 200);
});

test('server calculates order total and ignores client supplied prices', async () => {
    const { response, body } = await request('/api/orders', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            customer_name: 'عميل اختبار', customer_phone: '0912345678', payment_method: 'cash',
            total: 0, items: [{ id: 'demo_movie_1', price: 0, quantity: 2 }]
        })
    });
    assert.equal(response.status, 201);
    assert.equal(body.order.total, 10000);
    assert.equal(body.order.items[0].price, 5000);
});

test('developer controls subscriptions while Admin manages the store and changes own password', async () => {
    const user = await request('/api/users', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: developerCookie },
        body: JSON.stringify({ username: 'store.admin', display_name: 'Store Admin', role: 'admin', password: 'AdminPassword123!' })
    });
    assert.equal(user.response.status, 201);
    enrollmentCodes.set('store.admin', user.body.enrollmentCode);

    const adminLogin = await loginAdmin('store.admin', 'AdminPassword123!');
    const adminCookie = cookieFrom(adminLogin.response);
    assert.equal(adminLogin.body.user.role, 'admin');
    assert.equal((await request('/api/dashboard', { headers: { Cookie: adminCookie } })).response.status, 200);
    assert.equal((await request('/api/coupons', { headers: { Cookie: adminCookie } })).response.status, 200);
    assert.equal((await request('/api/settings', { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: adminCookie }, body: JSON.stringify({ name: 'Admin managed store' }) })).response.status, 200);
    assert.equal((await request('/api/users', { headers: { Cookie: adminCookie } })).response.status, 403);
    assert.equal((await request('/api/developer/subscriptions', { headers: { Cookie: adminCookie } })).response.status, 403);
    const changed = await request('/api/auth/change-password', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
        body: JSON.stringify({ currentPassword: 'AdminPassword123!', newPassword: 'NewAdminPassword123!' })
    });
    assert.equal(changed.response.status, 200);
    assert.equal((await request('/api/dashboard', { headers: { Cookie: adminCookie } })).response.status, 401);
    assert.equal((await loginAdmin('store.admin', 'AdminPassword123!')).response.status, 401);
    // Verify login recorded totp_last_step and rejects replaying the same step even after password change.
    const storedAdmin = await demoDb.getUserById(user.body.user.id);
    assert.equal(typeof storedAdmin.totp_last_step, 'number');
    assert.equal(await demoDb.consumeTotpStep(user.body.user.id, storedAdmin.totp_last_step), false);
    const currentStep = Math.floor(Date.now() / 30000);
    await demoDb.updateUser(user.body.user.id, { totp_last_step: currentStep + 1 });
    assert.equal((await loginAdmin('store.admin', 'NewAdminPassword123!')).response.status, 401);
    await demoDb.updateUser(user.body.user.id, { totp_last_step: currentStep - 1 });
    assert.equal((await loginAdmin('store.admin', 'NewAdminPassword123!')).response.status, 200);

    const subscription = await request('/api/developer/subscriptions', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: developerCookie },
        body: JSON.stringify({ client_name: 'Client Co', domain: 'store.example.com', contact_email: 'owner@example.com' })
    });
    assert.equal(subscription.response.status, 201);
    const activate = await request(`/api/developer/subscriptions/${subscription.body.subscription.id}/action`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: developerCookie }, body: JSON.stringify({ action: 'activate' })
    });
    assert.equal(activate.response.status, 200);
    assert.match(activate.body.activationKey, /^DAR3A-/);
    const verified = await request('/api/license/verify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activationKey: activate.body.activationKey, domain: 'store.example.com' })
    });
    assert.equal(verified.response.status, 200);
    assert.equal(verified.body.valid, true);
    assert.equal('client_name' in verified.body, false);
    const stats = await demoDb.getDashboardStats();
    assert.equal(stats.subscriptions, 1);
    assert.equal(stats.subscribers, 0);
});

test('security response headers do not enable arbitrary-origin CORS', async () => {
    const { response } = await request('/api/products', { headers: { Origin: 'https://attacker.example' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
});

test('WebAuthn device login is limited to Developer and issues a short-lived ceremony challenge', async () => {
    const unauthenticatedCredentials = await request('/api/auth/webauthn/credentials');
    assert.equal(unauthenticatedCredentials.response.status, 401);

    const credentials = await request('/api/auth/webauthn/credentials', { headers: { Cookie: developerCookie } });
    assert.equal(credentials.response.status, 200);
    assert.equal(credentials.body.length, 1);

    const registrationOptions = await request('/api/auth/webauthn/register/options', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: developerCookie }, body: '{}'
    });
    assert.equal(registrationOptions.response.status, 200);
    assert.equal(typeof registrationOptions.body.challenge, 'string');
    assert.equal(registrationOptions.body.authenticatorSelection.authenticatorAttachment, 'platform');
    assert.equal(registrationOptions.body.authenticatorSelection.userVerification, 'required');
    const ceremonyCookie = cookieFrom(registrationOptions.response);
    assert.match(ceremonyCookie, /^dar3a_webauthn=/);
    assert.match(registrationOptions.response.headers.get('set-cookie'), /HttpOnly/i);
    assert.match(registrationOptions.response.headers.get('set-cookie'), /SameSite=Strict/i);
    assert.match(registrationOptions.response.headers.get('set-cookie'), /Path=\/api\/auth\/webauthn/i);

    const noCeremony = await request('/api/auth/webauthn/register/verify', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: developerCookie },
        body: JSON.stringify({ response: {} })
    });
    assert.equal(noCeremony.response.status, 401);

    const createAdmin = await request('/api/users', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: developerCookie },
        body: JSON.stringify({ username: 'biometric.admin', display_name: 'Biometric Admin', role: 'admin', password: 'BiometricAdminPassword123!' })
    });
    assert.equal(createAdmin.response.status, 201);
    enrollmentCodes.set('biometric.admin', createAdmin.body.enrollmentCode);
    const adminLogin = await loginAdmin('biometric.admin', 'BiometricAdminPassword123!');
    const adminCookie = cookieFrom(adminLogin.response);
    const adminRegistration = await request('/api/auth/webauthn/register/options', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: adminCookie }, body: '{}'
    });
    assert.equal(adminRegistration.response.status, 403);
    const adminAuthentication = await request('/api/auth/webauthn/authenticate/options', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'biometric.admin' })
    });
    assert.equal(adminAuthentication.response.status, 401);
});

test('validation blocks XSS logoIcon, base64 images, and returns 4xx for business errors', async () => {
    const pkg = require('../package.json');
    assert.equal(pkg.scripts['bootstrap-owner'], 'node scripts/bootstrap-owner.js');

    const badLogo = await post('/api/settings', { logoIcon: 'fa-store"><img src=x onerror=alert(1)>' }, developerCookie);
    assert.equal(badLogo.response.status, 400);

    const dataLogo = await post('/api/settings', { mainLogo: 'data:image/png;base64,iVBORw0KGgo=' }, developerCookie);
    assert.equal(dataLogo.response.status, 400);

    const dataProduct = await request('/api/products/test_data_img', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: developerCookie },
        body: JSON.stringify({ type: 'movies', name: 'Bad', price: 100, stock: 1, image: 'data:image/png;base64,abc' })
    });
    assert.equal(dataProduct.response.status, 400);

    const createdProduct = await request('/api/products/test_upsert_1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: developerCookie },
        body: JSON.stringify({ type: 'movies', name: 'First Name', price: 1000, stock: 2, image: 'images/Fast & Furious 9.jpg' })
    });
    assert.equal(createdProduct.response.status, 200);
    const createdAt = createdProduct.body.product.created_at;

    const updatedProduct = await request('/api/products/test_upsert_1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: developerCookie },
        body: JSON.stringify({ type: 'movies', name: 'Updated Name', price: 1500, stock: 3, image: 'images/فوري.png' })
    });
    assert.equal(updatedProduct.response.status, 200);
    assert.equal(updatedProduct.body.product.created_at, createdAt);

    const removedProduct = await request('/api/products/test_upsert_1', {
        method: 'DELETE',
        headers: { Cookie: developerCookie }
    });
    assert.equal(removedProduct.response.status, 200);

    const dupCoupon = await post('/api/coupons', { code: 'DAR3A10', type: 'percent', discount: 10 }, developerCookie);
    assert.equal(dupCoupon.response.status, 409);

    const overStock = await post('/api/orders', {
        customer_name: 'عميل', customer_phone: '0912345678', payment_method: 'cash',
        items: [{ id: 'demo_ps_1', quantity: 20 }]
    });
    assert.equal(overStock.response.status, 409);

    const productsList = await request('/api/products');
    const csp = productsList.response.headers.get('content-security-policy');
    assert.doesNotMatch(csp, /cdnjs\.cloudflare\.com/);
    assert.match(csp, /script-src 'self'(?!\s+'unsafe-inline')/);

    // Image upload endpoint security checks (no auth, SVG blocked, spoofed header blocked, demo mode 503).
    assert.equal((await post('/api/uploads/image', { dataUrl: 'data:image/png;base64,AAAA' })).response.status, 401);
    assert.equal((await post('/api/uploads/image', { dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }, developerCookie)).response.status, 400);
    assert.equal((await post('/api/uploads/image', { dataUrl: 'data:image/png;base64,AAAAAAAAAAAAAAAAAAAA' }, developerCookie)).response.status, 400);
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52]).toString('base64');
    assert.equal((await post('/api/uploads/image', { dataUrl: `data:image/png;base64,${validPng}` }, developerCookie)).response.status, 503);

    // RFC 6238 SHA-1 test vectors verify pure Node TOTP compatibility with authenticator apps.
    const rfcSecret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    assert.equal(totp.generateSync({ secret: rfcSecret, epoch: 59 }), '287082');
    assert.equal(totp.generateSync({ secret: rfcSecret, epoch: 1111111109 }), '081804');
    assert.equal(totp.verifySync({ secret: rfcSecret, token: '287082', epoch: 59 }).valid, true);
    assert.equal(totp.verifySync({ secret: rfcSecret, token: '000000', epoch: 59 }).valid, false);
});

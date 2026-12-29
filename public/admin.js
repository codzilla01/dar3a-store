        // ==================== CONFIGURATION ====================
        const CONFIG = {
            WHATSAPP_NUMBER: '249922265656',
            ADMIN_SESSION_KEY: 'dar3a_admin_session'
        };

        // ==================== GLOBAL VARIABLES ====================
        let products = [];
        let coupons = [];
        let ordersLog = [];
        let subscribers = [];
        let users = [];
        let editingId = null;
        let sessionToken = null;
        let totpEnrollmentContext = null;
        let dashboardStats = null;
        const ALLOWED_LOGO_ICONS = ['fa-shield-halved', 'fa-store', 'fa-crown', 'fa-rocket', 'fa-star'];

        let siteSettings = {
            name: 'Dar3a Store', tagline: 'أفلام • مسلسلات • برامج • ألعاب',
            currency: 'ج.س', phone: '0922265656', whatsapp: '0922265656',
            address: 'السودان - امدرمان', hours: 'يومياً 10 ص - 10 م',
            website: 'https://dar3a-store.vercel.app',
            primaryColor: '#e63946', secondaryColor: '#ff6b6b',
            logoIcon: 'fa-shield-halved', mainLogo: '', favicon: '',
            bgAnimation: 'particles',
            developerName: 'Mohamed Elnil', developerUrl: 'https://me-one-blue.vercel.app/about.html',
            copyright: '© 2026 Dar3a Store. جميع الحقوق محفوظة.', chatbotUrl: 'chat-bot.html'
        };

        // ==================== API FUNCTIONS ====================
        async function apiFetch(endpoint, options = {}) {
            const headers = {
                'Content-Type': 'application/json',
                ...options.headers
            };
            const response = await fetch(endpoint, { ...options, headers, credentials: 'same-origin' });
            if (!response.ok) {
                const error = await response.json().catch(() => ({}));
                throw new Error(error.error || 'Request failed');
            }
            return response.json();
        }

        // Products
        async function loadProductsFromServer() {
            try {
                const data = await apiFetch('/api/products');
                products = data;
                return true;
            } catch (e) {
                console.error('Failed to load products:', e);
                products = [];
                return false;
            }
        }

        async function saveProductsToServer() {
            if (!sessionToken) return false;
            try {
                await apiFetch('/api/products', {
                    method: 'POST',
                    body: JSON.stringify({ products })
                });
                return true;
            } catch (e) {
                console.error('Failed to save products:', e);
                showToast(`❌ ${e.message || 'فشل حفظ المنتجات في الخادم'}`);
                return false;
            }
        }

        async function upsertProductOnServer(product) {
            if (!sessionToken) return null;
            try {
                const result = await apiFetch(`/api/products/${encodeURIComponent(product.id)}`, {
                    method: 'PUT',
                    body: JSON.stringify({ product })
                });
                return result.product || product;
            } catch (e) {
                console.error('Failed to save product:', e);
                showToast(`❌ ${e.message || 'فشل حفظ المنتج في الخادم'}`);
                return null;
            }
        }

        async function deleteProductOnServer(id) {
            if (!sessionToken) return false;
            try {
                await apiFetch(`/api/products/${encodeURIComponent(id)}`, { method: 'DELETE' });
                return true;
            } catch (e) {
                console.error('Failed to delete product:', e);
                showToast(`❌ ${e.message || 'فشل حذف المنتج'}`);
                return false;
            }
        }

        async function loadDashboardStatsFromServer() {
            try {
                dashboardStats = await apiFetch('/api/dashboard');
                return true;
            } catch (e) {
                console.error('Failed to load dashboard stats:', e);
                dashboardStats = null;
                return false;
            }
        }

        // Settings
        async function loadSettingsFromServer() {
            try {
                const data = await apiFetch('/api/settings');
                siteSettings = { ...siteSettings, ...data };
                return true;
            } catch (e) {
                console.error('Failed to load settings:', e);
                return false;
            }
        }

        async function saveSettingsToServer() {
            if (!sessionToken) return false;
            try {
                await apiFetch('/api/settings', {
                    method: 'POST',
                    body: JSON.stringify(siteSettings)
                });
                return true;
            } catch (e) {
                console.error('Failed to save settings:', e);
                showToast(`❌ ${e.message || 'فشل حفظ الإعدادات'}`);
                return false;
            }
        }

        // Coupons
        async function loadCouponsFromServer() {
            try {
                coupons = await apiFetch('/api/coupons');
                return true;
            } catch (e) {
                console.error('Failed to load coupons:', e);
                coupons = [];
                return false;
            }
        }

        async function addCouponToServer(coupon) {
            if (!sessionToken) return false;
            try {
                await apiFetch('/api/coupons', {
                    method: 'POST',
                    body: JSON.stringify({ coupon })
                });
                return true;
            } catch (e) {
                console.error('Failed to add coupon:', e);
                showToast(`❌ ${e.message || 'فشل إضافة الكوبون'}`);
                return false;
            }
        }

        async function deleteCouponFromServer(couponCode) {
            if (!sessionToken) return false;
            try {
                await apiFetch('/api/coupons', {
                    method: 'DELETE',
                    body: JSON.stringify({ couponCode })
                });
                return true;
            } catch (e) {
                console.error('Failed to delete coupon:', e);
                showToast(`❌ ${e.message || 'فشل حذف الكوبون'}`);
                return false;
            }
        }

        // Orders
        async function loadOrdersFromServer() {
            try {
                ordersLog = await apiFetch('/api/orders');
                return true;
            } catch (e) {
                console.error('Failed to load orders:', e);
                ordersLog = [];
                return false;
            }
        }

        async function updateOrderStatusOnServer(id, status) {
            if (!sessionToken) return null;
            try {
                const result = await apiFetch(`/api/orders/${encodeURIComponent(id)}/status`, {
                    method: 'PATCH',
                    body: JSON.stringify({ status })
                });
                return result.order;
            } catch (e) {
                console.error('Failed to update order status:', e);
                showToast(`❌ ${e.message || 'فشل تحديث حالة الطلب'}`);
                return null;
            }
        }

        // Subscribers
        async function loadSubscribersFromServer() {
            try {
                subscribers = await apiFetch('/api/newsletter');
                return true;
            } catch (e) {
                console.error('Failed to load subscribers:', e);
                subscribers = [];
                return false;
            }
        }

        async function deleteSubscriberFromServer(email) {
            if (!sessionToken) return false;
            try {
                await apiFetch('/api/newsletter', {
                    method: 'DELETE',
                    body: JSON.stringify({ email })
                });
                return true;
            } catch (e) {
                console.error('Failed to delete subscriber:', e);
                return false;
            }
        }

        async function clearAllSubscribersFromServer() {
            if (!sessionToken) return false;
            try {
                await apiFetch('/api/newsletter', {
                    method: 'DELETE',
                    body: JSON.stringify({ email: 'all' })
                });
                return true;
            } catch (e) {
                console.error('Failed to clear subscribers:', e);
                return false;
            }
        }

        // Super-admin users
        async function loadUsersFromServer() {
            try { users = await apiFetch('/api/users'); return true; }
            catch (error) { console.error('Failed to load users:', error); users = []; return false; }
        }
        function showAdminEnrollmentCode(code) {
            if (!code) return;
            document.getElementById('admin-enrollment-code').textContent = code;
            document.getElementById('admin-enrollment-code-panel').hidden = false;
            document.getElementById('admin-enrollment-code-panel').scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        function renderUsersTable() {
            const tbody = document.querySelector('#users-table tbody');
            if (!tbody) return;
            if (!users.length) { tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:30px;">لا توجد حسابات</td></tr>'; return; }
            tbody.innerHTML = users.map(user => `<tr><td><strong>${escapeHtml(user.display_name)}</strong><br><small style="color:#94a3b8">${escapeHtml(user.username)}</small></td><td>${escapeHtml(user.role)}</td><td>${user.is_active ? '<span style="color:#4ade80">نشط</span>' : '<span style="color:#fca5a5">موقوف</span>'}</td><td>${user.last_login_at ? new Date(user.last_login_at).toLocaleString('ar-EG') : '—'}</td><td><button class="btn btn-xs ${user.is_active ? 'btn-danger' : 'btn-outline'} toggle-user" data-id="${escapeHtml(user.id)}" data-active="${user.is_active}">${user.is_active ? 'إيقاف' : 'تفعيل'}</button>${user.role === 'admin' ? ` <button class="btn btn-xs btn-outline reset-totp" data-id="${escapeHtml(user.id)}">إعادة ربط التطبيق</button>` : ''}</td></tr>`).join('');
            tbody.querySelectorAll('.toggle-user').forEach(button => button.addEventListener('click', async () => {
                if (!confirm(button.dataset.active === 'true' ? 'إيقاف هذا الحساب؟' : 'تفعيل هذا الحساب؟')) return;
                try { await apiFetch(`/api/users/${encodeURIComponent(button.dataset.id)}`, { method: 'PATCH', body: JSON.stringify({ is_active: button.dataset.active !== 'true' }) }); await loadUsersFromServer(); renderUsersTable(); showToast('تم تحديث الحساب.'); }
                catch (error) { showToast(`❌ ${error.message}`); }
            }));
            tbody.querySelectorAll('.reset-totp').forEach(button => button.addEventListener('click', async () => {
                if (!confirm('سيُطلب من هذا المدير ربط تطبيق المصادقة من جديد في تسجيل الدخول التالي. متابعة؟')) return;
                try { const result = await apiFetch(`/api/users/${encodeURIComponent(button.dataset.id)}`, { method: 'PATCH', body: JSON.stringify({ resetTotp: true }) }); await loadUsersFromServer(); renderUsersTable(); showAdminEnrollmentCode(result.enrollmentCode); showToast('تمت إعادة ضبط التطبيق. انسخ رمز الإعداد وسلّمه للمدير بأمان.'); }
                catch (error) { showToast(`❌ ${error.message}`); }
            }));
        }

        // ==================== LOCAL HELPER FUNCTIONS ====================
        function showToast(msg) {
            const t = document.getElementById('toast');
            t.textContent = msg;
            t.style.display = 'block';
            clearTimeout(t._t);
            t._t = setTimeout(() => t.style.display = 'none', 2500);
        }

        function formatPrice(p) { return Number(p || 0).toLocaleString('en-US') + ' ' + siteSettings.currency; }
        function escapeHtml(s) { return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'); }
        function safeUrl(value, fallback = '') {
            const raw = String(value ?? '').trim();
            if (!raw || /^data:/i.test(raw)) return fallback;
            try {
                const url = new URL(raw, location.href);
                if (url.origin === location.origin || url.protocol === 'https:') return url.href;
            } catch { /* Ignore invalid URLs. */ }
            return fallback;
        }
        function safeLogoIcon(value) {
            return ALLOWED_LOGO_ICONS.includes(value) ? value : 'fa-shield-halved';
        }
        function productPartType(product) {
            return product?.component_type || product?.componentType || '';
        }
        
        function getTypeLabel(t) { 
            return { series:'📺 مسلسلات', movies:'🎬 أفلام', programs:'💻 برامج', 
                component:'🔧 قطعة', pcgames:'🖥️ ألعاب كمبيوتر', playstation:'🎮 بلايستيشن'
            }[t]||t; 
        }
        
        function getBadgeClass(t) { 
            return { series:'badge-series', movies:'badge-movies', programs:'badge-programs', 
                component:'badge-component', pcgames:'badge-pcgames', playstation:'badge-playstation'
            }[t]||''; 
        }

        // Newsletter UI
        async function loadAndRenderSubscribers() {
            await loadSubscribersFromServer();
            renderSubscribersTable();
        }

        function renderSubscribersTable() {
            const tbody = document.getElementById('subscribers-list');
            const countEl = document.getElementById('subscribers-count');
            if (countEl) countEl.textContent = subscribers.length;
            if (!tbody) return;
            if (subscribers.length === 0) { tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:40px;">لا يوجد مشتركين</td></tr>'; return; }
            tbody.innerHTML = subscribers.map((sub, index) => `
                <tr>
                    <td>${index + 1}</td>
                    <td>${escapeHtml(sub.email)}</td>
                    <td>${new Date(sub.date || sub.created_at).toLocaleString('ar-EG')}</td>
                    <td><button class="btn btn-danger btn-xs delete-subscriber" data-email="${escapeHtml(sub.email)}"><i class="fas fa-trash"></i> حذف</button></td>
                </tr>`).join('');
            document.querySelectorAll('.delete-subscriber').forEach(btn => {
                btn.addEventListener('click', async function() {
                    const email = this.getAttribute('data-email');
                    if (confirm(`حذف ${email}؟`)) {
                        await deleteSubscriberFromServer(email);
                        await loadAndRenderSubscribers();
                        showToast('✅ تم حذف المشترك');
                    }
                });
            });
        }
        
        async function clearAllSubscribers() {
            if (confirm('⚠️ حذف جميع المشتركين؟')) {
                await clearAllSubscribersFromServer();
                await loadAndRenderSubscribers();
                showToast('🗑️ تم حذف الكل');
            }
        }

        // Settings UI
        function applyAllSettings() {
            document.title = siteSettings.name + ' | لوحة التحكم';
            document.querySelectorAll('#sidebar-store-name, #login-store-name').forEach(el => { if(el) el.textContent = siteSettings.name; });
            document.getElementById('site-name').value = siteSettings.name;

            const logoIcon = safeLogoIcon(siteSettings.logoIcon);
            const logoUrl = safeUrl(siteSettings.mainLogo);
            function setLogo(el, isMain) {
                if (!el) return;
                if (logoUrl && isMain) { el.innerHTML = `<img src="${escapeHtml(logoUrl)}" alt="" style="width:100%;height:100%;object-fit:contain;border-radius:16px;padding:8px;">`; el.style.background = 'transparent'; }
                else if (logoUrl && !isMain) { el.innerHTML = `<img src="${escapeHtml(logoUrl)}" alt="" style="width:70%;height:70%;object-fit:contain;border-radius:20px;">`; }
                else { el.innerHTML = `<i class="fas ${logoIcon}"></i>`; el.style.background = ''; }
            }
            setLogo(document.getElementById('sidebar-logo-icon-el'), true);
            setLogo(document.getElementById('login-logo-main'), false);

            if (siteSettings.primaryColor) document.documentElement.style.setProperty('--primary', siteSettings.primaryColor);
            if (siteSettings.secondaryColor) document.documentElement.style.setProperty('--primary-light', siteSettings.secondaryColor);

            const faviconUrl = safeUrl(siteSettings.favicon);
            if (faviconUrl) {
                let fl = document.querySelector('link[rel="icon"]');
                if (!fl) { fl = document.createElement('link'); fl.rel = 'icon'; document.head.appendChild(fl); }
                fl.href = faviconUrl;
            }

            const particles = document.getElementById('bg-particles');
            if (particles) particles.style.display = siteSettings.bgAnimation === 'particles' ? 'block' : 'none';

            document.getElementById('footer-copyright-text').textContent = siteSettings.copyright;
            const devLink = document.getElementById('footer-dev-link');
            if (devLink) { devLink.textContent = siteSettings.developerName; devLink.href = safeUrl(siteSettings.developerUrl, '#'); }

            document.getElementById('site-tagline').value = siteSettings.tagline || '';
            document.getElementById('site-currency').value = siteSettings.currency;
            document.getElementById('store-phone').value = siteSettings.phone;
            document.getElementById('store-whatsapp').value = siteSettings.whatsapp;
            document.getElementById('store-address').value = siteSettings.address;
            document.getElementById('store-hours').value = siteSettings.hours;
            document.getElementById('store-website').value = siteSettings.website;
            document.getElementById('primary-color').value = siteSettings.primaryColor;
            document.getElementById('primary-color-text').value = siteSettings.primaryColor;
            document.getElementById('secondary-color').value = siteSettings.secondaryColor;
            document.getElementById('secondary-color-text').value = siteSettings.secondaryColor;
            document.getElementById('bg-animation').value = siteSettings.bgAnimation;
            document.getElementById('logo-icon-select').value = siteSettings.logoIcon;
            document.getElementById('main-logo-url').value = siteSettings.mainLogo;
            document.getElementById('favicon-url').value = siteSettings.favicon;
            const mainLogoPreview = document.getElementById('main-logo-preview');
            if (logoUrl) { mainLogoPreview.src = logoUrl; mainLogoPreview.style.display = 'block'; }
            else { mainLogoPreview.removeAttribute('src'); mainLogoPreview.style.display = 'none'; }
            const favPreview = document.getElementById('favicon-preview');
            if (faviconUrl) { favPreview.src = faviconUrl; favPreview.style.display = 'block'; }
            else { favPreview.removeAttribute('src'); favPreview.style.display = 'none'; }
            document.getElementById('dev-name').value = siteSettings.developerName;
            document.getElementById('dev-url').value = siteSettings.developerUrl;
            document.getElementById('dev-copyright').value = siteSettings.copyright;
            document.getElementById('dev-chatbot').value = siteSettings.chatbotUrl;
        }

        async function saveAllSettings() {
            siteSettings.name = document.getElementById('site-name').value.trim();
            siteSettings.tagline = document.getElementById('site-tagline').value.trim();
            siteSettings.currency = document.getElementById('site-currency').value;
            siteSettings.phone = document.getElementById('store-phone').value.trim();
            siteSettings.whatsapp = document.getElementById('store-whatsapp').value.trim();
            siteSettings.address = document.getElementById('store-address').value.trim();
            siteSettings.hours = document.getElementById('store-hours').value.trim();
            siteSettings.website = document.getElementById('store-website').value.trim();
            siteSettings.primaryColor = document.getElementById('primary-color').value;
            siteSettings.secondaryColor = document.getElementById('secondary-color').value;
            siteSettings.logoIcon = document.getElementById('logo-icon-select').value;
            siteSettings.mainLogo = document.getElementById('main-logo-url').value.trim();
            siteSettings.favicon = document.getElementById('favicon-url').value.trim();
            siteSettings.bgAnimation = document.getElementById('bg-animation').value;
            siteSettings.developerName = document.getElementById('dev-name').value.trim();
            siteSettings.developerUrl = document.getElementById('dev-url').value.trim();
            siteSettings.copyright = document.getElementById('dev-copyright').value.trim();
            siteSettings.chatbotUrl = document.getElementById('dev-chatbot').value.trim();
            
            if (!await saveSettingsToServer()) return;
            applyAllSettings();
            showToast('✅ تم حفظ جميع الإعدادات!');
        }

        function initLogoUrlPreview(urlId, previewId) {
            const url = document.getElementById(urlId);
            const preview = document.getElementById(previewId);
            if (!url || !preview) return;
            url.addEventListener('input', function() {
                const safe = safeUrl(this.value);
                if (safe) { preview.src = safe; preview.style.display = 'block'; }
                else { preview.removeAttribute('src'); preview.style.display = 'none'; }
            });
        }

        function initProductImageUpload() {
            const uploadArea = document.getElementById('product-image-upload');
            const fileInput = document.getElementById('prod-image-file');
            const preview = document.getElementById('prod-image-preview');
            const urlInput = document.getElementById('prod-image-url');
            const removeBtn = document.getElementById('remove-image-btn');
            if (!uploadArea || !urlInput) return;
            if (fileInput) {
                fileInput.addEventListener('change', function() {
                    const file = this.files?.[0];
                    if (!file) return;
                    if (file.size > 2 * 1024 * 1024) {
                        showToast('❌ الحد الأقصى لحجم الصورة هو 2 ميجابايت.');
                        this.value = '';
                        return;
                    }
                    const reader = new FileReader();
                    reader.onload = async function(ev) {
                        try {
                            showToast('⏳ جارٍ رفع الصورة...');
                            const result = await apiFetch('/api/uploads/image', {
                                method: 'POST',
                                body: JSON.stringify({ dataUrl: ev.target.result })
                            });
                            urlInput.value = result.url;
                            preview.src = safeUrl(result.url);
                            preview.style.display = 'block';
                            uploadArea.classList.add('has-image');
                            if (removeBtn) removeBtn.style.display = 'inline-block';
                            showToast('✅ تم رفع الصورة بنجاح.');
                        } catch (error) {
                            showToast(`❌ ${error.message || 'تعذر رفع الصورة.'}`);
                        } finally {
                            fileInput.value = '';
                        }
                    };
                    reader.readAsDataURL(file);
                });
            }
            if (removeBtn) {
                removeBtn.addEventListener('click', function(e) {
                    e.stopPropagation();
                    urlInput.value = '';
                    preview.removeAttribute('src');
                    preview.style.display = 'none';
                    if (fileInput) fileInput.value = '';
                    uploadArea.classList.remove('has-image');
                    removeBtn.style.display = 'none';
                });
            }
            urlInput.addEventListener('input', function() {
                const safe = safeUrl(this.value);
                if (safe) { preview.src = safe; preview.style.display = 'block'; uploadArea.classList.add('has-image'); if (removeBtn) removeBtn.style.display = 'inline-block'; }
                else { preview.removeAttribute('src'); preview.style.display = 'none'; uploadArea.classList.remove('has-image'); if (removeBtn) removeBtn.style.display = 'none'; }
            });
        }

        // ==================== RENDER FUNCTIONS ====================
        function refreshDashboard() {
            const ts = products.filter(p => p.type==='series').length;
            const tm = products.filter(p => p.type==='movies').length;
            const tp = products.filter(p => p.type==='programs').length;
            const tc = products.filter(p => p.type==='component').length;
            const tpcgames = products.filter(p => p.type==='pcgames').length;
            const tps = products.filter(p => p.type==='playstation').length;
            document.getElementById('dashboard-stats').innerHTML = `
                <div class="stat-card"><div class="stat-icon"><i class="fas fa-tv"></i></div><div class="stat-number">${ts}</div><div class="stat-label">مسلسلات</div></div>
                <div class="stat-card"><div class="stat-icon"><i class="fas fa-film"></i></div><div class="stat-number">${tm}</div><div class="stat-label">أفلام</div></div>
                <div class="stat-card"><div class="stat-icon"><i class="fas fa-desktop"></i></div><div class="stat-number">${tp}</div><div class="stat-label">برامج</div></div>
                <div class="stat-card"><div class="stat-icon"><i class="fas fa-microchip"></i></div><div class="stat-number">${tc}</div><div class="stat-label">قطع PC</div></div>
                <div class="stat-card"><div class="stat-icon">🖥️</div><div class="stat-number">${tpcgames}</div><div class="stat-label">ألعاب PC</div></div>
                <div class="stat-card"><div class="stat-icon">🎮</div><div class="stat-number">${tps}</div><div class="stat-label">ألعاب بلايستيشن</div></div>
                <div class="stat-card"><div class="stat-icon"><i class="fas fa-receipt"></i></div><div class="stat-number">${dashboardStats?.orders ?? ordersLog.length}</div><div class="stat-label">الطلبات</div></div>
                <div class="stat-card"><div class="stat-icon">📧</div><div class="stat-number">${dashboardStats?.subscribers ?? subscribers.length}</div><div class="stat-label">مشتركين</div></div>`;
        }

        function renderProductsTable(filterType = 'all') {
            const tbody = document.querySelector('#products-table tbody');
            if (!tbody) return;
            const filtered = filterType === 'all' ? products : products.filter(p => p.type === filterType);
            if (filtered.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:40px;">لا توجد منتجات</td></tr>';
                return;
            }
            tbody.innerHTML = filtered.map(p => `
                <tr>
                    <td><img src="${escapeHtml(p.image || 'images/logo.png')}" class="product-thumb" alt="" loading="lazy" data-fallback-image></td>
                    <td>${escapeHtml(p.name)}</td>
                    <td><span class="badge ${getBadgeClass(p.type)}">${getTypeLabel(p.type)}</span></td>
                    <td>${escapeHtml(p.brand || '-')}</td>
                    <td>${formatPrice(p.price)}</td>
                    <td><span style="color:${(p.stock || 0) < 5 ? '#ef4444' : '#22c55e'};font-weight:700;">${p.stock || 0}</span></td>
                    <td><div style="display:flex;gap:6px;"><button class="btn btn-edit btn-xs edit-product" data-id="${escapeHtml(p.id)}"><i class="fas fa-edit"></i></button><button class="btn btn-danger btn-xs delete-product" data-id="${escapeHtml(p.id)}"><i class="fas fa-trash"></i></button></div></td>
                </tr>
            `).join('');
            document.querySelectorAll('.edit-product').forEach(btn => btn.addEventListener('click', function() { editProduct(this.getAttribute('data-id')); }));
            document.querySelectorAll('.delete-product').forEach(btn => btn.addEventListener('click', function() { deleteProduct(this.getAttribute('data-id')); }));
        }

        function renderInventoryTable() {
            const tbody = document.querySelector('#inventory-table tbody');
            if (!tbody) return;
            const lowStock = products.filter(p => (p.stock || 0) < 10);
            if (lowStock.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:40px;color:#22c55e;">✅ جميع المنتجات متوفرة بكمية كافية</td></tr>';
                return;
            }
            tbody.innerHTML = lowStock.map(p => {
                const stock = p.stock || 0;
                const status = stock === 0 ? '❌ نفد' : stock < 5 ? '⚠️ منخفض' : '⚠️ محدود';
                return `<tr>
                    <td>${escapeHtml(p.name)}</td>
                    <td><span class="badge ${getBadgeClass(p.type)}">${getTypeLabel(p.type)}</span></td>
                    <td>${formatPrice(p.price)}</td>
                    <td><span style="color:${stock === 0 ? '#ef4444' : '#f59e0b'};font-weight:700;">${stock}</span></td>
                    <td style="color:${stock === 0 ? '#ef4444' : '#f59e0b'};">${status}</td>
                </tr>`;
            }).join('');
        }

        function renderComponentsTable() {
            const tbody = document.querySelector('#components-table tbody');
            if (!tbody) return;
            const comps = products.filter(p => p.type === 'component');
            if (comps.length === 0) {
                tbody.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:40px;">لا توجد قطع</td></tr>';
                return;
            }
            const typeLabels = { cpu: '🧠 معالج', motherboard: '📟 لوحة أم', gpu: '🎮 كرت شاشة', ram: '🧮 ذاكرة', storage: '💾 تخزين', psu: '⚡ مزود طاقة', case: '📦 صندوق' };
            tbody.innerHTML = comps.map(p => {
                const part = productPartType(p);
                return `
                <tr>
                    <td>${escapeHtml(typeLabels[part] || part || '-')}</td>
                    <td>${escapeHtml(p.name)}</td>
                    <td>${formatPrice(p.price)}</td>
                    <td><button class="btn btn-edit btn-xs edit-product" data-id="${escapeHtml(p.id)}"><i class="fas fa-edit"></i></button></td>
                </tr>`;
            }).join('');
            document.querySelectorAll('#components-table .edit-product').forEach(btn => btn.addEventListener('click', function() { editProduct(this.getAttribute('data-id')); }));
        }

        function renderGamesTables() {
            renderGameTable('pcgames', 'pcgames-table');
            renderGameTable('playstation', 'playstation-table');
        }

        function renderGameTable(type, tableId) {
            const tbody = document.querySelector('#' + tableId + ' tbody');
            if (!tbody) return;
            const items = products.filter(p => p.type === type);
            if (items.length === 0) {
                tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:40px;">لا توجد ألعاب</td></tr>';
                return;
            }
            tbody.innerHTML = items.map(p => `
                <tr>
                    <td><img src="${escapeHtml(p.image || 'images/logo.png')}" class="product-thumb" alt="" loading="lazy" data-fallback-image></td>
                    <td>${escapeHtml(p.name)}</td>
                    <td>${formatPrice(p.price)}</td>
                    <td><span style="color:${(p.stock || 0) < 5 ? '#ef4444' : '#22c55e'};font-weight:700;">${p.stock || 0}</span></td>
                    <td><div style="display:flex;gap:6px;"><button class="btn btn-edit btn-xs edit-product" data-id="${escapeHtml(p.id)}"><i class="fas fa-edit"></i></button><button class="btn btn-danger btn-xs delete-product" data-id="${escapeHtml(p.id)}"><i class="fas fa-trash"></i></button></div></td>
                </tr>
            `).join('');
            document.querySelectorAll('#' + tableId + ' .edit-product').forEach(btn => btn.addEventListener('click', function() { editProduct(this.getAttribute('data-id')); }));
            document.querySelectorAll('#' + tableId + ' .delete-product').forEach(btn => btn.addEventListener('click', function() { deleteProduct(this.getAttribute('data-id')); }));
        }

        function renderOrdersTable() {
            const tbody = document.querySelector('#orders-table tbody');
            const noMsg = document.getElementById('no-orders-msg');
            if (!tbody) return;
            if (ordersLog.length === 0) {
                tbody.innerHTML = '';
                if (noMsg) noMsg.style.display = 'block';
                return;
            }
            if (noMsg) noMsg.style.display = 'none';
            const paymentLabels = { cash: 'كاش', bankak: 'بنكك', fawry: 'فوري' };
            const statusLabels = { new: 'جديد', confirmed: 'مؤكد', delivered: 'تم التسليم', cancelled: 'ملغى' };
            const sortedOrders = ordersLog.slice().sort((a, b) => Date.parse(b.created_at || b.date || 0) - Date.parse(a.created_at || a.date || 0));
            tbody.innerHTML = sortedOrders.map(o => `
                <tr>
                    <td><small style="color:#94a3b8;direction:ltr;display:inline-block;">${escapeHtml(String(o.id || '').slice(0, 8))}</small><br>${new Date(o.created_at || o.date).toLocaleString('ar-EG')}</td>
                    <td><strong>${escapeHtml(o.customer_name || '—')}</strong><br><small style="color:#94a3b8;" dir="ltr">${escapeHtml(o.customer_phone || '')}</small>${o.customer_address ? `<br><small style="color:#94a3b8;">${escapeHtml(o.customer_address)}</small>` : ''}</td>
                    <td>${escapeHtml(paymentLabels[o.payment_method] || o.payment_method || '—')}</td>
                    <td>${o.itemCount || o.items?.length || 0}</td>
                    <td style="color:var(--primary);font-weight:700;">${formatPrice(o.total)}</td>
                    <td>${escapeHtml(o.coupon || '-')}</td>
                    <td>
                        <select class="form-control order-status-select" data-id="${escapeHtml(o.id)}" aria-label="حالة الطلب" style="min-width:120px;padding:6px 8px;">
                            ${Object.entries(statusLabels).map(([value, label]) => `<option value="${value}" ${o.status === value ? 'selected' : ''}>${label}</option>`).join('')}
                        </select>
                    </td>
                </tr>
            `).join('');
            tbody.querySelectorAll('.order-status-select').forEach(select => {
                select.addEventListener('change', async function() {
                    const orderId = this.dataset.id;
                    const previous = ordersLog.find(item => item.id === orderId)?.status || 'new';
                    this.disabled = true;
                    const updated = await updateOrderStatusOnServer(orderId, this.value);
                    this.disabled = false;
                    if (!updated) { this.value = previous; return; }
                    const idx = ordersLog.findIndex(item => item.id === orderId);
                    if (idx !== -1) ordersLog[idx] = updated;
                    showToast('✅ تم تحديث حالة الطلب');
                });
            });
        }

        function renderCoupons() {
            const list = document.getElementById('coupons-list');
            if (!list) return;
            if (coupons.length === 0) {
                list.innerHTML = '<div style="text-align:center;padding:30px;color:var(--text-muted);">لا توجد كوبونات</div>';
                return;
            }
            list.innerHTML = coupons.map((c) => {
                const minOrder = Number(c.min_order ?? c.minOrder ?? 0);
                return `
                <div style="display:flex;justify-content:space-between;align-items:center;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.08);border-radius:12px;padding:16px;margin-bottom:8px;">
                    <div><strong style="color:#22c55e;">${escapeHtml(c.code)}</strong><br><span style="font-size:0.8rem;color:var(--text-muted);">${c.type === 'percent' ? escapeHtml(c.discount) + '%' : formatPrice(c.discount)} خصم ${minOrder > 0 ? ' (أدنى طلب: ' + formatPrice(minOrder) + ')' : ''}</span></div>
                    <button class="btn btn-danger btn-xs delete-coupon" data-code="${escapeHtml(c.code)}"><i class="fas fa-trash"></i></button>
                </div>`;
            }).join('');
            document.querySelectorAll('.delete-coupon').forEach(btn => btn.addEventListener('click', async function() {
                const code = this.getAttribute('data-code');
                if (confirm(`حذف الكوبون ${code}؟`)) {
                    if (!await deleteCouponFromServer(code)) return;
                    await loadCouponsFromServer();
                    renderCoupons();
                    showToast('✅ تم حذف الكوبون');
                }
            }));
        }

        // ==================== PRODUCT FORM ====================
        function resetForm() {
            document.getElementById('product-form').reset();
            document.getElementById('edit-id').value = '';
            document.getElementById('specs-container').innerHTML = '';
            document.getElementById('comp-type-group').style.display = 'none';
            document.getElementById('cancel-edit-btn').style.display = 'none';
            document.getElementById('form-title').innerHTML = '<i class="fas fa-plus-circle"></i> إضافة منتج جديد';
            document.getElementById('panel-add-product').classList.remove('editing-highlight');
            
            const urlInput = document.getElementById('prod-image-url');
            const preview = document.getElementById('prod-image-preview');
            const fileInput = document.getElementById('prod-image-file');
            const uploadArea = document.getElementById('product-image-upload');
            const removeBtn = document.getElementById('remove-image-btn');

            if (urlInput) urlInput.value = '';
            if (preview) { preview.removeAttribute('src'); preview.style.display = 'none'; }
            if (fileInput) fileInput.value = '';
            if (uploadArea) uploadArea.classList.remove('has-image');
            if (removeBtn) removeBtn.style.display = 'none';
            
            editingId = null;
            addSpecRow();
        }
        
        function editProduct(id) {
            const p = products.find(pr => pr.id === id);
            if(!p) { showToast('❌ المنتج غير موجود!'); return; }
            editingId = id;
            document.getElementById('edit-id').value = p.id;
            document.getElementById('prod-name').value = p.name;
            document.getElementById('prod-price').value = p.price;
            document.getElementById('prod-type').value = p.type;
            document.getElementById('prod-brand').value = p.brand || '';
            document.getElementById('prod-desc').value = p.description || '';
            document.getElementById('prod-stock').value = p.stock || 0;
            document.getElementById('prod-image-url').value = p.image || '';
            
            const preview = document.getElementById('prod-image-preview');
            const uploadArea = document.getElementById('product-image-upload');
            const removeBtn = document.getElementById('remove-image-btn');
            if (safeUrl(p.image)) {
                preview.src = safeUrl(p.image);
                preview.style.display = 'block';
                uploadArea.classList.add('has-image');
                if (removeBtn) removeBtn.style.display = 'inline-block';
            } else {
                preview.removeAttribute('src');
                preview.style.display = 'none';
                uploadArea.classList.remove('has-image');
                if (removeBtn) removeBtn.style.display = 'none';
            }
            
            document.getElementById('comp-type-group').style.display = p.type === 'component' ? 'block' : 'none';
            if(p.type === 'component') document.getElementById('comp-type').value = productPartType(p) || 'cpu';
            const sc = document.getElementById('specs-container');
            sc.innerHTML = '';
            if(p.specs && Object.keys(p.specs).length) {
                Object.entries(p.specs).forEach(([k,v]) => addSpecRow(k,v));
            } else {
                addSpecRow();
            }
            document.getElementById('cancel-edit-btn').style.display = 'inline-flex';
            document.getElementById('form-title').innerHTML = '<span class="editing-badge"><i class="fas fa-edit"></i> تعديل</span> ' + escapeHtml(p.name);
            document.getElementById('panel-add-product').classList.add('editing-highlight');
            switchPanel('add-product');
            document.getElementById('panel-add-product').scrollIntoView({behavior:'smooth', block:'start'});
            showToast('🖊️ جاري تعديل: ' + p.name);
        }
        
        async function deleteProduct(id) {
            const p = products.find(pr => pr.id === id);
            if(!p) return;
            if(confirm(`هل أنت متأكد من حذف "${p.name}"؟`)) {
                if (!await deleteProductOnServer(id)) return;
                await refreshAll();
                if(editingId === id) resetForm();
                showToast('🗑️ تم حذف: ' + p.name);
            }
        }
        
        function addSpecRow(key = '', value = '') {
            const c = document.getElementById('specs-container');
            const r = document.createElement('div');
            r.style.cssText = 'display:flex;gap:8px;margin-bottom:6px;';
            r.innerHTML = `
                <input type="text" class="form-control" placeholder="اسم المواصفة" value="${escapeHtml(key)}" style="flex:1;">
                <input type="text" class="form-control" placeholder="القيمة" value="${escapeHtml(value)}" style="flex:1;">
                <button type="button" class="btn btn-danger btn-xs" data-remove-spec aria-label="حذف هذه المواصفة">×</button>
            `;
            r.querySelector('[data-remove-spec]').addEventListener('click', () => r.remove());
            c.appendChild(r);
        }
        
        async function saveProduct(e) {
            e.preventDefault();
            const name = document.getElementById('prod-name').value.trim();
            const price = parseFloat(document.getElementById('prod-price').value);
            const type = document.getElementById('prod-type').value;
            if(!name || isNaN(price) || price <= 0) { showToast('❌ الاسم والسعر مطلوبان'); return; }
            const specs = {};
            document.querySelectorAll('#specs-container > div').forEach(row => {
                const inputs = row.querySelectorAll('input');
                if(inputs.length >= 2) {
                    const k = inputs[0].value.trim(), v = inputs[1].value.trim();
                    if(k && v) specs[k] = v;
                }
            });
            const wasEditing = Boolean(editingId);
            const product = {
                id: editingId || ('prod_' + Date.now()),
                type, name, price,
                brand: document.getElementById('prod-brand').value.trim(),
                image: document.getElementById('prod-image-url').value.trim(),
                description: document.getElementById('prod-desc').value.trim(),
                specs,
                stock: parseInt(document.getElementById('prod-stock').value, 10) || 0
            };
            if(type === 'component') product.component_type = document.getElementById('comp-type').value || 'cpu';
            const saved = await upsertProductOnServer(product);
            if (!saved) return;
            resetForm();
            await refreshAll();
            showToast(wasEditing ? '✅ تم تحديث المنتج!' : '✅ تمت الإضافة!');
            if(type === 'pcgames') switchPanel('pcgames');
            else if(type === 'playstation') switchPanel('playstation');
            else switchPanel('products');
        }

        // ==================== PANEL NAVIGATION ====================
        function switchPanel(name) {
            document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
            const panel = document.getElementById('panel-' + name);
            if(panel) panel.classList.add('active');
            document.querySelectorAll('.sidebar-nav a').forEach(a => a.classList.remove('active'));
            document.querySelectorAll('.games-submenu a').forEach(a => a.classList.remove('active'));
            
            if(name === 'pcgames') {
                const submenuLink = document.querySelector('.games-submenu a[data-panel="pcgames"]');
                if(submenuLink) submenuLink.classList.add('active');
            } else if(name === 'playstation') {
                const submenuLink = document.querySelector('.games-submenu a[data-panel="playstation"]');
                if(submenuLink) submenuLink.classList.add('active');
            } else {
                const nav = document.querySelector(`.sidebar-nav a[data-panel="${name}"]`);
                if(nav) nav.classList.add('active');
            }
            
            if(name === 'dashboard') refreshDashboard();
            if(name === 'products') renderProductsTable(document.getElementById('filter-type').value);
            if(name === 'inventory') renderInventoryTable();
            if(name === 'pc-components') renderComponentsTable();
            if(name === 'pcgames' || name === 'playstation') renderGamesTables();
            if(name === 'orders') renderOrdersTable();
            if(name === 'coupons') renderCoupons();
            if(name === 'newsletter') renderSubscribersTable();
            if(name === 'users') renderUsersTable();
            if(window.innerWidth < 992) {
                document.getElementById('sidebar').classList.remove('open');
                document.getElementById('sidebar-overlay').classList.remove('show');
            }
        }

        async function refreshAll() {
            await Promise.all([
                loadProductsFromServer(),
                loadCouponsFromServer(),
                loadOrdersFromServer(),
                loadAndRenderSubscribers(),
                loadDashboardStatsFromServer(),
                currentUser?.role === 'developer' ? loadUsersFromServer() : Promise.resolve()
            ]);
            refreshDashboard();
            renderProductsTable(document.getElementById('filter-type').value);
            renderComponentsTable();
            renderInventoryTable();
            renderOrdersTable();
            renderGamesTables();
            document.getElementById('products-count').textContent = products.length;
        }

        // Product thumbnails are customer supplied; fall back to the logo without inline handlers (CSP blocks them).
        document.addEventListener('error', event => {
            const image = event.target;
            if (!(image instanceof HTMLImageElement) || !image.matches('[data-fallback-image]') || image.dataset.fallbackApplied) return;
            image.dataset.fallbackApplied = 'true';
            image.src = 'images/logo.png';
        }, true);

        // ==================== SECURE USERNAME/PASSWORD LOGIN ====================
        let currentUser = null;

        function applyRoleAccess() {
            const isDeveloper = currentUser?.role === 'developer';
            const badge = document.getElementById('sidebar-role-badge');
            if (badge) badge.textContent = isDeveloper ? 'Developer — صلاحيات كاملة' : 'Admin — إدارة المتجر';
            const usersNav = document.getElementById('users-nav');
            const developerNav = document.getElementById('developer-nav');
            if (usersNav) usersNav.style.display = isDeveloper ? '' : 'none';
            if (developerNav) developerNav.style.display = isDeveloper ? '' : 'none';
            const biometricSettings = document.getElementById('biometric-settings');
            if (biometricSettings) biometricSettings.style.display = isDeveloper ? '' : 'none';
        }

        async function checkExistingSession() {
            try {
                const data = await apiFetch('/api/auth/me');
                currentUser = data.user;
                if (!['developer', 'admin'].includes(currentUser.role)) throw new Error('هذا الحساب لا يملك صلاحية لوحة الإدارة.');
                sessionToken = 'cookie-session';
                if (currentUser.must_change_password) { showForcedPasswordChange(); return true; }
                applyRoleAccess();
                document.getElementById('login-overlay').classList.add('hidden');
                document.getElementById('user-info-sidebar').style.display = 'flex';
                const info = document.querySelector('#user-info-sidebar .user-meta');
                if (info) info.innerHTML = `<div style="font-weight:700;">${escapeHtml(currentUser.display_name || currentUser.username)}</div><small style="color:#94a3b8;">${currentUser.role === 'developer' ? 'Developer — صلاحيات كاملة' : 'Admin — إدارة المتجر'}</small>`;
                return true;
            } catch (error) {
                return false;
            }
        }

        function showForcedPasswordChange(initialPassword = '') {
            document.getElementById('login-form').hidden = true;
            document.getElementById('totp-enrollment-panel').hidden = true;
            document.getElementById('totp-setup-panel').hidden = true;
            document.getElementById('force-change-password-panel').hidden = false;
            if (initialPassword) document.getElementById('force-current-password').value = initialPassword;
            document.getElementById('force-new-password').focus();
        }

        async function establishAuthenticatedSession(user) {
            if (!['developer', 'admin'].includes(user.role)) {
                await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
                throw new Error('هذا الحساب لا يملك صلاحية لوحة الإدارة.');
            }
            if (user.must_change_password) {
                currentUser = user;
                sessionToken = 'cookie-session';
                const initialPassword = document.getElementById('login-password').value;
                document.getElementById('login-password').value = '';
                document.getElementById('login-overlay').classList.remove('hidden');
                showForcedPasswordChange(initialPassword);
                return;
            }
            document.getElementById('force-change-password-panel').hidden = true;
            currentUser = user;
            sessionToken = 'cookie-session';
            applyRoleAccess();
            document.getElementById('login-password').value = '';
            document.getElementById('login-overlay').classList.add('hidden');
            document.getElementById('user-info-sidebar').style.display = 'flex';
            const info = document.querySelector('#user-info-sidebar .user-meta');
            if (info) info.innerHTML = `<div style="font-weight:700;">${escapeHtml(currentUser.display_name || currentUser.username)}</div><small style="color:#94a3b8;">${currentUser.role === 'developer' ? 'Developer — صلاحيات كاملة' : 'Admin — إدارة المتجر'}</small>`;
            await loadSettingsFromServer();
            await refreshAll();
            applyAllSettings();
            if (currentUser.role === 'developer') await loadWebAuthnCredentials();
        }

        async function updateBiometricAvailability() {
            const available = Boolean(window.Dar3aWebAuthn && await window.Dar3aWebAuthn.supported());
            if (available) return;
            const message = 'بصمة المنصة أو قفل الجهاز غير متاح في هذا المتصفح. يلزم جهاز مدعوم لدخول المطور.';
            ['biometric-login-btn', 'register-biometric-btn'].forEach(id => {
                const button = document.getElementById(id);
                if (button) button.disabled = true;
            });
            ['biometric-login-help', 'biometric-settings-help'].forEach(id => {
                const help = document.getElementById(id);
                if (help) { help.textContent = message; help.style.color = '#fca5a5'; }
            });
        }

        async function loadWebAuthnCredentials() {
            const list = document.getElementById('biometric-credentials-list');
            if (!list || currentUser?.role !== 'developer') return;
            try {
                const credentials = await apiFetch('/api/auth/webauthn/credentials');
                if (!credentials.length) { list.innerHTML = '<p style="color:#94a3b8;font-size:.8rem;">لا توجد بصمة مسجلة لهذا الحساب بعد.</p>'; return; }
                list.innerHTML = credentials.map(credential => `<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;background:rgba(255,255,255,.04);padding:10px 12px;border-radius:10px;margin-top:8px;"><div><strong>${escapeHtml(credential.name || 'بصمة جهاز')}</strong><br><small style="color:#94a3b8">آخر استخدام: ${credential.last_used_at ? new Date(credential.last_used_at).toLocaleString('ar-EG') : 'لم تستخدم بعد'}</small></div><button class="btn btn-danger btn-xs remove-biometric" data-id="${escapeHtml(credential.credential_id)}" type="button">إزالة</button></div>`).join('');
                list.querySelectorAll('.remove-biometric').forEach(button => button.addEventListener('click', async () => {
                    if (!confirm('هل تريد إزالة بصمة هذا الجهاز؟')) return;
                    try { await apiFetch(`/api/auth/webauthn/credentials/${encodeURIComponent(button.dataset.id)}`, { method: 'DELETE' }); await loadWebAuthnCredentials(); showToast('تمت إزالة بصمة الجهاز.'); }
                    catch (error) { showToast(`❌ ${error.message}`); }
                }));
            } catch (error) { list.innerHTML = `<p style="color:#fca5a5;font-size:.8rem;">تعذر جلب البصمات: ${escapeHtml(error.message)}</p>`; }
        }

        async function registerDeviceBiometric() {
            if (currentUser?.role !== 'developer') return;
            if (!window.Dar3aWebAuthn || !await window.Dar3aWebAuthn.supported()) { showToast('⚠️ هذا الجهاز أو المتصفح لا يدعم بصمة المنصة.'); return; }
            const button = document.getElementById('register-biometric-btn');
            button.disabled = true;
            button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> افتح بصمة الجهاز...';
            try {
                const options = await apiFetch('/api/auth/webauthn/register/options', { method: 'POST', body: JSON.stringify({}) });
                const response = await window.Dar3aWebAuthn.create(options);
                await apiFetch('/api/auth/webauthn/register/verify', { method: 'POST', body: JSON.stringify({ response, name: document.getElementById('biometric-device-name').value }) });
                document.getElementById('biometric-device-name').value = '';
                await loadWebAuthnCredentials();
                showToast('✅ تم تفعيل بصمة هذا الجهاز.');
            } catch (error) { showToast(`❌ ${error.message || 'تعذر تفعيل البصمة.'}`); }
            finally { button.disabled = false; button.innerHTML = '<i class="fas fa-fingerprint"></i> تفعيل البصمة'; }
        }

        async function biometricLogin() {
            const button = document.getElementById('biometric-login-btn');
            const error = document.getElementById('login-error');
            const username = document.getElementById('login-username').value.trim();
            error.classList.remove('show');
            if (!username) { error.textContent = 'أدخل اسم مستخدم المطور أولاً.'; error.classList.add('show'); return; }
            if (!window.Dar3aWebAuthn || !await window.Dar3aWebAuthn.supported()) { error.textContent = 'هذا الجهاز أو المتصفح لا يدعم بصمة المنصة.'; error.classList.add('show'); return; }
            button.disabled = true;
            button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> افتح بصمة الجهاز...';
            try {
                const optionResponse = await fetch('/api/auth/webauthn/authenticate/options', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }) });
                const options = await optionResponse.json().catch(() => ({}));
                if (!optionResponse.ok) throw new Error(options.error || 'تعذر بدء دخول البصمة.');
                const response = await window.Dar3aWebAuthn.get(options);
                const verifyResponse = await fetch('/api/auth/webauthn/authenticate/verify', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ response }) });
                const data = await verifyResponse.json().catch(() => ({}));
                if (!verifyResponse.ok) throw new Error(data.error || 'تعذر التحقق من البصمة.');
                await establishAuthenticatedSession(data.user);
                showToast('تم تسجيل الدخول ببصمة الجهاز.');
            } catch (exception) { error.textContent = exception.message || 'تم إلغاء أو رفض بصمة الجهاز.'; error.classList.add('show'); }
            finally { button.disabled = false; button.innerHTML = '<i class="fas fa-fingerprint"></i> دخول المطور ببصمة الجهاز'; }
        }

        function openTotpEnrollment(username = '') {
            document.getElementById('login-form').hidden = true;
            document.getElementById('totp-enrollment-panel').hidden = false;
            if (username) document.getElementById('totp-enrollment-username').value = username;
            document.getElementById('totp-enrollment-code').focus();
        }

        async function beginTotpSetup(event) {
            event.preventDefault();
            const error = document.getElementById('totp-enrollment-error');
            error.classList.remove('show');
            const button = event.submitter || document.querySelector('#totp-enrollment-form button');
            button.disabled = true;
            try {
                const username = document.getElementById('totp-enrollment-username').value.trim();
                const enrollmentCode = document.getElementById('totp-enrollment-code').value.trim();
                const response = await fetch('/api/auth/totp/setup', {
                    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, enrollmentCode })
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(data.error || 'تعذر التحقق من رمز الإعداد.');
                totpEnrollmentContext = { username, enrollmentCode };
                document.getElementById('totp-enrollment-panel').hidden = true;
                document.getElementById('totp-setup-qr').src = data.qrCode;
                document.getElementById('totp-manual-key').textContent = data.manualKey;
                document.getElementById('totp-setup-panel').hidden = false;
                document.getElementById('totp-setup-code').focus();
            } catch (exception) {
                error.textContent = exception.message;
                error.classList.add('show');
            } finally { button.disabled = false; }
        }

        async function login(event) {
            event.preventDefault();
            const button = document.getElementById('login-submit');
            const error = document.getElementById('login-error');
            error.classList.remove('show');
            button.disabled = true;
            button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جارٍ التحقق...';
            try {
                const response = await fetch('/api/auth/login', {
                    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        username: document.getElementById('login-username').value,
                        password: document.getElementById('login-password').value,
                        code: document.getElementById('login-totp-code').value
                    })
                });
                const data = await response.json().catch(() => ({}));
                if (data.enrollmentRequired) {
                    error.textContent = data.error;
                    error.classList.add('show');
                    openTotpEnrollment(document.getElementById('login-username').value.trim());
                    return;
                }
                if (data.totpRequired) {
                    document.getElementById('login-totp-group').hidden = false;
                    document.getElementById('login-totp-code').required = true;
                    document.getElementById('login-totp-code').focus();
                }
                if (!response.ok) throw new Error(data.error || 'فشل تسجيل الدخول.');
                await establishAuthenticatedSession(data.user);
                showToast('تم تسجيل الدخول بأمان.');
            } catch (exception) {
                error.textContent = exception.message;
                error.classList.add('show');
            } finally {
                button.disabled = false;
                button.innerHTML = '<i class="fas fa-right-to-bracket"></i> دخول المالك بكلمة المرور';
            }
        }

        async function confirmTotpSetup(event) {
            event.preventDefault();
            const error = document.getElementById('totp-setup-error');
            error.classList.remove('show');
            const button = document.querySelector('#totp-setup-form button');
            button.disabled = true;
            try {
                if (!totpEnrollmentContext) throw new Error('انتهت جلسة الإعداد. ابدأ العملية برمز إعداد جديد.');
                const response = await fetch('/api/auth/totp/confirm', {
                    method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        username: totpEnrollmentContext.username,
                        enrollmentCode: totpEnrollmentContext.enrollmentCode,
                        code: document.getElementById('totp-setup-code').value
                    })
                });
                const data = await response.json().catch(() => ({}));
                if (!response.ok) throw new Error(data.error || 'تعذر ربط تطبيق المصادقة.');
                totpEnrollmentContext = null;
                document.getElementById('totp-setup-panel').hidden = true;
                document.getElementById('totp-setup-qr').removeAttribute('src');
                document.getElementById('totp-manual-key').textContent = '';
                document.getElementById('totp-enrollment-code').value = '';
                document.getElementById('totp-setup-code').value = '';
                document.getElementById('login-form').hidden = false;
                document.getElementById('login-username').value = document.getElementById('totp-enrollment-username').value.trim();
                document.getElementById('login-password').value = '';
                document.getElementById('login-totp-group').hidden = false;
                document.getElementById('login-totp-code').required = true;
                document.getElementById('login-totp-code').value = '';
                document.getElementById('login-password').focus();
                showToast(data.message || 'تم تفعيل التطبيق. سجّل الدخول بكلمة المرور والرمز.');
            } catch (exception) {
                error.textContent = exception.message;
                error.classList.add('show');
            } finally { button.disabled = false; }
        }

        async function forceChangePassword(event) {
            event.preventDefault();
            const error = document.getElementById('force-change-password-error');
            error.classList.remove('show');
            const currentPassword = document.getElementById('force-current-password').value;
            const newPassword = document.getElementById('force-new-password').value;
            const confirmPassword = document.getElementById('force-confirm-password').value;
            if (newPassword !== confirmPassword) {
                error.textContent = 'تأكيد كلمة المرور الجديدة غير مطابق.';
                error.classList.add('show');
                return;
            }
            const button = document.querySelector('#force-change-password-form button');
            button.disabled = true;
            try {
                const result = await apiFetch('/api/auth/change-password', {
                    method: 'POST', body: JSON.stringify({ currentPassword, newPassword })
                });
                document.getElementById('force-change-password-form').reset();
                await establishAuthenticatedSession(result.user);
                showToast('تم تغيير كلمة المرور وفتح لوحة الإدارة.');
            } catch (exception) {
                error.textContent = exception.message || 'تعذر تغيير كلمة المرور.';
                error.classList.add('show');
            } finally { button.disabled = false; }
        }

        async function logout() {
            if (!confirm('هل تريد تسجيل الخروج؟')) return;
            await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' });
            sessionToken = null;
            currentUser = null;
            window.location.reload();
        }

        // ==================== BIND EVENTS ====================
        function bindEvents() {
            // Navigation
            document.querySelectorAll('.sidebar-nav a[data-panel]').forEach(l => {
                l.addEventListener('click', function(e) {
                    e.preventDefault();
                    const p = this.getAttribute('data-panel');
                    if(p) switchPanel(p);
                });
            });
            document.querySelectorAll('.games-submenu a[data-panel]').forEach(l => {
                l.addEventListener('click', function(e) {
                    e.preventDefault();
                    const p = this.getAttribute('data-panel');
                    if(p) switchPanel(p);
                });
            });
            
            // Games submenu toggle
            const gamesParent = document.getElementById('games-parent');
            if(gamesParent) {
                gamesParent.addEventListener('click', function(e) {
                    if(e.target.closest('.games-submenu a')) return;
                    gamesParent.classList.toggle('open');
                });
            }
            
            // Product form buttons
            document.getElementById('add-product-btn')?.addEventListener('click', () => { resetForm(); switchPanel('add-product'); });
            document.getElementById('add-pcgames-btn')?.addEventListener('click', () => { resetForm(); document.getElementById('prod-type').value = 'pcgames'; switchPanel('add-product'); });
            document.getElementById('add-playstation-btn')?.addEventListener('click', () => { resetForm(); document.getElementById('prod-type').value = 'playstation'; switchPanel('add-product'); });
            document.getElementById('product-form')?.addEventListener('submit', saveProduct);
            document.getElementById('reset-form-btn')?.addEventListener('click', resetForm);
            document.getElementById('cancel-edit-btn')?.addEventListener('click', resetForm);
            document.getElementById('add-spec-btn')?.addEventListener('click', () => addSpecRow());
            document.getElementById('prod-type')?.addEventListener('change', function() { document.getElementById('comp-type-group').style.display = this.value === 'component' ? 'block' : 'none'; });
            document.getElementById('filter-type')?.addEventListener('change', function() { renderProductsTable(this.value); });
            
            document.getElementById('biometric-login-btn')?.addEventListener('click', biometricLogin);
            document.getElementById('register-biometric-btn')?.addEventListener('click', registerDeviceBiometric);

            // Self-service password change for both Developer and Admin.
            document.getElementById('password-form')?.addEventListener('submit', async event => {
                event.preventDefault();
                const currentPassword = document.getElementById('current-password').value;
                const newPassword = document.getElementById('new-password').value;
                const confirmPassword = document.getElementById('confirm-password').value;
                if (newPassword !== confirmPassword) { showToast('❌ تأكيد كلمة المرور غير مطابق.'); return; }
                try {
                    await apiFetch('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) });
                    event.target.reset();
                    showToast('✅ تم تغيير كلمة المرور بنجاح.');
                } catch (error) { showToast(`❌ ${error.message}`); }
            });

            // Developer-only user creation
            document.getElementById('user-form')?.addEventListener('submit', async event => {
                event.preventDefault();
                try {
                    const result = await apiFetch('/api/users', { method: 'POST', body: JSON.stringify({ username: document.getElementById('new-user-username').value, display_name: document.getElementById('new-user-name').value, role: document.getElementById('new-user-role').value, password: document.getElementById('new-user-password').value }) });
                    event.target.reset(); await loadUsersFromServer(); renderUsersTable();
                    if (result.enrollmentCode) { showAdminEnrollmentCode(result.enrollmentCode); showToast('تم إنشاء الحساب. انسخ رمز الإعداد وسلّمه للمدير بأمان.'); }
                    else showToast('تم إنشاء الحساب بنجاح.');
                } catch (error) { showToast(`❌ ${error.message}`); }
            });

            // Coupons
            document.getElementById('add-coupon-btn')?.addEventListener('click', () => {
                document.getElementById('coupon-form').style.display = 'block';
            });
            document.getElementById('save-coupon-btn')?.addEventListener('click', async () => {
                const code = document.getElementById('coupon-code').value.trim().toUpperCase();
                const type = document.getElementById('coupon-type').value;
                const value = parseFloat(document.getElementById('coupon-value').value);
                const minOrder = parseFloat(document.getElementById('coupon-min').value) || 0;
                if (!code || !value) { showToast('❌ أكمل البيانات'); return; }
                const newCoupon = { code, discount: value, type, active: true, min_order: minOrder };
                if (!await addCouponToServer(newCoupon)) return;
                await loadCouponsFromServer();
                renderCoupons();
                document.getElementById('coupon-form').style.display = 'none';
                document.getElementById('coupon-code').value = '';
                document.getElementById('coupon-value').value = '';
                document.getElementById('coupon-min').value = '0';
                showToast('✅ تم إضافة الكوبون');
            });
            document.getElementById('cancel-coupon-btn')?.addEventListener('click', () => {
                document.getElementById('coupon-form').style.display = 'none';
            });
            document.getElementById('refresh-orders-btn')?.addEventListener('click', async () => {
                await loadOrdersFromServer();
                renderOrdersTable();
                showToast('تم تحديث الطلبات');
            });
            
            // Mobile menu
            document.getElementById('mobile-menu-btn')?.addEventListener('click', () => {
                document.getElementById('sidebar').classList.add('open');
                document.getElementById('sidebar-overlay').classList.add('show');
            });
            document.getElementById('sidebar-overlay')?.addEventListener('click', function() {
                document.getElementById('sidebar').classList.remove('open');
                this.classList.remove('show');
            });
            
            // Logout
            document.getElementById('logout-btn')?.addEventListener('click', logout);
            document.getElementById('clear-all-subscribers')?.addEventListener('click', clearAllSubscribers);
            
            // Settings
            document.getElementById('save-all-settings-btn')?.addEventListener('click', saveAllSettings);
            document.querySelectorAll('.settings-tab').forEach(t => {
                t.addEventListener('click', function() {
                    document.querySelectorAll('.settings-tab').forEach(x => x.classList.remove('active'));
                    document.querySelectorAll('.settings-section').forEach(x => x.classList.remove('active'));
                    this.classList.add('active');
                    const target = document.getElementById('ss-' + this.dataset.stab);
                    if(target) target.classList.add('active');
                });
            });
            document.getElementById('primary-color')?.addEventListener('input', function() { document.getElementById('primary-color-text').value = this.value; });
            document.getElementById('secondary-color')?.addEventListener('input', function() { document.getElementById('secondary-color-text').value = this.value; });
            
            // Logo URL previews
            initLogoUrlPreview('main-logo-url', 'main-logo-preview');
            initLogoUrlPreview('favicon-url', 'favicon-preview');
            initProductImageUpload();
            
            // Export/Import/Reset
            document.getElementById('export-data-btn')?.addEventListener('click', () => {
                const d = { products, coupons, ordersLog, siteSettings };
                const b = new Blob([JSON.stringify(d)], { type: 'application/json' });
                const a = document.createElement('a');
                a.href = URL.createObjectURL(b);
                a.download = 'dar3a_backup.json';
                a.click();
                URL.revokeObjectURL(a.href);
                showToast('تم التصدير!');
            });
            
            document.getElementById('import-data-btn')?.addEventListener('click', async () => {
                const inp = document.createElement('input');
                inp.type = 'file';
                inp.accept = '.json';
                inp.onchange = async function(e) {
                    const f = e.target.files[0];
                    if(!f) return;
                    const r = new FileReader();
                    r.onload = async function(ev) {
                        try {
                            const d = JSON.parse(ev.target.result);
                            if (Array.isArray(d.products)) {
                                products = d.products;
                                if (!await saveProductsToServer()) { await loadProductsFromServer(); return; }
                            }
                            if (d.siteSettings && typeof d.siteSettings === 'object') {
                                siteSettings = { ...siteSettings, ...d.siteSettings };
                                if (!await saveSettingsToServer()) { await loadSettingsFromServer(); return; }
                            }
                            if (Array.isArray(d.coupons)) {
                                let importedCoupons = 0;
                                for (const coupon of d.coupons) {
                                    if (!coupon?.code) continue;
                                    try {
                                        await apiFetch('/api/coupons', { method: 'POST', body: JSON.stringify({ coupon }) });
                                        importedCoupons++;
                                    } catch { /* Ignore duplicate or invalid coupons during import. */ }
                                }
                                if (importedCoupons) showToast(`تم استيراد ${importedCoupons} كوبون`);
                            }
                            applyAllSettings();
                            await refreshAll();
                            showToast('تم الاستيراد بنجاح (الطلبات لا تُستورد حفاظاً على سجل التدقيق).');
                        } catch(ex) { showToast('ملف غير صالح'); }
                    };
                    r.readAsText(f);
                };
                inp.click();
            });
            
            document.getElementById('reset-data-btn')?.addEventListener('click', async () => {
                if(confirm('هل تريد حذف جميع المنتجات من الخادم؟ (تبقى الطلبات والإعدادات محفوظة)')) {
                    const previousProducts = products;
                    products = [];
                    if (!await saveProductsToServer()) { products = previousProducts; return; }
                    await refreshAll();
                    showToast('تم مسح جميع المنتجات');
                }
            });
            
            // Secure login
            document.getElementById('login-form')?.addEventListener('submit', login);
            document.getElementById('open-totp-setup')?.addEventListener('click', () => openTotpEnrollment(document.getElementById('login-username').value.trim()));
            document.getElementById('back-to-login')?.addEventListener('click', () => {
                document.getElementById('totp-enrollment-panel').hidden = true;
                document.getElementById('login-form').hidden = false;
            });
            document.getElementById('totp-enrollment-form')?.addEventListener('submit', beginTotpSetup);
            document.getElementById('totp-setup-form')?.addEventListener('submit', confirmTotpSetup);
            document.getElementById('force-change-password-form')?.addEventListener('submit', forceChangePassword);
            document.getElementById('copy-admin-enrollment-code')?.addEventListener('click', async () => {
                try { await navigator.clipboard.writeText(document.getElementById('admin-enrollment-code').textContent); showToast('تم نسخ رمز الإعداد. أرسله بأمان للمدير.'); }
                catch { showToast('تعذر النسخ تلقائياً؛ انسخ الرمز يدوياً.'); }
            });
        }

        // ==================== PARTICLES ====================
        function createParticles() {
            const c = document.getElementById('bg-particles');
            if(!c) return;
            for(let i = 0; i < 20; i++) {
                const p = document.createElement('div');
                p.className = 'particle';
                const s = Math.random() * 100 + 50;
                p.style.width = s + 'px';
                p.style.height = s + 'px';
                p.style.left = Math.random() * 100 + '%';
                p.style.top = Math.random() * 100 + '%';
                p.style.animationDelay = Math.random() * 20 + 's';
                c.appendChild(p);
            }
        }

        // ==================== INITIALIZATION ====================
        async function init() {
            console.log('🚀 بدء تشغيل لوحة التحكم بالأدوار الآمنة');
            createParticles();
            bindEvents();
            updateBiometricAvailability();
            addSpecRow();
            
            if(!(await checkExistingSession())) {
                document.getElementById('login-overlay').classList.remove('hidden');
                document.getElementById('user-info-sidebar').style.display = 'none';
            } else {
                if (currentUser?.must_change_password) return;
                await loadSettingsFromServer();
                await refreshAll();
                applyAllSettings();
                if (currentUser?.role === 'developer') await loadWebAuthnCredentials();
                console.log('✅ تم تسجيل الدخول تلقائياً');
            }
        }
        
        init();

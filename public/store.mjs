import { categories, parts, partType, inStock, latinDigits, selectProducts, cartTotal, cartIssue, refreshCart } from './store-model.mjs';

const $ = selector => document.querySelector(selector);
const $$ = selector => document.querySelectorAll(selector);
const icon = name => `<svg class="icon i-${name}" aria-hidden="true"><use href="assets/icons.svg#${name}"/></svg>`;
const escapeHtml = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const settings = { name: 'Dar3a Store', currency: 'ج.س' };
const pageSize = 8;
let products = [];
let byId = new Map();
let loadState = 'loading';
let loadError = '';
let filters = {};
let visibleCount = pageSize;
let build = {};
let cart = readList('dar3a_cart');
let wishlist = readList('dar3a_wishlist');

function readList(key) {
    try {
        const list = JSON.parse(localStorage.getItem(key));
        if (!Array.isArray(list)) return [];
        return list.filter(item => item?.id && (key !== 'dar3a_cart' || (
            Number.isInteger(item.quantity) && item.quantity > 0 &&
            (item.type !== 'custom_build' || (Array.isArray(item.components) && item.components.length && item.components.every(c => c?.id)))
        )));
    } catch { return []; }
}

function save(key, value) {
    // Private browsing or an embedded browser can disable persistence.
    try { localStorage.setItem(key, value); } catch { /* Keep the in-memory session. */ }
}

async function api(endpoint, body) {
    let response;
    try {
        response = await fetch(`/api/${endpoint}`, body ? {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        } : { signal: AbortSignal.timeout(15000) });
    } catch {
        throw new Error('تعذر الاتصال بالمتجر. تحقق من الإنترنت وحاول مرة أخرى.');
    }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw new Error(data?.error || 'تعذر إتمام العملية. حاول مرة أخرى.');
    return data;
}

function safeUrl(value, fallback = '') {
    if (!value) return fallback;
    try {
        const url = new URL(value, location.href);
        if (url.origin === location.origin || url.protocol === 'https:') return url.href;
    } catch { /* Fall back to a local asset. */ }
    return fallback;
}

function price(value) {
    return `${Number(value).toLocaleString('en-US')} ${settings.currency || 'ج.س'}`;
}

const money = value => `<bdi class="money" dir="rtl">${escapeHtml(price(value))}</bdi>`;

function whatsapp(message) {
    let number = String(settings.whatsapp || settings.phone || '').replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '249');
    if (number.length < 10) number = '249922265656';
    return `https://wa.me/${number}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}

let toastTimer;
function notify(text, error = false) {
    const toast = $('#toast');
    const parent = document.activeElement.closest('dialog[open]') || $('dialog[open]') || document.body;
    parent.append(toast);
    toast.textContent = text;
    toast.classList.toggle('error', error);
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
}

function showDialog(dialog) {
    closeSearch();
    toggleCategories(false);
    dialog.showModal();
    dialog.scrollTop = 0;
    const body = dialog.querySelector('.drawer-body');
    if (body) body.scrollTop = 0;
}

function closeDialogs() {
    $$('dialog[open]').forEach(dialog => dialog.close());
}

function applyTheme() {
    const light = document.documentElement.dataset.theme === 'light';
    $('meta[name="theme-color"]').content = light ? '#f6f7fa' : '#0c0c10';
    $('#theme-toggle').setAttribute('aria-label', light ? 'تفعيل المظهر الداكن' : 'تفعيل المظهر الفاتح');
}

function applySettings(data) {
    Object.assign(settings, data);
    const name = settings.name || 'Dar3a Store';
    document.title = `${name} — درعة ستور`;
    if (settings.tagline) $('#hero-tagline').textContent = settings.tagline;
    if (/^#[\da-f]{6}$/i.test(settings.primaryColor)) {
        document.documentElement.style.setProperty('--accent', settings.primaryColor);
    }
    if (settings.favicon) $('link[rel="icon"]').href = safeUrl(settings.favicon, 'images/logo.png');
    const customLogo = safeUrl(settings.mainLogo);
    const customIcon = { 'fa-store': 'store', 'fa-crown': 'crown', 'fa-rocket': 'rocket', 'fa-star': 'star' }[settings.logoIcon];
    $$('.brand').forEach(brand => {
        brand.setAttribute('aria-label', name);
        if (customLogo) brand.innerHTML = `<img src="${escapeHtml(customLogo)}" alt="">`;
        else if (customIcon || name !== 'Dar3a Store') {
            brand.innerHTML = `${icon(customIcon || 'shield-check')}<bdi>${escapeHtml(name)}</bdi>`;
        }
    });
    $('#footer-about-text').textContent = `متجر ${name} للألعاب والأفلام والمسلسلات والبرامج وقطع الكمبيوتر.`;
    if (settings.phone) {
        $('#footer-phone bdi').textContent = settings.phone;
        $('#footer-phone').href = 'tel:' + settings.phone.replace(/[^+0-9]/g, '');
    }
    for (const field of ['address', 'hours', 'copyright']) {
        if (settings[field]) $(`#footer-${field}`).textContent = settings[field];
    }
    if (settings.developerName) $('#footer-dev-link').textContent = settings.developerName;
    if (settings.developerUrl) $('#footer-dev-link').href = safeUrl(settings.developerUrl, 'developer.html');
    $$('[data-chat]').forEach(link => { link.href = safeUrl(settings.chatbotUrl, 'chat-bot.html'); });
    $$('[data-whatsapp]').forEach(link => { link.href = whatsapp(); });
}

// Navigation and category deep links, including the original combined games link.
const sections = { ...categories, games: { label: 'كل الألعاب', slug: 'games-section' } };
const categoryForHash = new Map(Object.entries(sections).map(([type, category]) => [`#${category.slug}`, type]));
categoryForHash.set('#products', '');

function renderCategories() {
    const entries = Object.entries(categories);
    $('#category-grid').innerHTML = entries.map(([type, category]) => `
        <a class="category" href="#${category.slug}" data-category="${type}">
            <img src="images/store/${category.cover}.webp" alt="" width="640" height="427">
            <span>${icon(category.icon)}${category.label}</span>
        </a>`).join('');
    const links = entries.map(([, category]) => `<a href="#${category.slug}">${icon(category.icon)}${category.label}</a>`).join('');
    $('#category-menu').innerHTML = `<a href="#categories">${icon('layout-grid')}كل الأقسام</a>${links}`;
    $('#mobile-categories').innerHTML = links;
    $('#category-select').innerHTML = '<option value="">جميع الأقسام</option>' + Object.entries(sections)
        .map(([type, category]) => `<option value="${type}">${category.label}</option>`).join('');
}

function toggleCategories(open) {
    $('#category-menu').hidden = !open;
    $('#categories-btn').setAttribute('aria-expanded', open);
}

function browse(criteria, historyAction = 'replaceState') {
    filters = criteria;
    visibleCount = pageSize;
    const hash = '#' + (sections[criteria.category]?.slug || 'products');
    if (historyAction && location.hash !== hash) history[historyAction](null, '', hash);
    closeDialogs();
    closeSearch();
    renderCatalog();
    $('#products').focus({ preventScroll: true });
    $('#products').scrollIntoView();
}

function openProductHash() {
    if (!location.hash.startsWith('#product-')) return;
    let id;
    try { id = decodeURIComponent(location.hash.slice('#product-'.length)); }
    catch { return; }
    const product = byId.get(id);
    if (!product) return;
    productDialog.dataset.id = product.id;
    renderProduct(product);
    if (!productDialog.open) showDialog(productDialog);
}

function followHash() {
    if (categoryForHash.has(location.hash)) browse({ category: categoryForHash.get(location.hash) }, null);
    else if (location.hash.startsWith('#product-')) openProductHash();
}

function highlightSection() {
    const past = id => $(id).getBoundingClientRect().top <= $('#navbar').offsetHeight + 70;
    const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 4;
    const active = bottom || past('#contact') ? '#contact' : past('#builder') ? '#builder'
        : past('#products') ? '#products' : past('#categories') ? '#categories' : '#home';
    $$('.main-nav > a, #categories-btn, .bottom-nav a').forEach(link => {
        const target = link.id === 'categories-btn' ? '#categories' : link.hash;
        if (target === active) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
    });
    $('#backToTopBtn').hidden = window.scrollY < window.innerHeight;
}

function initNavigation() {
    renderCategories();
    $('#categories-btn').onclick = () => toggleCategories($('#category-menu').hidden);
    $('#hamburger-btn').onclick = () => showDialog($('#mobileMenu'));
    document.addEventListener('click', event => {
        const link = event.target.closest('a[href^="#"]');
        if (!event.target.closest('.nav-categories') || link) toggleCategories(false);
        if (!event.target.closest('.site-search, #search-btn')) closeSearch();
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
        closeDialogs();
        if (categoryForHash.has(link.hash)) {
            event.preventDefault();
            browse({ category: categoryForHash.get(link.hash) }, 'pushState');
        }
    });
    document.addEventListener('focusin', event => {
        if (!event.target.closest('.nav-categories')) toggleCategories(false);
        if (!event.target.closest('.site-search, #search-btn')) closeSearch();
    });
    window.addEventListener('hashchange', followHash);
    window.addEventListener('scroll', highlightSection, { passive: true });
    applyTheme();
    $('#theme-toggle').onclick = () => {
        const root = document.documentElement;
        root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        save('dar3a_theme', root.dataset.theme);
        applyTheme();
    };

    // Keep the store owner's shortcuts to the separate sign-in page.
    const openAdmin = () => location.assign('admin.html');
    const logo = $('#secret-admin-trigger');
    let pressTimer;
    logo.addEventListener('pointerdown', event => {
        if (event.button === 0) pressTimer = setTimeout(openAdmin, 3000);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'dragstart']) {
        logo.addEventListener(type, () => clearTimeout(pressTimer));
    }
    if (new URLSearchParams(location.search).has('admin')) openAdmin();
    document.addEventListener('keydown', event => {
        if (event.ctrlKey && event.shiftKey && event.code === 'KeyA') {
            event.preventDefault();
            openAdmin();
        }
        if ($('dialog[open]')) return;
        if ((event.ctrlKey || event.metaKey) && event.code === 'KeyK') {
            event.preventDefault();
            focusSearch();
        }
        if (event.key === 'Escape') {
            if (!$('#search-panel').hidden) {
                event.preventDefault();
                closeSearch();
                $('#search-input').blur();
                if ($('#search-btn').offsetWidth) $('#search-btn').focus();
            }
            if (!$('#category-menu').hidden) {
                toggleCategories(false);
                $('#categories-btn').focus();
            }
        }
    });
}

function initSlider() {
    const slides = $$('.slide');
    const dots = $$('.hero-dots button');
    let current = 0;
    function display(index) {
        current = (index + slides.length) % slides.length;
        slides.forEach((slide, i) => {
            slide.hidden = i !== current;
            dots[i].setAttribute('aria-current', String(i === current));
        });
    }
    dots.forEach((button, index) => { button.onclick = () => display(index); });
    $('#next-slide').onclick = () => display(current + 1);
    $('#prev-slide').onclick = () => display(current - 1);
    $('.hero').addEventListener('keydown', event => {
        if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
            display(current + (event.key === 'ArrowLeft' ? 1 : -1));
            dots[current].focus({ preventScroll: true });
        }
    });
    let start;
    $('.hero').addEventListener('touchstart', event => { start = event.touches[0]; }, { passive: true });
    $('.hero').addEventListener('touchend', event => {
        const end = event.changedTouches[0];
        const dx = end.clientX - start.clientX;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(end.clientY - start.clientY)) display(current + Math.sign(dx));
    });
}

// Live search. Keyboard selection opens a product; a plain Enter shows all matches.
const search = $('#search-input');
let highlighted = -1;

function focusSearch() {
    $('#search-form').classList.add('expanded');
    search.focus();
    search.select();
    renderSearch();
}

function closeSearch() {
    $('#search-form').classList.remove('expanded');
    $('#search-panel').hidden = true;
    search.setAttribute('aria-expanded', 'false');
    search.removeAttribute('aria-activedescendant');
}

function renderSearch() {
    const query = search.value.trim();
    const matches = selectProducts(products, { query });
    const ready = loadState === 'ready';
    highlighted = -1;
    search.removeAttribute('aria-activedescendant');
    search.setAttribute('aria-expanded', 'true');
    $('#search-panel').hidden = false;
    $('#search-count').textContent = !ready ? (loadError || 'جارٍ تحميل المنتجات…') : !matches.length
        ? (query ? 'لا توجد نتائج. جرّب اسمًا آخر.' : 'لا توجد منتجات حاليًا.') : query ? `نتائج البحث: ${matches.length}` : 'أحدث المنتجات';
    $('#search-results').innerHTML = matches.slice(0, 5).map((p, i) => `
        <li role="option" aria-selected="false" id="suggestion-${i}" data-product="${escapeHtml(p.id)}">
            ${thumbnail(p)}<div class="line-info"><bdi>${escapeHtml(p.name)}</bdi><small>${categories[p.type]?.label || ''}</small></div>
            ${money(p.price)}
        </li>`).join('');
    $('#show-results').hidden = !matches.length;
}

function initSearch() {
    $('#search-btn').onclick = focusSearch;
    $('#search-close-btn').onclick = () => {
        search.value = '';
        closeSearch();
        if ($('#search-btn').offsetWidth) $('#search-btn').focus();
    };
    search.oninput = search.onfocus = renderSearch;
    search.onclick = () => { if ($('#search-panel').hidden) renderSearch(); };
    search.addEventListener('keydown', event => {
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        if ($('#search-panel').hidden) renderSearch();
        const items = $$('#search-results li');
        if (!items.length) return;
        highlighted = event.key === 'ArrowDown' ? (highlighted + 1) % items.length : (highlighted <= 0 ? items.length - 1 : highlighted - 1);
        items.forEach((item, i) => item.setAttribute('aria-selected', String(highlighted === i)));
        search.setAttribute('aria-activedescendant', items[highlighted].id);
        items[highlighted].scrollIntoView({ block: 'nearest' });
    });
    $('#search-form').onsubmit = event => {
        event.preventDefault();
        const option = $('#search-results [aria-selected="true"]');
        if (option && event.submitter !== $('#show-results')) return option.click();
        const query = search.value.trim();
        if (!query && $('#search-panel').hidden) return focusSearch();
        search.value = '';
        browse({ query }, 'pushState');
    };
}

// Catalog
function productImage(product) {
    const part = parts[partType(product)];
    const category = categories[product.type];
    const image = safeUrl(product.image);
    const fallback = icon(part?.icon || category?.icon || 'monitor-pc');
    return fallback + (image ? `<img loading="lazy" src="${escapeHtml(image)}" alt="">` : '');
}

function thumbnail(product) {
    return `<span class="thumb media">${productImage(product)}</span>`;
}

function isSaved(id) { return wishlist.some(item => item.id === id); }
function inCart(id) { return cart.some(item => item.id === id); }

function favoriteButton(product) {
    return `<button class="icon-btn favorite" aria-label="المفضلة: ${escapeHtml(product.name)}" aria-pressed="${isSaved(product.id)}" data-favorite="${escapeHtml(product.id)}">${icon('heart')}</button>`;
}

function addButton(product, full = false) {
    const available = inStock(product);
    const added = available && inCart(product.id);
    const label = !available ? 'غير متوفر' : added ? 'عرض السلة' : 'إضافة للسلة';
    return `<button data-add="${escapeHtml(product.id)}" aria-label="${label}: ${escapeHtml(product.name)}" title="${label}"
        class="${full ? 'btn btn-primary' : 'icon-btn add-to-cart-btn'}${added ? ' in-cart' : ''}" ${available ? '' : 'disabled'}>
        ${icon(added ? 'check' : 'shopping-cart-plus')}${full ? label : ''}</button>`;
}

function stockLabel(product) {
    if (!inStock(product)) return '<span class="stock out">نفد المخزون</span>';
    if (product.stock <= 5) return `<span class="stock low">بقي ${Number(product.stock)} فقط</span>`;
    return '<span class="stock">متوفر</span>';
}

function productCard(product) {
    const id = escapeHtml(product.id);
    const onSale = product.oldPrice > product.price;
    return `<article class="product-card">
        <div class="product-cover media">${productImage(product)}</div>
        ${favoriteButton(product)}
        <div class="product-body">
            <div class="product-meta"><span>${categories[product.type]?.label || ''}</span>${stockLabel(product)}</div>
            <h3><button data-product="${id}" aria-haspopup="dialog"><bdi>${escapeHtml(product.name)}</bdi></button></h3>
            <div class="product-bottom">
                <div>${money(product.price)}${onSale ? `<del>${money(product.oldPrice)}</del>` : ''}</div>
                ${addButton(product)}
            </div>
        </div>
    </article>`;
}

function emptyState(symbol, title, message, action = '') {
    return `<div class="empty-state">${icon(symbol)}<h3>${title}</h3><p>${escapeHtml(message)}</p>${action}</div>`;
}

function renderFilters() {
    const { query, category, min, max, available } = filters;
    const options = {
        query: query && `البحث: ${query}`, category: sections[category]?.label,
        min: min && `من ${price(min)}`, max: max && `حتى ${price(max)}`, available: available && 'المتوفر فقط'
    };
    const active = Object.entries(options).filter(([, value]) => value);
    $('#active-filters').hidden = !active.length;
    $('#active-filters').innerHTML = active.map(([key, label]) => `
        <button data-remove-filter="${key}" aria-label="إزالة ${escapeHtml(label)}">${escapeHtml(label)} ${icon('x')}</button>`).join('');
    $$('[data-category]').forEach(link => link.setAttribute('aria-current', String(link.dataset.category === category)));
    $('#catalog-title').textContent = query ? 'نتائج البحث' : active.length || $('#sort-products').value !== 'latest' ? 'المنتجات' : 'أحدث المنتجات';
}

function renderCatalog() {
    const grid = $('#product-grid');
    $('#load-more').hidden = true;
    grid.setAttribute('aria-busy', loadState === 'loading');
    renderFilters();
    if (loadState === 'loading') {
        grid.innerHTML = '<div class="skeleton" aria-hidden="true"></div>'.repeat(4);
        return;
    }
    if (loadState === 'error') {
        grid.innerHTML = emptyState('wifi-off', 'تعذر تحميل المنتجات', loadError,
            `<button class="btn btn-outline" id="retry">${icon('refresh-cw')} إعادة المحاولة</button>`);
        $('#retry').onclick = loadStore;
        return;
    }
    const results = selectProducts(products, { ...filters, sort: $('#sort-products').value });
    const items = results.slice(0, visibleCount);
    $('#catalog-count').textContent = `عرض ${items.length} من ${results.length}`;
    if (!products.length) {
        grid.innerHTML = emptyState('package-open', 'لا توجد منتجات حاليًا', 'تابعنا لمعرفة موعد توفر المنتجات الجديدة.');
    } else if (!results.length) {
        grid.innerHTML = emptyState('search-x', 'لا توجد منتجات مطابقة', 'جرّب قسمًا آخر أو غيّر خيارات البحث والتصفية.',
            '<a class="btn btn-outline" href="#products">عرض كل المنتجات</a>');
    } else {
        grid.innerHTML = items.map(productCard).join('');
        $('#load-more').hidden = results.length <= visibleCount;
    }
}

function initCatalog() {
    $('#load-more').onclick = () => {
        const next = visibleCount;
        visibleCount += pageSize;
        renderCatalog();
        $$('#product-grid [data-product]')[next]?.focus();
    };
    $('#sort-products').onchange = () => { visibleCount = pageSize; renderCatalog(); };
    const form = $('#filters-form');
    $('#filters-btn').onclick = () => {
        form.reset();
        for (const key of ['category', 'min', 'max']) form.elements[key].value = filters[key] || '';
        form.elements.available.checked = !!filters.available;
        showDialog($('#filters-dialog'));
    };
    form.onreset = () => { $('#filters-error').textContent = ''; };
    form.onsubmit = event => {
        event.preventDefault();
        const options = Object.fromEntries(new FormData(form));
        if (options.min && options.max && Number(options.min) > Number(options.max)) {
            $('#filters-error').textContent = 'الحد الأدنى للسعر يجب ألا يتجاوز الحد الأعلى.';
            form.elements.min.focus();
            return;
        }
        browse({ query: filters.query, ...options });
    };
    $('#active-filters').onclick = event => {
        const button = event.target.closest('button');
        if (button) browse({ ...filters, [button.dataset.removeFilter]: '' });
    };
}

function renderProduct(product) {
    $('#modal-product-image').innerHTML = `<div class="media">${productImage(product)}</div>${favoriteButton(product)}`;
    const specs = Object.entries(product.specs || {}).map(([key, value]) =>
        `<div><dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
    const inquiry = whatsapp(`مرحبًا، أود الاستفسار عن ${product.name} بسعر ${price(product.price)}`);
    $('#modal-product-details').innerHTML = `
        <div class="product-meta"><span>${categories[product.type]?.label || ''} ${product.brand ? `· ${escapeHtml(product.brand)}` : ''}</span>${stockLabel(product)}</div>
        <h2 id="product-title"><bdi>${escapeHtml(product.name)}</bdi></h2>
        ${money(product.price)}
        ${product.description ? `<p class="muted">${escapeHtml(product.description)}</p>` : ''}
        ${specs ? `<dl>${specs}</dl>` : ''}
        <div class="form-actions">
            ${addButton(product, true)}
            <a class="btn btn-outline" href="${escapeHtml(inquiry)}" target="_blank" rel="noopener">${icon('whatsapp')} استفسار</a>
        </div>`;
}

// Cart and favorites use the same current product data as search and the catalog.
const cartDialog = $('#cart-overlay');
const wishlistDialog = $('#wishlist-overlay');
const productDialog = $('#product-modal-overlay');
const checkout = $('#checkout-overlay');
const browseLink = '<a class="btn btn-primary" href="#products">تصفّح المنتجات</a>';

function updateCounts() {
    const quantity = cart.reduce((sum, item) => sum + item.quantity, 0);
    for (const [list, count] of [['cart', quantity], ['wishlist', wishlist.length]]) {
        $$(`#${list}-badge, #bn-${list}-badge`).forEach(badge => {
            badge.textContent = count;
            badge.hidden = count === 0 && badge.id !== 'cart-badge';
        });
    }
}

function renderWishlist() {
    $('#wishlist-items').innerHTML = wishlist.map(item => {
        const current = byId.get(item.id);
        const product = current || item;
        return `<div class="line-item">
            ${thumbnail(product)}<div class="line-info">
                <button data-product="${escapeHtml(item.id)}" ${current ? '' : 'disabled'}><bdi>${escapeHtml(product.name)}</bdi></button>
                ${current ? money(product.price) : '<span class="muted">غير متوفر</span>'}
            </div>
            ${current ? addButton(product) : ''}${favoriteButton(product)}
        </div>`;
    }).join('') || emptyState('heart', 'المفضلة فارغة', 'اضغط على القلب بجوار أي منتج للعودة إليه لاحقًا.', browseLink);
}

function toggleWishlist(id) {
    const saved = isSaved(id);
    if (saved) wishlist = wishlist.filter(item => item.id !== id);
    else if (byId.has(id)) wishlist.push(byId.get(id));
    save('dar3a_wishlist', JSON.stringify(wishlist));
    updateCounts();
    $$('[data-favorite]').forEach(button => {
        if (button.dataset.favorite === id) button.setAttribute('aria-pressed', String(!saved));
    });
    if (wishlistDialog.open) {
        const restore = wishlistDialog.contains(document.activeElement) && !productDialog.open;
        renderWishlist();
        if (restore) $('#wishlist-items [data-favorite], #wishlist-items a')?.focus({ preventScroll: true });
    }
    notify(saved ? 'تمت الإزالة من المفضلة' : 'تمت الإضافة للمفضلة');
}

function renderCart() {
    const list = $('#cart-items');
    $('#cart-footer').hidden = !cart.length;
    if (!cart.length) {
        list.innerHTML = emptyState('shopping-cart', 'سلة التسوق فارغة', 'اختر منتجًا وأضفه إلى السلة للبدء.', browseLink);
        return;
    }
    list.innerHTML = cart.map((item, index) => `
        <div class="line-item" data-line="${index}">
            ${thumbnail(item)}
            <div class="line-info">
                <h3><bdi>${escapeHtml(item.name)}</bdi></h3>
                ${item.type === 'custom_build' ? `<small>${escapeHtml(Object.values(item.specs || {}).join(' · '))}</small>` : ''}
                ${money(item.price * item.quantity)}
                <div class="quantity" dir="ltr">
                    <button data-change="minus" aria-label="إنقاص الكمية" ${item.quantity <= 1 ? 'disabled' : ''}>${icon('minus')}</button>
                    <span>${item.quantity}</span>
                    <button data-change="plus" aria-label="زيادة الكمية">${icon('plus')}</button>
                </div>
            </div>
            <button class="icon-btn" data-change="remove" aria-label="حذف ${escapeHtml(item.name)} من السلة">${icon('trash-2')}</button>
        </div>`).join('');
    const error = loadState === 'ready' ? cartIssue(cart, byId) : 'انتظر تحميل المنتجات قبل إتمام الطلب.';
    $('#cart-error').textContent = error;
    $('#cart-total-amount').textContent = price(cartTotal(cart));
    $('#cart-checkout-btn').disabled = !!error;
}

function saveCart() {
    save('dar3a_cart', JSON.stringify(cart));
    updateCounts();
    if (cartDialog.open) renderCart();
    $$('.add-to-cart-btn').forEach(button => {
        const product = byId.get(button.dataset.add);
        if (!product || button.classList.contains('in-cart') === inCart(product.id)) return;
        const restore = button === document.activeElement;
        button.insertAdjacentHTML('afterend', addButton(product));
        if (restore) button.nextElementSibling.focus({ preventScroll: true });
        button.remove();
    });
}

function openCart() {
    closeDialogs();
    renderCart();
    showDialog(cartDialog);
}

function addToCart(product) {
    if (inCart(product.id)) return openCart();
    const next = [...cart, { ...product, quantity: 1 }];
    const issue = cartIssue(next, byId);
    if (issue) {
        notify(issue, true);
        return false;
    }
    cart = next;
    productDialog.close();
    saveCart();
    notify('تمت الإضافة إلى سلة التسوق');
    return true;
}

function changeQuantity(button) {
    const index = Number(button.closest('[data-line]').dataset.line);
    const action = button.dataset.change;
    if (action === 'remove') cart.splice(index, 1);
    else {
        const delta = action === 'plus' ? 1 : -1;
        if (cart[index].quantity + delta < 1) return;
        const next = cart.map((item, i) => i === index ? { ...item, quantity: item.quantity + delta } : item);
        const issue = cartIssue(next, byId);
        if (delta > 0 && issue) return notify(issue, true);
        cart = next;
    }
    saveCart();
    const target = $(`[data-line="${Math.min(index, cart.length - 1)}"] [data-change="${action}"]:enabled`);
    (target || $('#cart-items a, #cart-items [data-change="plus"]')).focus({ preventScroll: true });
}

function initProductActions() {
    // A broken image leaves the local category symbol in place, without a retry loop.
    document.addEventListener('error', event => {
        if (event.target.matches?.('.media img')) event.target.remove();
    }, true);
    document.addEventListener('click', event => {
        const action = event.target.closest('[data-product], [data-add], [data-favorite], [data-open], [data-change], [data-close]');
        if (!action) return;
        const { product, add, favorite, open, change, close } = action.dataset;
        if (close !== undefined) action.closest('dialog').close();
        if (open === 'cart') openCart();
        if (open === 'wishlist') {
            renderWishlist();
            showDialog(wishlistDialog);
        }
        if (favorite) toggleWishlist(favorite);
        if (change) changeQuantity(action);
        if (add && byId.has(add)) addToCart(byId.get(add));
        if (product && byId.has(product)) {
            productDialog.dataset.id = product;
            renderProduct(byId.get(product));
            showDialog(productDialog);
        }
    });
    $$('dialog').forEach(dialog => {
        dialog.addEventListener('click', event => {
            if (event.target !== dialog || dialog.matches('[aria-busy="true"]')) return;
            const rect = dialog.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
        });
    });
}

// PC configurator: only offer part types that the shop actually stocks.
function renderBuilder() {
    const choices = products.filter(p => p.type === 'component' && Object.hasOwn(parts, partType(p)));
    const fields = Object.entries(parts).map(([key, part]) => {
        const options = choices.filter(p => partType(p) === key);
        if (!options.some(p => p.id === build[key] && inStock(p))) delete build[key];
        if (!options.length) return '';
        return `<label class="pc-select">${icon(part.icon)}<span>${part.label}</span>
            <span class="pc-choice" aria-hidden="true"></span>${icon('chevron-down')}
            <select data-part="${key}" aria-label="${part.label}">
                <option value="">اختر ${part.label}</option>
                ${options.map(p => `<option value="${escapeHtml(p.id)}" ${p.id === build[key] ? 'selected' : ''} ${!inStock(p) ? 'disabled' : ''}>
                    \u2068${escapeHtml(p.name)}\u2069 — ${inStock(p) ? escapeHtml(price(p.price)) : 'غير متوفر'}</option>`).join('')}
            </select>
        </label>`;
    }).join('');
    $('#pc-builder-components').innerHTML = fields || emptyState('cpu', 'لا توجد قطع متاحة للتجميع الآن', 'استفسر عن القطع التي تحتاجها عبر واتساب.',
        `<a class="btn btn-outline" target="_blank" rel="noopener" href="${whatsapp()}">${icon('whatsapp')} تواصل معنا</a>`);
    $('.builder-grid').hidden = loadState === 'loading';
    $('#pc-summary').hidden = $('#reset-builder').hidden = !choices.length;
    updateBuild();
}

function selectedParts() {
    return Object.values(build).map(id => byId.get(id)).filter(Boolean);
}

function buildPrice(selected) {
    return selected.reduce((sum, part) => sum + Number(part.price), 0);
}

function updateBuild() {
    const selected = selectedParts();
    $('#pc-summary-list').innerHTML = selected.map(part => `
        <li><span>${parts[partType(part)].label}: <bdi>${escapeHtml(part.name)}</bdi></span> ${money(part.price)}</li>`).join('');
    $('#pc-total-price').textContent = price(buildPrice(selected));
    $('#reset-builder').disabled = !selected.length;
    $('#add-pc-to-cart').disabled = selected.length < 3;
    $('#builder-hint').hidden = selected.length >= 3;
    $$('#pc-builder-components select').forEach(field => {
        const part = byId.get(field.value);
        const label = field.closest('label');
        label.classList.toggle('selected', !!part);
        label.querySelector('.pc-choice').innerHTML = part
            ? `<bdi>${escapeHtml(part.name)}</bdi>${money(part.price)}` : field.options[0].text;
    });
}

function initBuilder() {
    $('#pc-builder-components').onchange = event => {
        const key = event.target.dataset.part;
        if (event.target.value) build[key] = event.target.value;
        else delete build[key];
        updateBuild();
    };
    $('#reset-builder').onclick = () => { build = {}; renderBuilder(); };
    $('#add-pc-to-cart').onclick = () => {
        const selected = selectedParts();
        if (selected.length < 3) return;
        const added = addToCart({
            id: `build_${Date.now()}`, type: 'custom_build', name: 'تجميعة كمبيوتر مخصصة',
            components: selected.map(part => ({ id: part.id })), price: buildPrice(selected),
            specs: Object.fromEntries(selected.map(part => [partType(part), part.name])),
            image: 'images/store/workstation.webp'
        });
        if (added) {
            build = {};
            renderBuilder();
            openCart();
        }
    };
}

// Checkout. A WhatsApp confirmation always uses the order accepted by the API.
const paymentLabels = { cash: 'كاش', bankak: 'بنكك', fawry: 'فوري' };
function renderCheckout() {
    const issue = cart.length ? cartIssue(cart, byId) : 'السلة فارغة.';
    $('#checkout-error').textContent = issue;
    $('#checkout-confirm-btn').disabled = !!issue;
    $('#checkout-summary').innerHTML = `
        <summary>${icon('chevron-down')} إجمالي الطلب ${money(cartTotal(cart))}</summary>
        ${cart.map(item => `<div><span><bdi>${escapeHtml(item.name)}</bdi> × ${item.quantity}</span>${money(item.price * item.quantity)}</div>`).join('')}`;
}

function orderDetails() {
    const name = $('#co-name').value.trim();
    const phone = latinDigits($('#co-phone').value.trim());
    const validPhone = /^[+0-9][0-9\s-]{6,24}$/.test(phone) && phone.replace(/\D/g, '').length >= 9;
    for (const [field, valid] of [['name', !!name], ['phone', validPhone]]) {
        $(`#co-${field}`).setAttribute('aria-invalid', String(!valid));
        $(`#${field}-error`).hidden = valid;
    }
    if (!name || !validPhone) {
        $('#checkout-form [aria-invalid="true"]').focus();
        return null;
    }
    return {
        customer_name: name, customer_phone: phone, customer_address: $('#co-address').value.trim(),
        notes: $('#co-notes').value.trim(), payment_method: $('#checkout-form').elements.payment.value,
        items: cart.map(({ id, quantity, type, components }) => ({ id, quantity, type, components }))
    };
}

function showSuccess(order, details, popup) {
    const payment = paymentLabels[details.payment_method];
    const message = [
        `*طلب جديد من ${settings.name}*`, `رقم الطلب: ${order.id}`, '',
        `الاسم: ${details.customer_name}`, `الهاتف: ${details.customer_phone}`,
        ...(details.customer_address ? [`العنوان: ${details.customer_address}`] : []),
        `الدفع: ${payment}`, '━━━━━━━━━━━━',
        ...order.items.map(item => `${item.name} (×${item.quantity}) — ${price(item.price * item.quantity)}`),
        '━━━━━━━━━━━━', `*الإجمالي المعتمد: ${price(order.total)}*`,
        ...(details.notes ? [`ملاحظات: ${details.notes}`] : [])
    ].join('\n');
    const url = whatsapp(message);
    $('#success-whatsapp-btn').href = url;
    $('#success-summary').innerHTML = `
        <div><span>رقم الطلب</span><bdi dir="ltr">${escapeHtml(order.id)}</bdi></div>
        <div><span>الاسم</span><bdi>${escapeHtml(details.customer_name)}</bdi></div>
        <div><span>طريقة الدفع</span><span>${payment}</span></div>
        <div class="total-row"><strong>الإجمالي</strong>${money(order.total)}</div>`;
    closeDialogs();
    cart = [];
    saveCart();
    $('#checkout-form').reset();
    showDialog($('#success-overlay'));
    // A blocked or closed popup leaves a usable link in the receipt.
    if (popup && !popup.closed) popup.location.replace(url);
}

async function confirmOrder(event) {
    event.preventDefault();
    const button = $('#checkout-confirm-btn');
    if (button.disabled) return;
    const details = orderDetails();
    if (!details) return;
    // Reserve the window during the user gesture, not after the network request.
    let popup;
    try {
        popup = window.open('about:blank', '_blank');
        if (popup) popup.opener = null;
    } catch { /* Some embedded browsers forbid popups. */ }
    const label = button.innerHTML;
    $('#checkout-error').textContent = '';
    checkout.setAttribute('aria-busy', 'true');
    $$('#checkout-overlay :is(button, input, textarea)').forEach(el => { el.disabled = true; });
    button.innerHTML = `${icon('loader-circle')} جارٍ تسجيل الطلب…`;
    try {
        const { order } = await api('orders', details);
        showSuccess(order, details, popup);
    } catch (error) {
        popup?.close();
        $('#checkout-error').textContent = error.message;
    } finally {
        checkout.removeAttribute('aria-busy');
        $$('#checkout-overlay :is(button, input, textarea)').forEach(el => { el.disabled = false; });
        button.innerHTML = label;
        syncProducts();
    }
}

function initCheckout() {
    $('#cart-checkout-btn').onclick = () => {
        $('#checkout-summary').open = window.matchMedia('(min-width: 541px)').matches;
        renderCheckout();
        showDialog(checkout);
    };
    checkout.addEventListener('cancel', event => { if (checkout.hasAttribute('aria-busy')) event.preventDefault(); });
    $('#checkout-form').onsubmit = confirmOrder;
    for (const key of ['name', 'phone']) {
        $(`#co-${key}`).oninput = event => {
            event.target.removeAttribute('aria-invalid');
            $(`#${key}-error`).hidden = true;
        };
    }
}

const POLICIES = {
    privacy: {
        title: 'سياسة الخصوصية',
        body: `نحترم خصوصيتك ونلتزم بحماية بياناتك:<br><br>
        • لا نقوم ببيع أو مشاركة بياناتك الشخصية مع أي طرف ثالث.<br>
        • البيانات التي نجمعها (الاسم، الهاتف، العنوان) تُستخدم فقط لإتمام طلبك وخدمتك.<br>
        • بيانات الدفع تتم عبر قنوات آمنة ولا نحتفظ ببيانات البطاقات.<br>
        • يمكنك طلب حذف بياناتك في أي وقت عبر التواصل معنا.<br><br>
        للاستفسارات: راسلنا على واتساب وسنرد عليك في أقرب وقت.`
    },
    terms: {
        title: 'الشروط والأحكام',
        body: `باستخدامك لمتجر Dar3a Store فأنت توافق على الآتي:<br><br>
        • الأسعار المعروضة قابلة للتغيير مع إخطار مسبق عند التأكيد.<br>
        • يتم تأكيد الطلب عبر واتساب قبل التنفيذ النهائي.<br>
        • المنتجات الرقمية (أفلام، برامج، ألعاب رقمية) لا تُرد قيمتها بعد الإرسال.<br>
        • نحتفظ بحق رفض أي طلب مشبوه أو مخالف للسياسات.<br>
        • جميع المحتويات والعلامات التجارية مملوكة لأصحابها.`
    },
    returns: {
        title: 'سياسة الاستبدال والاسترجاع',
        body: `رضاك أولويتنا — وهذه سياسة الاستبدال:<br><br>
        • المنتجات المادية: استبدال خلال 3 أيام من الاستلام بشرط الحالة الأصلية.<br>
        • المنتجات الرقمية: استبدال في حال وجود عيب فني من جانبنا (مع إثبات).<br>
        • أجهزة الكمبيوتر والتجميعات: ضمان حسب المتفق عليه في فاتورة الطلب.<br>
        • رسوم الشحن غير قابلة للاسترجاع بعد خروج الشحنة.<br><br>
        تواصل معنا عبر واتساب لبدء أي عملية استبدال.`
    }
};

function initFooter() {
    $$('[data-policy]').forEach(button => {
        button.onclick = () => {
            const policy = POLICIES[button.dataset.policy];
            $('#policy-title').textContent = policy.title;
            $('#policy-body').innerHTML = policy.body;
            showDialog($('#policy-overlay'));
        };
    });
    $('#newsletter-form').onsubmit = async event => {
        event.preventDefault();
        const button = $('#newsletter-subscribe-btn');
        const message = $('#newsletter-message');
        button.disabled = true;
        message.textContent = '';
        try {
            await api('newsletter', { email: $('#newsletter-email').value.trim() });
            message.className = 'success-text';
            message.textContent = 'تم الاشتراك بنجاح!';
            $('#newsletter-form').reset();
        } catch (error) {
            message.className = 'error-text';
            message.textContent = error.message;
        } finally { button.disabled = false; }
    };
}

function applyProducts(data) {
    products = data;
    byId = new Map(products.map(product => [product.id, product]));
    cart = refreshCart(cart, byId);
    renderCatalog();
    renderBuilder();
    if (!$('#search-panel').hidden) renderSearch();
    if (wishlistDialog.open) renderWishlist();
    if (cartDialog.open) renderCart();
    if (checkout.open) renderCheckout();
    if (productDialog.open) {
        const product = byId.get(productDialog.dataset.id);
        if (product) renderProduct(product);
        else productDialog.close();
    }
    highlightSection();
}

async function loadStore() {
    loadState = 'loading';
    loadError = '';
    renderCatalog();
    let data;
    try {
        const [catalog, config] = await Promise.all([api('products'), api('settings')]);
        if (!Array.isArray(catalog)) throw new Error('بيانات المتجر غير متاحة حاليًا.');
        applySettings(config);
        loadState = 'ready';
        data = catalog;
    } catch (error) {
        loadState = 'error';
        loadError = error.message;
        data = [];
    }
    applyProducts(data);
    openProductHash();
    if (location.hash === '#builder' || location.hash === '#contact') $(location.hash).scrollIntoView();
}

let syncing = false;
async function syncProducts() {
    if (syncing || loadState !== 'ready' || checkout.hasAttribute('aria-busy')) return;
    syncing = true;
    try {
        const latest = await api('products');
        if (Array.isArray(latest) && !checkout.hasAttribute('aria-busy') && JSON.stringify(products) !== JSON.stringify(latest)) {
            applyProducts(latest);
        }
    } catch { /* Preserve the current catalog during a temporary connection loss. */ }
    finally { syncing = false; }
}

initNavigation();
initSlider();
initSearch();
initCatalog();
initProductActions();
initBuilder();
initCheckout();
initFooter();
updateCounts();
followHash();
loadStore();
setInterval(() => { if (!document.hidden) syncProducts(); }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) syncProducts(); });
window.addEventListener('storage', event => {
    if (event.key === 'dar3a_admin_session') syncProducts();
    if (event.key === 'dar3a_wishlist' || event.key === 'dar3a_cart') {
        wishlist = readList('dar3a_wishlist');
        cart = readList('dar3a_cart');
        updateCounts();
        if (!checkout.hasAttribute('aria-busy')) applyProducts(products);
    }
});

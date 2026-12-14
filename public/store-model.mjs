// The category links also act as deep links into the filtered catalog.
export const categories = {
    pcgames:     { label: 'ألعاب الكمبيوتر', slug: 'pcgames', icon: 'monitor', cover: 'racing', terms: 'لعبة ألعاب PC games' },
    playstation: { label: 'بلايستيشن', slug: 'playstation', icon: 'gamepad-2', cover: 'console', terms: 'لعبة ألعاب بلاي ستيشن PS PlayStation' },
    movies:      { label: 'الأفلام', slug: 'movies', icon: 'clapperboard', cover: 'cinema', terms: 'فيلم سينما movie' },
    series:      { label: 'المسلسلات', slug: 'series', icon: 'tv-minimal-play', cover: 'series', terms: 'مسلسل series' },
    programs:    { label: 'البرامج', slug: 'software', icon: 'boxes', cover: 'apps', terms: 'برنامج برامج هندسية software' },
    component:   { label: 'قطع الكمبيوتر', slug: 'components', icon: 'cpu', cover: 'tower', terms: 'قطعة تجميع PC' }
};

export const parts = {
    cpu:         { label: 'المعالج', icon: 'cpu' },
    motherboard: { label: 'اللوحة الأم', icon: 'circuit-board' },
    gpu:         { label: 'كرت الشاشة', icon: 'gpu' },
    ram:         { label: 'الذاكرة', icon: 'memory-stick' },
    storage:     { label: 'التخزين', icon: 'hard-drive' },
    psu:         { label: 'مزود الطاقة', icon: 'zap' },
    case:        { label: 'الصندوق', icon: 'pc-case' }
};

export const partType = p => p.component_type || p.componentType;
export const inStock = p => Number(p.stock) > 0;
export const cartTotal = items => items.reduce((sum, item) => sum + item.price * item.quantity, 0);

export function latinDigits(text) {
    return text.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
}

function normalize(text) {
    return latinDigits(text).normalize('NFKD').toLowerCase()
        .replace(/[\p{M}ـ]/gu, '').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
}

function searchText(product) {
    const category = categories[product.type];
    const part = partType(product);
    return normalize([
        product.name, product.brand, product.description, category?.label, category?.terms,
        part, parts[part]?.label, ...Object.values(product.specs || {})
    ].join(' '));
}

const sorts = {
    latest: (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
    'price-asc': (a, b) => a.price - b.price,
    'price-desc': (a, b) => b.price - a.price,
    name: (a, b) => a.name.localeCompare(b.name, 'ar', { numeric: true })
};

export function selectProducts(products, { query = '', category, min, max, available, sort = 'latest' }) {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return products.filter(product => {
        if (category === 'games') {
            if (!['pcgames', 'playstation'].includes(product.type)) return false;
        } else if (category && product.type !== category) return false;
        if (available && !inStock(product)) return false;
        if (min && Number(product.price) < Number(min)) return false;
        if (max && Number(product.price) > Number(max)) return false;
        if (!words.length) return true;
        const text = searchText(product);
        return words.every(word => text.includes(word));
    }).sort(sorts[sort]);
}

// A saved cart is only a snapshot. Refresh prices (including the selected parts)
// without losing a line the user may need to remove after a stock change.
export function refreshCart(cart, byId) {
    return cart.map(item => {
        if (item.type !== 'custom_build') {
            const current = byId.get(item.id);
            return current ? { ...current, quantity: item.quantity } : item;
        }
        const components = item.components.map(part => byId.get(part.id));
        if (!components.every(Boolean)) return item;
        return {
            ...item,
            price: components.reduce((sum, part) => sum + Number(part.price), 0),
            specs: Object.fromEntries(components.map(part => [partType(part), part.name]))
        };
    });
}

// Mirror the server's quantity limits for immediate feedback. The server still
// checks stock, merges parts across builds and calculates the actual order.
export function cartIssue(cart, byId) {
    const quantities = new Map();
    for (const item of cart) {
        const lines = item.type === 'custom_build' ? item.components : [item];
        for (const { id } of lines) {
            const product = byId.get(id);
            if (!product || !inStock(product)) return `«${product?.name || item.name}» غير متوفر حاليًا.`;
            const total = (quantities.get(id) || 0) + item.quantity;
            const max = Math.min(20, product.stock);
            if (total > max) return `الحد المتاح من «${product.name}» هو ${max} لكل طلب.`;
            quantities.set(id, total);
        }
    }
    return cart.length > 30 || quantities.size > 30 ? 'الحد الأقصى للطلب 30 منتجًا مختلفًا.' : '';
}

        (function() {
            const chatBody = document.getElementById('chatBody');
            const chatInput = document.getElementById('chatInput');
            const sendBtn = document.getElementById('sendBtn');
            const refreshBtn = document.getElementById('refreshChatBtn');
            const voiceBtn = document.getElementById('voiceBtn');
            const recommendBtn = document.getElementById('recommendBtn');

            const WHATSAPP_NUMBER = '0922265656';
            const HISTORY_KEY = 'dar3a_chat_history';
            const USER_DATA_KEY = 'dar3a_user_data';

            let products = [];
            let siteSettings = {};
            let chatHistory = [];
            let isProcessing = false;
            let userData = loadUserData();

            // ===== API FUNCTIONS =====
            async function loadProductsFromAPI() {
                try {
                    const response = await fetch('/api/products');
                    if (!response.ok) throw new Error('products ' + response.status);
                    const data = await response.json();
                    products = Array.isArray(data) ? data : [];
                    updateStats();
                    return true;
                } catch(e) {
                    console.error('Failed to load products:', e);
                    products = [];
                    return false;
                }
            }

            async function loadSettingsFromAPI() {
                try {
                    const response = await fetch('/api/settings');
                    if (!response.ok) throw new Error('settings ' + response.status);
                    siteSettings = (await response.json()) || {};
                    applySettings();
                    return true;
                } catch(e) {
                    console.error('Failed to load settings:', e);
                    siteSettings = { name: 'Dar3a Store', currency: 'ج.س', whatsapp: '0922265656' };
                    return false;
                }
            }

            function applySettings() {
                const whatsappLink = document.getElementById('whatsapp-link');
                if (whatsappLink && siteSettings.whatsapp) {
                    // تحويل الرقم إلى صيغة دولية لضمان عمل الرابط
                    let num = String(siteSettings.whatsapp).replace(/\D/g, '');
                    if (num.startsWith('00')) num = num.slice(2);
                    if (num.startsWith('0')) num = '249' + num.slice(1);
                    whatsappLink.textContent = siteSettings.whatsapp;
                    whatsappLink.dir = 'ltr';
                    whatsappLink.href = `https://wa.me/${num}`;
                }
            }

            // ===== USER DATA =====
            function loadUserData() {
                try {
                    const stored = localStorage.getItem(USER_DATA_KEY);
                    return stored ? JSON.parse(stored) : { xp: 0, level: 1, messagesCount: 0, viewedProducts: [], cartItems: [], joinedDate: new Date().toISOString(), achievements: [] };
                } catch(e) { return { xp: 0, level: 1, messagesCount: 0, viewedProducts: [], cartItems: [], joinedDate: new Date().toISOString(), achievements: [] }; }
            }
            function saveUserData() { localStorage.setItem(USER_DATA_KEY, JSON.stringify(userData)); }

            function addXP(amount) {
                userData.xp += amount;
                const newLevel = Math.floor(userData.xp / 100) + 1;
                if (newLevel > userData.level) {
                    userData.level = newLevel;
                    showXPToast(`🎉 مبروك! وصلت للمستوى ${newLevel}!`);
                    checkAchievements();
                    showLevelUpMessage(newLevel);
                }
                saveUserData();
                updateLevelDisplay();
            }

            function updateLevelDisplay() {
                const xpInLevel = userData.xp % 100;
                const icons = ['🟢', '🔵', '🟣', '🟡', '🔴', '⭐', '💎', '👑', '🚀', '🔥'];
                const levelIcon = document.getElementById('levelIcon');
                const levelText = document.getElementById('levelText');
                const levelBarFill = document.getElementById('levelBarFill');
                const xpText = document.getElementById('xpText');
                if (levelIcon) levelIcon.textContent = icons[Math.min(userData.level - 1, icons.length - 1)];
                if (levelText) levelText.textContent = `مستوى ${userData.level}`;
                if (levelBarFill) levelBarFill.style.width = xpInLevel + '%';
                if (xpText) xpText.textContent = `${xpInLevel}/100 XP`;
            }

            function showXPToast(message) {
                const toast = document.createElement('div');
                toast.className = 'xp-toast';
                toast.textContent = message;
                document.body.appendChild(toast);
                setTimeout(() => toast.remove(), 2500);
            }

            function showLevelUpMessage(newLevel) {
                const features = { 2: '🔓 توصيات شخصية', 3: '🔓 مقارنة متقدمة', 4: '🔓 تحليل المشاعر', 5: '🔓 خصم 5%', 10: '🔓 شحن مجاني' };
                const feature = features[newLevel];
                if (feature) setTimeout(() => addMessage(`🎉 *مبروك المستوى ${newLevel}!*\n\n${feature}\n\nواصل عشان تكسب مميزات أكتر!`, 'bot'), 1500);
            }

            function checkAchievements() {
                const achievements = [
                    { id: 'first_message', name: 'أول رسالة', icon: '💬', condition: () => userData.messagesCount >= 1 },
                    { id: 'chatty', name: 'كلامو كتير', icon: '🗣️', condition: () => userData.messagesCount >= 50 },
                    { id: 'explorer', name: 'مستكشف', icon: '🔍', condition: () => userData.viewedProducts.length >= 10 },
                    { id: 'level5', name: 'محترف', icon: '⭐', condition: () => userData.level >= 5 },
                    { id: 'level10', name: 'أسطورة', icon: '👑', condition: () => userData.level >= 10 }
                ];
                achievements.forEach(a => {
                    if (!userData.achievements.includes(a.id) && a.condition()) {
                        userData.achievements.push(a.id);
                        saveUserData();
                        setTimeout(() => { addMessage(`🏆 *إنجاز جديد:* ${a.icon} ${a.name}!\n\n+50 XP زيادة!`, 'bot'); }, 2000);
                        addXP(50);
                    }
                });
            }

            // ===== STATS =====
            function updateStats() {
                document.getElementById('totalProducts').textContent = products.length;
                document.getElementById('moviesCount').textContent = products.filter(p => p.type === 'movies').length;
                document.getElementById('seriesCount').textContent = products.filter(p => p.type === 'series').length;
                document.getElementById('programsCount').textContent = products.filter(p => p.type === 'programs').length;
                updatePopularQuery();
            }

            function updatePopularQuery() {
                if (chatHistory.length < 5) return;
                const userMessages = chatHistory.filter(m => m.type === 'user');
                const wordCounts = {};
                userMessages.forEach(msg => { const words = msg.text.split(/\s+/); words.forEach(word => { if (word.length > 2) wordCounts[word] = (wordCounts[word] || 0) + 1; }); });
                const sorted = Object.entries(wordCounts).sort((a, b) => b[1] - a[1]);
                if (sorted.length > 0) {
                    const stat = document.getElementById('popularQueryStat');
                    const query = document.getElementById('popularQuery');
                    if (stat && query) { stat.hidden = false; query.textContent = sorted[0][0]; }
                }
            }

            // ===== SUDANESE DICTIONARY =====
            const sudaneseDictionary = {
                greeting: ['السلام', 'مرحبا', 'اهلا', 'هلا', 'كيفك', 'كيف حالك', 'عامل كيف', 'اخبارك', 'ازيك', 'hi', 'hello', 'هاي', 'صباح', 'مساء', 'صباحو', 'مساءو', 'عامل شنو', 'اخبارك شنو'],
                thanks: ['شكرا', 'تسلم', 'مشكور', 'الله يخليك', 'بارك الله', 'جزاك الله', 'thanks', 'شكراً'],
                farewell: ['مع السلامة', 'باي', 'سلام', 'سلامات', 'اشوفك', 'في امان الله', 'bye', 'goodbye'],
                warranty: ['ضمان', 'استبدال', 'صيانة', 'تصليح', 'عطل', 'مكسور', 'تبديل', 'warranty'],
                delivery: ['شحن', 'توصيل', 'توصل', 'دليفري', 'delivery', 'shipping', 'توصلو ليّ', 'توصلو لي'],
                contact: ['اتصال', 'رقم', 'تليفون', 'موبايل', 'عنوان', 'contact', 'phone', 'وين مكانك', 'موقعك', 'رقمك', 'عنوانك'],
                price: ['سعر', 'بكام', 'اسعار', 'كم', 'price', 'cost', 'غالي', 'رخيص', 'خصم', 'تخفيض', 'بكم'],
                movies: ['فيلم', 'افلام', 'movie', 'film', 'اجنبي', 'سينما', 'انمي'],
                series: ['مسلسل', 'مسلسلات', 'series', 'tv', 'حلقات', 'موسم', 'season'],
                programs: ['برنامج', 'برامج', 'software', 'program', 'هندسة', 'engineering', 'autocad', 'matlab', 'برامج هندسية'],
                comparison: ['مقارن', 'قارن', 'ايهما', 'الفرق', 'compare', 'قارن لي', 'الافضل'],
                cheapest: ['ارخص', 'أرخص', 'اقل', 'رخيص', 'cheapest', 'ارخص حاجة', 'ارخص شي'],
                mostExpensive: ['اغلى', 'أغلى', 'اعلى', 'غالي', 'expensive', 'اغلى حاجة'],
                build: ['تجميع', 'build', 'راكب', 'قطع', 'تجميعة', 'كمبيوتر', 'pc', 'computer', 'desktop', 'جهاز'],
                games: ['لعبة', 'العاب', 'ألعاب', 'game', 'games', 'بلايستيشن', 'playstation', 'بلاي ستيشن', 'بلايستشن'],
                recommendation: ['ترشيح', 'رشح', 'recommend', 'suggest', 'افضل', 'أفضل', 'best', 'top', 'نصيحة', 'رشح لي', 'نصحني'],
                help: ['مساعدة', 'help', 'ساعد', 'مش فاهم', 'اعمل ايه', 'guide', 'شرح', 'فهمني']
            };

            // ===== SENTIMENT ANALYSIS =====
            const positiveWords = ['حلو', 'جميل', 'ممتاز', 'رائع', 'شكرا', 'يعجبني', 'awesome', 'great', 'nice', 'love', 'تمام', 'كفو', 'رهيب', 'جامد', 'ميه ميه', 'عظمة', 'تحفة'];
            const negativeWords = ['سيء', 'غالي', 'مش حلو', 'زعلان', 'bad', 'terrible', 'hate', 'poor', 'ما عاجبني', 'خربان', 'تعبان', 'بطئ'];

            function analyzeSentiment(message) {
                const msg = message.toLowerCase();
                let score = 0;
                positiveWords.forEach(word => { if (msg.includes(word)) score++; });
                negativeWords.forEach(word => { if (msg.includes(word)) score--; });
                if (score > 0) return { type: 'positive', emoji: '😊', label: 'مبسوط' };
                if (score < 0) return { type: 'negative', emoji: '😔', label: 'متضايق' };
                return { type: 'neutral', emoji: '😐', label: 'عادي' };
            }

            // ===== INTENT DETECTION =====
            function detectIntent(message) {
                const msg = message.toLowerCase().trim();
                const sentiment = analyzeSentiment(message);
                const matches = {};
                for (const [intent, keywords] of Object.entries(sudaneseDictionary)) {
                    const score = keywords.reduce((count, keyword) => count + (msg.includes(keyword) ? 1 : 0), 0);
                    if (score > 0) matches[intent] = score;
                }
                const foundProducts = products.filter(p => p.name && msg.split(/\s+/).some(word => p.name.toLowerCase().includes(word) && word.length > 2));
                const sorted = Object.entries(matches).sort((a, b) => b[1] - a[1]);
                const primaryIntent = sorted.length > 0 ? sorted[0][0] : 'unknown';
                return { type: primaryIntent, products: foundProducts.length > 0 ? foundProducts : null, matches, sentiment };
            }

            function getCategoryTag(type) {
                const tags = { movies: '<span class="category-tag tag-movies">🎬 فيلم</span>', series: '<span class="category-tag tag-series">📺 مسلسل</span>', programs: '<span class="category-tag tag-programs">💻 برنامج</span>', component: '<span class="category-tag tag-component">🔧 قطعة</span>' };
                return tags[type] || '';
            }

            function getCurrency() { return siteSettings.currency || 'ج.س'; }
            function formatPrice(price) { return price.toLocaleString('en-US') + ' ' + getCurrency(); }

            function getGreeting() {
                const hour = new Date().getHours();
                if (hour < 12) return '🌅 صباح الخير! عامل كيف؟';
                if (hour < 18) return '☀️ نهارك سعيد! كيف حالك؟';
                return '🌙 مساء الخير! بخيت وعافية!';
            }

            // ===== RECOMMENDATIONS =====
            function getPersonalizedRecommendations() {
                const viewedTypes = userData.viewedProducts.map(id => { const p = products.find(pr => pr.id === id); return p ? p.type : null; }).filter(Boolean);
                const typeCounts = {};
                viewedTypes.forEach(type => { typeCounts[type] = (typeCounts[type] || 0) + 1; });
                const sorted = Object.entries(typeCounts).sort((a, b) => b[1] - a[1]);
                const favoriteType = sorted.length > 0 ? sorted[0][0] : null;
                if (favoriteType) {
                    const sameType = products.filter(p => p.type === favoriteType);
                    if (sameType.length > 0) return sameType.sort(() => Math.random() - 0.5).slice(0, 2);
                }
                return products.slice().sort(() => Math.random() - 0.5).slice(0, 3);
            }

            function generateRecommendationMessage(recs) {
                if (recs.length === 0) return null;
                const cards = recs.map(p => `<a class="product-card-mini" href="index.html#product-${encodeURIComponent(p.id || '')}"><img src="${safeImageUrl(p.image)}" alt=""><div class="info"><div class="name">${escapeHtml(p.name)}</div><div class="price">${formatPrice(p.price)}</div></div>${getCategoryTag(p.type)}</a>`).join('');
                return `<div class="recommendation-card"><span class="rec-badge">🌟 ترشيحات مخصصة ليك</span><p class="rec-lead">بناءً على الحاجات البتعجبك</p>${cards}</div>`;
            }

            function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }

            function escapeAttribute(value) { return escapeHtml(value).replace(/`/g, '&#96;'); }

            const IMAGE_FILE = /\.(avif|gif|jpe?g|png|svg|webp)(\?.*)?$/i;

            function safeImageUrl(value) {
                const raw = String(value ?? '').trim();
                if (!raw) return 'images/logo.png';
                try {
                    const url = new URL(raw, location.href);
                    const allowedProtocol = url.origin === location.origin || url.protocol === 'https:';
                    if (allowedProtocol && IMAGE_FILE.test(url.pathname)) return escapeAttribute(url.href);
                } catch (e) { /* Ignore malformed links. */ }
                return 'images/logo.png';
            }

            function safeLink(value) {
                const raw = String(value ?? '').trim();
                if (!raw) return 'index.html';
                try {
                    const url = new URL(raw, location.href);
                    if (url.origin === location.origin && ['http:', 'https:'].includes(url.protocol)) return url.href;
                    if (url.protocol === 'https:') return url.href;
                } catch (e) { /* Ignore malformed links. */ }
                return 'index.html';
            }

            const ALLOWED_MARKUP = ['A', 'BR', 'SPAN', 'STRONG', 'B', 'DIV', 'P', 'IMG'];

            // Bot replies mix plain text with a small set of tags we generate, so anything
            // coming back from storage or a typed message is rebuilt from an allowlist.
            function renderRichText(html) {
                const template = document.createElement('template');
                template.innerHTML = String(html ?? '');
                const clean = document.createDocumentFragment();
                template.content.childNodes.forEach(node => clean.appendChild(sanitizeNode(node)));
                return clean;
            }

            function sanitizeNode(node) {
                if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
                if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
                if (!ALLOWED_MARKUP.includes(node.tagName)) {
                    const fragment = document.createDocumentFragment();
                    node.childNodes.forEach(child => fragment.appendChild(sanitizeNode(child)));
                    return fragment;
                }
                const element = document.createElement(node.tagName.toLowerCase());
                if (node.tagName === 'BR') return document.createElement('br');
                ['class', 'dir'].forEach(name => {
                    const value = node.getAttribute(name);
                    if (value && /^[\w\s-]+$/.test(value)) element.setAttribute(name, value);
                });
                if (node.tagName === 'A') {
                    element.href = safeLink(node.getAttribute('href'));
                    if (/^https?:/i.test(element.href)) { element.target = '_blank'; element.rel = 'noopener noreferrer'; }
                }
                if (node.tagName === 'IMG') {
                    element.src = safeImageUrl(node.getAttribute('src'));
                    element.alt = node.getAttribute('alt') || '';
                    element.loading = 'lazy';
                    element.width = 48;
                    element.height = 48;
                }
                node.childNodes.forEach(child => element.appendChild(sanitizeNode(child)));
                return element;
            }

            // ===== RESPONSE GENERATION =====
            function generateResponse(intent, message) {
                const currency = escapeHtml(getCurrency());
                const storeName = escapeHtml(siteSettings.name || 'Dar3a Store');
                const sentimentTag = `<span class="sentiment-indicator sentiment-${intent.sentiment.type}">${intent.sentiment.emoji} ${intent.sentiment.label}</span>`;

                switch (intent.type) {
                    case 'greeting':
                        const greeting = getGreeting();
                        return `${greeting}\n\nأنا المساعد الذكي بتاع <span class="highlight">${storeName}</span>! 🚀\n\nالأقدر أساعدك فيه:\n• 🎬 تصفح الأفلام\n• 📺 المسلسلات الجديدة\n• 💻 البرامج الهندسية\n• 💰 أسعار وعروض\n• 🔍 بحث عن أي حاجة\n\n${sentimentTag}\n\nاتفضل، اسألني أي سؤال!`;

                    case 'thanks':
                        const thanks = ['🙏 العفو! أي خدمة', '😊 تحت أمرك طول', '💖 الشكر لله، أنا في خدمتك', '🌟 تسلم! في أي حاجة تانية؟', '🤗 العفو يا غالي!'];
                        return thanks[Math.floor(Math.random() * thanks.length)] + `\n\n${sentimentTag}`;

                    case 'farewell':
                        const farewell = ['👋 مع السلامة!', '🙋‍♂️ في أمان الله', '💫 بالتوفيق يا غالي!', '👋 سلامات!'];
                        return farewell[Math.floor(Math.random() * farewell.length)];

                    case 'help':
                        return `🤖 *كيف تستخدمني:*\n\n• "وريني الأفلام" 🎬\n• "المسلسلات المتاحة" 📺\n• "ارخص برنامج" 💰\n• "قارن لي بين حاجتين" 📊\n• "عايز أجمع PC" 🔧\n\n💡 *نصيحة:* اكتب اسم الحاجة عشان تدور عليها!`;

                    case 'warranty':
                        return `🛡️ *الضمان في ${storeName}:*\n\n• 🎬 أفلام ومسلسلات: استرداد 24 ساعة لو ما اشتغلت\n• 💻 برامج هندسية: ضمان التفعيل سنة كاملة\n• 🔧 قطع تجميع: ضمان شهرين (استبدال)\n• 📦 كل المنتجات: فحص قبل التسليم\n\n⚠️ *ملاحظة:* لازم تبلغنا خلال 48 ساعة لو في مشكلة`;

                    case 'delivery':
                        const phone = escapeHtml(siteSettings.whatsapp || WHATSAPP_NUMBER);
                        return `🚚 *خدمة التوصيل:*\n\n• ⚡ توصيل فوري للخرطوم وأمدرمان\n• 📦 شحن لباقي المدن (2-5 يوم)\n• 💰 التوصيل مجاني للطلبات فوق 500 ${currency}\n• 🏪 تقدر تستلم من الفرع\n\n📍 *العنوان:* ${escapeHtml(siteSettings.address || 'السودان - امدرمان الشهداء - مول الشارقة')}\n📞 *للتواصل:* ${phone}`;

                    case 'contact':
                        const cp = escapeHtml(siteSettings.whatsapp || WHATSAPP_NUMBER);
                        return `📞 *معلومات التواصل:*\n\n• 📱 واتساب: <span class="highlight">${cp}</span>\n• 📍 العنوان: ${escapeHtml(siteSettings.address || 'السودان - امدرمان الشهداء')}\n• ⏰ ساعات العمل: ${escapeHtml(siteSettings.hours || 'يومياً من 10 صباحاً لـ 10 مساءً')}\n\n💬 أنا متواجد 24/7 لأي استفسار!`;

                    case 'price':
                        if (intent.products && intent.products.length > 0) {
                            const product = intent.products[0];
                            if (!userData.viewedProducts.includes(product.id)) {
                                userData.viewedProducts.push(product.id);
                                saveUserData();
                                addXP(2);
                            }
                            return `💰 *سعر ${escapeHtml(product.name)}:*\n\n<span class="price-tag">${formatPrice(product.price)}</span>\n${getCategoryTag(product.type)}\n${product.description ? '\n📝 ' + escapeHtml(product.description) : ''}`;
                        }
                        return `💰 قول لي اسم الحاجة البتدور على سعرها`;

                    case 'movies':
                        const ml = products.filter(p => p.type === 'movies');
                        if (ml.length === 0) return '🎬 والله ما في أفلام حالياً، تابعنا للتحديثات!';
                        return `🎬 *الأفلام المتاحة (${ml.length}):*\n\n${ml.slice(0, 8).map((m, i) => `${i + 1}. <span class="highlight">${escapeHtml(m.name)}</span> ${getCategoryTag(m.type)} <span class="price-tag">${formatPrice(m.price)}</span>`).join('\n')}${ml.length > 8 ? '\n\n... وفي كمان! اكتب "كل الأفلام"' : ''}`;

                    case 'series':
                        const sl = products.filter(p => p.type === 'series');
                        if (sl.length === 0) return '📺 والله ما في مسلسلات حالياً، تابعنا للتحديثات!';
                        return `📺 *المسلسلات المتاحة (${sl.length}):*\n\n${sl.slice(0, 8).map((s, i) => `${i + 1}. <span class="highlight">${escapeHtml(s.name)}</span> ${getCategoryTag(s.type)} <span class="price-tag">${formatPrice(s.price)}</span>`).join('\n')}${sl.length > 8 ? '\n\n... وفي كمان!' : ''}`;

                    case 'programs':
                        const pl = products.filter(p => p.type === 'programs');
                        if (pl.length === 0) return '💻 والله ما في برامج حالياً، تابعنا للتحديثات!';
                        return `💻 *البرامج الهندسية (${pl.length}):*\n\n${pl.slice(0, 8).map((p, i) => `${i + 1}. <span class="highlight">${escapeHtml(p.name)}</span> ${getCategoryTag(p.type)} <span class="price-tag">${formatPrice(p.price)}</span>`).join('\n')}${pl.length > 8 ? '\n\n... وفي كمان!' : ''}`;

                    case 'games': {
                        const gl = products.filter(p => p.type === 'pcgames' || p.type === 'playstation');
                        if (gl.length === 0) return '🎮 والله ما في ألعاب حالياً، تابعنا للتحديثات!';
                        return `🎮 *الألعاب المتاحة (${gl.length}):*\n\n${gl.slice(0, 8).map((g, i) => `${i + 1}. <span class="highlight">${escapeHtml(g.name)}</span> <span class="price-tag">${formatPrice(g.price)}</span>${g.specs?.المنصة ? ' — ' + escapeHtml(g.specs.المنصة) : ''}`).join('\n')}\n\nتحب تلعب على إيه: PC ولا PlayStation؟`;
                    }

                    case 'comparison':
                        if (intent.products && intent.products.length >= 2) {
                            const a = intent.products[0], b = intent.products[1];
                            const cheaper = a.price < b.price ? a : b;
                            const diff = Math.abs(a.price - b.price);
                            return `📊 *مقارنة بين:*\n\n🔹 ${escapeHtml(a.name)}: ${formatPrice(a.price)}\n🔸 ${escapeHtml(b.name)}: ${formatPrice(b.price)}\n\n💰 *الأوفر:* ${escapeHtml(cheaper.name)}\n📈 *الفرق:* ${formatPrice(diff)}`;
                        }
                        return '📊 عشان أقارن ليك، اكتب اسم الحاجتين. مثال: "قارن لي بين فيلم X وفيلم Y"';

                    case 'cheapest':
                        if (products.length === 0) return '⚠️ ما في حاجات حالياً';
                        const cheapest = products.reduce((min, p) => p.price < min.price ? p : min);
                        return `💰 *أرخص حاجة عندنا:*\n\n<span class="highlight">${escapeHtml(cheapest.name)}</span>\n${getCategoryTag(cheapest.type)} <span class="price-tag">${formatPrice(cheapest.price)}</span>\n\n💡 وفر قروشك مع ${storeName}!`;

                    case 'mostExpensive':
                        if (products.length === 0) return '⚠️ ما في حاجات';
                        const most = products.reduce((max, p) => p.price > max.price ? p : max);
                        return `💎 *أغلى حاجة:*\n\n<span class="highlight">${escapeHtml(most.name)}</span>\n${getCategoryTag(most.type)} <span class="price-tag">${formatPrice(most.price)}</span>`;

                    case 'recommendation':
                        const recs = getPersonalizedRecommendations();
                        const recMsg = generateRecommendationMessage(recs);
                        return recMsg || '🌟 ما في ترشيحات حالياً، جرب تضيف حاجات للمفضلة!';

                    case 'build':
                        const comps = products.filter(p => p.type === 'component');
                        if (comps.length === 0) return '🔧 ما في قطع تجميع حالياً، روح قسم التجميع في المتجر!';
                        return `🔧 *قطع التجميع (${comps.length}):*\n\n${comps.slice(0, 6).map((c, i) => `${i + 1}. <span class="highlight">${escapeHtml(c.name)}</span> ${getCategoryTag(c.type)} <span class="price-tag">${formatPrice(c.price)}</span>`).join('\n')}`;

                    default:
                        if (intent.products && intent.products.length > 0) {
                            return `🔍 *نتائج البحث:*\n\n${intent.products.slice(0, 8).map((p, i) => `${i + 1}. <span class="highlight">${escapeHtml(p.name)}</span> ${getCategoryTag(p.type)} <span class="price-tag">${formatPrice(p.price)}</span>`).join('\n')}`;
                        }
                        return `🤔 *ما فهمت قصدك*\n\nجرب تسأل:\n• "وريني الأفلام" 🎬\n• "المسلسلات" 📺\n• "البرامج الهندسية" 💻\n• "ارخص حاجة عندك" 💰\n• "معلومات الضمان" 🛡️`;
                }
            }

            // ===== UI FUNCTIONS =====
            function addMessage(text, type) {
                appendMessage(text, type);
                if (type === 'bot' || type === 'user') { chatHistory.push({ text, type, time: Date.now() }); saveChatHistory(); }
            }

            function appendMessage(text, type) {
                const div = document.createElement('div');
                div.className = `msg ${type}`;
                div.appendChild(renderRichText(String(text ?? '').replace(/\n/g, '<br>')));
                chatBody.appendChild(div);
                chatBody.scrollTop = chatBody.scrollHeight;
                if (type === 'user') div.dir = 'auto';
            }

            function saveChatHistory() { if (chatHistory.length > 100) chatHistory = chatHistory.slice(-100); localStorage.setItem(HISTORY_KEY, JSON.stringify(chatHistory)); }

            function showTyping() { const div = document.createElement('div'); div.className = 'typing'; div.innerHTML = '<span></span><span></span><span></span>'; chatBody.appendChild(div); chatBody.scrollTop = chatBody.scrollHeight; return div; }

            function showQuickChips(chips) {
                const div = document.createElement('div');
                div.className = 'quick-chips';
                chips.forEach(chip => { const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'quick-chip'; btn.innerHTML = '<span aria-hidden="true">' + chip.icon + '</span> ' + escapeHtml(chip.text); btn.addEventListener('click', () => sendMessage(chip.query)); div.appendChild(btn); });
                chatBody.appendChild(div);
                chatBody.scrollTop = chatBody.scrollHeight;
            }

            function removeOldChips() { chatBody.querySelectorAll('.quick-chips').forEach(c => c.remove()); }

            // ===== MESSAGE HANDLER =====
            async function sendMessage(text) {
                if (!text.trim() || isProcessing) return;
                isProcessing = true;
                sendBtn.disabled = true;
                removeOldChips();
                addMessage(text, 'user');
                chatInput.value = '';
                userData.messagesCount++;
                addXP(1 + Math.floor(Math.random() * 3));
                checkAchievements();
                const typing = showTyping();
                await new Promise(r => setTimeout(r, 600 + Math.random() * 600));
                typing.remove();
                const intent = detectIntent(text);
                const response = generateResponse(intent, text);
                addMessage(response, 'bot');
                showQuickChips([
                    { icon: '🎬', text: 'الأفلام', query: 'وريني الأفلام' },
                    { icon: '📺', text: 'المسلسلات', query: 'المسلسلات المتاحة' },
                    { icon: '💻', text: 'البرامج', query: 'البرامج الهندسية' },
                    { icon: '💰', text: 'أرخص حاجة', query: 'ارخص حاجة عندك' },
                    { icon: '🎮', text: 'الألعاب', query: 'وريني الألعاب' },
                    { icon: '🌟', text: 'رشح لي', query: 'رشح لي حاجة' },
                    { icon: '📞', text: 'تواصل', query: 'رقم تليفونك' },
                ]);
                updatePopularQuery();
                isProcessing = false;
                sendBtn.disabled = false;
                chatInput.focus();
            }

            function startVoiceSearch() {
                if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) { addMessage('⚠️ البحث الصوتي ما مدعوم في المتصفح دا. جرب Chrome.', 'bot'); return; }
                const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
                const recognition = new SpeechRecognition();
                recognition.lang = 'ar-SA';
                recognition.onstart = () => { chatInput.placeholder = '🎤 اسمعك...'; };
                recognition.onresult = (event) => { chatInput.value = event.results[0][0].transcript; chatInput.placeholder = '💬 اسألني...'; sendMessage(event.results[0][0].transcript); };
                recognition.onerror = () => { chatInput.placeholder = '💬 اسألني...'; };
                recognition.start();
            }

            function loadChatHistory() {
                try {
                    const stored = localStorage.getItem(HISTORY_KEY);
                    if (stored) chatHistory = JSON.parse(stored);
                } catch(e) { chatHistory = []; }
            }

            // ===== INITIALIZATION =====
            async function initChat() {
                await Promise.all([loadProductsFromAPI(), loadSettingsFromAPI()]);
                loadChatHistory();
                updateLevelDisplay();
                if (chatHistory.length > 0) { chatHistory.slice(-15).forEach(msg => appendMessage(msg.text, msg.type)); }
                else {
                    addMessage(`👋 ${getGreeting()}\n\nأنا المساعد الذكي بتاع <span class="highlight">${escapeHtml(siteSettings.name || 'Dar3a Store')}</span>! 🇸🇩\n\n🎮 *مستواك:* ${userData.level} | ⭐ *XP:* ${userData.xp}\n\nالأقدر أساعدك فيه:\n• 🎬 الأفلام\n• 📺 المسلسلات\n• 💻 البرامج\n• 💰 الأسعار والمقارنات\n\n💡 *جرب تكتب:* "وريني الأفلام" أو "ارخص حاجة عندك"\n\nاتفضل، اسألني أي سؤال!`, 'bot');
                    showQuickChips([
                        { icon: '🎬', text: 'الأفلام', query: 'وريني الأفلام' },
                        { icon: '📺', text: 'المسلسلات', query: 'المسلسلات المتاحة' },
                        { icon: '💻', text: 'البرامج', query: 'البرامج الهندسية' },
                        { icon: '💰', text: 'أرخص حاجة', query: 'ارخص حاجة عندك' },
                        { icon: '🎮', text: 'الألعاب', query: 'وريني الألعاب' },
                    { icon: '🌟', text: 'رشح لي', query: 'رشح لي حاجة' },
                        { icon: '🔧', text: 'تجميع PC', query: 'عايز أجمع PC' },
                    ]);
                }
            }

            function bindEvents() {
                sendBtn.addEventListener('click', () => sendMessage(chatInput.value));
                chatInput.addEventListener('keypress', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(chatInput.value); } });
                refreshBtn.addEventListener('click', () => {
                    chatBody.replaceChildren();
                    chatHistory = [];
                    localStorage.removeItem(HISTORY_KEY);
                    initChat();
                    chatInput.focus();
                });
                voiceBtn.addEventListener('click', startVoiceSearch);
                recommendBtn.addEventListener('click', () => sendMessage('رشح لي حاجة'));
                document.addEventListener('keydown', e => { if (e.ctrlKey && e.key === 'k') { e.preventDefault(); chatInput.focus(); } if (e.key === 'Escape') chatInput.blur(); });
            }

            bindEvents();
            initChat();
            chatInput.focus();
            console.log('🤖 المساعد الذكي - سوداني أصلي 🇸🇩 متصل بـ Dar3a Store API');
        })();

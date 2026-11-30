// assets/app.js
// Frontend logic for Price Comparison MVP
const isLocal = (
    window.location.hostname === 'localhost' || 
    window.location.hostname === '127.0.0.1' || 
    window.location.hostname.startsWith('192.168.') || 
    window.location.hostname.startsWith('10.') || 
    window.location.hostname === "" || 
    window.location.protocol === 'file:'
);

const API_BASE_URL = isLocal ? 'http://localhost:3000' : '';
const form = document.getElementById('search-form');
const resultsContainer = document.getElementById('results');
let promoInterval; // Global interval for timers
let offersScrollInterval; // Carousel interval

function withTimeout(promise, message, timeoutMs = 12000) {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), timeoutMs); })
    ]).finally(() => clearTimeout(timer));
}

function getFullUrl(path) {
    if (!path || path === 'null' || String(path).trim() === '') return '';
    const cleanPath = String(path).trim();
    if (cleanPath.startsWith('http') || cleanPath.startsWith('//')) return cleanPath;
    const finalPath = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
    return `${API_BASE_URL}${finalPath}`;
}

function getCustomerCity() {
    try {
        const loc = JSON.parse(localStorage.getItem('customer_location'));
        return loc && loc.city ? loc.city : '';
    } catch(e) { return ''; }
}

function getCustomerLocation() {
    try {
        const locationData = JSON.parse(localStorage.getItem('customer_location'));
        return locationData && locationData.city && locationData.state ? locationData : null;
    } catch (e) { return null; }
}

function getCustomerLocationQuery() {
    const locationData = getCustomerLocation();
    const query = new URLSearchParams();
    if (locationData) {
        query.set('city', locationData.city);
        if (locationData.state) query.set('state', locationData.state);
    }
    return query;
}

function openLocationModal() {
    if (typeof closeMobileHeaderMenu === 'function') closeMobileHeaderMenu();
    document.getElementById('location-modal').style.display = 'flex';
    try {
        const loc = JSON.parse(localStorage.getItem('customer_location'));
        if (loc && loc.cep) {
            document.getElementById('customer-cep-input').value = loc.cep;
            document.getElementById('customer-city-display').innerText = `${loc.city} - ${loc.state}`;
            document.getElementById('customer-city-display').style.display = 'block';
        }
    } catch(e) {}
}

function updateLocationButton() {
    const city = getCustomerCity();
    const btnText = document.getElementById('location-btn-text');
    if (btnText) {
        btnText.innerText = city ? city : 'Informar CEP';
    }
    updateCityEdition();
}

function updateCityEdition() {
    const city = getCustomerCity() || 'Ananás';

    const editionText = `${city} Conecta`;
    const brandName = document.getElementById('ac-brand-edition-name');
    if (brandName) brandName.textContent = editionText;

    const edition = document.getElementById('ac-city-edition');
    if (edition) edition.textContent = `📍 Edição: ${editionText}`;

    const aboutEdition = document.getElementById('ac-about-edition');
    if (aboutEdition) aboutEdition.textContent = editionText;

    const footerEdition = document.getElementById('ac-footer-edition');
    if (footerEdition) footerEdition.textContent = editionText;

    const footerCepInput = document.getElementById('footer-cep-input');
    if (footerCepInput) {
        try {
            const loc = JSON.parse(localStorage.getItem('customer_location'));
            footerCepInput.value = loc && loc.cep ? loc.cep : '';
        } catch (e) {
            footerCepInput.value = '';
        }
    }

    document.querySelectorAll('[data-ac-city]').forEach(element => {
        element.textContent = city;
    });
}

document.addEventListener('DOMContentLoaded', updateCityEdition);
window.addEventListener('storage', event => {
    if (event.key === 'customer_location') updateCityEdition();
});

async function submitFooterCep(event) {
    event.preventDefault();
    const footerInput = document.getElementById('footer-cep-input');
    const modalInput = document.getElementById('customer-cep-input');
    if (!footerInput || !modalInput) return;

    modalInput.value = footerInput.value;
    const status = document.getElementById('ac-footer-city-status');
    try {
        await checkCustomerCep();
    } finally {
        if (status && getCustomerCity()) {
            status.textContent = `Cidade atualizada: ${getCustomerCity()} Conecta`;
        }
    }
}

async function checkCustomerCep() {
    const cepInput = document.getElementById('customer-cep-input').value.replace(/\D/g, '');
    if (cepInput.length !== 8) {
        alert('Por favor, informe um CEP válido com 8 dígitos.');
        return;
    }
    
    try {
        const response = await fetch(`https://viacep.com.br/ws/${cepInput}/json/`);
        const data = await response.json();
        if (data.erro) {
            alert('CEP não encontrado.');
            return;
        }
        
        const locationData = {
            cep: cepInput,
            city: data.localidade,
            state: data.uf
        };
        
        localStorage.setItem('customer_location', JSON.stringify(locationData));
        const footerCepInput = document.getElementById('footer-cep-input');
        if (footerCepInput) footerCepInput.value = cepInput;
        document.getElementById('customer-city-display').innerText = `${data.localidade} - ${data.uf}`;
        document.getElementById('customer-city-display').style.display = 'block';
        updateLocationButton();
        
        setTimeout(() => {
            document.getElementById('location-modal').style.display = 'none';
            location.reload();
        }, 800);
        
    } catch(err) {
        alert('Erro ao buscar o CEP.');
    }
}

function clearCustomerLocation() {
    localStorage.removeItem('customer_location');
    updateLocationButton();
    document.getElementById('location-modal').style.display = 'none';
    location.reload();
}

if (form) {
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const product = document.getElementById('product').value.trim();
        if (!product) return;

        resultsContainer.innerHTML = '<div style="text-align:center; padding:40px; color: #64748b;">🔍 Buscando melhores ofertas para "'+product+'"...</div>';

        // Update URL for shareability
        const newUrl = new URL(window.location);
        newUrl.searchParams.set('q', product);
        window.history.pushState({}, '', newUrl);

        try {
            const locationQuery = getCustomerLocationQuery();
            const res = await fetch(`${API_BASE_URL}/api/search?product=${encodeURIComponent(product)}&${locationQuery.toString()}`);
            if (!res.ok) throw new Error('Erro na resposta do servidor');
            const data = await res.json();

            if (data.length === 0) {
                const city = getCustomerCity();
                const cityMsg = city ? ` em ${city}` : '';
                resultsContainer.innerHTML = `<div style="text-align:center; padding:40px; color: #64748b;"><div style="font-size:3rem; margin-bottom:12px;">😔</div><p>Nenhum produto encontrado${cityMsg}. Tente outro termo.</p></div>`;
                return;
            }

            renderResults(data);
            document.getElementById('product').value = ''; // Reset input as requested
        } catch (err) {
            console.error(err);
            resultsContainer.innerHTML = '<div style="text-align:center; padding:40px; color: #ef4444;">Erro ao buscar preços. Tente novamente.</div>';
        }
    });
}

// Auto-search from URL param
document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    const query = params.get('q');
    if (query) {
        document.getElementById('product').value = query;
        form.dispatchEvent(new Event('submit'));
    }
});

function renderResults(data) {
    if (promoInterval) clearInterval(promoInterval);

    // Sorted by price (Promo price prioritized if active)
    const sorted = [...data].sort((a, b) => {
        const priceA = a.promo_price && new Date(a.promo_expires_at) > new Date() ? a.promo_price : a.price;
        const priceB = b.promo_price && new Date(b.promo_expires_at) > new Date() ? b.promo_price : b.price;
        return priceA - priceB;
    });

    // Top results spotlight (now showing up to 15)
    const spotlightItems = sorted.slice(0, 15);

    let html = `
        <div id="best-prices-spotlight" style="margin-bottom: 32px; background: #fff; border: 1px solid #e2e8f0; border-radius: 20px; padding: 16px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.05);">
            <h3 style="margin:0 0 16px 0; color:var(--primary); display:flex; align-items:center; gap:8px; font-size:1.1rem;">
                <span style="font-size:1.5rem;">🔍</span> Os Melhores Preços
            </h3>
            <div class="ac-search-product-grid" style="display:grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap:12px;">
                ${spotlightItems.map(p => {
                    const isPromo = p.promo_price && new Date(p.promo_expires_at) > new Date();
                    const finalPrice = isPromo ? p.promo_price : p.price;
                    return `
                    <div onclick="goToStore(${p.store_id})" style="background:#fff; padding:10px; border-radius:12px; cursor:pointer; border:1px solid #f1f5f9; transition: transform 0.2s; display: flex; flex-direction: column; gap: 6px; position: relative;">
                        <div style="width:100%; height:90px; background:#f1f5f9; border-radius:8px; overflow:hidden; position:relative;">
                            ${p.image_url ? `<img src="${getFullUrl(p.image_url)}" style="width:100%; height:100%; object-fit:cover;">` : '<div style="display:flex; align-items:center; justify-content:center; height:100%; color:#cbd5e1;">📦</div>'}
                            ${isPromo ? `<div class="ac-offer-badge" style="position:absolute; top:4px; right:4px; background:var(--primary); color:#fff; font-size:0.55rem; padding:2px 6px; border-radius:4px; font-weight:800;">OFERTA</div>` : ''}
                        </div>
                        <div>
                            <span style="font-size:0.6rem; font-weight:700; color:#94a3b8; text-transform:uppercase; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; display:block;">${p.store_name}</span>
                            <h4 style="margin:2px 0; font-size:0.8rem; display:-webkit-box; -webkit-line-clamp:2; line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; min-height:2.4em;">${p.product_name}</h4>
                            <div style="font-size:1rem; font-weight:800; color:var(--success);">R$ ${parseFloat(finalPrice).toFixed(2).replace('.', ',')}</div>
                            ${isPromo ? `<div class="promo-timer" data-expires="${p.promo_expires_at}" style="font-size: 0.65rem; color: #ef4444; font-weight: 700; margin-top: 4px; background: #fee2e2; padding: 2px 4px; border-radius: 4px; display: inline-block;"></div>` : ''}
                        </div>
                    </div>
                    `;
                }).join('')}
            </div>
            <button onclick="shareSearchResults()" style="margin-top:20px; background:#f8fafc; color:var(--primary); border:1px solid #e2e8f0; padding:10px 20px; border-radius:12px; font-weight:700; cursor:pointer; width:100%; display:flex; align-items:center; justify-content:center; gap:8px;">
                <span>📤</span> Compartilhar estes preços
            </button>
        </div>
    `;

    // All results (remaining ones or all)
    if (sorted.length > 15) {
        html += `
        <h3 style="margin-bottom: 20px; color:#64748b; font-size:1rem;">Mais resultados:</h3>
        <div class="ac-search-product-grid" style="display:grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap:12px;">
            ${sorted.slice(15).map(p => {
                const isPromo = p.promo_price && new Date(p.promo_expires_at) > new Date();
                const finalPrice = isPromo ? p.promo_price : p.price;
                return `
                <div onclick="goToStore(${p.store_id})" style="background:#fff; padding:10px; border-radius:12px; cursor:pointer; border:1px solid #f1f5f9; display: flex; flex-direction: column; gap: 6px;">
                    <div style="width:100%; height:80px; background:#f1f5f9; border-radius:8px; overflow:hidden; position:relative;">
                        ${p.image_url ? `<img src="${getFullUrl(p.image_url)}" style="width:100%; height:100%; object-fit:cover;">` : '<div style="display:flex; align-items:center; justify-content:center; height:100%; color:#cbd5e1;">📦</div>'}
                        ${isPromo ? `<div class="ac-offer-badge" style="position:absolute; top:4px; right:4px; background:var(--primary); color:#fff; font-size:0.55rem; padding:2px 6px; border-radius:4px; font-weight:800;">OFERTA</div>` : ''}
                    </div>
                    <div>
                        <span style="font-size:0.6rem; font-weight:700; color:#94a3b8; text-transform:uppercase;">${p.store_name}</span>
                        <h4 style="margin:2px 0; font-size:0.8rem; display:-webkit-box; -webkit-line-clamp:1; line-clamp:1; -webkit-box-orient:vertical; overflow:hidden;">${p.product_name}</h4>
                        <div style="font-size:0.95rem; font-weight:800; color:var(--success);">R$ ${parseFloat(finalPrice).toFixed(2).replace('.', ',')}</div>
                        ${isPromo ? `<div class="promo-timer" data-expires="${p.promo_expires_at}" style="font-size: 0.65rem; color: #ef4444; font-weight: 700; margin-top: 4px; background: #fee2e2; padding: 2px 4px; border-radius: 4px; display: inline-block;"></div>` : ''}
                    </div>
                </div>
                `;
            }).join('')}
        </div>
        `;
    }

    resultsContainer.innerHTML = html;
    startPromoTimers();
}

function startPromoTimers() {
    if (promoInterval) clearInterval(promoInterval);
    const update = () => {
        document.querySelectorAll('.promo-timer').forEach(el => {
            const end = new Date(el.dataset.expires).getTime();
            const now = new Date().getTime();
            const diff = end - now;

            if (diff <= 0) {
                el.innerText = 'Oferta encerrada';
                return;
            }

            const h = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
            const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
            const s = Math.floor((diff % (1000 * 60)) / 1000);

            el.innerText = `⏳ Acaba em: ${h}h ${m}m ${s}s`;
        });
    };
    update();
    promoInterval = setInterval(update, 1000);
}

async function loadTrending() {
    try {
        const res = await fetch(`${API_BASE_URL}/api/search/trending`);
        if (res.ok) {
            const terms = await res.json();
            const container = document.getElementById('trending-container');
            const tags = document.getElementById('trending-tags');

            if (terms.length > 0) {
                container.style.display = 'flex';
                tags.innerHTML = terms.map(t =>
                    `<span class="tag" onclick="searchTrending('${t.term}')">${t.term}</span>`
                ).join('');
            }
        }
    } catch (e) { console.error(e); }
}

window.searchTrending = (term) => {
    const input = document.getElementById('product');
    if (input) {
        input.value = term;
        // Search is now manual, user must click Buscar
    }
};

async function loadTrendingOffers() {
    try {
        const locationQuery = getCustomerLocationQuery();
        const res = await fetch(`${API_BASE_URL}/api/offers/trending${locationQuery.toString() ? '?' + locationQuery.toString() : ''}`);
        if (res.ok) {
            const offers = await res.json();
            const container = document.getElementById('offers-container');
            const section = document.getElementById('offers-section');

            if (offers.length > 0) {
                section.style.display = 'block';
                container.innerHTML = offers.map(offer => {
                    const fullImageUrl = getFullUrl(offer.image_url);
                    return `
                    <div class="result-card" onclick="window.location.href='store_profile.html?id=${offer.store_id}'" style="flex: 0 0 240px; background:#fff; border-radius:12px; padding:12px; box-shadow:0 1px 3px rgba(0,0,0,0.1); border:1px solid #e2e8f0; cursor:pointer; display: flex; flex-direction: column;">
                        ${fullImageUrl ? `<img src="${fullImageUrl}" style="width:100%; height:100px; object-fit:cover; border-radius:8px; margin-bottom:8px;">` : `<div style="height:100px; background:#f1f5f9; border-radius:8px; display:flex; align-items:center; justify-content:center; margin-bottom:8px;">📦</div>`}
                        <h4 style="margin:0 0 4px; font-size:0.9rem; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${offer.product_name}</h4>
                        <div style="font-size:0.75rem; color:#64748b; margin-bottom:8px;">🏪 ${offer.store_name}</div>
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                            <span style="color:#10b981; font-weight:700;">R$ ${parseFloat(offer.promo_price).toFixed(2).replace('.', ',')}</span>
                            <span style="font-size:0.65rem; color:#f59e0b; font-weight:700;">OFERTA 🔥</span>
                        </div>
                        <div class="promo-timer" data-expires="${offer.promo_expires_at}" style="font-size: 0.7rem; color: #ef4444; font-weight: 700; margin-top: 8px; background: #fee2e2; padding: 4px; border-radius: 4px; text-align: center;"></div>
                    </div>
                    `;
                }).join('');
                startPromoTimers();
            }
        }
    } catch (e) { console.error(e); }
}

// Helper to ensure a location (CEP) is set before navigating to a store
function ensureLocation(targetStoreId) {
    return new Promise(resolve => {
        if (getCustomerLocation()) {
            // Location already set, proceed directly
            resolve();
            return;
        }
        // Store pending navigation target
        localStorage.setItem('pendingStoreId', targetStoreId);
        // Open the location modal for the user to enter CEP
        openLocationModal();
        // Poll for location being saved
        const checkInterval = setInterval(() => {
            if (getCustomerLocation()) {
                clearInterval(checkInterval);
                const pending = localStorage.getItem('pendingStoreId');
                if (pending) {
                    localStorage.removeItem('pendingStoreId');
                    window.location.href = `store_profile.html?id=${pending}`;
                }
                resolve();
            }
        }, 500);
    });
}

// Wrapper to navigate to a store, ensures location first
function goToStore(storeId) {
    // Garante que a localização esteja definida e, em seguida, redireciona para a página da loja
    ensureLocation(storeId).then(() => {
        window.location.href = `store_profile.html?id=${storeId}`;
    });
}

// Global Init
document.addEventListener('DOMContentLoaded', () => {
    updateLocationButton();
    // Tracking
    fetch(`${API_BASE_URL}/api/track_visit`, { method: 'POST' }).catch(() => {});

    loadTrending();
    loadHeroPromotions();
    loadHomeSeedSlides();
    loadMerchants();
    loadFeaturedPartners();
    loadCheapest();
});

async function loadCheapest() {
    try {
        const locationQuery = getCustomerLocationQuery();
        const res = await fetch(`${API_BASE_URL}/api/prices/cheapest${locationQuery.toString() ? '?' + locationQuery.toString() : ''}`);
        if (res.ok) {
            const items = await res.json();
            const section = document.getElementById('cheapest-prices-section');
            const container = document.getElementById('cheapest-prices-container');
            if (items.length > 0) {
                section.style.display = 'block';
                // Show TOP 20
                container.innerHTML = items.slice(0, 20).map(p => {
                    const isPromo = p.promo_price && new Date(p.promo_expires_at) > new Date();
                    const finalPrice = isPromo ? p.promo_price : p.price;
                    return `
                    <div onclick="goToStore(${p.store_id})" style="background:#fff; padding:8px; border-radius:12px; border:1px solid #e2e8f0; cursor:pointer; text-align:center; display: flex; flex-direction: column; gap: 4px; position:relative;">
                        <div style="width: 100%; height: 90px; background: #f1f5f9; border-radius: 8px; overflow: hidden; margin-bottom: 4px; position:relative;">
                            ${p.image_url ? `<img src="${getFullUrl(p.image_url)}" style="width:100%; height:100%; object-fit:cover;">` : '<div style="display:flex; align-items:center; justify-content:center; height:100%; color:#94a3b8; font-size:1.5rem;">📦</div>'}
                            ${isPromo ? `<div class="ac-offer-badge" style="position:absolute; top:4px; right:4px; background:var(--primary); color:#fff; font-size:0.55rem; line-height:1.2; padding:2px 5px; border-radius:4px; font-weight:800; z-index:1;">OFERTA 🔥</div>` : ''}
                        </div>
                        <div style="font-size: 1rem; font-weight: 800; color: var(--success);">R$ ${parseFloat(finalPrice).toFixed(2).replace('.', ',')}</div>
                        <span style="font-size:0.6rem; color:#94a3b8; font-weight:700; text-transform:uppercase; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${p.store_name}</span>
                        ${isPromo ? `<div class="promo-timer" data-expires="${p.promo_expires_at}" style="font-size: 0.6rem; color: #ef4444; font-weight: 700; background: #fee2e2; padding: 2px; border-radius: 4px; display: inline-block;"></div>` : ''}
                    </div>
                `;}).join('');
                startPromoTimers();
            }
        }
    } catch (e) { console.error(e); }
}

async function loadHeroPromotions() {
    try {
        const res = await fetch(`${API_BASE_URL}/api/banners`);
        if (!res.ok) throw new Error(`Falha ao carregar banners (${res.status}).`);
        const offers = await res.json();
        const carousel = document.getElementById('ac-model-carousel');
        if (!carousel || offers.length === 0) return;

        carousel.querySelectorAll('.ac-hero-banner-slide').forEach(slide => slide.remove());
        offers.forEach(offer => {
            const slide = document.createElement('article');
            slide.className = 'ac-hero-slide ac-hero-banner-slide';
            slide.setAttribute('aria-hidden', 'true');

            const image = document.createElement('img');
            image.src = getFullUrl(offer.image_url);
            image.alt = '';
            slide.appendChild(image);

            let bannerUrl = '';
            if (offer.link_url && String(offer.link_url).trim() && offer.link_url !== 'null') {
                const rawUrl = String(offer.link_url).trim();
                bannerUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl.replace(/^\/\//, '')}`;
                try {
                    const parsedUrl = new URL(bannerUrl);
                    if (!['http:', 'https:'].includes(parsedUrl.protocol)) bannerUrl = '';
                } catch (_) { bannerUrl = ''; }
            }
            if (bannerUrl) {
                slide.style.cursor = 'pointer';
                slide.addEventListener('click', event => {
                    if (event.target.closest('a')) return;
                    window.open(bannerUrl, '_blank', 'noopener,noreferrer');
                });
                slide.addEventListener('keydown', event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        window.open(bannerUrl, '_blank', 'noopener,noreferrer');
                    }
                });
                slide.tabIndex = 0;
                slide.setAttribute('role', 'link');
                slide.setAttribute('aria-label', offer.title ? `Abrir ${offer.title}` : 'Abrir link do banner');
            }

            carousel.insertBefore(slide, carousel.querySelector('.ac-hero-dots'));
        });
        window.refreshAcHeroCarousel?.();
    } catch (e) { console.error(e); }
}

async function loadHomeSeedSlides() {
    const carousel = document.getElementById('ac-model-carousel');
    if (!carousel) return;

    try {
        const location = getCustomerLocation();
        const params = new URLSearchParams({ city: location ? location.city : 'Ananás', state: location ? location.state : 'TO' });
        const response = await fetch(`${API_BASE_URL}/api/home-slides?${params.toString()}`);
        if (!response.ok) throw new Error(`Falha ao carregar blocos iniciais (${response.status}).`);
        const slides = await response.json();
        const dots = carousel.querySelector('.ac-hero-dots');
        if (!dots) return;

        carousel.querySelectorAll('.ac-hero-seed-slide').forEach(slide => slide.remove());
        const city = getCustomerCity() || 'Ananás';
        slides.forEach((item, index) => {
            const slide = document.createElement('article');
            slide.className = 'ac-hero-slide ac-hero-seed-slide';
            slide.dataset.slideKey = item.slide_key;
            slide.setAttribute('aria-hidden', 'true');
            slide.style.backgroundColor = item.background_color;
            slide.style.borderLeftColor = item.border_color;

            const heading = document.createElement('h2');
            heading.textContent = String(item.title || '').replace(/\{\{cidade\}\}/gi, city);
            slide.appendChild(heading);

            const body = document.createElement('p');
            body.className = 'ac-hero-seed-body';
            body.textContent = String(item.body || '').replace(/\{\{cidade\}\}/gi, city);
            slide.appendChild(body);

            const attributionText = String(item.attribution || '').replace(/\{\{cidade\}\}/gi, city);
            if (attributionText) {
                const attribution = document.createElement('p');
                attribution.className = 'ac-hero-attribution';
                attribution.textContent = attributionText;
                slide.appendChild(attribution);
            }

            carousel.insertBefore(slide, dots);
        });
        window.refreshAcHeroCarousel?.();
    } catch (error) {
        console.error('Não foi possível carregar os blocos editáveis do carrossel:', error);
    }
}

async function loadFeaturedPartners() {
    const container = document.getElementById('featured-partners-container');
    if (!container) return;

    container.innerHTML = '<p role="status">Carregando parceiros...</p>';

    const featured = [
        { label: 'Bar do Querido', icon: '🍻', match: 'bardoquerido' },
        { label: 'Eliane Importados', icon: '🛍️', match: 'elianeimportados' },
        { label: "Hero's Burger", icon: '🍔', match: 'herosburger' }
    ];

    const customerLocation = getCustomerLocation();
    if (!customerLocation) {
        container.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:#64748b;">Informe seu CEP para ver parceiros da sua cidade. <button type="button" class="ac-catalog-link" onclick="openLocationModal()">Informar CEP</button></div>';
        return;
    }

    const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const matchesPartner = (name, key) => {
        const normalizedName = normalize(name);
        if (key === 'bardoquerido') return normalizedName.includes('bar') && normalizedName.includes('querido');
        if (key === 'elianeimportados') return normalizedName.includes('eliane') && normalizedName.includes('importad');
        if (key === 'herosburger') return normalizedName.includes('hero') && normalizedName.includes('burg');
        return false;
    };

    try {
        const locationQuery = getCustomerLocationQuery();
        const res = await fetch(`${API_BASE_URL}/api/stores?${locationQuery.toString()}`);
        if (!res.ok) throw new Error('Não foi possível carregar os parceiros.');
        const stores = (await res.json()).filter(store => !store.is_blocked);

        const cards = featured.map(item => {
            const store = stores.find(candidate => matchesPartner(candidate.name, item.match));
            if (!store) {
                return `<div class="ac-featured-card" aria-label="${item.label} indisponível nesta cidade"><div class="ac-featured-icon">${item.icon}</div><strong>${item.label}</strong><span>Não encontrado nesta cidade</span></div>`;
            }

            const externalUrl = store.external_url && store.external_url.trim() !== ''
                ? (/^https?:\/\//i.test(store.external_url) ? store.external_url : `https://${store.external_url.replace(/^\/\//, '')}`)
                : '';
            const opensHeroSite = item.match === 'herosburger' && externalUrl;
            const href = opensHeroSite ? externalUrl : (externalUrl ? `transition.html?id=${store.id}` : `store_profile.html?id=${store.id}`);
            const visual = store.logo_url
                ? `<img src="${getFullUrl(store.logo_url)}" alt="Logo de ${store.name}">`
                : `<div class="ac-featured-icon">${item.icon}</div>`;
            const target = opensHeroSite ? ' target="_blank" rel="noopener noreferrer"' : '';
            const action = opensHeroSite ? 'Visitar site →' : 'Ver perfil →';
            return `<a class="ac-featured-card" href="${href}"${target}>${visual}<strong>${store.name}</strong><span>${action}</span></a>`;
        }).join('');
        container.innerHTML = cards;
    } catch (error) {
        console.error(error);
        const fallbackCards = '<p role="status">Não foi possível carregar os parceiros da cidade selecionada.</p>';
        container.innerHTML = fallbackCards;
    }
}

async function openFeaturedPartner(key) {
    const customerLocation = getCustomerLocation();
    if (!customerLocation) {
        openLocationModal();
        return;
    }
    // Abra a aba durante o clique do usuário; depois da chamada à API, pop-ups
    // costumam ser bloqueados pelos navegadores.
    const partnerTab = key === 'herosburger' ? window.open('about:blank', '_blank') : null;
    const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const matchesPartner = name => {
        const normalizedName = normalize(name);
        if (key === 'bardoquerido') return normalizedName.includes('bar') && normalizedName.includes('querido');
        if (key === 'elianeimportados') return normalizedName.includes('eliane') && normalizedName.includes('importad');
        if (key === 'herosburger') return normalizedName.includes('hero') && normalizedName.includes('burg');
        return false;
    };

    try {
        const locationQuery = getCustomerLocationQuery();
        const res = await fetch(`${API_BASE_URL}/api/stores?${locationQuery.toString()}`);
        if (!res.ok) throw new Error('Catálogo indisponível');
        const stores = (await res.json()).filter(store => !store.is_blocked);
        const store = stores.find(candidate => matchesPartner(candidate.name));
        if (!store) {
            if (partnerTab) partnerTab.close();
            alert('Este parceiro ainda não foi encontrado no catálogo.');
            return;
        }
        const externalUrl = store.external_url && store.external_url.trim() !== ''
            ? (/^https?:\/\//i.test(store.external_url) ? store.external_url : `https://${store.external_url.replace(/^\/\//, '')}`)
            : '';
        if (key === 'herosburger' && externalUrl) {
            if (partnerTab) {
                partnerTab.opener = null;
                partnerTab.location.replace(externalUrl);
            } else {
                window.location.href = externalUrl;
            }
            return;
        }
        if (partnerTab) partnerTab.close();
        window.location.href = externalUrl ? `transition.html?id=${store.id}` : `store_profile.html?id=${store.id}`;
    } catch (error) {
        console.error(error);
        if (partnerTab) partnerTab.close();
        alert('Não foi possível abrir o parceiro. Verifique a conexão com o catálogo e tente novamente.');
    }
}

function normalizeStoreCategoryText(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

function storeMatchesQuickCategory(store, category) {
    const name = normalizeStoreCategoryText(store.name);
    const declared = normalizeStoreCategoryText(store.business_type || store.store_type || store.category || '');
    const text = `${name} ${declared}`;
    if (category === 'comer') return /restaurante|lanch|hamburg|burger|pizzaria|churrascaria|pastelaria|cafeteria|sorveteria|acai|doceria|confeitaria|padaria|bar e cozinha|food/.test(text);
    if (category === 'farmacias') return /farmacia|drogaria|drugstore/.test(text);
    if (category === 'ondeir') return /(^|[^a-z])bar([^a-z]|$)|pub|boteco|choperia|cervejaria|gastrobar|adega|balada|boate/.test(text);
    return true;
}

async function loadMerchants(category = '') {
    const allStoresContainer = document.getElementById('all-stores-container');
    if (allStoresContainer) allStoresContainer.innerHTML = '<div role="status" style="grid-column:1/-1; text-align:center; padding:20px; color:#64748b;">Carregando lojistas cadastrados...</div>';

    try {
        const location = getCustomerLocation();
        if (!location) {
            if (allStoresContainer) allStoresContainer.innerHTML = '<div style="text-align:center; width:100%; grid-column:1/-1; padding:20px; color:#64748b;">Informe seu CEP para ver estabelecimentos da sua cidade. <button type="button" class="ac-catalog-link" onclick="openLocationModal()">Informar CEP</button></div>';
            return;
        }
        const city = location.city;
        const categoryLabels = { comer: 'Restaurantes e lanchonetes', farmacias: 'Farmácias', ondeir: 'Bares e locais para sair' };
        const title = document.getElementById('partners-list-title');
        if (title) title.textContent = categoryLabels[category] ? `${categoryLabels[category]} em ${city}` : `Parceiros em ${city}`;
        const locationQuery = getCustomerLocationQuery();
        const res = await fetch(`${API_BASE_URL}/api/stores?${locationQuery.toString()}`);
        if (!res.ok) throw new Error(`Falha ao carregar lojistas (${res.status}).`);
        const stores = (await res.json()).filter(store => !store.is_blocked);
        
        if (stores.length === 0 && city) {
            const allStoresContainer = document.getElementById('all-stores-container');
            if (allStoresContainer) {
                allStoresContainer.innerHTML = `<div style="text-align:center; width:100%; grid-column:1/-1; padding:20px; color:#64748b; font-weight:600;">😔 Nenhuma loja parceira encontrada em ${city}.</div>`;
            }
            return;
        }

        const activeStores = category ? stores.filter(store => storeMatchesQuickCategory(store, category)) : stores;
        if (allStoresContainer) {
            allStoresContainer.innerHTML = activeStores.length ? activeStores.map(s => {
                const hasPromo = s.has_promo; // This column already exists in our updated API
                const isExternal = s.external_url && s.external_url.trim() !== '';
                const linkHref = isExternal ? `transition.html?id=${s.id}` : `store_profile.html?id=${s.id}`;
                return `
                <div onclick="window.location.href='${linkHref}'" style="display:flex; flex-direction:column; align-items:center; cursor:pointer; gap:8px; text-align:center; position:relative;">
                    ${hasPromo ? `<div style="position:absolute; top:-5px; right:-5px; background:#fbbf24; color:#fff; width:20px; height:20px; border-radius:50%; display:flex; align-items:center; justify-content:center; font-size:0.7rem; box-shadow:0 2px 4px rgba(0,0,0,0.2); z-index:2;">🔥</div>` : ''}
                    <div style="width:70px; height:70px; border-radius:50%; background:#fff; border:${hasPromo ? '2px solid #fbbf24' : (isExternal ? '2px solid #10b981' : '1px solid #e2e8f0')}; overflow:hidden; box-shadow:${hasPromo ? '0 0 10px rgba(251, 191, 36, 0.3)' : '0 1px 3px rgba(0,0,0,0.05)'};">
                        ${s.logo_url ? `<img src="${getFullUrl(s.logo_url)}" style="width:100%; height:100%; object-fit:cover;">` : `<div style="display:flex; align-items:center; justify-content:center; height:100%; font-size:1.5rem;">🏪</div>`}
                    </div>
                    ${isExternal ? `<div style="background:#10b981; color:#fff; font-size:0.5rem; padding:2px 4px; border-radius:4px; font-weight:800; text-transform:uppercase; margin-top:-12px; z-index:2;">Parceiro Oficial</div>` : ''}
                    <span style="font-size:0.75rem; font-weight:600; color:${hasPromo ? '#d97706' : (isExternal ? '#10b981' : '#1e293b')}; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; margin-top:${isExternal ? '0' : '0'};">${s.name}</span>
                </div>
            `;}).join('') : `<div style="grid-column:1/-1;text-align:center;padding:20px;color:#64748b;">${category ? `Nenhum estabelecimento desta categoria foi encontrado em ${city}.` : 'Nenhum lojista cadastrado encontrado.'}</div>`;
        }
    } catch (e) {
        console.error(e);
        if (allStoresContainer) {
            allStoresContainer.innerHTML = '<div role="alert" style="grid-column:1/-1; text-align:center; padding:20px; color:#b91c1c;">Não foi possível carregar os lojistas. Verifique se o servidor está ativo e tente novamente.<br><button type="button" onclick="loadMerchants()" style="margin-top:10px; padding:8px 12px; border:0; border-radius:6px; background:#2e7d32; color:#fff; cursor:pointer;">Tentar novamente</button></div>';
        }
    }
}

let agendaEvents = [];
let agendaFilter = 'all';

function escapeAgendaHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

function agendaEventDate(value) {
    return new Date(`${String(value).slice(0, 10)}T00:00:00`);
}

async function loadLocalEvents() {
    const container = document.getElementById('agenda-events-list');
    const label = document.getElementById('agenda-city-label');
    if (!container) return;
    const location = getCustomerLocation();
    if (!location) {
        container.innerHTML = '<div style="padding:22px;text-align:center;color:#64748b;">Informe seu CEP para ver eventos da sua cidade. <br><button type="button" class="ac-catalog-link" onclick="openLocationModal()">Informar CEP</button></div>';
        if (label) label.textContent = 'A agenda mostra apenas eventos aprovados da cidade e UF do CEP escolhido.';
        return;
    }
    if (label) label.textContent = `Eventos aprovados em ${location.city} / ${location.state}`;
    container.innerHTML = '<p role="status">Buscando eventos da sua cidade...</p>';
    try {
        const params = new URLSearchParams({ city: location.city, state: location.state });
        const response = await fetch(`${API_BASE_URL}/api/events?${params.toString()}`);
        if (!response.ok) throw new Error('Não foi possível carregar a agenda desta cidade.');
        agendaEvents = await response.json();
        renderLocalEvents();
        const sharedEvent = window.location.hash.match(/^#agenda-event-(\d+)$/);
        if (sharedEvent) openAgendaEvent(Number(sharedEvent[1]));
    } catch (error) {
        container.innerHTML = `<p role="alert" style="color:#b91c1c;">${escapeAgendaHtml(error.message)}</p>`;
    }
}

function setAgendaFilter(filter, button) {
    agendaFilter = filter;
    document.querySelectorAll('[data-agenda-filter]').forEach(item => item.classList.toggle('active', item === button));
    renderLocalEvents();
}

function renderLocalEvents() {
    const container = document.getElementById('agenda-events-list');
    if (!container) return;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const category = document.getElementById('agenda-category-filter')?.value || '';
    const search = (document.getElementById('agenda-search')?.value || '').trim().toLocaleLowerCase('pt-BR');
    const visible = agendaEvents.filter(item => {
        const date = agendaEventDate(item.event_date);
        const days = Math.floor((date - today) / 86400000);
        const inRange = agendaFilter === 'today' ? days === 0
            : agendaFilter === 'week' ? days >= 0 && days <= 6
            : agendaFilter === 'month' ? date.getMonth() === today.getMonth() && date.getFullYear() === today.getFullYear()
            : agendaFilter === 'featured' ? Boolean(item.highlight)
            : true;
        const inCategory = !category || item.category === category;
        const searchText = `${item.title} ${item.description} ${item.venue} ${item.store_name}`.toLocaleLowerCase('pt-BR');
        return inRange && inCategory && (!search || searchText.includes(search));
    });
    if (!visible.length) {
        container.innerHTML = '<div style="padding:28px;text-align:center;color:#64748b;">Nenhum evento encontrado com esses filtros.</div>';
        return;
    }

    const icons = { music: '🎵', party: '💃', fair: '🛍️', food: '🍽️', sports: '⚽', community: '🎓' };
    const categoryLabels = { music: 'Música ao vivo', party: 'Festa / Balada', fair: 'Feira / Exposição', food: 'Gastronomia', sports: 'Esportes', community: 'Comunitário' };
    container.innerHTML = visible.map(item => {
        const eventDate = agendaEventDate(item.event_date);
        const formattedDate = eventDate.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });
        const start = String(item.start_time || '').slice(0, 5);
        const end = item.end_time ? ` – ${String(item.end_time).slice(0, 5)}` : '';
        const entrance = item.admission_type === 'paid' ? `Entrada: R$ ${Number(item.admission_price || 0).toFixed(2).replace('.', ',')}` : 'Entrada gratuita';
        return `<article class="ac-event-card" id="agenda-event-card-${Number(item.id)}">${item.image_url ? `<img src="${escapeAgendaHtml(item.image_url)}" alt="Imagem do evento ${escapeAgendaHtml(item.title)}">` : ''}<div><span style="color:#2e7d32;font-weight:700;">${icons[item.category] || '📅'} ${categoryLabels[item.category] || escapeAgendaHtml(item.category)}${item.repeat_weekly ? ' • Toda semana' : ''}</span><h3 style="margin:7px 0;">${escapeAgendaHtml(item.title)}</h3><div class="ac-event-meta">🗓️ ${escapeAgendaHtml(formattedDate)}<br>📍 ${escapeAgendaHtml(item.venue)} • ${escapeAgendaHtml(item.store_name)}<br>⏰ ${escapeAgendaHtml(start + end)} • 🎟️ ${escapeAgendaHtml(entrance)}</div>${item.highlight ? `<p style="margin:8px 0;color:#b45309;font-weight:700;">✨ ${escapeAgendaHtml(item.highlight)}</p>` : ''}<div class="ac-event-actions"><button type="button" onclick="openAgendaEvent(${Number(item.id)})">Ver detalhes</button><button type="button" onclick="shareAgendaEvent(${Number(item.id)})">💬 Compartilhar</button><select id="agenda-reminder-${Number(item.id)}" aria-label="Antecedência do lembrete"><option value="15">Lembrar 15 min antes</option><option value="60">Lembrar 1 hora antes</option><option value="1440">Lembrar 1 dia antes</option></select><button type="button" onclick="downloadAgendaReminder(${Number(item.id)})">📅 Salvar lembrete</button></div></div></article>`;
    }).join('');
}

function openAgendaEvent(id) {
    const item = agendaEvents.find(event => Number(event.id) === Number(id));
    if (!item) return;
    const date = agendaEventDate(item.event_date).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
    const address = [item.venue, item.store_street, item.store_number, item.store_neighborhood, item.city, item.state].filter(Boolean).join(', ');
    const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
    const phone = String(item.store_phone || '').replace(/[^+\d]/g, '');
    const entrance = item.admission_type === 'paid' ? `R$ ${Number(item.admission_price || 0).toFixed(2).replace('.', ',')}` : 'Gratuita';
    document.getElementById('agenda-event-detail').innerHTML = `${item.image_url ? `<img src="${escapeAgendaHtml(item.image_url)}" alt="${escapeAgendaHtml(item.title)}">` : ''}<h2>${escapeAgendaHtml(item.title)}</h2><p style="color:#64748b;">📅 ${escapeAgendaHtml(date)}<br>⏰ ${escapeAgendaHtml(String(item.start_time).slice(0,5))}${item.end_time ? ` até ${escapeAgendaHtml(String(item.end_time).slice(0,5))}` : ''}<br>📍 ${escapeAgendaHtml(address)}<br>🎟️ Entrada ${escapeAgendaHtml(entrance)}${item.repeat_weekly ? '<br>🔄 Evento semanal' : ''}</p><p style="white-space:pre-line;">${escapeAgendaHtml(item.description || '')}</p>${item.highlight ? `<p><strong>✨ ${escapeAgendaHtml(item.highlight)}</strong></p>` : ''}<div class="ac-event-actions"><a href="${map}" target="_blank" rel="noopener noreferrer">📍 Como chegar</a>${phone ? `<a href="tel:${escapeAgendaHtml(phone)}">📞 Ligar</a>` : ''}<button type="button" onclick="shareAgendaEvent(${Number(item.id)})">💬 Compartilhar</button><button type="button" onclick="downloadAgendaReminder(${Number(item.id)})">📅 Lembrete</button></div>`;
    document.getElementById('agenda-event-modal').style.display = 'flex';
}

function closeAgendaEvent() {
    const modal = document.getElementById('agenda-event-modal');
    if (modal) modal.style.display = 'none';
}

async function shareAgendaEvent(id) {
    const item = agendaEvents.find(event => Number(event.id) === Number(id));
    if (!item) return;
    const date = agendaEventDate(item.event_date).toLocaleDateString('pt-BR');
    const url = new URL(window.location.href);
    url.hash = `agenda-event-${item.id}`;
    const text = `${item.title} • ${date} às ${String(item.start_time).slice(0,5)} • ${item.store_name}, ${item.city}/${item.state}\n${url.href}`;
    if (navigator.share) {
        try { await navigator.share({ title: item.title, text, url: url.href }); } catch (error) {}
    } else {
        window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    }
}

function downloadAgendaReminder(id) {
    const item = agendaEvents.find(event => Number(event.id) === Number(id));
    if (!item) return;
    const date = String(item.event_date).slice(0, 10).replace(/-/g, '');
    const time = String(item.start_time).slice(0, 5).replace(':', '') + '00';
    const start = `${date}T${time}`;
    const alarmMinutes = Number(document.getElementById(`agenda-reminder-${item.id}`)?.value || 15);
    const description = [item.description, item.highlight].filter(Boolean).join(' — ').replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n');
    const ics = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Mercado Local//Agenda//PT-BR','BEGIN:VEVENT',`UID:mercadolocal-event-${item.id}@mercadolocal`,`DTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')}`,`DTSTART:${start}`,`SUMMARY:${item.title.replace(/[,;]/g,' ')}`,`LOCATION:${[item.venue,item.city,item.state].filter(Boolean).join(', ').replace(/[,;]/g,' ')}`,`DESCRIPTION:${description}`,'BEGIN:VALARM',`TRIGGER:-PT${alarmMinutes}M`,'ACTION:DISPLAY','DESCRIPTION:Lembrete de evento','END:VALARM','END:VEVENT','END:VCALENDAR'].join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    link.download = `evento-${item.id}.ics`;
    link.click();
    URL.revokeObjectURL(link.href);
}

// PWA Logic
let deferredPrompt;
const installBtn = document.getElementById('install-btn');
const cityPushConfigPromise = withTimeout(
    fetch(`${API_BASE_URL}/api/notifications/vapid-public-key`).then(async response => {
        if (!response.ok) throw new Error('Não foi possível consultar as configurações dos alertas.');
        return response.json();
    }),
    'O servidor demorou para responder. Tente ativar os alertas novamente.', 10000
).catch(error => ({ enabled: false, publicKey: '', error: error.message }));

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
});

if (installBtn) {
    installBtn.onclick = async () => {
        if (deferredPrompt) {
            deferredPrompt.prompt();
            await deferredPrompt.userChoice.catch(() => null);
            deferredPrompt = null;
            return;
        }
        if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) {
            alert('O Mercado Local já está instalado neste dispositivo.');
        } else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
            alert('Para instalar no iPhone ou iPad, toque em Compartilhar e depois em “Adicionar à Tela de Início”.');
        } else {
            alert('No navegador, abra o menu ⋮ e escolha “Instalar app” ou “Adicionar à tela inicial”.');
        }
    };
}

window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (installBtn) installBtn.textContent = '✅ Mercado Local instalado';
});

function base64UrlToUint8Array(value) {
    const padded = `${value}${'='.repeat((4 - value.length % 4) % 4)}`;
    const binary = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(binary, character => character.charCodeAt(0));
}

async function saveCityPushSubscription(subscription, location) {
    const response = await withTimeout(fetch(`${API_BASE_URL}/api/notifications/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: subscription.toJSON(), city: location.city, state: location.state })
    }), 'O servidor não respondeu ao salvar o dispositivo. Tente novamente.', 12000);
    if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || 'Não foi possível ativar os alertas.');
    }
}

async function refreshCityPushSubscription() {
    const location = getCustomerLocation();
    if (!location || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') return;
    try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (!registration) return;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) await saveCityPushSubscription(subscription, location);
        updateCityNotificationButton();
    } catch (error) {
        console.warn('Não foi possível atualizar a cidade dos alertas:', error.message);
    }
}

async function updateCityNotificationButton() {
    const button = document.getElementById('city-notifications-btn');
    if (!button) return;
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        button.hidden = true;
        return;
    }
    const location = getCustomerLocation();
    try {
        const registration = await navigator.serviceWorker.getRegistration();
        if (!registration) {
            button.textContent = '🔔 Ativar alertas';
            return;
        }
        const subscription = await registration.pushManager.getSubscription();
        button.textContent = subscription && location ? '🔔 Alertas ativos' : '🔔 Ativar alertas';
        button.title = subscription && location ? `Notificações de ${location.city}/${location.state} — clique para desativar` : 'Ativar notificações da cidade selecionada pelo CEP';
    } catch (error) {
        button.textContent = '🔔 Ativar alertas';
    }
}

function setCityNotificationStatus(message, success = false) {
    const status = document.getElementById('city-notifications-status');
    if (!status) return;
    status.textContent = message;
    status.style.color = success ? '#166534' : '#b45309';
}

async function toggleCityNotifications() {
    const button = document.getElementById('city-notifications-btn');
    const location = getCustomerLocation();
    if (!location) {
        setCityNotificationStatus('Informe seu CEP para escolher a cidade dos alertas.');
        openLocationModal();
        return;
    }
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        setCityNotificationStatus('Este navegador/dispositivo não oferece notificações push.');
        return;
    }
    try {
        if (button) button.disabled = true;
        setCityNotificationStatus(Notification.permission === 'granted' ? 'Permissão já concedida. Preparando a inscrição...' : 'Solicitando permissão do navegador...');
        let permission = Notification.permission;
        // Request permission directly from the click handler before awaiting the service worker.
        if (permission === 'default') {
            permission = await withTimeout(Notification.requestPermission(), 'O navegador não respondeu ao pedido de permissão. Confira se o site pode enviar notificações.', 45000);
        }
        if (permission !== 'granted') throw new Error('Permissão não concedida. Verifique as configurações de notificações do navegador.');

        setCityNotificationStatus('Conferindo configuração dos alertas...');
        const keyData = await cityPushConfigPromise;
        if (keyData.error) throw new Error(keyData.error);
        if (!keyData.enabled || !keyData.publicKey) {
            throw new Error('Os alertas ainda não foram configurados no servidor.');
        }
        setCityNotificationStatus('Conectando ao serviço de notificações...');
        let registration = await withTimeout(navigator.serviceWorker.getRegistration(), 'Não foi possível consultar o registro do app.', 5000);
        if (!registration) registration = await withTimeout(
            navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }),
            'Não foi possível registrar o app neste navegador. Abra o site por HTTPS e tente novamente.'
        );
        if (!registration.active) registration = await withTimeout(
            navigator.serviceWorker.ready,
            'O app ainda não terminou de carregar. Feche e abra a página e tente novamente.'
        );
        let subscription = await withTimeout(registration.pushManager.getSubscription(), 'O navegador demorou para consultar as notificações. Tente novamente.');
        if (subscription) {
            const response = await withTimeout(fetch(`${API_BASE_URL}/api/notifications/subscribe`, {
                method: 'DELETE', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ endpoint: subscription.endpoint })
            }), 'O servidor não respondeu ao desativar os alertas.', 12000);
            if (!response.ok) throw new Error('Não foi possível desativar os alertas.');
            await subscription.unsubscribe();
            setCityNotificationStatus('Alertas desativados.');
            await updateCityNotificationButton();
            return;
        }

        setCityNotificationStatus('Registrando este dispositivo...');
        subscription = await withTimeout(registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: base64UrlToUint8Array(keyData.publicKey)
        }), 'O navegador não concluiu a inscrição. Confira as permissões e tente novamente.', 20000);
        await saveCityPushSubscription(subscription, location);
        await updateCityNotificationButton();
        setCityNotificationStatus(`Alertas ativos para ${location.city}/${location.state}.`, true);
    } catch (error) {
        setCityNotificationStatus(error.message || 'Não foi possível ativar os alertas.');
        updateCityNotificationButton();
    } finally {
        if (button) button.disabled = false;
    }
}

window.addEventListener('load', () => {
    updateCityNotificationButton();
    refreshCityPushSubscription();
});

function shareSearchResults() {
    const term = document.getElementById('product').value;
    const url = window.location.href;
    
    if (navigator.share) {
        navigator.share({
            title: `Preços para ${term} - Mercado Local`,
            text: `Encontrei os melhores preços de ${term} no Mercado Local! Confira aqui:`,
            url: url
        }).catch(console.error);
    } else {
        const temp = document.createElement('input');
        document.body.appendChild(temp);
        temp.value = url;
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
        alert('Link dos resultados copiado! 🚀');
    }
}

function sharePlatform() {
    const url = window.location.origin;
    const title = "Mercado Local - Compare e Economize!";
    const text = "Ei! Já conhece o Mercado Local? É muito fácil comparar preços de vários supermercados e lojas da nossa região em um só lugar. Economize tempo e dinheiro:";

    if (navigator.share) {
        navigator.share({
            title: title,
            text: text,
            url: url
        }).catch(console.error);
    } else {
        const temp = document.createElement('input');
        document.body.appendChild(temp);
        temp.value = url;
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
        alert('Link da plataforma copiado para você compartilhar! 🚀');
    }
}


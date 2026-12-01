require('dotenv').config();
// server.js - Backend for Mercado 
const express = require('express');
const path = require('path');
const cors = require('cors');
const bodyParser = require('body-parser');
const { Pool } = require('pg');
const fetch = require('node-fetch');
const { sendCityPush, isSupportedPushEndpoint } = require('./push_notifications');

const fs = require('fs');
const crypto = require('crypto');

const app = express();

// Configuração de CORS
app.use(cors());
app.use(bodyParser.json());
app.use('/uploads', express.static('uploads'));
// Serve arquivos estáticos 
app.use(express.static(__dirname));

// Rotas explícitas para garantir funcionamento no Vercel
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

function escapeSvgText(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function getNotificationBrand(city, allCities) {
    const cleanCity = String(city || '').trim();
    return allCities || !cleanCity ? 'Mercado Local' : `${cleanCity} Conecta`;
}

app.get('/api/notification-brand.svg', (req, res) => {
    const brand = escapeSvgText(getNotificationBrand(req.query.city, req.query.all_cities === '1'));
    res.set('Content-Type', 'image/svg+xml');
    res.set('Cache-Control', 'public, max-age=3600');
    res.send(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" role="img" aria-label="${brand}">
  <rect width="512" height="512" rx="112" fill="#388e3c"/>
  <g transform="translate(256 250)">
    <path d="M-12-142C-55-132-78-94-72-50" fill="none" stroke="#58a63c" stroke-width="18" stroke-linecap="round"/>
    <path d="M-12-142C-12-101 12-78 58-62" fill="none" stroke="#58a63c" stroke-width="18" stroke-linecap="round"/>
    <path d="M-12-142C-35-112-30-84 0-58" fill="none" stroke="#58a63c" stroke-width="18" stroke-linecap="round"/>
    <path d="M-12-142C-2-106 42-88 82-92" fill="none" stroke="#58a63c" stroke-width="18" stroke-linecap="round"/>
    <ellipse cx="0" cy="46" rx="118" ry="148" fill="#f6c453"/>
    <path d="M-92-42l184 176M-118 20l236 90M-118 74l216-8M92-42l-184 176M118 20l-236 90M118 74l-216-8" fill="none" stroke="#8f6b25" stroke-width="18" stroke-linecap="round"/>
  </g>
  <rect x="26" y="402" width="460" height="78" rx="28" fill="#ffffff"/>
  <text x="256" y="452" text-anchor="middle" font-family="Arial,sans-serif" font-size="${brand.length > 24 ? 27 : 34}" font-weight="700" fill="#2e7d32">${brand}</text>
</svg>`);
});

app.get('/api/notification-event-banner.svg', (req, res) => {
    const brand = escapeSvgText(getNotificationBrand(req.query.city, req.query.all_cities === '1'));
    const platformEvent = req.query.all_cities === '1';
    const subtitle = platformEvent ? 'Novidade da plataforma Mercado Local' : 'Evento municipal da sua cidade';
    const footer = platformEvent ? 'Festas, feiras e novidades para todas as cidades' : 'Festa, feira e novidades perto de você';
    res.set('Content-Type', 'image/svg+xml');
    res.set('Cache-Control', 'public, max-age=3600');
    res.send(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="480" viewBox="0 0 1200 480" role="img" aria-label="${brand}">
  <rect width="1200" height="480" rx="40" fill="#f8fafc"/>
  <path d="M0 40a40 40 0 0 1 40-40h12v480H40a40 40 0 0 1-40-40z" fill="#388e3c"/>
  <g transform="translate(257 240)">
    <path d="M0-150C-68-122-86-66-72-24" fill="none" stroke="#58a63c" stroke-width="22" stroke-linecap="round"/>
    <path d="M0-150C8-102 58-76 98-56" fill="none" stroke="#58a63c" stroke-width="22" stroke-linecap="round"/>
    <path d="M0-150C-28-94-14-54 18-20" fill="none" stroke="#58a63c" stroke-width="22" stroke-linecap="round"/>
    <ellipse cx="0" cy="55" rx="112" ry="142" fill="#f6c453"/>
    <path d="M-92-38l184 186M-112 28l224 86M92-38l-184 186M112 28l-224 86" fill="none" stroke="#8f6b25" stroke-width="17" stroke-linecap="round"/>
  </g>
  <text x="500" y="205" fill="#388e3c" font-family="Arial,sans-serif" font-size="${brand.length > 24 ? 60 : 72}" font-weight="700">${brand}</text>
  <text x="504" y="280" fill="#475569" font-family="Arial,sans-serif" font-size="38">${subtitle}</text>
  <path d="M504 328h560" stroke="#dbe7dc" stroke-width="4" stroke-linecap="round"/>
  <text x="504" y="382" fill="#64748b" font-family="Arial,sans-serif" font-size="30">${footer}</text>
</svg>`);
});

app.get('/admin.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'admin.html'));
});

app.get('/dashboard.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'dashboard.html'));
});
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));



// PostgreSQL connection pool Configuration
const connectionString = process.env.DATABASE_URL;

let config;

// Se DATABASE_URL estiver presente e NÃO estivermos forçando o uso do local, usa a URL completa
// NOTE: Em alguns ambientes locais, o DATABASE_URL pode estar presente no .env para backup.
// Aqui, verificamos se estamos em produção ou se o usuário explicitamente quer usar o banco remoto.
if (connectionString && (process.env.NODE_ENV === 'production' || process.env.FORCE_REMOTE_DB === 'true')) {
  console.log('--- USANDO BANCO DE DADOS REMOTO (NEON/RENDER) ---');
  config = {
    connectionString: connectionString,
    ssl: {
      rejectUnauthorized: false 
    }
  };
} else {
  console.log('--- USANDO BANCO DE DADOS LOCAL (POSTGRESQL) ---');
  config = {
    user: process.env.DB_USER || 'postgres',
    host: process.env.DB_HOST || 'localhost',
    database: process.env.DB_NAME || 'PRECO_FACIL',
    password: process.env.DB_PASSWORD || 'ADMIN123',
    port: process.env.DB_PORT || 5432,
  };
}

const pool = new Pool(config);

// Middleware de proteção administrativa
// Substitua TODA a função requireAdminSecret por esta:
const requireAdminSecret = (req, res, next) => {
    // Pegamos a chave que vem do seu site no Vercel
    const clientKey = req.headers['x-admin-key'];
    const serverKey = process.env.ADMIN_SECRET_KEY;

    // Comparação simples e direta
    if (clientKey && serverKey && clientKey === serverKey) {
        return next();
    }

    // Se der erro, ele vai imprimir no log do Render exatamente o que recebeu
    console.error(`Bloqueado: Recebi '${clientKey}', mas a chave no Render é '${serverKey}'`);
    res.status(403).json({ error: 'Chave de administrador inválida.' });
};
// --- Simple HMAC token helpers (lightweight JWT-like) ---
const TOKEN_TTL_SECONDS = 60 * 60; // 1 hora
function signAdminToken(payload) {
    const secret = process.env.ADMIN_JWT_SECRET || process.env.ADMIN_SECRET_KEY || 'dev-secret';
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Object.assign({}, payload, { iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS });
    const payloadB = Buffer.from(JSON.stringify(body)).toString('base64url');
    const signature = crypto.createHmac('sha256', secret).update(`${header}.${payloadB}`).digest('base64url');
    return `${header}.${payloadB}.${signature}`;
}

function verifyAdminToken(token) {
    const secret = process.env.ADMIN_JWT_SECRET || process.env.ADMIN_SECRET_KEY || 'dev-secret';
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Token inválido');
    const [headerB, payloadB, sig] = parts;
    const expected = crypto.createHmac('sha256', secret).update(`${headerB}.${payloadB}`).digest('base64url');
    if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) throw new Error('Assinatura inválida');
    const payload = JSON.parse(Buffer.from(payloadB, 'base64url').toString('utf8'));
    if (payload.exp && Math.floor(Date.now() / 1000) > payload.exp) throw new Error('Token expirado');
    return payload;
}

// FUNÇÃO PARA INICIALIZAR E GARANTIR A ESTRUTURA DO BANCO DE DADOS
async function initializeDatabase() {
    try {
        console.log("Iniciando a verificação e criação do esquema do banco de dados...");

        // --- 1. GARANTIR EXTENSÕES --- (Comentado para evitar erros em DBs sem permissão de SUPERUSER)
        // await pool.query('CREATE EXTENSION IF NOT EXISTS unaccent;').catch(e => console.error('Erro extensão:', e.message));
        // await pool.query('CREATE EXTENSION IF NOT EXISTS pg_trgm;').catch(e => console.error('Erro extensão:', e.message));

        // --- 2. CRIAR TABELAS BASE (SEM DEPENDÊNCIA DE FK) ---
        
        // 2.1 STORES (Necessário para PRICES)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS stores (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) UNIQUE NOT NULL,
                password VARCHAR(255) NOT NULL,
                logo_url TEXT,
                rating NUMERIC(2, 1) DEFAULT 5.0,
                is_blocked BOOLEAN DEFAULT FALSE
            );
        `).catch(e => console.error('Erro ao criar tabela stores:', e.message));

        // 2.2 PRODUCTS (Necessário para PRICES)
        await pool.query(`
            CREATE TABLE IF NOT EXISTS products (
                id SERIAL PRIMARY KEY,
                name VARCHAR(255) UNIQUE NOT NULL
            );
        `).catch(e => console.error('Erro ao criar tabela products:', e.message));

        // 2.3 OUTRAS TABELAS INDEPENDENTES
        await pool.query(`
            CREATE TABLE IF NOT EXISTS search_history (
                term TEXT PRIMARY KEY,
                count INTEGER DEFAULT 1
            );
        `).catch(e => console.error('Erro ao criar tabela search_history:', e.message));

        await pool.query(`
            CREATE TABLE IF NOT EXISTS site_stats (
                stat_key VARCHAR(255) PRIMARY KEY,
                stat_value BIGINT DEFAULT 0
            );
        `).catch(e => console.error('Erro ao criar tabela site_stats:', e.message));

        await pool.query(`
            CREATE TABLE IF NOT EXISTS global_banners (
                id SERIAL PRIMARY KEY,
                image_url TEXT NOT NULL,
                link_url TEXT,
                title TEXT,
                is_active BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `).catch(e => console.error('Erro ao criar tabela global_banners:', e.message));

        await pool.query(`
            CREATE TABLE IF NOT EXISTS home_seed_slides (
                id SERIAL PRIMARY KEY,
                slide_key VARCHAR(80) UNIQUE NOT NULL,
                title TEXT NOT NULL,
                body TEXT NOT NULL DEFAULT '',
                attribution TEXT DEFAULT '',
                background_color VARCHAR(7) NOT NULL DEFAULT '#ffebee',
                border_color VARCHAR(7) NOT NULL DEFAULT '#c62828',
                position INTEGER NOT NULL DEFAULT 0,
                is_active BOOLEAN NOT NULL DEFAULT TRUE
            );
        `).catch(e => console.error('Erro ao criar tabela home_seed_slides:', e.message));
        await pool.query(`
            INSERT INTO home_seed_slides (slide_key, title, body, attribution, background_color, border_color, position)
            VALUES
                ('pharmacy', '🔴 FARMÁCIA DE PLANTÃO HOJE — {{cidade}}', E'[Nome da Farmácia] • Aberto agora até às 22h\\n📍 Endereço local • 📞 Telefone', '— Mercado Local · Edição {{cidade}}', '#ffebee', '#c62828', 1),
                ('promotion', '🔥 PROMOÇÃO DE HOJE — em {{cidade}}', E'[Estabelecimento]: [Oferta] por R$ [valor]\\n✅ Válido hoje em {{cidade}}', '— Mercado Local', '#fff3e0', '#e65100', 2),
                ('events', '🎉 O QUE FAZER HOJE EM {{cidade}}', E'[Evento] às 21h • [Local]\\n📍 Ponto de referência', '— Mercado Local · Edição {{cidade}}', '#e8f5e9', '#2e7d32', 3),
                ('system', '🌐 UM SISTEMA, VÁRIAS CIDADES', 'O Mercado Local reconhece sua cidade pelo CEP e mostra sempre o que está acontecendo perto de você.', 'Seja bem-vindo ao seu lugar. Edição: {{cidade}} Conecta 📍🤝🌐', '#e3f2fd', '#1565c0', 4)
            ON CONFLICT (slide_key) DO NOTHING;
        `).catch(e => console.error('Erro ao criar slides iniciais do carrossel:', e.message));
        await pool.query(`
            CREATE TABLE IF NOT EXISTS home_city_slides (
                id SERIAL PRIMARY KEY,
                slide_key VARCHAR(80) NOT NULL REFERENCES home_seed_slides(slide_key) ON DELETE CASCADE,
                city TEXT NOT NULL,
                state VARCHAR(2) NOT NULL,
                title TEXT NOT NULL,
                body TEXT NOT NULL DEFAULT '',
                attribution TEXT DEFAULT '',
                background_color VARCHAR(7) NOT NULL DEFAULT '#ffebee',
                border_color VARCHAR(7) NOT NULL DEFAULT '#c62828',
                is_active BOOLEAN NOT NULL DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `).catch(e => console.error('Erro ao criar edições locais do carrossel:', e.message));

        await pool.query(`
            CREATE TABLE IF NOT EXISTS events (
                id SERIAL PRIMARY KEY,
                store_id INTEGER REFERENCES stores(id) ON DELETE CASCADE,
                city TEXT,
                state VARCHAR(2),
                title TEXT NOT NULL,
                category VARCHAR(40) NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                event_date DATE NOT NULL,
                start_time TIME NOT NULL,
                end_time TIME,
                venue TEXT NOT NULL,
                admission_type VARCHAR(20) NOT NULL DEFAULT 'free',
                admission_price NUMERIC(10,2),
                highlight TEXT DEFAULT '',
                image_url TEXT DEFAULT '',
                repeat_weekly BOOLEAN NOT NULL DEFAULT FALSE,
                catalog_only BOOLEAN NOT NULL DEFAULT FALSE,
                all_cities BOOLEAN NOT NULL DEFAULT FALSE,
                status VARCHAR(20) NOT NULL DEFAULT 'pending',
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                CONSTRAINT events_status_check CHECK (status IN ('pending','approved','rejected','cancelled')),
                CONSTRAINT events_admission_check CHECK (admission_type IN ('free','paid'))
            );
            CREATE INDEX IF NOT EXISTS events_city_status_date_idx ON events (status, event_date);
            CREATE INDEX IF NOT EXISTS events_store_id_idx ON events (store_id);
        `).catch(e => console.error('Erro ao criar tabela de eventos:', e.message));
        await pool.query('ALTER TABLE events ADD COLUMN IF NOT EXISTS catalog_only BOOLEAN NOT NULL DEFAULT FALSE')
            .catch(e => console.error('Erro ao atualizar escopo dos eventos:', e.message));
        await pool.query('ALTER TABLE events ADD COLUMN IF NOT EXISTS all_cities BOOLEAN NOT NULL DEFAULT FALSE')
            .catch(e => console.error('Erro ao atualizar alcance dos eventos:', e.message));
        await pool.query('ALTER TABLE events ALTER COLUMN store_id DROP NOT NULL; ALTER TABLE events ADD COLUMN IF NOT EXISTS city TEXT; ALTER TABLE events ADD COLUMN IF NOT EXISTS state VARCHAR(2)')
            .catch(e => console.error('Erro ao permitir eventos sem lojista:', e.message));
        await pool.query(`
            CREATE TABLE IF NOT EXISTS push_subscriptions (
                id SERIAL PRIMARY KEY,
                endpoint TEXT UNIQUE NOT NULL,
                p256dh TEXT NOT NULL,
                auth TEXT NOT NULL,
                city TEXT NOT NULL,
                state VARCHAR(2) NOT NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
        `).catch(e => console.error('Erro ao criar inscrições de notificações:', e.message));

        
        await pool.query(`
            CREATE TABLE IF NOT EXISTS leads (
                id SERIAL PRIMARY KEY,
                store_id INTEGER REFERENCES stores(id) ON DELETE CASCADE,
                customer_name TEXT,
                customer_phone TEXT,
                address TEXT,
                access_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `).catch(e => console.error('Erro ao criar tabela leads:', e.message));

        // --- 2.5 MIGRAÇÕES DE COLUNAS (DESTAQUES E MÉTRICAS) ---
        await pool.query('ALTER TABLE stores ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT FALSE;').catch(e => {});
        await pool.query('ALTER TABLE stores ADD COLUMN IF NOT EXISTS banner_url TEXT;').catch(e => {});
        await pool.query('ALTER TABLE stores ADD COLUMN IF NOT EXISTS whatsapp_clicks INTEGER DEFAULT 0; ALTER TABLE stores ADD COLUMN IF NOT EXISTS external_url TEXT;').catch(e => {});
        await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS address TEXT;').catch(e => {});
        await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS neighborhood TEXT;').catch(e => {});
        await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS promo_optin BOOLEAN DEFAULT FALSE;').catch(e => {});
        await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS interests TEXT;').catch(e => {});
        await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS cep TEXT;').catch(e => {});
        await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS city TEXT;').catch(e => {});
        await pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS state TEXT;').catch(e => {});
        
        console.log("Tabelas base (stores, products, history, stats) criadas.");

        // --- 3. CRIAR TABELAS COM DEPENDÊNCIA DE FK (prices) ---
        // DEVE AGUARDAR STORES E PRODUCTS
        await pool.query(`
            CREATE TABLE IF NOT EXISTS prices (
                store_id INTEGER REFERENCES stores(id) ON DELETE CASCADE,
                product_id INTEGER REFERENCES products(id) ON DELETE CASCADE,
                price NUMERIC NOT NULL,
                image_url TEXT,
                PRIMARY KEY (store_id, product_id)
            );
        `);
        console.log("Tabela prices criada.");

        // --- 4. EXECUTAR ALTER TABLES ---
        // Agora que as tabelas existem, podemos adicionar colunas (como lat/lon e promoções)

        // Stores
        await pool.query(`
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS lat FLOAT DEFAULT 0.0;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS lon FLOAT DEFAULT 0.0;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS cep TEXT;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS city TEXT;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS state TEXT;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS street TEXT;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS number TEXT;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS neighborhood TEXT;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS phone TEXT;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS banner_url TEXT;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS is_featured BOOLEAN DEFAULT FALSE;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS whatsapp_clicks INTEGER DEFAULT 0;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS opening_hours TEXT;
            ALTER TABLE stores ADD COLUMN IF NOT EXISTS poster_message TEXT;
        `);
        // Products
        await pool.query(`
            ALTER TABLE products ADD COLUMN IF NOT EXISTS category TEXT;
        `);
        // Prices
        await pool.query(`
            ALTER TABLE prices ADD COLUMN IF NOT EXISTS promo_price NUMERIC;
            ALTER TABLE prices ADD COLUMN IF NOT EXISTS promo_expires_at TIMESTAMP;
        `);
        
        // Correção pontual, se necessário
        await pool.query('ALTER TABLE stores ALTER COLUMN lng DROP NOT NULL').catch(() => {});

        console.log("ALTER TABLEs executados com sucesso. O esquema está pronto.");

    } catch (e) {
        console.error('AVISO NA INICIALIZAÇÃO DO BANCO DE DADOS (Não fatal):', e);
        // Não mata o processo para permitir que o Vercel sirva os arquivos estáticos
    }
}

// Endpoint: GET /api/store/:id
app.get('/api/store/:id', async (req, res) => {
    const { id } = req.params;
    const { city, state } = req.query;
    const merchantView = req.query.merchant === '1';
    if (!merchantView && (!city || !String(city).trim() || !state || !String(state).trim())) {
        return res.status(400).json({ error: 'CUSTOMER_CITY_REQUIRED' });
    }
    try {
        const client = await pool.connect();
        const result = merchantView
            ? await client.query('SELECT id, name, logo_url, banner_url, cep, city, state, street, number, neighborhood, poster_message, phone, whatsapp_clicks, external_url, opening_hours FROM stores WHERE id = $1', [id])
            : await client.query(
                `SELECT id, name, logo_url, banner_url, cep, city, state, street, number, neighborhood, poster_message, phone, whatsapp_clicks, external_url, opening_hours
                 FROM stores WHERE id = $1 AND unaccent(lower(city)) = unaccent(lower($2)) AND lower(state) = lower($3)`,
                [id, String(city).trim(), String(state).trim()]
            );
        client.release();
        if (result.rows.length > 0) {
            res.json(result.rows[0]);
        } else {
            res.status(404).json({ error: 'STORE_NOT_IN_CUSTOMER_CITY' });
        }
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: POST /api/store/:id/track_whatsapp
app.post('/api/store/:id/track_whatsapp', async (req, res) => {
    const { id } = req.params;
    try {
        const client = await pool.connect();
        await client.query('UPDATE stores SET whatsapp_clicks = whatsapp_clicks + 1 WHERE id = $1', [id]);
        client.release();
        res.json({ success: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: GET /api/stores
app.get('/api/stores', async (req, res) => {
    const { city, state } = req.query;
    try {
        const client = await pool.connect();
        let queryStr = `
            SELECT s.id, s.name, s.logo_url, s.banner_url, s.is_blocked, s.is_featured, s.whatsapp_clicks, s.external_url, s.city, s.state,
            EXISTS (
                SELECT 1 FROM prices p 
                WHERE p.store_id = s.id 
                AND p.promo_price IS NOT NULL 
                AND p.promo_expires_at > NOW()
            ) as has_promo
            FROM stores s 
            WHERE 1=1
        `;
        const queryParams = [];
        let paramIdx = 1;

        if (city) {
            queryStr += ` AND unaccent(lower(s.city)) = unaccent(lower($${paramIdx++}))`;
            queryParams.push(city);
        }
        if (state) {
            queryStr += ` AND lower(s.state) = lower($${paramIdx++})`;
            queryParams.push(state);
        }

        queryStr += ` ORDER BY s.is_featured DESC, s.name`;

        const result = await client.query(queryStr, queryParams);
        client.release();
        res.json(result.rows);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: POST /api/login
app.post('/api/login', async (req, res) => {
    const { id, password } = req.body;
    try {
        const client = await pool.connect();
        const result = await client.query('SELECT id, name, is_blocked, logo_url FROM stores WHERE id = $1 AND password = $2', [id, password]);
        client.release();
        if (result.rows.length > 0) {
            if (result.rows[0].is_blocked) {
                return res.status(403).json({ error: 'Acesso negado: Esta conta está bloqueada.' });
            }
            res.json(result.rows[0]);
        } else {
            res.status(401).json({ error: 'Credenciais inválidas' });
        }
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: GET /api/merchant/products?store_id=...
// ROTA PARA SALVAR PRODUTO (Recebe JSON do Supabase)
function normalizeProductName(name) {
    return String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR');
}

function cleanProductPrice(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = parseFloat(String(value).replace(',', '.').trim());
    return Number.isNaN(number) ? null : number;
}

function resolvePromoExpiration(promoPrice, rawExpiration) {
    if (promoPrice === null) return null;
    if (!rawExpiration) return new Date(Date.now() + 24 * 60 * 60 * 1000);

    const expiration = String(rawExpiration).trim();
    const normalizedExpiration = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(expiration)
        ? `${expiration}-03:00`
        : expiration;
    const parsedExpiration = new Date(normalizedExpiration);
    return !Number.isNaN(parsedExpiration.getTime())
        ? parsedExpiration
        : new Date(Date.now() + 24 * 60 * 60 * 1000);
}

async function notifyProductPromotion(storeId, productId, name, promoPrice, promoExpires) {
    if (promoPrice === null || !promoExpires || promoExpires <= new Date()) return;
    try {
        const storeLocation = await pool.query('SELECT city, state FROM stores WHERE id = $1', [storeId]);
        if (!storeLocation.rows.length) return;
        const { city, state } = storeLocation.rows[0];
        await sendCityPush(pool, {
            city, state,
            notification: {
                title: `🔥 Promoção relâmpago em ${city}`,
                body: `${name}: R$ ${Number(promoPrice).toFixed(2).replace('.', ',')}`,
                url: `/store_profile.html?id=${encodeURIComponent(storeId)}`,
                tag: `promo-${storeId}-${productId}`
            }
        });
    } catch (pushError) {
        console.error('Promoção salva, mas não foi possível notificar:', pushError.message);
    }
}

app.post('/api/products', async (req, res) => {
    let { name, price, category, image_url, store_id, promo_price, promo_expires_at } = req.body;
    name = typeof name === 'string' ? name.trim() : '';
    store_id = Number(store_id);

    if (!name || name.length > 255 || price === null || price === undefined || price === '' || !category || !Number.isSafeInteger(store_id) || store_id <= 0) {
        return res.status(400).json({ error: 'Todos os campos obrigatórios devem ser preenchidos: nome, preço, categoria e ID da loja.' });
    }

    const finalPrice = cleanProductPrice(price);
    let finalPromoPrice = cleanProductPrice(promo_price);

    if (finalPrice === null) {
        return res.status(400).json({ error: 'O preço informado é inválido.' });
    }

    // Regra: Se o preço promocional for maior ou igual ao normal, cancela a promoção
    if (finalPromoPrice !== null && finalPromoPrice >= finalPrice) {
        finalPromoPrice = null;
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const normalizedName = normalizeProductName(name);
        await client.query('SELECT pg_advisory_xact_lock($1::integer, hashtext($2))', [store_id, normalizedName]);
        const storeProducts = await client.query(
            `SELECT p.name
             FROM products p
             JOIN prices pr ON pr.product_id = p.id
             WHERE pr.store_id = $1`,
            [store_id]
        );
        if (storeProducts.rows.some(product => normalizeProductName(product.name) === normalizedName)) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: 'Este produto já está cadastrado nesta loja. Edite o produto existente.' });
        }

        // Etapa 1: Insere ou atualiza o produto e retorna o ID de forma atômica.
        // Se o produto já existe (com base no 'name'), atualiza a categoria para garantir que esteja sempre a mais recente.
        const productResult = await client.query(
            `INSERT INTO products (name, category) 
             VALUES ($1, $2) 
             ON CONFLICT (name) 
             DO UPDATE SET category = EXCLUDED.category 
             RETURNING id`,
            [name, category]
        );
        
        const productId = productResult.rows[0].id;

        // Etapa 2: Insere ou atualiza o preço na tabela `prices`.
        const promoExpires = resolvePromoExpiration(finalPromoPrice, promo_expires_at);
        
        const upsertPriceQuery = `
            INSERT INTO prices (store_id, product_id, price, image_url, promo_price, promo_expires_at, is_highlighted)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (store_id, product_id)
            DO UPDATE SET
                price = EXCLUDED.price,
                image_url = EXCLUDED.image_url,
                is_highlighted = EXCLUDED.is_highlighted,
                promo_price = EXCLUDED.promo_price,
                promo_expires_at = EXCLUDED.promo_expires_at;
        `;
        await client.query(upsertPriceQuery, [store_id, productId, finalPrice, image_url, finalPromoPrice, promoExpires, req.body.is_highlighted || false]);

        await client.query('COMMIT');
        await notifyProductPromotion(store_id, productId, name, finalPromoPrice, promoExpires);
        res.status(201).json({ success: true, message: 'Produto salvo com sucesso!' });

    } catch (e) {
        await client.query('ROLLBACK');
        console.error("Erro detalhado na transação ao salvar produto:", e);
        res.status(500).json({ 
            error: "Erro no servidor ao salvar produto.",
            details: e.message 
        });
    } finally {
        client.release();
    }
});

app.put('/api/products/:productId', async (req, res) => {
    const productId = Number(req.params.productId);
    const storeId = Number(req.body?.store_id);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const { price, category, image_url, promo_price, promo_expires_at } = req.body || {};

    if (!Number.isSafeInteger(productId) || productId <= 0 || !Number.isSafeInteger(storeId) || storeId <= 0 ||
        !name || name.length > 255 || price === null || price === undefined || price === '' || !category) {
        return res.status(400).json({ error: 'Nome, preço, categoria, loja e produto válidos são obrigatórios.' });
    }

    const finalPrice = cleanProductPrice(price);
    let finalPromoPrice = cleanProductPrice(promo_price);
    if (finalPrice === null) return res.status(400).json({ error: 'O preço informado é inválido.' });
    if (finalPromoPrice !== null && finalPromoPrice >= finalPrice) finalPromoPrice = null;
    const promoExpires = resolvePromoExpiration(finalPromoPrice, promo_expires_at);

    let client;
    let transactionStarted = false;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        transactionStarted = true;

        const currentPrice = await client.query(
            'SELECT 1 FROM prices WHERE store_id = $1 AND product_id = $2 FOR UPDATE',
            [storeId, productId]
        );
        if (!currentPrice.rowCount) {
            await client.query('ROLLBACK');
            transactionStarted = false;
            return res.status(404).json({ error: 'Este produto não está cadastrado nesta loja.' });
        }

        const normalizedName = normalizeProductName(name);
        await client.query('SELECT pg_advisory_xact_lock($1::integer, hashtext($2))', [storeId, normalizedName]);
        const otherStoreProducts = await client.query(
            `SELECT p.id, p.name
             FROM products p
             JOIN prices pr ON pr.product_id = p.id
             WHERE pr.store_id = $1 AND p.id <> $2`,
            [storeId, productId]
        );
        if (otherStoreProducts.rows.some(product => normalizeProductName(product.name) === normalizedName)) {
            await client.query('ROLLBACK');
            transactionStarted = false;
            return res.status(409).json({ error: 'Outro produto com esse nome já está cadastrado nesta loja.' });
        }

        // Product names are shared in the catalog; relink only this store's price row.
        const productResult = await client.query(
            `INSERT INTO products (name, category)
             VALUES ($1, $2)
            ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
             RETURNING id`,
            [name, category]
        );
        const updatedProductId = productResult.rows[0].id;
        const priceResult = await client.query(
            `UPDATE prices
             SET product_id = $1, price = $2, image_url = $3, promo_price = $4, promo_expires_at = $5
             WHERE store_id = $6 AND product_id = $7`,
            [updatedProductId, finalPrice, image_url || null, finalPromoPrice, promoExpires, storeId, productId]
        );
        if (!priceResult.rowCount) {
            await client.query('ROLLBACK');
            transactionStarted = false;
            return res.status(404).json({ error: 'Este produto não está cadastrado nesta loja.' });
        }

        if (updatedProductId !== productId) {
            await client.query(
                `DELETE FROM products p
                 WHERE p.id = $1
                 AND NOT EXISTS (SELECT 1 FROM prices pr WHERE pr.product_id = p.id)`,
                [productId]
            );
        }

        await client.query('COMMIT');
        transactionStarted = false;
        await notifyProductPromotion(storeId, updatedProductId, name, finalPromoPrice, promoExpires);
        return res.json({ success: true, message: 'Produto atualizado com sucesso!' });
    } catch (error) {
        if (client && transactionStarted) await client.query('ROLLBACK');
        if (error.code === '23505') {
            return res.status(409).json({ error: 'Outro produto com esse nome já está cadastrado nesta loja.' });
        }
        console.error('Erro ao atualizar produto do lojista:', error);
        return res.status(500).json({ error: 'Erro no servidor ao atualizar o produto.', details: error.message });
    } finally {
        if (client) client.release();
    }
});

app.get('/api/merchant/products', async (req, res) => {
    const { store_id, page, limit } = req.query;
    if (!store_id) {
        return res.status(400).json({ error: 'O ID da loja é obrigatório.' });
    }

    const pageNum = parseInt(page) || 1;
    const limitNum = parseInt(limit) || 20;
    const offset = (pageNum - 1) * limitNum;

    try {
        const client = await pool.connect();
        const result = await client.query(
            `SELECT 
                p.id, 
                p.name, 
                p.category,
                pr.price, 
                pr.promo_price,
                pr.promo_expires_at,
                pr.image_url,
                pr.is_highlighted
             FROM products p
             JOIN prices pr ON p.id = pr.product_id
             WHERE pr.store_id = $1
             ORDER BY p.name ASC
             LIMIT $2 OFFSET $3`,
            [store_id, limitNum, offset]
        );
        client.release();
        res.json(result.rows);
    } catch (e) {
        console.error("Erro detalhado ao buscar produtos do comerciante:", e);
        res.status(500).json({ 
            error: "Erro ao buscar produtos no servidor.",
            details: e.message
        });
    }
});

app.post('/api/delete-product', async (req, res) => {
    const { productId, store_id } = req.body;

    if (!productId || !store_id) {
        return res.status(400).json({ error: 'O ID do produto e o ID da loja são obrigatórios.' });
    }

    try {
        const client = await pool.connect();
        const result = await client.query(
            'DELETE FROM prices WHERE product_id = $1 AND store_id = $2',
            [productId, store_id]
        );
        client.release();

        if (result.rowCount > 0) {
            res.status(200).json({ success: true, message: 'Produto excluído com sucesso.' });
        } else {
            res.status(404).json({ error: 'Produto não encontrado para esta loja.' });
        }
    } catch (e) {
        console.error("Erro ao excluir produto:", e);
        res.status(500).json({ error: 'Erro no servidor ao tentar excluir o produto.' });
    }
});

app.patch('/api/merchant/product/highlight', async (req, res) => {
    const { store_id, product_id, is_highlighted } = req.body;
    try {
        const client = await pool.connect();
        await client.query('UPDATE prices SET is_highlighted = $1 WHERE store_id = $2 AND product_id = $3', [is_highlighted, store_id, product_id]);
        client.release();
        res.json({ success: true });
    } catch (e) {
        console.error("Erro ao destacar produto:", e);
        res.status(500).json({ error: 'Erro no servidor ao tentar destacar o produto.' });
    }
});

app.post('/api/merchant/update-identity', async (req, res) => {
    const { store_id, logo_url, banner_url, phone, cep, city, state, street, number, neighborhood, poster_message } = req.body;
    try {
        const client = await pool.connect();
        let query = 'UPDATE stores SET logo_url = $1, banner_url = $2';
        let values = [logo_url, banner_url];
        let idx = 3;
        
        if (phone !== undefined) { query += `, phone = $${idx++}`; values.push(phone); }
        if (cep !== undefined) { query += `, cep = $${idx++}`; values.push(cep); }
        if (city !== undefined) { query += `, city = $${idx++}`; values.push(city); }
        if (state !== undefined) { query += `, state = $${idx++}`; values.push(state); }
        if (street !== undefined) { query += `, street = $${idx++}`; values.push(street); }
        if (number !== undefined) { query += `, number = $${idx++}`; values.push(number); }
        if (neighborhood !== undefined) { query += `, neighborhood = $${idx++}`; values.push(neighborhood); }
        if (poster_message !== undefined) { query += `, poster_message = $${idx++}`; values.push(poster_message); }
        
        query += ` WHERE id = $${idx}`;
        values.push(store_id);

        await client.query(query, values);
        client.release();
        res.json({ success: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

app.patch('/api/merchant/update-logo', async (req, res) => {
    const { store_id, logo_url } = req.body;
    try {
        const client = await pool.connect();
        await client.query('UPDATE stores SET logo_url = $1 WHERE id = $2', [logo_url, store_id]);
        client.release();
        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});
// Endpoint: GET /api/search?product=...
app.get('/api/search', async (req, res) => {
    const { product, city, state } = req.query;
    if (!product) return res.status(400).json({ error: 'Missing product' });

    try {
        const client = await pool.connect();
        
        // Salvar histórico de busca
        try {
            await client.query(`
                INSERT INTO search_history (term, count) 
                VALUES ($1, 1) 
                ON CONFLICT (term) DO UPDATE SET count = search_history.count + 1
            `, [product.toLowerCase()]);
        } catch (histErr) {
            console.error('Erro ao salvar histórico (busca continuará):', histErr.message);
        }

        let queryStr = `SELECT s.id as store_id, s.name as store_name, s.rating, pr.price, pr.promo_price, pr.promo_expires_at, pr.image_url, s.logo_url, s.street, s.number, s.neighborhood, s.phone, s.cep, s.city, s.state, p.category, p.name as product_name,
                    similarity(unaccent(lower(p.name)), unaccent(lower($1))) AS sim
             FROM prices pr
             JOIN products p ON p.id = pr.product_id
             JOIN stores s ON s.id = pr.store_id
             WHERE (unaccent(lower(p.name)) ILIKE unaccent(lower($1))
                    OR similarity(unaccent(lower(p.name)), unaccent(lower($1))) > 0.3)
               AND (s.is_blocked IS NULL OR s.is_blocked = FALSE)`;
               
        const queryParams = [product];
        let paramIdx = 2;

        if (city) {
            queryStr += ` AND unaccent(lower(s.city)) = unaccent(lower($${paramIdx++}))`;
            queryParams.push(city);
        }
        if (state) {
            queryStr += ` AND lower(s.state) = lower($${paramIdx++})`;
            queryParams.push(state);
        }
        
        queryStr += ` ORDER BY sim DESC, COALESCE(CASE WHEN pr.promo_expires_at > NOW() THEN pr.promo_price END, pr.price) ASC`;

        const result = await client.query(queryStr, queryParams);
        client.release();
        res.json(result.rows);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: GET /api/search/trending - Termos mais buscados
app.get('/api/search/trending', async (req, res) => {
    try {
        const client = await pool.connect();
        const result = await client.query('SELECT term FROM search_history ORDER BY count DESC LIMIT 5');
        client.release();
        res.json(result.rows);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: GET /api/offers/trending - Top 10 Ofertas Ativas
app.get('/api/offers/trending', async (req, res) => {
    const { city, state } = req.query;
    try {
        const client = await pool.connect();
        
        let queryStr = `SELECT s.id as store_id, s.name as store_name, s.rating, pr.price, pr.promo_price, pr.promo_expires_at, pr.image_url, s.logo_url, s.street, s.number, s.neighborhood, s.phone, s.cep, s.city, s.state, p.category, p.name as product_name
             FROM prices pr
             JOIN products p ON p.id = pr.product_id
             JOIN stores s ON s.id = pr.store_id
             WHERE pr.promo_price IS NOT NULL 
               AND pr.promo_expires_at > NOW()
               AND (s.is_blocked IS NULL OR s.is_blocked = FALSE)`;
               
        const queryParams = [];
        let paramIdx = 1;

        if (city) {
            queryStr += ` AND unaccent(lower(s.city)) = unaccent(lower($${paramIdx++}))`;
            queryParams.push(city);
        }
        if (state) {
            queryStr += ` AND lower(s.state) = lower($${paramIdx++})`;
            queryParams.push(state);
        }
        
        queryStr += ` LIMIT 30`;

        const result = await client.query(queryStr, queryParams);
        client.release();
        res.json(result.rows);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: POST /api/track_visit - Rastreia visitas ao site
app.post('/api/track_visit', async (req, res) => {
    try {
        const client = await pool.connect();
        await client.query(`
            INSERT INTO site_stats (stat_key, stat_value)
            VALUES ('total_visits', 1)
            ON CONFLICT (stat_key)
            DO UPDATE SET stat_value = site_stats.stat_value + 1;
        `);
        client.release();
        res.status(200).json({ success: true });
    } catch (e) {
        console.error('Erro ao rastrear visita:', e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: GET /api/leads/:phone - Busca o lead pelo telefone
app.get('/api/leads/:phone', async (req, res) => {
    try {
        const client = await pool.connect();
        const result = await client.query('SELECT customer_name, address, neighborhood, promo_optin, interests, cep, city, state FROM leads WHERE customer_phone = $1 ORDER BY access_time DESC LIMIT 1', [req.params.phone]);
        client.release();
        if (result.rows.length > 0) {
            res.json(result.rows[0]);
        } else {
            res.status(404).json({ error: 'Lead não encontrado' });
        }
    } catch (e) {
        console.error('Erro ao buscar lead:', e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: GET /api/leads/:phone/stores - Busca o histórico de lojas visitadas
app.get('/api/leads/:phone/stores', async (req, res) => {
    try {
        const client = await pool.connect();
        const result = await client.query(`
            SELECT DISTINCT s.id, s.name, s.logo_url, s.external_url 
            FROM leads l
            JOIN stores s ON l.store_id = s.id
            WHERE l.customer_phone = $1
            ORDER BY s.name ASC
        `, [req.params.phone]);
        client.release();
        res.json(result.rows);
    } catch (e) {
        console.error('Erro ao buscar lojas do lead:', e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: POST /api/leads - Salva lead de redirecionamento
app.post('/api/leads', async (req, res) => {
    const { store_id, customer_name, customer_phone, address, neighborhood, access_time, promo_optin, cep, city, state } = req.body;
    try {
        const client = await pool.connect();
        
        const existingRes = await client.query('SELECT promo_optin, interests, cep, city, state, address, neighborhood FROM leads WHERE customer_phone = $1 ORDER BY access_time DESC LIMIT 1', [customer_phone]);
        let finalPromo = promo_optin || false;
        let finalInterests = null;
        let finalCep = cep || '';
        let finalCity = city || '';
        let finalState = state || '';
        let finalAddress = address || '';
        let finalNeighborhood = neighborhood || '';
        
        if (existingRes.rows.length > 0) {
            if (promo_optin === undefined || promo_optin === null) finalPromo = existingRes.rows[0].promo_optin;
            finalInterests = existingRes.rows[0].interests;
            if (!cep) finalCep = existingRes.rows[0].cep || '';
            if (!city) finalCity = existingRes.rows[0].city || '';
            if (!state) finalState = existingRes.rows[0].state || '';
            if (!address) finalAddress = existingRes.rows[0].address || '';
            if (!neighborhood) finalNeighborhood = existingRes.rows[0].neighborhood || '';
        }

        await client.query(
            'INSERT INTO leads (store_id, customer_name, customer_phone, address, neighborhood, access_time, promo_optin, interests, cep, city, state) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)',
            [store_id, customer_name, customer_phone, finalAddress, finalNeighborhood, access_time || new Date(), finalPromo, finalInterests, finalCep, finalCity, finalState]
        );
        client.release();
        res.status(200).json({ success: true });
    } catch (e) {
        console.error('Erro ao salvar lead:', e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: PUT /api/leads/:phone - Atualiza os dados do lead
app.put('/api/leads/:phone', async (req, res) => {
    const { customer_name, address, neighborhood, promo_optin, interests, cep, city, state } = req.body;
    try {
        const client = await pool.connect();
        
        // Vamos usar um array de atualizações dinâmico
        const updates = [];
        const queryParams = [];
        let i = 1;

        if (customer_name !== undefined) { updates.push(`customer_name = $${i++}`); queryParams.push(customer_name); }
        if (address !== undefined) { updates.push(`address = $${i++}`); queryParams.push(address); }
        if (neighborhood !== undefined) { updates.push(`neighborhood = $${i++}`); queryParams.push(neighborhood); }
        if (promo_optin !== undefined) { updates.push(`promo_optin = $${i++}`); queryParams.push(promo_optin); }
        if (interests !== undefined) { updates.push(`interests = $${i++}`); queryParams.push(interests); }
        if (cep !== undefined) { updates.push(`cep = $${i++}`); queryParams.push(cep); }
        if (city !== undefined) { updates.push(`city = $${i++}`); queryParams.push(city); }
        if (state !== undefined) { updates.push(`state = $${i++}`); queryParams.push(state); }

        if (updates.length > 0) {
            queryParams.push(req.params.phone);
            const updateQuery = `UPDATE leads SET ${updates.join(', ')} WHERE customer_phone = $${i}`;
            await client.query(updateQuery, queryParams);
        }

        client.release();
        res.status(200).json({ success: true });
    } catch (e) {
        console.error('Erro ao atualizar lead:', e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: DELETE /api/leads/:phone - Exclui o lead e seus dados
app.delete('/api/leads/:phone', async (req, res) => {
    try {
        const client = await pool.connect();
        await client.query('DELETE FROM leads WHERE customer_phone = $1', [req.params.phone]);
        client.release();
        res.status(200).json({ success: true });
    } catch (e) {
        console.error('Erro ao excluir lead:', e);
        res.status(500).json({ error: e.message });
    }
});

app.get('/api/notifications/vapid-public-key', (req, res) => {
    const publicKey = process.env.PUSH_VAPID_PUBLIC_KEY || '';
    res.json({ enabled: Boolean(publicKey && process.env.PUSH_VAPID_PRIVATE_KEY), publicKey });
});

app.post('/api/notifications/subscribe', async (req, res) => {
    const { subscription, city, state } = req.body || {};
    if (!process.env.PUSH_VAPID_PUBLIC_KEY || !process.env.PUSH_VAPID_PRIVATE_KEY) {
        return res.status(503).json({ error: 'NOTIFICATIONS_NOT_CONFIGURED' });
    }
    const endpoint = String(subscription?.endpoint || '').trim();
    const p256dh = String(subscription?.keys?.p256dh || '').trim();
    const auth = String(subscription?.keys?.auth || '').trim();
    if (!isSupportedPushEndpoint(endpoint) || !p256dh || !auth || !String(city || '').trim() || !/^[A-Za-z]{2}$/.test(String(state || ''))) {
        return res.status(400).json({ error: 'Informe uma inscrição válida e a cidade do CEP.' });
    }
    try {
        await pool.query(
            `INSERT INTO push_subscriptions (endpoint, p256dh, auth, city, state)
             VALUES ($1,$2,$3,$4,$5)
             ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth,
                 city = EXCLUDED.city, state = EXCLUDED.state, updated_at = CURRENT_TIMESTAMP`,
            [endpoint, p256dh, auth, String(city).trim(), String(state).trim().toUpperCase()]
        );
        res.status(201).json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/notifications/subscribe', async (req, res) => {
    const endpoint = String(req.body?.endpoint || '').trim();
    if (!isSupportedPushEndpoint(endpoint)) return res.status(400).json({ error: 'SUBSCRIPTION_INVALID' });
    try {
        await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// --- ADMIN ENDPOINTS ---

// GET /api/admin/stats - Relatórios simples
// APLICA O MIDDLEWARE: Tudo que começar com /api/admin precisará da chave secreta
app.use('/api/admin', requireAdminSecret);

app.post('/api/admin/notifications', async (req, res) => {
    const { title, body, cep, all_cities, store_id } = req.body || {};
    const allCities = all_cities === true;
    const cleanTitle = String(title || '').trim();
    const cleanBody = String(body || '').trim();
    const hasStoreId = store_id !== undefined && store_id !== null && String(store_id).trim() !== '';
    const parsedStoreId = hasStoreId ? Number(store_id) : null;
    if (hasStoreId && (!Number.isInteger(parsedStoreId) || parsedStoreId <= 0)) {
        return res.status(400).json({ error: 'Loja inválida.' });
    }
    const cleanCep = String(cep || '').replace(/\D/g, '');
    if (!cleanTitle || !cleanBody || (!allCities && !hasStoreId && !/^\d{8}$/.test(cleanCep))) {
        return res.status(400).json({ error: 'Informe título, mensagem e um CEP válido, ou selecione uma loja ou todas as cidades.' });
    }
    try {
        let city = null;
        let state = null;
        let targetUrl = '/';
        let tag = `admin-${Date.now()}`;

        if (parsedStoreId) {
            const storeResult = await pool.query(
                'SELECT id, name, city, state, external_url, is_blocked FROM stores WHERE id = $1',
                [parsedStoreId]
            );
            if (!storeResult.rows.length) return res.status(404).json({ error: 'Loja não encontrada.' });
            const store = storeResult.rows[0];
            if (store.is_blocked) return res.status(400).json({ error: 'Esta loja está bloqueada.' });
            const rawExternal = store.external_url ? String(store.external_url).trim() : '';
            targetUrl = `/store_profile.html?id=${store.id}`;
            if (rawExternal) {
                const normalizedExternal = /^https?:\/\//i.test(rawExternal)
                    ? rawExternal
                    : `https://${rawExternal.replace(/^\/\//, '')}`;
                try {
                    const parsedExternal = new URL(normalizedExternal);
                    if (parsedExternal.protocol === 'http:' || parsedExternal.protocol === 'https:') {
                        targetUrl = parsedExternal.href;
                    }
                } catch (err) {}
            }
            tag = `partner-${store.id}-${Date.now()}`;
            if (!allCities && !/^\d{8}$/.test(cleanCep)) {
                if (!store.city || !store.state) {
                    return res.status(400).json({ error: 'Cadastre cidade e UF (CEP) nesta loja antes de enviar o aviso local.' });
                }
                city = String(store.city).trim();
                state = String(store.state).trim().toUpperCase();
            }
        }

        if (!allCities && !city && /^\d{8}$/.test(cleanCep)) {
            const cepResponse = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`, { timeout: 8000 });
            if (!cepResponse.ok) return res.status(502).json({ error: 'Não foi possível consultar o CEP agora. Tente novamente.' });
            const cepData = await cepResponse.json();
            if (cepData.erro || !cepData.localidade || !cepData.uf) return res.status(400).json({ error: 'CEP não encontrado. Confira o número informado.' });
            city = cepData.localidade;
            state = cepData.uf;
        }

        const result = await sendCityPush(pool, {
            city, state, allCities,
            notification: {
                title: cleanTitle.slice(0, 100),
                body: cleanBody.slice(0, 240),
                url: targetUrl,
                tag
            }
        });
        if (!result.configured) return res.status(503).json({ error: 'Notificações push ainda não estão configuradas no servidor.' });
        res.json({ success: true, all_cities: allCities, city, state, url: targetUrl, ...result });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// Rota de login admin para trocar a chave secreta por um token curto
app.post('/api/admin/login', (req, res) => {
    const { key } = req.body;
    const serverKey = process.env.ADMIN_SECRET_KEY;

    if (!key || key !== serverKey) {
        return res.status(403).json({ error: 'Chave inválida' });
    }
    
    // Retorna apenas sucesso, o Frontend cuidará do resto
    res.json({ success: true, message: 'Autenticado com sucesso' });
});

app.get('/api/admin/stats', async (req, res) => {
    try {
        const client = await pool.connect();
        const stores = await client.query('SELECT COUNT(*) FROM stores');
        const products = await client.query('SELECT COUNT(*) FROM products');
        const prices = await client.query('SELECT COUNT(*) FROM prices');
        const visitsResult = await client.query("SELECT stat_value FROM site_stats WHERE stat_key = 'total_visits'");
        const visits = visitsResult.rows.length > 0 ? visitsResult.rows[0].stat_value : 0;
        
        const leadsResult = await client.query("SELECT COUNT(DISTINCT customer_phone) FROM leads WHERE customer_phone != 'Não informado'");
        const leads = leadsResult.rows[0].count;

        const topStoresResult = await client.query(`
            SELECT s.name, COUNT(l.id) as total_visits 
            FROM leads l 
            JOIN stores s ON l.store_id = s.id 
            GROUP BY s.name 
            ORDER BY total_visits DESC 
            LIMIT 5
        `);

        client.release();
        res.json({
            stores: stores.rows[0].count,
            products: products.rows[0].count,
            prices: prices.rows[0].count,
            visits: visits,
            leads: leads,
            topStores: topStoresResult.rows
        });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// GET /api/admin/stores - Listar todas as lojas com detalhes
app.get('/api/admin/stores', async (req, res) => {
    try {
        const client = await pool.connect();
        const result = await client.query('SELECT * FROM stores ORDER BY id');
        client.release();
        res.json(result.rows);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// POST /api/admin/stores - Adicionar loja
app.post('/api/admin/stores', async (req, res) => {
    const { name, password, cep, city, state, street, number, neighborhood, phone, external_url, logo_url, banner_url, poster_message, opening_hours } = req.body;
    if (!name || !password) {
        return res.status(400).json({ error: 'Nome e senha são obrigatórios' });
    }
    try {
        const client = await pool.connect();
        
        // Verifica se já existe uma loja com esse nome
        const check = await client.query('SELECT id FROM stores WHERE name = $1', [name]);
        if (check.rows.length > 0) {
            client.release();
            return res.status(400).json({ error: 'Já existe uma loja com este nome.' });
        }

        const result = await client.query(
            'INSERT INTO stores (name, password, rating, lat, lon, cep, city, state, street, number, neighborhood, phone, external_url, logo_url, banner_url, poster_message, opening_hours) VALUES ($1, $2, 5.0, 0.0, 0.0, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *',
            [name, password, cep, city, state, street, number, neighborhood, phone, external_url, logo_url, banner_url, poster_message, opening_hours]
        );
        client.release();
        res.json(result.rows[0]);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// PUT /api/admin/stores/:id - Editar loja
app.put('/api/admin/stores/:id', async (req, res) => {
    const { id } = req.params;
    const { name, password, cep, city, state, street, number, neighborhood, phone, external_url, logo_url, banner_url, poster_message, opening_hours } = req.body;
    try {
        const client = await pool.connect();
        await client.query('UPDATE stores SET name = $1, password = $2, cep = $3, city = $4, state = $5, street = $6, number = $7, neighborhood = $8, phone = $9, external_url = $10, logo_url = $11, banner_url = $12, poster_message = $13, opening_hours = $14 WHERE id = $15', [name, password, cep, city, state, street, number, neighborhood, phone, external_url, logo_url, banner_url, poster_message, opening_hours, id]);
        client.release();
        res.json({ success: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// DELETE /api/admin/stores/:id - Excluir loja
app.delete('/api/admin/stores/:id', async (req, res) => {
    const { id } = req.params;
    try {
        const client = await pool.connect();
        // Remove preços associados primeiro para manter integridade
        await client.query('DELETE FROM prices WHERE store_id = $1', [id]);
        await client.query('DELETE FROM stores WHERE id = $1', [id]);
        client.release();
        res.json({ success: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// PATCH /api/admin/stores/:id/block - Bloquear/Desbloquear loja
app.patch('/api/admin/stores/:id/block', async (req, res) => {
    const { id } = req.params;
    const { is_blocked } = req.body;
    try {
        const client = await pool.connect();
        await client.query('UPDATE stores SET is_blocked = $1 WHERE id = $2', [is_blocked, id]);
        client.release();
        res.json({ success: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// PATCH /api/admin/stores/:id/feature - Destacar/Remover destaque de loja
app.patch('/api/admin/stores/:id/feature', async (req, res) => {
    const { id } = req.params;
    const { is_featured } = req.body;
    try {
        const client = await pool.connect();
        await client.query('UPDATE stores SET is_featured = $1 WHERE id = $2', [is_featured, id]);
        client.release();
        res.json({ success: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// PATCH /api/admin/stores/:id/password - Redefinir senha de loja
app.patch('/api/admin/stores/:id/password', async (req, res) => {
    const { id } = req.params;
    const { new_password } = req.body;
    if (!new_password) return res.status(400).json({ error: 'Nova senha é obrigatória' });
    try {
        const client = await pool.connect();
        await client.query('UPDATE stores SET password = $1 WHERE id = $2', [new_password, id]);
        client.release();
        res.json({ success: true });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// GET /api/admin/leads - Listar todos os leads captados
app.get('/api/admin/leads', async (req, res) => {
    try {
        const client = await pool.connect();
        const result = await client.query(`
            SELECT l.id, l.customer_name, l.customer_phone, l.address, l.neighborhood, l.access_time, l.promo_optin, l.interests, s.name as store_name 
            FROM leads l
            LEFT JOIN stores s ON s.id = l.store_id
            ORDER BY l.access_time DESC
        `);
        client.release();
        res.json(result.rows);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// Endpoint: GET /api/prices/cheapest - 5 preços mais baratos globais
app.get('/api/prices/cheapest', async (req, res) => {
    const { city, state } = req.query;
    try {
        const client = await pool.connect();
        let queryStr = `SELECT s.id as store_id, s.name as store_name, pr.price, pr.promo_price, pr.promo_expires_at, p.name as product_name, pr.image_url
             FROM prices pr
             JOIN products p ON p.id = pr.product_id
             JOIN stores s ON s.id = pr.store_id
             WHERE (s.is_blocked IS NULL OR s.is_blocked = FALSE)`;
        
        const queryParams = [];
        let paramIdx = 1;

        if (city) {
            queryStr += ` AND unaccent(lower(s.city)) = unaccent(lower($${paramIdx++}))`;
            queryParams.push(city);
        }
        if (state) {
            queryStr += ` AND lower(s.state) = lower($${paramIdx++})`;
            queryParams.push(state);
        }

        queryStr += ` ORDER BY COALESCE(CASE WHEN pr.promo_expires_at > NOW() THEN pr.promo_price END, pr.price) ASC LIMIT 20`;

        const result = await client.query(queryStr, queryParams);
        client.release();
        res.json(result.rows);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

// Agenda pública: retorna eventos aprovados somente da cidade/UF informadas pelo CEP.
app.get('/api/events', async (req, res) => {
    const { city, state, category, search, store_id } = req.query;
    if (!city || !String(city).trim() || !state || !String(state).trim()) {
        return res.status(400).json({ error: 'CUSTOMER_CITY_REQUIRED' });
    }
    try {
        const params = [String(city).trim(), String(state).trim()];
        let filters = '';
        let visibilityFilter = ' AND COALESCE(e.catalog_only, FALSE) = FALSE';
        if (store_id && Number.isInteger(Number(store_id)) && Number(store_id) > 0) {
            params.push(Number(store_id));
            filters += ` AND e.store_id = $${params.length}`;
            visibilityFilter = '';
        }
        if (category) {
            params.push(category);
            filters += ` AND e.category = $${params.length}`;
        }
        if (search) {
            params.push(`%${String(search).trim()}%`);
            filters += ` AND (e.title ILIKE $${params.length} OR e.description ILIKE $${params.length} OR e.venue ILIKE $${params.length} OR e.store_name ILIKE $${params.length})`;
        }
        const result = await pool.query(
            `WITH dated_events AS (
                SELECT e.id, e.store_id, e.title, e.category, e.description, e.event_date,
                       e.start_time, e.end_time, e.venue, e.admission_type, e.admission_price,
                       e.highlight, e.image_url, e.repeat_weekly, e.catalog_only, e.all_cities,
                       e.status, e.created_at, e.updated_at,
                       COALESCE(s.name, CASE WHEN e.all_cities THEN 'Evento da plataforma' ELSE 'Evento global' END) AS store_name,
                       s.phone AS store_phone,
                       COALESCE(s.city, e.city) AS event_city, COALESCE(s.state, e.state) AS event_state,
                       s.street AS store_street, s.number AS store_number, s.neighborhood AS store_neighborhood,
                       CASE WHEN e.repeat_weekly AND e.event_date < ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date)
                            THEN e.event_date + (CEIL((((CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date - e.event_date)::numeric) / 7) * 7)::integer
                            ELSE e.event_date END AS next_event_date
                FROM events e LEFT JOIN stores s ON s.id = e.store_id
                WHERE e.status = 'approved'
                  AND (s.id IS NULL OR s.is_blocked IS NULL OR s.is_blocked = FALSE)
                  AND (e.all_cities = TRUE OR (
                       unaccent(lower(COALESCE(s.city, e.city))) = unaccent(lower($1))
                       AND lower(COALESCE(s.state, e.state)) = lower($2)
                  ))
                  ${visibilityFilter}
            )
            SELECT e.id, e.store_id, e.title, e.category, e.description,
                   e.next_event_date AS event_date, e.start_time, e.end_time, e.venue,
                   e.admission_type, e.admission_price, e.highlight, e.image_url,
                   e.repeat_weekly, e.store_name, e.store_phone,
                   COALESCE(e.event_city, $1) AS city, COALESCE(e.event_state, $2) AS state,
                   e.store_street, e.store_number, e.store_neighborhood
            FROM dated_events e
            WHERE e.next_event_date >= ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date) ${filters}
            ORDER BY e.next_event_date, e.start_time
            LIMIT 100`,
            params
        );
        res.json(result.rows);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: e.message });
    }
});

app.get('/api/merchant/events', async (req, res) => {
    const storeId = Number(req.query.store_id);
    if (!Number.isInteger(storeId) || storeId <= 0) return res.status(400).json({ error: 'STORE_REQUIRED' });
    try {
        const result = await pool.query('SELECT id, title, category, event_date, start_time, end_time, venue, status, repeat_weekly, created_at FROM events WHERE store_id = $1 AND catalog_only = TRUE ORDER BY event_date DESC, created_at DESC', [storeId]);
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/merchant/events', async (req, res) => {
    const { store_id, title, category, description, event_date, start_time, end_time, venue, admission_type, admission_price, highlight, image_url, repeat_weekly } = req.body;
    const validCategories = ['music','party','fair','food','sports','community'];
    if (!store_id || !String(title || '').trim() || !validCategories.includes(category) || !event_date || !start_time || !String(venue || '').trim()) {
        return res.status(400).json({ error: 'Informe nome, categoria, data, horário e local do evento.' });
    }
    const localToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(event_date)) || String(event_date) < localToday) {
        return res.status(400).json({ error: 'A data do evento precisa ser hoje ou uma data futura.' });
    }
    if (admission_type === 'paid' && (!Number.isFinite(Number(admission_price)) || Number(admission_price) < 0)) {
        return res.status(400).json({ error: 'Informe um valor válido para a entrada.' });
    }
    try {
        const store = await pool.query('SELECT id, city, state FROM stores WHERE id = $1 AND (is_blocked IS NULL OR is_blocked = FALSE)', [store_id]);
        if (!store.rows.length || !store.rows[0].city || !store.rows[0].state) {
            return res.status(400).json({ error: 'A loja precisa ter cidade e UF cadastradas antes de cadastrar eventos.' });
        }
        const result = await pool.query(
            'INSERT INTO events (store_id, title, category, description, event_date, start_time, end_time, venue, admission_type, admission_price, highlight, image_url, repeat_weekly, catalog_only, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,TRUE,\'approved\') RETURNING id, status',
            [store_id, String(title).trim(), category, String(description || ''), event_date, start_time, end_time || null, String(venue).trim(), admission_type === 'paid' ? 'paid' : 'free', admission_type === 'paid' && admission_price ? admission_price : null, String(highlight || ''), String(image_url || ''), Boolean(repeat_weekly)]
        );
        res.status(201).json({ ...result.rows[0], city: store.rows[0].city, state: store.rows[0].state });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.patch('/api/merchant/events/:id/cancel', async (req, res) => {
    const storeId = Number(req.body.store_id);
    if (!Number.isInteger(storeId) || storeId <= 0) return res.status(400).json({ error: 'STORE_REQUIRED' });
    try {
        const result = await pool.query("UPDATE events SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP WHERE id = $1 AND store_id = $2 AND catalog_only = TRUE AND status IN ('pending','approved') RETURNING id, status", [req.params.id, storeId]);
        if (!result.rows.length) return res.status(404).json({ error: 'EVENT_NOT_FOUND' });
        res.json(result.rows[0]);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/admin/events', async (req, res) => {
    const status = req.query.status || 'pending';
    try {
        const result = await pool.query(
            `SELECT e.*, CASE WHEN e.all_cities THEN 'Evento da plataforma' ELSE COALESCE(s.name, 'Evento global') END AS store_name,
                    COALESCE(s.city, e.city) AS city, COALESCE(s.state, e.state) AS state
             FROM events e LEFT JOIN stores s ON s.id = e.store_id
             WHERE ($1 = 'all' OR e.status = $1)
             ORDER BY CASE e.status WHEN 'pending' THEN 0 ELSE 1 END, e.event_date, e.created_at DESC`,
            [status]
        );
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/events', async (req, res) => {
    const { store_id, city, state, all_cities, title, category, description, event_date, start_time, end_time, venue, admission_type, admission_price, highlight, image_url, repeat_weekly } = req.body;
    const appliesToAllCities = all_cities === true;
    const validCategories = ['music','party','fair','food','sports','community'];
    if (!String(title || '').trim() || !validCategories.includes(category) || !event_date || !start_time || !String(venue || '').trim()) {
        return res.status(400).json({ error: 'Informe nome, categoria, data, horário e local do evento.' });
    }
    const localToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(event_date)) || String(event_date) < localToday) {
        return res.status(400).json({ error: 'A data do evento precisa ser hoje ou uma data futura.' });
    }
    if (admission_type === 'paid' && (!Number.isFinite(Number(admission_price)) || Number(admission_price) < 0)) {
        return res.status(400).json({ error: 'Informe um valor válido para a entrada.' });
    }
    try {
        let storeId = null;
        let eventCity = String(city || '').trim();
        let eventState = String(state || '').trim().toUpperCase();
        if (appliesToAllCities && store_id) {
            return res.status(400).json({ error: 'Eventos para todas as cidades não podem ter lojista vinculado.' });
        }
        if (appliesToAllCities) {
            eventCity = null;
            eventState = null;
        } else if (store_id) {
            storeId = Number(store_id);
            if (!Number.isInteger(storeId) || storeId <= 0) return res.status(400).json({ error: 'Loja inválida.' });
            const store = await pool.query('SELECT id, city, state FROM stores WHERE id = $1 AND (is_blocked IS NULL OR is_blocked = FALSE)', [storeId]);
            if (!store.rows.length || !store.rows[0].city || !store.rows[0].state) {
                return res.status(400).json({ error: 'A loja precisa ter cidade e UF cadastradas antes de publicar eventos.' });
            }
            eventCity = store.rows[0].city;
            eventState = store.rows[0].state;
        } else if (!eventCity || !/^[A-Z]{2}$/.test(eventState)) {
            return res.status(400).json({ error: 'Informe a cidade e a UF do evento global.' });
        }
        const result = await pool.query(
            `INSERT INTO events (store_id, city, state, title, category, description, event_date, start_time, end_time, venue, admission_type, admission_price, highlight, image_url, repeat_weekly, all_cities, status)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'approved') RETURNING id, status`,
            [storeId, eventCity, eventState, String(title).trim(), category, String(description || ''), event_date, start_time, end_time || null, String(venue).trim(), admission_type === 'paid' ? 'paid' : 'free', admission_type === 'paid' && admission_price ? admission_price : null, String(highlight || ''), String(image_url || ''), Boolean(repeat_weekly), appliesToAllCities]
        );
        try {
            await sendCityPush(pool, {
                city: eventCity, state: eventState, allCities: appliesToAllCities,
                notification: {
                    title: appliesToAllCities ? 'Mercado Local' : `${eventCity} Conecta`,
                    body: `📅 ${String(title).trim()}`,
                    url: `/#agenda-event-${result.rows[0].id}`,
                    tag: `event-${result.rows[0].id}`,
                    ...(appliesToAllCities
                        ? { platformBrand: true }
                        : { cityBrand: { city: eventCity } }),
                    icon: appliesToAllCities
                        ? '/api/notification-brand.svg?all_cities=1'
                        : `/api/notification-brand.svg?city=${encodeURIComponent(eventCity || '')}&all_cities=0`,
                    badge: appliesToAllCities
                        ? '/api/notification-brand.svg?all_cities=1'
                        : `/api/notification-brand.svg?city=${encodeURIComponent(eventCity || '')}&all_cities=0`,
                    image: appliesToAllCities
                        ? '/api/notification-event-banner.svg?all_cities=1'
                        : `/api/notification-event-banner.svg?city=${encodeURIComponent(eventCity || '')}&all_cities=0`
                }
            });
        } catch (pushError) { console.error('Evento publicado, mas não foi possível notificar:', pushError.message); }
        res.status(201).json({ ...result.rows[0], city: eventCity, state: eventState, all_cities: appliesToAllCities });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/admin/events/:id', async (req, res) => {
    const eventId = Number(req.params.id);
    if (!Number.isInteger(eventId) || eventId <= 0) return res.status(400).json({ error: 'EVENT_ID_INVALID' });
    try {
        const result = await pool.query('DELETE FROM events WHERE id = $1 RETURNING id', [eventId]);
        if (!result.rows.length) return res.status(404).json({ error: 'EVENT_NOT_FOUND' });
        res.json({ id: result.rows[0].id, deleted: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.patch('/api/admin/events/:id/status', async (req, res) => {
    const { status } = req.body;
    if (!['approved','rejected','cancelled'].includes(status)) return res.status(400).json({ error: 'STATUS_INVALID' });
    try {
        const result = await pool.query('UPDATE events SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2 RETURNING id, status', [status, req.params.id]);
        if (!result.rows.length) return res.status(404).json({ error: 'EVENT_NOT_FOUND' });
        res.json(result.rows[0]);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// Banners API
app.get('/api/home-slides', async (req, res) => {
    try {
        const { city, state } = req.query;
        const result = city && state
            ? await pool.query(
                `SELECT s.id, s.slide_key,
                        COALESCE(c.title, s.title) AS title,
                        COALESCE(c.body, s.body) AS body,
                        COALESCE(c.attribution, s.attribution) AS attribution,
                        COALESCE(c.background_color, s.background_color) AS background_color,
                        COALESCE(c.border_color, s.border_color) AS border_color,
                        s.position
                 FROM home_seed_slides s
                 LEFT JOIN home_city_slides c
                   ON c.slide_key = s.slide_key
                  AND unaccent(lower(c.city)) = unaccent(lower($1))
                  AND lower(c.state) = lower($2)
                 WHERE COALESCE(c.is_active, s.is_active) = TRUE
                 ORDER BY s.position, s.id`,
                [String(city).trim(), String(state).trim()]
            )
            : await pool.query('SELECT id, slide_key, title, body, attribution, background_color, border_color, position FROM home_seed_slides WHERE is_active = TRUE ORDER BY position, id');
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/admin/home-slides', async (req, res) => {
    try {
        const [slides, cityOverrides] = await Promise.all([
            pool.query('SELECT id, slide_key, title, body, attribution, background_color, border_color, position, is_active FROM home_seed_slides ORDER BY position, id'),
            pool.query('SELECT id, slide_key, city, state, title, body, attribution, background_color, border_color, is_active FROM home_city_slides ORDER BY city, state, slide_key')
        ]);
        res.json({ slides: slides.rows, cityOverrides: cityOverrides.rows });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/home-slides/cities', async (req, res) => {
    const { slide_key, city, state, title, body, attribution, background_color, border_color, is_active } = req.body;
    const hexColor = /^#[0-9a-fA-F]{6}$/;
    if (!slide_key || !String(city || '').trim() || !String(state || '').trim() || !String(title || '').trim() || !hexColor.test(background_color) || !hexColor.test(border_color)) {
        return res.status(400).json({ error: 'Bloco, cidade, UF, título e cores válidas são obrigatórios.' });
    }
    try {
        const existing = await pool.query(
            'SELECT id FROM home_city_slides WHERE slide_key = $1 AND unaccent(lower(city)) = unaccent(lower($2)) AND lower(state) = lower($3) LIMIT 1',
            [slide_key, String(city).trim(), String(state).trim()]
        );
        const values = [slide_key, String(city).trim(), String(state).trim().toUpperCase(), String(title).trim(), String(body || ''), String(attribution || ''), background_color, border_color, Boolean(is_active)];
        const result = existing.rows.length
            ? await pool.query(
                `UPDATE home_city_slides SET city = $1, state = $2, title = $3, body = $4, attribution = $5, background_color = $6, border_color = $7, is_active = $8 WHERE id = $9 RETURNING *`,
                [...values.slice(1), existing.rows[0].id]
            )
            : await pool.query(
                `INSERT INTO home_city_slides (slide_key, city, state, title, body, attribution, background_color, border_color, is_active) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
                values
            );
        res.json(result.rows[0]);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/admin/home-slides/cities/:id', async (req, res) => {
    const { city, state, title, body, attribution, background_color, border_color, is_active } = req.body;
    const hexColor = /^#[0-9a-fA-F]{6}$/;
    if (!String(city || '').trim() || !String(state || '').trim() || !String(title || '').trim() || !hexColor.test(background_color) || !hexColor.test(border_color)) {
        return res.status(400).json({ error: 'Cidade, UF, título e cores válidas são obrigatórios.' });
    }
    try {
        const result = await pool.query(
            `UPDATE home_city_slides SET city = $1, state = $2, title = $3, body = $4, attribution = $5, background_color = $6, border_color = $7, is_active = $8 WHERE id = $9 RETURNING *`,
            [String(city).trim(), String(state).trim().toUpperCase(), String(title).trim(), String(body || ''), String(attribution || ''), background_color, border_color, Boolean(is_active), req.params.id]
        );
        if (!result.rows.length) return res.status(404).json({ error: 'Edição local não encontrada.' });
        res.json(result.rows[0]);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/admin/home-slides/cities/:id', async (req, res) => {
    try {
        await pool.query('DELETE FROM home_city_slides WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/admin/home-slides/:id', async (req, res) => {
    const { title, body, attribution, background_color, border_color, is_active } = req.body;
    const hexColor = /^#[0-9a-fA-F]{6}$/;
    if (!String(title || '').trim() || !hexColor.test(background_color) || !hexColor.test(border_color)) {
        return res.status(400).json({ error: 'Título e cores hexadecimais válidas são obrigatórios.' });
    }
    try {
        const result = await pool.query(
            `UPDATE home_seed_slides
             SET title = $1, body = $2, attribution = $3, background_color = $4, border_color = $5, is_active = $6
             WHERE id = $7
             RETURNING id, slide_key, title, body, attribution, background_color, border_color, position, is_active`,
            [String(title).trim(), String(body || ''), String(attribution || ''), background_color, border_color, Boolean(is_active), req.params.id]
        );
        if (!result.rows.length) return res.status(404).json({ error: 'Bloco do carrossel não encontrado.' });
        res.json(result.rows[0]);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/banners', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM global_banners WHERE is_active = TRUE ORDER BY id DESC');
        res.json(result.rows);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/banners', async (req, res) => {
    const { image_url, link_url, title } = req.body;
    try {
        await pool.query('INSERT INTO global_banners (image_url, link_url, title) VALUES ($1, $2, $3)', [image_url, link_url, title]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/admin/banners/:id', async (req, res) => {
    try {
        await pool.query('DELETE FROM global_banners WHERE id = $1', [req.params.id]);
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

const PORT = process.env.PORT || 3000;
// INICIA O SERVIDOR
initializeDatabase().then(() => {
    if (require.main === module) {
        app.listen(PORT, '0.0.0.0', () => console.log(`🚀 Servidor rodando localmente em http://localhost:${PORT}`));
    }
}).catch(e => console.error("Erro no startup:", e));

// Essencial para o Vercel encontrar o app
module.exports = app;


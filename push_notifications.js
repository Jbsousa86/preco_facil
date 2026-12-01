const crypto = require('crypto');
const fetch = require('node-fetch');

const toBase64Url = value => Buffer.from(value).toString('base64')
    .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const fromBase64Url = value => Buffer.from(String(value).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'web.push.apple.com', 'notify.windows.com'];

function isSupportedPushEndpoint(value) {
    try {
        const endpoint = new URL(value);
        return endpoint.protocol === 'https:' && PUSH_HOSTS.some(host => endpoint.hostname === host || endpoint.hostname.endsWith(`.${host}`));
    } catch (error) { return false; }
}

function hkdfExpand(pseudoRandomKey, info, length) {
    let previous = Buffer.alloc(0);
    let output = Buffer.alloc(0);
    for (let counter = 1; output.length < length; counter++) {
        previous = crypto.createHmac('sha256', pseudoRandomKey)
            .update(Buffer.concat([previous, info, Buffer.from([counter])])).digest();
        output = Buffer.concat([output, previous]);
    }
    return output.subarray(0, length);
}

function getVapidPrivateKey() {
    const privateBytes = fromBase64Url(process.env.PUSH_VAPID_PRIVATE_KEY || '');
    const publicBytes = fromBase64Url(process.env.PUSH_VAPID_PUBLIC_KEY || '');
    if (privateBytes.length !== 32 || publicBytes.length !== 65 || publicBytes[0] !== 4) {
        throw new Error('Configure PUSH_VAPID_PUBLIC_KEY e PUSH_VAPID_PRIVATE_KEY para ativar notificações push.');
    }
    const ecdh = crypto.createECDH('prime256v1');
    ecdh.setPrivateKey(privateBytes);
    const derivedPublicKey = ecdh.getPublicKey();
    if (!crypto.timingSafeEqual(derivedPublicKey, publicBytes)) {
        throw new Error('As chaves públicas e privadas VAPID configuradas no servidor não correspondem.');
    }
    return crypto.createPrivateKey({
        key: {
            kty: 'EC', crv: 'P-256',
            x: toBase64Url(publicBytes.subarray(1, 33)),
            y: toBase64Url(publicBytes.subarray(33, 65)),
            d: toBase64Url(privateBytes)
        }, format: 'jwk'
    });
}

function createVapidToken(endpoint) {
    const audience = new URL(endpoint).origin;
    const header = toBase64Url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
    const claims = toBase64Url(JSON.stringify({
        aud: audience,
        exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
        sub: process.env.PUSH_VAPID_SUBJECT || 'mailto:contato@mercadolocal.com'
    }));
    const unsigned = `${header}.${claims}`;
    const signature = crypto.sign('sha256', Buffer.from(unsigned), {
        key: getVapidPrivateKey(), dsaEncoding: 'ieee-p1363'
    });
    return `${unsigned}.${toBase64Url(signature)}`;
}

function encryptPushPayload(subscription, payload) {
    const clientPublicKey = fromBase64Url(subscription.p256dh || subscription.keys?.p256dh || '');
    const authSecret = fromBase64Url(subscription.auth || subscription.keys?.auth || '');
    if (clientPublicKey.length !== 65 || authSecret.length < 16) throw new Error('Chaves push inválidas.');

    const serverECDH = crypto.createECDH('prime256v1');
    const serverPublicKey = serverECDH.generateKeys();
    const sharedSecret = serverECDH.computeSecret(clientPublicKey);
    const authPrk = crypto.createHmac('sha256', authSecret).update(sharedSecret).digest();
    const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), clientPublicKey, serverPublicKey]);
    const inputKey = hkdfExpand(authPrk, keyInfo, 32);

    const salt = crypto.randomBytes(16);
    const contentPrk = crypto.createHmac('sha256', salt).update(inputKey).digest();
    const contentKey = hkdfExpand(contentPrk, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
    const nonce = hkdfExpand(contentPrk, Buffer.from('Content-Encoding: nonce\0'), 12);
    const cipher = crypto.createCipheriv('aes-128-gcm', contentKey, nonce);
    const encrypted = Buffer.concat([
        cipher.update(Buffer.concat([Buffer.from(payload), Buffer.from([2])])),
        cipher.final(), cipher.getAuthTag()
    ]);

    const recordSize = Buffer.alloc(4);
    recordSize.writeUInt32BE(4096);
    return Buffer.concat([salt, recordSize, Buffer.from([serverPublicKey.length]), serverPublicKey, encrypted]);
}

async function sendWebPush(subscription, payload) {
    const endpoint = new URL(subscription.endpoint);
    if (!isSupportedPushEndpoint(endpoint.href)) throw new Error('Endpoint de notificação push inválido.');
    const body = encryptPushPayload(subscription, JSON.stringify(payload));
    return fetch(endpoint.href, {
        method: 'POST',
        headers: {
            TTL: '86400',
            Urgency: 'high',
            'Content-Type': 'application/octet-stream',
            'Content-Encoding': 'aes128gcm',
            Authorization: `vapid t=${createVapidToken(endpoint.href)}, k=${process.env.PUSH_VAPID_PUBLIC_KEY}`
        },
        body,
        timeout: 8000
    });
}

async function sendCityPush(pool, { city, state, allCities = false, notification }) {
    const enabled = process.env.PUSH_VAPID_PUBLIC_KEY && process.env.PUSH_VAPID_PRIVATE_KEY;
    if (!enabled) return { matched: 0, sent: 0, failed: 0, removed: 0, configured: false };

    const params = [];
    let audience = 'TRUE';
    if (!allCities) {
        params.push(String(city || '').trim(), String(state || '').trim());
        audience = `unaccent(lower(city)) = unaccent(lower($1)) AND lower(state) = lower($2)`;
    }
    const subscriptions = await pool.query(`SELECT id, endpoint, p256dh, auth, city, state FROM push_subscriptions WHERE ${audience}`, params);
    let sent = 0;
    let failed = 0;
    let removed = 0;
    const failures = [];
    await Promise.all(subscriptions.rows.map(async subscription => {
        try {
            let recipientNotification = notification;
            if (notification.platformBrand) {
                recipientNotification = {
                    ...notification,
                    title: 'Mercado Local',
                    icon: '/api/notification-brand.svg?all_cities=1',
                    badge: '/api/notification-brand.svg?all_cities=1',
                    image: '/api/notification-event-banner.svg?all_cities=1'
                };
            } else if (notification.cityBrand) {
                const eventCity = String(notification.cityBrand.city || city || '').trim();
                recipientNotification = {
                    ...notification,
                    title: eventCity ? `${eventCity} Conecta` : 'Mercado Local',
                    icon: `/api/notification-brand.svg?city=${encodeURIComponent(eventCity)}&all_cities=0`,
                    badge: `/api/notification-brand.svg?city=${encodeURIComponent(eventCity)}&all_cities=0`,
                    image: `/api/notification-event-banner.svg?city=${encodeURIComponent(eventCity)}&all_cities=0`
                };
            }
            const response = await sendWebPush(subscription, recipientNotification);
            if (response.status === 404 || response.status === 410) {
                await pool.query('DELETE FROM push_subscriptions WHERE id = $1', [subscription.id]);
                removed++;
            } else if (response.ok) {
                sent++;
            } else {
                failed++;
                const detail = await response.text().catch(() => '');
                console.warn('Push provider rejected notification:', response.status, detail.slice(0, 300));
                failures.push({ status: response.status, message: detail.slice(0, 240) || response.statusText || 'Provedor recusou a solicitação.' });
            }
        } catch (error) {
            failed++;
            console.warn('Could not send push notification:', error.message);
            failures.push({ message: error.message });
        }
    }));
    return { matched: subscriptions.rows.length, sent, failed, removed, failures: failures.slice(0, 5), configured: true };
}

module.exports = { sendCityPush, isSupportedPushEndpoint };

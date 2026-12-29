// lib/totp.js — pure Node.js RFC 6238 TOTP / RFC 4648 Base32 (no ESM-only deps)
const crypto = require('node:crypto');

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Encode(buffer) {
    let bits = 0;
    let value = 0;
    let output = '';
    for (const byte of buffer) {
        value = (value << 8) | byte;
        bits += 8;
        while (bits >= 5) {
            output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }
    if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
    return output;
}

function base32Decode(input) {
    const clean = String(input || '').toUpperCase().replace(/[\s=-]+/g, '');
    let bits = 0;
    let value = 0;
    const bytes = [];
    for (const char of clean) {
        const index = BASE32_ALPHABET.indexOf(char);
        if (index === -1) throw new Error('Invalid Base32 character in TOTP secret');
        value = (value << 5) | index;
        bits += 5;
        if (bits >= 8) {
            bytes.push((value >>> (bits - 8)) & 0xff);
            bits -= 8;
        }
    }
    return Buffer.from(bytes);
}

function generateSecret(byteLength = 20) {
    return base32Encode(crypto.randomBytes(byteLength));
}

function hotp(secret, counter, digits = 6, algorithm = 'sha1') {
    const key = base32Decode(secret);
    const counterBuffer = Buffer.alloc(8);
    counterBuffer.writeBigUInt64BE(BigInt(counter));
    const hmac = crypto.createHmac(algorithm, key).update(counterBuffer).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const binary = (
        ((hmac[offset] & 0x7f) << 24) |
        ((hmac[offset + 1] & 0xff) << 16) |
        ((hmac[offset + 2] & 0xff) << 8) |
        (hmac[offset + 3] & 0xff)
    );
    return String(binary % (10 ** digits)).padStart(digits, '0');
}

function generateURI({ issuer, label, secret, algorithm = 'SHA1', digits = 6, period = 30 }) {
    const account = `${encodeURIComponent(issuer)}:${encodeURIComponent(label)}`;
    const params = new URLSearchParams({
        secret,
        issuer,
        algorithm: String(algorithm).toUpperCase(),
        digits: String(digits),
        period: String(period)
    });
    return `otpauth://totp/${account}?${params.toString()}`;
}

function generateSync({ secret, epoch = Math.floor(Date.now() / 1000), period = 30, digits = 6, algorithm = 'sha1' }) {
    const step = Math.floor(Number(epoch) / period);
    return hotp(secret, step, digits, algorithm);
}

function verifySync({ token, secret, epoch = Math.floor(Date.now() / 1000), period = 30, digits = 6, algorithm = 'sha1', window = 1 }) {
    const normalized = String(token || '').replace(/\s/g, '');
    if (!new RegExp(`^\\d{${digits}}$`).test(normalized)) return { valid: false };
    const tokenBuffer = Buffer.from(normalized, 'utf8');
    const currentStep = Math.floor(Number(epoch) / period);
    for (let delta = -window; delta <= window; delta++) {
        const candidateStep = currentStep + delta;
        if (candidateStep < 0) continue;
        const candidate = Buffer.from(hotp(secret, candidateStep, digits, algorithm), 'utf8');
        if (crypto.timingSafeEqual(tokenBuffer, candidate)) {
            return { valid: true, delta, epoch: candidateStep * period, timeStep: candidateStep };
        }
    }
    return { valid: false };
}

module.exports = {
    generateSecret,
    generateURI,
    generateSync,
    verifySync
};

/**
 * Token reset password: acak 256-bit, hanya HASH-nya yang disimpan di database.
 * Dipisah dari server.js supaya bisa diuji tanpa database.
 */
const crypto = require('crypto');

const RESET_TTL_MIN = 30;

function newToken() {
    return crypto.randomBytes(32).toString('base64url'); // 43 karakter, tidak bisa ditebak
}

function hashToken(token) {
    return crypto.createHash('sha256').update(String(token)).digest('hex'); // 64 karakter hex
}

// Format yang sah dari newToken(); selain itu langsung ditolak tanpa menyentuh database
function looksLikeToken(token) {
    return typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);
}

module.exports = { RESET_TTL_MIN, newToken, hashToken, looksLikeToken };

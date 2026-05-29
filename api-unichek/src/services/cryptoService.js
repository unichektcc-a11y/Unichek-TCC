/**
 * Criptografia simétrica AES-256-GCM para dados pessoais em repouso (nome, e-mail, etc.).
 * Formato armazenado: enc:v1:<base64(iv12 + tag16 + ciphertext)>
 *
 * Defina DATA_ENCRYPTION_KEY no .env (32 bytes em base64):
 *   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
 */
const crypto = require('crypto');

const PREFIX = 'enc:v1:';
const ALGO = 'aes-256-gcm';
const IV_LEN = 12;
const TAG_LEN = 16;

let _keyCache = null;

function chaveDisponivel() {
    const raw = String(process.env.DATA_ENCRYPTION_KEY || '').trim();
    return raw.length > 0;
}

function obterChave() {
    if (_keyCache) return _keyCache;
    const raw = String(process.env.DATA_ENCRYPTION_KEY || '').trim();
    if (!raw) {
        throw new Error(
            'DATA_ENCRYPTION_KEY ausente no .env. Gere com: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"',
        );
    }
    const buf = Buffer.from(raw, 'base64');
    if (buf.length !== 32) {
        throw new Error('DATA_ENCRYPTION_KEY deve ser exatamente 32 bytes em base64.');
    }
    _keyCache = buf;
    return buf;
}

function estaCriptografado(valor) {
    return typeof valor === 'string' && valor.startsWith(PREFIX);
}

/**
 * @param {string|null|undefined} texto
 * @returns {string|null|undefined}
 */
function criptografarCampo(texto) {
    if (texto === null || texto === undefined) return texto;
    const s = String(texto);
    if (!s.trim()) return s;
    if (estaCriptografado(s)) return s;
    if (!chaveDisponivel()) return s;
    const key = obterChave();
    const iv = crypto.randomBytes(IV_LEN);
    const cipher = crypto.createCipheriv(ALGO, key, iv);
    const enc = Buffer.concat([cipher.update(s, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const payload = Buffer.concat([iv, tag, enc]);
    return PREFIX + payload.toString('base64');
}

/**
 * @param {string|null|undefined} armazenado
 * @returns {string|null|undefined}
 */
function descriptografarCampo(armazenado) {
    if (armazenado === null || armazenado === undefined) return armazenado;
    const s = String(armazenado);
    if (!estaCriptografado(s)) return s;
    if (!chaveDisponivel()) {
        throw new Error('Registro criptografado, mas DATA_ENCRYPTION_KEY não está configurada.');
    }
    const key = obterChave();
    const buf = Buffer.from(s.slice(PREFIX.length), 'base64');
    const iv = buf.subarray(0, IV_LEN);
    const tag = buf.subarray(IV_LEN, IV_LEN + TAG_LEN);
    const data = buf.subarray(IV_LEN + TAG_LEN);
    const decipher = crypto.createDecipheriv(ALGO, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/**
 * Descriptografa para exibição (API/PDF). Nunca devolve ciphertext enc:v1: ao cliente.
 * @param {string|null|undefined} armazenado
 * @param {string|null|undefined} [fallback]
 */
function descriptografarCampoSeguro(armazenado, fallback = null) {
    if (armazenado === null || armazenado === undefined) return armazenado;
    const s = String(armazenado);
    if (!estaCriptografado(s)) return s;
    if (!chaveDisponivel()) {
        return fallback != null && String(fallback).trim() ? String(fallback) : null;
    }
    try {
        return descriptografarCampo(armazenado);
    } catch {
        return fallback != null && String(fallback).trim() ? String(fallback) : null;
    }
}

module.exports = {
    chaveDisponivel,
    estaCriptografado,
    criptografarCampo,
    descriptografarCampo,
    descriptografarCampoSeguro,
};

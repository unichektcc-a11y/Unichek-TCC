/**
 * Senhas: hash bcrypt (não reversível). Compatível com senhas legadas em texto puro na migração/login.
 */
const bcrypt = require('bcryptjs');

const ROUNDS = 12;

function senhaEstaComHash(valor) {
    const s = String(valor || '');
    return s.startsWith('$2a$') || s.startsWith('$2b$') || s.startsWith('$2y$');
}

async function hashSenha(senhaPura) {
    return bcrypt.hash(String(senhaPura), ROUNDS);
}

/**
 * @returns {Promise<boolean>}
 */
async function verificarSenha(senhaDigitada, senhaArmazenada) {
    if (senhaArmazenada == null || senhaArmazenada === '') return false;
    const arm = String(senhaArmazenada);
    if (senhaEstaComHash(arm)) {
        return bcrypt.compare(String(senhaDigitada), arm);
    }
    return String(senhaDigitada) === arm;
}

/** Após login com senha legada, retorna hash para gravar no banco. */
async function hashSeNecessario(senhaDigitada, senhaArmazenada) {
    const ok = await verificarSenha(senhaDigitada, senhaArmazenada);
    if (!ok) return null;
    if (senhaEstaComHash(senhaArmazenada)) return null;
    return hashSenha(senhaDigitada);
}

module.exports = {
    senhaEstaComHash,
    hashSenha,
    verificarSenha,
    hashSeNecessario,
};

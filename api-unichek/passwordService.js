/**
 * Senhas: hash bcrypt (não reversível). Compatível com senhas legadas em texto puro na migração/login.
 */
const bcrypt = require('bcryptjs');

const ROUNDS = 12;
const MIN_LEN = 8;

/** Mensagem única para o app quando a senha não atende aos requisitos. */
const MENSAGEM_REQUISITOS =
    'A senha deve ter no mínimo 8 caracteres, com letras e números.';

/**
 * Valida requisitos mínimos de senha (cadastro admin, troca obrigatória, recuperação).
 * @returns {{ ok: boolean, erros: string[], mensagem: string }}
 */
function validarSenhaRequisitos(senhaPura) {
    const s = String(senhaPura || '');
    const erros = [];
    if (s.length < MIN_LEN) erros.push(`mínimo ${MIN_LEN} caracteres`);
    if (!/[a-zA-Z]/.test(s)) erros.push('pelo menos uma letra');
    if (!/[0-9]/.test(s)) erros.push('pelo menos um número');
    return {
        ok: erros.length === 0,
        erros,
        mensagem: erros.length ? MENSAGEM_REQUISITOS : '',
    };
}

function senhaEstaComHash(valor) {
    const s = String(valor || '');
    return s.startsWith('$2a$') || s.startsWith('$2b$') || s.startsWith('$2y$');
}

async function hashSenha(senhaPura) {
    return bcrypt.hash(String(senhaPura), ROUNDS);
}

/** Hash após validar requisitos (senha escolhida pelo usuário/admin). */
async function hashSenhaComRequisitos(senhaPura) {
    const v = validarSenhaRequisitos(senhaPura);
    if (!v.ok) {
        const e = new Error(v.mensagem);
        e.codigo = 'senha_fraca';
        e.statusHttp = 400;
        throw e;
    }
    return hashSenha(senhaPura);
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
    MIN_LEN,
    MENSAGEM_REQUISITOS,
    validarSenhaRequisitos,
    senhaEstaComHash,
    hashSenha,
    hashSenhaComRequisitos,
    verificarSenha,
    hashSeNecessario,
};

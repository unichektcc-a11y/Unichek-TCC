/**
 * Camada unificada: criptografia de PII + hash de senhas.
 */
const crypto = require('./cryptoService');
const password = require('./passwordService');

function descriptografarUsuario(row) {
    if (!row || typeof row !== 'object') return row;
    return {
        ...row,
        nome: crypto.descriptografarCampoSeguro(row.nome),
        email: row.email != null ? crypto.descriptografarCampoSeguro(row.email) : row.email,
    };
}

function usuarioSemSenha(row) {
    const u = descriptografarUsuario(row);
    delete u.senha;
    return u;
}

function descriptografarSolicitacaoAcesso(row) {
    if (!row || typeof row !== 'object') return row;
    return {
        ...row,
        nome: crypto.descriptografarCampoSeguro(row.nome),
        email: row.email != null ? crypto.descriptografarCampoSeguro(row.email) : row.email,
    };
}

function emailsIguais(a, b) {
    const da = crypto.descriptografarCampoSeguro(a);
    const db = crypto.descriptografarCampoSeguro(b);
    return (
        String(da || '')
            .trim()
            .toLowerCase() ===
        String(db || '')
            .trim()
            .toLowerCase()
    );
}

/**
 * Dados prontos para INSERT/UPDATE em Usuarios (nome/e-mail cifrados; senha já hasheada).
 */
function prepararUsuarioParaBanco({ nome, ra, email, senhaHash, tipo, id_turma }) {
    const out = {
        nome: nome != null ? crypto.criptografarCampo(String(nome)) : nome,
        ra,
        email:
            email != null && String(email).trim()
                ? crypto.criptografarCampo(String(email).trim())
                : null,
        tipo,
        id_turma,
    };
    if (senhaHash !== undefined && senhaHash !== null) out.senha = senhaHash;
    return out;
}

function prepararSolicitacaoAcessoParaBanco({ nome, ra, email, tipo }) {
    return {
        nome: crypto.criptografarCampo(nome),
        ra,
        email: crypto.criptografarCampo(email),
        tipo,
    };
}

function criptografarCodigoRecuperacao(codigo) {
    return crypto.criptografarCampo(String(codigo));
}

function descriptografarCodigoRecuperacao(armazenado) {
    return crypto.descriptografarCampoSeguro(armazenado);
}

const CAMPOS_PII_LINHA = ['nome', 'email', 'nome_aluno', 'nome_professor', 'nome_criador'];

/** Descriptografa campos PII comuns em uma linha (inclui aliases de JOIN). */
function descriptografarCamposPii(row, camposExtras = []) {
    if (!row || typeof row !== 'object') return row;
    const o = { ...row };
    const campos = new Set([...CAMPOS_PII_LINHA, ...camposExtras]);
    for (const f of campos) {
        if (o[f] != null) o[f] = crypto.descriptografarCampoSeguro(o[f]);
    }
    return o;
}

function mapListaPii(lista, camposExtras) {
    return (lista || []).map((row) => descriptografarCamposPii(row, camposExtras));
}

function ordenarPorCampo(lista, campo = 'nome') {
    return [...(lista || [])].sort((a, b) =>
        String(a[campo] || '').localeCompare(String(b[campo] || ''), 'pt-BR', { sensitivity: 'base' }),
    );
}

module.exports = {
    chaveDisponivel: crypto.chaveDisponivel,
    estaCriptografado: crypto.estaCriptografado,
    criptografarCampo: crypto.criptografarCampo,
    descriptografarCampo: crypto.descriptografarCampo,
    descriptografarUsuario,
    usuarioSemSenha,
    descriptografarSolicitacaoAcesso,
    emailsIguais,
    prepararUsuarioParaBanco,
    prepararSolicitacaoAcessoParaBanco,
    criptografarCodigoRecuperacao,
    descriptografarCodigoRecuperacao,
    descriptografarCamposPii,
    mapListaPii,
    ordenarPorCampo,
    hashSenha: password.hashSenha,
    verificarSenha: password.verificarSenha,
    hashSenhaSeNecessario: password.hashSeNecessario,
    senhaEstaComHash: password.senhaEstaComHash,
};

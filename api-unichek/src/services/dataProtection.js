/**
 * Camada unificada: criptografia de PII + hash de senhas.
 */
const crypto = require('./cryptoService');
const password = require('./passwordService');

function fallbackNomeUsuario(row) {
    if (row?.ra != null && String(row.ra).trim()) return String(row.ra).trim();
    if (row?.id != null) return `Usuário #${row.id}`;
    return '';
}

function emailLimpo(valor) {
    if (valor == null) return null;
    const t = String(valor).trim();
    return t || null;
}

function descriptografarUsuario(row) {
    if (!row || typeof row !== 'object') return row;
    const fbNome = fallbackNomeUsuario(row);
    const emailDec =
        row.email != null ? crypto.descriptografarCampoSeguro(row.email, '') : null;
    return {
        ...row,
        nome: crypto.descriptografarCampoSeguro(row.nome, fbNome) ?? fbNome,
        email: emailLimpo(emailDec),
    };
}

function usuarioSemSenha(row) {
    const u = descriptografarUsuario(row);
    delete u.senha;
    return u;
}

function descriptografarSolicitacaoAcesso(row) {
    if (!row || typeof row !== 'object') return row;
    const emailDec =
        row.email != null ? crypto.descriptografarCampoSeguro(row.email) : null;
    return {
        ...row,
        nome: crypto.descriptografarCampoSeguro(row.nome),
        email: emailLimpo(emailDec),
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
/** Criptografa texto legível; se já estiver em enc:v1:, mantém (evita corromper ao re-salvar). */
function criptografarPiiParaBanco(texto) {
    if (texto === null || texto === undefined) return texto;
    const s = String(texto);
    if (!s.trim()) return s;
    if (crypto.estaCriptografado(s)) return s;
    return crypto.criptografarCampo(s);
}

function prepararUsuarioParaBanco({ nome, ra, email, senhaHash, tipo, id_turma }) {
    const out = {
        nome: nome != null ? criptografarPiiParaBanco(String(nome)) : nome,
        ra,
        email:
            email != null && String(email).trim()
                ? criptografarPiiParaBanco(String(email).trim())
                : null,
        tipo,
        id_turma,
    };
    if (senhaHash !== undefined && senhaHash !== null && String(senhaHash).trim()) {
        out.senha = senhaHash;
    }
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

const CAMPOS_PII_LINHA = [
    'nome',
    'email',
    'nome_aluno',
    'nome_professor',
    'nome_criador',
    'nome_executor',
];

function fallbackCampoPii(campo, row) {
    if (campo === 'nome_aluno') return row.ra_aluno || row.ra || '';
    if (campo === 'nome_professor' || campo === 'nome_criador') {
        return row.id_professor != null ? `Professor #${row.id_professor}` : '';
    }
    if (campo === 'nome') return fallbackNomeUsuario(row);
    if (campo === 'email') return '';
    return '';
}

/** Descriptografa campos PII comuns em uma linha (inclui aliases de JOIN). */
function descriptografarCamposPii(row, camposExtras = []) {
    if (!row || typeof row !== 'object') return row;
    const o = { ...row };
    const campos = new Set([...CAMPOS_PII_LINHA, ...camposExtras]);
    for (const f of campos) {
        if (o[f] == null) continue;
        const fb = fallbackCampoPii(f, o);
        const dec = crypto.descriptografarCampoSeguro(o[f], fb);
        o[f] = dec != null && String(dec).trim() !== '' ? dec : fb || null;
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
    validarSenhaRequisitos: password.validarSenhaRequisitos,
    MENSAGEM_REQUISITOS: password.MENSAGEM_REQUISITOS,
    hashSenha: password.hashSenha,
    hashSenhaComRequisitos: password.hashSenhaComRequisitos,
    verificarSenha: password.verificarSenha,
    hashSenhaSeNecessario: password.hashSeNecessario,
    senhaEstaComHash: password.senhaEstaComHash,
};

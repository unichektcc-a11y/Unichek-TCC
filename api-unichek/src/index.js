const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const crypto = require('crypto');
const express = require('express');
const sql = require('mssql');
const cors = require('cors');
const multer = require('multer');
const sharp = require('sharp');
const dbConfig = require('./config/dbConfig');
const {
    enviarCodigoRecuperacaoSenha,
    enviarEmailChamadoSenhaResolvido,
    enviarEmailAcessoUniCheckCriado,
} = require('./services/emailService');
const {
    registrarAuditoria,
    listarAuditoria,
    resumoAuditoria,
    contextoExecutor,
} = require('./services/auditService');
const { obterGraficosAdmin } = require('./services/adminAnalyticsService');
const { obterRelatorioAdmin } = require('./services/adminRelatorioService');
const dp = require('./services/dataProtection');
const dtBr = require('./lib/dateTimeBr');
const { registerAdminRoutes } = require('./routes/adminRoutes');
const { analisarGabaritoCapaDemo } = require('./lib/omrDemo');
const {
    montarHtmlCapaProva,
    montarHtmlProvaCompleta,
    formatarDataProvaCapa,
    ALTURAS_IMAGEM,
    normalizarImagemQuestaoDb,
} = require('./lib/capaProvaHtml');

const ALTURAS_IMAGEM_VALIDAS = new Set(Object.keys(ALTURAS_IMAGEM));
const TAMANHO_MAX_IMAGEM_BASE64 = 1_400_000;

/** Senha inicial após cadastro pelo admin ou após reset administrativo. */
const SENHA_PADRAO = '1234';

/**
 * API UniCheck — rotas Express, OMR, turmas, provas, login.
 * PII: gravar com dataProtection.prepararUsuarioParaBanco; responder com usuarioSemSenha / mapListaPii.
 * Datas exibidas: dateTimeBr (America/Sao_Paulo). Auditoria: registrarAuditoria + rotas /admin.
 */

function emailsIguais(a, b) {
    return dp.emailsIguais(a, b);
}

function usuarioSemSenha(row) {
    return dp.usuarioSemSenha(row);
}

/** Login: busca por RA/tipo e valida senha (hash bcrypt ou legado em texto). */
async function autenticarUsuarioPorRa(pool, ra, senha, tipo) {
    const temPrecisa = await usuariosTemPrecisaAlterarSenha(pool);
    const temAtivo = await usuariosTemAtivo(pool);
    const colPrecisa = temPrecisa
        ? 'precisa_alterar_senha'
        : 'CAST(0 AS BIT) AS precisa_alterar_senha';
    const colAtivo = temAtivo ? 'ativo' : 'CAST(1 AS BIT) AS ativo';
    const result = await pool
        .request()
        .input('ra', sql.VarChar, ra)
        .input('tipo', sql.VarChar, tipo)
        .query(`
            SELECT id, nome, ra, email, tipo, id_turma, senha, ${colPrecisa}, ${colAtivo}
            FROM Usuarios
            WHERE ra = @ra AND LOWER(tipo) = LOWER(@tipo)
        `);
    if (!result.recordset.length) return { status: 'invalido' };
    const row = result.recordset[0];
    const ok = await dp.verificarSenha(senha, row.senha);
    if (!ok) return { status: 'invalido' };
    if (temAtivo && (row.ativo === false || row.ativo === 0)) {
        return { status: 'inativo' };
    }
    const novoHash = await dp.hashSenhaSeNecessario(senha, row.senha);
    if (novoHash) {
        const sqlUp = temPrecisa
            ? 'UPDATE Usuarios SET senha = @sn, precisa_alterar_senha = 0 WHERE id = @id'
            : 'UPDATE Usuarios SET senha = @sn WHERE id = @id';
        await pool.request().input('id', sql.Int, row.id).input('sn', sql.VarChar, novoHash).query(sqlUp);
    }
    return { status: 'ok', row };
}

let _cacheColPrecisaAlterarSenha = null;
let _cacheRecuperacaoSenhaCompleta = null;
let _cacheColAtivo = null;

async function dboTemColuna(pool, tableName, columnName) {
    const tablesOk = new Set(['Usuarios', 'SolicitacoesSenha']);
    if (!tablesOk.has(tableName)) return false;
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(columnName)) return false;
    const r = await pool.request().query(`
        SELECT 1 AS ok FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = N'dbo' AND TABLE_NAME = N'${tableName}' AND COLUMN_NAME = N'${columnName}'
    `);
    return r.recordset.length > 0;
}

async function usuariosTemPrecisaAlterarSenha(pool) {
    if (_cacheColPrecisaAlterarSenha !== null) return _cacheColPrecisaAlterarSenha;
    try {
        _cacheColPrecisaAlterarSenha = await dboTemColuna(pool, 'Usuarios', 'precisa_alterar_senha');
    } catch {
        _cacheColPrecisaAlterarSenha = false;
    }
    return _cacheColPrecisaAlterarSenha;
}

async function usuariosTemAtivo(pool) {
    if (_cacheColAtivo !== null) return _cacheColAtivo;
    try {
        _cacheColAtivo = await dboTemColuna(pool, 'Usuarios', 'ativo');
    } catch {
        _cacheColAtivo = false;
    }
    return _cacheColAtivo;
}

async function solicitacoesSenhaTemFluxoEmail(pool) {
    if (_cacheRecuperacaoSenhaCompleta !== null) return _cacheRecuperacaoSenhaCompleta;
    try {
        const [a, b, c] = await Promise.all([
            dboTemColuna(pool, 'SolicitacoesSenha', 'email_confirmado'),
            dboTemColuna(pool, 'SolicitacoesSenha', 'codigo_verificacao'),
            dboTemColuna(pool, 'SolicitacoesSenha', 'codigo_expira'),
        ]);
        _cacheRecuperacaoSenhaCompleta = a && b && c;
    } catch {
        _cacheRecuperacaoSenhaCompleta = false;
    }
    return _cacheRecuperacaoSenhaCompleta;
}

async function queryOpcionalAdmin(request, query) {
    try {
        return await request.query(query);
    } catch (e) {
        if (/invalid object name|invalid column name/i.test(e.message || '')) return null;
        throw e;
    }
}

async function limparDependenciasTurmasAdmin(transaction, idsTurma) {
    const ids = [...new Set((idsTurma || []).map((x) => parseInt(x, 10)).filter((n) => Number.isFinite(n) && n > 0))];
    if (!ids.length) return;
    const idsSql = ids.join(',');
    const req = () => new sql.Request(transaction);
    await queryOpcionalAdmin(req(), `UPDATE dbo.Usuarios SET id_turma = NULL WHERE id_turma IN (${idsSql})`);
    await queryOpcionalAdmin(req(), `DELETE FROM dbo.Professor_Turmas WHERE id_turma IN (${idsSql})`);
    await queryOpcionalAdmin(req(), `DELETE FROM dbo.Materia_Turmas WHERE id_turma IN (${idsSql})`);
    await queryOpcionalAdmin(req(), `DELETE FROM dbo.Grade_Curricular_Conteudos WHERE id_turma IN (${idsSql})`);
    await queryOpcionalAdmin(req(), `DELETE FROM dbo.Grade_Curricular_Config WHERE id_turma IN (${idsSql})`);
    await queryOpcionalAdmin(req(), `DELETE FROM dbo.Turma_Materiais WHERE id_turma IN (${idsSql})`);
    await queryOpcionalAdmin(req(), `DELETE FROM dbo.Trabalhos_Notas WHERE id_turma IN (${idsSql})`);
    await queryOpcionalAdmin(
        req(),
        `DELETE FROM dbo.Correcoes_Prova_Omr
         WHERE id_turma IN (${idsSql})
            OR id_prova IN (SELECT id FROM dbo.Provas WHERE id_turma IN (${idsSql}))`,
    );
    await queryOpcionalAdmin(
        req(),
        `DELETE aar
         FROM dbo.Agenda_Atividade_Respostas aar
         INNER JOIN dbo.Agenda_Eventos e ON e.id = aar.id_evento
         WHERE e.id_turma IN (${idsSql})
            OR e.id_prova IN (SELECT id FROM dbo.Provas WHERE id_turma IN (${idsSql}))`,
    );
    await queryOpcionalAdmin(
        req(),
        `DELETE FROM dbo.Agenda_Eventos
         WHERE id_turma IN (${idsSql})
            OR id_prova IN (SELECT id FROM dbo.Provas WHERE id_turma IN (${idsSql}))`,
    );
    await queryOpcionalAdmin(req(), `DELETE FROM dbo.Provas WHERE id_turma IN (${idsSql})`);
}

const _colunaImagemCache = new Map();

/**
 * Devolve um trecho SQL para a SELECT que inclui as colunas `imagem` e `imagem_altura`,
 * substituindo por NULL se a coluna ainda não existir na tabela (compatibilidade com
 * bases ainda sem a migração).
 */
function colunaImagemSelect(tabela) {
    if (_colunaImagemCache.has(tabela)) return _colunaImagemCache.get(tabela);
    return _colunaImagemCache.get(tabela) || `imagem, imagem_altura`;
}

async function preCalcularDisponibilidadeImagem(pool) {
    const tabelas = ['Questoes_Prova', 'Questoes_Banco'];
    for (const t of tabelas) {
        try {
            /** COL_LENGTH('dbo.Tabela',…) costuma falhar ou dar NULL em alguns hosts — INFORMATION_SCHEMA é confiável. */
            const r = await pool.request().query(`
                SELECT CASE WHEN EXISTS (
                    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
                    WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = '${t}' AND COLUMN_NAME = 'imagem'
                ) AND EXISTS (
                    SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
                    WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = '${t}' AND COLUMN_NAME = 'imagem_altura'
                ) THEN 1 ELSE 0 END AS ok
            `);
            const ok = Number(r.recordset[0]?.ok) === 1;
            const sqlSel = ok
                ? 'imagem, imagem_altura'
                : "CAST(NULL AS NVARCHAR(MAX)) AS imagem, CAST(NULL AS NVARCHAR(20)) AS imagem_altura";
            _colunaImagemCache.set(t, sqlSel);
        } catch {
            _colunaImagemCache.set(t, "CAST(NULL AS NVARCHAR(MAX)) AS imagem, CAST(NULL AS NVARCHAR(20)) AS imagem_altura");
        }
    }
}

function tabelaTemImagem(tabela) {
    const v = _colunaImagemCache.get(tabela);
    return Boolean(v && v.trim().startsWith('imagem'));
}

async function garantirCacheImagem(pool) {
    /** Sempre atualiza o cache (rápido). Evita ficar preso em “sem coluna imagem” após migrar o SQL sem reiniciar a API. */
    await preCalcularDisponibilidadeImagem(pool);
}

async function garantirTabelaTrabalhosNotas(pool) {
    await pool.request().query(`
        IF OBJECT_ID(N'dbo.Trabalhos_Notas', N'U') IS NULL
        BEGIN
            CREATE TABLE dbo.Trabalhos_Notas (
                id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
                id_aluno INT NOT NULL,
                id_professor INT NOT NULL,
                id_turma INT NOT NULL,
                id_materia INT NOT NULL,
                titulo NVARCHAR(200) NOT NULL,
                descricao NVARCHAR(500) NULL,
                nota_zero_dez DECIMAL(5,2) NOT NULL,
                criado_em DATETIME NOT NULL CONSTRAINT DF_TrabalhosNotas_Criado DEFAULT (GETDATE()),
                atualizado_em DATETIME NOT NULL CONSTRAINT DF_TrabalhosNotas_Atualizado DEFAULT (GETDATE()),
                CONSTRAINT FK_TrabalhosNotas_Aluno FOREIGN KEY (id_aluno) REFERENCES dbo.Usuarios(id),
                CONSTRAINT FK_TrabalhosNotas_Professor FOREIGN KEY (id_professor) REFERENCES dbo.Usuarios(id),
                CONSTRAINT FK_TrabalhosNotas_Turma FOREIGN KEY (id_turma) REFERENCES dbo.Turmas(id),
                CONSTRAINT FK_TrabalhosNotas_Materia FOREIGN KEY (id_materia) REFERENCES dbo.Materias(id)
            );
        END
    `);
}

function sanitizarImagemQuestao(raw, alturaRaw) {
    if (raw == null || raw === undefined || raw === '') return { imagem: null, imagem_altura: null };
    const s = String(raw).trim();
    if (!s) return { imagem: null, imagem_altura: null };
    if (s.length > TAMANHO_MAX_IMAGEM_BASE64) {
        return { erro: 'A imagem está muito grande. Use uma resolução menor (limite ~1 MB em base64).' };
    }
    const temBase64Marker = /;base64,/i.test(s);
    const dataUrlImagem = /^data:image\//i.test(s) && temBase64Marker;
    const base64Puro = /^[A-Za-z0-9+/=\s_-]+$/.test(s);
    if (!dataUrlImagem && !base64Puro) {
        return { erro: 'Formato de imagem inválido — envie como data URL (data:image/...;base64,...) ou base64 puro.' };
    }
    let altura = String(alturaRaw || '').trim().toLowerCase();
    if (!ALTURAS_IMAGEM_VALIDAS.has(altura)) altura = 'media';
    return { imagem: s, imagem_altura: altura };
}

const uploadOmr = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 },
});

/** Buffer da imagem: multipart `foto` ou JSON `imagem` / `fotoBase64` (data URL ou base64 cru). */
function bufferImagemOmrDoRequest(req) {
    if (req.file?.buffer?.length) return req.file.buffer;
    const body = req.body;
    if (!body || typeof body !== 'object') return null;
    const raw = String(body.imagem || body.fotoBase64 || '').trim();
    if (!raw) return null;
    const lo = raw.toLowerCase();
    const marker = ';base64,';
    const idx = lo.indexOf(marker);
    const b64 = (idx !== -1 ? raw.slice(idx + marker.length) : raw).replace(/\s/g, '');
    if (b64.length < 80) return null;
    try {
        const buf = Buffer.from(b64, 'base64');
        return buf.length > 32 ? buf : null;
    } catch {
        return null;
    }
}

/** Limite do data URL da foto OMR gravada no SQL (compactada com sharp). */
const TAMANHO_MAX_FOTO_OMR_SALVAR = 450_000;

function erroEspacoSqlServer(e) {
    const msg = String(e?.message || e || '');
    return /could not allocate space|filegroup is full|disk full|901/i.test(msg);
}

function enxugarDetalhesJsonCorrecao(raw) {
    if (!raw || typeof raw !== 'string') return raw;
    try {
        const p = JSON.parse(raw);
        const fonte = Array.isArray(p) ? p : p.questoes || [];
        const questoes = fonte.map((q) => {
            const row = {
                ordem: q.ordem,
                gabarito: q.gabarito,
                leitura: q.leitura,
                certeza: q.certeza,
                acertou: q.acertou,
                alerta_multi_marca: !!q.alerta_multi_marca,
            };
            if (q.revisao_manual) row.revisao_manual = true;
            return row;
        });
        return JSON.stringify({ v: 2, questoes });
    } catch {
        return raw;
    }
}

async function compactarBufferImagemOmr(buf) {
    if (!buf || buf.length < 64) return null;
    try {
        const out = await sharp(buf)
            .rotate()
            .resize({ width: 1200, height: 1600, fit: 'inside', withoutEnlargement: true })
            .jpeg({ quality: 70, mozjpeg: true })
            .toBuffer();
        return out.length > 0 ? out : null;
    } catch {
        return buf.length <= 800_000 ? buf : null;
    }
}

/** Foto compacta para SQL; correção manual omite a imagem (só JSON leve). */
async function prepararFotoOmrParaSalvar(imageBuffer, { omitir = false } = {}) {
    if (omitir || !imageBuffer?.length) return null;
    const compact = await compactarBufferImagemOmr(imageBuffer);
    if (!compact) return null;
    const dataUrl = bufferParaDataUrlImagem(compact);
    if (!dataUrl || dataUrl.length > TAMANHO_MAX_FOTO_OMR_SALVAR) return null;
    return dataUrl;
}

function bufferParaDataUrlImagem(buf) {
    if (!buf || buf.length < 4) return null;
    const b64 = buf.toString('base64');
    if (buf[0] === 0xff && buf[1] === 0xd8) return `data:image/jpeg;base64,${b64}`;
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return `data:image/png;base64,${b64}`;
    if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46) return `data:image/webp;base64,${b64}`;
    return `data:image/jpeg;base64,${b64}`;
}

function sanitizarImagemOpcionalRevisaoAluno(s) {
    const t = String(s || '').trim();
    if (!t || !/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(t)) return null;
    if (t.length > TAMANHO_MAX_IMAGEM_BASE64) return null;
    return t;
}

/** Figura cadastrada no enunciado (Questões_Prova) — sanitizada antes de mandar ao aluno/PDF */
function imagemQuestaoParaPayloadAluno(rawImg) {
    const normalized = normalizarImagemQuestaoDb(rawImg);
    if (!normalized || !String(normalized).trim()) return undefined;
    const s = String(normalized).trim();
    if (/^https?:\/\//i.test(s)) {
        if (s.length > 4096) return undefined;
        return s;
    }
    const san = sanitizarImagemOpcionalRevisaoAluno(s);
    return san || undefined;
}

/**
 * detalhes_json legado: array de questões.
 * Novo formato: { v: 2, imagem_pdf_meio?: string, questoes: [...] }.
 */
function parseDetalhesJsonCorrecaoOmr(raw) {
    try {
        if (!raw || typeof raw !== 'string') return { questoes: [], imagem_pdf_meio: null };
        const p = JSON.parse(raw);
        if (Array.isArray(p)) return { questoes: p, imagem_pdf_meio: null };
        const questoes = Array.isArray(p.questoes) ? p.questoes : [];
        const imagem_pdf_meio = sanitizarImagemOpcionalRevisaoAluno(p.imagem_pdf_meio);
        return { questoes, imagem_pdf_meio };
    } catch {
        return { questoes: [], imagem_pdf_meio: null };
    }
}

function extrairExtrasRevisaoProfessor(req) {
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    let imagem_pdf_meio = null;
    let imagens_por_ordem = {};
    if (b.extras != null) {
        try {
            const j = typeof b.extras === 'string' ? JSON.parse(b.extras) : b.extras;
            if (j && typeof j === 'object') {
                if (j.imagem_pdf_meio) imagem_pdf_meio = j.imagem_pdf_meio;
                if (j.imagens_por_ordem && typeof j.imagens_por_ordem === 'object') {
                    imagens_por_ordem = { ...imagens_por_ordem, ...j.imagens_por_ordem };
                }
            }
        } catch {
            /* ignore */
        }
    }
    if (b.imagem_pdf_meio) imagem_pdf_meio = b.imagem_pdf_meio;
    if (b.imagens_por_ordem && typeof b.imagens_por_ordem === 'object') {
        imagens_por_ordem = { ...imagens_por_ordem, ...b.imagens_por_ordem };
    }
    const imgMeio = sanitizarImagemOpcionalRevisaoAluno(imagem_pdf_meio);
    const porOrdemLimpo = {};
    for (const [k, v] of Object.entries(imagens_por_ordem)) {
        const ord = parseInt(k, 10);
        if (!Number.isFinite(ord) || ord < 1 || ord > 200) continue;
        const san = sanitizarImagemOpcionalRevisaoAluno(v);
        if (san) porOrdemLimpo[String(ord)] = san;
    }
    return { imagem_pdf_meio: imgMeio, imagens_por_ordem: porOrdemLimpo };
}

/** Revisão manual enviada pelo professor ao registrar correção (JSON ou campo em `extras`). */
function extrairRevisaoManualProfessor(req) {
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    let raw = b.revisao_manual;
    if (raw == null && b.extras != null) {
        try {
            const j = typeof b.extras === 'string' ? JSON.parse(b.extras) : b.extras;
            if (j && typeof j === 'object' && j.revisao_manual) raw = j.revisao_manual;
        } catch {
            /* ignore */
        }
    }
    if (typeof raw === 'string') {
        try {
            raw = JSON.parse(raw);
        } catch {
            raw = null;
        }
    }
    if (!raw || typeof raw !== 'object') return null;
    const leituras = raw.leituras;
    let nz = raw.nota_zero_dez;
    if (nz !== undefined && nz !== null && nz !== '') {
        nz = Number(nz);
        nz = Number.isFinite(nz) ? Math.round(Math.min(10, Math.max(0, nz)) * 100) / 100 : null;
    } else {
        nz = null;
    }
    const mapa = {};
    if (Array.isArray(leituras)) {
        leituras.forEach((le, i) => {
            const ord = i + 1;
            const ch = String(le ?? '?')
                .trim()
                .toUpperCase()
                .charAt(0);
            mapa[ord] = LETRAS_QUESTAO.includes(ch) ? ch : '?';
        });
    } else if (leituras && typeof leituras === 'object') {
        for (const [k, v] of Object.entries(leituras)) {
            const ord = parseInt(k, 10);
            if (!Number.isFinite(ord) || ord < 1 || ord > 200) continue;
            const ch = String(v ?? '?')
                .trim()
                .toUpperCase()
                .charAt(0);
            mapa[ord] = LETRAS_QUESTAO.includes(ch) ? ch : '?';
        }
    }
    if (!Object.keys(mapa).length && nz == null) return null;
    return { leituras: mapa, nota_zero_dez: nz };
}

/** Aplica leituras/nota definidas pelo professor sobre o payload OMR antes de gravar. */
function aplicarRevisaoManualNoPayload(payload, revisao) {
    if (!revisao || !payload || !Array.isArray(payload.questoes) || !payload.questoes.length) {
        return payload;
    }
    const questoes = payload.questoes.map((q) => {
        const ord = Number(q.ordem);
        const override = revisao.leituras[ord] ?? revisao.leituras[String(ord)];
        if (override === undefined) return { ...q };
        const leitura = override === '?' ? '?' : String(override).toUpperCase().charAt(0);
        const leituraValida = leitura !== '?' && LETRAS_QUESTAO.includes(leitura);
        const gab = String(q.gabarito || '').toUpperCase().charAt(0);
        const acertou = leituraValida && leitura === gab;
        return {
            ...q,
            leitura,
            certeza: true,
            acertou,
            alerta_multi_marca: false,
            revisao_manual: true,
        };
    });
    const n = questoes.length;
    let acertos = questoes.filter((q) => q.acertou).length;
    let notaZeroDez =
        revisao.nota_zero_dez != null
            ? revisao.nota_zero_dez
            : n > 0
              ? Math.round((acertos / n) * 1000) / 100
              : 0;
    if (revisao.nota_zero_dez == null) {
        acertos = questoes.filter((q) => q.acertou).length;
    }
    const confiaveis = questoes.filter((q) => q.leitura && q.leitura !== '?');
    const totalConfiaveis = confiaveis.length;
    const acertosConfiaveis = confiaveis.filter((q) => q.acertou).length;
    const notaConfiavelZeroDez =
        totalConfiaveis > 0 ? Math.round((acertosConfiaveis / totalConfiaveis) * 1000) / 100 : notaZeroDez;
    const semLeitura = questoes.filter((q) => q.leitura === '?').length;
    return {
        ...payload,
        questoes,
        acertos,
        nota_zero_dez: notaZeroDez,
        nota_confiavel_zero_dez: revisao.nota_zero_dez != null ? revisao.nota_zero_dez : notaConfiavelZeroDez,
        total_leituras_confiaveis: totalConfiaveis,
        acertos_leituras_confiaveis: acertosConfiaveis,
        questoes_sem_marca_detectada: semLeitura,
        questoes_multi_marca: 0,
        revisao_manual_aplicada: true,
        mensagem:
            'Correção registrada com revisão manual do professor. ' +
            (revisao.nota_zero_dez != null
                ? `Nota final: ${notaZeroDez}/10.`
                : `${acertos}/${n} acerto(s) após ajuste manual — nota ${notaZeroDez}/10.`),
    };
}

/** PDF, Office, texto e imagens — materiais publicados por turma. */
const MIME_MATERIAL_PERMITIDO = new Set([
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain',
    'image/png',
    'image/jpeg',
]);

const EXT_MIME_MAP = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    txt: 'text/plain',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
};

const MAX_MATERIAL_BYTES = 16 * 1024 * 1024;

function bufferMaterialBase64DoBody(body) {
    const raw = String(body?.arquivo_base64 ?? body?.arquivoBase64 ?? '').trim();
    if (!raw) return { erro: 'Envie o arquivo em arquivo_base64 (base64 ou data URL).' };
    const lo = raw.toLowerCase();
    const marker = ';base64,';
    const idx = lo.indexOf(marker);
    const b64 = (idx !== -1 ? raw.slice(idx + marker.length) : raw).replace(/\s/g, '');
    if (b64.length < 16) return { erro: 'Arquivo em base64 inválido ou vazio.' };
    let buf;
    try {
        buf = Buffer.from(b64, 'base64');
    } catch {
        return { erro: 'Base64 inválido.' };
    }
    if (!buf.length) return { erro: 'Arquivo vazio.' };
    if (buf.length > MAX_MATERIAL_BYTES) {
        return { erro: `Arquivo acima do limite de ${Math.floor(MAX_MATERIAL_BYTES / (1024 * 1024))} MB.` };
    }
    return { buffer: buf };
}

function mimeMaterialResolvido(mimeRaw, nomeArquivo) {
    const m = String(mimeRaw || '').split(';')[0].trim().toLowerCase();
    if (MIME_MATERIAL_PERMITIDO.has(m)) return m;
    const partes = String(nomeArquivo || '').split('.');
    const ext = partes.length > 1 ? partes.pop().toLowerCase() : '';
    const byExt = EXT_MIME_MAP[ext];
    if (byExt && MIME_MATERIAL_PERMITIDO.has(byExt)) return byExt;
    return null;
}

function nomeArquivoAsciiSeguro(nome) {
    const n = String(nome || 'arquivo').replace(/[\\/:*?"<>|]/g, '_').slice(0, 180);
    if (!n.trim()) return 'arquivo.bin';
    return n;
}

function omrUploadMulterSeNecessario(req, res, next) {
    const ct = (req.headers['content-type'] || '').toLowerCase();
    if (ct.includes('multipart/form-data')) {
        return uploadOmr.single('foto')(req, res, (err) => {
            if (err) {
                return res.status(400).json({ success: false, message: err.message || 'Falha no upload da imagem.' });
            }
            next();
        });
    }
    next();
}

function validarIdsOmrMiddleware(req, res, next) {
    const idP = parseInt(req.params.pid, 10);
    const idProva = parseInt(req.params.idProva, 10);
    if (Number.isNaN(idP) || Number.isNaN(idProva)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    next();
}

function validarIdsRegistrarCorrecaoOmrMiddleware(req, res, next) {
    const pid = parseInt(req.params.pid, 10);
    const tid = parseInt(req.params.tid, 10);
    const idProva = parseInt(req.params.idProva, 10);
    const aid = parseInt(req.params.aid, 10);
    if (Number.isNaN(pid) || Number.isNaN(tid) || Number.isNaN(idProva) || Number.isNaN(aid)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    next();
}

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE'], allowedHeaders: ['Content-Type'] }));

app.get('/health', (_req, res) => {
    res.json({ success: true, service: 'unichek-api', status: 'ok' });
});

const LETRAS_QUESTAO = ['A', 'B', 'C', 'D', 'E'];

function normalizarTextoComparacaoQuestao(s) {
    return String(s ?? '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .replace(/\s+/g, ' ');
}

/** Identificador estável para detectar a mesma questão repetida na prova. */
function fingerprintQuestaoObjetiva(q) {
    const enun = normalizarTextoComparacaoQuestao(q?.enunciado);
    const opcoes = q?.opcoes || q?.alternativas;
    if (opcoes && typeof opcoes === 'object') {
        const partes = LETRAS_QUESTAO.map((L) => normalizarTextoComparacaoQuestao(opcoes[L]));
        const gab = String(q?.alternativa_correta || '')
            .trim()
            .toUpperCase()
            .charAt(0);
        return `${enun}|${partes.join('|')}|${gab}`;
    }
    return enun;
}

function fingerprintQuestaoBancoRow(row) {
    return fingerprintQuestaoObjetiva({
        enunciado: row?.enunciado,
        alternativa_correta: row?.alternativa_correta,
        opcoes: {
            A: row?.opcao_a,
            B: row?.opcao_b,
            C: row?.opcao_c,
            D: row?.opcao_d,
            E: row?.opcao_e,
        },
    });
}

/** @returns {{ ok: true } | { ok: false, status: number, message: string, indices?: number[] }} */
function detectarQuestoesObjetivasDuplicadas(lista) {
    const vistos = new Map();
    const indicesDup = new Set();
    for (let i = 0; i < lista.length; i++) {
        const fp = fingerprintQuestaoObjetiva(lista[i]);
        if (!fp || fp === '|||') continue;
        if (vistos.has(fp)) {
            indicesDup.add(i);
            indicesDup.add(vistos.get(fp));
        } else {
            vistos.set(fp, i);
        }
    }
    if (!indicesDup.size) return { ok: true };
    const nums = [...indicesDup]
        .sort((a, b) => a - b)
        .map((i) => i + 1);
    return {
        ok: false,
        status: 400,
        message: `Questões repetidas na prova (nº ${nums.join(', ')}). Cada item deve ser único — altere ou remova a duplicata.`,
        indices: [...indicesDup].sort((a, b) => a - b),
    };
}

/**
 * Valida o payload de questões objetivas (enunciado, A–E, gabarito, imagem opcional).
 * @param {unknown} questoes
 * @returns {{ ok: false, status: number, message: string } | { ok: true, lista: { enunciado: string, alternativa_correta: string, opcoes: { A: string, B: string, C: string, D: string, E: string }, imagem: string|null, imagem_altura: string|null }[] }}
 */
function sanitizarListaQuestoesObjetivas(questoes) {
    const letras = new Set(LETRAS_QUESTAO);
    if (!Array.isArray(questoes) || questoes.length === 0) {
        return { ok: false, status: 400, message: 'Inclua ao menos uma questão.' };
    }
    const listaSanitizada = [];
    for (let i = 0; i < questoes.length; i++) {
        const q = questoes[i];
        const enun = (q?.enunciado || '').trim();
        const alt = (q?.alternativa_correta || '').toUpperCase().trim();
        const altBody = q?.alternativas;
        if (!enun || !letras.has(alt)) {
            return { ok: false, status: 400, message: `Questão ${i + 1}: enunciado e gabarito (A–E) são obrigatórios.` };
        }
        if (!altBody || typeof altBody !== 'object') {
            return { ok: false, status: 400, message: `Questão ${i + 1}: envie as alternativas (A a E) pelo fluxo atual do app.` };
        }
        const opcoes = {
            A: (altBody.A ?? '').trim(),
            B: (altBody.B ?? '').trim(),
            C: (altBody.C ?? '').trim(),
            D: (altBody.D ?? '').trim(),
            E: (altBody.E ?? '').trim(),
        };
        const faltando = LETRAS_QUESTAO.filter((k) => !opcoes[k]);
        if (faltando.length) {
            return { ok: false, status: 400, message: `Questão ${i + 1}: preencha o texto das cinco alternativas (faltando conteúdo).` };
        }
        const img = sanitizarImagemQuestao(q?.imagem, q?.imagem_altura);
        if (img.erro) {
            return { ok: false, status: 400, message: `Questão ${i + 1}: ${img.erro}` };
        }
        listaSanitizada.push({
            enunciado: enun,
            alternativa_correta: alt,
            opcoes,
            imagem: img.imagem,
            imagem_altura: img.imagem_altura,
        });
    }
    const dup = detectarQuestoesObjetivasDuplicadas(listaSanitizada);
    if (!dup.ok) {
        return { ok: false, status: dup.status, message: dup.message };
    }
    return { ok: true, lista: listaSanitizada };
}

/** Gabarito vindo do SQL (char/buffer) → letra A–E para JSON seguro no app. */
function normalizarGabaritoChar(v) {
    if (v == null || v === undefined) return 'A';
    if (Buffer.isBuffer(v) && v.length > 0) {
        const ch = String.fromCharCode(v[0]).toUpperCase().trim().charAt(0);
        return LETRAS_QUESTAO.includes(ch) ? ch : 'A';
    }
    const s = String(v).trim().toUpperCase();
    const ch = s.charAt(0);
    return LETRAS_QUESTAO.includes(ch) ? ch : 'A';
}

/**
 * Lê a foto da capa OMR, compara com o gabarito cadastrado e devolve o mesmo JSON da rota `/omr-teste`.
 * @returns {Promise<{ erro: { status: number, json: object } } | { ok: true, id_turma: number|null, body: object }>}
 */
async function processarOmrProvaProfessorCore(pool, imageBuffer, idProfessor, idProva) {
    const cab = await pool.request().input('pid', sql.Int, idProfessor).input('idp', sql.Int, idProva).query(`
        SELECT p.id, p.id_turma FROM Provas p WHERE p.id = @idp AND p.id_professor = @pid
    `);
    if (!cab.recordset.length) {
        return { erro: { status: 404, json: { success: false, message: 'Prova não encontrada.' } } };
    }
    const idTurmaProva = cab.recordset[0].id_turma != null ? Number(cab.recordset[0].id_turma) : null;
    const qRows = await pool.request().input('idp', sql.Int, idProva).query(`
        SELECT ordem, alternativa_correta FROM Questoes_Prova WHERE id_prova = @idp ORDER BY ordem ASC
    `);
    if (!qRows.recordset.length) {
        return { erro: { status: 400, json: { success: false, message: 'Esta prova não tem questões.' } } };
    }
    const gabs = qRows.recordset.map((row) => normalizarGabaritoChar(row.alternativa_correta));
    const n = gabs.length;
    let capa;
    try {
        capa = await analisarGabaritoCapaDemo(imageBuffer, n);
    } catch (e) {
        throw e;
    }
    const omrPorQuestao = capa.questoes || [];
    let acertos = 0;
    let questoesMultiMarca = 0;
    const questoes = [];
    for (let i = 0; i < n; i++) {
        const omr = omrPorQuestao[i] || {
            escolhida: '?',
            contrast: 0,
            certeza: false,
            leituras: [],
            alerta_multi_marca: false,
        };
        const leu = omr.escolhida;
        const gab = gabs[i];
        const cert = !!omr.certeza;
        if (omr.alerta_multi_marca) questoesMultiMarca += 1;
        const multiMarca = !!omr.alerta_multi_marca;
        const leituraValida = leu && leu !== '?' && LETRAS_QUESTAO.includes(String(leu).toUpperCase().charAt(0));
        const acertou =
            !multiMarca && cert && leituraValida && String(leu).toUpperCase().charAt(0) === gab;
        if (acertou) acertos += 1;
        questoes.push({
            ordem: i + 1,
            gabarito: gab,
            leitura: leu,
            certeza: cert,
            acertou,
            contrast: omr.contrast,
            ratio: omr.ratio,
            leituras: omr.leituras,
            alerta_multi_marca: !!omr.alerta_multi_marca,
        });
    }
    const notaZeroDez = n > 0 ? Math.round((acertos / n) * 1000) / 100 : 0;
    const confiaveis = questoes.filter((q) => q.certeza && q.leitura && q.leitura !== '?');
    const totalConfiaveis = confiaveis.length;
    const acertosConfiaveis = confiaveis.filter((q) => q.acertou).length;
    const notaConfiavelZeroDez =
        totalConfiaveis > 0 ? Math.round((acertosConfiaveis / totalConfiaveis) * 1000) / 100 : null;
    const semLeitura = questoes.filter((q) => q.leitura === '?' && !q.alerta_multi_marca).length;
    const q1 = questoes[0];
    const avisoUso =
        'Leitura automática experimental: não use como nota oficial sem conferência humana. ' +
        'Use capa impressa com os quadrados pretos nos cantos do gabarito e foto nítida, de frente, com boa luz.';
    const body = {
        success: true,
        demo: true,
        leitura_experimental: true,
        nao_usar_como_nota_oficial: true,
        aviso_uso: avisoUso,
        total_questoes: n,
        acertos,
        nota_zero_dez: notaZeroDez,
        total_leituras_confiaveis: totalConfiaveis,
        acertos_leituras_confiaveis: acertosConfiaveis,
        nota_confiavel_zero_dez: notaConfiavelZeroDez,
        questoes_sem_marca_detectada: semLeitura,
        questoes_multi_marca: questoesMultiMarca,
        questoes,
        y_grid_escolhido: capa.y_grid_escolhido,
        omr_metodo: capa.omr_metodo,
        omr_detalhe: capa.omr_detalhe,
        omr_preview: capa.omr_preview || null,
        omr: omrPorQuestao[0] || null,
        gabarito_questao_1: q1?.gabarito,
        acertou_questao_1: !!q1?.acertou,
        nota_demo_uma_questao: q1?.acertou ? 10 : 0,
        mensagem:
            totalConfiaveis === 0
                ? `${avisoUso} Nenhuma questão com leitura confiável nesta foto — tente outro enquadramento ou mais luz.`
                : totalConfiaveis < n
                  ? `${avisoUso} Nota confiável só sobre ${totalConfiaveis}/${n} questão(ões) com leitura segura (${acertosConfiaveis} acerto(s) nesse subconjunto).`
                  : `${avisoUso} Todas as ${n} questões com leitura confiável: ${acertosConfiaveis} acerto(s). Nota (0–10) sobre leituras confiáveis: ${notaConfiavelZeroDez}.`,
    };
    return { ok: true, id_turma: idTurmaProva, body };
}

/** Mesmo dia civil no fuso de Brasília (correção OMR substituível só no dia da publicação). */
function dataCorrecaoPermiteSubstituicaoHoje(dataCorrecao) {
    return dtBr.mesmoDiaBr(dataCorrecao);
}

const formatarDataBrCurta = dtBr.formatarDataBrCurta;

class CorrecaoSubstituicaoBloqueadaError extends Error {
    constructor(dataCorrecao) {
        super('CORRECAO_SUBSTITUICAO_BLOQUEADA');
        this.name = 'CorrecaoSubstituicaoBloqueadaError';
        this.codigo = 'correcao_fora_do_prazo';
        this.data_correcao = dataCorrecao;
    }
}

/** @returns {Promise<{ existe: boolean, id?: number, criado_em?: Date, pode_substituir_hoje: boolean, nota_zero_dez?: number }>} */
async function obterStatusCorrecaoOmrAluno(pool, idProva, idAluno) {
    const r = await pool
        .request()
        .input('idp', sql.Int, idProva)
        .input('ida', sql.Int, idAluno)
        .query(`
            SELECT id,
                   COALESCE(criado_em, atualizado_em) AS data_correcao,
                   CAST(nota_zero_dez AS FLOAT) AS nota_zero_dez
            FROM dbo.Correcoes_Prova_Omr
            WHERE id_prova = @idp AND id_aluno = @ida
        `);
    if (!r.recordset.length) {
        return { existe: false, pode_substituir_hoje: true };
    }
    const row = r.recordset[0];
    const dataCorr = row.data_correcao;
    return {
        existe: true,
        id: Number(row.id),
        criado_em: dataCorr,
        data_correcao: dataCorr,
        pode_substituir_hoje: dataCorrecaoPermiteSubstituicaoHoje(dataCorr),
        nota_zero_dez: row.nota_zero_dez != null ? Number(row.nota_zero_dez) : null,
    };
}

async function gravarOuAtualizarCorrecaoOmr(pool, dados) {
    try {
        return await gravarOuAtualizarCorrecaoOmrInterno(pool, dados);
    } catch (e) {
        if (!erroEspacoSqlServer(e)) throw e;
        const leve = {
            ...dados,
            foto_omr_imagem: null,
            detalhes_json: enxugarDetalhesJsonCorrecao(dados.detalhes_json),
        };
        return await gravarOuAtualizarCorrecaoOmrInterno(pool, leve);
    }
}

async function gravarOuAtualizarCorrecaoOmrInterno(pool, dados) {
    const {
        id_prova,
        id_aluno,
        id_professor,
        id_turma,
        nota_zero_dez,
        nota_confiavel_zero_dez,
        total_questoes,
        acertos_total,
        total_leituras_confiaveis,
        detalhes_json,
        foto_omr_imagem,
    } = dados;

    const ex = await pool
        .request()
        .input('idp', sql.Int, id_prova)
        .input('ida', sql.Int, id_aluno)
        .query(`
            SELECT id, COALESCE(criado_em, atualizado_em) AS data_correcao
            FROM dbo.Correcoes_Prova_Omr
            WHERE id_prova = @idp AND id_aluno = @ida
        `);

    const nfcIn =
        nota_confiavel_zero_dez === null || nota_confiavel_zero_dez === undefined ? null : nota_confiavel_zero_dez;

    const runUpdate = async (idCor) => {
        await pool
            .request()
            .input('idc', sql.Int, idCor)
            .input('idprof', sql.Int, id_professor)
            .input('tid', sql.Int, id_turma)
            .input('nz', sql.Decimal(5, 2), nota_zero_dez)
            .input('nfc', sql.Decimal(5, 2), nfcIn)
            .input('tq', sql.Int, total_questoes)
            .input('at', sql.Int, acertos_total)
            .input('tlc', sql.Int, total_leituras_confiaveis ?? 0)
            .input('dj', sql.NVarChar(sql.MAX), detalhes_json)
            .input('foto', sql.NVarChar(sql.MAX), foto_omr_imagem ?? null)
            .query(`
            UPDATE dbo.Correcoes_Prova_Omr SET
              id_professor = @idprof,
              id_turma = @tid,
              nota_zero_dez = @nz,
              nota_confiavel_zero_dez = @nfc,
              total_questoes = @tq,
              acertos_total = @at,
              total_leituras_confiaveis = @tlc,
              detalhes_json = @dj,
              foto_omr_imagem = @foto,
              atualizado_em = GETDATE()
            WHERE id = @idc
        `);
        return { id: idCor, substituido: true };
    };

    if (ex.recordset.length) {
        const rowEx = ex.recordset[0];
        const dataCorr = rowEx.data_correcao;
        if (!dataCorrecaoPermiteSubstituicaoHoje(dataCorr)) {
            throw new CorrecaoSubstituicaoBloqueadaError(dataCorr);
        }
        const idCor = Number(rowEx.id);
        return runUpdate(idCor);
    }

    try {
        const ins = await pool
            .request()
            .input('idp', sql.Int, id_prova)
            .input('ida', sql.Int, id_aluno)
            .input('idprof', sql.Int, id_professor)
            .input('tid', sql.Int, id_turma)
            .input('nz', sql.Decimal(5, 2), nota_zero_dez)
            .input('nfc', sql.Decimal(5, 2), nfcIn)
            .input('tq', sql.Int, total_questoes)
            .input('at', sql.Int, acertos_total)
            .input('tlc', sql.Int, total_leituras_confiaveis ?? 0)
            .input('dj', sql.NVarChar(sql.MAX), detalhes_json)
            .input('foto', sql.NVarChar(sql.MAX), foto_omr_imagem ?? null)
            .query(`
        INSERT INTO dbo.Correcoes_Prova_Omr (
          id_prova, id_aluno, id_professor, id_turma, nota_zero_dez, nota_confiavel_zero_dez,
          total_questoes, acertos_total, total_leituras_confiaveis, detalhes_json, foto_omr_imagem,
          criado_em, atualizado_em
        )
        OUTPUT INSERTED.id AS id
        VALUES (@idp, @ida, @idprof, @tid, @nz, @nfc, @tq, @at, @tlc, @dj, @foto, GETDATE(), GETDATE())
    `);
        const idNovo = Number(ins.recordset[0]?.id) || null;
        return { id: idNovo, substituido: false };
    } catch (eIns) {
        const msg = String(eIns.message || '');
        const dup =
            /unique|duplicate|UX_Correcoes_Prova_Omr|2627|2601/i.test(msg) ||
            Number(eIns.number) === 2627 ||
            Number(eIns.number) === 2601;
        if (!dup) throw eIns;
        const ex2 = await pool
            .request()
            .input('idp', sql.Int, id_prova)
            .input('ida', sql.Int, id_aluno)
            .query(`
                SELECT id, COALESCE(criado_em, atualizado_em) AS data_correcao
                FROM dbo.Correcoes_Prova_Omr
                WHERE id_prova = @idp AND id_aluno = @ida
            `);
        if (!ex2.recordset.length) throw eIns;
        const dataCorr2 = ex2.recordset[0].data_correcao;
        if (!dataCorrecaoPermiteSubstituicaoHoje(dataCorr2)) {
            throw new CorrecaoSubstituicaoBloqueadaError(dataCorr2);
        }
        return runUpdate(Number(ex2.recordset[0].id));
    }
}

function serializarProvaCab(row) {
    const dc = row.dt_criacao;
    let dtIso = null;
    if (dc instanceof Date && !Number.isNaN(dc.getTime())) dtIso = dc.toISOString();
    else if (dc != null && dc !== undefined) dtIso = String(dc);
    let dataProvaIso = null;
    const dp = row.data_prova;
    if (dp instanceof Date && !Number.isNaN(dp.getTime())) {
        dataProvaIso = dtBr.extrairIsoDataSql(dp);
    } else if (dp != null && dp !== undefined) {
        const s = String(dp).trim();
        const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
        dataProvaIso = m ? m[1] : s.slice(0, 10);
    }
    return {
        id: Number(row.id),
        titulo: String(row.titulo ?? ''),
        dt_criacao: dtIso,
        data_prova: dataProvaIso,
        id_materia: Number(row.id_materia),
        id_turma: Number(row.id_turma),
        nome_materia: String(row.nome_materia ?? ''),
        nome_turma: String(row.nome_turma ?? ''),
        turno_turma: String(row.turno_turma ?? ''),
    };
}

/** Valida data da prova enviada pelo app (AAAA-MM-DD). */
function parseDataProvaBody(raw) {
    if (raw == null || raw === '') return null;
    const s = String(raw).trim();
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    const dt = new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00-03:00`);
    if (Number.isNaN(dt.getTime())) return null;
    return dt;
}

function textoDataProvaCapa(row) {
    if (row?.data_prova) return formatarDataProvaCapa(row.data_prova);
    return dtBr.formatarDataHoraBr(row?.dt_criacao, { soData: true, vazio: '' });
}

function serializarQuestoesProvaLista(rows) {
    return (rows || []).map((q) => ({
        ordem: Number(q.ordem),
        enunciado: String(q.enunciado ?? ''),
        opcao_a: String(q.opcao_a ?? ''),
        opcao_b: String(q.opcao_b ?? ''),
        opcao_c: String(q.opcao_c ?? ''),
        opcao_d: String(q.opcao_d ?? ''),
        opcao_e: String(q.opcao_e ?? ''),
        alternativa_correta: normalizarGabaritoChar(q.alternativa_correta),
        imagem: (() => {
            const img = normalizarImagemQuestaoDb(q.imagem);
            return img || null;
        })(),
        imagem_altura: q.imagem_altura != null && q.imagem_altura !== undefined ? String(q.imagem_altura) : null,
    }));
}

// ==========================================
//           ROTAS DE TURMAS
// ==========================================

function nomeCursoComTurno(nomeCurso, turno) {
    const base = String(nomeCurso || '')
        .trim()
        .replace(/\s*\([^)]*\)\s*$/g, '')
        .trim();
    const t = String(turno || '').trim();
    return t ? `${base} (${t})` : base;
}

app.get('/admin/turmas', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request().query("SELECT id, nome_turma, periodo FROM Turmas ORDER BY nome_turma ASC");
        res.json({ success: true, lista: result.recordset });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.post('/admin/turmas', async (req, res) => {
    const { nome_turma, periodo, semestres } = req.body;
    const unidadeRaw = String(req.body?.unidade_periodo || req.body?.tipo_divisao || 'semestre').toLowerCase();
    const rotuloUnidade = unidadeRaw === 'bimestre' ? 'Bimestre' : 'Semestre';
    try {
        let pool = await sql.connect(dbConfig);
        const total = parseInt(semestres) || 1;
        const nomeBaseComTurno = nomeCursoComTurno(nome_turma, periodo);
        for (let i = 1; i <= total; i++) {
            const nomeFinal = total > 1 ? `${nomeBaseComTurno} - ${i}° ${rotuloUnidade}` : nomeBaseComTurno;
            await pool.request()
                .input('nome', sql.VarChar, nomeFinal)
                .input('periodo', sql.VarChar, periodo)
                .query("INSERT INTO Turmas (nome_turma, periodo) VALUES (@nome, @periodo)");
        }
        void registrarAuditoria(pool, {
            categoria: 'turma',
            acao: 'criacao',
            descricao: `Curso criado: ${nome_turma} (${periodo}, ${total} ${rotuloUnidade.toLowerCase()}(s))`,
            entidade_tipo: 'turma',
            detalhes: { nome_turma, periodo, semestres: total, unidade_periodo: unidadeRaw === 'bimestre' ? 'bimestre' : 'semestre' },
            ...contextoExecutor(req),
        });
        res.json({ success: true, message: "Curso gerado com sucesso!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.put('/admin/turmas/GRUPO/editar', async (req, res) => {
    const { nomeAntigo, nome_turma, semestres, periodo, periodoAntigo } = req.body;
    const unidadeRaw = String(req.body?.unidade_periodo || req.body?.tipo_divisao || 'semestre').toLowerCase();
    const rotuloUnidade = unidadeRaw === 'bimestre' ? 'Bimestre' : 'Semestre';
    try {
        let pool = await sql.connect(dbConfig);
        const nomeBaseComTurno = nomeCursoComTurno(nome_turma, periodo);
        
        await pool.request()
            .input('antigoBusca', sql.VarChar, `${nomeAntigo}%`)
            .input('antigoPuro', sql.VarChar, nomeAntigo)
            .input('novoNome', sql.VarChar, nomeBaseComTurno)
            .input('novoPer', sql.VarChar, periodo)
            .input('velhoPer', sql.VarChar, periodoAntigo || periodo) 
            .query(`
                UPDATE Turmas 
                SET nome_turma = REPLACE(nome_turma, @antigoPuro, @novoNome),
                    periodo = @novoPer
                WHERE nome_turma LIKE @antigoBusca AND periodo = @velhoPer
            `);

        const atuais = await pool.request()
            .input('base', sql.VarChar, `${nomeBaseComTurno}%`)
            .input('per', sql.VarChar, periodo)
            .query("SELECT id FROM Turmas WHERE nome_turma LIKE @base AND periodo = @per ORDER BY id ASC");

        const qtdAtual = atuais.recordset.length;
        const novaQtd = parseInt(semestres);
        const manter = Math.min(qtdAtual, novaQtd);
        for (let i = 0; i < manter; i++) {
            await pool.request()
                .input('id', sql.Int, atuais.recordset[i].id)
                .input('nome', sql.VarChar, `${nomeBaseComTurno} - ${i + 1}° ${rotuloUnidade}`)
                .query("UPDATE Turmas SET nome_turma = @nome WHERE id = @id");
        }

        if (novaQtd > qtdAtual) {
            for (let i = qtdAtual + 1; i <= novaQtd; i++) {
                const nomeComPeriodo = `${nomeBaseComTurno} - ${i}° ${rotuloUnidade}`;
                await pool.request()
                    .input('n', sql.VarChar, nomeComPeriodo)
                    .input('p', sql.VarChar, periodo)
                    .query("INSERT INTO Turmas (nome_turma, periodo) VALUES (@n, @p)");
            }
        } else if (novaQtd < qtdAtual) {
            const IDsParaRemover = atuais.recordset.slice(novaQtd).map(t => t.id);
            if (IDsParaRemover.length > 0) {
                const transaction = new sql.Transaction(pool);
                await transaction.begin();
                try {
                    await limparDependenciasTurmasAdmin(transaction, IDsParaRemover);
                    await new sql.Request(transaction).query(`DELETE FROM Turmas WHERE id IN (${IDsParaRemover.join(',')})`);
                    await transaction.commit();
                } catch (e) {
                    await transaction.rollback();
                    throw e;
                }
            }
        }
        void registrarAuditoria(pool, {
            categoria: 'turma',
            acao: 'atualizacao',
            descricao: `Curso editado: ${nome_turma} (${periodo})`,
            entidade_tipo: 'turma',
            detalhes: { nomeAntigo, semestres, unidade_periodo: unidadeRaw === 'bimestre' ? 'bimestre' : 'semestre' },
            ...contextoExecutor(req),
        });
        res.json({ success: true, message: "Curso atualizado com sucesso!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.post('/admin/turmas/GRUPO/deletar', async (req, res) => {
    const { nomeBase, periodo } = req.body; 
    try {
        let pool = await sql.connect(dbConfig);
        const alvo = await pool.request()
            .input('base', sql.VarChar, `${nomeBase}%`)
            .input('per', sql.VarChar, periodo)
            .query("SELECT id FROM Turmas WHERE nome_turma LIKE @base AND periodo = @per");
        const ids = (alvo.recordset || []).map((r) => r.id);
        const transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            await limparDependenciasTurmasAdmin(transaction, ids);
            if (ids.length) {
                await new sql.Request(transaction).query(`DELETE FROM Turmas WHERE id IN (${ids.map((x) => parseInt(x, 10)).join(',')})`);
            }
            await transaction.commit();
        } catch (e) {
            await transaction.rollback();
            throw e;
        }
        
        void registrarAuditoria(pool, {
            categoria: 'turma',
            acao: 'exclusao',
            descricao: `Grupo de turmas removido: ${nomeBase} (${periodo})`,
            entidade_tipo: 'turma',
            detalhes: { nomeBase, periodo },
            ...contextoExecutor(req),
        });
        res.json({ success: true, message: "Classe removida com sucesso!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.put('/admin/turmas/:id', async (req, res) => {
    const { id } = req.params;
    const { nome_turma, periodo } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request()
            .input('id', sql.Int, id)
            .input('nome', sql.VarChar, nome_turma)
            .input('periodo', sql.VarChar, periodo)
            .query("UPDATE Turmas SET nome_turma = @nome, periodo = @periodo WHERE id = @id");
        void registrarAuditoria(pool, {
            categoria: 'turma',
            acao: 'atualizacao',
            descricao: `Turma atualizada: ${nome_turma} (id ${id})`,
            entidade_tipo: 'turma',
            entidade_id: Number(id),
            detalhes: { periodo },
            ...contextoExecutor(req),
        });
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.delete('/admin/turmas/:id', async (req, res) => {
    const { id } = req.params;
    try {
        let pool = await sql.connect(dbConfig);
        const tid = parseInt(id, 10);
        const transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            await limparDependenciasTurmasAdmin(transaction, [tid]);
            await new sql.Request(transaction).input('id', sql.Int, tid).query("DELETE FROM Turmas WHERE id = @id");
            await transaction.commit();
        } catch (e) {
            await transaction.rollback();
            throw e;
        }
        void registrarAuditoria(pool, {
            categoria: 'turma',
            acao: 'exclusao',
            descricao: `Turma removida (id ${id})`,
            entidade_tipo: 'turma',
            entidade_id: Number(id),
            ...contextoExecutor(req),
        });
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

/**
 * Lista todos os alunos para marcar quem pertence a esta turma (edita id_turma).
 */
app.get('/admin/turmas/:id/elenco-alunos-edicao', async (req, res) => {
    const tid = parseInt(req.params.id, 10);
    if (Number.isNaN(tid)) {
        return res.status(400).json({ success: false, message: 'ID de turma inválido.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const cab = await pool.request().input('tid', sql.Int, tid).query('SELECT id, nome_turma, periodo FROM Turmas WHERE id = @tid');
        if (!cab.recordset.length) {
            return res.status(404).json({ success: false, message: 'Turma não encontrada.' });
        }
        const turmaBase = cab.recordset[0];
        const turmasCurso = await pool.request()
            .input('nomeTurma', sql.NVarChar, turmaBase.nome_turma || '')
            .input('periodo', sql.VarChar, turmaBase.periodo || '')
            .query(`
                SELECT id
                FROM Turmas
                WHERE periodo = @periodo
                  AND LEFT(nome_turma, CHARINDEX(' - ', nome_turma + ' - ') - 1)
                      = LEFT(@nomeTurma, CHARINDEX(' - ', @nomeTurma + ' - ') - 1)
            `);
        const turmasIds = (turmasCurso.recordset || []).map((t) => Number(t.id)).filter(Boolean);
        const turmasIdsSql = turmasIds.length ? turmasIds.join(',') : String(tid);

        const r = await pool.request().query(`
            SELECT 
                u.id, u.nome, u.ra, u.email, u.id_turma,
                t.nome_turma AS nome_turma_atual,
                CAST(CASE WHEN u.id_turma IN (${turmasIdsSql}) THEN 1 ELSE 0 END AS BIT) AS nesta_turma
            FROM Usuarios u
            LEFT JOIN Turmas t ON u.id_turma = t.id
            WHERE LOWER(LTRIM(RTRIM(ISNULL(u.tipo, '')))) = N'aluno'
            ORDER BY nesta_turma DESC, u.nome ASC
        `);
        const lista = dp.ordenarPorCampo(
            dp.mapListaPii(r.recordset || []).map((row) => ({
                ...row,
                nesta_turma: Boolean(row.nesta_turma),
            })),
            'nome',
        );
        res.json({
            success: true,
            turma: turmaBase,
            lista,
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

/**
 * Define quais alunos fazem parte deste curso inteiro.
 * Como o cadastro atual guarda um único id_turma no aluno, o vínculo fica no primeiro período do curso.
 * Body: { "ids": [1, 2, ...] } (apenas tipo aluno).
 */
app.put('/admin/turmas/:id/membros-alunos', async (req, res) => {
    const tid = parseInt(req.params.id, 10);
    const raw = req.body?.ids;
    if (Number.isNaN(tid)) {
        return res.status(400).json({ success: false, message: 'ID de turma inválido.' });
    }
    const ids = Array.isArray(raw)
        ? [...new Set(raw.map((x) => parseInt(x, 10)).filter((n) => Number.isFinite(n) && n > 0))]
        : [];
    try {
        const pool = await sql.connect(dbConfig);
        const cab = await pool.request().input('tid', sql.Int, tid).query('SELECT id, nome_turma, periodo FROM Turmas WHERE id = @tid');
        if (!cab.recordset.length) {
            return res.status(404).json({ success: false, message: 'Turma não encontrada.' });
        }
        const turmaBase = cab.recordset[0];
        const turmasCurso = await pool.request()
            .input('nomeTurma', sql.NVarChar, turmaBase.nome_turma || '')
            .input('periodo', sql.VarChar, turmaBase.periodo || '')
            .query(`
                SELECT id
                FROM Turmas
                WHERE periodo = @periodo
                  AND LEFT(nome_turma, CHARINDEX(' - ', nome_turma + ' - ') - 1)
                      = LEFT(@nomeTurma, CHARINDEX(' - ', @nomeTurma + ' - ') - 1)
                ORDER BY id ASC
            `);
        const turmasIds = (turmasCurso.recordset || []).map((t) => Number(t.id)).filter(Boolean);
        if (turmasIds.length === 0) {
            return res.status(404).json({ success: false, message: 'Nenhum período encontrado para este curso.' });
        }
        const turmaDestino = turmasIds[0];
        const turmasIdsSql = turmasIds.join(',');

        const transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            await new sql.Request(transaction).query(`
                UPDATE Usuarios SET id_turma = NULL
                WHERE id_turma IN (${turmasIdsSql})
                  AND LOWER(LTRIM(RTRIM(ISNULL(tipo, '')))) = N'aluno'
            `);

            if (ids.length > 0) {
                const idsStr = ids.join(',');
                const ver = await new sql.Request(transaction).query(`
                    SELECT COUNT(*) AS n FROM Usuarios 
                    WHERE id IN (${idsStr}) AND LOWER(LTRIM(RTRIM(ISNULL(tipo, '')))) = N'aluno'
                `);
                const nOk = Number(ver.recordset[0]?.n) || 0;
                if (nOk !== ids.length) {
                    await transaction.rollback();
                    return res.status(400).json({
                        success: false,
                        message: 'Um ou mais IDs não correspondem a usuários do tipo aluno.',
                    });
                }
                await new sql.Request(transaction).input('tid', sql.Int, turmaDestino).query(`
                    UPDATE Usuarios SET id_turma = @tid
                    WHERE id IN (${idsStr}) AND LOWER(LTRIM(RTRIM(ISNULL(tipo, '')))) = N'aluno'
                `);
            }
            await transaction.commit();
        } catch (e) {
            await transaction.rollback().catch(() => {});
            throw e;
        }
        void registrarAuditoria(pool, {
            categoria: 'turma',
            acao: 'membros_alunos',
            descricao: `Elenco de alunos do curso ${turmaBase.nome_turma} (${turmaBase.periodo}): ${ids.length} vinculado(s)`,
            entidade_tipo: 'turma',
            entidade_id: tid,
            detalhes: { ids_alunos: ids, turma_destino_id: turmaDestino },
            ...contextoExecutor(req),
        });
        res.json({ success: true, message: 'Alunos do curso inteiro atualizados.', total_vinculados: ids.length });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.get('/admin/turmas/:id/elenco-professores-edicao', async (req, res) => {
    const tid = parseInt(req.params.id, 10);
    if (Number.isNaN(tid)) {
        return res.status(400).json({ success: false, message: 'ID de turma inválido.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const cab = await pool.request().input('tid', sql.Int, tid).query('SELECT id, nome_turma, periodo FROM Turmas WHERE id = @tid');
        if (!cab.recordset.length) {
            return res.status(404).json({ success: false, message: 'Turma não encontrada.' });
        }
        const turmaBase = cab.recordset[0];
        const r = await pool.request().input('nomeTurma', sql.NVarChar, turmaBase.nome_turma || '').input('periodo', sql.VarChar, turmaBase.periodo || '').query(`
            SELECT 
                u.id, u.nome, u.ra, u.email,
                CAST(CASE WHEN EXISTS (
                    SELECT 1
                    FROM Professor_Turmas pt
                    INNER JOIN Turmas t ON t.id = pt.id_turma
                    WHERE pt.id_usuario = u.id
                      AND t.periodo = @periodo
                      AND LEFT(t.nome_turma, CHARINDEX(' - ', t.nome_turma + ' - ') - 1)
                          = LEFT(@nomeTurma, CHARINDEX(' - ', @nomeTurma + ' - ') - 1)
                ) THEN 1 ELSE 0 END AS BIT) AS nesta_turma
            FROM Usuarios u
            WHERE LOWER(LTRIM(RTRIM(ISNULL(u.tipo, '')))) = N'professor'
            ORDER BY nesta_turma DESC, u.nome ASC
        `);
        const lista = dp.ordenarPorCampo(
            dp.mapListaPii(r.recordset || []).map((row) => ({
                ...row,
                nesta_turma: Boolean(row.nesta_turma),
            })),
            'nome',
        );
        res.json({ success: true, turma: turmaBase, lista });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.put('/admin/turmas/:id/membros-professores', async (req, res) => {
    const tid = parseInt(req.params.id, 10);
    const raw = req.body?.ids;
    if (Number.isNaN(tid)) {
        return res.status(400).json({ success: false, message: 'ID de turma inválido.' });
    }
    const ids = Array.isArray(raw)
        ? [...new Set(raw.map((x) => parseInt(x, 10)).filter((n) => Number.isFinite(n) && n > 0))]
        : [];
    try {
        const pool = await sql.connect(dbConfig);
        const cab = await pool.request().input('tid', sql.Int, tid).query('SELECT id, nome_turma, periodo FROM Turmas WHERE id = @tid');
        if (!cab.recordset.length) {
            return res.status(404).json({ success: false, message: 'Turma não encontrada.' });
        }
        const turmaBase = cab.recordset[0];
        const turmasCurso = await pool.request()
            .input('nomeTurma', sql.NVarChar, turmaBase.nome_turma || '')
            .input('periodo', sql.VarChar, turmaBase.periodo || '')
            .query(`
                SELECT id
                FROM Turmas
                WHERE periodo = @periodo
                  AND LEFT(nome_turma, CHARINDEX(' - ', nome_turma + ' - ') - 1)
                      = LEFT(@nomeTurma, CHARINDEX(' - ', @nomeTurma + ' - ') - 1)
            `);
        const turmasIds = (turmasCurso.recordset || []).map((t) => Number(t.id)).filter(Boolean);
        if (turmasIds.length === 0) {
            return res.status(404).json({ success: false, message: 'Nenhum período encontrado para este curso.' });
        }
        const turmasIdsSql = turmasIds.join(',');

        const transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            await new sql.Request(transaction).query(`DELETE FROM Professor_Turmas WHERE id_turma IN (${turmasIdsSql})`);

            if (ids.length > 0) {
                const idsStr = ids.join(',');
                const ver = await new sql.Request(transaction).query(`
                    SELECT COUNT(*) AS n FROM Usuarios 
                    WHERE id IN (${idsStr}) AND LOWER(LTRIM(RTRIM(ISNULL(tipo, '')))) = N'professor'
                `);
                const nOk = Number(ver.recordset[0]?.n) || 0;
                if (nOk !== ids.length) {
                    await transaction.rollback();
                    return res.status(400).json({
                        success: false,
                        message: 'Um ou mais IDs não correspondem a usuários do tipo professor.',
                    });
                }
                for (const idProf of ids) {
                    for (const idTurmaCurso of turmasIds) {
                        await new sql.Request(transaction)
                            .input('tid', sql.Int, idTurmaCurso)
                            .input('pid', sql.Int, idProf)
                            .query('INSERT INTO Professor_Turmas (id_usuario, id_turma) VALUES (@pid, @tid)');
                    }
                }
            }
            await transaction.commit();
        } catch (e) {
            await transaction.rollback().catch(() => {});
            throw e;
        }
        void registrarAuditoria(pool, {
            categoria: 'turma',
            acao: 'membros_professores',
            descricao: `Elenco de professores do curso ${turmaBase.nome_turma} (${turmaBase.periodo}): ${ids.length} vinculado(s)`,
            entidade_tipo: 'turma',
            entidade_id: tid,
            detalhes: { ids_professores: ids, turmas_ids: turmasIds },
            ...contextoExecutor(req),
        });
        res.json({ success: true, message: 'Professores do curso inteiro atualizados.', total_vinculados: ids.length });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==========================================
//           ROTAS DE USUÁRIOS
// ==========================================

/** Contadores rápidos para o painel do administrador no app (visão geral). */
app.get('/admin/dashboard-resumo', async (req, res) => {
    try {
        const pool = await sql.connect(dbConfig);
        let totalTurmas = 0;
        let totalMaterias = 0;
        let usuariosPorTipo = { admin: 0, professor: 0, aluno: 0, outros: 0 };
        try {
            const t = await pool.request().query('SELECT COUNT(*) AS n FROM dbo.Turmas');
            totalTurmas = Number(t.recordset[0]?.n) || 0;
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }
        try {
            const m = await pool.request().query('SELECT COUNT(*) AS n FROM dbo.Materias');
            totalMaterias = Number(m.recordset[0]?.n) || 0;
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }
        try {
            const temAtivo = await usuariosTemAtivo(pool);
            const filtroAtivo = temAtivo ? 'AND (ativo IS NULL OR ativo = 1)' : '';
            const u = await pool.request().query(`
                SELECT SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(tipo,''))))='admin' THEN 1 ELSE 0 END) AS n_admin,
                       SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(tipo,''))))='professor' THEN 1 ELSE 0 END) AS n_prof,
                       SUM(CASE WHEN LOWER(LTRIM(RTRIM(ISNULL(tipo,''))))='aluno' THEN 1 ELSE 0 END) AS n_aluno,
                       COUNT(*) AS n_total
                FROM dbo.Usuarios
                WHERE 1=1 ${filtroAtivo}
            `);
            const r0 = u.recordset[0] || {};
            usuariosPorTipo = {
                admin: Number(r0.n_admin) || 0,
                professor: Number(r0.n_prof) || 0,
                aluno: Number(r0.n_aluno) || 0,
                outros:
                    Math.max(0, (Number(r0.n_total) || 0) - (Number(r0.n_admin) || 0) - (Number(r0.n_prof) || 0) - (Number(r0.n_aluno) || 0)),
            };
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }

        let usuariosInativos = 0;
        try {
            const temAtivo = await usuariosTemAtivo(pool);
            if (temAtivo) {
                const inv = await pool.request().query('SELECT COUNT(*) AS n FROM dbo.Usuarios WHERE ativo = 0');
                usuariosInativos = Number(inv.recordset[0]?.n) || 0;
            }
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }

        let pendAcesso = 0;
        let pendSenha = 0;
        try {
            const a = await pool.request().query(
                "SELECT COUNT(*) AS n FROM dbo.SolicitacoesAcesso WHERE LOWER(status) = 'pendente'",
            );
            pendAcesso = Number(a.recordset[0]?.n) || 0;
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }
        try {
            const fluxoEmail = await solicitacoesSenhaTemFluxoEmail(pool);
            const filtroSenhaExtra = fluxoEmail ? 'AND (s.email_confirmado = 1)' : '';
            const s = await pool.request().query(`
                SELECT COUNT(*) AS n FROM dbo.SolicitacoesSenha s
                WHERE (LOWER(s.status) = 'pendente') ${filtroSenhaExtra}
            `);
            pendSenha = Number(s.recordset[0]?.n) || 0;
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }

        let totalProfVinculos = 0;
        try {
            const pv = await pool.request().query('SELECT COUNT(*) AS n FROM dbo.Professor_Turmas');
            totalProfVinculos = Number(pv.recordset[0]?.n) || 0;
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }

        const totalUsuarios =
            usuariosPorTipo.admin + usuariosPorTipo.professor + usuariosPorTipo.aluno + usuariosPorTipo.outros;

        let totalProvas = 0;
        let totalMateriaisTurma = 0;
        let totalCorrecoes = 0;
        try {
            const pr = await pool.request().query('SELECT COUNT(*) AS n FROM dbo.Provas');
            totalProvas = Number(pr.recordset[0]?.n) || 0;
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }
        try {
            const mt = await pool.request().query('SELECT COUNT(*) AS n FROM dbo.Turma_Materiais');
            totalMateriaisTurma = Number(mt.recordset[0]?.n) || 0;
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }
        try {
            const co = await pool.request().query('SELECT COUNT(*) AS n FROM dbo.Correcoes_Prova_Omr');
            totalCorrecoes = Number(co.recordset[0]?.n) || 0;
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }

        const auditResumo = await resumoAuditoria(pool);

        res.json({
            success: true,
            resumo: {
                total_turmas: totalTurmas,
                total_materias: totalMaterias,
                total_usuarios: totalUsuarios,
                usuarios_admin: usuariosPorTipo.admin,
                usuarios_professor: usuariosPorTipo.professor,
                usuarios_aluno: usuariosPorTipo.aluno,
                usuarios_inativos: usuariosInativos,
                solicitacoes_acesso_pendentes: pendAcesso,
                solicitacoes_senha_pendentes: pendSenha,
                vinculos_professor_turma: totalProfVinculos,
                total_provas: totalProvas,
                total_materiais_turma: totalMateriaisTurma,
                total_correcoes_omr: totalCorrecoes,
                auditoria: auditResumo,
            },
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Gráficos e indicadores analíticos para o painel administrativo. */
app.get('/admin/dashboard-graficos', async (req, res) => {
    try {
        const pool = await sql.connect(dbConfig);
        const graficos = await obterGraficosAdmin(pool);
        res.json({ success: true, graficos });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Relatório analítico (geral ou por área) com filtro de período. */
app.get('/admin/relatorio', async (req, res) => {
    try {
        const pool = await sql.connect(dbConfig);
        const relatorio = await obterRelatorioAdmin(pool, req.query);
        res.json({ success: true, relatorio });
    } catch (err) {
        const msg = err.message || 'Erro ao gerar relatório.';
        const status = /inválido|Informe/i.test(msg) ? 400 : 500;
        res.status(status).json({ success: false, message: msg });
    }
});

/** Logs de auditoria — cadastros, alterações e processos do app. */
app.get('/admin/auditoria-logs', async (req, res) => {
    try {
        const pool = await sql.connect(dbConfig);
        const categoria = req.query.categoria || null;
        const limite = req.query.limite || 80;
        const offset = req.query.offset || 0;
        const out = await listarAuditoria(pool, { categoria, limite, offset });
        if (!out.disponivel) {
            return res.status(503).json({
                success: false,
                lista: [],
                message: 'Tabela Audit_Log não encontrada. Execute npm run migrate-auditoria na pasta da API.',
            });
        }
        res.json({ success: true, lista: out.lista, total: out.total });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==========================================
//             ROTA DE LOGIN
// ==========================================

app.post('/login', async (req, res) => {
    const { ra, senha, tipo } = req.body;

    try {
        let pool = await sql.connect(dbConfig);
        const temPrecisa = await usuariosTemPrecisaAlterarSenha(pool);
        const auth = await autenticarUsuarioPorRa(pool, ra, senha, tipo);

        if (auth.status === 'inativo') {
            return res.json({
                success: false,
                codigo: 'usuario_inativo',
                message:
                    'Sua conta está inativa. Na tela inicial, use "Solicitar acesso" para pedir reativação ao administrador.',
            });
        }

        if (auth.status === 'ok' && auth.row) {
            const row = auth.row;
            const user = usuarioSemSenha(row);
            if (temPrecisa) {
                user.precisa_alterar_senha = Boolean(row.precisa_alterar_senha);
            } else {
                user.precisa_alterar_senha = await dp.verificarSenha(SENHA_PADRAO, row.senha);
            }
            void registrarAuditoria(pool, {
                categoria: 'acesso',
                acao: 'login',
                descricao: `Login: ${user.nome} (RA ${user.ra}, ${user.tipo})`,
                entidade_tipo: 'usuario',
                entidade_id: user.id,
                id_usuario_executor: user.id,
                nome_executor: user.nome,
                tipo_executor: user.tipo,
            });
            res.json({ success: true, user });
        } else {
            res.json({ success: false, message: 'Dados incorretos' });
        }
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Requisitos de senha para exibir no app (troca obrigatória, cadastro). */
app.get('/auth/requisitos-senha', (_req, res) => {
    res.json({
        success: true,
        minimo_caracteres: 8,
        requer_letra: true,
        requer_numero: true,
        mensagem: dp.MENSAGEM_REQUISITOS,
    });
});

app.post('/auth/definir-nova-senha-obrigatoria', async (req, res) => {
    const { ra, tipo, senha_atual, nova_senha } = req.body;
    const nova = String(nova_senha || '').trim();
    const valSenha = dp.validarSenhaRequisitos(nova);
    if (!ra || !tipo || !senha_atual || !valSenha.ok) {
        return res.status(400).json({
            success: false,
            message:
                valSenha.mensagem ||
                'Preencha RA, tipo, senha atual e uma nova senha que atenda aos requisitos.',
        });
    }
    try {
        let pool = await sql.connect(dbConfig);
        const rowAuth = await autenticarUsuarioPorRa(pool, ra, senha_atual, tipo);
        if (rowAuth.status === 'inativo') {
            return res.json({
                success: false,
                codigo: 'usuario_inativo',
                message:
                    'Sua conta está inativa. Use "Solicitar acesso" na tela inicial para pedir reativação ao administrador.',
            });
        }
        if (rowAuth.status !== 'ok' || !rowAuth.row) {
            return res.json({ success: false, message: 'Senha atual incorreta.' });
        }
        const snHash = await dp.hashSenhaComRequisitos(nova);
        const temPrecisa = await usuariosTemPrecisaAlterarSenha(pool);
        const sqlUpd = temPrecisa
            ? 'UPDATE Usuarios SET senha = @sn, precisa_alterar_senha = 0 WHERE ra = @ra AND LOWER(tipo) = LOWER(@tipo)'
            : 'UPDATE Usuarios SET senha = @sn WHERE ra = @ra AND LOWER(tipo) = LOWER(@tipo)';
        await pool
            .request()
            .input('ra', sql.VarChar, ra)
            .input('sn', sql.VarChar, snHash)
            .input('tipo', sql.VarChar, tipo)
            .query(sqlUpd);
        const colPrecisa = temPrecisa ? 'precisa_alterar_senha' : 'CAST(0 AS BIT) AS precisa_alterar_senha';
        const refreshed = await pool.request().input('ra', sql.VarChar, ra).input('tipo', sql.VarChar, tipo).query(`
                SELECT id, nome, ra, email, tipo, id_turma, ${colPrecisa}
                FROM Usuarios WHERE ra = @ra AND LOWER(tipo) = LOWER(@tipo)
            `);
        const row = refreshed.recordset[0];
        const user = usuarioSemSenha(row);
        user.precisa_alterar_senha = Boolean(row.precisa_alterar_senha);
        res.json({ success: true, user });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==========================================
//      ROTAS DO PROFESSOR — PROVAS
// ==========================================

app.get('/professor/:id/turmas', async (req, res) => {
    const idProfessor = parseInt(req.params.id, 10);
    if (Number.isNaN(idProfessor)) {
        return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request().input('id', sql.Int, idProfessor).query(`
            SELECT t.id, t.nome_turma, t.periodo 
            FROM Professor_Turmas pt 
            INNER JOIN Turmas t ON pt.id_turma = t.id 
            WHERE pt.id_usuario = @id 
            ORDER BY t.nome_turma ASC
        `);
        res.json({ success: true, lista: result.recordset });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.get('/professor/:id/materias', async (req, res) => {
    const idProfessor = parseInt(req.params.id, 10);
    if (Number.isNaN(idProfessor)) {
        return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const result = await pool.request().input('id', sql.Int, idProfessor).query(`
            SELECT DISTINCT
                m.id,
                m.nome_materia,
                t.id AS id_turma,
                t.nome_turma,
                t.periodo
            FROM Grade_Curricular_Conteudos gcc
            INNER JOIN Materias m ON m.id = gcc.id_materia
            INNER JOIN Turmas t ON t.id = gcc.id_turma
            WHERE gcc.id_professor = @id
            ORDER BY m.nome_materia ASC, t.nome_turma ASC
        `);
        const mapa = new Map();
        for (const row of result.recordset || []) {
            const id = Number(row.id);
            if (!mapa.has(id)) {
                mapa.set(id, {
                    id,
                    nome_materia: row.nome_materia,
                    turmas_ids: [],
                    turmas_nomes: '',
                    turmas: [],
                });
            }
            const item = mapa.get(id);
            item.turmas_ids.push(Number(row.id_turma));
            item.turmas.push({
                id: Number(row.id_turma),
                nome_turma: row.nome_turma,
                periodo: row.periodo,
            });
        }
        const lista = Array.from(mapa.values()).map((m) => ({
            ...m,
            turmas_nomes: m.turmas.map((t) => t.nome_turma).join(', '),
        }));
        res.json({ success: true, lista });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.get('/professor/:pid/trabalhos', async (req, res) => {
    const pid = parseInt(req.params.pid, 10);
    if (Number.isNaN(pid)) {
        return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        await garantirTabelaTrabalhosNotas(pool);
        const r = await pool.request().input('p', sql.Int, pid).query(`
            SELECT TOP 200 tn.id, tn.id_aluno, tn.id_turma, tn.id_materia, tn.titulo, tn.descricao,
                   CAST(tn.nota_zero_dez AS DECIMAL(10,2)) AS nota_zero_dez,
                   CONVERT(varchar(19), tn.atualizado_em, 120) AS atualizado_em,
                   a.nome AS nome_aluno, a.ra AS ra_aluno,
                   m.nome_materia, t.nome_turma, t.periodo AS turno_turma
            FROM Trabalhos_Notas tn
            INNER JOIN Usuarios a ON a.id = tn.id_aluno
            INNER JOIN Materias m ON m.id = tn.id_materia
            INNER JOIN Turmas t ON t.id = tn.id_turma
            WHERE tn.id_professor = @p
            ORDER BY tn.atualizado_em DESC
        `);
        res.json({ success: true, lista: dp.mapListaPii(r.recordset || []) });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/professor/:pid/trabalhos', async (req, res) => {
    const pid = parseInt(req.params.pid, 10);
    const idAluno = parseInt(req.body?.id_aluno, 10);
    const idTurma = parseInt(req.body?.id_turma, 10);
    const idMateria = parseInt(req.body?.id_materia, 10);
    const titulo = String(req.body?.titulo || '').trim();
    const descricao = String(req.body?.descricao || '').trim();
    const nota = Number(req.body?.nota_zero_dez);
    if ([pid, idAluno, idTurma, idMateria].some((n) => Number.isNaN(n)) || !titulo) {
        return res.status(400).json({ success: false, message: 'Informe aluno, turma, matéria e título do trabalho.' });
    }
    if (!Number.isFinite(nota) || nota < 0 || nota > 10) {
        return res.status(400).json({ success: false, message: 'Informe uma nota entre 0 e 10.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        await garantirTabelaTrabalhosNotas(pool);
        const vProfMat = await pool.request()
            .input('p', sql.Int, pid)
            .input('t', sql.Int, idTurma)
            .input('m', sql.Int, idMateria)
            .query('SELECT 1 AS ok FROM Grade_Curricular_Conteudos WHERE id_professor = @p AND id_turma = @t AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria nesta grade.' });
        }
        const vAluno = await pool.request()
            .input('a', sql.Int, idAluno)
            .input('t', sql.Int, idTurma)
            .query(`
                SELECT u.id
                FROM Usuarios u
                INNER JOIN Turmas tu ON tu.id = u.id_turma
                INNER JOIN Turmas alvo ON alvo.id = @t
                WHERE u.id = @a
                  AND LOWER(LTRIM(RTRIM(ISNULL(u.tipo, '')))) = 'aluno'
                  AND tu.periodo = alvo.periodo
                  AND LEFT(tu.nome_turma, CHARINDEX(' - ', tu.nome_turma + ' - ') - 1)
                      = LEFT(alvo.nome_turma, CHARINDEX(' - ', alvo.nome_turma + ' - ') - 1)
            `);
        if (!vAluno.recordset.length) {
            return res.status(404).json({ success: false, message: 'Aluno não pertence a este curso.' });
        }
        const out = await pool.request()
            .input('a', sql.Int, idAluno)
            .input('p', sql.Int, pid)
            .input('t', sql.Int, idTurma)
            .input('m', sql.Int, idMateria)
            .input('tit', sql.NVarChar(200), titulo)
            .input('des', sql.NVarChar(500), descricao || null)
            .input('nota', sql.Decimal(5, 2), nota)
            .query(`
                INSERT INTO Trabalhos_Notas (id_aluno, id_professor, id_turma, id_materia, titulo, descricao, nota_zero_dez)
                OUTPUT INSERTED.id
                VALUES (@a, @p, @t, @m, @tit, @des, @nota)
            `);
        res.status(201).json({ success: true, message: 'Nota de trabalho lançada.', id: out.recordset[0]?.id });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.delete('/professor/:pid/trabalhos/:id', async (req, res) => {
    const pid = parseInt(req.params.pid, 10);
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(pid) || Number.isNaN(id)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        await garantirTabelaTrabalhosNotas(pool);
        const del = await pool.request().input('p', sql.Int, pid).input('id', sql.Int, id).query(`
            DELETE FROM Trabalhos_Notas WHERE id = @id AND id_professor = @p
        `);
        const n = Array.isArray(del.rowsAffected) ? del.rowsAffected[0] : del.rowsAffected;
        if (!n) return res.status(404).json({ success: false, message: 'Trabalho não encontrado.' });
        res.json({ success: true, message: 'Trabalho removido.' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Provas deste professor vinculadas à turma (para correção por aluno/turma). */
app.get('/professor/:pid/turmas/:tid/provas', async (req, res) => {
    const pid = parseInt(req.params.pid, 10);
    const tid = parseInt(req.params.tid, 10);
    if (Number.isNaN(pid) || Number.isNaN(tid)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const v = await pool.request().input('p', sql.Int, pid).input('t', sql.Int, tid).query(`
            SELECT 1 AS ok FROM Professor_Turmas WHERE id_usuario = @p AND id_turma = @t
        `);
        if (!v.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não está vinculado a esta turma.' });
        }
        let result = await pool.request().input('pid', sql.Int, pid).input('tid', sql.Int, tid).query(`
            SELECT p.id, p.titulo, p.dt_criacao, p.data_prova, m.nome_materia, t.nome_turma, t.periodo AS turno_turma,
                   (SELECT COUNT(*) FROM Questoes_Prova qp WHERE qp.id_prova = p.id) AS total_questoes
            FROM Provas p
            INNER JOIN Materias m ON p.id_materia = m.id
            INNER JOIN Turmas t ON p.id_turma = t.id
            WHERE p.id_professor = @pid AND p.id_turma = @tid
            ORDER BY p.dt_criacao DESC
        `);
        res.json({ success: true, lista: result.recordset || [] });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /provas/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabelas Provas não encontradas — execute migracao_provas.sql no servidor SQL.',
                lista: [],
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Alunos da turma (tipo aluno). */
app.get('/professor/:pid/turmas/:tid/alunos', async (req, res) => {
    const pid = parseInt(req.params.pid, 10);
    const tid = parseInt(req.params.tid, 10);
    if (Number.isNaN(pid) || Number.isNaN(tid)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const v = await pool.request().input('p', sql.Int, pid).input('t', sql.Int, tid).query(`
            SELECT 1 AS ok FROM Professor_Turmas WHERE id_usuario = @p AND id_turma = @t
        `);
        if (!v.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não está vinculado a esta turma.' });
        }
        const r = await pool.request().input('t', sql.Int, tid).query(`
            SELECT u.id, u.nome, u.ra
            FROM Usuarios u
            INNER JOIN Turmas tu ON tu.id = u.id_turma
            INNER JOIN Turmas alvo ON alvo.id = @t
            WHERE LOWER(LTRIM(RTRIM(ISNULL(u.tipo, '')))) = 'aluno'
              AND tu.periodo = alvo.periodo
              AND LEFT(tu.nome_turma, CHARINDEX(' - ', tu.nome_turma + ' - ') - 1)
                  = LEFT(alvo.nome_turma, CHARINDEX(' - ', alvo.nome_turma + ' - ') - 1)
        `);
        const lista = dp.ordenarPorCampo(dp.mapListaPii(r.recordset || []), 'nome');
        res.json({ success: true, lista });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

/**
 * Correções OMR publicadas agrupadas por turma que o professor ministra —
 * permite ver médias e ajustar notas manualmente.
 */
app.get('/professor/:pid/medias-correcoes-omr', async (req, res) => {
    const pid = parseInt(req.params.pid, 10);
    if (Number.isNaN(pid)) {
        return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const rsTur = await pool.request().input('p', sql.Int, pid).query(`
            SELECT t.id AS id_turma, t.nome_turma, t.periodo AS turno_turma
            FROM Professor_Turmas pt
            INNER JOIN Turmas t ON t.id = pt.id_turma
            WHERE pt.id_usuario = @p
            ORDER BY t.nome_turma ASC
        `);
        const turmas = rsTur.recordset || [];
        const rCorr = await pool.request().input('p', sql.Int, pid).query(`
            SELECT c.id AS id_correcao,
                   c.id_prova,
                   c.id_aluno,
                   c.id_turma,
                   CAST(c.nota_zero_dez AS DECIMAL(10, 2)) AS nota_zero_dez,
                   CAST(c.nota_confiavel_zero_dez AS DECIMAL(10, 2)) AS nota_confiavel_zero_dez,
                   CONVERT(VARCHAR(19), c.atualizado_em, 120) AS atualizado_em,
                   u.nome AS nome_aluno,
                   LTRIM(RTRIM(ISNULL(u.ra, ''))) AS ra_aluno,
                   pr.titulo AS titulo_prova,
                   ISNULL(mat.nome_materia, N'') AS nome_materia
            FROM dbo.Correcoes_Prova_Omr c
            INNER JOIN Provas pr ON pr.id = c.id_prova AND pr.id_professor = @p
            INNER JOIN Usuarios u ON u.id = c.id_aluno
            LEFT JOIN dbo.Materias mat ON mat.id = pr.id_materia
            INNER JOIN dbo.Professor_Turmas pt ON pt.id_usuario = @p AND pt.id_turma = c.id_turma
            ORDER BY c.id_turma ASC, u.nome ASC, pr.titulo ASC
        `);
        const correcoes = dp.mapListaPii(rCorr.recordset || []).map((row) => ({
            ...row,
            id_correcao: Number(row.id_correcao),
            id_prova: Number(row.id_prova),
            id_aluno: Number(row.id_aluno),
            id_turma: Number(row.id_turma),
        }));
        const byTurma = Object.create(null);
        for (const t of turmas) {
            byTurma[Number(t.id_turma)] = { correcoes: [] };
        }
        for (const c of correcoes) {
            const k = Number(c.id_turma);
            if (!byTurma[k]) continue;
            byTurma[k].correcoes.push(c);
        }
        const resultado = [];
        for (const t of turmas) {
            const k = Number(t.id_turma);
            const arr = byTurma[k]?.correcoes || [];
            let mediaNo = null;
            if (arr.length) {
                const soma = arr.reduce((acc, row) => acc + Number(row.nota_zero_dez ?? 0), 0);
                mediaNo = Math.round((soma / arr.length) * 100) / 100;
            }
            resultado.push({
                id_turma: k,
                nome_turma: t.nome_turma,
                turno_turma: t.turno_turma,
                total_correcoes: arr.length,
                media_nota_zero_dez: mediaNo,
                correcoes: arr,
            });
        }
        res.json({ success: true, turmas: resultado });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /correcoes_prova_omr/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Correções OMR não configuradas — execute migracao_correcoes_prova_omr.sql.',
                turmas: [],
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Ajuste manual da nota publicada pela leitura OMR (apenas autor da prova na turma vinculada). */
app.patch('/professor/:pid/correcoes-omr/:idCorrecao', async (req, res) => {
    const pid = parseInt(req.params.pid, 10);
    const idCor = parseInt(req.params.idCorrecao, 10);
    if (Number.isNaN(pid) || Number.isNaN(idCor)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    let nz = Number(req.body?.nota_zero_dez);
    nz = Number.isFinite(nz) ? Math.round(nz * 100) / 100 : NaN;
    if (!Number.isFinite(nz) || nz < 0 || nz > 10) {
        return res.status(400).json({ success: false, message: 'Informe uma nota entre 0 e 10.' });
    }
    let nf = req.body?.nota_confiavel_zero_dez;
    if (nf === undefined || nf === null || nf === '') {
        nf = nz;
    } else {
        nf = Number(nf);
        nf = Number.isFinite(nf) ? Math.round(nf * 100) / 100 : nz;
        if (!Number.isFinite(nf) || nf < 0 || nf > 10) {
            return res.status(400).json({ success: false, message: 'Nota «confiável» deve ficar entre 0 e 10.' });
        }
    }
    try {
        const pool = await sql.connect(dbConfig);
        const chk = await pool.request().input('idc', sql.Int, idCor).input('prof', sql.Int, pid).query(`
            SELECT c.id, COALESCE(c.criado_em, c.atualizado_em) AS data_correcao
            FROM dbo.Correcoes_Prova_Omr c
            INNER JOIN dbo.Provas p ON p.id = c.id_prova AND p.id_professor = @prof
            INNER JOIN dbo.Professor_Turmas pt ON pt.id_usuario = @prof AND pt.id_turma = c.id_turma
            WHERE c.id = @idc
        `);
        if (!chk.recordset.length) {
            return res.status(404).json({
                success: false,
                message: 'Correção não encontrada ou você não pode alterá-la.',
            });
        }
        const dataCorr = chk.recordset[0].data_correcao;
        if (!dataCorrecaoPermiteSubstituicaoHoje(dataCorr)) {
            return res.status(403).json({
                success: false,
                codigo: 'correcao_fora_do_prazo',
                pode_substituir_hoje: false,
                data_correcao: dataCorr,
                message: `Esta nota só pode ser alterada no dia da publicação (${formatarDataBrCurta(dataCorr)}). O prazo para substituir a correção já encerrou.`,
            });
        }
        await pool
            .request()
            .input('idc', sql.Int, idCor)
            .input('nz', sql.Decimal(5, 2), nz)
            .input('nfc', sql.Decimal(5, 2), nf)
            .query(`
                UPDATE dbo.Correcoes_Prova_Omr
                SET nota_zero_dez = @nz,
                    nota_confiavel_zero_dez = @nfc,
                    atualizado_em = GETDATE()
                WHERE id = @idc
            `);
        res.json({
            success: true,
            message: 'Nota atualizada.',
            nota_zero_dez: nz,
            nota_confiavel_zero_dez: nf,
        });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /correcoes_prova_omr/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabela Correcoes_Prova_Omr não encontrada no servidor.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

// --- Materiais por turma (PDF, Word, etc.) ---
app.get('/professor/:pid/turmas/:tid/materiais', async (req, res) => {
    const pid = parseInt(req.params.pid, 10);
    const tid = parseInt(req.params.tid, 10);
    if (Number.isNaN(pid) || Number.isNaN(tid)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const v = await pool.request().input('p', sql.Int, pid).input('t', sql.Int, tid).query(`
            SELECT 1 AS ok FROM Professor_Turmas WHERE id_usuario = @p AND id_turma = @t
        `);
        if (!v.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não está vinculado a esta turma.' });
        }
        const r = await pool.request().input('t', sql.Int, tid).query(`
            SELECT tm.id, tm.titulo, tm.descricao, tm.nome_arquivo, tm.mime_type, tm.id_professor,
                   CONVERT(varchar(19), tm.dt_publicacao, 120) AS dt_publicacao,
                   tm.id_turma, tm.id_materia, m.nome_materia, u.nome AS nome_professor
            FROM Turma_Materiais tm
            INNER JOIN Usuarios u ON tm.id_professor = u.id
            LEFT JOIN Materias m ON tm.id_materia = m.id
            WHERE tm.id_turma = @t
            ORDER BY tm.dt_publicacao DESC
        `);
        res.json({ success: true, lista: dp.mapListaPii(r.recordset || []) });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /turma_materiais/i.test(msg)) {
            return res.status(503).json({
                success: false,
                lista: [],
                message: 'Tabela Turma_Materiais não encontrada. Execute npm run migrate-materiais-turma na pasta da API.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/professor/:pid/turmas/:tid/materiais', async (req, res) => {
    const pid = parseInt(req.params.pid, 10);
    const tid = parseInt(req.params.tid, 10);
    if (Number.isNaN(pid) || Number.isNaN(tid)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    const titulo = String(req.body?.titulo || '').trim().slice(0, 200);
    const descricaoRaw = String(req.body?.descricao || '').trim().slice(0, 500);
    const descricao = descricaoRaw.length ? descricaoRaw : null;
    const nomeArquivoIn = String(req.body?.nome_arquivo || req.body?.nomeArquivo || '').trim();
    const mimeIn = String(req.body?.mime_type || req.body?.mimeType || '').trim();
    const idMateriaBody = req.body?.id_materia ?? req.body?.idMateria;
    const idMateria =
        idMateriaBody === null || idMateriaBody === undefined || idMateriaBody === ''
            ? null
            : parseInt(String(idMateriaBody), 10);

    if (!titulo) {
        return res.status(400).json({ success: false, message: 'Informe o título do material.' });
    }
    const bufRes = bufferMaterialBase64DoBody(req.body);
    if (bufRes.erro) {
        return res.status(400).json({ success: false, message: bufRes.erro });
    }
    const nomeArquivo = nomeArquivoAsciiSeguro(nomeArquivoIn || 'arquivo');
    const mime = mimeMaterialResolvido(mimeIn, nomeArquivo);
    if (!mime) {
        return res.status(400).json({
            success: false,
            message:
                'Tipo de arquivo não permitido. Use PDF, Word, PowerPoint, Excel, TXT ou imagem PNG/JPEG.',
        });
    }

    try {
        const pool = await sql.connect(dbConfig);
        const v = await pool.request().input('p', sql.Int, pid).input('t', sql.Int, tid).query(`
            SELECT 1 AS ok FROM Professor_Turmas WHERE id_usuario = @p AND id_turma = @t
        `);
        if (!v.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não está vinculado a esta turma.' });
        }

        if (idMateria !== null && !Number.isNaN(idMateria)) {
            const vm = await pool.request()
                .input('p', sql.Int, pid)
                .input('t', sql.Int, tid)
                .input('m', sql.Int, idMateria)
                .query('SELECT 1 AS ok FROM Grade_Curricular_Conteudos WHERE id_professor = @p AND id_turma = @t AND id_materia = @m');
            if (!vm.recordset.length) {
                return res.status(403).json({ success: false, message: 'Matéria inválida ou não vinculada a você nesta grade.' });
            }
            const vt = await pool.request()
                .input('t', sql.Int, tid)
                .input('m', sql.Int, idMateria)
                .query('SELECT 1 AS ok FROM Materia_Turmas WHERE id_turma = @t AND id_materia = @m');
            if (!vt.recordset.length) {
                return res.status(400).json({ success: false, message: 'Esta matéria não está ligada à turma escolhida.' });
            }
        }

        const ins = pool.request()
            .input('tur', sql.Int, tid)
            .input('prof', sql.Int, pid)
            .input('tit', sql.NVarChar(200), titulo)
            .input('nom', sql.NVarChar(260), nomeArquivo)
            .input('mime', sql.VarChar(120), mime)
            .input('arq', sql.VarBinary(sql.MAX), bufRes.buffer);

        if (descricao !== null) {
            ins.input('des', sql.NVarChar(500), descricao);
        } else {
            ins.input('des', sql.NVarChar(500), null);
        }
        if (idMateria !== null && !Number.isNaN(idMateria)) {
            ins.input('mat', sql.Int, idMateria);
        } else {
            ins.input('mat', sql.Int, null);
        }

        const out = await ins.query(`
            INSERT INTO Turma_Materiais (id_turma, id_professor, id_materia, titulo, descricao, nome_arquivo, mime_type, arquivo)
            OUTPUT INSERTED.id
            VALUES (@tur, @prof, @mat, @tit, @des, @nom, @mime, @arq)
        `);
        const newId = out.recordset[0]?.id;
        const profRow = await pool.request().input('p', sql.Int, pid).query('SELECT nome FROM Usuarios WHERE id = @p');
        const nomeProfRaw = profRow.recordset[0]?.nome;
        const nomeProf = nomeProfRaw
            ? dp.descriptografarCamposPii({ nome: nomeProfRaw }).nome
            : `Professor #${pid}`;
        void registrarAuditoria(pool, {
            categoria: 'material',
            acao: 'publicacao',
            descricao: `Material publicado: «${titulo}» (turma id ${tid})`,
            entidade_tipo: 'material_turma',
            entidade_id: newId,
            id_usuario_executor: pid,
            nome_executor: nomeProf,
            tipo_executor: 'professor',
            detalhes: { nome_arquivo: nomeArquivo, id_materia: idMateria },
        });
        res.status(201).json({ success: true, message: 'Material publicado.', id: newId });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /turma_materiais/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabela Turma_Materiais não encontrada. Execute npm run migrate-materiais-turma na pasta da API.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

app.delete('/professor/:pid/materiais/:mid', async (req, res) => {
    const pid = parseInt(req.params.pid, 10);
    const mid = parseInt(req.params.mid, 10);
    if (Number.isNaN(pid) || Number.isNaN(mid)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const del = await pool.request().input('pid', sql.Int, pid).input('mid', sql.Int, mid).query(`
            DELETE FROM Turma_Materiais WHERE id = @mid AND id_professor = @pid
        `);
        if ((del.rowsAffected || [0])[0] === 0) {
            return res.status(404).json({ success: false, message: 'Material não encontrado ou sem permissão.' });
        }
        res.json({ success: true, message: 'Material removido.' });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /turma_materiais/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabela Turma_Materiais não encontrada. Execute npm run migrate-materiais-turma na pasta da API.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

app.get('/professor/:pid/materiais/:mid/arquivo', async (req, res) => {
    const pid = parseInt(req.params.pid, 10);
    const mid = parseInt(req.params.mid, 10);
    if (Number.isNaN(pid) || Number.isNaN(mid)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const r = await pool.request().input('pid', sql.Int, pid).input('mid', sql.Int, mid).query(`
            SELECT tm.arquivo, tm.mime_type, tm.nome_arquivo, tm.id_turma
            FROM Turma_Materiais tm
            INNER JOIN Professor_Turmas pt ON pt.id_turma = tm.id_turma AND pt.id_usuario = @pid
            WHERE tm.id = @mid
        `);
        if (!r.recordset.length) {
            return res.status(404).send('Não encontrado');
        }
        const row = r.recordset[0];
        const nome = nomeArquivoAsciiSeguro(row.nome_arquivo);
        const buf = row.arquivo;
        res.setHeader('Content-Type', String(row.mime_type || 'application/octet-stream'));
        res.setHeader('Content-Disposition', `inline; filename="${nome.replace(/"/g, '')}"`);
        res.send(Buffer.isBuffer(buf) ? buf : Buffer.from(buf));
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /turma_materiais/i.test(msg)) {
            return res.status(503).send('Migração pendente');
        }
        res.status(500).send(err.message);
    }
});

app.get('/aluno/:aid/materiais', async (req, res) => {
    const aid = parseInt(req.params.aid, 10);
    if (Number.isNaN(aid)) {
        return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const u = await pool.request().input('uid', sql.Int, aid).query(`
            SELECT id_turma FROM Usuarios WHERE id = @uid AND LOWER(LTRIM(RTRIM(ISNULL(tipo, '')))) = 'aluno'
        `);
        if (!u.recordset.length) {
            return res.status(404).json({ success: false, message: 'Aluno não encontrado.' });
        }
        const tid = u.recordset[0].id_turma;
        if (!tid) {
            return res.json({
                success: true,
                lista: [],
                message: 'Seu cadastro ainda não tem turma associada; não há materiais para exibir.',
            });
        }
        const r = await pool.request().input('t', sql.Int, tid).query(`
            SELECT tm.id, tm.titulo, tm.descricao, tm.nome_arquivo, tm.mime_type,
                   CONVERT(varchar(19), tm.dt_publicacao, 120) AS dt_publicacao,
                   tm.id_materia, m.nome_materia, u.nome AS nome_professor,
                   tmat.nome_turma, tmat.periodo AS turno_turma
            FROM Turma_Materiais tm
            INNER JOIN Turmas tmat ON tmat.id = tm.id_turma
            INNER JOIN Turmas alvo ON alvo.id = @t
            INNER JOIN Usuarios u ON tm.id_professor = u.id
            LEFT JOIN Materias m ON tm.id_materia = m.id
            WHERE tmat.periodo = alvo.periodo
              AND LEFT(tmat.nome_turma, CHARINDEX(' - ', tmat.nome_turma + ' - ') - 1)
                  = LEFT(alvo.nome_turma, CHARINDEX(' - ', alvo.nome_turma + ' - ') - 1)
            ORDER BY tm.dt_publicacao DESC
        `);
        res.json({ success: true, lista: dp.mapListaPii(r.recordset || []) });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /turma_materiais/i.test(msg)) {
            return res.status(503).json({
                success: false,
                lista: [],
                message: 'Tabela Turma_Materiais não encontrada. Execute npm run migrate-materiais-turma na pasta da API.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

app.get('/aluno/:aid/materiais/:mid/arquivo', async (req, res) => {
    const aid = parseInt(req.params.aid, 10);
    const mid = parseInt(req.params.mid, 10);
    if (Number.isNaN(aid) || Number.isNaN(mid)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const u = await pool.request().input('uid', sql.Int, aid).query(`
            SELECT id_turma FROM Usuarios WHERE id = @uid AND LOWER(LTRIM(RTRIM(ISNULL(tipo, '')))) = 'aluno'
        `);
        if (!u.recordset.length) {
            return res.status(404).send('Aluno não encontrado');
        }
        const tid = u.recordset[0].id_turma;
        if (!tid) {
            return res.status(400).send('Aluno sem turma');
        }
        const r = await pool.request().input('mid', sql.Int, mid).input('t', sql.Int, tid).query(`
            SELECT tm.arquivo, tm.mime_type, tm.nome_arquivo
            FROM Turma_Materiais tm
            INNER JOIN Turmas tmat ON tmat.id = tm.id_turma
            INNER JOIN Turmas alvo ON alvo.id = @t
            WHERE tm.id = @mid
              AND tmat.periodo = alvo.periodo
              AND LEFT(tmat.nome_turma, CHARINDEX(' - ', tmat.nome_turma + ' - ') - 1)
                  = LEFT(alvo.nome_turma, CHARINDEX(' - ', alvo.nome_turma + ' - ') - 1)
        `);
        if (!r.recordset.length) {
            return res.status(404).send('Não encontrado');
        }
        const row = r.recordset[0];
        const nome = nomeArquivoAsciiSeguro(row.nome_arquivo);
        const buf = row.arquivo;
        res.setHeader('Content-Type', String(row.mime_type || 'application/octet-stream'));
        res.setHeader('Content-Disposition', `inline; filename="${nome.replace(/"/g, '')}"`);
        res.send(Buffer.isBuffer(buf) ? buf : Buffer.from(buf));
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /turma_materiais/i.test(msg)) {
            return res.status(503).send('Migração pendente');
        }
        res.status(500).send(err.message);
    }
});

app.get('/professor/:id/provas/:idProva', async (req, res) => {
    const idProfessor = parseInt(req.params.id, 10);
    const idProva = parseInt(req.params.idProva, 10);
    if (Number.isNaN(idProfessor) || Number.isNaN(idProva)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        let pool = await sql.connect(dbConfig);
        await garantirCacheImagem(pool);
        const cab = await pool.request().input('pid', sql.Int, idProfessor).input('idp', sql.Int, idProva).query(`
            SELECT p.id, p.titulo, p.dt_criacao, p.data_prova, p.id_materia, p.id_turma,
                   m.nome_materia, t.nome_turma, t.periodo AS turno_turma
            FROM Provas p
            INNER JOIN Materias m ON p.id_materia = m.id
            INNER JOIN Turmas t ON p.id_turma = t.id
            WHERE p.id = @idp AND p.id_professor = @pid
        `);
        if (!cab.recordset.length) {
            return res.status(404).json({ success: false, message: 'Prova não encontrada ou não pertence a você.' });
        }
        const qs = await pool.request().input('idp', sql.Int, idProva).query(`
            SELECT ordem, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta,
                   ${colunaImagemSelect('Questoes_Prova')}
            FROM Questoes_Prova
            WHERE id_prova = @idp
            ORDER BY ordem ASC
        `);
        const prova = serializarProvaCab(cab.recordset[0]);
        const questoes = serializarQuestoesProvaLista(qs.recordset);
        const payload = JSON.stringify({ success: true, prova, questoes });
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.status(200).send(payload);
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /provas/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabelas Provas não encontradas — execute migracao_provas.sql no servidor SQL.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Capa OMR (folha de respostas) com matéria, data, professor e título preenchidos a partir da prova.
 *  Aceita ?versao=professor para retornar a capa com as bolhas do gabarito já preenchidas.
 */
app.get('/professor/:pid/provas/:idProva/capa', async (req, res) => {
    const idP = parseInt(req.params.pid, 10);
    const idProva = parseInt(req.params.idProva, 10);
    const versaoProfessor = String(req.query.versao || '').toLowerCase() === 'professor';
    if (Number.isNaN(idP) || Number.isNaN(idProva)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        let pool = await sql.connect(dbConfig);
        const cab = await pool.request().input('pid', sql.Int, idP).input('idp', sql.Int, idProva).query(`
            SELECT p.titulo, p.dt_criacao, p.data_prova, m.nome_materia, t.nome_turma, t.periodo AS turno_turma,
                   u.nome AS nome_professor
            FROM Provas p
            INNER JOIN Materias m ON p.id_materia = m.id
            INNER JOIN Turmas t ON p.id_turma = t.id
            INNER JOIN Usuarios u ON p.id_professor = u.id
            WHERE p.id = @idp AND p.id_professor = @pid
        `);
        if (!cab.recordset.length) {
            return res.status(404).json({ success: false, message: 'Prova não encontrada ou não pertence a você.' });
        }
        const qs = await pool.request().input('idp', sql.Int, idProva).query(`
            SELECT alternativa_correta FROM Questoes_Prova WHERE id_prova = @idp ORDER BY ordem ASC
        `);
        const gabarito = qs.recordset.map((q) => normalizarGabaritoChar(q.alternativa_correta));
        const row = dp.descriptografarCamposPii(cab.recordset[0]);
        const html = montarHtmlCapaProva(
            {
                materia: row.nome_materia,
                nome_turma: row.nome_turma,
                turno_turma: row.turno_turma,
                dataTexto: textoDataProvaCapa(row),
                professorNome: row.nome_professor,
                titulo: row.titulo,
            },
            {
                numeroQuestoes: gabarito.length || 10,
                gabarito: versaoProfessor ? gabarito : null,
                versaoProfessor,
            },
        );
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(html);
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /provas/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabelas Provas não encontradas — execute migracao_provas.sql no servidor SQL.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

/** PDF combinado: capa (com gabarito preenchido na versão professor) + questões.
 *  Retorna HTML pronto para impressão (Print.printToFileAsync no app converte em PDF).
 *  ?versao=professor|aluno (padrão: aluno).
 */
app.get('/professor/:pid/provas/:idProva/pdf-completo', async (req, res) => {
    const idP = parseInt(req.params.pid, 10);
    const idProva = parseInt(req.params.idProva, 10);
    const versaoProfessor = String(req.query.versao || 'aluno').toLowerCase() === 'professor';
    if (Number.isNaN(idP) || Number.isNaN(idProva)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        let pool = await sql.connect(dbConfig);
        await garantirCacheImagem(pool);
        const cab = await pool.request().input('pid', sql.Int, idP).input('idp', sql.Int, idProva).query(`
            SELECT p.titulo, p.dt_criacao, p.data_prova, p.id_materia, p.id_turma,
                   m.nome_materia, t.nome_turma, t.periodo AS turno_turma,
                   u.nome AS nome_professor
            FROM Provas p
            INNER JOIN Materias m ON p.id_materia = m.id
            INNER JOIN Turmas t ON p.id_turma = t.id
            INNER JOIN Usuarios u ON p.id_professor = u.id
            WHERE p.id = @idp AND p.id_professor = @pid
        `);
        if (!cab.recordset.length) {
            return res.status(404).json({ success: false, message: 'Prova não encontrada ou não pertence a você.' });
        }
        const qs = await pool.request().input('idp', sql.Int, idProva).query(`
            SELECT ordem, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta,
                   ${colunaImagemSelect('Questoes_Prova')}
            FROM Questoes_Prova
            WHERE id_prova = @idp
            ORDER BY ordem ASC
        `);
        const questoes = serializarQuestoesProvaLista(qs.recordset);
        const row = dp.descriptografarCamposPii(cab.recordset[0]);
        const html = montarHtmlProvaCompleta(
            {
                titulo: row.titulo,
                nome_materia: row.nome_materia,
                nome_turma: row.nome_turma,
                turno_turma: row.turno_turma,
                dt_criacao: row.dt_criacao,
                data_prova: row.data_prova,
                professorNome: row.nome_professor,
            },
            questoes,
            { versaoProfessor },
        );
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(html);
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /provas/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabelas Provas não encontradas — execute migracao_provas.sql no servidor SQL.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

app.delete('/professor/:pid/provas/:idProva', async (req, res) => {
    const idP = parseInt(req.params.pid, 10);
    const idProva = parseInt(req.params.idProva, 10);
    if (Number.isNaN(idP) || Number.isNaN(idProva)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        let pool = await sql.connect(dbConfig);
        const del = await pool.request().input('pid', sql.Int, idP).input('idp', sql.Int, idProva).query(`
            DELETE FROM Provas WHERE id = @idp AND id_professor = @pid
        `);
        const ra = del.rowsAffected;
        const n = Array.isArray(ra) ? ra[0] : ra;
        if (!n) {
            return res.status(404).json({ success: false, message: 'Prova não encontrada ou não pertence a você.' });
        }
        res.json({ success: true, message: 'Prova excluída com sucesso.' });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /provas/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabelas Provas não encontradas — execute migracao_provas.sql no servidor SQL.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Laboratório OMR: foto da área do gabarito (tabela única na capa); compara todas as questões da prova.
 *  Aceita multipart (campo `foto`) ou JSON `{ "imagem": "data:image/jpeg;base64,..." }` (recomendado no app Expo).
 */
app.post(
    '/professor/:pid/provas/:idProva/omr-teste',
    validarIdsOmrMiddleware,
    omrUploadMulterSeNecessario,
    async (req, res) => {
        const idP = parseInt(req.params.pid, 10);
        const idProva = parseInt(req.params.idProva, 10);
        const imageBuffer = bufferImagemOmrDoRequest(req);
        if (!imageBuffer?.length) {
            return res.status(400).json({
                success: false,
                message:
                    'Envie a imagem: multipart com campo "foto" ou JSON com "imagem" (data URL ou base64 puro, mín. ~64 bytes).',
            });
        }
        try {
            let pool = await sql.connect(dbConfig);
            const out = await processarOmrProvaProfessorCore(pool, imageBuffer, idP, idProva);
            if (out.erro) {
                return res.status(out.erro.status).json(out.erro.json);
            }
            return res.json(out.body);
        } catch (e) {
            const msg = e.message || '';
            if (/unsupported image format|Input buffer/i.test(msg)) {
                return res.status(400).json({
                    success: false,
                    message: 'Imagem inválida ou formato não suportado. Use JPEG ou PNG.',
                });
            }
            res.status(500).json({ success: false, message: msg });
        }
    },
);

/** Status da correção OMR (existe? pode substituir hoje?). */
app.get(
    '/professor/:pid/turmas/:tid/provas/:idProva/correcao-omr-aluno/:aid',
    validarIdsRegistrarCorrecaoOmrMiddleware,
    async (req, res) => {
        const idP = parseInt(req.params.pid, 10);
        const tid = parseInt(req.params.tid, 10);
        const idProva = parseInt(req.params.idProva, 10);
        const idAluno = parseInt(req.params.aid, 10);
        try {
            const pool = await sql.connect(dbConfig);
            const vProfTur = await pool.request().input('p', sql.Int, idP).input('t', sql.Int, tid).query(`
                SELECT 1 AS ok FROM Professor_Turmas WHERE id_usuario = @p AND id_turma = @t
            `);
            if (!vProfTur.recordset.length) {
                return res.status(403).json({ success: false, message: 'Você não está vinculado a esta turma.' });
            }
            const status = await obterStatusCorrecaoOmrAluno(pool, idProva, idAluno);
            return res.json({
                success: true,
                ...status,
                data_correcao_formatada: status.data_correcao
                    ? formatarDataBrCurta(status.data_correcao)
                    : null,
                mensagem: !status.existe
                    ? 'Nenhuma correção publicada ainda para este aluno nesta prova.'
                    : status.pode_substituir_hoje
                      ? 'Você pode substituir a correção até o fim de hoje (mesmo dia da publicação).'
                      : `Correção publicada em ${formatarDataBrCurta(status.data_correcao)}. Substituição não permitida após esse dia.`,
            });
        } catch (err) {
            const msg = err.message || '';
            if (/invalid column name.*criado_em/i.test(msg)) {
                return res.status(503).json({
                    success: false,
                    message: 'Execute npm run migrate-correcoes-criado-em no servidor (coluna criado_em).',
                });
            }
            res.status(500).json({ success: false, message: msg });
        }
    },
);

/** Registra nota + detalhes OMR por aluno para uma prova da turma (upsert por prova/aluno).
 * Mesmo formato de imagem da rota `/omr-teste`. Exige vínculos turma ↔ professor ↔ prova ↔ aluno coerentes.
 * Substituição só no mesmo dia civil da primeira publicação (criado_em).
 */
app.post(
    '/professor/:pid/turmas/:tid/provas/:idProva/registrar-correcao-aluno/:aid',
    validarIdsRegistrarCorrecaoOmrMiddleware,
    omrUploadMulterSeNecessario,
    async (req, res) => {
        const idP = parseInt(req.params.pid, 10);
        const tid = parseInt(req.params.tid, 10);
        const idProva = parseInt(req.params.idProva, 10);
        const idAluno = parseInt(req.params.aid, 10);
        const imageBuffer = bufferImagemOmrDoRequest(req);
        if (!imageBuffer?.length) {
            return res.status(400).json({
                success: false,
                message:
                    'Envie a imagem: multipart com campo "foto" ou JSON com "imagem" (data URL ou base64 puro, mín. ~64 bytes).',
            });
        }
        try {
            const pool = await sql.connect(dbConfig);

            const vProfTur = await pool.request().input('p', sql.Int, idP).input('t', sql.Int, tid).query(`
                SELECT 1 AS ok FROM Professor_Turmas WHERE id_usuario = @p AND id_turma = @t
            `);
            if (!vProfTur.recordset.length) {
                return res.status(403).json({ success: false, message: 'Você não está vinculado a esta turma.' });
            }

            const vp = await pool.request().input('idp', sql.Int, idProva).query(`
                SELECT id_turma, id_professor FROM Provas WHERE id = @idp
            `);
            if (!vp.recordset.length) {
                return res.status(404).json({ success: false, message: 'Prova não encontrada.' });
            }
            const rowP = vp.recordset[0];
            const idProfDb = Number(rowP.id_professor);
            const idTurProva = rowP.id_turma != null ? Number(rowP.id_turma) : NaN;
            if (idProfDb !== idP) {
                return res.status(403).json({ success: false, message: 'Esta prova não pertence a você.' });
            }
            if (Number.isNaN(idTurProva) || idTurProva !== tid) {
                return res.status(400).json({
                    success: false,
                    message: 'A prova selecionada não pertence a esta turma. Escolha outra turma ou outra prova.',
                });
            }

            const va = await pool
                .request()
                .input('ida', sql.Int, idAluno)
                .input('t', sql.Int, tid)
                .query(`
                    SELECT u.id
                    FROM Usuarios u
                    INNER JOIN Turmas tu ON tu.id = u.id_turma
                    INNER JOIN Turmas alvo ON alvo.id = @t
                    WHERE u.id = @ida
                      AND LOWER(LTRIM(RTRIM(ISNULL(u.tipo, '')))) = 'aluno'
                      AND tu.periodo = alvo.periodo
                      AND LEFT(tu.nome_turma, CHARINDEX(' - ', tu.nome_turma + ' - ') - 1)
                          = LEFT(alvo.nome_turma, CHARINDEX(' - ', alvo.nome_turma + ' - ') - 1)
                `);
            if (!va.recordset.length) {
                return res.status(404).json({ success: false, message: 'Aluno não encontrado neste curso.' });
            }

            let statusPrevio;
            try {
                statusPrevio = await obterStatusCorrecaoOmrAluno(pool, idProva, idAluno);
            } catch (eStatus) {
                const mSt = String(eStatus.message || '');
                if (/invalid column name.*criado_em/i.test(mSt)) {
                    return res.status(503).json({
                        success: false,
                        message: 'Execute npm run migrate-correcoes-criado-em no servidor (coluna criado_em).',
                    });
                }
                throw eStatus;
            }
            if (statusPrevio.existe && !statusPrevio.pode_substituir_hoje) {
                return res.status(403).json({
                    success: false,
                    codigo: 'correcao_fora_do_prazo',
                    pode_substituir_hoje: false,
                    data_correcao: statusPrevio.data_correcao,
                    nota_zero_dez: statusPrevio.nota_zero_dez,
                    message: `Esta prova já foi corrigida para este aluno em ${formatarDataBrCurta(statusPrevio.data_correcao)}. Só é possível substituir no mesmo dia da publicação.`,
                });
            }

            const out = await processarOmrProvaProfessorCore(pool, imageBuffer, idP, idProva);
            if (out.erro) {
                return res.status(out.erro.status).json(out.erro.json);
            }
            const revisaoManual = extrairRevisaoManualProfessor(req);
            const payload = revisaoManual ? aplicarRevisaoManualNoPayload(out.body, revisaoManual) : out.body;
            const questoes = payload.questoes || [];
            const extras = revisaoManual
                ? { imagem_pdf_meio: null, imagens_por_ordem: {} }
                : extrairExtrasRevisaoProfessor(req);

            /** Detalhes armazenados para o portal do aluno (sem buffers enormes das leituras brutas). */
            const slim = questoes.map((q) => {
                const row = {
                    ordem: q.ordem,
                    gabarito: q.gabarito,
                    leitura: q.leitura,
                    certeza: q.certeza,
                    acertou: q.acertou,
                    alerta_multi_marca: !!q.alerta_multi_marca,
                };
                if (q.revisao_manual) row.revisao_manual = true;
                const img =
                    extras.imagens_por_ordem[String(Number(q.ordem))] ||
                    extras.imagens_por_ordem[Number(q.ordem)];
                const imgSan = sanitizarImagemOpcionalRevisaoAluno(img);
                if (imgSan) row.imagem_revisao_opcional = imgSan;
                return row;
            });

            const fotoOmrStored = await prepararFotoOmrParaSalvar(imageBuffer, { omitir: !!revisaoManual });

            const detalhesEnvelope = JSON.stringify({
                v: 2,
                imagem_pdf_meio: extras.imagem_pdf_meio || null,
                questoes: slim,
            });

            try {
                const gravacao = await gravarOuAtualizarCorrecaoOmr(pool, {
                    id_prova: idProva,
                    id_aluno: idAluno,
                    id_professor: idP,
                    id_turma: tid,
                    nota_zero_dez: payload.nota_zero_dez,
                    nota_confiavel_zero_dez: payload.nota_confiavel_zero_dez,
                    total_questoes: payload.total_questoes,
                    acertos_total: payload.acertos,
                    total_leituras_confiaveis: payload.total_leituras_confiaveis,
                    detalhes_json: detalhesEnvelope,
                    foto_omr_imagem: fotoOmrStored,
                });
                return res.json({
                    ...payload,
                    gravado: true,
                    correcao_substituida: !!gravacao.substituido,
                    id_correcao: gravacao.id,
                    id_aluno: idAluno,
                    id_turma: tid,
                    revisao_manual_aplicada: !!revisaoManual,
                    mensagem:
                        (payload.mensagem || '') +
                        (gravacao.substituido
                            ? ' Correção anterior deste aluno nesta prova foi substituída.'
                            : ' Correção registrada para o aluno.'),
                });
            } catch (ePersist) {
                if (ePersist instanceof CorrecaoSubstituicaoBloqueadaError) {
                    const d = ePersist.data_correcao;
                    return res.status(403).json({
                        success: false,
                        codigo: 'correcao_fora_do_prazo',
                        pode_substituir_hoje: false,
                        data_correcao: d,
                        message: `Esta prova já foi corrigida para este aluno em ${formatarDataBrCurta(d)}. Só é possível substituir no mesmo dia da publicação.`,
                    });
                }
                const m = String(ePersist.message || '');
                if (/invalid column name.*criado_em/i.test(m)) {
                    return res.status(503).json({
                        success: false,
                        message: 'Execute npm run migrate-correcoes-criado-em no servidor (coluna criado_em).',
                    });
                }
                if (/invalid column name.*foto_omr_imagem/i.test(m)) {
                    return res.status(503).json({
                        success: false,
                        message:
                            'Execute migracao_correcoes_prova_imagens.sql no SQL Server para guardar a foto da correção.',
                    });
                }
                if (/invalid object name/i.test(m) && /correcoes_prova_omr/i.test(m)) {
                    return res.status(503).json({
                        success: false,
                        message:
                            'Tabela Correcoes_Prova_Omr não encontrada. Execute migracao_correcoes_prova_omr.sql no SQL Server.',
                    });
                }
                if (erroEspacoSqlServer(ePersist)) {
                    return res.status(507).json({
                        success: false,
                        codigo: 'banco_sem_espaco',
                        message:
                            'O banco de dados está sem espaço em disco. Peça ao administrador do servidor SQL para liberar ou ampliar o banco unichekdb.',
                    });
                }
                throw ePersist;
            }
        } catch (e) {
            const msg = e.message || '';
            if (/unsupported image format|Input buffer/i.test(msg)) {
                return res.status(400).json({
                    success: false,
                    message: 'Imagem inválida ou formato não suportado. Use JPEG ou PNG.',
                });
            }
            res.status(500).json({ success: false, message: msg });
        }
    },
);

/** Resumo geral do professor (visão geral da Home).
 *  Retorna contadores e listagem dos próximos eventos da agenda + últimas provas.
 */
app.get('/professor/:id/resumo', async (req, res) => {
    const idProfessor = parseInt(req.params.id, 10);
    if (Number.isNaN(idProfessor)) {
        return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    try {
        const pool = await sql.connect(dbConfig);

        let totalProvas = 0;
        try {
            const r = await pool.request().input('pid', sql.Int, idProfessor).query(
                'SELECT COUNT(*) AS n FROM Provas WHERE id_professor = @pid',
            );
            totalProvas = r.recordset[0]?.n ?? 0;
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }

        let totalQuestoesBanco = 0;
        try {
            const r = await pool.request().input('pid', sql.Int, idProfessor).query(
                'SELECT COUNT(*) AS n FROM Questoes_Banco WHERE id_professor_criador = @pid',
            );
            totalQuestoesBanco = r.recordset[0]?.n ?? 0;
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }

        const tur = await pool.request().input('pid', sql.Int, idProfessor).query(
            'SELECT COUNT(*) AS n FROM Professor_Turmas WHERE id_usuario = @pid',
        );
        const totalTurmas = tur.recordset[0]?.n ?? 0;

        let totalMaterias = 0;
        try {
            const r = await pool.request().input('pid', sql.Int, idProfessor).query(
                'SELECT COUNT(*) AS n FROM Materia_Professores WHERE id_professor = @pid',
            );
            totalMaterias = r.recordset[0]?.n ?? 0;
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }

        let ultimasProvas = [];
        try {
            const r = await pool.request().input('pid', sql.Int, idProfessor).query(`
                SELECT TOP 5 p.id, p.titulo, p.dt_criacao,
                       m.nome_materia, t.nome_turma, t.periodo AS turno_turma
                FROM Provas p
                INNER JOIN Materias m ON p.id_materia = m.id
                INNER JOIN Turmas t ON p.id_turma = t.id
                WHERE p.id_professor = @pid
                ORDER BY p.dt_criacao DESC
            `);
            ultimasProvas = r.recordset || [];
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }

        let proximosEventos = [];
        try {
            const r = await pool.request().input('pid', sql.Int, idProfessor).query(`
                SELECT TOP 5 e.id, e.tipo, e.titulo,
                       CONVERT(varchar(10), e.data_evento, 23) AS data_evento,
                       e.hora, t.nome_turma, t.periodo AS turno_turma
                FROM Agenda_Eventos e
                INNER JOIN Turmas t ON e.id_turma = t.id
                WHERE e.id_professor = @pid AND e.data_evento >= CAST(GETDATE() AS DATE)
                ORDER BY e.data_evento ASC, ISNULL(e.hora, '') ASC
            `);
            proximosEventos = r.recordset || [];
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }

        res.json({
            success: true,
            resumo: {
                total_provas: totalProvas,
                total_questoes_banco: totalQuestoesBanco,
                total_turmas: totalTurmas,
                total_materias: totalMaterias,
                proximos_eventos: proximosEventos,
                ultimas_provas: ultimasProvas,
            },
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Resumo geral do aluno (visão geral da Home). */
app.get('/aluno/:id/resumo', async (req, res) => {
    const idAluno = parseInt(req.params.id, 10);
    if (Number.isNaN(idAluno)) {
        return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    try {
        const pool = await sql.connect(dbConfig);

        const u = await pool.request().input('uid', sql.Int, idAluno).query(`
            SELECT u.id, u.nome, u.id_turma, t.nome_turma, t.periodo AS turno_turma
            FROM Usuarios u LEFT JOIN Turmas t ON u.id_turma = t.id
            WHERE u.id = @uid AND LOWER(LTRIM(RTRIM(ISNULL(u.tipo, '')))) = 'aluno'
        `);
        if (!u.recordset.length) {
            return res.status(404).json({ success: false, message: 'Aluno não encontrado.' });
        }
        const aluno = dp.descriptografarCamposPii(u.recordset[0]);

        let proximosEventos = [];
        let totalProvasFuturas = 0;
        if (aluno.id_turma) {
            try {
                const r = await pool.request().input('tid', sql.Int, aluno.id_turma).query(`
                    SELECT TOP 5 e.id, e.tipo, e.titulo,
                           CONVERT(varchar(10), e.data_evento, 23) AS data_evento,
                           e.hora
                    FROM Agenda_Eventos e
                    INNER JOIN Turmas te ON te.id = e.id_turma
                    INNER JOIN Turmas alvo ON alvo.id = @tid
                    WHERE e.data_evento >= CAST(GETDATE() AS DATE)
                      AND te.periodo = alvo.periodo
                      AND LEFT(te.nome_turma, CHARINDEX(' - ', te.nome_turma + ' - ') - 1)
                          = LEFT(alvo.nome_turma, CHARINDEX(' - ', alvo.nome_turma + ' - ') - 1)
                    ORDER BY e.data_evento ASC, ISNULL(e.hora, '') ASC
                `);
                proximosEventos = r.recordset || [];
                const c = await pool.request().input('tid', sql.Int, aluno.id_turma).query(`
                    SELECT COUNT(*) AS n FROM Agenda_Eventos
                    INNER JOIN Turmas te ON te.id = Agenda_Eventos.id_turma
                    INNER JOIN Turmas alvo ON alvo.id = @tid
                    WHERE tipo = 'prova' AND data_evento >= CAST(GETDATE() AS DATE)
                      AND te.periodo = alvo.periodo
                      AND LEFT(te.nome_turma, CHARINDEX(' - ', te.nome_turma + ' - ') - 1)
                          = LEFT(alvo.nome_turma, CHARINDEX(' - ', alvo.nome_turma + ' - ') - 1)
                `);
                totalProvasFuturas = c.recordset[0]?.n ?? 0;
            } catch (e) {
                if (!/invalid object name/i.test(e.message || '')) throw e;
            }
        }

        let totalCorrecoesOmr = 0;
        let mediaNotaCorrecoesOmr = null;
        try {
            const nc = await pool.request().input('uid', sql.Int, idAluno).query(`
                SELECT COUNT(*) AS n, AVG(CAST(nota_zero_dez AS FLOAT)) AS media
                FROM dbo.Correcoes_Prova_Omr
                WHERE id_aluno = @uid
            `);
            totalCorrecoesOmr = Number(nc.recordset[0]?.n) || 0;
            const m = nc.recordset[0]?.media;
            if (m != null && !Number.isNaN(Number(m))) {
                mediaNotaCorrecoesOmr = Math.round(Number(m) * 100) / 100;
            }
        } catch (e) {
            if (!/invalid object name/i.test(e.message || '')) throw e;
        }

        res.json({
            success: true,
            resumo: {
                turma: aluno.nome_turma || null,
                turno_turma: aluno.turno_turma || null,
                total_eventos_futuros: proximosEventos.length,
                total_provas_futuras: totalProvasFuturas,
                proximos_eventos: proximosEventos,
                total_correcoes_prova_publicadas: totalCorrecoesOmr,
                media_notas_correcoes: mediaNotaCorrecoesOmr,
            },
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.get('/aluno/:id/boletim', async (req, res) => {
    const idAluno = parseInt(req.params.id, 10);
    if (Number.isNaN(idAluno)) {
        return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const u = await pool.request().input('uid', sql.Int, idAluno).query(`
            SELECT u.id, u.nome, u.id_turma, t.nome_turma, t.periodo AS turno_turma
            FROM Usuarios u
            LEFT JOIN Turmas t ON u.id_turma = t.id
            WHERE u.id = @uid AND LOWER(LTRIM(RTRIM(ISNULL(u.tipo, '')))) = 'aluno'
        `);
        if (!u.recordset.length) {
            return res.status(404).json({ success: false, message: 'Aluno não encontrado.' });
        }
        const aluno = dp.descriptografarCamposPii(u.recordset[0]);
        if (!aluno.id_turma) {
            return res.json({
                success: true,
                boletim: {
                    turma: null,
                    turno_turma: null,
                    materias: [],
                },
                message: 'Aluno ainda não está vinculado a um curso.',
            });
        }

        const materiasRes = await pool.request().input('tid', sql.Int, aluno.id_turma).query(`
            SELECT gcc.id_turma, gcc.id_materia, m.nome_materia,
                   gcc.conteudo_semestre, gcc.conteudo_bimestre_1, gcc.conteudo_bimestre_2,
                   gcc.id_professor, prof.nome AS nome_professor,
                   gcc.ementa_pdf_nome,
                   CAST(CASE WHEN gcc.ementa_pdf IS NULL THEN 0 ELSE 1 END AS BIT) AS tem_ementa_pdf
            FROM Grade_Curricular_Conteudos gcc
            INNER JOIN Materias m ON m.id = gcc.id_materia
            LEFT JOIN Usuarios prof ON prof.id = gcc.id_professor
            WHERE gcc.id_turma = @tid
            ORDER BY m.nome_materia ASC
        `);

        await garantirTabelaTrabalhosNotas(pool);

        const provasRes = await pool.request().input('aid', sql.Int, idAluno).input('tid', sql.Int, aluno.id_turma).query(`
            SELECT p.id_materia,
                   p.id AS id_prova,
                   p.titulo,
                   CAST(c.nota_zero_dez AS DECIMAL(10,2)) AS nota_zero_dez,
                   CONVERT(varchar(19), c.atualizado_em, 120) AS atualizado_em
            FROM Correcoes_Prova_Omr c
            INNER JOIN Provas p ON p.id = c.id_prova
            WHERE c.id_aluno = @aid AND c.id_turma = @tid
            ORDER BY p.id_materia ASC, c.atualizado_em DESC
        `);
        /** Uma prova por matéria no boletim: usa a correção (gabarito) mais recente. */
        const provaPorMateria = {};
        const totalCorrecoesPorMateria = {};
        for (const row of provasRes.recordset || []) {
            const idMateria = Number(row.id_materia);
            totalCorrecoesPorMateria[idMateria] = (totalCorrecoesPorMateria[idMateria] || 0) + 1;
            if (!provaPorMateria[idMateria]) {
                provaPorMateria[idMateria] = {
                    id_prova: Number(row.id_prova),
                    titulo: row.titulo,
                    nota_zero_dez: row.nota_zero_dez != null ? Number(row.nota_zero_dez) : null,
                    atualizado_em: row.atualizado_em,
                };
            }
        }

        const trabalhosRes = await pool.request().input('aid', sql.Int, idAluno).input('tid', sql.Int, aluno.id_turma).query(`
            SELECT id, id_materia, titulo, descricao,
                   CAST(nota_zero_dez AS DECIMAL(10,2)) AS nota_zero_dez,
                   CONVERT(varchar(19), atualizado_em, 120) AS atualizado_em
            FROM Trabalhos_Notas
            WHERE id_aluno = @aid AND id_turma = @tid
            ORDER BY atualizado_em ASC
        `);
        const trabalhosPorMateria = {};
        for (const row of trabalhosRes.recordset || []) {
            const idMateria = Number(row.id_materia);
            if (!trabalhosPorMateria[idMateria]) trabalhosPorMateria[idMateria] = [];
            trabalhosPorMateria[idMateria].push({
                id: Number(row.id),
                titulo: row.titulo,
                descricao: row.descricao || '',
                nota_zero_dez: row.nota_zero_dez != null ? Number(row.nota_zero_dez) : null,
                atualizado_em: row.atualizado_em,
            });
        }

        const materias = dp.mapListaPii(materiasRes.recordset || []).map((m) => {
            const idMateria = Number(m.id_materia);
            const prova = provaPorMateria[idMateria] || null;
            const trabalhos = trabalhosPorMateria[idMateria] || [];
            const notasValidas = [prova, ...trabalhos]
                .filter(Boolean)
                .map((n) => n.nota_zero_dez)
                .filter((n) => n != null && Number.isFinite(Number(n)))
                .map(Number);
            const media = notasValidas.length
                ? Math.round((notasValidas.reduce((a, b) => a + b, 0) / notasValidas.length) * 100) / 100
                : null;
            return {
                id_materia: idMateria,
                nome_materia: m.nome_materia,
                id_professor: m.id_professor ? Number(m.id_professor) : null,
                nome_professor: m.nome_professor || '',
                conteudo_semestre: m.conteudo_semestre || '',
                conteudo_bimestre_1: m.conteudo_bimestre_1 || '',
                conteudo_bimestre_2: m.conteudo_bimestre_2 || '',
                tem_ementa_pdf: Boolean(m.tem_ementa_pdf),
                ementa_pdf_nome: m.ementa_pdf_nome || '',
                total_correcoes: totalCorrecoesPorMateria[idMateria] || 0,
                prova,
                trabalhos,
                media,
            };
        });

        res.json({
            success: true,
            boletim: {
                turma: aluno.nome_turma || null,
                turno_turma: aluno.turno_turma || null,
                id_turma: aluno.id_turma,
                materias,
            },
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.get('/aluno/:aid/boletim/materias/:idMateria/ementa-pdf', async (req, res) => {
    const idAluno = parseInt(req.params.aid, 10);
    const idMateria = parseInt(req.params.idMateria, 10);
    if (Number.isNaN(idAluno) || Number.isNaN(idMateria)) {
        return res.status(400).send('IDs inválidos.');
    }
    try {
        const pool = await sql.connect(dbConfig);
        const u = await pool.request().input('uid', sql.Int, idAluno).query(`
            SELECT id_turma FROM Usuarios
            WHERE id = @uid AND LOWER(LTRIM(RTRIM(ISNULL(tipo, '')))) = 'aluno'
        `);
        const tid = u.recordset[0]?.id_turma;
        if (!tid) return res.status(404).send('Aluno sem curso.');
        const r = await pool.request().input('t', sql.Int, tid).input('m', sql.Int, idMateria).query(`
            SELECT ementa_pdf, ementa_pdf_nome, ementa_pdf_mime
            FROM Grade_Curricular_Conteudos
            WHERE id_turma = @t AND id_materia = @m AND ementa_pdf IS NOT NULL
        `);
        if (!r.recordset.length) return res.status(404).send('Ementa não encontrada.');
        const row = r.recordset[0];
        res.setHeader('Content-Type', row.ementa_pdf_mime || 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${String(row.ementa_pdf_nome || 'ementa.pdf').replace(/"/g, '')}"`);
        res.send(row.ementa_pdf);
    } catch (err) {
        res.status(500).send(err.message);
    }
});

/** Correções já registradas pela leitura OMR na capa (nota + marcações conferidas pelo professor no app). */
app.get('/aluno/:id/correcoes-prova-omr', async (req, res) => {
    const idAluno = parseInt(req.params.id, 10);
    if (Number.isNaN(idAluno)) {
        return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        const u = await pool
            .request()
            .input('uid', sql.Int, idAluno)
            .query(
                "SELECT id FROM Usuarios WHERE id = @uid AND LOWER(LTRIM(RTRIM(ISNULL(tipo, '')))) = 'aluno'",
            );
        if (!u.recordset.length) {
            return res.status(404).json({ success: false, message: 'Aluno não encontrado.' });
        }

        try {
            const r = await pool.request().input('uid', sql.Int, idAluno).query(`
                SELECT c.id AS id_correcao, c.id_prova,
                       CAST(c.nota_zero_dez AS DECIMAL(10, 2)) AS nota_zero_dez,
                       CAST(c.nota_confiavel_zero_dez AS DECIMAL(10, 2)) AS nota_confiavel_zero_dez,
                       c.total_questoes, c.acertos_total, c.total_leituras_confiaveis, c.detalhes_json,
                       CONVERT(varchar(19), c.atualizado_em, 120) AS atualizado_em,
                       p.titulo AS titulo_prova,
                       p.id_professor,
                       m.nome_materia, t.nome_turma, t.periodo AS turno_turma,
                       prof.nome AS nome_professor
                FROM dbo.Correcoes_Prova_Omr c
                INNER JOIN Provas p ON c.id_prova = p.id
                INNER JOIN Materias m ON p.id_materia = m.id
                INNER JOIN Turmas t ON c.id_turma = t.id
                INNER JOIN Usuarios prof ON prof.id = p.id_professor
                WHERE c.id_aluno = @uid
                ORDER BY c.atualizado_em DESC
            `);
            const lista = (r.recordset || []).map((row) => {
                let questoesParsed = [];
                let imagemPdfMeio = null;
                try {
                    const raw = row.detalhes_json;
                    if (raw && typeof raw === 'string') {
                        const parsed = parseDetalhesJsonCorrecaoOmr(raw);
                        questoesParsed = parsed.questoes;
                        imagemPdfMeio = parsed.imagem_pdf_meio || null;
                    }
                } catch {
                    questoesParsed = [];
                }
                const copy = dp.descriptografarCamposPii(row);
                delete copy.detalhes_json;
                return {
                    ...copy,
                    questoes: questoesParsed,
                    imagem_pdf_meio_opcional: imagemPdfMeio,
                };
            });
            return res.json({ success: true, lista });
        } catch (e2) {
            if (/invalid object name/i.test(e2.message || '')) {
                return res.status(503).json({
                    success: false,
                    lista: [],
                    message:
                        'Tabela de correções não encontrada. Execute migracao_correcoes_prova_omr.sql no SQL Server.',
                });
            }
            throw e2;
        }
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

/**
 * Questões da prova + correção já salva para o próprio aluno gerar revisão/PDF no app.
 * Inclui foto do cartão gravada pelo professor e imagens opcionais enviadas na correção (pesado).
 */
app.get('/aluno/:ida/correcoes-prova-omr/:idCorr/revisao', async (req, res) => {
    const idAluno = parseInt(req.params.ida, 10);
    const idCorrecao = parseInt(req.params.idCorr, 10);
    if (Number.isNaN(idAluno) || Number.isNaN(idCorrecao)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        const pool = await sql.connect(dbConfig);
        await garantirCacheImagem(pool);
        const u = await pool
            .request()
            .input('uid', sql.Int, idAluno)
            .query(
                "SELECT id FROM Usuarios WHERE id = @uid AND LOWER(LTRIM(RTRIM(ISNULL(tipo, '')))) = 'aluno'",
            );
        if (!u.recordset.length) {
            return res.status(404).json({ success: false, message: 'Aluno não encontrado.' });
        }
        try {
            const r = await pool
                .request()
                .input('uid', sql.Int, idAluno)
                .input('idc', sql.Int, idCorrecao)
                .query(`
                    SELECT c.id_prova,
                           CAST(c.nota_zero_dez AS DECIMAL(10, 2)) AS nota_zero_dez,
                           CAST(c.nota_confiavel_zero_dez AS DECIMAL(10, 2)) AS nota_confiavel_zero_dez,
                           c.total_questoes, c.acertos_total,
                           CONVERT(varchar(19), c.atualizado_em, 120) AS atualizado_em,
                           p.titulo AS titulo_prova,
                           p.id_professor,
                           m.nome_materia, t.nome_turma, t.periodo AS turno_turma,
                           prof.nome AS nome_professor,
                           c.detalhes_json, c.foto_omr_imagem
                    FROM dbo.Correcoes_Prova_Omr c
                    INNER JOIN Provas p ON c.id_prova = p.id
                    INNER JOIN Materias m ON p.id_materia = m.id
                    INNER JOIN Turmas t ON c.id_turma = t.id
                    INNER JOIN Usuarios prof ON prof.id = p.id_professor
                    WHERE c.id = @idc AND c.id_aluno = @uid
                `);
            const rowCab = r.recordset[0] ? dp.descriptografarCamposPii(r.recordset[0]) : null;
            if (!rowCab) {
                return res.status(404).json({ success: false, message: 'Correção não encontrada.' });
            }
            const detalhes = parseDetalhesJsonCorrecaoOmr(rowCab.detalhes_json);
            const slim = detalhes.questoes || [];
            const imagemPdfMeio = detalhes.imagem_pdf_meio || null;
            const slimByOrdem = Object.create(null);
            for (const s of slim) {
                const ord = Number(s?.ordem);
                if (Number.isFinite(ord)) slimByOrdem[ord] = s;
            }
            const idProva = Number(rowCab.id_prova);
            const qs = await pool.request().input('idp', sql.Int, idProva).query(`
                SELECT ordem, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta,
                       ${colunaImagemSelect('Questoes_Prova')}
                FROM Questoes_Prova
                WHERE id_prova = @idp
                ORDER BY ordem ASC
            `);
            const listaCompletaQP = serializarQuestoesProvaLista(qs.recordset);
            const qpPorOrdem = new Map(listaCompletaQP.map((row) => [row.ordem, row]));
            const lista_qp = listaCompletaQP.map(({ imagem: _omit, ...q }) => ({
                ...q,
                tem_imagem: !!(_omit && String(_omit).trim().length > 10),
            }));
            const textoPorLetra = (q, letUp) => {
                const U = String(letUp || 'A').toUpperCase().charAt(0);
                const k = ['A', 'B', 'C', 'D', 'E'].includes(U) ? `opcao_${U.toLowerCase()}` : 'opcao_a';
                return String(q[k] ?? '');
            };
            const questoes = lista_qp.map((q) => {
                const corr = normalizarGabaritoChar(q.alternativa_correta || 'A');
                const textoRespostaCerta = textoPorLetra(q, corr);
                const omr = slimByOrdem[q.ordem] || {};
                const imgProf =
                    sanitizarImagemOpcionalRevisaoAluno(omr.imagem_revisao_opcional) || undefined;
                const rowProva = qpPorOrdem.get(q.ordem);
                const imagemEnunciado = rowProva ? imagemQuestaoParaPayloadAluno(rowProva.imagem) : undefined;
                const altEnun =
                    rowProva && rowProva.imagem_altura != null && String(rowProva.imagem_altura).trim()
                        ? String(rowProva.imagem_altura).trim().toLowerCase()
                        : null;
                const out = {
                    ordem: q.ordem,
                    enunciado: q.enunciado,
                    texto_resposta_certa: textoRespostaCerta,
                    letra_correta: corr,
                    gabarito: corr,
                    tem_imagem: !!imagemEnunciado || !!q.tem_imagem,
                    leitura: omr.leitura != null ? String(omr.leitura) : '',
                    certeza: !!omr.certeza,
                    acertou: !!omr.acertou,
                    alerta_multi_marca: !!omr.alerta_multi_marca,
                };
                if (imagemEnunciado) Object.assign(out, { imagem_enunciado: imagemEnunciado });
                if (altEnun) Object.assign(out, { imagem_altura_enunciado: altEnun });
                if (imgProf) Object.assign(out, { imagem_revisao_professor: imgProf });
                return out;
            });
            const copyCab = { ...rowCab };
            delete copyCab.detalhes_json;
            delete copyCab.foto_omr_imagem;
            const fotoOmr =
                rowCab.foto_omr_imagem && String(rowCab.foto_omr_imagem).length > 30
                    ? String(rowCab.foto_omr_imagem)
                    : null;
            res.json({
                success: true,
                cabecalho: {
                    ...copyCab,
                    foto_omr_imagem: fotoOmr,
                    imagem_pdf_meio: imagemPdfMeio,
                },
                questoes,
            });
        } catch (e2) {
            if (/invalid column name.*foto_omr_imagem/i.test(e2.message || '')) {
                return res.status(503).json({
                    success: false,
                    message:
                        'Execute migracao_correcoes_prova_imagens.sql no SQL Server para gravar/exibir fotos na correção.',
                });
            }
            if (/invalid object name/i.test(e2.message || '')) {
                return res.status(503).json({
                    success: false,
                    message:
                        'Dados incompletos: execute migrações de provas ou correções OMR no SQL Server.',
                });
            }
            throw e2;
        }
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.get('/professor/:id/provas', async (req, res) => {
    const idProfessor = parseInt(req.params.id, 10);
    if (Number.isNaN(idProfessor)) {
        return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request().input('pid', sql.Int, idProfessor).query(`
            SELECT p.id, p.titulo, p.dt_criacao, p.data_prova, m.nome_materia, t.nome_turma, t.periodo AS turno_turma,
                   (SELECT COUNT(*) FROM Questoes_Prova qp WHERE qp.id_prova = p.id) AS total_questoes
            FROM Provas p
            INNER JOIN Materias m ON p.id_materia = m.id
            INNER JOIN Turmas t ON p.id_turma = t.id
            WHERE p.id_professor = @pid
            ORDER BY p.dt_criacao DESC
        `);
        res.json({ success: true, lista: result.recordset });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /provas/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabelas Provas não encontradas — execute migracao_provas.sql no servidor SQL.',
                lista: [],
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/professor/provas', async (req, res) => {
    const { id_professor, id_materia, id_turma, titulo, questoes, data_prova } = req.body;
    const idProfNum = parseInt(id_professor, 10);
    const idMatNum = parseInt(id_materia, 10);
    const idTurNum = parseInt(id_turma, 10);

    const tituloTrim = (titulo || '').trim();
    const dataProvaParsed = parseDataProvaBody(data_prova);
    if (data_prova != null && String(data_prova).trim() !== '' && !dataProvaParsed) {
        return res.status(400).json({ success: false, message: 'Data da prova inválida. Use o formato AAAA-MM-DD.' });
    }
    const dataProvaGravar = dataProvaParsed || new Date();

    if (
        Number.isNaN(idProfNum) ||
        Number.isNaN(idMatNum) ||
        Number.isNaN(idTurNum) ||
        !tituloTrim
    ) {
        return res.status(400).json({ success: false, message: 'Preencha título, matéria e turma (IDs numéricos).' });
    }
    const sanit = sanitizarListaQuestoesObjetivas(questoes);
    if (!sanit.ok) {
        return res.status(sanit.status).json({ success: false, message: sanit.message });
    }
    const listaSanitizada = sanit.lista;

    try {
        let pool = await sql.connect(dbConfig);
        await garantirCacheImagem(pool);
        const temImg = tabelaTemImagem('Questoes_Prova');

        const vProfMat = await pool.request()
            .input('p', sql.Int, idProfNum)
            .input('t', sql.Int, idTurNum)
            .input('m', sql.Int, idMatNum)
            .query('SELECT 1 AS ok FROM Grade_Curricular_Conteudos WHERE id_professor = @p AND id_turma = @t AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria nesta grade.' });
        }

        const vProfTur = await pool.request()
            .input('p', sql.Int, idProfNum)
            .input('t', sql.Int, idTurNum)
            .query('SELECT 1 AS ok FROM Professor_Turmas WHERE id_usuario = @p AND id_turma = @t');
        if (!vProfTur.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não está vinculado a esta turma.' });
        }

        const vMatTur = await pool.request()
            .input('m', sql.Int, idMatNum)
            .input('t', sql.Int, idTurNum)
            .query('SELECT 1 AS ok FROM Materia_Turmas WHERE id_materia = @m AND id_turma = @t');
        if (!vMatTur.recordset.length) {
            return res.status(400).json({ success: false, message: 'Esta matéria não é ministrada nesta turma.' });
        }

        let transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            const insP = await new sql.Request(transaction)
                .input('titulo', sql.NVarChar(200), tituloTrim)
                .input('prof', sql.Int, idProfNum)
                .input('mat', sql.Int, idMatNum)
                .input('tur', sql.Int, idTurNum)
                .input('dp', sql.Date, dataProvaGravar)
                .query(`
                    INSERT INTO Provas (titulo, id_professor, id_materia, id_turma, data_prova)
                    OUTPUT INSERTED.id AS id_prova
                    VALUES (@titulo, @prof, @mat, @tur, @dp)
                `);
            const idProva = insP.recordset[0].id_prova;

            for (let i = 0; i < listaSanitizada.length; i++) {
                const qi = listaSanitizada[i];
                const op = qi.opcoes;
                const reqIns = new sql.Request(transaction)
                    .input('idp', sql.Int, idProva)
                    .input('ord', sql.Int, i + 1)
                    .input('enu', sql.NVarChar(1000), qi.enunciado)
                    .input('oa', sql.NVarChar(500), op.A.slice(0, 500))
                    .input('ob', sql.NVarChar(500), op.B.slice(0, 500))
                    .input('oc', sql.NVarChar(500), op.C.slice(0, 500))
                    .input('od', sql.NVarChar(500), op.D.slice(0, 500))
                    .input('oe', sql.NVarChar(500), op.E.slice(0, 500))
                    .input('alt', sql.Char(1), qi.alternativa_correta);
                if (temImg) {
                    reqIns.input('img', sql.NVarChar(sql.MAX), qi.imagem);
                    reqIns.input('imgalt', sql.NVarChar(20), qi.imagem_altura);
                    await reqIns.query(`
                        INSERT INTO Questoes_Prova (id_prova, ordem, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta, imagem, imagem_altura)
                        VALUES (@idp, @ord, @enu, @oa, @ob, @oc, @od, @oe, @alt, @img, @imgalt)
                    `);
                } else {
                    await reqIns.query(`
                        INSERT INTO Questoes_Prova (id_prova, ordem, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta)
                        VALUES (@idp, @ord, @enu, @oa, @ob, @oc, @od, @oe, @alt)
                    `);
                }
            }
            await transaction.commit();
            res.status(201).json({
                success: true,
                message: 'Prova criada com sucesso!',
                id_prova: idProva,
                capa_path: `/professor/${idProfNum}/provas/${idProva}/capa`,
            });
        } catch (e) {
            await transaction.rollback();
            throw e;
        }
    } catch (err) {
        const msg = err.message || '';
        if (/invalid column name.*data_prova/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Coluna data_prova ausente. Execute npm run migrate-provas-data-prova no servidor.',
            });
        }
        if (/invalid object name/i.test(msg) && /provas/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabelas de provas ausentes no banco. Execute o script migracao_provas.sql no servidor.',
            });
        }
        if (/opcao_a/i.test(msg) && (/invalid column name/i.test(msg) || /coluna não encontrada/i.test(msg))) {
            return res.status(503).json({
                success: false,
                message: 'Colunas opcao_a…e ausentes. Execute migracao_questoes_opcao_texto.sql no SQL Server.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

// --- Banco de questões (pool por matéria) ---
app.get('/professor/:id/banco-questoes', async (req, res) => {
    const idProfessor = parseInt(req.params.id, 10);
    const idMateria = parseInt(req.query.id_materia, 10);
    if (Number.isNaN(idProfessor)) {
        return res.status(400).json({ success: false, message: 'ID de professor inválido.' });
    }
    if (Number.isNaN(idMateria)) {
        return res.status(400).json({ success: false, message: 'Informe id_materia na query (matéria).' });
    }
    try {
        let pool = await sql.connect(dbConfig);
        await garantirCacheImagem(pool);
        const vProfMat = await pool.request()
            .input('p', sql.Int, idProfessor)
            .input('m', sql.Int, idMateria)
            .query('SELECT 1 AS ok FROM Grade_Curricular_Conteudos WHERE id_professor = @p AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria em nenhuma grade.' });
        }
        const colImgQb = tabelaTemImagem('Questoes_Banco')
            ? `CASE WHEN qb.imagem IS NOT NULL AND LEN(qb.imagem) > 0 THEN 1 ELSE 0 END AS tem_imagem, qb.imagem_altura`
            : 'CAST(0 AS BIT) AS tem_imagem, CAST(NULL AS NVARCHAR(20)) AS imagem_altura';
        const result = await pool.request().input('m', sql.Int, idMateria).query(`
            SELECT TOP (500) qb.id, qb.id_materia, qb.id_professor_criador, qb.enunciado,
                   qb.opcao_a, qb.opcao_b, qb.opcao_c, qb.opcao_d, qb.opcao_e, qb.alternativa_correta, qb.dt_criacao,
                   ${colImgQb},
                   u.nome AS nome_criador
            FROM Questoes_Banco qb
            INNER JOIN Usuarios u ON qb.id_professor_criador = u.id
            WHERE qb.id_materia = @m
            ORDER BY qb.dt_criacao DESC
        `);
        const countReq = await pool.request().input('m', sql.Int, idMateria).query(`
            SELECT COUNT(*) AS n FROM Questoes_Banco WHERE id_materia = @m
        `);
        const total = countReq.recordset[0]?.n ?? result.recordset.length;
        res.json({
            success: true,
            lista: dp.mapListaPii(result.recordset || []).map((row) => ({
                ...row,
                tem_imagem: !!(row.tem_imagem === true || row.tem_imagem === 1),
            })),
            total,
        });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /questoes_banco/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabela Questoes_Banco não encontrada — execute migracao_banco_questoes.sql no SQL Server.',
                lista: [],
                total: 0,
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/professor/banco-questoes', async (req, res) => {
    const { id_professor, id_materia, questoes } = req.body;
    const idProfNum = parseInt(id_professor, 10);
    const idMatNum = parseInt(id_materia, 10);
    if (Number.isNaN(idProfNum) || Number.isNaN(idMatNum)) {
        return res.status(400).json({ success: false, message: 'id_professor e id_materia devem ser numéricos.' });
    }
    const sanit = sanitizarListaQuestoesObjetivas(questoes);
    if (!sanit.ok) {
        return res.status(sanit.status).json({ success: false, message: sanit.message });
    }
    const listaSanitizada = sanit.lista;

    try {
        let pool = await sql.connect(dbConfig);
        await garantirCacheImagem(pool);
        const temImg = tabelaTemImagem('Questoes_Banco');
        const vProfMat = await pool.request()
            .input('p', sql.Int, idProfNum)
            .input('m', sql.Int, idMatNum)
            .query('SELECT 1 AS ok FROM Grade_Curricular_Conteudos WHERE id_professor = @p AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria em nenhuma grade.' });
        }

        let transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            for (let i = 0; i < listaSanitizada.length; i++) {
                const qi = listaSanitizada[i];
                const op = qi.opcoes;
                const reqIns = new sql.Request(transaction)
                    .input('mat', sql.Int, idMatNum)
                    .input('prof', sql.Int, idProfNum)
                    .input('enu', sql.NVarChar(1000), qi.enunciado)
                    .input('oa', sql.NVarChar(500), op.A.slice(0, 500))
                    .input('ob', sql.NVarChar(500), op.B.slice(0, 500))
                    .input('oc', sql.NVarChar(500), op.C.slice(0, 500))
                    .input('od', sql.NVarChar(500), op.D.slice(0, 500))
                    .input('oe', sql.NVarChar(500), op.E.slice(0, 500))
                    .input('alt', sql.Char(1), qi.alternativa_correta);
                if (temImg) {
                    reqIns.input('img', sql.NVarChar(sql.MAX), qi.imagem);
                    reqIns.input('imgalt', sql.NVarChar(20), qi.imagem_altura);
                    await reqIns.query(`
                        INSERT INTO Questoes_Banco (id_materia, id_professor_criador, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta, imagem, imagem_altura)
                        VALUES (@mat, @prof, @enu, @oa, @ob, @oc, @od, @oe, @alt, @img, @imgalt)
                    `);
                } else {
                    await reqIns.query(`
                        INSERT INTO Questoes_Banco (id_materia, id_professor_criador, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta)
                        VALUES (@mat, @prof, @enu, @oa, @ob, @oc, @od, @oe, @alt)
                    `);
                }
            }
            await transaction.commit();
            res.status(201).json({
                success: true,
                message: listaSanitizada.length === 1 ? 'Questão salva no banco.' : `${listaSanitizada.length} questões salvas no banco.`,
            });
        } catch (e) {
            await transaction.rollback();
            throw e;
        }
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /questoes_banco/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabela Questoes_Banco ausente. Execute migracao_banco_questoes.sql no servidor.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Detalhe de uma questão do banco (com imagem completa para edição). */
app.get('/professor/:pid/banco-questoes/:id', async (req, res) => {
    const idProfNum = parseInt(req.params.pid, 10);
    const idQuestao = parseInt(req.params.id, 10);
    if (Number.isNaN(idProfNum) || Number.isNaN(idQuestao)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        let pool = await sql.connect(dbConfig);
        await garantirCacheImagem(pool);
        const temImg = tabelaTemImagem('Questoes_Banco');
        const colImg = temImg
            ? 'qb.imagem, qb.imagem_altura'
            : 'CAST(NULL AS NVARCHAR(MAX)) AS imagem, CAST(NULL AS NVARCHAR(20)) AS imagem_altura';
        const rowReq = await pool.request().input('idq', sql.Int, idQuestao).query(`
            SELECT qb.id, qb.id_materia, qb.id_professor_criador, qb.enunciado,
                   qb.opcao_a, qb.opcao_b, qb.opcao_c, qb.opcao_d, qb.opcao_e,
                   qb.alternativa_correta, qb.dt_criacao,
                   ${colImg},
                   u.nome AS nome_criador
            FROM Questoes_Banco qb
            INNER JOIN Usuarios u ON qb.id_professor_criador = u.id
            WHERE qb.id = @idq
        `);
        if (!rowReq.recordset.length) {
            return res.status(404).json({ success: false, message: 'Questão não encontrada no banco.' });
        }
        const row = dp.descriptografarCamposPii(rowReq.recordset[0]);
        const idMatNum = Number(row.id_materia);
        const vProfMat = await pool.request()
            .input('p', sql.Int, idProfNum)
            .input('m', sql.Int, idMatNum)
            .query('SELECT 1 AS ok FROM Grade_Curricular_Conteudos WHERE id_professor = @p AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria em nenhuma grade.' });
        }
        const imgNorm = normalizarImagemQuestaoDb(row.imagem);
        res.json({
            success: true,
            questao: {
                ...row,
                imagem: imgNorm || null,
                imagem_altura: row.imagem_altura != null ? String(row.imagem_altura) : null,
                tem_imagem: !!(imgNorm && String(imgNorm).trim()),
            },
        });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /questoes_banco/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabela Questoes_Banco ausente. Execute migracao_banco_questoes.sql no servidor.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Atualiza uma questão do banco (professor vinculado à matéria da questão). */
app.put('/professor/:pid/banco-questoes/:id', async (req, res) => {
    const idProfNum = parseInt(req.params.pid, 10);
    const idQuestao = parseInt(req.params.id, 10);
    if (Number.isNaN(idProfNum) || Number.isNaN(idQuestao)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }

    const payload = req.body?.questao != null ? req.body.questao : req.body;
    const sanit = sanitizarListaQuestoesObjetivas([payload]);
    if (!sanit.ok) {
        return res.status(sanit.status).json({ success: false, message: sanit.message });
    }
    const qi = sanit.lista[0];
    const op = qi.opcoes;

    try {
        let pool = await sql.connect(dbConfig);
        await garantirCacheImagem(pool);
        const temImg = tabelaTemImagem('Questoes_Banco');

        const rowReq = await pool.request().input('idq', sql.Int, idQuestao).query(`
            SELECT id, id_materia FROM Questoes_Banco WHERE id = @idq
        `);
        if (!rowReq.recordset.length) {
            return res.status(404).json({ success: false, message: 'Questão não encontrada no banco.' });
        }
        const idMatNum = Number(rowReq.recordset[0].id_materia);

        const vProfMat = await pool.request()
            .input('p', sql.Int, idProfNum)
            .input('m', sql.Int, idMatNum)
            .query('SELECT 1 AS ok FROM Grade_Curricular_Conteudos WHERE id_professor = @p AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria em nenhuma grade.' });
        }

        const reqUp = pool
            .request()
            .input('idq', sql.Int, idQuestao)
            .input('enu', sql.NVarChar(1000), qi.enunciado)
            .input('oa', sql.NVarChar(500), op.A.slice(0, 500))
            .input('ob', sql.NVarChar(500), op.B.slice(0, 500))
            .input('oc', sql.NVarChar(500), op.C.slice(0, 500))
            .input('od', sql.NVarChar(500), op.D.slice(0, 500))
            .input('oe', sql.NVarChar(500), op.E.slice(0, 500))
            .input('alt', sql.Char(1), qi.alternativa_correta);

        if (temImg) {
            reqUp.input('img', sql.NVarChar(sql.MAX), qi.imagem);
            reqUp.input('imgalt', sql.NVarChar(20), qi.imagem_altura);
            await reqUp.query(`
                UPDATE Questoes_Banco SET
                  enunciado = @enu,
                  opcao_a = @oa, opcao_b = @ob, opcao_c = @oc, opcao_d = @od, opcao_e = @oe,
                  alternativa_correta = @alt,
                  imagem = @img, imagem_altura = @imgalt
                WHERE id = @idq
            `);
        } else {
            await reqUp.query(`
                UPDATE Questoes_Banco SET
                  enunciado = @enu,
                  opcao_a = @oa, opcao_b = @ob, opcao_c = @oc, opcao_d = @od, opcao_e = @oe,
                  alternativa_correta = @alt
                WHERE id = @idq
            `);
        }

        res.json({ success: true, message: 'Questão atualizada no banco.' });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /questoes_banco/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabela Questoes_Banco ausente. Execute migracao_banco_questoes.sql no servidor.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Remove uma questão do banco (professor vinculado à matéria da questão). */
app.delete('/professor/:pid/banco-questoes/:id', async (req, res) => {
    const idProfNum = parseInt(req.params.pid, 10);
    const idQuestao = parseInt(req.params.id, 10);
    if (Number.isNaN(idProfNum) || Number.isNaN(idQuestao)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }
    try {
        let pool = await sql.connect(dbConfig);
        const rowReq = await pool.request().input('idq', sql.Int, idQuestao).query(`
            SELECT id, id_materia FROM Questoes_Banco WHERE id = @idq
        `);
        if (!rowReq.recordset.length) {
            return res.status(404).json({ success: false, message: 'Questão não encontrada no banco.' });
        }
        const idMatNum = Number(rowReq.recordset[0].id_materia);

        const vProfMat = await pool.request()
            .input('p', sql.Int, idProfNum)
            .input('m', sql.Int, idMatNum)
            .query('SELECT 1 AS ok FROM Grade_Curricular_Conteudos WHERE id_professor = @p AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria em nenhuma grade.' });
        }

        const del = await pool.request().input('idq', sql.Int, idQuestao).query('DELETE FROM Questoes_Banco WHERE id = @idq');
        const ra = del.rowsAffected;
        const n = Array.isArray(ra) ? ra[0] : ra;
        if (!n) {
            return res.status(404).json({ success: false, message: 'Questão não encontrada.' });
        }
        res.json({ success: true, message: 'Questão removida do banco.' });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /questoes_banco/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabela Questoes_Banco ausente. Execute migracao_banco_questoes.sql no servidor.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/professor/provas/aleatoria', async (req, res) => {
    const { id_professor, id_materia, id_turma, titulo, quantidade_questoes, data_prova } = req.body;
    const idProfNum = parseInt(id_professor, 10);
    const idMatNum = parseInt(id_materia, 10);
    const idTurNum = parseInt(id_turma, 10);
    const qtd = parseInt(quantidade_questoes, 10);
    const tituloTrim = (titulo || '').trim();
    const dataProvaParsed = parseDataProvaBody(data_prova);
    if (data_prova != null && String(data_prova).trim() !== '' && !dataProvaParsed) {
        return res.status(400).json({ success: false, message: 'Data da prova inválida. Use o formato AAAA-MM-DD.' });
    }
    const dataProvaGravar = dataProvaParsed || new Date();

    if (Number.isNaN(idProfNum) || Number.isNaN(idMatNum) || Number.isNaN(idTurNum) || !tituloTrim) {
        return res.status(400).json({ success: false, message: 'Preencha título, matéria e turma (IDs numéricos).' });
    }
    if (Number.isNaN(qtd) || qtd < 1 || qtd > 200) {
        return res.status(400).json({ success: false, message: 'quantidade_questoes deve ser entre 1 e 200.' });
    }

    try {
        let pool = await sql.connect(dbConfig);
        await garantirCacheImagem(pool);
        const temImgBanco = tabelaTemImagem('Questoes_Banco');
        const temImgProva = tabelaTemImagem('Questoes_Prova');

        const vProfMat = await pool.request()
            .input('p', sql.Int, idProfNum)
            .input('t', sql.Int, idTurNum)
            .input('m', sql.Int, idMatNum)
            .query('SELECT 1 AS ok FROM Grade_Curricular_Conteudos WHERE id_professor = @p AND id_turma = @t AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria nesta grade.' });
        }

        const vProfTur = await pool.request()
            .input('p', sql.Int, idProfNum)
            .input('t', sql.Int, idTurNum)
            .query('SELECT 1 AS ok FROM Professor_Turmas WHERE id_usuario = @p AND id_turma = @t');
        if (!vProfTur.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não está vinculado a esta turma.' });
        }

        const vMatTur = await pool.request()
            .input('m', sql.Int, idMatNum)
            .input('t', sql.Int, idTurNum)
            .query('SELECT 1 AS ok FROM Materia_Turmas WHERE id_materia = @m AND id_turma = @t');
        if (!vMatTur.recordset.length) {
            return res.status(400).json({ success: false, message: 'Esta matéria não é ministrada nesta turma.' });
        }

        const cntReq = await pool.request().input('m', sql.Int, idMatNum).query(`
            SELECT
                COUNT(*) AS n_total,
                COUNT(DISTINCT LOWER(LTRIM(RTRIM(CAST(enunciado AS NVARCHAR(1000)))))) AS n_unicas
            FROM Questoes_Banco
            WHERE id_materia = @m
        `);
        const totalBanco = cntReq.recordset[0]?.n_total ?? 0;
        const totalUnicas = cntReq.recordset[0]?.n_unicas ?? totalBanco;
        if (totalUnicas < qtd) {
            return res.status(400).json({
                success: false,
                message: `No banco há ${totalUnicas} questão(ões) distinta(s) nesta matéria (${totalBanco} cadastrada(s) no total). Cadastre mais no Banco de Questões ou reduza a quantidade (${qtd} solicitadas).`,
            });
        }

        /** Uma linha por enunciado distinto — sem repetir a mesma questão na prova. */
        const sorteadasSql = temImgBanco
            ? `
            WITH unicas AS (
                SELECT
                    QB.id,
                    QB.enunciado,
                    QB.opcao_a,
                    QB.opcao_b,
                    QB.opcao_c,
                    QB.opcao_d,
                    QB.opcao_e,
                    QB.alternativa_correta,
                    QB.imagem,
                    QB.imagem_altura,
                    ROW_NUMBER() OVER (
                        PARTITION BY LOWER(LTRIM(RTRIM(CAST(QB.enunciado AS NVARCHAR(1000)))))
                        ORDER BY NEWID()
                    ) AS dup_rn
                FROM Questoes_Banco QB
                WHERE QB.id_materia = @m
            )
            SELECT TOP (@q)
                id, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e,
                alternativa_correta, imagem, imagem_altura
            FROM unicas
            WHERE dup_rn = 1
            ORDER BY NEWID()
            `
            : `
            WITH unicas AS (
                SELECT
                    QB.id,
                    QB.enunciado,
                    QB.opcao_a,
                    QB.opcao_b,
                    QB.opcao_c,
                    QB.opcao_d,
                    QB.opcao_e,
                    QB.alternativa_correta,
                    ROW_NUMBER() OVER (
                        PARTITION BY LOWER(LTRIM(RTRIM(CAST(QB.enunciado AS NVARCHAR(1000)))))
                        ORDER BY NEWID()
                    ) AS dup_rn
                FROM Questoes_Banco QB
                WHERE QB.id_materia = @m
            )
            SELECT TOP (@q)
                id, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta,
                CAST(NULL AS NVARCHAR(MAX)) AS imagem,
                CAST(NULL AS NVARCHAR(20)) AS imagem_altura
            FROM unicas
            WHERE dup_rn = 1
            ORDER BY NEWID()
            `;

        const sorteadas = await pool.request().input('m', sql.Int, idMatNum).input('q', sql.Int, qtd).query(sorteadasSql);
        const linhas = sorteadas.recordset;
        if (linhas.length < qtd) {
            return res.status(500).json({ success: false, message: 'Falha ao sortear questões. Tente novamente.' });
        }
        const idsSorteados = new Set();
        const fpsSorteados = new Set();
        for (const row of linhas) {
            const idQ = Number(row.id);
            if (!Number.isFinite(idQ) || idsSorteados.has(idQ)) {
                return res.status(500).json({
                    success: false,
                    message: 'O sorteio retornou questões repetidas. Tente novamente.',
                });
            }
            const fp = fingerprintQuestaoBancoRow(row);
            if (fpsSorteados.has(fp)) {
                return res.status(500).json({
                    success: false,
                    message: 'O sorteio retornou questões com conteúdo repetido. Tente novamente.',
                });
            }
            idsSorteados.add(idQ);
            fpsSorteados.add(fp);
        }

        let transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            const insP = await new sql.Request(transaction)
                .input('titulo', sql.NVarChar(200), tituloTrim)
                .input('prof', sql.Int, idProfNum)
                .input('mat', sql.Int, idMatNum)
                .input('tur', sql.Int, idTurNum)
                .input('dp', sql.Date, dataProvaGravar)
                .query(`
                    INSERT INTO Provas (titulo, id_professor, id_materia, id_turma, data_prova)
                    OUTPUT INSERTED.id AS id_prova
                    VALUES (@titulo, @prof, @mat, @tur, @dp)
                `);
            const idProva = insP.recordset[0].id_prova;

            for (let i = 0; i < linhas.length; i++) {
                const row = linhas[i];
                const reqIns = new sql.Request(transaction)
                    .input('idp', sql.Int, idProva)
                    .input('ord', sql.Int, i + 1)
                    .input('enu', sql.NVarChar(1000), row.enunciado)
                    .input('oa', sql.NVarChar(500), String(row.opcao_a).slice(0, 500))
                    .input('ob', sql.NVarChar(500), String(row.opcao_b).slice(0, 500))
                    .input('oc', sql.NVarChar(500), String(row.opcao_c).slice(0, 500))
                    .input('od', sql.NVarChar(500), String(row.opcao_d).slice(0, 500))
                    .input('oe', sql.NVarChar(500), String(row.opcao_e).slice(0, 500))
                    .input('alt', sql.Char(1), String(row.alternativa_correta).trim().charAt(0));
                if (temImgProva) {
                    reqIns.input('img', sql.NVarChar(sql.MAX), row.imagem || null);
                    reqIns.input('imgalt', sql.NVarChar(20), row.imagem_altura || null);
                    await reqIns.query(`
                        INSERT INTO Questoes_Prova (id_prova, ordem, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta, imagem, imagem_altura)
                        VALUES (@idp, @ord, @enu, @oa, @ob, @oc, @od, @oe, @alt, @img, @imgalt)
                    `);
                } else {
                    await reqIns.query(`
                        INSERT INTO Questoes_Prova (id_prova, ordem, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta)
                        VALUES (@idp, @ord, @enu, @oa, @ob, @oc, @od, @oe, @alt)
                    `);
                }
            }
            await transaction.commit();
            res.status(201).json({
                success: true,
                message: `Prova criada com ${qtd} questões sorteadas do banco.`,
                id_prova: idProva,
                capa_path: `/professor/${idProfNum}/provas/${idProva}/capa`,
            });
        } catch (e) {
            await transaction.rollback();
            throw e;
        }
    } catch (err) {
        const msg = err.message || '';
        if (/invalid column name.*data_prova/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Coluna data_prova ausente. Execute npm run migrate-provas-data-prova no servidor.',
            });
        }
        if (/invalid object name/i.test(msg) && /questoes_banco/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Banco de questões não configurado. Execute migracao_banco_questoes.sql no SQL Server.',
            });
        }
        if (/invalid object name/i.test(msg) && /provas/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabelas de provas ausentes no banco. Execute o script migracao_provas.sql no servidor.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Cria prova com questões escolhidas manualmente do banco (ordem preservada). */
app.post('/professor/provas/banco-selecionada', async (req, res) => {
    const { id_professor, id_materia, id_turma, titulo, data_prova, ids_questoes_banco } = req.body;
    const idProfNum = parseInt(id_professor, 10);
    const idMatNum = parseInt(id_materia, 10);
    const idTurNum = parseInt(id_turma, 10);
    const tituloTrim = (titulo || '').trim();
    const dataProvaParsed = parseDataProvaBody(data_prova);
    if (data_prova != null && String(data_prova).trim() !== '' && !dataProvaParsed) {
        return res.status(400).json({ success: false, message: 'Data da prova inválida. Use o formato AAAA-MM-DD.' });
    }
    const dataProvaGravar = dataProvaParsed || new Date();

    if (Number.isNaN(idProfNum) || Number.isNaN(idMatNum) || Number.isNaN(idTurNum) || !tituloTrim) {
        return res.status(400).json({ success: false, message: 'Preencha título, matéria e turma (IDs numéricos).' });
    }

    const idsRaw = Array.isArray(ids_questoes_banco) ? ids_questoes_banco : [];
    const idsOrdem = [];
    const idsVistos = new Set();
    for (const raw of idsRaw) {
        const idQ = parseInt(raw, 10);
        if (!Number.isFinite(idQ) || idQ < 1) continue;
        if (idsVistos.has(idQ)) continue;
        idsVistos.add(idQ);
        idsOrdem.push(idQ);
    }
    if (idsOrdem.length < 1 || idsOrdem.length > 200) {
        return res.status(400).json({
            success: false,
            message: 'Selecione entre 1 e 200 questões do banco.',
        });
    }

    try {
        let pool = await sql.connect(dbConfig);
        await garantirCacheImagem(pool);
        const temImgBanco = tabelaTemImagem('Questoes_Banco');
        const temImgProva = tabelaTemImagem('Questoes_Prova');

        const vProfMat = await pool.request()
            .input('p', sql.Int, idProfNum)
            .input('t', sql.Int, idTurNum)
            .input('m', sql.Int, idMatNum)
            .query('SELECT 1 AS ok FROM Grade_Curricular_Conteudos WHERE id_professor = @p AND id_turma = @t AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria nesta grade.' });
        }

        const vProfTur = await pool.request()
            .input('p', sql.Int, idProfNum)
            .input('t', sql.Int, idTurNum)
            .query('SELECT 1 AS ok FROM Professor_Turmas WHERE id_usuario = @p AND id_turma = @t');
        if (!vProfTur.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não está vinculado a esta turma.' });
        }

        const vMatTur = await pool.request()
            .input('m', sql.Int, idMatNum)
            .input('t', sql.Int, idTurNum)
            .query('SELECT 1 AS ok FROM Materia_Turmas WHERE id_materia = @m AND id_turma = @t');
        if (!vMatTur.recordset.length) {
            return res.status(400).json({ success: false, message: 'Esta matéria não é ministrada nesta turma.' });
        }

        const colImg = temImgBanco
            ? 'qb.imagem, qb.imagem_altura'
            : 'CAST(NULL AS NVARCHAR(MAX)) AS imagem, CAST(NULL AS NVARCHAR(20)) AS imagem_altura';
        const placeholders = idsOrdem.map((_, i) => `@id${i}`).join(', ');
        const reqQ = pool.request().input('m', sql.Int, idMatNum);
        idsOrdem.forEach((idQ, i) => reqQ.input(`id${i}`, sql.Int, idQ));
        const resultQ = await reqQ.query(`
            SELECT qb.id, qb.enunciado, qb.opcao_a, qb.opcao_b, qb.opcao_c, qb.opcao_d, qb.opcao_e,
                   qb.alternativa_correta, ${colImg}
            FROM Questoes_Banco qb
            WHERE qb.id_materia = @m AND qb.id IN (${placeholders})
        `);
        const byId = new Map((resultQ.recordset || []).map((row) => [Number(row.id), row]));
        const faltando = idsOrdem.filter((idQ) => !byId.has(idQ));
        if (faltando.length) {
            return res.status(400).json({
                success: false,
                message: `Questão(ões) não encontrada(s) nesta matéria: ${faltando.join(', ')}.`,
            });
        }
        const linhas = idsOrdem.map((idQ) => byId.get(idQ));

        const fps = new Set();
        for (const row of linhas) {
            const fp = fingerprintQuestaoBancoRow(row);
            if (fps.has(fp)) {
                return res.status(400).json({
                    success: false,
                    message: 'Há questões com conteúdo repetido na seleção. Remova a duplicata.',
                });
            }
            fps.add(fp);
        }

        let transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            const insP = await new sql.Request(transaction)
                .input('titulo', sql.NVarChar(200), tituloTrim)
                .input('prof', sql.Int, idProfNum)
                .input('mat', sql.Int, idMatNum)
                .input('tur', sql.Int, idTurNum)
                .input('dp', sql.Date, dataProvaGravar)
                .query(`
                    INSERT INTO Provas (titulo, id_professor, id_materia, id_turma, data_prova)
                    OUTPUT INSERTED.id AS id_prova
                    VALUES (@titulo, @prof, @mat, @tur, @dp)
                `);
            const idProva = insP.recordset[0].id_prova;

            for (let i = 0; i < linhas.length; i++) {
                const row = linhas[i];
                const reqIns = new sql.Request(transaction)
                    .input('idp', sql.Int, idProva)
                    .input('ord', sql.Int, i + 1)
                    .input('enu', sql.NVarChar(1000), row.enunciado)
                    .input('oa', sql.NVarChar(500), String(row.opcao_a).slice(0, 500))
                    .input('ob', sql.NVarChar(500), String(row.opcao_b).slice(0, 500))
                    .input('oc', sql.NVarChar(500), String(row.opcao_c).slice(0, 500))
                    .input('od', sql.NVarChar(500), String(row.opcao_d).slice(0, 500))
                    .input('oe', sql.NVarChar(500), String(row.opcao_e).slice(0, 500))
                    .input('alt', sql.Char(1), String(row.alternativa_correta).trim().charAt(0));
                if (temImgProva) {
                    reqIns.input('img', sql.NVarChar(sql.MAX), row.imagem || null);
                    reqIns.input('imgalt', sql.NVarChar(20), row.imagem_altura || null);
                    await reqIns.query(`
                        INSERT INTO Questoes_Prova (id_prova, ordem, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta, imagem, imagem_altura)
                        VALUES (@idp, @ord, @enu, @oa, @ob, @oc, @od, @oe, @alt, @img, @imgalt)
                    `);
                } else {
                    await reqIns.query(`
                        INSERT INTO Questoes_Prova (id_prova, ordem, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta)
                        VALUES (@idp, @ord, @enu, @oa, @ob, @oc, @od, @oe, @alt)
                    `);
                }
            }
            await transaction.commit();
            res.status(201).json({
                success: true,
                message: `Prova criada com ${linhas.length} questão(ões) selecionada(s) do banco.`,
                id_prova: idProva,
                capa_path: `/professor/${idProfNum}/provas/${idProva}/capa`,
            });
        } catch (e) {
            await transaction.rollback();
            throw e;
        }
    } catch (err) {
        const msg = err.message || '';
        if (/invalid column name.*data_prova/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Coluna data_prova ausente. Execute npm run migrate-provas-data-prova no servidor.',
            });
        }
        if (/invalid object name/i.test(msg) && /questoes_banco/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Banco de questões não configurado. Execute migracao_banco_questoes.sql no SQL Server.',
            });
        }
        if (/invalid object name/i.test(msg) && /provas/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabelas de provas ausentes no banco. Execute o script migracao_provas.sql no servidor.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==========================================
//      AGENDA (CALENDÁRIO — PROFESSOR / ALUNO)
// ==========================================

app.get('/usuario/:id/agenda', async (req, res) => {
    const userId = parseInt(req.params.id, 10);
    const ano = parseInt(req.query.ano, 10);
    const mes = parseInt(req.query.mes, 10);

    if (Number.isNaN(userId) || Number.isNaN(ano) || Number.isNaN(mes) || mes < 1 || mes > 12) {
        return res.status(400).json({ success: false, message: 'Parâmetros inválidos.' });
    }

    try {
        let pool = await sql.connect(dbConfig);
        const uRes = await pool.request()
            .input('uid', sql.Int, userId)
            .query(`
                SELECT id, LOWER(LTRIM(RTRIM(ISNULL(tipo, '')))) AS tipo_lc, id_turma 
                FROM Usuarios WHERE id = @uid
            `);

        if (!uRes.recordset.length) {
            return res.status(404).json({ success: false, message: 'Usuário não encontrado.' });
        }

        const u = uRes.recordset[0];
        let turmaIds = [];

        if (u.tipo_lc === 'aluno') {
            if (!u.id_turma) {
                return res.json({ success: true, lista: [] });
            }
            const rCurso = await pool.request()
                .input('tid', sql.Int, u.id_turma)
                .query(`
                    SELECT rel.id
                    FROM Turmas base
                    INNER JOIN Turmas rel
                        ON rel.periodo = base.periodo
                       AND LEFT(rel.nome_turma, CHARINDEX(' - ', rel.nome_turma + ' - ') - 1)
                           = LEFT(base.nome_turma, CHARINDEX(' - ', base.nome_turma + ' - ') - 1)
                    WHERE base.id = @tid
                    ORDER BY rel.nome_turma ASC
                `);
            turmaIds = rCurso.recordset.map((x) => x.id);
        } else if (u.tipo_lc === 'professor') {
            const rTur = await pool.request()
                .input('uid', sql.Int, userId)
                .query('SELECT id_turma FROM Professor_Turmas WHERE id_usuario = @uid');
            turmaIds = rTur.recordset.map((x) => x.id_turma);
            if (!turmaIds.length) {
                return res.json({ success: true, lista: [] });
            }
        } else {
            return res.status(403).json({ success: false, message: 'Tipo de usuário não suportado.' });
        }

        const pad2 = (n) => String(n).padStart(2, '0');
        const lastDay = new Date(ano, mes, 0).getDate();
        const dIni = `${ano}-${pad2(mes)}-01`;
        const dFim = `${ano}-${pad2(mes)}-${pad2(lastDay)}`;

        let request = pool.request()
            .input('dIni', sql.VarChar(10), dIni)
            .input('dFim', sql.VarChar(10), dFim);

        turmaIds.forEach((tid, idx) => {
            request.input(`tur${idx}`, sql.Int, tid);
        });
        const inTurmas = turmaIds.map((_, idx) => `@tur${idx}`).join(',');

        const sqlQuery = `
            SELECT e.id, e.id_turma, e.id_professor, e.tipo, e.titulo, e.descricao,
                   CONVERT(varchar(10), e.data_evento, 23) AS data_evento,
                   e.hora, e.dt_criacao, t.nome_turma, t.periodo AS turno_turma
            FROM Agenda_Eventos e
            INNER JOIN Turmas t ON e.id_turma = t.id
            WHERE e.id_turma IN (${inTurmas})
              AND e.data_evento >= @dIni AND e.data_evento <= @dFim
            ORDER BY e.data_evento ASC, ISNULL(e.hora, '') ASC
        `;

        const result = await request.query(sqlQuery);
        res.json({ success: true, lista: result.recordset });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /agenda_eventos/i.test(msg)) {
            return res.status(503).json({
                success: false,
                lista: [],
                message: 'Tabela Agenda_Eventos não encontrada. Execute migracao_agenda.sql no SQL Server.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/professor/agenda/eventos', async (req, res) => {
    const { id_professor, id_turma, tipo, titulo, descricao, data_evento, hora } = req.body;
    const tituloTrim = (titulo || '').trim().slice(0, 200);
    const tipoNorm = String(tipo || '').trim().toLowerCase().slice(0, 30);
    const descTrimRaw = String(descricao || '').trim().slice(0, 500);
    const descFinal = descTrimRaw.length ? descTrimRaw : null;

    const horaTrim = String(hora || '').trim();
    let horaFinal = null;
    if (/^\d{1,2}:\d{2}$/.test(horaTrim)) {
        const [hh, mm] = horaTrim.split(':').map((x) => parseInt(x, 10));
        if (!Number.isNaN(hh) && !Number.isNaN(mm) && hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
            horaFinal = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
        }
    }

    const tiposValidos = ['prova', 'trabalho', 'atividade', 'evento', 'outro'];
    const dataTrim = String(data_evento || '').trim();

    if (!id_professor || !id_turma || !tituloTrim || !dataTrim) {
        return res.status(400).json({ success: false, message: 'Turma, título e data são obrigatórios.' });
    }
    if (!tiposValidos.includes(tipoNorm)) {
        return res.status(400).json({ success: false, message: 'Tipo inválido.' });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dataTrim)) {
        return res.status(400).json({ success: false, message: 'Use a data no formato AAAA-MM-DD.' });
    }

    try {
        let pool = await sql.connect(dbConfig);

        const vProfTur = await pool.request()
            .input('p', sql.Int, id_professor)
            .input('t', sql.Int, id_turma)
            .query('SELECT 1 AS ok FROM Professor_Turmas WHERE id_usuario = @p AND id_turma = @t');
        if (!vProfTur.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não está vinculado a esta turma.' });
        }

        const insReq = pool.request()
            .input('tur', sql.Int, id_turma)
            .input('prof', sql.Int, id_professor)
            .input('tipo', sql.NVarChar(30), tipoNorm)
            .input('tit', sql.NVarChar(200), tituloTrim)
            .input('dta', sql.VarChar(10), dataTrim);

        if (descFinal !== null) {
            insReq.input('des', sql.NVarChar(500), descFinal);
        } else {
            insReq.input('des', sql.NVarChar(500), null);
        }
        if (horaFinal !== null) {
            insReq.input('hr', sql.NVarChar(5), horaFinal);
        } else {
            insReq.input('hr', sql.NVarChar(5), null);
        }

        await insReq.query(`
            INSERT INTO Agenda_Eventos (id_turma, id_professor, tipo, titulo, descricao, data_evento, hora)
            VALUES (@tur, @prof, @tipo, @tit, @des, CAST(@dta AS DATE), @hr)
        `);

        res.status(201).json({ success: true, message: 'Evento lançado no calendário.' });
    } catch (err) {
        const msg = err.message || '';
        if (/invalid object name/i.test(msg) && /agenda_eventos/i.test(msg)) {
            return res.status(503).json({
                success: false,
                message: 'Tabela Agenda_Eventos ausente. Execute migracao_agenda.sql no servidor.',
            });
        }
        res.status(500).json({ success: false, message: err.message });
    }
});

app.delete('/professor/agenda/eventos/:id', async (req, res) => {
    const idEvento = parseInt(req.params.id, 10);
    const id_professor = parseInt(req.query.id_professor, 10);

    if (Number.isNaN(idEvento) || Number.isNaN(id_professor)) {
        return res.status(400).json({ success: false, message: 'IDs inválidos.' });
    }

    try {
        let pool = await sql.connect(dbConfig);
        const del = await pool.request()
            .input('eid', sql.Int, idEvento)
            .input('pid', sql.Int, id_professor)
            .query('DELETE FROM Agenda_Eventos WHERE id = @eid AND id_professor = @pid');

        if ((del.rowsAffected || [0])[0] === 0) {
            return res.status(404).json({ success: false, message: 'Evento não encontrado ou sem permissão.' });
        }

        res.json({ success: true, message: 'Evento removido.' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// ==========================================
//      ROTAS DE SOLICITAÇÕES (ACESSO/SENHA)
// ==========================================

app.post('/solicitar-acesso', async (req, res) => {
    const nomeTrim = String(req.body.nome || '').trim();
    const raTrim = String(req.body.ra || '').trim();
    const emailTrim = String(req.body.email || '').trim();
    const tipo = String(req.body.tipo || '').trim().toLowerCase();
    if (!nomeTrim || !raTrim || !emailTrim) {
        return res.status(400).json({ success: false, message: 'Nome, RA e e-mail são obrigatórios.' });
    }
    if (!['aluno', 'professor'].includes(tipo)) {
        return res.status(400).json({ success: false, message: 'Perfil inválido. Use aluno ou professor.' });
    }
    try {
        const sol = dp.prepararSolicitacaoAcessoParaBanco({
            nome: nomeTrim,
            ra: raTrim,
            email: emailTrim,
            tipo,
        });
        let pool = await sql.connect(dbConfig); // Conecta primeiro!
        await pool.request()
            .input('nome', sql.NVarChar, sol.nome)
            .input('ra', sql.VarChar, sol.ra)
            .input('email', sql.NVarChar, sol.email)
            .input('tipo', sql.VarChar, sol.tipo)
            .query(`
                INSERT INTO SolicitacoesAcesso (nome, ra, email, tipo, status)
                VALUES (@nome, @ra, @email, @tipo, 'Pendente')
            `);
        void registrarAuditoria(pool, {
            categoria: 'solicitacao',
            acao: 'acesso_solicitado',
            descricao: `Solicitação de acesso: ${nomeTrim} (RA ${raTrim}, perfil ${tipo})`,
            entidade_tipo: 'solicitacao_acesso',
            detalhes: { email: emailTrim, tipo },
            nome_executor: nomeTrim,
            tipo_executor: tipo || 'visitante',
        });
        res.status(201).json({ success: true });
    } catch (error) {
        console.error("Erro ao solicitar:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

app.post('/recuperar-senha/solicitar', async (req, res) => {
    const ra = String(req.body.ra || '').trim();
    const email = String(req.body.email || '').trim();

    if (!ra || !email) {
        return res.status(400).json({ success: false, message: 'Informe RA e e-mail cadastrados.' });
    }

    try {
        let pool = await sql.connect(dbConfig);
        const userQ = await pool
            .request()
            .input('ra', sql.VarChar, ra)
            .query('SELECT id, nome, ra, email FROM Usuarios WHERE ra = @ra');

        if (!userQ.recordset.length) {
            return res.json({ success: false, message: 'Não encontramos um cadastro com esse RA.' });
        }
        const u = dp.descriptografarUsuario(userQ.recordset[0]);
        if (!emailsIguais(u.email, email)) {
            return res.json({ success: false, message: 'O e-mail não confere com o cadastro deste RA.' });
        }
        if (!String(u.email || '').trim()) {
            return res.json({
                success: false,
                message: 'Este cadastro não possui e-mail. Procure um administrador.',
            });
        }

        const codigo = String(crypto.randomInt(100000, 1000000));
        const expira = new Date(Date.now() + 30 * 60 * 1000);

        await pool.request().input('ra', sql.VarChar, ra).query(`
            DELETE FROM SolicitacoesSenha 
            WHERE ra_usuario = @ra AND (status = 'pendente' OR status = 'Pendente')
        `);

        const fluxoEmail = await solicitacoesSenhaTemFluxoEmail(pool);

        /** Sem colunas de código/e-mail confirmado não há como segurar o pedido até o usuário verificar — não criamos pendência para o admin antes da confirmação. */
        if (!fluxoEmail) {
            return res.status(503).json({
                success: false,
                message:
                    'Recuperação com verificação por e-mail não está disponível neste servidor. É preciso atualizar o banco de dados (script migracao_senhas_fluxo.sql no projeto da API).',
            });
        }

        const codigoArmazenado = dp.criptografarCodigoRecuperacao(codigo);
        await pool
            .request()
            .input('ra', sql.VarChar, ra)
            .input('codigo', sql.VarChar, codigoArmazenado)
            .input('exp', sql.DateTime, expira)
            .query(`
                INSERT INTO SolicitacoesSenha (ra_usuario, status, email_confirmado, codigo_verificacao, codigo_expira)
                VALUES (@ra, 'pendente', 0, @codigo, @exp)
            `);

        const mail = await enviarCodigoRecuperacaoSenha({
            para: String(u.email).trim(),
            nome: u.nome,
            codigo,
        });

        if (!mail.ok) {
            await pool.request().input('ra', sql.VarChar, ra).query(`
                DELETE FROM SolicitacoesSenha WHERE ra_usuario = @ra AND codigo_verificacao IS NOT NULL
            `);
            const base =
                'Não foi possível enviar o e-mail agora. Confira SMTP no arquivo .env da API e reinicie o servidor.';
            const detalhe = mail.error ? ` Detalhes: ${mail.error}` : '';
            return res.status(500).json({
                success: false,
                message: `${base}${detalhe}`,
            });
        }

        const payload = {
            success: true,
            message: 'Enviamos um código de verificação para o seu e-mail.',
        };
        if (mail.skipped) {
            payload.email_nao_configurado = true;
        }
        if (mail.skipped && process.env.DEV_RETURN_RECOVERY_CODE === '1') {
            payload.codigo_desenvolvimento = codigo;
        }
        res.json(payload);
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/recuperar-senha/confirmar-codigo', async (req, res) => {
    const ra = String(req.body.ra || '').trim();
    const codigo = String(req.body.codigo || '').trim();

    if (!ra || !codigo) {
        return res.status(400).json({ success: false, message: 'Informe RA e código.' });
    }

    try {
        let pool = await sql.connect(dbConfig);
        const fluxoEmail = await solicitacoesSenhaTemFluxoEmail(pool);
        if (!fluxoEmail) {
            return res.status(503).json({
                success: false,
                message:
                    'Confirmação por código não está disponível neste servidor (atualize o banco com migracao_senhas_fluxo.sql).',
            });
        }
        const pendentes = await pool.request().input('ra', sql.VarChar, ra).query(`
                SELECT id, codigo_verificacao
                FROM SolicitacoesSenha
                WHERE ra_usuario = @ra
                  AND codigo_verificacao IS NOT NULL
                  AND codigo_expira > GETDATE()
                  AND (status = 'pendente' OR status = 'Pendente')
            `);
        let idConfirmado = null;
        for (const row of pendentes.recordset || []) {
            const arm = row.codigo_verificacao;
            const plain = dp.estaCriptografado(arm)
                ? dp.descriptografarCodigoRecuperacao(arm)
                : String(arm || '');
            if (String(plain).trim() === codigo) {
                idConfirmado = row.id;
                break;
            }
        }
        if (idConfirmado) {
            await pool.request().input('id', sql.Int, idConfirmado).query(`
                    UPDATE SolicitacoesSenha
                    SET email_confirmado = 1,
                        codigo_verificacao = NULL,
                        codigo_expira = NULL
                    WHERE id = @id
                `);
        }

        if (!idConfirmado) {
            return res.json({
                success: false,
                message: 'Código inválido ou expirado. Solicite um novo código.',
            });
        }

        res.json({
            success: true,
            message:
                'E-mail confirmado. Seu pedido foi enviado ao administrador; ele poderá redefinir sua senha para o padrão (1234). Depois você definirá uma nova senha ao entrar.',
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

/** Clientes antigos — fluxo atualizado em duas etapas. */
app.post('/solicitar-senha', async (req, res) => {
    res.status(410).json({
        success: false,
        message:
            'Fluxo atualizado: use recuperação em duas etapas (RA e e-mail + código enviado por e-mail).',
    });
});

app.post('/admin/solicitacoes-senha/:id/redefinir', async (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) {
        return res.status(400).json({ success: false, message: 'ID inválido.' });
    }
    try {
        let pool = await sql.connect(dbConfig);
        const fluxoEmail = await solicitacoesSenhaTemFluxoEmail(pool);
        const extraSol = fluxoEmail ? 'AND (email_confirmado = 1)' : '';
        const sol = await pool
            .request()
            .input('id', sql.Int, id)
            .query(`
                SELECT ra_usuario FROM SolicitacoesSenha 
                WHERE id = @id 
                  ${extraSol}
                  AND (status = 'pendente' OR status = 'Pendente')
            `);

        if (!sol.recordset.length) {
            return res.status(404).json({
                success: false,
                message: fluxoEmail
                    ? 'Solicitação não encontrada ou ainda sem confirmação de e-mail.'
                    : 'Solicitação não encontrada.',
            });
        }

        const raUsuario = sol.recordset[0].ra_usuario;
        const snHash = await dp.hashSenha(SENHA_PADRAO);

        const temPrecisa = await usuariosTemPrecisaAlterarSenha(pool);
        const sqlUpdUser = temPrecisa
            ? 'UPDATE Usuarios SET senha = @s, precisa_alterar_senha = 1 WHERE ra = @ra'
            : 'UPDATE Usuarios SET senha = @s WHERE ra = @ra';

        await pool.request().input('ra', sql.VarChar, raUsuario).input('s', sql.VarChar, snHash).query(sqlUpdUser);

        await pool.request().input('id', sql.Int, id).query('DELETE FROM SolicitacoesSenha WHERE id = @id');

        const uRow = await pool
            .request()
            .input('ra', sql.VarChar, raUsuario)
            .query('SELECT nome, email FROM Usuarios WHERE ra = @ra');
        const ur = uRow.recordset[0] ? dp.descriptografarUsuario(uRow.recordset[0]) : null;
        if (ur && String(ur.email || '').trim()) {
            void enviarEmailChamadoSenhaResolvido({
                para: String(ur.email).trim(),
                nome: ur.nome,
            }).then((r) => {
                if (!r.ok && !r.skipped) console.warn('[UniCheck mail] Aviso chamado resolvido:', r.error);
            });
        }

        void registrarAuditoria(pool, {
            categoria: 'solicitacao',
            acao: 'senha_redefinida',
            descricao: `Senha redefinida pelo admin para RA ${raUsuario} (padrão ${SENHA_PADRAO})`,
            entidade_tipo: 'solicitacao_senha',
            entidade_id: id,
            detalhes: { ra: raUsuario, nome: ur?.nome },
            ...contextoExecutor(req),
        });

        res.json({
            success: true,
            message: `Senha redefinida para o padrão (${SENHA_PADRAO}). O usuário deve escolher uma nova senha ao entrar.`,
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

registerAdminRoutes(app, {
    sql,
    dbConfig,
    dp,
    SENHA_PADRAO,
    usuarioSemSenha,
    usuariosTemPrecisaAlterarSenha,
    usuariosTemAtivo,
    solicitacoesSenhaTemFluxoEmail,
    registrarAuditoria,
    contextoExecutor,
    enviarEmailAcessoUniCheckCriado,
    enviarEmailChamadoSenhaResolvido,
});

const PORT = 3000;
app.listen(PORT, '0.0.0.0', () => { console.log(`🚀 Servidor UniCheck ativo na porta ${PORT}`); });


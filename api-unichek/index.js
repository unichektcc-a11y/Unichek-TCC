const express = require('express');
const sql = require('mssql');
const cors = require('cors');
const multer = require('multer');
const dbConfig = require('./dbConfig');
const { analisarGabaritoCapaDemo } = require('./omrDemo');
const {
    montarHtmlCapaProva,
    montarHtmlProvaCompleta,
    formatarDataProvaCapa,
    ALTURAS_IMAGEM,
    normalizarImagemQuestaoDb,
} = require('./capaProvaHtml');

const ALTURAS_IMAGEM_VALIDAS = new Set(Object.keys(ALTURAS_IMAGEM));
const TAMANHO_MAX_IMAGEM_BASE64 = 1_400_000;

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

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE'], allowedHeaders: ['Content-Type'] }));

const LETRAS_QUESTAO = ['A', 'B', 'C', 'D', 'E'];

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

function serializarProvaCab(row) {
    const dc = row.dt_criacao;
    let dtIso = null;
    if (dc instanceof Date && !Number.isNaN(dc.getTime())) dtIso = dc.toISOString();
    else if (dc != null && dc !== undefined) dtIso = String(dc);
    return {
        id: Number(row.id),
        titulo: String(row.titulo ?? ''),
        dt_criacao: dtIso,
        id_materia: Number(row.id_materia),
        id_turma: Number(row.id_turma),
        nome_materia: String(row.nome_materia ?? ''),
        nome_turma: String(row.nome_turma ?? ''),
        turno_turma: String(row.turno_turma ?? ''),
    };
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

app.get('/admin/turmas', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request().query("SELECT id, nome_turma, periodo FROM Turmas ORDER BY nome_turma ASC");
        res.json({ success: true, lista: result.recordset });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.post('/admin/turmas', async (req, res) => {
    const { nome_turma, periodo, semestres } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        const total = parseInt(semestres) || 1;
        for (let i = 1; i <= total; i++) {
            const nomeFinal = total > 1 ? `${nome_turma} - ${i}° Período` : nome_turma;
            await pool.request()
                .input('nome', sql.VarChar, nomeFinal)
                .input('periodo', sql.VarChar, periodo)
                .query("INSERT INTO Turmas (nome_turma, periodo) VALUES (@nome, @periodo)");
        }
        res.json({ success: true, message: "Turmas geradas com sucesso!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.put('/admin/turmas/GRUPO/editar', async (req, res) => {
    const { nomeAntigo, nome_turma, semestres, periodo, periodoAntigo } = req.body; 
    try {
        let pool = await sql.connect(dbConfig);
        
        await pool.request()
            .input('antigoBusca', sql.VarChar, `${nomeAntigo}%`)
            .input('antigoPuro', sql.VarChar, nomeAntigo)
            .input('novoNome', sql.VarChar, nome_turma)
            .input('novoPer', sql.VarChar, periodo)
            .input('velhoPer', sql.VarChar, periodoAntigo || periodo) 
            .query(`
                UPDATE Turmas 
                SET nome_turma = REPLACE(nome_turma, @antigoPuro, @novoNome),
                    periodo = @novoPer
                WHERE nome_turma LIKE @antigoBusca AND periodo = @velhoPer
            `);

        const atuais = await pool.request()
            .input('base', sql.VarChar, `${nome_turma}%`)
            .input('per', sql.VarChar, periodo)
            .query("SELECT id FROM Turmas WHERE nome_turma LIKE @base AND periodo = @per ORDER BY id ASC");

        const qtdAtual = atuais.recordset.length;
        const novaQtd = parseInt(semestres);

        if (novaQtd > qtdAtual) {
            for (let i = qtdAtual + 1; i <= novaQtd; i++) {
                const nomeComPeriodo = `${nome_turma} - ${i}° Período`;
                await pool.request()
                    .input('n', sql.VarChar, nomeComPeriodo)
                    .input('p', sql.VarChar, periodo)
                    .query("INSERT INTO Turmas (nome_turma, periodo) VALUES (@n, @p)");
            }
        } else if (novaQtd < qtdAtual) {
            const IDsParaRemover = atuais.recordset.slice(novaQtd).map(t => t.id);
            if (IDsParaRemover.length > 0) {
                await pool.request().query(`UPDATE Usuarios SET id_turma = NULL WHERE id_turma IN (${IDsParaRemover.join(',')})`);
                await pool.request().query(`DELETE FROM Professor_Turmas WHERE id_turma IN (${IDsParaRemover.join(',')})`);
                await pool.request().query(`DELETE FROM Turmas WHERE id IN (${IDsParaRemover.join(',')})`);
            }
        }
        res.json({ success: true, message: "Grupo de turmas atualizado com sucesso!" });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.post('/admin/turmas/GRUPO/deletar', async (req, res) => {
    const { nomeBase, periodo } = req.body; 
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request()
            .input('base', sql.VarChar, `${nomeBase}%`)
            .input('per', sql.VarChar, periodo)
            .query(`
                UPDATE Usuarios SET id_turma = NULL 
                WHERE id_turma IN (SELECT id FROM Turmas WHERE nome_turma LIKE @base AND periodo = @per)
            `);

        await pool.request()
            .input('base', sql.VarChar, `${nomeBase}%`)
            .input('per', sql.VarChar, periodo)
            .query(`
                DELETE FROM Professor_Turmas 
                WHERE id_turma IN (SELECT id FROM Turmas WHERE nome_turma LIKE @base AND periodo = @per)
            `);

        await pool.request()
            .input('base', sql.VarChar, `${nomeBase}%`)
            .input('per', sql.VarChar, periodo)
            .query("DELETE FROM Turmas WHERE nome_turma LIKE @base AND periodo = @per");
        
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
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.delete('/admin/turmas/:id', async (req, res) => {
    const { id } = req.params;
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request().input('id', sql.Int, id).query("UPDATE Usuarios SET id_turma = NULL WHERE id_turma = @id");
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Professor_Turmas WHERE id_turma = @id");
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Turmas WHERE id = @id");
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ==========================================
//           ROTAS DE USUÁRIOS
// ==========================================

app.get('/admin/usuarios', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        let result = await pool.request().query(`
            SELECT 
                u.id, u.nome, u.ra, u.email, u.senha, u.tipo, u.id_turma,
                t.nome_turma as nome_turma_aluno, 
                t.periodo as turno_aluno
            FROM Usuarios u 
            LEFT JOIN Turmas t ON u.id_turma = t.id
            ORDER BY u.tipo ASC, u.nome ASC
        `);

        let listaRaw = result.recordset;

        const listaProcessada = await Promise.all(listaRaw.map(async (u) => {
            if (u.tipo === 'professor') {
                let resTurmas = await pool.request()
                    .input('userId', sql.Int, u.id)
                    .query("SELECT id_turma FROM Professor_Turmas WHERE id_usuario = @userId");
                
                const ids = resTurmas.recordset.map(r => r.id_turma);
                return {
                    ...u,
                    turmas_ids: ids,
                    nome_turma: ids.length > 0 ? `Gestor de ${ids.length} turmas` : 'Sem Turmas',
                    turno_usuario: '-'
                };
            } else {
                return {
                    ...u,
                    turmas_ids: [],
                    nome_turma: u.nome_turma_aluno || 'Sem Vínculo',
                    turno_usuario: u.turno_aluno || '-'
                };
            }
        }));
        res.json({ success: true, lista: listaProcessada });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.post('/admin/cadastrar', async (req, res) => {
    const { nome, ra, email, senha, tipo, id_turma, turmas_professor } = req.body;

    try {
        let pool = await sql.connect(dbConfig);
        let transaction = new sql.Transaction(pool);
        await transaction.begin();

        try {
            const request = new sql.Request(transaction);

            // 1. Insere o usuário oficial
            let result = await request
                .input('nome', sql.VarChar, nome)
                .input('ra', sql.VarChar, ra)
                .input('email', sql.VarChar, email)
                .input('senha', sql.VarChar, senha)
                .input('tipo', sql.VarChar, tipo)
                .input('id_turma', sql.Int, tipo === 'aluno' ? id_turma : null)
                .query("INSERT INTO Usuarios (nome, ra, email, senha, tipo, id_turma) OUTPUT INSERTED.id VALUES (@nome, @ra, @email, @senha, @tipo, @id_turma)");
            
            const userId = result.recordset[0].id;

            // 2. DELETA A SOLICITAÇÃO (Para sumir da lista amarela)
            await new sql.Request(transaction)
                .input('ra_solicita', sql.VarChar, ra)
                .query("DELETE FROM SolicitacoesAcesso WHERE ra = @ra_solicita");

            // 3. Vínculo de professores (opcional)
            if (tipo === 'professor' && Array.isArray(turmas_professor)) {
                for (let tId of turmas_professor) {
                    await new sql.Request(transaction)
                        .input('u', sql.Int, userId)
                        .input('t', sql.Int, tId)
                        .query("INSERT INTO Professor_Turmas (id_usuario, id_turma) VALUES (@u, @t)");
                }
            }

            await transaction.commit();
            res.json({ success: true });

        } catch (e) {
            await transaction.rollback();
            throw e;
        }
    } catch (err) {
        console.error("Erro no cadastro:", err);
        res.status(500).json({ success: false, message: err.message });
    }
});

app.put('/admin/usuarios/:id', async (req, res) => {
    const { id } = req.params;
    const { nome, ra, email, tipo, id_turma, senha, turmas_professor } = req.body;
    
    try {
        // ESSA LINHA RESOLVE O ERRO: Ela define o pool conectando ao banco
        let pool = await sql.connect(dbConfig); 
        
        let transaction = new sql.Transaction(pool);
        await transaction.begin();
        
        try {
            const request = new sql.Request(transaction);
            
            // Query dinâmica para a senha: Se vir senha, atualiza. Se não vir, mantém a atual.
            await request
                .input('id', sql.Int, id)
                .input('nome', sql.VarChar, nome)
                .input('ra', sql.VarChar, ra)
                .input('email', sql.VarChar, email)
                .input('tipo', sql.VarChar, tipo)
                .input('id_turma', sql.Int, tipo === 'aluno' ? id_turma : null)
                .input('senha', sql.VarChar, senha || null) 
                .query(`
                    UPDATE Usuarios 
                    SET nome=@nome, 
                        ra=@ra, 
                        email=@email, 
                        tipo=@tipo, 
                        id_turma=@id_turma,
                        senha = ISNULL(@senha, senha)
                    WHERE id=@id
                `);

            // Se for professor, atualiza os vínculos de turmas
            if (tipo === 'professor') {
                await new sql.Request(transaction)
                    .input('u', sql.Int, id)
                    .query("DELETE FROM Professor_Turmas WHERE id_usuario = @u");
                
                if (Array.isArray(turmas_professor)) {
                    for (let tId of turmas_professor) {
                        await new sql.Request(transaction)
                            .input('u', sql.Int, id)
                            .input('t', sql.Int, tId)
                            .query("INSERT INTO Professor_Turmas (id_usuario, id_turma) VALUES (@u, @t)");
                    }
                }
            }
            
            await transaction.commit();
            res.json({ success: true, message: "Usuário atualizado!" });
        } catch (e) { 
            await transaction.rollback(); 
            throw e; 
        }
    } catch (err) { 
        console.error("Erro no PUT usuarios:", err);
        res.status(500).json({ success: false, message: err.message }); 
    }
});

app.delete('/admin/usuarios/:id', async (req, res) => {
    const { id } = req.params;
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Professor_Turmas WHERE id_usuario = @id");
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Usuarios WHERE id = @id");
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ==========================================
//             ROTA DE LOGIN
// ==========================================

app.post('/login', async (req, res) => {
    const { ra, senha, tipo } = req.body;

    try {
        let pool = await sql.connect(dbConfig);
        const result = await pool.request()
            .input('ra', sql.VarChar, ra)
            .input('senha', sql.VarChar, senha)
            .input('tipo', sql.VarChar, tipo)
            // AQUI ESTÁ O SEGREDO: Usamos LOWER() para comparar tudo em minúsculo
            .query("SELECT * FROM Usuarios WHERE ra = @ra AND senha = @senha AND LOWER(tipo) = LOWER(@tipo)");

        if (result.recordset.length > 0) {
            res.json({ success: true, user: result.recordset[0] });
        } else {
            res.json({ success: false, message: "Dados incorretos" });
        }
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
        res.json({ success: true, lista: r.recordset || [] });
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
                .input('m', sql.Int, idMateria)
                .query('SELECT 1 AS ok FROM Materia_Professores WHERE id_professor = @p AND id_materia = @m');
            if (!vm.recordset.length) {
                return res.status(403).json({ success: false, message: 'Matéria inválida ou não vinculada a você.' });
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
            WHERE tm.id = @mid AND tm.id_professor = @pid
        `);
        if (!r.recordset.length) {
            return res.status(404).send('Não encontrado');
        }
        const row = r.recordset[0];
        const nome = nomeArquivoAsciiSeguro(row.nome_arquivo);
        const buf = row.arquivo;
        res.setHeader('Content-Type', String(row.mime_type || 'application/octet-stream'));
        res.setHeader('Content-Disposition', `attachment; filename="${nome.replace(/"/g, '')}"`);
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
                   tm.id_materia, m.nome_materia, u.nome AS nome_professor
            FROM Turma_Materiais tm
            INNER JOIN Usuarios u ON tm.id_professor = u.id
            LEFT JOIN Materias m ON tm.id_materia = m.id
            WHERE tm.id_turma = @t
            ORDER BY tm.dt_publicacao DESC
        `);
        res.json({ success: true, lista: r.recordset || [] });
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
            WHERE tm.id = @mid AND tm.id_turma = @t
        `);
        if (!r.recordset.length) {
            return res.status(404).send('Não encontrado');
        }
        const row = r.recordset[0];
        const nome = nomeArquivoAsciiSeguro(row.nome_arquivo);
        const buf = row.arquivo;
        res.setHeader('Content-Type', String(row.mime_type || 'application/octet-stream'));
        res.setHeader('Content-Disposition', `attachment; filename="${nome.replace(/"/g, '')}"`);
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
            SELECT p.id, p.titulo, p.dt_criacao, p.id_materia, p.id_turma,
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
            SELECT p.titulo, p.dt_criacao, m.nome_materia, u.nome AS nome_professor
            FROM Provas p
            INNER JOIN Materias m ON p.id_materia = m.id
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
        const row = cab.recordset[0];
        const html = montarHtmlCapaProva(
            {
                materia: row.nome_materia,
                dataTexto: formatarDataProvaCapa(row.dt_criacao),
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
            SELECT p.titulo, p.dt_criacao, p.id_materia, p.id_turma,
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
        const row = cab.recordset[0];
        const html = montarHtmlProvaCompleta(
            {
                titulo: row.titulo,
                nome_materia: row.nome_materia,
                nome_turma: row.nome_turma,
                turno_turma: row.turno_turma,
                dt_criacao: row.dt_criacao,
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

/** Laboratório OMR: foto da área do gabarito (duas colunas como na capa); compara todas as questões da prova.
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
            const cab = await pool.request().input('pid', sql.Int, idP).input('idp', sql.Int, idProva).query(`
                SELECT p.id FROM Provas p WHERE p.id = @idp AND p.id_professor = @pid
            `);
            if (!cab.recordset.length) {
                return res.status(404).json({ success: false, message: 'Prova não encontrada.' });
            }
            const qRows = await pool.request().input('idp', sql.Int, idProva).query(`
                SELECT ordem, alternativa_correta
                FROM Questoes_Prova WHERE id_prova = @idp ORDER BY ordem ASC
            `);
            if (!qRows.recordset.length) {
                return res.status(400).json({ success: false, message: 'Esta prova não tem questões.' });
            }
            const gabs = qRows.recordset.map((row) => normalizarGabaritoChar(row.alternativa_correta));
            const n = gabs.length;
            const capa = await analisarGabaritoCapaDemo(imageBuffer, n);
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
                const leituraValida = leu && leu !== '?' && LETRAS_QUESTAO.includes(String(leu).toUpperCase().charAt(0));
                const acertou = cert && leituraValida && String(leu).toUpperCase().charAt(0) === gab;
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
            res.json({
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
            });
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
        const aluno = u.recordset[0];

        let proximosEventos = [];
        let totalProvasFuturas = 0;
        if (aluno.id_turma) {
            try {
                const r = await pool.request().input('tid', sql.Int, aluno.id_turma).query(`
                    SELECT TOP 5 e.id, e.tipo, e.titulo,
                           CONVERT(varchar(10), e.data_evento, 23) AS data_evento,
                           e.hora
                    FROM Agenda_Eventos e
                    WHERE e.id_turma = @tid AND e.data_evento >= CAST(GETDATE() AS DATE)
                    ORDER BY e.data_evento ASC, ISNULL(e.hora, '') ASC
                `);
                proximosEventos = r.recordset || [];
                const c = await pool.request().input('tid', sql.Int, aluno.id_turma).query(`
                    SELECT COUNT(*) AS n FROM Agenda_Eventos
                    WHERE id_turma = @tid AND tipo = 'prova' AND data_evento >= CAST(GETDATE() AS DATE)
                `);
                totalProvasFuturas = c.recordset[0]?.n ?? 0;
            } catch (e) {
                if (!/invalid object name/i.test(e.message || '')) throw e;
            }
        }

        res.json({
            success: true,
            resumo: {
                turma: aluno.nome_turma || null,
                turno_turma: aluno.turno_turma || null,
                total_eventos_futuros: proximosEventos.length,
                total_provas_futuras: totalProvasFuturas,
                proximos_eventos: proximosEventos,
            },
        });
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
            SELECT p.id, p.titulo, p.dt_criacao, m.nome_materia, t.nome_turma, t.periodo AS turno_turma,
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
    const { id_professor, id_materia, id_turma, titulo, questoes } = req.body;
    const idProfNum = parseInt(id_professor, 10);
    const idMatNum = parseInt(id_materia, 10);
    const idTurNum = parseInt(id_turma, 10);

    const tituloTrim = (titulo || '').trim();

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
            .input('m', sql.Int, idMatNum)
            .query('SELECT 1 AS ok FROM Materia_Professores WHERE id_professor = @p AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria.' });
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
                .query(`
                    INSERT INTO Provas (titulo, id_professor, id_materia, id_turma)
                    OUTPUT INSERTED.id AS id_prova
                    VALUES (@titulo, @prof, @mat, @tur)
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
            .query('SELECT 1 AS ok FROM Materia_Professores WHERE id_professor = @p AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria.' });
        }
        const colImgQb = tabelaTemImagem('Questoes_Banco')
            ? 'qb.imagem, qb.imagem_altura'
            : 'CAST(NULL AS NVARCHAR(MAX)) AS imagem, CAST(NULL AS NVARCHAR(20)) AS imagem_altura';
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
        res.json({ success: true, lista: result.recordset, total });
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
            .query('SELECT 1 AS ok FROM Materia_Professores WHERE id_professor = @p AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria.' });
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

app.post('/professor/provas/aleatoria', async (req, res) => {
    const { id_professor, id_materia, id_turma, titulo, quantidade_questoes } = req.body;
    const idProfNum = parseInt(id_professor, 10);
    const idMatNum = parseInt(id_materia, 10);
    const idTurNum = parseInt(id_turma, 10);
    const qtd = parseInt(quantidade_questoes, 10);
    const tituloTrim = (titulo || '').trim();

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
            .input('m', sql.Int, idMatNum)
            .query('SELECT 1 AS ok FROM Materia_Professores WHERE id_professor = @p AND id_materia = @m');
        if (!vProfMat.recordset.length) {
            return res.status(403).json({ success: false, message: 'Você não leciona esta matéria.' });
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
            SELECT COUNT(*) AS n FROM Questoes_Banco WHERE id_materia = @m
        `);
        const totalBanco = cntReq.recordset[0]?.n ?? 0;
        if (totalBanco < qtd) {
            return res.status(400).json({
                success: false,
                message: `No banco há ${totalBanco} questão(ões) nesta matéria. Cadastre mais no Banco de Questões ou reduza a quantidade (${qtd} solicitadas).`,
            });
        }

        const colSelect = temImgBanco
            ? 'enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta, imagem, imagem_altura'
            : 'enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta, CAST(NULL AS NVARCHAR(MAX)) AS imagem, CAST(NULL AS NVARCHAR(20)) AS imagem_altura';
        const sorteadas = await pool.request().input('m', sql.Int, idMatNum).input('q', sql.Int, qtd).query(`
            SELECT TOP (@q) ${colSelect}
            FROM Questoes_Banco
            WHERE id_materia = @m
            ORDER BY NEWID()
        `);
        const linhas = sorteadas.recordset;
        if (linhas.length < qtd) {
            return res.status(500).json({ success: false, message: 'Falha ao sortear questões. Tente novamente.' });
        }

        let transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            const insP = await new sql.Request(transaction)
                .input('titulo', sql.NVarChar(200), tituloTrim)
                .input('prof', sql.Int, idProfNum)
                .input('mat', sql.Int, idMatNum)
                .input('tur', sql.Int, idTurNum)
                .query(`
                    INSERT INTO Provas (titulo, id_professor, id_materia, id_turma)
                    OUTPUT INSERTED.id AS id_prova
                    VALUES (@titulo, @prof, @mat, @tur)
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
            turmaIds = [u.id_turma];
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
//           ROTAS DE MATÉRIAS (V2)
// ==========================================

app.get('/admin/materias', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        
        // Passo 1: Busca todas as matérias
        let resMat = await pool.request().query("SELECT id, nome_materia FROM Materias ORDER BY nome_materia ASC");
        let materias = resMat.recordset;

        // Passo 2: Busca todos os vínculos de Turmas
        let resTurmas = await pool.request().query(`
            SELECT mt.id_materia, t.id, t.nome_turma, t.periodo 
            FROM Materia_Turmas mt
            JOIN Turmas t ON mt.id_turma = t.id
        `);
        
        // Passo 3: Busca todos os vínculos de Professores
        let resProfs = await pool.request().query(`
            SELECT mp.id_materia, u.id, u.nome 
            FROM Materia_Professores mp
            JOIN Usuarios u ON mp.id_professor = u.id
        `);

        // Passo 4: O JavaScript junta tudo de forma limpa
        let listaProcessada = materias.map(m => {
            let minhasTurmas = resTurmas.recordset.filter(t => t.id_materia === m.id);
            let meusProfs = resProfs.recordset.filter(p => p.id_materia === m.id);

            return {
                id: m.id,
                nome_materia: m.nome_materia,
                turmas_nomes: minhasTurmas.map(t => t.nome_turma).join(', '),
                professores_nomes: meusProfs.map(p => p.nome).join(', '),
                turmas_ids: minhasTurmas.map(t => t.id),
                professores_ids: meusProfs.map(p => p.id)
            };
        });

        res.json({ success: true, lista: listaProcessada });
    } catch (err) { 
        console.error("Erro ao listar matérias:", err);
        res.status(500).json({ success: false, message: err.message }); 
    }
});

app.post('/admin/materias/v2', async (req, res) => {
    const { nome_materia, professores, turmas } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        let transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            let resMat = await new sql.Request(transaction)
                .input('nome', sql.VarChar, nome_materia)
                .query("INSERT INTO Materias (nome_materia) OUTPUT INSERTED.id VALUES (@nome)");
            const materiaId = resMat.recordset[0].id;

            if (professores && professores.length > 0) {
                for (let profId of professores) {
                    await new sql.Request(transaction)
                        .input('m', sql.Int, materiaId)
                        .input('p', sql.Int, profId)
                        .query("INSERT INTO Materia_Professores (id_materia, id_professor) VALUES (@m, @p)");
                }
            }
            if (turmas && turmas.length > 0) {
                for (let turmaId of turmas) {
                    await new sql.Request(transaction)
                        .input('m', sql.Int, materiaId)
                        .input('t', sql.Int, turmaId)
                        .query("INSERT INTO Materia_Turmas (id_materia, id_turma) VALUES (@m, @t)");
                }
            }
            await transaction.commit();
            res.json({ success: true, message: "Grade criada com sucesso!" });
        } catch (e) { await transaction.rollback(); throw e; }
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.put('/admin/materias/v2/:id', async (req, res) => {
    const { id } = req.params;
    const { nome_materia, professores, turmas } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        let transaction = new sql.Transaction(pool);
        await transaction.begin();
        try {
            await new sql.Request(transaction)
                .input('id', sql.Int, id)
                .input('nome', sql.VarChar, nome_materia)
                .query("UPDATE Materias SET nome_materia = @nome WHERE id = @id");

            await new sql.Request(transaction).input('id', sql.Int, id).query("DELETE FROM Materia_Professores WHERE id_materia = @id");
            await new sql.Request(transaction).input('id', sql.Int, id).query("DELETE FROM Materia_Turmas WHERE id_materia = @id");

            if (professores && professores.length > 0) {
                for (let profId of professores) {
                    await new sql.Request(transaction)
                        .input('m', sql.Int, id)
                        .input('p', sql.Int, profId)
                        .query("INSERT INTO Materia_Professores (id_materia, id_professor) VALUES (@m, @p)");
                }
            }
            if (turmas && turmas.length > 0) {
                for (let turmaId of turmas) {
                    await new sql.Request(transaction)
                        .input('m', sql.Int, id)
                        .input('t', sql.Int, turmaId)
                        .query("INSERT INTO Materia_Turmas (id_materia, id_turma) VALUES (@m, @t)");
                }
            }
            await transaction.commit();
            res.json({ success: true, message: "Grade atualizada com sucesso!" });
        } catch (e) { await transaction.rollback(); throw e; }
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

app.delete('/admin/materias/:id', async (req, res) => {
    const { id } = req.params;
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Materia_Professores WHERE id_materia = @id");
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Materia_Turmas WHERE id_materia = @id");
        await pool.request().input('id', sql.Int, id).query("DELETE FROM Materias WHERE id = @id");
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

// ==========================================
//      ROTAS DE SOLICITAÇÕES (ACESSO/SENHA)
// ==========================================

app.post('/solicitar-acesso', async (req, res) => {
    const { nome, ra, email, tipo } = req.body;
    try {
        let pool = await sql.connect(dbConfig); // Conecta primeiro!
        await pool.request()
            .input('nome', sql.VarChar, nome)
            .input('ra', sql.VarChar, ra)
            .input('email', sql.VarChar, email)
            .input('tipo', sql.VarChar, tipo)
            .query(`
                INSERT INTO SolicitacoesAcesso (nome, ra, email, tipo, status)
                VALUES (@nome, @ra, @email, @tipo, 'Pendente')
            `);
        res.status(201).json({ success: true });
    } catch (error) {
        console.error("Erro ao solicitar:", error);
        res.status(500).json({ success: false, message: error.message });
    }
});

app.post('/solicitar-senha', async (req, res) => {
    const { ra } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        let userCheck = await pool.request().input('ra', sql.VarChar, ra).query("SELECT id FROM Usuarios WHERE ra = @ra");
        
        if (userCheck.recordset.length > 0) {
            await pool.request().input('ra', sql.VarChar, ra).query("INSERT INTO SolicitacoesSenha (ra_usuario) VALUES (@ra)");
            res.json({ success: true, message: "Solicitação enviada ao Admin!" });
        } else {
            res.json({ success: false, message: "RA não encontrado no sistema." });
        }
    } catch (err) { res.status(500).json({ success: false }); }
});

app.get('/admin/pendencias', async (req, res) => {
    try {
        let pool = await sql.connect(dbConfig);
        // Buscamos ignorando maiúsculas/minúsculas no status
        const acessos = await pool.request().query("SELECT * FROM SolicitacoesAcesso WHERE status = 'Pendente' OR status = 'pendente'");
        
        const senhas = await pool.request().query(`
            SELECT s.id, s.ra_usuario, u.nome, s.data_pedido 
            FROM SolicitacoesSenha s 
            JOIN Usuarios u ON s.ra_usuario = u.ra 
            WHERE s.status = 'Pendente' OR s.status = 'pendente'
        `);

        res.json({ 
            success: true, 
            novosAcessos: acessos.recordset || [], 
            resetsSenha: senhas.recordset || [] 
        });
    } catch (err) {
        console.error("Erro ao buscar pendências:", err);
        res.status(500).json({ success: false, message: "Erro interno no servidor" });
    }
});

app.post('/admin/aprovar-acesso', async (req, res) => {
    const { id, nome, ra, email, tipo } = req.body;
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request()
            .input('nome', sql.VarChar, nome)
            .input('ra', sql.VarChar, ra)
            .input('email', sql.VarChar, email)
            .input('senha', sql.VarChar, '123456') 
            .input('tipo', sql.VarChar, tipo)
            .query("INSERT INTO Usuarios (nome, ra, email, senha, tipo) VALUES (@nome, @ra, @email, @senha, @tipo)");
        
        await pool.request().input('id', sql.Int, id).query("UPDATE SolicitacoesAcesso SET status = 'aprovado' WHERE id = @id");
        res.json({ success: true });
    } catch (err) { res.status(500).json({ success: false, message: err.message }); }
});

const PORT = 3000;
app.listen(PORT, '0.0.0.0', () => { console.log(`🚀 Servidor UniCheck ativo na porta ${PORT}`); });


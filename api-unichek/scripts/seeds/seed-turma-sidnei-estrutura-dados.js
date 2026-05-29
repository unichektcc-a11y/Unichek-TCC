/**
 * Turma Sidnei — Estrutura de Dados
 * Lê Teste/chamada.txt (professor + alunos) e Teste/Perguntas.txt (banco de questões).
 *
 * Uso (pasta api-unichek): npm run seed:turma-sidnei
 */
const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const dbConfig = require('../../src/config/dbConfig');
const dp = require('../../src/services/dataProtection');

const REPO_ROOT = path.join(__dirname, '../../..');
const CHAMADA_PATH = path.join(REPO_ROOT, 'Teste', 'chamada.txt');
const PERGUNTAS_PATH = path.join(REPO_ROOT, 'Teste', 'Perguntas.txt');
const CREDENCIAIS_PATH = path.join(__dirname, '../../data/credenciais-turma-sidnei.txt');

const TURMA_NOME = 'Turma Sidnei - Estrutura de Dados';
const MATERIA_NOME = 'Estrutura de Dados';
const PERIODO = '2026.1';
const PROF_RA = '261000001';
const ALUNO_RA_BASE = 261000100;
const SENHA_PADRAO = '1234';

function parseChamada(text) {
    const lines = text.split(/\r?\n/).map((l) => l.trim());
    let mode = null;
    const profLines = [];
    const alunos = [];
    for (const line of lines) {
        if (!line) continue;
        if (/^Professor:/i.test(line)) {
            mode = 'prof';
            continue;
        }
        if (/^Alunos:/i.test(line)) {
            mode = 'aluno';
            continue;
        }
        if (mode === 'prof') profLines.push(line);
        else if (mode === 'aluno') alunos.push(line);
    }
    const professor = profLines.join(' ').trim();
    if (!professor) throw new Error('Professor não encontrado em chamada.txt');
    if (!alunos.length) throw new Error('Nenhum aluno encontrado em chamada.txt');
    return { professor, alunos };
}

function parsePerguntas(text) {
    const parts = text.split(/\r?\nGabarito\r?\n/i);
    const body = parts[0] || '';
    const gabPart = parts[1] || '';
    const gabarito = {};
    for (const line of gabPart.split(/\r?\n/)) {
        const m = line.trim().match(/^(\d+)\s*[–\-]\s*([A-E])/i);
        if (m) gabarito[Number(m[1])] = m[2].toUpperCase();
    }

    const lines = body.split(/\r?\n/);
    const questoes = [];
    let current = null;
    let section = null;

    for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const qStart = line.match(/^(\d+)\)\s*(.*)$/);
        if (qStart) {
            if (current) questoes.push(current);
            current = { num: Number(qStart[1]), enunciado: qStart[2], opcoes: {} };
            section = 'enunciado';
            continue;
        }
        const opt = line.match(/^([A-E])\)\s*(.*)$/i);
        if (opt && current) {
            section = opt[1].toUpperCase();
            current.opcoes[section] = opt[2];
            continue;
        }
        if (!current) continue;
        if (section === 'enunciado') {
            current.enunciado = `${current.enunciado}\n${line}`.trim();
        } else if (section) {
            current.opcoes[section] = `${current.opcoes[section] || ''} ${line}`.trim();
        }
    }
    if (current) questoes.push(current);

    return questoes.map((q) => {
        const alt = gabarito[q.num];
        if (!alt) throw new Error(`Gabarito ausente para questão ${q.num}`);
        return {
            enunciado: q.enunciado.slice(0, 1000),
            opcao_a: (q.opcoes.A || '').slice(0, 500),
            opcao_b: (q.opcoes.B || '').slice(0, 500),
            opcao_c: (q.opcoes.C || '').slice(0, 500),
            opcao_d: (q.opcoes.D || '').slice(0, 500),
            opcao_e: (q.opcoes.E || '').slice(0, 500),
            alternativa_correta: alt,
        };
    });
}

async function usuariosTemPrecisaAlterarSenha(pool) {
    const r = await pool.request().query(
        "SELECT 1 AS ok FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Usuarios') AND name = 'precisa_alterar_senha'",
    );
    return !!(r.recordset && r.recordset.length);
}

async function tabelaExiste(pool, nome) {
    const r = await pool.request().input('n', sql.NVarChar, nome).query(
        'SELECT 1 AS ok FROM sys.tables WHERE name = @n AND schema_id = SCHEMA_ID(N\'dbo\')',
    );
    return !!(r.recordset && r.recordset.length);
}

async function gradeTemIdProfessor(pool) {
    const r = await pool.request().query(
        "SELECT 1 AS ok FROM sys.columns WHERE object_id = OBJECT_ID('dbo.Grade_Curricular_Conteudos') AND name = 'id_professor'",
    );
    return !!(r.recordset && r.recordset.length);
}

async function inserirUsuario(transaction, { nome, ra, email, tipo, id_turma, senhaHash }, temPrecisa) {
    const grava = dp.prepararUsuarioParaBanco({
        nome,
        ra,
        email,
        senhaHash,
        tipo,
        id_turma: id_turma ?? null,
    });
    const sqlInsert = temPrecisa
        ? `INSERT INTO dbo.Usuarios (nome, ra, email, senha, tipo, id_turma, precisa_alterar_senha)
           OUTPUT INSERTED.id AS id
           VALUES (@nome, @ra, @email, @senha, @tipo, @id_turma, 0)`
        : `INSERT INTO dbo.Usuarios (nome, ra, email, senha, tipo, id_turma)
           OUTPUT INSERTED.id AS id
           VALUES (@nome, @ra, @email, @senha, @tipo, @id_turma)`;
    const r = await new sql.Request(transaction)
        .input('nome', sql.NVarChar, grava.nome)
        .input('ra', sql.VarChar, grava.ra)
        .input('email', sql.NVarChar, grava.email)
        .input('senha', sql.VarChar, grava.senha)
        .input('tipo', sql.VarChar, grava.tipo)
        .input('id_turma', sql.Int, grava.id_turma)
        .query(sqlInsert);
    return r.recordset[0].id;
}

async function main() {
    const chamadaTxt = fs.readFileSync(CHAMADA_PATH, 'utf8');
    const perguntasTxt = fs.readFileSync(PERGUNTAS_PATH, 'utf8');
    const { professor, alunos } = parseChamada(chamadaTxt);
    const questoes = parsePerguntas(perguntasTxt);

    const senhaHash = await dp.hashSenha(SENHA_PADRAO);
    console.log('[UniChek] Importando turma Sidnei —', alunos.length, 'aluno(s),', questoes.length, 'questão(ões)…');

    const pool = await sql.connect(dbConfig);
    const temPrecisa = await usuariosTemPrecisaAlterarSenha(pool);
    const temGradeConfig = await tabelaExiste(pool, 'Grade_Curricular_Config');
    const temGradeConteudos = await tabelaExiste(pool, 'Grade_Curricular_Conteudos');
    const gradeComProf = temGradeConteudos && (await gradeTemIdProfessor(pool));

    const existProf = await pool
        .request()
        .input('ra', sql.VarChar, PROF_RA)
        .query('SELECT id, nome FROM dbo.Usuarios WHERE ra = @ra');
    if (existProf.recordset.length) {
        throw new Error(
            `RA ${PROF_RA} já existe no banco. Remova o usuário ou altere PROF_RA no script antes de rodar de novo.`,
        );
    }

    const transaction = new sql.Transaction(pool);
    await transaction.begin();
    try {
        const insTurma = await new sql.Request(transaction)
            .input('nome', sql.NVarChar, TURMA_NOME)
            .input('periodo', sql.NVarChar, PERIODO)
            .query(
                'INSERT INTO dbo.Turmas (nome_turma, periodo) OUTPUT INSERTED.id AS id VALUES (@nome, @periodo)',
            );
        const idTurma = insTurma.recordset[0].id;

        const insMat = await new sql.Request(transaction)
            .input('nome', sql.NVarChar, MATERIA_NOME)
            .query('INSERT INTO dbo.Materias (nome_materia) OUTPUT INSERTED.id AS id VALUES (@nome)');
        const idMateria = insMat.recordset[0].id;

        const idProfessor = await inserirUsuario(
            transaction,
            {
                nome: professor,
                ra: PROF_RA,
                email: 'sidnei.martins@demo.unicheck',
                tipo: 'professor',
                id_turma: null,
                senhaHash,
            },
            temPrecisa,
        );

        const credenciais = [];
        credenciais.push({
            nome: professor,
            tipo: 'professor',
            ra: PROF_RA,
            turma: TURMA_NOME,
        });

        for (let i = 0; i < alunos.length; i++) {
            const ra = String(ALUNO_RA_BASE + i + 1);
            const nome = alunos[i];
            const dup = await new sql.Request(transaction)
                .input('ra', sql.VarChar, ra)
                .query('SELECT 1 AS ok FROM dbo.Usuarios WHERE ra = @ra');
            if (dup.recordset.length) {
                throw new Error(`RA ${ra} já existe. Ajuste ALUNO_RA_BASE no script.`);
            }
            await inserirUsuario(
                transaction,
                {
                    nome,
                    ra,
                    email: null,
                    tipo: 'aluno',
                    id_turma: idTurma,
                    senhaHash,
                },
                temPrecisa,
            );
            credenciais.push({ nome, tipo: 'aluno', ra, turma: TURMA_NOME });
        }

        await new sql.Request(transaction)
            .input('m', sql.Int, idMateria)
            .input('t', sql.Int, idTurma)
            .query('INSERT INTO dbo.Materia_Turmas (id_materia, id_turma) VALUES (@m, @t)');

        await new sql.Request(transaction)
            .input('m', sql.Int, idMateria)
            .input('p', sql.Int, idProfessor)
            .query('INSERT INTO dbo.Materia_Professores (id_materia, id_professor) VALUES (@m, @p)');

        await new sql.Request(transaction)
            .input('p', sql.Int, idProfessor)
            .input('t', sql.Int, idTurma)
            .query('INSERT INTO dbo.Professor_Turmas (id_usuario, id_turma) VALUES (@p, @t)');

        if (temGradeConfig) {
            await new sql.Request(transaction)
                .input('t', sql.Int, idTurma)
                .input('nome', sql.NVarChar, `Grade ${TURMA_NOME}`)
                .query(
                    `INSERT INTO dbo.Grade_Curricular_Config (id_turma, nome_grade, periodicidade)
                     VALUES (@t, @nome, 'semestre')`,
                );
        }

        if (temGradeConteudos) {
            const gradeSql = gradeComProf
                ? `INSERT INTO dbo.Grade_Curricular_Conteudos (id_turma, id_materia, id_professor, conteudo_semestre)
                   VALUES (@t, @m, @p, @txt)`
                : `INSERT INTO dbo.Grade_Curricular_Conteudos (id_turma, id_materia, conteudo_semestre)
                   VALUES (@t, @m, @txt)`;
            const reqGrade = new sql.Request(transaction)
                .input('t', sql.Int, idTurma)
                .input('m', sql.Int, idMateria)
                .input('txt', sql.NVarChar, `Conteúdo — ${MATERIA_NOME} (filas, vetores, matrizes)`);
            if (gradeComProf) reqGrade.input('p', sql.Int, idProfessor);
            await reqGrade.query(gradeSql);
        }

        for (const q of questoes) {
            await new sql.Request(transaction)
                .input('m', sql.Int, idMateria)
                .input('p', sql.Int, idProfessor)
                .input('enu', sql.NVarChar, q.enunciado)
                .input('oa', sql.NVarChar, q.opcao_a)
                .input('ob', sql.NVarChar, q.opcao_b)
                .input('oc', sql.NVarChar, q.opcao_c)
                .input('od', sql.NVarChar, q.opcao_d)
                .input('oe', sql.NVarChar, q.opcao_e)
                .input('alt', sql.Char(1), q.alternativa_correta)
                .query(`
                    INSERT INTO dbo.Questoes_Banco (
                        id_materia, id_professor_criador, enunciado,
                        opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta
                    ) VALUES (@m, @p, @enu, @oa, @ob, @oc, @od, @oe, @alt)
                `);
        }

        await transaction.commit();

        const linhasCred = [
            'UniCheck — Turma Sidnei (Estrutura de Dados)',
            `Gerado por: npm run seed:turma-sidnei`,
            `Matéria: ${MATERIA_NOME} | Turma: ${TURMA_NOME} | Período: ${PERIODO}`,
            `Senha (todos): ${SENHA_PADRAO}`,
            '',
            'Professor',
            'Nome | RA (login)',
            `${professor} | ${PROF_RA}`,
            '',
            'Alunos (RA = login)',
            'Nome | RA',
            ...credenciais.filter((c) => c.tipo === 'aluno').map((c) => `${c.nome} | ${c.ra}`),
        ];
        fs.writeFileSync(CREDENCIAIS_PATH, linhasCred.join('\n'), 'utf8');

        console.log('[UniChek] Turma criada:', TURMA_NOME);
        console.log('[UniChek] Professor:', professor, '— RA', PROF_RA);
        console.log('[UniChek] Alunos:', alunos.length, '| Questões no banco:', questoes.length);
        console.log('[UniChek] Credenciais:', CREDENCIAIS_PATH);
    } catch (e) {
        await transaction.rollback();
        throw e;
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});

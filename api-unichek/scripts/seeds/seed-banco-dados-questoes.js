/**
 * Apaga todas as questões da matéria "Banco de Dados" e recria 10 únicas (4 com imagem).
 *
 * Uso: npm run seed:banco-dados-questoes
 */
const sql = require('mssql');
const dbConfig = require('../../src/config/dbConfig');
const { questoesBancoDeDados } = require('../../src/lib/questoes-banco-dados');

const NOME_MATERIA = 'Banco de Dados';

async function tabelaTemImagem(pool) {
    const r = await pool.request().query(`
        SELECT 1 AS ok FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.Questoes_Banco') AND name = 'imagem'
    `);
    return !!r.recordset.length;
}

async function main() {
    const pool = await sql.connect(dbConfig);
    const temImg = await tabelaTemImagem(pool);

    const mat = await pool.request().input('nome', sql.NVarChar, NOME_MATERIA).query(`
        SELECT m.id AS id_materia, mp.id_professor
        FROM dbo.Materias m
        INNER JOIN dbo.Materia_Professores mp ON mp.id_materia = m.id
        WHERE m.nome_materia = @nome
    `);
    if (!mat.recordset.length) {
        throw new Error(`Matéria "${NOME_MATERIA}" sem professor vinculado. Rode npm run seed:gustavo-dev.`);
    }
    const { id_materia, id_professor } = mat.recordset[0];
    const questoes = questoesBancoDeDados();

    const enunciados = questoes.map((q) => q.enunciado.trim());
    if (new Set(enunciados).size !== enunciados.length) {
        throw new Error('Questões duplicadas detectadas no gerador — revise questoes-banco-dados.js');
    }

    const trx = new sql.Transaction(pool);
    await trx.begin();
    try {
        const del = await new sql.Request(trx)
            .input('m', sql.Int, id_materia)
            .query('DELETE FROM dbo.Questoes_Banco WHERE id_materia = @m');
        console.log('[UniChek] Removidas', del.rowsAffected[0], 'questões antigas de', NOME_MATERIA);

        let comImagem = 0;
        for (const q of questoes) {
            const req = new sql.Request(trx)
                .input('mat', sql.Int, id_materia)
                .input('prof', sql.Int, id_professor)
                .input('enu', sql.NVarChar(1000), q.enunciado.slice(0, 1000))
                .input('oa', sql.NVarChar(500), q.opcao_a.slice(0, 500))
                .input('ob', sql.NVarChar(500), q.opcao_b.slice(0, 500))
                .input('oc', sql.NVarChar(500), q.opcao_c.slice(0, 500))
                .input('od', sql.NVarChar(500), q.opcao_d.slice(0, 500))
                .input('oe', sql.NVarChar(500), q.opcao_e.slice(0, 500))
                .input('alt', sql.Char(1), q.alternativa_correta);

            if (temImg && q.imagem) {
                req.input('img', sql.NVarChar(sql.MAX), q.imagem);
                req.input('iah', sql.NVarChar(20), q.imagem_altura || 'media');
                await req.query(`
                    INSERT INTO dbo.Questoes_Banco
                        (id_materia, id_professor_criador, enunciado,
                         opcao_a, opcao_b, opcao_c, opcao_d, opcao_e,
                         alternativa_correta, imagem, imagem_altura)
                    VALUES (@mat, @prof, @enu, @oa, @ob, @oc, @od, @oe, @alt, @img, @iah)
                `);
                comImagem += 1;
            } else {
                await req.query(`
                    INSERT INTO dbo.Questoes_Banco
                        (id_materia, id_professor_criador, enunciado,
                         opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta)
                    VALUES (@mat, @prof, @enu, @oa, @ob, @oc, @od, @oe, @alt)
                `);
            }
        }

        await trx.commit();
        console.log('[UniChek]', questoes.length, 'questões inseridas em', NOME_MATERIA, `(${comImagem} com imagem).`);
    } catch (e) {
        await trx.rollback();
        throw e;
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    if (/imagem/i.test(e.message)) {
        console.error('Execute: npm run migrate-questoes-imagem');
    }
    process.exit(1);
});

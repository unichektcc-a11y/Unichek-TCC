/**
 * Popula Questoes_Banco com 50 questões estilo ENEM por matéria (conteúdo em PT/EN conforme a disciplina).
 * Remove todas as questões do banco antes (DELETE). Requer Materias + Materia_Professores preenchidos.
 *
 * Uso: npm run seed:questoes-enem
 */
const sql = require('mssql');
const dbConfig = require('../../src/config/dbConfig');
const { gerarQuestaoEnem } = require('../../src/lib/enem-questoes-generators');

const QTD_POR_MATERIA = 50;

async function main() {
    const pool = await sql.connect(dbConfig);
    console.log('[UniChek] Gerando questões ENEM (50 por matéria)…');

    const check = await pool.request().query(`
        SELECT OBJECT_ID(N'dbo.Questoes_Banco', N'U') AS oid
    `);
    if (!check.recordset[0]?.oid) {
        console.error('[UniChek] Tabela Questoes_Banco não existe. Execute migrate-banco-questoes ou migracao_banco_questoes.sql.');
        process.exit(1);
    }

    const mats = await pool.request().query(`
        SELECT m.id AS id_materia, m.nome_materia, MIN(mp.id_professor) AS id_professor
        FROM dbo.Materias m
        INNER JOIN dbo.Materia_Professores mp ON mp.id_materia = m.id
        GROUP BY m.id, m.nome_materia
        ORDER BY m.id
    `);

    if (!mats.recordset.length) {
        console.error('[UniChek] Nenhuma matéria com professor vinculado. Rode primeiro npm run seed:usuarios-demo.');
        process.exit(1);
    }

    const trx = new sql.Transaction(pool);
    await trx.begin();
    try {
        await new sql.Request(trx).query('DELETE FROM dbo.Questoes_Banco');

        let total = 0;
        for (const row of mats.recordset) {
            for (let n = 1; n <= QTD_POR_MATERIA; n++) {
                const q = gerarQuestaoEnem(row.id_materia, n, row.nome_materia);
                await new sql.Request(trx)
                    .input('mat', sql.Int, row.id_materia)
                    .input('prof', sql.Int, row.id_professor)
                    .input('enu', sql.NVarChar(1000), q.enunciado.slice(0, 1000))
                    .input('oa', sql.NVarChar(500), q.opcao_a.slice(0, 500))
                    .input('ob', sql.NVarChar(500), q.opcao_b.slice(0, 500))
                    .input('oc', sql.NVarChar(500), q.opcao_c.slice(0, 500))
                    .input('od', sql.NVarChar(500), q.opcao_d.slice(0, 500))
                    .input('oe', sql.NVarChar(500), q.opcao_e.slice(0, 500))
                    .input('alt', sql.Char(1), q.alternativa_correta)
                    .query(`
                        INSERT INTO dbo.Questoes_Banco
                            (id_materia, id_professor_criador, enunciado, opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta)
                        VALUES (@mat, @prof, @enu, @oa, @ob, @oc, @od, @oe, @alt)
                    `);
                total += 1;
            }
            console.log('[UniChek] Matéria', row.id_materia, row.nome_materia, '→', QTD_POR_MATERIA, 'questões.');
        }

        await trx.commit();
        console.log('[UniChek] Concluído. Total de questões inseridas:', total);
    } catch (e) {
        await trx.rollback();
        throw e;
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});

/**
 * Aloca o professor Gustavo (RA 900000006) nas matérias de desenvolvimento:
 * Banco de Dados, Estrutura de Dados, Programação Front End, Programação Back End
 *
 * Uso: npm run seed:gustavo-dev
 */
const sql = require('mssql');
const dbConfig = require('../../src/config/dbConfig');

const RA_GUSTAVO = '900000006';
const MATERIAS = [
    'Banco de Dados',
    'Estrutura de Dados',
    'Programação Front End',
    'Programação Back End',
];

async function main() {
    const pool = await sql.connect(dbConfig);

    const prof = await pool.request().input('ra', sql.VarChar(20), RA_GUSTAVO).query(`
        SELECT id, nome FROM dbo.Usuarios
        WHERE ra = @ra AND LOWER(ISNULL(tipo, '')) LIKE '%prof%'
    `);
    if (!prof.recordset.length) {
        throw new Error(`Professor Gustavo (RA ${RA_GUSTAVO}) não encontrado.`);
    }
    const idGustavo = prof.recordset[0].id;
    console.log('[UniChek] Professor:', prof.recordset[0].nome, `(id=${idGustavo})`);

    const gradeComProf = !!(await pool.request().query(`
        SELECT 1 AS ok FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.Grade_Curricular_Conteudos') AND name = 'id_professor'
    `)).recordset.length;

    const trx = new sql.Transaction(pool);
    await trx.begin();
    try {
        for (const nome of MATERIAS) {
            const mat = await new sql.Request(trx)
                .input('nome', sql.NVarChar, nome)
                .query('SELECT id, nome_materia FROM dbo.Materias WHERE nome_materia = @nome');

            let idMateria;
            if (!mat.recordset.length) {
                const ins = await new sql.Request(trx)
                    .input('nome', sql.NVarChar, nome)
                    .query('INSERT INTO dbo.Materias (nome_materia) OUTPUT INSERTED.id AS id VALUES (@nome)');
                idMateria = ins.recordset[0].id;
                console.log('[UniChek] Matéria criada:', nome, `(id=${idMateria})`);
            } else {
                idMateria = mat.recordset[0].id;
            }

            await new sql.Request(trx)
                .input('m', sql.Int, idMateria)
                .query('DELETE FROM dbo.Materia_Professores WHERE id_materia = @m');

            await new sql.Request(trx)
                .input('m', sql.Int, idMateria)
                .input('p', sql.Int, idGustavo)
                .query('INSERT INTO dbo.Materia_Professores (id_materia, id_professor) VALUES (@m, @p)');

            if (gradeComProf) {
                const upd = await new sql.Request(trx)
                    .input('m', sql.Int, idMateria)
                    .input('p', sql.Int, idGustavo)
                    .query(`
                        UPDATE dbo.Grade_Curricular_Conteudos
                        SET id_professor = @p
                        WHERE id_materia = @m
                    `);
                console.log('[UniChek]', nome, '→ Materia_Professores +', upd.rowsAffected[0], 'grade(s) atualizada(s).');
            } else {
                console.log('[UniChek]', nome, '→ Materia_Professores atualizado.');
            }
        }

        await trx.commit();
        console.log('[UniChek] Gustavo é o responsável pelas 4 matérias de desenvolvimento.');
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

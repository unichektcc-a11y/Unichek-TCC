/**
 * Move questões seed (enunciado com "seed UniChek") para a matéria "Banco de Dados"
 * (nome contém "banco de dados" ou "banco" + "dados"), respeitando FK de matéria.
 * Uso: npm run seed:move-bd
 */
const sql = require('mssql');
const dbConfig = require('../../src/config/dbConfig');

async function main() {
    const pool = await sql.connect(dbConfig);
    try {
        const mat = await pool.request().query(`
            SELECT TOP 1 id, nome_materia
            FROM Materias
            WHERE (
                LOWER(LTRIM(RTRIM(ISNULL(nome_materia, '')))) LIKE '%banco de dados%'
                OR (
                    LOWER(LTRIM(RTRIM(ISNULL(nome_materia, '')))) LIKE '%banco%'
                    AND LOWER(LTRIM(RTRIM(ISNULL(nome_materia, '')))) LIKE '%dados%'
                )
            )
            ORDER BY CASE WHEN LOWER(LTRIM(RTRIM(nome_materia))) LIKE '%banco de dados%' THEN 0 ELSE 1 END, id
        `);
        if (!mat.recordset.length) {
            throw new Error('Nenhuma matéria encontrada com nome parecido "Banco de Dados". Cadastre no admin.');
        }
        const mid = mat.recordset[0].id;
        const nome = mat.recordset[0].nome_materia;
        console.log(`[UniChek] Matéria alvo: id=${mid} — ${nome}`);

        const upd = await pool.request().input('mid', sql.Int, mid).query(`
            UPDATE Questoes_Banco
            SET id_materia = @mid
            WHERE enunciado LIKE N'%seed UniChek%'
              AND id_materia <> @mid
        `);
        console.log(`[UniChek] Linhas atualizadas (outra matéria → BD): ${upd.rowsAffected[0] ?? 0}`);

        const tot = await pool.request().input('mid', sql.Int, mid).query(`
            SELECT COUNT(*) AS c FROM Questoes_Banco WHERE id_materia = @mid
        `);
        console.log(`[UniChek] Total de questões agora em "${nome}": ${tot.recordset[0].c}`);
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});

/**
 * Adiciona colunas imagem/imagem_altura em Questoes_Banco e Questoes_Prova.
 * Uso: npm run migrate-questoes-imagem
 */
const sql = require('mssql');
const dbConfig = require('../../src/config/dbConfig');
const { executarMigracaoSql } = require('../lib/migrateSql');

async function main() {
    console.log('[UniChek] Adicionando colunas de imagem em Questoes_Banco/Questoes_Prova…');
    await executarMigracaoSql('migracao_questoes_imagem.sql');
    const pool = await sql.connect(dbConfig);
    try {
        const check = await pool.request().query(`
            SELECT
                COL_LENGTH('dbo.Questoes_Banco', 'imagem') AS qb_img,
                COL_LENGTH('dbo.Questoes_Banco', 'imagem_altura') AS qb_alt,
                COL_LENGTH('dbo.Questoes_Prova', 'imagem') AS qp_img,
                COL_LENGTH('dbo.Questoes_Prova', 'imagem_altura') AS qp_alt
        `);
        const r = check.recordset[0] || {};
        const ok = r.qb_img && r.qb_alt && r.qp_img && r.qp_alt;
        if (ok) {
            console.log('[UniChek] OK — colunas imagem/imagem_altura presentes nas duas tabelas.');
        } else {
            console.warn('[UniChek] Aviso: alguma coluna não foi encontrada após a migração:', r);
        }
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});

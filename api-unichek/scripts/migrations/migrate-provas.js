/**
 * Cria Provas e Questoes_Prova no SQL Server (Somee/local).
 * Uso: npm run migrate-provas
 */
const { executarMigracaoSql } = require('../lib/migrateSql');

async function main() {
    console.log('[UniChek] Conectando para criar tabelas de provas (Provas / Questoes_Prova)…');
    await executarMigracaoSql('migracao_provas.sql');
    console.log('[UniChek] migracao_provas.sql aplicado.');
    await executarMigracaoSql('migracao_questoes_opcao_texto.sql');
    console.log('[UniChek] migracao_questoes_opcao_texto.sql aplicado (seguro no esquema novo).');
    await executarMigracaoSql('migracao_banco_questoes.sql');
    console.log('[UniChek] migracao_banco_questoes.sql aplicado (Questoes_Banco).');
    console.log('[UniChek] Pronto.');
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    process.exit(1);
});

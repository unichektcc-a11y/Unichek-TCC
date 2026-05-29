/**
 * Cria Questoes_Banco no SQL Server.
 * Uso: npm run migrate-banco-questoes
 */
const { executarMigracaoSql } = require('../lib/migrateSql');

executarMigracaoSql('migracao_banco_questoes.sql', { label: 'Criando Questoes_Banco' })
    .then(() => console.log('[UniChek] Pronto.'))
    .catch((e) => {
        console.error('[UniChek] Falha:', e.message);
        process.exit(1);
    });

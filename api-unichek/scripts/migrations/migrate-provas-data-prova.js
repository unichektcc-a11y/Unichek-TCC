/**
 * Adiciona coluna data_prova em Provas.
 * Uso: npm run migrate-provas-data-prova
 */
const { executarMigracaoSql } = require('../lib/migrateSql');

executarMigracaoSql('migracao_provas_data_prova.sql', { label: 'Aplicando migração data_prova (Provas)' })
    .then(() => console.log('[UniChek] Migração data_prova concluída.'))
    .catch((e) => {
        console.error('[UniChek] Falha:', e.message);
        process.exit(1);
    });

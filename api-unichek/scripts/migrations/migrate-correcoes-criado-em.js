/**
 * Adiciona coluna criado_em em Correcoes_Prova_Omr.
 * Uso: npm run migrate-correcoes-criado-em
 */
const { executarMigracaoSql } = require('../lib/migrateSql');

executarMigracaoSql('migracao_correcoes_prova_criado_em.sql', {
    label: 'Aplicando migração criado_em (Correcoes_Prova_Omr)',
})
    .then(() => console.log('[UniChek] Migração criado_em concluída.'))
    .catch((e) => {
        console.error('[UniChek] Falha:', e.message);
        process.exit(1);
    });

/**
 * Aplica migracao_auditoria.sql
 * Uso: npm run migrate-auditoria
 */
const { executarMigracaoSql } = require('../lib/migrateSql');

executarMigracaoSql('migracao_auditoria.sql', { label: 'Aplicando migração de auditoria' })
    .then(() => console.log('[UniChek] Migração auditoria concluída.'))
    .catch((e) => {
        console.error('[UniChek] Falha:', e.message);
        process.exit(1);
    });

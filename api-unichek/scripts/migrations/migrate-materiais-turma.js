/**
 * Aplica migracao_turma_materiais.sql
 * Uso: npm run migrate-materiais-turma
 */
const { executarMigracaoSql } = require('../lib/migrateSql');

executarMigracaoSql('migracao_turma_materiais.sql', { label: 'Aplicando migração materiais por turma' })
    .then(() => console.log('[UniChek] Migração materiais concluída.'))
    .catch((e) => {
        console.error('[UniChek] Falha:', e.message);
        process.exit(1);
    });

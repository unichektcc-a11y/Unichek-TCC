/**
 * Caminhos padronizados da API (sql/, src/, data/).
 */
const path = require('path');

const API_ROOT = path.join(__dirname, '..', '..');

module.exports = {
    API_ROOT,
    sqlMigration: (fileName) => path.join(API_ROOT, 'sql', 'migrations', fileName),
    sqlSchema: (fileName) => path.join(API_ROOT, 'sql', 'schema', fileName),
    sqlSeed: (fileName) => path.join(API_ROOT, 'sql', 'seeds', fileName),
    setupBanco: () => path.join(API_ROOT, 'sql', 'schema', 'setup_banco.sql'),
};

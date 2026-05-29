/**
 * Copie este arquivo para dbConfig.js (mesma pasta) e preencha com suas credenciais.
 * dbConfig.js não é versionado (veja .gitignore na raiz do repositório).
 *
 * Somee — se aparecer "Login failed for user ...":
 *   - Copie a **connection string** do painel (Somee → MS SQL → seu banco) e teste no PowerShell:
 *       $env:SQLSERVER_CONNECTION_STRING = '...'; npm run test-db
 *   - Se aparecer "self-signed certificate": o script acrescenta Encrypt=false;TrustServerCertificate=true
 *     na string automaticamente na segunda tentativa; em dbConfig.js use options.trustServerCertificate: true.
 *   - Depois replique server / database / user / password em dbConfig.js.
 *   - O nome da base em `database` deve ser o que o Somee mostra (nem sempre igual ao prefixo do host).
 *   - Teste no SSMS com os mesmos dados; se falhar lá, o problema é usuário/senha ou conta suspensa.
 *   - Rode: npm run test-db  (tenta encrypt false/true e master).
 */
module.exports = {
    user: 'SEU_USUARIO_SQL',
    password: 'SUA_SENHA',
    server: 'seu_servidor.mssql.somee.com',
    database: 'sua_base',
    port: 1433,
    connectionTimeout: 30000,
    requestTimeout: 120000,
    options: {
        encrypt: false,
        trustServerCertificate: true,
    },
};

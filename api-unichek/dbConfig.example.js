/**
 * Copie este arquivo para dbConfig.js e preencha com suas credenciais.
 * dbConfig.js não é versionado (veja .gitignore na raiz do repositório).
 */
module.exports = {
    user: 'SEU_USUARIO_SQL',
    password: 'SUA_SENHA',
    server: 'seu_servidor.mssql.somee.com',
    database: 'sua_base',
    options: {
        encrypt: false,
        trustServerCertificate: true,
    },
};

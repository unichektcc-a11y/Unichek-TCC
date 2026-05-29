/**
 * SQL Server (Somee) — arquivo local, não versionado (.gitignore).
 * Ajuste `database` se no painel Somee o nome da base for diferente de unichekdb.
 */
module.exports = {
    user: 'Allan22612_SQLLogin_1',
    password: 'Allan@2612',
    server: 'unichekdb.mssql.somee.com',
    database: 'unichekdb',
    port: 1433,
    connectionTimeout: 30000,
    requestTimeout: 120000,
    options: {
        encrypt: false,
        trustServerCertificate: true,
    },
};

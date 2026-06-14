/**
 * 10 questões únicas para a matéria Banco de Dados (sem repetição de enunciado).
 * Algumas incluem figura SVG em base64 (data URL).
 */

function svgDataUrl(svg) {
    return `data:image/svg+xml;base64,${Buffer.from(svg.trim()).toString('base64')}`;
}

const SVG_ER = svgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="140" viewBox="0 0 320 140">
  <rect x="20" y="30" width="90" height="50" rx="4" fill="#E3F2FD" stroke="#1565C0" stroke-width="2"/>
  <text x="65" y="60" text-anchor="middle" font-family="Arial" font-size="13" fill="#1565C0">Aluno</text>
  <rect x="210" y="30" width="90" height="50" rx="4" fill="#E8F5E9" stroke="#2E7D32" stroke-width="2"/>
  <text x="255" y="60" text-anchor="middle" font-family="Arial" font-size="13" fill="#2E7D32">Turma</text>
  <line x1="110" y1="55" x2="210" y2="55" stroke="#424242" stroke-width="2" marker-end="url(#arr)"/>
  <text x="160" y="48" text-anchor="middle" font-family="Arial" font-size="11" fill="#616161">id_turma FK</text>
  <defs><marker id="arr" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#424242"/></marker></defs>
</svg>`);

const SVG_JOIN = svgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="300" height="120" viewBox="0 0 300 120">
  <circle cx="105" cy="60" r="45" fill="#BBDEFB" stroke="#1976D2" stroke-width="2"/>
  <circle cx="195" cy="60" r="45" fill="#C8E6C9" stroke="#388E3C" stroke-width="2"/>
  <text x="75" y="65" font-family="Arial" font-size="12" fill="#0D47A1">A</text>
  <text x="215" y="65" font-family="Arial" font-size="12" fill="#1B5E20">B</text>
  <text x="150" y="65" text-anchor="middle" font-family="Arial" font-size="11" font-weight="bold" fill="#37474F">A∩B</text>
  <text x="150" y="110" text-anchor="middle" font-family="Arial" font-size="11" fill="#616161">INNER JOIN</text>
</svg>`);

const SVG_TABELA = svgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="280" height="100" viewBox="0 0 280 100">
  <rect x="10" y="10" width="260" height="28" fill="#3949AB"/>
  <text x="20" y="29" font-family="monospace" font-size="12" fill="#fff">id</text>
  <text x="70" y="29" font-family="monospace" font-size="12" fill="#fff">nome</text>
  <text x="170" y="29" font-family="monospace" font-size="12" fill="#fff">nota</text>
  <rect x="10" y="38" width="260" height="24" fill="#fff" stroke="#ccc"/>
  <text x="20" y="54" font-family="monospace" font-size="11">1</text>
  <text x="70" y="54" font-family="monospace" font-size="11">Ana</text>
  <text x="170" y="54" font-family="monospace" font-size="11">8.5</text>
  <rect x="10" y="62" width="260" height="24" fill="#F5F5F5" stroke="#ccc"/>
  <text x="20" y="78" font-family="monospace" font-size="11">2</text>
  <text x="70" y="78" font-family="monospace" font-size="11">Bruno</text>
  <text x="170" y="78" font-family="monospace" font-size="11">7.0</text>
</svg>`);

const SVG_ACID = svgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" width="300" height="90" viewBox="0 0 300 90">
  <rect x="10" y="20" width="60" height="50" rx="6" fill="#FFECB3" stroke="#F57C00"/>
  <text x="40" y="50" text-anchor="middle" font-family="Arial" font-size="11" font-weight="bold">A</text>
  <rect x="80" y="20" width="60" height="50" rx="6" fill="#FFECB3" stroke="#F57C00"/>
  <text x="110" y="50" text-anchor="middle" font-family="Arial" font-size="11" font-weight="bold">C</text>
  <rect x="150" y="20" width="60" height="50" rx="6" fill="#FFECB3" stroke="#F57C00"/>
  <text x="180" y="50" text-anchor="middle" font-family="Arial" font-size="11" font-weight="bold">I</text>
  <rect x="220" y="20" width="60" height="50" rx="6" fill="#FFECB3" stroke="#F57C00"/>
  <text x="250" y="50" text-anchor="middle" font-family="Arial" font-size="11" font-weight="bold">D</text>
  <text x="150" y="82" text-anchor="middle" font-family="Arial" font-size="10" fill="#616161">Propriedades de transação</text>
</svg>`);

/** @returns {Array<object>} */
function questoesBancoDeDados() {
    return [
        {
            enunciado:
                'Em um modelo relacional, qual restrição garante que cada linha de uma tabela possa ser identificada de forma única?',
            opcao_a: 'Chave estrangeira (FOREIGN KEY)',
            opcao_b: 'Chave primária (PRIMARY KEY)',
            opcao_c: 'Índice não clusterizado',
            opcao_d: 'Constraint CHECK',
            opcao_e: 'Trigger AFTER INSERT',
            alternativa_correta: 'B',
        },
        {
            enunciado:
                'Observe o diagrama entidade-relacionamento abaixo. A seta indica que o registro em Aluno referencia um registro existente em Turma. Qual termo descreve esse vínculo?',
            imagem: SVG_ER,
            imagem_altura: 'media',
            opcao_a: 'Herança múltipla entre entidades',
            opcao_b: 'Relacionamento N:N sem tabela associativa',
            opcao_c: 'Integridade referencial via chave estrangeira',
            opcao_d: 'Desnormalização intencional para performance',
            opcao_e: 'Agregação sem cardinalidade definida',
            alternativa_correta: 'C',
        },
        {
            enunciado:
                'Um SGBD relacional está na 3ª Forma Normal (3FN) quando, além de 1FN e 2FN, não há dependência transitiva de atributos não chave em relação à chave primária. Qual situação viola a 3FN?',
            opcao_a: 'Tabela com apenas uma coluna numérica',
            opcao_b: 'Atributo cidade depende do CEP, e CEP não é chave',
            opcao_c: 'Chave primária composta por duas colunas',
            opcao_d: 'Todas as colunas são NOT NULL',
            opcao_e: 'Uso de VIEW em vez de tabela base',
            alternativa_correta: 'B',
        },
        {
            enunciado:
                'A figura representa o resultado de um tipo de JOIN entre as tabelas A e B. Qual comando SQL produz apenas as linhas da interseção (registros que existem em ambas)?',
            imagem: SVG_JOIN,
            imagem_altura: 'media',
            opcao_a: 'SELECT * FROM A CROSS JOIN B',
            opcao_b: 'SELECT * FROM A LEFT JOIN B ON A.id = B.id',
            opcao_c: 'SELECT * FROM A INNER JOIN B ON A.id = B.id',
            opcao_d: 'SELECT * FROM A RIGHT JOIN B ON A.id = B.id WHERE B.id IS NULL',
            opcao_e: 'SELECT * FROM A UNION ALL SELECT * FROM B',
            alternativa_correta: 'C',
        },
        {
            enunciado:
                'Considere a tabela ilustrada. Qual consulta retorna somente os alunos com nota maior ou igual a 8,0?',
            imagem: SVG_TABELA,
            imagem_altura: 'pequena',
            opcao_a: 'SELECT * FROM alunos WHERE nota > 8;',
            opcao_b: 'SELECT * FROM alunos WHERE nota >= 8.0;',
            opcao_c: 'SELECT nome FROM alunos GROUP BY nota HAVING nota = 8.5;',
            opcao_d: 'SELECT COUNT(*) FROM alunos WHERE nota LIKE 8;',
            opcao_e: 'DELETE FROM alunos WHERE nota >= 8.0;',
            alternativa_correta: 'B',
        },
        {
            enunciado:
                'Durante uma transferência bancária, débito e crédito devem ser confirmados juntos ou revertidos juntos. Qual propriedade ACID assegura que a transação completa é gravada ou nada é gravado?',
            imagem: SVG_ACID,
            imagem_altura: 'pequena',
            opcao_a: 'Consistência (Consistency)',
            opcao_b: 'Isolamento (Isolation)',
            opcao_c: 'Durabilidade (Durability)',
            opcao_d: 'Atomicidade (Atomicity)',
            opcao_e: 'Disponibilidade (Availability)',
            alternativa_correta: 'D',
        },
        {
            enunciado:
                'Em SQL Server, qual comando DDL cria uma estrutura persistente para armazenar dados tabulares com colunas tipadas?',
            opcao_a: 'INSERT INTO ... VALUES',
            opcao_b: 'UPDATE ... SET',
            opcao_c: 'CREATE TABLE',
            opcao_d: 'SELECT INTO (apenas consulta)',
            opcao_e: 'GRANT SELECT ON',
            alternativa_correta: 'C',
        },
        {
            enunciado:
                'Um índice clusterizado em uma tabela define a ordem física de armazenamento dos dados. Quantos índices clusterizados uma tabela pode ter no SQL Server?',
            opcao_a: 'Quantos forem necessários para performance',
            opcao_b: 'Exatamente um',
            opcao_c: 'No máximo dois',
            opcao_d: 'Nenhum — só índices não clusterizados existem',
            opcao_e: 'Um por coluna da chave primária',
            alternativa_correta: 'B',
        },
        {
            enunciado:
                'Qual diferença distingue corretamente bancos relacionais (SQL) de muitos bancos NoSQL orientados a documentos?',
            opcao_a: 'NoSQL não permite persistência em disco',
            opcao_b: 'SQL exige esquema rígido tabular; documentos costumam ser semi-estruturados (JSON/BSON)',
            opcao_c: 'SQL não suporta transações',
            opcao_d: 'NoSQL substitui sempre SGBDs relacionais em produção',
            opcao_e: 'SQL armazena apenas arquivos binários',
            alternativa_correta: 'B',
        },
        {
            enunciado:
                'Um DBA executa BACKUP DATABASE seguido de RESTORE em outro servidor para recuperação de desastre. Essa prática está relacionada principalmente a:',
            opcao_a: 'Normalização de tabelas',
            opcao_b: 'Otimização de índices',
            opcao_c: 'Disponibilidade, continuidade e recuperação de dados',
            opcao_d: 'Remoção de dependências transitivas',
            opcao_e: 'Compilação de procedures',
            alternativa_correta: 'C',
        },
    ];
}

module.exports = { questoesBancoDeDados, svgDataUrl };

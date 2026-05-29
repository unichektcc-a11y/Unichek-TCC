/**
 * Insere questões de demonstração em dbo.Questoes_Banco (padrão: 50).
 * Usa o primeiro par (matéria, professor) de Materia_Professores; se vazio, cai para 1ª matéria + 1º usuário.
 *
 * Uso na pasta api-unichek:
 *   npm run seed:banco-questoes
 *   set QUESTOES_SEED=30 && node seed-banco-questoes.js   (Windows PowerShell: $env:QUESTOES_SEED=30; node ...)
 */
const sql = require('mssql');
const dbConfig = require('../../src/config/dbConfig');

const LETRAS = ['A', 'B', 'C', 'D', 'E'];

const ENUNCIADOS = [
  'A avaliação formativa tem como principal finalidade:',
  'Em metodologias ativas, o papel do professor tende a ser mais:',
  'Sobre feedback educacional, assinale a alternativa correta:',
  'Na taxonomia de Bloom revisada, “criar” envolve principalmente:',
  'Plágio acadêmico caracteriza-se por:',
  'Em relação à ética na pesquisa com seres humanos:',
  'Objetivos de aprendizagem bem escritos costumam ser:',
  'A construção do conhecimento, na perspectiva piagetiana, resulta de:',
  'Em avaliação por rubrica, cada nível de desempenho deve:',
  'Sobre inclusão no ensino superior, é correto afirmar que:',
  'A gestão do tempo em estudos de longa duração beneficia-se de:',
  'Em apresentações acadêmicas, a norma ABNT para referências:',
  'Pensamento crítico implica, entre outros aspectos:',
  'Na elaboração de questões de múltipla escolha, os distratores devem:',
  'Sobre trabalhos em grupo com nota única, uma prática recomendada é:',
  'A leitura acadêmica eficiente costuma começar por:',
  'Em relação à ansiedade de desempenho em provas:',
  'A revisão espaçada (spaced repetition) está associada a:',
  'Sobre propriedade intelectual de software em trabalhos de curso:',
  'Na comunicação científica, a reprodutibilidade refere-se a:',
  'Em análise de dados educacionais, “viés de seleção” ocorre quando:',
  'Sobre notação científica e ordens de grandeza:',
  'Em modelagem de dados, a integridade referencial visa:',
  'Sobre algoritmos de ordenação estáveis:',
  'Em complexidade assintótica, O(n log n) em ordenação por comparação:',
  'Sobre pilhas (stack) em estruturas de dados:',
  'Em grafos, uma árvore geradora mínima busca:',
  'Sobre testes unitários em desenvolvimento de software:',
  'Em protocolos da camada de transporte, o TCP difere do UDP por:',
  'Sobre normalização em bancos relacionais até 3FN:',
  'Em segurança da informação, confidencialidade está ligada a:',
  'Sobre versionamento com Git em equipe:',
  'Em orientação a objetos, polimorfismo permite:',
  'Sobre máquinas de estado finitas:',
  'Em análise léxica de compiladores:',
  'Sobre paralelismo versus concorrência:',
  'Em caches de CPU, localidade temporal refere-se a:',
  'Sobre protocolo HTTP e métodos idempotentes:',
  'Em criptografia simétrica versus assimétrica:',
  'Sobre containers (ex.: Docker) versus máquinas virtuais:',
  'Em APIs REST, código HTTP 201 normalmente indica:',
  'Sobre índices em colunas de baixa cardinalidade:',
  'Em testes de integração contínua (CI):',
  'Sobre acessibilidade em interfaces web (WCAG):',
  'Em machine learning supervisionado:',
  'Sobre Big O e análise de pior caso:',
  'Em redes, latência versus throughput:',
  'Sobre transações ACID em SGBDs:',
  'Em engenharia de requisitos, critérios de aceitação devem ser:',
  'Sobre documentação de API (OpenAPI/Swagger):',
];

const RESPOSTAS_CERTAS = [
  'Acompanhar a aprendizagem para ajustar o ensino.',
  'Mediar e facilitar o processo de aprendizagem.',
  'Ser oportuno, específico e acionável.',
  'Produzir ou reorganizar elementos em um padrão novo.',
  'Apresentar ideias de terceiros como se fossem próprias sem crédito.',
  'Respeitar autonomia, beneficência e justiça (princípios bioéticos).',
  'Mensuráveis, observáveis e alinhados à taxonomia escolhida.',
  'Equilíbrio entre assimilação e acomodação.',
  'Descrever critérios observáveis e distintos entre níveis.',
  'Exigir desenho universal de aprendizagem e acomodações razoáveis.',
  'Blocos de foco intercalados com pausas curtas.',
  'Padronizar citações e referências bibliográficas.',
  'Avaliar pressupostos e evidências de forma explícita.',
  'Ser plausíveis para quem não domina o conteúdo.',
  'Combinar avaliação individual e coletiva com rubricas claras.',
  'Estrutura (títulos, resumo) antes do texto completo.',
  'Pode ser reduzida com preparação e técnicas de regulação emocional.',
  'Consolidação da memória de longo prazo com revisões programadas.',
  'Respeitar licenças e atribuir autoria conforme a licença.',
  'Outros conseguirem obter resultados semelhantes com os mesmos dados e métodos.',
  'A amostra não representa a população por critérios de entrada.',
  'Expressar quantidades como algarismos significativos × potência de 10.',
  'Garantir consistência entre tabelas relacionadas por chaves.',
  'Manter a ordem relativa de elementos iguais após ordenar.',
  'É um limite inferior teórico para algoritmos baseados em comparação.',
  'Operações push e pop no mesmo extremo (LIFO).',
  'Conectar todos os vértices com soma mínima de pesos das arestas.',
  'Isolar unidades pequenas de código e validar comportamento esperado.',
  'Oferecer canal confiável, orientado a conexão, com controle de fluxo.',
  'Reduzir redundância e dependências indesejadas entre atributos.',
  'Garantir que apenas autorizados acessem informações.',
  'Permitir ramificações e merges com histórico rastreável.',
  'Tratar objetos de classes diferentes através de uma interface comum.',
  'Definir transições finitas entre estados a partir de entradas.',
  'Transformar fluxo de caracteres em tokens para o parser.',
  'Concorrência lida com várias tarefas; paralelismo executa ao mesmo tempo.',
  'Reutilizar dados recentemente acessados.',
  'GET e HEAD são idempotentes na prática comum de APIs REST.',
  'Simétrica usa mesma chave; assimétrica usa par chave pública/privada.',
  'Containers compartilham kernel do host; VMs emulam hardware completo.',
  'Criação bem-sucedida de um recurso.',
  'Podem ter ganho limitado se quase todos os valores forem iguais.',
  'Detectar regressões cedo ao integrar mudanças frequentemente.',
  'Garantir percepção, operação e compreensão para diversos usuários.',
  'Aprender a partir de exemplos rotulados (entrada → saída esperada).',
  'Descrever o crescimento do tempo no pior cenário possível.',
  'Latência é atraso; throughput é taxa de dados transferidos no tempo.',
  'Atomicidade, consistência, isolamento e durabilidade.',
  'Testáveis e observáveis para validar o “pronto”.',
  'Descrever endpoints, parâmetros e exemplos de requisição/resposta.',
];

const DISTRATORES = [
  ['Somente classificar o aluno no final do bimestre.', 'Substituir o professor por plataformas online.', 'Eliminar critérios de correção.'],
  ['Eliminar totalmente o planejamento didático.', 'Impedir a autonomia dos estudantes.', 'Substituir avaliação por sorteio.'],
  ['Ser genérico e sem prazo definido.', 'Focar apenas em elogios vazios.', 'Evitar indicar próximos passos.'],
  ['Apenas decorar definições.', 'Somente listar fatos sem relação.', 'Copiar textos sem interpretação.'],
  ['Citar fontes com paráfrase adequada.', 'Usar citação direta entre aspas com referência.', 'Colaborar em grupo com divisão explícita de tarefas.'],
  ['Ignorar consentimento quando for conveniente.', 'Ocultar riscos aos participantes.', 'Divulgar dados identificáveis sem anonimização quando exigido.'],
  ['Exclusivamente subjetivos e vagos.', 'Sem relação com a prática de sala.', 'Impossíveis de observar em sala.'],
  ['Apenas memorização mecânica sem interação.', 'Somente imitação de modelos.', 'Processo passivo sem interação com o meio.'],
  ['Ser idênticos entre níveis para simplificar.', 'Usar apenas adjetivos sem critério.', 'Esconder critérios ao estudante.'],
  ['Excluir estudantes com deficiência para manter média.', 'Negar adaptações sem análise.', 'Tratar acessibilidade como opcional legal.'],
  ['Estudar apenas em maratonas sem pausa.', 'Evitar sono para “render mais”.', 'Ignorar revisões por falta de tempo.'],
  ['É opcional em trabalhos acadêmicos.', 'Substitui o conteúdo científico.', 'Aplica-se só a livros, nunca artigos.'],
  ['Aceitar todas as ideias sem questionamento.', 'Confundir opinião com evidência empírica.', 'Ignorar contexto e limitações.'],
  ['Ser óbvios demais ou sem relação com o comando.', 'Repetir o enunciado com outras palavras.', 'Ser tão longos que confundem a leitura.'],
  ['Avaliar só o resultado final do grupo.', 'Ocultar critérios até o fim.', 'Proibir autoria individual em relatórios.'],
  ['Ler palavra por palavra sempre do início ao fim.', 'Ignorar figuras e tabelas.', 'Evitar perguntas ao texto.'],
  ['Ser inevitável e sem estratégias de enfrentamento.', 'Indicar incapacidade permanente.', 'Eliminar preparação pré-prova.'],
  ['Substituir o sono por mais horas de estudo.', 'Funcionar sem esforço cognitivo.', 'Aplicar só na véspera da prova sem planejamento.'],
  ['Permitir uso comercial sem licença por ser “estudo”.', 'Ocultar bibliotecas de terceiros.', 'Confundir código aberto com domínio público.'],
  ['Significa popularidade entre pares.', 'Equivale a ter mais citações.', 'Indica apenas velocidade de publicação.'],
  ['A amostra é grande demais.', 'Os dados são sempre longitudinais.', 'Há aleatorização perfeita sem perdas.'],
  ['Eliminar zeros à esquerda sempre.', 'Confundir com notação de intervalo.', 'Ignorar unidades de medida.'],
  ['Aumentar redundância deliberadamente.', 'Impedir junções entre tabelas.', 'Remover chaves primárias.'],
  ['Sempre usar mais memória que algoritmos instáveis.', 'Proibir elementos duplicados na entrada.', 'Ordenar em tempo constante garantido.'],
  ['É impossível para qualquer entrada.', 'Só existe para inteiros positivos.', 'Não se aplica a mergesort.'],
  ['FIFO no mesmo extremo.', 'Acesso aleatório O(1) em qualquer posição.', 'Somente filas duplas.'],
  ['Maximizar o número de arestas.', 'Remover ciclos obrigatoriamente.', 'Colorir vértices com cores mínimas.'],
  ['Substituir testes manuais em 100% dos casos.', 'Garantir ausência de bugs em produção.', 'Validar apenas a interface gráfica.'],
  ['Ser sempre mais rápido em qualquer cenário.', 'Não oferecer controle de congestionamento.', 'Ser sem conexão por definição.'],
  ['Permitir redundância deliberada na 3FN.', 'Eliminar chaves estrangeiras.', 'Mesclar todas as tabelas em uma só.'],
  ['Garantir que dados não sejam alterados.', 'Impedir backups por segurança.', 'Eliminar auditoria de acessos.'],
  ['Evitar branches para simplificar histórico.', 'Substituir revisão de código.', 'Impedir merges automáticos sempre.'],
  ['Remover herança de linguagens OO.', 'Impedir sobrescrita de métodos.', 'Eliminar interfaces.'],
  ['Permitir infinitos estados sem transições.', 'Remover estado inicial.', 'Ignorar alfabeto de entrada.'],
  ['Executar otimizações semânticas primeiro.', 'Gerar código de máquina direto.', 'Eliminar análise sintática.'],
  ['São sinônimos em qualquer arquitetura.', 'Paralelismo exige sempre um único núcleo.', 'Concorrência dispensa escalonamento.'],
  ['Dados nunca acessados novamente.', 'Apenas instruções sequenciais.', 'Somente caches L3.'],
  ['POST é sempre idempotente.', 'PUT nunca altera estado.', 'DELETE não pode retornar 204.'],
  ['Assimétrica é sempre mais rápida para grandes volumes.', 'Simétrica dispensa distribuição de chave.', 'Hash é criptografia.'],
  ['Containers emulam outro SO completo sempre.', 'VMs compartilham sempre o mesmo kernel.', 'Imagens não podem ser versionadas.'],
  ['Sempre erro de cliente.', 'Recurso não encontrado.', 'Semântica de redirecionamento permanente.'],
  ['Sempre melhoram qualquer consulta.', 'Substituem chaves primárias.', 'Eliminam necessidade de WHERE.'],
  ['Impedir commits frequentes.', 'Substituir testes manuais por builds.', 'Remover ambientes de homologação.'],
  ['Ser opcional para sites institucionais.', 'Limitar-se a contraste de cores.', 'Aplicar só a PDFs.'],
  ['Não requer rótulos.', 'Funciona sem dados de treino.', 'Elimina necessidade de validação.'],
  ['Melhor caso é sempre igual ao pior caso.', 'Notação Big O mede consumo de energia.', 'O(1) significa infinito.'],
  ['São a mesma métrica.', 'Throughput alto implica latência baixa sempre.', 'UDP sempre ordena pacotes.'],
  ['ACID é opcional em produção.', 'Isolamento elimina backups.', 'Durabilidade dispensa disco.'],
  ['Vagos e subjetivos sem critério.', 'Copiar épicos sem relação com código.', 'Esconder dependências externas.'],
  ['Substituir testes automatizados.', 'Eliminar versionamento de API.', 'Impedir documentação de erros.'],
];

function buildOpcoes(i) {
  const correta = LETRAS[i % 5];
  const textoCerto = RESPOSTAS_CERTAS[i % RESPOSTAS_CERTAS.length];
  const distPack = DISTRATORES[i % DISTRATORES.length];
  const op = { A: '', B: '', C: '', D: '', E: '' };
  let d = 0;
  for (const L of LETRAS) {
    if (L === correta) {
      op[L] = textoCerto;
    } else {
      op[L] = distPack[d % distPack.length];
      d += 1;
    }
  }
  for (const L of LETRAS) {
    if (!op[L] || op[L].length < 5) op[L] = `Texto da alternativa ${L} — questão ${i + 1}.`;
    if (op[L].length > 500) op[L] = op[L].slice(0, 497) + '...';
  }
  return { opcoes: op, alternativa_correta: correta };
}

async function resolveAlvo(pool) {
    const rBd = await pool.request().query(`
        SELECT TOP 1 mp.id_materia AS mid, mp.id_professor AS pid
        FROM Materia_Professores mp
        INNER JOIN Materias m ON m.id = mp.id_materia
        INNER JOIN Usuarios u ON u.id = mp.id_professor
        WHERE (
            LOWER(LTRIM(RTRIM(ISNULL(m.nome_materia, '')))) LIKE '%banco de dados%'
            OR (
                LOWER(LTRIM(RTRIM(ISNULL(m.nome_materia, '')))) LIKE '%banco%'
                AND LOWER(LTRIM(RTRIM(ISNULL(m.nome_materia, '')))) LIKE '%dados%'
            )
        )
        ORDER BY CASE WHEN LOWER(LTRIM(RTRIM(m.nome_materia))) LIKE '%banco de dados%' THEN 0 ELSE 1 END, m.id
    `);
    if (rBd.recordset.length) {
        return { id_materia: rBd.recordset[0].mid, id_professor: rBd.recordset[0].pid };
    }
    const r1 = await pool.request().query(`
        SELECT TOP 1 mp.id_materia AS mid, mp.id_professor AS pid
        FROM Materia_Professores mp
        INNER JOIN Materias m ON m.id = mp.id_materia
        INNER JOIN Usuarios u ON u.id = mp.id_professor
        ORDER BY mp.id_materia ASC, mp.id_professor ASC
    `);
    if (r1.recordset.length) {
        return { id_materia: r1.recordset[0].mid, id_professor: r1.recordset[0].pid };
    }
    const r2 = await pool.request().query(`
        SELECT TOP 1 id AS mid FROM Materias ORDER BY id ASC
    `);
    const r3 = await pool.request().query(`
        SELECT TOP 1 id AS pid FROM Usuarios
        WHERE LOWER(ISNULL(tipo, '')) LIKE '%prof%'
        ORDER BY id ASC
    `);
    if (!r2.recordset.length || !r3.recordset.length) {
        throw new Error('Não há Materias ou professor (Usuarios) suficientes para FK. Cadastre matérias e vínculos.');
    }
    return { id_materia: r2.recordset[0].mid, id_professor: r3.recordset[0].pid };
}

async function main() {
    const n = Math.min(500, Math.max(1, parseInt(process.env.QUESTOES_SEED || '50', 10) || 50));
    console.log(`[UniChek] Inserindo ${n} questões em Questoes_Banco…`);
    const pool = await sql.connect(dbConfig);
    try {
        const { id_materia, id_professor } = await resolveAlvo(pool);
        console.log(`[UniChek] Usando id_materia=${id_materia}, id_professor_criador=${id_professor}`);

        const tx = new sql.Transaction(pool);
        await tx.begin();
        try {
            for (let i = 0; i < n; i++) {
                const base = ENUNCIADOS[i % ENUNCIADOS.length];
                const enunciado = `${base} (#${i + 1} — seed UniChek)`.slice(0, 1000);
                const { opcoes, alternativa_correta } = buildOpcoes(i);
                await new sql.Request(tx)
                    .input('mat', sql.Int, id_materia)
                    .input('prof', sql.Int, id_professor)
                    .input('enu', sql.NVarChar(1000), enunciado)
                    .input('oa', sql.NVarChar(500), opcoes.A)
                    .input('ob', sql.NVarChar(500), opcoes.B)
                    .input('oc', sql.NVarChar(500), opcoes.C)
                    .input('od', sql.NVarChar(500), opcoes.D)
                    .input('oe', sql.NVarChar(500), opcoes.E)
                    .input('alt', sql.Char(1), alternativa_correta)
                    .query(`
                        INSERT INTO Questoes_Banco (
                            id_materia, id_professor_criador, enunciado,
                            opcao_a, opcao_b, opcao_c, opcao_d, opcao_e, alternativa_correta
                        ) VALUES (@mat, @prof, @enu, @oa, @ob, @oc, @od, @oe, @alt)
                    `);
            }
            await tx.commit();
        } catch (e) {
            await tx.rollback();
            throw e;
        }

        const cnt = await pool.request().input('m', sql.Int, id_materia).query(`
            SELECT COUNT(*) AS c FROM Questoes_Banco WHERE id_materia = @m
        `);
        console.log(`[UniChek] Pronto. Total de questões nesta matéria (id=${id_materia}): ${cnt.recordset[0].c}`);
    } finally {
        await pool.close().catch(() => {});
    }
}

main().catch((e) => {
    console.error('[UniChek] Falha:', e.message);
    if (/invalid object name.*questoes_banco/i.test(e.message)) {
        console.error('Execute: npm run migrate-banco-questoes');
    }
    process.exit(1);
});

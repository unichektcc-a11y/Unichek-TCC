/**
 * Gera conteúdo de questões objetivas no estilo ENEM (Linguagens, Matemática,
 * Ciências da Natureza, Humanas, Inglês) para popular Questoes_Banco.
 * Cada chamada retorna { enunciado, opcao_a..e, alternativa_correta }.
 */

function idxCorreta(idMateria, n) {
    return (idMateria * 7 + n * 11) % 5;
}

function montarOpcoes(textoCorreto, distratores, kCorreta) {
    const slots = new Array(5);
    const d = [...distratores];
    slots[kCorreta] = textoCorreto;
    for (let i = 0, j = 0; i < 5; i++) {
        if (i === kCorreta) continue;
        slots[i] = d[j] ?? 'Distração inadequada ao enunciado.';
        j += 1;
    }
    const letters = ['A', 'B', 'C', 'D', 'E'];
    return {
        opcao_a: slots[0],
        opcao_b: slots[1],
        opcao_c: slots[2],
        opcao_d: slots[3],
        opcao_e: slots[4],
        alternativa_correta: letters[kCorreta],
    };
}

function prefixoEnem(nomeMateria, n, bloco) {
    return `(ENEM — ${nomeMateria}) Questão ${n} — ${bloco}. `;
}

function gerarPortugues(idM, n, nomeMateria) {
    const k = idxCorreta(idM, n);
    const t = n % 10;
    const v = Math.floor((n - 1) / 10) + 1;
    let enunciado;
    let correta;
    let dist = [];

    if (t === 0) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Coesão e articulação') +
            'Em um texto argumentativo, a expressão “em contrapartida” costuma introduzir um trecho que se opõe ou contrabalança a ideia anterior. Qual função predominante ela desempenha?';
        correta = 'Marca contraste ou concessão em relação ao argumento precedente.';
        dist = [
            'Encerra o texto com síntese obrigatória.',
            'Substitui o tema central por um exemplo literário.',
            'Indica apenas ordem espacial dos fatos.',
            'Transforma o gênero textual em narrativo puro.',
        ];
    } else if (t === 1) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Inferência') +
            'Leia: “A fila avançava devagar; ninguém reclamava.” Pode-se inferir com maior segurança que:';
        correta = 'Havia certa resignação ou paciência coletiva na situação.';
        dist = [
            'Todos estavam satisfeitos com a demora.',
            'A fila era ilegal e clandestina.',
            'O narrador desaprova moralmente as pessoas.',
            'O texto é predominantemente humorístico.',
        ];
    } else if (t === 2) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Modalidade e polidez') +
            'Qual alternativa apresenta uso mais adequado de modalização em contexto formal (carta ao editor)?';
        correta = 'Gostaríamos de sugerir, com respeito, a revisão do horário do transporte coletivo.';
        dist = [
            'Vocês são uns incompetentes no trânsito.',
            'Todo mundo sabe que isso é um absurdo total.',
            'Imperativo: mudem isso agora mesmo.',
            'A gente não aguenta mais essa palhaçada.',
        ];
    } else if (t === 3) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Figura de linguagem') +
            '“O silêncio gritava na sala.” A expressão exemplifica principalmente:';
        correta = 'Hipérbole / paradoxo sensível, intensificando o efeito expressivo.';
        dist = ['Metonímia de lugar.', 'Eufemismo.', 'Anacoluto.', 'Pleonasmo vazio.'];
    } else if (t === 4) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Gênero') +
            'Um editorial de jornal costuma priorizar qual combinação de elementos?';
        correta = 'Tese clara, argumentação fundamentada e posicionamento editorial explícito.';
        dist = [
            'Relato ficcional em primeira pessoa.',
            'Lista de receitas culinárias.',
            'Diálogos coloquiais sem conclusão.',
            'Descrição puramente subjetiva sem posicionamento.',
        ];
    } else if (t === 5) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Variação linguística') +
            'Reconhecer diferentes normas e registros é competência do ENEM. Assinale a afirmação mais alinhada a uma visão não preconceituosa:';
        correta =
            'Variações regionais e sociais são naturais; a escolarização trabalha a norma-padrão sem desprezar o sistema do falante.';
        dist = [
            'A fala popular é sempre incorreta e deve ser banida.',
            'Só existe um português válido, o europeu.',
            'Gírias são proibidas em qualquer contexto comunicativo.',
            'A gramática prescritiva invalida a linguagem da ciência.',
        ];
    } else if (t === 6) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Intertextualidade') +
            `Variante ${v}: ao citar um autor clássico para fortalecer um argumento contemporâneo, o texto recorre a:`;
        correta = 'Intertextualidade, pautada em autoridade ou eco simbólico.';
        dist = [
            'Ortografia etimológica exclusiva.',
            'Denotação estrita sem conotação.',
            'Paronímia involuntária.',
            'Digressão sem função argumentativa.',
        ];
    } else if (t === 7) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Ambivalência') +
            'Em “talvez fosse melhor calar”, a forma verbal “fosse” sugere:';
        correta = 'Hipótese ou condição não realizada, com tom reflexivo.';
        dist = [
            'Certeza absoluta do locutor.',
            'Ordem imperativa ao interlocutor.',
            'Futuro do presente do indicativo.',
            'Passado histórico documental.',
        ];
    } else if (t === 8) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Estratégias de leitura') +
            'Antecipar hipóteses a partir do título e subtítulo é uma estratégia de:';
        correta = 'Pré-leitura / predição guiada, útil em provas de vestibular.';
        dist = [
            'Pós-leitura analítica apenas.',
            'Síntese gramatical de concordância.',
            'Memorização fonética.',
            'Tradução literal interlinear.',
        ];
    } else {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Cidadania e linguagem') +
            'Campanhas públicas usam linguagem simples para ampliar alcance. Isso dialoga com qual princípio?';
        correta = 'Adequação ao público-alvo e à situação comunicativa.';
        dist = [
            'Obscuridade proposital como valor estético.',
            'Uso obrigatório de termos técnicos latinizados.',
            'Eliminação de verbos de ação.',
            'Proibição de exemplos concretos.',
        ];
    }

    return { enunciado, ...montarOpcoes(correta, dist, k) };
}

function gerarMatematica(idM, n, nomeMateria) {
    const k = idxCorreta(idM, n);
    const t = n % 10;
    let enunciado;
    let correta;
    let dist = [];

    if (t === 0) {
        const a = n;
        const b = 3 * n + 2;
        const x = n + 1;
        enunciado =
            prefixoEnem(nomeMateria, n, 'Álgebra') +
            `Resolva em ℝ: 2x + ${a} = ${b}. Qual o valor de x?`;
        correta = String(x);
        dist = [String(x + 2), String(x - 1), String(-x), String(x + 3)];
    } else if (t === 1) {
        const p = 0.2 + (n % 5) * 0.05;
        const q = 1 - p;
        enunciado =
            prefixoEnem(nomeMateria, n, 'Probabilidade') +
            `Em um experimento, a probabilidade de sucesso é ${p.toFixed(2).replace('.', ',')} em cada tentativa independente. Qual a probabilidade de falha em uma tentativa?`;
        const qc = q.toFixed(2).replace('.', ',');
        correta = qc;
        dist = ['0,50', '1,00', p.toFixed(2).replace('.', ','), '0,00'];
    } else if (t === 2) {
        const lado = 3 + (n % 4);
        const area = lado * lado;
        enunciado =
            prefixoEnem(nomeMateria, n, 'Geometria plana') +
            `Um quadrado tem lado medindo ${lado} cm. Qual é a área, em cm²?`;
        correta = String(area);
        dist = [String(area + 1), String(4 * lado), String(lado * 2), String(area * 2)];
    } else if (t === 3) {
        const a1 = 5 + (n % 3);
        const r = 2;
        const a5 = a1 + 4 * r;
        enunciado =
            prefixoEnem(nomeMateria, n, 'PA') +
            `Uma PA tem primeiro termo ${a1} e razão ${r}. Qual o 5º termo?`;
        correta = String(a5);
        dist = [String(a5 + 2), String(a1 + r), String(a1 * r), String(a5 - 4)];
    } else if (t === 4) {
        const principal = 1000 + 50 * n;
        const j = 0.01 * (2 + (n % 3));
        const montante = Math.round(principal * (1 + j));
        enunciado =
            prefixoEnem(nomeMateria, n, 'Porcentagem') +
            `Um capital de R$ ${principal},00 sofre acréscimo de ${(j * 100).toFixed(0)}%. Qual o valor aproximado após o acréscimo (em reais)?`;
        correta = String(montante);
        dist = [String(montante + 100), String(principal), String(montante - 200), String(Math.round(principal / j))];
    } else if (t === 5) {
        const v1 = 12 + n;
        const v2 = 18 + n;
        const razao = (v1 / v2).toFixed(2).replace('.', ',');
        enunciado =
            prefixoEnem(nomeMateria, n, 'Razão e proporção') +
            `Qual a razão entre ${v1} e ${v2} (valor decimal com duas casas)?`;
        correta = razao;
        dist = [(v2 / v1).toFixed(2).replace('.', ','), '1,00', '0,10', '10,00'];
    } else if (t === 6) {
        const base = 2 + (n % 3);
        const exp = 3;
        const val = base ** exp;
        enunciado =
            prefixoEnem(nomeMateria, n, 'Potência') +
            `Calcule ${base}^${exp}.`;
        correta = String(val);
        dist = [String(val + 1), String(base * exp), String(base + exp), String(base ** 2)];
    } else if (t === 7) {
        const f = 3 * n + 7;
        enunciado =
            prefixoEnem(nomeMateria, n, 'Função afim') +
            `Se f(x) = 3x + 7, qual o valor de f(${n})?`;
        correta = String(f);
        dist = [String(f + 3), String(3 * n), String(n + 7), String(7 * n + 3)];
    } else if (t === 8) {
        const cat1 = 6 + (n % 5);
        const cat2 = 8 + (n % 4);
        const hip = Math.round(Math.sqrt(cat1 * cat1 + cat2 * cat2));
        enunciado =
            prefixoEnem(nomeMateria, n, 'Pitágoras') +
            `Triângulo retângulo com catetos ${cat1} e ${cat2}. Qual a medida inteira mais próxima da hipotenusa?`;
        correta = String(hip);
        dist = [String(hip + 3), String(cat1 + cat2), String(Math.abs(cat1 - cat2)), String(cat1 * cat2)];
    } else {
        const total = 40 + n;
        const parte = 5 + (n % 7);
        const pct = ((parte / total) * 100).toFixed(1).replace('.', ',');
        enunciado =
            prefixoEnem(nomeMateria, n, 'Porcentagem II') +
            `Em uma turma de ${total} alunos, ${parte} fizeram atividade extra. Qual o percentual aproximado?`;
        correta = `${pct}%`;
        dist = ['10%', '50%', '90%', '100%'];
    }

    return { enunciado, ...montarOpcoes(correta, dist, k) };
}

function gerarHistoria(idM, n, nomeMateria) {
    const k = idxCorreta(idM, n);
    const t = n % 10;
    let enunciado;
    let correta;
    let dist = [];

    const blocos = [
        {
            e: 'O Ato Adicional (1823) e a centralização monárquica no Brasil império reforçaram sobretudo:',
            c: 'O poder moderador e a tutela do Estado sobre províncias.',
            d: [
                'A abolição imediata da escravidão.',
                'O voto universal feminino.',
                'A República federativa de 1891.',
                'A industrialização plena do Nordeste colonial.',
            ],
        },
        {
            e: 'A Lei Áurea (1888) extinguiu a escravidão no Brasil. Um efeito político imediato foi:',
            c: 'Intensificação de tensões sobre direitos civis e reformas eleitorais.',
            d: [
                'Fim automático da monarquia no mesmo dia.',
                'Anistia integral dos líderes quilombolas com terras devolvidas.',
                'Sufrágio universal no Império.',
                'Extinção do latifúndio por decreto imperial.',
            ],
        },
        {
            e: 'A Era Vargas (1930–1945) ficou marcada por:',
            c: 'Estado intervencionista, trabalhismo e controle político variável ao longo do período.',
            d: [
                'Neoliberalismo e privatização massiva.',
                'Guerra do Paraguai como eixo central.',
                'Independência de Portugal.',
                'Constituição de 1988.',
            ],
        },
        {
            e: 'A Ditadura civil-militar (1964–1985) no Brasil caracterizou-se por:',
            c: 'Restrições sistemáticas a direitos políticos com censura e repressão.',
            d: [
                'Ampliação imediata do voto aos 16 anos.',
                'Dissolução do Congresso permanente desde 1964 sem alternância.',
                'Neutralidade total frente à Guerra Fria.',
                'Autonomia plena dos sindicatos sem regulamentação.',
            ],
        },
        {
            e: 'A redemocratização brasileira na década de 1980 culminou com:',
            c: 'A Constituinte e a promulgação da Constituição Cidadã de 1988.',
            d: ['O AI-5 de 1968.', 'A Revolução de 1930.', 'O Tratado de Tordesilhas.', 'A independência espanhola.'],
        },
        {
            e: 'No contexto da Guerra Fria, o alinhamento do Brasil à “terceira via” em certos momentos expressou:',
            c: 'Busca de autonomia em relação aos blocos capitalista e socialista.',
            d: [
                'Adesão formal à URSS.',
                'Saída do sistema da ONU.',
                'Anexação do Cone Sul.',
                'Descolonização da África pela diplomacia brasileira direta.',
            ],
        },
        {
            e: 'A industrialização tardia no Brasil (séc. XX) esteve ligada a:',
            c: 'Substituição de importações, Estado promotor e mercado interno.',
            d: [
                'Revolução agrária inglesa do século XVIII.',
                'Feudalismo pleno no Sudeste.',
                'Eliminação do café na economia.',
                'Plano Marshall direto ao Brasil.',
            ],
        },
        {
            e: 'Quilombos coloniais representavam, entre outros aspectos:',
            c: 'Resistência à escravidão e reorganização sociopolítica afro-brasileira.',
            d: [
                'Fortalezas militares portuguesas contra a Holanda apenas.',
                'Missões jesuíticas de ensino técnico urbano.',
                'Feiras de troca de escravizados legalizadas.',
                'Projetos de republicanismo urbano carioca do século XVI.',
            ],
        },
        {
            e: 'A República Velha (1889–1930) associa-se frequentemente a:',
            c: 'Política do café-com-leite e coronelismo eleitoral.',
            d: [
                'Plano Real e controle da inflação.',
                'Estado Novo corporativista.',
                'Diretas já e Constituinte.',
                'Descobrimento do Brasil.',
            ],
        },
        {
            e: 'Direitos humanos na perspectiva histórica contemporânea envolvem:',
            c: 'Universalidade progressiva e instrumentos de proteção internacional.',
            d: [
                'Exclusividade de cada nação sem reciprocidade.',
                'Revogação dos tratados multilaterais.',
                'Substituição do Estado por ONGs privadas.',
                'Eliminação do princípio da dignidade.',
            ],
        },
    ];

    const b = blocos[t];
    enunciado = prefixoEnem(nomeMateria, n, 'Humanas') + b.e + ` (item simulado ${n}).`;
    correta = b.c;
    dist = b.d;

    return { enunciado, ...montarOpcoes(correta, dist, k) };
}

function gerarCiencias(idM, n, nomeMateria) {
    const k = idxCorreta(idM, n);
    const t = n % 10;
    let enunciado;
    let correta;
    let dist = [];

    if (t === 0) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Biologia') +
            'Na fotossíntese, as plantas utilizam principalmente luz, água e CO₂ para produzir glicose e liberar:';
        correta = 'Oxigênio (O₂).';
        dist = ['Metano (CH₄).', 'Monóxido de carbono (CO).', 'Ozônio (O₃) tóxico.', 'Hidrogênio molecular puro.'];
    } else if (t === 1) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Física') +
            'A Primeira Lei de Newton (inércia) afirma que um corpo permanece em repouso ou MRU retilíneo se:';
        correta = 'A resultante das forças que agem sobre ele for nula.';
        dist = [
            'A velocidade for máxima.',
            'Existir sempre atrito estático.',
            'A aceleração da gravidade for zero em todo o universo.',
            'O corpo for pesado.',
        ];
    } else if (t === 2) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Química') +
            'Solução com pH menor que 7 a 25 °C caracteriza-se como:';
        correta = 'Ácida.';
        dist = ['Básica.', 'Neutra.', 'Amfótera obrigatoriamente.', 'Isotônica sempre.'];
    } else if (t === 3) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Genética') +
            'Em relação a um gene bialélico, um indivíduo heterozigoto possui:';
        correta = 'Dois alelos distintos para o mesmo gene.';
        dist = [
            'Dois genes idênticos em cromossomos diferentes.',
            'Ausência de alelos dominantes.',
            'Somente alelos recessivos em homozigose.',
            'Cromossomos sexuais duplicados em excesso.',
        ];
    } else if (t === 4) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Energia') +
            'Em circuitos, a potência dissipada em um resistor (modelo ideal) cresce com o aumento da corrente, segundo relação típica (P, i, R):';
        correta = 'P = R · i² (para R constante).';
        dist = ['P = R / i.', 'P = i / R².', 'P constante sempre.', 'P = R + i.'];
    } else if (t === 5) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Ecologia') +
            'Cadeias alimentares representam fluxo de energia; em geral, a disponibilidade de energia:';
        correta = 'Diminui dos níveis tróficos inferiores para os superiores.';
        dist = [
            'É igual em todos os níveis.',
            'Cresce indefinidamente no topo.',
            'É nula nos produtores.',
            'Inverte-se a cada nível.',
        ];
    } else if (t === 6) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Química orgânica') +
            'Hidrocarbonetos saturados de cadeia aberta (alcanos) apresentam ligações carbono-carbono do tipo:';
        correta = 'Simples (sigma) entre carbonos da cadeia principal.';
        dist = ['Triplas conjugadas obrigatoriamente.', 'Iônicas.', 'Metálicas.', 'Somente duplas.'];
    } else if (t === 7) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Física II') +
            'Espelho plano forma imagem virtual com característica de lateralidade:';
        correta = 'Enantiomorfa (direita e esquerda trocadas).';
        dist = ['Sempre maior que o objeto.', 'Sempre invertida verticalmente.', 'Real e projetável em anteparo.', 'Sem relação com o objeto.'];
    } else if (t === 8) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Saúde') +
            'Vacinas de recombinação atuam frequentemente estimulando:';
        correta = 'Resposta imune específica com memória imunológica.';
        dist = [
            'Somente resposta inflamatória aguda sem memória.',
            'Eliminação passiva de vírus sem anticorpos.',
            'Substituição hormonal direta.',
            'Síntese de hemáculas apenas.',
        ];
    } else {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Evolução') +
            'Variação genética e seleção natural são pilares da teoria evolutiva moderna porque:';
        correta = 'Explicam adaptação das populações ao ambiente ao longo do tempo.';
        dist = [
            'Garantem teleologia — a natureza “pretende” um desígnio.',
            'Eliminam o acaso na reprodução.',
            'Impedem deriva genética.',
            'Anulam a genética de populações.',
        ];
    }

    return { enunciado, ...montarOpcoes(correta, dist, k) };
}

function gerarIngles(idM, n, nomeMateria) {
    const k = idxCorreta(idM, n);
    const t = n % 10;
    let enunciado;
    let correta;
    let dist = [];

    if (t === 0) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Reading') +
            'Choose the best completion: “If I _____ you, I would double-check the sources.”';
        correta = 'were';
        dist = ['am', 'was', 'be', 'is'];
    } else if (t === 1) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Vocabulary') +
            'Which word is closest in meaning to “relentless”?';
        correta = 'persistent';
        dist = ['lazy', 'careless', 'random', 'shy'];
    } else if (t === 2) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Connectors') +
            'The research was thorough; _____, the conclusions remained cautious.';
        correta = 'nevertheless';
        dist = ['because', 'unless', 'although', 'while'];
    } else if (t === 3) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Modals') +
            'You _____ smoke here; it’s prohibited.';
        correta = 'must not';
        dist = ['should', 'might', 'ought', 'could'];
    } else if (t === 4) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Comparatives') +
            'This solution is _____ than the previous one.';
        correta = 'more efficient';
        dist = ['most efficient', 'efficienter', 'as efficient', 'too efficient'];
    } else if (t === 5) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Phrasal verbs') +
            'They decided to _____ the event due to bad weather.';
        correta = 'call off';
        dist = ['call on', 'call at', 'call for', 'call out'];
    } else if (t === 6) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Reference') +
            'The pronoun “them” in “I told them the news” refers to:';
        correta = 'people previously mentioned (plural object)';
        dist = ['the news only', 'the speaker', 'a singular person unnamed', 'time'];
    } else if (t === 7) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Inference') +
            'From: “Sales have plateaued,” one may infer that sales have:';
        correta = 'stopped increasing significantly';
        dist = ['doubled', 'collapsed to zero', 'never existed', 'been illegal'];
    } else if (t === 8) {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Word formation') +
            'The noun form of “decide” is:';
        correta = 'decision';
        dist = ['decidement', 'decidingness', 'decisivement', 'decidation'];
    } else {
        enunciado =
            prefixoEnem(nomeMateria, n, 'Cloze') +
            'She has worked here _____ 2018.';
        correta = 'since';
        dist = ['for', 'from', 'during', 'until'];
    }

    return { enunciado, ...montarOpcoes(correta, dist, k) };
}

function disciplinaChave(nomeMateria) {
    const m = nomeMateria.match(/-\s*(.+)\s*$/);
    const fim = (m ? m[1] : nomeMateria)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();
    if (fim.includes('portug')) return 'portugues';
    if (fim.includes('matemat')) return 'matematica';
    if (fim.includes('histor')) return 'historia';
    if (fim.includes('cienc')) return 'ciencias';
    if (fim.includes('ingl')) return 'ingles';
    return 'geral';
}

function gerarGeral(idM, n, nomeMateria) {
    const k = idxCorreta(idM, n);
    const enunciado =
        prefixoEnem(nomeMateria, n, 'Interdisciplinar') +
        'No ENEM, competências como “compreender e utilizar linguagens” e “mathematizar” pedem leitura cuidadosa do comando. Assinale a alternativa que melhor resume uma postura adequada à prova:';
    const correta = 'Ler o enunciado integralmente antes de marcar, eliminando distrações incoerentes com o comando.';
    const dist = [
        'Responder pela primeira impressão sem reler.',
        'Copiar trechos do texto da questão como resposta final.',
        'Marcar sempre a alternativa “C” por estatística.',
        'Ignorar unidades e dados numéricos fornecidos.',
    ];
    return { enunciado, ...montarOpcoes(correta, dist, k) };
}

function gerarQuestaoEnem(idMateria, n, nomeMateria) {
    const chave = disciplinaChave(nomeMateria);
    if (chave === 'portugues') return gerarPortugues(idMateria, n, nomeMateria);
    if (chave === 'matematica') return gerarMatematica(idMateria, n, nomeMateria);
    if (chave === 'historia') return gerarHistoria(idMateria, n, nomeMateria);
    if (chave === 'ciencias') return gerarCiencias(idMateria, n, nomeMateria);
    if (chave === 'ingles') return gerarIngles(idMateria, n, nomeMateria);
    return gerarGeral(idMateria, n, nomeMateria);
}

module.exports = { gerarQuestaoEnem, disciplinaChave };

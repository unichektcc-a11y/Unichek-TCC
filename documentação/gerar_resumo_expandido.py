"""
Gera o Resumo Expandido do UniCheck (PDS) com a estrutura exigida pelo evento.
"""
from __future__ import annotations

from pathlib import Path

try:
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Inches, Pt
except ImportError:
    import subprocess
    import sys

    subprocess.check_call([sys.executable, "-m", "pip", "install", "python-docx", "-q"])
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Inches, Pt

ROOT = Path(__file__).resolve().parent
FIGURAS = ROOT / "figuras_resumo_expandido"
DESTINO = ROOT / "_Resumo Expandido - Unicheck V2 corrigido.docx"
DESTINO_ALT = ROOT / "_Resumo Expandido - Unicheck V2 corrigido (atualizado).docx"


def _titulo(doc: Document, texto: str) -> None:
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run(texto)
    run.bold = True
    run.font.size = Pt(12)


def _secao(doc: Document, titulo: str) -> None:
    p = doc.add_paragraph()
    run = p.add_run(titulo.upper())
    run.bold = True
    run.font.size = Pt(11)


def _paragrafo(doc: Document, texto: str) -> None:
    p = doc.add_paragraph(texto)
    p.paragraph_format.space_after = Pt(6)
    for run in p.runs:
        run.font.size = Pt(11)


def _item(doc: Document, texto: str) -> None:
    p = doc.add_paragraph(texto, style="List Bullet")
    for run in p.runs:
        run.font.size = Pt(11)


def _figura(doc: Document, caminho: Path, largura: float = 6.2) -> None:
    if not caminho.exists():
        _paragrafo(doc, f"[Figura não encontrada: {caminho.name}]")
        return
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run()
    run.add_picture(str(caminho), width=Inches(largura))
    doc.add_paragraph()


def main() -> None:
    doc = Document()

    _titulo(doc, "UNICHECK: SISTEMA PARA ELABORAÇÃO E CORREÇÃO DE PROVAS OBJETIVAS")
    _paragrafo(
        doc,
        "Allan Schuster Bill; Renan Ceriotti Gesellmann; Gustavo Oliveira; "
        "Giulia de Barros; Nicolas Morais Correa",
    )
    _paragrafo(doc, "UniCesumar (UNIPA), Curitiba, Paraná.")
    doc.add_paragraph()
    _paragrafo(doc, "Palavras-chave: Automatização. OMR. Aplicativo móvel. Avaliação educacional. LGPD.")
    _paragrafo(doc, "Área temática: Tecnologia Educacional.")

    _secao(doc, "Tema do PDS")
    _paragrafo(
        doc,
        "Desenvolvimento de aplicativo móvel integrado a API REST para elaboração, "
        "aplicação e correção automatizada de provas objetivas por leitura OMR "
        "(Optical Mark Recognition — reconhecimento óptico de marcas em bolhas A–E), "
        "com gestão acadêmica institucional e proteção de dados pessoais.",
    )

    _secao(doc, "Problema ou Justificativa do Projeto")
    _paragrafo(
        doc,
        "A avaliação da aprendizagem é elemento central no ensino superior, porém a "
        "elaboração e a correção manual de provas objetivas consomem tempo dos docentes "
        "e estão sujeitas a falhas humanas, especialmente em turmas numerosas (Moraes; "
        "Alves, 2024). A correção manual prolonga a entrega de feedback aos estudantes "
        "e reduz o tempo disponível para atividades pedagógicas de maior impacto "
        "(Almeida et al., 2023).",
    )
    _paragrafo(
        doc,
        "Soluções baseadas em visão computacional e leitura OMR demonstram potencial "
        "para agilizar e padronizar a correção de avaliações objetivas (Menoncin, 2018; "
        "Santos et al., 2022). Nesse contexto, justifica-se o UniCheck como alternativa "
        "tecnológica voltada à modernização do processo avaliativo, integrando criação de "
        "provas, geração de capa OMR em PDF, correção por fotografia e consulta de "
        "resultados no próprio dispositivo móvel.",
    )

    _secao(doc, "Objetivos")
    _paragrafo(doc, "Objetivo geral")
    _paragrafo(
        doc,
        "Desenvolver um aplicativo móvel funcional, denominado UniCheck, para "
        "automatizar a elaboração e a correção de provas objetivas por meio de visão "
        "computacional (leitura OMR de bolhas A–E), visando aumentar a eficiência, a "
        "precisão e a agilidade do processo avaliativo.",
    )
    _paragrafo(doc, "Objetivos específicos")
    _item(doc, "Projetar a arquitetura do aplicativo móvel e da API REST, definindo as tecnologias de frontend, backend e banco de dados.")
    _item(doc, "Implementar cadastro e gestão de usuários (administrador, professor e aluno), turmas e matérias.")
    _item(doc, "Desenvolver a criação de provas objetivas com banco de questões reutilizável.")
    _item(doc, "Gerar capa OMR e PDF da prova no dispositivo, com identificação por nome e RA.")
    _item(doc, "Implementar correção automatizada por fotografia da capa marcada, com revisão manual antes da publicação da nota.")
    _item(doc, "Validar eficácia e usabilidade do sistema em ambiente controlado e em turma piloto.")

    _secao(doc, "Metodologia Utilizada ou Prevista")
    _paragrafo(
        doc,
        "Trata-se de pesquisa aplicada, de abordagem qualitativa, com objetivos "
        "exploratórios e descritivos (Gil, 2022). O desenvolvimento seguiu modelo cíclico "
        "de software em três etapas, alinhado a práticas de engenharia de software "
        "(Pressman, 2011; Silva et al., 2015) e princípios de entrega de valor do PMBOK "
        "(PMI, 2021):",
    )
    _item(doc, "Ciclo 1 — Planejamento e modelagem: levantamento de requisitos, diagramas UML (caso de uso, MER/DER), dicionário de dados e definição da arquitetura app + API + banco.")
    _item(doc, "Ciclo 2 — Desenvolvimento: implementação do aplicativo móvel, da API REST, do banco relacional e das funcionalidades de cadastro, provas, capa OMR e correção.")
    _item(doc, "Ciclo 3 — Testes e validação: testes funcionais, avaliação prática com professores e turma piloto, verificação da leitura OMR e ajustes de interface e desempenho.")
    _paragrafo(
        doc,
        "A Figura 1 sintetiza o fluxo metodológico: identificação do problema, "
        "modelagem, implementação, testes e documentação dos resultados.",
    )
    _figura(doc, FIGURAS / "Figura1_Etapas_Metodologicas.png", largura=6.5)

    _secao(doc, "Tecnologias e Ferramentas Aplicadas")
    _paragrafo(
        doc,
        "A solução adota arquitetura cliente-servidor em três camadas: aplicativo "
        "móvel (React Native com Expo), API REST (Node.js e Express) e banco de dados "
        "relacional Microsoft SQL Server. A interface foi implementada em JavaScript; "
        "o processamento OMR utiliza a biblioteca Sharp para pré-processamento de "
        "imagens e algoritmos de amostragem de bolhas A–E no backend.",
    )
    _paragrafo(
        doc,
        "Complementam o ecossistema: geração de PDF no dispositivo (expo-print), "
        "criptografia AES-256-GCM para dados pessoais, hash de senhas com bcrypt, "
        "envio de e-mail transacional (Nodemailer) e trilha de auditoria administrativa. "
        "A modelagem utilizou UML; o controle de versão e a documentação técnica "
        "acompanharam todo o ciclo de desenvolvimento.",
    )

    _secao(doc, "Resultados Esperados ou Alcançados")
    _paragrafo(
        doc,
        "O Ciclo 2 resultou em protótipo funcional integrado, com perfis de "
        "administrador, professor e aluno, permitindo criar provas, exportar capa OMR "
        "em PDF, fotografar folhas marcadas e obter nota com revisão manual. O aluno "
        "consulta correções, boletim, materiais e agenda; o administrador gerencia "
        "usuários, turmas, matérias, indicadores e logs de auditoria.",
    )
    _paragrafo(
        doc,
        "No Ciclo 3, testes em ambiente controlado e validação em turma piloto "
        "(disciplina Estrutura de Dados, 40 alunos) confirmaram a viabilidade da "
        "correção OMR, a redução do tempo de correção por aluno em relação ao método "
        "manual e o feedback imediato após a publicação da nota, com alta precisão na "
        "leitura quando há boa iluminação e enquadramento da fotografia. A Figura 2 "
        "apresenta, de forma esquemática, as principais funcionalidades do sistema e "
        "o fluxo entre perfis de usuário.",
    )
    _figura(doc, FIGURAS / "Figura2_Fluxo_UniCheck.png", largura=6.2)

    _secao(doc, "Conclusão")
    _paragrafo(
        doc,
        "O UniCheck consolida-se como solução de TI aplicada à educação, demonstrando "
        "como aplicativos móveis, APIs REST, bancos relacionais e visão computacional "
        "podem modernizar processos acadêmicos antes dependentes de procedimentos "
        "manuais. Para a área de Análise e Desenvolvimento de Sistemas, o projeto "
        "evidencia competências em modelagem, arquitetura de software, segurança da "
        "informação (LGPD) e integração de componentes heterogêneos em um produto "
        "utilizável em contexto institucional real.",
    )
    _paragrafo(
        doc,
        "A automação da correção objetiva reduz carga operacional dos docentes, "
        "melhora a confiabilidade dos resultados e acelera o retorno pedagógico aos "
        "estudantes. Trabalhos futuros incluem autenticação com token JWT, publicação "
        "em lojas de aplicativos, módulo analítico integrado a Ciência de Dados e "
        "refinamento contínuo da robustez da leitura OMR.",
    )

    _secao(doc, "Principais Referências")
    refs = [
        "ALMEIDA, L. et al. Ensino superior: mudanças e desafios na perspectiva dos estudantes. São Carlos: Pedro & João Editores, 2023.",
        "GIL, A. C. Como elaborar projetos de pesquisa. 7. ed. São Paulo: Atlas, 2022.",
        "MENONCIN, L. C. Correção automática de avaliações objetivas com leitura do cartão-resposta por visão computacional. Luzerna: IFC, 2018.",
        "META. React Native: learn once, write anywhere. Documentação oficial, 2024. Disponível em: https://reactnative.dev/. Acesso em: 3 jun. 2026.",
        "MORAES, S. H. M.; ALVES, R. S. Avaliação da aprendizagem na educação superior: um desafio a ser enfrentado. Revista de Educação, Saúde e Ciências do Xingu, v. 4, n. 1, 2024.",
        "PROJECT MANAGEMENT INSTITUTE (PMI). Um Guia do Conhecimento em Gerenciamento de Projetos (Guia PMBOK®). 7. ed. Newtown Square, PA: PMI, 2021.",
        "SANTOS, J. V. A. et al. Uma Plataforma de Correção Automatizada de Provas: Um Estudo Colaborativo. Anais... IFMG, 2022.",
    ]
    for ref in refs:
        _paragrafo(doc, ref)

    try:
        doc.save(DESTINO)
        saida = DESTINO
    except PermissionError:
        doc.save(DESTINO_ALT)
        saida = DESTINO_ALT

    print(f"Resumo expandido gerado: {saida}")


if __name__ == "__main__":
    main()

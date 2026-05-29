"""
Atualiza o TCC Word (padrão ABNT UniCesumar) com o conteúdo de maio/2026.

Uso:
  python documentação/atualizar-tcc-docx.py

Entrada:  documentação/UNICHECK vfinal (1) (2).docx  (original — não alterado)
Saída:    documentação/UNICHECK vfinal atualizado.docx
"""
from __future__ import annotations

import shutil
from pathlib import Path

try:
    from docx import Document
except ImportError:
    import subprocess
    import sys

    subprocess.check_call([sys.executable, "-m", "pip", "install", "python-docx", "-q"])
    from docx import Document

ROOT = Path(__file__).resolve().parent
ORIGEM = ROOT / "UNICHECK vfinal (1) (2).docx"
DESTINO = ROOT / "UNICHECK vfinal atualizado.docx"

RESUMO_CITACAO = (
    "BILL, Allan Schuster; BARROS, Giulia de; CORREA, Nicolas Morais; "
    "OLIVEIRA, Gustavo; GESELLMANN, Renan Ceriotti. "
    "UniCheck: Sistema para elaboração e correção de provas objetivas. "
    "2025. Trabalho de Conclusão de Curso (Análise e Desenvolvimento de Sistemas) "
    "— UniCesumar - Centro Universitário de Maringá, Curitiba, 2025."
)

RESUMO_TEXTO = (
    "O processo de avaliação é um pilar fundamental no ambiente acadêmico; "
    "a elaboração e correção manual de provas objetivas consome tempo dos docentes "
    "e está sujeita a erros. Este trabalho apresenta o UniCheck, sistema para "
    "elaboração e correção de avaliações objetivas que evoluiu de protótipo web "
    "com QR Code para aplicativo móvel (React Native/Expo) integrado a API REST "
    "(Node.js/Express) e banco Microsoft SQL Server. O professor cria provas, "
    "gera capa OMR e PDF no dispositivo, fotografa a folha marcada pelo aluno e "
    "obtém correção automática por visão computacional (leitura de bolhas A–E), "
    "com revisão manual antes da publicação da nota. O aluno consulta correções, "
    "boletim, materiais e agenda; o administrador gerencia usuários, turmas, matérias "
    "e trilha de auditoria. Dados pessoais são cifrados (AES-256-GCM) e senhas "
    "protegidas com bcrypt, em conformidade parcial com a LGPD. Funcionalidades "
    "recentes incluem data da prova na capa (DD-MM-AAAA), salvar login (RA) e "
    "confirmação ao sair da conta. Validação em turma piloto (40 alunos) confirmou "
    "redução drástica do tempo de correção e feedback imediato. Espera-se que o "
    "UniCheck modernize a avaliação objetiva e libere docentes para atividades pedagógicas."
)

ABSTRACT_CITACAO = (
    "BILL, Allan Schuster; BARROS, Giulia de; CORREA, Nicolas Morais; "
    "OLIVEIRA, Gustavo; GESELLMANN, Renan Ceriotti. "
    "UniCheck: System for preparing and grading objective exams. "
    "2025. Final Paper (Analysis and Systems Development) "
    "— UniCesumar - Centro Universitário de Maringá, Curitiba, 2025."
)

ABSTRACT_TEXTO = (
    "The assessment process is a fundamental pillar in the academic environment. "
    "Manual preparation and grading of objective exams consumes faculty time and "
    "is prone to errors. This work presents UniCheck, which evolved from a "
    "QR Code web prototype into a mobile app (React Native/Expo) backed by a "
    "REST API (Node.js/Express) and Microsoft SQL Server. Faculty create exams, "
    "generate OMR answer sheets and PDFs on device, photograph marked sheets, "
    "and receive automatic bubble-sheet recognition (A–E) with optional manual "
    "review before grades are published. Students access grades, report cards, "
    "materials, and calendar events; administrators manage users, classes, "
    "subjects, and an audit trail. Personal data is encrypted at rest (AES-256-GCM); "
    "passwords use bcrypt. Recent features include exam date on the cover "
    "(DD-MM-YYYY), remember login (RA), and logout confirmation. A pilot class "
    "(40 students) validated drastic reduction in grading time and immediate feedback."
)

CONSIDERACOES = [
    (
        "O UniCheck consolidou-se como aplicativo móvel institucional para elaboração "
        "e correção de provas objetivas, superando o escopo inicial de folhas com "
        "QR Code individual. A plataforma aborda o tempo excessivo e os erros dos "
        "procedimentos manuais, alinhando-se à literatura de visão computacional "
        "(Menoncin, 2018) e soluções similares (Santos et al., 2022)."
    ),
    (
        "Todos os objetivos específicos foram atendidos: arquitetura app + API + SQL Server; "
        "cadastro de usuários, turmas e matérias; criação de provas com banco de questões; "
        "folhas de resposta em PDF com capa OMR; correção por câmera com revisão manual; "
        "e validação prática em turma piloto (professor Sidnei — Estrutura de Dados, "
        "40 alunos). Entregas de maio/2026 — data da prova na capa, salvar login, "
        "confirmação ao sair, reorganização da API e correção de fuso no PDF — "
        "refinam a usabilidade em sala de aula."
    ),
    (
        "O UniCheck provou ser recurso eficaz para modernizar a avaliação objetiva. "
        "Trabalhos futuros sugeridos: módulo de análise estatística integrado ao "
        "notebook de Ciência de Dados; autenticação com token JWT; QR Code opcional "
        "para identificação automática; publicação em lojas de aplicativos."
    ),
]

# Substituições globais (texto técnico desatualizado → versão atual)
SUBSTITUICOES = [
    ("HTML, CSS, JavaScript, PHP e MySQL", "React Native (Expo), Node.js (Express) e SQL Server"),
    ("PHP e MySQL", "Node.js e SQL Server"),
    # MySQL isolado altera siglas — tratar só em contexto técnico:
    ("como o MySQL, no caso do UniCheck", "como o SQL Server, no caso do UniCheck"),
    ("Desenvolver um sistema web funcional", "Desenvolver um aplicativo móvel funcional"),
    ("Projetar a arquitetura de software da aplicação web", "Projetar a arquitetura do aplicativo móvel e da API REST"),
    (
        "Criar um mecanismo para gerar folhas de resposta em formato PDF, contendo um QR Code único para cada aluno.",
        "Criar capa OMR em PDF (grade de bolhas A–E) gerada no dispositivo, com identificação por nome e RA.",
    ),
    (
        "Geração de folhas de respostas com QR Code único;",
        "Geração de capa OMR e PDF no aplicativo móvel;",
    ),
    (
        "Correção automatizada das provas via leitura de QR Code.",
        "Correção automatizada via fotografia da capa OMR (visão computacional).",
    ),
    (
        "Verificação da precisão da leitura dos QR Codes e da correção automática.",
        "Verificação da precisão da leitura OMR e da correção automática, com revisão manual.",
    ),
    (
        "O ciclo de testes validou a funcionalidade central do sistema: a correção automatizada. Após o professor escanear o QR Code",
        "O ciclo de testes validou a funcionalidade central do sistema: a correção automatizada. Após o professor fotografar a capa OMR",
    ),
    (
        "O UniCheck é uma aplicação web eficiente",
        "O UniCheck é um aplicativo móvel eficiente",
    ),
    (
        "produção de folhas de resposta com QR Code exclusivo. O módulo de correção automática por escaneamento",
        "produção de capa OMR em PDF. O módulo de correção automática por fotografia",
    ),
    (
        "A proposta do UniCheck baseia-se em uma aplicação web desenvolvida com tecnologias modernas para o frontend e backend.",
        "A proposta do UniCheck baseia-se em aplicativo móvel (React Native/Expo) e API REST (Node.js/Express), com banco SQL Server.",
    ),
    (
        "Palavras-chave: Automatização. QR Code. Sistema de Avaliação.",
        "Palavras-chave: Automatização. OMR. Aplicativo móvel. Sistema de avaliação. LGPD.",
    ),
    (
        "Keywords: Automation. QR Code. Evaluation System.",
        "Keywords: Automation. OMR. Mobile app. Evaluation system. Data protection.",
    ),
    (
        "Identificação Segura: O uso do QR Code único na folha de resposta garante",
        "Identificação: Nome e RA na capa OMR garantem",
    ),
    (
        'Aluno: "Como ALUNO, quero receber uma folha com QR Code, para garantir minha identificação única."',
        'Aluno: "Como ALUNO, quero consultar correções e boletim no aplicativo, para acompanhar meu desempenho."',
    ),
    (
        "Geração de folhas com QR Code",
        "Geração de capa OMR / PDF",
    ),
    (
        "Leitura do QR Code (correção)",
        "Leitura OMR por câmera (correção)",
    ),
    (
        "O Sistema lê o QR Code, identifica Aluno e Prova, e, usando algoritmos de reconhecimento",
        "O Sistema processa a imagem OMR, identifica as marcações e, usando algoritmos de visão computacional",
    ),
    (
        "por meio da tecnologia de leitura de QR Code, visando",
        "por meio de visão computacional (leitura OMR de bolhas A–E), visando",
    ),
    (
        "Implementar o módulo de correção que utiliza a câmera de um dispositivo para escanear o gabarito e processar as respostas automaticamente.",
        "Implementar o módulo de correção OMR que utiliza a câmera do dispositivo para fotografar a capa marcada e processar as respostas automaticamente.",
    ),
    (
        "gerando as folhas de resposta em formato PDF com o QR Code único por aluno.",
        "gerando a capa OMR e o PDF da prova no aplicativo móvel.",
    ),
    (
        '"Corrigir Provas (Escanear QR Code)"',
        '"Corrigir Provas (OMR por câmera)"',
    ),
    (
        "2.3 Tecnologias Web e Arquitetura da Solução",
        "2.3 Aplicativo móvel, API REST e arquitetura da solução",
    ),
    (
        "SQL Server — Structured Query Language",
        "SQL Server — Microsoft SQL Server (SGBD relacional)",
    ),
    (
        "incluindo automação de processos avaliativos, uso de QR Code e sistemas web educacionais.",
        "incluindo automação de processos avaliativos, OMR/visão computacional e aplicativos móveis educacionais.",
    ),
    (
        "A validação prática (Ciclo 3) demonstrou precisão absoluta na correção (eliminando o erro humano) e agilidade no feedback (com a nota instantânea), atendendo assim aos objetivos específicos do projeto.",
        "A validação prática (Ciclo 3), incluindo turma piloto com 40 alunos (Estrutura de Dados), demonstrou alta precisão na leitura OMR (com revisão manual quando necessário), agilidade no feedback e redução do tempo de correção por aluno, atendendo aos objetivos específicos do projeto.",
    ),
]

DISCUSSAO_53 = (
    "Os resultados do protótipo funcional (Figuras 4 a 9) confirmam que o UniCheck atinge seu objetivo geral "
    "de automatizar e otimizar o processo avaliativo. A evolução de protótipo web com QR Code para aplicativo "
    "móvel com correção OMR ampliou a aderência ao uso em sala de aula."
)


def atualizar_lista_siglas(doc: Document) -> None:
    for p in doc.paragraphs:
        t = p.text.strip()
        if t.startswith("PHP —"):
            p.text = "OMR — Optical Mark Recognition (reconhecimento óptico de marcas)"
        elif t.startswith("QR Code —") and "OMR" not in t:
            p.text = t + "\nExpo — plataforma de desenvolvimento React Native\nLGPD — Lei Geral de Proteção de Dados"
        elif "SQL Server — Structured Query Language" in t:
            p.text = "SQL Server — Microsoft SQL Server (SGBD relacional)"


def substituir_discussao_53(doc: Document) -> None:
    for p in doc.paragraphs:
        if p.text.strip().startswith("Os resultados do protótipo funcional (Figuras 4 a 9)"):
            p.text = DISCUSSAO_53
            return


def substituir_em_paragrafo(paragraph, old: str, new: str) -> bool:
    if old not in paragraph.text:
        return False
    paragraph.text = paragraph.text.replace(old, new)
    return True


def substituir_em_doc(doc: Document, old: str, new: str) -> int:
    n = 0
    for p in doc.paragraphs:
        if substituir_em_paragrafo(p, old, new):
            n += 1
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    if substituir_em_paragrafo(p, old, new):
                        n += 1
    return n


def substituir_paragrafo_que_contem(doc: Document, fragmento: str, novo_texto: str) -> bool:
    fragmento_lower = fragmento.lower()
    for p in doc.paragraphs:
        if fragmento_lower in p.text.lower():
            p.text = novo_texto
            return True
    return False


def substituir_bloco_consideracoes(doc: Document) -> None:
    idx = None
    for i, p in enumerate(doc.paragraphs):
        if p.text.strip().upper() == "CONSIDERAÇÕES FINAIS":
            idx = i
            break
    if idx is None:
        return
    alvo = idx + 1
    for texto in CONSIDERACOES:
        while alvo < len(doc.paragraphs):
            t = doc.paragraphs[alvo].text.strip()
            if not t or t.upper().startswith("REFER"):
                break
            doc.paragraphs[alvo].text = texto
            alvo += 1
            break
        else:
            break


def main() -> None:
    if not ORIGEM.exists():
        raise SystemExit(f"Arquivo original não encontrado:\n  {ORIGEM}")

    shutil.copy2(ORIGEM, DESTINO)
    doc = Document(DESTINO)

    substituir_paragrafo_que_contem(
        doc,
        "UniCheck: Sistema de correção de provas integradas",
        RESUMO_CITACAO,
    )
    substituir_paragrafo_que_contem(
        doc,
        "O processo de avaliação é um pilar fundamental no ambiente acadêmico, contudo",
        RESUMO_TEXTO,
    )
    substituir_paragrafo_que_contem(
        doc,
        "UniCheck: Integrated exam correction system",
        ABSTRACT_CITACAO,
    )
    substituir_paragrafo_que_contem(
        doc,
        "The assessment process is a fundamental pillar in the academic environment. However, manually",
        ABSTRACT_TEXTO,
    )

    total = 0
    for old, new in SUBSTITUICOES:
        total += substituir_em_doc(doc, old, new)

    substituir_bloco_consideracoes(doc)
    atualizar_lista_siglas(doc)
    substituir_discussao_53(doc)

    doc.save(DESTINO)
    print(f"[UniCheck] TCC atualizado: {DESTINO}")
    print(f"[UniCheck] Substituições globais aplicadas: {total}")
    print()
    print("Próximos passos manuais no Word:")
    print("  1. Atualizar capturas de tela (Figuras 4–9) — app móvel e OMR")
    print("  2. Atualizar Lista de Siglas (OMR, SQL Server, Expo, LGPD)")
    print("  3. Atualizar sumario (Referencias -> Atualizar tabela)")
    print("  4. Revisar seção 5.3 com resultados da turma piloto Sidnei")
    print("  5. Arquivo → Salvar como PDF para entrega")


if __name__ == "__main__":
    main()

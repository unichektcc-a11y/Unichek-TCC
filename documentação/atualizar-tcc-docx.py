"""
Atualiza o TCC Word (padrão ABNT) — sistema OMR, sem QR Code.

Uso:
  python documentação/atualizar-tcc-docx.py

Entrada:  UNICHECK vfinal (1) (2) - Copia.docx  (ou original)
Saída:    UNICHECK vfinal atualizado.docx
"""
from __future__ import annotations

import re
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
CANDIDATOS = [
    ROOT / "UNICHECK vfinal (1) (2) - Copia.docx",
    ROOT / "UNICHECK vfinal (1) (2).docx",
]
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
    "e está sujeita a erros. Este trabalho apresenta o UniCheck, aplicativo móvel "
    "(React Native/Expo) integrado a API REST (Node.js/Express) e banco Microsoft SQL Server "
    "para elaboração e correção de avaliações objetivas. O professor cria provas, "
    "gera capa OMR e PDF no dispositivo, fotografa a folha marcada pelo aluno e "
    "obtém correção automática por visão computacional (leitura de bolhas A–E), "
    "com revisão manual antes da publicação da nota. O aluno consulta correções, "
    "boletim, materiais e agenda; o administrador gerencia usuários, turmas, matérias "
    "e trilha de auditoria. Dados pessoais são cifrados (AES-256-GCM) e senhas "
    "protegidas com bcrypt, em conformidade parcial com a LGPD. Funcionalidades "
    "incluem data da prova na capa (DD-MM-AAAA), salvar login (RA) e confirmação "
    "ao sair da conta. Validação em turma piloto (40 alunos) confirmou redução "
    "drástica do tempo de correção e feedback imediato."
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
    "is prone to errors. This work presents UniCheck, a mobile app (React Native/Expo) "
    "backed by a REST API (Node.js/Express) and Microsoft SQL Server. Faculty create exams, "
    "generate OMR answer sheets and PDFs on device, photograph marked sheets, "
    "and receive automatic bubble-sheet recognition (A–E) with optional manual "
    "review before grades are published. Students access grades, report cards, "
    "materials, and calendar events; administrators manage users, classes, "
    "subjects, and an audit trail. Personal data is encrypted at rest (AES-256-GCM); "
    "passwords use bcrypt. Features include exam date on the cover (DD-MM-YYYY), "
    "remember login (RA), and logout confirmation. A pilot class (40 students) "
    "validated drastic reduction in grading time and immediate feedback."
)

CONSIDERACOES = [
    (
        "O UniCheck consolidou-se como aplicativo móvel institucional para elaboração "
        "e correção de provas objetivas por leitura OMR (bolhas A–E). A plataforma "
        "aborda o tempo excessivo e os erros dos procedimentos manuais, alinhando-se "
        "à literatura de visão computacional (Menoncin, 2018) e soluções similares "
        "(Santos et al., 2022)."
    ),
    (
        "Todos os objetivos específicos foram atendidos: arquitetura app + API + SQL Server; "
        "cadastro de usuários, turmas e matérias; criação de provas com banco de questões; "
        "capa OMR em PDF; correção por câmera com revisão manual; e validação prática "
        "em turma piloto (professor Sidnei — Estrutura de Dados, 40 alunos). "
        "Entregas recentes — data da prova na capa, salvar login, confirmação ao sair "
        "e correção de fuso no PDF — refinam a usabilidade em sala de aula."
    ),
    (
        "O UniCheck provou ser recurso eficaz para modernizar a avaliação objetiva. "
        "Trabalhos futuros sugeridos: módulo de análise estatística integrado ao "
        "notebook de Ciência de Dados; autenticação com token JWT; publicação em "
        "lojas de aplicativos; e melhorias contínuas na robustez da leitura OMR."
    ),
]

DISCUSSAO_53 = (
    "Os resultados do protótipo funcional (Figuras 4 a 10) confirmam que o UniCheck "
    "atinge seu objetivo geral de automatizar e otimizar o processo avaliativo. "
    "A correção por capa OMR, com revisão manual quando necessário, mostrou-se "
    "adequada ao uso em sala de aula, reduzindo o tempo de correção por aluno."
)

# Substituições exatas (ordem importa — frases longas primeiro)
SUBSTITUICOES = [
    ("HTML, CSS, JavaScript, PHP e MySQL", "React Native (Expo), Node.js (Express) e SQL Server"),
    ("PHP e MySQL", "Node.js e SQL Server"),
    ("como o MySQL, no caso do UniCheck", "como o SQL Server, no caso do UniCheck"),
    (
        "Criar um mecanismo para gerar folhas de resposta em formato PDF, contendo um QR Code único para cada aluno.",
        "Criar capa OMR em PDF (grade de bolhas A–E) gerada no dispositivo, com identificação por nome e RA.",
    ),
    (
        "O processo de avaliação é um pilar fundamental no ambiente acadêmico, contudo, a elaboração e correção manual de um grande volume de avaliações representa um desafio significativo para os docentes, consumindo tempo e sendo suscetível a erros. Este trabalho propõe o desenvolvimento do UniCheck, um sistema de elaboração e correção de provas objetivas. A solução visa otimizar e agilizar o trabalho dos professores por meio da tecnologia. O sistema permitirá a geração de questões avaliativas para provas objetivas e folhas de respostas com um QR Code único para cada aluno. Após a aplicação da prova, o professor poderá utilizar um dispositivo com câmera para ler o QR Code, obtendo acesso imediato ao gabarito da avaliação e à nota correspondente do aluno. O objetivo é reduzir drasticamente o tempo gasto na elaboração e correção, aumentando a precisão dos resultados e fornecendo um feedback mais rápido aos estudantes. A metodologia envolverá o desenvolvimento de uma aplicação web, utilizando tecnologias modernas para o backend e frontend, e algoritmos de reconhecimento de imagem para a leitura do QR Code. Espera-se que o UniCheck se torne uma ferramenta valiosa para as instituições de ensino, modernizando o processo avaliativo e liberando os docentes para se dedicarem a atividades pedagógicas de maior impacto.",
        RESUMO_TEXTO,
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
        "O ciclo de testes validou a funcionalidade central do sistema: a correção automatizada. Após o professor escanear o Gabarito da folha de resposta",
        "O ciclo de testes validou a funcionalidade central do sistema: a correção automatizada. Após o professor fotografar a capa OMR marcada",
    ),
    (
        "produção de folhas de resposta com QR Code exclusivo. O módulo de correção automática por escaneamento",
        "produção de capa OMR em PDF. O módulo de correção automática por fotografia",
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
        "O Sistema lê o QR Code, identifica Aluno e Prova, e, usando algoritmos de reconhecimento",
        "O Sistema processa a imagem OMR, identifica as marcações e, usando algoritmos de visão computacional",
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
        "Corrigir Provas (Escanear QR Code)",
        "Corrigir Provas (OMR por câmera)",
    ),
    (
        "incluindo automação de processos avaliativos, uso de QR Code e sistemas web educacionais.",
        "incluindo automação de processos avaliativos, OMR/visão computacional e aplicativos móveis educacionais.",
    ),
    (
        "A validação prática (Ciclo 3) demonstrou precisão absoluta na correção (eliminando o erro humano) e agilidade no feedback (com a nota instantânea), atendendo assim aos objetivos específicos do projeto.",
        "A validação prática (Ciclo 3), incluindo turma piloto com 40 alunos (Estrutura de Dados), demonstrou alta precisão na leitura OMR (com revisão manual quando necessário), agilidade no feedback e redução do tempo de correção por aluno, atendendo aos objetivos específicos do projeto.",
    ),
    (
        "para análise estatística de desempenho e o desenvolvimento de um aplicativo móvel específico.",
        "para análise estatística de desempenho integrada ao painel de Ciência de Dados e melhorias na leitura OMR.",
    ),
    ("Desenvolver um sistema web funcional", "Desenvolver um aplicativo móvel funcional"),
    ("O UniCheck é uma aplicação web eficiente", "O UniCheck é um aplicativo móvel eficiente"),
    (
        "A proposta do UniCheck baseia-se em uma aplicação web desenvolvida com tecnologias modernas para o frontend e backend.",
        "A proposta do UniCheck baseia-se em aplicativo móvel (React Native/Expo) e API REST (Node.js/Express), com banco SQL Server.",
    ),
    (
        "2.3 Tecnologias Web e Arquitetura da Solução",
        "2.3 Aplicativo móvel, API REST e arquitetura da solução",
    ),
    (
        "Palavras-chave: Automatização. QR Code. Sistema de Avaliação.",
        "Palavras-chave: Automatização. OMR. Aplicativo móvel. Sistema de avaliação. LGPD.",
    ),
    (
        "Keywords: Automation. QR Code. Evaluation System.",
        "Keywords: Automation. OMR. Mobile app. Evaluation system. Data protection.",
    ),
    ("Geração de folhas com QR Code", "Geração de capa OMR / PDF"),
    ("Leitura do QR Code (correção)", "Leitura OMR por câmera (correção)"),
    (
        "Implementar o módulo de correção que utiliza a câmera de um dispositivo para escanear o gabarito e processar as respostas automaticamente.",
        "Implementar o módulo de correção OMR que utiliza a câmera do dispositivo para fotografar a capa marcada e processar as respostas automaticamente.",
    ),
    (
        "por meio da tecnologia de leitura de QR Code, visando",
        "por meio de visão computacional (leitura OMR de bolhas A–E), visando",
    ),
    ("EEste trabalho", "Este trabalho"),
]

# Padrões regex — remove/substitui QR Code restante no corpo do sistema
PADROES_QR = [
    (r"folhas de respostas com um QR Code único para cada aluno", "capa OMR com grade de bolhas A–E"),
    (r"folhas de resposta com QR Code exclusivo", "capa OMR em PDF"),
    (r"ler o QR Code", "fotografar a capa OMR"),
    (r"leitura do QR Code", "leitura OMR"),
    (r"leitura dos QR Codes", "leitura OMR"),
    (r"escanear o QR Code", "fotografar a capa OMR"),
    (r"Escanear QR Code", "Correção OMR por câmera"),
    (r"QR Code único por aluno", "identificação por nome e RA na capa OMR"),
    (r"QR Code único para cada aluno", "capa OMR com identificação por nome e RA"),
    (r"QR Code exclusivo", "capa OMR"),
    (r"QRCode", "CapaOMR"),
    (r"QR Code", "OMR"),
    (r"QR Codes", "OMR"),
    (r"códigos QR", "leitura OMR"),
    (r"Quick Response Code", "Optical Mark Recognition"),
]


def _origem() -> Path:
    for p in CANDIDATOS:
        if p.exists():
            return p
    raise SystemExit("Nenhum .docx de entrada encontrado em documentação/")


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


def aplicar_padroes_qr(doc: Document) -> int:
    n = 0
    for p in doc.paragraphs:
        t = p.text
        if not t or "REFERÊNCIAS" in t.upper():
            continue
        novo = t
        for pat, rep in PADROES_QR:
            novo = re.sub(pat, rep, novo, flags=re.IGNORECASE)
        if novo != t:
            p.text = novo
            n += 1
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    t = p.text
                    if not t:
                        continue
                    novo = t
                    for pat, rep in PADROES_QR:
                        novo = re.sub(pat, rep, novo, flags=re.IGNORECASE)
                    if novo != t:
                        p.text = novo
                        n += 1
    return n


def substituir_paragrafo_que_contem(doc: Document, fragmento: str, novo_texto: str) -> bool:
    frag = fragmento.lower()
    for p in doc.paragraphs:
        if frag in p.text.lower():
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


def atualizar_lista_siglas(doc: Document) -> None:
    for p in doc.paragraphs:
        t = p.text.strip()
        if t.startswith("PHP"):
            p.text = "OMR — Optical Mark Recognition (reconhecimento óptico de marcas)"
        elif t.startswith("MySQL"):
            p.text = "SQL Server — Microsoft SQL Server (SGBD relacional)"
        elif t.startswith("QR Code"):
            p.text = "Expo — plataforma de desenvolvimento React Native"
        elif t.startswith("PMBOK"):
            p.text = (
                "PMBOK — Project Management Body of Knowledge\n"
                "LGPD — Lei Geral de Proteção de Dados"
            )


def substituir_discussao_53(doc: Document) -> None:
    for p in doc.paragraphs:
        if p.text.strip().startswith("Os resultados do protótipo funcional"):
            p.text = DISCUSSAO_53
            return


def main() -> None:
    origem = _origem()
    shutil.copy2(origem, DESTINO)
    doc = Document(DESTINO)

    substituir_paragrafo_que_contem(doc, "Sistema de correção de provas integradas", RESUMO_CITACAO)
    substituir_paragrafo_que_contem(doc, "O processo de avaliação é um pilar fundamental", RESUMO_TEXTO)
    substituir_paragrafo_que_contem(doc, "Integrated exam correction system", ABSTRACT_CITACAO)
    substituir_paragrafo_que_contem(
        doc,
        "The assessment process is a fundamental pillar",
        ABSTRACT_TEXTO,
    )

    total = 0
    for old, new in SUBSTITUICOES:
        total += substituir_em_doc(doc, old, new)

    total += aplicar_padroes_qr(doc)
    substituir_bloco_consideracoes(doc)
    atualizar_lista_siglas(doc)
    substituir_discussao_53(doc)

    doc.save(DESTINO)
    print(f"[UniCheck] Entrada: {origem.name}")
    print(f"[UniCheck] Saida:   {DESTINO}")
    print(f"[UniCheck] Substituicoes: {total}")
    print("[UniCheck] Sistema descrito como OMR — sem QR Code.")


if __name__ == "__main__":
    main()

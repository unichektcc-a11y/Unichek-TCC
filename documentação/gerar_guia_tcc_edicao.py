"""Gera guia completo de edição manual do TCC (textos + figuras/tabelas)."""
from __future__ import annotations

import re
from pathlib import Path

from docx import Document

SRC = Path(__file__).resolve().parent / "UNICHECK vfinal atualizado.docx"
OUT_MD = Path(__file__).resolve().parent / "TCC_GUIA_EDICAO_MANUAL.md"
OUT_TXT = Path(__file__).resolve().parent / "TCC_GUIA_EDICAO_MANUAL.txt"

FIGURAS_SUGESTAO = {
    1: "Diagrama de arquitetura (App Expo + API Node.js + SQL Server). Use diagrama do COMO-FUNCIONA.md ou notebook.",
    2: "Diagrama de caso de uso UML (Professor, Aluno, Administrador). Incluir perfil Admin se possível.",
    3: "Diagrama de classes ou MER/DER simplificado do banco atual.",
    4: "Tela de login / seleção de perfil — CAPTURA DO APP MÓVEL (com checkbox Salvar login).",
    5: "Tela de cadastro ou solicitação de acesso — CAPTURA DO APP.",
    6: "Tela do aluno (home, correções ou boletim) — CAPTURA DO APP.",
    7: "Tela inicial do professor — CAPTURA DO APP (Elaborar Prova, Corrigir OMR, Banco de Questões).",
    8: "Tela 'Elaborar Nova Prova' com Data da Prova (DD-MM-AAAA) — CAPTURA DO APP.",
    9: "Resultado da correção OMR (nota, revisão manual) — CAPTURA DO APP.",
}


def is_heading(text: str) -> bool:
    t = text.strip()
    if not t:
        return False
    if t.isupper() and len(t) < 80:
        return True
    if re.match(r"^\d+(\.\d+)*\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]", t):
        return True
    return t in (
        "RESUMO",
        "ABSTRACT",
        "CONSIDERAÇÕES FINAIS",
        "REFERÊNCIAS",
        "Sumário",
        "Lista de Figuras",
        "Lista de Tabelas",
        "Lista de Siglas",
    )


def gerar(doc: Document) -> list[str]:
    lines: list[str] = [
        "# UniCheck TCC — Guia completo para edição manual",
        "",
        "> Fonte: UNICHECK vfinal atualizado.docx",
        "> Use este arquivo para revisar textos e saber onde colocar imagens/gráficos.",
        "",
        "---",
        "",
        "## LEGENDA",
        "",
        "- `[TEXTO]` = parágrafo para editar no Word",
        "- `[INSERIR FIGURA N]` = trocar imagem / inserir captura ou diagrama",
        "- `[INSERIR TABELA N]` = revisar tabela no Word",
        "- `[PÁGINA ESPECIAL]` = capa, folha de rosto, aprovação",
        "",
        "---",
        "",
    ]

    in_sumario = False
    tbl_idx = 0
    i = 0
    paras = doc.paragraphs

    while i < len(paras):
        t = paras[i].text.strip()

        if i == 0 and "UNICESUMAR" in t.upper():
            lines.extend(["## [PÁGINA ESPECIAL] CAPA", ""])
            j = i
            while j < len(paras) and j < 35:
                ct = paras[j].text.strip()
                if ct:
                    lines.append(f"[TEXTO] {ct}")
                if ct.startswith("CURITIBA") and j > 15:
                    break
                j += 1
            lines.extend(["", "[INSERIR LOGO UniCesumar se existir no template]", ""])
            i = j + 1
            continue

        if "FOLHA DE APROVA" in t.upper() and i < 100:
            lines.extend(["## [PÁGINA ESPECIAL] FOLHA DE APROVAÇÃO", ""])
            j = i
            while j < len(paras) and j < i + 35:
                ct = paras[j].text.strip()
                if ct:
                    if "BANCA EXAMINADORA" in ct:
                        lines.append(f"### {ct}")
                    elif "________" in ct:
                        lines.append("[TEXTO] __________________________________________")
                        lines.append("[TEXTO] Nome — UniCesumar (membro da banca)")
                    else:
                        lines.append(f"[TEXTO] {ct}")
                if "orientador" in ct.lower() and "Alexandre" in ct:
                    j += 1
                    break
                j += 1
            lines.append("")
            i = j
            continue

        if t.startswith("Sum") and len(t) < 10:
            lines.extend(
                [
                    "## [PÁGINA ESPECIAL] SUMÁRIO",
                    "",
                    "[TEXTO] Atualizar no Word: clique direito → Atualizar campo",
                    "",
                ]
            )
            in_sumario = True
            i += 1
            continue

        if in_sumario and t.startswith("Lista de Fig"):
            in_sumario = False

        if t == "Lista de Figuras":
            lines.extend(["## LISTA DE FIGURAS", ""])
            for n in range(1, 10):
                lines.append(f"- Figura {n}: {FIGURAS_SUGESTAO.get(n, 'Revisar legenda')}")
            lines.append("")
            i += 1
            continue

        if t == "Lista de Tabelas":
            lines.extend(
                [
                    "## LISTA DE TABELAS",
                    "",
                    "- Tabela 1: Atores e casos de uso",
                    "- Tabelas 2–10: Dicionário de dados (entidades do sistema)",
                    "",
                ]
            )
            i += 1
            continue

        if t == "Lista de Siglas":
            lines.extend(["## LISTA DE SIGLAS", ""])
            i += 1
            while i < len(paras):
                st = paras[i].text.strip()
                if not st:
                    i += 1
                    continue
                if st.startswith("1 INTRODU") or re.match(r"^1\s+INTRO", st):
                    break
                lines.append(f"[TEXTO] {st}")
                i += 1
            lines.append("")
            continue

        if re.match(r"^Figura \d+$", t):
            n = int(re.search(r"\d+", t).group())
            lines.extend(
                [
                    "",
                    f"### [INSERIR FIGURA {n}]",
                    "",
                    f"**Legenda:** Figura {n} — (completar no Word)",
                    f"**Sugestão de conteúdo:** {FIGURAS_SUGESTAO.get(n, 'Diagrama ou captura atualizada')}",
                    "",
                ]
            )
            i += 1
            continue

        if re.match(r"^Tabela \d+$", t):
            n = int(re.search(r"\d+", t).group())
            tbl_idx += 1
            lines.extend(
                [
                    "",
                    f"### [INSERIR TABELA {n}] (tabela Word #{tbl_idx})",
                    "",
                ]
            )
            i += 1
            continue

        if is_heading(t):
            lines.extend(["", f"## {t}", ""])
            i += 1
            continue

        if t:
            if in_sumario and (t.isdigit() or len(t) <= 2):
                i += 1
                continue
            lines.append(f"[TEXTO] {t}")

        i += 1

    lines.extend(["", "---", "", "## CONTEÚDO DAS TABELAS (referência)", ""])
    for ti, table in enumerate(doc.tables):
        lines.append(f"### Tabela Word #{ti + 1}")
        lines.append("")
        for row in table.rows[:10]:
            cells = [c.text.strip().replace("\n", " | ") for c in row.cells]
            lines.append(" | ".join(cells))
        if len(table.rows) > 10:
            lines.append(f"... (+ {len(table.rows) - 10} linhas)")
        lines.append("")

    lines.extend(
        [
            "---",
            "",
            "## BLOCO SUGERIDO — Seção 5.3 (turma piloto / Ciência de Dados)",
            "",
            "[TEXTO] Complementar à validação prática, análises sobre a turma piloto de Estrutura de Dados (40 alunos, professor Sidnei) indicaram distribuição heterogênea de notas, taxa média de erro de leitura OMR em torno de 3% e alta correlação entre nota real e nota lida. Resultados consolidados no notebook analise_unicheck.ipynb e no painel BI (Streamlit).",
            "",
            "## FIGURAS EXTRAS OPCIONAIS",
            "",
            "- Figura 10: Heatmap OMR (notebook seção 8)",
            "- Figura 11: Dashboard BI Streamlit",
            "- Figura 12: Capa OMR impressa (PDF do app)",
            "- Figura 13: Arquitetura maio/2026 (diagrama notebook seção 1)",
            "",
            "## CHECKLIST FINAL",
            "",
            "- [ ] Figuras 4–9 = app móvel atual (não web/QR)",
            "- [ ] Sumário atualizado",
            "- [ ] Resumo/Abstract com OMR",
            "- [ ] Folha de aprovação preenchida",
            "- [ ] Exportar PDF final",
        ]
    )
    return lines


def main() -> None:
    if not SRC.exists():
        raise SystemExit(f"Não encontrado: {SRC}")
    doc = Document(SRC)
    lines = gerar(doc)
    text = "\n".join(lines)
    OUT_MD.write_text(text, encoding="utf-8")
    OUT_TXT.write_text(text, encoding="utf-8")
    _gerar_html(text, OUT_MD.with_suffix(".html"))
    print(f"Gerado: {OUT_MD}")
    print(f"Gerado: {OUT_TXT}")
    print(f"Gerado: {OUT_MD.with_suffix('.html')}")
    print(f"Linhas: {len(lines)} | Tamanho: {len(text) // 1024} KB")


def _gerar_html(text: str, path: Path) -> None:
    import html as html_mod

    out: list[str] = []
    for line in text.splitlines():
        if line.startswith("# "):
            out.append(f"<h1>{html_mod.escape(line[2:])}</h1>")
        elif line.startswith("## "):
            out.append(f"<h2>{html_mod.escape(line[3:])}</h2>")
        elif line.startswith("### "):
            out.append(f"<h3>{html_mod.escape(line[4:])}</h3>")
        elif line.startswith("- "):
            out.append(f"<li>{html_mod.escape(line[2:])}</li>")
        elif line.startswith("> "):
            out.append(f"<blockquote>{html_mod.escape(line[2:])}</blockquote>")
        elif line.startswith("[TEXTO]"):
            out.append(f'<p class="texto">{html_mod.escape(line[8:])}</p>')
        elif line.startswith("[INSERIR") or line.startswith("**"):
            clean = line.strip("*")
            out.append(f'<p class="media"><strong>{html_mod.escape(clean)}</strong></p>')
        elif line.strip() == "---":
            out.append("<hr>")
        elif not line.strip():
            out.append("<br>")
        else:
            out.append(f"<p>{html_mod.escape(line)}</p>")

    body = "\n".join(out)
    doc = f"""<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8"/>
<title>TCC UniCheck — Guia de Edição</title>
<style>
body {{ font-family: Segoe UI, sans-serif; max-width: 900px; margin: 2rem auto; padding: 0 1.5rem; line-height: 1.5; color: #222; }}
h1 {{ color: #1a4371; border-bottom: 2px solid #1a4371; }}
h2 {{ color: #1a4371; margin-top: 1.5em; }}
h3 {{ color: #00897b; }}
.texto {{ background: #fafafa; border-left: 3px solid #ccc; padding: .5rem 1rem; margin: .4rem 0; }}
.media {{ background: #e8f4fc; border: 1px dashed #1a4371; padding: .75rem 1rem; margin: 1rem 0; }}
blockquote {{ color: #555; border-left: 4px solid #f9a825; padding-left: 1rem; }}
</style>
</head>
<body>{body}</body>
</html>"""
    path.write_text(doc, encoding="utf-8")


if __name__ == "__main__":
    main()

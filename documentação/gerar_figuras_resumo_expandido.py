"""
Gera Figura 1 (metodologia) e Figura 2 (fluxo UniCheck) para o Resumo Expandido.
Saída: documentação/figuras_resumo_expandido/
"""
from __future__ import annotations

from pathlib import Path

import matplotlib.pyplot as plt
import matplotlib.patches as mpatches
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch

OUT = Path(__file__).resolve().parent / "figuras_resumo_expandido"
OUT.mkdir(exist_ok=True)

# Paleta institucional (azul + cinza)
COR_PRIM = "#1e3a5f"
COR_SEC = "#2e6da4"
COR_ACENTO = "#4a90c2"
COR_FUNDO = "#f4f7fb"
COR_BORDA = "#c5d4e8"
COR_TEXTO = "#1a1a2e"
COR_SETA = "#5a7a9a"


def caixa(ax, x, y, w, h, texto, cor=COR_SEC, fontsize=9, bold=False):
    box = FancyBboxPatch(
        (x, y),
        w,
        h,
        boxstyle="round,pad=0.02,rounding_size=0.08",
        facecolor=cor,
        edgecolor=COR_PRIM,
        linewidth=1.4,
        zorder=2,
    )
    ax.add_patch(box)
    weight = "bold" if bold else "normal"
    ax.text(
        x + w / 2,
        y + h / 2,
        texto,
        ha="center",
        va="center",
        fontsize=fontsize,
        color="white",
        weight=weight,
        wrap=True,
        zorder=3,
    )


def seta_h(ax, x1, x2, y, label=None):
    ax.annotate(
        "",
        xy=(x2, y),
        xytext=(x1, y),
        arrowprops=dict(arrowstyle="-|>", color=COR_SETA, lw=1.8, shrinkA=2, shrinkB=2),
        zorder=1,
    )
    if label:
        ax.text((x1 + x2) / 2, y + 0.06, label, ha="center", va="bottom", fontsize=7, color=COR_TEXTO)


def seta_v(ax, x, y1, y2):
    ax.annotate(
        "",
        xy=(x, y2),
        xytext=(x, y1),
        arrowprops=dict(arrowstyle="-|>", color=COR_SETA, lw=1.8, shrinkA=2, shrinkB=2),
        zorder=1,
    )


def gerar_figura1() -> Path:
    fig, ax = plt.subplots(figsize=(11, 3.2), dpi=200)
    fig.patch.set_facecolor("white")
    ax.set_facecolor(COR_FUNDO)
    ax.set_xlim(0, 11)
    ax.set_ylim(0, 3.2)
    ax.axis("off")

    ax.text(
        5.5,
        2.85,
        "Figura 1 — Etapas metodológicas do desenvolvimento do UniCheck",
        ha="center",
        va="center",
        fontsize=11,
        weight="bold",
        color=COR_PRIM,
    )

    etapas = [
        ("1. Planejamento", "Problema e\nobjetivos"),
        ("2. Modelagem", "UML, MER/DER\ne arquitetura"),
        ("3. Implementação", "App, API e\nbanco de dados"),
        ("4. Testes e\nValidação", "OMR e turma\npiloto"),
        ("5. Documentação", "Resultados e\nTCC"),
    ]

    w, h = 1.75, 1.05
    y = 1.0
    xs = [0.35, 2.35, 4.35, 6.35, 8.35]
    cores = [COR_PRIM, COR_SEC, COR_SEC, COR_ACENTO, COR_PRIM]

    for i, ((titulo, sub), x, cor) in enumerate(zip(etapas, xs, cores)):
        caixa(ax, x, y, w, h, f"{titulo}\n{sub}", cor=cor, fontsize=8.5)
        if i < len(xs) - 1:
            seta_h(ax, x + w + 0.02, xs[i + 1] - 0.02, y + h / 2)

    ax.text(
        5.5,
        0.35,
        "Metodologia cíclica: Pesquisa aplicada (Gil, 2022) · 3 ciclos · PMBOK (2021)",
        ha="center",
        va="center",
        fontsize=8,
        color=COR_TEXTO,
        style="italic",
    )

    dest = OUT / "Figura1_Etapas_Metodologicas.png"
    fig.savefig(dest, bbox_inches="tight", facecolor="white", pad_inches=0.15)
    plt.close(fig)
    return dest


def gerar_figura2() -> Path:
    fig, ax = plt.subplots(figsize=(11, 6.5), dpi=200)
    fig.patch.set_facecolor("white")
    ax.set_facecolor(COR_FUNDO)
    ax.set_xlim(0, 11)
    ax.set_ylim(0, 6.5)
    ax.axis("off")

    ax.text(
        5.5,
        6.15,
        "Figura 2 — Fluxo esquemático das principais funcionalidades do UniCheck",
        ha="center",
        va="center",
        fontsize=11,
        weight="bold",
        color=COR_PRIM,
    )

    # Núcleo central
    cx, cy, cw, ch = 3.6, 2.5, 3.8, 1.55
    caixa(
        ax,
        cx,
        cy,
        cw,
        ch,
        "API REST (Node.js / Express)\nMicrosoft SQL Server\nOMR · PDF · LGPD",
        cor=COR_PRIM,
        fontsize=9.5,
        bold=True,
    )

    # Professor (esquerda)
    caixa(ax, 0.3, 4.2, 2.5, 0.85, "PROFESSOR", cor=COR_PRIM, fontsize=9, bold=True)
    prof_passos = [
        (0.3, 3.15, "Criar prova e\nbanco de questões"),
        (0.3, 2.05, "Gerar capa OMR\ne PDF"),
        (0.3, 0.95, "Fotografar folha\ne corrigir (OMR)"),
    ]
    for x, y, txt in prof_passos:
        caixa(ax, x, y, 2.5, 0.85, txt, cor=COR_SEC, fontsize=8)
    seta_v(ax, 1.55, 4.2, 4.0)
    seta_v(ax, 1.55, 3.15, 2.9)
    seta_v(ax, 1.55, 2.05, 1.8)
    seta_h(ax, 2.82, cx - 0.02, 2.45)
    seta_h(ax, 2.82, cx - 0.02, 1.35)

    # Aluno (direita)
    caixa(ax, 8.2, 4.2, 2.5, 0.85, "ALUNO", cor=COR_PRIM, fontsize=9, bold=True)
    aluno_passos = [
        (8.2, 3.15, "Consultar\ncorreções"),
        (8.2, 2.05, "Boletim e\nmateriais"),
        (8.2, 0.95, "Agenda\nacadêmica"),
    ]
    for x, y, txt in aluno_passos:
        caixa(ax, x, y, 2.5, 0.85, txt, cor=COR_ACENTO, fontsize=8)
    seta_v(ax, 9.45, 4.2, 4.0)
    seta_h(ax, cx + cw + 0.02, 8.18, 3.55)
    seta_h(ax, cx + cw + 0.02, 8.18, 2.45)
    seta_h(ax, cx + cw + 0.02, 8.18, 1.35)

    # Administrador (topo)
    caixa(ax, 3.85, 4.85, 3.3, 0.85, "ADMINISTRADOR", cor=COR_PRIM, fontsize=9, bold=True)
    caixa(ax, 3.85, 3.85, 3.3, 0.85, "Usuários · Turmas · Matérias\nGráficos · Auditoria", cor=COR_SEC, fontsize=8)
    seta_v(ax, 5.5, 3.85, cy + ch + 0.02)

    # App móvel (base)
    app = FancyBboxPatch(
        (1.2, 0.15),
        8.6,
        0.55,
        boxstyle="round,pad=0.02,rounding_size=0.06",
        facecolor="#e8eef5",
        edgecolor=COR_PRIM,
        linewidth=1.2,
        linestyle="--",
        zorder=2,
    )
    ax.add_patch(app)
    ax.text(
        5.5,
        0.42,
        "Aplicativo móvel React Native (Expo) — comunicação HTTP/JSON com a API",
        ha="center",
        va="center",
        fontsize=8.5,
        color=COR_TEXTO,
        zorder=3,
    )

    dest = OUT / "Figura2_Fluxo_UniCheck.png"
    fig.savefig(dest, bbox_inches="tight", facecolor="white", pad_inches=0.15)
    plt.close(fig)
    return dest


def main() -> None:
    f1 = gerar_figura1()
    f2 = gerar_figura2()
    print(f"Figura 1: {f1}")
    print(f"Figura 2: {f2}")


if __name__ == "__main__":
    main()

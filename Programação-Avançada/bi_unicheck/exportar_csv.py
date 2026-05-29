"""Exporta CSVs para Power BI / Excel a partir dos mesmos dados do BI."""
from pathlib import Path

from dados import carregar_datasets

OUT = Path(__file__).parent / "export"
OUT.mkdir(exist_ok=True)

pacote = carregar_datasets(recarregar=True)
pacote["df_final"].to_csv(OUT / "interacoes_omr.csv", index=False, encoding="utf-8-sig")
pacote["notas"].to_csv(OUT / "notas_alunos.csv", index=False, encoding="utf-8-sig")
pacote["df_prova"].to_csv(OUT / "questoes_prova.csv", index=False, encoding="utf-8-sig")
pacote["df_alunos"].to_csv(OUT / "alunos_turma.csv", index=False, encoding="utf-8-sig")
print(f"Exportado em: {OUT.resolve()}")

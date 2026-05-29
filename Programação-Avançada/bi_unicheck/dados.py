"""Camada de dados compartilhada — notebook e BI UniCheck."""
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
N_SIDNEI = 40
N_QUESTOES_PROVA = 50
SEED = 42

CORES = {
    "professor": "#1A4371",
    "aluno": "#7DB643",
    "admin": "#B22222",
    "accent": "#3949AB",
    "omr": "#00897B",
    "muted": "#757575",
}


def carregar_datasets(recarregar=False):
    """Monta DataFrames analíticos (simulação OMR turma Sidnei)."""
    cache_path = Path(__file__).parent / ".cache_dados.parquet"
    if cache_path.exists() and not recarregar:
        try:
            df_final = pd.read_parquet(cache_path)
            notas = pd.read_parquet(cache_path.parent / ".cache_notas.parquet")
            df_prova = pd.read_parquet(cache_path.parent / ".cache_prova.parquet")
            df_alunos = pd.read_parquet(cache_path.parent / ".cache_alunos.parquet")
            return _montar_pacote(df_final, notas, df_prova, df_alunos)
        except Exception:
            pass

    rng = np.random.default_rng(SEED)

    cols = ["id", "nome", "email", "tipo", "id_turma"]
    try:
        df_usuarios = pd.read_csv(
            DATA_DIR / "usuarios_completo.csv",
            sep=";",
            names=cols,
            header=None,
            engine="python",
            encoding="latin1",
        )
    except UnicodeDecodeError:
        df_usuarios = pd.read_csv(
            DATA_DIR / "usuarios_completo.csv",
            sep=";",
            names=cols,
            header=None,
            engine="python",
            encoding="utf-16",
        )

    df_materias = pd.read_csv(DATA_DIR / "materias_nomes.csv")
    df_turmas = pd.read_csv(DATA_DIR / "turmas.csv")

    ras = [f"261000{101 + i}" for i in range(N_SIDNEI)]
    df_alunos = pd.DataFrame(
        {
            "id": np.arange(9001, 9001 + N_SIDNEI),
            "nome": [f"Aluno Sidnei {i + 1:02d}" for i in range(N_SIDNEI)],
            "ra": ras,
            "turma_label": "Turma Sidnei — Estrutura de Dados",
            "materia_piloto": "Estrutura de Dados",
        }
    )

    df_pool = pd.read_csv(DATA_DIR / "questões_enem.csv")
    df_pool = df_pool[df_pool["id_questao"].astype(str) != "id_questao"].copy()
    df_pool["id_questao"] = pd.to_numeric(df_pool["id_questao"], errors="coerce")
    df_pool["id_materia"] = pd.to_numeric(df_pool["id_materia"], errors="coerce")
    df_pool = df_pool.dropna(subset=["id_questao", "id_materia"])

    df_prova = df_pool.sample(n=N_QUESTOES_PROVA, random_state=SEED).reset_index(drop=True)
    difs = (["Fácil"] * 17) + (["Média"] * 17) + (["Difícil"] * 16)
    rng.shuffle(difs)
    df_prova["dificuldade"] = difs

    logs = []
    for aid in df_alunos["id"]:
        habilidade = rng.normal(0.62, 0.12)
        for _, q in df_prova.iterrows():
            base = {"Fácil": 0.84, "Média": 0.58, "Difícil": 0.34}[q["dificuldade"]]
            prob = float(np.clip(base + (habilidade - 0.6), 0.08, 0.97))
            acertou = int(rng.random() < prob)
            omr_erro = rng.random() < 0.03
            omr_acertou = acertou if not omr_erro else 1 - acertou
            tempo = int(
                rng.integers(25, 140)
                if q["dificuldade"] != "Difícil"
                else rng.integers(90, 280)
            )
            logs.append(
                {
                    "id_aluno": int(aid),
                    "id_questao": int(q["id_questao"]),
                    "acertou_real": acertou,
                    "acertou_omr": omr_acertou,
                    "omr_erro_leitura": int(omr_erro),
                    "tempo_segundos": tempo,
                }
            )

    df_perf = pd.DataFrame(logs)
    df_final = (
        df_perf.merge(df_alunos, left_on="id_aluno", right_on="id")
        .merge(df_prova[["id_questao", "id_materia", "dificuldade"]], on="id_questao")
        .merge(df_materias, on="id_materia")
    )

    notas = df_final.groupby("id_aluno", as_index=False).agg(
        nome=("nome", "first"),
        acertos_omr=("acertou_omr", "sum"),
        acertos_real=("acertou_real", "sum"),
        erros_omr=("omr_erro_leitura", "sum"),
        tempo_medio=("tempo_segundos", "mean"),
    )
    notas["nota_omr"] = notas["acertos_omr"] / N_QUESTOES_PROVA * 10
    notas["nota_real"] = notas["acertos_real"] / N_QUESTOES_PROVA * 10
    notas["nota_pct"] = notas["nota_omr"] * 10
    notas = notas.merge(
        df_alunos[["id", "ra"]],
        left_on="id_aluno",
        right_on="id",
    ).drop(columns=["id"])
    notas["aprovado"] = notas["nota_pct"] >= 60
    notas["status"] = np.where(notas["aprovado"], "Acima da média", "Abaixo da média")

    try:
        df_final.to_parquet(cache_path, index=False)
        notas.to_parquet(cache_path.parent / ".cache_notas.parquet", index=False)
        df_prova.to_parquet(cache_path.parent / ".cache_prova.parquet", index=False)
        df_alunos.to_parquet(cache_path.parent / ".cache_alunos.parquet", index=False)
    except Exception:
        pass

    return _montar_pacote(df_final, notas, df_prova, df_alunos, df_usuarios, df_turmas, df_materias)


def _montar_pacote(df_final, notas, df_prova, df_alunos, df_usuarios=None, df_turmas=None, df_materias=None):
    meta = {
        "n_alunos": df_alunos["id"].nunique(),
        "n_questoes": df_prova["id_questao"].nunique(),
        "n_interacoes": len(df_final),
        "media_acertos_pct": df_final["acertou_omr"].mean() * 100,
        "media_nota": notas["nota_omr"].mean(),
        "taxa_erro_omr_pct": df_final["omr_erro_leitura"].mean() * 100,
        "aprovados": int(notas["aprovado"].sum()),
        "turma": "Turma Sidnei — Estrutura de Dados",
        "atualizado": "maio/2026",
    }
    return {
        "df_final": df_final,
        "notas": notas,
        "df_prova": df_prova,
        "df_alunos": df_alunos,
        "df_usuarios": df_usuarios,
        "df_turmas": df_turmas,
        "df_materias": df_materias,
        "meta": meta,
    }

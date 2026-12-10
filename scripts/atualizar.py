"""Atualiza os resultados da Mega-Sena e da Lotofácil e gera as estatísticas do site.

Uso:  python scripts/atualizar.py

- Baixa só os concursos que faltam em dados/<loteria>.csv (a primeira vez baixa tudo).
- Gera dados/<loteria>.json com frequência, atraso, números quentes e frios, pares/ímpares etc.
- Usa só a biblioteca padrão do Python, para rodar no GitHub Actions sem instalar nada.

Fonte: API pública do portal de loterias da Caixa (com um espelho público de reserva).
"""

from __future__ import annotations

import csv
import json
import sys
import time
import urllib.error
import urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

API = "https://servicebus2.caixa.gov.br/portaldeloterias/api/{loteria}/{concurso}"
ESPELHO = "https://loteriascaixa-api.herokuapp.com/api/{loteria}/{concurso}"
DADOS = Path(__file__).resolve().parent.parent / "dados"

LOTERIAS = {
    "megasena": {"nome": "Mega-Sena", "dezenas": 6, "maior": 60},
    "lotofacil": {"nome": "Lotofácil", "dezenas": 15, "maior": 25},
}

# Janela das estatísticas "recentes" (números quentes e frios do momento).
RECENTES = 100


def _baixar(url: str, tentativas: int) -> dict | None:
    pedido = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 AnalisaMega"})
    for i in range(tentativas):
        try:
            with urllib.request.urlopen(pedido, timeout=20) as resp:
                return json.load(resp)
        except urllib.error.HTTPError as erro:
            if erro.code in (403, 404):  # bloqueado ou inexistente: não adianta insistir
                return None
        except Exception:  # noqa: BLE001 - rede instável: tenta de novo
            pass
        time.sleep(1.5 * (i + 1))
    return None


def _do_espelho(j: dict) -> dict:
    """Converte a resposta do espelho para o formato da API da Caixa."""
    return {
        "numero": j["concurso"],
        "dataApuracao": j["data"],
        "listaDezenas": j["dezenas"],
        "acumulado": j.get("acumulou"),
        "numeroConcursoProximo": j.get("proximoConcurso"),
        "dataProximoConcurso": j.get("dataProximoConcurso"),
        "valorEstimadoProximoConcurso": j.get("valorEstimadoProximoConcurso"),
    }


# A Caixa costuma bloquear (403) servidores fora do Brasil, como os do GitHub Actions.
# Nesse caso, uso um espelho público e aberto da mesma API.
_caixa_bloqueada = False


def buscar(loteria: str, concurso: int | str = "", tentativas: int = 4) -> dict | None:
    global _caixa_bloqueada
    if not _caixa_bloqueada:
        j = _baixar(API.format(loteria=loteria, concurso=concurso), tentativas)
        if j:
            return j
        _caixa_bloqueada = True
        print("  (API da Caixa indisponível, usando o espelho)", file=sys.stderr)
    j = _baixar(ESPELHO.format(loteria=loteria, concurso=concurso or "latest"), tentativas)
    if j is None:
        print(f"  ! {loteria} {concurso}: sem resposta", file=sys.stderr)
        return None
    return _do_espelho(j)


def para_linha(j: dict) -> dict:
    dezenas = sorted(int(d) for d in j["listaDezenas"])
    return {"concurso": int(j["numero"]), "data": j["dataApuracao"], "dezenas": dezenas}


def ler_csv(caminho: Path) -> list[dict]:
    if not caminho.exists():
        return []
    with caminho.open(encoding="utf-8") as f:
        return [
            {
                "concurso": int(r["concurso"]),
                "data": r["data"],
                "dezenas": [int(x) for x in r["dezenas"].split("-")],
            }
            for r in csv.DictReader(f)
        ]


def gravar_csv(caminho: Path, sorteios: list[dict]) -> None:
    with caminho.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")  # igual em Windows e Linux
        w.writerow(["concurso", "data", "dezenas"])
        for s in sorteios:
            w.writerow([s["concurso"], s["data"], "-".join(f"{d:02d}" for d in s["dezenas"])])


def atualizar_sorteios(loteria: str) -> tuple[list[dict], dict]:
    caminho = DADOS / f"{loteria}.csv"
    sorteios = {s["concurso"]: s for s in ler_csv(caminho)}

    ultimo = buscar(loteria)
    if ultimo is None:
        raise SystemExit(f"Não foi possível consultar o último concurso da {loteria}.")
    # Se a fonte estiver atrasada em relação ao que já temos, não volta atrás.
    numero_ultimo = max(int(ultimo["numero"]), max(sorteios, default=0))

    faltando = [n for n in range(1, numero_ultimo + 1) if n not in sorteios]
    print(f"{loteria}: último concurso {numero_ultimo}, faltando {len(faltando)}")
    if faltando:
        # Poucos pedidos em paralelo, para não sobrecarregar a API pública.
        with ThreadPoolExecutor(max_workers=8) as ex:
            for j in ex.map(lambda n: buscar(loteria, n), faltando):
                if j and j.get("listaDezenas"):
                    s = para_linha(j)
                    sorteios[s["concurso"]] = s

    lista = [sorteios[n] for n in sorted(sorteios)]
    if len(lista) != numero_ultimo:
        # Não grava um histórico com buracos: na próxima execução tenta de novo.
        raise SystemExit(f"{loteria}: {numero_ultimo - len(lista)} concursos não vieram; tente de novo.")
    gravar_csv(caminho, lista)
    return lista, ultimo


def estatisticas(loteria: str, sorteios: list[dict], ultimo: dict) -> dict:
    cfg = LOTERIAS[loteria]
    numeros = range(1, cfg["maior"] + 1)
    total = len(sorteios)

    freq = Counter(d for s in sorteios for d in s["dezenas"])
    recentes = sorteios[-RECENTES:]
    freq_rec = Counter(d for s in recentes for d in s["dezenas"])

    ultima_vez: dict[int, int] = {}
    for s in sorteios:
        for d in s["dezenas"]:
            ultima_vez[d] = s["concurso"]
    n_ultimo = sorteios[-1]["concurso"]
    if int(ultimo["numero"]) < n_ultimo:
        # Fonte atrasada: os dados do próximo concurso estariam velhos.
        # Mantém os que já estavam salvos para este mesmo concurso, se houver.
        ultimo = {}
        try:
            antigo = json.loads((DADOS / f"{loteria}.json").read_text("utf-8"))["ultimo"]
            if antigo["concurso"] == n_ultimo:
                ultimo = {
                    "acumulado": antigo.get("acumulado"),
                    "numeroConcursoProximo": antigo.get("proximoConcurso"),
                    "dataProximoConcurso": antigo.get("dataProximo"),
                    "valorEstimadoProximoConcurso": antigo.get("estimativaProximo"),
                }
        except (OSError, ValueError, KeyError):
            pass

    esperado = total * cfg["dezenas"] / cfg["maior"]
    lista_numeros = [
        {
            "numero": n,
            "frequencia": freq[n],
            "percentual": round(freq[n] / total * 100, 2),
            "desvio": round((freq[n] - esperado) / esperado * 100, 1),
            "recentes": freq_rec[n],
            "ultimoConcurso": ultima_vez.get(n),
            "atraso": n_ultimo - ultima_vez.get(n, 0),
        }
        for n in numeros
    ]

    pares = Counter(sum(1 for d in s["dezenas"] if d % 2 == 0) for s in sorteios)
    somas = [sum(s["dezenas"]) for s in sorteios]

    return {
        "loteria": loteria,
        "nome": cfg["nome"],
        "dezenasPorJogo": cfg["dezenas"],
        "maiorNumero": cfg["maior"],
        "totalSorteios": total,
        "janelaRecentes": len(recentes),
        "atualizadoEm": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "ultimo": {
            "concurso": n_ultimo,
            "data": sorteios[-1]["data"],
            "dezenas": sorteios[-1]["dezenas"],
            "acumulado": bool(ultimo.get("acumulado")),
            "proximoConcurso": ultimo.get("numeroConcursoProximo"),
            "dataProximo": ultimo.get("dataProximoConcurso"),
            "estimativaProximo": ultimo.get("valorEstimadoProximoConcurso"),
        },
        "ultimosResultados": [
            {"concurso": s["concurso"], "data": s["data"], "dezenas": s["dezenas"]}
            for s in reversed(sorteios[-10:])
        ],
        "numeros": lista_numeros,
        "paresPorSorteio": {str(k): pares[k] for k in sorted(pares)},
        "somaMedia": round(sum(somas) / total, 1),
    }


def main() -> None:
    DADOS.mkdir(exist_ok=True)
    for loteria in LOTERIAS:
        sorteios, ultimo = atualizar_sorteios(loteria)
        stats = estatisticas(loteria, sorteios, ultimo)
        destino = DADOS / f"{loteria}.json"
        destino.write_text(json.dumps(stats, ensure_ascii=False, separators=(",", ":")), "utf-8")
        print(f"  {destino.name}: {stats['totalSorteios']} sorteios, último {stats['ultimo']['concurso']}")


if __name__ == "__main__":
    main()

# AnalisaMega

Estatísticas da **Mega-Sena** e da **Lotofácil**, atualizadas sozinhas todo dia com os resultados oficiais da Caixa.

🔗 **Site:** https://analisamega.vercel.app

## O que tem no site

- **Último resultado** com as dezenas, a data do próximo concurso e a estimativa do prêmio.
- **Volante em mapa de calor:** cada número colorido pela frequência de todos os tempos, dos últimos 100 sorteios ou pelo atraso. Clique em um número para ver os detalhes dele.
- **Rankings** dos mais sorteados, menos sorteados e mais atrasados.
- **Frequência de cada número** comparada ao esperado se todos saíssem igual.
- **Pares por sorteio**, soma média e os **10 últimos resultados**.
- **Gerador de jogos** com quatro estilos: equilibrado, quentes, frios e aleatório.
- Tema claro e escuro, funciona bem no celular, e o histórico completo pode ser baixado em CSV.

> As estatísticas mostram o passado. Cada sorteio é independente e nenhum número fica "devendo". O projeto tem fins estatísticos e educacionais.

## Como funciona

```
GitHub Actions (todo dia)
  └─ scripts/atualizar.py ── API de loterias da Caixa
        ├─ dados/megasena.csv   (histórico completo)
        ├─ dados/megasena.json  (estatísticas que o site lê)
        ├─ dados/lotofacil.csv
        └─ dados/lotofacil.json
  └─ commit se saiu sorteio novo ── a Vercel publica sozinha
```

- **`scripts/atualizar.py`** baixa só os concursos que faltam e recalcula tudo. Usa apenas a biblioteca padrão do Python.
- **`index.html`, `style.css`, `app.js`** formam o site: HTML, CSS e JavaScript puros, sem framework e sem biblioteca de gráficos.

## Rodar localmente

```bash
git clone https://github.com/ArthurLacerdaa/Mega-Analise.git
cd Mega-Analise
python scripts/atualizar.py      # opcional: traz os sorteios mais recentes
python -m http.server 8000       # abra http://localhost:8000
```

## Tecnologias

HTML, CSS e JavaScript · Python · GitHub Actions · Vercel

## Autor

Feito por [Arthur Lacerda](https://www.linkedin.com/in/arthurdlacerda/).

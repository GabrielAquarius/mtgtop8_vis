# mtgtop8_vis
Scrapping das últimas 2 semanas do site MTG Top 8 para o formato Pauper

## Dashboard (Observatório Pauper)

O front-end fica em `vis/` (HTML, CSS e JavaScript com D3). Os dados vêm dos arquivos gerados pelo `main.py`, que o Docker copia para `/data` dentro do servidor.

Para rodar com o Docker Desktop, na raiz do repositório:

```powershell
docker compose up --build
```

Depois abra <http://localhost:8080>. Ao alterar arquivos em `vis/` ou regerar os CSVs, rode o mesmo comando de novo para reconstruir a imagem.

Estrutura:

- `vis/index.html` — telas (home, visão geral, busca detalhada, glossário, detalhes)
- `vis/js/app.js` — navegação entre abas e montagem dos gráficos
- `vis/js/reativo.js` — estado compartilhado entre os gráficos (equivalente ao `mutable` do Observable)
- `vis/js/dados.js` — carregamento dos CSV/JSON
- `vis/js/graficos/` — gráficos portados dos notebooks do Observable

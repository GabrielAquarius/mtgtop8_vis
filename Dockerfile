# Servidor estático (nginx) para o dashboard em vis/.
# Build a partir da raiz do repositório para poder copiar os dados gerados pelo main.py.
FROM nginx:1.27-alpine

COPY docker/nginx.conf /etc/nginx/conf.d/default.conf

# Front-end (HTML, CSS, JS)
COPY vis/ /usr/share/nginx/html/

# Dados usados pelos gráficos
COPY meta_macro_pauper.json \
     tabela1_decks_pauper.csv \
     tabela2_cartas_por_jogador.csv \
     tabela4_estatisticas_arquetipos.csv \
     /usr/share/nginx/html/data/

EXPOSE 80

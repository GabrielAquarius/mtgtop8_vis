// Gerado a partir do notebook Observable e adaptado para rodar fora do Observable.
// `d3` vem do script global carregado no index.html.
// Referências a estado compartilhado usam objetos com `.value` (ver js/reativo.js).

// Agrega cartas_jogador por subarquétipo real (Decks_Playing / Total_Copies por carta)
export function estats_subarquetipo_real({ decks_pauper, estats_cartas, cartas_jogador }) {
  // 1. Descobre a grafia oficial (mais frequente) de cada Subarquétipo ignorando maiúsculas/minúsculas
  const contagemGrafias = new Map();
  for (const row of decks_pauper) {
    const raw = String(row.Sub_Archetype || row.Archetype || "").trim().replace(/\s+/g, " ");
    if (!raw) continue;
    const chaveLower = raw.toLowerCase();
    if (!contagemGrafias.has(chaveLower)) contagemGrafias.set(chaveLower, new Map());
    const mapa = contagemGrafias.get(chaveLower);
    mapa.set(raw, (mapa.get(raw) || 0) + 1);
  }

  // Guarda o nome vencedor (ex: "RG Ruby Storm" vence de "Rg Ruby Storm")
  const nomeCanonicoSub = new Map();
  for (const [chaveLower, mapa] of contagemGrafias.entries()) {
    const vencedor = Array.from(mapa.entries()).sort((a, b) => b[1] - a[1])[0][0];
    nomeCanonicoSub.set(chaveLower, vencedor);
  }

  // 2. Mapeia cada coluna "Player | Event | Date" -> Sub_Archetype padronizado e Macro_Archetype
  const mapaColunaParaDeck = new Map();

  for (const row of decks_pauper) {
    const player = String(row.Player || "").trim();
    const event = String(row.Event || "").trim();
    const date = String(row.Date || "").trim();
    const rawSub = String(row.Sub_Archetype || row.Archetype || "").trim().replace(/\s+/g, " ");
    const macro = String(row.Macro_Archetype || "OUTROS").trim().toUpperCase();

    if (!rawSub) continue;

    const subPadronizado = nomeCanonicoSub.get(rawSub.toLowerCase()) || rawSub;
    const info = { sub: subPadronizado, macro, playerId: row.Player_ID };

    const chaveCompleta = `${player} | ${event} | ${date}`;
    mapaColunaParaDeck.set(chaveCompleta, info);
    mapaColunaParaDeck.set(chaveCompleta.toLowerCase(), info); // Fallback case-insensitive na coluna

    if (row.Player_ID) mapaColunaParaDeck.set(String(row.Player_ID).trim(), info);
  }

  // (Opcional) Puxa a Category de estats_cartas por Card
  const mapaCategoriaCarta = new Map();
  if (typeof estats_cartas !== "undefined") {
    for (const c of estats_cartas) {
      if (c.Card && c.Category) mapaCategoriaCarta.set(c.Card, c.Category);
    }
  }

  // 3. Descobre todas as colunas de listas na tabela cartas_jogador
  const todasColunas = Object.keys(cartas_jogador[0] || {}).filter(
    col => col !== "Card_ID" && col !== "Card"
  );

  // 4. Agrega os dados reais com os nomes já unificados
  const agregado = new Map();
  let colunasSemMatch = 0;

  for (const col of todasColunas) {
    const colLimpa = col.trim();
    if (!mapaColunaParaDeck.has(colLimpa) && !mapaColunaParaDeck.has(colLimpa.toLowerCase())) {
      colunasSemMatch++;
    }
  }

  for (const linhaCarta of cartas_jogador) {
    const card = linhaCarta.Card;
    if (!card) continue;

    for (const col of todasColunas) {
      const qtdCopias = Number(linhaCarta[col]) || 0;
      if (qtdCopias <= 0) continue;

      const colLimpa = col.trim();
      const infoDeck = mapaColunaParaDeck.get(colLimpa) || mapaColunaParaDeck.get(colLimpa.toLowerCase());
      if (!infoDeck) continue;

      const chavePar = `${card}___${infoDeck.sub}`;
      if (!agregado.has(chavePar)) {
        agregado.set(chavePar, {
          Card_ID: linhaCarta.Card_ID,
          Card: card,
          Sub_Archetype: infoDeck.sub,
          Macro_Archetype: infoDeck.macro,
          Category: mapaCategoriaCarta.get(card) || "",
          Decks_Playing: 0,
          Total_Copies: 0
        });
      }

      const registro = agregado.get(chavePar);
      registro.Decks_Playing += 1;
      registro.Total_Copies += qtdCopias;
    }
  }

  const dados = Array.from(agregado.values());
  dados.diagnostico = {
    totalColunasListas: todasColunas.length,
    colunasSemMatch: colunasSemMatch,
    paresUnicosGerados: dados.length,
    variacoesUnificadas: Array.from(contagemGrafias.entries())
      .filter(([_, mapa]) => mapa.size > 1)
      .map(([_, mapa]) => Object.fromEntries(mapa))
  };

  return dados;
}

// Nós e links da rede de sinergia
export function dadosRedeBase({ decks_pauper, estats_cartas, estats_subarquetipo_real }) {
  const colorsMacro = {
    CONTROL: "#648FFF",
    COMBO: "#13C276",
    AGGRO: "#DC267F"
  };

  // --- PARÂMETROS DA REDE ---
  const MIN_DECKS_PRESETS = 3;      // Presets (Aggro/Control/Combo) só mostram decks com >= 3 listas para evitar poluição
  const MIN_PCT_PRESENCA = 65;      // Cartas núcleo (>= 65% das listas do deck)
  const MAX_CARTAS_POR_DECK = 6;    // Máximo de 6 cartas-chave puxadas por cada deck
  const IGNORAR_TERRENOS = true;    // Remove terrenos para focar em mágicas/criaturas

  // 1. Conta o total REAL de listas por Subarquétipo padronizado usando decks_pauper
  const contagemGrafias = new Map();
  for (const row of decks_pauper) {
    const raw = String(row.Sub_Archetype || row.Archetype || "").trim().replace(/\s+/g, " ");
    if (!raw) continue;
    const lower = raw.toLowerCase();
    if (!contagemGrafias.has(lower)) contagemGrafias.set(lower, new Map());
    const mapa = contagemGrafias.get(lower);
    mapa.set(raw, (mapa.get(raw) || 0) + 1);
  }

  const nomeCanonicoSub = new Map();
  for (const [lower, mapa] of contagemGrafias.entries()) {
    const vencedor = Array.from(mapa.entries()).sort((a, b) => b[1] - a[1])[0][0];
    nomeCanonicoSub.set(lower, vencedor);
  }

  const totalDecksPorSub = new Map();
  const macroPorSub = new Map();

  for (const row of decks_pauper) {
    const raw = String(row.Sub_Archetype || row.Archetype || "").trim().replace(/\s+/g, " ");
    if (!raw) continue;
    const sub = nomeCanonicoSub.get(raw.toLowerCase()) || raw;
    totalDecksPorSub.set(sub, (totalDecksPorSub.get(sub) || 0) + 1);
    if (row.Macro_Archetype) {
      macroPorSub.set(sub, String(row.Macro_Archetype).toUpperCase());
    }
  }

  // 2. Proporção Main vs Side vinda de estats_cartas
  const ratioMainSidePorCarta = new Map();
  if (typeof estats_cartas !== "undefined") {
    const aggCarta = d3.rollups(
      estats_cartas,
      v => {
        const total = d3.sum(v, d => Number(d.Total_Decks_Playing) || 0);
        const main = d3.sum(v, d => (Number(d.Only_Main_Decks) || 0) + (Number(d.Split_Decks) || 0));
        const side = d3.sum(v, d => (Number(d.Only_Side_Decks) || 0) + (Number(d.Split_Decks) || 0));
        return {
          ratioMain: total > 0 ? Math.min(1, main / total) : 1,
          ratioSide: total > 0 ? Math.min(1, side / total) : 0
        };
      },
      d => d.Card
    );
    for (const [card, ratios] of aggCarta) {
      ratioMainSidePorCarta.set(card, ratios);
    }
  }

  // 3. Constrói TODOS os subarquétipos (incluindo micro-arquétipos com 1–2 listas como Hot Dogs)
  const subarquetiposAtivos = new Set(estats_subarquetipo_real.map(d => d.Sub_Archetype).filter(Boolean));
  const nodesDecks = Array.from(subarquetiposAtivos)
    .map(nome => {
      const tamanho = totalDecksPorSub.get(nome) || 1;
      return {
        id: `deck__${nome}`,
        nome,
        tipo: "deck",
        macro: macroPorSub.get(nome) || "AGGRO",
        tamanho,
        elegivelPreset: tamanho >= MIN_DECKS_PRESETS // Flag usada nos botões Aggro/Control/Combo
      };
    })
    .sort((a, b) => b.tamanho - a.tamanho);

  const top12GeralNomes = new Set(nodesDecks.slice(0, 12).map(d => d.nome));
  const deckInfoMap = new Map(nodesDecks.map(d => [d.nome, d]));

  // 4. Agrupa candidatos por subarquétipo e seleciona as Top N cartas-chave
  const links = [];
  const cartasIncluidas = new Map();

  const porDeck = d3.group(
    estats_subarquetipo_real.filter(r => deckInfoMap.has(r.Sub_Archetype)),
    r => r.Sub_Archetype
  );

  for (const [deckNome, registros] of porDeck.entries()) {
    const deckInfo = deckInfoMap.get(deckNome);
    const totalDeck = deckInfo.tamanho;

    const candidatas = registros
      .filter(row => {
        if (!row.Card) return false;
        const cat = String(row.Category || "").toUpperCase();
        if (IGNORAR_TERRENOS && (cat.includes("LAND") || ["Island", "Mountain", "Swamp", "Forest", "Plains"].includes(row.Card))) {
          return false;
        }
        const peso = Number(row.Decks_Playing) || 0;
        const pct = (peso / totalDeck) * 100;
        return pct >= MIN_PCT_PRESENCA;
      })
      .map(row => {
        const peso = Number(row.Decks_Playing) || 0;
        const pct = Math.min(100, Math.round((peso / totalDeck) * 100));
        const mediaTotal = peso > 0 ? (Number(row.Total_Copies) || 0) / peso : 0;
        return { row, peso, pct, mediaTotal };
      })
      .sort((a, b) => b.pct - a.pct || b.mediaTotal - a.mediaTotal)
      .slice(0, MAX_CARTAS_POR_DECK);

    for (const { row, peso, pct, mediaTotal } of candidatas) {
      const cardNome = row.Card;
      const ratios = ratioMainSidePorCarta.get(cardNome) || { ratioMain: 1, ratioSide: 0 };

      links.push({
        source: deckInfo.id,
        target: `card__${cardNome}`,
        deckNome,
        cardNome,
        macroDeck: deckInfo.macro,
        peso,
        totalDeck,
        pct,
        avgMain: mediaTotal * ratios.ratioMain,
        avgSide: mediaTotal * ratios.ratioSide,
        categoria: row.Category || ""
      });

      if (!cartasIncluidas.has(cardNome)) {
        cartasIncluidas.set(cardNome, {
          id: `card__${cardNome}`,
          nome: cardNome,
          tipo: "card",
          imagemUrl: `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(cardNome)}&format=image&version=normal`
        });
      }
    }
  }

  const decksComLink = new Set(links.map(l => l.deckNome));
  const nodes = [
    ...nodesDecks.filter(d => decksComLink.has(d.nome)),
    ...Array.from(cartasIncluidas.values())
  ];

  return {
    nodes,
    links,
    top12GeralNomes,
    colorsMacro
  };
}

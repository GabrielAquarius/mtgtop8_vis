// Gerado a partir do notebook Observable e adaptado para rodar fora do Observable.
// `d3` vem do script global carregado no index.html.
// Referências a estado compartilhado usam objetos com `.value` (ver js/reativo.js).

// KPIs por macro-arquétipo (clicáveis, sincronizam o treemap)
export function cardsKpi({ meta_macro, dadosFiltradosDecks, decks_pauper, decksSelecionados, temFiltro, treemapNode }) {
  // 1. Mesma paleta de cores do Treemap e do Gráfico de Barras
  const colors = {
    TOTAL: "#2d3748",
    CONTROL: "#648FFF",
    COMBO: "#13C276",
    AGGRO: "#DC267F"
  };

  // 2. Mapeia cada deck para seu Macro Arquétipo usando meta_macro
  const deckParaMacro = new Map();
  const decksPorMacro = { AGGRO: [], CONTROL: [], COMBO: [] };

  for (const [macro, decks] of Object.entries(meta_macro)) {
    for (const [deck] of decks) {
      deckParaMacro.set(deck, macro);
      if (decksPorMacro[macro]) decksPorMacro[macro].push(deck);
    }
  }

  const totais = { TOTAL: dadosFiltradosDecks.length, AGGRO: 0, CONTROL: 0, COMBO: 0 };

  for (const d of decks_pauper) {
    const macro = deckParaMacro.get(d["Archetype"]);
    if (macro && totais[macro] !== undefined) {
      totais[macro]++;
    }
  }

  // Calcula os totais atualmente filtrados (para mostrar um subtítulo dinâmico)
  const filtrados = { TOTAL: dadosFiltradosDecks.length, AGGRO: 0, CONTROL: 0, COMBO: 0 };
  for (const d of dadosFiltradosDecks) {
    const macro = deckParaMacro.get(d["Archetype"]);
    if (macro && filtrados[macro] !== undefined) {
      filtrados[macro]++;
    }
  }

  const dadosCards = [
    { id: "TOTAL", titulo: "Total de Decks", total: totais.TOTAL, atual: filtrados.TOTAL, cor: colors.TOTAL },
    { id: "AGGRO", titulo: "Decks Aggro", total: totais.AGGRO, atual: filtrados.AGGRO, cor: colors.AGGRO },
    { id: "CONTROL", titulo: "Decks Control", total: totais.CONTROL, atual: filtrados.CONTROL, cor: colors.CONTROL },
    { id: "COMBO", titulo: "Decks Combo", total: totais.COMBO, atual: filtrados.COMBO, cor: colors.COMBO }
  ];

  // 4. Container em Grid responsivo com D3
  const container = d3.create("div")
    .style("display", "grid")
    .style("grid-template-columns", "repeat(auto-fit, minmax(150px, 1fr))")
    .style("gap", "12px")
    .style("font-family", "sans-serif")
    .style("margin-bottom", "16px");

  // Verifica qual categoria está 100% selecionada no momento
  const setAtual = new Set(decksSelecionados);
  const macroAtivo = ["AGGRO", "CONTROL", "COMBO"].find(m =>
    decksPorMacro[m].length > 0 &&
    decksPorMacro[m].every(deck => setAtual.has(deck)) &&
    setAtual.size === decksPorMacro[m].length
  ) || (!temFiltro ? "TOTAL" : null);

  // 5. Criação dos Cards
  const cards = container.selectAll(".kpi-card")
    .data(dadosCards)
    .join("div")
    .attr("class", "kpi-card")
    .style("background", "#ffffff")
    .style("border", d => macroAtivo === d.id ? `2px solid ${d.cor}` : "1px solid #e2e8f0")
    .style("border-left", d => `5px solid ${d.cor}`)
    .style("border-radius", "8px")
    .style("padding", "14px 16px")
    .style("box-shadow", "0 1px 3px rgba(0,0,0,0.06)")
    .style("cursor", "pointer")
    .style("transition", "transform 0.15s ease, box-shadow 0.15s ease")
    .style("user-select", "none");

  // Efeito interativo de Hover
  cards
    .on("mouseenter", function() {
      d3.select(this)
        .style("transform", "translateY(-2px)")
        .style("box-shadow", "0 4px 8px rgba(0,0,0,0.1)");
    })
    .on("mouseleave", function() {
      d3.select(this)
        .style("transform", "translateY(0)")
        .style("box-shadow", "0 1px 3px rgba(0,0,0,0.06)");
    });

  // Título do Card
  cards.append("div")
    .style("font-size", "12px")
    .style("font-weight", "600")
    .style("color", "#64748b")
    .style("text-transform", "uppercase")
    .style("letter-spacing", "0.03em")
    .text(d => d.titulo);

  // Número Principal (Total ou Filtrado)
  cards.append("div")
    .style("font-size", "26px")
    .style("font-weight", "bold")
    .style("color", d => d.cor)
    .style("margin-top", "4px")
    .text(d => temFiltro ? d.atual.toLocaleString("pt-BR") : d.total.toLocaleString("pt-BR"));

  // Subtítulo dinâmico (mostra a porcentagem ou o comparativo quando filtrado)
  cards.append("div")
    .style("font-size", "11px")
    .style("color", "#94a3b8")
    .style("margin-top", "4px")
    .text(d => {
      if (d.id === "TOTAL") {
        return temFiltro ? `de ${d.total.toLocaleString("pt-BR")} no total (clique p/ limpar)` : "100% do metagame";
      }
      const pct = totais.TOTAL > 0 ? ((d.total / totais.TOTAL) * 100).toFixed(1).replace(".", ",") : "0,0";
      return temFiltro
        ? `${d.atual} selecionados (total: ${d.total})`
        : `${pct}% do total`;
    });

  // 6. Interatividade de Clique: Sincroniza com o filtro do Treemap!
  cards.on("click", (event, d) => {
    const viewTreemap = treemapNode;
    const proximaSelecao = (d.id === "TOTAL" || macroAtivo === d.id)
      ? []
      : [...decksPorMacro[d.id]];

    if (viewTreemap.sincronizarVisual) {
      // Atualiza o visual do Treemap (opacidade/bordas) E dispara o filtro global
      viewTreemap.sincronizarVisual(proximaSelecao);
    } else {
      viewTreemap.value = proximaSelecao;
      viewTreemap.dispatchEvent(new CustomEvent("input", { bubbles: true }));
    }
  });

  const node = container.node();
  node.value = macroAtivo;
  return node;
}

// Treemap do metagame: seleção de decks (node.value = lista selecionada)
export function treemapMetagame({ meta_macro }) {
  const width = 600;
  const height = 400;

  const colors = {
    CONTROL: "#648FFF",
    AGGRO: "#DC267F",
    COMBO: "#13C276"
  };

  const hierarchy = {
    name: "Metagame",
    children: Object.entries(meta_macro).map(([category, decks]) => ({
      name: category,
      children: decks.map(([deck, percentage]) => ({
        name: deck,
        value: parseFloat(percentage.replace("%", "")),
        percentage
      }))
    }))
  };

  const root = d3.hierarchy(hierarchy)
    .sum(d => d.value || 0)
    .sort((a, b) => b.value - a.value);

  d3.treemap()
    .size([width, height])
    .paddingOuter(4)
    .paddingInner(3)
    .paddingTop(d => d.depth === 1 ? 27 : 0)
    (root);

  const svg = d3.create("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .style("width", "100%")
    .style("height", "auto")
    .style("font-family", "sans-serif")
    .style("user-select", "none");

  // Conjunto que guarda os decks selecionados
  const selecionados = new Set();

  // --- GRUPOS DAS MACRO CATEGORIAS ---
  const groups = svg.selectAll(".category")
    .data(root.children)
    .join("g")
    .attr("class", "category");

  groups.append("rect")
    .attr("x", d => d.x0)
    .attr("y", d => d.y0)
    .attr("width", d => d.x1 - d.x0)
    .attr("height", d => d.y1 - d.y0)
    .attr("fill", "none")
    .attr("stroke", d => colors[d.data.name])
    .attr("stroke-width", 2)
    .attr("rx", 3);

  // Título da categoria (também clicável para selecionar todo o grupo)
  groups.append("text")
    .attr("x", d => d.x0 + 8)
    .attr("y", d => d.y0 + 19)
    .attr("font-size", 15)
    .attr("font-weight", "bold")
    .attr("fill", d => colors[d.data.name])
    .style("cursor", "pointer")
    .text(d => d.data.name)
    .on("click", (event, d) => {
      event.stopPropagation();
      const decksDaCategoria = d.leaves().map(leaf => leaf.data.name);
      const todosJaSelecionados = decksDaCategoria.every(nome => selecionados.has(nome));

      if (todosJaSelecionados) {
        decksDaCategoria.forEach(nome => selecionados.delete(nome));
      } else {
        decksDaCategoria.forEach(nome => selecionados.add(nome));
      }
      atualizarEstado();
    })
    .append("title")
    .text(d => `Clique para selecionar/desmarcar todos os decks ${d.data.name}`);

  // --- FOLHAS (DECKS) ---
  const leaves = svg.selectAll(".deck")
    .data(root.leaves())
    .join("g")
    .attr("class", "deck")
    .style("cursor", "pointer");

  const rects = leaves.append("rect")
    .attr("x", d => d.x0)
    .attr("y", d => d.y0)
    .attr("width", d => d.x1 - d.x0)
    .attr("height", d => d.y1 - d.y0)
    .attr("rx", 3)
    .attr("fill", d => colors[d.parent.data.name])
    .attr("fill-opacity", 0.8)
    .attr("stroke", "white")
    .attr("stroke-width", 1);

  // Rótulos com truncamento (...) e porcentagem via foreignObject
  const labels = leaves.filter(d => (d.x1 - d.x0) > 28 && (d.y1 - d.y0) > 18)
    .append("foreignObject")
    .attr("x", d => d.x0)
    .attr("y", d => d.y0)
    .attr("width", d => d.x1 - d.x0)
    .attr("height", d => d.y1 - d.y0)
    .style("pointer-events", "none");

  labels.append("xhtml:div")
    .style("box-sizing", "border-box")
    .style("width", "100%")
    .style("height", "100%")
    .style("padding", "3px 5px")
    .style("color", "white")
    .style("display", "flex")
    .style("flex-direction", "column")
    .style("justify-content", "flex-start")
    .style("overflow", "hidden")
    .html(d => {
      const w = d.x1 - d.x0;
      const h = d.y1 - d.y0;
      const mostrarPorcentagem = h > 34 && w > 35;

      return `
        <div style="
          font-size: 11px;
          font-weight: 600;
          line-height: 1.2;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        ">${d.data.name}</div>
        ${mostrarPorcentagem ? `
          <div style="
            font-size: 10px;
            opacity: 0.9;
            margin-top: 2px;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          ">${d.data.percentage}</div>
        ` : ""}
      `;
    });

  // Tooltips completos (garante leitura mesmo nos quadrados minúsculos)
  leaves.append("title")
    .text(d =>
      `${d.data.name} (${d.data.percentage})\n` +
      `Categoria: ${d.parent.data.name}\n` +
      `Clique para adicionar ou remover do filtro`
    );

  // Atualiza visual e notifica o Observable
  function atualizarEstado() {
    const temFiltro = selecionados.size > 0;

    rects
      .attr("fill-opacity", d => !temFiltro || selecionados.has(d.data.name) ? 0.85 : 0.25)
      // .attr("stroke", d => selecionados.has(d.data.name) ? "#111" : "white")
      .attr("stroke", d => selecionados.has(d.data.name)
        ? d3.color(colors[d.parent.data.name]).darker(1.2) // Tom mais escuro da mesma cor
        : "white"
      )
      .attr("stroke-width", d => selecionados.has(d.data.name) ? 2 : 1);

    const node = svg.node();
    node.value = Array.from(selecionados);
    node.dispatchEvent(new CustomEvent("input", { bubbles: true }));
  }

  // Clique em um deck individual
  leaves.on("click", (event, d) => {
    event.stopPropagation();

    // Verifica se a categoria inteira desse deck está selecionada no momento (ex: veio de um Card)
    const decksDaCategoria = d.parent.leaves().map(leaf => leaf.data.name);
    const categoriaInteiraSelecionada =
      decksDaCategoria.length > 1 &&
      selecionados.size === decksDaCategoria.length &&
      decksDaCategoria.every(nome => selecionados.has(nome));

    if (categoriaInteiraSelecionada) {
      // Se veio do filtro de macro-categoria, isola APENAS o deck clicado (drill-down)
      selecionados.clear();
      selecionados.add(d.data.name);
    } else if (selecionados.has(d.data.name)) {
      // Comportamento normal: remove se já estava selecionado individualmente
      selecionados.delete(d.data.name);
    } else {
      // Comportamento normal: adiciona à seleção
      selecionados.add(d.data.name);
    }

    atualizarEstado();
  });

  const node = svg.node();
  node.value = [];

  node.sincronizarVisual = (novosDecks) => {
    selecionados.clear();
    novosDecks.forEach(d => selecionados.add(d));
    atualizarEstado();
  };

  return node;
}

// Top 5 subarquétipos no recorte
export function graficoTop5Subarquetipos({ meta_macro, dadosFiltradosDecks, temFiltro, decksSelecionados }) {
  const colors = {
    CONTROL: "#648FFF",
    AGGRO: "#DC267F",
    COMBO: "#13C276"
  };

  const deckParaMacro = new Map();
  for (const [macro, decks] of Object.entries(meta_macro)) {
    for (const [deck] of decks) {
      deckParaMacro.set(deck, macro);
    }
  }

  const totalRegistros = dadosFiltradosDecks.length;

  // Agrupa por subarquétipo e calcula contagem e porcentagem
const top5 = d3.rollups(
      dadosFiltradosDecks,
      v => {
        // Pega o deck pai da primeira linha do grupo para identificar o macro
        // (Ajuste "Arquétipo" para o nome da coluna da tabela1 que liga com o Treemap)
        const deckPai = v[0]["Archetype"];
        const macro = deckParaMacro.get(deckPai) || "OUTRO";

        return {
          contagem: v.length,
          porcentagem: totalRegistros > 0 ? (v.length / totalRegistros) * 100 : 0,
          macro
        };
      },
      d => d["Sub_Archetype"] // <-- Mantenha o nome exato da coluna de subarquétipo
    )
    .map(([Sub_Archetype, metricas]) => ({
      Sub_Archetype,
      contagem: metricas.contagem,
      porcentagem: metricas.porcentagem,
      macro: metricas.macro
    }))
    .sort((a, b) => b.porcentagem - a.porcentagem)
    .slice(0, 5);
  // const top5 = d3.rollups(
  //     dadosFiltradosDecks,
  //     v => ({
  //       contagem: v.length,
  //       porcentagem: totalRegistros > 0 ? (v.length / totalRegistros) * 100 : 0
  //     }),
  //     d => d.Sub_Archetype
  //   )
  //   .map(([Sub_Archetype, metricas]) => ({
  //     Sub_Archetype,
  //     contagem: metricas.contagem,
  //     porcentagem: metricas.porcentagem
  //   }))
  //   .sort((a, b) => b.porcentagem - a.porcentagem)
  //   .slice(0, 5);

  // Configuração de layout do SVG
  const width = 640;
  const barHeight = 38;
  const margin = { top: 45, right: 65, bottom: 48, left: 170 };
  const height = Math.max(top5.length, 1) * barHeight + margin.top + margin.bottom;

  const svg = d3.create("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .style("width", "100%")
    .style("height", "auto")
    .style("font-family", "sans-serif");

  // Título dinâmico
  const titulo = !temFiltro
    ? "Top 5 Subarquétipos Mais Utilizados (Geral)"
    : decksSelecionados.length === 1
      ? `Top 5 Subarquétipos — ${decksSelecionados[0]}`
      : `Top 5 Subarquétipos (${decksSelecionados.length} arquétipos selecionados)`;

  svg.append("text")
    .attr("x", 0)
    .attr("y", 22)
    .attr("font-size", "15px")
    .attr("font-weight", "bold")
    .attr("fill", "#1a202c")
    .text(titulo);

  if (top5.length === 0) {
    svg.append("text")
      .attr("x", 0)
      .attr("y", 55)
      .attr("font-size", "13px")
      .attr("fill", "#718096")
      .text("Nenhum dado encontrado para o filtro selecionado.");
    return svg.node();
  }

  // Escalas
  const x = d3.scaleLinear()
    .domain([0, d3.max(top5, d => d.porcentagem) || 1])
    .range([margin.left, width - margin.right]);

  const y = d3.scaleBand()
    .domain(top5.map(d => d.Sub_Archetype))
    .range([margin.top, height - margin.bottom])
    .padding(0.28);

  // Barras
  svg.append("g")
    .selectAll("rect")
    .data(top5)
    .join("rect")
    .attr("x", margin.left)
    .attr("y", d => y(d.Sub_Archetype))
    .attr("width", d => Math.max(2, x(d.porcentagem) - margin.left))
    .attr("height", y.bandwidth())
    .attr("rx", 4)
    .attr("fill", d => colors[d.macro] || "#718096") // Aplica azul, rosa ou verde
    .attr("fill-opacity", 0.85) // Mesma opacidade suave do Treemap
    .append("title")
    .text(d => `${d.Sub_Archetype} (${d.macro}): ${d.porcentagem.toFixed(1)}% (${d.contagem} decks)`);

  svg.append("g")
    .selectAll("text")
    .data(top5)
    .join("text")
    .attr("x", d => x(d.porcentagem) + 8)
    .attr("y", d => y(d.Sub_Archetype) + y.bandwidth() / 2)
    .attr("dy", "0.35em")
    .attr("font-size", "12px")
    .attr("font-weight", "600")
    .attr("fill", "#2d3748")
    .text(d => `${d.porcentagem.toFixed(1).replace(".", ",")}%`);

  // 9. Eixo Y
  svg.append("g")
    .attr("transform", `translate(${margin.left}, 0)`)
    .call(d3.axisLeft(y).tickSizeOuter(0))
    .call(g => {
      g.select(".domain").attr("stroke", "#cbd5e0");
      g.selectAll(".tick line").attr("stroke", "#cbd5e0");
      g.selectAll("text")
        .attr("font-size", "12px")
        .attr("fill", "#2d3748");
    });

  return svg.node();
}

// Top 10 cartas no recorte (tooltip com imagem do Scryfall)
export function graficoTop10Cartas({ meta_macro, decksSelecionados, temFiltro, dadosFiltradosCartas }) {
  // 1. Paleta de cores padronizada
  const colors = {
    GERAL: "#00A087",
    CONTROL: "#648FFF",
    COMBO: "#13C276",
    AGGRO: "#DC267F"
  };

  // Dicionário de tradução das categorias de cartas
  const mapaCategoria = {
    CREATURES: "Criatura",
    CREATURE: "Criatura",
    LANDS: "Terreno",
    LAND: "Terreno",
    "OTHER SPELLS": "Mágica / Artefato",
    INSTANTS: "Mágica Instantânea",
    INSTANT: "Mágica Instantânea",
    SORCERIES: "Feitiço",
    SORCERY: "Feitiço",
    ARTIFACTS: "Artefato",
    ARTIFACT: "Artefato",
    ENCHANTMENTS: "Encantamento",
    ENCHANTMENT: "Encantamento",
    PLANESWALKERS: "Planeswalker",
    PLANESWALKER: "Planeswalker",
    REMOVAL: "Remoção"
  };

  function traduzirCategoria(cat) {
    const chave = String(cat || "").trim().toUpperCase();
    return mapaCategoria[chave] || cat || "N/A";
  }
  const deckParaMacro = new Map();
  for (const [macro, decks] of Object.entries(meta_macro)) {
    for (const [deck] of decks) {
      deckParaMacro.set(deck, macro);
    }
  }

  const macrosAtivos = new Set(
    decksSelecionados.map(deck => deckParaMacro.get(deck)).filter(Boolean)
  );
  const corBarra = (temFiltro && macrosAtivos.size === 1)
    ? colors[[...macrosAtivos][0]]
    : colors.GERAL;

  const terrenosBasicos = new Set([
    "Plains", "Island", "Swamp", "Mountain", "Forest", "Wastes"
  ]);

  // 2. Total de decks únicos no recorte atual
  const decksPorArquetipo = new Map();
  for (const d of dadosFiltradosCartas) {
    if (!decksPorArquetipo.has(d.Archetype)) {
      decksPorArquetipo.set(d.Archetype, Number(d.Total_Decks_Archetype) || 0);
    }
  }
  const totalDecksRecorte = d3.sum(decksPorArquetipo.values());

  // 3. Agrupa por Card
  const top10 = d3.rollups(
      dadosFiltradosCartas,
      v => {
        const decksUsando = d3.sum(v, d => Number(d.Total_Decks_Playing) || 0);
        const presencaPct = totalDecksRecorte > 0 ? (decksUsando / totalDecksRecorte) * 100 : 0;
        const categoria = v[0]?.Category || "N/A";
        return { decksUsando, presencaPct, categoria };
      },
      d => d.Card
    )
    .map(([carta, metricas]) => ({
      carta,
      decksUsando: metricas.decksUsando,
      presencaPct: metricas.presencaPct,
      categoria: metricas.categoria,
      imagemUrl: `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(carta)}&format=image&version=normal`
    }))
    .filter(d => d.carta && d.decksUsando > 0 && !terrenosBasicos.has(d.carta))
    .sort((a, b) => b.decksUsando - a.decksUsando)
    .slice(0, 10);

  // 4. Container principal + Tooltip Flutuante HTML
  const wrapper = d3.create("div")
    .style("position", "relative")
    .style("font-family", "sans-serif");

  const tooltip = wrapper.append("div")
    .style("position", "fixed")
    .style("pointer-events", "none") // Evita que o mouse trave ao encostar na imagem
    .style("opacity", 0)
    .style("z-index", 9999)
    .style("background", "#DDDDDF")
    .style("color", "black")
    .style("padding", "8px")
    .style("border-radius", "10px")
    .style("box-shadow", "0 12px 28px rgba(0, 0, 0, 0.35)")
    .style("transition", "opacity 0.12s ease")
    .style("width", "210px");

  const tooltipImg = tooltip.append("img")
    .style("width", "100%")
    .style("height", "auto")
    .style("border-radius", "7px")
    .style("display", "block")
    .style("background", "#2d3748");

  const tooltipInfo = tooltip.append("div")
    .style("margin-top", "6px")
    .style("font-size", "12px")
    .style("line-height", "1.35")
    .style("text-align", "center");

  // 5. Dimensões do SVG
  const width = 680;
  const barHeight = 35;
  const margin = { top: 45, right: 115, bottom: 48, left: 195 };
  const height = Math.max(top10.length, 1) * barHeight + margin.top + margin.bottom;

  const svg = wrapper.append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .style("width", "100%")
    .style("height", "auto");

  const titulo = !temFiltro
    ? "Top 10 Cartas Mais Utilizadas (Geral)"
    : decksSelecionados.length === 1
      ? `Top 10 Cartas — ${decksSelecionados[0]}`
      : `Top 10 Cartas (${decksSelecionados.length} arquétipos selecionados)`;

  svg.append("text")
    .attr("x", 0)
    .attr("y", 22)
    .attr("font-size", "15px")
    .attr("font-weight", "bold")
    .attr("fill", "#1a202c")
    .text(titulo);

  if (top10.length === 0) {
    svg.append("text")
      .attr("x", 0)
      .attr("y", 55)
      .attr("font-size", "13px")
      .attr("fill", "#718096")
      .text("Nenhuma carta encontrada para o filtro selecionado.");
    return wrapper.node();
  }

  // 6. Escalas X e Y
  const x = d3.scaleLinear()
    .domain([0, d3.max(top10, d => d.decksUsando) || 1])
    .nice()
    .range([margin.left, width - margin.right]);

  const y = d3.scaleBand()
    .domain(top10.map(d => d.carta))
    .range([margin.top, height - margin.bottom])
    .padding(0.26);

  // Eixo X + Grade
  svg.append("g")
    .attr("transform", `translate(0, ${height - margin.bottom})`)
    .call(d3.axisBottom(x).ticks(5))
    .call(g => {
      g.select(".domain").attr("stroke", "#cbd5e0");
      g.selectAll(".tick line")
        .clone()
        .attr("y2", -(height - margin.top - margin.bottom))
        .attr("stroke", "#edf2f7")
        .attr("stroke-dasharray", "3,3");
      g.selectAll("text").attr("font-size", "11px").attr("fill", "#4a5568");
    });

  svg.append("text")
    .attr("x", margin.left + (width - margin.left - margin.right) / 2)
    .attr("y", height - 8)
    .attr("text-anchor", "middle")
    .attr("font-size", "12px")
    .attr("font-weight", "600")
    .attr("fill", "#4a5568")
    .text("Decks Utilizando a Carta");

  // 7. Barras com Eventos de Mouse para a Imagem Flutuante
  const barras = svg.append("g")
    .selectAll("rect")
    .data(top10)
    .join("rect")
    .attr("x", margin.left)
    .attr("y", d => y(d.carta))
    .attr("width", d => Math.max(2, x(d.decksUsando) - margin.left))
    .attr("height", y.bandwidth())
    .attr("rx", 4)
    .attr("fill", corBarra)
    .style("transition", "fill 0.12s ease")
    .style("cursor", "pointer");

  // Função auxiliar para posicionar a carta sem sair da tela
  function posicionarTooltip(event) {
    const larguraCard = 226;
    const alturaCard = 340;
    const margem = 16;

    // Se estiver muito perto da borda direita, joga para a esquerda do cursor
    const left = (event.clientX + larguraCard + margem > window.innerWidth)
      ? event.clientX - larguraCard - margem
      : event.clientX + margem;

    // Se estiver muito perto da borda inferior, sobe a carta
    const top = (event.clientY + alturaCard + margem > window.innerHeight)
      ? Math.max(margem, window.innerHeight - alturaCard - margem)
      : event.clientY + margem;

    tooltip
      .style("left", `${left}px`)
      .style("top", `${top}px`);
  }

 const corBarraHover = d3.color(corBarra).darker(0.6).formatHex();

  barras
    .on("mouseenter", function(event, d) {
      d3.select(this).attr("fill", corBarraHover);

      tooltipImg.attr("src", d.imagemUrl).attr("alt", d.carta);
      tooltipInfo.html(
        `<strong>${d.carta}</strong><br/>` +
        `<span style="display:inline-block;margin:3px 0;padding:1px 7px;border-radius:4px;background:#cbd5e1;color:#1e293b;font-size:10.5px;font-weight:700;">${traduzirCategoria(d.categoria)}</span><br/>` +
        `${d.decksUsando.toLocaleString("pt-BR")} decks (${d.presencaPct.toFixed(1).replace(".", ",")}%)`
      );

      posicionarTooltip(event);
      tooltip.style("opacity", 1);
    })
    .on("mousemove", function(event) {
      posicionarTooltip(event);
    })
    .on("mouseleave", function() {
      // Volta exatamente para a cor original
      d3.select(this).attr("fill", corBarra);
      tooltip.style("opacity", 0);
    });

  // 8. Rótulos à direita das barras
  svg.append("g")
    .selectAll("text")
    .data(top10)
    .join("text")
    .attr("x", d => x(d.decksUsando) + 8)
    .attr("y", d => y(d.carta) + y.bandwidth() / 2)
    .attr("dy", "0.35em")
    .attr("font-size", "12px")
    .attr("font-weight", "600")
    .attr("fill", "#2d3748")
    .text(d =>
      `${d.decksUsando.toLocaleString("pt-BR")} (${d.presencaPct.toFixed(1).replace(".", ",")}%)`
    );

  // 9. Eixo Y
  svg.append("g")
    .attr("transform", `translate(${margin.left}, 0)`)
    .call(d3.axisLeft(y).tickSizeOuter(0))
    .call(g => {
      g.select(".domain").attr("stroke", "#cbd5e0");
      g.selectAll(".tick line").attr("stroke", "#cbd5e0");
      g.selectAll("text").attr("font-size", "12px").attr("fill", "#2d3748");
    });

  return wrapper.node();
}

// Gerado a partir do notebook Observable e adaptado para rodar fora do Observable.
// `d3` vem do script global carregado no index.html.
// Referências a estado compartilhado usam objetos com `.value` (ver js/reativo.js).

// Chord: remoções de Main Deck x subarquétipos
export function chordRemocoes({ estats_cartas, estats_subarquetipo_real, arquetiposTela2, cartaAtivaTela2, mutArquetipos, mutCarta }) {
  // 1. Lista das principais remoções de MAIN DECK do formato Pauper (exclui cartas exclusivas de Sideboard)
  const listaRemocoesMain = new Set([
    "Lightning Bolt", "Galvanic Blast", "Cast Down", "Snuff Out",
    "Krark-Clan Shaman", "Cast into the Fire", "Thraben Charm",
    "Skred", "Defile", "Chain Lightning", "Fiery Cannonade",
    "Breath Weapon", "Journey to Nowhere", "Tithing Blade",
    "Chainer's Edict", "Toxin Analysis", "Dead Weight", "Unholy Heat",
    "Flame Slash", "Abrade", "Terminate", "diabolic Edict", "Diabolic Edict"
  ]);

  // Lista explícita de cartas de Sideboard para bloquear mesmo se vierem com Category = "REMOVAL"
  const bloqueioSideboard = new Set([
    "Pyroblast", "Hydroblast", "Red Elemental Blast", "Blue Elemental Blast",
    "Electrickery", "Suffocating Fumes", "End the Festivities",
    "Gorilla Shaman", "Dust to Dust", "Revoke Existence", "Nihil Spellbomb",
    "Relic of Progenitus", "Faerie Macabre"
  ]);

  // 2. Calcula a proporção real de Main Deck de cada carta a partir de estats_cartas
  // (Caso a carta seja jogada 80% no Main e 20% no Side, ajusta o peso para refletir apenas o Main Deck)
  const ratioMainPorCarta = new Map();
  if (typeof estats_cartas !== "undefined") {
    const somasCarta = d3.rollups(
      estats_cartas,
      v => ({
        main: d3.sum(v, d => (Number(d.Only_Main_Decks) || 0) + (Number(d.Split_Decks) || 0)),
        total: d3.sum(v, d => Number(d.Total_Decks_Playing) || 0)
      }),
      d => d.Card
    );

    for (const [card, { main, total }] of somasCarta) {
      ratioMainPorCarta.set(card, total > 0 ? main / total : 0);
    }
  }

  // 3. Filtra apenas remoções de Main Deck em estats_subarquetipo_real
  const dadosRemocao = estats_subarquetipo_real
    .filter(d => {
      if (!d.Sub_Archetype || bloqueioSideboard.has(d.Card)) return false;

      const ehRemocao =
        listaRemocoesMain.has(d.Card) ||
        String(d.Category).toUpperCase().includes("REMOVAL");

      if (!ehRemocao) return false;

      // Exige que a carta tenha presença real no Main Deck (>= 35% das listas onde aparece)
      const ratioMain = ratioMainPorCarta.has(d.Card) ? ratioMainPorCarta.get(d.Card) : 1;
      return ratioMain >= 0.35;
    })
    .map(d => {
      const ratioMain = ratioMainPorCarta.has(d.Card) ? ratioMainPorCarta.get(d.Card) : 1;
      // Estima as listas de Main Deck preservando o vínculo real do Subarquétipo
      const decksMain = Math.round((Number(d.Decks_Playing) || 0) * ratioMain);
      return {
        ...d,
        decksMain
      };
    })
    .filter(d => d.decksMain > 0);

  // 4. Seleciona as Top 10 remoções de Main Deck e os Top 10 SUBARQUÉTIPOS reais mais conectados
  const topCartas = d3.rollups(dadosRemocao, v => d3.sum(v, d => d.decksMain), d => d.Card)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(d => d[0]);

  const topSubarquetipos = d3.rollups(dadosRemocao, v => d3.sum(v, d => d.decksMain), d => d.Sub_Archetype)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(d => d[0]);

  const nomes = [...topCartas, ...topSubarquetipos];
  const indexPorNome = new Map(nomes.map((nome, i) => [nome, i]));
  const n = nomes.length;

  // 5. Constrói a matriz visual (com espessura mínima garantida) e guarda os valores reais de Main Deck
  const matrixVisual = Array.from({ length: n }, () => new Array(n).fill(0));
  const valoresReaisPares = new Map();
  const totaisReaisNo = new Array(n).fill(0);

  const PISO_VISUAL = 7;

  for (const d of dadosRemocao) {
    const i = indexPorNome.get(d.Card);
    const j = indexPorNome.get(d.Sub_Archetype);
    if (i !== undefined && j !== undefined) {
      const valorReal = d.decksMain;
      if (valorReal > 0) {
        const chave = `${i}__${j}`;
        const acumulado = (valoresReaisPares.get(chave) || 0) + valorReal;
        valoresReaisPares.set(chave, acumulado);
        valoresReaisPares.set(`${j}__${i}`, acumulado);

        totaisReaisNo[i] += valorReal;
        totaisReaisNo[j] += valorReal;

        const valorDesenho = Math.max(PISO_VISUAL, acumulado * 1.15);
        matrixVisual[i][j] = valorDesenho;
        matrixVisual[j][i] = valorDesenho;
      }
    }
  }

  // 6. Paleta de cores (Macro_Archetype direto de estats_subarquetipo_real)
  const colorsMacro = { CONTROL: "#648FFF", COMBO: "#13C276", AGGRO: "#DC267F" };
  const subParaMacro = new Map();

  for (const row of estats_subarquetipo_real) {
    if (row.Sub_Archetype && row.Macro_Archetype) {
      subParaMacro.set(row.Sub_Archetype, String(row.Macro_Archetype).toUpperCase());
    }
  }

  const corCarta = d3.scaleOrdinal(
    ['#7a7a7a', '#c21c00', '#0400fb', '#fbef00', '#ae6d96', '#184d51', '#5d0000', '#102da2', '#20ebff', '#c2aa79']
  ).domain(topCartas);

  function corNo(nome, index) {
    if (index < topCartas.length) return corCarta(nome);
    const macro = subParaMacro.get(nome);
    return colorsMacro[macro] || "#64748b";
  }

  const corDaFita = d => {
    const idxCarta = Math.min(d.source.index, d.target.index);
    return corNo(nomes[idxCarta], idxCarta);
  };

  // 7. Configuração geométrica do Chord
  const width = 760;
  const height = 760;
  const outerRadius = Math.min(width, height) * 0.5 - 135;
  const innerRadius = outerRadius - 18;

  const chord = d3.chord()
    .padAngle(0.03)
    .sortSubgroups(d3.descending);

  const arc = d3.arc()
    .innerRadius(innerRadius)
    .outerRadius(outerRadius);

  const ribbon = d3.ribbon()
    .radius(innerRadius - 2);

  const chords = chord(matrixVisual);

  const svg = d3.create("svg")
    .attr("viewBox", [-width / 2, -height / 2, width, height])
    .style("width", "100%")
    .style("max-width", "760px")
    .style("height", "auto")
    .style("font-family", "sans-serif");

  // Título
  svg.append("text")
    .attr("x", 0)
    .attr("y", -height / 2 + 24)
    .attr("text-anchor", "middle")
    .attr("font-size", "16px")
    .attr("font-weight", "bold")
    .attr("fill", "#1a202c")
    .text("Remoções de Main Deck e Conexões entre Subarquétipos (Top 10)");

  // 8. Desenho das fitas de conexão (Ribbons)
  const ribbons = svg.append("g")
    .attr("fill-opacity", 0.65)
    .selectAll("path")
    .data(chords)
    .join("path")
    .attr("d", ribbon)
    .attr("fill", corDaFita)
    .attr("stroke", corDaFita)
    .attr("stroke-width", 1.1)
    .attr("stroke-opacity", 0.5)
    .style("transition", "fill-opacity 0.15s ease, stroke-opacity 0.15s ease");

  ribbons.append("title")
    .text(d => {
      const idxCarta = Math.min(d.source.index, d.target.index);
      const idxSub = Math.max(d.source.index, d.target.index);
      const real = valoresReaisPares.get(`${d.source.index}__${d.target.index}`) || 0;
      return `${nomes[idxSub]} utiliza ${nomes[idxCarta]} no Main Deck em ${real} ${real === 1 ? "lista" : "listas"}`;
    });

  // 9. Desenho dos arcos externos e rótulos
  const group = svg.append("g")
    .selectAll("g")
    .data(chords.groups)
    .join("g")
    .style("cursor", "pointer");

  group.append("path")
    .attr("fill", d => corNo(nomes[d.index], d.index))
    .attr("stroke", "white")
    .attr("d", arc)
    .style("transition", "opacity 0.15s ease")
    .append("title")
    .text(d => {
      const totalReal = totaisReaisNo[d.index] || 0;
      return d.index < topCartas.length
        ? `${nomes[d.index]}: presente no Main Deck de ${totalReal} listas (entre os Top 10 subarquétipos)\nClique para isolar esta carta`
        : `${nomes[d.index]}: ${totalReal} ocorrências somadas das Top 10 remoções no Main Deck\nClique para isolar este subarquétipo`;
    });

  const labels = group.append("text")
    .each(d => { d.angle = (d.startAngle + d.endAngle) / 2; })
    .attr("dy", "0.35em")
    .attr("transform", d => `
      rotate(${(d.angle * 180 / Math.PI - 90)})
      translate(${outerRadius + 8})
      ${d.angle > Math.PI ? "rotate(180)" : ""}
    `)
    .attr("text-anchor", d => d.angle > Math.PI ? "end" : "start")
    .attr("font-size", "11.5px")
    .attr("font-weight", d => d.index < topCartas.length ? "700" : "500")
    .attr("fill", d => d.index < topCartas.length ? "#1a202c" : "#4a5568")
    .style("transition", "opacity 0.15s ease")
    .text(d => nomes[d.index]);

  function indicesConectadosAoNo(idx) {
    const conectados = new Set([idx]);
    for (const c of chords) {
      if (c.source.index === idx) conectados.add(c.target.index);
      if (c.target.index === idx) conectados.add(c.source.index);
    }
    return conectados;
  }

  // 10. Sincronização visual
  function aplicarDestaqueChord(listaSubarquetipos, cartaAtiva) {
    if (cartaAtiva) {
      const setDecksConectados = new Set(listaSubarquetipos);
      const corDaCartaAtiva = corCarta(cartaAtiva);

      ribbons
        .attr("fill", r => (nomes[r.source.index] === cartaAtiva || nomes[r.target.index] === cartaAtiva) ? corDaCartaAtiva : corDaFita(r))
        .attr("stroke", r => (nomes[r.source.index] === cartaAtiva || nomes[r.target.index] === cartaAtiva) ? corDaCartaAtiva : corDaFita(r))
        .attr("fill-opacity", r => (nomes[r.source.index] === cartaAtiva || nomes[r.target.index] === cartaAtiva) ? 0.92 : 0.04)
        .attr("stroke-opacity", r => (nomes[r.source.index] === cartaAtiva || nomes[r.target.index] === cartaAtiva) ? 0.95 : 0.03);

      group.select("path")
        .attr("fill", d => corNo(nomes[d.index], d.index))
        .attr("opacity", d => {
          const nome = nomes[d.index];
          return (nome === cartaAtiva || setDecksConectados.has(nome)) ? 1 : 0.15;
        });

      labels.attr("opacity", d => {
        const nome = nomes[d.index];
        return (nome === cartaAtiva || setDecksConectados.has(nome)) ? 1 : 0;
      });
      return;
    }

    if (!listaSubarquetipos || listaSubarquetipos.length === 0) {
      ribbons
        .attr("fill", corDaFita)
        .attr("stroke", corDaFita)
        .attr("fill-opacity", 0.65)
        .attr("stroke-opacity", 0.5);
      group.select("path")
        .attr("fill", d => corNo(nomes[d.index], d.index))
        .attr("opacity", 1);
      labels.attr("opacity", 1);
      return;
    }

    const setAtivo = new Set(listaSubarquetipos);
    const cartasConectadas = new Set();
    for (const c of chords) {
      if (setAtivo.has(nomes[c.source.index])) cartasConectadas.add(nomes[c.target.index]);
      if (setAtivo.has(nomes[c.target.index])) cartasConectadas.add(nomes[c.source.index]);
    }

    ribbons
      .attr("fill", corDaFita)
      .attr("stroke", corDaFita)
      .attr("fill-opacity", r => (setAtivo.has(nomes[r.source.index]) || setAtivo.has(nomes[r.target.index])) ? 0.9 : 0.04)
      .attr("stroke-opacity", r => (setAtivo.has(nomes[r.source.index]) || setAtivo.has(nomes[r.target.index])) ? 0.9 : 0.03);

    group.select("path")
      .attr("fill", d => corNo(nomes[d.index], d.index))
      .attr("opacity", d => {
        const nome = nomes[d.index];
        return (setAtivo.has(nome) || cartasConectadas.has(nome)) ? 1 : 0.15;
      });

    labels.attr("opacity", d => {
      const nome = nomes[d.index];
      return (setAtivo.has(nome) || cartasConectadas.has(nome)) ? 1 : 0;
    });
  }

  aplicarDestaqueChord(arquetiposTela2, cartaAtivaTela2);

  // 11. Interatividade de Hover e Clique
  group
    .on("mouseenter", (event, d) => {
      if (mutArquetipos.value.length > 0 || mutCarta.value) return;
      const conectados = indicesConectadosAoNo(d.index);

      ribbons
        .attr("fill-opacity", r => (r.source.index === d.index || r.target.index === d.index) ? 0.9 : 0.04)
        .attr("stroke-opacity", r => (r.source.index === d.index || r.target.index === d.index) ? 0.9 : 0.03);
      group.select("path")
        .attr("opacity", g => conectados.has(g.index) ? 1 : 0.15);
      labels
        .attr("opacity", g => conectados.has(g.index) ? 1 : 0);
    })
    .on("mouseleave", () => {
      if (mutArquetipos.value.length > 0 || mutCarta.value) return;
      ribbons
        .attr("fill-opacity", 0.65)
        .attr("stroke-opacity", 0.5);
      group.select("path").attr("opacity", 1);
      labels.attr("opacity", 1);
    })
    .on("click", (event, d) => {
      event.stopPropagation();
      const nomeClicado = nomes[d.index];

      if (d.index >= topCartas.length) {
        const jaAtivo = !mutCarta.value &&
          mutArquetipos.value.length === 1 &&
          mutArquetipos.value[0] === nomeClicado;

        mutCarta.value = null;
        mutArquetipos.value = jaAtivo ? [] : [nomeClicado];
      } else {
        if (mutCarta.value === nomeClicado) {
          mutCarta.value = null;
          mutArquetipos.value = [];
        } else {
          const decksConectados = [...new Set(
            chords
              .filter(c => nomes[c.source.index] === nomeClicado || nomes[c.target.index] === nomeClicado)
              .map(c => c.source.index >= topCartas.length ? nomes[c.source.index] : nomes[c.target.index])
          )];

          mutCarta.value = nomeClicado;
          mutArquetipos.value = decksConectados;
        }
      }
    });

  svg.on("click", () => {
    if (mutArquetipos.value.length > 0 || mutCarta.value) {
      mutCarta.value = null;
      mutArquetipos.value = [];
    }
  });

  return svg.node();
}

// Small multiples: maiores ameaças por subarquétipo
export function ameacasPorDeck({ estats_cartas, decks_pauper, estats_subarquetipo_real, arquetiposTela2, dropdownAbertoTela2, cartaAtivaTela2, mutDropdown, mutCarta, mutArquetipos }) {
  // 1. Paleta dos macro-arquétipos
  const colors = {
    CONTROL: "#648FFF",
    COMBO: "#13C276",
    AGGRO: "#DC267F",
    OUTRO: "#4a5568"
  };

  // 2. Dicionário de Threat_Type vindo de estats_cartas (por Card)
  const mapaThreatPorCarta = new Map();
  if (typeof estats_cartas !== "undefined") {
    for (const row of estats_cartas) {
      const threat = String(row.Threat_Type || "").trim();
      if (row.Card && threat && threat.toUpperCase() !== "NONE" && threat.toUpperCase() !== "NULL") {
        mapaThreatPorCarta.set(row.Card, threat);
      }
    }
  }

  // 3. Conta o total REAL de listas por Subarquétipo (padronizado) usando decks_pauper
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
  const subParaMacro = new Map();

  for (const row of decks_pauper) {
    const raw = String(row.Sub_Archetype || row.Archetype || "").trim().replace(/\s+/g, " ");
    if (!raw) continue;
    const sub = nomeCanonicoSub.get(raw.toLowerCase()) || raw;
    totalDecksPorSub.set(sub, (totalDecksPorSub.get(sub) || 0) + 1);

    if (row.Macro_Archetype) {
      subParaMacro.set(sub, String(row.Macro_Archetype).toUpperCase());
    }
  }

  for (const row of estats_subarquetipo_real) {
    if (row.Sub_Archetype && row.Macro_Archetype && !subParaMacro.has(row.Sub_Archetype)) {
      subParaMacro.set(row.Sub_Archetype, String(row.Macro_Archetype).toUpperCase());
    }
  }

  // 4. Filtra cartas classificadas como Ameaça em estats_subarquetipo_real
  const apenasAmeacas = estats_subarquetipo_real
    .map(d => ({
      ...d,
      Threat_Type: mapaThreatPorCarta.get(d.Card) || ""
    }))
    .filter(d => d.Threat_Type !== "" && Number(d.Decks_Playing) > 0 && Boolean(d.Sub_Archetype));

  const todasCartasPorDeck = d3.group(estats_subarquetipo_real, d => d.Sub_Archetype);

  // 5. Agrupa TODOS os subarquétipos com ameaças
  const porSubarquetipo = d3.rollups(
      apenasAmeacas,
      v => {
        const subarquetipoNome = v[0].Sub_Archetype;
        const totalDecksDeck = totalDecksPorSub.get(subarquetipoNome) || d3.max(v, d => Number(d.Decks_Playing)) || 1;

        const rankingCompleto = v
          .map(d => {
            const decksUsando = Number(d.Decks_Playing) || 0;
            const totalCopias = Number(d.Total_Copies) || 0;
            return {
              carta: d.Card,
              threatType: d.Threat_Type,
              decksUsando,
              presencaPct: Math.min(100, (decksUsando / totalDecksDeck) * 100),
              mediaMain: decksUsando > 0 ? totalCopias / decksUsando : 0,
              imagemUrl: `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(d.Card)}&format=image&version=normal`
            };
          })
          .sort((a, b) => b.presencaPct - a.presencaPct || b.mediaMain - a.mediaMain)
          .map((item, idx) => ({ ...item, posicao: idx + 1 }));

        return {
          totalDecks: totalDecksDeck,
          macro: subParaMacro.get(subarquetipoNome) || "OUTRO",
          ameacas: rankingCompleto.slice(0, 5),
          rankingCompleto
        };
      },
      d => d.Sub_Archetype
    )
    .map(([subarquetipo, info]) => ({ subarquetipo, ...info }))
    .sort((a, b) => b.totalDecks - a.totalDecks);

  // 6. Lista total elegível para o filtro atual (Top 9 no geral, exibindo 6 inicialmente + 3 no "Mostrar mais")
  const temFiltroTela2 = arquetiposTela2.length > 0;
  const setFiltroTela2 = new Set(arquetiposTela2);

  const subarquetiposFiltrados = temFiltroTela2
    ? porSubarquetipo.filter(d => setFiltroTela2.has(d.subarquetipo))
    : porSubarquetipo.slice(0, 9);

  const TAMANHO_PAGINA = 6;
  let limiteExibicao = TAMANHO_PAGINA;

  function decksDoMacro(macroAlvo) {
    return porSubarquetipo.filter(d => d.macro === macroAlvo).map(d => d.subarquetipo);
  }
  function isPresetAtivo(listaPreset) {
    if (!temFiltroTela2 || listaPreset.length === 0) return false;
    return listaPreset.length === arquetiposTela2.length &&
      listaPreset.every(nome => setFiltroTela2.has(nome));
  }

  // 7. Container principal
  const wrapper = d3.create("div")
    .style("font-family", "sans-serif")
    .style("position", "relative")
    .style("background", "#ffffff")
    .style("border", "1px solid #e2e8f0")
    .style("border-radius", "10px")
    .style("padding", "18px 20px")
    .style("box-shadow", "0 1px 3px rgba(0,0,0,0.05)");

  // Cabeçalho com título + controles
  const topBar = wrapper.append("div")
    .style("display", "flex")
    .style("flex-wrap", "wrap")
    .style("justify-content", "space-between")
    .style("align-items", "flex-start")
    .style("gap", "12px")
    .style("margin-bottom", "12px");

  const titulos = topBar.append("div");
  titulos.append("h3")
    .style("margin", "0 0 4px 0")
    .style("font-size", "16px")
    .style("color", "#1a202c")
    .text("Ranking de Maiores Ameaças por Subarquétipo");

  titulos.append("p")
    .style("margin", "0")
    .style("font-size", "12.5px")
    .style("color", "#64748b")
    .text("Exibindo inicialmente 6 subarquétipos por página. Use os filtros ou clique em 'Mostrar mais' para expandir.");

  const controles = topBar.append("div")
    .style("display", "flex")
    .style("flex-wrap", "wrap")
    .style("align-items", "center")
    .style("gap", "6px")
    .style("position", "relative");

  const presets = [
    { label: "Top 9 Geral", cor: "#1e293b", ativo: !temFiltroTela2, acao: () => [] },
    { label: "Aggro", cor: colors.AGGRO, ativo: isPresetAtivo(decksDoMacro("AGGRO")), acao: () => decksDoMacro("AGGRO") },
    { label: "Control", cor: colors.CONTROL, ativo: isPresetAtivo(decksDoMacro("CONTROL")), acao: () => decksDoMacro("CONTROL") },
    { label: "Combo", cor: colors.COMBO, ativo: isPresetAtivo(decksDoMacro("COMBO")), acao: () => decksDoMacro("COMBO") }
  ];

  presets.forEach(p => {
    controles.append("button")
      .style("padding", "5px 11px")
      .style("font-size", "12px")
      .style("font-weight", "600")
      .style("border-radius", "6px")
      .style("cursor", "pointer")
      .style("transition", "all 0.15s ease")
      .style("border", `1px solid ${p.ativo ? p.cor : "#cbd5e1"}`)
      .style("background", p.ativo ? p.cor : "#f8fafc")
      .style("color", p.ativo ? "#ffffff" : "#334155")
      .text(p.label)
      .on("click", () => {
        mutDropdown.value = false;
        mutCarta.value = null;
        mutArquetipos.value = p.acao();
      });
  });

  // Seletor Suspenso (Dropdown) Persistente
  const dropdownWrapper = controles.append("div")
    .style("position", "relative");

  const btnDropdown = dropdownWrapper.append("button")
    .style("padding", "5px 11px")
    .style("font-size", "12px")
    .style("font-weight", "600")
    .style("border-radius", "6px")
    .style("border", dropdownAbertoTela2 ? "1px solid #1e293b" : "1px solid #cbd5e1")
    .style("background", dropdownAbertoTela2 ? "#f1f5f9" : "#ffffff")
    .style("color", "#1e293b")
    .style("cursor", "pointer")
    .text(
      dropdownAbertoTela2
        ? "Fechar seleção ▲"
        : (temFiltroTela2 ? `Subarquétipos (${arquetiposTela2.length}) ▾` : "+ Escolher decks ▾")
    );

  const painelDropdown = dropdownWrapper.append("div")
    .style("display", dropdownAbertoTela2 ? "block" : "none")
    .style("position", "absolute")
    .style("right", "0")
    .style("top", "34px")
    .style("width", "270px")
    .style("background", "#ffffff")
    .style("border", "1px solid #cbd5e1")
    .style("border-radius", "8px")
    .style("box-shadow", "0 10px 25px rgba(0,0,0,0.18)")
    .style("padding", "10px")
    .style("z-index", "1000")
    .on("click", e => e.stopPropagation());

  const headerDropdown = painelDropdown.append("div")
    .style("display", "flex")
    .style("justify-content", "space-between")
    .style("align-items", "center")
    .style("margin-bottom", "8px");

  headerDropdown.append("span")
    .style("font-size", "11.5px")
    .style("font-weight", "700")
    .style("color", "#334155")
    .text(`Selecionados: ${arquetiposTela2.length}`);

  headerDropdown.append("button")
    .style("padding", "2px 8px")
    .style("font-size", "11px")
    .style("font-weight", "600")
    .style("border-radius", "4px")
    .style("border", "1px solid #cbd5e1")
    .style("background", "#f8fafc")
    .style("color", "#1e293b")
    .style("cursor", "pointer")
    .text("Concluir ✕")
    .on("click", () => {
      mutDropdown.value = false;
    });

  const inputBusca = painelDropdown.append("input")
    .attr("type", "text")
    .attr("placeholder", "Buscar subarquétipo...")
    .style("width", "100%")
    .style("box-sizing", "border-box")
    .style("padding", "6px 8px")
    .style("margin-bottom", "8px")
    .style("border", "1px solid #cbd5e1")
    .style("border-radius", "5px")
    .style("font-size", "12px");

  const listaCheckboxes = painelDropdown.append("div")
    .style("max-height", "230px")
    .style("overflow-y", "auto")
    .style("display", "flex")
    .style("flex-direction", "column")
    .style("gap", "3px");

  function renderizarListaDropdown(termo = "") {
    const q = termo.trim().toLowerCase();
    const filtrados = porSubarquetipo.filter(d => d.subarquetipo.toLowerCase().includes(q));

    listaCheckboxes.html("");
    filtrados.forEach(d => {
      const marcado = setFiltroTela2.has(d.subarquetipo);
      const row = listaCheckboxes.append("label")
        .style("display", "flex")
        .style("align-items", "center")
        .style("justify-content", "space-between")
        .style("padding", "4px 6px")
        .style("border-radius", "4px")
        .style("font-size", "12px")
        .style("cursor", "pointer")
        .style("background", marcado ? "#f1f5f9" : "transparent");

      const esq = row.append("div")
        .style("display", "flex")
        .style("align-items", "center")
        .style("gap", "6px");

      esq.append("input")
        .attr("type", "checkbox")
        .property("checked", marcado)
        .on("change", function() {
          const atual = new Set(mutArquetipos.value);
          if (this.checked) atual.add(d.subarquetipo);
          else atual.delete(d.subarquetipo);
          mutCarta.value = null;
          mutArquetipos.value = Array.from(atual);
        });

      esq.append("span")
        .style("color", "#1e293b")
        .style("font-weight", marcado ? "600" : "400")
        .text(d.subarquetipo);

      row.append("span")
        .style("font-size", "10px")
        .style("font-weight", "600")
        .style("color", colors[d.macro])
        .text(d.macro);
    });
  }

  renderizarListaDropdown();
  inputBusca.on("input", function() {
    renderizarListaDropdown(this.value);
  });

  btnDropdown.on("click", e => {
    e.stopPropagation();
    mutDropdown.value = !mutDropdown.value;
  });

  wrapper.on("click", () => {
    if (mutDropdown.value) {
      mutDropdown.value = false;
    }
  });

  // 8. Barra de Status do Filtro
  let textoStatusFiltro = null;
  if (temFiltroTela2) {
    const barraFiltro = wrapper.append("div")
      .style("display", "flex")
      .style("flex-wrap", "wrap")
      .style("align-items", "center")
      .style("justify-content", "space-between")
      .style("gap", "10px")
      .style("padding", "8px 12px")
      .style("margin-bottom", "14px")
      .style("background", "#f8fafc")
      .style("border", "1px solid #e2e8f0")
      .style("border-radius", "7px")
      .style("font-size", "12.5px");

    textoStatusFiltro = barraFiltro.append("span")
      .style("color", "#334155");

    barraFiltro.append("button")
      .style("padding", "4px 10px")
      .style("font-size", "12px")
      .style("font-weight", "600")
      .style("border-radius", "6px")
      .style("border", "1px solid #cbd5e1")
      .style("background", "#ffffff")
      .style("color", "#1e293b")
      .style("cursor", "pointer")
      .text("Limpar filtro")
      .on("click", () => {
        mutDropdown.value = false;
        mutCarta.value = null;
        mutArquetipos.value = [];
      });
  }

  // 9. Tooltip Flutuante com Imagem da Carta
  const tooltip = wrapper.append("div")
    .style("position", "fixed")
    .style("pointer-events", "none")
    .style("opacity", 0)
    .style("z-index", 9999)
    .style("background", "#DDDDDF")
    .style("color", "#1a202c")
    .style("padding", "8px")
    .style("border-radius", "10px")
    .style("box-shadow", "0 12px 28px rgba(0, 0, 0, 0.35)")
    .style("transition", "opacity 0.12s ease")
    .style("width", "205px");

  const tooltipImg = tooltip.append("img")
    .style("width", "100%")
    .style("border-radius", "7px")
    .style("display", "block");

  const tooltipInfo = tooltip.append("div")
    .style("margin-top", "6px")
    .style("font-size", "11.5px")
    .style("line-height", "1.35")
    .style("text-align", "center");

  function posicionarTooltip(event) {
    const largura = 220, altura = 335, margem = 14;
    const left = (event.clientX + largura + margem > window.innerWidth)
      ? event.clientX - largura - margem
      : event.clientX + margem;
    const top = (event.clientY + altura + margem > window.innerHeight)
      ? Math.max(margem, window.innerHeight - altura - margem)
      : event.clientY + margem;
    tooltip.style("left", `${left}px`).style("top", `${top}px`);
  }

  // 10. Grade Responsiva (Small Multiples: 2 linhas de 3 cards inicialmente) + Área do Botão "Mostrar mais"
  const grid = wrapper.append("div")
    .style("display", "grid")
    .style("grid-template-columns", "repeat(auto-fit, minmax(290px, 1fr))")
    .style("gap", "14px");

  const rodapePaginacao = wrapper.append("div")
    .style("display", "flex")
    .style("justify-content", "center")
    .style("align-items", "center")
    .style("gap", "10px")
    .style("margin-top", "16px");

  // 11. Função que renderiza os cards até `limiteExibicao` e atualiza os botões de paginação
  function renderizarGrade() {
    grid.html("");
    rodapePaginacao.html("");

    const totalDisponivel = subarquetiposFiltrados.length;
    const subarquetiposExibidos = subarquetiposFiltrados.slice(0, limiteExibicao);

    if (textoStatusFiltro) {
      const listaNomesExibidos = subarquetiposExibidos.map(d => d.subarquetipo).join(", ");
      const sufixoRestantes = totalDisponivel > subarquetiposExibidos.length
        ? ` e mais ${totalDisponivel - subarquetiposExibidos.length}...`
        : "";

      const prefixo = cartaAtivaTela2
        ? `Filtro pela carta <strong>${cartaAtivaTela2}</strong> (exibindo ${subarquetiposExibidos.length} de ${totalDisponivel} ${totalDisponivel === 1 ? "subarquétipo" : "subarquétipos"}): `
        : `Exibindo <strong>${subarquetiposExibidos.length}</strong> de <strong>${totalDisponivel}</strong> ${totalDisponivel === 1 ? "subarquétipo" : "subarquétipos"}: `;

      textoStatusFiltro.html(`${prefixo}<span style="color:#0f172a;font-weight:600">${listaNomesExibidos}${sufixoRestantes}</span>`);
    }

    subarquetiposExibidos.forEach(deck => {
      const corDeck = colors[deck.macro];

      const card = grid.append("div")
        .style("display", "flex")
        .style("flex-direction", "column")
        .style("justify-content", "space-between")
        .style("background", "#ffffff")
        .style("border", temFiltroTela2 ? `1.5px solid ${corDeck}` : "1px solid #e2e8f0")
        .style("border-top", `4px solid ${corDeck}`)
        .style("border-radius", "8px")
        .style("padding", "12px 14px")
        .style("box-shadow", "0 1px 2px rgba(0,0,0,0.04)")
        .style("cursor", "pointer")
        .on("click", () => {
          mutDropdown.value = false;
          const jaSelecionado = !mutCarta.value &&
            arquetiposTela2.length === 1 &&
            arquetiposTela2[0] === deck.subarquetipo;
          mutCarta.value = null;
          mutArquetipos.value = jaSelecionado ? [] : [deck.subarquetipo];
        });

      const topoCard = card.append("div");

      // Cabeçalho do Mini-Card
      const header = topoCard.append("div")
        .style("display", "flex")
        .style("justify-content", "space-between")
        .style("align-items", "baseline")
        .style("margin-bottom", "8px");

      header.append("span")
        .style("font-weight", "700")
        .style("font-size", "13.5px")
        .style("color", "#1e293b")
        .text(deck.subarquetipo);

      header.append("span")
        .style("font-size", "11px")
        .style("font-weight", "600")
        .style("color", corDeck)
        .text(`${deck.macro} • ${deck.totalDecks} listas`);

      // Mini SVG de Barras Horizontais
      const w = 280;
      const rowH = 26;
      const margin = { top: 2, right: 44, bottom: 4, left: 132 };
      const h = deck.ameacas.length * rowH + margin.top + margin.bottom;

      const svg = topoCard.append("svg")
        .attr("viewBox", `0 0 ${w} ${h}`)
        .style("width", "100%")
        .style("height", "auto")
        .style("overflow", "visible");

      const x = d3.scaleLinear()
        .domain([0, 100])
        .range([margin.left, w - margin.right]);

      const y = d3.scaleBand()
        .domain(deck.ameacas.map(d => d.carta))
        .range([margin.top, h - margin.bottom])
        .padding(0.24);

      svg.append("g")
        .selectAll("rect.bg")
        .data(deck.ameacas)
        .join("rect")
        .attr("x", margin.left)
        .attr("y", d => y(d.carta))
        .attr("width", w - margin.left - margin.right)
        .attr("height", y.bandwidth())
        .attr("rx", 3)
        .attr("fill", "#f1f5f9");

      svg.append("g")
        .selectAll("rect.fg")
        .data(deck.ameacas)
        .join("rect")
        .attr("x", margin.left)
        .attr("y", d => y(d.carta))
        .attr("width", d => Math.max(2, x(d.presencaPct) - margin.left))
        .attr("height", y.bandwidth())
        .attr("rx", 3)
        .attr("fill", corDeck)
        .attr("fill-opacity", d => (cartaAtivaTela2 && d.carta === cartaAtivaTela2) ? 1 : 0.85)
        .attr("stroke", d => (cartaAtivaTela2 && d.carta === cartaAtivaTela2) ? "#0f172a" : "none")
        .attr("stroke-width", d => (cartaAtivaTela2 && d.carta === cartaAtivaTela2) ? 1.5 : 0)
        .style("cursor", "pointer")
        .on("mouseenter", function(event, d) {
          d3.select(this).attr("fill-opacity", 1);
          tooltipImg.attr("src", d.imagemUrl);
          tooltipInfo.html(
            `<strong>${d.carta}</strong><br/>` +
            `Tipo: ${d.threatType} • Média: ${d.mediaMain.toFixed(1)} cópias<br/>` +
            `Presente em ${d.decksUsando}/${deck.totalDecks} listas (${d.presencaPct.toFixed(1)}%)`
          );
          posicionarTooltip(event);
          tooltip.style("opacity", 1);
        })
        .on("mousemove", posicionarTooltip)
        .on("mouseleave", function(event, d) {
          d3.select(this).attr("fill-opacity", (cartaAtivaTela2 && d.carta === cartaAtivaTela2) ? 1 : 0.85);
          tooltip.style("opacity", 0);
        });

      svg.append("g")
        .selectAll("text")
        .data(deck.ameacas)
        .join("text")
        .attr("x", w - margin.right + 6)
        .attr("y", d => y(d.carta) + y.bandwidth() / 2)
        .attr("dy", "0.35em")
        .attr("font-size", "10.5px")
        .attr("font-weight", d => (cartaAtivaTela2 && d.carta === cartaAtivaTela2) ? "700" : "600")
        .attr("fill", d => (cartaAtivaTela2 && d.carta === cartaAtivaTela2) ? "#0f172a" : "#475569")
        .text(d => `${Math.round(d.presencaPct)}%`);

      svg.append("g")
        .attr("transform", `translate(${margin.left}, 0)`)
        .call(d3.axisLeft(y).tickSize(0))
        .call(g => g.select(".domain").remove())
        .selectAll("text")
        .attr("font-size", "10.5px")
        .attr("font-weight", nome => (cartaAtivaTela2 && nome === cartaAtivaTela2) ? "700" : "400")
        .attr("fill", nome => (cartaAtivaTela2 && nome === cartaAtivaTela2) ? "#0f172a" : "#334155")
        .text(nome => nome.length > 20 ? nome.slice(0, 19) + "…" : nome)
        .append("title")
        .text(nome => nome);

      // Aviso de posição caso haja uma carta filtrada fora do Top 5
      if (cartaAtivaTela2) {
        const noTop5 = deck.ameacas.some(a => a.carta === cartaAtivaTela2);
        if (!noTop5) {
          const noRankingAmeacas = deck.rankingCompleto.find(a => a.carta === cartaAtivaTela2);
          const nota = card.append("div")
            .style("margin-top", "8px")
            .style("padding", "5px 8px")
            .style("border-radius", "5px")
            .style("background", "#f8fafc")
            .style("border", "1px dashed #cbd5e1")
            .style("font-size", "11px")
            .style("color", "#475569")
            .style("line-height", "1.35");

          if (noRankingAmeacas) {
            nota.html(
              `<strong>${cartaAtivaTela2}</strong> aparece em <strong>#${noRankingAmeacas.posicao}</strong> ` +
              `nas ameaças deste deck (${Math.round(noRankingAmeacas.presencaPct)}% • ${noRankingAmeacas.decksUsando}/${deck.totalDecks} listas).`
            );
          } else {
            const registroGeral = (todasCartasPorDeck.get(deck.subarquetipo) || [])
              .find(r => r.Card === cartaAtivaTela2);
            if (registroGeral && Number(registroGeral.Decks_Playing) > 0) {
              const pctGeral = Math.round((Number(registroGeral.Decks_Playing) / deck.totalDecks) * 100);
              nota.html(
                `<strong>${cartaAtivaTela2}</strong> está em <strong>${pctGeral}%</strong> das listas ` +
                `(${registroGeral.Decks_Playing}/${deck.totalDecks}), classificada fora das ameaças principais.`
              );
            }
          }
        }
      }
    });

    // Controles de paginação (funciona tanto no Top 9 Geral quanto nos filtros ativos)
    const restantes = totalDisponivel - subarquetiposExibidos.length;

    if (restantes > 0) {
      const proximoLote = Math.min(TAMANHO_PAGINA, restantes);

      rodapePaginacao.append("button")
        .style("padding", "7px 16px")
        .style("font-size", "12.5px")
        .style("font-weight", "600")
        .style("border-radius", "6px")
        .style("border", "1px solid #cbd5e1")
        .style("background", "#f8fafc")
        .style("color", "#1e293b")
        .style("cursor", "pointer")
        .text(`Mostrar mais (+${proximoLote} de ${restantes} restantes) ▾`)
        .on("click", e => {
          e.stopPropagation();
          limiteExibicao += TAMANHO_PAGINA;
          renderizarGrade();
        });

      if (restantes > TAMANHO_PAGINA) {
        rodapePaginacao.append("button")
          .style("padding", "7px 14px")
          .style("font-size", "12px")
          .style("font-weight", "500")
          .style("border-radius", "6px")
          .style("border", "1px solid transparent")
          .style("background", "transparent")
          .style("color", "#475569")
          .style("cursor", "pointer")
          .text(`Mostrar todos (${totalDisponivel})`)
          .on("click", e => {
            e.stopPropagation();
            limiteExibicao = totalDisponivel;
            renderizarGrade();
          });
      }
    }

    if (limiteExibicao > TAMANHO_PAGINA && totalDisponivel > TAMANHO_PAGINA) {
      rodapePaginacao.append("button")
        .style("padding", "7px 14px")
        .style("font-size", "12px")
        .style("font-weight", "600")
        .style("border-radius", "6px")
        .style("border", "1px solid #cbd5e1")
        .style("background", "#ffffff")
        .style("color", "#475569")
        .style("cursor", "pointer")
        .text("Recolher para Top 6 ▲")
        .on("click", e => {
          e.stopPropagation();
          limiteExibicao = TAMANHO_PAGINA;
          renderizarGrade();
        });
    }
  }

  renderizarGrade();

  return wrapper.node();
}

// Rede de sinergia (force-directed) subarquétipos x cartas
export function redeEcossistema({ dadosRedeBase, mutEstadoRede, mutCarta, mutArquetipos }) {
  const { nodes: rawNodes, links: rawLinks, top12GeralNomes, colorsMacro } = dadosRedeBase;

  // Clona nós e links para a simulação D3
  const nodes = rawNodes.map(d => ({ ...d }));
  const links = rawLinks.map(d => ({ ...d }));

  const wrapper = d3.create("div")
    .style("font-family", "sans-serif")
    .style("position", "relative")
    .style("background", "#ffffff")
    .style("border", "1px solid #e2e8f0")
    .style("border-radius", "10px")
    .style("padding", "18px 20px")
    .style("box-shadow", "0 1px 3px rgba(0,0,0,0.05)");

 // Cabeçalho com layout travado (botões nunca mudam de posição)
  const topBar = wrapper.append("div")
    .style("display", "grid")
    .style("grid-template-columns", "1fr auto")
    .style("align-items", "start")
    .style("gap", "16px")
    .style("margin-bottom", "12px");

  const titulos = topBar.append("div")
    .style("min-width", "0"); // Impede que textos longos empurrem a coluna da direita

  titulos.append("h3")
    .style("margin", "0 0 4px 0")
    .style("font-size", "16px")
    .style("color", "#1a202c")
    .text("Rede de Sinergia do Metagame (Subarquétipos × Cartas)");

  const subtitulo = titulos.append("p")
    .style("margin", "0")
    .style("font-size", "12.5px")
    .style("color", "#64748b")
    .style("min-height", "34px") // Reserva espaço fixo para até 2 linhas, evitando pulo vertical do SVG
    .style("line-height", "1.35");

  // Botões de Macro travados à direita sem quebra de linha
  const controles = topBar.append("div")
    .style("display", "flex")
    .style("flex-wrap", "nowrap")
    .style("align-items", "center")
    .style("gap", "6px")
    .style("flex-shrink", "0");

  const opcoesPresets = [
    { id: "CUSTOM", label: "Seleção", cor: "#0f172a", apenasCustom: true },
    { id: "TOP12", label: "Top 12 Geral", cor: "#1e293b" },
    { id: "AGGRO", label: "Aggro", cor: colorsMacro.AGGRO },
    { id: "CONTROL", label: "Control", cor: colorsMacro.CONTROL },
    { id: "COMBO", label: "Combo", cor: colorsMacro.COMBO }
  ];

  const botoesPreset = controles.selectAll("button.preset-rede")
    .data(opcoesPresets)
    .join("button")
    .attr("class", "preset-rede")
    .style("padding", "5px 12px")
    .style("font-size", "12px")
    .style("font-weight", "600")
    .style("border-radius", "6px")
    .style("cursor", "pointer")
    .style("transition", "all 0.15s ease")
    .text(d => d.label);

  // Tooltip Scryfall
  const tooltip = wrapper.append("div")
    .style("position", "fixed")
    .style("pointer-events", "none")
    .style("opacity", 0)
    .style("z-index", 9999)
    .style("background", "#DDDDDF")
    .style("color", "#1a202c")
    .style("border", "1px solid #cbd5e1")
    .style("padding", "8px")
    .style("border-radius", "10px")
    .style("box-shadow", "0 12px 28px rgba(0, 0, 0, 0.25)")
    .style("width", "205px");

  const tooltipImg = tooltip.append("img")
    .style("width", "100%")
    .style("border-radius", "7px")
    .style("display", "block");

  const tooltipInfo = tooltip.append("div")
    .style("margin-top", "5px")
    .style("font-size", "11.5px")
    .style("line-height", "1.35")
    .style("text-align", "center");

  function posicionarTooltip(event) {
    const largura = 220, altura = 335, margem = 14;
    const left = (event.clientX + largura + margem > window.innerWidth)
      ? event.clientX - largura - margem
      : event.clientX + margem;
    const top = (event.clientY + altura + margem > window.innerHeight)
      ? Math.max(margem, window.innerHeight - altura - margem)
      : event.clientY + margem;
    tooltip.style("left", `${left}px`).style("top", `${top}px`);
  }

  // SVG em largura ampla (960x560)
  const width = 960;
  const height = 560;

  const svg = wrapper.append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .style("width", "100%")
    .style("height", "auto")
    .style("background", "#f8fafc")
    .style("border-radius", "8px")
    .style("border", "1px solid #e2e8f0")
    .style("display", "block");

  const raioDeck = d3.scaleSqrt()
    .domain(d3.extent(nodes.filter(n => n.tipo === "deck"), d => d.tamanho))
    .range([14, 26]);

  const forceLink = d3.forceLink(links)
    .id(d => d.id)
    .distance(58)
    .strength(d => Math.min(0.85, d.pct / 100));

  const forceCharge = d3.forceManyBody()
    .strength(d => d.tipo === "deck" ? -150 : -45);

  const forceCollide = d3.forceCollide()
    .radius(d => d.tipo === "deck" ? raioDeck(d.tamanho) + 10 : 12)
    .iterations(2);

  // Força radial ativada apenas no detalhe de carta para formar um anel equilibrado
  const forceRadial = d3.forceRadial(175, width / 2, height / 2)
    .strength(0);

  const simulation = d3.forceSimulation(nodes)
    .velocityDecay(0.55) // Amortecimento mais alto: desliza suave e para rápido sem ficar quicando
    .alphaDecay(0.035)
    .force("link", forceLink)
    .force("charge", forceCharge)
    .force("center", d3.forceCenter(width / 2, height / 2))
    .force("x", d3.forceX(width / 2).strength(0.06))
    .force("y", d3.forceY(height / 2).strength(0.08))
    .force("radial", forceRadial)
    .force("collide", forceCollide);

  const link = svg.append("g")
    .selectAll("line")
    .data(links)
    .join("line")
    .attr("stroke", "#94a3b8")
    .attr("stroke-width", d => Math.max(1.2, d.pct / 26))
    .style("transition", "opacity 0.2s ease, stroke 0.2s ease");

  const node = svg.append("g")
    .selectAll("g")
    .data(nodes)
    .join("g")
    .style("cursor", "pointer")
    .style("transition", "opacity 0.2s ease")
    .call(d3.drag()
      .on("start", (event, d) => {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
      })
      .on("drag", (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on("end", (event, d) => {
        if (!event.active) simulation.alphaTarget(0);
        d.fx = null;
        d.fy = null;
      })
    );

  const circles = node.append("circle")
    .attr("r", d => d.tipo === "deck" ? raioDeck(d.tamanho) : 7)
    .attr("fill", d => d.tipo === "deck" ? (colorsMacro[d.macro] || "#475569") : "#334155")
    .attr("stroke", "#ffffff")
    .attr("stroke-width", d => d.tipo === "deck" ? 2.5 : 1.5);

  const labels = node.append("text")
    .attr("dy", d => d.tipo === "deck" ? -raioDeck(d.tamanho) - 6 : 16)
    .attr("text-anchor", "middle")
    .attr("font-size", d => d.tipo === "deck" ? "12px" : "10.5px")
    .attr("font-weight", d => d.tipo === "deck" ? "700" : "600")
    .attr("fill", d => d.tipo === "deck" ? "#0f172a" : "#1e293b")
    .style("pointer-events", "none")
    .style("paint-order", "stroke")
    .style("stroke", d => d.tipo === "card" ? "#f8fafc" : "none")
    .style("stroke-width", d => d.tipo === "card" ? "3px" : "0")
    .text(d => d.nome);

  // Função que lê `mutable estadoRede` e atualiza o visual sem recriar a célula
  function sincronizarVisual() {
    const st = mutEstadoRede.value;

    botoesPreset
      .style("display", d => (d.apenasCustom && st.preset !== "CUSTOM") ? "none" : "inline-block")
      .text(d => d.id === "CUSTOM" ? `Seleção (${(st.customSubs || []).length})` : d.label)
      .style("border", d => (!st.carta && st.preset === d.id) ? `1px solid ${d.cor}` : "1px solid #cbd5e1")
      .style("background", d => (!st.carta && st.preset === d.id) ? d.cor : "#f8fafc")
      .style("color", d => (!st.carta && st.preset === d.id) ? "#ffffff" : "#334155");

    const emDetalheCarta = Boolean(st.carta);

    if (emDetalheCarta) {
      const decksDaCarta = new Set(
        links.filter(l => l.cardNome === st.carta).map(l => l.deckNome)
      );

      // Mantém na simulação APENAS a carta central e os decks que a usam (elimina nós invisíveis empurrando)
      const nodesDetalhe = nodes.filter(
        n => (n.tipo === "card" && n.nome === st.carta) || (n.tipo === "deck" && decksDaCarta.has(n.nome))
      );

      simulation.nodes(nodesDetalhe);
      forceLink.links(links.filter(l => l.cardNome === st.carta));
      forceLink.distance(170).strength(0.25);
      forceCharge.strength(d => d.tipo === "deck" ? -90 : 0);
      forceRadial.radius(175).strength(d => d.tipo === "deck" ? 0.45 : 0);
      forceCollide.radius(d => d.tipo === "deck" ? raioDeck(d.tamanho) + 34 : 28);
    } else {
      // Restaura todos os nós e as forças compactas da visão geral
      simulation.nodes(nodes);
      forceLink.links(links);
      forceLink.distance(58).strength(d => Math.min(0.85, d.pct / 100));
      forceCharge.strength(d => d.tipo === "deck" ? -150 : -45);
      forceRadial.strength(0);
      forceCollide.radius(d => d.tipo === "deck" ? raioDeck(d.tamanho) + 10 : 12);
    }

    // MODO A: Carta expandida Cross-Macro (clicada no grafo ou na tabela)
    if (st.carta) {
      const decksQueUsam = new Set(
        links.filter(l => l.cardNome === st.carta).map(l => l.deckNome)
      );

      subtitulo.html(
        `Carta destacada: <strong>${st.carta}</strong> — exibindo todos os <strong>${decksQueUsam.size} subarquétipos</strong> que a utilizam. Clique na carta novamente ou no fundo para voltar.`
      );

      link
        .style("display", l => l.cardNome === st.carta ? "block" : "none")
        .attr("stroke", "#0f172a")
        .attr("stroke-opacity", 0.65);

      node
        .style("display", d => {
          if (d.tipo === "card") return d.nome === st.carta ? "block" : "none";
          return decksQueUsam.has(d.nome) ? "block" : "none";
        })
        .style("pointer-events", "auto")
        .attr("opacity", 1);

      circles
        .attr("r", d => (d.tipo === "card" && d.nome === st.carta) ? 12 : (d.tipo === "deck" ? raioDeck(d.tamanho) : 7))
        .attr("fill", d => (d.tipo === "card" && d.nome === st.carta) ? "#f59e0b" : (d.tipo === "deck" ? (colorsMacro[d.macro] || "#475569") : "#334155"))
        .attr("stroke", "#ffffff")
        .attr("stroke-width", d => d.tipo === "deck" ? 2.5 : 1.5);

      labels.style("display", d => (d.tipo === "deck" || d.nome === st.carta) ? "block" : "none");
      return;
    }

    // MODO B: Macro / Top 12 (com ou sem Subarquétipo focado ou Hover)
    const setCustom = new Set(st.customSubs || []);
    const decksVisiveis = new Set(
      nodes
        .filter(n => n.tipo === "deck")
        .filter(n => {
          if (st.preset === "CUSTOM") return setCustom.has(n.nome);
          if (st.preset === "TOP12") return top12GeralNomes.has(n.nome);
          return n.macro === st.preset && n.elegivelPreset;
        })
        .map(n => n.nome)
    );

    const cartasVisiveis = new Set(
      links.filter(l => decksVisiveis.has(l.deckNome)).map(l => l.cardNome)
    );

    const cartasDoSubFocado = new Set(
      st.sub ? links.filter(l => l.deckNome === st.sub).map(l => l.cardNome) : []
    );

    if (st.sub) {
      subtitulo.html(
        `Subarquétipo selecionado: <strong>${st.sub}</strong> — passe o mouse sobre as cartas deste deck para ver os nomes ou clique em outro subarquétipo.`
      );
    } else {
      subtitulo.text(
        st.preset === "TOP12"
          ? "Top 12 Subarquétipos: clique em um nó para isolar suas conexões ou passe o mouse sobre uma carta."
          : `Filtro ${st.preset}: clique em um subarquétipo para isolar suas conexões ou passe o mouse sobre uma carta.`
      );
    }

    link
      .style("display", l => decksVisiveis.has(l.deckNome) ? "block" : "none")
      .attr("stroke", l => {
        if (st.hoverCarta && l.cardNome === st.hoverCarta) return "#f59e0b";
        if (st.sub && l.deckNome === st.sub) return "#1e293b";
        return "#94a3b8";
      })
      .attr("stroke-opacity", l => {
        if (st.hoverCarta) {
          if (st.sub) {
            if (l.cardNome === st.hoverCarta) return 0.92;
            return l.deckNome === st.sub ? 0.55 : 0.03;
          }
          return l.cardNome === st.hoverCarta ? 0.9 : 0.08;
        }
        if (!st.sub) return 0.45;
        return l.deckNome === st.sub ? 0.85 : 0.03;
      });

    node
      .style("display", d => {
        if (d.tipo === "deck") return decksVisiveis.has(d.nome) ? "block" : "none";
        return cartasVisiveis.has(d.nome) ? "block" : "none";
      })
      // Bloqueia o hover/clique em cartas do fundo quando há um subarquétipo selecionado
      .style("pointer-events", d => {
        if (st.sub && d.tipo === "card" && !cartasDoSubFocado.has(d.nome)) return "none";
        return "auto";
      })
      .attr("opacity", d => {
        if (st.hoverCarta) {
          if (d.tipo === "card") {
            if (d.nome === st.hoverCarta) return 1;
            return (st.sub && cartasDoSubFocado.has(d.nome)) ? 0.55 : 0.06;
          }
          const usaCartaHover = links.some(l => l.deckNome === d.nome && l.cardNome === st.hoverCarta);
          if (usaCartaHover || d.nome === st.sub) return 1;
          return 0.06;
        }
        if (!st.sub) return 1;
        if (d.tipo === "deck") return d.nome === st.sub ? 1 : 0.06;
        return cartasDoSubFocado.has(d.nome) ? 1 : 0.05;
      });

    circles
      .attr("r", d => (d.tipo === "card" && st.hoverCarta === d.nome) ? 11 : (d.tipo === "deck" ? raioDeck(d.tamanho) : 7))
      .attr("fill", d => {
        if (d.tipo === "card" && st.hoverCarta === d.nome) return "#f59e0b";
        if (d.tipo === "deck") return colorsMacro[d.macro] || "#475569";
        return (st.sub && cartasDoSubFocado.has(d.nome)) ? "#1e293b" : "#334155";
      })
      .attr("stroke", d => (d.tipo === "deck" && d.nome === st.sub) ? "#0f172a" : "#ffffff")
      .attr("stroke-width", d => (d.tipo === "deck" && d.nome === st.sub) ? 3.5 : (d.tipo === "deck" ? 2.5 : 1.5));

    labels.style("display", d => {
      if (d.tipo === "deck") return "block";
      return (st.hoverCarta && d.nome === st.hoverCarta) ? "block" : "none";
    });
  }

  // Observa mudanças externas vindas da célula `tabelaRedeCartas` via intervalo leve ou evento customizado
  window.addEventListener("atualizar-rede-mtg", () => sincronizarVisual());
  window.addEventListener("reiniciar-simulacao-rede", () => {
    sincronizarVisual();
    simulation.alpha(0.35).restart();
  });

  function dispararAtualizacao(novoEstado, reativarSimulacao = false) {
    const proximo = { ...mutEstadoRede.value, ...novoEstado };
    mutEstadoRede.value = proximo;
    sincronizarVisual();
    window.dispatchEvent(new CustomEvent("atualizar-tabela-mtg"));
    if (reativarSimulacao) simulation.alpha(0.35).restart();

    // Propaga a seleção da Rede para os demais gráficos da Tela 2 (Ameaças, Chord, Sideboard, Top 1-8)
    window._origemFiltro = "REDE";
    if (proximo.carta) {
      const decksDaCarta = [...new Set(
        links.filter(l => l.cardNome === proximo.carta).map(l => l.deckNome)
      )];
      mutCarta.value = proximo.carta;
      mutArquetipos.value = decksDaCarta;
    } else if (proximo.sub) {
      mutCarta.value = null;
      mutArquetipos.value = [proximo.sub];
    } else if (proximo.preset === "CUSTOM") {
      // Ajuste: mantém a seleção personalizada ao clicar em "Seleção (N)"
      mutCarta.value = null;
      mutArquetipos.value = [...(proximo.customSubs || [])];
    } else if (proximo.preset !== "TOP12") {
      const decksDoMacro = nodes
        .filter(n => n.tipo === "deck" && n.macro === proximo.preset)
        .map(n => n.nome);
      mutCarta.value = null;
      mutArquetipos.value = decksDoMacro;
    } else {
      mutCarta.value = null;
      mutArquetipos.value = [];
    }
  }

  botoesPreset.on("click", (event, d) => {
    event.stopPropagation();
    dispararAtualizacao({ preset: d.id, sub: null, carta: null, hoverCarta: null }, true);
  });

  node
    .on("mouseenter", (event, d) => {
      const st = mutEstadoRede.value;
      if (d.tipo === "card") {
        // Se há um subarquétipo selecionado, só permite hover nas cartas pertencentes a ele
        if (st.sub && !links.some(l => l.deckNome === st.sub && l.cardNome === d.nome)) return;

        mutEstadoRede.value = { ...st, hoverCarta: d.nome };
        sincronizarVisual();

        const qtdDecks = links.filter(l => l.cardNome === d.nome).length;
        tooltipImg.style("display", "block").attr("src", d.imagemUrl);
        tooltipInfo.html(
          `<strong style="color:#0f172a;">${d.nome}</strong><br/>` +
          `Usada em ${qtdDecks} subarquétipos<br/>` +
          `<span style="color:#b45309;font-weight:600;">Clique para ver todos os macros</span>`
        );
      } else {
        tooltipImg.style("display", "none");
        const rel = st.carta ? links.find(l => l.deckNome === d.nome && l.cardNome === st.carta) : null;
        tooltipInfo.html(
          `<strong style="color:#0f172a;">${d.nome}</strong><br/>` +
          `Macro: ${d.macro} (${d.tamanho} listas)` +
          (rel
            ? `<br/>Usa <strong>${st.carta}</strong> em <strong>${rel.pct}%</strong> das listas`
            : `<br/><span style="color:#1d4ed8;font-weight:600;">Clique para filtrar suas cartas</span>`)
        );
      }
      posicionarTooltip(event);
      tooltip.style("opacity", 1);
    })
    .on("mousemove", posicionarTooltip)
    .on("mouseleave", (event, d) => {
      if (d.tipo === "card") {
        const st = mutEstadoRede.value;
        if (st.hoverCarta === d.nome) {
          mutEstadoRede.value = { ...st, hoverCarta: null };
          sincronizarVisual();
        }
      }
      tooltip.style("opacity", 0);
    })
    .on("click", (event, d) => {
      event.stopPropagation();
      const st = mutEstadoRede.value;
      if (d.tipo === "card") {
        if (st.sub && !links.some(l => l.deckNome === st.sub && l.cardNome === d.nome)) return;
        dispararAtualizacao({ sub: null, carta: st.carta === d.nome ? null : d.nome, hoverCarta: null }, true);
      } else if (d.tipo === "deck") {
        const novoSub = st.carta ? d.nome : (st.sub === d.nome ? null : d.nome);
        dispararAtualizacao({ carta: null, sub: novoSub, hoverCarta: null }, Boolean(st.carta));
      }
    });

  svg.on("click", () => {
    const st = mutEstadoRede.value;
    if (st.carta || st.sub) {
      dispararAtualizacao({ carta: null, sub: null, hoverCarta: null }, Boolean(st.carta));
    }
  });

  simulation.on("tick", () => {
    const st = mutEstadoRede.value;

    nodes.forEach(d => {
      if (st.carta && d.tipo === "card" && d.nome === st.carta) {
        d.fx = width / 2;
        d.fy = height / 2;
        d.x = width / 2;
        d.y = height / 2;
      } else {
        // Libera a fixação caso não esteja sendo arrastado manualmente
        if (d.tipo === "card") {
          d.fx = null;
          d.fy = null;
        }
        d.x = Math.max(75, Math.min(width - 75, d.x));
        d.y = Math.max(48, Math.min(height - 35, d.y));
      }
    });

    link
      .attr("x1", d => d.source.x)
      .attr("y1", d => d.source.y)
      .attr("x2", d => d.target.x)
      .attr("y2", d => d.target.y);

    node.attr("transform", d => `translate(${d.x},${d.y})`);
  });

  sincronizarVisual();
  return wrapper.node();
}

// Tabela ligada à rede de sinergia
export function tabelaRedeCartas({ dadosRedeBase, mutCarta, mutArquetipos, mutEstadoRede }) {
  const { nodes, links, top12GeralNomes, colorsMacro } = dadosRedeBase;

  const mapaCategoria = {
    CREATURES: "Criatura", CREATURE: "Criatura",
    LANDS: "Terreno", LAND: "Terreno",
    "OTHER SPELLS": "Mágica / Artefato",
    INSTANTS: "Mágica Instantânea", INSTANT: "Mágica Instantânea",
    SORCERIES: "Feitiço", SORCERY: "Feitiço",
    ARTIFACTS: "Artefato", ARTIFACT: "Artefato",
    ENCHANTMENTS: "Encantamento", ENCHANTMENT: "Encantamento",
    REMOVAL: "Remoção"
  };
  const traduzirCat = cat => mapaCategoria[String(cat || "").trim().toUpperCase()] || cat || "—";

  let termoBusca = "";

  const wrapper = d3.create("div")
    .style("font-family", "sans-serif")
    .style("position", "relative")
    .style("background", "#ffffff")
    .style("border", "1px solid #e2e8f0")
    .style("border-radius", "10px")
    .style("padding", "18px 20px")
    .style("box-shadow", "0 1px 3px rgba(0,0,0,0.05)");

  // Cabeçalho da Tabela
  const header = wrapper.append("div")
    .style("display", "flex")
    .style("flex-wrap", "wrap")
    .style("justify-content", "space-between")
    .style("align-items", "center")
    .style("gap", "10px")
    .style("margin-bottom", "12px");

  const titulos = header.append("div");
  const tituloTabela = titulos.append("h3")
    .style("margin", "0 0 3px 0")
    .style("font-size", "16px")
    .style("color", "#1a202c");

  const subtituloTabela = titulos.append("p")
    .style("margin", "0")
    .style("font-size", "12.5px")
    .style("color", "#64748b");

  const acoes = header.append("div")
    .style("display", "flex")
    .style("align-items", "center")
    .style("gap", "8px");

  const inputBusca = acoes.append("input")
    .attr("type", "text")
    .attr("placeholder", "Buscar carta na tabela...")
    .style("padding", "6px 10px")
    .style("width", "220px")
    .style("border", "1px solid #cbd5e1")
    .style("border-radius", "6px")
    .style("font-size", "12.5px")
    .on("input", function() {
      termoBusca = this.value.trim().toLowerCase();
      renderizar();
    });

  const btnVoltar = acoes.append("button")
    .style("display", "none")
    .style("padding", "6px 11px")
    .style("font-size", "12px")
    .style("font-weight", "600")
    .style("border-radius", "6px")
    .style("border", "1px solid #cbd5e1")
    .style("background", "#f8fafc")
    .style("color", "#1e293b")
    .style("cursor", "pointer")
    .text("Limpar seleção ✕")
    .on("click", () => {
      notificarRede({ carta: null, sub: null, hoverCarta: null }, true);
      window.dispatchEvent(new CustomEvent("reiniciar-simulacao-rede"));
      renderizar();
    });

  // Tooltip Scryfall
  const tooltip = wrapper.append("div")
    .style("position", "fixed")
    .style("pointer-events", "none")
    .style("opacity", 0)
    .style("z-index", 9999)
    .style("background", "#DDDDDF")
    .style("color", "#1a202c")
    .style("padding", "8px")
    .style("border-radius", "10px")
    .style("box-shadow", "0 12px 28px rgba(0, 0, 0, 0.35)")
    .style("width", "205px");

  const tooltipImg = tooltip.append("img")
    .style("width", "100%")
    .style("border-radius", "7px")
    .style("display", "block");

  const tooltipInfo = tooltip.append("div")
    .style("margin-top", "5px")
    .style("font-size", "11.5px")
    .style("text-align", "center");

  function posicionarTooltip(event) {
    const largura = 220, altura = 335, margem = 14;
    const left = (event.clientX + largura + margem > window.innerWidth)
      ? event.clientX - largura - margem
      : event.clientX + margem;
    const top = (event.clientY + altura + margem > window.innerHeight)
      ? Math.max(margem, window.innerHeight - altura - margem)
      : event.clientY + margem;
    tooltip.style("left", `${left}px`).style("top", `${top}px`);
  }

  // Container com rolagem vertical confortável
  const scrollBox = wrapper.append("div")
    .style("max-height", "360px")
    .style("overflow-y", "auto")
    .style("border", "1px solid #e2e8f0")
    .style("border-radius", "8px");

  const tabela = scrollBox.append("table")
    .style("width", "100%")
    .style("border-collapse", "collapse")
    .style("font-size", "12.5px");

  const thead = tabela.append("thead")
    .style("position", "sticky")
    .style("top", "0")
    .style("background", "#f1f5f9")
    .style("z-index", "2");

  const tbody = tabela.append("tbody");

  function propagarTabelaParaTela2(proximo) {
    window._origemFiltro = "REDE";
    if (proximo.carta) {
      const decksDaCarta = [...new Set(
        links.filter(l => l.cardNome === proximo.carta).map(l => l.deckNome)
      )];
      mutCarta.value = proximo.carta;
      mutArquetipos.value = decksDaCarta;
    } else if (proximo.sub) {
      mutCarta.value = null;
      mutArquetipos.value = [proximo.sub];
    } else if (proximo.preset === "CUSTOM") {
      // Ajuste: mantém a seleção personalizada ao clicar em "Seleção (N)"
      mutCarta.value = null;
      mutArquetipos.value = [...(proximo.customSubs || [])];
    } else if (proximo.preset !== "TOP12") {
      const decksDoMacro = nodes
        .filter(n => n.tipo === "deck" && n.macro === proximo.preset)
        .map(n => n.nome);
      mutCarta.value = null;
      mutArquetipos.value = decksDoMacro;
    } else {
      mutCarta.value = null;
      mutArquetipos.value = [];
    }
  }

  function notificarRede(novoEstado, propagarGlobal = true) {
    const proximo = { ...mutEstadoRede.value, ...novoEstado };
    mutEstadoRede.value = proximo;
    window.dispatchEvent(new CustomEvent("atualizar-rede-mtg"));
    if (propagarGlobal) propagarTabelaParaTela2(proximo);
  }

  function renderizar() {
    const st = mutEstadoRede.value;
    thead.html("");
    tbody.html("");

    btnVoltar.style("display", (st.carta || st.sub) ? "inline-block" : "none");

    // CASO 1: Uma CARTA foi selecionada -> Lista todos os subarquétipos (de todos os Macros) que usam a carta
    if (st.carta) {
      tituloTabela.text(`Subarquétipos que utilizam ${st.carta}`);
      subtituloTabela.text("Clique em um subarquétipo abaixo para focar nele na rede acima.");
      inputBusca.style("display", "none");

      const trHead = thead.append("tr");
      ["Subarquétipo", "Macro", "Presença (%)", "Cópias Main", "Cópias Side"].forEach((col, i) => {
        trHead.append("th")
          .style("text-align", i >= 2 ? "right" : "left")
          .style("padding", "9px 12px")
          .style("color", "#475569")
          .style("font-weight", "600")
          .style("border-bottom", "1px solid #e2e8f0")
          .text(col);
      });

      const linhasDecks = links
        .filter(l => l.cardNome === st.carta)
        .sort((a, b) => b.pct - a.pct || b.peso - a.peso);

      linhasDecks.forEach(item => {
        const tr = tbody.append("tr")
          .style("border-bottom", "1px solid #f1f5f9")
          .style("cursor", "pointer")
          .on("mouseenter", function() { d3.select(this).style("background", "#f8fafc"); })
          .on("mouseleave", function() { d3.select(this).style("background", "transparent"); })
          .on("click", () => {
            notificarRede({ carta: null, sub: item.deckNome, hoverCarta: null });
            renderizar();
          });

        tr.append("td").style("padding", "8px 12px").style("font-weight", "600").style("color", "#1e293b").text(item.deckNome);
        tr.append("td").style("padding", "8px 12px").append("span")
          .style("font-size", "11px").style("font-weight", "700")
          .style("color", colorsMacro[item.macroDeck] || "#475569").text(item.macroDeck);
        tr.append("td").style("padding", "8px 12px").style("text-align", "right").style("font-weight", "700")
          .text(`${item.pct}% (${item.peso}/${item.totalDeck})`);
        tr.append("td").style("padding", "8px 12px").style("text-align", "right").style("color", "#475569")
          .text(item.avgMain > 0 ? item.avgMain.toFixed(1).replace(".", ",") : "—");
        tr.append("td").style("padding", "8px 12px").style("text-align", "right").style("color", "#475569")
          .text(item.avgSide > 0 ? item.avgSide.toFixed(1).replace(".", ",") : "—");
      });
      return;
    }

    // CASO 2: Lista de CARTAS filtrada pelo recorte da rede
    inputBusca.style("display", "block");

    const setCustom = new Set(st.customSubs || []);
    const decksVisiveis = new Set(
      nodes
        .filter(n => n.tipo === "deck")
        .filter(n => {
          if (st.preset === "CUSTOM") return setCustom.has(n.nome);
          if (st.preset === "TOP12") return top12GeralNomes.has(n.nome);
          return n.macro === st.preset && n.elegivelPreset;
        })
        .map(n => n.nome)
    );

    const linksDoRecorte = st.sub
      ? links.filter(l => l.deckNome === st.sub)
      : links.filter(l => decksVisiveis.has(l.deckNome));

    tituloTabela.text(
      st.sub
        ? `Cartas utilizadas por ${st.sub}`
        : st.preset === "CUSTOM"
          ? `Cartas na Seleção Personalizada (${(st.customSubs || []).length} ${st.customSubs.length === 1 ? "deck" : "decks"})`
          : `Cartas no Recorte (${st.preset === "TOP12" ? "Top 12 Geral" : st.preset})`
    );
    subtituloTabela.text("Passe o mouse para localizar na rede ou clique na linha para expandir todos os subarquétipos.");

    const trHead = thead.append("tr");
    const cols = st.sub
      ? ["Carta", "Categoria", "Presença (%)", "Média Main", "Média Side"]
      : ["Carta", "Categoria", "Subarquétipos no Recorte", "Total de Listas"];

    cols.forEach((col, i) => {
      trHead.append("th")
        .style("text-align", i >= 2 ? "right" : "left")
        .style("padding", "9px 12px")
        .style("color", "#475569")
        .style("font-weight", "600")
        .style("border-bottom", "1px solid #e2e8f0")
        .text(col);
    });

    let linhasCartas = d3.rollups(
        linksDoRecorte,
        v => ({
          qtdDecks: v.length,
          totalListas: d3.sum(v, d => d.peso),
          pctSingle: v[0].pct,
          avgMain: v[0].avgMain,
          avgSide: v[0].avgSide,
          categoria: v[0].categoria
        }),
        d => d.cardNome
      )
      .map(([carta, info]) => ({
        carta,
        ...info,
        imagemUrl: `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(carta)}&format=image&version=normal`
      }))
      .sort((a, b) => st.sub
        ? (b.pctSingle - a.pctSingle || b.totalListas - a.totalListas)
        : (b.qtdDecks - a.qtdDecks || b.totalListas - a.totalListas)
      );

    if (termoBusca) {
      linhasCartas = linhasCartas.filter(c => c.carta.toLowerCase().includes(termoBusca));
    }

    if (linhasCartas.length === 0) {
      tbody.append("tr").append("td")
        .attr("colspan", cols.length)
        .style("padding", "18px")
        .style("text-align", "center")
        .style("color", "#94a3b8")
        .text("Nenhuma carta encontrada para essa busca.");
      return;
    }

    linhasCartas.forEach(item => {
      const tr = tbody.append("tr")
        .style("border-bottom", "1px solid #f1f5f9")
        .style("cursor", "pointer")
        .style("transition", "background 0.1s ease")
        .on("mouseenter", function(event) {
          d3.select(this).style("background", "#fef3c7");
          notificarRede({ hoverCarta: item.carta }, false); // false = não altera arquetiposTela2 no hover
          tooltipImg.style("display", "block").attr("src", item.imagemUrl);
          tooltipInfo.html(`<strong>${item.carta}</strong><br/><span style="color:#b45309">Clique para destacar na rede</span>`);
          posicionarTooltip(event);
          tooltip.style("opacity", 1);
        })
        .on("mousemove", posicionarTooltip)
        .on("mouseleave", function() {
          d3.select(this).style("background", "transparent");
          notificarRede({ hoverCarta: null }, false); // false = não altera arquetiposTela2 ao sair
          tooltip.style("opacity", 0);
        })
        .on("click", () => {
          tooltip.style("opacity", 0);
          window._origemFiltro = "REDE";
          notificarRede({ sub: null, carta: item.carta, hoverCarta: null }, true);
          window.dispatchEvent(new CustomEvent("reiniciar-simulacao-rede"));
          renderizar();
        });

      tr.append("td").style("padding", "8px 12px").style("font-weight", "600").style("color", "#1e293b").text(item.carta);
      tr.append("td").style("padding", "8px 12px").style("color", "#64748b").text(traduzirCat(item.categoria));

      if (st.sub) {
        tr.append("td").style("padding", "8px 12px").style("text-align", "right").style("font-weight", "700").text(`${item.pctSingle}%`);
        tr.append("td").style("padding", "8px 12px").style("text-align", "right").text(item.avgMain > 0 ? item.avgMain.toFixed(1).replace(".", ",") : "—");
        tr.append("td").style("padding", "8px 12px").style("text-align", "right").text(item.avgSide > 0 ? item.avgSide.toFixed(1).replace(".", ",") : "—");
      } else {
        tr.append("td").style("padding", "8px 12px").style("text-align", "right").text(`${item.qtdDecks} decks`);
        tr.append("td").style("padding", "8px 12px").style("text-align", "right").style("font-weight", "600").text(item.totalListas);
      }
    });
  }

  window.addEventListener("atualizar-tabela-mtg", () => renderizar());
  renderizar();

  return wrapper.node();
}

// Barras empilhadas: colocações Top 1-8 por subarquétipo
export function colunasTop8Subarquetipos({ decks_pauper, arquetiposTela2, mutCarta, mutArquetipos }) {
  // 1. Padroniza a grafia dos Subarquétipos (ex: "RG Ruby Storm" vs "Rg Ruby Storm")
  const contagemGrafias = new Map();
  for (const row of decks_pauper) {
    const raw = String(row.Sub_Archetype || "").trim().replace(/\s+/g, " ");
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

  // 2. Filtra decks_pauper apenas para posições Top 1 a 8 e aplica o filtro coordenado da Tela 2 (por Sub_Archetype)
  const temFiltroTela2 = arquetiposTela2.length > 0;
  const setFiltroTela2 = new Set(arquetiposTela2);

  const dadosTop8 = decks_pauper
    .map(d => {
      const rawSub = String(d.Sub_Archetype || "").trim().replace(/\s+/g, " ");
      const subPadronizado = rawSub ? (nomeCanonicoSub.get(rawSub.toLowerCase()) || rawSub) : "";
      return { ...d, Sub_Archetype_Limpo: subPadronizado };
    })
    .filter(d => {
      const pos = Number(d.Rank);
      const isTop8 = Number.isFinite(pos) && pos >= 1 && pos <= 8;
      if (!isTop8 || !d.Sub_Archetype_Limpo) return false;
      if (temFiltroTela2 && !setFiltroTela2.has(d.Sub_Archetype_Limpo)) return false;
      return true;
    });

  // 3. Categorias de colocação
  const todasFaixas = ["1º Lugar", "2º Lugar", "3º–4º Lugar", "5º–8º Lugar"];
  const coresFaixas = d3.scaleOrdinal()
    .domain(todasFaixas)
    .range(["#00A087", "#9B59B6", "#E69F00", "#D64F36"]);

  function classificarRank(rank) {
    const r = Number(rank);
    if (r === 1) return "1º Lugar";
    if (r === 2) return "2º Lugar";
    if (r <= 4) return "3º–4º Lugar";
    return "5º–8º Lugar";
  }

  // 4. Agrupa por Sub_Archetype_Limpo
  const dadosBase = d3.rollups(
      dadosTop8,
      v => {
        const contagem = { "1º Lugar": 0, "2º Lugar": 0, "3º–4º Lugar": 0, "5º–8º Lugar": 0 };
        for (const row of v) {
          contagem[classificarRank(row.Rank)]++;
        }
        return {
          ...contagem,
          total: v.length,
          arquetipoPai: v[0].Archetype
        };
      },
      d => d.Sub_Archetype_Limpo
    )
    .map(([subarquetipo, vals]) => ({ subarquetipo, ...vals }))
    .sort((a, b) => b.total - a.total || b["1º Lugar"] - a["1º Lugar"])
    .slice(0, temFiltroTela2 ? 12 : 10);

  let faixaFocada = null;

  // 5. Estrutura visual e Cabeçalho
  const wrapper = d3.create("div")
    .style("font-family", "sans-serif")
    .style("position", "relative")
    .style("background", "#ffffff")
    .style("border", "1px solid #e2e8f0")
    .style("border-radius", "10px")
    .style("padding", "18px 20px")
    .style("box-shadow", "0 1px 3px rgba(0,0,0,0.05)");

  const header = wrapper.append("div")
    .style("display", "flex")
    .style("flex-wrap", "wrap")
    .style("justify-content", "space-between")
    .style("align-items", "flex-start")
    .style("gap", "12px")
    .style("margin-bottom", "14px");

  const titulos = header.append("div");
  titulos.append("h3")
    .style("margin", "0 0 3px 0")
    .style("font-size", "16px")
    .style("color", "#1a202c")
    .text(
      !temFiltroTela2
        ? "Distribuição de Colocações Top 1–8 por Sub-Arquétipo (Top 10 Geral)"
        : arquetiposTela2.length === 1
          ? `Colocações Top 1–8 — ${arquetiposTela2[0]}`
          : `Colocações Top 1–8 (${arquetiposTela2.length} subarquétipos selecionados)`
    );

  const subtitulo = titulos.append("div")
    .style("font-size", "12.5px")
    .style("color", "#64748b")
    .text("Clique em uma posição na legenda para alinhá-la à esquerda e comparar diretamente");

  const legenda = header.append("div")
    .style("display", "flex")
    .style("flex-wrap", "wrap")
    .style("gap", "8px")
    .style("font-size", "12px");

  const botoesLegenda = legenda.selectAll("button.leg-btn")
    .data(todasFaixas)
    .join("button")
    .attr("class", "leg-btn")
    .style("display", "flex")
    .style("align-items", "center")
    .style("gap", "6px")
    .style("padding", "5px 10px")
    .style("border-radius", "6px")
    .style("border", "1px solid #e2e8f0")
    .style("background", "#f8fafc")
    .style("color", "#334155")
    .style("font-weight", "600")
    .style("cursor", "pointer")
    .style("transition", "all 0.15s ease");

  botoesLegenda.append("span")
    .style("width", "11px")
    .style("height", "11px")
    .style("border-radius", "3px")
    .style("background", d => coresFaixas(d));

  botoesLegenda.append("span").text(d => d);

  if (dadosBase.length === 0) {
    wrapper.append("p")
      .style("color", "#718096")
      .style("font-size", "13px")
      .text("Nenhum registro de Top 8 encontrado para o filtro atual.");
    return wrapper.node();
  }

  const tooltip = wrapper.append("div")
    .style("position", "fixed")
    .style("pointer-events", "none")
    .style("opacity", 0)
    .style("z-index", 9999)
    .style("background", "#efefef")
    .style("color", "black")
    .style("padding", "10px 12px")
    .style("border-radius", "8px")
    .style("font-size", "12px")
    .style("line-height", "1.45")
    .style("box-shadow", "0 10px 25px rgba(0,0,0,0.25)");

  // 6. Dimensões do SVG Horizontal
  const width = 760;
  const barHeight = 34;
  const margin = { top: 10, right: 55, bottom: 42, left: 175 };
  const height = Math.max(dadosBase.length, 1) * barHeight + margin.top + margin.bottom;

  const x = d3.scaleLinear()
    .domain([0, d3.max(dadosBase, d => d.total) || 1])
    .nice()
    .range([margin.left, width - margin.right]);

  const y = d3.scaleBand()
    .domain(dadosBase.map(d => d.subarquetipo))
    .range([margin.top, height - margin.bottom])
    .padding(0.26);

  const svg = wrapper.append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .style("width", "100%")
    .style("height", "auto")
    .style("overflow", "visible");

  svg.append("g")
    .attr("transform", `translate(0, ${height - margin.bottom})`)
    .call(d3.axisBottom(x).ticks(6).tickFormat(d3.format("d")))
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
    .attr("y", height - 6)
    .attr("text-anchor", "middle")
    .attr("font-size", "11.5px")
    .attr("font-weight", "600")
    .attr("fill", "#4a5568")
    .text("Quantidade de Aparições no Top 8");

  const eixoY = svg.append("g")
    .attr("transform", `translate(${margin.left}, 0)`);

  const camadaBarras = svg.append("g");
  const camadaTotais = svg.append("g");

  // 7. Função de Atualização Dinâmica
  function atualizarGrafico(animar = true) {
    const t = svg.transition().duration(animar ? 450 : 0).ease(d3.easeCubicOut);

    botoesLegenda
      .style("background", d => faixaFocada === d ? "#1e293b" : "#f8fafc")
      .style("color", d => faixaFocada === d ? "#ffffff" : "#334155")
      .style("border-color", d => faixaFocada === d ? "#1e293b" : "#e2e8f0");

    subtitulo.html(
      faixaFocada
        ? `Alinhado por <strong>${faixaFocada}</strong> (clique novamente na legenda para voltar à ordem por Total)`
        : "Clique em uma posição na legenda para alinhá-la à esquerda e comparar diretamente"
    );

    const ordemChaves = faixaFocada
      ? [faixaFocada, ...todasFaixas.filter(f => f !== faixaFocada)]
      : todasFaixas;

    const dadosOrdenados = [...dadosBase].sort((a, b) => {
      if (faixaFocada) {
        return b[faixaFocada] - a[faixaFocada] || b.total - a.total;
      }
      return b.total - a.total || b["1º Lugar"] - a["1º Lugar"];
    });

    y.domain(dadosOrdenados.map(d => d.subarquetipo));

    eixoY.transition(t)
      .call(d3.axisLeft(y).tickSizeOuter(0))
      .call(g => {
        g.select(".domain").attr("stroke", "#cbd5e0");
        g.selectAll(".tick line").attr("stroke", "#cbd5e0");
        g.selectAll("text").attr("font-size", "11.5px").attr("fill", "#2d3748");
      });

    const series = d3.stack().keys(ordemChaves)(dadosOrdenados);

    const segmentos = series.flatMap(serie =>
      serie.map(seg => ({
        subarquetipo: seg.data.subarquetipo,
        faixa: serie.key,
        x0: seg[0],
        x1: seg[1],
        valor: seg[1] - seg[0],
        data: seg.data
      }))
    );

    const rects = camadaBarras.selectAll("rect.seg")
      .data(segmentos, d => `${d.subarquetipo}__${d.faixa}`);

    rects.join(
      enter => enter.append("rect")
        .attr("class", "seg")
        .attr("y", d => y(d.subarquetipo))
        .attr("height", y.bandwidth())
        .attr("x", d => x(d.x0))
        .attr("width", d => Math.max(0, x(d.x1) - x(d.x0)))
        .attr("fill", d => coresFaixas(d.faixa))
        .attr("stroke", "#ffffff")
        .attr("stroke-width", 1)
        .style("cursor", "pointer"),
      update => update,
      exit => exit.remove()
    )
    .on("mouseenter", function(event, d) {
      d3.select(this).attr("opacity", 0.85);
      const item = d.data;
      const pct1 = item.total > 0 ? ((item["1º Lugar"] / item.total) * 100).toFixed(1).replace(".", ",") : "0,0";
      tooltip
        .style("opacity", 1)
        .html(
          `<strong>${item.subarquetipo}</strong> <span style="color:#2c2c2c">(${item.arquetipoPai})</span><br/>` +
          `Total Top 8: <strong>${item.total}</strong><br/>` +
          `<span style="color:#00A087">●</span> 1º Lugar: <strong>${item["1º Lugar"]}</strong> (${pct1}%)<br/>` +
          `<span style="color:#9B59B6">●</span> 2º Lugar: <strong>${item["2º Lugar"]}</strong><br/>` +
          `<span style="color:#E69F00">●</span> 3º–4º Lugar: <strong>${item["3º–4º Lugar"]}</strong><br/>` +
          `<span style="color:#D64F36">●</span> 5º–8º Lugar: <strong>${item["5º–8º Lugar"]}</strong>`
        );
    })
    .on("mousemove", event => {
      const left = (event.clientX + 220 > window.innerWidth) ? event.clientX - 210 : event.clientX + 14;
      tooltip.style("left", `${left}px`).style("top", `${event.clientY - 20}px`);
    })
    .on("mouseleave", function() {
      d3.select(this).attr("opacity", 1);
      tooltip.style("opacity", 0);
    })
    .on("click", (event, d) => {
      // Sincroniza o SUBARQUÉTIPO clicado com o Chord Diagram, Rede e Cards de Ameaças
      const sub = d.data.subarquetipo;
      const jaAtivo = !mutCarta.value &&
        arquetiposTela2.length === 1 &&
        arquetiposTela2[0] === sub;
      mutCarta.value = null;
      mutArquetipos.value = jaAtivo ? [] : [sub];
    })
    .transition(t)
    .attr("y", d => y(d.subarquetipo))
    .attr("height", y.bandwidth())
    .attr("x", d => x(d.x0))
    .attr("width", d => Math.max(0, x(d.x1) - x(d.x0)))
    .attr("opacity", d => (faixaFocada && d.faixa !== faixaFocada) ? 0.35 : 1);

    const labels = camadaTotais.selectAll("text.val")
      .data(dadosOrdenados, d => d.subarquetipo);

    labels.join(
      enter => enter.append("text")
        .attr("class", "val")
        .attr("x", d => x(d.total) + 8)
        .attr("y", d => y(d.subarquetipo) + y.bandwidth() / 2)
        .attr("dy", "0.35em")
        .attr("font-size", "11.5px")
        .attr("font-weight", "700")
        .attr("fill", "#1e293b"),
      update => update,
      exit => exit.remove()
    )
    .transition(t)
    .attr("x", d => x(d.total) + 8)
    .attr("y", d => y(d.subarquetipo) + y.bandwidth() / 2)
    .text(d => faixaFocada ? `${d[faixaFocada]} / ${d.total}` : `${d.total}`);
  }

  botoesLegenda.on("click", (event, faixa) => {
    faixaFocada = (faixaFocada === faixa) ? null : faixa;
    atualizarGrafico(true);
  });

  atualizarGrafico(false);

  return wrapper.node();
}

// Lollipop: cartas exclusivas de sideboard
export function graficoSideboardTela2({ decks_pauper, meta_macro, arquetiposTela2, estats_cartas }) {
  // 1. Paleta padronizada
  const colors = {
    GERAL: "#FF7033",
    CONTROL: "#648FFF",
    COMBO: "#13C276",
    AGGRO: "#DC267F"
  };

  // 2. Mapeia Sub_Archetype (padronizado) -> Archetype pai e Macro_Archetype via decks_pauper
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

  const subParaArquetipoPai = new Map();
  const deckParaMacro = new Map();

  for (const row of decks_pauper) {
    const rawSub = String(row.Sub_Archetype || row.Archetype || "").trim().replace(/\s+/g, " ");
    const arqPai = String(row.Archetype || "").trim();
    const macro = String(row.Macro_Archetype || "").trim().toUpperCase();

    if (rawSub) {
      const subPadronizado = nomeCanonicoSub.get(rawSub.toLowerCase()) || rawSub;
      if (arqPai) subParaArquetipoPai.set(subPadronizado, arqPai);
      if (macro) deckParaMacro.set(subPadronizado, macro);
    }
    if (arqPai && macro && !deckParaMacro.has(arqPai)) {
      deckParaMacro.set(arqPai, macro);
    }
  }

  if (typeof meta_macro !== "undefined") {
    for (const [macro, decks] of Object.entries(meta_macro)) {
      for (const [deck] of decks) {
        if (!deckParaMacro.has(deck)) deckParaMacro.set(deck, macro);
      }
    }
  }

  // 3. Traduz os Subarquétipos selecionados em arquetiposTela2 para os Archetypes correspondentes
  const temFiltroTela2 = arquetiposTela2.length > 0;
  const arquetiposPaiFiltrados = new Set();

  if (temFiltroTela2) {
    for (const item of arquetiposTela2) {
      const pai = subParaArquetipoPai.get(item) || item;
      if (pai) arquetiposPaiFiltrados.add(pai);
    }
  }

  const baseFiltrada = temFiltroTela2
    ? estats_cartas.filter(d => arquetiposPaiFiltrados.has(String(d.Archetype || "").trim()))
    : estats_cartas;

  const macrosAtivos = new Set(
    arquetiposTela2.map(deck => deckParaMacro.get(deck)).filter(Boolean)
  );
  const corTema = (temFiltroTela2 && macrosAtivos.size === 1)
    ? colors[[...macrosAtivos][0]]
    : colors.GERAL;

  // 4. Total de decks únicos no recorte
  const decksPorArquetipo = new Map();
  for (const d of baseFiltrada) {
    const arq = String(d.Archetype || "").trim();
    if (arq && !decksPorArquetipo.has(arq)) {
      decksPorArquetipo.set(arq, Number(d.Total_Decks_Archetype) || 0);
    }
  }
  const totalDecksRecorte = d3.sum(decksPorArquetipo.values());

  // 5. Filtra cartas EXCLUSIVAS de Sideboard (Only_Main_Decks === 0 e Only_Side_Decks > 0)
  const cartasSideboard = baseFiltrada.filter(d =>
    Number(d.Only_Main_Decks) === 0 &&
    Number(d.Only_Side_Decks) > 0
  );

  const top10Side = d3.rollups(
      cartasSideboard,
      v => {
        const decksSide = d3.sum(v, d => Number(d.Only_Side_Decks) || 0);
        const totalCopiasSide = d3.sum(v, d => (Number(d.Avg_Side_Copies) || 0) * (Number(d.Only_Side_Decks) || 0));
        const mediaCopias = decksSide > 0 ? totalCopiasSide / decksSide : 0;
        const pctSide = totalDecksRecorte > 0 ? (decksSide / totalDecksRecorte) * 100 : 0;

        return { decksSide, pctSide, mediaCopias };
      },
      d => d.Card
    )
    .map(([carta, m]) => ({
      carta,
      decksSide: m.decksSide,
      pctSide: m.pctSide,
      mediaCopias: m.mediaCopias,
      imagemUrl: `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(carta)}&format=image&version=normal`
    }))
    .filter(d => d.carta && d.decksSide > 0)
    .sort((a, b) => b.pctSide - a.pctSide || b.decksSide - a.decksSide)
    .slice(0, 10);

  // 6. Estrutura visual + Legenda de tamanho do círculo (Média de Cópias)
  const wrapper = d3.create("div")
    .style("font-family", "sans-serif")
    .style("position", "relative")
    .style("background", "#ffffff")
    .style("border", "1px solid #e2e8f0")
    .style("border-radius", "10px")
    .style("padding", "18px 20px")
    .style("box-shadow", "0 1px 3px rgba(0,0,0,0.05)");

  const topBar = wrapper.append("div")
    .style("display", "flex")
    .style("flex-wrap", "wrap")
    .style("justify-content", "space-between")
    .style("align-items", "flex-start")
    .style("gap", "12px")
    .style("margin-bottom", "14px");

  const titulos = topBar.append("div");
  const arqPaiUnico = arquetiposTela2.length === 1 ? subParaArquetipoPai.get(arquetiposTela2[0]) : null;
  const titulo = !temFiltroTela2
    ? "Plano de Game 2: Cartas Exclusivas de Sideboard (Top 10 Geral)"
    : arquetiposTela2.length === 1
      ? `Plano de Game 2: Sideboard Exclusivo — ${arquetiposTela2[0]}${arqPaiUnico && arqPaiUnico !== arquetiposTela2[0] ? ` (Arquétipo ${arqPaiUnico})` : ""}`
      : `Plano de Game 2: Sideboard Exclusivo (${arquetiposTela2.length} subarquétipos selecionados)`;

  titulos.append("h3")
    .style("margin", "0 0 3px 0")
    .style("font-size", "16px")
    .style("color", "#1a202c")
    .text(titulo);

  titulos.append("p")
    .style("margin", "0")
    .style("font-size", "12.5px")
    .style("color", "#64748b")
    .text("Posição horizontal indica adoção exclusiva pós-Game 1 (%); tamanho do círculo indica a média de cópias");

  if (top10Side.length === 0) {
    wrapper.append("p")
      .style("color", "#718096")
      .style("font-size", "13px")
      .text("Nenhuma carta exclusiva de sideboard encontrada para este recorte.");
    return wrapper.node();
  }

  // Escala do raio do círculo (1 a 4 cópias -> raio de 5.5px a 12.5px)
  const escalaRaio = d3.scaleSqrt()
    .domain([1, 4])
    .range([5.5, 12.5])
    .clamp(true);

  // Mini-legenda visual dos tamanhos de cópias no canto superior direito
  const legendaRaio = topBar.append("div")
    .style("display", "flex")
    .style("align-items", "center")
    .style("gap", "10px")
    .style("padding", "5px 10px")
    .style("background", "#f8fafc")
    .style("border", "1px solid #e2e8f0")
    .style("border-radius", "6px")
    .style("font-size", "11px")
    .style("color", "#475569");

  legendaRaio.append("span")
    .style("font-weight", "600")
    .text("Média de cópias:");

  [1, 2, 4].forEach(qtd => {
    const item = legendaRaio.append("span")
      .style("display", "inline-flex")
      .style("align-items", "center")
      .style("gap", "4px");

    const r = escalaRaio(qtd);
    item.append("svg")
      .attr("width", r * 2 + 2)
      .attr("height", r * 2 + 2)
      .append("circle")
      .attr("cx", r + 1)
      .attr("cy", r + 1)
      .attr("r", r)
      .attr("fill", corTema)
      .attr("fill-opacity", 0.85);

    item.append("span").text(`${qtd}x`);
  });

  // Tooltip
  const tooltip = wrapper.append("div")
    .style("position", "fixed")
    .style("pointer-events", "none")
    .style("opacity", 0)
    .style("z-index", 9999)
    .style("background", "#DDDDDF")
    .style("color", "black")
    .style("padding", "8px")
    .style("border-radius", "10px")
    .style("box-shadow", "0 12px 28px rgba(0, 0, 0, 0.35)")
    .style("transition", "opacity 0.12s ease")
    .style("width", "205px");

  const tooltipImg = tooltip.append("img")
    .style("width", "100%")
    .style("border-radius", "7px")
    .style("display", "block");

  const tooltipInfo = tooltip.append("div")
    .style("margin-top", "6px")
    .style("font-size", "11.5px")
    .style("line-height", "1.35")
    .style("text-align", "center");

  function posicionarTooltip(event) {
    const largura = 220, altura = 335, margem = 14;
    const left = (event.clientX + largura + margem > window.innerWidth)
      ? event.clientX - largura - margem
      : event.clientX + margem;
    const top = (event.clientY + altura + margem > window.innerHeight)
      ? Math.max(margem, window.innerHeight - altura - margem)
      : event.clientY + margem;
    tooltip.style("left", `${left}px`).style("top", `${top}px`);
  }

  // 7. Dimensões do SVG Lollipop
  const width = 760;
  const rowHeight = 36;
  const margin = { top: 12, right: 155, bottom: 42, left: 195 };
  const height = top10Side.length * rowHeight + margin.top + margin.bottom;

  const x = d3.scaleLinear()
    .domain([0, Math.min(100, Math.max(20, d3.max(top10Side, d => d.pctSide) * 1.15))])
    .nice()
    .range([margin.left, width - margin.right]);

  const y = d3.scaleBand()
    .domain(top10Side.map(d => d.carta))
    .range([margin.top, height - margin.bottom])
    .padding(0.28);

  const svg = wrapper.append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .style("width", "100%")
    .style("height", "auto");

  // Eixo X + Grade vertical
  svg.append("g")
    .attr("transform", `translate(0, ${height - margin.bottom})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(d => `${d}%`))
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
    .attr("y", height - 6)
    .attr("text-anchor", "middle")
    .attr("font-size", "11.5px")
    .attr("font-weight", "600")
    .attr("fill", "#4a5568")
    .text("Adoção Exclusiva no Sideboard (%)");

  // 8. Grupos Lollipop (Linha guia + Haste + Círculo na ponta)
  const itens = svg.append("g")
    .selectAll("g.lollipop")
    .data(top10Side)
    .join("g")
    .attr("class", "lollipop")
    .style("cursor", "pointer");

  // Linha de fundo sutil até a direita para facilitar leitura do nome à esquerda
  itens.append("line")
    .attr("x1", margin.left)
    .attr("x2", width - margin.right)
    .attr("y1", d => y(d.carta) + y.bandwidth() / 2)
    .attr("y2", d => y(d.carta) + y.bandwidth() / 2)
    .attr("stroke", "#f1f5f9")
    .attr("stroke-width", 1.5);

  // Haste do pirulito (do eixo 0 até o centro do círculo)
  const hastes = itens.append("line")
    .attr("x1", margin.left)
    .attr("x2", d => x(d.pctSide))
    .attr("y1", d => y(d.carta) + y.bandwidth() / 2)
    .attr("y2", d => y(d.carta) + y.bandwidth() / 2)
    .attr("stroke", corTema)
    .attr("stroke-width", 3)
    .attr("stroke-opacity", 0.75)
    .attr("stroke-linecap", "round");

  // Cabeça do pirulito (círculo proporcional à média de cópias)
  const circulos = itens.append("circle")
    .attr("cx", d => x(d.pctSide))
    .attr("cy", d => y(d.carta) + y.bandwidth() / 2)
    .attr("r", d => escalaRaio(d.mediaCopias))
    .attr("fill", corTema)
    .attr("fill-opacity", 0.9)
    .attr("stroke", "#ffffff")
    .attr("stroke-width", 2);

  // Rótulos à direita do círculo (deslocados pelo raio para não encostar na borda)
  itens.append("text")
    .attr("x", d => x(d.pctSide) + escalaRaio(d.mediaCopias) + 8)
    .attr("y", d => y(d.carta) + y.bandwidth() / 2)
    .attr("dy", "0.35em")
    .attr("font-size", "11.5px")
    .attr("font-weight", "600")
    .attr("fill", "#2d3748")
    .text(d => `${d.pctSide.toFixed(1).replace(".", ",")}% (${d.mediaCopias.toFixed(1).replace(".", ",")} cópias)`);

  // Eventos de Hover no item inteiro (haste + círculo)
  itens
    .on("mouseenter", function(event, d) {
      d3.select(this).select("circle")
        .attr("fill-opacity", 1)
        .attr("stroke", "#1e293b")
        .attr("stroke-width", 2);
      d3.select(this).select("line:nth-child(2)")
        .attr("stroke-opacity", 1)
        .attr("stroke-width", 4);

      tooltipImg.attr("src", d.imagemUrl);
      tooltipInfo.html(
        `<strong>${d.carta}</strong><br/>` +
        `${d.decksSide} de ${totalDecksRecorte} listas (${d.pctSide.toFixed(1).replace(".", ",")}%)<br/>` +
        `Média quando usada: <strong>${d.mediaCopias.toFixed(1).replace(".", ",")} cópias</strong>`
      );
      posicionarTooltip(event);
      tooltip.style("opacity", 1);
    })
    .on("mousemove", posicionarTooltip)
    .on("mouseleave", function() {
      d3.select(this).select("circle")
        .attr("fill-opacity", 0.9)
        .attr("stroke", "#ffffff")
        .attr("stroke-width", 2);
      d3.select(this).select("line:nth-child(2)")
        .attr("stroke-opacity", 0.75)
        .attr("stroke-width", 3);
      tooltip.style("opacity", 0);
    });

  // Eixo Y
  svg.append("g")
    .attr("transform", `translate(${margin.left}, 0)`)
    .call(d3.axisLeft(y).tickSizeOuter(0))
    .call(g => {
      g.select(".domain").attr("stroke", "#cbd5e0");
      g.selectAll(".tick line").attr("stroke", "#cbd5e0");
      g.selectAll("text").attr("font-size", "11.5px").attr("fill", "#2d3748");
    });

  return wrapper.node();
}

// Barras empilhadas: remoções Main Deck vs. Sideboard
export function rankingRemocoesMainSide({ decks_pauper, arquetiposTela2, estats_cartas, estats_subarquetipo_real, mutCarta, mutArquetipos }) {
  // 1. Lista de remoções (Main + Sideboard)
  const listaRemocoes = new Set([
    "Lightning Bolt", "Galvanic Blast", "Cast Down", "Snuff Out",
    "Krark-Clan Shaman", "Cast into the Fire", "Thraben Charm",
    "Skred", "Defile", "Chain Lightning", "Fiery Cannonade",
    "Breath Weapon", "Suffocating Fumes", "Journey to Nowhere",
    "Pyroblast", "Hydroblast", "Red Elemental Blast", "Blue Elemental Blast",
    "End the Festivities", "Electrickery", "Tithing Blade", "Chainer's Edict"
  ]);

  // 2. Ponte Sub_Archetype (padronizado) -> Archetype pai via decks_pauper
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

  const subParaArquetipoPai = new Map();
  for (const row of decks_pauper) {
    const rawSub = String(row.Sub_Archetype || row.Archetype || "").trim().replace(/\s+/g, " ");
    const arqPai = String(row.Archetype || "").trim();
    if (rawSub && arqPai) {
      const subPadronizado = nomeCanonicoSub.get(rawSub.toLowerCase()) || rawSub;
      subParaArquetipoPai.set(subPadronizado, arqPai);
    }
  }

  const temFiltroTela2 = arquetiposTela2.length > 0;
  const arquetiposPaiFiltrados = new Set();

  if (temFiltroTela2) {
    for (const item of arquetiposTela2) {
      const pai = subParaArquetipoPai.get(item) || item;
      if (pai) arquetiposPaiFiltrados.add(pai);
    }
  }

  // 3. Filtra remoções em estats_cartas usando os Archetypes correspondentes aos subarquétipos selecionados
  const dadosRemocao = estats_cartas.filter(d => {
    const isRemocao = listaRemocoes.has(d.Card) || String(d.Category).toUpperCase().includes("REMOVAL");
    if (!isRemocao || Number(d.Total_Decks_Playing) <= 0) return false;
    if (temFiltroTela2 && !arquetiposPaiFiltrados.has(String(d.Archetype || "").trim())) return false;
    return true;
  });

  // 4. Agrupa por Carta somando Main Deck (Only_Main + Split) vs. Exclusivo Sideboard (Only_Side)
  const dadosBase = d3.rollups(
      dadosRemocao,
      v => {
        const mainDeck = d3.sum(v, d => (Number(d.Only_Main_Decks) || 0) + (Number(d.Split_Decks) || 0));
        const sideboard = d3.sum(v, d => Number(d.Only_Side_Decks) || 0);
        const total = mainDeck + sideboard;
        return { mainDeck, sideboard, total };
      },
      d => d.Card
    )
    .map(([carta, m]) => ({
      carta,
      "Main Deck (Game 1)": m.mainDeck,
      "Exclusivo Sideboard": m.sideboard,
      total: m.total,
      imagemUrl: `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(carta)}&format=image&version=normal`
    }))
    .filter(d => d.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 10);

  const chaves = ["Main Deck (Game 1)", "Exclusivo Sideboard"];
  const coresChaves = d3.scaleOrdinal()
    .domain(chaves)
    .range(["#2D728F", "#FF7033"]);

  let focoChave = null;

  // 5. Estrutura visual
  const wrapper = d3.create("div")
    .style("font-family", "sans-serif")
    .style("position", "relative")
    .style("background", "#ffffff")
    .style("border", "1px solid #e2e8f0")
    .style("border-radius", "10px")
    .style("padding", "18px 20px")
    .style("box-shadow", "0 1px 3px rgba(0,0,0,0.05)");

  const header = wrapper.append("div")
    .style("display", "flex")
    .style("flex-wrap", "wrap")
    .style("justify-content", "space-between")
    .style("align-items", "flex-start")
    .style("gap", "12px")
    .style("margin-bottom", "14px");

  const titulos = header.append("div");
  const arqPaiUnico = arquetiposTela2.length === 1 ? subParaArquetipoPai.get(arquetiposTela2[0]) : null;
  titulos.append("h3")
    .style("margin", "0 0 3px 0")
    .style("font-size", "16px")
    .style("color", "#1a202c")
    .text(
      !temFiltroTela2
        ? "Principais Remoções do Meta: Main Deck vs. Sideboard (Top 10)"
        : arquetiposTela2.length === 1
          ? `Remoções Utilizadas — ${arquetiposTela2[0]}${arqPaiUnico && arqPaiUnico !== arquetiposTela2[0] ? ` (Arquétipo ${arqPaiUnico})` : ""}`
          : `Remoções Utilizadas (${arquetiposTela2.length} subarquétipos selecionados)`
    );

  const subtitulo = titulos.append("div")
    .style("font-size", "12.5px")
    .style("color", "#64748b")
    .text("Clique na legenda para ordenar por Main/Sideboard ou clique em uma barra para isolar os subarquétipos que a jogam");

  const legenda = header.append("div")
    .style("display", "flex")
    .style("gap", "8px")
    .style("font-size", "12px");

  const botoesLegenda = legenda.selectAll("button.leg-rem")
    .data(chaves)
    .join("button")
    .attr("class", "leg-rem")
    .style("display", "flex")
    .style("align-items", "center")
    .style("gap", "6px")
    .style("padding", "5px 10px")
    .style("border-radius", "6px")
    .style("border", "1px solid #e2e8f0")
    .style("background", "#f8fafc")
    .style("color", "#334155")
    .style("font-weight", "600")
    .style("cursor", "pointer");

  botoesLegenda.append("span")
    .style("width", "11px")
    .style("height", "11px")
    .style("border-radius", "3px")
    .style("background", d => coresChaves(d));

  botoesLegenda.append("span").text(d => d);

  if (dadosBase.length === 0) {
    wrapper.append("p")
      .style("color", "#718096")
      .style("font-size", "13px")
      .text("Nenhuma remoção encontrada para o recorte atual.");
    return wrapper.node();
  }

  const tooltip = wrapper.append("div")
    .style("position", "fixed")
    .style("pointer-events", "none")
    .style("opacity", 0)
    .style("z-index", 9999)
    .style("background", "#DDDDDF")
    .style("color", "black")
    .style("padding", "8px")
    .style("border-radius", "10px")
    .style("box-shadow", "0 12px 28px rgba(0, 0, 0, 0.35)")
    .style("transition", "opacity 0.12s ease")
    .style("width", "205px");

  const tooltipImg = tooltip.append("img")
    .style("width", "100%")
    .style("border-radius", "7px")
    .style("display", "block");

  const tooltipInfo = tooltip.append("div")
    .style("margin-top", "6px")
    .style("font-size", "11.5px")
    .style("line-height", "1.35")
    .style("text-align", "center");

  function posicionarTooltip(event) {
    const largura = 220, altura = 345, margem = 14;
    const left = (event.clientX + largura + margem > window.innerWidth)
      ? event.clientX - largura - margem
      : event.clientX + margem;
    const top = (event.clientY + altura + margem > window.innerHeight)
      ? Math.max(margem, window.innerHeight - altura - margem)
      : event.clientY + margem;
    tooltip.style("left", `${left}px`).style("top", `${top}px`);
  }

  // 6. Dimensões do SVG
  const width = 760;
  const barHeight = 34;
  const margin = { top: 10, right: 95, bottom: 42, left: 195 };
  const height = dadosBase.length * barHeight + margin.top + margin.bottom;

  const x = d3.scaleLinear()
    .domain([0, d3.max(dadosBase, d => d.total) || 1])
    .nice()
    .range([margin.left, width - margin.right]);

  const y = d3.scaleBand()
    .domain(dadosBase.map(d => d.carta))
    .range([margin.top, height - margin.bottom])
    .padding(0.26);

  const svg = wrapper.append("svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .style("width", "100%")
    .style("height", "auto");

  svg.append("g")
    .attr("transform", `translate(0, ${height - margin.bottom})`)
    .call(d3.axisBottom(x).ticks(5).tickFormat(d3.format("d")))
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
    .attr("y", height - 6)
    .attr("text-anchor", "middle")
    .attr("font-size", "11.5px")
    .attr("font-weight", "600")
    .attr("fill", "#4a5568")
    .text("Total de Listas Utilizando a Remoção");

  const eixoY = svg.append("g").attr("transform", `translate(${margin.left}, 0)`);
  const camadaBarras = svg.append("g");
  const camadaLabels = svg.append("g");

  // 7. Atualização com transição suave
  function atualizar(animar = true) {
    const t = svg.transition().duration(animar ? 450 : 0).ease(d3.easeCubicOut);

    botoesLegenda
      .style("background", d => focoChave === d ? "#1e293b" : "#f8fafc")
      .style("color", d => focoChave === d ? "#ffffff" : "#334155")
      .style("border-color", d => focoChave === d ? "#1e293b" : "#e2e8f0");

    const ordemChaves = focoChave
      ? [focoChave, ...chaves.filter(k => k !== focoChave)]
      : chaves;

    const dadosOrdenados = [...dadosBase].sort((a, b) =>
      focoChave ? (b[focoChave] - a[focoChave] || b.total - a.total) : (b.total - a.total)
    );

    y.domain(dadosOrdenados.map(d => d.carta));

    eixoY.transition(t)
      .call(d3.axisLeft(y).tickSizeOuter(0))
      .call(g => {
        g.select(".domain").attr("stroke", "#cbd5e0");
        g.selectAll(".tick line").attr("stroke", "#cbd5e0");
        g.selectAll("text").attr("font-size", "11.5px").attr("fill", "#2d3748");
      });

    const series = d3.stack().keys(ordemChaves)(dadosOrdenados);
    const segmentos = series.flatMap(serie =>
      serie.map(seg => ({
        carta: seg.data.carta,
        chave: serie.key,
        x0: seg[0],
        x1: seg[1],
        data: seg.data
      }))
    );

    camadaBarras.selectAll("rect.seg")
      .data(segmentos, d => `${d.carta}__${d.chave}`)
      .join("rect")
      .attr("class", "seg")
      .attr("y", d => y(d.carta))
      .attr("height", y.bandwidth())
      .attr("fill", d => coresChaves(d.chave))
      .attr("stroke", "#ffffff")
      .attr("stroke-width", 1)
      .style("cursor", "pointer")
      .on("mouseenter", function(event, d) {
        d3.select(this).attr("opacity", 1);
        const item = d.data;
        const pctMain = ((item["Main Deck (Game 1)"] / item.total) * 100).toFixed(0);
        const pctSide = ((item["Exclusivo Sideboard"] / item.total) * 100).toFixed(0);

        tooltipImg.attr("src", item.imagemUrl);
        tooltipInfo.html(
          `<strong>${item.carta}</strong> (${item.total} listas)<br/>` +
          `Main Deck: <strong>${item["Main Deck (Game 1)"]}</strong> (${pctMain}%)<br/>` +
          `Apenas Sideboard: <strong>${item["Exclusivo Sideboard"]}</strong> (${pctSide}%)`
        );
        posicionarTooltip(event);
        tooltip.style("opacity", 1);
      })
      .on("mousemove", posicionarTooltip)
      .on("mouseleave", function(event, d) {
        // Volta para 0.85 no estado normal (ou 0.35 se outra chave estiver focada na legenda)
        d3.select(this).attr("opacity", (focoChave && d.chave !== focoChave) ? 0.35 : 0.85);
        tooltip.style("opacity", 0);
      })
      .on("click", (event, d) => {
        // Sincroniza a carta clicada com os SUBARQUÉTIPOS reais que a utilizam
        const cartaClicada = d.carta;
        if (mutCarta.value === cartaClicada) {
          mutCarta.value = null;
          mutArquetipos.value = [];
        } else {
          const subsQueUsam = [...new Set(
            estats_subarquetipo_real
              .filter(row => row.Card === cartaClicada && Number(row.Decks_Playing) > 0 && Boolean(row.Sub_Archetype))
              .map(row => row.Sub_Archetype)
          )];
          mutCarta.value = cartaClicada;
          mutArquetipos.value = subsQueUsam;
        }
      })
      .transition(t)
      .attr("y", d => y(d.carta))
      .attr("height", y.bandwidth())
      .attr("x", d => x(d.x0))
      .attr("width", d => Math.max(0, x(d.x1) - x(d.x0)))
      .attr("opacity", d => (focoChave && d.chave !== focoChave) ? 0.35 : 0.85);

    camadaLabels.selectAll("text.val")
      .data(dadosOrdenados, d => d.carta)
      .join("text")
      .attr("class", "val")
      .attr("dy", "0.35em")
      .attr("font-size", "11.5px")
      .attr("font-weight", "600")
      .attr("fill", "#2d3748")
      .transition(t)
      .attr("x", d => x(d.total) + 8)
      .attr("y", d => y(d.carta) + y.bandwidth() / 2)
      .text(d => {
        const pctMain = Math.round((d["Main Deck (Game 1)"] / d.total) * 100);
        return focoChave
          ? `${d[focoChave]} / ${d.total}`
          : `${d.total} (${pctMain}% Main)`;
      });
  }

  botoesLegenda.on("click", (event, chave) => {
    focoChave = (focoChave === chave) ? null : chave;
    atualizar(true);
  });

  atualizar(false);
  return wrapper.node();
}

// Pizza: composição por tipo de interação/ameaça
export function pizzaTiposAmeaca({ estats_cartas, decks_pauper, arquetiposTela2, estats_subarquetipo_real }) {
  // 1. Dicionário de tradução e definição tática das categorias (Threat Types)
  const infoThreatTypes = {
    "SINGLE TARGET REMOVAL": {
      nomePt: "Remoção Pontual",
      descricao: "Elimina ou exila uma única ameaça específica (criatura, artefato, encantamento ou terreno) dando alvo na mesa."
    },
    "STR": {
      nomePt: "Remoção Pontual",
      descricao: "Elimina ou exila uma única ameaça específica (criatura, artefato, encantamento ou terreno) dando alvo na mesa."
    },
    "BOARD WIPE": {
      nomePt: "Remoção em Massa",
      descricao: "Afeta toda a mesa simultaneamente sem precisar escolher um único alvo, punindo baralhos que espalham muitas criaturas."
    },
    "BW": {
      nomePt: "Remoção em Massa",
      descricao: "Afeta toda a mesa simultaneamente sem precisar escolher um único alvo, punindo baralhos que espalham muitas criaturas."
    },
    "GRAVEYARD HATE": {
      nomePt: "Ódio ao Cemitério",
      descricao: "Exila cartas do cemitério do oponente, neutralizando estratégias que o usam como recurso ou segunda mão."
    },
    "GH": {
      nomePt: "Ódio ao Cemitério",
      descricao: "Exila cartas do cemitério do oponente, neutralizando estratégias que o usam como recurso ou segunda mão."
    },
    "HAND DISRUPTION": {
      nomePt: "Disrupção de Mão",
      descricao: "Ataca a mão do adversário forçando o descarte de recursos antes mesmo de serem jogados na mesa."
    },
    "HD": {
      nomePt: "Disrupção de Mão",
      descricao: "Ataca a mão do adversário forçando o descarte de recursos antes mesmo de serem jogados na mesa."
    },
    "ANNULMENT": {
      nomePt: "Anulação",
      descricao: "Jogada em resposta no momento em que o oponente conjura uma mágica, impedindo que ela entre em campo ou faça efeito."
    },
    "A": {
      nomePt: "Anulação",
      descricao: "Jogada em resposta no momento em que o oponente conjura uma mágica, impedindo que ela entre em campo ou faça efeito."
    }
  };

  function getInfoThreat(rawTipo) {
    const chave = String(rawTipo || "").trim().toUpperCase();
    return infoThreatTypes[chave] || {
      nomePt: rawTipo,
      descricao: "Carta classificada como ferramenta tática de interação."
    };
  }

  // 2. Mapeia Card -> Threat_Type vindo de estats_cartas
  const mapaThreatPorCarta = new Map();
  if (typeof estats_cartas !== "undefined") {
    for (const row of estats_cartas) {
      const threat = String(row.Threat_Type || "").trim();
      if (row.Card && threat && threat.toUpperCase() !== "NONE" && threat.toUpperCase() !== "NULL") {
        mapaThreatPorCarta.set(row.Card, threat);
      }
    }
  }

  // 3. Total REAL de listas por Subarquétipo padronizado (decks_pauper)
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
  for (const row of decks_pauper) {
    const raw = String(row.Sub_Archetype || row.Archetype || "").trim().replace(/\s+/g, " ");
    if (!raw) continue;
    const sub = nomeCanonicoSub.get(raw.toLowerCase()) || raw;
    totalDecksPorSub.set(sub, (totalDecksPorSub.get(sub) || 0) + 1);
  }

  const top12Nomes = new Set(
    Array.from(totalDecksPorSub.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(d => d[0])
  );

  // 4. Define recorte e monta fatias da Pizza
  const temFiltroTela2 = arquetiposTela2.length > 0;
  const setFiltroTela2 = new Set(arquetiposTela2);

  let fatias = [];
  let totalListasRecorte = 0;

  if (!temFiltroTela2) {
    // MODO GERAL (Top 12): Distribuição apenas entre as categorias táticas (soma = 100%)
    const registrosTop12 = estats_subarquetipo_real.filter(d => top12Nomes.has(d.Sub_Archetype));
    totalListasRecorte = d3.sum(Array.from(top12Nomes), sub => totalDecksPorSub.get(sub) || 0);

    const somaPorTipo = new Map();
    const cartasPorTipo = new Map();

    for (const row of registrosTop12) {
      const rawTipo = mapaThreatPorCarta.get(row.Card);
      if (!rawTipo) continue;
      const { nomePt } = getInfoThreat(rawTipo);
      const copias = Number(row.Total_Copies) || 0;
      if (copias <= 0) continue;

      somaPorTipo.set(nomePt, (somaPorTipo.get(nomePt) || 0) + copias);
      if (!cartasPorTipo.has(nomePt)) cartasPorTipo.set(nomePt, new Map());
      const m = cartasPorTipo.get(nomePt);
      m.set(row.Card, (m.get(row.Card) || 0) + copias);
    }

    const totalCopiasAmeacas = d3.sum(somaPorTipo.values()) || 1;

    fatias = Array.from(somaPorTipo.entries())
      .map(([nomePt, copias]) => {
        const info = Object.values(infoThreatTypes).find(x => x.nomePt === nomePt) || { descricao: "" };
        const topCartas = Array.from(cartasPorTipo.get(nomePt).entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(d => d[0]);

        return {
          categoria: nomePt,
          descricao: info.descricao,
          valor: copias,
          pct: (copias / totalCopiasAmeacas) * 100,
          mediaPorDeck: totalListasRecorte > 0 ? copias / totalListasRecorte : 0,
          topCartas,
          ehNaoAmeaca: false
        };
      })
      .sort((a, b) => b.valor - a.valor);
  } else {
    // MODO ESPECÍFICO (Deck(s) selecionado(s)): Proporção em relação às 75 cartas do deck
    const subsValidos = arquetiposTela2.filter(sub => totalDecksPorSub.has(sub));
    totalListasRecorte = d3.sum(subsValidos, sub => totalDecksPorSub.get(sub) || 0);
    const totalSlots75 = totalListasRecorte * 75;

    const registrosFiltro = estats_subarquetipo_real.filter(d => setFiltroTela2.has(d.Sub_Archetype));
    const somaPorTipo = new Map();
    const cartasPorTipo = new Map();

    for (const row of registrosFiltro) {
      const rawTipo = mapaThreatPorCarta.get(row.Card);
      if (!rawTipo) continue;
      const { nomePt } = getInfoThreat(rawTipo);
      const copias = Number(row.Total_Copies) || 0;
      if (copias <= 0) continue;

      somaPorTipo.set(nomePt, (somaPorTipo.get(nomePt) || 0) + copias);
      if (!cartasPorTipo.has(nomePt)) cartasPorTipo.set(nomePt, new Map());
      const m = cartasPorTipo.get(nomePt);
      m.set(row.Card, (m.get(row.Card) || 0) + copias);
    }

    const totalCopiasAmeacas = d3.sum(somaPorTipo.values());
    const copiasNaoAmeaca = Math.max(0, totalSlots75 - totalCopiasAmeacas);

    fatias = Array.from(somaPorTipo.entries())
      .map(([nomePt, copias]) => {
        const info = Object.values(infoThreatTypes).find(x => x.nomePt === nomePt) || { descricao: "" };
        const topCartas = Array.from(cartasPorTipo.get(nomePt).entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(d => d[0]);

        return {
          categoria: nomePt,
          descricao: info.descricao,
          valor: copias,
          pct: totalSlots75 > 0 ? (copias / totalSlots75) * 100 : 0,
          mediaPorDeck: totalListasRecorte > 0 ? copias / totalListasRecorte : 0,
          topCartas,
          ehNaoAmeaca: false
        };
      })
      .sort((a, b) => b.valor - a.valor);

    if (copiasNaoAmeaca > 0 && totalSlots75 > 0) {
      fatias.push({
        categoria: "Demais Cartas do Deck",
        descricao: "Terrenos, criaturas/mágicas de plano de jogo próprio e compras de cartas que não são respostas táticas.",
        valor: copiasNaoAmeaca,
        pct: (copiasNaoAmeaca / totalSlots75) * 100,
        mediaPorDeck: totalListasRecorte > 0 ? copiasNaoAmeaca / totalListasRecorte : 0,
        topCartas: [],
        ehNaoAmeaca: true
      });
    }
  }

  // 5. Paleta Wong (Colorblind Safe) mapeada por categoria
  const coresCategorias = {
    "Remoção Pontual": "#D55E00",      // Vermilion (Wong)
    "Anulação": "#0072B2",             // Blue (Wong)
    "Ódio ao Cemitério": "#CC79A7",    // Reddish Purple (Wong)
    "Remoção em Massa": "#E69F00",     // Orange (Wong)
    "Disrupção de Mão": "#009E73",     // Bluish Green (Wong)
    "Demais Cartas do Deck": "#E2E8F0" // Neutro para o restante das 75 cartas
  };
  const fallbackScale = d3.scaleOrdinal(["#56B4E9", "#F0E442", "#000000"]);
  const corFatia = d => coresCategorias[d.categoria] || fallbackScale(d.categoria);

  // 6. Container Principal
  const wrapper = d3.create("div")
    .style("font-family", "sans-serif")
    .style("position", "relative")
    .style("background", "#ffffff")
    .style("border", "1px solid #e2e8f0")
    .style("border-radius", "10px")
    .style("padding", "18px 20px")
    .style("box-shadow", "0 1px 3px rgba(0,0,0,0.05)");

  const titulo = !temFiltroTela2
    ? "Composição de Interação e Ameaças (Top 12 Subarquétipos)"
    : arquetiposTela2.length === 1
      ? `Composição das 75 Cartas — ${arquetiposTela2[0]}`
      : `Média Ponderada das 75 Cartas (${arquetiposTela2.length} subarquétipos)`;

  const subtitulo = !temFiltroTela2
    ? `Proporção relativa entre as categorias táticas nas ${totalListasRecorte} listas do Top 12 (passe o mouse para ver o significado)`
    : arquetiposTela2.length === 1
      ? `Proporção média por lista de 75 cartas (Main + Sideboard • ${totalListasRecorte} ${totalListasRecorte === 1 ? "lista analisada" : "listas analisadas"})`
      : `Média ponderada pelo volume de listas de cada deck sobre 75 cartas (Main + Sideboard • ${totalListasRecorte} listas no total)`;

  wrapper.append("h3")
    .style("margin", "0 0 3px 0")
    .style("font-size", "16px")
    .style("color", "#1a202c")
    .text(titulo);

  wrapper.append("p")
    .style("margin", "0 0 14px 0")
    .style("font-size", "12.5px")
    .style("color", "#64748b")
    .text(subtitulo);

  if (fatias.length === 0) {
    wrapper.append("p")
      .style("color", "#718096")
      .style("font-size", "13px")
      .text("Nenhum dado encontrado para este recorte.");
    return wrapper.node();
  }

  // Tooltip Flutuante Enriquecida (Quantidade + Significado + Exemplos)
  // Tooltip Flutuante (Fundo #DDDDDF padronizado com alto contraste)
  const tooltip = wrapper.append("div")
    .style("position", "fixed")
    .style("pointer-events", "none")
    .style("opacity", 0)
    .style("z-index", 9999)
    .style("background", "#DDDDDF")
    .style("color", "#1a202c")
    .style("border", "1px solid #cbd5e1")
    .style("padding", "11px 13px")
    .style("border-radius", "10px")
    .style("font-size", "12px")
    .style("line-height", "1.45")
    .style("box-shadow", "0 12px 28px rgba(0, 0, 0, 0.25)")
    .style("max-width", "275px");

  function posicionarTooltip(event) {
    const largura = 285, altura = 160, margem = 14;
    const left = (event.clientX + largura + margem > window.innerWidth)
      ? event.clientX - largura - margem
      : event.clientX + margem;
    const top = (event.clientY + altura + margem > window.innerHeight)
      ? Math.max(margem, window.innerHeight - altura - margem)
      : event.clientY + margem;
    tooltip.style("left", `${left}px`).style("top", `${top}px`);
  }

  function atualizarConteudoTooltip(info) {
    const linhaQtd = temFiltroTela2
      ? `Média: <strong>${info.mediaPorDeck.toFixed(1).replace(".", ",")} de 75 cartas</strong> (${info.pct.toFixed(1).replace(".", ",")}%)`
      : `Volume: <strong>${info.valor.toLocaleString("pt-BR")} cópias</strong> (${info.pct.toFixed(1).replace(".", ",")}%)`;

    const linhaExemplos = info.topCartas.length > 0
      ? `<div style="margin-top:6px;padding-top:5px;border-top:1px solid #94a3b8;color:#0f172a;font-size:11px;"><strong>Exemplos:</strong> ${info.topCartas.join(", ")}</div>`
      : "";

    tooltip.html(
      `<div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:2px;">${info.categoria}</div>` +
      `<div style="color:#b45309;font-weight:600;margin-bottom:6px;">${linhaQtd}</div>` +
      `<div style="color:#334155;font-size:11.5px;">${info.descricao}</div>` +
      linhaExemplos
    );
  }

  // 7. Layout em Duas Colunas (Pizza à esquerda + Legenda lateral à direita)
  const corpo = wrapper.append("div")
    .style("display", "flex")
    .style("flex-wrap", "wrap")
    .style("align-items", "center")
    .style("justify-content", "space-around")
    .style("gap", "20px");

  const size = 290;
  const radius = size / 2 - 12;

  const svg = corpo.append("svg")
    .attr("viewBox", `0 0 ${size} ${size}`)
    .style("width", "290px")
    .style("max-width", "100%")
    .style("height", "auto");

  const g = svg.append("g")
    .attr("transform", `translate(${size / 2}, ${size / 2})`);

  const pie = d3.pie()
    .value(d => d.valor)
    .sort(null);

  const arc = d3.arc()
    .innerRadius(0)
    .outerRadius(radius);

  const arcHover = d3.arc()
    .innerRadius(0)
    .outerRadius(radius + 6);

  const arcLabel = d3.arc()
    .innerRadius(radius * 0.62)
    .outerRadius(radius * 0.62);

  const arcos = g.selectAll("g.slice")
    .data(pie(fatias))
    .join("g")
    .attr("class", "slice")
    .style("cursor", "pointer");

  arcos.append("path")
    .attr("d", arc)
    .attr("fill", d => corFatia(d.data))
    .attr("stroke", "#ffffff")
    .attr("stroke-width", 2)
    .style("transition", "opacity 0.15s ease");

  arcos.append("text")
    .attr("transform", d => `translate(${arcLabel.centroid(d)})`)
    .attr("text-anchor", "middle")
    .attr("dy", "0.35em")
    .attr("font-size", "11.5px")
    .attr("font-weight", "700")
    .attr("fill", d => d.data.ehNaoAmeaca ? "#1e293b" : "#ffffff")
    .style("pointer-events", "none")
    .text(d => d.data.pct >= 7 ? `${d.data.pct.toFixed(0)}%` : "");

  // 8. Legenda Lateral
  const legenda = corpo.append("div")
    .style("display", "flex")
    .style("flex-direction", "column")
    .style("gap", "8px")
    .style("flex", "1")
    .style("min-width", "260px");

  const itensLegenda = legenda.selectAll("div.leg-item")
    .data(fatias)
    .join("div")
    .attr("class", "leg-item")
    .style("display", "flex")
    .style("align-items", "center")
    .style("justify-content", "space-between")
    .style("gap", "10px")
    .style("padding", "6px 10px")
    .style("border-radius", "6px")
    .style("background", "#f8fafc")
    .style("border", "1px solid #e2e8f0")
    .style("cursor", "pointer")
    .style("transition", "background 0.15s ease");

  const esqLeg = itensLegenda.append("div")
    .style("display", "flex")
    .style("align-items", "center")
    .style("gap", "8px");

  esqLeg.append("span")
    .style("width", "12px")
    .style("height", "12px")
    .style("border-radius", "3px")
    .style("flex-shrink", "0")
    .style("background", d => corFatia(d));

  const textoLeg = esqLeg.append("div");
  textoLeg.append("div")
    .style("font-size", "12.5px")
    .style("font-weight", "600")
    .style("color", "#1e293b")
    .text(d => d.categoria);

  textoLeg.append("div")
    .style("font-size", "11px")
    .style("color", "#64748b")
    .text(d => d.ehNaoAmeaca
      ? "Terrenos, compras e plano próprio"
      : (d.topCartas.length > 0 ? `Ex: ${d.topCartas.join(", ")}` : "")
    );

  const dirLeg = itensLegenda.append("div")
    .style("text-align", "right")
    .style("flex-shrink", "0");

  dirLeg.append("div")
    .style("font-size", "13px")
    .style("font-weight", "700")
    .style("color", "#0f172a")
    .text(d => `${d.pct.toFixed(1).replace(".", ",")}%`);

  dirLeg.append("div")
    .style("font-size", "11px")
    .style("color", "#64748b")
    .text(d => temFiltroTela2 ? `~${d.mediaPorDeck.toFixed(1).replace(".", ",")} / 75 cartas` : `${d.valor.toLocaleString("pt-BR")} cópias`);

  // 9. Sincronização de Hover entre Fatias e Itens da Legenda (sem alterar o atributo `d` do arco)
  function destacar(categoriaAlvo) {
    arcos.select("path")
      .attr("transform", d => d.data.categoria === categoriaAlvo ? "scale(1.04)" : "scale(1)")
      .attr("opacity", d => (!categoriaAlvo || d.data.categoria === categoriaAlvo) ? 1 : 0.45)
      .attr("stroke", d => d.data.categoria === categoriaAlvo ? "#0f172a" : "#ffffff")
      .attr("stroke-width", d => d.data.categoria === categoriaAlvo ? 2.5 : 2);

    itensLegenda
      .style("background", d => d.categoria === categoriaAlvo ? "#eef2ff" : "#f8fafc")
      .style("border-color", d => d.categoria === categoriaAlvo ? "#94a3b8" : "#e2e8f0");
  }

  arcos
    .on("mouseenter", function(event, d) {
      destacar(d.data.categoria);
      atualizarConteudoTooltip(d.data);
      posicionarTooltip(event);
      tooltip.style("opacity", 1);
    })
    .on("mousemove", posicionarTooltip)
    .on("mouseleave", () => {
      destacar(null);
      tooltip.style("opacity", 0);
    });

  itensLegenda
    .on("mouseenter", function(event, d) {
      destacar(d.categoria);
      atualizarConteudoTooltip(d);
      posicionarTooltip(event);
      tooltip.style("opacity", 1);
    })
    .on("mousemove", posicionarTooltip)
    .on("mouseleave", () => {
      destacar(null);
      tooltip.style("opacity", 0);
    });

  return wrapper.node();
}

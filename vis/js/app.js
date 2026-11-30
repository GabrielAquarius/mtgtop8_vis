import { carregarDados } from "./dados.js";
import { mutavel, observar, montar } from "./reativo.js";
import * as VG from "./graficos/visaoGeral.js";
import * as DT from "./graficos/detalhada.js";

const $ = seletor => document.querySelector(seletor);

// ---------------------------------------------------------------------------
// Roteamento simples por hash: #home, #visao-geral, #busca-detalhada, #glossario, #detalhes
// Âncoras internas (ex.: #g-mecanicas) abrem a tela que as contém e rolam até elas.
// ---------------------------------------------------------------------------
const telas = document.querySelectorAll(".tela");
const itensNav = document.querySelectorAll(".nav__item");

function mostrarTela() {
  const alvo = decodeURIComponent(location.hash.replace("#", "")) || "home";
  let tela = [...telas].find(t => t.dataset.tela === alvo);
  let ancora = null;

  if (!tela) {
    ancora = document.getElementById(alvo);
    tela = ancora?.closest(".tela") || [...telas].find(t => t.dataset.tela === "home");
  }

  telas.forEach(t => { t.hidden = t !== tela; });
  itensNav.forEach(i => {
    const ativo = i.dataset.tela === tela.dataset.tela;
    i.classList.toggle("ativo", ativo);
    if (ativo) i.setAttribute("aria-current", "page");
    else i.removeAttribute("aria-current");
  });

  if (ancora && ancora !== tela) ancora.scrollIntoView({ behavior: "smooth", block: "start" });
  else window.scrollTo(0, 0);
}

window.addEventListener("hashchange", mostrarTela);
mostrarTela();

// ---------------------------------------------------------------------------
// Glossário: filtro de termos
// ---------------------------------------------------------------------------
function iniciarBuscaGlossario() {
  const input = $("#glossario-busca");
  const vazio = $("#glossario-vazio");
  const normalizar = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  input.addEventListener("input", () => {
    const q = normalizar(input.value.trim());
    let algum = false;
    document.querySelectorAll(".glossario__secao").forEach(secao => {
      let visiveis = 0;
      secao.querySelectorAll(".termo").forEach(termo => {
        const ok = !q || normalizar(termo.textContent).includes(q);
        termo.hidden = !ok;
        if (ok) visiveis++;
      });
      secao.hidden = visiveis === 0;
      if (visiveis) algum = true;
    });
    vazio.hidden = algum;
  });
}
iniciarBuscaGlossario();

// ---------------------------------------------------------------------------
// Tela Visão Geral — o treemap é a "view" que guarda a seleção (node.value)
// ---------------------------------------------------------------------------
function iniciarVisaoGeral(dados) {
  const { meta_macro, decks_pauper, estats_cartas } = dados;

  const treemap = VG.treemapMetagame({ meta_macro });
  $("#vg-treemap").replaceChildren(treemap);

  function renderizar() {
    const decksSelecionados = treemap.value;
    const temFiltro = decksSelecionados.length > 0;
    const selecionados = new Set(decksSelecionados);

    const dadosFiltradosDecks = temFiltro
      ? decks_pauper.filter(d => selecionados.has(d.Archetype))
      : decks_pauper;
    const dadosFiltradosCartas = temFiltro
      ? estats_cartas.filter(d => selecionados.has(d.Archetype))
      : estats_cartas;

    const ctx = { meta_macro, decks_pauper, decksSelecionados, temFiltro, dadosFiltradosDecks, dadosFiltradosCartas };

    montar($("#vg-kpis"), () => VG.cardsKpi({ ...ctx, treemapNode: treemap }));
    montar($("#vg-top5"), () => VG.graficoTop5Subarquetipos(ctx));
    montar($("#vg-top10"), () => VG.graficoTop10Cartas(ctx));
  }

  treemap.addEventListener("input", renderizar);
  renderizar();
}

// ---------------------------------------------------------------------------
// Tela Busca Detalhada — estado compartilhado entre os painéis
// ---------------------------------------------------------------------------
function iniciarBuscaDetalhada(dados) {
  const mutArquetipos = mutavel("arquetiposTela2", []);
  const mutCarta = mutavel("cartaAtivaTela2", null);
  const mutDropdown = mutavel("dropdownAbertoTela2", false);
  const mutEstadoRede = mutavel("estadoRede", { preset: "TOP12", sub: null, carta: null, hoverCarta: null });

  const contexto = () => ({
    ...dados,
    arquetiposTela2: mutArquetipos.value,
    cartaAtivaTela2: mutCarta.value,
    dropdownAbertoTela2: mutDropdown.value,
    mutArquetipos,
    mutCarta,
    mutDropdown,
    mutEstadoRede
  });

  // Mantém a rede/tabela coerentes quando o filtro muda a partir de outro painel.
  // (Une as duas células de sincronização do notebook em uma só, com ordem definida.)
  observar(["arquetiposTela2", "cartaAtivaTela2"], () => sincronizarRede(dados.dadosRedeBase, mutArquetipos, mutCarta, mutEstadoRede));

  // Rede e tabela são desenhadas uma única vez e se atualizam por eventos (como no notebook).
  montar($("#dt-rede"), () => DT.redeEcossistema(contexto()));
  montar($("#dt-tabela"), () => DT.tabelaRedeCartas(contexto()));

  // Painéis que são redesenhados quando o filtro muda.
  const paineis = [
    ["#dt-chord",      DT.chordRemocoes,            ["arquetiposTela2", "cartaAtivaTela2"]],
    ["#dt-pizza",      DT.pizzaTiposAmeaca,         ["arquetiposTela2"]],
    ["#dt-ameacas",    DT.ameacasPorDeck,           ["arquetiposTela2", "cartaAtivaTela2", "dropdownAbertoTela2"]],
    ["#dt-remocoes",   DT.rankingRemocoesMainSide,  ["arquetiposTela2"]],
    ["#dt-sideboard",  DT.graficoSideboardTela2,    ["arquetiposTela2"]],
    ["#dt-top8",       DT.colunasTop8Subarquetipos, ["arquetiposTela2"]]
  ];

  for (const [seletor, render, deps] of paineis) {
    const alvo = $(seletor);
    const desenhar = () => montar(alvo, () => render(contexto()));
    observar(deps, desenhar);
    desenhar();
  }

  // Barra de filtro global (mostra o que está filtrando todos os painéis)
  const barra = $("#dt-filtro");
  const texto = $("#dt-filtro-texto");
  $("#dt-filtro-limpar").addEventListener("click", () => {
    mutDropdown.value = false;
    mutCarta.value = null;
    mutArquetipos.value = [];
  });

  function atualizarBarra() {
    const lista = mutArquetipos.value;
    const carta = mutCarta.value;
    barra.hidden = lista.length === 0 && !carta;
    if (barra.hidden) return;

    const nomes = lista.slice(0, 4).join(", ") + (lista.length > 4 ? ` e mais ${lista.length - 4}` : "");
    const qtd = `${lista.length} ${lista.length === 1 ? "subarquétipo" : "subarquétipos"}`;
    texto.innerHTML = carta
      ? `Filtrando pela carta <strong></strong> — ${qtd}`
      : `Filtrando ${qtd}: <strong></strong>`;
    texto.querySelector("strong").textContent = carta || nomes;
  }
  observar(["arquetiposTela2", "cartaAtivaTela2"], atualizarBarra);
}

function sincronizarRede(dadosRede, mutArquetipos, mutCarta, mutEstadoRede) {
  // A própria rede/tabela já atualizou seu estado: só consome a marcação.
  if (window._origemFiltro === "REDE") {
    window._origemFiltro = null;
    return;
  }

  const lista = mutArquetipos.value;
  const carta = mutCarta.value;
  const atual = mutEstadoRede.value;
  const decks = dadosRede.nodes.filter(n => n.tipo === "deck");
  const base = { ...atual, sub: null, carta: null, hoverCarta: null };
  let novo;

  if (carta) {
    novo = { ...base, preset: "CUSTOM", customSubs: lista, carta };
  } else if (lista.length === 0) {
    novo = { ...base, preset: "TOP12", customSubs: [] };
  } else if (lista.length === 1) {
    // Um subarquétipo: foca nele dentro do seu macro
    // (decks com poucas listas não aparecem nos presets de macro, então usam "Seleção (1)")
    const noDeck = decks.find(n => n.nome === lista[0]);
    const usaMacro = noDeck && noDeck.elegivelPreset && ["AGGRO", "CONTROL", "COMBO"].includes(noDeck.macro);
    novo = usaMacro
      ? { ...base, preset: noDeck.macro, customSubs: [], sub: lista[0] }
      : { ...base, preset: "CUSTOM", customSubs: lista, sub: noDeck ? lista[0] : null };
  } else {
    // Vários: se for exatamente um macro inteiro, usa o preset; senão, "Seleção (N)"
    const setLista = new Set(lista);
    const macroInteiro = ["AGGRO", "CONTROL", "COMBO"].find(macro => {
      const nomes = decks.filter(n => n.macro === macro).map(n => n.nome);
      return nomes.length === lista.length && nomes.every(n => setLista.has(n));
    });
    novo = macroInteiro
      ? { ...base, preset: macroInteiro, customSubs: [] }
      : { ...base, preset: "CUSTOM", customSubs: lista };
  }

  mutEstadoRede.value = novo;
  window.dispatchEvent(new CustomEvent("atualizar-rede-mtg"));
  window.dispatchEvent(new CustomEvent("reiniciar-simulacao-rede"));
  window.dispatchEvent(new CustomEvent("atualizar-tabela-mtg"));
}

// ---------------------------------------------------------------------------
// Home e Detalhes: números do recorte
// ---------------------------------------------------------------------------
function preencherResumo(dados) {
  const { decks_pauper, cartas_jogador, meta_macro } = dados;
  const parseData = d3.timeParse("%d/%m/%y");
  const datas = decks_pauper.map(d => parseData(String(d.Date))).filter(Boolean);
  const [ini, fim] = d3.extent(datas);
  const fmt = d3.timeFormat("%d/%m/%Y");

  const numeros = [
    ["Decks analisados", decks_pauper.length],
    ["Eventos", new Set(decks_pauper.map(d => d.Event)).size],
    ["Jogadores", new Set(decks_pauper.map(d => d.Player)).size],
    ["Arquétipos", Object.values(meta_macro).flat().length],
    ["Subarquétipos", new Set(decks_pauper.map(d => d.Sub_Archetype)).size],
    ["Cartas diferentes", cartas_jogador.length]
  ];

  const periodo = ini && fim ? `${fmt(ini)} a ${fmt(fim)}` : "—";

  $("#home-resumo").textContent =
    `${decks_pauper.length.toLocaleString("pt-BR")} decks de ${numeros[1][1]} eventos · período de ${periodo}`;

  const dl = $("#detalhes-numeros");
  dl.replaceChildren();
  for (const [rotulo, valor] of [...numeros, ["Período", periodo]]) {
    const item = document.createElement("div");
    item.className = "numeros__item";
    const dt = document.createElement("dt");
    dt.textContent = rotulo;
    const dd = document.createElement("dd");
    dd.textContent = typeof valor === "number" ? valor.toLocaleString("pt-BR") : valor;
    item.append(dt, dd);
    dl.append(item);
  }
}

// ---------------------------------------------------------------------------
// Inicialização
// ---------------------------------------------------------------------------
async function iniciar() {
  const aviso = $("#carregando");
  if (typeof d3 === "undefined") {
    aviso.classList.add("carregando--erro");
    aviso.textContent = "Não foi possível carregar a biblioteca D3 (verifique a conexão com a internet).";
    return;
  }
  try {
    const dados = await carregarDados();
    preencherResumo(dados);
    iniciarVisaoGeral(dados);
    iniciarBuscaDetalhada(dados);
    aviso.remove();
  } catch (erro) {
    console.error(erro);
    aviso.classList.add("carregando--erro");
    aviso.textContent = `Erro ao carregar os dados: ${erro.message}`;
  }
}

iniciar();

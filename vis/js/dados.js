// Carrega os arquivos gerados pelo main.py (servidos em /data pelo container).
// `d3.autoType` reproduz o `FileAttachment(...).csv({ typed: "auto" })` do Observable.

import { estats_subarquetipo_real, dadosRedeBase } from "./graficos/derivados.js";

const PASTA = "data/";

export async function carregarDados() {
  const [meta_macro, decks_pauper, cartas_jogador, estats_cartas] = await Promise.all([
    d3.json(`${PASTA}meta_macro_pauper.json`),
    d3.csv(`${PASTA}tabela1_decks_pauper.csv`, d3.autoType),
    d3.csv(`${PASTA}tabela2_cartas_por_jogador.csv`, d3.autoType),
    d3.csv(`${PASTA}tabela4_estatisticas_arquetipos.csv`, d3.autoType)
  ]);

  const subReal = estats_subarquetipo_real({ decks_pauper, estats_cartas, cartas_jogador });
  const rede = dadosRedeBase({ decks_pauper, estats_cartas, estats_subarquetipo_real: subReal });

  return {
    meta_macro,
    decks_pauper,
    cartas_jogador,
    estats_cartas,
    estats_subarquetipo_real: subReal,
    dadosRedeBase: rede
  };
}

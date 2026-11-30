// Mini-runtime reativo inspirado no `mutable` do Observable.
//
// - `mutavel(nome, inicial)` cria um objeto com `.value`. Atribuir `.value`
//   marca o estado como alterado (mesmo que o valor seja igual, como no Observable).
// - `observar(deps, fn)` registra uma função que roda quando algum estado de `deps` muda.
// - Várias atribuições no mesmo "tick" são agrupadas em uma única atualização
//   (ex.: `mutCarta.value = null; mutArquetipos.value = []` re-renderiza só uma vez).

const pendentes = new Set();
const observadores = [];
let agendado = false;

export function mutavel(nome, inicial) {
  let valor = inicial;
  return {
    nome,
    get value() { return valor; },
    set value(novo) {
      valor = novo;
      marcar(nome);
    }
  };
}

export function observar(deps, fn) {
  observadores.push({ deps, fn });
}

function marcar(nome) {
  pendentes.add(nome);
  if (!agendado) {
    agendado = true;
    queueMicrotask(executar);
  }
}

function executar() {
  agendado = false;
  const alterados = new Set(pendentes);
  pendentes.clear();
  for (const { deps, fn } of observadores) {
    if (deps.some(d => alterados.has(d))) {
      try { fn(); } catch (erro) { console.error(erro); }
    }
  }
}

// Substitui o conteúdo de um container pelo nó retornado por `render`.
export function montar(container, render) {
  try {
    container.replaceChildren(render());
  } catch (erro) {
    console.error(erro);
    const aviso = document.createElement("p");
    aviso.className = "erro-grafico";
    aviso.textContent = `Não foi possível desenhar este gráfico: ${erro.message}`;
    container.replaceChildren(aviso);
  }
}

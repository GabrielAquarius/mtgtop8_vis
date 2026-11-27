// Roteamento simples por hash: #home, #visao-geral, #busca-detalhada, #glossario, #detalhes
const telas = document.querySelectorAll(".tela");
const itensNav = document.querySelectorAll(".nav__item");

function mostrarTela() {
  const alvo = location.hash.replace("#", "") || "home";
  const existe = [...telas].some(t => t.dataset.tela === alvo);
  const atual = existe ? alvo : "home";

  telas.forEach(t => { t.hidden = t.dataset.tela !== atual; });
  itensNav.forEach(i => {
    const ativo = i.dataset.tela === atual;
    i.classList.toggle("ativo", ativo);
    if (ativo) i.setAttribute("aria-current", "page");
    else i.removeAttribute("aria-current");
  });

  window.scrollTo(0, 0);
}

// Atualiza também no clique, sem depender só do evento hashchange
document.querySelectorAll('a[href^="#"]').forEach(a => {
  a.addEventListener("click", () => setTimeout(mostrarTela, 0));
});

window.addEventListener("hashchange", mostrarTela);
mostrarTela();

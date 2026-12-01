/*
 * Manual de uso do HUB: sumário, busca, seção ativa, imagens ampliadas e conversa com o HUB.
 * Mensagens trocadas com o HUB (mesma origem, via window.hubApp de /apps/hub-app-shell.js ou postMessage direto):
 *   enviadas:  hub:manual-pronto          (pede as rotas que o usuário pode abrir)
 *              hub:manual-ir   {rota, secao}   (abrir a tela correspondente)
 *              hub:manual-ao-lado {secao}       (deixar o manual no painel ao lado)
 *   recebidas: hub:manual-rotas {rotas: string[]}
 */
(function () {
  "use strict";

  var raiz = document.documentElement;
  var parametros = new URLSearchParams(window.location.search);
  var modoPainel = parametros.get("modo") === "painel";
  var embutido = window.parent && window.parent !== window;
  var hub = null;
  try {
    hub = embutido ? window.parent : window.opener && !window.opener.closed ? window.opener : null;
  } catch (e) {
    hub = null;
  }
  if (embutido) raiz.classList.add("mn-embutido");
  if (modoPainel) raiz.classList.add("mn-painel");

  var conteudo = document.getElementById("mn-conteudo");
  var secoes = Array.prototype.slice.call(document.querySelectorAll(".mn-capa, .mn-secao"));
  var listaSumario = document.getElementById("mn-sumario-lista");
  var sumario = document.getElementById("mn-sumario");
  var veu = document.getElementById("mn-veu");
  var botaoSumario = document.getElementById("mn-abrir-sumario");
  var busca = document.getElementById("mn-busca");
  var buscaTotal = document.getElementById("mn-busca-total");
  var vazio = document.getElementById("mn-vazio");
  var aoLado = document.getElementById("mn-ao-lado");
  var subir = document.getElementById("mn-subir");
  var rotasPermitidas = null;

  function enviar(tipo, dados) {
    if (!hub) return false;
    try {
      var msg = { type: tipo };
      for (var k in dados || {}) msg[k] = dados[k];
      hub.postMessage(msg, window.location.origin);
      return true;
    } catch (e) {
      return false;
    }
  }

  function icone(id) {
    return '<svg class="mn-ic" aria-hidden="true"><use href="#' + id + '"/></svg>';
  }

  // ---------- Caminho no menu e "Ir para a tela" ----------
  function acoesPara(el) {
    var caminho = el.getAttribute("data-caminho");
    var rota = el.getAttribute("data-rota");
    if (!caminho && !rota) return null;
    var caixa = document.createElement("div");
    caixa.className = "mn-acoes-secao";
    if (caminho) {
      var c = document.createElement("span");
      c.className = "mn-caminho";
      c.textContent = caminho;
      c.title = "Onde fica no HUB";
      caixa.appendChild(c);
    }
    if (rota) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "mn-ir";
      b.hidden = true;
      b.setAttribute("data-ir", rota);
      b.innerHTML = icone("i-ir") + "<span>Ir para a tela</span>";
      b.addEventListener("click", function () {
        enviar("hub:manual-ir", { rota: rota, secao: el.id || "" });
      });
      caixa.appendChild(b);
    }
    return caixa;
  }

  secoes.forEach(function (secao) {
    var topo = secao.querySelector(".mn-secao-topo");
    if (topo) {
      var titulo = document.createElement("div");
      while (topo.firstChild) titulo.appendChild(topo.firstChild);
      topo.appendChild(titulo);
      var a = acoesPara(secao);
      if (a) topo.appendChild(a);
    }
  });
  Array.prototype.forEach.call(document.querySelectorAll(".mn-sub[data-rota], .mn-sub[data-caminho]"), function (sub) {
    var h3 = sub.querySelector("h3");
    var a = acoesPara(sub);
    if (!h3 || !a) return;
    var linha = document.createElement("div");
    linha.className = "mn-sub-topo";
    sub.insertBefore(linha, h3);
    linha.appendChild(h3);
    linha.appendChild(a);
  });
  Array.prototype.forEach.call(document.querySelectorAll(".mn-cartao"), function (cartao) {
    var a = acoesPara(cartao);
    if (a) cartao.appendChild(a);
  });

  function aplicarRotas() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-ir]"), function (b) {
      var rota = b.getAttribute("data-ir");
      b.hidden = !rotasPermitidas || rotasPermitidas.indexOf(rota) < 0;
    });
  }

  // ---------- Sumário ----------
  var grupos = {};
  var ordemGrupos = [];
  var linksSumario = [];
  secoes.forEach(function (secao, i) {
    var grupo = secao.getAttribute("data-grupo") || "Manual";
    if (!grupos[grupo]) {
      var li = document.createElement("li");
      li.className = "mn-sumario-grupo";
      li.innerHTML = '<span class="mn-rotulo"></span><ol></ol>';
      li.firstChild.textContent = grupo;
      listaSumario.appendChild(li);
      grupos[grupo] = li;
      ordemGrupos.push(grupo);
    }
    var titulo = secao.getAttribute("data-titulo") || (secao.querySelector("h2") || {}).textContent || "";
    var item = document.createElement("li");
    var a = document.createElement("a");
    a.href = "#" + secao.id;
    a.innerHTML = "<small></small><span></span>";
    a.firstChild.textContent = i === 0 ? "·" : String(i).padStart(2, "0");
    a.lastChild.textContent = titulo;
    a.addEventListener("click", function () {
      fecharSumario();
    });
    item.appendChild(a);
    grupos[grupo].querySelector("ol").appendChild(item);
    linksSumario.push({ secao: secao, a: a, li: item });
  });

  function abrirSumario() {
    sumario.classList.add("aberto");
    veu.hidden = false;
    botaoSumario.setAttribute("aria-expanded", "true");
  }
  function fecharSumario() {
    sumario.classList.remove("aberto");
    veu.hidden = true;
    botaoSumario.setAttribute("aria-expanded", "false");
  }
  botaoSumario.addEventListener("click", function () {
    if (sumario.classList.contains("aberto")) fecharSumario();
    else abrirSumario();
  });
  document.getElementById("mn-fechar-sumario").addEventListener("click", fecharSumario);
  veu.addEventListener("click", fecharSumario);

  // ---------- Seção ativa ----------
  var ativa = null;
  function marcarAtiva(secao) {
    if (!secao || secao === ativa) return;
    ativa = secao;
    linksSumario.forEach(function (l) {
      l.a.classList.toggle("ativo", l.secao === secao);
      if (l.secao === secao) l.a.setAttribute("aria-current", "true");
      else l.a.removeAttribute("aria-current");
    });
  }
  function atualizarAtiva() {
    var limite = 140;
    var atual = null;
    for (var i = 0; i < secoes.length; i++) {
      var s = secoes[i];
      if (s.classList.contains("oculto")) continue;
      if (s.getBoundingClientRect().top - limite <= 0) atual = s;
      else break;
    }
    marcarAtiva(atual || secoes.filter(function (s) { return !s.classList.contains("oculto"); })[0]);
    subir.hidden = window.scrollY < 600;
  }
  var agendado = false;
  window.addEventListener("scroll", function () {
    if (agendado) return;
    agendado = true;
    window.requestAnimationFrame(function () {
      agendado = false;
      atualizarAtiva();
    });
  }, { passive: true });
  subir.addEventListener("click", function () {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // ---------- Ir a uma seção (pelo endereço, pelo HUB ou pelo sumário) ----------
  function irPara(id, suave) {
    if (!id) return;
    var alvo = document.getElementById(id);
    if (!alvo) return;
    if (busca.value) limparBusca();
    var secao = alvo.closest(".mn-secao, .mn-capa") || alvo;
    marcarAtiva(secao);
    alvo.scrollIntoView({ behavior: suave ? "smooth" : "instant", block: "start" });
    if (alvo !== secao || alvo.classList.contains("mn-cartao")) {
      alvo.classList.remove("mn-piscar");
      void alvo.offsetWidth;
      alvo.classList.add("mn-piscar");
    }
  }
  window.addEventListener("hashchange", function () {
    irPara(decodeURIComponent(window.location.hash.slice(1)), true);
  });

  // ---------- Busca ----------
  function normalizar(t) {
    return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }
  function tirarMarcas() {
    Array.prototype.forEach.call(conteudo.querySelectorAll("mark.mn-achado"), function (m) {
      var pai = m.parentNode;
      pai.replaceChild(document.createTextNode(m.textContent), m);
      pai.normalize();
    });
  }
  function marcar(el, termo) {
    var andador = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        if (!n.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        var p = n.parentNode;
        if (p.closest("svg, script, style, .mn-acoes-secao")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var nos = [];
    while (andador.nextNode()) nos.push(andador.currentNode);
    var achou = 0;
    nos.forEach(function (n) {
      var texto = n.nodeValue;
      var norm = normalizar(texto);
      var pos = norm.indexOf(termo);
      if (pos < 0) return;
      var frag = document.createDocumentFragment();
      var ultimo = 0;
      while (pos >= 0) {
        frag.appendChild(document.createTextNode(texto.slice(ultimo, pos)));
        var m = document.createElement("mark");
        m.className = "mn-achado";
        m.textContent = texto.slice(pos, pos + termo.length);
        frag.appendChild(m);
        achou++;
        ultimo = pos + termo.length;
        pos = norm.indexOf(termo, ultimo);
      }
      frag.appendChild(document.createTextNode(texto.slice(ultimo)));
      n.parentNode.replaceChild(frag, n);
    });
    return achou;
  }
  function limparBusca() {
    busca.value = "";
    filtrar();
  }
  function filtrar() {
    var termo = normalizar(busca.value.trim());
    tirarMarcas();
    var visiveis = 0;
    var abertos = [];
    secoes.forEach(function (secao) {
      var partes = secao.querySelectorAll(".mn-sub, .mn-cartao");
      Array.prototype.forEach.call(partes, function (p) { p.classList.remove("oculto"); });
      if (!termo) {
        secao.classList.remove("oculto");
        return;
      }
      var achou = termo.length >= 2 && normalizar(secao.textContent).indexOf(termo) >= 0;
      secao.classList.toggle("oculto", !achou);
      if (!achou) return;
      visiveis++;
      // Dentro da seção, esconde as subseções e os cartões que não falam do termo (quando o título da seção também não fala).
      var titulo = normalizar((secao.querySelector(".mn-secao-topo") || secao).textContent);
      if (partes.length && titulo.indexOf(termo) < 0) {
        var algum = false;
        Array.prototype.forEach.call(partes, function (p) {
          var tem = normalizar(p.textContent).indexOf(termo) >= 0;
          if (tem) algum = true;
        });
        if (algum) {
          Array.prototype.forEach.call(partes, function (p) {
            if (normalizar(p.textContent).indexOf(termo) < 0 && !p.querySelector(".mn-sub, .mn-cartao")) p.classList.add("oculto");
          });
        }
      }
      marcar(secao, termo);
      Array.prototype.forEach.call(secao.querySelectorAll("details"), function (d) {
        if (normalizar(d.textContent).indexOf(termo) >= 0 && !d.open) {
          d.open = true;
          abertos.push(d);
        }
      });
    });
    linksSumario.forEach(function (l) { l.li.classList.toggle("oculto", l.secao.classList.contains("oculto")); });
    Array.prototype.forEach.call(listaSumario.children, function (g) {
      var algum = g.querySelector("li:not(.oculto)");
      g.style.display = algum ? "" : "none";
    });
    vazio.hidden = !termo || termo.length < 2 || visiveis > 0;
    buscaTotal.textContent = termo && termo.length >= 2 ? (visiveis === 1 ? "1 seção" : visiveis + " seções") : "";
    if (termo && termo.length >= 2 && visiveis) window.scrollTo({ top: 0 });
    ativa = null;
    atualizarAtiva();
  }
  var esperaBusca = 0;
  busca.addEventListener("input", function () {
    window.clearTimeout(esperaBusca);
    esperaBusca = window.setTimeout(filtrar, 160);
  });
  busca.addEventListener("keydown", function (e) {
    if (e.key === "Escape") limparBusca();
    if (e.key === "Enter") {
      var primeiro = conteudo.querySelector("mark.mn-achado");
      if (primeiro) primeiro.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });
  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && !e.shiftKey) {
      e.preventDefault();
      busca.focus();
      busca.select();
    }
  });

  // ---------- Imagens ampliadas ----------
  var zoom = document.getElementById("mn-zoom");
  var zoomImg = document.getElementById("mn-zoom-img");
  var zoomLegenda = document.getElementById("mn-zoom-legenda");
  Array.prototype.forEach.call(document.querySelectorAll(".mn-figura img"), function (img) {
    var b = document.createElement("button");
    b.type = "button";
    b.title = "Ampliar a imagem";
    img.parentNode.insertBefore(b, img);
    b.appendChild(img);
    b.addEventListener("click", function () {
      var cap0 = img.closest("figure").querySelector("figcaption");
      // No painel ao lado, a imagem abre ampliada sobre o HUB inteiro (o painel é estreito).
      if (modoPainel && enviar("hub:manual-imagem", { src: img.getAttribute("src"), legenda: cap0 ? cap0.textContent : img.alt })) return;
      zoomImg.src = img.currentSrc || img.src;
      zoomImg.alt = img.alt;
      var cap = img.closest("figure").querySelector("figcaption");
      zoomLegenda.textContent = cap ? cap.textContent : img.alt;
      if (typeof zoom.showModal === "function") zoom.showModal();
    });
  });
  document.getElementById("mn-zoom-fechar").addEventListener("click", function () { zoom.close(); });
  zoom.addEventListener("click", function (e) { if (e.target === zoom) zoom.close(); });

  // ---------- Conversa com o HUB ----------
  window.addEventListener("message", function (e) {
    if (e.origin !== window.location.origin) return;
    var d = e.data || {};
    if (d.type === "hub:manual-rotas" && Array.isArray(d.rotas)) {
      rotasPermitidas = d.rotas.filter(function (r) { return typeof r === "string"; });
      aplicarRotas();
      if (embutido && !modoPainel) aoLado.hidden = false;
    }
    if (d.type === "hub:manual-secao" && typeof d.secao === "string") irPara(d.secao, true);
  });
  aoLado.addEventListener("click", function () {
    enviar("hub:manual-ao-lado", { secao: ativa ? ativa.id : "" });
  });

  // Painel ao lado: guarda a seção atual no endereço (o HUB usa ao abrir em janela separada).
  if (modoPainel) {
    var ultimaSecao = "";
    window.addEventListener("scroll", function () {
      if (ativa && ativa.id !== ultimaSecao) {
        ultimaSecao = ativa.id;
        try { window.history.replaceState(null, "", "#" + ativa.id); } catch (e) { /* sem histórico */ }
      }
    }, { passive: true });
  }

  // Início
  var inicial = decodeURIComponent(window.location.hash.slice(1));
  atualizarAtiva();
  if (inicial) window.setTimeout(function () { irPara(inicial, false); }, 30);
  enviar("hub:manual-pronto", { painel: modoPainel });
})();

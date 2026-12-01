// Manual de uso (01/12/2026): menu próprio, painel ao lado (encaixado/solto), ajuda da tela atual pelo "?",
// "Ir para a tela", busca e rotas conforme o perfil (modo local, localhost).
process.env.HUB_TESTE_PADRAO_PREMIUM = "1"; // confere no visual padrão da equipe (premium)
const path = require("path");
const { CHROME, BASE, OUT } = require("./_config.cjs");
const { chromium } = require("playwright-core");
const results = [];
const check = (name, ok, detail = "") => results.push(`${ok ? "OK   " : "FALHA"} ${name}${detail ? " -> " + detail : ""}`);

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const errors = [];

  async function entrar(email, tema) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
    if (tema) await context.addInitScript((t) => localStorage.setItem("hub_qp_tema", t), tema);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("dialog", (d) => d.accept());
    await page.goto(BASE + "/");
    await page.waitForTimeout(500);
    if (email) await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', "hub-demo-2026");
    await page.click('button[type="submit"]');
    await page.waitForTimeout(1800);
    return { context, page };
  }
  const rota = (page) => page.evaluate(() => decodeURIComponent(window.location.hash));
  const painelFrame = (page) => page.frameLocator(".manual-lateral iframe");

  // ---------- Administrador, tema escuro ----------
  const { context, page } = await entrar("", "escuro");

  const item = page.locator(".side-nav button", { hasText: "Manual de uso" });
  check("menu Manual de uso no grupo Principal", (await item.count()) === 1);
  await item.click();
  await page.waitForTimeout(1500);
  check("menu abre o manual na moldura", (await page.locator('iframe[src="/apps/manual/index.html"]').count()) === 1, await rota(page));
  const menu = page.frameLocator('iframe[src="/apps/manual/index.html"]');
  check("manual tem a apresentação e as 16 seções", (await menu.locator(".mn-capa, .mn-secao").count()) === 17);
  check("sumário com 17 itens", (await menu.locator(".mn-sumario a").count()) === 17);
  check("manual segue o tema escuro do HUB", /ht-premium--escuro/.test(await menu.locator("html").getAttribute("class")));
  check("cabeçalho sem o botão ? quando o próprio manual está aberto", (await page.locator(".topbar-ajuda").count()) === 0);
  const imagens = await menu.locator(".mn-figura img").evaluateAll((imgs) => imgs.map((i) => i.getAttribute("src")));
  const status = await page.evaluate(async (lista) => Promise.all(lista.map(async (s) => (await fetch("/apps/manual/" + s)).status)), imagens);
  check("todas as imagens do manual existem", imagens.length === 18 && status.every((s) => s === 200), `${imagens.length} imagens; ${status.join(",")}`);
  check('"Ir para a tela" aparece para rotas do administrador', (await menu.locator('[data-ir="admin"]:visible').count()) === 1 && (await menu.locator('[data-ir="registros"]:visible').count()) === 1);
  await page.screenshot({ path: path.join(OUT, "manual-menu-escuro.png") });

  // Busca
  await menu.locator("#mn-busca").fill("senha");
  await page.waitForTimeout(500);
  const total = await menu.locator("#mn-busca-total").innerText();
  const visiveis = await menu.locator(".mn-secao:not(.oculto)").count();
  check("busca filtra as seções", visiveis > 0 && visiveis < 16 && /seç/.test(total), `${total}; ${visiveis} visíveis`);
  check("busca marca o termo", (await menu.locator("mark.mn-achado").count()) > 3);
  await menu.locator("#mn-busca").press("Escape");
  await page.waitForTimeout(400);
  check("Esc limpa a busca", (await menu.locator(".mn-secao.oculto").count()) === 0 && (await menu.locator("mark.mn-achado").count()) === 0);

  // Abrir ao lado: o manual vai para o painel e o HUB volta à tela anterior
  const aoLado = menu.locator("#mn-ao-lado");
  check('botão "Abrir ao lado" no manual aberto pelo menu', await aoLado.isVisible());
  await aoLado.click();
  await page.waitForTimeout(1500);
  check("painel ao lado aberto e encaixado", (await page.locator(".manual-lateral--encaixado").count()) === 1);
  check("HUB volta à tela anterior", (await rota(page)) === "#/home", await rota(page));
  const ajuste = await page.evaluate(() => {
    const painel = document.querySelector(".manual-lateral").getBoundingClientRect();
    const casca = getComputedStyle(document.querySelector(".app-shell")).paddingRight;
    const topo = document.querySelector(".topbar").getBoundingClientRect();
    return { painel: painel.width, casca: parseFloat(casca), sobrepoe: topo.right > painel.left + 1 };
  });
  check("telas do HUB ajustadas ao lado do painel", ajuste.casca >= ajuste.painel && !ajuste.sobrepoe, JSON.stringify(ajuste));
  check("manual do painel sem o botão Abrir ao lado", !(await painelFrame(page).locator("#mn-ao-lado").isVisible()));

  // Ajuda da tela atual pelo "?"
  await page.locator(".side-nav button", { hasText: "Registros" }).click();
  await page.waitForTimeout(1200);
  await page.locator(".topbar-ajuda").click();
  await page.waitForTimeout(1600);
  const ativo = await painelFrame(page).locator(".mn-sumario a.ativo").innerText();
  check('"?" leva o painel à seção da tela atual', /Registros/.test(ativo), ativo);
  await page.screenshot({ path: path.join(OUT, "manual-painel-escuro.png") });
  check("painel sem título repetido (só a barra do painel)", !(await painelFrame(page).locator(".mn-marca").isVisible()));

  // Imagem do painel amplia sobre o HUB inteiro
  await painelFrame(page).locator('#registros .mn-figura button').first().click();
  await page.waitForTimeout(500);
  const zoom = page.locator(".manual-zoom img");
  check("imagem do painel amplia sobre o HUB", (await zoom.count()) === 1 && /^\/apps\/manual\/img\/registro-ficha\.webp$/.test(await zoom.getAttribute("src")) && (await zoom.boundingBox()).width > 700);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  check("Esc fecha a imagem ampliada", (await page.locator(".manual-zoom").count()) === 0);

  // Ir para a tela, a partir do painel
  await painelFrame(page).locator('#calendario [data-ir="tarefas"]').click();
  await page.waitForTimeout(1200);
  check('"Ir para a tela" abre o Calendário de Tarefas', (await rota(page)) === "#/tarefas", await rota(page));
  check("painel continua aberto depois de ir para a tela", (await page.locator(".manual-lateral").count()) === 1);

  // Largura pela alça
  const antes = (await page.locator(".manual-lateral").boundingBox()).width;
  const alca = await page.locator(".manual-lateral-alca").boundingBox();
  await page.mouse.move(alca.x + 4, alca.y + alca.height / 2);
  await page.mouse.down();
  await page.mouse.move(alca.x - 120, alca.y + alca.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const depois = (await page.locator(".manual-lateral").boundingBox()).width;
  check("alça aumenta a largura do painel", depois > antes + 80, `${antes} -> ${depois}`);

  // Soltar, arrastar e encaixar de novo
  await page.getByRole("button", { name: "Soltar (janela flutuante)" }).click();
  await page.waitForTimeout(400);
  check("painel solto (flutuante)", (await page.locator(".manual-lateral--flutuante").count()) === 1);
  check("solto: telas do HUB voltam à largura toda", (await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector(".app-shell")).paddingRight))) < 1);
  const caixa = await page.locator(".manual-lateral").boundingBox();
  await page.mouse.move(caixa.x + 60, caixa.y + 20);
  await page.mouse.down();
  await page.mouse.move(caixa.x - 240, caixa.y + 80, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const movida = await page.locator(".manual-lateral").boundingBox();
  check("janela flutuante arrasta pelo título", Math.abs(movida.x - (caixa.x - 300)) < 6 && Math.abs(movida.y - (caixa.y + 60)) < 6, `${caixa.x},${caixa.y} -> ${movida.x},${movida.y}`);
  await page.getByRole("button", { name: "Encaixar ao lado" }).click();
  await page.waitForTimeout(400);
  check("encaixa de novo", (await page.locator(".manual-lateral--encaixado").count()) === 1);

  // Minimizar e reabrir
  await page.getByRole("button", { name: "Minimizar o manual" }).click();
  await page.waitForTimeout(300);
  check("minimizado: some o painel e aparece o botão Manual", (await page.locator(".manual-lateral:visible").count()) === 0 && (await page.locator(".manual-minimizado").count()) === 1);
  check("minimizado: telas do HUB sem a margem do painel", (await page.evaluate(() => document.body.classList.contains("hub-manual-encaixado"))) === false);
  await page.locator(".manual-minimizado").click();
  await page.waitForTimeout(300);
  check("reabre do botão Manual", (await page.locator(".manual-lateral:visible").count()) === 1);

  // Continua aberto ao recarregar
  await page.reload();
  await page.waitForTimeout(2200);
  check("painel continua aberto ao recarregar a aba", (await page.locator(".manual-lateral").count()) === 1);

  // Fechar
  await page.getByRole("button", { name: "Fechar o manual" }).click();
  await page.waitForTimeout(300);
  check("fecha o painel", (await page.locator(".manual-lateral").count()) === 0 && !(await page.evaluate(() => document.body.classList.contains("hub-manual-encaixado"))));
  await context.close();

  // ---------- Colaborador, tema claro ----------
  const colab = await entrar("colaborador@hteixeira.local", "claro");
  await colab.page.locator(".topbar-ajuda").click();
  await colab.page.waitForTimeout(1800);
  const f = painelFrame(colab.page);
  check("colaborador: painel abre pelo ? no Quadro geral", /Quadro geral/.test(await f.locator(".mn-sumario a.ativo").innerText()));
  check("colaborador: sem Ir para a tela nas telas de administrador", (await f.locator('[data-ir="admin"]:visible').count()) === 0 && (await f.locator('[data-ir="historico"]:visible').count()) === 0);
  check("colaborador: Ir para a tela nas telas da equipe", (await f.locator('[data-ir="chat"]:visible').count()) === 1);
  check("colaborador: manual no tema claro", /ht-premium--claro/.test(await f.locator("html").getAttribute("class")));
  await colab.page.screenshot({ path: path.join(OUT, "manual-painel-claro.png") });
  await colab.context.close();

  // ---------- Manual aberto sozinho, janela estreita ----------
  const ctx = await browser.newContext({ viewport: { width: 420, height: 820 } });
  const avulso = await ctx.newPage();
  avulso.on("pageerror", (e) => errors.push(e.message));
  await avulso.goto(BASE + "/apps/manual/index.html#chat");
  await avulso.waitForTimeout(1200);
  check("avulso: sem botões que dependem do HUB", !(await avulso.locator("#mn-ao-lado").isVisible()) && (await avulso.locator(".mn-ir:visible").count()) === 0);
  check("avulso: abre na seção do endereço", /Chat/.test(await avulso.locator(".mn-sumario a.ativo").innerText()));
  await avulso.locator("#mn-abrir-sumario").click();
  await avulso.waitForTimeout(400);
  const sumarioAberto = await avulso.locator("#mn-sumario").boundingBox();
  check("estreito: sumário abre como gaveta", sumarioAberto && sumarioAberto.x >= 0);
  await avulso.locator('.mn-sumario a[href="#registros"]').click();
  await avulso.waitForTimeout(2000);
  check("estreito: sumário fecha e leva à seção", !(await avulso.locator("#mn-sumario.aberto").count()) && /Registros/.test(await avulso.locator(".mn-sumario a.ativo").innerText()));
  const largura = await avulso.evaluate(() => document.documentElement.scrollWidth);
  check("estreito: nada sai da tela na horizontal", largura <= 420, String(largura));
  await avulso.screenshot({ path: path.join(OUT, "manual-estreito.png") });
  await ctx.close();

  check("nenhum erro de página", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(results.join("\n"));
  if (results.some((r) => r.startsWith("FALHA"))) process.exit(1);
})();

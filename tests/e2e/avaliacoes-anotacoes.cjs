// Avaliações › Anotações (04/12/2026): a coordenação anota recomendações por colaborador e competência,
// edita, exclui, envia para as Recomendações da coordenação da avaliação (só aguardando/em correção),
// as anotações somem após 90 dias e o colaborador não vê a janela (modo local, localhost).
process.env.HUB_TESTE_PADRAO_PREMIUM = "1";
const path = require("path");
const { CHROME, BASE, OUT } = require("./_config.cjs");
const { chromium } = require("playwright-core");
const results = [];
const check = (name, ok, detail = "") => results.push(`${ok ? "OK   " : "FALHA"} ${name}${detail ? " -> " + detail : ""}`);

const hoje = new Date();
const comp = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
const anterior = (() => {
  const d = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
})();
const rot = (c) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 950 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());

  const notas = Object.fromEntries(["producao", "disposicoes", "regras", "erros", "aprendizado", "atendimento", "autonomia"].map((c) => [c, { nota: 9, justificativa: "ok" }]));
  const agora = new Date().toISOString();
  const seed = [
    { id: "av-colab", userId: "local-colaborador", colaboradorNome: "Colaborador", competencia: comp, status: "enviada", colaborador: { notas, sugestoes: [], feedback: {} }, coordenacao: null, replicas: [], enviadaEm: agora, updatedAt: agora, eventos: [] },
    { id: "av-gestor", userId: "local-gestor", colaboradorNome: "Gestor Tributário", competencia: comp, status: "finalizada", colaborador: { notas, sugestoes: [], feedback: {} }, coordenacao: { notas, subcoordenacao: {}, pontosPositivos: "a", aMelhorar: "b", recomendacoes: [] }, replicas: [], enviadaEm: agora, finalizadaEm: agora, updatedAt: agora, eventos: [] }
  ];

  async function entrar(email) {
    await page.goto(BASE + "/");
    await page.waitForTimeout(500);
    if (email) await page.fill('input[type="email"]', email);
    await page.fill('input[type="password"]', "hub-demo-2026");
    await page.click('button[type="submit"]');
    await page.waitForTimeout(1500);
    await page.locator(".sidebar button", { hasText: "Avaliações" }).first().click();
    await page.waitForTimeout(900);
  }
  const janela = page.locator(".avd-anot");
  const itens = janela.locator(".avd-anot-item");
  const item = (texto) => itens.filter({ hasText: texto });
  const avisoJanela = async () => (await janela.locator(".avd-aviso").allInnerTexts()).join(" | ");

  async function nova(colaborador, competencia, texto) {
    await janela.getByLabel("Colaborador", { exact: true }).selectOption({ label: colaborador });
    await janela.locator('input[type="month"]').fill(competencia);
    await janela.getByLabel("Anotação / recomendação").fill(texto);
    await janela.getByRole("button", { name: /Salvar anotação|Salvar alterações/ }).click();
    await page.waitForTimeout(400);
  }

  // ---------- Coordenação ----------
  await page.goto(BASE + "/");
  await page.evaluate((s) => {
    localStorage.setItem("hub_avd_avaliacoes", JSON.stringify(s));
    localStorage.removeItem("hub_avd_anotacoes");
    localStorage.setItem("hub_qp_tema", "escuro");
  }, seed);
  await entrar("");

  const botaoPainel = page.locator(".avd-acoes .avd-btn", { hasText: "Anotações" });
  check("painel da coordenação tem o botão Anotações", (await botaoPainel.count()) === 1);
  await botaoPainel.click();
  await page.waitForTimeout(500);
  check("abre a janela Anotações", await janela.isVisible());
  check("janela vazia explica o que fazer", /Nenhuma anotação ainda/.test(await janela.innerText()));
  check("competência começa no mês do painel", (await janela.locator('input[type="month"]').inputValue()) === comp);
  check("salvar exige texto e colaborador", await janela.getByRole("button", { name: "Salvar anotação" }).isDisabled());
  const opcoes = await janela.getByLabel("Colaborador", { exact: true }).locator("option").allInnerTexts();
  check("lista só colaboradores (sem administradores)", opcoes.includes("Colaborador") && opcoes.includes("Gestor Tributário") && !opcoes.some((o) => /Administrador/.test(o)), opcoes.join(", "));

  await nova("Colaborador", comp, "Conferir os prazos da EFD-Reinf");
  check("salva a anotação", (await itens.count()) === 1 && /Anotação salva para Colaborador/.test(await avisoJanela()));
  check("campo limpa depois de salvar", (await janela.getByLabel("Anotação / recomendação").inputValue()) === "");
  check("contagem no botão do painel", (await botaoPainel.locator(".avd-anot-contagem").innerText()) === "1");
  await nova("Gestor Tributário", comp, "Gestor: revisar DCTFWeb");
  await nova("Colaborador", anterior, "Mês anterior: organizar a pasta do cliente");
  check("três anotações listadas", (await itens.count()) === 3);

  // Datas: criada hoje, apaga em 90 dias
  const meta = await item("EFD-Reinf").locator(".avd-anot-meta").innerText();
  const em90 = new Date(Date.now() + 90 * 86400000).toLocaleDateString("pt-BR");
  check("mostra criação e data em que será apagada (90 dias)", meta.includes(`Criada em ${hoje.toLocaleDateString("pt-BR")}`) && meta.includes(`apaga em ${em90}`), meta);

  // Regras de envio
  check("pode enviar: avaliação aguardando correção", await item("EFD-Reinf").getByRole("button", { name: "Enviar para a avaliação" }).isEnabled());
  check("situação da avaliação na anotação", /Aguardando correção/i.test(await item("EFD-Reinf").locator(".avd-pill").innerText()));
  check("não envia: avaliação finalizada", (await item("Gestor:").getByRole("button", { name: "Enviar para a avaliação" }).isDisabled()) && /já foi finalizada/.test(await item("Gestor:").innerText()));
  check("não envia: colaborador ainda não salvou a avaliação", (await item("Mês anterior").getByRole("button", { name: "Enviar para a avaliação" }).isDisabled()) && /ainda não salvou a avaliação de/.test(await item("Mês anterior").innerText()));

  // Editar
  await item("EFD-Reinf").getByRole("button", { name: "Editar anotação" }).click();
  check("editar carrega o texto no formulário", (await janela.getByLabel("Anotação / recomendação").inputValue()) === "Conferir os prazos da EFD-Reinf" && /Editar anotação/.test(await janela.locator(".avd-anot-form-tit").innerText()));
  await janela.getByLabel("Anotação / recomendação").fill("Conferir os prazos da EFD-Reinf e da DCTFWeb");
  await janela.getByRole("button", { name: "Salvar alterações" }).click();
  await page.waitForTimeout(400);
  check("edição salva", (await itens.count()) === 3 && (await item("e da DCTFWeb").count()) === 1 && /Anotação atualizada/.test(await avisoJanela()));

  // Filtros e busca
  await janela.getByLabel("Filtrar por colaborador").selectOption({ label: "Colaborador" });
  check("filtro por colaborador", (await itens.count()) === 2);
  await janela.getByLabel("Filtrar por competência").selectOption({ label: rot(anterior) });
  check("filtro por competência", (await itens.count()) === 1);
  await janela.getByRole("button", { name: "Ver todas" }).click();
  await janela.getByLabel("Buscar nas anotações").fill("dctfweb");
  check("busca no texto", (await itens.count()) === 2);
  await janela.getByLabel("Buscar nas anotações").fill("");
  await page.screenshot({ path: path.join(OUT, "avaliacoes-anotacoes-escuro.png") });

  // Enviar para a avaliação
  await item("e da DCTFWeb").getByRole("button", { name: "Enviar para a avaliação" }).click();
  await page.waitForTimeout(500);
  check("envia para a avaliação", /Enviada para as recomendações da avaliação de Colaborador/.test(await avisoJanela()));
  check("anotação marcada como enviada", /Enviada em/.test(await item("e da DCTFWeb").innerText()) && (await item("e da DCTFWeb").getByRole("button", { name: "Enviar para a avaliação" }).count()) === 0);
  const gravada = await page.evaluate(() => JSON.parse(localStorage.getItem("hub_avd_avaliacoes")).find((a) => a.id === "av-colab"));
  check("texto entra nas recomendações e a situação não muda", gravada.status === "enviada" && JSON.stringify(gravada.coordenacao.recomendacoes) === JSON.stringify(["Conferir os prazos da EFD-Reinf e da DCTFWeb"]), JSON.stringify(gravada.coordenacao));
  check("histórico da avaliação registra a inclusão", gravada.eventos.some((e) => e.acao === "Incluiu recomendação das anotações"));
  await janela.getByRole("button", { name: "Fechar as anotações" }).click();
  await page.waitForTimeout(300);
  check("fecha a janela", (await janela.count()) === 0);

  // Correção aberta: recomendação aparece; botão Anotações filtrado
  await page.locator(".avd-card", { hasText: "Colaborador" }).first().click();
  await page.waitForTimeout(800);
  await page.locator("summary", { hasText: "Recomendações da coordenação" }).first().evaluate((s) => {
    if (!s.parentElement.open) s.click();
  });
  check("recomendação aparece na correção", (await page.getByLabel("Recomendação 1", { exact: true }).inputValue()) === "Conferir os prazos da EFD-Reinf e da DCTFWeb");
  check("situação continua Aguardando correção", /Aguardando correção/i.test(await page.locator(".avd-topo .avd-pill").first().innerText()));
  const botaoEditor = page.locator(".avd-acoes .avd-btn", { hasText: "Anotações" });
  check("botão Anotações na correção conta as deste colaborador no mês", (await botaoEditor.locator(".avd-anot-contagem").innerText()) === "1");
  await botaoEditor.click();
  await page.waitForTimeout(500);
  check("abre filtrada no colaborador e na competência", (await itens.count()) === 1 && (await janela.getByLabel("Filtrar por competência").inputValue()) === comp);

  // Com a correção alterada e não salva, não envia para ela
  await page.locator("#avd-pos").fill("Bom domínio do ICMS");
  await nova("Colaborador", comp, "Segunda recomendação do mês");
  check("com correção não salva, não envia para ela", (await item("Segunda recomendação").getByRole("button", { name: "Enviar para a avaliação" }).isDisabled()) && /Salve ou descarte/.test(await item("Segunda recomendação").innerText()));
  await page.getByRole("button", { name: "Salvar correção" }).click();
  await page.waitForTimeout(600);
  check("depois de salvar a correção, libera o envio", await item("Segunda recomendação").getByRole("button", { name: "Enviar para a avaliação" }).isEnabled());
  await item("Segunda recomendação").getByRole("button", { name: "Enviar para a avaliação" }).click();
  await page.waitForTimeout(700);
  check("envio atualiza a correção aberta (Em correção também aceita)", (await page.getByLabel("Recomendação 2", { exact: true }).inputValue()) === "Segunda recomendação do mês" && (await page.locator("#avd-pos").inputValue()) === "Bom domínio do ICMS");
  check("sem alterações pendentes depois do envio", !/não salvas/.test((await page.locator(".avd-aviso").allInnerTexts()).join(" ")));
  await page.screenshot({ path: path.join(OUT, "avaliacoes-anotacoes-correcao.png") });

  // Excluir
  await janela.getByRole("button", { name: "Ver todas" }).click();
  await item("Gestor:").getByRole("button", { name: "Excluir anotação" }).click();
  await page.waitForTimeout(400);
  check("exclui a anotação", (await item("Gestor:").count()) === 0 && /Anotação excluída/.test(await avisoJanela()));

  // 90 dias
  await page.evaluate(() => {
    const lista = JSON.parse(localStorage.getItem("hub_avd_anotacoes"));
    lista.find((n) => /Mês anterior/.test(n.texto)).criadaEm = new Date(Date.now() - 91 * 86400000).toISOString();
    localStorage.setItem("hub_avd_anotacoes", JSON.stringify(lista));
  });
  await janela.getByRole("button", { name: "Fechar as anotações" }).click();
  await page.locator(".avd-acoes .avd-btn", { hasText: "Anotações" }).click();
  await page.waitForTimeout(500);
  await janela.getByRole("button", { name: "Ver todas" }).click().catch(() => {});
  check("anotação com mais de 90 dias é descartada", (await item("Mês anterior").count()) === 0 && (await page.evaluate(() => JSON.parse(localStorage.getItem("hub_avd_anotacoes")).length)) === 2);

  // Tema claro
  await page.evaluate(() => localStorage.setItem("hub_qp_tema", "claro"));
  await page.reload();
  await page.waitForTimeout(1500);
  if (await page.locator('input[type="password"]').count()) {
    await page.fill('input[type="password"]', "hub-demo-2026");
    await page.click('button[type="submit"]');
    await page.waitForTimeout(1500);
  }
  await page.locator(".sidebar button", { hasText: "Avaliações" }).first().click();
  await page.waitForTimeout(900);
  await page.locator(".avd-acoes .avd-btn", { hasText: "Anotações" }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "avaliacoes-anotacoes-claro.png") });
  await page.keyboard.press("Escape");
  await janela.getByLabel("Buscar nas anotações").focus();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  check("Esc fecha a janela", (await janela.count()) === 0);
  await page.getByRole("button", { name: /Sair/ }).first().click();
  await page.waitForTimeout(600);

  // ---------- Colaborador ----------
  await entrar("colaborador@hteixeira.local");
  check("colaborador não vê Anotações", (await page.locator(".avd-btn", { hasText: "Anotações" }).count()) === 0 && (await janela.count()) === 0);

  check("nenhum erro de página", errors.length === 0, errors.join(" | "));
  await browser.close();
  console.log(results.join("\n"));
  if (results.some((r) => r.startsWith("FALHA"))) process.exit(1);
})();

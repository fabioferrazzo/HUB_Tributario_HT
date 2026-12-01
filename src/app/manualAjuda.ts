// Ligação entre as telas do HUB e as seções do Manual de uso (public/apps/manual/index.html).
// O botão "?" do cabeçalho abre o manual ao lado já na seção da tela atual.
import type { HubRoute } from "../types";

export const MANUAL_ROTA = "app:manual" as HubRoute;
export const MANUAL_SRC = "/apps/manual/index.html";

const secaoPorRota: Record<string, string> = {
  home: "quadro-geral",
  chat: "chat",
  pautas: "pautas",
  lembretes: "pautas",
  tarefas: "calendario",
  arquivos: "arquivos",
  links: "links",
  agenda: "agenda",
  pomodoro: "pomodoro",
  "app:checklist": "checklist",
  "app:consultor-cte": "consultor",
  avaliacoes: "avaliacoes",
  registros: "registros",
  "app:apuracao": "apuracao",
  "app:ferias": "ferias",
  "app:onboarding": "onboarding",
  "app:carteira": "carteira",
  "app:informativos": "informativos",
  "app:sim-aplicacoes-financeiras": "sim-aplicacoes",
  "app:sim-mapa-icms": "sim-mapa-icms",
  "app:sim-difal-antecipacao-rs": "sim-difal",
  "app:sim-ibs-cbs-simples": "sim-ibs-cbs-simples",
  "app:sim-aliquota-efetiva-simples": "sim-aliquota-efetiva",
  "app:sim-fator-r": "sim-fator-r",
  "app:sim-retencoes-nfse": "sim-retencoes",
  "app:sim-cbs-ibs-imobiliario": "sim-imobiliario",
  "app:sim-rural": "sim-rural",
  coord: "coordenacao",
  historico: "historico",
  admin: "configuracoes"
};

// Seção do manual que explica a tela; telas sem seção própria abrem no início do manual.
export function secaoDoManual(rota: HubRoute | string): string {
  if (secaoPorRota[rota]) return secaoPorRota[rota];
  if (String(rota).startsWith("app:sim-")) return "simuladores";
  return "inicio";
}

// Só ids simples (letras, números e hífen) entram no endereço do manual.
export function secaoValida(secao: unknown): string {
  return typeof secao === "string" && /^[a-z0-9-]{1,60}$/.test(secao) ? secao : "";
}

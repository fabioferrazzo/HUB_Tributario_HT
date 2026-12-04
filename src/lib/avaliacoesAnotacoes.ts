// Avaliações › Anotações da coordenação: recomendações anotadas durante o mês para cada colaborador,
// que podem ser enviadas para as "Recomendações da coordenação" da avaliação da competência.
// HUB real: funções do banco (supabase/patch_avaliacoes_anotacoes.sql), só para administradores.
// Modo demonstração (testes, sem Supabase): mesmas regras aplicadas aqui, com os dados no navegador.
import type { HubUser } from "../types";
import { readStorage, writeStorage } from "./storage";
import { isSupabaseConfigured, supabase } from "./supabase";
import { loadLocalUsers } from "./usersRepository";
import { LIMITES, competenciaValida, rotuloCompetencia, type AvaliacaoStatus, type ParteCoordenacao } from "./avaliacoesModelo";

export const ANOTACAO_MAX = 4000;
export const ANOTACAO_DIAS = 90;

export type Anotacao = {
  id: string;
  colaboradorId: string;
  colaboradorNome: string;
  competencia: string;
  texto: string;
  criadaEm: string;
  atualizadaEm: string;
  expiraEm: string;
  enviadaEm: string | null;
  // Avaliação do colaborador na competência da anotação (null = ainda não existe).
  avaliacao: { id: string; status: AvaliacaoStatus; recomendacoes: number } | null;
};

export type NovaAnotacao = { id?: string; colaboradorId: string; competencia: string; texto: string };

// Pode enviar para a avaliação? Mesmas regras do banco, para a tela explicar antes do clique.
export function situacaoEnvio(a: Anotacao): { pode: boolean; motivo: string } {
  const mes = rotuloCompetencia(a.competencia);
  if (!a.avaliacao || a.avaliacao.status === "rascunho") return { pode: false, motivo: `${a.colaboradorNome || "O colaborador"} ainda não salvou a avaliação de ${mes} para a coordenação.` };
  if (a.avaliacao.status !== "enviada" && a.avaliacao.status !== "em_correcao") return { pode: false, motivo: `A avaliação de ${mes} já foi finalizada. Reabra-a para incluir recomendações.` };
  if (a.enviadaEm) return { pode: false, motivo: "Já enviada para as recomendações da avaliação." };
  if (a.avaliacao.recomendacoes >= LIMITES.recomendacoes) return { pode: false, motivo: `A avaliação de ${mes} já tem ${LIMITES.recomendacoes} recomendações (o máximo). Abra a correção e libere um espaço.` };
  return { pode: true, motivo: `Vai para as Recomendações da coordenação da avaliação de ${mes}.` };
}

function fonte(): "local" | "supabase" {
  return isSupabaseConfigured ? "supabase" : "local";
}

type Bruto = Record<string, unknown>;

function paraAnotacao(b: Bruto): Anotacao {
  const av = b.avaliacao as Bruto | null | undefined;
  return {
    id: String(b.id),
    colaboradorId: String(b.colaboradorId),
    colaboradorNome: String(b.colaboradorNome || ""),
    competencia: String(b.competencia),
    texto: String(b.texto || ""),
    criadaEm: String(b.criadaEm || ""),
    atualizadaEm: String(b.atualizadaEm || b.criadaEm || ""),
    expiraEm: String(b.expiraEm || ""),
    enviadaEm: b.enviadaEm ? String(b.enviadaEm) : null,
    avaliacao: av ? { id: String(av.id), status: av.status as AvaliacaoStatus, recomendacoes: Number(av.recomendacoes || 0) } : null
  };
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new Error("Supabase não configurado.");
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    if (/Could not find the function|schema cache/i.test(error.message || "")) {
      throw new Error("O banco do HUB ainda não tem as Anotações das avaliações (falta rodar o patch_avaliacoes_anotacoes.sql no Supabase).");
    }
    throw new Error(error.message || "Erro no banco do HUB.");
  }
  return data as T;
}

function exigir(ok: boolean, msg: string) {
  if (!ok) throw new Error(msg);
}

function exigirCoordenacao(user: HubUser) {
  exigir(user.role === "admin", "Somente a coordenação acessa as anotações.");
}

function validar(n: NovaAnotacao) {
  const texto = n.texto.trim();
  exigir(!!texto, "Escreva a anotação.");
  exigir(texto.length <= ANOTACAO_MAX, "Anotação com mais de 4.000 caracteres.");
  exigir(competenciaValida(n.competencia), "Competência inválida.");
  exigir(!!n.colaboradorId, "Escolha o colaborador.");
  return texto;
}

// ---------------------------------------------------------------------------------------------
// Modo demonstração

type Registro = { id: string; colaboradorId: string; competencia: string; texto: string; criadaEm: string; atualizadaEm: string; enviadaEm: string | null };
type AvaliacaoLocal = { id: string; userId: string; competencia: string; status: AvaliacaoStatus; coordenacao: ParteCoordenacao | null; updatedAt?: string; eventos: Array<{ em: string; por: string; acao: string; detalhe: string }> };

const CHAVE = "hub_avd_anotacoes";
const CHAVE_AVALIACOES = "hub_avd_avaliacoes";
const DIA = 86400000;

function lerLocal(): Registro[] {
  const limite = Date.now() - ANOTACAO_DIAS * DIA;
  const todos = readStorage<Registro[]>(CHAVE, []);
  const vivos = todos.filter((r) => new Date(r.criadaEm).getTime() >= limite);
  if (vivos.length !== todos.length) writeStorage(CHAVE, vivos);
  return vivos;
}

function visaoLocal(r: Registro): Anotacao {
  const u = loadLocalUsers().find((x) => (x.id || x.email) === r.colaboradorId);
  const av = readStorage<AvaliacaoLocal[]>(CHAVE_AVALIACOES, []).find((x) => x.userId === r.colaboradorId && x.competencia === r.competencia);
  return {
    ...r,
    colaboradorNome: u?.nome || u?.email || "",
    expiraEm: new Date(new Date(r.criadaEm).getTime() + ANOTACAO_DIAS * DIA).toISOString(),
    avaliacao: av ? { id: av.id, status: av.status, recomendacoes: (av.coordenacao?.recomendacoes || []).filter((t) => t.trim()).length } : null
  };
}

function ordenar(lista: Anotacao[]) {
  return lista.sort((a, b) => b.competencia.localeCompare(a.competencia) || b.criadaEm.localeCompare(a.criadaEm));
}

// ---------------------------------------------------------------------------------------------
// Operações

export async function listarAnotacoes(user: HubUser): Promise<Anotacao[]> {
  exigirCoordenacao(user);
  if (fonte() === "supabase") return ((await rpc<Bruto[]>("avd_anotacoes_listar")) || []).map(paraAnotacao);
  return ordenar(lerLocal().map(visaoLocal));
}

export async function salvarAnotacao(user: HubUser, n: NovaAnotacao): Promise<Anotacao> {
  exigirCoordenacao(user);
  const texto = validar(n);
  if (fonte() === "supabase") {
    return paraAnotacao(await rpc<Bruto>("avd_anotacao_salvar", { p_id: n.id || null, p_colaborador: n.colaboradorId, p_competencia: n.competencia, p_texto: texto }));
  }
  const colab = loadLocalUsers().find((u) => (u.id || u.email) === n.colaboradorId);
  exigir(!!colab && colab.active && colab.role !== "admin", "Escolha um colaborador ativo.");
  const todos = lerLocal();
  const agora = new Date().toISOString();
  let r: Registro | undefined;
  if (n.id) {
    r = todos.find((x) => x.id === n.id);
    exigir(!!r, "Anotação não encontrada (pode ter passado dos 90 dias).");
    const igual = r!.texto === texto && r!.colaboradorId === n.colaboradorId && r!.competencia === n.competencia;
    Object.assign(r!, { colaboradorId: n.colaboradorId, competencia: n.competencia, texto, atualizadaEm: agora, enviadaEm: igual ? r!.enviadaEm : null });
  } else {
    r = { id: `anot-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, colaboradorId: n.colaboradorId, competencia: n.competencia, texto, criadaEm: agora, atualizadaEm: agora, enviadaEm: null };
    todos.push(r);
  }
  writeStorage(CHAVE, todos);
  return visaoLocal(r!);
}

export async function excluirAnotacao(user: HubUser, id: string): Promise<void> {
  exigirCoordenacao(user);
  if (fonte() === "supabase") {
    await rpc("avd_anotacao_excluir", { p_id: id });
    return;
  }
  writeStorage(CHAVE, lerLocal().filter((x) => x.id !== id));
}

// Envia para as Recomendações da coordenação da avaliação; a situação da avaliação não muda.
export async function enviarAnotacao(user: HubUser, id: string): Promise<Anotacao> {
  exigirCoordenacao(user);
  if (fonte() === "supabase") return paraAnotacao(await rpc<Bruto>("avd_anotacao_enviar", { p_id: id }));
  const todos = lerLocal();
  const r = todos.find((x) => x.id === id);
  exigir(!!r, "Anotação não encontrada (pode ter passado dos 90 dias).");
  const mes = rotuloCompetencia(r!.competencia);
  const avaliacoes = readStorage<AvaliacaoLocal[]>(CHAVE_AVALIACOES, []);
  const a = avaliacoes.find((x) => x.userId === r!.colaboradorId && x.competencia === r!.competencia);
  exigir(!!a && a.status !== "rascunho", `O colaborador ainda não salvou a avaliação de ${mes} para a coordenação.`);
  exigir(a!.status === "enviada" || a!.status === "em_correcao", `A avaliação de ${mes} já foi finalizada. Reabra-a para incluir recomendações.`);
  const coord: ParteCoordenacao = a!.coordenacao || { notas: {}, subcoordenacao: {}, pontosPositivos: "", aMelhorar: "", recomendacoes: [] };
  const recs = (coord.recomendacoes || []).map((t) => t.trim()).filter(Boolean);
  const texto = r!.texto.trim();
  exigir(!recs.includes(texto), "Esta anotação já está nas recomendações da avaliação.");
  exigir(recs.length < LIMITES.recomendacoes, `A avaliação de ${mes} já tem ${LIMITES.recomendacoes} recomendações (o máximo). Abra a correção e libere um espaço.`);
  const agora = new Date().toISOString();
  a!.coordenacao = { ...coord, recomendacoes: [...recs, texto] };
  a!.updatedAt = agora;
  a!.eventos = [...(a!.eventos || []), { em: agora, por: user.nome || user.email, acao: "Incluiu recomendação das anotações", detalhe: texto.slice(0, 300) }];
  writeStorage(CHAVE_AVALIACOES, avaliacoes);
  r!.enviadaEm = agora;
  writeStorage(CHAVE, todos);
  return visaoLocal(r!);
}

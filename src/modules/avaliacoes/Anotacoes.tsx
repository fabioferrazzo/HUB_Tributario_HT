// Janela "Anotações" da coordenação: recomendações anotadas durante o mês para cada colaborador.
// Cada anotação tem texto, competência e colaborador; pode ser editada, excluída e enviada para as
// "Recomendações da coordenação" da avaliação daquela competência (Aguardando correção ou Em correção).
// Ficam guardadas por 90 dias, contados da criação.
import { NotebookPen, Pencil, Search, Send, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { HubUser } from "../../types";
import { getErrorMessage } from "../../lib/formatters";
import { STATUS_COORDENACAO, competenciaAtual, rotuloCompetencia, type Colaborador } from "../../lib/avaliacoes";
import { ANOTACAO_DIAS, ANOTACAO_MAX, enviarAnotacao, excluirAnotacao, salvarAnotacao, situacaoEnvio, type Anotacao } from "../../lib/avaliacoesAnotacoes";
import "./anotacoes.css";

type Filtro = { colaboradorId: string; competencia: string };

function data(v?: string | null) {
  return v ? new Date(v).toLocaleDateString("pt-BR") : "";
}
function dataHora(v?: string | null) {
  return v ? new Date(v).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";
}

export function Anotacoes({
  user,
  anotacoes,
  carregando,
  erro,
  colaboradores,
  competenciaPadrao,
  filtroInicial,
  avaliacaoAberta,
  onRecarregar,
  onAlterada,
  onEnviada,
  onFechar
}: {
  user: HubUser;
  anotacoes: Anotacao[];
  carregando: boolean;
  erro: string;
  colaboradores: Colaborador[];
  competenciaPadrao: string;
  filtroInicial: Filtro | null;
  // Correção aberta no editor: com alterações não salvas, não envia para ela (o envio seria sobrescrito).
  avaliacaoAberta: { id: string; sujo: boolean } | null;
  onRecarregar: () => void;
  onAlterada: (lista: Anotacao[]) => void;
  onEnviada: (anotacao: Anotacao) => void;
  onFechar: () => void;
}) {
  const [editando, setEditando] = useState<string | null>(null);
  const [colaboradorId, setColaboradorId] = useState(filtroInicial?.colaboradorId || "");
  const [competencia, setCompetencia] = useState(filtroInicial?.competencia || competenciaPadrao || competenciaAtual());
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState<Filtro>(filtroInicial || { colaboradorId: "", competencia: "" });
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  const textoRef = useRef<HTMLTextAreaElement | null>(null);
  const janelaRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (filtroInicial) {
      setFiltro(filtroInicial);
      if (!editando) {
        setColaboradorId(filtroInicial.colaboradorId);
        setCompetencia(filtroInicial.competencia);
      }
    }
  }, [filtroInicial?.colaboradorId, filtroInicial?.competencia]); // eslint-disable-line

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape" && janelaRef.current?.contains(document.activeElement)) onFechar();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [onFechar]);

  const competencias = useMemo(() => [...new Set(anotacoes.map((a) => a.competencia))].sort().reverse(), [anotacoes]);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase("pt-BR");
    return anotacoes.filter(
      (a) =>
        (!filtro.colaboradorId || a.colaboradorId === filtro.colaboradorId) &&
        (!filtro.competencia || a.competencia === filtro.competencia) &&
        (!termo || `${a.texto} ${a.colaboradorNome}`.toLocaleLowerCase("pt-BR").includes(termo))
    );
  }, [anotacoes, filtro, busca]);

  const sujoForm = !!texto.trim() && !ocupado;

  function limparForm() {
    setEditando(null);
    setTexto("");
  }

  function editar(a: Anotacao) {
    if (editando !== a.id && sujoForm && !window.confirm("Descartar o texto que está no campo de anotação?")) return;
    setEditando(a.id);
    setColaboradorId(a.colaboradorId);
    setCompetencia(a.competencia);
    setTexto(a.texto);
    setAviso(null);
    window.setTimeout(() => textoRef.current?.focus(), 30);
  }

  function substituir(nova: Anotacao, remover?: string) {
    const lista = anotacoes.filter((x) => x.id !== nova.id && x.id !== remover);
    onAlterada([nova, ...lista].sort((a, b) => b.competencia.localeCompare(a.competencia) || b.criadaEm.localeCompare(a.criadaEm)));
  }

  async function salvar() {
    if (!colaboradorId) return setAviso({ texto: "Escolha o colaborador.", erro: true });
    if (!texto.trim()) return setAviso({ texto: "Escreva a anotação.", erro: true });
    setOcupado(true);
    try {
      const nova = await salvarAnotacao(user, { id: editando || undefined, colaboradorId, competencia, texto });
      substituir(nova);
      setAviso({ texto: editando ? "Anotação atualizada." : `Anotação salva para ${nova.colaboradorNome} (${rotuloCompetencia(nova.competencia)}).` });
      limparForm();
    } catch (e) {
      setAviso({ texto: getErrorMessage(e), erro: true });
    } finally {
      setOcupado(false);
    }
  }

  async function excluir(a: Anotacao) {
    if (!window.confirm(`Excluir esta anotação de ${a.colaboradorNome} (${rotuloCompetencia(a.competencia)})?\n\nEsta ação não pode ser desfeita.${a.enviadaEm ? "\nO texto já enviado continua nas recomendações da avaliação." : ""}`)) return;
    setOcupado(true);
    try {
      await excluirAnotacao(user, a.id);
      onAlterada(anotacoes.filter((x) => x.id !== a.id));
      if (editando === a.id) limparForm();
      setAviso({ texto: "Anotação excluída." });
    } catch (e) {
      setAviso({ texto: getErrorMessage(e), erro: true });
    } finally {
      setOcupado(false);
    }
  }

  async function enviar(a: Anotacao) {
    if (avaliacaoAberta?.sujo && a.avaliacao?.id === avaliacaoAberta.id) {
      return setAviso({ texto: "Salve ou descarte as alterações da correção aberta antes de enviar a anotação para ela.", erro: true });
    }
    if (!window.confirm(`Enviar esta anotação para as Recomendações da coordenação da avaliação de ${a.colaboradorNome} (${rotuloCompetencia(a.competencia)})?\n\nA situação da avaliação não muda; você poderá ajustar o texto na correção.`)) return;
    setOcupado(true);
    try {
      const nova = await enviarAnotacao(user, a.id);
      substituir(nova);
      onEnviada(nova);
      setAviso({ texto: `Enviada para as recomendações da avaliação de ${nova.colaboradorNome} (${rotuloCompetencia(nova.competencia)}).` });
    } catch (e) {
      setAviso({ texto: getErrorMessage(e), erro: true });
      onRecarregar();
    } finally {
      setOcupado(false);
    }
  }

  return (
    <aside aria-label="Anotações da coordenação" className="avd-anot" ref={janelaRef}>
      <header className="avd-anot-topo">
        <span className="avd-anot-ic">
          <NotebookPen size={17} strokeWidth={1.6} />
        </span>
        <div>
          <h2>Anotações</h2>
          <span>Recomendações aos colaboradores · guardadas por {ANOTACAO_DIAS} dias</span>
        </div>
        <button aria-label="Fechar as anotações" className="avd-anot-fechar" title="Fechar (Esc)" type="button" onClick={onFechar}>
          <X size={17} strokeWidth={1.6} />
        </button>
      </header>

      <div className="avd-anot-corpo">
        <form
          className={`avd-anot-form ${editando ? "avd-anot-form--editando" : ""}`}
          onSubmit={(e) => {
            e.preventDefault();
            void salvar();
          }}
        >
          <strong className="avd-anot-form-tit">{editando ? "Editar anotação" : "Nova anotação"}</strong>
          <div className="avd-anot-linha">
            <label>
              <span>Colaborador</span>
              <select aria-label="Colaborador" required value={colaboradorId} onChange={(e) => setColaboradorId(e.target.value)}>
                <option value="">Escolha…</option>
                {colaboradores.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </label>
            <label className="avd-anot-comp">
              <span>Competência</span>
              <input aria-label="Competência da avaliação" required type="month" value={competencia} onChange={(e) => setCompetencia(e.target.value || competenciaAtual())} />
            </label>
          </div>
          <label>
            <span>Anotação / recomendação</span>
            <textarea
              aria-label="Anotação / recomendação"
              maxLength={ANOTACAO_MAX}
              placeholder="Ex.: conferir os prazos da EFD-Reinf antes do fechamento."
              ref={textoRef}
              rows={4}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          </label>
          <div className="avd-anot-acoes">
            <small>
              {texto.length.toLocaleString("pt-BR")}/{ANOTACAO_MAX.toLocaleString("pt-BR")}
            </small>
            {editando ? (
              <button className="avd-btn" disabled={ocupado} type="button" onClick={limparForm}>
                Cancelar edição
              </button>
            ) : null}
            <button className="avd-btn avd-btn--pri" disabled={ocupado || !texto.trim() || !colaboradorId} type="submit">
              <NotebookPen size={15} strokeWidth={1.6} />
              {editando ? "Salvar alterações" : "Salvar anotação"}
            </button>
          </div>
        </form>

        {aviso ? (
          <p className={`avd-aviso ${aviso.erro ? "avd-aviso--erro" : ""}`} role={aviso.erro ? "alert" : "status"}>
            {aviso.texto}
          </p>
        ) : null}
        {erro ? <p className="avd-aviso avd-aviso--erro">{erro}</p> : null}

        <div className="avd-anot-filtros" role="group" aria-label="Filtrar anotações">
          <select aria-label="Filtrar por colaborador" value={filtro.colaboradorId} onChange={(e) => setFiltro({ ...filtro, colaboradorId: e.target.value })}>
            <option value="">Todos os colaboradores</option>
            {colaboradores.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
          <select aria-label="Filtrar por competência" value={filtro.competencia} onChange={(e) => setFiltro({ ...filtro, competencia: e.target.value })}>
            <option value="">Todas as competências</option>
            {[...new Set([...competencias, filtro.competencia].filter(Boolean))].map((c) => (
              <option key={c} value={c}>
                {rotuloCompetencia(c)}
              </option>
            ))}
          </select>
          <label className="avd-anot-busca">
            <Search size={14} strokeWidth={1.6} />
            <input aria-label="Buscar nas anotações" placeholder="Buscar" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
        </div>

        <p className="avd-anot-total">
          {carregando ? "Carregando…" : `${visiveis.length} de ${anotacoes.length} anotação(ões)`}
          {filtro.colaboradorId || filtro.competencia || busca ? (
            <button
              className="avd-anot-link"
              type="button"
              onClick={() => {
                setFiltro({ colaboradorId: "", competencia: "" });
                setBusca("");
              }}
            >
              Ver todas
            </button>
          ) : null}
        </p>

        <ul className="avd-anot-lista">
          {visiveis.map((a) => {
            const env = situacaoEnvio(a);
            const bloqueadaPelaCorrecao = !!(env.pode && avaliacaoAberta?.sujo && a.avaliacao?.id === avaliacaoAberta.id);
            return (
              <li className={`avd-anot-item ${editando === a.id ? "avd-anot-item--editando" : ""}`} key={a.id}>
                <div className="avd-anot-item-topo">
                  <strong>{a.colaboradorNome}</strong>
                  <span className="avd-anot-comp-pill">{rotuloCompetencia(a.competencia)}</span>
                  <span className="avd-espaco" />
                  <button aria-label="Editar anotação" className="avd-btn avd-btn--icone" disabled={ocupado} title="Editar" type="button" onClick={() => editar(a)}>
                    <Pencil size={14} strokeWidth={1.6} />
                  </button>
                  <button aria-label="Excluir anotação" className="avd-btn avd-btn--icone avd-btn--perigo" disabled={ocupado} title="Excluir" type="button" onClick={() => void excluir(a)}>
                    <Trash2 size={14} strokeWidth={1.6} />
                  </button>
                </div>
                <p className="avd-anot-texto">{a.texto}</p>
                <div className="avd-anot-meta">
                  <span title={`Criada em ${dataHora(a.criadaEm)}`}>Criada em {data(a.criadaEm)}</span>
                  {a.atualizadaEm && a.atualizadaEm.slice(0, 16) !== a.criadaEm.slice(0, 16) ? <span>editada em {data(a.atualizadaEm)}</span> : null}
                  <span title="As anotações ficam guardadas por 90 dias, contados da criação">apaga em {data(a.expiraEm)}</span>
                </div>
                <div className="avd-anot-envio">
                  <span className={`avd-pill avd-pill--${a.avaliacao?.status || "pendente"}`}>{a.avaliacao ? STATUS_COORDENACAO[a.avaliacao.status] : "Sem avaliação"}</span>
                  {a.enviadaEm ? <span className="avd-anot-enviada">Enviada em {dataHora(a.enviadaEm)}</span> : null}
                  <span className="avd-espaco" />
                  {!a.enviadaEm ? (
                    <button
                      className="avd-btn avd-btn--pri avd-anot-enviar"
                      disabled={ocupado || !env.pode || bloqueadaPelaCorrecao}
                      title={bloqueadaPelaCorrecao ? "Salve ou descarte as alterações da correção aberta antes de enviar." : env.motivo}
                      type="button"
                      onClick={() => void enviar(a)}
                    >
                      <Send size={14} strokeWidth={1.6} />
                      Enviar para a avaliação
                    </button>
                  ) : null}
                </div>
                {!env.pode && !a.enviadaEm ? <small className="avd-anot-motivo">{env.motivo}</small> : null}
                {bloqueadaPelaCorrecao ? <small className="avd-anot-motivo">Salve ou descarte as alterações da correção aberta antes de enviar.</small> : null}
              </li>
            );
          })}
        </ul>
        {!carregando && !visiveis.length ? (
          <div className="avd-vazio">{anotacoes.length ? "Nenhuma anotação com estes filtros." : "Nenhuma anotação ainda. Escreva a primeira acima."}</div>
        ) : null}
      </div>
    </aside>
  );
}

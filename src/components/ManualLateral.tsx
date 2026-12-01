// Manual de uso ao lado das telas do HUB.
// Encaixado: fica à direita e as telas do HUB se ajustam ao lado (a borda esquerda muda a largura).
// Solto: janela flutuante, arrastada pelo título e redimensionada pelo canto.
// O conteúdo é o próprio app do manual (public/apps/manual) em modo painel.
import { BookOpen, ExternalLink, LocateFixed, Minus, PanelRight, PictureInPicture2, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { MANUAL_SRC, secaoValida } from "../app/manualAjuda";
import "./manualLateral.css";

export type ManualPedido = { secao: string; vez: number };

type Modo = "encaixado" | "flutuante";
type Preferencias = { modo: Modo; largura: number; x: number; y: number; w: number; h: number };

const CHAVE = "hub_manual_painel";
const PADRAO: Preferencias = { modo: "encaixado", largura: 440, x: -1, y: 92, w: 460, h: 640 };
const LARGURA_MIN = 320;

function numero(valor: unknown, padrao: number) {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : padrao;
}

function lerPreferencias(): Preferencias {
  try {
    const salvo = JSON.parse(localStorage.getItem(CHAVE) || "null");
    if (salvo && typeof salvo === "object") {
      return {
        modo: salvo.modo === "flutuante" ? "flutuante" : "encaixado",
        largura: numero(salvo.largura, PADRAO.largura),
        x: numero(salvo.x, PADRAO.x),
        y: numero(salvo.y, PADRAO.y),
        w: numero(salvo.w, PADRAO.w),
        h: numero(salvo.h, PADRAO.h)
      };
    }
  } catch {
    // preferência ilegível: usa o padrão
  }
  return PADRAO;
}

const limitar = (valor: number, min: number, max: number) => Math.min(Math.max(valor, min), Math.max(min, max));

export function ManualLateral({ pedido, secaoDaTela, onFechar }: { pedido: ManualPedido; secaoDaTela: string; onFechar: () => void }) {
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const painelRef = useRef<HTMLElement | null>(null);
  const arrasteRef = useRef<{ tipo: "largura" | "mover"; id: number; x: number; y: number; px: number; py: number } | null>(null);
  const [prefs, setPrefs] = useState<Preferencias>(lerPreferencias);
  const [minimizado, setMinimizado] = useState(false);
  const [arrastando, setArrastando] = useState(false);
  const [tela, setTela] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [src] = useState(() => `${MANUAL_SRC}?modo=painel#${secaoValida(pedido.secao) || "inicio"}`);
  const primeiroPedido = useRef(pedido.vez);
  const [zoom, setZoom] = useState<{ src: string; legenda: string } | null>(null);

  // O manual do painel pede para ampliar uma imagem: abre sobre o HUB inteiro (só imagens do próprio manual).
  useEffect(() => {
    function aoMensagem(event: MessageEvent) {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return;
      if (event.data?.type !== "hub:manual-imagem" || typeof event.data.src !== "string") return;
      try {
        const url = new URL(event.data.src, window.location.origin + MANUAL_SRC);
        if (url.origin !== window.location.origin || !/^\/apps\/manual\/img\/[\w-]+\.(webp|png|jpe?g)$/.test(url.pathname)) return;
        setZoom({ src: url.pathname, legenda: typeof event.data.legenda === "string" ? event.data.legenda.slice(0, 200) : "" });
      } catch {
        // endereço inválido: ignora
      }
    }
    window.addEventListener("message", aoMensagem);
    return () => window.removeEventListener("message", aoMensagem);
  }, []);

  useEffect(() => {
    if (!zoom) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoom(null);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [zoom]);

  useEffect(() => {
    const aoMudar = () => setTela({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", aoMudar);
    return () => window.removeEventListener("resize", aoMudar);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE, JSON.stringify(prefs));
    } catch {
      // sem armazenamento: vale só nesta visita
    }
  }, [prefs]);

  function irPara(secao: string) {
    const id = secaoValida(secao);
    if (!id) return;
    try {
      frameRef.current?.contentWindow?.postMessage({ type: "hub:manual-secao", secao: id }, window.location.origin);
    } catch {
      // manual ainda carregando: abre na seção do endereço
    }
  }

  // Novo pedido (botão "?" ou "Ir para a tela"): mostra o painel e leva à seção.
  useEffect(() => {
    if (pedido.vez === primeiroPedido.current) return;
    setMinimizado(false);
    irPara(pedido.secao);
  }, [pedido.vez, pedido.secao]);

  const estreito = tela.w < 900;
  const encaixado = prefs.modo === "encaixado" && !estreito;
  const largura = limitar(prefs.largura, LARGURA_MIN, Math.min(760, tela.w * 0.6));

  // Encaixado: as telas do HUB ganham uma margem à direita do tamanho do painel.
  useEffect(() => {
    const corpo = document.body;
    if (encaixado && !minimizado) {
      corpo.classList.add("hub-manual-encaixado");
      corpo.style.setProperty("--hub-manual-largura", `${Math.round(largura)}px`);
    } else {
      corpo.classList.remove("hub-manual-encaixado");
      corpo.style.removeProperty("--hub-manual-largura");
    }
    return () => {
      corpo.classList.remove("hub-manual-encaixado");
      corpo.style.removeProperty("--hub-manual-largura");
    };
  }, [encaixado, minimizado, largura]);

  // Solto: guarda o tamanho que o usuário der pelo canto.
  useEffect(() => {
    const painel = painelRef.current;
    if (!painel || encaixado || estreito || typeof ResizeObserver === "undefined") return;
    let espera = 0;
    const obs = new ResizeObserver(() => {
      window.clearTimeout(espera);
      espera = window.setTimeout(() => {
        const r = painel.getBoundingClientRect();
        if (r.width < 200 || r.height < 200) return;
        setPrefs((p) => (Math.abs(p.w - r.width) < 2 && Math.abs(p.h - r.height) < 2 ? p : { ...p, w: Math.round(r.width), h: Math.round(r.height) }));
      }, 200);
    });
    obs.observe(painel);
    return () => {
      window.clearTimeout(espera);
      obs.disconnect();
    };
  }, [encaixado, estreito]);

  const w = limitar(prefs.w, 300, tela.w - 16);
  const h = limitar(prefs.h, 260, tela.h - 16);
  const x = limitar(prefs.x < 0 ? tela.w - w - 24 : prefs.x, 8, tela.w - w - 8);
  const y = limitar(prefs.y, 8, tela.h - 60);

  function comecarArraste(tipo: "largura" | "mover", evento: ReactPointerEvent<HTMLElement>) {
    if (evento.button !== 0) return;
    if (tipo === "mover" && (evento.target as HTMLElement).closest("button")) return;
    arrasteRef.current = { tipo, id: evento.pointerId, x: evento.clientX, y: evento.clientY, px: x, py: y };
    evento.currentTarget.setPointerCapture(evento.pointerId);
    setArrastando(true);
    evento.preventDefault();
  }

  function arrastar(evento: ReactPointerEvent<HTMLElement>) {
    const a = arrasteRef.current;
    if (!a || a.id !== evento.pointerId) return;
    if (a.tipo === "largura") {
      const nova = window.innerWidth - evento.clientX - 12;
      setPrefs((p) => ({ ...p, largura: Math.round(limitar(nova, LARGURA_MIN, Math.min(760, window.innerWidth * 0.6))) }));
    } else {
      setPrefs((p) => ({ ...p, x: Math.round(a.px + evento.clientX - a.x), y: Math.round(a.py + evento.clientY - a.y) }));
    }
  }

  function soltarArraste(evento: ReactPointerEvent<HTMLElement>) {
    const a = arrasteRef.current;
    if (!a || a.id !== evento.pointerId) return;
    arrasteRef.current = null;
    setArrastando(false);
    try {
      evento.currentTarget.releasePointerCapture(evento.pointerId);
    } catch {
      // já liberado
    }
  }

  function alternarModo() {
    setPrefs((p) => (p.modo === "encaixado" ? { ...p, modo: "flutuante", x: -1 } : { ...p, modo: "encaixado" }));
  }

  function abrirJanela() {
    let hash = "";
    try {
      hash = frameRef.current?.contentWindow?.location.hash || "";
    } catch {
      hash = "";
    }
    const altura = Math.min(960, window.screen.availHeight || 960);
    window.open(`${MANUAL_SRC}${hash}`, "hub-manual", `popup=yes,width=640,height=${altura}`);
    onFechar();
  }

  const estilo: CSSProperties = encaixado ? { width: largura } : estreito ? {} : { left: x, top: y, width: w, height: h };
  const classes = [
    "manual-lateral",
    encaixado ? "manual-lateral--encaixado" : estreito ? "manual-lateral--folha" : "manual-lateral--flutuante",
    minimizado ? "manual-lateral--minimizado" : "",
    arrastando ? "manual-lateral--arrastando" : ""
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      <aside aria-label="Manual de uso" className={classes} ref={painelRef} style={estilo}>
        {encaixado ? (
          <div
            aria-label="Arraste para mudar a largura do manual"
            aria-orientation="vertical"
            className="manual-lateral-alca"
            role="separator"
            title="Arraste para mudar a largura"
            onPointerDown={(e) => comecarArraste("largura", e)}
            onPointerMove={arrastar}
            onPointerUp={soltarArraste}
            onPointerCancel={soltarArraste}
          />
        ) : null}
        <header
          className="manual-lateral-topo"
          onPointerDown={!encaixado && !estreito ? (e) => comecarArraste("mover", e) : undefined}
          onPointerMove={!encaixado && !estreito ? arrastar : undefined}
          onPointerUp={!encaixado && !estreito ? soltarArraste : undefined}
          onPointerCancel={!encaixado && !estreito ? soltarArraste : undefined}
        >
          <BookOpen size={16} strokeWidth={1.6} aria-hidden="true" />
          <strong>Manual</strong>
          <span className="manual-lateral-acoes">
            <button aria-label="Ajuda desta tela" title="Ajuda desta tela" type="button" onClick={() => irPara(secaoDaTela)}>
              <LocateFixed size={15} strokeWidth={1.6} />
            </button>
            {!estreito ? (
              <button
                aria-label={prefs.modo === "encaixado" ? "Soltar (janela flutuante)" : "Encaixar ao lado"}
                title={prefs.modo === "encaixado" ? "Soltar (janela flutuante)" : "Encaixar ao lado"}
                type="button"
                onClick={alternarModo}
              >
                {prefs.modo === "encaixado" ? <PictureInPicture2 size={15} strokeWidth={1.6} /> : <PanelRight size={15} strokeWidth={1.6} />}
              </button>
            ) : null}
            <button aria-label="Abrir em janela separada" title="Abrir em janela separada" type="button" onClick={abrirJanela}>
              <ExternalLink size={15} strokeWidth={1.6} />
            </button>
            <button aria-label="Minimizar o manual" title="Minimizar" type="button" onClick={() => setMinimizado(true)}>
              <Minus size={16} strokeWidth={1.6} />
            </button>
            <button aria-label="Fechar o manual" title="Fechar" type="button" onClick={onFechar}>
              <X size={16} strokeWidth={1.6} />
            </button>
          </span>
        </header>
        <iframe ref={frameRef} src={src} title="Manual de uso do HUB" />
      </aside>
      {zoom ? (
        <div aria-label="Imagem do manual ampliada" aria-modal="true" className="manual-zoom" role="dialog" onClick={() => setZoom(null)}>
          <button aria-label="Fechar a imagem" autoFocus title="Fechar (Esc)" type="button" onClick={() => setZoom(null)}>
            <X size={18} strokeWidth={1.6} />
          </button>
          <figure>
            <img alt={zoom.legenda} src={zoom.src} />
            {zoom.legenda ? <figcaption>{zoom.legenda}</figcaption> : null}
          </figure>
        </div>
      ) : null}
      {minimizado ? (
        <button className="manual-minimizado" type="button" onClick={() => setMinimizado(false)} aria-label="Abrir o manual">
          <BookOpen size={16} strokeWidth={1.6} />
          <span>Manual</span>
        </button>
      ) : null}
    </>
  );
}

// assets/js/pages/tracking-leitura.init.js

  (async function () {
  "use strict";
  // ---------- autenticação ----------
  if (typeof window !== 'undefined' && typeof window.ensureAuth === 'function') {
    try { await window.ensureAuth(); } catch (_) {}
  }

  // ---------- elementos ----------
  const $ = (id) => document.getElementById(id);
  const selEnt = $("entregador");
  const selVinculo = $("vinculoSubBase");
  function vinculoSubBaseId() {
    const raw = selVinculo?.value || "";
    const n = parseInt(raw, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  function destinoAtual() {
    const raw = String(selEnt?.value || "").trim();
    const nome = selEnt?.options?.[selEnt.selectedIndex]?.text?.trim() || "";
    if (!raw) return { tipo: "", id: null, nome: "" };
    if (raw.startsWith("b:")) {
      const id = Number(raw.slice(2));
      return { tipo: "base", id: Number.isFinite(id) ? id : null, nome };
    }
    const motoboyId = raw.startsWith("m:") ? Number(raw.slice(2)) : parseInt(raw, 10);
    return { tipo: "motoboy", id: Number.isFinite(motoboyId) ? motoboyId : null, nome };
  }
  function motoboyIdAtual() {
    const d = destinoAtual();
    return d.tipo === "motoboy" ? d.id : null;
  }
  function atualizarHintRepasse() {
    const hint = $("hintRepasseBase");
    if (!hint) return;
    const d = destinoAtual();
    if (d.tipo === "base" && d.nome) {
      hint.textContent = `Este volume vai para A pagar de ${d.nome}.`;
      hint.classList.remove("d-none");
    } else {
      hint.textContent = "";
      hint.classList.add("d-none");
    }
  }
  function payloadDestinoLeitura() {
    const d = destinoAtual();
    if (d.tipo === "base" && d.id) {
      return { repasse_base_id: d.id, motoboy_id: undefined, entregador: undefined };
    }
    return {
      motoboy_id: d.id,
      entregador: d.nome || entregadoresMap.get(String(d.id || "")) || "",
    };
  }
  const inpCod = $("codigo");
  const btnReg = $("btnRegistrar");
  const btnLancarAvulso = $("btnLancarAvulso");
  const btnSelecionarAvulso = $("btnSelecionarAvulso");
  const msg    = $("msgArea");
  const tbLast = $("ultimos-rows");

  function ownerExigeSelecaoAvulso() {
    const u = window.__USER__ || {};
    const coletaOn = !(u.ignorar_coleta === true || window.IGNORAR_COLETA === true);
    const entradaOn = u.entrada_obrigatoria_habilitada === true;
    return coletaOn || entradaOn;
  }

  function rotuloSituacaoSaida(status) {
    var raw = String(status || "").trim();
    var key = raw.toLowerCase().replace(/_/g, " ");
    if (!raw) return "Saiu para entrega";
    if (key === "aguardando confirmacao saida" || key === "aguardando confirmação de saída") {
      return "Aguardando confirmação de saída";
    }
    if (key === "enviado sub base" || key === "enviado à sub base" || key === "enviado a sub base") {
      return "Enviado à sub-base";
    }
    if (key === "enviado para base" || key === "enviado para a base") {
      return "Enviado para a base";
    }
    if (key === "recebido transportadora" || key === "recebido da transportadora") {
      return "Recebido da transportadora";
    }
    if (key === "saiu" || key === "saiu para entrega" || key === "saiu pra entrega") return "Saiu para entrega";
    if (key === "em rota") return "Em rota";
    if (key === "entregue") return "Entregue";
    if (key === "ausente") return "Ocorrência";
    if (key === "cancelado") return "Cancelado";
    return raw;
  }

  const sessaoServidor = { id: null, status: null, total: 0, versao: null, carregando: false, erro: "" };
  const totaisDiaMotoboy = {
    total: 0,
    shopee: 0,
    ml: 0,
    avulso: 0,
    carregado: false,
  };
  let finalizandoLeitura = false;

  function fluxoConfirmacaoSessoes() {
    return window.__USER__?.confirmacao_saida_sessoes_habilitada === true;
  }

  function conferenciaSaidaHabilitada() {
    return window.__USER__?.conferencia_saida_habilitada === true;
  }

  function dataOperacionalLocal() {
    const agora = new Date();
    const mes = String(agora.getMonth() + 1).padStart(2, "0");
    const dia = String(agora.getDate()).padStart(2, "0");
    return `${agora.getFullYear()}-${mes}-${dia}`;
  }

  function limparTotaisDiaMotoboy() {
    totaisDiaMotoboy.total = 0;
    totaisDiaMotoboy.shopee = 0;
    totaisDiaMotoboy.ml = 0;
    totaisDiaMotoboy.avulso = 0;
    totaisDiaMotoboy.carregado = false;
  }

  function aplicarTotaisDiaMotoboy(data) {
    totaisDiaMotoboy.total = Number(data?.total_dia) || 0;
    totaisDiaMotoboy.shopee = Number(data?.shopee_dia) || 0;
    totaisDiaMotoboy.ml = Number(data?.ml_dia) || 0;
    totaisDiaMotoboy.avulso = Number(data?.avulso_dia) || 0;
    totaisDiaMotoboy.carregado = true;
  }

  function bucketServicoSaida(servico) {
    const s = String(servico || "").trim().toLowerCase();
    if (s === "shopee") return "shopee";
    if (s === "mercado livre" || s === "mercado_livre" || s === "ml" || s === "mercadolivre") {
      return "ml";
    }
    return "avulso";
  }

  function ajustarTotaisDiaMotoboy(servico, delta) {
    if (!totaisDiaMotoboy.carregado || !delta) return;
    const bucket = bucketServicoSaida(servico);
    totaisDiaMotoboy[bucket] = Math.max(0, (Number(totaisDiaMotoboy[bucket]) || 0) + delta);
    totaisDiaMotoboy.total = Math.max(
      0,
      (Number(totaisDiaMotoboy.shopee) || 0) +
        (Number(totaisDiaMotoboy.ml) || 0) +
        (Number(totaisDiaMotoboy.avulso) || 0)
    );
  }

  function pintarSessaoAberta() {
    const btn = $("btnFinalizarLeitura");
    const info = $("sessaoAbertaInfo");
    const link = $("linkConferenciaSaida");
    const fluxo = fluxoConfirmacaoSessoes();
    const aberta = fluxo && sessaoServidor.status === "ABERTA" && sessaoServidor.id && sessaoServidor.total > 0;
    if (btn) {
      btn.classList.toggle("d-none", !aberta);
      btn.disabled = finalizandoLeitura || sessaoServidor.carregando;
    }
    if (link) link.classList.toggle("d-none", !conferenciaSaidaHabilitada());
    if (!info) return;
    info.classList.remove("d-none");
    if (!fluxo) {
      info.classList.add("d-none");
      info.textContent = "";
      return;
    }
    if (!motoboyIdAtual()) {
      info.textContent = destinoAtual().tipo === "base"
        ? "Esta leitura vai para a base. A sessão em aberto vale só para motoboy."
        : "Selecione o motoboy para recuperar a leitura em aberto.";
      return;
    }
    if (sessaoServidor.carregando) {
      info.textContent = "Buscando a leitura em aberto…";
      return;
    }
    if (sessaoServidor.erro) {
      info.textContent = sessaoServidor.erro;
      return;
    }
    info.textContent = aberta
      ? `Leitura em aberto no servidor: ${sessaoServidor.total} pacote(s). A finalização usa esta sessão.`
      : "Não há leitura em aberto para este motoboy.";
  }

  function aplicarSessaoServidor(data) {
    if (!data || data.sessao_id == null) return;
    sessaoServidor.id = data.sessao_id;
    sessaoServidor.status = data.sessao_status || "ABERTA";
    sessaoServidor.total = Number(data.sessao_total ?? 0);
    if (data.sessao_versao != null) sessaoServidor.versao = Number(data.sessao_versao);
    else if (data.versao != null) sessaoServidor.versao = Number(data.versao);
    sessaoServidor.carregando = false;
    sessaoServidor.erro = "";
    pintarSessaoAberta();
  }

  function limparSessaoServidor() {
    sessaoServidor.id = null;
    sessaoServidor.status = null;
    sessaoServidor.total = 0;
    sessaoServidor.versao = null;
    sessaoServidor.carregando = false;
    sessaoServidor.erro = "";
    pintarSessaoAberta();
  }

  async function recuperarSessaoAbertaDoServidor() {
    if (!window.TrackAPI?.recuperarSessaoSaidaAberta) {
      limparSessaoServidor();
      limparTotaisDiaMotoboy();
      updateSummary();
      return false;
    }
    const motoboyId = motoboyIdAtual();
    if (!motoboyId) {
      limparSessaoServidor();
      limparTotaisDiaMotoboy();
      updateSummary();
      return false;
    }
    const fluxo = fluxoConfirmacaoSessoes();
    if (fluxo) {
      sessaoServidor.carregando = true;
      sessaoServidor.erro = "";
      pintarSessaoAberta();
    }
    const res = await window.TrackAPI.recuperarSessaoSaidaAberta(motoboyId);
    sessaoServidor.carregando = false;
    if (res?.status === 0) {
      if (fluxo) {
        sessaoServidor.erro = "Sem conexão para recuperar a leitura em aberto.";
        pintarSessaoAberta();
      }
      return false;
    }
    if (!res?.ok) {
      if (fluxo) {
        sessaoServidor.erro = res?.error || "Não foi possível recuperar a leitura em aberto.";
        pintarSessaoAberta();
      }
      return false;
    }
    aplicarTotaisDiaMotoboy(res.data || {});
    updateSummary();
    if (!res.data?.fluxo_confirmacao_ativo || !res.data?.sessao_id || res.data?.sessao_status !== "ABERTA") {
      limparSessaoServidor();
      return false;
    }
    aplicarSessaoServidor(res.data);
    return true;
  }

  async function finalizarLeituraDaSessao() {
    if (finalizandoLeitura) return;
    const motoboyId = motoboyIdAtual();
    if (!motoboyId) {
      showMsgIcon("alerta", "Selecione o motoboy para finalizar a leitura.");
      return;
    }
    finalizandoLeitura = true;
    const btn = $("btnFinalizarLeitura");
    if (btn) btn.disabled = true;
    try {
      await recuperarSessaoAbertaDoServidor();
      if (!sessaoServidor.id) {
        showMsgIcon("alerta", "Não há leitura em aberto no servidor para finalizar.");
        return;
      }
      const res = await window.TrackAPI.confirmarLeituraSessao({
        motoboy_id: motoboyId,
        data_ref: dataOperacionalLocal(),
        sessao_id: sessaoServidor.id,
        versao: sessaoServidor.versao
      });
      if (res?.status === 409 && res.code === "SESSAO_VERSAO_CONFLITO") {
        await recuperarSessaoAbertaDoServidor();
        showMsgIcon("alerta", "A leitura mudou. Atualizamos a sessão. Tente finalizar de novo.");
        return;
      }
      if (!res?.ok) {
        showMsgIcon("erro", res?.error || "Não foi possível finalizar a leitura.");
        return;
      }
      limparSessaoServidor();
      showMsgIcon("info", "Leitura finalizada. Os pacotes aguardam a confirmação do motoboy.");
    } finally {
      finalizandoLeitura = false;
      if (btn) btn.disabled = false;
      pintarSessaoAberta();
    }
  }

  function podeLancarAvulso() {
    const u = window.__USER__ || {};
    const role = Number(u.role);
    if ([0, 1, 2, 3].includes(role)) return true;
    if (role === 4) {
      return u.pode_criar_avulso_saida !== undefined
        ? u.pode_criar_avulso_saida !== false
        : u.pode_lancar_avulso !== false;
    }
    return false;
  }

  function syncAvulsoUiButtons() {
    const exige = ownerExigeSelecaoAvulso();
    const podeLancar = podeLancarAvulso();
    if (btnSelecionarAvulso) {
      btnSelecionarAvulso.classList.remove("d-none");
    }
    if (btnLancarAvulso) {
      btnLancarAvulso.classList.toggle("d-none", !podeLancar);
      if (exige) {
        btnLancarAvulso.innerHTML = '<i class="ri-error-warning-line"></i> Cadastrar avulso não registrado';
        btnLancarAvulso.classList.remove("btn-outline-primary");
        btnLancarAvulso.classList.add("btn-outline-secondary");
        btnLancarAvulso.title = "Fora do fluxo normal — exige motivo";
      } else {
        btnLancarAvulso.innerHTML = '<i class="ri-add-circle-line"></i> Lançar Avulso';
        btnLancarAvulso.classList.add("btn-outline-primary");
        btnLancarAvulso.classList.remove("btn-outline-secondary");
        btnLancarAvulso.title = "";
      }
    }
  }
  syncAvulsoUiButtons();

  function normalizeNomeKey(nome){
    return String(nome || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  // ---------- resumo dos últimos registros ----------
// Elementos para mostrar o total de registros por serviço (Shopee, Mercado Livre, Avulso) e o total geral.
const sumShopeeEl   = document.getElementById('ult-sum-shopee');
const sumMercadoEl  = document.getElementById('ult-sum-ml');
const sumAvulsoEl   = document.getElementById('ult-sum-avulso');
const sumTotalEl    = document.getElementById('ult-sum-total');

let modoMonitor = false;
try {
  if (localStorage.getItem("leiturasModoMonitor") === "1") modoMonitor = true;
} catch (_) {}

function contarTotaisSessaoAtual() {
  let shopee = 0, mercado = 0, avulso = 0, total = 0;
  for (const tr of rowsByKey.values()) {
    const srvCell = tr.querySelector('.srv');
    const statusCell = tr.querySelector('.st');
    const servico = (srvCell?.textContent || '').trim().toLowerCase();
    const status  = (statusCell?.textContent || '').trim().toLowerCase();
    if (!servico || status === 'duplicado') continue;
    total++;
    if (servico === 'shopee') shopee++;
    else if (servico === 'mercado livre' || servico === 'mercado_livre' || servico === 'mercadolivre') mercado++;
    else if (servico === 'avulso') avulso++;
  }
  return { shopee, mercado, avulso, total };
}

function updateSummary() {
  if (!sumShopeeEl || !sumMercadoEl || !sumAvulsoEl || !sumTotalEl) return;

  let shopee = 0, mercado = 0, avulso = 0, total = 0;
  if (totaisDiaMotoboy.carregado) {
    shopee = Number(totaisDiaMotoboy.shopee) || 0;
    mercado = Number(totaisDiaMotoboy.ml) || 0;
    avulso = Number(totaisDiaMotoboy.avulso) || 0;
    total = Number(totaisDiaMotoboy.total) || 0;
  } else {
    const sessao = contarTotaisSessaoAtual();
    shopee = sessao.shopee;
    mercado = sessao.mercado;
    avulso = sessao.avulso;
    total = sessao.total;
  }

  sumShopeeEl.textContent  = shopee;
  sumMercadoEl.textContent = mercado;
  sumAvulsoEl.textContent  = avulso;
  sumTotalEl.textContent   = total;
  atualizarVistaMonitorLeituras();
}

function atualizarVistaMonitorLeituras() {
  const sessao = contarTotaisSessaoAtual();
  const shopee = totaisDiaMotoboy.carregado ? (Number(totaisDiaMotoboy.shopee) || 0) : sessao.shopee;
  const mercado = totaisDiaMotoboy.carregado ? (Number(totaisDiaMotoboy.ml) || 0) : sessao.mercado;
  const avulso = totaisDiaMotoboy.carregado ? (Number(totaisDiaMotoboy.avulso) || 0) : sessao.avulso;
  const total = totaisDiaMotoboy.carregado ? (Number(totaisDiaMotoboy.total) || 0) : sessao.total;
  const el = (id) => document.getElementById(id);
  if (el("monitor-total")) el("monitor-total").textContent = total;
  if (el("monitor-shopee")) el("monitor-shopee").textContent = shopee;
  if (el("monitor-ml")) el("monitor-ml").textContent = mercado;
  if (el("monitor-avulso")) el("monitor-avulso").textContent = avulso;
  if (el("monitor-sessao-total")) {
    el("monitor-sessao-total").textContent = `Nesta leitura: ${sessao.total}`;
  }
  const destMonitor = destinoAtual();
  const entNome = destMonitor.nome || "";
  if (el("monitor-entregador")) el("monitor-entregador").textContent = entNome || "—";
  const firstRow = tbLast?.children[0];
  const wrap = el("monitor-ultima-wrapper");
  if (wrap) {
    if (firstRow) {
      const codCell = firstRow.querySelector('.cod');
      const stCell = firstRow.querySelector('.st');
      const cod = codCell?.textContent?.trim() || "—";
      const statusTexto = stCell?.textContent?.trim() || "—";
      if (el("monitor-ultima-codigo")) el("monitor-ultima-codigo").textContent = cod;
      const statusEl = el("monitor-ultima-servico");
      if (statusEl) {
        statusEl.textContent = statusTexto;
        const s = (statusTexto || "").toLowerCase();
        statusEl.className = "badge " + (s === "enviado" || s === "saiu" || s === "entregue" ? "bg-success" : s === "duplicado" ? "bg-warning text-dark" : s.includes("erro") ? "bg-danger" : s === "processando" || s === "enviando" ? "bg-info text-dark" : "bg-secondary");
      }
    } else {
      if (el("monitor-ultima-codigo")) el("monitor-ultima-codigo").textContent = "—";
      if (el("monitor-ultima-servico")) { el("monitor-ultima-servico").textContent = "—"; el("monitor-ultima-servico").className = "badge bg-secondary"; }
    }
  }
}

function alternarModoLeituras() {
  modoMonitor = !modoMonitor;
  try { localStorage.setItem("leiturasModoMonitor", modoMonitor ? "1" : "0"); } catch (_) {}
  const padrao = document.getElementById("modo-padrao");
  const monitor = document.getElementById("modo-monitor");
  const btn = document.getElementById("btnModoMonitor");
  const btnText = document.getElementById("btnModoMonitorText");
  if (padrao) padrao.classList.toggle("d-none", modoMonitor);
  if (monitor) monitor.classList.toggle("d-none", !modoMonitor);
  if (btn) {
    btn.classList.toggle("btn-outline-primary", !modoMonitor);
    btn.classList.toggle("btn-primary", modoMonitor);
    btn.title = modoMonitor ? "Voltar para tela padrão (ideal para mobile/câmera)" : "Alternar para tela com contadores em destaque (ideal para scanner no PC)";
  }
  if (btnText) btnText.textContent = modoMonitor ? "Modo Padrão" : "Modo Monitor";
  const icon = btn?.querySelector("i");
  if (icon) icon.className = modoMonitor ? "ri-smartphone-line me-1" : "ri-tv-line me-1";
  atualizarVistaMonitorLeituras();
  if (modoMonitor && inpCod) inpCod.focus();
}

  // ---------- mapa de linhas visíveis (evitar duplicar visualmente) ----------
  const rowsByKey = new Map(); // key(ent,cod) -> <tr>
  const keyFor = (entregador, codigo) =>
    `${String(entregador || "").toUpperCase()}||${String(codigo || "").toUpperCase()}`;

  // ---------- fila local de pendentes (mantém "Enviando…" até resposta) ----------
  const PENDING_KEY = "track:leituras:pending";
  const rowsById = new Map();  // id pendente -> <tr>
  const inflight = new Set();  // ids em envio

  // Lock temporário por código (anti-rajada câmera/teclado). TTL 2–3s evita rajadas sem bloquear leituras legítimas.
  const CODE_LOCK_TTL_MS = 3000; // 3 segundos
  const codeLocks = new Map(); // codigo -> timestamp

// Set de códigos já lidos na sessão — bloqueia duplicidade antes de qualquer request.
// Performance: evita round-trip de rede quando o mesmo código é lido de novo (como COLETAS na coleta).
const codigosLidosSessao = new Set();
const qrUpgradeEnviado = new Set();

// cache simples por sessão (usado em outras telas; leitura rápida agora usa POST /saidas/ler)
const codigoCache = new Map(); 
// codigo -> { ts, registros }
const CODIGO_CACHE_TTL = 5 * 60 * 1000; // 5 min


function getCodigoCache(codigo) {
  const v = codigoCache.get(codigo);
  if (!v) return null;
  if (Date.now() - v.ts > CODIGO_CACHE_TTL) {
    codigoCache.delete(codigo);
    return null;
  }
  return v.registros;
}

function setCodigoCache(codigo, registros) {
  codigoCache.set(codigo, {
    ts: Date.now(),
    registros
  });
}


// =====================================================
// NORMALIZAÇÃO DE RESPOSTA DA API / CACHE
// =====================================================
function normalizarRegistros(dados) {
  if (Array.isArray(dados)) return dados;
  if (Array.isArray(dados?.items)) return dados.items;
  if (Array.isArray(dados?.rows)) return dados.rows;
  if (Array.isArray(dados?.data)) return dados.data;
  return [];
}


function isCodeLocked(codigo) {
  const ts = codeLocks.get(codigo);
  if (!ts) return false;
  if (Date.now() - ts > CODE_LOCK_TTL_MS) {
    codeLocks.delete(codigo);
    return false;
  }
  return true;
}

function lockCode(codigo) {
  codeLocks.set(codigo, Date.now());
}


  function loadPending(){ try { return JSON.parse(localStorage.getItem(PENDING_KEY)||"[]"); } catch{ return []; } }
  function savePending(list){ localStorage.setItem(PENDING_KEY, JSON.stringify(list||[])); }
  function addPending(p){ const list = loadPending(); list.push(p); savePending(list); }
  function removePending(id){ const list = loadPending().filter(x => x.id !== id); savePending(list); rowsById.delete(id); inflight.delete(id); }
  function genId(){ return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2,8); }

  // ---------- sons ----------
  const Sound = (() => {
    let ctx;
    function ensure(){ if (!ctx) ctx = new (window.AudioContext||window.webkitAudioContext)(); if (ctx.state==='suspended') ctx.resume(); return ctx; }
    function beep({ freq=880, dur=120, type="sine", vol=1.2, when=0 }){
      const c=ensure(), t0=c.currentTime+when/1000, o=c.createOscillator(), g=c.createGain();
      o.type=type; o.frequency.value=freq; g.gain.setValueAtTime(vol,t0); g.gain.linearRampToValueAtTime(0.0001,t0+dur/1000);
      o.connect(g).connect(c.destination); o.start(t0); o.stop(t0+dur/1000+0.02); return dur;
    }
    function play(kind){
      if (kind==="ok"){ let d=0; d+=beep({freq:1046,dur:90, type:"sine",vol:1.2,when:d}); beep({freq:1318,dur:140,type:"sine",vol:1.2,when:d+60}); }
      else if (kind==="warn"){ let d=0; d+=beep({freq:660,dur:120,type:"triangle",vol:1.2,when:d}); beep({freq:660,dur:120,type:"triangle",vol:1.2,when:d+160}); }
      else { beep({freq:220,dur:240,type:"square",vol:1.2,when:0}); beep({freq:180,dur:220,type:"square",vol:1.2,when:260}); }
    }
    return { play };
  })();

// =====================================================
// MÉTRICAS DE LEITURA (FRONT)
// =====================================================
window.LeituraMetrics = {
  seq: 0,
  lastReadTs: null
};

function startLeituraMetric({ origem, raw }) {
  const now = performance.now();
  const delta = window.LeituraMetrics.lastReadTs
    ? now - window.LeituraMetrics.lastReadTs
    : null;

  window.LeituraMetrics.seq++;
  window.LeituraMetrics.lastReadTs = now;

  return {
    seq: window.LeituraMetrics.seq,
    origem,
    raw,
    ts_read: now,
    delta_from_last_read_ms: delta
  };
}

function markEnvioMetric(m) {
  m.ts_send = performance.now();
  m.delta_read_to_send_ms = m.ts_send - m.ts_read;
}

function markRespostaMetric(m, ok, tipo) {
  m.ts_response = performance.now();
  m.delta_send_to_response_ms = m.ts_response - m.ts_send;
  m.ok = ok;
  m.resultado = tipo;
}

// =====================================================
// ENVIO DE LOG (FIRE-AND-FORGET)
// =====================================================
function enviarLogLeitura(payload) {
  try {  
    fetch(`${window.TRACK_API_URL}/logs/leituras`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },     
      credentials: "include",
      body: JSON.stringify(payload)
    }).catch(() => {});
  } catch (_) {}
}


 // ---------- mensagens ----------
function showMsgIcon(tipo, texto) {
  const map = {
    erro:   { ico: "alert-octagon",  klass: "danger"  },
    alerta: { ico: "alert-triangle", klass: "warning" },
    info:   { ico: "alert-circle",   klass: "info"    }
  };
  const m = map[tipo] || map.info;

  // 1) Mensagem na área padrão da página (fora do overlay)
  if (msg) {
    msg.innerHTML = `
      <div class="d-flex align-items-center gap-2">
        <i data-feather="${m.ico}" class="icon-dual icon-dual-${m.klass}"></i>
        <span>${texto}</span>
      </div>`;
    window.feather && feather.replace();
  }

  // 2) Espelha a mensagem dentro do overlay da câmera, se estiver aberto
  const overlay = document.getElementById('scanFS');
  const hud = document.getElementById('scanFSMsg');
  if (overlay && hud && overlay.classList.contains('show')) {
    hud.textContent = String(texto || '');
    hud.classList.remove('info', 'warning', 'danger', 'show');
    hud.classList.add(m.klass || 'info', 'show');

    // auto-esconde após alguns segundos (renova o timer a cada msg)
    clearTimeout(hud._t);
    hud._t = setTimeout(() => {
      hud.classList.remove('show');
    }, tipo === 'erro' ? 3000 : 2000);
  }
}


  // ---------- normalização / classificação ----------
  function toAsciiDigits(s){
    if (!s) return "";
    const sup = {"⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9"};
    s = String(s).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, d => sup[d]);
    s = s.replace(/[０-９]/g, d => String.fromCharCode(d.charCodeAt(0) - 0xFF10 + 0x30));
    return s;
  }

  function isCodigoShopee(codigo) {
    if (!codigo || typeof codigo !== "string") return false;
    const c = String(codigo).toUpperCase().trim();
    return /^BR(\d{13}|\d{12}[A-Z])$/.test(c);
  }

  const DDD_VALIDOS = new Set([
    11, 12, 13, 14, 15, 16, 17, 18, 19,
    21, 22, 24, 27, 28,
    31, 32, 33, 34, 35, 37, 38,
    41, 42, 43, 44, 45, 46, 47, 48, 49,
    51, 53, 54, 55,
    61, 62, 63, 64, 65, 66, 67, 68, 69,
    71, 73, 74, 75, 77, 79,
    81, 82, 83, 84, 85, 86, 87, 88, 89,
    91, 92, 93, 94, 95, 96, 97, 98, 99,
  ]);

  function normalizeShopeeCodigo(raw, allDigits) {
    const text = toAsciiDigits(String(raw || "")).toUpperCase().trim();
    if (isCodigoShopee(text)) return text;
    const sh = text.match(/(BR(?:\d{13}|\d{12}[A-Z]))/i);
    if (sh) return sh[1].toUpperCase();
    // Só inventa BR quando o texto inteiro é numérico. Não raspar LM/LOG/Magalu.
    if (/^\d+$/.test(text) && (text.length === 12 || text.length === 13)) {
      const candidate = "BR" + text;
      if (isCodigoShopee(candidate)) return candidate;
    }
    if (/^\d{12}[A-Z]$/.test(text)) {
      const candidate = "BR" + text;
      if (isCodigoShopee(candidate)) return candidate;
    }
    return null;
  }

  function isAvulsoGerado(raw) {
    return /^AVULSO(-[A-Z0-9-]+)?$/i.test(toAsciiDigits(String(raw || "")).toUpperCase().trim());
  }

  function isCodigoRte(raw) {
    return /^RTE[0-9]{11,}$/i.test(toAsciiDigits(String(raw || "")).toUpperCase().trim());
  }

  function isTelefoneBrasil(raw, allDigits) {
    const text = toAsciiDigits(String(raw || "")).toUpperCase().trim();
    if (!text || /[A-Z]/.test(text)) return null;
    let digits = String(allDigits != null ? allDigits : text.replace(/\D+/g, ""));
    if (!digits) return null;
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) {
      digits = digits.slice(2);
    }
    if (digits.length !== 10 && digits.length !== 11) return null;
    const ddd = parseInt(digits.slice(0, 2), 10);
    if (!DDD_VALIDOS.has(ddd)) return null;
    if (digits.length === 11) {
      if (digits[2] !== "9") return null;
    } else if (digits[2] === "9") {
      return null;
    }
    return digits;
  }

  function extractMlCodigo(raw) {
    const text = toAsciiDigits(String(raw || "")).toUpperCase().trim();
    if (!text || /[A-Z]/.test(text)) return null;
    const digits = text.replace(/\D+/g, "");
    const mlRun = digits.match(/4[5-9]\d{9,}/);
    return mlRun ? mlRun[0].slice(0, 11) : null;
  }

  function classifyCodigoText(codigoRaw) {
    const raw = toAsciiDigits(String(codigoRaw || "")).toUpperCase().trim();
    const allDigits = raw.replace(/\D+/g, "");
    const shopee = normalizeShopeeCodigo(raw, allDigits);
    if (shopee) return { ok: true, servico: "Shopee", codigo: shopee };
    const ml = extractMlCodigo(raw);
    if (ml) return { ok: true, servico: "Mercado Livre", codigo: ml };
    if (isAvulsoGerado(raw)) return { ok: true, servico: "Avulso", codigo: raw.trim().toUpperCase() };
    if (isCodigoRte(raw)) return { ok: true, servico: "Avulso", codigo: raw.trim().toUpperCase() };
    const phone = isTelefoneBrasil(raw, allDigits);
    if (phone) return { ok: true, servico: "Avulso", codigo: phone };
    return { ok: false, motivo: "Padrão não configurado" };
  }

function classifyCodigo(rawInput){
  const rawInputStr = String(rawInput || "").trim();
  const raw = toAsciiDigits(rawInputStr).toUpperCase().trim();
  const allDigits = raw.replace(/\D+/g, "");

  // PRIORIDADE 0 — Mercado Livre JSON (id, sender_id, hash_code)
  try {
    if (rawInputStr.startsWith("{") && rawInputStr.trim().endsWith("}")) {
      const obj = JSON.parse(rawInputStr);
      if (typeof obj.id === "string" && (obj.sender_id != null || obj.hash_code != null)) {
        const codigo = String(obj.id).trim();
        return { ok:true, servico:"Mercado Livre", codigo, qr_payload_raw: rawInputStr };
      }
    }
  } catch(_) {}

  // PRIORIDADE 1 — QRCode JSON com external_order_id
  try {
    if (raw.startsWith("{") && raw.endsWith("}")) {
      const obj = JSON.parse(raw);
      if (typeof obj.external_order_id === "string") {
        return classifyCodigoText(obj.external_order_id);
      }
    }
  } catch(_) {}

  // PRIORIDADE 2 — external_order_id fora de JSON
  const extMatch = raw.match(/external_order_id["']?\s*[:=]\s*["']?([\w-]+)/i);
  if (extMatch) {
    return classifyCodigoText(extMatch[1]);
  }

  // NF-e (44 dígitos)
  if (/^\d{44}$/.test(allDigits)) {
    return { ok:false, motivo:"NF-e (44 dígitos)" };
  }

  const shopee = normalizeShopeeCodigo(raw, allDigits);
  if (shopee) {
    return { ok:true, servico:"Shopee", codigo: shopee };
  }

  const grouper = raw.match(/EXTERNAL_GROUPER_CODE\^Ç\^(\d+)\^/);
  if (grouper) {
    const mlGrouper = extractMlCodigo(grouper[1]);
    if (mlGrouper) {
      return { ok:true, servico:"Mercado Livre", codigo: mlGrouper, qr_payload_raw: rawInputStr };
    }
    return { ok:false, motivo:"Padrão não configurado" };
  }

  const ml = extractMlCodigo(raw);
  if (ml) {
    return { ok:true, servico:"Mercado Livre", codigo: ml, qr_payload_raw: rawInputStr };
  }

  if (isAvulsoGerado(raw)) {
    return { ok:true, servico:"Avulso", codigo: raw.trim().toUpperCase() };
  }

  if (isCodigoRte(raw)) {
    return { ok:true, servico:"Avulso", codigo: raw.trim().toUpperCase() };
  }

  const phone = isTelefoneBrasil(raw, allDigits);
  if (phone) {
    return { ok:true, servico:"Avulso", codigo: phone };
  }

  return { ok:false, motivo:"Padrão não configurado" };
}


  // ---------- últimos registros (DOM) ----------
  function clearUltimos(){
    if (tbLast) tbLast.innerHTML = "";
    rowsByKey.clear();
    codigosLidosSessao.clear(); // permite re-leitura ao trocar entregador
    // Após limpar as linhas, zera o resumo de contagens
    updateSummary();
  }




// ===== MODO REMOVER POR LEITURA (bip de bancada) =====
let modoRemoverLeitura = false;

function setModoRemoverLeitura(ativo) {
  modoRemoverLeitura = !!ativo;
  const btn = document.getElementById("btnRemoverPorLeitura");
  const banner = document.getElementById("banner-remover-leitura");
  if (btn) {
    btn.classList.toggle("btn-danger", modoRemoverLeitura);
    btn.classList.toggle("btn-outline-danger", !modoRemoverLeitura);
    btn.innerHTML = modoRemoverLeitura
      ? '<i class="ri-arrow-go-back-line me-1"></i>Voltar a registrar'
      : '<i class="ri-delete-bin-line me-1"></i>Remover por leitura';
  }
  if (banner) banner.classList.toggle("d-none", !modoRemoverLeitura);
}

async function removerLeituraPorCodigoWeb(codigo) {
  const dest = destinoAtual();
  const motoboyId = motoboyIdAtual();
  const destBase = dest.tipo === "base" && dest.id;
  if (!motoboyId && !destBase) {
    showMsgIcon("erro", "Selecione o motoboy ou a base que entrega.");
    Sound.play("err");
    return { ok: false, tipo: "sem_entregador" };
  }
  const resp = await TrackAPI.removerLeituraPorCodigo({
    codigo,
    fluxo: "saida",
    motoboy_id: destBase ? undefined : motoboyId,
    repasse_base_id: destBase ? dest.id : undefined,
  });
  if (!resp.ok) {
    const detail = resp.data?.detail;
    const msg =
      resp.error ||
      (typeof detail === "string" && detail) ||
      detail?.message ||
      "Este código não está na leitura.";
    showMsgIcon("erro", typeof msg === "string" ? msg : "Não foi possível remover.");
    Sound.play("err");
    return { ok: false, tipo: "remocao_bloqueada" };
  }
  const codigoRemovido = String(resp.data?.codigo || codigo).trim();
  if (codigoRemovido) {
    codigoCache.delete(codigoRemovido);
    codigosLidosSessao.delete(codigoRemovido);
    codigosLidosSessao.delete(codigoRemovido.toUpperCase());
  }
  const idRemovido = resp.data?.id_saida;
  let servicoRemovido = "";
  if (idRemovido && tbLast) {
    const tr = tbLast.querySelector(`tr[data-id-saida="${idRemovido}"]`);
    if (tr) {
      servicoRemovido = (tr.querySelector(".srv")?.textContent || "").trim();
      rowsByKey.delete(tr.dataset.key);
      tr.remove();
    }
  }
  if (!servicoRemovido && codigoRemovido && tbLast) {
    const trCod = Array.from(tbLast.querySelectorAll("tr")).find(
      (tr) => (tr.querySelector(".cod")?.textContent || "").trim() === codigoRemovido
    );
    if (trCod) {
      servicoRemovido = (trCod.querySelector(".srv")?.textContent || "").trim();
      rowsByKey.delete(trCod.dataset.key);
      trCod.remove();
    }
  }
  if (inpCod) { inpCod.value = ""; inpCod.focus(); }
  if (servicoRemovido) ajustarTotaisDiaMotoboy(servicoRemovido, -1);
  updateSummary();
  showMsgIcon("info", "Removido · " + codigoRemovido);
  Sound.play("ok");
  try { void recuperarSessaoAbertaDoServidor(); } catch (_) {}
  return { ok: true, tipo: "removido", codigo: codigoRemovido };
}

// ===== FUNÇÃO REMOVER SAÍDA =====
async function removerSaida(id, tr) {
  if (!id) {
    showMsgIcon("erro", "ID inválido para remoção.");
    return;
  }

  const codigoLinha = (tr?.querySelector(".cod")?.textContent || "").trim();

  try {
    const avaliacao = await TrackAPI.avaliarRemocaoLeitura(id);
    if (!avaliacao.ok || !avaliacao.data?.pode_remover) {
      const motivo =
        avaliacao.data?.motivo_bloqueio ||
        avaliacao.error ||
        "Esta leitura não pode ser removida.";
      if (tr) {
        const st = tr.querySelector(".st");
        if (st) st.textContent = motivo;
        const btn = tr.querySelector(".btn-remove");
        if (btn) btn.disabled = true;
      }
      showMsgIcon("alerta", motivo);
      Sound.play("warn");
      return;
    }

    const confirm = await Swal.fire({
      icon: "warning",
      title: "Remover leitura?",
      text: codigoLinha ? `Remover o código ${codigoLinha}?` : "Deseja remover este registro de saída?",
      showCancelButton: true,
      confirmButtonText: "Remover",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc3545",
    });

    if (!confirm.isConfirmed) return;

    const resp = await TrackAPI.removerLeitura(id);
    if (!resp.ok) {
      throw new Error(resp.error || resp.data?.detail?.message || "Falha ao remover");
    }

    const servicoLinha = (tr?.querySelector(".srv")?.textContent || "").trim();
    tr.remove();
    rowsByKey.delete(tr.dataset.key);

    if (codigoLinha) {
      codigoCache.delete(codigoLinha);
      codigosLidosSessao.delete(codigoLinha);
    }

    if (servicoLinha) ajustarTotaisDiaMotoboy(servicoLinha, -1);
    updateSummary();
    showMsgIcon("info", "Leitura removida.");
    Sound.play("ok");
    try { void recuperarSessaoAbertaDoServidor(); } catch (_) {}
  } catch (e) {
    console.error(e);
    showMsgIcon("erro", e?.message || "Erro ao remover leitura.");
    Sound.play("err");
  }
}

function canEditG() {
  return window.__USER__ && [0, 1, 2].includes(Number(window.__USER__.role));
}

function buildGCell(row) {
  const isGrande = !!row.is_grande;
  const idSaida = row.id_saida;
  if (!idSaida) return '<td class="g-cell text-center">—</td>';
  if (canEditG())
    return '<td class="g-cell text-center"><button type="button" class="btn btn-sm ' + (isGrande ? "btn-warning" : "btn-outline-secondary") + '" data-toggle-g="' + idSaida + '" data-g="' + (isGrande ? "1" : "0") + '" title="' + (isGrande ? "Pacote G — clique para desmarcar" : "Marcar como G (Grande)") + '">' + (isGrande ? "<strong>G</strong>" : "—") + "</button></td>";
  return '<td class="g-cell text-center">' + (isGrande ? '<span class="badge bg-warning text-dark">G</span>' : "—") + "</td>";
}

function createRow(row){
    const tr = document.createElement("tr");
    tr.dataset.key = keyFor(row.entregador, row.codigo);
    if (row.id_saida) tr.dataset.idSaida = String(row.id_saida);
    if (row.is_grande) tr.classList.add("registro-g-grande");
    tr.innerHTML = `
      <td class="ts">${row.tsFmt || new Date().toLocaleString("pt-BR")}</td>
      <td class="ent">${row.entregador || ""}</td>
      <td class="cod">${row.codigo || ""}</td>
      <td class="srv">${row.servico || ""}</td>
      <td class="st">${row.status || "Processando..."}</td>
      ${buildGCell(row)}
      <td class="remove text-center">
  <button class="btn btn-sm btn-outline-danger btn-remove" data-id="${row.id_saida || ""}">
    <i class="ri-delete-bin-line"></i>
  </button>
</td>`;
    tbLast.prepend(tr);
    rowsByKey.set(tr.dataset.key, tr);
    // Adiciona listener ao botão de remover
    tr.querySelector(".btn-remove")?.addEventListener("click", (ev) => {
  ev.preventDefault();
  removerSaida(ev.currentTarget.dataset.id, tr);
});

    return tr;
  }

 function appendOrUpdateRow(row){
  const k = keyFor(row.entregador, row.codigo);
  const ex = rowsByKey.get(k);

  // ======== ATUALIZAR LINHA EXISTENTE ========
  if (ex) {
    ex.querySelector(".srv").textContent = row.servico || ex.querySelector(".srv").textContent;
    ex.querySelector(".st").textContent  = row.status  || ex.querySelector(".st").textContent;
    if (row.id_saida != null) {
      const btn = ex.querySelector(".btn-remove");
      if (btn) btn.dataset.id = String(row.id_saida);
      ex.dataset.idSaida = String(row.id_saida);
    }
    if (row.is_grande !== undefined) {
      const gCell = ex.querySelector(".g-cell");
      if (gCell) gCell.outerHTML = buildGCell(row);
      ex.classList.toggle("registro-g-grande", !!row.is_grande);
    }
    updateSummary();
    return ex;
  }

  // ======== CRIAR NOVA LINHA ========
  const newRow = createRow(row);

  // Ativar botão REMOVER para a nova linha
  newRow.querySelector(".btn-remove")?.addEventListener("click", (ev) => {
    ev.preventDefault();
    removerSaida(ev.currentTarget.dataset.id, newRow);
  });

  // Atualiza resumo
  updateSummary();
  return newRow;
}

  // Toggle G (pacote grande) — delegação no tbody
  tbLast?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-toggle-g]");
    if (!btn || !canEditG()) return;
    const idSaida = btn.getAttribute("data-toggle-g");
    const current = btn.getAttribute("data-g") === "1";
    btn.disabled = true;
    try {
      const res = window.TrackAPI?.updateSaida
        ? await window.TrackAPI.updateSaida(idSaida, { is_grande: !current })
        : { ok: false };
      if (res && res.ok) {
        const tr = btn.closest("tr");
        if (tr) {
          const gCell = tr.querySelector(".g-cell");
          if (gCell) gCell.outerHTML = buildGCell({ id_saida: parseInt(idSaida, 10), is_grande: !current });
          tr.classList.toggle("registro-g-grande", !current);
        }
      } else {
        showMsgIcon("erro", "Erro ao atualizar G.");
      }
    } catch (err) {
      showMsgIcon("erro", "Erro ao atualizar G.");
    } finally {
      btn.disabled = false;
    }
  });

  // ---------- API helpers ----------
  function apiGetEntregadores(){
    return window.TrackAPI?.getEntregadores
      ? TrackAPI.getEntregadores()
      : Promise.reject(new Error("TrackAPI.getEntregadores não disponível"));
  }
  function apiGetMotoboys(){
    return window.TrackAPI?.getMotoboys
      ? TrackAPI.getMotoboys()
      : Promise.reject(new Error("TrackAPI.getMotoboys não disponível"));
  }
  // Leitura otimizada de saída: usa POST /saidas/ler (1 SELECT + INSERT/UPDATE no backend).
  function apiLerSaida({ entregador_id, entregador, motoboy_id, repasse_base_id, codigo, servico, registrar_nao_coletado, qr_payload_raw, id_vinculo_sub_base }){
    return window.TrackAPI?.lerSaida
      ? TrackAPI.lerSaida({ entregador_id, entregador, motoboy_id, repasse_base_id, codigo, servico, registrar_nao_coletado, qr_payload_raw, id_vinculo_sub_base })
      : Promise.reject(new Error("TrackAPI.lerSaida não disponível"));
  }

  async function carregarVinculosSubBase() {
    const bloco = $("blocoVinculoSubBase");
    if (!selVinculo || !bloco) return;
    try {
      const api = (typeof window.getTrackApiUrl === "function" ? window.getTrackApiUrl() : "").replace(/\/+$/, "");
      const res = await fetch(`${api}/hub/sub-base/vinculos`, { credentials: "include" });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.regra_ativa) {
        bloco.classList.add("d-none");
        return;
      }
      const ativos = (data.vinculos || []).filter((v) => v.status === "ativo");
      if (!ativos.length) {
        bloco.classList.add("d-none");
        return;
      }
      selVinculo.innerHTML = '<option value="">Motoboy</option>' +
        ativos.map((v) => `<option value="${v.id}">Sub-base: ${String(v.nome || "").replace(/</g, "")}</option>`).join("");
      bloco.classList.remove("d-none");
    } catch (_) {}
  }
  carregarVinculosSubBase();
  selVinculo?.addEventListener("change", () => {
    const motoboyOn = !vinculoSubBaseId();
    if (selEnt) selEnt.disabled = !motoboyOn;
  });
  function apiConfirmarNovaSaidaMesmoEntregador({ id_saida, motoboy_id, entregador_id, entregador, repasse_base_id, origem }){
    return window.TrackAPI?.confirmarNovaSaidaMesmoEntregador
      ? TrackAPI.confirmarNovaSaidaMesmoEntregador({ id_saida, motoboy_id, entregador_id, entregador, repasse_base_id, origem })
      : Promise.reject(new Error("TrackAPI.confirmarNovaSaidaMesmoEntregador não disponível"));
  }
  function apiRegistrarSaida({ entregador_id, entregador, codigo, servico }){
    return window.TrackAPI?.registerSaida
      ? TrackAPI.registerSaida({ entregador_id, entregador, codigo, servico })
      : Promise.reject(new Error("TrackAPI.registerSaida não disponível"));
  }
  function apiLancarAvulso({ motoboy_id, entregador, repasse_base_id, identificacao, quantidade, foto_object_key, photo_id, campos, motivo_excepcional }){
    return window.TrackAPI?.lancarAvulso
      ? TrackAPI.lancarAvulso({ motoboy_id, entregador, repasse_base_id, identificacao, quantidade, foto_object_key, photo_id, campos, motivo_excepcional })
      : Promise.reject(new Error("TrackAPI.lancarAvulso não disponível"));
  }
  function apiListAvulsosPendentes(opts){
    return window.TrackAPI?.listAvulsosPendentes
      ? TrackAPI.listAvulsosPendentes(opts)
      : Promise.reject(new Error("TrackAPI.listAvulsosPendentes não disponível"));
  }

  function getApiBaseUrl() {
    let base = (window.TRACK_API_URL || "").replace(/\/+$/, "");
    if (!base.endsWith("/api")) base += "/api";
    return base;
  }

  function newPhotoId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "web-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
  }

  async function uploadAvulsoPhoto(file) {
    const photoId = newPhotoId();
    const form = new FormData();
    form.append("file", file, (file && file.name) ? file.name : "avulso.jpg");
    form.append("photo_id", photoId);
    let res;
    try {
      res = await fetch(getApiBaseUrl() + "/upload/avulso-file", {
        method: "POST",
        credentials: "include",
        body: form,
      });
    } catch (netErr) {
      throw new Error("Não foi possível enviar a imagem. Verifique a conexão e tente novamente.");
    }
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      const detail = data && data.detail;
      const msg = (detail && typeof detail === "object" && detail.message)
        ? detail.message
        : (typeof detail === "string" ? detail : "Erro ao enviar a imagem.");
      throw new Error(msg);
    }
    const objectKey = data && (data.foto_object_key || data.object_key);
    if (!objectKey) {
      throw new Error("Upload concluído sem chave da imagem. Tente novamente.");
    }
    return { foto_object_key: objectKey, photo_id: (data && data.photo_id) || photoId };
  }

  function parseApiDetailError(res, fallback) {
    const data = res && typeof res === "object" ? (res.data || res) : null;
    const detail = (res && res.detail != null) ? res.detail : (data && data.detail);
    if (typeof detail === "string" && detail.trim()) return detail.trim();
    if (detail && typeof detail === "object" && typeof detail.message === "string" && detail.message.trim()) {
      return detail.message.trim();
    }
    if (typeof res?.error === "string" && res.error.trim()) return res.error.trim();
    if (res?.error && typeof res.error === "object") {
      const nested = res.error.detail ?? res.error.message;
      if (typeof nested === "string" && nested.trim()) return nested.trim();
      if (nested && typeof nested === "object" && typeof nested.message === "string") return nested.message;
    }
    return fallback || "Erro ao lançar avulso.";
  }

  // Detecta conflito de duplicidade (409) — sem retry automático.
  function isDupConflict(res) {
    const code = res?.code ?? res?.data?.code ?? res?.data?.detail?.code;
    return code === "DUPLICATE_SAIDA" || code === "TROCA_ENTREGADOR";
  }

  // ---------- envio (usa fila local) ----------
  async function attemptSend(p){
  // 🔒 não reenviar erro de negócio (NAO_COLETADO, ja_saiu, TROCA_ENTREGADOR)
  if (!p) return;
  if (p.noRetry === true) {
  removePending(p.id);
  return;
  }



  if (inflight.has(p.id)) return;
  inflight.add(p.id);

    const tr = rowsById.get(p.id);
    if (tr) tr.querySelector('.st').textContent = 'Enviando…';
    try {
      const res = await (window.TrackAPI?.registerSaida
        ? apiRegistrarSaida({
            entregador_id: p.entregador_id,
            entregador: p.entregador || entregadoresMap.get(String(p.entregador_id)),
            codigo: p.codigo,
            servico: p.servico
          })
        : Promise.reject({ error: "TrackAPI.registerSaida não disponível" }));
      // Se a resposta não for OK, lidar com conflitos e outros erros
      if (!res || !res.ok) {
        // Erros de negócio: sem retry (NAO_COLETADO, TROCA_ENTREGADOR, DUPLICATE_SAIDA)
        const resCode = res?.code ?? res?.data?.code ?? res?.data?.detail?.code;
        if (res && (res.status === 422 || res.status === 409) && ["NAO_COLETADO", "TROCA_ENTREGADOR", "DUPLICATE_SAIDA"].includes(resCode)) {
          p.noRetry = true;
        }
        // Conflito de duplicidade no backend
        if (res && res.status === 409 && isDupConflict(res)) {
          p.noRetry = true;
          removePending(p.id);
          if (tr) tr.remove();
          rowsById.delete(p.id);
          rowsByKey.delete(keyFor(p.entregador, p.codigo));
          updateSummary();
          showMsgIcon('alerta', `DUPLICADO • ${p.codigo}`);
          Sound.play('warn');
          return;
        }
        // Outros erros: remove a entrada e exibe mensagem
        removePending(p.id);
        if (tr) tr.remove();
        rowsById.delete(p.id);
        rowsByKey.delete(keyFor(p.entregador, p.codigo));
        updateSummary();
        let errMsg;
        if (res && typeof res.error === 'string') {
          errMsg = res.error;
        } else if (res && res.error && typeof res.error === 'object') {
          errMsg = res.error.error || res.error.detail || res.error.message || res.error.msg;
          if (!errMsg && res.error.text) errMsg = res.error.text;
          if (!errMsg) errMsg = JSON.stringify(res.error);
        }
        if (!errMsg) errMsg = 'Erro ao registrar';
        showMsgIcon('erro', errMsg);
        Sound.play('err');
        return;
      }
      // sucesso
      removePending(p.id);
      const apiRow = (res && typeof res === 'object' && typeof res.data === 'object') ? res.data : {};
      const novoServico = apiRow.servico ?? p.servico ?? '';
      const duplicado   = !!apiRow.duplicado;
      const novoStatus  = duplicado ? 'Duplicado' : rotuloSituacaoSaida(apiRow.situacao_label || apiRow.status || 'Saiu');
      if (duplicado) {
        // Se o backend sinalizar duplicado na resposta OK, não exibe a linha
        if (tr) tr.remove();
        rowsById.delete(p.id);
        rowsByKey.delete(keyFor(p.entregador, p.codigo));
        updateSummary();
        showMsgIcon('alerta', `DUPLICADO • ${p.codigo}`);
        Sound.play('warn');
      } else {
        // Caso de sucesso verdadeiro: atualiza e mantém a linha
        if (tr) {
          tr.querySelector('.srv').textContent = novoServico;
          tr.querySelector('.st').textContent  = novoStatus;
          updateSummary();
        }
        showMsgIcon('info', `Registrado: ${p.codigo}${novoServico ? ' • ' + novoServico : ''}`);
        Sound.play('ok');
      }
    } catch (e) {
      // Erro inesperado (promise rejected)
      removePending(p.id);
      if (tr) tr.remove();
      rowsById.delete(p.id);
      rowsByKey.delete(keyFor(p.entregador, p.codigo));
      updateSummary();
      let catchMsg;
      if (e && typeof e.error === 'string') {
        catchMsg = e.error;
      } else if (e && e.error && typeof e.error === 'object') {
        catchMsg = e.error.error || e.error.detail || e.error.message || e.error.msg;
        if (!catchMsg && e.error.text) catchMsg = e.error.text;
        if (!catchMsg) catchMsg = JSON.stringify(e.error);
      } else if (e && typeof e.message === 'string') {
        catchMsg = e.message;
      }
      if (!catchMsg) catchMsg = 'Erro ao registrar';
      showMsgIcon('erro', catchMsg);
      Sound.play('err');
    }
  }

  // ---------- carregar motoboys (users role=4) ----------
  // Cache id_motoboy -> nome para lookups; meta inclui avulso_exige_foto quando a API retornar.
  let entregadoresMap = new Map(); // id_motoboy -> nome (mantido para compat.)
  let motoboysMetaMap = new Map(); // id_motoboy -> { avulso_exige_foto }
  let basesEntregaMap = new Map();
  async function loadBasesQueEntregam() {
    basesEntregaMap = new Map();
    const modo = String(window.__USER__?.clientes_modo || window.CLIENTES_MODO || "").toLowerCase();
    if (modo && modo !== "ambos") return [];
    try {
      const api = (typeof window.getTrackApiUrl === "function" ? window.getTrackApiUrl() : "").replace(/\/+$/, "");
      const res = await fetch(`${api}/base-repasse/bases`, { credentials: "include" });
      if (!res.ok) return [];
      const raw = await res.json();
      const lista = Array.isArray(raw) ? raw : [];
      return lista.map((b) => {
        const id = b.id_base;
        const nome = String(b.base || `#${id}`).trim();
        basesEntregaMap.set(String(id), nome);
        return { id, nome };
      }).filter((b) => b.id != null);
    } catch (_) {
      return [];
    }
  }

  function loadMotoboys(){
    return Promise.all([apiGetMotoboys(), loadBasesQueEntregam()]).then(([res, bases]) => {
      const raw = Array.isArray(res) ? res : (res?.data ?? []);
      entregadoresMap = new Map();
      motoboysMetaMap = new Map();
      const opts = raw
        .filter(e => e && (e.id_motoboy != null || e.id != null))
        .map(e => {
          const id = e.id_motoboy ?? e.id;
          const nomeRaw = (e?.nome || e?.name || String(id)).trim() || String(id);
          const nome = (typeof window.formatPersonName === "function")
            ? window.formatPersonName(nomeRaw)
            : nomeRaw;
          entregadoresMap.set(String(id), nome);
          motoboysMetaMap.set(String(id), {
            avulso_exige_foto: !!e.avulso_exige_foto,
          });
          return { id, nome };
        })
        .sort((a, b) => (typeof window.comparePersonNames === "function"
          ? window.comparePersonNames(a.nome, b.nome)
          : a.nome.localeCompare(b.nome, "pt-BR")))
        .filter((item, idx, arr) => {
          const key = (typeof window.personNameKey === "function"
            ? window.personNameKey(item.nome)
            : normalizeNomeKey(item.nome));
          if (!key) return false;
          return arr.findIndex((it) => {
            const k = (typeof window.personNameKey === "function"
              ? window.personNameKey(it.nome)
              : normalizeNomeKey(it.nome));
            return k === key;
          }) === idx;
        });
      if (!selEnt) return;
      if (bases.length) {
        selEnt.innerHTML =
          '<option value="" selected disabled>Selecione o destino</option>' +
          '<optgroup label="Motoboys">' +
          opts.map(o => `<option value="m:${o.id}">${o.nome}</option>`).join("") +
          "</optgroup>" +
          '<optgroup label="Bases que entregam">' +
          bases.map((b) => `<option value="b:${b.id}">${b.nome}</option>`).join("") +
          "</optgroup>";
      } else {
        selEnt.innerHTML =
          '<option value="" selected disabled>Motoboy obrigatório</option>' +
          opts.map(o => `<option value="${o.id}">${o.nome}</option>`).join("");
      }
      selEnt.selectedIndex = 0; // não lembrar último
      onEntregadorChange();
    }).catch(() => { showMsgIcon("erro","Falha ao carregar motoboys."); Sound.play("err"); });
  }

  function onEntregadorChange(){
    clearUltimos();
    const dest = destinoAtual();
    const entNow = dest.tipo === "motoboy" ? String(dest.id || "") : "";
    atualizarHintRepasse();
    atualizarVistaMonitorLeituras(); // atualiza "Entregador selecionado" no Modo Monitor
    if (!entNow) return;
    // renderiza pendentes deste entregador (ficam como "Enviando…")
    const pend = loadPending().filter(p =>
      String(p.motoboy_id || p.entregador_id) === String(entNow) || (p.entregador_id == null && p.motoboy_id == null && p.entregador === entregadoresMap.get(entNow))
    );
    for (const p of pend) {
      const entNome = p.entregador || entregadoresMap.get(String(p.entregador_id)) || "";
      const tr = appendOrUpdateRow({
        tsFmt: new Date().toLocaleString("pt-BR"),
        entregador: entNome,
        codigo: p.codigo,
        servico: p.servico || "",
        status: "Enviando…",
        duplicado: false
      });
      rowsById.set(p.id, tr);
    }
  }

// =====================================================
// WRAPPER DE REGISTRO COM LOG
// =====================================================
async function registrarComLog(origem = "teclado") {
  const leituraMetric = startLeituraMetric({
    origem,
    raw: inpCod?.value || ""
  });

  let result;
  try {
    // ✅ marca o momento em que o envio começa
    markEnvioMetric(leituraMetric);

    // 🔒 fluxo original intacto
    result = await registrar();
    return result;

  } finally {
    // ✅ mede o tempo até a resposta
    markRespostaMetric(
      leituraMetric,
      !!result?.ok,
      result?.tipo
    );

    // 🔎 classifica o tipo de resultado (novo, sem quebrar nada)
    const resultadoTipo = result?.resultado || result?.tipo || "erro_desconhecido";
    const resultadoClasse = (
      resultadoTipo === "duplicado" ||
      resultadoTipo === "ja_saiu" ||
      resultadoTipo === "lock_temporario" ||
      resultadoTipo === "nao_coletado_cancelado"
    ) ? "negocio" : "tecnico";

    enviarLogLeitura({
      origem: leituraMetric.origem,
      tipo: "saida",
      codigo: result?.codigo || leituraMetric.raw,
      resultado: resultadoTipo,
      resultado_classe: resultadoClasse, // 🔹 campo extra (backend pode ignorar)
      delta_from_last_read_ms: leituraMetric.delta_from_last_read_ms,
      delta_read_to_send_ms: leituraMetric.delta_read_to_send_ms,
      delta_send_to_response_ms: leituraMetric.delta_send_to_response_ms,
      ts_read: leituraMetric.ts_read,
      backend_processing_ms: result?.backend_processing_ms ?? null,
      network_status: navigator.connection?.effectiveType ?? "unknown",
      device_type: /mobile/i.test(navigator.userAgent) ? "mobile" : "desktop",
      os: navigator.platform || "unknown"
    });
  }
}


// ---------- registrar ----------
async function registrar() {
  let codigoFinal;        // 🔹 necessário para o finally
  let lockAtivo = false;  // 🔹 garante liberação correta do lock
  let k;                  // 🔹 necessário para revert no catch
  let trOtimista;         // 🔹 necessário para revert no catch
  let timeoutProcessando = null; // 🔹 limpa ao receber resposta; usado para botão "Tentar novamente"
  let soUpgradeQr = false; // upgrade QR não apaga linha no catch

  try {
    const vinculoId = vinculoSubBaseId();
    const dest = destinoAtual();
    if (!vinculoId && !dest.id) {
      showMsgIcon("erro", "Selecione o motoboy, a base que entrega ou a sub-base.");
      Sound.play("err");
      return { ok:false, tipo:"sem_entregador" };
    }
    const motoboyId = (vinculoId || dest.tipo === "base") ? null : dest.id;
    const repasseBaseId = !vinculoId && dest.tipo === "base" ? dest.id : null;
    const entregador = vinculoId
      ? (selVinculo?.options[selVinculo.selectedIndex]?.text?.trim() || "Sub-base")
      : (dest.nome || "");

    const rawInput = inpCod?.value || "";
    if (!rawInput.trim()) {
      showMsgIcon("erro", "Informe o código.");
      Sound.play("err");
      return { ok:false, tipo:"codigo_vazio" };
    }

    const cls = classifyCodigo(rawInput);
    if (!cls.ok) {
      showMsgIcon("erro", `Código inválido: ${cls.motivo}.`);
      Sound.play("err");
      inpCod && inpCod.select();
      return { ok:false, tipo:"codigo_invalido", detalhe:cls.motivo };
    }

    codigoFinal = cls.codigo;
    const qrCompletoMl = !!(cls.qr_payload_raw && String(cls.qr_payload_raw).trim().startsWith("{") &&
      (/sender_id/i.test(cls.qr_payload_raw) || /hash_code/i.test(cls.qr_payload_raw)));

    if (modoRemoverLeitura) {
      return await removerLeituraPorCodigoWeb(codigoFinal);
    }

    const servico = cls.servico;
    k = keyFor(entregador, codigoFinal);

    // Bloqueio por Set de sessão (evita request quando código já foi lido — performance).
    // QR completo do ML ainda segue uma vez: grava etiqueta sem somar de novo.
    if (qrCompletoMl && qrUpgradeEnviado.has(codigoFinal)) {
      return { ok:false, tipo:"debounce" };
    }
    if (!qrCompletoMl && codigosLidosSessao.has(codigoFinal)) {
      Sound.play("warn");
      showMsgIcon("alerta", `Já registrado • ${codigoFinal}`);
      if (inpCod) { inpCod.value = ""; inpCod.focus(); }
      return { ok:false, tipo:"duplicado" };
    }

    // DUPLICADO LOCAL (ent,cod) — redundância com rowsByKey. Se a linha ainda está "Processando…", permite retry (remove e reenvia).
    if (!qrCompletoMl && rowsByKey.has(k)) {
      const trExistente = rowsByKey.get(k);
      const statusCell = trExistente?.querySelector(".st");
      const statusTexto = (statusCell?.textContent || "").trim();
      if (statusTexto === "Processando…") {
        trExistente?.remove();
        rowsByKey.delete(k);
        updateSummary();
        // segue para criar linha otimista e enviar request (backend idempotente)
      } else {
        Sound.play("warn");
        showMsgIcon("alerta", `Já registrado • ${codigoFinal}`);
        if (inpCod) { inpCod.value = ""; inpCod.focus(); }
        return { ok:false, tipo:"duplicado" };
      }
    }

    // Lock anti-rajada (câmera/teclado)
    if (isCodeLocked(codigoFinal)) {
      Sound.play("warn");
      showMsgIcon("info", `Processando ${codigoFinal}…`);
      return { ok:false, tipo:"lock_temporario" };
    }
    lockCode(codigoFinal);
    lockAtivo = true;

    soUpgradeQr = qrCompletoMl && (codigosLidosSessao.has(codigoFinal) || rowsByKey.has(k));

    // UX otimista: mostra linha antes da resposta (como na coleta) — feedback imediato, reverte em erro
    trOtimista = soUpgradeQr
      ? rowsByKey.get(k) || null
      : appendOrUpdateRow({
          tsFmt: new Date().toLocaleString("pt-BR"),
          entregador,
          codigo: codigoFinal,
          servico,
          status: "Processando…",
          duplicado: false
        });

    const revertOtimista = () => {
      if (timeoutProcessando) { clearTimeout(timeoutProcessando); timeoutProcessando = null; }
      if (soUpgradeQr) return;
      trOtimista?.remove();
      rowsByKey.delete(k);
      updateSummary();
    };

    // Após 10s, se a linha ainda estiver "Processando…", mostra "Tentar novamente" para liberar rebipagem.
    const PROCESSANDO_RETRY_MS = 10000;
    timeoutProcessando = setTimeout(() => {
      if (!trOtimista?.isConnected) return;
      const stCell = trOtimista.querySelector(".st");
      if ((stCell?.textContent?.trim() || "") !== "Processando…") return;
      if (stCell.querySelector(".btn-retry-processando")) return;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-sm btn-outline-secondary ms-1 btn-retry-processando";
      btn.textContent = "Tentar novamente";
      btn.addEventListener("click", () => {
        trOtimista.remove();
        rowsByKey.delete(trOtimista.dataset.key);
        updateSummary();
        showMsgIcon("info", "Pode bipar o código novamente.");
      });
      stCell.appendChild(btn);
    }, PROCESSANDO_RETRY_MS);

    // POST /saidas/ler — 1 request leve (sem GET listar). Backend: 1 SELECT + 1 INSERT/UPDATE.
    const res = await apiLerSaida({
      motoboy_id: motoboyId,
      entregador: repasseBaseId ? undefined : entregador,
      repasse_base_id: repasseBaseId || undefined,
      codigo: codigoFinal,
      servico,
      qr_payload_raw: cls.qr_payload_raw || undefined,
      id_vinculo_sub_base: vinculoSubBaseId() || undefined
    });
    const backend_processing_ms = res?.backend_processing_ms ?? null;

    if (res.status === 401) {
      revertOtimista();
      showMsgIcon("erro", "Sessão expirada. Faça login novamente.");
      Sound.play("err");
      return { ok:false, tipo:"nao_autorizado", backend_processing_ms };
    }

    if (res.ok) {
      if (timeoutProcessando) { clearTimeout(timeoutProcessando); timeoutProcessando = null; }
      // 200 ou 201 — sucesso ou idempotente [ja_saiu mesmo entregador]
      const apiRow = res.data || {};
      const novoServico = apiRow.servico ?? servico ?? "";
      const novoStatus = rotuloSituacaoSaida(apiRow.situacao_label || apiRow.status || "Saiu");
      if (qrCompletoMl) qrUpgradeEnviado.add(codigoFinal);
      if (!soUpgradeQr) {
        const totalSessaoAntes = Number(sessaoServidor.total) || 0;
        const tinhaSessaoSincronizada = Boolean(sessaoServidor.id);
        appendOrUpdateRow({
          tsFmt: new Date().toLocaleString("pt-BR"),
          entregador,
          codigo: codigoFinal,
          servico: novoServico,
          status: novoStatus,
          id_saida: apiRow.id_saida,
          is_grande: !!apiRow.is_grande,
          duplicado: false
        });
        codigosLidosSessao.add(codigoFinal);
        aplicarSessaoServidor(apiRow);
        const totalSessaoDepois = Number(apiRow.sessao_total ?? sessaoServidor.total) || 0;
        // Otimismo só com baseline do dia + sessão já conhecida (evita releitura/corrida com GET).
        const acrescentou =
          fluxoConfirmacaoSessoes()
            ? tinhaSessaoSincronizada && totalSessaoDepois > totalSessaoAntes
            : totaisDiaMotoboy.carregado;
        if (acrescentou && totaisDiaMotoboy.carregado) {
          ajustarTotaisDiaMotoboy(novoServico, 1);
        } else if (!totaisDiaMotoboy.carregado || (fluxoConfirmacaoSessoes() && !tinhaSessaoSincronizada)) {
          try { void recuperarSessaoAbertaDoServidor(); } catch (_) {}
        }
        updateSummary();
      }
      if (apiRow.qr_atualizado) {
        showMsgIcon("info", `QR da etiqueta salvo ✓ ${codigoFinal}`);
      } else if (apiRow.qr_alerta) {
        showMsgIcon("alerta", apiRow.qr_alerta_mensagem || "Bipe de novo o QR do Mercado Livre para a etiqueta");
      } else {
        showMsgIcon("info", `Registrado ✓ ${codigoFinal}${novoServico ? " • " + novoServico : ""}`);
      }
      Sound.play("ok");
      if (inpCod) { inpCod.value = ""; inpCod.focus(); }
      return { ok:true, tipo: apiRow.qr_atualizado ? "qr_atualizado" : "ok", codigo: codigoFinal, backend_processing_ms };
    }

    if (res.status === 409 && res.code === "TROCA_ENTREGADOR") {
      revertOtimista();
      const idSaida = res.data?.id_saida;
      const entregadorAtual = res.data?.entregador_atual || "Desconhecido";
      const usuarioRegistro = res.data?.username || "Desconhecido";
      const statusAtualRaw = String(res.data?.status_atual || "").toLowerCase();
      const pedidoEntregue = statusAtualRaw.indexOf("entregue") !== -1;
      const overlay = document.getElementById("scanFS");
      const wasActiveOverlay = overlay?.classList.contains("show");
      if (wasActiveOverlay) {
        try { window.leituraStopScanner?.(); } catch (_) { overlay.style.display = "none"; }
      }
      const confirm = await Swal.fire({
        icon: "warning",
        title: pedidoEntregue ? "Pedido já entregue" : "Código já saiu para entrega",
        html: pedidoEntregue
          ? `
          <p>O pacote <strong>${codigoFinal}</strong> já está <strong>Entregue</strong>.</p>
          <p>Entregador atual: <strong>${entregadorAtual}</strong></p>
          <hr>
          <p>Deseja reatribuir para <strong>${entregador}</strong> e colocar <strong>Em rota</strong>?</p>
        `
          : `
          <p>O pacote <strong>${codigoFinal}</strong> já foi registrado como <strong>${rotuloSituacaoSaida(res.data?.status_atual || "Saiu para entrega")}.</strong></p>
          <p>Registrado por: <strong>${usuarioRegistro}</strong></p>
          <p>Entregador atual: <strong>${entregadorAtual}</strong></p>
          <hr>
          <p>Deseja alterar para: <strong>${entregador}</strong>?</p>
        `,
        showCancelButton: true,
        confirmButtonText: pedidoEntregue ? "Sim, reatribuir" : "Sim, alterar entregador",
        cancelButtonText: "Não",
        allowOutsideClick: false,
        backdrop: true
      });
      if (!confirm.isConfirmed) {
        if (wasActiveOverlay) { try { window.leituraStartScanner?.(); } catch (_) { overlay.style.display = "block"; } }
        return { ok:false, tipo:"ja_saiu", backend_processing_ms };
      }
      const patchBody = repasseBaseId
        ? { repasse_base_id: repasseBaseId }
        : pedidoEntregue
        ? { motoboy_id: motoboyId, entregador }
        : { status: "Saiu para entrega", motoboy_id: motoboyId, entregador };
      const patchResp = window.TrackAPI?.updateSaida
        ? await TrackAPI.updateSaida(idSaida, patchBody)
        : { ok: false, error: "TrackAPI.updateSaida não disponível" };
      if (!patchResp.ok) {
        const patchCode = patchResp?.code || patchResp?.data?.code || patchResp?.data?.detail?.code;
        if (patchResp.status === 409 && patchCode === "TRANSFERENCIA_AGUARDANDO_ACEITE") {
          const tid = patchResp.transferencia_id || patchResp?.data?.detail?.transferencia_id;
          const msgAguardar =
            "Transferência entre motoboys: aguarda o aceite do entregador de origem. Operação (admin/root/operador) assume na hora, sem este passo.";
          const sw = await Swal.fire({
            icon: "info",
            title: "Aguardando aceite (motoboy)",
            text: msgAguardar,
            showCancelButton: !!tid,
            confirmButtonText: "Entendi",
            cancelButtonText: "Cancelar solicitação",
            allowOutsideClick: false
          });
          if (tid && sw.isDismissed && sw.dismiss === Swal.DismissReason.cancel) {
            const cr = await TrackAPI.cancelarTransferencia?.(tid);
            if (cr?.ok) showMsgIcon("info", "Solicitação de transferência cancelada.");
            else showMsgIcon("erro", cr?.error || "Não foi possível cancelar.");
          } else {
            showMsgIcon("info", msgAguardar);
          }
          Sound.play("warn");
          if (wasActiveOverlay) { try { window.leituraStartScanner?.(); } catch (_) { overlay.style.display = "block"; } }
          return { ok:false, tipo:"transferencia_aguardando_aceite", detalhe:msgAguardar, backend_processing_ms };
        }
        if (patchResp.status === 422 && patchCode === "STATUS_FINALIZADO") {
          const statusAtual = String(patchResp?.data?.status_atual || patchResp?.data?.detail?.status_atual || "FINALIZADO");
          showMsgIcon("alerta", `Pedido bloqueado: status ${statusAtual}.`);
          Sound.play("warn");
          if (wasActiveOverlay) { try { window.leituraStartScanner?.(); } catch (_) { overlay.style.display = "block"; } }
          return { ok:false, tipo:"status_finalizado_patch_troca", detalhe:statusAtual, backend_processing_ms };
        }
        const msg = patchResp.error || "";
        showMsgIcon("erro", msg || "Erro ao alterar entregador.");
        Sound.play("err");
        if (wasActiveOverlay) { try { window.leituraStartScanner?.(); } catch (_) { overlay.style.display = "block"; } }
        return { ok:false, tipo:"erro_patch_troca_entregador", detalhe:msg, backend_processing_ms };
      }
      const statusLinha = pedidoEntregue
        ? "Em rota"
        : rotuloSituacaoSaida((patchResp.data && (patchResp.data.situacao_label || patchResp.data.status)) || "Saiu para entrega");
      appendOrUpdateRow({
        tsFmt: new Date().toLocaleString("pt-BR"),
        entregador,
        codigo: codigoFinal,
        servico,
        status: statusLinha,
        id_saida: idSaida,
        duplicado: false
      });
      codigosLidosSessao.add(codigoFinal);
      if (totaisDiaMotoboy.carregado) {
        ajustarTotaisDiaMotoboy(servico, 1);
      }
      updateSummary();
      try { void recuperarSessaoAbertaDoServidor(); } catch (_) {}
      showMsgIcon("info", pedidoEntregue
        ? `Reatribuído — Em rota ✓ ${codigoFinal}`
        : `Entregador alterado ✓ ${codigoFinal}`);
      Sound.play("ok");
      if (inpCod) { inpCod.value = ""; inpCod.focus(); }
      if (wasActiveOverlay) { try { window.leituraStartScanner?.(); } catch (_) { overlay.style.display = "block"; } }
      return { ok:true, tipo:"troca_entregador", codigo: codigoFinal, backend_processing_ms };
    }

    if (res.status === 409 && res.code === "LEITURA_DIA_ANTERIOR") {
      revertOtimista();
      const idSaida = res.data?.id_saida;
      const destNome = res.data?.motoboy_nome || entregador || (repasseBaseId ? "a base" : "Motoboy");
      const destLabel = repasseBaseId ? "a base" : "o motoboy";
      const dataAnteriorIso = String(res.data?.data_operacional_anterior || "").trim();
      const dataAnteriorFmt = dataAnteriorIso
        ? (() => {
            var p = dataAnteriorIso.split("-");
            return p.length === 3 ? (p[2] + "/" + p[1] + "/" + p[0]) : dataAnteriorIso;
          })()
        : "data anterior";
      const hoje = new Date();
      const hojeFmt = String(hoje.getDate()).padStart(2, "0") + "/" + String(hoje.getMonth() + 1).padStart(2, "0") + "/" + hoje.getFullYear();
      const overlay = document.getElementById("scanFS");
      const wasActiveOverlay = overlay?.classList.contains("show");
      if (wasActiveOverlay) {
        try { window.leituraStopScanner?.(); } catch (_) { overlay.style.display = "none"; }
      }
      const confirm = await Swal.fire({
        icon: "warning",
        title: "Pedido já lido em data anterior",
        html: `
          <p>Este pedido já foi lido em <strong>${dataAnteriorFmt}</strong> para ${destLabel} <strong>${destNome}</strong>.</p>
          <p>Deseja confirmar que ele está saindo novamente para entrega hoje, <strong>${hojeFmt}</strong>?</p>
        `,
        showCancelButton: true,
        confirmButtonText: "Confirmar saída hoje",
        cancelButtonText: "Cancelar",
        allowOutsideClick: false,
        backdrop: true
      });
      if (!confirm.isConfirmed) {
        if (wasActiveOverlay) { try { window.leituraStartScanner?.(); } catch (_) { overlay.style.display = "block"; } }
        return { ok:false, tipo:"leitura_dia_anterior_cancelada", backend_processing_ms };
      }
      const confirmResp = await apiConfirmarNovaSaidaMesmoEntregador({
        id_saida: idSaida,
        motoboy_id: motoboyId,
        entregador: repasseBaseId ? undefined : entregador,
        repasse_base_id: repasseBaseId || undefined,
        origem: "web"
      });
      if (!confirmResp.ok) {
        const msg = confirmResp.error || "Erro ao confirmar nova saída.";
        showMsgIcon("erro", msg);
        Sound.play("err");
        if (wasActiveOverlay) { try { window.leituraStartScanner?.(); } catch (_) { overlay.style.display = "block"; } }
        return { ok:false, tipo:"erro_confirmar_nova_saida", detalhe:msg, backend_processing_ms };
      }
      const dataConf = confirmResp.data || {};
      appendOrUpdateRow({
        tsFmt: new Date().toLocaleString("pt-BR"),
        entregador,
        codigo: codigoFinal,
        servico: dataConf.servico ?? servico,
        status: rotuloSituacaoSaida(dataConf.situacao_label || dataConf.status || "Saiu para entrega"),
        id_saida: dataConf.id_saida ?? idSaida,
        is_grande: !!dataConf.is_grande,
        duplicado: false
      });
      codigosLidosSessao.add(codigoFinal);
      if (totaisDiaMotoboy.carregado) {
        ajustarTotaisDiaMotoboy(dataConf.servico ?? servico, 1);
      }
      updateSummary();
      try { void recuperarSessaoAbertaDoServidor(); } catch (_) {}
      showMsgIcon("info", `Nova saída confirmada ✓ ${codigoFinal}`);
      Sound.play("ok");
      if (inpCod) { inpCod.value = ""; inpCod.focus(); }
      if (wasActiveOverlay) { try { window.leituraStartScanner?.(); } catch (_) { overlay.style.display = "block"; } }
      return { ok:true, tipo:"nova_saida_mesmo_entregador", codigo: codigoFinal, backend_processing_ms };
    }

    if (res.status === 422 && res.code === "STATUS_FINALIZADO") {
      revertOtimista();
      const statusAtual = String(res.data?.status_atual || "FINALIZADO");
      showMsgIcon("alerta", `Pedido bloqueado: status ${statusAtual}.`);
      Sound.play("warn");
      return { ok:false, tipo:"status_finalizado", detalhe:statusAtual, backend_processing_ms };
    }

    if (res.status === 422 && res.code === "NAO_COLETADO") {
      revertOtimista();
      const bloquear =
        window.BLOQUEAR_SAIDA_SEM_COLETA === true ||
        localStorage.getItem("bloquear_saida_sem_coleta") === "1" ||
        window.__USER__?.bloquear_saida_sem_coleta === true;
      if (window.IGNORAR_COLETA === true || bloquear) {
        showMsgIcon("erro", res.error || "Código não coletado.");
        Sound.play("err");
        return { ok:false, tipo:"nao_coletado", backend_processing_ms };
      }
      const overlay = document.getElementById("scanFS");
      const wasActive = overlay?.classList.contains("show");
      if (wasActive) { try { window.leituraStopScanner?.(); } catch (_) { overlay.style.display = "none"; } }
      const confirm = await Swal.fire({
        icon: "warning",
        title: "Código não coletado",
        html: `<p>O código <strong>${codigoFinal}</strong> ainda não foi coletado.</p><p>Deseja registrar mesmo assim?</p>`,
        showCancelButton: true,
        confirmButtonText: "Sim, registrar",
        cancelButtonText: "Cancelar",
        allowOutsideClick: false,
        backdrop: true
      });
      if (!confirm.isConfirmed) {
        if (wasActive) { try { window.leituraStartScanner?.(); } catch (_) { overlay.style.display = "block"; } }
        return { ok:false, tipo:"nao_coletado_cancelado", backend_processing_ms };
      }
      const postResp = window.TrackAPI?.lerSaida
        ? await TrackAPI.lerSaida({
            codigo: codigoFinal,
            motoboy_id: motoboyId,
            entregador: repasseBaseId ? undefined : entregador,
            repasse_base_id: repasseBaseId || undefined,
            servico,
            registrar_nao_coletado: true,
            qr_payload_raw: cls.qr_payload_raw || undefined
          })
        : { ok: false, data: null, error: "TrackAPI.lerSaida não disponível" };
      if (!postResp.ok) {
        showMsgIcon("erro", postResp.error || "Erro ao registrar.");
        Sound.play("err");
        return { ok:false, tipo:"erro_registrar_nao_coletado", detalhe:postResp.error, backend_processing_ms };
      }
      if (timeoutProcessando) { clearTimeout(timeoutProcessando); timeoutProcessando = null; }
      const data = postResp.data || {};
      const statusRetry = repasseBaseId
        ? (data?.situacao_label || data?.status || "Enviado para a base")
        : "Não Coletado";
      appendOrUpdateRow({
        tsFmt: new Date().toLocaleString("pt-BR"),
        entregador: repasseBaseId ? (entregador || "a base") : entregador,
        codigo: codigoFinal,
        servico,
        status: statusRetry,
        id_saida: data?.id_saida,
        is_grande: !!data?.is_grande,
        duplicado: false
      });
      codigosLidosSessao.add(codigoFinal);
      updateSummary();
      showMsgIcon("alerta", repasseBaseId
        ? `Registrado como Enviado para a base: ${codigoFinal}`
        : `Registrado como Não Coletado: ${codigoFinal}`);
      Sound.play("warn");
      if (inpCod) { inpCod.value = ""; inpCod.focus(); }
      return { ok:true, tipo:"nao_coletado_registrado", codigo: codigoFinal, backend_processing_ms };
    }

    revertOtimista();
    showMsgIcon("erro", res.error || "Erro ao registrar.");
    Sound.play("err");
    return { ok:false, tipo:"erro_http", detalhe:res.error, backend_processing_ms };

  } catch (err) {
    console.error("Erro registrar():", err);
    if (timeoutProcessando) { clearTimeout(timeoutProcessando); timeoutProcessando = null; }
    // Em upgrade de QR a linha já estava registrada — não apagar no erro de rede.
    if (trOtimista && !soUpgradeQr) {
      trOtimista.remove();
      if (k !== undefined) rowsByKey.delete(k);
      updateSummary();
    }
    return { ok:false, tipo:"erro_excecao", detalhe:String(err) };

  } finally {
    // 🔓 libera lock somente se foi adquirido
    if (lockAtivo && codigoFinal) {
      setTimeout(() => {
        codeLocks.delete(codigoFinal);
      }, CODE_LOCK_TTL_MS);
    }
  }
}


// ===== Leitor por Câmera — Full-screen (híbrido BarcodeDetector + ZXing) =====
(function leituraScannerIntegrado() {
  const btnScan = document.getElementById("btnScan");
  const inputCodigo = document.getElementById("codigo");
  if (!btnScan) return;

  const overlay = document.getElementById("scanFS");
  const video = document.getElementById("scanFSVideo");
  const hud = document.getElementById("scanFSMsg");
  const contadorEl = document.getElementById("scan-packages-count");
  const closeBtn = document.getElementById("scanCloseBtn");

  let totalLidos = 0;
  let scanLocked = false;
  let interval = null;
  let stream = null;

  // Lock por código no scanner (anti-repetição). TTL 2s evita múltiplas leituras do mesmo QR em rajada.
  const SCAN_CODE_TTL_MS = 2000;
  const recentScanCodes = new Map();

  function isRecentlyScanned(code) {
    const ts = recentScanCodes.get(code);
    if (!ts) return false;
    if (Date.now() - ts > SCAN_CODE_TTL_MS) {
      recentScanCodes.delete(code);
      return false;
    }
    return true;
  }

  function markScanned(code) {
    recentScanCodes.set(code, Date.now());
  }

  function atualizarContador() {
    contadorEl.textContent =
      `${totalLidos} ${totalLidos === 1 ? "Saída Lida" : "Saídas Lidas"}`;
  }

  function showMsg(tipo, msg) {
    hud.textContent = msg;
    hud.classList.remove("info", "warning", "danger", "show");
    hud.classList.add(
      tipo === "erro" ? "danger" :
      tipo === "alerta" ? "warning" : "info",
      "show"
    );
    clearTimeout(hud._t);
    hud._t = setTimeout(
      () => hud.classList.remove("show"),
      tipo === "erro" ? 3000 : 2000
    );
  }

  function stopScanner() {
    if (interval) { clearInterval(interval); interval = null; }
    try { if (stream) stream.getTracks().forEach(t => t.stop()); } catch (_) {}
    stream = null;
    scanLocked = false;
    overlay.classList.remove("show");
    overlay.style.display = "none";
    document.body.style.overflow = "";
  }

  async function startScanner() {
    totalLidos = 0;
    atualizarContador();

    overlay.classList.add("show");
    overlay.style.display = "block";
    document.body.style.overflow = "hidden";

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false
      });
      video.srcObject = stream;
      await video.play();

      // 🔍 Zoom automático (quando suportado)
      try {
        const track = stream.getVideoTracks()[0];
        const caps = track?.getCapabilities?.();
        const settings = track?.getSettings?.();
        if (caps?.zoom) {
          const target = Math.min(Math.max(1.5, caps.zoom.min ?? 1), caps.zoom.max ?? 1);
          if (!settings.zoom || Math.abs(settings.zoom - target) > 0.05) {
            await track.applyConstraints({ advanced: [{ zoom: target }] });
          }
        }
      } catch (_) {}
    } catch (_) {
      showMsg("erro", "Câmera não disponível");
      document.body.style.overflow = "";
      return;
    }

    if ("BarcodeDetector" in window) {
      try {
        const detector = new BarcodeDetector({
          formats: ["qr_code", "ean_13", "code_128", "code_39", "itf", "upc_a", "upc_e"]
        });

        interval = setInterval(async () => {
          if (scanLocked) return;
          const barcodes = await detector.detect(video);
          if (barcodes.length) processarCodigo(barcodes[0].rawValue || "");
        }, 120);
        return;
      } catch (_) {}
    }

    if (window.ZXingBrowser) {
      const reader = new ZXingBrowser.BrowserMultiFormatReader();
      try {
        await reader.decodeFromVideoDevice(null, video, result => {
          if (result) processarCodigo(result.getText());
        });
      } catch (_) {
        showMsg("erro", "Leitor não suportado.");
      }
    } else {
      showMsg("erro", "Leitor não suportado.");
    }
  }

  // 🌍 Exposição controlada
  window.leituraStartScanner = startScanner;
  window.leituraStopScanner  = stopScanner;

  async function processarCodigo(text) {
    const codigo = String(text || "").trim();
    if (!codigo || scanLocked) return;

    if (isRecentlyScanned(codigo)) return;

    scanLocked = true;
    overlay.classList.add("scan-lock");
    showMsg("info", "Processando…");

    const vinculoId = vinculoSubBaseId();
    const entregador = vinculoId ? "sub-base" : document.getElementById("entregador")?.value;
    if (!entregador) {
      showMsg("alerta", "Selecione o motoboy ou a sub-base antes de escanear.");
      scanLocked = false;
      overlay.classList.remove("scan-lock");
      return;
    }

    if (inputCodigo) inputCodigo.value = codigo;

    showMsg("info", "Processando…");

    try {
      const result = await registrarComLog("camera");

      if (result?.ok) {
        markScanned(codigo);
        if (result?.tipo !== "removido" && result?.tipo !== "qr_atualizado") {
          totalLidos++;
          atualizarContador();
        }
      }

    } finally {
      overlay.classList.remove("scan-lock");
      setTimeout(() => (scanLocked = false), 200);
    }
  }

  btnScan.addEventListener("click", (e) => {
    e.preventDefault();
    startScanner();
  });

  closeBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    stopScanner();
  });

    window.addEventListener("beforeunload", stopScanner);
})(); // 🔚 fecha leituraScannerIntegrado


// ---------- init ----------
loadMotoboys().then(() => {
  inpCod?.focus();

  // Modo Monitor: estado inicial e botão
  const padraoEl = document.getElementById("modo-padrao");
  const monitorEl = document.getElementById("modo-monitor");
  const btnModo = document.getElementById("btnModoMonitor");
  if (padraoEl) padraoEl.classList.toggle("d-none", modoMonitor);
  if (monitorEl) monitorEl.classList.toggle("d-none", !modoMonitor);
  if (btnModo) {
    btnModo.classList.toggle("btn-outline-primary", !modoMonitor);
    btnModo.classList.toggle("btn-primary", modoMonitor);
    btnModo.title = modoMonitor ? "Voltar para tela padrão (ideal para mobile/câmera)" : "Alternar para tela com contadores em destaque (ideal para scanner no PC)";
    const btnModoText = document.getElementById("btnModoMonitorText");
    if (btnModoText) btnModoText.textContent = modoMonitor ? "Modo Padrão" : "Modo Monitor";
    const iconModo = btnModo.querySelector("i");
    if (iconModo) iconModo.className = modoMonitor ? "ri-smartphone-line me-1" : "ri-tv-line me-1";
    btnModo.addEventListener("click", alternarModoLeituras);
  }
  atualizarVistaMonitorLeituras();

  // Atualiza o nome do entregador no Modo Monitor sempre que o select mudar
  selEnt?.addEventListener("change", () => {
    limparTotaisDiaMotoboy();
    clearUltimos();
    atualizarVistaMonitorLeituras();
    recuperarSessaoAbertaDoServidor();
  });
  recuperarSessaoAbertaDoServidor();
  $("btnFinalizarLeitura")?.addEventListener("click", (e) => {
    e.preventDefault();
    finalizarLeituraDaSessao();
  });
});

// tenta reenviar pendentes (somente técnicos)
for (const p of loadPending()) {
  if (p && p.noRetry !== true) {
    attemptSend(p);
  }
}

// ---------- eventos (registro manual) ----------
btnReg?.addEventListener("click", (e) => {
  e.preventDefault();
  registrarComLog("teclado");
});

document.getElementById("btnRemoverPorLeitura")?.addEventListener("click", (e) => {
  e.preventDefault();
  setModoRemoverLeitura(!modoRemoverLeitura);
  inpCod?.focus();
});

inpCod?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    registrarComLog("teclado");
  }
});
function avulsoCampoInputAttrs(c) {
  const tipo = String(c.tipo || "texto");
  const ph = c.placeholder || "";
  const hint = c.tipo_hint || "";
  if (tipo === "lista") return { kind: "lista" };
  const inputType = tipo === "numero" ? "number" : (tipo === "telefone" ? "tel" : "text");
  const inputmode = tipo === "cep" || tipo === "numero" ? "numeric" : (tipo === "telefone" ? "tel" : "text");
  const extra = tipo === "cep" ? ' maxlength="9" data-mask="cep"' : (tipo === "telefone" ? ' maxlength="16" data-mask="tel"' : (tipo === "primeiro_nome" || tipo === "segundo_nome" ? ' data-mask="nome" autocomplete="off"' : ""));
  return { kind: "input", inputType, inputmode, ph, hint, extra };
}

function bindAvulsoCampoMasks(root) {
  (root || document).querySelectorAll("[data-mask]").forEach((el) => {
    el.addEventListener("input", () => {
      const mask = el.getAttribute("data-mask");
      if (mask === "cep") {
        const d = String(el.value || "").replace(/\D/g, "").slice(0, 8);
        el.value = d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d;
      } else if (mask === "tel") {
        const d = String(el.value || "").replace(/\D/g, "").slice(0, 11);
        if (d.length <= 2) el.value = d;
        else if (d.length <= 6) el.value = "(" + d.slice(0, 2) + ") " + d.slice(2);
        else if (d.length <= 10) el.value = "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6);
        else el.value = "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7);
      } else if (mask === "nome") {
        el.value = String(el.value || "").replace(/[0-9]/g, "");
      }
    });
  });
}

function buildCamposAvulsoHtml(campos) {
  if (!Array.isArray(campos) || !campos.length) return "";
  return campos.map((c) => {
    const req = c.obrigatorio ? ' <span class="text-danger">*</span>' : "";
    const id = `avulso-campo-${c.chave}`;
    const attrs = avulsoCampoInputAttrs(c);
    if (c.tipo === "lista" || attrs.kind === "lista") {
      const opts = (c.opcoes || []).map((o) => `<option value="${String(o).replace(/"/g, "&quot;")}">${o}</option>`).join("");
      return `<label class="form-label mb-1" for="${id}">${c.label}${req}</label>
        <select id="${id}" class="form-select mb-3" data-avulso-chave="${c.chave}"><option value="">Selecione</option>${opts}</select>`;
    }
    const hint = attrs.hint ? `<div class="form-text mb-3">${attrs.hint}</div>` : '<div class="mb-3"></div>';
    return `<label class="form-label mb-1" for="${id}">${c.label}${req}</label>
      <input id="${id}" type="${attrs.inputType}" inputmode="${attrs.inputmode}" class="form-control" data-avulso-chave="${c.chave}" placeholder="${String(attrs.ph || "").replace(/"/g, "&quot;")}"${attrs.extra} />
      ${hint}`;
  }).join("");
}

function collectCamposAvulsoFromDom(campos) {
  const out = {};
  if (!Array.isArray(campos)) return out;
  for (const c of campos) {
    const el = document.getElementById(`avulso-campo-${c.chave}`);
    if (!el) continue;
    const v = String(el.value || "").trim();
    if (v) out[c.chave] = v;
  }
  return out;
}

async function loadSchemaCamposAvulso(contexto) {
  try {
    const res = await window.TrackAPI?.schemaCamposAvulso?.({ contexto });
    if (res?.ok && Array.isArray(res.data?.campos)) return res.data.campos;
  } catch (_) {}
  return [];
}

btnSelecionarAvulso?.addEventListener("click", async (e) => {
  e.preventDefault();
  const destSel = destinoAtual();
  if (!destSel.id) {
    showMsgIcon("erro", "Selecione o motoboy ou a base que entrega.");
    Sound.play("err");
    return;
  }
  const motoboyId = destSel.tipo === "motoboy" ? destSel.id : null;
  const repasseBaseId = destSel.tipo === "base" ? destSel.id : null;
  const entregador = destSel.nome || "";

  let itemsCache = [];

  function itemMeta(it) {
    const status = it.status_label || it.status || "";
    const motoboy = it.motoboy_nome ? `Motoboy: ${it.motoboy_nome}` : "Sem motoboy";
    return [status, motoboy, it.codigo].filter(Boolean).join(" · ");
  }

  async function renderLista({ q, todosDoDia } = {}) {
    const res = await apiListAvulsosPendentes({
      q: q || undefined,
      todos_do_dia: !!todosDoDia,
      limit: 50,
      offset: 0,
    });
    if (!res?.ok) {
      Swal.showValidationMessage(res?.error || "Falha ao buscar avulsos.");
      return;
    }
    const data = res.data || {};
    itemsCache = Array.isArray(data.items) ? data.items : [];
    const box = document.getElementById("avulso-pendentes-lista");
    if (!box) return;
    if (data.ambiguo) {
      box.innerHTML = `<div class="alert alert-warning py-2 small mb-0">${data.mensagem || "Há vários avulsos. Refine a busca."}</div>`;
      return;
    }
    if (!itemsCache.length) {
      box.innerHTML = `<div class="text-muted small py-2">${data.mensagem || "Digite para buscar os avulsos de hoje."}</div>`;
      return;
    }
    const firstElegivel = itemsCache.findIndex((x) => x && x.elegivel_saida);
    const checkedIdx = firstElegivel >= 0 ? firstElegivel : 0;
    box.innerHTML = itemsCache.map((it, idx) => {
      const displayCode = it.codigo_exibicao || it.label || it.codigo || "—";
      const interno = it.codigo && displayCode !== it.codigo
        ? `<div class="small text-muted">Interno: ${it.codigo}</div>`
        : "";
      return `
      <label class="d-flex align-items-start gap-2 border rounded p-2 mb-2 text-start" style="cursor:pointer">
        <input type="radio" name="avulso-pendente" value="${idx}" class="mt-1" ${idx === checkedIdx ? "checked" : ""} />
        <span>
          <strong>${displayCode}</strong>
          <div class="small text-muted">${itemMeta(it)}</div>
          ${interno}
        </span>
      </label>
    `;
    }).join("");
  }

  const modal = await Swal.fire({
    title: "Selecionar avulso",
    html: `
      <div class="text-start">
        <p class="small text-muted mb-2">Busca por contém nos avulsos de hoje. Se alguém compartilhou a etiqueta, leia o código no fluxo normal.</p>
        <label class="form-label mb-1" for="avulso-busca-q">Buscar</label>
        <div class="input-group mb-2">
          <input id="avulso-busca-q" class="form-control" placeholder="Nome, CEP, código..." />
          <button type="button" class="btn btn-primary" id="avulso-busca-btn">Buscar</button>
        </div>
        <button type="button" class="btn btn-link btn-sm px-0 mb-2" id="avulso-todos-dia">Ver todos de hoje</button>
        <div id="avulso-pendentes-lista" style="max-height:280px;overflow:auto">
          <div class="text-muted small py-2">Digite para buscar os avulsos de hoje.</div>
        </div>
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: "Atribuir ao motoboy",
    cancelButtonText: "Cancelar",
    focusConfirm: false,
    didOpen: () => {
      const btn = document.getElementById("avulso-busca-btn");
      const inp = document.getElementById("avulso-busca-q");
      const todos = document.getElementById("avulso-todos-dia");
      const run = () => renderLista({ q: inp?.value?.trim() || "" });
      btn?.addEventListener("click", (ev) => { ev.preventDefault(); run(); });
      todos?.addEventListener("click", (ev) => { ev.preventDefault(); renderLista({ todosDoDia: true }); });
      inp?.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); run(); } });
    },
    preConfirm: () => {
      const checked = document.querySelector('input[name="avulso-pendente"]:checked');
      if (!checked) {
        Swal.showValidationMessage("Selecione um avulso.");
        return null;
      }
      const idx = parseInt(checked.value, 10);
      const item = itemsCache[idx];
      if (!item?.codigo) {
        Swal.showValidationMessage("Avulso inválido.");
        return null;
      }
      return item;
    },
  });
  if (!modal.isConfirmed || !modal.value) return;
  const item = modal.value;
  const res = await apiLerSaida({
    motoboy_id: motoboyId,
    entregador: repasseBaseId ? undefined : entregador,
    repasse_base_id: repasseBaseId || undefined,
    codigo: item.codigo,
    servico: "Avulso",
  });
  if (!res?.ok) {
    const detail = res?.data || res?.detail || {};
    const code = detail.code || res?.code;
    if (res.status === 409 && code === "AVULSO_PENDENTE_EXISTENTE") {
      const label = detail.codigo_exibicao_pendente || detail.codigo_pendente || "pedido novo";
      showMsgIcon(
        "erro",
        detail.message ||
          `Pedido encerrado. Use o avulso ativo: ${label}.`
      );
    } else {
      showMsgIcon("erro", parseApiDetailError(res, "Erro ao atribuir avulso."));
    }
    Sound.play("err");
    return;
  }
  const row = res.data?.data || res.data || {};
  const displayOk = item.codigo_exibicao || item.label || row.codigo || item.codigo;
  appendOrUpdateRow({
    tsFmt: new Date().toLocaleString("pt-BR"),
    entregador,
    codigo: displayOk,
    servico: row.servico || "Avulso",
    status: row.status || "Saiu",
    id_saida: row.id_saida || item.id_saida,
    duplicado: !!row.duplicado,
  });
  codigosLidosSessao.add(String(row.codigo || item.codigo || ""));
  updateSummary();
  showMsgIcon("ok", `Avulso ${displayOk} atribuído.`);
  Sound.play("ok");
  try { window.leituraStartScanner?.(); } catch (_) {}
});

btnLancarAvulso?.addEventListener("click", async (e) => {
  e.preventDefault();
  const destAvulso = destinoAtual();
  if (!destAvulso.id) {
    showMsgIcon("erro", "Selecione o motoboy ou a base que entrega.");
    Sound.play("err");
    return;
  }
  const motoboyId = destAvulso.tipo === "motoboy" ? destAvulso.id : null;
  const repasseBaseId = destAvulso.tipo === "base" ? destAvulso.id : null;
  const entregador = destAvulso.nome || "";
  const motoboyIdRaw = motoboyId != null ? String(motoboyId) : "";
  const roleUser = Number(window.__USER__?.role);
  const isStaff = [0, 1, 2, 3].includes(roleUser);
  const exigeFotoGlobal = !!(window.__USER__?.avulso_exige_foto);
  const exigeFotoMotoboy = !!(motoboysMetaMap.get(motoboyIdRaw)?.avulso_exige_foto);
  const exigeFoto = !!(exigeFotoGlobal || exigeFotoMotoboy);
  const mostrarFoto = exigeFoto || isStaff;
  const excepcional = ownerExigeSelecaoAvulso();
  const camposCfg = await loadSchemaCamposAvulso("SAIDA_AVULSO");
  const camposHtml = buildCamposAvulsoHtml(camposCfg);
  const usarLegado = !camposCfg.length;
  const identificacaoHtml = usarLegado
    ? `
        <label class="form-label mb-1" for="avulso-identificacao">Identificação</label>
        <input id="avulso-identificacao" class="form-control mb-1" maxlength="32" placeholder="Ex.: Cliente João" />
        <div class="form-text mb-3">Até 32 caracteres (legado / referência rápida).</div>
      `
    : "";
  const quantidadeHtml = usarLegado
    ? `
        <label class="form-label mb-1" for="avulso-quantidade">Quantidade</label>
        <input id="avulso-quantidade" type="number" min="1" max="50" step="1" class="form-control mb-1" value="1" />
        <div class="form-text ${mostrarFoto ? "mb-3" : ""}">Informe entre 1 e 50 pacotes por lançamento.</div>
      `
    : "";
  const fotoFieldHtml = mostrarFoto
    ? `
        <label class="form-label mb-1" for="avulso-foto">Imagem ${exigeFoto ? '<span class="text-danger">*</span>' : '<span class="text-muted">(opcional)</span>'}</label>
        <input id="avulso-foto" type="file" accept="image/*" capture="environment" class="form-control mb-1" />
        ${exigeFoto ? '<div class="form-text mb-3">Foto obrigatória ao lançar avulso.</div>' : '<div class="mb-3"></div>'}
      `
    : "";
  const motivoHtml = excepcional
    ? `
      <div class="alert alert-warning py-2 small">Cadastro fora do fluxo normal (Coleta/Entrada ativos). Informe o motivo.</div>
      <label class="form-label mb-1" for="avulso-motivo">Motivo <span class="text-danger">*</span></label>
      <textarea id="avulso-motivo" class="form-control mb-3" rows="2" maxlength="500" placeholder="Por que este avulso não foi registrado antes?"></textarea>
    `
    : "";
  const modal = await Swal.fire({
    title: excepcional ? "Cadastrar avulso não registrado" : "Lançar Avulso",
    html: `
      <div class="text-start">
        ${motivoHtml}
        ${identificacaoHtml}
        ${camposHtml}
        ${quantidadeHtml}
        ${fotoFieldHtml}
      </div>
    `,
    showCancelButton: true,
    confirmButtonText: "Confirmar",
    cancelButtonText: "Cancelar",
    focusConfirm: false,
    didOpen: () => bindAvulsoCampoMasks(Swal.getHtmlContainer()),
    preConfirm: () => {
      const identificacaoVal = usarLegado
        ? String(document.getElementById("avulso-identificacao")?.value || "").trim().slice(0, 32)
        : "";
      const quantidadeVal = usarLegado
        ? parseInt(String(document.getElementById("avulso-quantidade")?.value || "1").trim(), 10)
        : 1;
      const fotoEl = document.getElementById("avulso-foto");
      const fotoFile = fotoEl && fotoEl.files && fotoEl.files[0] ? fotoEl.files[0] : null;
      const motivoVal = String(document.getElementById("avulso-motivo")?.value || "").trim();
      const campos = collectCamposAvulsoFromDom(camposCfg);
      if (excepcional && !motivoVal) {
        Swal.showValidationMessage("Motivo obrigatório para cadastro excepcional.");
        return null;
      }
      for (const c of camposCfg) {
        if (c.obrigatorio && !campos[c.chave]) {
          Swal.showValidationMessage(`Campo obrigatório: ${c.label}`);
          return null;
        }
      }
      if (usarLegado) {
        if (!Number.isFinite(quantidadeVal) || quantidadeVal < 1) {
          Swal.showValidationMessage("Quantidade mínima é 1.");
          return null;
        }
        if (quantidadeVal > 50) {
          Swal.showValidationMessage("Quantidade máxima é 50.");
          return null;
        }
      }
      if (exigeFoto && !fotoFile) {
        Swal.showValidationMessage("Foto obrigatória para este entregador.");
        return null;
      }
      return { identificacao: identificacaoVal, quantidade: quantidadeVal, fotoFile, campos, motivo: motivoVal };
    },
  });
  if (!modal.isConfirmed || !modal.value) return;
  const { identificacao, quantidade, fotoFile, campos, motivo } = modal.value;
  let fotoPayload = {};
  if (fotoFile) {
    try {
      fotoPayload = await uploadAvulsoPhoto(fotoFile);
    } catch (uploadErr) {
      showMsgIcon("erro", uploadErr?.message || "Erro ao enviar foto.");
      Sound.play("err");
      return;
    }
  }
  const res = await apiLancarAvulso({
    motoboy_id: motoboyId,
    entregador: repasseBaseId ? undefined : entregador,
    repasse_base_id: repasseBaseId || undefined,
    identificacao: identificacao.trim() || null,
    quantidade,
    foto_object_key: fotoPayload.foto_object_key,
    photo_id: fotoPayload.photo_id,
    campos: Object.keys(campos || {}).length ? campos : undefined,
    motivo_excepcional: excepcional ? motivo : undefined,
  });
  if (!res?.ok) {
    showMsgIcon("erro", parseApiDetailError(res, "Erro ao lançar avulso."));
    Sound.play("err");
    return;
  }
  const saidas = Array.isArray(res?.data?.saidas) ? res.data.saidas : [];
  for (const s of saidas) {
    appendOrUpdateRow({
      tsFmt: new Date().toLocaleString("pt-BR"),
      entregador,
      codigo: s.codigo,
      servico: s.servico || "Avulso",
      status: s.status || "Saiu",
      id_saida: s.id_saida,
      duplicado: false,
    });
    codigosLidosSessao.add(String(s.codigo || ""));
  }
  updateSummary();
  showMsgIcon("ok", res?.data?.mensagem || `${saidas.length} avulsos lançados com sucesso.`);
  Sound.play("ok");
  try { window.leituraStartScanner?.(); } catch (_) {}
});

})(); 


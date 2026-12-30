/* =================== Config =================== */
(function checkIgnorarColeta() {
  const modoColeta = window.__USER__?.modo_operacao || window.MODO_OPERACAO || "codigo";
  if (window.IGNORAR_COLETA === true || localStorage.getItem("ignorar_coleta") === "1" || !["codigo", "coleta_manual", "ambos"].includes(modoColeta)) {
    window.location.replace("dashboard-saidas.html");
    return;
  }
  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
      if (window.IGNORAR_COLETA === true) {
        window.location.replace("dashboard-saidas.html");
      }
    }, 600);
  }, { once: true });
})();

function getBaseUrl() {
  const url = (typeof window !== "undefined" && window.TRACK_API_URL) ? window.TRACK_API_URL : "";
  return String(url).replace(/\/+$/, "");
}
const API_URL = () => `${getBaseUrl()}/coletas/lote`;
const API_BASES = () => `${getBaseUrl()}/base/?status=ativo`;
const API_SITUACAO = () => `${getBaseUrl()}/coletas/operacionais/situacao`;
const API_RESUMO_BASE = (baseId) => `${getBaseUrl()}/coletas/operacionais/bases/${encodeURIComponent(baseId)}/resumo`;
const API_ENTREGADORES = () => `${getBaseUrl()}/entregadores`;

// ⚙️ Agora a chave do localStorage é dinâmica por base
let STORAGE_KEY = null;

/* 🔧 LIMPEZA SEGURA DE LEITURAS ANTIGAS (ANTES DOS HELPERS) */
(function limparLeiturasAntigasGlobais() {
  try {
    const s = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
    const [dd, mm, yyyy] = s.split("/");
    const hoje = `${yyyy}-${mm}-${dd}`;


    // Percorre todas as chaves que armazenam coletas locais
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith("coletasPendentes")) continue;

      const armazenadas = JSON.parse(localStorage.getItem(key) || "[]");
      if (!Array.isArray(armazenadas) || armazenadas.length === 0) continue;

      // Mantém apenas itens com data válida de hoje
      const atuais = armazenadas.filter(c => {
        const data = typeof c.data === "string" && c.data.length >= 10 ? c.data : hoje;
        return data.startsWith(hoje);
      });

      if (atuais.length !== armazenadas.length) {
        localStorage.setItem(key, JSON.stringify(atuais));
        console.info(`🧹 Limpei leituras antigas da chave ${key} — mantive ${atuais.length}`);
      }
    }
  } catch (err) {
    console.warn("Falha ao limpar leituras antigas:", err);
  }
})();


/* =============== Helpers / UI ================= */
const qs  = (s) => document.querySelector(s);
const qsa = (s) => Array.from(document.querySelectorAll(s));

// === util: retorna data local (Brasil) em formato YYYY-MM-DD ===
function hojeBR() {
  const s = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const [dd, mm, yyyy] = s.split("/");
  return `${yyyy}-${mm}-${dd}`;
}



/* ================== Sons  ================== */
const Sound = (() => {
  let ctx;
  function ensure(){ if (!ctx) ctx = new (window.AudioContext||window.webkitAudioContext)(); if (ctx.state==='suspended') ctx.resume(); return ctx; }
  function beep({ freq=880, dur=120, type="sine", vol=1.2, when=0 }){
    const c = ensure(), t0 = c.currentTime + when/1000, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t0); g.gain.linearRampToValueAtTime(0.0001, t0 + dur/1000);
    o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur/1000 + 0.02); return dur;
  }
  function play(kind){
    if (kind === "ok"){ let d = 0; d += beep({freq:1046,dur:90,type:"sine",vol:1.2,when:d}); beep({freq:1318,dur:140,type:"sine",vol:1.2,when:d+60}); }
    else if (kind === "warn"){ let d = 0; d += beep({freq:660,dur:120,type:"triangle",vol:1.2,when:d}); beep({freq:660,dur:120,type:"triangle",vol:1.2,when:d+160}); }
    else { beep({freq:220,dur:240,type:"square",vol:1.2,when:0}); beep({freq:180,dur:220,type:"square",vol:1.2,when:260}); }
  }
  return { play };
})();

const toast = (msg, ok = true) => {
  const el = document.createElement("div");
  el.className = `toast align-items-center text-bg-${ok ? "primary" : "danger"} border-0 position-fixed bottom-0 end-0 m-3`;
  el.innerHTML = `<div class="d-flex"><div class="toast-body">${msg}</div>
    <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button></div>`;
  el.style.zIndex = 1080;
  document.body.appendChild(el);
  const t = new bootstrap.Toast(el, { delay: 2500 });
  t.show(); setTimeout(()=>el.remove(), 2800);
};

// =====================================================
// MÉTRICAS DE LEITURA (FRONT) — COLETAS
// =====================================================
window.LeituraMetrics = window.LeituraMetrics || {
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
  m.delta_send_to_response_ms =
    typeof m.ts_send === "number"
      ? m.ts_response - m.ts_send
      : null;

  m.ok = ok;
  m.resultado = tipo;
}





/* =============== Estado ============= */
let COLETAS = [];
let BASE_ATUAL = null;
/** Dia operacional do lançamento retroativo (YYYY-MM-DD). null = fluxo normal (hoje). */
let DATA_OPERACAO = null;
/** Totais do dia vindos do servidor (ex.: base já coletada). */
let TOTAIS_BASE_DIA = null;
let modoMonitor = false;
try {
  if (localStorage.getItem("coletasModoMonitor") === "1") modoMonitor = true;
} catch (_) {}

function dataOperacaoAtual() {
  return DATA_OPERACAO || hojeBR();
}

let modoRemoverLeitura = false;

function setModoRemoverLeitura(ativo) {
  modoRemoverLeitura = !!ativo;
  const btn = qs("#btnRemoverPorLeitura");
  const banner = qs("#banner-remover-leitura");
  if (btn) {
    btn.classList.toggle("btn-danger", modoRemoverLeitura);
    btn.classList.toggle("btn-outline-danger", !modoRemoverLeitura);
    btn.innerHTML = modoRemoverLeitura
      ? '<i class="ri-arrow-go-back-line me-1"></i>Voltar a registrar'
      : '<i class="ri-delete-bin-line me-1"></i>Remover por leitura';
  }
  if (banner) banner.classList.toggle("d-none", !modoRemoverLeitura);
}

function baseIdSelecionada() {
  const opt = qs("#selBase")?.selectedOptions?.[0];
  const raw = opt?.getAttribute("data-id");
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function detalheErroRemocao(data) {
  const detail = data?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (detail && typeof detail.message === "string") return detail.message;
  if (typeof data?.message === "string") return data.message;
  return null;
}

async function removerLeituraColetaPorCodigo(codigo) {
  const baseId = baseIdSelecionada();
  const payload = {
    codigo,
    fluxo: "coleta",
    data_operacao: dataOperacaoAtual(),
  };
  if (baseId) payload.base_id = baseId;
  const baseNome = qs("#selBase")?.value;
  if (baseNome) payload.base = baseNome;

  const local = COLETAS.find((c) => c.codigo === codigo);
  // Pendente local (ainda não gravado): remove só da lista, sem API.
  if (local && (!local.id_saida || local.status !== "enviado")) {
    if (!itemForaDaContagem(local)) {
      ajustarTotaisDiaPorServico(local.servico, -1);
    }
    COLETAS = COLETAS.filter((c) => c.codigo !== codigo);
    renderTabela();
    atualizarResumo();
    toast("Removido · " + codigo, true);
    Sound.play("ok");
    const inpLocal = qs("#codigo");
    if (inpLocal) { inpLocal.value = ""; inpLocal.focus(); }
    return true;
  }

  const r = await fetch(`${getBaseUrl()}/leituras/remover-por-codigo`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    toast(detalheErroRemocao(data) || "Este código não está na leitura.", false);
    Sound.play("err");
    return false;
  }
  const codigoRemovido = String(data?.codigo || codigo).trim();
  COLETAS = COLETAS.filter((c) => c.codigo !== codigoRemovido);
  renderTabela();
  if (BASE_ATUAL) await atualizarResumoBaseSelecionada(BASE_ATUAL);
  toast("Removido · " + codigoRemovido, true);
  Sound.play("ok");
  const inp = qs("#codigo");
  if (inp) { inp.value = ""; inp.focus(); }
  return true;
}

async function removerLeituraColetaPorId(idSaida, codigo) {
  const avaliacaoRes = await fetch(`${getBaseUrl()}/leituras/${encodeURIComponent(idSaida)}/remocao`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  const avaliacao = await avaliacaoRes.json().catch(() => ({}));
  if (!avaliacaoRes.ok || !avaliacao?.pode_remover) {
    const motivo = avaliacao?.motivo_bloqueio || detalheErroRemocao(avaliacao) || "Esta leitura não pode ser removida.";
    toast(motivo, false);
    Sound.play("warn");
    return false;
  }

  if (window.Swal) {
    const confirm = await Swal.fire({
      icon: "warning",
      title: "Remover leitura?",
      text: codigo ? `Remover o código ${codigo}?` : "Deseja remover esta leitura de coleta?",
      showCancelButton: true,
      confirmButtonText: "Remover",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#dc3545",
    });
    if (!confirm.isConfirmed) return false;
  } else if (!window.confirm(codigo ? `Remover o código ${codigo}?` : "Remover esta leitura?")) {
    return false;
  }

  const r = await fetch(`${getBaseUrl()}/leituras/${encodeURIComponent(idSaida)}/remover`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({}),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    toast(detalheErroRemocao(data) || "Falha ao remover leitura.", false);
    Sound.play("err");
    return false;
  }
  COLETAS = COLETAS.filter((c) => c.id_saida != idSaida && c.codigo !== codigo);
  renderTabela();
  if (BASE_ATUAL) await atualizarResumoBaseSelecionada(BASE_ATUAL);
  toast("Leitura removida.", true);
  Sound.play("ok");
  return true;
}

function isModoRetroativo() {
  const hoje = hojeBR();
  return !!(DATA_OPERACAO && DATA_OPERACAO < hoje);
}

function podeLancamentoRetroativo() {
  const role = Number(window.__USER__?.role);
  return role === 0 || role === 1 || role === 2;
}

function ontemOperacaoLocal() {
  const s = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const [dd, mm, yyyy] = s.split("/");
  const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function atualizarBannerRetroativo() {
  const banner = qs("#bannerRetroativo");
  if (!banner) return;
  if (!isModoRetroativo()) {
    banner.classList.add("d-none");
    return;
  }
  banner.classList.remove("d-none");
  const elData = qs("#bannerRetroativoData");
  const elBase = qs("#bannerRetroativoBase");
  if (elData) {
    const [y, m, d] = String(DATA_OPERACAO).split("-");
    elData.textContent = (d && m && y) ? `${d}/${m}/${y}` : DATA_OPERACAO;
  }
  if (elBase) elBase.textContent = BASE_ATUAL ? `Base: ${BASE_ATUAL}` : "";
}

/* =============== API ================= */
async function carregarBases() {
  const url = API_BASES();
  if (!url || url.includes("undefined")) {
    throw new Error("URL da API não configurada. Verifique TRACK_API_URL.");
  }
  const r = await fetch(url, { credentials: "include" });
  if (!r.ok) {
    const entidade = typeof window.ownerTerm === "function" ? window.ownerTerm("bases_lower") : "bases";
    const msg = r.status === 401 ? `Faça login para carregar ${entidade}.` : (r.status === 403 ? `Sem permissão para listar ${entidade}.` : `Falha ao carregar ${entidade} (${r.status}).`);
    throw new Error(msg);
  }
  const data = await r.json();
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.items)) return data.items;
  return [];
}

function hojeOperacaoLocal() {
  const s = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const [dd, mm, yyyy] = s.split("/");
  return `${yyyy}-${mm}-${dd}`;
}

const MSG_FORA_AGENDA =
  "Este dia está fora da agenda de coleta da base. Se precisar coletar, cadastre Coleta extra no calendário.";

function isoWeekdayYmd(ymd) {
  const [y, m, d] = String(ymd || "").slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return 0;
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return js === 0 ? 7 : js;
}

function baseProgramadaNoDia(base, dia) {
  if (!base?.agenda_coleta_confirmada) return true;
  const dias = Array.isArray(base.dias_coleta) ? base.dias_coleta.map(Number) : [];
  if (!dias.length) return true;
  return dias.includes(isoWeekdayYmd(dia));
}

function mensagemDetailApi(data, fallback) {
  const detail = data && data.detail;
  if (typeof detail === "string" && detail.trim()) return detail;
  if (detail && typeof detail === "object") {
    if (typeof detail.mensagem === "string" && detail.mensagem.trim()) return detail.mensagem;
    if (typeof detail.message === "string" && detail.message.trim()) return detail.message;
  }
  if (typeof data?.mensagem === "string" && data.mensagem.trim()) return data.mensagem;
  return fallback;
}

function statusColetaNormalizado(status) {
  if (status === "em_coleta") return "em_coleta";
  if (status === "sem_volume") return "sem_volume";
  if (status === "coletado") return "coletado";
  return status || "pendente";
}

async function carregarSituacaoColetas(dataOperacao) {
  const url = API_SITUACAO();
  if (!url || url.includes("undefined")) {
    throw new Error("URL da API não configurada. Verifique TRACK_API_URL.");
  }
  const r = await fetch(`${url}?data_operacao=${encodeURIComponent(dataOperacao)}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  if (!r.ok) {
    throw new Error(`Falha ao carregar situação das coletas (${r.status}).`);
  }
  return r.json();
}

function nomeBaseItem(b) {
  if (b && typeof b === "object") {
    const nome = String(b.base || "").trim();
    if (nome) return nome;
    if (b.id_base != null) return "#" + b.id_base;
    return "";
  }
  return String(b || "").trim();
}

function escAttr(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Agrupa por status: pendentes → em coleta → sem volume → coletadas; A–Z em cada grupo. */
function basesParaSeletorColeta(bases, situacaoItens, dataOperacao) {
  const porId = {};
  const porNome = {};
  (Array.isArray(situacaoItens) ? situacaoItens : []).forEach((item) => {
    if (item && item.base_id != null) porId[item.base_id] = item;
    if (item && item.base) porNome[String(item.base)] = item;
  });
  const rank = (status) => {
    if (status === "pendente") return 0;
    if (status === "em_coleta") return 1;
    if (status === "sem_volume") return 2;
    return 3;
  };
  const dia = String(dataOperacao || dataOperacaoAtual() || hojeOperacaoLocal()).slice(0, 10);

  return (Array.isArray(bases) ? bases : [])
    .map((b) => {
      const nome = nomeBaseItem(b);
      const id = b && b.id_base != null ? Number(b.id_base) : null;
      const situacao = (id != null && porId[id]) || porNome[nome] || null;
      const statusSeletor = statusColetaNormalizado(situacao ? situacao.status : "pendente");
      const idBase = id != null && !Number.isNaN(id) ? id : (situacao && situacao.base_id != null ? Number(situacao.base_id) : null);
      return {
        raw: b,
        nome,
        id_base: idBase,
        statusSeletor,
        totais: situacao
          ? {
              total: Number(situacao.total) || 0,
              shopee: Number(situacao.shopee) || 0,
              mercado_livre: Number(situacao.mercado_livre) || 0,
              avulso: Number(situacao.avulso) || 0,
            }
          : null,
        _situacao: situacao,
      };
    })
    .filter((item) => {
      if (!item.nome.length) return false;
      if (item._situacao && item._situacao.status) return true;
      return baseProgramadaNoDia(item.raw, dia);
    })
    .map(({ _situacao, ...item }) => item)
    .sort((a, b) => {
      const byStatus = rank(a.statusSeletor) - rank(b.statusSeletor);
      if (byStatus !== 0) return byStatus;
      return a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" });
    });
}

const BASE_PICKER_STATE = {
  list: [],
  comGrupos: false,
  open: false,
  expanded: {
    pendente: true,
    em_coleta: true,
    sem_volume: false,
    coletado: false,
  },
};

/** Evita /situacao atrasada regredir base importada (nome + dia). */
let IMPORT_STATUS_STICKY = null;

function aplicarStickyImportNaLista(list, dataOperacao) {
  const sticky = IMPORT_STATUS_STICKY;
  if (!sticky || !Array.isArray(list) || !list.length) return list;
  const dia = String(dataOperacao || dataOperacaoAtual() || hojeOperacaoLocal()).slice(0, 10);
  if (sticky.dia !== dia) return list;
  const alvo = String(sticky.nome || "").trim();
  if (!alvo) return list;
  return list.map((item) => {
    if (item.nome !== alvo) return item;
    const st = statusColetaNormalizado(item.statusSeletor);
    if (st === sticky.status || st === "coletado" || st === "sem_volume") {
      IMPORT_STATUS_STICKY = null;
      return item;
    }
    return {
      ...item,
      statusSeletor: sticky.status,
      totais: sticky.totais
        ? {
            total: Number(sticky.totais.total) || 0,
            shopee: Number(sticky.totais.shopee) || 0,
            mercado_livre: Number(sticky.totais.mercado_livre) || 0,
            avulso: Number(sticky.totais.avulso) || 0,
          }
        : item.totais,
    };
  });
}

function labelGrupoSeletor(status) {
  if (status === "em_coleta") return "Em coleta";
  if (status === "sem_volume") return "Sem volume";
  if (status === "coletado") return "Coletadas";
  return "Pendentes";
}

function labelStatusBaseSingular(status) {
  if (status === "em_coleta") return "Em coleta";
  if (status === "sem_volume") return "Sem volume";
  if (status === "coletado") return "Coletada";
  return "";
}

function classeBadgeGrupoSeletor(status) {
  if (status === "em_coleta") return "badge-coleta-em-coleta";
  if (status === "sem_volume") return "badge-coleta-sem-volume";
  if (status === "coletado") return "badge-coleta-coletada";
  return "badge-coleta-pendente";
}

function syncSelectOptionsFromList(sel, list, placeholder) {
  const current = sel.value || "";
  sel.innerHTML =
    `<option value="" disabled>${escAttr(placeholder || "Selecione...")}</option>` +
    list.map((item) => `<option value="${escAttr(item.nome)}">${escAttr(item.nome)}</option>`).join("");
  if (current && list.some((item) => item.nome === current)) {
    sel.value = current;
  } else {
    sel.selectedIndex = 0;
  }
}

function atualizarLabelPickerBase(sel) {
  const nameEl = qs("#basePickerToggleName");
  const statusEl = qs("#basePickerToggleStatus");
  const label = qs("#basePickerToggleLabel");
  const valor = (sel && sel.value) || "";
  const nome = valor || "Selecione...";
  if (nameEl) {
    nameEl.textContent = nome;
  } else if (label) {
    label.textContent = nome;
  }
  if (!statusEl) return;
  const item = valor ? itemSeletorPorNome(valor) : null;
  const st = item ? statusColetaNormalizado(item.statusSeletor) : "";
  const chip = labelStatusBaseSingular(st);
  if (!chip || !valor) {
    statusEl.className = "base-picker-toggle-status d-none";
    statusEl.textContent = "";
    return;
  }
  statusEl.className = `base-picker-toggle-status badge-coleta-status ${classeBadgeGrupoSeletor(st)}`;
  statusEl.textContent = chip;
}

function setBasePickerOpen(open) {
  const panel = qs("#basePickerPanel");
  const toggle = qs("#basePickerToggle");
  if (!panel || !toggle) return;
  BASE_PICKER_STATE.open = Boolean(open);
  panel.classList.toggle("d-none", !BASE_PICKER_STATE.open);
  panel.hidden = !BASE_PICKER_STATE.open;
  toggle.setAttribute("aria-expanded", BASE_PICKER_STATE.open ? "true" : "false");
}

function renderBasePickerPanel(sel) {
  const panel = qs("#basePickerPanel");
  if (!panel) return;

  const list = BASE_PICKER_STATE.list || [];
  const selected = (sel && sel.value) || "";

  if (!list.length) {
    panel.innerHTML = '<div class="base-picker-empty">Nenhuma base disponível.</div>';
    return;
  }

  if (!BASE_PICKER_STATE.comGrupos) {
    panel.innerHTML = list
      .map((item) => {
        const active = item.nome === selected ? " is-selected" : "";
        return `<button type="button" class="base-picker-item${active}" data-base-nome="${escAttr(item.nome)}" role="option" aria-selected="${item.nome === selected ? "true" : "false"}">${escAttr(item.nome)}</button>`;
      })
      .join("");
    return;
  }

  const groups = [
    { status: "pendente", items: list.filter((i) => i.statusSeletor === "pendente") },
    { status: "em_coleta", items: list.filter((i) => i.statusSeletor === "em_coleta") },
    { status: "sem_volume", items: list.filter((i) => i.statusSeletor === "sem_volume") },
    { status: "coletado", items: list.filter((i) => i.statusSeletor === "coletado") },
  ].filter((g) => g.items.length > 0);

  panel.innerHTML = groups
    .map((group) => {
      const expanded = Boolean(BASE_PICKER_STATE.expanded[group.status]);
      const chevron = expanded ? "ri-arrow-up-s-line" : "ri-arrow-down-s-line";
      const label = labelGrupoSeletor(group.status);
      const badgeClass = classeBadgeGrupoSeletor(group.status);
      const body = expanded
        ? `<div class="base-picker-group-body">${group.items
            .map((item) => {
              const active = item.nome === selected ? " is-selected" : "";
              const meta =
                item.statusSeletor === "em_coleta"
                  ? '<span class="base-picker-item-meta">Em coleta</span>'
                  : item.statusSeletor === "sem_volume"
                    ? '<span class="base-picker-item-meta">Sem volume</span>'
                    : item.statusSeletor === "coletado"
                      ? '<span class="base-picker-item-meta">Coletada</span>'
                      : "";
              return `<button type="button" class="base-picker-item${active}" data-base-nome="${escAttr(item.nome)}" role="option" aria-selected="${item.nome === selected ? "true" : "false"}"><span>${escAttr(item.nome)}</span>${meta}</button>`;
            })
            .join("")}</div>`
        : "";
      return `<div class="base-picker-group" data-group-status="${group.status}">
        <button type="button" class="base-picker-group-toggle" data-group-toggle="${group.status}" aria-expanded="${expanded ? "true" : "false"}">
          <span class="base-picker-group-heading">
            <span class="badge-coleta-status ${badgeClass}">${escAttr(label)}</span>
            <span class="base-picker-group-count">${group.items.length}</span>
          </span>
          <i class="${chevron}" aria-hidden="true"></i>
        </button>
        ${body}
      </div>`;
    })
    .join("");
}

function selecionarBaseNoPicker(sel, nome) {
  if (!sel || !nome) return;
  if (sel.value === nome) {
    setBasePickerOpen(false);
    return;
  }
  sel.value = nome;
  sel.dispatchEvent(new Event("change", { bubbles: true }));
  atualizarLabelPickerBase(sel);
  setBasePickerOpen(false);
  renderBasePickerPanel(sel);
}

function montarSeletorBases(sel, list, { comGrupos, placeholder }) {
  BASE_PICKER_STATE.list = Array.isArray(list) ? list : [];
  BASE_PICKER_STATE.comGrupos = Boolean(comGrupos);
  BASE_PICKER_STATE.expanded = {
    pendente: true,
    em_coleta: true,
    sem_volume: false,
    coletado: false,
  };
  syncSelectOptionsFromList(sel, BASE_PICKER_STATE.list, placeholder);
  atualizarLabelPickerBase(sel);
  renderBasePickerPanel(sel);
}

function initBasePicker(sel) {
  const root = qs("#basePicker");
  const toggle = qs("#basePickerToggle");
  const panel = qs("#basePickerPanel");
  if (!root || !toggle || !panel || !sel) return;

  toggle.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    setBasePickerOpen(!BASE_PICKER_STATE.open);
  });

  panel.addEventListener("click", (e) => {
    const groupBtn = e.target.closest("[data-group-toggle]");
    if (groupBtn) {
      e.preventDefault();
      e.stopPropagation();
      const status = groupBtn.getAttribute("data-group-toggle");
      if (!status) return;
      BASE_PICKER_STATE.expanded[status] = !BASE_PICKER_STATE.expanded[status];
      renderBasePickerPanel(sel);
      return;
    }
    const itemBtn = e.target.closest("[data-base-nome]");
    if (itemBtn) {
      e.preventDefault();
      e.stopPropagation();
      selecionarBaseNoPicker(sel, itemBtn.getAttribute("data-base-nome"));
    }
  });

  document.addEventListener("click", (e) => {
    if (!BASE_PICKER_STATE.open) return;
    if (root.contains(e.target)) return;
    setBasePickerOpen(false);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && BASE_PICKER_STATE.open) setBasePickerOpen(false);
  });

  sel.addEventListener("change", () => {
    atualizarLabelPickerBase(sel);
    renderBasePickerPanel(sel);
  });
}

async function carregarEntregadores() {
  const url = API_ENTREGADORES();
  if (!url || url.includes("undefined")) return [];
  try {
    const r = await fetch(url, { credentials: "include" });
    if (!r.ok) return [];
    const data = await r.json();
    const raw = Array.isArray(data) ? data : (data?.data ?? []);
    return raw.filter(e => e && (e.id_entregador != null || e.id != null));
  } catch (_) {
    return [];
  }
}

function enviarLogLeitura(payload) {
  try {
    const token =
      localStorage.getItem("authToken") ||
      localStorage.getItem("access_token");

    fetch(`${getBaseUrl()}/logs/leituras`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "Authorization": `Bearer ${token}` } : {})
      },
      credentials: "include",
      body: JSON.stringify(payload)
    }).catch(() => {});
  } catch (_) {}
}


/* =================== Envio em Lote =================== */
async function enviarColetasLote(base, itens, entregadorId = null) {
  const body = {
    base,
    itens: itens.map(i => {
      const o = { codigo: i.codigo, servico: i.servico };
      if (i.qr_payload_raw) o.qr_payload_raw = i.qr_payload_raw;
      if (i.is_grande) o.is_grande = true;
      return o;
    })
  };
  if (entregadorId != null && entregadorId !== "") {
    body.entregador_id = parseInt(entregadorId, 10);
  }
  if (isModoRetroativo()) {
    body.data_operacao = dataOperacaoAtual();
  }
  const r = await fetch(API_URL(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body)
  });

  return r;
}


/* =================== Envio Imediato =================== */
async function enviarColetaUnica(item, entregadorId = null) {
  try {
    // 🔹 Monta corpo apenas com os campos esperados pela API
    const it = { codigo: item.codigo, servico: item.servico };
    if (item.qr_payload_raw) it.qr_payload_raw = item.qr_payload_raw;
    if (item.is_grande) it.is_grande = true;
    const body = { base: item.base, itens: [it] };
    if (entregadorId != null && entregadorId !== "") {
      body.entregador_id = parseInt(entregadorId, 10);
    }
    if (isModoRetroativo()) {
      body.data_operacao = dataOperacaoAtual();
    }

    const r = await fetch(API_URL(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body)
    });

    if (r.status === 201) {
      item.status = "enviado";
      const data = await r.json().catch(() => ({}));
      if (data.saidas_criadas && data.saidas_criadas[0])
        item.id_saida = data.saidas_criadas[0].id_saida;
      toast("Enviado com sucesso!");
      Sound.play("ok");
    } else {
      const data = await r.json().catch(() => ({}));
      const detail = mensagemDetailApi(data, "");
      if (r.status === 409 && detail) {
        item.status = "recusado";
        item.motivo = detail;
        salvarColetasLocais();
        Sound.play("error");
        avisarColetaRecusada(item, detail, entregadorId);
        return;
      }
      if (r.status === 422) {
        item.status = "erro";
        item.motivo = detail || MSG_FORA_AGENDA;
        salvarColetasLocais();
        toast(detail || MSG_FORA_AGENDA, false);
        Sound.play("error");
        return;
      }
      throw new Error(detail || `Status ${r.status}`);
    }
  } catch (err) {
    console.error("Falha no envio imediato:", err);
    item.status = "erro";
    toast(err?.message || "Erro ao enviar coleta.", false);
    Sound.play("error");
  } finally {
    renderTabela();
  }
}


function salvarColetasLocais() {
  if (!STORAGE_KEY) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(COLETAS)); } catch (_) {}
}

function itemForaDaContagem(c) {
  const st = (c.status || "").toLowerCase();
  return st.includes("duplicado") || st === "recusado";
}

function opcaoBasePorNome(nome) {
  const alvo = String(nome || "").trim().toUpperCase();
  const sel = qs("#selBase");
  if (!alvo || !sel) return null;
  return Array.from(sel.options).find(o => String(o.value || "").trim().toUpperCase() === alvo) || null;
}

/* Pedido sincronizado de outro seller: oferece trocar o seller e coletar de novo. */
function avisarColetaRecusada(item, detail, entregadorId) {
  const m = /é do seller "([^"]+)"/.exec(detail);
  const opcao = m ? opcaoBasePorNome(m[1]) : null;
  if (!opcao || !window.Swal) {
    toast(detail, false);
    return;
  }
  Swal.fire({
    icon: "warning",
    title: "Pedido de outro seller",
    text: detail,
    showCancelButton: true,
    confirmButtonText: `Trocar para ${opcao.value} e coletar`,
    cancelButtonText: "Fechar",
  }).then(res => {
    if (!res.isConfirmed) return;
    COLETAS = COLETAS.filter(c => c !== item);
    salvarColetasLocais();
    selecionarBaseNoPicker(qs("#selBase"), opcao.value);
    if (COLETAS.some(c => c.codigo === item.codigo)) {
      toast("Código já lido neste seller.", false);
      return;
    }
    const novoItem = {
      base: opcao.value,
      codigo: item.codigo,
      servico: item.servico,
      status: "pendente",
      tentativas: 0,
      data: dataOperacaoAtual(),
      qr_payload_raw: item.qr_payload_raw || undefined,
      is_grande: Boolean(item.is_grande),
    };
    COLETAS.push(novoItem);
    if (!TOTAIS_BASE_DIA) {
      TOTAIS_BASE_DIA = { total: 0, shopee: 0, mercado_livre: 0, avulso: 0 };
    }
    ajustarTotaisDiaPorServico(novoItem.servico, 1);
    salvarColetasLocais();
    renderTabela();
    atualizarResumo();
    enviarColetaUnica(novoItem, entregadorId);
  });
}


/* =================== Normalização / Classificação =================== */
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

  try {
    if (rawInputStr.startsWith("{") && rawInputStr.trim().endsWith("}")) {
      const obj = JSON.parse(rawInputStr);
      if (typeof obj.id === "string" && (obj.sender_id != null || obj.hash_code != null)) {
        const codigo = String(obj.id).trim();
        return { ok:true, servico:"Mercado Livre", codigo, qr_payload_raw: rawInputStr };
      }
    }
  } catch(_) {}

  try {
    if (raw.startsWith("{") && raw.endsWith("}")) {
      const obj = JSON.parse(raw);
      if (typeof obj.external_order_id === "string") {
        return classifyCodigoText(obj.external_order_id);
      }
    }
  } catch(_) {}

  const extMatch = raw.match(/external_order_id["']?\s*[:=]\s*["']?([\w-]+)/i);
  if (extMatch) {
    return classifyCodigoText(extMatch[1]);
  }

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

/* =============== Atualiza Resumo ============= */
function contarTotaisLocais() {
  const validos = COLETAS.filter(c => !itemForaDaContagem(c));
  const shopee = validos.filter(c => c.servico === "Shopee").length;
  const ml = validos.filter(c => c.servico === "Mercado Livre" || c.servico === "ML").length;
  const avulso = validos.filter(c => c.servico === "Avulso").length;
  const total = validos.length;
  return { shopee, mercado_livre: ml, avulso, total };
}

function aplicarTotaisNaTela(totais) {
  const t = totais || { shopee: 0, mercado_livre: 0, avulso: 0, total: 0 };
  qs("#sum-shopee").textContent = Number(t.shopee) || 0;
  qs("#sum-ml").textContent = Number(t.mercado_livre) || 0;
  qs("#sum-avulso").textContent = Number(t.avulso) || 0;
  qs("#sum-total").textContent = Number(t.total) || 0;
  atualizarVistaMonitor(t);
}

function setResumoTitulo(texto, detalhe) {
  const titulo = document.querySelector("#modo-padrao .card-header h5");
  const meta = document.querySelector("#modo-padrao .card-header small");
  if (titulo) titulo.textContent = texto || "Resumo do dia";
  if (meta) {
    meta.innerHTML = detalhe || "Total coletado nesta base + o que acabou de ser lido";
  }
}

function itemSeletorPorNome(nome) {
  const alvo = String(nome || "").trim();
  if (!alvo) return null;
  return (BASE_PICKER_STATE.list || []).find((item) => item.nome === alvo) || null;
}

async function carregarResumoBaseDia(baseId) {
  const url = API_RESUMO_BASE(baseId);
  if (!url || url.includes("undefined")) {
    throw new Error("URL da API não configurada. Verifique TRACK_API_URL.");
  }
  const r = await fetch(`${url}?data_operacao=${encodeURIComponent(dataOperacaoAtual())}`, {
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  if (!r.ok) {
    throw new Error(`Falha ao carregar resumo da base (${r.status}).`);
  }
  const data = await r.json();
  return {
    total: Number(data.total) || 0,
    shopee: Number(data.shopee) || 0,
    mercado_livre: Number(data.mercado_livre) || 0,
    avulso: Number(data.avulso) || 0,
    status: statusColetaNormalizado(data.status),
  };
}

function bucketServicoColeta(servico) {
  const s = String(servico || "").trim().toLowerCase();
  if (s === "shopee") return "shopee";
  if (s === "mercado livre" || s === "mercado_livre" || s === "ml" || s === "mercadolivre") {
    return "mercado_livre";
  }
  return "avulso";
}

function ajustarTotaisDiaPorServico(servico, delta) {
  if (!TOTAIS_BASE_DIA || !delta) return;
  const bucket = bucketServicoColeta(servico);
  const atual = Number(TOTAIS_BASE_DIA[bucket]) || 0;
  TOTAIS_BASE_DIA[bucket] = Math.max(0, atual + delta);
  TOTAIS_BASE_DIA.total = Math.max(
    0,
    (Number(TOTAIS_BASE_DIA.shopee) || 0) +
      (Number(TOTAIS_BASE_DIA.mercado_livre) || 0) +
      (Number(TOTAIS_BASE_DIA.avulso) || 0)
  );
}

/** Itens ainda não sincronizados entram no resumo do dia (sem duplicar os já enviados). */
function somarPendentesLocaisNoResumoDia() {
  if (!TOTAIS_BASE_DIA) return;
  for (const c of COLETAS) {
    if (itemForaDaContagem(c)) continue;
    const st = String(c.status || "").toLowerCase();
    if (st === "enviado") continue;
    // Já gravado no servidor com status local atrasado → não somar de novo.
    if (c.id_saida) continue;
    ajustarTotaisDiaPorServico(c.servico, 1);
  }
}

async function atualizarResumoBaseSelecionada(nomeBase) {
  const item = itemSeletorPorNome(nomeBase);
  const status = item ? item.statusSeletor : "pendente";

  if (status === "sem_volume") {
    setResumoTitulo("Resumo do dia · Sem volume", "Base marcada sem coleta neste dia");
  } else if (status === "coletado") {
    setResumoTitulo("Resumo do dia", "Total coletado nesta base (todas as leituras)");
  } else {
    setResumoTitulo("Resumo do dia", "Total coletado nesta base + o que acabou de ser lido");
  }

  if (item && item.totais) {
    TOTAIS_BASE_DIA = {
      total: Number(item.totais.total) || 0,
      shopee: Number(item.totais.shopee) || 0,
      mercado_livre: Number(item.totais.mercado_livre) || 0,
      avulso: Number(item.totais.avulso) || 0,
    };
    somarPendentesLocaisNoResumoDia();
    aplicarTotaisNaTela(TOTAIS_BASE_DIA);
  }

  if (item && item.id_base) {
    try {
      const resumo = await carregarResumoBaseDia(item.id_base);
      TOTAIS_BASE_DIA = {
        total: resumo.total,
        shopee: resumo.shopee,
        mercado_livre: resumo.mercado_livre,
        avulso: resumo.avulso,
      };
      somarPendentesLocaisNoResumoDia();
      aplicarTotaisNaTela(TOTAIS_BASE_DIA);
    } catch (err) {
      console.warn("Não foi possível atualizar o resumo da base.", err);
      // Offline / falha de rede: não trocar o dia pela sessão local se já há baseline.
      if (!TOTAIS_BASE_DIA) {
        if (item && item.totais) {
          TOTAIS_BASE_DIA = {
            total: Number(item.totais.total) || 0,
            shopee: Number(item.totais.shopee) || 0,
            mercado_livre: Number(item.totais.mercado_livre) || 0,
            avulso: Number(item.totais.avulso) || 0,
          };
          somarPendentesLocaisNoResumoDia();
        } else {
          TOTAIS_BASE_DIA = contarTotaisLocais();
        }
        aplicarTotaisNaTela(TOTAIS_BASE_DIA);
      }
    }
    return;
  }

  // Sem id_base (offline sem snapshot do seletor): sessão local é o melhor proxy do dia.
  TOTAIS_BASE_DIA = contarTotaisLocais();
  aplicarTotaisNaTela(TOTAIS_BASE_DIA);
}

function atualizarResumo() {
  if (TOTAIS_BASE_DIA) {
    aplicarTotaisNaTela(TOTAIS_BASE_DIA);
    return;
  }
  aplicarTotaisNaTela(contarTotaisLocais());
}

/* =============== Vista Modo Monitor ============= */
function atualizarVistaMonitor(totaisOverride) {
  const totais = totaisOverride || TOTAIS_BASE_DIA || contarTotaisLocais();
  const shopee = Number(totais.shopee) || 0;
  const ml = Number(totais.mercado_livre) || 0;
  const avulso = Number(totais.avulso) || 0;
  const total = Number(totais.total) || 0;
  const sessao = contarTotaisLocais();

  const el = (id) => qs("#" + id);
  if (el("monitor-total")) el("monitor-total").textContent = total;
  if (el("monitor-shopee")) el("monitor-shopee").textContent = shopee;
  if (el("monitor-ml")) el("monitor-ml").textContent = ml;
  if (el("monitor-avulso")) el("monitor-avulso").textContent = avulso;
  if (el("monitor-cliente")) el("monitor-cliente").textContent = BASE_ATUAL || "—";
  if (el("monitor-sessao-total")) {
    el("monitor-sessao-total").textContent = `Nesta leitura: ${Number(sessao.total) || 0}`;
  }

  const ultima = COLETAS.length ? COLETAS[COLETAS.length - 1] : null;
  const wrap = el("monitor-ultima-wrapper");
  if (wrap) {
    if (ultima) {
      if (el("monitor-ultima-codigo")) el("monitor-ultima-codigo").textContent = ultima.codigo;
      const statusEl = el("monitor-ultima-servico");
      if (statusEl) {
        const st = (ultima.status || "pendente").toLowerCase();
        statusEl.textContent = (ultima.status || "Pendente").trim() || "Pendente";
        statusEl.className = "badge " + (st === "enviado" ? "bg-success" : st === "duplicado" || st === "recusado" ? "bg-warning text-dark" : st === "erro" ? "bg-danger" : st === "reenviando" ? "bg-info text-dark" : "bg-secondary");
      }
    } else {
      if (el("monitor-ultima-codigo")) el("monitor-ultima-codigo").textContent = "—";
      if (el("monitor-ultima-servico")) { el("monitor-ultima-servico").textContent = "—"; el("monitor-ultima-servico").className = "badge bg-secondary"; }
    }
  }
}

function alternarModoColetas() {
  modoMonitor = !modoMonitor;
  try { localStorage.setItem("coletasModoMonitor", modoMonitor ? "1" : "0"); } catch (_) {}
  const padrao = qs("#modo-padrao");
  const monitor = qs("#modo-monitor");
  const btn = qs("#btnModoMonitor");
  const btnText = qs("#btnModoMonitorText");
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
  atualizarVistaMonitor();
  if (modoMonitor && qs("#codigo")) qs("#codigo").focus();
}

/* =============== Renderização da Tabela ============= */
const canEditG = () => window.__USER__ && [0, 1, 2].includes(Number(window.__USER__.role));

function renderTabela() {
  const tbody = qs("#tbody-coletas");
  if (!tbody) return;
  tbody.innerHTML = "";

  const canG = canEditG();
  COLETAS.slice(-150).forEach((item, i) => {
    const isGrande = !!item.is_grande;
    let gCell = "—";
    if (item.id_saida) {
      if (canG)
        gCell = `<button type="button" class="btn btn-sm ${isGrande ? "btn-warning" : "btn-outline-secondary"}" data-toggle-g="${item.id_saida}" data-codigo="${String(item.codigo).replace(/"/g, "&quot;")}" data-g="${isGrande ? "1" : "0"}" title="${isGrande ? "Pacote G — clique para desmarcar" : "Marcar como G (Grande)"}">${isGrande ? "<strong>G</strong>" : "—"}</button>`;
      else
        gCell = isGrande ? '<span class="badge bg-warning text-dark" title="Pacote G (Grande)">G</span>' : "—";
    } else if (canG) {
      gCell = `<label class="mb-0"><input type="checkbox" class="form-check-input fech-check-g-pendente" data-codigo="${String(item.codigo).replace(/"/g, "&quot;")}" ${isGrande ? "checked" : ""} title="Marcar como G antes de enviar"> G</label>`;
    }
    const row = document.createElement("tr");
    if (isGrande) row.classList.add("registro-g-grande");
    row.innerHTML = `
      <td>${i + 1}</td>
      <td>${item.base}</td>
      <td>${item.codigo}</td>
      <td>${item.servico}</td>
      <td>
        ${item.status === "enviado" 
          ? '<span class="badge bg-success">Enviado</span>'
          : item.status === "duplicado"
          ? '<span class="badge bg-warning text-dark">Duplicado</span>'
          : item.status === "recusado"
          ? `<span class="badge bg-warning text-dark" title="${String(item.motivo || "").replace(/"/g, "&quot;")}">Recusado</span>`
          : item.status === "erro"
          ? '<span class="badge bg-danger">Erro</span>'
          : item.status === "reenviando"
          ? '<span class="badge bg-info text-dark">Reenviando</span>'
          : '<span class="badge bg-secondary">Pendente</span>'}
      </td>
      <td>${gCell}</td>
      <td><button class="btn btn-sm btn-link text-danger" data-remove="${item.codigo}"><i class="ri-delete-bin-line"></i></button></td>
    `;
    tbody.appendChild(row);
  });

  if (STORAGE_KEY) localStorage.setItem(STORAGE_KEY, JSON.stringify(COLETAS));
  atualizarResumo();
}


async function registrarCodigoComLog(origem = "teclado") {
  const raw = qs("#codigo")?.value || "";

  const leituraMetric = startLeituraMetric({ origem, raw });
  let resultado = "desconhecido";

  try {
    markEnvioMetric(leituraMetric);

    const antes = COLETAS.length;
    await registrarCodigo(); // fluxo original (inclui envio automático)
    const depois = COLETAS.length;

    if (modoRemoverLeitura) {
      resultado = depois < antes ? "remocao_ok" : "remocao";
    } else if (!raw) resultado = "codigo_vazio";
    else if (depois === antes) resultado = "duplicado_ou_invalido";
    else resultado = "coleta_registrada";
  } finally {
    const sucesso = resultado === "coleta_registrada" || resultado === "remocao_ok";

    markRespostaMetric(leituraMetric, sucesso, resultado);

    enviarLogLeitura({
      origem: leituraMetric.origem,
      tipo: "coleta",
      codigo: raw,
      resultado,
      delta_from_last_read_ms: leituraMetric.delta_from_last_read_ms,
      delta_read_to_send_ms: leituraMetric.delta_read_to_send_ms,
      delta_send_to_response_ms: leituraMetric.delta_send_to_response_ms,
      ts_read: leituraMetric.ts_read,
      network_status: navigator.connection?.effectiveType ?? "unknown",
      device_type: /mobile/i.test(navigator.userAgent) ? "mobile" : "desktop",
      os: navigator.platform || "unknown"
    });

    // Retorno para o scanner/UX (ex.: contador da câmera)
    return { resultado, sucesso };
  }
}


/* =================== Registro e Envio =================== */
async function registrarCodigo() {
  const baseSel = qs("#selBase")?.value;
  const codRaw = qs("#codigo")?.value;

  if (!baseSel) return toast(typeof window.ownerTerm === "function" ? window.ownerTerm("selecione_base_antes_registrar") : "Selecione a base antes de registrar.", false);
  if (!codRaw) return toast("Informe ou escaneie um código.", false);

  const parsed = classifyCodigo(codRaw);
  if (!parsed.ok) {
    toast(`Código inválido (${parsed.motivo})`, false);
    Sound.play("error");
    return;
  }

  const codigo = parsed.codigo;

  if (modoRemoverLeitura) {
    await removerLeituraColetaPorCodigo(codigo);
    return;
  }

  const servico = parsed.servico;

  
// 🔎 Verifica duplicado — NÃO registra linha duplicada (não polui a tela)
if (COLETAS.some(c => c.codigo === codigo)) {
  toast("Código duplicado.", false);
  Sound.play("warn");
  // limpa o campo e volta foco
  qs("#codigo").value = "";
  qs("#codigo")?.focus();
  return;
}

COLETAS.push({
  base: baseSel,
  codigo,
  servico,
  status: "pendente",
  tentativas: 0,
  data: dataOperacaoAtual(),
  qr_payload_raw: parsed.qr_payload_raw || undefined,
  is_grande: false
});
if (!TOTAIS_BASE_DIA) {
  TOTAIS_BASE_DIA = { total: 0, shopee: 0, mercado_livre: 0, avulso: 0 };
}
ajustarTotaisDiaPorServico(servico, 1);
atualizarResumo();
toast("Código registrado.");
Sound.play("ok");

// Envio automático do item recém-adicionado (formato correto)
const novoItem = COLETAS[COLETAS.length - 1];
const entId = qs("#selEntregador")?.value || null;
enviarColetaUnica(novoItem, entId);

   // 💾 Salva imediatamente no localStorage
  try {
    // 🔹 Usa data local (fuso Brasil)
    const s = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
    const [dd, mm, yyyy] = s.split("/");
    const hoje = `${yyyy}-${mm}-${dd}`;

    // 🔹 Garante que todos tenham o campo data do dia
    const coletasComData = COLETAS.map(c => ({ ...c, data: c.data || hoje }));

    if (STORAGE_KEY) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(coletasComData));
    }
  } catch (err) {
    console.warn("Falha ao salvar coletas localmente:", err);
  }


  // limpa o campo de entrada e volta o foco
  qs("#codigo").value = "";
  qs("#codigo")?.focus();
  renderTabela();
}

/* 🆕 Reenvio manual dos pendentes */
async function reenviarPendentes() {
  if (!BASE_ATUAL) return toast(typeof window.ownerTerm === "function" ? window.ownerTerm("selecione_base_antes_reenviar") : "Selecione uma base antes de reenviar.", false);

  const pendentes = COLETAS.filter(c => ["pendente", "erro"].includes(c.status));
  if (!pendentes.length)
    return toast("Nenhum item pendente para reenviar.", false);

  toast(`Reenviando ${pendentes.length} pendentes...`);
  Sound.play("warn");

  try {
    const entId = qs("#selEntregador")?.value || null;
    const r = await enviarColetasLote(BASE_ATUAL, pendentes, entId);
    if (r.status === 201) {
      const data = await r.json().catch(() => ({}));
      // marca todos os pendentes como enviados e associa id_saida
      COLETAS.forEach(c => {
        if (["pendente", "erro"].includes(c.status)) c.status = "enviado";
      });
      (data.saidas_criadas || []).forEach(sc => {
        const c = COLETAS.find(x => x.codigo === sc.codigo);
        if (c) c.id_saida = sc.id_saida;
      });

      // 💾 Atualiza armazenamento local
      if (STORAGE_KEY) localStorage.setItem(STORAGE_KEY, JSON.stringify(COLETAS));

      toast("Pendentes reenviados com sucesso!");
      Sound.play("ok");
    } else throw new Error(`Status ${r.status}`);
  } catch (err) {
    console.error("Falha ao reenviar pendentes:", err);
    toast("Erro ao reenviar pendentes.", false);
    Sound.play("error");
  } finally {
    renderTabela();
  }
}


/* =================== Init =================== */
document.addEventListener("DOMContentLoaded", async () => {
  const sel = qs("#selBase");
  if (!sel) return;

  initBasePicker(sel);

  try {
    const basesPromise = carregarBases();
    const situacaoPromise = carregarSituacaoColetas(hojeOperacaoLocal()).catch((err) => {
      console.warn("Situação de coletas indisponível; usando lista completa de bases.", err);
      return null;
    });
    const [bases, situacaoPayload] = await Promise.all([basesPromise, situacaoPromise]);
    const basesRaw = Array.isArray(bases) ? bases : [];

    let list;
    let comGrupos = false;
    const diaSeletor = hojeOperacaoLocal();
    if (situacaoPayload && Array.isArray(situacaoPayload.itens)) {
      list = basesParaSeletorColeta(basesRaw, situacaoPayload.itens, diaSeletor);
      comGrupos = true;
    } else {
      if (situacaoPayload === null) {
        toast("Não foi possível agrupar por status. Mostrando bases da agenda de hoje.", false);
      }
      list = basesRaw
        .map((b) => ({
          raw: b,
          nome: nomeBaseItem(b),
          id_base: b && b.id_base != null ? Number(b.id_base) : null,
          statusSeletor: "pendente",
          totais: null,
        }))
        .filter((item) => item.nome.length > 0 && baseProgramadaNoDia(item.raw, diaSeletor))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR", { sensitivity: "base" }));
    }

    montarSeletorBases(sel, list, { comGrupos, placeholder: "Selecione..." });

    if (basesRaw.length === 0) {
      toast(typeof window.ownerTerm === "function" ? window.ownerTerm("nenhuma_base_ativa") : "Nenhuma base ativa cadastrada. Cadastre uma base para registrar coletas.", false);
    }
  } catch (err) {
    const msg = err && err.message ? err.message : (typeof window.ownerTerm === "function" ? window.ownerTerm("falha_carregar_bases") : "Falha ao carregar bases.");
    toast(msg, false);
    montarSeletorBases(sel, [], { comGrupos: false, placeholder: "Selecione..." });
  }

  try {
    const entregadores = await carregarEntregadores();
    const selEnt = qs("#selEntregador");
    if (selEnt && Array.isArray(entregadores)) {
      const ordenados = [...entregadores].sort((a, b) => {
        const naRaw = (a.nome || a.name || String(a.id_entregador ?? a.id)).trim() || String(a.id_entregador ?? a.id);
        const nbRaw = (b.nome || b.name || String(b.id_entregador ?? b.id)).trim() || String(b.id_entregador ?? b.id);
        const na = (typeof window.formatPersonName === "function") ? window.formatPersonName(naRaw) : naRaw;
        const nb = (typeof window.formatPersonName === "function") ? window.formatPersonName(nbRaw) : nbRaw;
        return (typeof window.comparePersonNames === "function")
          ? window.comparePersonNames(na, nb)
          : na.localeCompare(nb, "pt-BR");
      });
      selEnt.innerHTML =
        '<option value="">Usuário logado</option>' +
        ordenados.map(e => {
          const id = e.id_entregador ?? e.id;
          const nomeRaw = (e.nome || e.name || String(id)).trim() || String(id);
          const nome = (typeof window.formatPersonName === "function") ? window.formatPersonName(nomeRaw) : nomeRaw;
          return `<option value="${id}">${nome}</option>`;
        }).join("");
    }
  } catch (_) {
    const selEnt = qs("#selEntregador");
    if (selEnt) selEnt.innerHTML = '<option value="">Usuário logado</option>';
  }

    // 🟢 Função util para data local (Brasil)
    function hojeBR() {
      const s = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
      const [dd, mm, yyyy] = s.split("/");
      return `${yyyy}-${mm}-${dd}`;
    }

    // 🔹 Ao trocar a base
    sel.addEventListener("change", async e => {
      BASE_ATUAL = e.target.value;
      STORAGE_KEY = `coletasPendentes_${BASE_ATUAL}`;
      TOTAIS_BASE_DIA = null;

      // Lê do localStorage
      const diaFiltro = dataOperacaoAtual();
      const armazenadas = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");

      // 🔸 Mantém apenas coletas do dia operacional (hoje ou retroativo)
      COLETAS = Array.isArray(armazenadas)
        ? armazenadas.filter(c => String(c.data || "").startsWith(diaFiltro))
        : [];

      // 🔸 Regrava para eliminar registros antigos dessa base
      localStorage.setItem(STORAGE_KEY, JSON.stringify(COLETAS));

      renderTabela();
      await atualizarResumoBaseSelecionada(BASE_ATUAL);
      atualizarBannerRetroativo();
      toast(`Base alterada para ${BASE_ATUAL}.`, true);
    });

  qs("#btnRegistrar")?.addEventListener("click", () =>
  registrarCodigoComLog("teclado")
);

  qs("#codigo")?.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      e.preventDefault();      
      registrarLeituraAuto();
    }
  });

  function newAvulsoPhotoId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    return "web-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
  }

  async function uploadAvulsoPhotoColeta(file) {
    const photoId = newAvulsoPhotoId();
    const form = new FormData();
    form.append("file", file, (file && file.name) ? file.name : "avulso.jpg");
    form.append("photo_id", photoId);
    let res;
    try {
      res = await fetch(`${getBaseUrl()}/upload/avulso-file`, {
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

  (function syncPermissaoAvulsoColeta() {
    const u = window.__USER__ || {};
    const role = Number(u.role);
    const pode = [0, 1, 2, 3].includes(role) || (role === 4 && (u.pode_criar_avulso_coleta !== undefined ? u.pode_criar_avulso_coleta !== false : u.pode_lancar_avulso !== false));
    const btn = qs("#btnLancarAvulso");
    if (btn && !pode) btn.classList.add("d-none");
  })();

  (function syncPermissaoSemVolume() {
    const role = Number(window.__USER__?.role);
    const btn = qs("#btnMarcarSemVolume");
    if (!btn) return;
    if ([0, 1, 2].includes(role)) btn.classList.remove("d-none");
    else btn.classList.add("d-none");
  })();

  (function syncBtnLancamentoRetroativo() {
    const btn = qs("#btnLancamentoRetroativo");
    if (!btn) return;
    if (podeLancamentoRetroativo()) btn.classList.remove("d-none");
    else btn.classList.add("d-none");
  })();

  async function ativarModoRetroativoLeitura(dataOp, baseNome, baseId) {
    const baseRaw =
      (BASE_PICKER_STATE.list || []).map((i) => i.raw).find((b) => b && Number(b.id_base) === Number(baseId)) ||
      (BASE_PICKER_STATE.list || []).map((i) => i.raw).find((b) => b && nomeBaseItem(b) === baseNome) ||
      null;
    if (baseRaw && !baseProgramadaNoDia(baseRaw, dataOp)) {
      toast(MSG_FORA_AGENDA, false);
      return;
    }
    DATA_OPERACAO = dataOp;
    BASE_ATUAL = baseNome;
    STORAGE_KEY = `coletasPendentes_${BASE_ATUAL}`;
    TOTAIS_BASE_DIA = null;
    const selBase = qs("#selBase");
    if (selBase) {
      selBase.value = baseNome;
      selBase.dispatchEvent(new Event("change"));
    }
    try {
      if (baseId) {
        const r = await fetch(`${getBaseUrl()}/coletas/operacionais/bases/${encodeURIComponent(baseId)}/iniciar`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ metodo: "codigo", ajudar: true, data_operacao: dataOp }),
        });
        const data = await r.json().catch(() => ({}));
        if (!r.ok && r.status !== 409) {
          toast(mensagemDetailApi(data, r.status === 422 ? MSG_FORA_AGENDA : "Não foi possível iniciar a coleta nesta data."), false);
          return;
        }
      }
    } catch (_) {}
    atualizarBannerRetroativo();
    toast(`Modo outra data ativo: ${dataOp}. Escaneie ou digite os códigos.`, true);
  }

  async function carregarCategoriasG() {
    try {
      const r = await fetch(`${getBaseUrl()}/entregadores/precos/categorias-g`, {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!r.ok) return [];
      const lista = await r.json();
      return (Array.isArray(lista) ? lista : [])
        .filter((c) => c && c.ativo !== false)
        .sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || a.id - b.id);
    } catch (_) {
      return [];
    }
  }

  function htmlCategoriasG(categorias) {
    if (!categorias.length) return "";
    const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const campo = (c, servico, rotulo) =>
      `<td><input type="number" min="0" inputmode="numeric" class="form-control form-control-sm ret-g-qtd" data-cat="${esc(c.id)}" data-servico="${servico}" aria-label="${esc(c.nome)} ${rotulo}" placeholder="0" /></td>`;
    return `
      <details class="ret-g mt-2">
        <summary class="fw-semibold small">Pacotes grandes (opcional)</summary>
        <p class="text-muted small mt-2 mb-2">Quantos dos pacotes acima são grandes, por tamanho.</p>
        <div class="table-responsive">
          <table class="table table-sm align-middle mb-0">
            <thead><tr><th scope="col">Tamanho</th><th scope="col">Shopee</th><th scope="col">ML / Flex</th><th scope="col">Avulso</th></tr></thead>
            <tbody>
              ${categorias.map((c) => `
                <tr>
                  <th scope="row" class="small">${esc(c.nome)}${c.descricao ? `<div class="text-muted fw-normal">${esc(c.descricao)}</div>` : ""}</th>
                  ${campo(c, "shopee", "Shopee")}${campo(c, "ml", "Mercado Livre")}${campo(c, "avulso", "Avulso")}
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      </details>`;
  }

  function lerCategoriasG() {
    const mapa = {};
    document.querySelectorAll(".ret-g-qtd").forEach((el) => {
      const qtd = parseInt(String(el.value || "0"), 10) || 0;
      if (qtd < 0) throw new Error("Quantidades não podem ser negativas.");
      if (!qtd) return;
      const cid = el.getAttribute("data-cat");
      mapa[cid] = mapa[cid] || { categoria_g_id: Number(cid), shopee: 0, ml: 0, avulso: 0 };
      mapa[cid][el.getAttribute("data-servico")] += qtd;
    });
    return Object.values(mapa);
  }

  async function abrirModalQuantidades({ dataOp, baseId, baseNome, acrescentar }) {
    if (typeof Swal === "undefined") {
      toast("Não foi possível abrir o formulário manual.", false);
      return;
    }
    const categoriasG = await carregarCategoriasG();
    const ehHoje = dataOp === hojeBR();
    const titulo = acrescentar
      ? `Acrescentar quantidades — ${baseNome}`
      : `Informar quantidades — ${baseNome}`;
    const hint = acrescentar
      ? "<p class=\"text-muted small mb-2\">Informe apenas a quantidade a <strong>somar</strong> ao que já está lançado nesta data.</p>"
      : `<p class="text-muted small mb-2">Informe as quantidades desta coleta ${ehHoje ? "de hoje" : "na data selecionada"}.</p>`;
    const modal = await Swal.fire({
      title: titulo,
      html: `
        <div class="text-start">
          ${hint}
          <label class="form-label mb-1">Shopee</label>
          <input id="ret-shopee" type="number" min="0" class="form-control mb-2" value="0" />
          <label class="form-label mb-1">Mercado Livre / Flex</label>
          <input id="ret-ml" type="number" min="0" class="form-control mb-2" value="0" />
          <label class="form-label mb-1">Avulso</label>
          <input id="ret-avulso" type="number" min="0" class="form-control mb-2" value="0" />
          ${htmlCategoriasG(categoriasG)}
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: acrescentar ? "Acrescentar" : "Registrar",
      cancelButtonText: "Cancelar",
      focusConfirm: false,
      preConfirm: () => {
        const shopee = parseInt(String(document.getElementById("ret-shopee")?.value || "0"), 10) || 0;
        const mercado_livre = parseInt(String(document.getElementById("ret-ml")?.value || "0"), 10) || 0;
        const avulso = parseInt(String(document.getElementById("ret-avulso")?.value || "0"), 10) || 0;
        if (shopee < 0 || mercado_livre < 0 || avulso < 0) {
          Swal.showValidationMessage("Quantidades não podem ser negativas.");
          return null;
        }
        if (shopee + mercado_livre + avulso <= 0) {
          Swal.showValidationMessage("Informe ao menos uma quantidade.");
          return null;
        }
        let g_categorias;
        try {
          g_categorias = lerCategoriasG();
        } catch (err) {
          Swal.showValidationMessage(err.message);
          return null;
        }
        const somaG = (s) => g_categorias.reduce((t, c) => t + c[s], 0);
        const excedido = [
          ["Shopee", somaG("shopee"), shopee],
          ["Mercado Livre", somaG("ml"), mercado_livre],
          ["Avulso", somaG("avulso"), avulso],
        ].find(([, g, total]) => g > total);
        if (excedido) {
          Swal.showValidationMessage(`${excedido[0]}: ${excedido[1]} pacotes grandes, mas só ${excedido[2]} no total.`);
          return null;
        }
        return { shopee, mercado_livre, avulso, g_categorias };
      },
    });
    if (!modal.isConfirmed || !modal.value) return;

    const body = {
      base_id: Number(baseId),
      data_operacao: dataOp,
      shopee: modal.value.shopee,
      mercado_livre: modal.value.mercado_livre,
      avulso: modal.value.avulso,
      acrescentar: !!acrescentar,
      origem_cliente: "web",
    };
    if (modal.value.g_categorias.length) {
      body.g_categorias = modal.value.g_categorias;
      body.pacotes_g = modal.value.g_categorias.reduce((t, c) => t + c.shopee + c.ml + c.avulso, 0);
    }
    try {
      const r = await fetch(`${getBaseUrl()}/coletas/operacionais/manual`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
      });
      let data = null;
      try { data = await r.json(); } catch (_) {}
      if (!r.ok) {
        if (r.status === 409) {
          await Swal.fire({
            icon: "info",
            title: "Coleta já lançada",
            text: "Você já lançou as quantidades desta base nesta data. Para corrigir, edite o lançamento em Consultar Coletas.",
            confirmButtonText: "Entendi",
          });
          return;
        }
        const detail = data?.detail;
        const msg = (typeof detail === "string")
          ? detail
          : (detail?.mensagem || detail?.message || data?.mensagem || `Falha ao lançar (${r.status}).`);
        toast(msg, false);
        return;
      }
      toast(acrescentar ? "Quantidades acrescentadas." : "Coleta registrada.", true);
      BASE_ATUAL = baseNome;
      if (ehHoje) {
        await recarregarSeletorBasesHoje();
      } else {
        DATA_OPERACAO = dataOp;
        atualizarBannerRetroativo();
      }
      await atualizarResumoBaseSelecionada(baseNome);
    } catch (err) {
      toast(err?.message || "Erro ao lançar coleta manual.", false);
    }
  }

  let CONFIG_COLETA = null;

  function modoColetaAtual() {
    return CONFIG_COLETA?.modo_operacao || window.__USER__?.modo_operacao || window.MODO_OPERACAO || "codigo";
  }

  function coletaPermiteLeitura() {
    if (CONFIG_COLETA && typeof CONFIG_COLETA.permite_leitura === "boolean") return CONFIG_COLETA.permite_leitura;
    return ["codigo", "ambos"].includes(modoColetaAtual());
  }

  function coletaPermiteManual() {
    if (CONFIG_COLETA && typeof CONFIG_COLETA.permite_manual === "boolean") return CONFIG_COLETA.permite_manual;
    return ["coleta_manual", "ambos"].includes(modoColetaAtual());
  }

  function aplicarModoColetaNaTela() {
    const leitura = coletaPermiteLeitura();
    const manual = coletaPermiteManual();
    qs("#btnInformarQuantidades")?.classList.toggle("d-none", !manual);
    ["#colCodigoLeitura", "#btnRegistrar", "#btnIrParaLote", "#btnLancarAvulso", "#btnModoMonitor"].forEach((sel) => {
      const el = qs(sel);
      if (el && !leitura) el.classList.add("d-none");
    });
  }

  async function carregarConfigColeta() {
    aplicarModoColetaNaTela();
    try {
      const r = await fetch(`${getBaseUrl()}/coletas/operacionais/config`, {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (r.ok) CONFIG_COLETA = await r.json();
    } catch (_) {}
    aplicarModoColetaNaTela();
  }

  carregarConfigColeta();

  qs("#btnInformarQuantidades")?.addEventListener("click", async (e) => {
    e.preventDefault();
    if (!BASE_ATUAL) {
      toast(
        typeof window.ownerTerm === "function"
          ? window.ownerTerm("selecione_base_antes_registrar")
          : "Selecione a base antes de informar as quantidades.",
        false
      );
      return;
    }
    const item = itemSeletorPorNome(BASE_ATUAL);
    const baseId = item && item.id_base != null ? Number(item.id_base) : null;
    if (!baseId) {
      toast("Não foi possível identificar a base selecionada.", false);
      return;
    }
    await abrirModalQuantidades({
      dataOp: dataOperacaoAtual(),
      baseId,
      baseNome: BASE_ATUAL,
      acrescentar: isModoRetroativo() && Number(TOTAIS_BASE_DIA?.total) > 0,
    });
  });

  async function escolherModoRetroativo({ dataOp, baseId, baseNome, totalExistente }) {
    const permiteLeitura = coletaPermiteLeitura();
    const permiteManual = coletaPermiteManual();
    const acrescentar = totalExistente > 0;

    if (permiteLeitura && !permiteManual) {
      await ativarModoRetroativoLeitura(dataOp, baseNome, baseId);
      return;
    }
    if (!permiteLeitura && permiteManual) {
      await abrirModalQuantidades({ dataOp, baseId, baseNome, acrescentar });
      return;
    }

    const escolha = await Swal.fire({
      title: acrescentar ? "Como deseja acrescentar?" : "Como deseja registrar?",
      text: acrescentar
        ? `Já há ${totalExistente} pacote(s) em ${baseNome} nesta data.`
        : `Nenhum lançamento em ${baseNome} nesta data.`,
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: "Leitura / câmera",
      denyButtonText: "Manual (quantidades)",
      cancelButtonText: "Cancelar",
    });
    if (escolha.isConfirmed) {
      await ativarModoRetroativoLeitura(dataOp, baseNome, baseId);
    } else if (escolha.isDenied) {
      await abrirModalQuantidades({ dataOp, baseId, baseNome, acrescentar });
    }
  }

  async function abrirFluxoLancamentoRetroativo() {
    if (!podeLancamentoRetroativo()) {
      toast("Somente admin ou operador pode lançar em outra data.", false);
      return;
    }
    if (typeof Swal === "undefined") {
      toast("Não foi possível abrir o formulário.", false);
      return;
    }

    const basesOpts = (BASE_PICKER_STATE.list || [])
      .map((item) => `<option value="${escAttr(item.nome)}" data-id="${item.id_base != null ? item.id_base : ""}">${escAttr(item.nome)}</option>`)
      .join("");
    if (!basesOpts) {
      toast(typeof window.ownerTerm === "function" ? window.ownerTerm("nenhuma_base_ativa") : "Nenhuma base disponível.", false);
      return;
    }

    const maxData = ontemOperacaoLocal();
    const modal = await Swal.fire({
      title: "Lançar em outra data",
      html: `
        <div class="text-start">
          <label class="form-label mb-1" for="ret-data">Data</label>
          <input id="ret-data" type="date" class="form-control mb-3" max="${maxData}" value="${maxData}" />
          <label class="form-label mb-1" for="ret-base">Base</label>
          <select id="ret-base" class="form-select">
            <option value="">Selecione...</option>
            ${basesOpts}
          </select>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: "Continuar",
      cancelButtonText: "Cancelar",
      focusConfirm: false,
      preConfirm: () => {
        const data = String(document.getElementById("ret-data")?.value || "").trim();
        const baseSel = document.getElementById("ret-base");
        const baseNome = String(baseSel?.value || "").trim();
        const baseId = baseSel?.selectedOptions?.[0]?.getAttribute("data-id") || "";
        if (!data) {
          Swal.showValidationMessage("Informe a data.");
          return null;
        }
        if (data >= hojeBR()) {
          Swal.showValidationMessage("Use uma data anterior a hoje. O dia atual já está na leitura normal.");
          return null;
        }
        if (!baseNome) {
          Swal.showValidationMessage("Selecione a base.");
          return null;
        }
        if (!baseId) {
          Swal.showValidationMessage("Base sem identificador. Atualize a página e tente novamente.");
          return null;
        }
        return { data, baseNome, baseId: Number(baseId) };
      },
    });
    if (!modal.isConfirmed || !modal.value) return;

    const { data: dataOp, baseNome, baseId } = modal.value;
    let resumo;
    try {
      const r = await fetch(
        `${getBaseUrl()}/coletas/operacionais/bases/${encodeURIComponent(baseId)}/resumo?data_operacao=${encodeURIComponent(dataOp)}`,
        { credentials: "include", headers: { Accept: "application/json" } }
      );
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        const detail = data?.detail;
        toast(typeof detail === "string" ? detail : `Falha ao consultar a data (${r.status}).`, false);
        return;
      }
      resumo = data;
    } catch (err) {
      toast(err?.message || "Falha ao consultar quantidades da data.", false);
      return;
    }

    const total = Number(resumo?.total) || 0;
    const baseRaw =
      (BASE_PICKER_STATE.list || []).map((i) => i.raw).find((b) => b && Number(b.id_base) === Number(baseId)) || null;
    if (baseRaw && !baseProgramadaNoDia(baseRaw, dataOp)) {
      toast(MSG_FORA_AGENDA, false);
      return;
    }
    if (total > 0) {
      const confirma = await Swal.fire({
        title: "Já existe quantidade lançada",
        html: `<p>Em <strong>${baseNome}</strong> na data selecionada já há <strong>${total}</strong> pacote(s).</p>
               <p class="mb-0">Deseja acrescentar mais?</p>`,
        icon: "question",
        showCancelButton: true,
        confirmButtonText: "Sim, acrescentar",
        cancelButtonText: "Não",
      });
      if (!confirma.isConfirmed) return;
    }

    await escolherModoRetroativo({ dataOp, baseId, baseNome, totalExistente: total });
  }

  qs("#btnLancamentoRetroativo")?.addEventListener("click", (e) => {
    e.preventDefault();
    abrirFluxoLancamentoRetroativo();
  });

  qs("#btnSairRetroativo")?.addEventListener("click", async (e) => {
    e.preventDefault();
    DATA_OPERACAO = null;
    atualizarBannerRetroativo();
    try {
      await recarregarSeletorBasesHoje();
    } catch (_) {}
    if (BASE_ATUAL) await atualizarResumoBaseSelecionada(BASE_ATUAL);
    toast("Voltou ao dia de hoje.", true);
  });

  async function recarregarSeletorBasesHoje(opts) {
    const expandStatus = opts && opts.expandStatus ? String(opts.expandStatus) : null;
    const dia = dataOperacaoAtual() || hojeOperacaoLocal();
    try {
      const situacao = await carregarSituacaoColetas(dia);
      if (situacao && Array.isArray(situacao.itens)) {
        const basesRaw = (BASE_PICKER_STATE.list || []).map((i) => i.raw).filter(Boolean);
        let list = basesParaSeletorColeta(basesRaw, situacao.itens, dia);
        list = aplicarStickyImportNaLista(list, dia);
        if (list.length) {
          montarSeletorBases(qs("#selBase"), list, { comGrupos: true, placeholder: "Selecione..." });
          if (expandStatus) {
            BASE_PICKER_STATE.expanded[expandStatus] = true;
            renderBasePickerPanel(qs("#selBase"));
          }
          const sticky = IMPORT_STATUS_STICKY;
          if (sticky && sticky.dia === String(dia).slice(0, 10) && sticky.status) {
            BASE_PICKER_STATE.expanded[sticky.status] = true;
            renderBasePickerPanel(qs("#selBase"));
          }
        }
      }
    } catch (err) {
      console.warn("Falha ao recarregar situação das bases.", err);
    }
  }

  function aplicarStatusBaseNoSeletor(nomeBase, status, totais) {
    const alvo = String(nomeBase || "").trim();
    if (!alvo) return;
    const st = statusColetaNormalizado(status || "pendente");
    const list = Array.isArray(BASE_PICKER_STATE.list) ? BASE_PICKER_STATE.list : [];
    const next = list.map((item) => {
      if (item.nome !== alvo) return item;
      return {
        ...item,
        statusSeletor: st,
        totais: totais
          ? {
              total: Number(totais.total) || 0,
              shopee: Number(totais.shopee) || 0,
              mercado_livre: Number(totais.mercado_livre) || 0,
              avulso: Number(totais.avulso) || 0,
            }
          : item.totais,
      };
    });
    if (!next.length) return;
    const sel = qs("#selBase");
    const valor = sel?.value || alvo;
    BASE_PICKER_STATE.list = next;
    BASE_PICKER_STATE.comGrupos = true;
    BASE_PICKER_STATE.expanded = {
      ...BASE_PICKER_STATE.expanded,
      [st]: true,
    };
    syncSelectOptionsFromList(sel, next, "Selecione...");
    if (sel && valor) sel.value = valor;
    atualizarLabelPickerBase(sel);
    renderBasePickerPanel(sel);
  }

  qs("#btnMarcarSemVolume")?.addEventListener("click", async (e) => {
    e.preventDefault();
    const role = Number(window.__USER__?.role);
    if (![0, 1, 2].includes(role)) {
      toast("Somente root, admin ou operador pode marcar sem volume.", false);
      return;
    }
    if (!BASE_ATUAL) {
      toast(
        typeof window.ownerTerm === "function"
          ? window.ownerTerm("selecione_base_antes_registrar")
          : "Selecione a base antes de marcar sem volume.",
        false
      );
      return;
    }
    const item = itemSeletorPorNome(BASE_ATUAL);
    const baseId = item && item.id_base != null ? Number(item.id_base) : null;
    if (!baseId) {
      toast("Não foi possível identificar a base selecionada.", false);
      return;
    }
    if (item && item.statusSeletor === "sem_volume") {
      toast("Esta base já está marcada como sem volume.", true);
      return;
    }
    const totalConhecido = Math.max(
      Number(item?.totais?.total) || 0,
      Number(TOTAIS_BASE_DIA?.total) || 0,
      Number(contarTotaisLocais()?.total) || 0
    );
    const statusComVolume =
      item &&
      (item.statusSeletor === "coletado" || item.statusSeletor === "em_coleta") &&
      totalConhecido > 0;
    if (totalConhecido > 0 || statusComVolume) {
      toast("Esta base já possui pacotes coletados neste dia. Não é possível marcar sem volume.", false);
      return;
    }
    if (typeof Swal === "undefined") {
      toast("Não foi possível abrir a confirmação.", false);
      return;
    }
    const entidade =
      typeof window.ownerTerm === "function" ? window.ownerTerm("base_lower") : "base";
    const confirmacao = await Swal.fire({
      title: "Marcar sem volume",
      text: `Confirma que não houve coleta nesta ${entidade} hoje?`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Confirmar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#6c757d",
    });
    if (!confirmacao.isConfirmed) return;

    const btn = qs("#btnMarcarSemVolume");
    if (btn) btn.disabled = true;
    try {
      const r = await fetch(`${getBaseUrl()}/coletas/operacionais/manual`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          base_id: baseId,
          data_operacao: dataOperacaoAtual(),
          shopee: 0,
          mercado_livre: 0,
          avulso: 0,
          sem_volume: true,
          origem_cliente: "web",
        }),
      });
      let data = null;
      try {
        data = await r.json();
      } catch (_) {}
      if (!r.ok) {
        const detail = data?.detail;
        const msg =
          typeof detail === "string"
            ? detail
            : detail?.mensagem || detail?.message || data?.mensagem || `Falha ao marcar (${r.status}).`;
        toast(msg, false);
        return;
      }
      toast("Base marcada como sem volume.", true);
      await recarregarSeletorBasesHoje();
      await atualizarResumoBaseSelecionada(BASE_ATUAL);
    } catch (err) {
      toast(err?.message || "Erro ao marcar sem volume.", false);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  qs("#btnLancarAvulso")?.addEventListener("click", async (e) => {
    e.preventDefault();
    if (!BASE_ATUAL) {
      toast(typeof window.ownerTerm === "function" ? window.ownerTerm("selecione_base_antes_registrar") : "Selecione a base antes de lançar avulso.", false);
      return;
    }
    if (typeof Swal === "undefined") {
      toast("Não foi possível abrir o formulário de avulso.", false);
      return;
    }

    const roleUser = Number(window.__USER__?.role);
    const isStaff = [0, 1, 2, 3].includes(roleUser);
    const exigeFoto = !!(window.__USER__?.avulso_exige_foto);
    const mostrarFoto = exigeFoto || isStaff;
    const fotoFieldHtml = mostrarFoto
      ? `
          <label class="form-label mb-1" for="avulso-foto">Imagem ${exigeFoto ? '<span class="text-danger">*</span>' : '<span class="text-muted">(opcional)</span>'}</label>
          <input id="avulso-foto" type="file" accept="image/*" capture="environment" class="form-control mb-1" />
          ${exigeFoto ? '<div class="form-text">Foto obrigatória ao lançar avulso.</div>' : ""}
        `
      : "";

    let camposCfg = [];
    try {
      const schRes = await fetch(`${getBaseUrl()}/configuracoes/campos-avulso/schema?contexto=COLETA_AVULSO`, {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (schRes.ok) {
        const schData = await schRes.json();
        if (Array.isArray(schData?.campos)) camposCfg = schData.campos;
      }
    } catch (_) {}
    const camposHtml = (camposCfg || []).map((c) => {
      const req = c.obrigatorio ? ' <span class="text-danger">*</span>' : "";
      const id = `avulso-campo-${c.chave}`;
      if (c.tipo === "lista") {
        const opts = (c.opcoes || []).map((o) => `<option value="${String(o).replace(/"/g, "&quot;")}">${o}</option>`).join("");
        return `<label class="form-label mb-1" for="${id}">${c.label}${req}</label>
          <select id="${id}" class="form-select mb-3"><option value="">Selecione</option>${opts}</select>`;
      }
      const inputType = c.tipo === "numero" ? "number" : (c.tipo === "telefone" ? "tel" : "text");
      const ph = String(c.placeholder || "").replace(/"/g, "&quot;");
      const hint = c.tipo_hint ? `<div class="form-text mb-3">${c.tipo_hint}</div>` : '<div class="mb-3"></div>';
      return `<label class="form-label mb-1" for="${id}">${c.label}${req}</label>
        <input id="${id}" type="${inputType}" class="form-control" placeholder="${ph}" />
        ${hint}`;
    }).join("");

    const usarLegado = !camposCfg.length;
    const identificacaoHtml = usarLegado
      ? `
          <label class="form-label mb-1" for="avulso-identificacao">Identificação</label>
          <input id="avulso-identificacao" class="form-control mb-3" maxlength="32" placeholder="Ex.: Cliente João" />
        `
      : "";
    const quantidadeHtml = usarLegado
      ? `
          <label class="form-label mb-1" for="avulso-quantidade">Quantidade</label>
          <input id="avulso-quantidade" type="number" min="1" max="50" step="1" class="form-control ${mostrarFoto ? "mb-3" : ""}" value="1" />
        `
      : "";

    const modal = await Swal.fire({
      title: "Lançar Avulso (coleta)",
      html: `
        <div class="text-start">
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
      preConfirm: () => {
        const identificacaoVal = usarLegado
          ? String(document.getElementById("avulso-identificacao")?.value || "").trim().slice(0, 32)
          : "";
        const quantidadeVal = usarLegado
          ? parseInt(String(document.getElementById("avulso-quantidade")?.value || "1").trim(), 10)
          : 1;
        const fotoEl = document.getElementById("avulso-foto");
        const fotoFile = fotoEl && fotoEl.files && fotoEl.files[0] ? fotoEl.files[0] : null;
        const campos = {};
        for (const c of camposCfg) {
          const el = document.getElementById(`avulso-campo-${c.chave}`);
          const v = String(el?.value || "").trim();
          if (v) campos[c.chave] = v;
          if (c.obrigatorio && !v) {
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
          Swal.showValidationMessage("Foto obrigatória para este usuário.");
          return null;
        }
        return { identificacao: identificacaoVal, quantidade: quantidadeVal, fotoFile, campos };
      },
    });
    if (!modal.isConfirmed || !modal.value) return;

    let fotoPayload = {};
    if (modal.value.fotoFile) {
      try {
        fotoPayload = await uploadAvulsoPhotoColeta(modal.value.fotoFile);
      } catch (uploadErr) {
        toast(uploadErr?.message || "Erro ao enviar foto.", false);
        return;
      }
    }

    const body = {
      base: BASE_ATUAL,
      identificacao: modal.value.identificacao || null,
      quantidade: modal.value.quantidade,
    };
    if (modal.value.campos && Object.keys(modal.value.campos).length) body.campos = modal.value.campos;
    if (fotoPayload.foto_object_key) body.foto_object_key = fotoPayload.foto_object_key;
    if (fotoPayload.photo_id) body.photo_id = fotoPayload.photo_id;
    if (isModoRetroativo()) body.data_operacao = dataOperacaoAtual();

    try {
      const r = await fetch(`${getBaseUrl()}/coletas/lancar-avulso`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
      });
      let data = null;
      try { data = await r.json(); } catch (_) {}
      if (!r.ok) {
        const detail = data?.detail;
        const msg = (detail && typeof detail === "object" && detail.message)
          ? detail.message
          : (typeof detail === "string" ? detail : (data?.mensagem || "Falha ao lançar avulso."));
        toast(msg, false);
        Sound.play("err");
        return;
      }
      toast(data?.mensagem || `${data?.quantidade_criada || modal.value.quantidade} avulso(s) lançado(s).`, true);
      Sound.play("ok");
      await atualizarResumoBaseSelecionada(BASE_ATUAL);
    } catch (err) {
      toast(err?.message || "Erro ao lançar avulso.", false);
      Sound.play("err");
    }
  });

  // 🔄 Botão agora é "Reenviar Pendentes"
  const btnReenvio = qs("#btnIrParaLote");
  if (btnReenvio) {
    btnReenvio.innerHTML = '<i class="ri-refresh-line"></i> Reenviar Pendentes';
    btnReenvio.addEventListener("click", reenviarPendentes);
  }

  qs("#tbody-coletas")?.addEventListener("click", async e => {
    const checkG = e.target.closest(".fech-check-g-pendente");
    if (checkG && checkG.type === "checkbox") {
      const cod = checkG.getAttribute("data-codigo");
      const item = COLETAS.find(c => c.codigo === cod);
      if (item) {
        item.is_grande = checkG.checked;
        renderTabela();
      }
      return;
    }
    const btnToggleG = e.target.closest("[data-toggle-g]");
    if (btnToggleG) {
      const idSaida = btnToggleG.getAttribute("data-toggle-g");
      const current = btnToggleG.getAttribute("data-g") === "1";
      if (!idSaida || !canEditG()) return;
      btnToggleG.disabled = true;
      try {
        const baseUrl = getBaseUrl();
        const r = await fetch(baseUrl + "/saidas/" + idSaida, {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_grande: !current })
        });
        if (r.ok) {
          const item = COLETAS.find(c => c.id_saida == idSaida);
          if (item) item.is_grande = !current;
          renderTabela();
        } else {
          const err = await r.json().catch(() => ({}));
          toast(err?.detail || "Erro ao atualizar G.", false);
        }
      } catch (err) {
        toast("Erro de rede.", false);
      } finally {
        btnToggleG.disabled = false;
      }
      return;
    }
    const btn = e.target.closest("[data-remove]");
    if (!btn) return;
    const cod = btn.dataset.remove;
    const item = COLETAS.find((c) => c.codigo === cod);
    // Já gravado: usa a regra unificada da API. Pendente local: só tira da lista.
    if (item?.id_saida && item.status === "enviado") {
      await removerLeituraColetaPorId(item.id_saida, cod);
      return;
    }
    COLETAS = COLETAS.filter(c => c.codigo !== cod);
    renderTabela();
  });

  qs("#btnRemoverPorLeitura")?.addEventListener("click", (e) => {
    e.preventDefault();
    setModoRemoverLeitura(!modoRemoverLeitura);
    qs("#codigo")?.focus();
  });

  // Modo Monitor: estado inicial e botão
  const padraoEl = qs("#modo-padrao");
  const monitorEl = qs("#modo-monitor");
  const btnModo = qs("#btnModoMonitor");
  if (padraoEl) padraoEl.classList.toggle("d-none", modoMonitor);
  if (monitorEl) monitorEl.classList.toggle("d-none", !modoMonitor);
  if (btnModo) {
    btnModo.classList.toggle("btn-outline-primary", !modoMonitor);
    btnModo.classList.toggle("btn-primary", modoMonitor);
    btnModo.title = modoMonitor ? "Voltar para tela padrão (ideal para mobile/câmera)" : "Alternar para tela com contadores em destaque (ideal para scanner no PC)";
    const btnModoText = qs("#btnModoMonitorText");
    if (btnModoText) btnModoText.textContent = modoMonitor ? "Modo Padrão" : "Modo Monitor";
    const iconModo = btnModo.querySelector("i");
    if (iconModo) iconModo.className = modoMonitor ? "ri-smartphone-line me-1" : "ri-tv-line me-1";
    btnModo.addEventListener("click", alternarModoColetas);
  }
  atualizarVistaMonitor();

  renderTabela();
  atualizarResumo();
});

function registrarLeituraAuto({ codigo = null, origemForcada = null } = {}) {
  const origem =
    origemForcada ||
    (codigo !== null ? "camera" : "teclado");

  // 🔹 se veio código direto, injeta no input (mantém UX atual)
  if (codigo !== null && qs("#codigo")) {
    qs("#codigo").value = codigo;
  }

  // 🔹 sempre passa pelo fluxo novo (com log)
  return registrarCodigoComLog(origem);
}


/* ======= Coleta — Scanner híbrido (BarcodeDetector + ZXing) ======= */
(function coletaScannerIntegrado() {
  const btnScan = document.getElementById("btnScan");
  const inputCodigo = document.getElementById("codigo");
  if (!btnScan) return;

  const contadorEl = document.getElementById("scan-packages-count");
  const hud = document.getElementById("scanFSMsg");
  const overlay = document.getElementById("scanFS");
  const video = document.getElementById("scanFSVideo");
  const closeBtn = document.getElementById("scanCloseBtn");

  let totalLidos = 0;
  let scanLocked = false;
  let stream = null;
  let interval = null;

  // ---------- Atualiza contador ----------
  function atualizarContador() {
    contadorEl.textContent = `${totalLidos} ${totalLidos === 1 ? "Pacote Lido" : "Pacotes Lidos"}`;
  }

  // ---------- HUD ----------
  function showMsg(tipo, msg) {
    hud.textContent = msg;
    hud.classList.remove("info", "warning", "danger", "show");
    hud.classList.add(tipo === "erro" ? "danger" : tipo === "alerta" ? "warning" : "info", "show");
    clearTimeout(hud._t);
    hud._t = setTimeout(() => hud.classList.remove("show"), tipo === "erro" ? 3000 : 2000);
  }

  // ---------- Fechar scanner ----------
  function stopScanner() {
    if (interval) clearInterval(interval);
    if (stream) {
      try { stream.getTracks().forEach(t => t.stop()); } catch (_) {}
    }
    stream = null;
    scanLocked = false;
    overlay.classList.remove("show");
    overlay.style.display = "none";
    document.body.style.overflow = "";
  }

  // ---------- Inicializa leitor ----------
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
    } catch (err) {
      showMsg("erro", "Câmera não disponível");
      document.body.style.overflow = "";
      return;
    }

    // --- tenta BarcodeDetector ---
    if ("BarcodeDetector" in window) {
      try {
        const detector = new BarcodeDetector({
          formats: ["qr_code", "ean_13", "code_128", "code_39", "itf", "upc_a", "upc_e"]
        });

        interval = setInterval(async () => {
          if (scanLocked) return;
          try {
            const barcodes = await detector.detect(video);
            if (!barcodes.length) return;
            const code = barcodes[0].rawValue || "";
            if (inputCodigo) inputCodigo.value = code;
const res = await registrarLeituraAuto({ codigo: code });
if (res?.resultado === "remocao_ok") {
  showMsg("info", "Removido");
} else if (res?.sucesso) {
  totalLidos++;
  atualizarContador();
  showMsg("info", `Registrado ✓ (${totalLidos})`);
} else if (res?.resultado === "duplicado_ou_invalido" || res?.resultado === "remocao") {
  showMsg("alerta", res?.resultado === "remocao" ? "Não removido" : "Duplicado/Inválido");
}

          } catch (e) {
            console.warn("Erro ao detectar código:", e);
          }
        }, 100);

        // Listener botão fechar
        if (closeBtn) closeBtn.onclick = () => stopScanner();
        return;
      } catch (e) {
        console.warn("BarcodeDetector não disponível, fallback ZXing...");
      }
    }

    // --- fallback ZXing ---
    if (window.ZXingBrowser) {
      const reader = new ZXingBrowser.BrowserMultiFormatReader();
      try {
        await reader.decodeFromVideoDevice(null, video, (result, err) => {
  if (!result) return;
  const code = result.getText();
  if (inputCodigo) inputCodigo.value = code;
  registrarLeituraAuto({ codigo: result.getText() }).then((res) => {
  if (res?.resultado === "remocao_ok") {
    showMsg("info", "Removido");
  } else if (res?.sucesso) {
    totalLidos++;
    atualizarContador();
    showMsg("info", `Registrado ✓ (${totalLidos})`);
  } else if (res?.resultado === "duplicado_ou_invalido" || res?.resultado === "remocao") {
    showMsg("alerta", res?.resultado === "remocao" ? "Não removido" : "Duplicado/Inválido");
  }
});

});

      } catch (err) {
        console.error("Erro ZXing fallback:", err);
        showMsg("erro", "Leitor não suportado neste dispositivo.");
      }
    } else {
      showMsg("erro", "Leitor não suportado neste dispositivo.");
    }

    // Listener botão fechar
    if (closeBtn) closeBtn.onclick = () => stopScanner();
  }

     // ---------- Processa leitura ----------
  function processarCodigo(text) {
    const codigo = String(text || "").trim();
    if (!codigo || scanLocked) return;
    scanLocked = true;

    if (inputCodigo) inputCodigo.value = codigo;

    const parsed = classifyCodigo(codigo);
    if (!parsed.ok) {
      showMsg("erro", "Código inválido");
      Sound.play("error");
      scanLocked = false;
      return;
    }

    const baseSel = qs("#selBase")?.value;
    if (!baseSel) {
      showMsg("alerta", typeof window.ownerTerm === "function" ? window.ownerTerm("selecione_a_base_toast") : "Selecione a base");
      Sound.play("warn");
      scanLocked = false;
      return;
    }

    
const duplicado = COLETAS.some(c => c.codigo === parsed.codigo);
if (duplicado) {
  // NÃO registra linha duplicada (não polui a tela)
  showMsg("alerta", "Duplicado");
  Sound.play("warn");
  if (inputCodigo) inputCodigo.value = "";
  renderTabela();
  setTimeout(() => (scanLocked = false), 180);
  return;
}

      const novoItem = {
        base: baseSel,
        codigo: parsed.codigo,
        servico: parsed.servico,
        status: "pendente",
        tentativas: 0,
        data: dataOperacaoAtual(),
        qr_payload_raw: parsed.qr_payload_raw || undefined
      };

      COLETAS.push(novoItem);
      if (!TOTAIS_BASE_DIA) {
        TOTAIS_BASE_DIA = { total: 0, shopee: 0, mercado_livre: 0, avulso: 0 };
      }
      ajustarTotaisDiaPorServico(novoItem.servico, 1);
      atualizarResumo();
      totalLidos++;
      atualizarContador();
      showMsg("info", `Registrado ✓ (${totalLidos})`);
      Sound.play("ok");

      const entId = qs("#selEntregador")?.value || null;
      enviarColetaUnica(novoItem, entId);

    if (inputCodigo) inputCodigo.value = "";
    renderTabela();

    setTimeout(() => (scanLocked = false), 180);
  }

  /* ============================================================
      SISTEMA DE INATIVIDADE — Reset automático da base
     ============================================================ */
  const TEMPO_INATIVIDADE_MS = 3 * 60 * 1000; // 3 minutos
  let inatividadeTimer = null;

  function reiniciarInatividade() {
    if (inatividadeTimer) clearTimeout(inatividadeTimer);

    inatividadeTimer = setTimeout(() => {
      const sel = qs("#selBase");
      if (!sel) return;

      if (sel.value !== "") {
        sel.value = "";
        BASE_ATUAL = null;
        STORAGE_KEY = null;
        TOTAIS_BASE_DIA = null;
        setResumoTitulo("Resumo do dia", "Selecione uma base para ver o total");
        atualizarResumo();
        atualizarLabelPickerBase(sel);
        renderBasePickerPanel(sel);
        setBasePickerOpen(false);

        toast(typeof window.ownerTerm === "function" ? window.ownerTerm("selecione_base_inatividade") : "Selecione a base novamente (inatividade).", false);
        console.warn("⏳ Base resetada por inatividade");
      }
    }, TEMPO_INATIVIDADE_MS);
  }

  // 🔄 Atividade geral reinicia o timer
  document.addEventListener("click", reiniciarInatividade);
  document.addEventListener("keydown", reiniciarInatividade);

  // 🔄 Reinicia timer ao trocar a base
  const selBaseEl = qs("#selBase");
  if (selBaseEl) {
    selBaseEl.addEventListener("change", reiniciarInatividade);
  }

  // 🔄 Reinicia timer no registrar manual
  const OLD_registrarCodigo = registrarCodigo;
  registrarCodigo = function () {
    reiniciarInatividade();
    return OLD_registrarCodigo();
  };

  // 🔥 Integração REAL com scanner (processarCodigo dentro da IIFE)
  const originalProcessarCodigo = processarCodigo;
  processarCodigo = function (text) {
    reiniciarInatividade();
    return originalProcessarCodigo(text);
  };

  // ---------- Botão abrir câmera ----------
  const newBtn = btnScan.cloneNode(true);
  btnScan.parentNode.replaceChild(newBtn, btnScan);
  newBtn.addEventListener("click", (ev) => {
    ev.preventDefault();
    startScanner();
  });

  // ---------- Botão voltar fecha overlay ----------
  const back = document.getElementById("scanFSBack");
  back?.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    stopScanner();
  });

  window.addEventListener("beforeunload", stopScanner);
  // ---------- Importar arquivo de coleta (CSV/XLSX) ----------
  let IMPORT_COLETA_PREVIEW = null;
  let IMPORT_COLETA_PREVIEW_FILTRO = "todas";
  let IMPORT_COLETA_ANALYZE_GEN = 0;
  let IMPORT_COLETA_CONFIRM_GEN = 0;
  let IMPORT_COLETA_GEO_RUNNING = false;
  let IMPORT_COLETA_GEO_GEN = 0;

  function friendlyImportColetaError(err, fallback) {
    const fb = fallback || "Falha na importação. Tente novamente.";
    let msg = "";
    if (typeof err === "string") msg = err;
    else if (err && typeof err.message === "string") msg = err.message;
    msg = String(msg || "").trim();
    if (!msg || msg === "[object Object]") return fb;
    const lower = msg.toLowerCase();
    if (lower === "network error" || lower.includes("network error") || lower.includes("failed to fetch")) {
      return "A conexão falhou. Tente novamente.";
    }
    if (lower.includes("timeout") || lower.includes("timed out") || lower.includes("demorou demais")) {
      return lower.includes("demorou demais") ? msg : "A operação demorou demais. Tente novamente.";
    }
    return msg;
  }

  function setImportColetaConfirmProgress(ativo, done, total) {
    const wrap = qs("#import-coleta-confirm-progress");
    const txt = qs("#import-coleta-confirm-progress-txt");
    const bar = qs("#import-coleta-confirm-bar");
    wrap?.classList.toggle("d-none", !ativo);
    if (!ativo) {
      if (txt) txt.textContent = "0/0";
      if (bar) {
        bar.style.width = "0%";
        bar.setAttribute("aria-valuenow", "0");
        bar.dataset.maxPct = "0";
      }
      return;
    }
    const t = Math.max(0, Number(total) || 0);
    const d = Math.max(0, Number(done) || 0);
    if (txt) txt.textContent = t > 0 ? `${d}/${t}` : "Preparando…";
    const pctRaw = t > 0 ? Math.min(100, Math.round((d / t) * 100)) : 0;
    const prev = Number(bar?.dataset?.maxPct || 0);
    const pct = Math.max(prev, pctRaw);
    if (bar) {
      bar.dataset.maxPct = String(pct);
      bar.style.width = `${pct}%`;
      bar.setAttribute("aria-valuenow", String(pct));
    }
  }

  function importColetaModal() {
    const el = qs("#modalImportColeta");
    return el && window.bootstrap ? bootstrap.Modal.getOrCreateInstance(el) : null;
  }

  function bumpImportColetaGeoGen() {
    IMPORT_COLETA_GEO_GEN += 1;
    return IMPORT_COLETA_GEO_GEN;
  }

  function resetImportColetaGeoUi() {
    bumpImportColetaGeoGen();
    IMPORT_COLETA_GEO_RUNNING = false;
    qs("#import-coleta-geo-block")?.classList.add("d-none");
    qs("#import-coleta-geo-progress")?.classList.add("d-none");
    qs("#import-coleta-geo-done")?.classList.add("d-none");
    const bar = qs("#imp-col-geo-bar");
    if (bar) bar.style.width = "0%";
    const txt = qs("#imp-col-geo-txt");
    if (txt) txt.textContent = "0/0";
    qs("#imp-col-res-geo") && (qs("#imp-col-res-geo").textContent = "0");
    qs("#imp-col-res-geofail") && (qs("#imp-col-res-geofail").textContent = "0");
  }

  function setImportColetaStep(step) {
    qs("#import-coleta-step-file")?.classList.toggle("d-none", step !== "file");
    qs("#import-coleta-step-preview")?.classList.toggle("d-none", step !== "preview");
    qs("#import-coleta-step-result")?.classList.toggle("d-none", step !== "result");
    qs("#btnImportColetaAnalisar")?.classList.toggle("d-none", step !== "file");
    qs("#btnImportColetaConfirmar")?.classList.toggle("d-none", step !== "preview");
    qs("#btnImportColetaVoltar")?.classList.toggle("d-none", step === "file" || step === "result");
    const btnFechar = qs("#btnImportColetaFechar");
    if (btnFechar) {
      btnFechar.textContent = step === "result" ? "Pronto" : "Fechar";
      btnFechar.classList.toggle("btn-success", step === "result");
      btnFechar.classList.toggle("btn-light", step !== "result");
    }
    const btnConfirmar = qs("#btnImportColetaConfirmar");
    if (btnConfirmar && step === "preview") {
      btnConfirmar.textContent = "Confirmar";
    }
  }

  function setImportColetaLoading(ativo, texto) {
    const box = qs("#import-coleta-loading");
    const txt = qs("#import-coleta-loading-txt");
    const progWrap = qs("#import-coleta-loading-progress");
    const progTxt = qs("#import-coleta-loading-progress-txt");
    const bar = qs("#import-coleta-loading-bar");
    const fileInput = qs("#importColetaFile");
    const btnAnalisar = qs("#btnImportColetaAnalisar");
    const btnConfirmar = qs("#btnImportColetaConfirmar");
    const btnVoltar = qs("#btnImportColetaVoltar");
    box?.classList.toggle("d-none", !ativo);
    if (txt && texto) txt.textContent = texto;
    if (!ativo) {
      progWrap?.classList.add("d-none");
      progTxt?.classList.add("d-none");
      if (bar) bar.style.width = "0%";
      if (progTxt) progTxt.textContent = "0/0";
    }
    if (fileInput) fileInput.disabled = !!ativo;
    if (btnAnalisar) {
      btnAnalisar.disabled = !!ativo;
      btnAnalisar.textContent = ativo ? "Analisando…" : "Analisar arquivo";
    }
    if (btnConfirmar) {
      btnConfirmar.disabled = !!ativo;
      if (!ativo) btnConfirmar.textContent = "Confirmar";
    }
    if (btnVoltar) btnVoltar.disabled = !!ativo;
  }

  function setImportColetaProgress(done, total) {
    const progWrap = qs("#import-coleta-loading-progress");
    const progTxt = qs("#import-coleta-loading-progress-txt");
    const bar = qs("#import-coleta-loading-bar");
    const t = Math.max(0, Number(total) || 0);
    const d = Math.max(0, Number(done) || 0);
    progWrap?.classList.remove("d-none");
    progTxt?.classList.remove("d-none");
    if (progTxt) progTxt.textContent = t > 0 ? `${d}/${t}` : "Preparando…";
    const pct = t > 0 ? Math.min(100, Math.round((d / t) * 100)) : 0;
    if (bar) {
      bar.style.width = `${pct}%`;
      bar.setAttribute("aria-valuenow", String(pct));
    }
  }

  function filtrarLinhasPreview(linhas, filtro) {
    const list = Array.isArray(linhas) ? linhas : [];
    if (filtro === "gravar") {
      return list.filter((l) => l.acao === "importar" || l.acao === "adotar");
    }
    if (filtro === "erros") {
      return list.filter((l) => l.acao === "erro");
    }
    return list;
  }

  function renderImportColetaPreviewTabela() {
    const data = IMPORT_COLETA_PREVIEW || {};
    const tbody = qs("#import-coleta-preview-tbody");
    if (!tbody) return;
    const filtro = IMPORT_COLETA_PREVIEW_FILTRO || "todas";
    const linhas = filtrarLinhasPreview(data.linhas, filtro);
    const hint = qs("#import-coleta-potencial-avulso-hint");
    const nPot = Number(data.total_erro_potencial_avulso || 0);
    hint?.classList.toggle("d-none", !(filtro === "erros" && nPot > 0));
    tbody.innerHTML = linhas
      .map((l) => {
        const codigo = escAttr((l.codigo_exibicao || l.pacote || "").toString().slice(0, 40));
        const servico = escAttr(l.servico || "—");
        const motivo = escAttr(l.motivo || (l.endereco?.endereco_formatado || "—"));
        const pot =
          l.erro_tipo === "potencial_avulso"
            ? ' <span class="badge bg-warning-subtle text-warning">Potencial avulso</span>'
            : "";
        return `<tr>
          <td>${escAttr(l.linha ?? "")}</td>
          <td class="font-monospace">${codigo}</td>
          <td>${servico}</td>
          <td>${acaoBadge(l.acao)}${pot}</td>
          <td class="small">${motivo}</td>
        </tr>`;
      })
      .join("");
    if (!linhas.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-muted small">Nenhuma linha neste filtro.</td></tr>`;
    }
  }

  function setImportColetaFiltro(filtro) {
    IMPORT_COLETA_PREVIEW_FILTRO = filtro || "todas";
    qs("#import-coleta-preview-filtros")
      ?.querySelectorAll("[data-import-filtro]")
      .forEach((btn) => {
        const ativo = btn.getAttribute("data-import-filtro") === IMPORT_COLETA_PREVIEW_FILTRO;
        btn.classList.toggle("btn-primary", ativo);
        btn.classList.toggle("btn-soft-secondary", !ativo);
      });
    renderImportColetaPreviewTabela();
  }

  async function pollImportColetaPreview(jobId, analyzeGen) {
    const url = `${getBaseUrl()}/coletas/import/preview/${encodeURIComponent(jobId)}`;
    const started = Date.now();
    const maxMs = 10 * 60 * 1000;
    const stillActive = () => analyzeGen === IMPORT_COLETA_ANALYZE_GEN;
    while (Date.now() - started < maxMs) {
      if (!stillActive()) return null;
      const r = await fetch(url, { credentials: "include" });
      if (!stillActive()) return null;
      if (r.status === 401) {
        location.href = "login.html";
        return null;
      }
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        const detail = data?.detail || data?.message || "Falha ao consultar a análise.";
        throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
      }
      if (!stillActive()) return null;
      setImportColetaProgress(data.done, data.total);
      if (data.status === "done") {
        if (!data.result) {
          // Snapshot incompleto: continua o poll.
          await new Promise((resolve) => setTimeout(resolve, 300));
          continue;
        }
        return data.result;
      }
      if (data.status === "error") {
        throw new Error(data.message || "Falha ao analisar o arquivo. Analise novamente.");
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("A análise demorou demais. Analise novamente.");
  }

  function openImportColetaModal() {
    const baseNome = qs("#selBase")?.value;
    if (!baseNome) {
      toast(typeof window.ownerTerm === "function" ? window.ownerTerm("selecione_a_base") : "Selecione a base antes de importar.", false);
      return;
    }
    IMPORT_COLETA_ANALYZE_GEN += 1;
    IMPORT_COLETA_PREVIEW = null;
    IMPORT_COLETA_PREVIEW_FILTRO = "todas";
    const file = qs("#importColetaFile");
    if (file) file.value = "";
    const label = qs("#import-coleta-base-label");
    if (label) label.textContent = `Base: ${baseNome}`;
    resetImportColetaGeoUi();
    qs("#import-coleta-result-status-wrap")?.classList.add("d-none");
    const totaisEl = qs("#import-coleta-result-totais");
    if (totaisEl) totaisEl.textContent = "";
    setImportColetaLoading(false);
    setImportColetaFiltro("todas");
    setImportColetaStep("file");
    importColetaModal()?.show();
  }

  function acaoBadge(acao) {
    if (acao === "importar") return '<span class="badge bg-success-subtle text-success">Importar</span>';
    if (acao === "adotar") return '<span class="badge bg-primary-subtle text-primary">Adotar</span>';
    if (acao === "pular") return '<span class="badge bg-info-subtle text-info">Pular</span>';
    return '<span class="badge bg-danger-subtle text-danger">Erro</span>';
  }

  async function analisarImportColeta() {
    const baseNome = qs("#selBase")?.value;
    const fileInput = qs("#importColetaFile");
    const file = fileInput?.files?.[0];
    if (!baseNome) {
      toast("Selecione a base.", false);
      return;
    }
    if (!file) {
      toast("Escolha um arquivo CSV ou Excel.", false);
      return;
    }
    const analyzeGen = ++IMPORT_COLETA_ANALYZE_GEN;
    setImportColetaStep("file");
    setImportColetaLoading(true, `Analisando ${file.name}…`);
    setImportColetaProgress(0, 0);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const url = `${getBaseUrl()}/coletas/import/preview?base=${encodeURIComponent(baseNome)}`;
      const r = await fetch(url, { method: "POST", credentials: "include", body: fd });
      if (analyzeGen !== IMPORT_COLETA_ANALYZE_GEN) return;
      if (r.status === 401) {
        location.href = "login.html";
        return;
      }
      const start = await r.json().catch(() => ({}));
      if (!r.ok) {
        const detail = start?.detail || start?.message || "Falha ao analisar o arquivo.";
        throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
      }
      const jobId = start?.job_id;
      if (!jobId) throw new Error("Resposta inválida da análise. Analise novamente.");
      const data = await pollImportColetaPreview(jobId, analyzeGen);
      if (analyzeGen !== IMPORT_COLETA_ANALYZE_GEN) return;
      if (!data) return;
      IMPORT_COLETA_PREVIEW = data;
      qs("#imp-col-total").textContent = data.total_importar ?? 0;
      qs("#imp-col-flex").textContent = data.total_flex ?? 0;
      qs("#imp-col-shopee").textContent = data.total_shopee ?? 0;
      qs("#imp-col-avulso").textContent = data.total_erro_potencial_avulso ?? data.total_avulso ?? 0;
      qs("#imp-col-pular").textContent = data.total_pular ?? 0;
      qs("#imp-col-erro").textContent = data.total_erro ?? 0;
      qs("#imp-col-end-ok").textContent = data.enderecos_completos ?? 0;
      qs("#imp-col-end-parcial").textContent = data.enderecos_incompletos ?? 0;
      const nAnalisadas = Number(data.total_linhas ?? (data.linhas || []).length ?? 0);
      const nIgnoradas = Number(data.linhas_ignoradas_vazias || 0);
      qs("#imp-col-analisadas").textContent = String(nAnalisadas);
      qs("#imp-col-ignoradas").textContent = String(nIgnoradas);
      qs("#import-coleta-ignoradas-wrap")?.classList.toggle("d-none", !(nIgnoradas > 0));
      setImportColetaFiltro(Number(data.total_erro_potencial_avulso || 0) > 0 ? "erros" : "todas");
      setImportColetaLoading(false);
      setImportColetaStep("preview");
      if (!(data.total_importar > 0)) {
        qs("#btnImportColetaConfirmar")?.setAttribute("disabled", "disabled");
      } else {
        qs("#btnImportColetaConfirmar")?.removeAttribute("disabled");
      }
    } catch (err) {
      if (analyzeGen !== IMPORT_COLETA_ANALYZE_GEN) return;
      setImportColetaLoading(false);
      toast(
        friendlyImportColetaError(err, "Falha ao analisar o arquivo. Analise novamente."),
        false
      );
    }
  }

  function normalizarServicoImportacao(servico) {
    const s = String(servico || "").trim().toLowerCase();
    if (s.includes("shopee")) return "Shopee";
    if (s.includes("mercado") || s.includes("flex") || s === "ml") return "Mercado Livre";
    return "Avulso";
  }

  function aplicarItensImportadosNaSessao(baseNome, itens) {
    const list = Array.isArray(itens) ? itens : [];
    if (!list.length) return;
    const idsVistos = new Set(
      COLETAS.map((c) => Number(c.id_saida)).filter((id) => Number.isFinite(id) && id > 0)
    );
    const codigosVistos = new Set(COLETAS.map((c) => String(c.codigo || "").trim()).filter(Boolean));
    for (const it of list) {
      const id = Number(it?.id_saida);
      const codigo = String(it?.codigo || "").trim();
      const servico = normalizarServicoImportacao(it?.servico);
      if (!codigo) continue;
      if (Number.isFinite(id) && id > 0 && idsVistos.has(id)) continue;
      if (codigosVistos.has(codigo)) {
        const existente = COLETAS.find((c) => String(c.codigo || "").trim() === codigo);
        if (existente) {
          if (Number.isFinite(id) && id > 0) existente.id_saida = id;
          existente.status = "enviado";
          existente.servico = servico;
          idsVistos.add(Number(existente.id_saida) || id);
        }
        continue;
      }
      COLETAS.push({
        base: baseNome,
        codigo,
        servico,
        status: "enviado",
        tentativas: 0,
        data: dataOperacaoAtual(),
        id_saida: Number.isFinite(id) && id > 0 ? id : undefined,
        is_grande: false,
      });
      if (Number.isFinite(id) && id > 0) idsVistos.add(id);
      codigosVistos.add(codigo);
    }
    renderTabela();
  }

  async function geocodeImportLotes(ids) {
    const block = qs("#import-coleta-geo-block");
    const progress = qs("#import-coleta-geo-progress");
    const doneEl = qs("#import-coleta-geo-done");
    const bar = qs("#imp-col-geo-bar");
    const txt = qs("#imp-col-geo-txt");
    const gen = IMPORT_COLETA_GEO_GEN;
    const stillActive = () => gen === IMPORT_COLETA_GEO_GEN;
    if (!ids.length) {
      if (!stillActive()) return;
      block?.classList.add("d-none");
      progress?.classList.add("d-none");
      doneEl?.classList.add("d-none");
      qs("#imp-col-res-geo") && (qs("#imp-col-res-geo").textContent = "0");
      qs("#imp-col-res-geofail") && (qs("#imp-col-res-geofail").textContent = "0");
      IMPORT_COLETA_GEO_RUNNING = false;
      return;
    }
    IMPORT_COLETA_GEO_RUNNING = true;
    block?.classList.remove("d-none");
    progress?.classList.remove("d-none");
    doneEl?.classList.add("d-none");
    if (txt) txt.textContent = `0/${ids.length}`;
    if (bar) {
      bar.style.width = "0%";
      bar.setAttribute("aria-valuenow", "0");
    }
    qs("#imp-col-res-geo") && (qs("#imp-col-res-geo").textContent = "0");
    qs("#imp-col-res-geofail") && (qs("#imp-col-res-geofail").textContent = "0");
    let done = 0;
    let ok = 0;
    let fail = 0;
    const chunkSize = 20;
    for (let i = 0; i < ids.length; i += chunkSize) {
      if (!stillActive()) return;
      const chunk = ids.slice(i, i + chunkSize);
      try {
        const r = await fetch(`${getBaseUrl()}/coletas/import/geocode`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ id_saidas: chunk }),
        });
        if (!stillActive()) return;
        const data = await r.json().catch(() => ({}));
        if (r.ok) {
          ok += Number(data.com_coordenada || 0);
          fail += Number(data.falhas || 0);
        } else {
          fail += chunk.length;
        }
      } catch (_) {
        if (!stillActive()) return;
        fail += chunk.length;
      }
      done += chunk.length;
      if (!stillActive()) return;
      const pct = Math.round((done / ids.length) * 100);
      if (bar) {
        bar.style.width = `${pct}%`;
        bar.setAttribute("aria-valuenow", String(pct));
      }
      if (txt) txt.textContent = `${done}/${ids.length}`;
      qs("#imp-col-res-geo") && (qs("#imp-col-res-geo").textContent = String(ok));
      qs("#imp-col-res-geofail") && (qs("#imp-col-res-geofail").textContent = String(fail));
    }
    if (!stillActive()) return;
    IMPORT_COLETA_GEO_RUNNING = false;
    progress?.classList.add("d-none");
    if (doneEl) {
      doneEl.classList.remove("d-none");
      doneEl.textContent =
        fail > 0
          ? `Mapa atualizado. ${ok} com pin · ${fail} sem pin.`
          : `Mapa atualizado. ${ok} endereço${ok === 1 ? "" : "s"} com pin.`;
    }
  }

  async function pollImportColetaConfirm(jobId, confirmGen) {
    const url = `${getBaseUrl()}/coletas/import/confirmar/${encodeURIComponent(jobId)}`;
    const started = Date.now();
    const maxMs = 15 * 60 * 1000;
    const stillActive = () => confirmGen === IMPORT_COLETA_CONFIRM_GEN;
    while (Date.now() - started < maxMs) {
      if (!stillActive()) return null;
      const r = await fetch(url, { credentials: "include" });
      if (!stillActive()) return null;
      if (r.status === 401) {
        location.href = "login.html";
        return null;
      }
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        const detail = data?.detail || data?.message || "Falha ao consultar a confirmação.";
        throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
      }
      if (!stillActive()) return null;
      setImportColetaConfirmProgress(true, data.done, data.total);
      if (data.status === "done") {
        if (!data.result) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          continue;
        }
        return data.result;
      }
      if (data.status === "error") {
        throw new Error(data.message || "Falha ao confirmar a importação. Tente novamente.");
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("A confirmação demorou demais. Tente novamente.");
  }

  async function confirmarImportColeta() {
    const baseNome = qs("#selBase")?.value;
    if (!baseNome || !IMPORT_COLETA_PREVIEW) return;
    const confirmGen = ++IMPORT_COLETA_CONFIRM_GEN;
    const btn = qs("#btnImportColetaConfirmar");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Gravando…";
    }
    qs("#btnImportColetaVoltar") && (qs("#btnImportColetaVoltar").disabled = true);
    setImportColetaConfirmProgress(true, 0, 0);
    try {
      const linhas = (IMPORT_COLETA_PREVIEW.linhas || []).filter((l) =>
        ["importar", "adotar"].includes(l.acao)
      );
      const body = {
        base: baseNome,
        data_operacao: dataOperacaoAtual(),
        linhas,
      };
      const r = await fetch(`${getBaseUrl()}/coletas/import/confirmar`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
      });
      if (confirmGen !== IMPORT_COLETA_CONFIRM_GEN) return;
      if (r.status === 401) {
        location.href = "login.html";
        return;
      }
      const start = await r.json().catch(() => ({}));
      if (!r.ok) {
        const detail = start?.detail || start?.message || "Falha ao confirmar.";
        throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
      }
      const jobId = start?.job_id;
      if (!jobId) throw new Error("Resposta inválida da confirmação. Tente novamente.");
      const data = await pollImportColetaConfirm(jobId, confirmGen);
      if (confirmGen !== IMPORT_COLETA_CONFIRM_GEN) return;
      if (!data) return;
      const inseridos = Number(data.inseridos || 0);
      const adotados = Number(data.adotados || 0);
      const pulados = Number(data.pulados || 0);
      const gravados = inseridos + adotados;
      qs("#imp-col-res-ins").textContent = String(inseridos);
      qs("#imp-col-res-ado").textContent = String(adotados);
      qs("#imp-col-res-pul").textContent = String(pulados);
      const msg = qs("#import-coleta-result-msg");
      if (msg) {
        msg.textContent =
          gravados > 0
            ? `${gravados} pacote${gravados === 1 ? "" : "s"} gravado${gravados === 1 ? "" : "s"} na base ${baseNome}.`
            : `Nenhum pacote novo. ${pulados} já existiam.`;
      }
      const title = qs("#import-coleta-result-title");
      if (title) title.textContent = "Importação concluída";
      const totaisEl = qs("#import-coleta-result-totais");
      if (totaisEl) {
        totaisEl.textContent = `Total Flex ${data.contagem?.mercado_livre || 0}, Shopee ${data.contagem?.shopee || 0}, Avulso ${data.contagem?.avulso || 0}.`;
      }
      // Impede reenvio acidental do mesmo preview.
      IMPORT_COLETA_PREVIEW = null;
      resetImportColetaGeoUi();
      setImportColetaStep("result");
      // Atualiza resumo imediatamente com totais do confirm (antes do geocode).
      if (data.totais) {
        TOTAIS_BASE_DIA = {
          total: data.totais.total ?? 0,
          shopee: data.totais.shopee ?? 0,
          mercado_livre: data.totais.mercado_livre ?? 0,
          avulso: data.totais.avulso ?? 0,
        };
        aplicarTotaisNaTela(TOTAIS_BASE_DIA);
      }
      // Lista na sessão para permitir Remover leitura após o upload.
      aplicarItensImportadosNaSessao(baseNome, data.itens_gravados);
      const statusBase = statusColetaNormalizado(
        data.status_base || (gravados > 0 ? "coletado" : "pendente")
      );
      const deveFixarStatus =
        gravados > 0 || (statusBase !== "pendente" && statusBase !== "");
      if (deveFixarStatus) {
        IMPORT_STATUS_STICKY = {
          nome: baseNome,
          dia: String(dataOperacaoAtual() || hojeOperacaoLocal()).slice(0, 10),
          status: statusBase,
          totais: data.totais || TOTAIS_BASE_DIA,
        };
        aplicarStatusBaseNoSeletor(baseNome, statusBase, data.totais || TOTAIS_BASE_DIA);
      }
      try {
        await recarregarSeletorBasesHoje({ expandStatus: statusBase });
      } catch (_) {}
      // Não regradir para Pendente se /situacao atrasar após import com gravação.
      if (deveFixarStatus) {
        const atual = itemSeletorPorNome(baseNome);
        if (!atual || atual.statusSeletor === "pendente" || atual.statusSeletor !== statusBase) {
          aplicarStatusBaseNoSeletor(baseNome, statusBase, data.totais || TOTAIS_BASE_DIA);
        }
      }
      const statusChipWrap = qs("#import-coleta-result-status-wrap");
      const statusChip = qs("#import-coleta-result-status");
      const labelStatus = labelStatusBaseSingular(statusBase);
      if (statusChipWrap && statusChip && labelStatus && deveFixarStatus) {
        statusChip.className = `badge-coleta-status ${classeBadgeGrupoSeletor(statusBase)}`;
        statusChip.textContent = `Base agora: ${labelStatus}`;
        statusChipWrap.classList.remove("d-none");
      } else {
        statusChipWrap?.classList.add("d-none");
      }
      await atualizarResumoBaseSelecionada(BASE_ATUAL || baseNome);
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Confirmar";
      }
      setImportColetaConfirmProgress(false);
      const geoIds = Array.isArray(data.geocode_pendentes) ? data.geocode_pendentes : [];
      await geocodeImportLotes(geoIds);
    } catch (err) {
      if (confirmGen !== IMPORT_COLETA_CONFIRM_GEN) return;
      setImportColetaConfirmProgress(false);
      toast(
        friendlyImportColetaError(err, "Falha ao confirmar a importação. Tente novamente."),
        false
      );
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Confirmar";
      }
      qs("#btnImportColetaVoltar") && (qs("#btnImportColetaVoltar").disabled = false);
    }
  }

  qs("#btnImportarColeta")?.addEventListener("click", openImportColetaModal);
  qs("#btnImportColetaAnalisar")?.addEventListener("click", () => analisarImportColeta());
  qs("#btnImportColetaConfirmar")?.addEventListener("click", () => confirmarImportColeta());
  qs("#btnImportColetaVoltar")?.addEventListener("click", () => {
    IMPORT_COLETA_ANALYZE_GEN += 1;
    IMPORT_COLETA_CONFIRM_GEN += 1;
    IMPORT_COLETA_PREVIEW = null;
    setImportColetaLoading(false);
    setImportColetaConfirmProgress(false);
    setImportColetaStep("file");
  });
  qs("#btnImportColetaFechar")?.addEventListener("click", () => {
    IMPORT_COLETA_ANALYZE_GEN += 1;
    IMPORT_COLETA_CONFIRM_GEN += 1;
    if (IMPORT_COLETA_GEO_RUNNING) {
      toast("Importação ok. Mapa segue em segundo plano.", true);
    }
  });
  document.getElementById("modalImportColeta")?.addEventListener("hidden.bs.modal", () => {
    IMPORT_COLETA_ANALYZE_GEN += 1;
    IMPORT_COLETA_CONFIRM_GEN += 1;
  });
  qs("#import-coleta-preview-filtros")?.addEventListener("click", (ev) => {
    const btn = ev.target?.closest?.("[data-import-filtro]");
    if (!btn) return;
    setImportColetaFiltro(btn.getAttribute("data-import-filtro") || "todas");
  });
  // Ao escolher o arquivo, inicia a análise com feedback de carregamento.
  qs("#importColetaFile")?.addEventListener("change", () => {
    const file = qs("#importColetaFile")?.files?.[0];
    if (!file) return;
    void analisarImportColeta();
  });
})();

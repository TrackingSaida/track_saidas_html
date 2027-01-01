// assets/js/pages/tracking-registros.init.js
// Script da página de Registros (com resumo, paginação e edição).

(function () {
  var qs  = (s) => document.querySelector(s);
  var qsa = (s) => Array.prototype.slice.call(document.querySelectorAll(s));

  // ================== Config ==================
  var API_MAX_PAGE = 1000;

  // ================== SweetAlert helpers ==================
  function notify(message, kind){
    if (window.Swal) {
      Swal.fire({
        icon: kind || 'info',
        text: String(message || ''),
        timer: 2600,
        showConfirmButton: false
      });
    } else {
      alert(String(message || ''));
    }
  }

  function confirmDlg(text, title){
    if (!window.Swal)
      return Promise.resolve({ isConfirmed: confirm(text || 'Confirmar?') });

    return Swal.fire({
      icon: 'question',
      title: title || 'Confirmar',
      text: text || 'Deseja continuar?',
      showCancelButton: true,
      confirmButtonText: 'Sim',
      cancelButtonText: 'Cancelar',
      buttonsStyling: false,
      customClass: {
        confirmButton: 'btn btn-primary me-2',
        cancelButton: 'btn btn-ghost-danger'
      }
    });
  }

  function formatPersonName(value) {
    if (!value || !String(value).trim()) return "—";
    return String(value).trim().split(/\s+/).map(function (w) {
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    }).join(" ");
  }

  function formatPersonNameOrDash(value) {
    if (!value || !String(value).trim()) return "-";
    return formatPersonName(value);
  }

// ======================================================
// Normalização de código PARA FILTRO / leitor / câmera
// JSON da etiqueta ML deve ser parseado no texto ORIGINAL
// (nunca depois de toUpperCase — quebra chaves id/sender_id).
// ======================================================
function isCepBusca(rawInput){
  var raw = String(rawInput || "").trim();
  if (!raw) return false;
  if (/^\d{5}-\d{3}$/.test(raw)) return true;
  var digits = raw.replace(/\D+/g, "");
  // CEP parcial (7–8) ou completo sem máscara — sempre contém, nunca código exato
  return /^\d{7,8}$/.test(digits) && !/^4[5-9]\d{9,}$/.test(digits);
}

function isNomeOuTextoLivre(rawInput){
  var raw = String(rawInput || "").trim();
  if (!raw) return false;
  // Qualquer letra → busca contém (nome/identificação)
  return /[A-Za-zÀ-ÿ]/.test(raw) && !/^AVULSO-/i.test(raw) && !/^RTE[0-9]/i.test(raw) && !/^BR\d/i.test(raw) && !/^LM[\w\d-]+$/i.test(raw);
}

function normalizeCodigoForFilter(rawInput){
  var raw = String(rawInput || "").trim();
  if (!raw) return "";

  // Nome / CEP: nunca normalizar como código de etiqueta
  if (isCepBusca(raw) || isNomeOuTextoLivre(raw)) {
    return raw;
  }

  var cls = classifyCodigo(raw);
  if (cls && cls.ok && cls.codigo) {
    var code = String(cls.codigo).trim();
    if (code && code.charAt(0) !== "{") {
      if (cls.servico === "Shopee" || cls.servico === "Mercado Livre") {
        return code;
      }
      if (/^AVULSO-/i.test(raw) || /^RTE[0-9]{11,}$/i.test(raw) || /^LM[\w\d-]+$/i.test(raw.trim())) {
        return code;
      }
      if (raw.charAt(0) === "{" && raw.charAt(raw.length - 1) === "}") {
        return code;
      }
    }
  }

  return raw;
}

function isBuscaCodigoEstruturado(rawInput){
  var raw = String(rawInput || "").trim();
  if (!raw) return false;
  // CEP e nome/identificação → sempre contém
  if (isCepBusca(raw) || isNomeOuTextoLivre(raw)) return false;

  var cls = classifyCodigo(raw);
  if (!cls || !cls.ok || !cls.codigo || String(cls.codigo).charAt(0) === "{") return false;
  if (cls.servico === "Shopee" || cls.servico === "Mercado Livre") return true;
  if (raw.charAt(0) === "{" && raw.charAt(raw.length - 1) === "}") return true;
  if (/^AVULSO-/i.test(raw) || /^RTE[0-9]{11,}$/i.test(raw) || /^LM[\w\d-]+$/i.test(raw.trim())) return true;
  return false;
}

function applyLocalizarInput(rawInput){
  var raw = String(rawInput || "").trim();
  var display = normalizeCodigoForFilter(raw);
  if (f.localizar) f.localizar.value = display;
  if (display && isBuscaCodigoEstruturado(raw)) {
    state.forceCodigoExato = String(display).toUpperCase().trim();
  } else {
    state.forceCodigoExato = null;
  }
  return display;
}

function normalizeNomeKey(nome){
  return String(nome || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

  // ================== Classificação de código ==================
  function toAsciiDigits(str){
    return String(str || "").replace(/[\u0660-\u0669\u06F0-\u06F9]/g, function(d){
      var code = d.charCodeAt(0);
      if (code>=0x0660 && code<=0x0669) return String(code-0x0660);
      if (code>=0x06F0 && code<=0x06F9) return String(code-0x06F0);
      return d;
    });
  }

  function classifyKnownCodigo(codigoRaw){
    var codigo = toAsciiDigits(String(codigoRaw || "")).toUpperCase().trim();
    if (/^BR(\d{13}|\d{12}[A-Z])$/i.test(codigo)) {
      return { servico: "Shopee", codigo: codigo };
    }
    var mlDigits = codigo.replace(/\D+/g, "").match(/4[5-9]\d{9,}/);
    if (mlDigits) {
      return { servico: "Mercado Livre", codigo: mlDigits[0].slice(0, 11) };
    }
    return { servico: "Avulso", codigo: codigo };
  }

  function classifyCodigo(rawInput){
    var rawInputStr = String(rawInput || "").trim();
    var raw = toAsciiDigits(String(rawInput || "")).toUpperCase().trim();
    var allDigits = raw.replace(/\D+/g, "");

    try {
      if (rawInputStr.startsWith("{") && rawInputStr.endsWith("}")) {
        var obj = JSON.parse(rawInputStr);
        var rawId = obj && obj.id;
        if (rawId !== null && rawId !== undefined) {
          var idStr = String(rawId).trim();
          var mlByDigits = idStr.replace(/\D+/g, "").match(/4[5-9]\d{9,}/);
          var hasMlMarkers = !!(obj.sender_id || obj.SENDER_ID || obj.hash_code || obj.HASH_CODE);
          if (idStr && (hasMlMarkers || mlByDigits)) {
            return {
              ok: true,
              servico: "Mercado Livre",
              codigo: mlByDigits ? mlByDigits[0].slice(0, 11) : idStr
            };
          }
        }
        var eoid = obj && (obj.external_order_id || obj.EXTERNAL_ORDER_ID);
        if (typeof eoid === "string" && eoid.trim()) {
          var known = classifyKnownCodigo(eoid);
          return { ok: true, servico: known.servico, codigo: known.codigo };
        }
      }
    } catch (_) {}

    var extMatch = raw.match(/external_order_id["']?\s*[:=]\s*["']?([\w-]+)/i);
    if (extMatch) {
      var extKnown = classifyKnownCodigo(extMatch[1]);
      return { ok: true, servico: extKnown.servico, codigo: extKnown.codigo };
    }

    if (/^\d{44}$/.test(allDigits))
      return { ok:false, motivo:"NF-e (44 dígitos)" };

    var sh = raw.match(/(?:^|[^A-Z0-9])(BR(?:\d{13}|\d{12}[A-Z]))(?=$|[^A-Z0-9])/i);
    if (sh) return { ok:true, servico:"Shopee", codigo: sh[1].toUpperCase() };

    var mlRun = allDigits.match(/4[5-9]\d{9,}/);
    if (mlRun) return { ok:true, servico:"Mercado Livre", codigo: mlRun[0].slice(0, 11) };

    return { ok:true, servico:"Avulso", codigo: raw };
  }

  function isMercadoServico(servico){
    var s = String(servico || "").toLowerCase();
    return (
      s.indexOf("mercado") !== -1 ||
      s.indexOf("mercado livre") !== -1 ||
      s.indexOf("mercadolivre") !== -1 ||
      s.indexOf("flex") !== -1 ||
      /\bml\b/.test(s)
    );
  }

  // =====================================================================
  // Elementos de página
  // =====================================================================

  var CRITERIO_DATA_KEY = "registros_criterio_data";
  var CRITERIO_DATA_OPERACIONAL = "operacional";
  var CRITERIO_DATA_ENTRADA = "entrada";
  var CRITERIO_DATA_LEITURA = "leitura";

  function normalizarCriterioData(value) {
    var raw = (value || "").trim().toLowerCase();
    if (raw === CRITERIO_DATA_ENTRADA) return CRITERIO_DATA_ENTRADA;
    if (raw === CRITERIO_DATA_LEITURA) return CRITERIO_DATA_LEITURA;
    return CRITERIO_DATA_OPERACIONAL;
  }

  function readCriterioDataStored() {
    try {
      return normalizarCriterioData(localStorage.getItem(CRITERIO_DATA_KEY) || "");
    } catch (_e) {}
    return CRITERIO_DATA_OPERACIONAL;
  }

  function getCriterioData() {
    var checked = document.querySelector('input[name="flt-criterio-data"]:checked');
    var val = (checked && checked.value ? String(checked.value) : "").trim().toLowerCase();
    return normalizarCriterioData(val);
  }

  function setCriterioData(value, persist) {
    var criterio = normalizarCriterioData(value);
    var operacionalEl = document.getElementById("flt-criterio-operacional");
    var leituraEl = document.getElementById("flt-criterio-leitura");
    var entradaEl = document.getElementById("flt-criterio-entrada");
    if (operacionalEl) operacionalEl.checked = criterio === CRITERIO_DATA_OPERACIONAL;
    if (leituraEl) leituraEl.checked = criterio === CRITERIO_DATA_LEITURA;
    if (entradaEl) entradaEl.checked = criterio === CRITERIO_DATA_ENTRADA;
    if (persist !== false) {
      try { localStorage.setItem(CRITERIO_DATA_KEY, criterio); } catch (_e) {}
    }
    return criterio;
  }

  var f = {
    from: qs("#flt-from"),
    to: qs("#flt-to"),
    entregador: qs("#flt-entregador"),
    servicoToggles: qsa("#flt-servico-toggle .filtro-toggle-item"),
    statusToggles: qsa("#flt-status-toggle .filtro-toggle-item"),
    acaoToggles: qsa("#flt-acao-toggle .filtro-toggle-item"),
    tamanho: qs("#flt-tamanho"),
    localizar: qs("#flt-localizar"),
    sort: qs("#flt-sort"),
    pageSize: qs("#flt-pageSize")
  };

  var tblBody     = qs("#reg-rows");
  var chkAll      = qs("#chk-all");
  var btnEdit     = qs("#btn-edit-selected");

  var sumShopeeEl  = qs('#sum-shopee');
  var sumMercadoEl = qs('#sum-ml');
  var sumAvulsoEl  = qs('#sum-avulso');
  var sumTotalEl   = qs('#sum-total');
  var regListLoading = document.getElementById("reg-list-loading");
  var topLoadingBadge = document.getElementById("registros-top-loading");
  var btnFiltroAplicar = document.getElementById("btnFiltroAplicar");
  var btnFiltroLimpar = document.getElementById("btnFiltroLimpar");
  var btnFiltroCancelar = document.getElementById("btnFiltroCancelar");
  var btnFiltrosIcon = document.getElementById("btnFiltrosIcon");
  var periodBtnReg = document.getElementById("registros-period-btn");
  var fltBase = document.getElementById("flt-base");

  var state = {
    page: 1,
    pageSize: 50,
    total: 0,
    rows: [],
    hasMore: false,
    // Após scan pela câmera: força GET codigo_exato sem D-15 (evita ILIKE lento).
    forceCodigoExato: null,
    lastExportFilters: null
  };
  var loadingState = {
    active: false,
    refreshSeq: 0,
    combosReady: false
  };

  function syncEntregadorDisabled() {
    if (!f.entregador) return;
    f.entregador.disabled = !!loadingState.active || !loadingState.combosReady;
  }

  // ================== Carregar lista de entregadores ==================
function loadCombosBase(){
  if (!window.TrackAPI || !TrackAPI.getEntregadores)
    return Promise.resolve([]);

  return TrackAPI.getEntregadores()
    .then(res => {
      var raw = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res) ? res : (res?.data || []);

      var nomes = raw
        .map(e => typeof e === "string" ? e : (e?.nome || e?.name))
        .filter(Boolean);

      return nomes;
    })
    .catch(() => []);
}

  // ================== Carregar lista de motoboys (users role=4) ==================
var motoboysCache = [];
function loadMotoboys(){
  var url = (window.TRACK_API_URL || "").replace(/\/+$/, "") + "/users/motoboys";
  return fetch(url, { credentials: "include" })
    .then(function(res) { return res.ok ? res.json() : []; })
    .then(function(data) {
      motoboysCache = Array.isArray(data) ? data : [];
      var ordenados = (typeof window.normalizePersonList === "function"
        ? window.normalizePersonList(motoboysCache)
        : motoboysCache.slice().sort(function(a, b) {
            var na = (a.nome || "Motoboy " + (a.id_motoboy || a.id));
            var nb = (b.nome || "Motoboy " + (b.id_motoboy || b.id));
            return na.localeCompare(nb, "pt-BR");
          }));
      var selEdit = document.getElementById("edit-motoboy");
      var selBulk = document.getElementById("bulk-motoboy");
      var opts = '<option value="">Não alterar</option>' +
        ordenados.map(function(m) {
          var nome = (typeof window.formatPersonName === "function"
            ? window.formatPersonName(m.nome || "Motoboy " + (m.id_motoboy || m.id))
            : (m.nome || "Motoboy " + (m.id_motoboy || m.id)));
          return '<option value="' + (m.id_motoboy || m.id) + '">' + nome + '</option>';
        }).join("");
      if (selEdit) selEdit.innerHTML = opts;
      if (selBulk) selBulk.innerHTML = '<option value="">Não alterar</option>' + ordenados.map(function(m) {
        var nome = (typeof window.formatPersonName === "function"
          ? window.formatPersonName(m.nome || "Motoboy " + (m.id_motoboy || m.id))
          : (m.nome || "Motoboy " + (m.id_motoboy || m.id)));
        return '<option value="' + (m.id_motoboy || m.id) + '">' + nome + '</option>';
      }).join("");
      return motoboysCache;
    })
    .catch(function() { motoboysCache = []; return []; });
}
function buildUniqueNames(nomes){
  if (typeof window.buildUniquePersonNames === "function") {
    return window.buildUniquePersonNames(nomes);
  }
  var map = new Map();
  (nomes || []).forEach(function(n){
    var display = String(n || "").trim();
    if (!display) return;
    var key = display.toLocaleLowerCase("pt-BR");
    if (!map.has(key)) map.set(key, display);
  });
  return Array.from(map.values()).sort((a,b)=>a.localeCompare(b,"pt-BR"));
}
function fillEntregadores(nomes){
  var list = buildUniqueNames(nomes);

  // filtro do topo — preserva seleção atual quando possível
  if (f.entregador){
    var current = f.entregador.value;
    f.entregador.innerHTML =
      '<option value="">(Todos)</option>' +
      list.map(n => `<option value="${n}">${n}</option>`).join("");
    // restaura seleção se ainda existir
    if (current) {
      try { f.entregador.value = current; } catch(_) { /* ignore */ }
      // se o valor não existir no novo conjunto, mantém (Todos)
    }
  }

}
function augmentEntregadoresFromRows(rows){
  // Não reintroduz no filtro nomes só presentes em histórico (ex.: usuário já excluído).
  // A base operacional vem de entregadores/motoboys ativos carregados no init.
  var base = augmentEntregadoresFromRows._base || [];
  if (!base.length) return;
  fillEntregadores(base);
}


  // =====================================================================
  // Carregar Bases (filtro, modal edição singular e modal lote)
  // =====================================================================
  var basesCache = [];

  function selecionarBaseFiltro(sel, base) {
    var alvo = String(base || "").trim().toUpperCase();
    if (!sel || !alvo) return;
    var opt = Array.prototype.find.call(sel.options, function (o) { return String(o.value).trim().toUpperCase() === alvo; });
    if (!opt) {
      opt = document.createElement("option");
      opt.value = String(base).trim();
      opt.textContent = String(base).trim();
      sel.appendChild(opt);
    }
    sel.value = opt.value;
  }

  async function carregarBases() {
    try {
      const res = await fetch(`${window.TRACK_API_URL}/base/`, {
        credentials: "include"
      });
      const raw = await res.json();
      var bases = Array.isArray(raw) ? raw : (raw?.items || raw?.data || []);
      basesCache = bases;

      var basesOrdenadas = bases.slice().sort((a, b) => {
        var va = (a.base || a.slug || a.nome || a.name || a);
        var vb = (b.base || b.slug || b.nome || b.name || b);
        return String(va).localeCompare(String(vb), "pt-BR");
      });
      var opts = basesOrdenadas.map(b => {
        var v = b.base || b.slug || b.nome || b.name || b;
        return `<option value="${v}">${v}</option>`;
      }).join("");

      var selFlt = document.getElementById("flt-base");
      if (selFlt) {
        selFlt.innerHTML = '<option value="">(Todas)</option>' + opts;
        if (window.__registrosBaseDaUrl) selecionarBaseFiltro(selFlt, window.__registrosBaseDaUrl);
      }

      var selEdit = document.getElementById("edit-base");
      if (selEdit) selEdit.innerHTML = '<option value="">— selecione —</option>' + opts;
    } catch (err) {
      console.error("Erro ao carregar bases:", err);
    }
  }
  carregarBases();

  // =====================================================================
  // Leitura de filtros
  // =====================================================================
  function readFilters() {
  const from        = f.from?.value || "";
  const to          = f.to?.value || "";
  const base        = document.getElementById("flt-base")?.value || "";
  const entregador  = f.entregador?.value || "";
  const servicosSelecionados = (f.servicoToggles || []).filter(el => el.checked).map(el => el.value);
  const statusSelecionados = (f.statusToggles || []).filter(el => el.checked).map(el => el.value);
  const acoesSelecionadas = (f.acaoToggles || []).filter(el => el.checked).map(el => el.value);
  const tamanho     = f.tamanho?.value || "";
  const localizar   = (f.localizar?.value || "").trim();
  const sort        = f.sort?.value || "-ts";
  const criterio_data = getCriterioData();

  // Envio direto YYYY-MM-DD do input (evita timezone com Date/toISOString)
  const de  = (from && from.trim()) ? from.trim() : "";
  const ate = (to && to.trim()) ? to.trim() : (de ? de : "");

  // Scan da câmera: código completo/exato.
  // Digitação no campo Localizar: contém (ILIKE), senão fragmento não encontra o pedido.
  const codigoBusca = state.forceCodigoExato
    ? String(state.forceCodigoExato).toUpperCase().trim()
    : null;

  const params = {
    de,
    ate,
    criterio_data,
    base,
    entregador,
    servico: servicosSelecionados,
    status: statusSelecionados,
    acao: acoesSelecionadas,
    localizar: localizar || undefined,
    sort,
    limit: parseInt(f.pageSize?.value || "200", 10)
  };

  if (codigoBusca) {
    params.codigo = codigoBusca;
    params.codigo_exato = true;
    delete params.localizar;
  }

  if (tamanho === "g") {
    params.somente_g = true;
  } else if (tamanho) {
    params.categoria_g_id = Number(tamanho);
  }

  // Digitação no Localizar não restringe período, para fragmento achar pedido antigo.
  const temBuscaLocalizar = !!localizar && !codigoBusca;
  if (codigoBusca || temBuscaLocalizar) {
    delete params.de;
    delete params.ate;
  }

  // Consome flag de scan (só vale para a próxima leitura de filtros).
  state.forceCodigoExato = null;

  // APENAS REMOVE SE REALMENTE ESTIVER VAZIO
  Object.keys(params).forEach(k => {
    if (params[k] === "" || params[k] === undefined || params[k] === null || (Array.isArray(params[k]) && params[k].length === 0)) {
      delete params[k];
    }
  });

  return params;
}


  // =====================================================================
  // Normalizador de linhas
  // =====================================================================
  function getRowId(r){
    return (
      r?.id ||
      r?.id_saida ||
      r?.idSaida ||
      r?._id ||
      r?.uuid ||
      ""
    );
  }

  function normalizeRow(r){
    if (!r) return r;

    var id = getRowId(r);
    var tsEntrada = r.timestamp || r.ts || r.data_hora || r.datahora || r.date;
    var tsAcao = r.data_hora_acao || r.timestamp || r.ts || r.data_hora || r.datahora || r.date;

    var tsEntradaFmt = (() => {
      try {
        if (!tsEntrada) return "";
        var d = (tsEntrada instanceof Date) ? tsEntrada : new Date(tsEntrada);
        if (isNaN(d.getTime())) return "";
        return d.toLocaleString("pt-BR");
      } catch {
        return "";
      }
    })();

    var tsAcaoFmt = (() => {
      try {
        if (!tsAcao) return "";
        var d = (tsAcao instanceof Date) ? tsAcao : new Date(tsAcao);
        if (isNaN(d.getTime())) return "";
        return d.toLocaleString("pt-BR");
      } catch {
        return "";
      }
    })();

    var username =
      r.username ||
      r.user ||
      r.usuario ||
      r.created_by ||
      "-";
    var executadoPor =
      r.executado_por ||
      r.executadoPor ||
      "—";
    var seller = r.base || r.seller || "-";
    var acaoRaw = r.acao_label || r.acao || r.action || "";
    var acao = String(acaoRaw || "").trim();
    if (!acao || acao === "Sem ação" || acao === "—") {
      var stRaw = String(r.status || r.situacao || "").toLowerCase();
      if (stRaw === "etiquetado") acao = "Emitiu etiqueta";
      else acao = "Histórico anterior à atualização";
    }

    var statusUI = r.situacao_label || formatStatusForDisplay(r.situacao || r.status);

    return {
      ...r,
      id,
      tsEntradaFmt,
      tsAcaoFmt,
      tsEntradaCurto: fmtCurto(tsEntrada),
      tsAcaoCurto: fmtCurto(tsAcao),
      username,
      executado_por: executadoPor,
      seller,
      acao,
      status: statusUI,
      // UI: identificadores do avulso; codigo interno (AVULSO-*) fica em r.codigo p/ etiqueta/API
      codigo_exibicao: r.codigo_exibicao || r.label || r.codigo || "",
      codigo_interno: r.codigo || ""
    };
  }

  // =====================================================================
  // Tabela
  // =====================================================================
  function getStatusClass(status) {
    if (!status) return "status-default";
    var s = String(status).toLowerCase().replace(/_/g, " ");
    if (s.indexOf("encerrado") !== -1) return "status-default";
    if (s.indexOf("na base") !== -1) return "status-warning";
    if (s.indexOf("entregue") !== -1) return "status-success";
    if (s.indexOf("ausente") !== -1) return "status-warning";
    if (s.indexOf("cancelado") !== -1) return "status-danger";
    if (s.indexOf("aguardando confirmacao saida") !== -1 || s.indexOf("aguardando confirmação de saída") !== -1) return "status-warning";
    if (s.indexOf("enviado para a base") !== -1 || s.indexOf("enviado para base") !== -1) return "status-info";
    if (s.indexOf("rota") !== -1 || s.indexOf("saiu") !== -1) return "status-info";
    if (s === "aguardando coleta") return "status-warning";
    if (s === "coletado") return "status-collected";
    return "status-default";
  }

  function formatStatusForDisplay(status) {
    if (status == null || status === "") return "—";
    var s = String(status).replace(/_/g, " ").trim();
    var lower = s.toLowerCase();
    if (lower === "na base") return "Na Base";
    if (lower === "etiquetado") return "Etiqueta gerada";
    if (lower === "saiu" || lower === "saiu para entrega" || lower === "em rota" || lower === "em_rota") {
      return "Saiu para entrega";
    }
    if (lower === "aguardando confirmacao saida" || lower === "aguardando confirmação de saída") return "Aguardando confirmação de saída";
    if (lower === "encerrado sistema" || lower === "encerrado pelo sistema" || lower === "encerrado_sistema" || lower === "encerrado") {
      return "Encerrado";
    }
    if (lower === "enviado sub base" || lower === "enviado à sub base" || lower === "enviado a sub base") {
      return "Enviado à sub-base";
    }
    if (lower === "enviado para base" || lower === "enviado para a base") {
      return "Enviado para a base";
    }
    if (lower === "recebido transportadora" || lower === "recebido da transportadora") {
      return "Recebido da transportadora";
    }
    return s.toUpperCase();
  }

  function getServicoClass(servico) {
    if (!servico) return "servico-default";
    var s = String(servico).toLowerCase();
    if (s.indexOf("shopee") !== -1) return "servico-shopee";
    if (isMercadoServico(s) || s.indexOf("livre") !== -1) return "servico-ml";
    return "servico-avulso";
  }

  function canalLogoSrc(servico) {
    var classe = getServicoClass(servico);
    if (classe === "servico-shopee") return "assets/images/canais/shopee.png";
    if (classe === "servico-ml") return "assets/images/canais/mercado-livre.png";
    return "";
  }

  function servicoBadgeHtml(servico) {
    var src = canalLogoSrc(servico);
    var img = src ? '<img class="servico-logo" src="' + src + '" alt="" aria-hidden="true">' : "";
    return '<span class="servico-badge ' + getServicoClass(servico) + '">' + img + escapeHtml(servico || "-") + "</span>";
  }

  function escapeHtml(text){
    return String(text == null ? "" : text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseApiDetailMessage(payload, fallback) {
    var detail = payload && payload.detail != null ? payload.detail : null;
    if (typeof detail === "string" && detail.trim()) return detail.trim();
    if (detail && typeof detail === "object" && typeof detail.message === "string") return detail.message.trim();
    if (typeof payload === "string" && payload.trim()) return payload.trim();
    return fallback || "Erro na operação.";
  }

  var EVENTO_HISTORICO_LABELS = {
    scan: "Pedido adicionado",
    lido: "Pedido adicionado",
    leitura: "Pedido adicionado",
    leitura_saida: "Leu pacote para saída",
    leitura_removida: "Removeu leitura",
    leitura_removida_saida: "Removeu leitura de saída",
    leitura_removida_entrada: "Removeu leitura de entrada",
    leitura_removida_coleta: "Removeu leitura de coleta",
    sessao_leitura_finalizada: "Finalizou leitura de saída",
    saida_confirmada: "Confirmou início da entrega",
    saida_removida_antes_confirmacao: "Removeu antes de começar entrega",
    lancar_avulso: "Pedido adicionado",
    em_rota: "Iniciou rota",
    preparacao_rota_iniciada: "Preparação de rota iniciada",
    rota_preparada: "Rota preparada",
    rota_iniciada: "Rota iniciada",
    item_removido_sessao: "Pacote removido da sessão",
    saiu: "Saiu para entrega",
    entregue: "Entrega realizada",
    entregue_lote: "Entrega realizada",
    ausente: "Ocorrência",
    ausente_lote: "Ocorrência",
    cancelado: "Pedido cancelado",
    devolucao: "Devolvido à base coletada",
    nova_tentativa: "Nova tentativa liberada",
    liberacao_ausencias: "Nova tentativa liberada pela operação",
    coleta: "Pacote coletado",
    criado_coleta: "Pacote coletado",
    ml_int_sync: "Importado do Mercado Livre",
    shopee_int_sync: "Importado da Shopee",
    hub_copia_envio: "Dados do pacote recebidos",
    hub_transferencia_recebida: "Recebido da transportadora",
    cancelado_plataforma: "Cancelado na plataforma: verificar devolução",
    reatribuido: "Entregador reatribuído",
    reatribuicao: "Entregador reatribuído",
    assumir: "Entregador reatribuído",
    assumido: "Entregador reatribuído",
    reatribuido_em_rota: "Entregador reatribuído em rota",
    nova_saida_mesmo_entregador: "Pacote incluído em novo lote de saída",
    enviado_para_base: "Enviado para a base",
    desatribuido: "Pacote desatribuído",
    removido_sem_inicio: "Removido antes de iniciar rota",
    endereco_atualizado: "Endereço atualizado",
    rota_criada: "Inserido na rota",
    rota_recalculada: "Rota recalculada",
    encerrado_sistema: "Encerrado pelo sistema",
    rota_cancelada: "Rota cancelada",
    entrada_base: "Entrada na base",
    saida_conferida: "Saída conferida",
    saida_reconferida: "Saída reconferida",
    base_transferida: "Transferiu base da coleta",
    etiqueta_gerada: "Emitiu etiqueta",
    etiqueta_cancelada: "Cancelou etiqueta",
    etiqueta_expirada: "Etiqueta expirada"
  };

  function normalizeEventoKey(evento) {
    var raw = String(evento || "").trim().toLowerCase().replace(/\s+/g, "_");
    if (!raw) return "unknown";
    if (Object.prototype.hasOwnProperty.call(EVENTO_HISTORICO_LABELS, raw)) return raw;
    // Remoção de leitura contém "leitura" — não pode cair no alias de "lido"/Pedido adicionado.
    if (raw.indexOf("leitura_remov") !== -1) return "leitura_removida";
    if (raw.indexOf("encerrado") !== -1) return "encerrado_sistema";
    if (raw.indexOf("entregue") !== -1) return "entregue";
    if (raw.indexOf("ausente") !== -1) return "ausente";
    if (raw.indexOf("cancel") !== -1) return "cancelado";
    if (raw.indexOf("endereco") !== -1) return "endereco_atualizado";
    if (raw.indexOf("recalcul") !== -1) return "rota_recalculada";
    if (raw.indexOf("rota_criada") !== -1 || raw === "rota_criada") return "rota_criada";
    if (raw === "rota_cancelada" || raw.indexOf("rota_cancel") !== -1) return "rota_cancelada";
    if (raw.indexOf("rota") !== -1 || raw === "saiu") return raw === "saiu" ? "saiu" : "em_rota";
    if (raw.indexOf("scan") !== -1 || raw.indexOf("escane") !== -1) return "scan";
    if (raw.indexOf("lido") !== -1 || raw.indexOf("leitura") !== -1) return "lido";
    if (raw.indexOf("coleta") !== -1) return "coleta";
    if (raw.indexOf("reatrib") !== -1) return "reatribuido";
    if (raw.indexOf("entrada") !== -1) return "entrada_base";
    if (raw.indexOf("transfer") !== -1 || raw.indexOf("base_transferida") !== -1) return "base_transferida";
    if (raw.indexOf("reconferid") !== -1) return "saida_reconferida";
    if (raw.indexOf("conferid") !== -1) return "saida_conferida";
    if (raw.indexOf("etiqueta") !== -1) {
      if (raw.indexOf("cancel") !== -1) return "etiqueta_cancelada";
      if (raw.indexOf("expir") !== -1) return "etiqueta_expirada";
      return "etiqueta_gerada";
    }
    return "unknown";
  }

  function labelEventoHistorico(evento, acaoLabel) {
    var key = normalizeEventoKey(evento);
    var fallback = String(acaoLabel || "").trim();
    // Remoção: API envia rótulo por fluxo (saída/entrada/coleta).
    // Devolução: API envia "Devolvido à {base coletada}".
    if ((key === "leitura_removida" || key === "devolucao") && fallback) return fallback;
    var mapped = EVENTO_HISTORICO_LABELS[key];
    if (mapped) return mapped;
    if (fallback) return fallback;
    return "Movimentação registrada";
  }

  function isEventoEntrega(evento) {
    var key = normalizeEventoKey(evento);
    return key === "entregue" || key === "entregue_lote";
  }

  function isEventoAusencia(evento) {
    var key = normalizeEventoKey(evento);
    return key === "ausente" || key === "ausente_lote";
  }

  function isEventoDevolucao(evento) {
    return normalizeEventoKey(evento) === "devolucao";
  }

  function isEventoComprovanteCandidavel(evento) {
    return isEventoEntrega(evento) || isEventoAusencia(evento) || isEventoDevolucao(evento);
  }

  function findLastHistoricoIndexByKeys(historico, matcher) {
    var last = -1;
    (historico || []).forEach(function(item, index) {
      if (matcher(item.evento)) last = index;
    });
    return last;
  }

  function buildShareDetalhePacoteTexto(saida, detailNested, historico, candidavelIndex) {
    var codigo = String((saida && (saida.codigo_exibicao || saida.codigo)) || "").trim() || "—";
    var status = String((saida && saida.status) || "").trim();
    var servico = String((saida && saida.servico) || "").trim();
    var entregador = String((saida && (saida.entregador || saida.executor_nome)) || "").trim();
    var item = candidavelIndex >= 0 && historico ? historico[candidavelIndex] : null;
    var eventoLabel = item
      ? (item.plataforma && item.acao_label
          ? String(item.acao_label)
          : labelEventoHistorico(item.evento, item.acao_label))
      : "";
    var quando = item && item.timestamp ? fmtDt(item.timestamp) : "";
    var recebidoPor = String((item && item.recebido_por) || (detailNested && detailNested.nome_recebedor) || "").trim();
    var obs = String((item && item.observacao_ocorrencia) || "").trim();
    var porQuem = String((item && item.usuario_nome) || "").trim();
    return [
      status ? ("Comprovante — " + status) : "Comprovante",
      "Código: " + codigo,
      servico ? ("Serviço: " + servico) : null,
      eventoLabel ? ("Evento: " + eventoLabel) : null,
      quando ? ("Data/hora: " + quando) : null,
      recebidoPor ? ("Recebido por: " + recebidoPor) : null,
      entregador ? ((saida && saida.repasse_base_id ? "Base: " : "Motoboy: ") + entregador) : null,
      porQuem ? ("Registrado por: " + porQuem) : null,
      obs ? ("Observação: " + obs) : null
    ].filter(Boolean).join("\n");
  }

  async function compartilharComprovanteTexto(texto, titulo) {
    var title = titulo || "Comprovante";
    var message = String(texto || "").trim();
    if (!message) {
      notify("Nada para compartilhar.", "error");
      return;
    }
    try {
      if (navigator.share) {
        await navigator.share({ title: title, text: message });
        return;
      }
    } catch (err) {
      if (err && (err.name === "AbortError" || err.name === "NotAllowedError")) return;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(message);
        notify("Texto do comprovante copiado.", "success");
        return;
      }
    } catch (_) {}
    notify("Não foi possível compartilhar o texto.", "error");
  }

  var ACTION_BADGE_MAP = {
    "Leu pedido": { category: "neutral", className: "action-neutral" },
    "Leu pacote para saída": { category: "neutral", className: "action-neutral" },
    "Finalizou leitura de saída": { category: "neutral", className: "action-neutral" },
    "Confirmou início da entrega": { category: "confirmation", className: "action-confirmation" },
    "Pacote incluído em novo lote de saída": { category: "movement", className: "action-movement" },
    "Removeu leitura": { category: "exception", className: "action-exception" },
    "Removeu leitura de saída": { category: "exception", className: "action-exception" },
    "Removeu leitura de entrada": { category: "exception", className: "action-exception" },
    "Removeu leitura de coleta": { category: "exception", className: "action-exception" },
    "Removeu antes de começar entrega": { category: "exception", className: "action-exception" },
    "Preparação de rota iniciada": { category: "movement", className: "action-movement" },
    "Rota preparada": { category: "movement", className: "action-movement" },
    "Rota iniciada": { category: "movement", className: "action-movement" },
    "Escaneou pedido": { category: "neutral", className: "action-neutral" },
    "Nova saída": { category: "movement", className: "action-movement" },
    "Iniciou rota": { category: "movement", className: "action-movement" },
    "Reatribuiu pedido": { category: "movement", className: "action-movement" },
    "Reatribuído -> Iniciou rota": { category: "movement", className: "action-movement" },
    "Finalizou entrega": { category: "success", className: "action-success" },
    "Registrou ausência": { category: "exception", className: "action-exception" },
    "Registrou ocorrência": { category: "exception", className: "action-exception" },
    "Registrou ocorrência em lote": { category: "exception", className: "action-exception" },
    "Registrou cancelamento": { category: "exception", className: "action-exception" },
    "Desatribuiu pedido": { category: "exception", className: "action-exception" },
    "Removeu sem iniciar rota": { category: "exception", className: "action-exception" },
    "Nova saída confirmada": { category: "confirmation", className: "action-confirmation" },
    "Nova saída confirmada (mesmo motoboy)": { category: "confirmation", className: "action-confirmation" },
    "Nova saída confirmada com mesmo motoboy": { category: "confirmation", className: "action-confirmation" },
    "Entrada na base": { category: "neutral", className: "action-neutral" },
    "Pacote coletado": { category: "neutral", className: "action-neutral" },
    "Transferiu base da coleta": { category: "neutral", className: "action-neutral" },
    "Saída conferida": { category: "confirmation", className: "action-confirmation" },
    "Saída reconferida": { category: "confirmation", className: "action-confirmation" },
    "Etiqueta gerada": { category: "neutral", className: "action-neutral" },
    "Emitiu etiqueta": { category: "neutral", className: "action-neutral" },
    "Cancelou etiqueta": { category: "exception", className: "action-exception" },
    "Etiqueta cancelada": { category: "exception", className: "action-exception" },
    "Etiqueta expirada": { category: "exception", className: "action-exception" },
    "Sem ação": { category: "neutral", className: "action-neutral" }
  };

  function getActionBadgeConfig(action){
    var rawLabel = String(action == null ? "" : action).trim();
    var label = rawLabel || "Sem ação";
    var labelLower = label.toLowerCase();
    if (
      labelLower === "nova saída confirmada com mesmo motoboy" ||
      labelLower === "nova saída confirmada com o mesmo motoboy" ||
      labelLower === "nova saída confirmada (mesmo motoboy)" ||
      labelLower === "nova saída confirmada pelo mesmo motoboy"
    ) {
      label = "Nova saída confirmada";
    }
    var mapped = ACTION_BADGE_MAP[label];
    if (!mapped && labelLower.indexOf("entrega confirmada ") === 0) {
      mapped = { category: "success", className: "action-success" };
    } else if (
      !mapped &&
      (labelLower.indexOf("registrou:") === 0 ||
        labelLower.indexOf("registrou em lote:") === 0 ||
        labelLower.indexOf("registrou ocorrência") === 0 ||
        labelLower.indexOf("registrou ocorrencia") === 0 ||
        labelLower.indexOf("registrou ausência") === 0 ||
        labelLower.indexOf("registrou ausencia") === 0)
    ) {
      mapped = { category: "exception", className: "action-exception" };
    } else if (!mapped && (labelLower.indexOf("cancelado ") === 0 || labelLower.indexOf("sem coleta: cancelado") !== -1)) {
      mapped = { category: "exception", className: "action-exception" };
    }
    if (!mapped) {
      return {
        label: label,
        category: "neutral",
        className: "action-neutral"
      };
    }
    return {
      label: label,
      category: mapped.category,
      className: mapped.className
    };
  }

  function renderActionBadge(action){
    var cfg = getActionBadgeConfig(action);
    return '<span class="action-badge ' + cfg.className + '" title="' + escapeHtml(cfg.label) + '">' + escapeHtml(cfg.label) + "</span>";
  }

  function canEditG(){
    try {
      var role = (window.__USER__ && window.__USER__.role != null) ? Number(window.__USER__.role) : null;
      return role === 0 || role === 1 || role === 2;
    } catch (_) { return false; }
  }

  function canReverterCancelado(){
    try {
      var role = (window.__USER__ && window.__USER__.role != null) ? Number(window.__USER__.role) : null;
      return role === 0 || role === 1;
    } catch (_) { return false; }
  }

  function apiBaseUrl(){
    var api = (window.TRACK_API_URL || "").replace(/\/+$/, "");
    if (!api.endsWith("/api")) api += "/api";
    return api;
  }

  function fmtCurto(ts){
    if (!ts) return "";
    var d = (ts instanceof Date) ? ts : new Date(ts);
    if (isNaN(d.getTime())) return "";
    var pad = function(v){ return String(v).padStart(2, "0"); };
    var hora = pad(d.getHours()) + ":" + pad(d.getMinutes());
    var hoje = new Date();
    if (d.toDateString() === hoje.toDateString()) return "hoje " + hora;
    var data = pad(d.getDate()) + "/" + pad(d.getMonth() + 1);
    if (d.getFullYear() !== hoje.getFullYear()) data += "/" + String(d.getFullYear()).slice(-2);
    return data + " " + hora;
  }

  function mesmaPessoa(a, b){
    var na = String(a || "").trim().toLowerCase();
    var nb = String(b || "").trim().toLowerCase();
    return !!na && na === nb;
  }

  function attr(v){
    return escapeHtml(String(v == null ? "" : v));
  }

  // =====================================================================
  // Categorias de pacote grande (G)
  // =====================================================================
  var CATEGORIAS_G = [];

  function garantirOpcaoTamanho(id, nome){
    if (!f.tamanho || !id) return;
    var existe = Array.prototype.some.call(f.tamanho.options, function(o){ return o.value === String(id); });
    if (existe) return;
    var opt = document.createElement("option");
    opt.value = String(id);
    opt.textContent = "Só " + (nome || ("categoria " + id));
    f.tamanho.appendChild(opt);
  }

  function preencherFiltroTamanho(){
    if (!f.tamanho) return;
    var atual = f.tamanho.value;
    f.tamanho.innerHTML =
      '<option value="">Todos</option>' +
      '<option value="g">Só pacotes grandes</option>' +
      CATEGORIAS_G.map(function(c){
        return '<option value="' + attr(c.id) + '">Só ' + escapeHtml(c.nome) + "</option>";
      }).join("");
    if (atual && !Array.prototype.some.call(f.tamanho.options, function(o){ return o.value === atual; })) {
      garantirOpcaoTamanho(atual, "");
    }
    f.tamanho.value = atual;
  }

  function carregarCategoriasG(){
    return fetch(apiBaseUrl() + "/entregadores/precos/categorias-g", { credentials: "include" })
      .then(function(r){ return r.ok ? r.json() : []; })
      .then(function(list){
        CATEGORIAS_G = (Array.isArray(list) ? list : [])
          .filter(function(c){ return c && c.ativo !== false; })
          .sort(function(a, b){ return (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || a.id - b.id; });
        preencherFiltroTamanho();
      })
      .catch(function(){ CATEGORIAS_G = []; });
  }

  function chipTamanho(r, clicavel){
    if (!r.is_grande) return "";
    var nome = r.categoria_g_nome || "G";
    if (clicavel) {
      return '<button type="button" class="reg-g-chip" data-tamanho="' + attr(getRowId(r)) + '" title="Pacote grande ' + attr(nome) + ' — alterar tamanho" aria-haspopup="menu">' + escapeHtml(nome) + "</button>";
    }
    return '<span class="reg-g-chip" title="Pacote grande ' + attr(nome) + '">' + escapeHtml(nome) + "</span>";
  }

  function renderTable(rows){
    if (!tblBody) return;
    if (!rows?.length){
      tblBody.innerHTML =
        '<tr><td colspan="7" class="text-muted text-center py-4">Sem registros.</td></tr>';
      return;
    }

    var canG = canEditG();
    tblBody.innerHTML = rows
      .map(r => {
        var rid = getRowId(r);
        var isCancelado = String(r.status || "").toLowerCase() === "cancelado";
        var rowClass = "registro-row clickable-row" + (isCancelado ? " table-danger-subtle bg-danger-subtle" : "");
        var statusBadgeClass = "status-badge " + getStatusClass(r.status);
        var acaoLabel = getActionBadgeConfig(r.acao).label;
        var acaoTexto = [acaoLabel === "Sem ação" ? "" : acaoLabel, r.tsAcaoCurto].filter(Boolean).join(" · ");
        var executor = String(r.executado_por || "").trim();
        var porOutro = executor && executor !== "—" && !mesmaPessoa(executor, r.entregador)
          ? '<span class="reg-sub">por ' + escapeHtml(executor) + "</span>"
          : "";
        var etiqueta = '<button type="button" class="reg-acao" title="Gerar etiqueta" aria-label="Gerar etiqueta" data-etiqueta="' + attr(r.codigo_interno || r.codigo) + '" data-id-saida="' + attr(rid) + '" data-servico="' + attr(r.servico) + '"><i class="ri-printer-line"></i></button>';
        var podeTamanho = canG && String(r.status || "").toLowerCase() !== "entregue";
        var tamanho = podeTamanho
          ? '<button type="button" class="reg-acao" title="Tamanho do pacote" aria-label="Tamanho do pacote" aria-haspopup="menu" data-tamanho="' + attr(rid) + '"><i class="ri-box-3-line"></i></button>'
          : "";
        var removerLeitura = '<button type="button" class="reg-acao text-danger" title="Remover leitura" aria-label="Remover leitura" data-remover-leitura="' + attr(rid) + '" data-codigo="' + attr(r.codigo_exibicao || r.codigo || "") + '"><i class="ri-delete-bin-line"></i></button>';
        return `
          <tr data-id="${attr(rid)}" class="${rowClass}">
            <td class="reg-col-chk"><input type="checkbox" class="rowchk form-check-input" aria-label="Selecionar ${attr(r.codigo_exibicao || r.codigo)}" /></td>
            <td class="reg-col-pacote">
              <span class="reg-codigo">${escapeHtml(r.codigo_exibicao || r.codigo || "-")}</span>
              <div class="reg-linha2">${servicoBadgeHtml(r.servico)}${chipTamanho(r, podeTamanho)}</div>
            </td>
            <td class="reg-col-situacao">
              <span class="${statusBadgeClass}">${escapeHtml(r.status || "-")}</span>
              ${acaoTexto ? '<span class="reg-sub">' + escapeHtml(acaoTexto) + "</span>" : ""}
            </td>
            <td class="reg-col-responsavel" data-col="responsavel">
              <span class="reg-pessoa">${escapeHtml(formatPersonNameOrDash(r.entregador))}</span>
              ${porOutro}
            </td>
            <td class="reg-col-base reg-base" data-col="base">${escapeHtml(r.seller || "-")}</td>
            <td class="reg-col-entrada" data-col="entrada" title="${attr(r.tsEntradaFmt)}">${escapeHtml(r.tsEntradaCurto || "-")}</td>
            <td class="reg-col-acoes">${etiqueta}${tamanho}${removerLeitura}</td>
          </tr>`;
      })
      .join("");
  }

  // =====================================================================
  // Menu de tamanho (linha e lote)
  // =====================================================================
  var menuTamanho = qs("#reg-tamanho-menu");
  var menuTamanhoIds = [];
  var menuTamanhoAnchor = null;

  function itemTamanho(valor, nome, descricao, marcado){
    return '<button type="button" class="dropdown-item' + (marcado ? " active" : "") + '" role="menuitemradio" aria-checked="' + (marcado ? "true" : "false") + '" data-categoria="' + attr(valor) + '">' +
      '<span class="reg-tamanho-check">' + (marcado ? '<i class="ri-check-line"></i>' : "") + "</span>" +
      "<span>" + escapeHtml(nome) + (descricao ? "<small>" + escapeHtml(descricao) + "</small>" : "") + "</span>" +
    "</button>";
  }

  function fecharMenuTamanho(restaurarFoco){
    if (!menuTamanho || !menuTamanho.classList.contains("show")) return;
    menuTamanho.classList.remove("show");
    menuTamanhoIds = [];
    if (restaurarFoco === true && menuTamanhoAnchor && document.contains(menuTamanhoAnchor)) menuTamanhoAnchor.focus();
    menuTamanhoAnchor = null;
  }

  function abrirMenuTamanho(anchor, ids, atualConhecido){
    if (!menuTamanho || !ids.length) return;
    if (!CATEGORIAS_G.length) {
      notify("Nenhuma categoria de pacote grande ativa. Cadastre em Cadastros > Preços de Entrega.", "info");
      return;
    }
    menuTamanhoIds = ids.slice();
    menuTamanhoAnchor = anchor;
    var atual = atualConhecido != null ? atualConhecido : null;
    if (atual == null && ids.length === 1) {
      var row = state.rows.find(function(r){ return String(getRowId(r)) === String(ids[0]); });
      atual = row && row.is_grande ? String(row.categoria_g_id || "") : "";
    }
    var titulo = ids.length > 1 ? "Tamanho de " + ids.length + " pacotes" : "Tamanho do pacote";
    menuTamanho.innerHTML =
      '<div class="reg-tamanho-titulo">' + escapeHtml(titulo) + "</div>" +
      itemTamanho("", "Normal", "Sem adicional de pacote grande", atual === "") +
      CATEGORIAS_G.map(function(c){
        return itemTamanho(c.id, c.nome, c.descricao, atual === String(c.id));
      }).join("");
    menuTamanho.classList.add("show");

    var rect = anchor.getBoundingClientRect();
    var mw = menuTamanho.offsetWidth;
    var mh = menuTamanho.offsetHeight;
    var left = Math.max(8, Math.min(rect.right - mw, window.innerWidth - mw - 8));
    var top = rect.bottom + 4;
    if (top + mh > window.innerHeight - 8) top = Math.max(8, rect.top - mh - 4);
    menuTamanho.style.left = left + "px";
    menuTamanho.style.top = top + "px";
    var foco = menuTamanho.querySelector(".dropdown-item.active") || menuTamanho.querySelector(".dropdown-item");
    if (foco) foco.focus();
  }

  function patchTamanho(id, categoriaId){
    return fetch(apiBaseUrl() + "/saidas/" + encodeURIComponent(id), {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoria_g_id: categoriaId })
    }).then(function(res){
      if (res.ok) return { id: id, ok: true };
      return res.json().catch(function(){ return null; }).then(function(payload){
        var detalhe = payload && payload.detail;
        var msg;
        if (res.status === 403) {
          msg = "Você não tem permissão para alterar o tamanho.";
        } else if (detalhe && detalhe.code === "STATUS_FINALIZADO") {
          msg = String(detalhe.status_atual || "").toLowerCase() === "cancelado"
            ? "Pacotes cancelados não podem mudar de tamanho."
            : "Pacotes entregues não podem mudar de tamanho.";
        } else {
          msg = parseApiDetailMessage(payload, "Não foi possível alterar o tamanho.");
        }
        return { id: id, ok: false, erro: msg };
      });
    }).catch(function(){
      return { id: id, ok: false, erro: "Sem conexão. Tente novamente." };
    });
  }

  async function aplicarTamanho(ids, valor){
    var categoriaId = valor ? Number(valor) : null;
    var categoria = CATEGORIAS_G.find(function(c){ return String(c.id) === String(valor); }) || null;
    var resultados = [];
    var fila = ids.slice();
    async function worker(){
      while (fila.length) {
        resultados.push(await patchTamanho(fila.shift(), categoriaId));
      }
    }
    await Promise.all([worker(), worker(), worker(), worker()]);

    var oks = resultados.filter(function(r){ return r.ok; });
    var falhas = resultados.filter(function(r){ return !r.ok; });
    oks.forEach(function(res){
      var row = state.rows.find(function(r){ return String(getRowId(r)) === String(res.id); });
      if (!row) return;
      row.is_grande = !!categoria;
      row.categoria_g_id = categoria ? categoria.id : null;
      row.categoria_g_nome = categoria ? categoria.nome : null;
    });
    if (oks.length) bustListCache();
    renderTable(state.rows);
    if (chkAll) chkAll.checked = false;
    updateEditButtonState();

    if (ids.length === 1) {
      if (falhas.length) notify(falhas[0].erro, "error");
      return oks.length > 0;
    }
    if (!falhas.length) {
      notify(oks.length + " pacotes marcados como " + (categoria ? categoria.nome : "Normal") + ".", "success");
    } else {
      notify(oks.length + " de " + ids.length + " pacotes alterados. " + falhas[0].erro, oks.length ? "warning" : "error");
    }
    return oks.length > 0;
  }

  if (menuTamanho) {
    menuTamanho.addEventListener("click", function(e){
      var item = e.target.closest("[data-categoria]");
      if (!item) return;
      var ids = menuTamanhoIds.slice();
      var valor = item.getAttribute("data-categoria");
      fecharMenuTamanho();
      aplicarTamanho(ids, valor).then(function(ok){
        if (ok && ids.length === 1 && detailPanel && detailPanel.classList.contains("open")) {
          openDetailPanel(ids[0]);
        }
      });
    });
    menuTamanho.addEventListener("keydown", function(e){
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      var itens = qsa("#reg-tamanho-menu .dropdown-item");
      var i = itens.indexOf(document.activeElement);
      var prox = e.key === "ArrowDown" ? i + 1 : i - 1;
      if (itens[(prox + itens.length) % itens.length]) itens[(prox + itens.length) % itens.length].focus();
      e.preventDefault();
    });
    document.addEventListener("click", function(e){
      if (!menuTamanho.classList.contains("show")) return;
      if (menuTamanho.contains(e.target) || (menuTamanhoAnchor && menuTamanhoAnchor.contains(e.target))) return;
      fecharMenuTamanho();
    });
    document.addEventListener("keydown", function(e){
      if (e.key === "Escape") fecharMenuTamanho(true);
    });
    window.addEventListener("resize", function(){ fecharMenuTamanho(); });
    window.addEventListener("scroll", function(e){
      if (menuTamanho.contains(e.target)) return;
      fecharMenuTamanho();
    }, true);
  }

  var btnTamanhoSelecionados = qs("#btn-tamanho-selected");
  if (btnTamanhoSelecionados) {
    btnTamanhoSelecionados.addEventListener("click", function(e){
      e.stopPropagation();
      if (menuTamanho && menuTamanho.classList.contains("show")) { fecharMenuTamanho(); return; }
      abrirMenuTamanho(btnTamanhoSelecionados, getSelectedIds());
    });
  }

  // =====================================================================
  // Colunas visíveis (preferência do navegador)
  // =====================================================================
  var COLUNAS_KEY = "registros.colunas.ocultas.v1";
  var COLUNAS_OPCIONAIS = ["responsavel", "base", "entrada"];

  function lerColunasOcultas(){
    try {
      var v = JSON.parse(localStorage.getItem(COLUNAS_KEY) || "[]");
      return Array.isArray(v) ? v.filter(function(c){ return COLUNAS_OPCIONAIS.indexOf(c) >= 0; }) : [];
    } catch (_) { return []; }
  }

  function aplicarColunas(){
    var ocultas = lerColunasOcultas();
    var tabela = qs("#reg-table");
    COLUNAS_OPCIONAIS.forEach(function(c){
      if (tabela) tabela.classList.toggle("reg-oculta-" + c, ocultas.indexOf(c) >= 0);
      var chk = qs("#col-" + c);
      if (chk) chk.checked = ocultas.indexOf(c) < 0;
    });
  }

  qsa(".reg-coluna-toggle").forEach(function(chk){
    chk.addEventListener("change", function(){
      var ocultas = COLUNAS_OPCIONAIS.filter(function(c){
        var el = qs("#col-" + c);
        return el && !el.checked;
      });
      try { localStorage.setItem(COLUNAS_KEY, JSON.stringify(ocultas)); } catch (_) {}
      aplicarColunas();
    });
  });
  aplicarColunas();

  // =====================================================================
  // PAGINAÇÃO
  // =====================================================================
function updatePager() {
  const totalPages = Math.max(1, Math.ceil(state.total / state.pageSize));
  const page = state.page;

  const start = (page - 1) * state.pageSize + 1;
  const end = Math.min(state.total, page * state.pageSize);

  // Informações (CENTRO & ESQUERDA)
  const pagerInfo = qs("#pager-info");
  if (pagerInfo)
    pagerInfo.textContent = `Exibindo ${start} a ${end} de ${state.total}`;

  const pagerSummary = qs("#pager-summary");
  if (pagerSummary)
    pagerSummary.textContent = `Página ${page} de ${totalPages}`;

  // Botões
  const btnFirst = qs("#pager-first");
  const btnPrev  = qs("#pager-prev");
  const btnNext  = qs("#pager-next");
  const btnLast  = qs("#pager-last");

  if (btnFirst) btnFirst.disabled = page <= 1;
  if (btnPrev)  btnPrev.disabled  = page <= 1;
  if (btnNext)  btnNext.disabled  = page >= totalPages;
  if (btnLast)  btnLast.disabled  = page >= totalPages;
}


function setupPagerEvents() {
  const btnFirst = qs("#pager-first");
  const btnPrev  = qs("#pager-prev");
  const btnNext  = qs("#pager-next");
  const btnLast  = qs("#pager-last");

  if (btnFirst) btnFirst.onclick = () => {
    state.page = 1;
    refresh();
  };

  if (btnPrev) btnPrev.onclick = () => {
    if (state.page > 1) {
      state.page--;
      refresh();
    }
  };

  if (btnNext) btnNext.onclick = () => {
    const totalPages = Math.ceil(state.total / state.pageSize);
    if (state.page < totalPages) {
      state.page++;
      refresh();
    }
  };

  if (btnLast) btnLast.onclick = () => {
    state.page = Math.ceil(state.total / state.pageSize);
    refresh();
  };

  if (f.pageSize) {
    f.pageSize.addEventListener("change", function() {
      var nextPageSize = parseInt(f.pageSize.value || "50", 10);
      if (!Number.isFinite(nextPageSize) || nextPageSize <= 0) nextPageSize = 50;
      if (nextPageSize === state.pageSize) return;
      state.pageSize = nextPageSize;
      state.page = 1;
      refresh();
    });
  }
}


  setupPagerEvents();

  // =====================================================================
  // Garantir que __USER__ está carregado antes de renderizar (para coluna G)
  // =====================================================================
  function ensureUserForG() {
    if (window.__USER__ != null) return Promise.resolve();
    if (typeof window.ensureAuthUser === "function") {
      return window.ensureAuthUser().then(function(user) {
        if (user) window.__USER__ = user;
      });
    }
    var api = (window.TRACK_API_URL || "").replace(/\/+$/, "");
    if (!api.endsWith("/api")) api += "/api";
    return fetch(api + "/auth/me", { credentials: "include", headers: { Accept: "application/json" } })
      .then(function(r) { return r.ok ? r.json() : null; })
      .then(function(user) { if (user) window.__USER__ = user; });
  }

  function setListLoading(show) {
    loadingState.active = !!show;
    if (regListLoading) {
      regListLoading.classList.toggle("d-none", !show);
      regListLoading.setAttribute("aria-hidden", show ? "false" : "true");
    }
    if (topLoadingBadge) topLoadingBadge.classList.toggle("d-none", !show);
    if (btnFiltroAplicar) btnFiltroAplicar.disabled = !!show;
    if (btnFiltroLimpar) btnFiltroLimpar.disabled = !!show;
    if (btnFiltroCancelar) btnFiltroCancelar.disabled = !!show;
    if (btnFiltrosIcon) btnFiltrosIcon.disabled = !!show;
    var btnExportarRegistros = document.getElementById("btnExportarRegistros");
    if (btnExportarRegistros) btnExportarRegistros.disabled = !!show;
    if (periodBtnReg) periodBtnReg.disabled = !!show;
    qsa('input[name="flt-criterio-data"]').forEach(function(el){ el.disabled = !!show; });
    if (f.localizar) f.localizar.disabled = !!show;
    if (fltBase) fltBase.disabled = !!show;
    syncEntregadorDisabled();
    if (f.tamanho) f.tamanho.disabled = !!show;
    (f.servicoToggles || []).forEach(function(el){ el.disabled = !!show; });
    (f.statusToggles || []).forEach(function(el){ el.disabled = !!show; });
    (f.acaoToggles || []).forEach(function(el){ el.disabled = !!show; });
    if (f.pageSize) f.pageSize.disabled = !!show;
    var btnFirst = qs("#pager-first");
    var btnPrev  = qs("#pager-prev");
    var btnNext  = qs("#pager-next");
    var btnLast  = qs("#pager-last");
    [btnFirst, btnPrev, btnNext, btnLast].forEach(function(btn){
      if (!btn) return;
      if (show) {
        btn.dataset.prevDisabled = btn.disabled ? "1" : "0";
        btn.disabled = true;
      } else {
        btn.disabled = btn.dataset.prevDisabled === "1";
        delete btn.dataset.prevDisabled;
      }
    });
  }

  function bustListCache() {
    if (window.TrackAPI && typeof TrackAPI.invalidateListSaidasCache === "function") {
      TrackAPI.invalidateListSaidasCache();
    }
  }

  // =====================================================================
  // refresh() — busca e atualiza tabela
  // =====================================================================
  function refresh(autoFit){
    var seq = ++loadingState.refreshSeq;
    setListLoading(true);
    ensureUserForG()
      .then(function() {
        const params = readFilters();
        var exportFilters = {};
        Object.keys(params).forEach(function (k) {
          if (k === "limit" || k === "offset" || k === "sort") return;
          exportFilters[k] = params[k];
        });
        state.lastExportFilters = exportFilters;
        params.limit = state.pageSize;
        params.offset = (state.page - 1) * state.pageSize;
        return TrackAPI.listSaidas(params);
      })
      .then(function(res) {
        if (seq !== loadingState.refreshSeq) return;
        if (!res || res.error){
          notify("Erro ao carregar registros", "error");
          return;
        }

        state.rows = (res.rows || res.items || []).map(normalizeRow);
        state.total = res.total || 0;

        renderTable(state.rows);
        updatePager();
        updateSummaryCards(res);   // <<< resumo 100% do backend

        if (autoFit) augmentEntregadoresFromRows(state.rows);
      })
      .catch(function() {
        if (seq !== loadingState.refreshSeq) return;
        notify("Erro ao carregar registros", "error");
      })
      .finally(function() {
        if (seq === loadingState.refreshSeq) setListLoading(false);
      });
  }

  // =====================================================================
  // Seleção e botões Editar / Excluir
  // =====================================================================
  function getSelectedIds(){
    return qsa(".rowchk:checked")
      .map(chk => chk.closest("tr")?.getAttribute("data-id"))
      .filter(Boolean);
  }

  function updateEditButtonState(){
    if (!btnEdit) return;
    var n = getSelectedIds().length;
    btnEdit.disabled = n === 0;
    var textEl = document.getElementById("btn-edit-selected-text");
    if (textEl) textEl.textContent = "Editar selecionados (" + n + ")";
    btnEdit.classList.toggle("d-none", n === 0);
    var btnTam = document.getElementById("btn-tamanho-selected");
    if (btnTam) btnTam.classList.toggle("d-none", n === 0 || !canEditG());
  }

  if (tblBody){
    tblBody.addEventListener("change", (e) => {
      if (e.target.matches(".rowchk")) updateEditButtonState();
    });

    tblBody.addEventListener("click", function(e) {
      var btn = e.target.closest("[data-etiqueta]");
      if (btn) {
        var codigo = btn.dataset.etiqueta;
        if (!codigo) return;
        e.preventDefault();
        e.stopPropagation();
        var idSaida = btn.dataset.idSaida ? parseInt(btn.dataset.idSaida, 10) : null;
        var servico = btn.dataset.servico || null;
        escolherGeracaoEtiqueta({ codigo: codigo, id_saida: idSaida, servico: servico });
        return;
      }
      var btnTamanho = e.target.closest("[data-tamanho]");
      if (btnTamanho) {
        e.preventDefault();
        e.stopPropagation();
        if (menuTamanho && menuTamanho.classList.contains("show") && menuTamanhoAnchor === btnTamanho) {
          fecharMenuTamanho();
          return;
        }
        abrirMenuTamanho(btnTamanho, [btnTamanho.getAttribute("data-tamanho")]);
        return;
      }
      var btnRemoverLeitura = e.target.closest("[data-remover-leitura]");
      if (btnRemoverLeitura) {
        e.preventDefault();
        e.stopPropagation();
        var idRemover = btnRemoverLeitura.getAttribute("data-remover-leitura");
        var codigoRemover = btnRemoverLeitura.getAttribute("data-codigo") || "";
        if (idRemover) removerLeituraPedido(idRemover, codigoRemover);
        return;
      }
      if (e.target.closest(".reg-col-chk")) return;
      var tr = e.target.closest("tr[data-id]");
      if (tr) {
        var id = tr.getAttribute("data-id");
        if (id) openDetailPanel(id);
      }
    });
  }

  function isCodigoEnvioProprio(codigo) {
    return /^RTE[0-9]{11,}$/i.test(String(codigo || "").trim());
  }

  function escolherGeracaoEtiqueta(opts) {
    var codigo = opts && opts.codigo ? String(opts.codigo).trim() : "";
    if (!codigo) return;
    if (!isCodigoEnvioProprio(codigo) || !window.Swal) {
      gerarEtiquetaPdf(opts);
      return;
    }
    Swal.fire({
      title: "Envio próprio do sistema",
      text: "Este código foi gerado pelo ROTEVO. O que deseja gerar?",
      icon: "question",
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: "Etiqueta de envio (reimpressão)",
      denyButtonText: "Somente QR Code",
      cancelButtonText: "Cancelar",
      reverseButtons: true,
    }).then(function (result) {
      if (result.isConfirmed) reimprimirEtiquetaEnvioProprio(codigo);
      else if (result.isDenied) gerarEtiquetaPdf(opts);
    });
  }

  function reimprimirEtiquetaEnvioProprio(codigo) {
    var apiUrl = window.getTrackApiUrl() + "/etiquetas/envios-proprios/reimpressao/" + encodeURIComponent(codigo);
    fetch(apiUrl, {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/pdf" },
    })
      .then(function (res) {
        if (!res.ok) {
          return res.json().then(function (body) {
            var d = body.detail || body.message || "Erro ao reimprimir etiqueta";
            if (typeof d !== "string") d = "Erro ao reimprimir etiqueta";
            throw new Error(d);
          }).catch(function (e) {
            if (e instanceof Error && e.message) throw e;
            throw new Error("Erro ao reimprimir etiqueta");
          });
        }
        return res.blob();
      })
      .then(function (blob) {
        var url = URL.createObjectURL(blob);
        window.open(url, "_blank");
      })
      .catch(function (err) {
        notify(err.message || "Falha ao reimprimir etiqueta de envio.", "error");
      });
  }

  function gerarEtiquetaPdf(opts) {
    var codigo = typeof opts === "string" ? opts : (opts?.codigo || "");
    if (!codigo) return;
    var apiUrl = window.getTrackApiUrl() + "/etiquetas/gerar";
    var body = { codigo: codigo };
    if (opts?.id_saida != null && !isNaN(opts.id_saida)) body.id_saida = opts.id_saida;
    if (opts?.servico) body.servico = opts.servico;
    fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body)
    })
      .then(function(res) {
        if (!res.ok) {
          return res.json().then(function(body) {
            throw new Error(body.detail || body.message || "Erro ao gerar etiqueta");
          }).catch(function() {
            throw new Error("Erro ao gerar etiqueta");
          });
        }
        var aviso = res.headers.get("X-Etiqueta-Aviso") || "";
        return res.blob().then(function(blob) {
          return { blob: blob, aviso: aviso };
        });
      })
      .then(function(out) {
        var url = URL.createObjectURL(out.blob);
        window.open(url, "_blank");
        if (out.aviso === "qr_ml_incompleto") {
          notify("A etiqueta oficial do Mercado Livre ainda não está disponível. O QR saiu só com o número do envio; leia a etiqueta original na coleta ou gere de novo mais tarde.", "warning");
        }
      })
      .catch(function(err) {
        notify(err.message || "Falha ao gerar etiqueta.", "error");
      });
  }

  // =====================================================================
  // Painel Detalhe + Histórico (clique na linha)
  // =====================================================================
  var detailOverlay = document.getElementById("reg-detail-panel-overlay");
  var detailPanel = document.getElementById("reg-detail-panel");
  var detailTitleCodigo = document.getElementById("reg-detail-codigo");
  var detailLoading = document.getElementById("reg-detail-loading");
  var detailBody = document.getElementById("reg-detail-body");
  var detailContent = document.getElementById("reg-detail-content");
  var detailHistorical = document.getElementById("reg-detail-historical");
  var detailError = document.getElementById("reg-detail-error");
  var detailCloseBtn = document.getElementById("reg-detail-close");
  var detailCopyBtn = document.getElementById("reg-detail-copy");
  var detailFetchSeq = 0;

  function fmtDt(d) {
    if (!d) return "—";
    try {
      var x = typeof d === "string" ? new Date(d) : d;
      return isNaN(x.getTime()) ? "—" : x.toLocaleString("pt-BR");
    } catch (_) { return "—"; }
  }

  function formatRelativoAtualizado(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    var diffMs = Date.now() - d.getTime();
    if (diffMs < 0) diffMs = 0;
    var min = Math.floor(diffMs / 60000);
    if (min < 1) return "Atualizado agora";
    if (min < 60) return "Atualizado há " + min + " min";
    var h = Math.floor(min / 60);
    if (h < 24) return "Atualizado há " + h + " h";
    var days = Math.floor(h / 24);
    if (days === 1) return "Atualizado ontem";
    if (days < 7) return "Atualizado há " + days + " dias";
    return "Atualizado em " + fmtDt(iso);
  }

  /** Tentativa vigente no momento do evento (1 + liberações anteriores). */
  function tentativaNoMomento(historico, eventIndex) {
    var n = 1;
    for (var i = 0; i < eventIndex; i++) {
      var ev = String((historico[i] && historico[i].evento) || "").toLowerCase();
      if (ev.indexOf("nova_tentativa") !== -1 || ev.indexOf("liberacao_ausencias") !== -1) n += 1;
    }
    return n;
  }

  function grupoFotoKey(evento, tentativa) {
    return String(evento || "legacy").toLowerCase() + ":" + String(tentativa || 1);
  }

  /** Infere evento tipado pelo path da key (ex.: saida/1/devolucao/a.jpg). */
  function inferEventoFromFotoKey(key) {
    var k = String(key || "").toLowerCase();
    if (k.indexOf("/devolucao/") !== -1) return "devolucao";
    if (k.indexOf("/lancar_avulso/") !== -1) return "lancar_avulso";
    if (k.indexOf("/entregue/") !== -1) return "entregue";
    if (k.indexOf("/ausente/") !== -1) return "ausente";
    return null;
  }

  /**
   * Monta mapa evento:tentativa -> [{ url, globalIndex, createdAt, ... }].
   * fotosTipadas: [{ key, evento, tentativa, created_at }]; urlsByKey: { key: url }.
   */
  function buildPhotoGroups(fotosTipadas, urlsByKey, fotoKeysOrder) {
    var groups = {};
    var list = Array.isArray(fotosTipadas) && fotosTipadas.length
      ? fotosTipadas
      : (fotoKeysOrder || []).map(function(key) {
          return { key: key, evento: "legacy", tentativa: 1 };
        });
    list.forEach(function(item, idx) {
      var key = String((item && item.key) || "").trim();
      if (!key) return;
      var url = urlsByKey[key];
      if (!url) return;
      // Path tipado manda sobre metadata (evita entregue com key …/devolucao/…).
      var inferredEv = inferEventoFromFotoKey(key);
      var ev = inferredEv || String((item && item.evento) || "legacy").toLowerCase() || "legacy";
      var tent = Number(item && item.tentativa) || 1;
      var gkey = grupoFotoKey(ev, tent);
      var globalIndex = Array.isArray(fotoKeysOrder) ? fotoKeysOrder.indexOf(key) : -1;
      if (globalIndex < 0) globalIndex = idx;
      if (!groups[gkey]) groups[gkey] = [];
      groups[gkey].push({
        url: url,
        globalIndex: globalIndex,
        key: key,
        evento: ev,
        tentativa: tent,
        createdAt: (item && (item.created_at || item.createdAt)) || null
      });
    });
    return groups;
  }

  function flattenPhotoGroups(groups, kind) {
    var photos = [];
    var prefix = kind + ":";
    Object.keys(groups || {}).forEach(function(k) {
      if (k.indexOf(prefix) !== 0) return;
      (groups[k] || []).forEach(function(p) { photos.push(p); });
    });
    return photos;
  }

  /** Lista plana ordenada por globalIndex para galeria do lightbox. */
  function flattenAllPhotos(photoGroups) {
    var photos = [];
    Object.keys(photoGroups || {}).forEach(function(k) {
      (photoGroups[k] || []).forEach(function(p) { photos.push(p); });
    });
    photos.sort(function(a, b) {
      return (Number(a.globalIndex) || 0) - (Number(b.globalIndex) || 0);
    });
    return photos;
  }

  function resolveEventIndexForPhoto(historico, eventIndexes, photo) {
    if (!eventIndexes.length) return -1;
    var photoTs = photo && photo.createdAt ? Date.parse(photo.createdAt) : NaN;
    if (!isNaN(photoTs)) {
      // Foto costuma ser enviada antes do registro da ausência: liga à 1ª ausência com horário >= foto.
      for (var j = 0; j < eventIndexes.length; j++) {
        var evIdx = eventIndexes[j];
        var evTs = Date.parse((historico[evIdx] && historico[evIdx].timestamp) || "");
        if (!isNaN(evTs) && evTs >= photoTs) return evIdx;
      }
      return eventIndexes[eventIndexes.length - 1];
    }
    var tent = Number(photo && photo.tentativa) || 1;
    for (var k = 0; k < eventIndexes.length; k++) {
      if (tentativaNoMomento(historico, eventIndexes[k]) === tent) return eventIndexes[k];
    }
    // Fallback posicional pelo número da tentativa (1-based).
    var byOrdinal = eventIndexes[tent - 1];
    return typeof byOrdinal === "number" ? byOrdinal : eventIndexes[eventIndexes.length - 1];
  }

  /**
   * Associa cada foto ao evento de ausência/entrega correspondente.
   * Prioriza created_at (corrige tentativa duplicada) e cai para tentativa do momento.
   */
  function mapPhotosToEventIndexes(historico, groups, kind) {
    var eventIndexes = [];
    historico.forEach(function(item, i) {
      var match =
        kind === "ausente"
          ? isEventoAusencia(item.evento)
          : kind === "devolucao"
            ? isEventoDevolucao(item.evento)
            : isEventoEntrega(item.evento);
      if (match) eventIndexes.push(i);
    });
    var map = {};
    if (!eventIndexes.length) return map;
    flattenPhotoGroups(groups, kind).forEach(function(photo) {
      var target = resolveEventIndexForPhoto(historico, eventIndexes, photo);
      if (target < 0) return;
      if (!map[target]) map[target] = [];
      map[target].push(photo);
    });
    return map;
  }

  function isEventoLancarAvulso(ev) {
    return String(ev || "").toLowerCase().replace(/\s+/g, "_") === "lancar_avulso";
  }

  /** Eventos de criação em coleta/entrada onde a foto de avulso também pode aparecer. */
  function isEventoOrigemAvulso(ev) {
    var e = String(ev || "").toLowerCase().replace(/\s+/g, "_");
    return e === "lancar_avulso" || e === "criado_coleta" || e === "entrada_base";
  }

  function buildEventPhotoMaps(historico, groups) {
    var ausenciaMap = mapPhotosToEventIndexes(historico, groups, "ausente");
    var entregaMap = mapPhotosToEventIndexes(historico, groups, "entregue");
    var devolucaoMap = mapPhotosToEventIndexes(historico, groups, "devolucao");
    var avulsoMap = {};
    var avulsoIndexes = [];
    historico.forEach(function(item, i) {
      if (isEventoLancarAvulso(item.evento)) avulsoIndexes.push(i);
    });
    // Coleta/entrada gravam criado_coleta ou entrada_base (não lancar_avulso).
    if (!avulsoIndexes.length) {
      historico.forEach(function(item, i) {
        if (isEventoOrigemAvulso(item.evento)) avulsoIndexes.push(i);
      });
    }
    flattenPhotoGroups(groups, "lancar_avulso").forEach(function(photo) {
      var target = resolveEventIndexForPhoto(historico, avulsoIndexes, photo);
      if (target < 0 && avulsoIndexes.length) target = avulsoIndexes[avulsoIndexes.length - 1];
      if (target < 0) return;
      if (!avulsoMap[target]) avulsoMap[target] = [];
      avulsoMap[target].push(photo);
    });
    var legacy = groups[grupoFotoKey("legacy", 1)] || [];
    if (legacy.length) {
      legacy.forEach(function(photo) {
        var inferred = inferEventoFromFotoKey(photo && photo.key);
        if (inferred === "devolucao") {
          var lastDev = findLastHistoricoIndexByKeys(historico, isEventoDevolucao);
          if (lastDev >= 0) {
            if (!devolucaoMap[lastDev]) devolucaoMap[lastDev] = [];
            devolucaoMap[lastDev].push(photo);
          }
          return;
        }
        var lastEntrega = findLastHistoricoIndexByKeys(historico, isEventoEntrega);
        var lastAusencia = findLastHistoricoIndexByKeys(historico, isEventoAusencia);
        var lastAvulso = findLastHistoricoIndexByKeys(historico, isEventoOrigemAvulso);
        var absIndexes = [];
        var entIndexes = [];
        historico.forEach(function(item, i) {
          if (isEventoAusencia(item.evento)) absIndexes.push(i);
          if (isEventoEntrega(item.evento)) entIndexes.push(i);
        });
        var target = -1;
        if (photo.createdAt && (absIndexes.length || entIndexes.length)) {
          var all = absIndexes.concat(entIndexes).sort(function(a, b) { return a - b; });
          target = resolveEventIndexForPhoto(historico, all, photo);
        } else {
          target = lastEntrega >= 0 ? lastEntrega : (lastAusencia >= 0 ? lastAusencia : lastAvulso);
        }
        if (target < 0) return;
        if (isEventoEntrega(historico[target].evento)) {
          if (!entregaMap[target]) entregaMap[target] = [];
          entregaMap[target].push(photo);
        } else if (isEventoAusencia(historico[target].evento)) {
          if (!ausenciaMap[target]) ausenciaMap[target] = [];
          ausenciaMap[target].push(photo);
        } else if (isEventoOrigemAvulso(historico[target].evento)) {
          if (!avulsoMap[target]) avulsoMap[target] = [];
          avulsoMap[target].push(photo);
        }
      });
    }
    return {
      ausenciaMap: ausenciaMap,
      entregaMap: entregaMap,
      avulsoMap: avulsoMap,
      devolucaoMap: devolucaoMap,
    };
  }

  /** Índice global da 1ª foto do último evento com comprovante (para export/share). */
  function indexExportUltimoEvento(historico, groups) {
    var maps = buildEventPhotoMaps(historico, groups);
    // Devolução tem prioridade: pacote cancelado ainda deve exportar o comprovante dela.
    for (var d = historico.length - 1; d >= 0; d--) {
      var fotosDev = maps.devolucaoMap[d] || [];
      if (fotosDev.length) return fotosDev[0].globalIndex;
    }
    for (var i = historico.length - 1; i >= 0; i--) {
      var fotos =
        maps.entregaMap[i] ||
        maps.ausenciaMap[i] ||
        maps.avulsoMap[i] ||
        [];
      if (fotos.length) return fotos[0].globalIndex;
    }
    return 0;
  }

  function buildTimeline(historico, ctx) {
    ctx = ctx || {};
    var detailNested = ctx.detailNested || {};
    var photoGroups = ctx.photoGroups || {};
    if (!historico || historico.length === 0)
      return "<p class=\"text-muted small mb-0\">Nenhum evento registrado.</p>";

    var lastAusenciaIndex = findLastHistoricoIndexByKeys(historico, isEventoAusencia);
    var motivoDetail = String(detailNested.motivo_ocorrencia || "").trim();
    var obsDetail = String(detailNested.observacao_ocorrencia || "").trim();
    var maps = buildEventPhotoMaps(historico, photoGroups);
    var ausenciaOrdinal = {};
    var ausenciaCount = 0;
    historico.forEach(function(hItem, hIdx) {
      if (isEventoAusencia(hItem.evento)) {
        ausenciaCount += 1;
        ausenciaOrdinal[hIdx] = ausenciaCount;
      }
    });

    return historico.map(function(item, index) {
      var title = item.plataforma && item.acao_label
        ? String(item.acao_label)
        : labelEventoHistorico(item.evento, item.acao_label);
      var dateLine = fmtDt(item.timestamp);
      var evNorm = String(item.evento || "").trim().toLowerCase();
      var canalEvento = item.plataforma
        ? String(item.plataforma)
        : evNorm === "ml_int_sync" ? "Mercado Livre" : evNorm === "shopee_int_sync" ? "Shopee" : "";
      var autor = item.plataforma ? String(item.plataforma) : (item.usuario_nome || "");
      var metaLine = escapeHtml(dateLine) + (autor ? " · por <b>" + escapeHtml(autor) + "</b>" : "");
      var logoEvento = canalEvento ? canalLogoSrc(canalEvento) : "";

      var eventPhotos = [];
      if (isEventoAusencia(item.evento)) eventPhotos = maps.ausenciaMap[index] || [];
      else if (isEventoEntrega(item.evento)) eventPhotos = maps.entregaMap[index] || [];
      else if (isEventoDevolucao(item.evento)) eventPhotos = maps.devolucaoMap[index] || [];
      else if (isEventoOrigemAvulso(item.evento)) eventPhotos = maps.avulsoMap[index] || [];

      var extrasHtml = "";
      if (isEventoAusencia(item.evento)) {
        var tentEvento = ausenciaOrdinal[index] || Number(item.tentativa) || tentativaNoMomento(historico, index);
        var motivoEvento = String(item.motivo_ocorrencia || "").trim();
        var obsEvento = String(item.observacao_ocorrencia || "").trim();
        if (!motivoEvento && index === lastAusenciaIndex) motivoEvento = motivoDetail;
        if (!obsEvento && index === lastAusenciaIndex) obsEvento = obsDetail;
        extrasHtml += "<div class=\"timeline-extras\">";
        extrasHtml += "<div>Nª tentativa: " + escapeHtml(String(tentEvento)) + "</div>";
        if (motivoEvento) extrasHtml += "<div>Motivo: " + escapeHtml(motivoEvento) + "</div>";
        if (obsEvento) extrasHtml += "<div>Observação: " + escapeHtml(obsEvento) + "</div>";
        extrasHtml += "</div>";
      } else if (isEventoDevolucao(item.evento)) {
        var recebidoPor = String(item.recebido_por || "").trim();
        var obsDevolucao = String(item.observacao_ocorrencia || "").trim();
        if (recebidoPor || obsDevolucao) {
          extrasHtml += "<div class=\"timeline-extras\">";
          if (recebidoPor) extrasHtml += "<div>Recebido por: " + escapeHtml(recebidoPor) + "</div>";
          if (obsDevolucao) extrasHtml += "<div>Observação: " + escapeHtml(obsDevolucao) + "</div>";
          extrasHtml += "</div>";
        }
      }

      var thumbHtml = "";
      if (eventPhotos.length) {
        var fotoLabel = isEventoAusencia(item.evento)
          ? "Foto da ocorrência"
          : isEventoDevolucao(item.evento)
            ? "Foto da devolução"
            : "Foto da entrega";
        thumbHtml = "<div class=\"timeline-thumbs d-flex flex-wrap gap-2 mt-1\">" +
          eventPhotos.map(function(photo, photoIndex) {
            return "<button type=\"button\" class=\"timeline-thumb-btn border-0 p-0 bg-transparent\" data-photo-index=\"" +
              String(photo.globalIndex != null ? photo.globalIndex : photoIndex) +
              "\" title=\"Ampliar comprovante\">" +
              "<img src=\"" + escapeHtml(photo.url) + "\" alt=\"Comprovante " + (photoIndex + 1) +
              "\" class=\"rounded border timeline-thumb-img\" />" +
              "</button>";
          }).join("") +
          "</div>" +
          "<button type=\"button\" class=\"timeline-photo-link timeline-thumb-btn\" data-photo-index=\"" +
            String(eventPhotos[0].globalIndex != null ? eventPhotos[0].globalIndex : 0) +
            "\">" + escapeHtml(fotoLabel) + " <i class=\"ri-external-link-line\"></i></button>";
      }

      var isLatest = index === historico.length - 1;
      var nodeHtml = logoEvento
        ? "<span class=\"timeline-node timeline-node-logo\"><img src=\"" + logoEvento + "\" alt=\"\" aria-hidden=\"true\"></span>"
        : "<span class=\"timeline-node\"></span>";
      return "<div class=\"timeline-item" + (isLatest ? " is-current" + (ctx.tom ? " tom-" + ctx.tom : "") : "") + "\">" +
        nodeHtml +
        "<div class=\"timeline-content\">" +
        "<div class=\"timeline-title\">" + escapeHtml(title) + "</div>" +
        "<div class=\"timeline-meta\">" + metaLine + "</div>" +
        extrasHtml +
        thumbHtml +
        "</div></div>";
    }).reverse().join("");
  }

  async function baixarOuCompartilharComprovante(idSaida, index) {
    var base = (window.TRACK_API_URL || "").replace(/\/+$/, "");
    var url = base + "/upload/saida/" + encodeURIComponent(String(idSaida)) + "/comprovante-export";
    try {
      var res = await fetch(url, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ index: Number.isFinite(index) ? index : 0 })
      });
      if (!res.ok) {
        var errBody = null;
        try { errBody = await res.json(); } catch (_) {}
        notify(parseApiDetailMessage(errBody, "Erro ao exportar comprovante."), "error");
        return;
      }
      var blob = await res.blob();
      var filename = "comprovante-" + idSaida + ".jpg";
      var cd = res.headers.get("Content-Disposition") || "";
      var match = /filename=\"?([^\";]+)\"?/i.exec(cd);
      if (match && match[1]) filename = match[1];
      var codigo = (res.headers.get("X-Comprovante-Codigo") || "").trim();
      var statusLabel = (res.headers.get("X-Comprovante-Status") || "").trim();
      var dataHora = (res.headers.get("X-Comprovante-Data") || "").trim();
      var recebedor = (res.headers.get("X-Comprovante-Recebedor") || "").trim();
      var entregador = (res.headers.get("X-Comprovante-Entregador") || "").trim();
      var labelEntregador = (String(statusLabel || "").toLowerCase() === "entregue") ? "Entregue por" : "Motoboy";
      var captionParts = [
        statusLabel ? ("Comprovante — " + statusLabel) : "Comprovante de entrega",
        codigo ? ("Código: " + codigo) : null,
        dataHora ? ("Data/hora: " + dataHora) : null,
        recebedor ? ("Recebido por: " + recebedor) : null,
        entregador ? (labelEntregador + ": " + entregador) : null
      ].filter(Boolean);
      var caption = captionParts.join("\n");
      var file = new File([blob], filename, { type: blob.type || "image/jpeg" });
      if (navigator.share && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: statusLabel ? ("Comprovante — " + statusLabel) : "Comprovante de entrega",
          text: caption
        });
        return;
      }
      var objectUrl = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = objectUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function() { URL.revokeObjectURL(objectUrl); }, 1000);
    } catch (err) {
      notify(err && err.message ? err.message : "Erro ao exportar comprovante.", "error");
    }
  }

  async function liberarNovaTentativa(idSaida) {
    var base = (window.TRACK_API_URL || "").replace(/\/+$/, "");
    var confirm = await confirmDlg("Deseja liberar nova tentativa para este pedido?", "Liberar nova tentativa");
    if (!confirm || !confirm.isConfirmed) return false;
    try {
      var res = await fetch(base + "/saidas/" + encodeURIComponent(String(idSaida)) + "/liberar-nova-tentativa", {
        method: "POST",
        credentials: "include",
        headers: { "Accept": "application/json" }
      });
      var body = null;
      try { body = await res.json(); } catch (_) {}
      if (!res.ok) {
        notify(parseApiDetailMessage(body, "Erro ao liberar nova tentativa."), "error");
        return false;
      }
      notify((body && body.message) || "Nova tentativa liberada.", "success");
      return true;
    } catch (err) {
      notify(err && err.message ? err.message : "Erro ao liberar nova tentativa.", "error");
      return false;
    }
  }

  async function cancelarPedido(idSaida) {
    var confirm = await confirmDlg(
      "Deseja cancelar este pedido? Ele deixará de contar na cobrança.",
      "Cancelar pedido"
    );
    if (!confirm || !confirm.isConfirmed) return false;
    if (!window.TrackAPI || typeof window.TrackAPI.updateSaida !== "function") {
      notify("API de atualização não disponível.", "error");
      return false;
    }
    try {
      var r = await window.TrackAPI.updateSaida(idSaida, { status: "cancelado" });
      if (r && r.status === 200) {
        notify("Pedido cancelado.", "success");
        return true;
      }
      var msg = (r && r.data && (r.data.detail || r.data.message)) || (r && r.error) || "";
      if (typeof msg === "object" && msg !== null && msg.message) msg = msg.message;
      else if (Array.isArray(msg)) msg = msg.map(function(d){ return d.msg || d.message; }).join("; ");
      notify(String(msg || "Erro ao cancelar pedido."), "error");
      return false;
    } catch (err) {
      notify(err && err.message ? err.message : "Erro ao cancelar pedido.", "error");
      return false;
    }
  }

  async function removerLeituraPedido(idSaida, codigo) {
    if (!idSaida) return false;
    if (!window.TrackAPI || typeof window.TrackAPI.avaliarRemocaoLeitura !== "function") {
      notify("API de remoção de leitura não disponível.", "error");
      return false;
    }
    try {
      var avaliacao = await window.TrackAPI.avaliarRemocaoLeitura(idSaida);
      if (!avaliacao.ok || !avaliacao.data || !avaliacao.data.pode_remover) {
        var motivo =
          (avaliacao.data && avaliacao.data.motivo_bloqueio) ||
          avaliacao.error ||
          "Esta leitura não pode ser removida.";
        notify(String(motivo), "warning");
        return false;
      }

      var textoCodigo = codigo ? ("Remover o código " + codigo + "?") : "Remover esta leitura?";
      var confirm;
      if (window.Swal) {
        confirm = await Swal.fire({
          icon: "warning",
          title: "Remover leitura?",
          text: textoCodigo,
          showCancelButton: true,
          confirmButtonText: "Remover",
          cancelButtonText: "Cancelar",
          confirmButtonColor: "#dc3545",
        });
      } else {
        confirm = { isConfirmed: window.confirm(textoCodigo) };
      }
      if (!confirm || !confirm.isConfirmed) return false;

      var resp = await window.TrackAPI.removerLeitura(idSaida);
      if (!resp.ok) {
        var errMsg =
          resp.error ||
          (resp.data && resp.data.detail && (resp.data.detail.message || resp.data.detail)) ||
          "Falha ao remover leitura.";
        notify(String(errMsg), "error");
        return false;
      }

      notify(codigo ? ("Leitura removida · " + codigo) : "Leitura removida.", "success");
      if (typeof bustListCache === "function") bustListCache();
      if (typeof refresh === "function") refresh(true);
      var efeito = resp.data && resp.data.efeito ? String(resp.data.efeito) : "";
      var registroApagado = efeito === "apagar_registro" || efeito === "remover_coleta";
      if (registroApagado) {
        closeDetailPanel();
      } else if (typeof openDetailPanel === "function") {
        openDetailPanel(idSaida);
      }
      return true;
    } catch (err) {
      notify(err && err.message ? err.message : "Erro ao remover leitura.", "error");
      return false;
    }
  }

  function closeDetailPanel() {
    if (detailOverlay) detailOverlay.classList.remove("show");
    if (detailPanel) detailPanel.classList.remove("open");
    if (detailPanel) detailPanel.setAttribute("aria-hidden", "true");
    if (detailOverlay) detailOverlay.setAttribute("aria-hidden", "true");
    var scrollY = document.body.style.top;
    document.body.classList.remove("reg-detail-panel-open");
    document.body.style.top = "";
    if (scrollY) window.scrollTo(0, parseInt(scrollY || "0", 10) * -1);
    qsa(".clickable-row").forEach(function(tr) { tr.classList.remove("open"); });
  }

  function openDetailPanel(idSaida) {
    var detailSeq = ++detailFetchSeq;
    var base = (window.TRACK_API_URL || "").replace(/\/+$/, "");
    var urlDetalhe = base + "/saidas/" + idSaida;
    var urlHistorico = base + "/saidas/" + idSaida + "/historico";

    qsa(".clickable-row").forEach(function(tr) { tr.classList.remove("open"); });
    var activeRow = tblBody ? tblBody.querySelector('tr[data-id="' + idSaida + '"]') : null;
    if (activeRow) activeRow.classList.add("open");

    if (detailTitleCodigo) detailTitleCodigo.textContent = "…";
    if (detailLoading) detailLoading.classList.remove("d-none");
    if (detailBody) detailBody.classList.add("d-none");
    if (detailError) { detailError.classList.add("d-none"); detailError.textContent = ""; }

    if (detailOverlay) { detailOverlay.classList.add("show"); detailOverlay.setAttribute("aria-hidden", "false"); }
    if (detailPanel) { detailPanel.classList.add("open"); detailPanel.setAttribute("aria-hidden", "false"); }
    document.body.style.top = "-" + window.scrollY + "px";
    document.body.classList.add("reg-detail-panel-open");

    Promise.all([
      fetch(urlDetalhe, { credentials: "include" }).then(function(r) { return r.ok ? r.json() : Promise.reject(r); }),
      fetch(urlHistorico, { credentials: "include" }).then(function(r) { return r.ok ? r.json() : Promise.reject(r); })
    ]).then(async function(results) {
      if (detailSeq !== detailFetchSeq) return;
      var saida = results[0];
      var historico = Array.isArray(results[1]) ? results[1] : [];

      if (detailTitleCodigo) detailTitleCodigo.textContent = saida.codigo_exibicao || saida.codigo || idSaida;

      var d = saida.detail || {};
      var statusClass = getStatusClass(saida.situacao_label || saida.status);
      var statusText = formatStatusForDisplay(saida.situacao_label || saida.status);
      var provaColetora = saida.coletora_entrega && saida.coletora_entrega.entregue_com_comprovante
        ? '<div class="alert alert-info py-2 small mb-3" role="status">A coletora registrou entrega com comprovante. A situação deste pacote permanece a da sua operação.</div>'
        : "";
      var acaoDetalhe = String(saida.acao_label || "").trim();
      if (!acaoDetalhe) {
        var codigoAcao = String(saida.acao || "").trim().toLowerCase();
        acaoDetalhe = EVENTO_HISTORICO_LABELS[codigoAcao] || "";
      }
      if (!acaoDetalhe || acaoDetalhe === "Sem ação" || acaoDetalhe === "—") {
        acaoDetalhe = "Histórico anterior à atualização";
      }
      var statusLower = (saida.status || "").toLowerCase();
      var isAusente = statusLower === "ausente";
      var bloqueadoAusencias = !!saida.bloqueado_ausencias;
      var podeLiberar = canEditG() && bloqueadoAusencias;
      var statusJaCancelado = statusLower === "cancelado";
      var statusJaEntregue = statusLower === "entregue";
      var podeCancelar = canEditG() && !statusJaCancelado && !statusJaEntregue;
      var podeReverterCancelado = canReverterCancelado() && statusJaCancelado;
      var entregador = formatPersonName(saida.entregador);
      var entregueEv = historico.filter(function(h) { return (h.evento || "").toLowerCase() === "entregue" || (h.status_novo || "").toLowerCase() === "entregue"; }).pop();
      var ausenteEv = historico.filter(function(h) {
        var ev = (h.evento || "").toLowerCase();
        return ev === "ausente" || ev === "ausente_lote";
      }).pop();
      var dataLabel = isAusente ? "Data da ocorrência" : "Data da entrega";
      var dataEntrega = isAusente
        ? (ausenteEv && ausenteEv.timestamp ? fmtDt(ausenteEv.timestamp) : (saida.data_hora_entrega ? fmtDt(saida.data_hora_entrega) : "—"))
        : (entregueEv && entregueEv.timestamp ? fmtDt(entregueEv.timestamp) : (saida.data_hora_entrega ? fmtDt(saida.data_hora_entrega) : "—"));
      var motivoAusencia = (d.motivo_ocorrencia && d.motivo_ocorrencia.trim()) ? d.motivo_ocorrencia.trim() : "";
      var obsAusencia = (d.observacao_ocorrencia && d.observacao_ocorrencia.trim()) ? d.observacao_ocorrencia.trim() : "";
      var ocorrenciaHtml = isAusente && motivoAusencia
        ? '<div class="pedido-ocorrencia-box"><strong>Ocorrência:</strong> ' + escapeHtml(motivoAusencia) +
          (obsAusencia ? '<div class="mt-1 small">' + escapeHtml(obsAusencia) + "</div>" : "") +
          "</div>"
        : "";
      var tipoRecebedor = (d.tipo_recebedor && d.tipo_recebedor.trim()) ? d.tipo_recebedor : "";
      var recebedorNome = (d.nome_recebedor && d.nome_recebedor.trim()) ? d.nome_recebedor : "";
      var endParts = [d.dest_rua, d.dest_numero, d.dest_complemento, d.dest_bairro, d.dest_cidade, d.dest_estado, d.dest_cep].filter(Boolean);
      var enderecoCompleto = endParts.length ? endParts.join(", ") : (d.endereco_formatado || "—");
      var destContato = (d.dest_contato && d.dest_contato.trim()) ? d.dest_contato : "";

      var avulsoHtml = "";
      var servicoLower = String(saida.servico || "").toLowerCase();
      if (servicoLower.indexOf("avulso") >= 0 || String(saida.codigo || "").toUpperCase().indexOf("AVULSO-") === 0) {
        try {
          var avulsoRes = await fetch(base + "/avulsos/" + encodeURIComponent(String(idSaida)), { credentials: "include" });
          if (avulsoRes.ok) {
            var avulso = await avulsoRes.json();
            var metaItems = [];
            if (avulso.origem_label) {
              metaItems.push({ label: "Origem", value: avulso.origem_label });
            }
            var camposExib = Array.isArray(avulso.campos_exibicao) ? avulso.campos_exibicao : [];
            if (camposExib.length) {
              camposExib.forEach(function(c) {
                metaItems.push({
                  label: (c && c.label) ? c.label : (c && c.chave) ? c.chave : "Campo",
                  value: (c && c.valor != null) ? String(c.valor) : ""
                });
              });
            } else if (avulso.label) {
              metaItems.push({ label: "Identificação", value: avulso.label });
            } else if (avulso.base) {
              metaItems.push({ label: "Referência", value: avulso.base });
            }
            var metaGrid = metaItems.length
              ? '<div class="pedido-meta-grid">' + metaItems.map(function(m) {
                  return '<div><span class="meta-label">' + escapeHtml(m.label) + '</span>' +
                    '<span class="meta-value">' + escapeHtml(m.value) + "</span></div>";
                }).join("") + "</div>"
              : "<p class=\"text-muted mb-0 small\">Sem campos extras.</p>";
            avulsoHtml =
              '<div class="pedido-section">' +
                '<p class="section-title">Identificação do avulso</p>' +
                (avulso.avulso_criado_excepcional ? '<p class="text-warning mb-2 small">Cadastrado fora do fluxo normal na saída.</p>' : "") +
                metaGrid +
              "</div>";
          }
        } catch (_) {}
      }

      var fotoUrls = d.foto_urls && Array.isArray(d.foto_urls) ? d.foto_urls : [];
      var fotosTipadas = d.fotos && Array.isArray(d.fotos) ? d.fotos : [];
      var urlsByKey = {};
      if (fotoUrls.length > 0) {
        try {
          var presignRes = await fetch(base + "/upload/presign-get", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ foto_urls: fotoUrls, id_saida: Number(idSaida) || undefined })
          });
          if (presignRes.ok) {
            var presignData = await presignRes.json();
            var downloadUrls = presignData.download_urls || (presignData.download_url ? [presignData.download_url] : []);
            fotoUrls.forEach(function(key, i) {
              if (downloadUrls[i]) urlsByKey[key] = downloadUrls[i];
            });
          }
        } catch (e) {
          urlsByKey = {};
        }
      }

      var photoGroups = buildPhotoGroups(fotosTipadas, urlsByKey, fotoUrls);
      var galleryPhotos = flattenAllPhotos(photoGroups);
      var exportIndex = indexExportUltimoEvento(historico, photoGroups);
      var hasPhotos = Object.keys(photoGroups).some(function(k) { return photoGroups[k] && photoGroups[k].length; });
      var candidavelComprovanteIndex = findLastHistoricoIndexByKeys(historico, isEventoComprovanteCandidavel);
      var podeCompartilharComprovante = candidavelComprovanteIndex >= 0;

      var timelineHtml = buildTimeline(historico, {
        detailNested: d,
        photoGroups: photoGroups,
        tom: statusClass === "status-danger" ? "bad" : statusClass === "status-success" ? "ok" : ""
      });

      var bloqueioBadgeHtml = bloqueadoAusencias
        ? '<span class="badge bg-danger ms-1 align-middle">Bloqueado por ausências</span>'
        : "";
      var codigoDetalhe = saida.codigo_exibicao || saida.codigo || "";
      var acoesHtml =
        '<div class="pedido-actions d-flex flex-wrap align-items-center gap-2 mt-2 mb-1">' +
          '<button type="button" class="btn btn-sm btn-outline-danger" id="btn-remover-leitura" data-codigo="' + attr(codigoDetalhe) + '">Remover leitura</button>';
      if (podeLiberar) {
        acoesHtml += '<button type="button" class="btn btn-sm btn-warning" id="btn-liberar-nova-tentativa">Liberar nova tentativa</button>';
      }
      if (podeCompartilharComprovante) {
        acoesHtml += '<button type="button" class="btn btn-sm btn-outline-primary" id="btn-export-comprovante">Baixar / compartilhar comprovante</button>';
      }
      if (podeReverterCancelado) {
        acoesHtml += '<button type="button" class="btn btn-sm btn-outline-warning" id="btn-reverter-cancelamento">Reverter cancelamento</button>';
      }
      if (podeCancelar) {
        acoesHtml += '<button type="button" class="btn btn-sm btn-cancel-ghost" id="btn-cancelar-pedido">Cancelar pedido</button>';
      }
      acoesHtml += "</div>";

      var ultimoTs = null;
      if (historico.length) {
        ultimoTs = historico[historico.length - 1].timestamp || null;
      }
      if (!ultimoTs) ultimoTs = saida.data_hora_acao || saida.timestamp || saida.data_hora_entrega || null;
      var relativoTxt = formatRelativoAtualizado(ultimoTs);

      var destNome = (d.dest_nome && String(d.dest_nome).trim()) ? d.dest_nome.trim() : "";
      var temEndereco = endParts.length > 0 || (d.endereco_formatado && String(d.endereco_formatado).trim());
      var destinoBlock = "";
      if (destNome || temEndereco || destContato) {
        destinoBlock =
          '<div class="pedido-section">' +
            '<p class="section-title">Destinatário</p>' +
            (destNome ? '<p class="pedido-dest-nome">' + escapeHtml(destNome) + "</p>" : "") +
            (temEndereco ? '<p class="pedido-dest-endereco">' + escapeHtml(enderecoCompleto) + "</p>" : "") +
            (destContato ? '<p class="pedido-dest-sub">Telefone: ' + escapeHtml(destContato) + "</p>" : "") +
          "</div>";
      }

      var mlPackId = saida.ml_pack_id || saida.ml_order_id || null;
      var mlBlock = "";
      var canceladoPlataformaHtml = "";
      if (saida.plataforma_cancelado_em) {
        canceladoPlataformaHtml =
          '<div class="alert alert-warning py-2 px-3 small mb-2" role="alert">' +
            "Pedido cancelado " + (saida.ml_shipment_id || mlPackId ? "no Mercado Livre" : "na Shopee") +
            " em " + escapeHtml(fmtDt(saida.plataforma_cancelado_em)) +
            ". Verifique a devolução do pacote ao seller." +
          "</div>";
      }
      var sellerCanal = saida.base ? String(saida.base).trim() : "";
      var contaCanal = saida.conta_nickname ? String(saida.conta_nickname).trim() : "";
      if (contaCanal && contaCanal.toUpperCase() === sellerCanal.toUpperCase()) contaCanal = "";
      function blocoCanal(nome, referencia, contaLabel, campos) {
        var logo = canalLogoSrc(nome);
        var visiveis = campos.filter(function(m) { return m.value; });
        return '<div class="pedido-section">' +
          canceladoPlataformaHtml +
          '<p class="section-title">Pedido no canal</p>' +
          '<div class="pedido-canal">' +
            (logo ? '<img src="' + logo + '" alt="" aria-hidden="true">' : "") +
            '<span class="pedido-canal-nome">' + escapeHtml(nome) + "</span>" +
            (referencia ? '<span class="pedido-canal-ref">' + escapeHtml(referencia) + "</span>" : "") +
          "</div>" +
          (sellerCanal || visiveis.length
            ? '<div class="pedido-meta-grid mt-3">' +
                (sellerCanal
                  ? '<div><span class="meta-label">Seller</span><span class="meta-value">' + escapeHtml(sellerCanal) +
                      (contaCanal ? '<small class="meta-sub">' + escapeHtml(contaLabel + " " + contaCanal) + "</small>" : "") +
                    "</span></div>"
                  : "") +
                visiveis.map(function(m) {
                  return '<div><span class="meta-label">' + escapeHtml(m.label) + '</span>' +
                    '<span class="meta-value">' + escapeHtml(m.value) + "</span></div>";
                }).join("") +
              "</div>"
            : "") +
        "</div>";
      }
      var dataVendaCanal = saida.data_venda ? fmtDt(saida.data_venda) : "";
      if (saida.ml_shipment_id || mlPackId) {
        mlBlock = blocoCanal(
          "Mercado Livre",
          saida.ml_shipment_id ? "Envio " + saida.ml_shipment_id : "",
          "conta",
          [
            { label: "Pack ID", value: mlPackId ? String(mlPackId) : "" },
            { label: "Data da venda", value: dataVendaCanal }
          ]
        );
      } else if (saida.shopee_order_sn) {
        mlBlock = blocoCanal("Shopee", "Pedido " + saida.shopee_order_sn, "loja", [
          { label: "Data da venda", value: dataVendaCanal }
        ]);
      }

      var podeAlterarTamanho = canEditG() && !statusJaEntregue && !statusJaCancelado;
      var tamanhoBlock = "";
      if (saida.is_grande || podeAlterarTamanho) {
        var tamanhoNome = saida.is_grande ? (saida.categoria_g_nome || "G") : "";
        var tamanhoQuem = "";
        if (saida.categoria_g_atualizado_em) {
          tamanhoQuem = "Alterado" +
            (saida.categoria_g_atualizado_por ? " por " + String(saida.categoria_g_atualizado_por).trim() : "") +
            " em " + fmtDt(saida.categoria_g_atualizado_em);
        }
        tamanhoBlock =
          '<div class="pedido-section">' +
            '<p class="section-title">Tamanho</p>' +
            '<div class="pedido-tamanho">' +
              '<div class="pedido-tamanho-info">' +
                (tamanhoNome
                  ? '<span class="reg-g-chip">' + escapeHtml(tamanhoNome) + "</span> Pacote grande"
                  : "Normal") +
                (tamanhoQuem ? '<span class="reg-sub">' + escapeHtml(tamanhoQuem) + "</span>" : "") +
              "</div>" +
              (podeAlterarTamanho
                ? '<button type="button" class="btn btn-sm btn-outline-secondary" id="btn-alterar-tamanho" aria-haspopup="menu"><i class="ri-box-3-line me-1"></i>Alterar tamanho</button>'
                : "") +
            "</div>" +
          "</div>";
      }

      var entregaMeta = [
        { label: "Entregador", value: entregador || "—" },
        { label: dataLabel, value: dataEntrega || "—" }
      ];
      if (tipoRecebedor) {
        entregaMeta.push({ label: "Tipo do recebedor", value: tipoRecebedor });
      }
      if (recebedorNome) {
        entregaMeta.push({ label: "Nome do recebedor", value: recebedorNome });
      }
      var entregaBlock =
        '<div class="pedido-section">' +
          '<p class="section-title">Entrega</p>' +
          '<div class="pedido-meta-grid">' +
            entregaMeta.map(function(m) {
              return '<div><span class="meta-label">' + escapeHtml(m.label) + '</span>' +
                '<span class="meta-value">' + escapeHtml(m.value) + "</span></div>";
            }).join("") +
          "</div>" +
          ocorrenciaHtml +
        "</div>";

      var pedidoHtml =
        '<div class="pedido-detail-container pedido-detail-portal">' +
          '<div class="d-flex flex-wrap align-items-center gap-2 mb-2">' +
            '<span class="status-badge ' + statusClass + '">' + escapeHtml(statusText) + "</span>" +
            bloqueioBadgeHtml +
            '<span class="small text-muted">Ação: ' + escapeHtml(acaoDetalhe) + "</span>" +
            (relativoTxt ? '<span class="small text-muted">' + escapeHtml(relativoTxt) + "</span>" : "") +
          "</div>" +
          acoesHtml +
          provaColetora +
          tamanhoBlock +
          destinoBlock +
          mlBlock +
          entregaBlock +
          avulsoHtml +
          '<div class="pedido-section">' +
            '<p class="section-title">Histórico</p>' +
            '<div class="timeline timeline-portal">' + timelineHtml + "</div>" +
          "</div>" +
        "</div>" +
        '<div id="reg-photo-lightbox" class="reg-photo-lightbox d-none" role="dialog" aria-modal="true">' +
          '<button type="button" class="reg-photo-lightbox-close" aria-label="Fechar">&times;</button>' +
          '<button type="button" class="reg-photo-lightbox-nav reg-photo-lightbox-prev" aria-label="Anterior">&lsaquo;</button>' +
          '<button type="button" class="reg-photo-lightbox-nav reg-photo-lightbox-next" aria-label="Próxima">&rsaquo;</button>' +
          '<span class="reg-photo-lightbox-counter" aria-live="polite"></span>' +
          '<img id="reg-photo-lightbox-img" alt="Comprovante ampliado" />' +
        "</div>";

      if (detailContent) detailContent.innerHTML = pedidoHtml;

      var btnRemoverLeitura = document.getElementById("btn-remover-leitura");
      if (btnRemoverLeitura) {
        btnRemoverLeitura.addEventListener("click", async function() {
          btnRemoverLeitura.disabled = true;
          var codigoBtn = btnRemoverLeitura.getAttribute("data-codigo") || codigoDetalhe || "";
          await removerLeituraPedido(idSaida, codigoBtn);
          if (btnRemoverLeitura.isConnected) btnRemoverLeitura.disabled = false;
        });
      }
      var btnLiberar = document.getElementById("btn-liberar-nova-tentativa");
      if (btnLiberar) {
        btnLiberar.addEventListener("click", async function() {
          btnLiberar.disabled = true;
          var ok = await liberarNovaTentativa(idSaida);
          btnLiberar.disabled = false;
          if (ok) openDetailPanel(idSaida);
        });
      }
      var btnAlterarTamanho = document.getElementById("btn-alterar-tamanho");
      if (btnAlterarTamanho) {
        btnAlterarTamanho.addEventListener("click", function(e) {
          e.stopPropagation();
          if (menuTamanho && menuTamanho.classList.contains("show")) { fecharMenuTamanho(); return; }
          abrirMenuTamanho(btnAlterarTamanho, [String(idSaida)], saida.is_grande ? String(saida.categoria_g_id || "") : "");
        });
      }
      var btnCancelar = document.getElementById("btn-cancelar-pedido");
      if (btnCancelar) {
        btnCancelar.addEventListener("click", async function() {
          btnCancelar.disabled = true;
          var ok = await cancelarPedido(idSaida);
          btnCancelar.disabled = false;
          if (ok) {
            if (typeof bustListCache === "function") bustListCache();
            if (typeof refresh === "function") refresh(true);
            openDetailPanel(idSaida);
          }
        });
      }
      var btnReverter = document.getElementById("btn-reverter-cancelamento");
      if (btnReverter) {
        btnReverter.addEventListener("click", function() {
          closeDetailPanel();
          openEditModal(idSaida);
        });
      }
      var btnExport = document.getElementById("btn-export-comprovante");
      if (btnExport) {
        btnExport.addEventListener("click", function() {
          btnExport.disabled = true;
          var done = hasPhotos
            ? baixarOuCompartilharComprovante(idSaida, exportIndex)
            : compartilharComprovanteTexto(
                buildShareDetalhePacoteTexto(saida, d, historico, candidavelComprovanteIndex),
                saida.status ? ("Comprovante — " + saida.status) : "Comprovante"
              );
          Promise.resolve(done).finally(function() {
            btnExport.disabled = false;
          });
        });
      }

      var lightbox = document.getElementById("reg-photo-lightbox");
      var lightboxImg = document.getElementById("reg-photo-lightbox-img");
      var lightboxCounter = lightbox ? lightbox.querySelector(".reg-photo-lightbox-counter") : null;
      var lightboxPrev = lightbox ? lightbox.querySelector(".reg-photo-lightbox-prev") : null;
      var lightboxNext = lightbox ? lightbox.querySelector(".reg-photo-lightbox-next") : null;
      var galleryIndex = 0;
      var touchStartX = null;

      function updateLightboxView() {
        if (!lightboxImg || !galleryPhotos.length) return;
        galleryIndex = Math.max(0, Math.min(galleryIndex, galleryPhotos.length - 1));
        lightboxImg.src = galleryPhotos[galleryIndex].url;
        if (lightboxCounter) {
          lightboxCounter.textContent = (galleryIndex + 1) + " / " + galleryPhotos.length;
        }
        var single = galleryPhotos.length <= 1;
        if (lightboxPrev) lightboxPrev.classList.toggle("d-none", single);
        if (lightboxNext) lightboxNext.classList.toggle("d-none", single);
      }

      function onLightboxKeydown(ev) {
        if (!lightbox || lightbox.classList.contains("d-none")) return;
        if (ev.key === "Escape") {
          ev.preventDefault();
          closeLightbox();
        } else if (ev.key === "ArrowLeft") {
          ev.preventDefault();
          navLightbox(-1);
        } else if (ev.key === "ArrowRight") {
          ev.preventDefault();
          navLightbox(1);
        }
      }

      function navLightbox(delta) {
        if (!galleryPhotos.length || galleryPhotos.length <= 1) return;
        galleryIndex = (galleryIndex + delta + galleryPhotos.length) % galleryPhotos.length;
        updateLightboxView();
      }

      function openLightboxAt(index) {
        if (!lightbox || !galleryPhotos.length) return;
        var idx = Number(index);
        if (!Number.isFinite(idx) || idx < 0) idx = 0;
        galleryIndex = idx;
        updateLightboxView();
        lightbox.classList.remove("d-none");
        document.addEventListener("keydown", onLightboxKeydown);
      }

      function closeLightbox() {
        if (!lightbox) return;
        lightbox.classList.add("d-none");
        if (lightboxImg) lightboxImg.removeAttribute("src");
        document.removeEventListener("keydown", onLightboxKeydown);
        touchStartX = null;
      }

      if (lightbox) {
        var closeBtn = lightbox.querySelector(".reg-photo-lightbox-close");
        if (closeBtn) closeBtn.addEventListener("click", closeLightbox);
        if (lightboxPrev) {
          lightboxPrev.addEventListener("click", function(ev) {
            ev.stopPropagation();
            navLightbox(-1);
          });
        }
        if (lightboxNext) {
          lightboxNext.addEventListener("click", function(ev) {
            ev.stopPropagation();
            navLightbox(1);
          });
        }
        lightbox.addEventListener("click", function(ev) {
          if (ev.target === lightbox) closeLightbox();
        });
        lightbox.addEventListener("touchstart", function(ev) {
          if (!ev.touches || !ev.touches.length) return;
          touchStartX = ev.touches[0].clientX;
        }, { passive: true });
        lightbox.addEventListener("touchend", function(ev) {
          if (touchStartX == null || !ev.changedTouches || !ev.changedTouches.length) return;
          var deltaX = ev.changedTouches[0].clientX - touchStartX;
          touchStartX = null;
          if (Math.abs(deltaX) < 40) return;
          navLightbox(deltaX > 0 ? -1 : 1);
        }, { passive: true });
      }
      if (detailContent) {
        detailContent.querySelectorAll(".timeline-thumb-btn").forEach(function(btn) {
          btn.addEventListener("click", function() {
            var idx = parseInt(btn.getAttribute("data-photo-index"), 10);
            if (!Number.isFinite(idx)) idx = 0;
            openLightboxAt(idx);
          });
        });
      }

      if (detailLoading) detailLoading.classList.add("d-none");
      if (detailBody) detailBody.classList.remove("d-none");
    }).catch(function(err) {
      if (detailSeq !== detailFetchSeq) return;
      if (detailLoading) detailLoading.classList.add("d-none");
      if (detailBody) detailBody.classList.add("d-none");
      if (err && err.status === 404) {
        // Lista pode estar com cache antigo após remoção de leitura de coleta.
        if (Array.isArray(state.rows)) {
          state.rows = state.rows.filter(function(r) {
            return String(getRowId(r)) !== String(idSaida);
          });
          renderTable(state.rows);
        }
        bustListCache();
        closeDetailPanel();
        refresh(true);
        notify("Registro não encontrado. A lista foi atualizada.", "error");
        return;
      }
      if (detailError) {
        detailError.classList.remove("d-none");
        detailError.textContent = err.status === 403 ? "Sem permissão." : "Erro ao carregar.";
      }
      notify("Erro ao carregar detalhe.", "error");
    });
  }

  if (detailCloseBtn) detailCloseBtn.addEventListener("click", closeDetailPanel);
  if (detailCopyBtn) {
    detailCopyBtn.addEventListener("click", async function() {
      var codigo = (detailTitleCodigo && detailTitleCodigo.textContent || "").trim();
      if (!codigo || codigo === "…" || codigo === "—") return;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(codigo);
        } else {
          var ta = document.createElement("textarea");
          ta.value = codigo;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        notify("Código copiado.", "success");
      } catch (_) {
        notify("Não foi possível copiar o código.", "error");
      }
    });
  }
  if (detailOverlay) detailOverlay.addEventListener("click", closeDetailPanel);

  if (chkAll){
    chkAll.addEventListener("change", () => {
      qsa(".rowchk").forEach(c => c.checked = chkAll.checked);
      updateEditButtonState();
    });
  }

  // Localizar: Enter normaliza etiqueta ML / código estruturado antes de buscar
  if (f.localizar) {
    f.localizar.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        applyLocalizarInput(f.localizar.value);
        state.page = 1;
        refresh(true);
      }
    });
  }

  // ===== Scanner rápido para o filtro de Código (QR) =====
  // ===== Scanner rápido para o filtro de Código (QR) =====
(function quickScannerForFilter(){
  const scanBtn = qs('#btnScan');
  const overlay = document.getElementById('scanFS');
  const video = document.getElementById('scanFSVideo');
  const hud = document.getElementById('scanFSMsg');
  const closeBtn = document.getElementById('scanCloseBtn');

  if (!scanBtn || !overlay || !video) return;

  let stream = null;
  let detector = null;
  let intId = null;
  let locked = false;

  function stopScanner() {
    locked = true;
    if (intId) { clearInterval(intId); intId = null; }
    if (stream) {
      try { stream.getTracks().forEach(t => t.stop()); } catch(_){}
      stream = null;
    }
    try { video.pause(); video.srcObject = null; } catch(_){}
    overlay.classList.remove('show');
    overlay.style.display = 'none';
    document.body.style.overflow = '';
    locked = false;
  }

  async function openScanner() {
    if (locked) return;

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
    } catch (err) {
      notify('Câmera não disponível', 'error');
      return;
    }

    video.srcObject = stream;
    overlay.classList.add('show');
    overlay.style.display = 'block';
    document.body.style.overflow = 'hidden';
    try { await video.play(); } catch(_){}

    // BarcodeDetector nativo
    if ('BarcodeDetector' in window) {
      try {
        detector = new BarcodeDetector({
          formats: ['qr_code','ean_13','code_128','code_39','itf','upc_a','upc_e']
        });
      } catch (_) { detector = null; }
    }

    // ================= Fallback ZXing =================
    if (!detector) {
      if (window.ZXingBrowser) {
        const reader = new ZXingBrowser.BrowserMultiFormatReader();
        try {
          reader.decodeFromVideoDevice(null, video, (result) => {
            if (!result) return;

            const raw = result.getText();
            if (!raw) return;

            applyLocalizarInput(raw);
            state.page = 1;
            stopScanner();
            setTimeout(() => refresh(true), 150);
          });
          return;
        } catch (e) {
          console.error('ZXing fallback error', e);
          notify('Leitor não suportado neste dispositivo.', 'error');
          stopScanner();
          return;
        }
      }

      notify('Leitor não suportado neste dispositivo.', 'error');
      stopScanner();
      return;
    }

    // ================= Detector nativo =================
    intId = setInterval(async () => {
      if (locked) return;
      try {
        const codes = await detector.detect(video);
        if (!codes?.length) return;

        const raw = codes[0].rawValue || '';
        if (!raw) return;

        applyLocalizarInput(raw);
        state.page = 1;
        stopScanner();
        setTimeout(() => refresh(true), 150);

      } catch (e) {
        console.warn('detector error', e);
      }
    }, 150);
  }

  scanBtn.addEventListener('click', e => {
    e.preventDefault();
    openScanner();
  });

  if (closeBtn) {
    closeBtn.addEventListener('click', e => {
      e.preventDefault();
      stopScanner();
    });
  }
})();


  // =====================================================================
  // MODAL DE EDIÇÃO (SINGULAR)
  // =====================================================================
  var modalEl = document.getElementById("editModal");
  var modal = (window.bootstrap && modalEl) ? new bootstrap.Modal(modalEl) : null;

  var eId  = document.getElementById("edit-id");
  var eMotoboy = document.getElementById("edit-motoboy");
  var eCod = document.getElementById("edit-codigo");
  var eSrv = document.getElementById("edit-servico");
  var eSta = document.getElementById("edit-status");
  var eBaseGrp = document.getElementById("edit-base-group");
  var eBase    = document.getElementById("edit-base");
  var btnSave  = document.getElementById("edit-save");
  var editInitialState = null;

  var REGISTROS_STATUS_OPTIONS = [
    { value: "Saiu para entrega", label: "Saiu para entrega", requiresColeta: false },
    { value: "Cancelado", label: "Cancelado", requiresColeta: false },
    { value: "Entregue", label: "Entregue", requiresColeta: false },
    { value: "Ocorrência", label: "Ocorrência", requiresColeta: false },
    { value: "Coletado", label: "Coletado", requiresColeta: true },
    { value: "Não Coletado", label: "Não Coletado", requiresColeta: true }
  ];

  function supportsColetaStatus(){
    var ignorar = (window.__USER__ && window.__USER__.ignorar_coleta === true) || window.IGNORAR_COLETA === true;
    return !ignorar;
  }

  function labelBase(term){
    var key = term || "base";
    if (typeof window.ownerTerm === "function") return window.ownerTerm(key);
    if (key === "base_lower") return "base";
    if (key === "base_obrigatoria_nao_coletado") return "Base obrigatória para 'Não Coletado'.";
    return "Base";
  }

  function getAllowedStatusOptions(){
    var allowColeta = supportsColetaStatus();
    return REGISTROS_STATUS_OPTIONS.filter(function(opt){
      return !opt.requiresColeta || allowColeta;
    });
  }

  function fillStatusSelect(selectEl, includeNoChange){
    if (!selectEl) return;
    var opts = getAllowedStatusOptions();
    var html = includeNoChange ? '<option value="">Não alterar</option>' : "";
    html += opts.map(function(opt){
      return '<option value="' + opt.value + '">' + opt.label + "</option>";
    }).join("");
    selectEl.innerHTML = html;
  }

  function syncEditBaseVisibility(){
    var permitirBase = supportsColetaStatus() || eSta?.value === "Não Coletado" || eSta?.value === "Coletado";
    var exigirBase = eSta?.value === "Não Coletado";
    eBaseGrp?.classList.toggle("d-none", !permitirBase);
    if (eBase) eBase.required = exigirBase;
    if (!permitirBase && eBase) eBase.value = "";
  }

  if (eSta){
    eSta.addEventListener("change", () => {
      syncEditBaseVisibility();
      updateEditSaveState();
    });
  }
  if (eMotoboy) eMotoboy.addEventListener("change", updateEditSaveState);
  if (eSrv) eSrv.addEventListener("change", updateEditSaveState);
  if (eBase) eBase.addEventListener("change", updateEditSaveState);

  function normalizeServicoForEdit(rawServico, rawCodigo){
    var srv = String(rawServico || "").trim();
    if (!srv) return classifyCodigo(rawCodigo || "").servico;
    var lower = srv.toLowerCase();
    if (lower.indexOf("shopee") !== -1) return "Shopee";
    if (lower.indexOf("mercado") !== -1 || lower.indexOf("flex") !== -1 || /\bml\b/.test(lower)) return "Mercado Livre";
    return "Avulso";
  }

  function openEditModal(id){
    var row = state.rows.find(r => String(getRowId(r)) === String(id));
    if (!row) return notify("Registro não encontrado.", "error");

    fillStatusSelect(eSta, false);
    if (eId)  eId.value = id;
    if (eMotoboy) eMotoboy.value = (row.motoboy_id != null && row.motoboy_id !== "") ? String(row.motoboy_id) : "";
    if (eCod) eCod.value = row.codigo || "";
    if (eSrv) eSrv.value = normalizeServicoForEdit(row.servico, row.codigo);

    var uiStatus = (() => {
      var s = (row.status || "").toLowerCase().replace(/_/g, " ");
      if (s === "saiu" || s === "saiu para entrega") return "Saiu para entrega";
      if (s === "em rota" || s === "em_rota") return "Saiu para entrega";
      if (s === "coletado") return "Coletado";
      if (s === "nao coletado" || s === "não coletado") return "Não Coletado";
      if (s === "cancelado") return "Cancelado";
      if (s === "entregue") return "Entregue";
      if (s === "ausente") return "Ocorrência";
      if (s.indexOf("encerrado") !== -1) return "Encerrado";
      if (s === "enviado para a base" || s === "enviado para base") return "Enviado para a base";
      return "Saiu para entrega";
    })();

    if (eSta) {
      // Encerrado e Enviado para a base não são escolhíveis no select padrão;
      // só aparecem se forem o status atual (exibição).
      if (uiStatus === "Encerrado" || uiStatus === "Enviado para a base") {
        var hasAtual = Array.from(eSta.options || []).some(function(o){ return o.value === uiStatus; });
        if (!hasAtual) {
          var optAtual = document.createElement("option");
          optAtual.value = uiStatus;
          optAtual.textContent = uiStatus;
          eSta.insertBefore(optAtual, eSta.firstChild);
        }
        eSta.value = uiStatus;
      } else {
        var statusAllowed = getAllowedStatusOptions().some(function(opt){ return opt.value === uiStatus; });
        eSta.value = statusAllowed ? uiStatus : "Saiu para entrega";
      }
    }
    if (eBase) eBase.value = row.base || "";

    var editMotoboyHint = document.getElementById("edit-motoboy-hint");
    if (editMotoboyHint) {
      editMotoboyHint.textContent = uiStatus === "Entregue"
        ? "Ao alterar o motoboy, o pedido será reatribuído e colocado Em rota no novo motoboy."
        : "Alterar o motoboy também mudará o status para \"Saiu para entrega\".";
    }

    var editCanceladoHint = document.getElementById("edit-cancelado-hint");
    var isCanceladoAtual = uiStatus === "Cancelado";
    var podeReverter = canReverterCancelado();
    if (editCanceladoHint) {
      if (isCanceladoAtual) {
        editCanceladoHint.classList.remove("d-none");
        editCanceladoHint.textContent = podeReverter
          ? "Este pedido está cancelado. Altere o status para reverter o cancelamento."
          : "Pedido cancelado. Apenas root ou admin podem reverter o cancelamento.";
      } else {
        editCanceladoHint.classList.add("d-none");
      }
    }
    if (eSta) eSta.disabled = isCanceladoAtual && !podeReverter;
    if (eMotoboy) eMotoboy.disabled = isCanceladoAtual && !podeReverter;
    if (eSrv) eSrv.disabled = isCanceladoAtual && !podeReverter;
    if (eBase) eBase.disabled = isCanceladoAtual && !podeReverter;

    eSta?.dispatchEvent(new Event("change"));
    editInitialState = {
      motoboy: eMotoboy?.value || "",
      servico: eSrv?.value || "",
      status: eSta?.value || "",
      base: eBase?.value || ""
    };
    updateEditSaveState();

    modal?.show();
  }

  function isEditChanged(){
    if (!editInitialState) return false;
    return (
      (eMotoboy?.value || "") !== editInitialState.motoboy ||
      (eSrv?.value || "") !== editInitialState.servico ||
      (eSta?.value || "") !== editInitialState.status ||
      (eBase?.value || "") !== editInitialState.base
    );
  }

  function updateEditSaveState(){
    if (!btnSave) return;
    if (editInitialState && editInitialState.status === "Cancelado" && !canReverterCancelado()) {
      btnSave.disabled = true;
      return;
    }
    btnSave.disabled = !isEditChanged();
  }

  function rowOperacaoDia(row){
    var raw = row?.data || row?.data_operacao || row?.timestamp || row?.criado_em || "";
    var s = String(raw || "").trim();
    if (!s) return "";
    // Aceita YYYY-MM-DD, ISO ou DD/MM/YYYY
    var mIso = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (mIso) return mIso[1];
    var mBr = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (mBr) return mBr[3] + "-" + mBr[2] + "-" + mBr[1];
    try {
      var d = new Date(s);
      if (!isNaN(d.getTime())) {
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
      }
    } catch (_) {}
    return s.slice(0, 10);
  }

  function rowBaseKey(row){
    return String(row?.base || row?.seller || "").trim().toUpperCase();
  }

  function validateBulkHomogeneity(ids){
    var registros = ids.map(function(id){
      return state.rows.find(function(r){ return String(getRowId(r)) === String(id); });
    }).filter(Boolean);
    if (!registros.length) return false;
    var statuses = Array.from(new Set(registros.map(function(r){ return normalizeStatusForBulk(r.status); })));
    var executors = Array.from(new Set(registros.map(function(r){ return getExecutorKeyForBulk(r); })));
    if (statuses.length === 1 && executors.length === 1) return true;

    // Transferência de coleta: mesma base + mesmo dia (status/motoboy podem variar)
    var bases = Array.from(new Set(registros.map(rowBaseKey).filter(Boolean)));
    var dias = Array.from(new Set(registros.map(rowOperacaoDia).filter(Boolean)));
    if (supportsColetaStatus() && bases.length === 1 && dias.length === 1) return true;

    notify(
      "Para edição em lote, selecione pedidos com o mesmo status e o mesmo motoboy — ou, para transferir coleta, a mesma base e o mesmo dia.",
      "warning"
    );
    return false;
  }

  function summarizeServicoCounts(registros){
    var counts = { shopee: 0, mercado_livre: 0, avulso: 0 };
    (registros || []).forEach(function(r){
      var s = String(r?.servico || "").toLowerCase();
      if (s.indexOf("shopee") !== -1) counts.shopee += 1;
      else if (s.indexOf("mercado") !== -1 || s.indexOf("flex") !== -1) counts.mercado_livre += 1;
      else counts.avulso += 1;
    });
    var parts = [];
    if (counts.mercado_livre) parts.push("Flex " + counts.mercado_livre);
    if (counts.shopee) parts.push("Shopee " + counts.shopee);
    if (counts.avulso) parts.push("Avulso " + counts.avulso);
    return parts.join(" · ") || String((registros || []).length);
  }

  function buildTransferConfirmMsg(registros, baseOrigem, baseDestino){
    var n = (registros || []).length;
    var resumo = summarizeServicoCounts(registros);
    return (
      "Transferir " + n + " pacote(s) de coleta?\n\n" +
      "De: " + (baseOrigem || "—") + "\n" +
      "Para: " + (baseDestino || "—") + "\n" +
      "Volumes: " + resumo + "\n\n" +
      "As quantidades e o status da coleta acompanham a nova base."
    );
  }

  async function applyTransferenciaBase(ids, baseDestino, registros){
    if (!TrackAPI?.transferirBaseColeta) {
      notify("API de transferência não disponível.", "error");
      return false;
    }
    var baseOrigem = uniqueValueOrDifferent(
      (registros || []).map(function(r){ return r?.base || r?.seller; }),
      "—",
      true
    );
    var conf = await confirmDlg(
      buildTransferConfirmMsg(registros, baseOrigem, baseDestino),
      "Transferir coleta de base"
    );
    if (!conf?.isConfirmed) return false;
    var r = await TrackAPI.transferirBaseColeta(ids, baseDestino);
    if (r.ok || r.status === 200) {
      notify(
        "Transferência concluída: " + (r.data?.transferidos || ids.length) + " pacote(s).",
        "success"
      );
      return true;
    }
    var msg = r.error || "Falha ao transferir base da coleta.";
    if (typeof r.data?.detail === "string") msg = r.data.detail;
    notify(msg, r.status === 409 ? "warning" : "error");
    return false;
  }

  if (btnEdit){
    btnEdit.addEventListener("click", () => {
      var ids = getSelectedIds();
      if (ids.length === 0) return notify("Selecione pelo menos 1 registro.", "info");

      if (ids.length === 1)
        return openEditModal(ids[0]);

      if (!validateBulkHomogeneity(ids)) return;
      return openBulkModal(ids);
    });
  }

  if (btnSave){
    btnSave.addEventListener("click", () => {
      var id = eId?.value;
      if (!id) return notify("ID ausente.", "error");
      if (!isEditChanged()) return notify("Nenhuma alteração para salvar.", "info");

      var row = state.rows.find(function(r){ return String(getRowId(r)) === String(id); }) || {};

      if (eSta?.value === "Não Coletado" && eBase && !eBase.value)
        return notify(labelBase("base_obrigatoria_nao_coletado"), "warning");

      var motoboyChanged = (eMotoboy?.value || "") !== (editInitialState?.motoboy || "");
      var statusChanged = (eSta?.value || "") !== (editInitialState?.status || "");
      var baseChanged = (eBase?.value || "") !== (editInitialState?.base || "");
      var cohortEntregue = (editInitialState?.status || "") === "Entregue";
      var cohortCancelado = (editInitialState?.status || "") === "Cancelado";

      if (cohortEntregue && baseChanged && !motoboyChanged && !statusChanged)
        return notify("Pedidos entregues não permitem alterar apenas o " + labelBase("base_lower") + ".", "warning");

      function mapStatusToApi(v){
        return (
          v === "Saiu para entrega" ? "saiu" :
          v === "Coletado"          ? "coletado" :
          v === "Não Coletado"      ? "Nao Coletado" :
          v === "Cancelado"         ? "cancelado" :
          v === "Entregue"          ? "entregue" :
          v === "Ocorrência" || v === "Ausente" ? "ausente" :
          v === "Encerrado" ? "ENCERRADO_SISTEMA" :
          v === "Enviado para a base" ? "ENVIADO_PARA_BASE" :
          "saiu"
        );
      }

      if (eSta.value === "Saiu para entrega" && !eMotoboy?.value && (editInitialState?.status || "") === "Enviado para a base")
        return notify("Selecione o motoboy para reatribuir o pedido.", "warning");

      var payload = {
        codigo:     eCod.value,
        servico:    normalizeServicoForEdit(eSrv?.value, eCod?.value),
      };
      if (cohortEntregue && motoboyChanged && !statusChanged) {
        if (eMotoboy?.value) payload.motoboy_id = Number(eMotoboy.value);
      } else if ((eSta.value === "Enviado para a base") && !eMotoboy?.value) {
        payload.status = "ENVIADO_PARA_BASE";
        if (row.repasse_base_id != null && row.repasse_base_id !== "") {
          payload.repasse_base_id = Number(row.repasse_base_id);
        }
      } else {
        payload.status = mapStatusToApi(eSta.value);
        // Ao cancelar, não enviar motoboy_id (evita reabertura/reatribuição indevida).
        if (eSta.value !== "Cancelado" && eMotoboy?.value) {
          payload.motoboy_id = Number(eMotoboy.value);
        }
      }

      // Troca de base com coleta ativa → transferência explícita (ledger + status).
      var transferBaseOnly = supportsColetaStatus() && baseChanged && eBase?.value;
      if (transferBaseOnly) {
        // Base sai do PATCH; vai pelo endpoint de transferência.
      } else if (eBase?.value && (
        eSta.value === "Não Coletado" ||
        eSta.value === "Coletado" ||
        baseChanged
      )) {
        payload.base = eBase.value;
      }

      if (!TrackAPI?.updateSaida)
        return notify("API de atualização não disponível.", "error");
      var camposAlterados = [];
      if ((eMotoboy?.value || "") !== editInitialState.motoboy) camposAlterados.push("Motoboy");
      if ((eSta?.value || "") !== editInitialState.status) camposAlterados.push("Status");
      if ((eSrv?.value || "") !== editInitialState.servico) camposAlterados.push("Serviço");
      if ((eBase?.value || "") !== editInitialState.base) camposAlterados.push(labelBase("base"));

      var confirmMsg = "Campos alterados: " + (camposAlterados.length ? camposAlterados.join(", ") : "nenhum");
      var confirmTitle = "Confirmar alterações";
      if (transferBaseOnly && !motoboyChanged && !statusChanged && (eSrv?.value || "") === editInitialState.servico) {
        // Confirmação específica fica em applyTransferenciaBase
        confirmTitle = null;
        confirmMsg = null;
      } else if (cohortCancelado && eSta?.value !== "Cancelado" && statusChanged) {
        confirmTitle = "Reverter cancelamento";
        confirmMsg = "Este pedido está cancelado. Deseja reverter o cancelamento e alterar o status?\n\n" + confirmMsg;
      } else if (cohortEntregue && eSta?.value === "Cancelado" && statusChanged) {
        confirmTitle = "Cancelar pedido entregue";
        confirmMsg = "Este pedido já foi entregue. Deseja cancelar?\n\n" + confirmMsg;
      } else if (cohortEntregue && motoboyChanged && !statusChanged) {
        confirmTitle = "Reatribuir pedido entregue";
        confirmMsg = "O pedido será reatribuído e colocado Em rota no novo motoboy.\n\n" + confirmMsg;
      } else if (transferBaseOnly) {
        confirmTitle = "Transferir coleta e alterar campos";
        confirmMsg = "A base será transferida (quantidades/status da coleta acompanham) e os demais campos serão atualizados.\n\n" + confirmMsg;
      }

      var runSave = function(){
          if (btnSave) {
            btnSave.disabled = true;
            btnSave.dataset.originalText = btnSave.textContent;
            btnSave.innerHTML = '<span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>Salvando...';
          }
          var chain = Promise.resolve(true);
          if (transferBaseOnly) {
            var rowAtual = state.rows.find(function(r){ return String(getRowId(r)) === String(id); });
            chain = applyTransferenciaBase([id], eBase.value, rowAtual ? [rowAtual] : []);
          }
          return chain.then(function(transferOk){
            if (transferBaseOnly && !transferOk) return { skipped: true };
            var onlyTransfer = transferBaseOnly && !motoboyChanged && !statusChanged
              && (eSrv?.value || "") === (editInitialState?.servico || "")
              && (eCod?.value || "") === (editInitialState?.codigo || "");
            if (onlyTransfer) return { ok: true, status: 200 };
            return TrackAPI.updateSaida(id, payload);
          })
        .then(r => {
          if (r?.skipped) return;
          if (r.status === 200){
            bustListCache();
            refresh(true);
            modal?.hide();
            if (!(transferBaseOnly && !motoboyChanged && !statusChanged
              && (eSrv?.value || "") === (editInitialState?.servico || "")
              && (eCod?.value || "") === (editInitialState?.codigo || ""))) {
              notify(transferBaseOnly ? "Transferência/atualização concluída." : "Atualizado com sucesso.", "success");
            }
            updateEditButtonState();
            return;
          }

          if (r.status === 404)
            return notify("Saída não encontrada.", "error");

          if (r.status === 409) {
            var code409 = r.code || r.data?.detail?.code || r.data?.code;
            var tid409 = r.transferencia_id || r.data?.detail?.transferencia_id;
            if (code409 === "TRANSFERENCIA_AGUARDANDO_ACEITE") {
              var msg409 =
                "Transferência entre motoboys: aguarda o aceite do entregador de origem. Operação (admin/root/operador) assume na hora, sem este passo.";
              if (window.Swal && tid409) {
                return Swal.fire({
                  icon: "info",
                  title: "Aguardando aceite (motoboy)",
                  text: msg409,
                  showCancelButton: true,
                  confirmButtonText: "Entendi",
                  cancelButtonText: "Cancelar solicitação"
                }).then(function (sw) {
                  if (sw.isDismissed && sw.dismiss === Swal.DismissReason.cancel) {
                    return TrackAPI.cancelarTransferencia(tid409).then(function (cr) {
                      if (cr.ok) notify("Solicitação de transferência cancelada.", "success");
                      else notify(cr.error || "Não foi possível cancelar.", "error");
                    });
                  }
                  notify(msg409, "info");
                });
              }
              return notify(msg409, "info");
            }
            return notify("Conflito: código já existe para outra saída.", "warning");
          }

          if (r.status === 422){
            var msg = (r.data?.detail || r.data?.message || r.error || "");
            if (typeof msg === "object" && msg !== null && msg.message)
              msg = msg.message;
            else if (Array.isArray(msg))
              msg = msg.map(function(d){ return d.msg || d.message; }).join("; ");
            return notify(String(msg || "Erro de validação."), "error");
          }

          notify("Falha ao atualizar.", "error");
        })
        .catch(err => {
          notify("Erro: " + (err?.message || err), "error");
        }).finally(function(){
          if (btnSave) {
            btnSave.innerHTML = btnSave.dataset.originalText || "Salvar alterações";
            delete btnSave.dataset.originalText;
          }
          updateEditSaveState();
        });
      };

      if (!confirmTitle) {
        runSave();
      } else {
        confirmDlg(confirmMsg, confirmTitle).then(function(conf){
          if (!conf?.isConfirmed) return;
          runSave();
        });
      }
    });
  }

  // =====================================================================
  // MODAL EM LOTE
  // =====================================================================
  var bulkModalEl  = document.getElementById("bulkModal");
  var bulkModal    = (window.bootstrap && bulkModalEl) ? new bootstrap.Modal(bulkModalEl) : null;
  var bulkTitle    = document.getElementById("bulk-title");
  var bulkSummaryCount = document.getElementById("bulk-summary-count");
  var bulkSummaryServico = document.getElementById("bulk-summary-servico");
  var bulkSummaryStatus = document.getElementById("bulk-summary-status");
  var bulkSummaryMotoboy = document.getElementById("bulk-summary-motoboy");
  var bulkSummaryBase = document.getElementById("bulk-summary-base");
  var bulkMotoboy  = document.getElementById("bulk-motoboy");
  var bulkStatus   = document.getElementById("bulk-status");
  var bulkServico  = document.getElementById("bulk-servico");
  var bulkBaseGrp  = document.getElementById("bulk-base-group");
  var bulkBase     = document.getElementById("bulk-base");
  var bulkBaseHint = document.getElementById("bulk-base-hint");
  var bulkApplyBtn = document.getElementById("bulk-apply");
  var bulkCurrentIds = [];
  var bulkCurrentCohortStatus = "";

  function normalizeStatusForBulk(rawStatus){
    var s = String(rawStatus || "").toLowerCase().trim().replace(/_/g, " ");
    if (s === "saiu para entrega" || s === "saiu pra entrega" || s === "saiu") return "saiu";
    if (s === "em rota") return "em_rota";
    if (s === "entregue") return "entregue";
    if (s === "ausente") return "ausente";
    if (s.indexOf("encerrado") !== -1) return "encerrado_sistema";
    if (s === "enviado para a base" || s === "enviado para base") return "enviado_para_base";
    return s;
  }

  function getExecutorKeyForBulk(row){
    if (!row) return "none";
    if (row.motoboy_id != null && row.motoboy_id !== "") return "m:" + String(row.motoboy_id);
    if (row.repasse_base_id != null && row.repasse_base_id !== "") return "b:" + String(row.repasse_base_id);
    if (row.entregador_id != null && row.entregador_id !== "") return "e:" + String(row.entregador_id);
    var ent = String(row.entregador || "").trim().toLowerCase();
    if (ent) return "n:" + ent;
    return "none";
  }

  function syncBulkBaseVisibility(){
    var show = supportsColetaStatus() || bulkStatus?.value === "Não Coletado" || bulkStatus?.value === "Coletado";
    bulkBaseGrp?.classList.toggle("d-none", !show);
    if (!show && bulkBase) bulkBase.value = "";
    if (bulkBaseHint) {
      bulkBaseHint.textContent = show
        ? ("Ao trocar a " + labelBase("base_lower") + ", a coleta é transferida: quantidades e status (Coletada/Pendente) acompanham a nova base.")
        : "";
    }
  }

  if (bulkStatus){
    bulkStatus.addEventListener("change", () => {
      syncBulkBaseVisibility();
      updateBulkApplyState();
    });
  }
  if (bulkMotoboy) bulkMotoboy.addEventListener("change", updateBulkApplyState);
  if (bulkServico) bulkServico.addEventListener("change", updateBulkApplyState);
  if (bulkBase) bulkBase.addEventListener("change", updateBulkApplyState);

  function uniqueValueOrDifferent(values, emptyLabel, keepEmpty){
    var mapped = (values || []).map(function(v){ return String(v || "").trim(); });
    if (!keepEmpty) mapped = mapped.filter(Boolean);
    var uniq = Array.from(new Set(mapped));
    if (!uniq.length) return emptyLabel || "Não definido";
    if (keepEmpty && uniq.length === 1 && !uniq[0]) return emptyLabel || "Não definido";
    return uniq.length === 1 ? uniq[0] : "valores diferentes";
  }

  function fillBulkStatusOptions(registros){
    if (!bulkStatus) return;
    var allowColeta = supportsColetaStatus();
    var uniqStatus = Array.from(new Set((registros || []).map(function(r){ return normalizeStatusForBulk(r.status); }).filter(Boolean)));
    var includeColeta = allowColeta && uniqStatus.some(function(s){ return s === "coletado" || s === "não coletado" || s === "nao coletado"; });
    var opts = [
      { value: "Saiu para entrega", label: "Saiu para entrega" },
      { value: "Cancelado", label: "Cancelado" },
      { value: "Entregue", label: "Entregue" },
      { value: "Ocorrência", label: "Ocorrência" }
    ];
    if (includeColeta) {
      opts.push({ value: "Coletado", label: "Coletado" });
      opts.push({ value: "Não Coletado", label: "Não Coletado" });
    }
    bulkStatus.innerHTML = '<option value="">Não alterar</option>' + opts.map(function(opt){
      return '<option value="' + opt.value + '">' + opt.label + "</option>";
    }).join("");
  }

  function openBulkModal(ids){
    if (!ids.length) return;

    var registros = ids.map(id =>
      state.rows.find(r => String(getRowId(r)) === String(id))
    ).filter(Boolean);

    bulkCurrentIds = ids.slice();
    bulkCurrentCohortStatus = normalizeStatusForBulk(registros[0]?.status || "");
    if (bulkTitle) bulkTitle.textContent = "Editar " + ids.length + " registros em lote";
    if (bulkSummaryCount) bulkSummaryCount.textContent = String(ids.length);
    if (bulkSummaryServico) bulkSummaryServico.textContent = uniqueValueOrDifferent(registros.map(function(r){ return r?.servico; }), "Não definido");
    if (bulkSummaryStatus) bulkSummaryStatus.textContent = uniqueValueOrDifferent(registros.map(function(r){ return r?.status; }), "Não definido");
    if (bulkSummaryMotoboy) bulkSummaryMotoboy.textContent = uniqueValueOrDifferent(registros.map(function(r){ return r?.entregador; }), "Não definido");
    if (bulkSummaryBase) bulkSummaryBase.textContent = uniqueValueOrDifferent(registros.map(function(r){ return r?.base || r?.seller; }), "Não informado", true);
    var bulkSummaryBaseRow = document.getElementById("bulk-summary-base-row");
    bulkSummaryBaseRow?.classList.toggle("d-none", !supportsColetaStatus());

    function fillBulkBases(bases){
      if (bulkBase && Array.isArray(bases)){
        var basesOrdenadas = bases.slice().sort((a, b) => {
          var va = (a.base || a.slug || a.nome || a.name || a);
          var vb = (b.base || b.slug || b.nome || b.name || b);
          return String(va).localeCompare(String(vb), "pt-BR");
        });
        var opts = basesOrdenadas.map(b => {
          var v = b.base || b.slug || b.nome || b.name || b;
          return `<option value="${v}">${v}</option>`;
        }).join("");
        bulkBase.innerHTML = '<option value="">Não alterar</option>' + opts;
      }
      fillBulkStatusOptions(registros);
      bulkStatus.value = "";
      if (bulkServico) bulkServico.value = "";
      if (bulkBase) bulkBase.value = "";
      if (bulkMotoboy) bulkMotoboy.value = "";
      syncBulkBaseVisibility();
      var bulkMotoboyHint = document.getElementById("bulk-motoboy-hint");
      if (bulkMotoboyHint) {
        bulkMotoboyHint.textContent = bulkCurrentCohortStatus === "entregue"
          ? "Ao alterar o motoboy, os pedidos entregues serão reatribuídos e colocados Em rota no novo motoboy."
          : "Alterar o motoboy também mudará o status dos pedidos selecionados para \"Saiu para entrega\".";
      }
      updateBulkApplyState();
      bulkModal?.show();
    }

    if (basesCache && basesCache.length > 0){
      fillBulkBases(basesCache);
    } else {
      fetch(`${window.TRACK_API_URL}/base/`, { credentials:"include" })
        .then(r => r.ok ? r.json() : [])
        .then(bases => {
          var list = Array.isArray(bases) ? bases : (bases?.items || bases?.data || []);
          if (list.length) basesCache = list;
          fillBulkBases(list);
        })
        .catch(() => fillBulkBases([]));
    }
  }

  if (bulkApplyBtn){
    bulkApplyBtn.addEventListener("click", function(){
      var ids = bulkCurrentIds.length ? bulkCurrentIds : getSelectedIds();
      if (!ids.length) return;
      if (!hasBulkChanges()) return notify("Nada para aplicar.", "info");
      if (bulkCurrentCohortStatus === "cancelado" && !canReverterCancelado()) {
        return notify("Pedido cancelado. Apenas root ou admin podem reverter o cancelamento.", "warning");
      }

      var registros = ids.map(function(id){
        return state.rows.find(function(r){ return String(getRowId(r)) === String(id); });
      }).filter(Boolean);

      function mapStatusToApi(v){
        return (
          v === "Saiu para entrega" ? "saiu" :
          v === "Coletado"          ? "coletado" :
          v === "Não Coletado"      ? "Nao Coletado" :
          v === "Cancelado"         ? "cancelado" :
          v === "Entregue"          ? "entregue" :
          v === "Ocorrência" || v === "Ausente" ? "ausente" :
          ""
        );
      }

      var body = {};
      if (bulkStatus?.value) body.status = mapStatusToApi(bulkStatus.value);
      // Ao cancelar, não enviar motoboy_id (evita bloqueio de ausências / reabertura).
      if (bulkMotoboy?.value && bulkStatus?.value !== "Cancelado") {
        body.motoboy_id = Number(bulkMotoboy.value);
      }
      if (
        bulkCurrentCohortStatus === "enviado_para_base" &&
        bulkStatus?.value === "Saiu para entrega" &&
        !bulkMotoboy?.value
      ) {
        return notify("Selecione o motoboy para reatribuir os pedidos enviados à base.", "warning");
      }
      if (bulkCurrentCohortStatus === "entregue" && bulkMotoboy?.value && !bulkStatus?.value) {
        delete body.status;
      }
      if (bulkServico?.value) body.servico = normalizeServicoForEdit(bulkServico.value, "");

      var willTransferBase = supportsColetaStatus() && !!bulkBase?.value;
      if (willTransferBase) {
        var basesSel = Array.from(new Set(registros.map(rowBaseKey).filter(Boolean)));
        var diasSel = Array.from(new Set(registros.map(rowOperacaoDia).filter(Boolean)));
        if (basesSel.length !== 1) {
          return notify("Para transferir coleta, selecione apenas pacotes da mesma base.", "warning");
        }
        if (diasSel.length !== 1) {
          return notify("Para transferir coleta, selecione apenas pacotes do mesmo dia.", "warning");
        }
        if (basesSel[0] === String(bulkBase.value || "").trim().toUpperCase()) {
          return notify("A base de destino deve ser diferente da origem.", "warning");
        }
      } else if (bulkBase?.value) {
        body.base = bulkBase.value;
      }

      if (
        body.base &&
        !body.status &&
        !body.motoboy_id &&
        (bulkCurrentCohortStatus === "entregue" || bulkCurrentCohortStatus === "cancelado")
      ) {
        return notify("Pedidos finalizados não permitem alterar apenas o " + labelBase("base_lower") + ".", "warning");
      }

      var otherFields = !!(body.status || body.motoboy_id || body.servico);
      if (otherFields) {
        var statuses = Array.from(new Set(registros.map(function(r){ return normalizeStatusForBulk(r.status); })));
        var executors = Array.from(new Set(registros.map(function(r){ return getExecutorKeyForBulk(r); })));
        if (statuses.length > 1 || executors.length > 1) {
          return notify(
            "Para alterar status/motoboy/serviço em lote, selecione pedidos com o mesmo status e o mesmo motoboy.",
            "warning"
          );
        }
      }

      var campos = [];
      if (bulkMotoboy?.value) campos.push("Motoboy");
      if (bulkStatus?.value) campos.push("Status");
      if (bulkServico?.value) campos.push("Serviço");
      if (willTransferBase || body.base) campos.push(labelBase("base"));

      var onlyTransfer = willTransferBase && !otherFields;
      var bulkConfirmTitle = onlyTransfer ? "Transferir coleta de base" : "Confirmar alterações em lote";
      var bulkConfirmMsg = onlyTransfer
        ? null
        : ("Aplicar alterações em " + ids.length + " registros?\nCampos: " + campos.join(", "));
      if (onlyTransfer) {
        // confirmação dedicada em applyTransferenciaBase
      } else if (willTransferBase) {
        bulkConfirmTitle = "Transferir coleta e alterar campos";
        bulkConfirmMsg =
          "A base será transferida (quantidades/status da coleta acompanham) e os demais campos serão atualizados.\n\n" +
          bulkConfirmMsg;
      } else if (bulkCurrentCohortStatus === "cancelado" && bulkStatus?.value && bulkStatus.value !== "Cancelado") {
        bulkConfirmTitle = "Reverter cancelamento em lote";
        bulkConfirmMsg = "Reverter o cancelamento de " + ids.length + " pedidos?\n\n" + bulkConfirmMsg;
      } else if (bulkCurrentCohortStatus === "entregue" && bulkStatus?.value === "Cancelado") {
        bulkConfirmTitle = "Cancelar pedidos entregues";
        bulkConfirmMsg = "Cancelar " + ids.length + " pedidos já entregues?\n\n" + bulkConfirmMsg;
      } else if (bulkCurrentCohortStatus === "entregue" && bulkMotoboy?.value && !bulkStatus?.value) {
        var motoboyLabel = bulkMotoboy?.options?.[bulkMotoboy.selectedIndex]?.text || "novo motoboy";
        bulkConfirmTitle = "Reatribuir pedidos entregues";
        bulkConfirmMsg = "Reatribuir " + ids.length + " pedidos entregues a " + motoboyLabel + " (Em rota)?\n\n" + bulkConfirmMsg;
      }

      function runBulkApply(){
          if (bulkApplyBtn) {
            bulkApplyBtn.disabled = true;
            bulkApplyBtn.dataset.originalText = bulkApplyBtn.textContent;
            bulkApplyBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>Aplicando...';
          }
          var chain = Promise.resolve(true);
          if (willTransferBase) {
            chain = applyTransferenciaBase(ids, bulkBase.value, registros);
          }
          return chain.then(function(transferOk){
            if (willTransferBase && !transferOk) return { skipped: true };
            if (onlyTransfer) return { skipped: false, transferOnly: true };
            return Promise.allSettled(
              ids.map(function(id, i){
                return new Promise(function(res){ setTimeout(res, 50 * i); })
                  .then(function(){ return TrackAPI.updateSaida(id, body); });
              })
            ).then(function(results){
              var ok = results.filter(function(r){
                return r.status === "fulfilled" && (r.value.ok || r.value.status === 200);
              }).length;
              return { ok: ok, fail: results.length - ok };
            });
          }).then(function(summary){
            if (summary?.skipped) return;
            bulkModal?.hide();
            if (summary?.transferOnly) {
              bustListCache();
              refresh(false);
              updateEditButtonState();
              return;
            }
            notify("Lote concluído: " + summary.ok + " ok, " + summary.fail + " falha(s).", summary.fail ? "warning" : "success");
            bustListCache();
            refresh(false);
            updateEditButtonState();
          }).finally(function(){
            if (bulkApplyBtn) {
              bulkApplyBtn.innerHTML = bulkApplyBtn.dataset.originalText || "Aplicar alterações";
              delete bulkApplyBtn.dataset.originalText;
            }
            updateBulkApplyState();
          });
      }

      if (onlyTransfer) {
        runBulkApply();
      } else {
        confirmDlg(bulkConfirmMsg, bulkConfirmTitle).then(function(conf){
          if (!conf?.isConfirmed) return;
          runBulkApply();
        });
      }
    });
  }

  function hasBulkChanges(){
    return !!(bulkMotoboy?.value || bulkStatus?.value || bulkServico?.value || bulkBase?.value);
  }

  function updateBulkApplyState(){
    if (!bulkApplyBtn) return;
    bulkApplyBtn.disabled = !hasBulkChanges();
  }

  // =====================================================================
  // Date Picker + Filtros Dropdown
  // =====================================================================
  function fmtDMY(d) {
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return dd + "/" + mm + "/" + d.getFullYear();
  }
  function updatePeriodLabel(from, to) {
    const label = document.getElementById("registros-period-label");
    if (!label) return;
    const fromD = from ? new Date(from + "T12:00:00") : null;
    const toD = to ? new Date(to + "T12:00:00") : null;
    var rangeText = "Período";
    if (from === to && fromD) {
      rangeText = fmtDMY(fromD);
    } else if (from && to && fromD && toD) {
      rangeText = fmtDMY(fromD) + " — " + fmtDMY(toD);
    }
    var criterio = getCriterioData();
    var criterioTxt = criterio === CRITERIO_DATA_ENTRADA
      ? "entrada"
      : (criterio === CRITERIO_DATA_LEITURA ? "leitura" : "operacional");
    label.textContent = rangeText + " · " + criterioTxt;
  }

  let datePickerInstance = null;
  const filtrosContadorEl = document.getElementById("filtrosContador");

  setCriterioData(readCriterioDataStored(), false);
  qsa('input[name="flt-criterio-data"]').forEach(function (el) {
    el.addEventListener("change", function () {
      setCriterioData(getCriterioData(), true);
      updatePeriodLabel(f.from?.value || "", f.to?.value || "");
      state.page = 1;
      refresh();
    });
  });

  if (typeof window.initDatePickerDashboard === "function") {
    datePickerInstance = window.initDatePickerDashboard({
      containerId: "registros-date-picker-container",
      prefix: "registros-dp",
      defaultPreset: "ultimos15",
      onApply: function (start, end) {
        if (f.from) f.from.value = start;
        if (f.to) f.to.value = end;
        updatePeriodLabel(start, end);
        if (typeof bootstrap !== "undefined" && bootstrap.Dropdown && periodBtnReg) {
          const d = bootstrap.Dropdown.getInstance(periodBtnReg);
          if (d) d.hide();
        }
        state.page = 1;
        refresh();
      },
      onCancel: function () {
        if (typeof bootstrap !== "undefined" && bootstrap.Dropdown && periodBtnReg) {
          const d = bootstrap.Dropdown.getInstance(periodBtnReg);
          if (d) d.hide();
        }
      }
    });
    if (datePickerInstance && datePickerInstance.applyPreset) {
      datePickerInstance.applyPreset("ultimos15");
    }
    const r = datePickerInstance ? datePickerInstance.getResolvedRange() : { start: "", end: "" };
    if (f.from) f.from.value = r.start;
    if (f.to) f.to.value = r.end;
    updatePeriodLabel(r.start, r.end);
  } else {
    // fallback: definir período manualmente se date picker não disponível (últimos 15 dias)
    const now = new Date();
    const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
    const start = new Date(y, m, d - 14);
    const fmt = (x) => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
    if (f.from) f.from.value = fmt(start);
    if (f.to) f.to.value = fmt(now);
  }

  function atualizarContadorFiltros() {
    if (!filtrosContadorEl) return;
    let n = 0;
    if ((document.getElementById("flt-base")?.value || "").trim()) n++;
    if ((f.entregador?.value || "").trim()) n++;
    var ativosServico = (f.servicoToggles || []).filter(el => el.checked).length;
    var ativosStatus = (f.statusToggles || []).filter(el => el.checked).length;
    var ativosAcao = (f.acaoToggles || []).filter(el => el.checked).length;
    if (ativosServico > 0) n++;
    if (ativosStatus > 0) n++;
    if (ativosAcao > 0) n++;
    if (f.tamanho?.value) n++;
    if (n > 0) {
      filtrosContadorEl.textContent = String(n);
      filtrosContadorEl.classList.remove("d-none");
    } else {
      filtrosContadorEl.classList.add("d-none");
    }
  }

  function fecharDropdownFiltros() {
    if (typeof bootstrap !== "undefined" && bootstrap.Dropdown && btnFiltrosIcon) {
      const d = bootstrap.Dropdown.getInstance(btnFiltrosIcon);
      if (d) d.hide();
    }
  }

  if (btnFiltroAplicar) {
    btnFiltroAplicar.onclick = () => {
      if (loadingState.active) return;
      if (f.localizar) applyLocalizarInput(f.localizar.value);
      state.page = 1;
      refresh();
      atualizarContadorFiltros();
      fecharDropdownFiltros();
    };
  }
  if (btnFiltroLimpar) {
    btnFiltroLimpar.onclick = () => {
      if (loadingState.active) return;
      const fltBase = document.getElementById("flt-base");
      if (fltBase) fltBase.value = "";
      if (f.entregador) f.entregador.value = "";
      limparFiltrosSelecao();
      if (f.tamanho) f.tamanho.value = "";
      if (datePickerInstance && datePickerInstance.applyPreset) {
        datePickerInstance.applyPreset("ultimos15");
        const r = datePickerInstance.getResolvedRange();
        if (f.from) f.from.value = r.start;
        if (f.to) f.to.value = r.end;
        updatePeriodLabel(r.start, r.end);
      }
      state.page = 1;
      refresh();
      atualizarContadorFiltros();
      fecharDropdownFiltros();
    };
  }

  function setupModoSelecao(){
    var toggles = []
      .concat(f.servicoToggles || [])
      .concat(f.statusToggles || [])
      .concat(f.acaoToggles || []);
    toggles.forEach(function(el){
      el.addEventListener("change", function(){
        atualizarContadorFiltros();
      });
    });
    if (f.tamanho) f.tamanho.addEventListener("change", atualizarContadorFiltros);
  }

  function limparFiltrosSelecao(){
    (f.servicoToggles || []).forEach(el => { el.checked = false; });
    (f.statusToggles || []).forEach(el => { el.checked = false; });
    (f.acaoToggles || []).forEach(el => { el.checked = false; });
  }
  if (btnFiltroCancelar) {
    btnFiltroCancelar.onclick = fecharDropdownFiltros;
  }

  // =====================================================================
  // Exportar registros (conjunto filtrado)
  // =====================================================================
  var EXPORT_MAX_REGISTROS = 10000;
  var btnExportarRegistros = document.getElementById("btnExportarRegistros");
  var exportModalEl = document.getElementById("exportRegistrosModal");
  var exportCountEl = document.getElementById("export-registros-count");
  var exportEmptyEl = document.getElementById("export-registros-empty");
  var exportAllCols = document.getElementById("export-col-todas");
  var exportColItems = qsa("#export-colunas-list .export-col-item");
  var btnExportarConfirmar = document.getElementById("btnExportarRegistrosConfirmar");
  var exportModalInstance = null;
  var exportBusy = false;

  function formatIntegerPt(n) {
    try {
      return Number(n || 0).toLocaleString("pt-BR");
    } catch (_) {
      return String(n || 0);
    }
  }

  function defaultExportFilename(formato) {
    var d = new Date();
    var pad = function (v) { return String(v).padStart(2, "0"); };
    var stamp = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "_" + pad(d.getHours()) + pad(d.getMinutes());
    return "registros_" + stamp + "." + (formato === "xlsx" ? "xlsx" : "csv");
  }

  function selectedExportColumns() {
    return exportColItems.filter(function (el) { return el.checked; }).map(function (el) { return el.value; });
  }

  function syncExportAllCheckbox() {
    if (!exportAllCols) return;
    exportAllCols.checked = exportColItems.length > 0 && exportColItems.every(function (el) { return el.checked; });
  }

  function setExportBusy(busy) {
    exportBusy = !!busy;
    if (btnExportarConfirmar) {
      var totalNow = Number(state.total || 0);
      btnExportarConfirmar.disabled = !!busy || totalNow <= 0 || totalNow > EXPORT_MAX_REGISTROS;
    }
    var label = btnExportarConfirmar && btnExportarConfirmar.querySelector(".export-btn-label");
    var loading = btnExportarConfirmar && btnExportarConfirmar.querySelector(".export-btn-loading");
    if (label) label.classList.toggle("d-none", !!busy);
    if (loading) loading.classList.toggle("d-none", !busy);
    if (exportModalEl) {
      qsa("#exportRegistrosModal input").forEach(function (el) { el.disabled = !!busy; });
    }
  }

  function openExportModal() {
    if (loadingState.active) return;
    var total = Number(state.total || 0);
    if (exportCountEl) {
      exportCountEl.textContent = "Serão exportados " + formatIntegerPt(total) + " registros, conforme os filtros atuais.";
    }
    if (exportEmptyEl) {
      var tooMany = total > EXPORT_MAX_REGISTROS;
      exportEmptyEl.classList.toggle("d-none", total > 0 && !tooMany);
      if (total <= 0) {
        exportEmptyEl.textContent = "Não há registros para exportar com os filtros atuais.";
      } else if (tooMany) {
        exportEmptyEl.textContent = "Há mais de 10.000 registros. Restrinja o período ou os filtros para exportar.";
      }
    }
    if (btnExportarConfirmar) {
      btnExportarConfirmar.disabled = total <= 0 || total > EXPORT_MAX_REGISTROS;
    }
    if (exportAllCols) exportAllCols.checked = true;
    exportColItems.forEach(function (el) { el.checked = true; });
    var xlsxRadio = document.getElementById("export-formato-xlsx");
    if (xlsxRadio) xlsxRadio.checked = true;
    if (exportModalEl && window.bootstrap && bootstrap.Modal) {
      exportModalInstance = bootstrap.Modal.getOrCreateInstance(exportModalEl);
      exportModalInstance.show();
    }
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename || "registros.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  if (exportAllCols) {
    exportAllCols.addEventListener("change", function () {
      var checked = !!exportAllCols.checked;
      exportColItems.forEach(function (el) { el.checked = checked; });
    });
  }
  exportColItems.forEach(function (el) {
    el.addEventListener("change", syncExportAllCheckbox);
  });

  if (btnExportarRegistros) {
    btnExportarRegistros.addEventListener("click", openExportModal);
  }

  if (btnExportarConfirmar) {
    btnExportarConfirmar.addEventListener("click", function () {
      if (exportBusy) return;
      var total = Number(state.total || 0);
      if (total <= 0) {
        notify("Não há registros para exportar com os filtros atuais.", "warning");
        return;
      }
      if (total > EXPORT_MAX_REGISTROS) {
        notify("Há mais de 10.000 registros. Restrinja o período ou os filtros para exportar.", "warning");
        return;
      }
      var colunas = selectedExportColumns();
      if (!colunas.length) {
        notify("Selecione pelo menos uma coluna.", "warning");
        return;
      }
      var formatoEl = document.querySelector("#exportRegistrosModal input[name='export-formato']:checked");
      var formato = (formatoEl && formatoEl.value) || "xlsx";
      if (!window.TrackAPI || typeof TrackAPI.exportSaidas !== "function") {
        notify("Não foi possível exportar os registros.", "error");
        return;
      }
      if (!state.lastExportFilters) {
        notify("Aguarde o carregamento dos registros.", "warning");
        return;
      }
      var body = Object.assign({}, state.lastExportFilters);
      body.formato = formato;
      body.colunas = colunas;
      setExportBusy(true);
      TrackAPI.exportSaidas(body)
        .then(function (res) {
          if (!res || !res.ok) {
            notify((res && res.error) || "Não foi possível exportar os registros.", "error");
            return;
          }
          downloadBlob(res.blob, res.filename || defaultExportFilename(formato));
          if (exportModalInstance) exportModalInstance.hide();
        })
        .catch(function () {
          notify("Não foi possível exportar os registros.", "error");
        })
        .finally(function () {
          setExportBusy(false);
        });
    });
  }

  // =====================================================================
  // INIT
  // =====================================================================
  // Combos não bloqueiam a primeira listagem (Etapa 5A).
  syncEntregadorDisabled();
  limparFiltrosSelecao();
  if (f.pageSize) f.pageSize.value = String(state.pageSize);

  function applyQueryFiltersFromUrl() {
    var params;
    try {
      params = new URLSearchParams(window.location.search || "");
    } catch (_) {
      return false;
    }
    var applied = false;
    var statusRaw = (params.get("status") || "").trim().toLowerCase().replace(/\s+/g, "_");
    if (statusRaw) {
      var wanted = statusRaw.replace(/-/g, "_");
      // Card "Ainda na base": estoque unificado (entrada NA_BASE + coletado)
      var wantedAindaNaBase = wanted === "ainda_na_base" || wanted === "ainda na base";
      (f.statusToggles || []).forEach(function (el) {
        var val = String(el.value || "").toLowerCase().replace(/\s+/g, "_");
        var match =
          val === wanted ||
          (wanted === "na_base" && (val === "na_base" || val === "na base")) ||
          (wanted === "na base" && val === "na_base") ||
          (wantedAindaNaBase && (val === "na_base" || val === "na base" || val === "coletado"));
        if (match) {
          el.checked = true;
          applied = true;
        }
      });
    }

    var baseUrl = (params.get("base") || "").trim();
    if (baseUrl) {
      window.__registrosBaseDaUrl = baseUrl;
      selecionarBaseFiltro(document.getElementById("flt-base"), baseUrl);
      applied = true;
    }

    var somenteGUrl = params.get("somente_g");
    var categoriaGUrl = (params.get("categoria_g_id") || "").trim();
    if (f.tamanho && /^\d+$/.test(categoriaGUrl)) {
      garantirOpcaoTamanho(categoriaGUrl, params.get("categoria_g_nome") || "");
      f.tamanho.value = categoriaGUrl;
      applied = true;
    } else if ((somenteGUrl === "1" || somenteGUrl === "true") && f.tamanho) {
      f.tamanho.value = "g";
      applied = true;
    }

    var de = (params.get("de") || params.get("data_inicio") || "").trim();
    var ate = (params.get("ate") || params.get("data_fim") || "").trim();
    var periodo = (params.get("periodo") || "").trim().toLowerCase();
    var semPeriodo = params.get("sem_periodo") === "1" || params.get("sem_periodo") === "true";

    // "Todos os períodos" na listagem pesada costuma falhar/zerar; para Na Base usamos período amplo.
    if (semPeriodo && !de && !ate && !periodo) {
      periodo = "ultimos45";
      semPeriodo = false;
    }

    if (de || ate) {
      if (f.from && de) f.from.value = de;
      if (f.to && ate) f.to.value = ate;
      else if (f.to && de && !ate) f.to.value = de;
      updatePeriodLabel(f.from ? f.from.value : "", f.to ? f.to.value : "");
      applied = true;
    } else if (periodo && datePickerInstance && datePickerInstance.applyPreset) {
      var allowed = { ultimos15: 1, ultimos30: 1, ultimos45: 1, hoje: 1, ontem: 1, quinzena: 1, mes: 1 };
      if (allowed[periodo]) {
        datePickerInstance.applyPreset(periodo);
        var r = datePickerInstance.getResolvedRange();
        if (f.from) f.from.value = r.start || "";
        if (f.to) f.to.value = r.end || "";
        updatePeriodLabel(r.start || "", r.end || "");
        applied = true;
      }
    }

    var motoboyUrl = (params.get("motoboy_id") || params.get("motoboy") || "").trim();
    if (motoboyUrl) {
      window.__registrosMotoboyIdDaUrl = motoboyUrl;
      applied = true;
    }

    // Limpa query da URL sem recarregar (evita reaplicar ao refresh manual)
    if (applied && window.history && window.history.replaceState) {
      try {
        var clean = window.location.pathname + (window.location.hash || "");
        window.history.replaceState({}, document.title, clean);
      } catch (_) {}
    }
    return applied;
  }

  function aplicarMotoboyDaUrl() {
    var mid = window.__registrosMotoboyIdDaUrl;
    if (!mid) return;
    var sel = document.getElementById("flt-entregador");
    if (!sel) return;
    var nomeWanted = "";
    if (motoboysCache && motoboysCache.length) {
      var m = motoboysCache.find(function (x) {
        return String(x.id_motoboy || x.id) === String(mid);
      });
      if (m) {
        nomeWanted = m.nome || ("Motoboy " + mid);
        if (typeof window.formatPersonName === "function") {
          nomeWanted = window.formatPersonName(nomeWanted);
        }
      }
    }
    if (!nomeWanted) return;
    var found = false;
    Array.prototype.forEach.call(sel.options || [], function (opt) {
      if (String(opt.value) === nomeWanted) found = true;
    });
    if (!found) {
      var opt = document.createElement("option");
      opt.value = nomeWanted;
      opt.textContent = nomeWanted;
      sel.appendChild(opt);
      found = true;
    }
    if (found) {
      sel.value = nomeWanted;
      window.__registrosMotoboyIdDaUrl = null;
      if (typeof refresh === "function") refresh(false);
    }
  }

  var btnAtualizarRegistros = document.getElementById("btnAtualizarRegistros");
  if (btnAtualizarRegistros) {
    btnAtualizarRegistros.addEventListener("click", function () {
      bustListCache();
      refresh(true);
    });
  }

  applyQueryFiltersFromUrl();
  refresh(false);
  carregarCategoriasG();
  updateEditButtonState();
  if (typeof atualizarContadorFiltros === "function") atualizarContadorFiltros();
  setupModoSelecao();
  if (typeof window.applyOwnerLabels === "function") window.applyOwnerLabels();

  Promise.all([loadCombosBase(), loadMotoboys()])
    .then(function(results) {
      var nomesEntregadores = results[0] || [];
      var motoboys = results[1] || [];
      var nomesMotoboys = motoboys.map(function(m) {
        var raw = (m.nome || ("Motoboy " + (m.id_motoboy || m.id)));
        return (typeof window.formatPersonName === "function") ? window.formatPersonName(raw) : raw;
      });
      var todos = (nomesEntregadores).concat(nomesMotoboys);
      var unicos = buildUniqueNames(todos);
      augmentEntregadoresFromRows._base = unicos;
      fillEntregadores(unicos);
    })
    .finally(function() {
      loadingState.combosReady = true;
      syncEntregadorDisabled();
      aplicarMotoboyDaUrl();
    });

})();  // fim do IIFE


// =====================================================================
// RESUMO FINAL (CARTÕES DO DASHBOARD)
// =====================================================================
function updateSummaryCards(res) {
  if (!res) return;

  const sumShopeeEl  = document.querySelector('#sum-shopee');
  const sumMercadoEl = document.querySelector('#sum-ml');
  const sumAvulsoEl  = document.querySelector('#sum-avulso');
  const sumTotalEl   = document.querySelector('#sum-total');

  if (!sumShopeeEl || !sumMercadoEl || !sumAvulsoEl || !sumTotalEl) return;

  // Se o backend fornecer as somas, usa elas. Se não fornecer e o resultado
  // atual contém todos os registros (res.rows.length === res.total), computa localmente.
  const rows = Array.isArray(res.rows) ? res.rows : [];
  const compute = (rows, name) => {
    let n = 0;
    rows.forEach(r => {
      const serv = String((r.servico || r.service || r.servico || "") || "").toLowerCase();
      if (name === 'shopee' && serv.includes('shopee')) n++;
      else if (name === 'mercado' && isMercadoServico(serv)) n++;
      else if (name === 'avulso' && !(serv.includes('shopee') || isMercadoServico(serv))) n++;
    });
    return n;
  };

  const completo = res.total === rows.length;
  const valor = (soma, nome) => (typeof soma === 'number' ? soma : (completo ? compute(rows, nome) : null));
  const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');

  const total = Number(res.total ?? rows.length ?? 0) || 0;
  const servicos = [
    { el: sumShopeeEl, chave: 'shopee', nome: 'Shopee', n: valor(res.sumShopee, 'shopee') },
    { el: sumMercadoEl, chave: 'ml', nome: 'Mercado Livre', n: valor(res.sumMercado, 'mercado') },
    { el: sumAvulsoEl, chave: 'avulso', nome: 'Avulso', n: valor(res.sumAvulso, 'avulso') },
  ];
  const pct = (n) => (total > 0 && n != null ? Math.round((n / total) * 100) : null);

  servicos.forEach((s) => {
    if (s.n != null) s.el.textContent = fmt(s.n);
    const p = pct(s.n);
    const txt = document.querySelector('#pct-' + s.chave);
    const bar = document.querySelector('#bar-' + s.chave);
    if (txt) txt.textContent = p == null ? '—' : p + '% do total';
    if (bar) bar.style.width = (p == null ? 0 : Math.min(100, (s.n / total) * 100)) + '%';
  });

  sumTotalEl.textContent = fmt(total);

  const mix = document.querySelector('#mix-total');
  if (mix) {
    const partes = servicos.filter((s) => s.n != null && total > 0);
    servicos.forEach((s) => {
      const seg = mix.querySelector('.rs-mix--' + s.chave);
      if (seg) seg.style.width = (s.n != null && total > 0 ? (s.n / total) * 100 : 0) + '%';
    });
    const descricao = partes.length
      ? 'Distribuição: ' + partes.map((s) => s.nome + ' ' + pct(s.n) + '%').join(', ')
      : 'Sem pacotes no período';
    mix.setAttribute('aria-label', descricao);
    mix.title = descricao;
  }
}

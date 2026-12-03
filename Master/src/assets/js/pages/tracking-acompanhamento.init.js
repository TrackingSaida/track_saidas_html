/* ======================================================
   Acompanhamento do Dia — layout protótipo v2 (todos os owners)
   GET /api/acompanhamento/dia?data=&agrupar=&regiao=
   ====================================================== */

(function () {
  "use strict";

  const API_URL = (window.TRACK_API_URL || "").replace(/\/+$/, "");
  const API_ACOMP = `${API_URL}/acompanhamento/dia`;
  const AGRUPAR_KEY = "acompanhamentoAgrupar";
  const Op = window.AcompOperational || {};

  let agrupar = "motoboy";
  let sortMode = "alerta";
  let activeQuickFilter = "todos";
  let prazoFilter = "";
  let expandedKey = null;
  let cachedItems = [];
  let cachedItemsByKey = {};
  let cachedTotais = {};
  let detailOffcanvas = null;
  let searchQuery = "";
  let regiaoFilter = "";

  const LOGO_SHOPEE = "assets/images/canais/shopee.png";
  const LOGO_ML = "assets/images/canais/mercado-livre.png";

  function qs(s) {
    return document.querySelector(s);
  }

  function qsa(s) {
    return Array.from(document.querySelectorAll(s));
  }

  function todayYMD() {
    const d = new Date();
    return (
      d.getFullYear() +
      "-" +
      String(d.getMonth() + 1).padStart(2, "0") +
      "-" +
      String(d.getDate()).padStart(2, "0")
    );
  }

  function fmtData(ymd) {
    if (!ymd) return "";
    const parts = String(ymd).split("-");
    if (parts.length !== 3) return ymd;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function escapeHtml(s) {
    if (s == null) return "";
    const div = document.createElement("div");
    div.textContent = s;
    return div.innerHTML;
  }

  function fmtPct(n) {
    if (n == null || Number.isNaN(Number(n))) return "—";
    return String(n).replace(".", ",") + "%";
  }

  async function fetchWithCreds(url) {
    const res = await fetch(url, {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: res.statusText }));
      throw new Error(err.detail || err.message || res.statusText);
    }
    return res.json();
  }

  function getAgruparStored() {
    try {
      return localStorage.getItem(AGRUPAR_KEY) === "regiao" ? "regiao" : "motoboy";
    } catch (_) {
      return "motoboy";
    }
  }

  function rowKey(row) {
    if (agrupar === "regiao") return "r:" + (row.regiao || "SEM_CEP");
    return "m:" + String(row.motoboy_id);
  }

  function labelRegiao(prefix) {
    if (!prefix || prefix === "SEM_CEP") return "Sem CEP";
    return prefix;
  }

  function secondaryRegiao(prefix) {
    if (!prefix || prefix === "SEM_CEP") return "Endereço não identificado";
    return "Faixa CEP " + prefix;
  }

  function compositionOf(row) {
    if (Op.compositionParts) return Op.compositionParts(row);
    const pedidos = Number(row.pedidos) || 0;
    const entregues = Number(row.entregues) || 0;
    const ocorrencias = Number(row.ausente_ou_ocorrencias) || 0;
    const emAberto = Math.max(0, pedidos - entregues - ocorrencias);
    const pct = (n) => (pedidos > 0 ? Math.round((100 * n) / pedidos) : 0);
    return {
      pedidos,
      entregues,
      ocorrencias,
      emAberto,
      pctEntregue: pct(entregues),
      pctOcorrencia: pct(ocorrencias),
      pctEmAberto: pct(emAberto),
    };
  }

  function progressParts(row) {
    const c = compositionOf(row);
    const title = `${c.pctEntregue}% entregue · ${c.pctOcorrencia}% ocorrência · ${c.pctEmAberto}% em aberto`;
    const segments = [];
    if (c.pctEntregue > 0) {
      segments.push(`<b class="acom-progress__entregue" style="width:${c.pctEntregue}%"></b>`);
    }
    if (c.pctOcorrencia > 0) {
      segments.push(`<b class="acom-progress__ocorrencia" style="width:${c.pctOcorrencia}%"></b>`);
    }
    if (c.pctEmAberto > 0) {
      segments.push(`<b class="acom-progress__aberto" style="width:${c.pctEmAberto}%"></b>`);
    }
    const html =
      `<div class="acom-progress-cell" aria-label="${escapeHtml(title)}">` +
      `<span class="acom-progress acom-progress--stack" title="${escapeHtml(title)}">` +
      segments.join("") +
      `</span>` +
      `<div class="acom-progress-legend" aria-hidden="true">` +
      `<span class="acom-progress-legend__item acom-progress-legend__item--entregue"><span class="acom-progress-swatch"></span><b>${c.pctEntregue}%</b> entregue</span>` +
      `<span class="acom-progress-legend__item acom-progress-legend__item--ocorrencia"><span class="acom-progress-swatch"></span><b>${c.pctOcorrencia}%</b> ocorrência</span>` +
      `<span class="acom-progress-legend__item acom-progress-legend__item--aberto"><span class="acom-progress-swatch"></span><b>${c.pctEmAberto}%</b> em aberto</span>` +
      `</div>` +
      `</div>`;
    return { pct: c.pctEntregue, html, composition: c };
  }

  function rotaChip(row) {
    const key = Op.rotaStatusKey ? Op.rotaStatusKey(row) : "sem_rota";
    const label = Op.rotaStatusLabel ? Op.rotaStatusLabel(key) : key;
    const cls =
      key === "ativa"
        ? "green"
        : key === "preparando"
          ? "blue"
          : key === "finalizada"
            ? "blue"
            : "amber";
    return `<span class="acom-rota-chip ${cls}">${escapeHtml(label)}</span>`;
  }

  function prazoChipHtml(row) {
    if (!row) return "";
    const hasAny =
      row.pct_d0 != null ||
      row.pct_d1 != null ||
      (row.entregues_d0 || 0) > 0 ||
      (row.entregues_d1 || 0) > 0 ||
      !!row.estado_d1;
    if (!hasAny) return "";
    const d0 = row.pct_d0 != null ? fmtPct(row.pct_d0) : "—";
    let d1;
    if (row.estado_d1 === "em_aberto" && !(row.entregues_d1 > 0)) {
      d1 = "em aberto";
    } else if (row.pct_d1 != null) {
      d1 = fmtPct(row.pct_d1);
    } else {
      d1 = "—";
    }
    return (
      `<span class="acom-prazo-chips">` +
      `<span class="acom-prazo-chip" title="D+0">Mesmo dia ${escapeHtml(String(d0))}</span>` +
      `<span class="acom-prazo-chip" title="D+1">Dia seguinte ${escapeHtml(String(d1))}</span>` +
      `</span>`
    );
  }

  function prazoBlocksHtml(row) {
    if (!row) return "";
    const hasAny =
      row.pct_d0 != null ||
      row.pct_d1 != null ||
      (row.entregues_d0 || 0) > 0 ||
      (row.entregues_d1 || 0) > 0 ||
      !!row.estado_d1;
    if (!hasAny) return "";

    const d0Count = Number(row.entregues_d0) || 0;
    const d1Count = Number(row.entregues_d1) || 0;
    const d0Pct = row.pct_d0 != null ? fmtPct(row.pct_d0) : "—";
    const d1EmAberto = row.estado_d1 === "em_aberto" && !(row.entregues_d1 > 0);
    const d1Foot = d1EmAberto
      ? "janela em aberto"
      : row.pct_d1 != null
        ? `${fmtPct(row.pct_d1)} das saídas`
        : "—";

    return (
      `<div class="acom-prazo-blocks">` +
      `<div class="acom-prazo-block" title="D+0">` +
      `<label>No mesmo dia</label>` +
      `<strong>${d0Count} entregues</strong>` +
      `<footer>${escapeHtml(d0Pct)} das saídas</footer>` +
      `</div>` +
      `<div class="acom-prazo-block" title="D+1">` +
      `<label>No dia seguinte</label>` +
      `<strong>${d1Count} entregues</strong>` +
      `<footer>${escapeHtml(d1Foot)}</footer>` +
      `</div>` +
      `</div>`
    );
  }

  function matchesPrazoFilter(row) {
    if (!prazoFilter) return true;
    if (prazoFilter === "d0") return (row.entregues_d0 || 0) > 0;
    if (prazoFilter === "d1") {
      if ((row.entregues_d1 || 0) > 0) return true;
      const c = compositionOf(row);
      return row.estado_d1 === "em_aberto" && c.emAberto > 0;
    }
    return true;
  }

  function syncPrazoFilterUi() {
    qsa("[data-prazo-filter]").forEach((btn) => {
      const kind = btn.getAttribute("data-prazo-filter");
      const on = prazoFilter === kind;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    const banner = qs("#prazo-filter-banner");
    const txt = qs("#prazo-filter-banner-text");
    if (banner) banner.classList.toggle("is-on", !!prazoFilter);
    if (txt) {
      txt.textContent =
        prazoFilter === "d0"
          ? "Mostrando quem entregou no mesmo dia (D+0)"
          : prazoFilter === "d1"
            ? "Mostrando quem tem entrega / aberto no dia seguinte (D+1)"
            : "Filtro de prazo ativo";
    }
  }

  function setPrazoFilter(kind) {
    const next = kind === "d0" || kind === "d1" ? kind : "";
    prazoFilter = prazoFilter === next ? "" : next;
    syncPrazoFilterUi();
    renderTableView();
    if (prazoFilter) scrollToWorkspace();
  }

  function clearPrazoFilter() {
    if (!prazoFilter) return;
    prazoFilter = "";
    syncPrazoFilterUi();
    renderTableView();
  }

  function statusBadge(row, now) {
    if (agrupar === "regiao") {
      if (!(row.pedidos > 0)) return '<span class="acom-status blue">Sem dados</span>';
      if ((row.entregues || 0) === 0) return '<span class="acom-status red">Sem entregas registradas</span>';
      return '<span class="acom-status green">Com entregas</span>';
    }
    const status = Op.deriveStatus
      ? Op.deriveStatus(row, now)
      : { key: "em_andamento", label: "Em andamento" };
    const map = {
      sem_entrega: "red",
      com_ocorrencia: "amber",
      quase_concluido: "blue",
      finalizado: "green",
      em_andamento: "blue",
    };
    const cls = map[status.key] || "blue";
    return `<span class="acom-status ${cls}">${escapeHtml(status.label)}</span>`;
  }

  function registrosUrl({ status, motoboyId, data }) {
    const params = new URLSearchParams();
    const dia = data || (qs("#flt-data") && qs("#flt-data").value) || todayYMD();
    if (dia) {
      params.set("de", dia);
      params.set("ate", dia);
    }
    if (status) params.set("status", status);
    if (motoboyId != null && motoboyId !== "") params.set("motoboy_id", String(motoboyId));
    return "tracking-registros.html?" + params.toString();
  }

  function estadoD1Label(estado) {
    if (estado === "em_andamento") return "em andamento";
    if (estado === "fechado") return "fechado";
    return "em aberto";
  }

  function setAgrupar(mode, { persist = true, renderOnly = false } = {}) {
    agrupar = mode === "regiao" ? "regiao" : "motoboy";
    if (persist) {
      try {
        localStorage.setItem(AGRUPAR_KEY, agrupar);
      } catch (_) {}
    }
    qsa("#views button").forEach((btn) => {
      btn.classList.toggle("chosen", btn.getAttribute("data-agrupar") === agrupar);
    });
    const isRegiao = agrupar === "regiao";
    qs("#tbl-acompanhamento-title").textContent = isRegiao
      ? "Acompanhamento por região · 3 primeiros dígitos do CEP"
      : "Acompanhamento por motoboy";
    qs("#tbl-acompanhamento-hint").textContent = isRegiao
      ? "Clique na região para expandir; Detalhes abre o painel"
      : "Clique para expandir os indicadores do motoboy";
    const busca = qs("#flt-busca");
    if (busca) {
      busca.placeholder = isRegiao
        ? "⌕ Buscar região ou prefixo do CEP"
        : "⌕ Buscar motoboy ou prefixo do CEP";
    }
    renderThead();
    if (!renderOnly) {
      expandedKey = null;
    }
  }

  function renderThead() {
    const thead = qs("#thead-acompanhamento");
    if (!thead) return;
    if (agrupar === "regiao") {
      thead.innerHTML =
        "<tr>" +
        "<th>Região / Prefixo CEP</th><th>Pacotes</th><th>Entregues</th><th>Em rota</th><th>Ocorrências</th>" +
        "<th>Responsáveis</th><th>Progresso</th><th>Indicador</th><th>Ação</th>" +
        "</tr>";
      return;
    }
    thead.innerHTML =
      "<tr>" +
      "<th>Motoboy</th><th>CEP predominante</th><th>Pedidos</th><th>Entregues</th>" +
      "<th>Em rota</th><th>Ocorrências</th><th>Progresso</th><th>Situação</th><th>Ação</th>" +
      "</tr>";
  }

  function updateKPIs(totais) {
    const set = (id, val) => {
      const el = qs("#" + id);
      if (el) el.textContent = val;
    };
    const entradas = totais.entradas ?? 0;
    const saidas = totais.saidas ?? 0;
    const entregues = totais.entregues ?? 0;
    const emRota = totais.em_rota ?? 0;
    const ocorrencias = totais.ausente_ou_ocorrencias ?? 0;
    const aguardando =
      totais.aguardando_saida != null ? totais.aguardando_saida : Math.max(0, entradas - saidas);
    const pctEnt = saidas > 0 ? Math.round((100 * entregues) / saidas) : 0;
    const pctEmRota = saidas > 0 ? Math.round((100 * emRota) / saidas) : 0;
    const pctOcorr = saidas > 0 ? Math.round((100 * ocorrencias) / saidas) : 0;
    const pctFluxo = entradas > 0 ? Math.min(100, Math.round((100 * saidas) / entradas)) : 0;

    set("kpi-proto-entradas", String(entradas));
    set("kpi-proto-aguardando", String(aguardando));
    set("kpi-proto-em-rota", String(emRota));
    set(
      "kpi-proto-em-rota-foot",
      saidas > 0 ? `${pctEmRota}% ainda na rua · Ver →` : "Ver pedidos →"
    );
    set("kpi-proto-entregues", `${pctEnt}%`);
    set("kpi-proto-entregues-sub", `${entregues} de ${saidas} expedidos`);
    set("kpi-proto-entregues-foot", "Ver pedidos →");
    const entreguesBar = qs("#kpi-proto-entregues-bar");
    if (entreguesBar) entreguesBar.style.width = pctEnt + "%";
    set("kpi-proto-ocorrencias", String(ocorrencias));
    set(
      "kpi-proto-ocorrencias-foot",
      saidas > 0 ? `${pctOcorr}% dos expedidos · Ver →` : "Ver pedidos →"
    );
    set(
      "flow-resumo",
      entradas > 0
        ? `${saidas} saídas · ${pctFluxo}% das entradas`
        : `${saidas} saídas`
    );
    set("flow-recebidos", `Recebidos ${entradas}`);
    set("flow-expedidos", `Expedidos ${saidas}`);
    set("flow-em-rota", `Em rota ${emRota}`);
    set("flow-entregues", `Entregues ${entregues}`);
    const bar = qs("#flow-bar");
    if (bar) bar.style.width = pctFluxo + "%";

    const prazo = totais.prazo || totais;
    const totalPrazo = prazo.total != null ? prazo.total : totais.pedidos || 0;
    const d0 = prazo.entregues_d0 ?? totais.entregues_d0 ?? 0;
    const d1 = prazo.entregues_d1 ?? totais.entregues_d1 ?? 0;
    const pctD0 = prazo.pct_d0 != null ? prazo.pct_d0 : totais.pct_d0 || 0;
    const pctD1 = prazo.pct_d1 != null ? prazo.pct_d1 : totais.pct_d1 || 0;
    const estado = prazo.estado_d1 || totais.estado_d1 || "em_aberto";
    set("kpi-prazo-d0", `${pctD0}%`);
    set("kpi-prazo-d0-foot", `${d0} de ${totalPrazo} saídas`);
    set("kpi-prazo-d1", estado === "em_aberto" && d1 === 0 ? "em aberto" : `${pctD1}%`);
    set("kpi-prazo-d1-foot", `Estado: ${estadoD1Label(estado)} · ${d1} entregues`);

    const pps = totais.prazo_por_servico || {};
    const servEl = qs("#kpi-prazo-servicos");
    if (servEl) {
      const rows = [
        { key: "shopee", name: "Shopee", logo: LOGO_SHOPEE },
        { key: "mercado_livre", name: "Mercado Livre", logo: LOGO_ML },
        { key: "avulso", name: "Avulso", logo: null },
      ];
      servEl.innerHTML = rows
        .map((row) => {
          const item = pps[row.key] || {};
          const pct = item.pct_d0 != null ? item.pct_d0 : 0;
          const left = row.logo
            ? `<span class="acom-prazo-servico-left"><img class="acom-prazo-servico-logo" src="${row.logo}" alt="${escapeHtml(row.name)}" title="${escapeHtml(row.name)}" width="22" height="22" /><span class="acom-prazo-servico-name visually-hidden">${escapeHtml(row.name)}</span></span>`
            : `<span class="acom-prazo-servico-left"><span class="acom-prazo-servico-name">${escapeHtml(row.name)}</span></span>`;
          return (
            `<div class="acom-prazo-servico">` +
            left +
            `<span class="acom-prazo-servico-pct">${pct}%</span>` +
            `</div>`
          );
        })
        .join("");
    }
    set("kpi-prazo-servicos-foot", "% entregue no mesmo dia");

    qsa("[data-registros-status]").forEach((el) => {
      const st = el.getAttribute("data-registros-status");
      el.setAttribute("href", registrosUrl({ status: st }));
    });
  }

  function updateTriagem(items) {
    const list = items || [];
    const now = new Date();
    const match = (filter) =>
      Op.matchesQuickFilter
        ? list.filter((r) => Op.matchesQuickFilter(r, filter, now)).length
        : 0;
    const semEntrega = match("sem_entrega");
    const carga = match("carga_alta");
    const semRota = match("sem_rota");
    const comOcorrencia = match("com_ocorrencia");
    const setTxt = (id, val) => {
      const el = qs("#" + id);
      if (el) el.textContent = val;
    };
    setTxt(
      "triagem-sem-entrega-title",
      `${semEntrega} motoboy${semEntrega === 1 ? "" : "s"} sem entrega`
    );
    setTxt("triagem-sem-rota-title", `${semRota} sem rota no Rotevo`);
    setTxt(
      "triagem-ocorrencia-title",
      `${comOcorrencia} encerrado` + (comOcorrencia === 1 ? "" : "s") + ` com ocorrência`
    );
    setTxt(
      "triagem-carga-title",
      `${carga} motoboy${carga === 1 ? "" : "s"} com carga elevada`
    );
    updateChipCounts(list);
  }

  function updateChipCounts(items) {
    const now = new Date();
    const list = items || [];
    const match = (filter) =>
      Op.matchesQuickFilter
        ? list.filter((r) => Op.matchesQuickFilter(r, filter, now)).length
        : 0;
    const criticos = list.filter((r) =>
      agrupar === "regiao"
        ? (r.pedidos || 0) > 0 && (r.entregues || 0) === 0
        : Op.motivoCobranca
          ? !!Op.motivoCobranca(r, now)
          : Op.isCritico
            ? Op.isCritico(r, now)
            : (r.entregues || 0) === 0
    ).length;
    const sem = match("sem_entrega");
    const comOcorrencia = match("com_ocorrencia");
    const emAndamento = match("em_andamento");
    const finalizados = match("finalizados");
    qsa(".acom-quick-filter").forEach((btn) => {
      const f = btn.getAttribute("data-filter");
      let label = btn.textContent.replace(/\s*\(\d+\)\s*$/, "").trim();
      if (f === "criticos") label = `⚠ Críticos (${criticos})`;
      else if (f === "sem_entrega") label = `Sem entrega (${sem})`;
      else if (f === "com_ocorrencia") label = `Encerrado c/ ocorrência (${comOcorrencia})`;
      else if (f === "todos") label = "Todos";
      else if (f === "em_andamento") label = `Em andamento (${emAndamento})`;
      else if (f === "finalizados") label = `Finalizados (${finalizados})`;
      btn.textContent = label;
    });
  }

  function populateRegiaoSelect(items) {
    const sel = qs("#flt-regiao");
    if (!sel) return;
    const prev = sel.value;
    const set = new Set();
    (items || []).forEach((r) => {
      if (agrupar === "regiao") {
        if (r.regiao) set.add(r.regiao);
      } else if (r.cep_predominante) {
        set.add(r.cep_predominante);
      }
    });
    const opts = Array.from(set).sort((a, b) => {
      if (a === "SEM_CEP") return 1;
      if (b === "SEM_CEP") return -1;
      return a.localeCompare(b);
    });
    sel.innerHTML =
      '<option value="">Todas as regiões</option>' +
      opts
        .map(
          (p) =>
            `<option value="${escapeHtml(p)}">${escapeHtml(labelRegiao(p))}</option>`
        )
        .join("");
    if (prev && (prev === "" || opts.includes(prev))) sel.value = prev;
    else sel.value = "";
    regiaoFilter = sel.value || "";
  }

  function setQuickFilter(filter) {
    activeQuickFilter = filter || "todos";
    qsa(".acom-quick-filter").forEach((btn) => {
      btn.classList.toggle("on", btn.getAttribute("data-filter") === activeQuickFilter);
    });
    renderTableView();
  }

  function matchesSearch(row, q) {
    if (!q) return true;
    const nq = q.toLowerCase();
    if (agrupar === "regiao") {
      const prefix = String(row.regiao || "");
      return (
        prefix.toLowerCase().includes(nq) ||
        labelRegiao(prefix).toLowerCase().includes(nq) ||
        secondaryRegiao(prefix).toLowerCase().includes(nq)
      );
    }
    const nome = String(row.motoboy_nome || "").toLowerCase();
    const cep = String(row.cep_predominante || "").toLowerCase();
    return nome.includes(nq) || cep.includes(nq) || labelRegiao(row.cep_predominante).toLowerCase().includes(nq);
  }

  function matchesRegiaoFilter(row) {
    if (!regiaoFilter) return true;
    if (agrupar === "regiao") return (row.regiao || "SEM_CEP") === regiaoFilter;
    return (row.cep_predominante || "SEM_CEP") === regiaoFilter;
  }

  function applyClientFilters(items) {
    const now = new Date();
    let list = (items || []).filter(
      (r) =>
        matchesSearch(r, searchQuery) &&
        matchesRegiaoFilter(r) &&
        matchesPrazoFilter(r)
    );
    if (agrupar === "regiao" && activeQuickFilter === "criticos") {
      list = list.filter((r) => (r.pedidos || 0) > 0 && (r.entregues || 0) === 0);
    } else if (Op.applyQuickFilter) {
      list = Op.applyQuickFilter(list, activeQuickFilter, now);
    }
    return sortItems(list);
  }

  function sortItems(items) {
    const list = (items || []).slice();
    const now = new Date();
    if (sortMode === "volume") {
      list.sort((a, b) => (b.pedidos || 0) - (a.pedidos || 0));
      return list;
    }
    if (sortMode === "sucesso") {
      list.sort((a, b) => (Number(b.sla) || 0) - (Number(a.sla) || 0));
      return list;
    }
    list.sort((a, b) => {
      const score = (r) => {
        let s = 0;
        if ((r.entregues || 0) === 0 && (r.pedidos || 0) > 0) s += 100;
        if ((r.em_rota || 0) >= 50) s += 50;
        if (Op.isCritico && Op.isCritico(r, now)) s += 20;
        return s + (r.pedidos || 0) * 0.01;
      };
      return score(b) - score(a);
    });
    return list;
  }

  function detailCard(label, value, tone, href) {
    const toneCls = tone ? ` acom-micro--${tone}` : "";
    const body = `<label>${escapeHtml(label)}</label><b>${value}</b>`;
    if (href) {
      return `<a class="acom-micro${toneCls} acom-micro--link" href="${escapeHtml(href)}">${body}<span class="acom-micro-cta">Ver pedidos →</span></a>`;
    }
    return `<div class="acom-micro${toneCls}">${body}</div>`;
  }

  function compositionBanner(row, { withMotivo } = { withMotivo: true }) {
    const prog = progressParts(row);
    const motivo =
      withMotivo && Op.motivoCobranca ? Op.motivoCobranca(row, new Date()) : null;
    return (
      (motivo ? `<div class="acom-cobranca">${escapeHtml(motivo.phrase)}</div>` : "") +
      `<div class="acom-composition">${prog.html}</div>` +
      prazoBlocksHtml(row)
    );
  }

  function volumesHtmlMotoboy(row) {
    const mid = row.motoboy_id;
    const data = (qs("#flt-data") && qs("#flt-data").value) || todayYMD();
    return (
      `<div class="acom-detailgrid">` +
      detailCard("Pedidos atribuídos", row.pedidos ?? 0, "neutral", registrosUrl({ motoboyId: mid, data })) +
      detailCard("Em rota", row.em_rota ?? 0, "blue", registrosUrl({ status: "saiu", motoboyId: mid, data })) +
      detailCard("Entregues", row.entregues ?? 0, "green", registrosUrl({ status: "entregue", motoboyId: mid, data })) +
      detailCard(
        "Ocorrências",
        row.ausente_ou_ocorrencias ?? 0,
        "red",
        registrosUrl({ status: "ausente", motoboyId: mid, data })
      ) +
      `</div>`
    );
  }

  function contextoHtmlMotoboy(row) {
    const ult = row.ultima_entrega
      ? Op.fmtUltimaEntrega
        ? Op.fmtUltimaEntrega(row.ultima_entrega, new Date()).text
        : row.ultima_entrega
      : "Não disponível";
    return (
      `<div class="acom-minirows">` +
      `<span>${rotaChip(row)}</span>` +
      `<span>Região predominante: ${escapeHtml(labelRegiao(row.cep_predominante))}</span>` +
      `<span>Última entrega: ${escapeHtml(ult)}</span>` +
      `<span class="acom-muted">Região = 3 primeiros dígitos do CEP de destino</span>` +
      `</div>`
    );
  }

  function expandHtmlMotoboy(row) {
    return compositionBanner(row) + volumesHtmlMotoboy(row) + contextoHtmlMotoboy(row);
  }

  function drawerHtmlMotoboy(row) {
    return (
      `<div class="acom-drawer-section"><h3>Situação</h3>${compositionBanner(row)}</div>` +
      `<div class="acom-drawer-section"><h3>Volumes</h3>${volumesHtmlMotoboy(row)}</div>` +
      `<div class="acom-drawer-section"><h3>Contexto</h3>${contextoHtmlMotoboy(row)}</div>`
    );
  }

  function expandHtmlRegiao(row) {
    const resumo = Array.isArray(row.responsaveis_resumo) ? row.responsaveis_resumo : [];
    const chips =
      resumo.length > 0
        ? resumo
            .map(
              (r) =>
                `<span>${escapeHtml(r.motoboy_nome || "Motoboy")} · ${r.pedidos || 0} pacotes</span>`
            )
            .join("")
        : "<span>Nenhum motoboy identificado</span>";
    return (
      compositionBanner(row, { withMotivo: false }) +
      `<div class="acom-detailgrid">` +
      detailCard("Pacotes na região", row.pedidos ?? 0, "neutral") +
      detailCard("Em rota", row.em_rota ?? 0, "blue") +
      detailCard("Entregues", row.entregues ?? 0, "green") +
      detailCard("Ocorrências", row.ausente_ou_ocorrencias ?? 0, "red") +
      detailCard("Motoboys na região", row.responsaveis ?? 0, "neutral") +
      `</div>` +
      `<div class="acom-minirows">${chips}</div>`
    );
  }

  function drawerHtmlRegiao(row) {
    const resumo = Array.isArray(row.responsaveis_resumo) ? row.responsaveis_resumo : [];
    const chips =
      resumo.length > 0
        ? resumo
            .map(
              (r) =>
                `<span>${escapeHtml(r.motoboy_nome || "Motoboy")} · ${r.pedidos || 0} pacotes</span>`
            )
            .join("")
        : "<span>Nenhum motoboy identificado</span>";
    return (
      `<div class="acom-drawer-section"><h3>Situação</h3>${compositionBanner(row, { withMotivo: false })}</div>` +
      `<div class="acom-drawer-section"><h3>Volumes</h3>` +
      `<div class="acom-detailgrid">` +
      detailCard("Pacotes na região", row.pedidos ?? 0, "neutral") +
      detailCard("Em rota", row.em_rota ?? 0, "blue") +
      detailCard("Entregues", row.entregues ?? 0, "green") +
      detailCard("Ocorrências", row.ausente_ou_ocorrencias ?? 0, "red") +
      detailCard("Motoboys na região", row.responsaveis ?? 0, "neutral") +
      `</div></div>` +
      `<div class="acom-drawer-section"><h3>Responsáveis</h3><div class="acom-minirows">${chips}</div></div>`
    );
  }

  function renderTable(items) {
    const tbody = qs("#tbody-acompanhamento");
    if (!tbody) return;
    const now = new Date();
    const colSpan = agrupar === "regiao" ? 9 : 9;

    if (!items || items.length === 0) {
      tbody.innerHTML =
        `<tr><td colspan="${colSpan}" style="text-align:center;padding:38px;color:#8191a7">Nenhum registro para os filtros selecionados.</td></tr>`;
      return;
    }

    if (agrupar === "regiao") {
      tbody.innerHTML = items
        .map((r) => {
          const key = rowKey(r);
          const prefix = r.regiao || "SEM_CEP";
          const prog = progressParts(r);
          const expanded =
            expandedKey === key
              ? `<tr class="acom-detailrow"><td colspan="${colSpan}">${expandHtmlRegiao(r)}</td></tr>`
              : "";
          const prazoChip = prazoChipHtml(r);
          return (
            `<tr data-row-key="${escapeHtml(key)}">` +
            `<td><strong style="font-size:15px">${escapeHtml(labelRegiao(prefix))}</strong>` +
            `<div class="acom-secondary">${escapeHtml(secondaryRegiao(prefix))}</div>` +
            (prazoChip ? `<div class="acom-secondary">${prazoChip}</div>` : "") +
            `</td>` +
            `<td><strong>${r.pedidos}</strong></td>` +
            `<td>${r.entregues}</td>` +
            `<td>${r.em_rota}</td>` +
            `<td>${r.ausente_ou_ocorrencias ?? 0}</td>` +
            `<td>${r.responsaveis ?? 0}</td>` +
            `<td>${prog.html}</td>` +
            `<td>${statusBadge(r, now)}</td>` +
            `<td><button type="button" class="acom-btn-ghost acom-btn-detalhe" data-row-key="${escapeHtml(key)}">Detalhes ↗</button></td>` +
            `</tr>${expanded}`
          );
        })
        .join("");
      return;
    }

    tbody.innerHTML = items
      .map((r) => {
        const key = rowKey(r);
        const cep = r.cep_predominante || "SEM_CEP";
        const prog = progressParts(r);
        const motivo = Op.motivoCobranca ? Op.motivoCobranca(r, now) : null;
        const secondary = motivo
          ? motivo.phrase
          : `${fmtData(r.data)} · ${Op.rotaStatusLabel ? Op.rotaStatusLabel(Op.rotaStatusKey(r)) : (r.rota || "Sem rota")}`;
        const expanded =
          expandedKey === key
            ? `<tr class="acom-detailrow"><td colspan="${colSpan}">${expandHtmlMotoboy(r)}</td></tr>`
            : "";
        const prazoChip = prazoChipHtml(r);
        return (
          `<tr data-row-key="${escapeHtml(key)}">` +
          `<td><strong>${escapeHtml(r.motoboy_nome || "")}</strong>` +
          `<div class="acom-secondary">${escapeHtml(secondary)}</div>` +
          `<div class="acom-secondary">${rotaChip(r)}</div>` +
          (prazoChip ? `<div class="acom-secondary acom-secondary--prazo">${prazoChip}</div>` : "") +
          `</td>` +
          `<td><strong>${escapeHtml(labelRegiao(cep))}</strong></td>` +
          `<td>${r.pedidos}</td>` +
          `<td>${r.entregues}</td>` +
          `<td>${r.em_rota}</td>` +
          `<td>${r.ausente_ou_ocorrencias ?? 0}</td>` +
          `<td>${prog.html}</td>` +
          `<td>${statusBadge(r, now)}</td>` +
          `<td><button type="button" class="acom-btn-ghost acom-btn-detalhe" data-row-key="${escapeHtml(key)}">Detalhes ↗</button></td>` +
          `</tr>${expanded}`
        );
      })
      .join("");
  }

  function renderTableView() {
    const filtered = applyClientFilters(cachedItems);
    renderTable(filtered);
    updatePagerInfo(filtered.length, cachedItems.length);
  }

  function indexCachedItems(items) {
    cachedItemsByKey = {};
    (items || []).forEach((row) => {
      cachedItemsByKey[rowKey(row)] = row;
    });
  }

  function updatePagerInfo(filteredCount, totalCount) {
    const el = qs("#pager-info");
    if (!el) return;
    const total = totalCount != null ? totalCount : filteredCount;
    if (filteredCount === 0) {
      el.textContent =
        total > 0
          ? `0 agrupamentos exibidos (filtrado de ${total})`
          : "0 agrupamentos exibidos";
    } else if (filteredCount === total) {
      el.textContent = `${filteredCount} agrupamentos exibidos`;
    } else {
      el.textContent = `${filteredCount} agrupamentos exibidos (filtrado de ${total})`;
    }
  }

  function openDrawer(row) {
    if (!row) return;
    const isRegiao = agrupar === "regiao";
    const title = qs("#ocAcomDetailLabel");
    const sub = qs("#ocAcomDetailSub");
    const eyebrow = qs("#ocAcomDetailEyebrow");
    const body = qs("#ocAcomDetailBody");
    const now = new Date();
    const motivo = !isRegiao && Op.motivoCobranca ? Op.motivoCobranca(row, now) : null;

    if (eyebrow) eyebrow.textContent = isRegiao ? "Detalhes por região" : "Cobrança do dia";
    if (title) {
      title.textContent = isRegiao
        ? "Região " + labelRegiao(row.regiao)
        : row.motoboy_nome || "Motoboy";
    }
    if (sub) {
      sub.textContent = motivo
        ? motivo.phrase
        : isRegiao
          ? "Pacotes na faixa de CEP"
          : (Op.rotaStatusLabel ? Op.rotaStatusLabel(Op.rotaStatusKey(row)) : "Resumo operacional");
    }

    if (body) {
      body.innerHTML = isRegiao ? drawerHtmlRegiao(row) : drawerHtmlMotoboy(row);
    }

    const el = qs("#ocAcomDetail");
    if (el && window.bootstrap && bootstrap.Offcanvas) {
      detailOffcanvas = bootstrap.Offcanvas.getOrCreateInstance(el);
      detailOffcanvas.show();
    }
  }

  async function refresh() {
    const dataEl = qs("#flt-data");
    const data = (dataEl && dataEl.value) || todayYMD();
    const params = new URLSearchParams({ data, agrupar });
    // Filtro de região no servidor só na visão regional (prefixo exato / SEM_CEP)
    if (agrupar === "regiao" && regiaoFilter) {
      params.set("regiao", regiaoFilter);
    }

    const tbody = qs("#tbody-acompanhamento");
    if (tbody) {
      tbody.innerHTML =
        '<tr><td colspan="9" class="text-center text-muted py-4">Carregando...</td></tr>';
    }

    try {
      const payload = await fetchWithCreds(`${API_ACOMP}?${params}`);
      cachedItems = payload.items || [];
      cachedTotais = payload.totais || {};
      indexCachedItems(cachedItems);
      updateKPIs(cachedTotais);
      // Triagem e chips usam sempre a visão por motoboy para as contagens de frota
      if (agrupar === "motoboy") {
        updateTriagem(cachedItems);
        populateRegiaoSelect(cachedItems);
      } else {
        populateRegiaoSelect(cachedItems);
        // Mantém títulos de triagem coerentes: busca snapshot motoboy em paralelo leve
        fetchWithCreds(
          `${API_ACOMP}?${new URLSearchParams({ data, agrupar: "motoboy" })}`
        )
          .then((snap) => updateTriagem(snap.items || []))
          .catch(() => updateTriagem([]));
      }
      renderTableView();
    } catch (e) {
      cachedItems = [];
      cachedItemsByKey = {};
      cachedTotais = {};
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="9" class="text-center text-danger py-4">Erro ao carregar: ${escapeHtml(
          e.message
        )}</td></tr>`;
      }
      updateKPIs({
        entradas: 0,
        saidas: 0,
        entregues: 0,
        em_rota: 0,
        aguardando_saida: 0,
        ausente_ou_ocorrencias: 0,
      });
      updateTriagem([]);
      updatePagerInfo(0, 0);
    }
  }

  function exportCsv() {
    const rows = applyClientFilters(cachedItems);
    if (!rows.length) {
      window.alert("Nenhum registro para exportar.");
      return;
    }
    let header;
    let lines;
    if (agrupar === "regiao") {
      header = ["regiao", "pacotes", "entregues", "em_rota", "ocorrencias", "responsaveis", "sla", "pct_d0", "pct_d1"];
      lines = rows.map((r) =>
        [
          r.regiao || "SEM_CEP",
          r.pedidos,
          r.entregues,
          r.em_rota,
          r.ausente_ou_ocorrencias ?? 0,
          r.responsaveis ?? 0,
          r.sla ?? "",
          r.pct_d0 ?? "",
          r.pct_d1 ?? "",
        ].join(";")
      );
    } else {
      header = [
        "data",
        "motoboy",
        "cep_predominante",
        "pedidos",
        "entregues",
        "em_rota",
        "ocorrencias",
        "rota_status",
        "sla",
        "pct_d0",
        "pct_d1",
      ];
      lines = rows.map((r) =>
        [
          r.data || "",
          `"${String(r.motoboy_nome || "").replace(/"/g, '""')}"`,
          r.cep_predominante || "",
          r.pedidos,
          r.entregues,
          r.em_rota,
          r.ausente_ou_ocorrencias ?? 0,
          r.rota_status || r.rota || "",
          r.sla ?? "",
          r.pct_d0 ?? "",
          r.pct_d1 ?? "",
        ].join(";")
      );
    }
    const blob = new Blob([[header.join(";"), ...lines].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const data = (qs("#flt-data") && qs("#flt-data").value) || todayYMD();
    a.href = url;
    a.download = `acompanhamento_${agrupar}_${data}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function scrollToWorkspace() {
    qs(".acom-workspace")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function bindEvents() {
    qs("#btnAgruparMotoboy")?.addEventListener("click", () => {
      setAgrupar("motoboy");
      refresh();
    });
    qs("#btnAgruparRegiao")?.addEventListener("click", () => {
      setAgrupar("regiao");
      refresh();
    });

    qs("#btnAtualizar")?.addEventListener("click", () => refresh());
    qs("#btnExportarAcomp")?.addEventListener("click", () => exportCsv());
    qs("#flt-data")?.addEventListener("change", () => refresh());

    qs("#flt-busca")?.addEventListener("input", (ev) => {
      searchQuery = String(ev.target.value || "").trim();
      renderTableView();
    });
    qs("#flt-regiao")?.addEventListener("change", (ev) => {
      regiaoFilter = String(ev.target.value || "");
      if (agrupar === "regiao") refresh();
      else renderTableView();
    });
    qs("#flt-sort")?.addEventListener("change", (ev) => {
      sortMode = String(ev.target.value || "alerta");
      renderTableView();
    });
    qs("#btnFiltroLimpar")?.addEventListener("click", () => {
      const busca = qs("#flt-busca");
      const reg = qs("#flt-regiao");
      const sort = qs("#flt-sort");
      if (busca) busca.value = "";
      if (reg) reg.value = "";
      if (sort) sort.value = "alerta";
      searchQuery = "";
      regiaoFilter = "";
      sortMode = "alerta";
      clearPrazoFilter();
      setQuickFilter("todos");
      if (agrupar === "regiao") refresh();
      else renderTableView();
    });

    qs("#kpi-prazo-row")?.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-prazo-filter]");
      if (!btn) return;
      setPrazoFilter(btn.getAttribute("data-prazo-filter") || "");
    });
    qs("#btnPrazoFilterLimpar")?.addEventListener("click", () => clearPrazoFilter());

    qsa(".acom-quick-filter").forEach((btn) => {
      btn.addEventListener("click", () => {
        setQuickFilter(btn.getAttribute("data-filter") || "todos");
      });
    });

    qs("#triagem-grid")?.addEventListener("click", (ev) => {
      const btn = ev.target.closest("[data-triagem]");
      if (!btn) return;
      const kind = btn.getAttribute("data-triagem");
      if (kind === "regiao") {
        setAgrupar("regiao");
        const reg = qs("#flt-regiao");
        if (reg) reg.value = "";
        regiaoFilter = "";
        sortMode = "volume";
        const sort = qs("#flt-sort");
        if (sort) sort.value = "volume";
        setQuickFilter("todos");
        refresh().then(() => scrollToWorkspace());
        return;
      }
      setAgrupar("motoboy");
      if (kind === "sem_entrega") {
        setQuickFilter("sem_entrega");
      } else if (kind === "sem_rota") {
        setQuickFilter("sem_rota");
      } else if (kind === "com_ocorrencia") {
        setQuickFilter("com_ocorrencia");
      } else if (kind === "carga") {
        setQuickFilter("carga_alta");
      } else {
        sortMode = "volume";
        const sort = qs("#flt-sort");
        if (sort) sort.value = "volume";
        setQuickFilter("todos");
      }
      refresh().then(() => scrollToWorkspace());
    });

    qs("#tbody-acompanhamento")?.addEventListener("click", (ev) => {
      const det = ev.target.closest(".acom-btn-detalhe");
      if (det) {
        ev.stopPropagation();
        const key = det.getAttribute("data-row-key");
        const row = cachedItemsByKey[key];
        if (row) openDrawer(row);
        return;
      }
      const tr = ev.target.closest("tr[data-row-key]");
      if (!tr || tr.classList.contains("acom-detailrow")) return;
      const key = tr.getAttribute("data-row-key");
      expandedKey = expandedKey === key ? null : key;
      renderTableView();
    });
  }

  function init() {
    const fltData = qs("#flt-data");
    if (fltData && !fltData.value) fltData.value = todayYMD();
    setAgrupar(getAgruparStored(), { persist: false, renderOnly: true });
    setQuickFilter("todos");
    syncPrazoFilterUi();
    bindEvents();
    refresh();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

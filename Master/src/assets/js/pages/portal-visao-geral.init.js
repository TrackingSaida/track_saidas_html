(function () {
  "use strict";

  var PS = window.PortalSeller;
  if (!PS) return;

  var estado = { periodo: "hoje", de: "", ate: "" };
  var esc = PS.escapeHtml;
  var fmt = PS.formatDateTime;

  var loading = document.getElementById("dashLoading");
  var erro = document.getElementById("dashErro");
  var content = document.getElementById("dashContent");
  var kpiGrid = document.getElementById("kpiGrid");
  var tbody = document.getElementById("tbodyRecentes");
  var recentesVazio = document.getElementById("recentesVazio");
  var listaCanais = document.getElementById("listaCanais");
  var canalVazio = document.getElementById("canalVazio");
  var banner = document.getElementById("bannerAtencao");
  var atencaoMsg = document.getElementById("atencaoMsg");
  var atencaoLink = document.getElementById("atencaoLink");
  var boxCustom = document.getElementById("boxCustomPeriodo");
  var emptyPeriodo = document.getElementById("emptyPeriodo");

  function syncPeriodButtons() {
    document.querySelectorAll(".periodo-btn").forEach(function (btn) {
      var active = btn.getAttribute("data-periodo") === estado.periodo;
      btn.classList.toggle("btn-primary", active);
      btn.classList.toggle("btn-soft-secondary", !active);
    });
    if (boxCustom) boxCustom.classList.toggle("d-none", estado.periodo !== "custom");
  }

  function pedidosUrl(extra) {
    var period = PS.resolvePeriod(estado.periodo, estado.de, estado.ate);
    var params = Object.assign(
      {
        periodo: period.periodo,
        de: period.de,
        ate: period.ate,
      },
      extra || {}
    );
    var qs = PS.buildQuery(params);
    return "portal-pedidos.html" + (qs ? "?" + qs : "");
  }

  function renderKpis(kpis) {
    kpis = kpis || {};
    var taxa =
      kpis.taxa_sucesso == null || kpis.taxa_sucesso === ""
        ? "—"
        : String(kpis.taxa_sucesso).replace(".", ",") + "%";
    var cards = [
      { label: "Recebidos", value: kpis.recebidos || 0, filter: "" },
      {
        label: "Aguardando coleta",
        value: kpis.aguardando_coleta || 0,
        filter: "aguardando_coleta",
        acao: true,
      },
      { label: "Saiu para entrega", value: kpis.em_rota || 0, filter: "em_entrega" },
      { label: "Ocorrência", value: kpis.ausentes || 0, filter: "ausente", acao: true },
      { label: "Entregues", value: kpis.entregues || 0, filter: "entregue" },
      { label: "Cancelados", value: kpis.cancelados || 0, filter: "cancelado" },
      { label: "Taxa de sucesso", value: taxa, filter: "entregue", hint: "sobre finalizados" },
    ];
    kpiGrid.innerHTML = cards
      .map(function (c) {
        var href = pedidosUrl(c.filter ? { status: c.filter } : {});
        var destaque = c.acao && Number(c.value) > 0;
        return (
          '<a class="portal-kpi' +
          (destaque ? " portal-kpi--acao" : "") +
          '" href="' +
          href +
          '">' +
          '<p class="kpi-label">' +
          esc(c.label) +
          "</p>" +
          '<p class="kpi-value">' +
          esc(c.value) +
          "</p>" +
          (c.hint ? '<p class="kpi-hint">' + esc(c.hint) + "</p>" : "") +
          "</a>"
        );
      })
      .join("");
  }

  function renderEmptyPeriodo(kpis) {
    if (!emptyPeriodo) return;
    var recebidos = Number((kpis || {}).recebidos || 0);
    emptyPeriodo.classList.toggle("d-none", recebidos !== 0);
  }

  function renderAtencao(atencao) {
    atencao = atencao || {};
    var total = Number(atencao.total || 0);
    if (!total) {
      banner.classList.add("d-none");
      return;
    }
    atencaoMsg.textContent = atencao.mensagem || total + " pedido(s) precisam da sua atenção";
    atencaoLink.href = pedidosUrl({ status: atencao.filtro_status || "ausente" });
    banner.classList.remove("d-none");
  }

  function renderRecentes(items) {
    tbody.innerHTML = "";
    items = items || [];
    if (!items.length) {
      recentesVazio.classList.remove("d-none");
      return;
    }
    recentesVazio.classList.add("d-none");
    items.forEach(function (it) {
      var tr = document.createElement("tr");
      tr.className = "portal-pedido-row";
      tr.tabIndex = 0;
      tr.setAttribute("data-href", "portal-pedido.html?id=" + encodeURIComponent(it.id_saida));
      tr.setAttribute("aria-label", "Abrir pedido " + (it.codigo || ""));
      var quando = it.atualizado_em || it.updated_at || it.created_at;
      tr.innerHTML =
        '<td class="c-codigo"><strong>' +
        esc(it.codigo || "—") +
        "</strong></td>" +
        '<td class="c-dest">' +
        esc(it.dest_nome || "—") +
        (it.dest_cidade
          ? '<div class="small text-muted">' +
            esc(it.dest_cidade) +
            (it.dest_uf ? " / " + esc(it.dest_uf) : "") +
            "</div>"
          : "") +
        "</td>" +
        '<td class="c-status">' +
        PS.statusBadgeHtml(it.status, it.status_label) +
        "</td>" +
        '<td class="c-data"><span class="d-none d-md-inline">' +
        esc(fmt(quando)) +
        '</span><span class="d-md-none small text-muted">' +
        esc(PS.formatRelative(quando)) +
        "</span></td>";
      tbody.appendChild(tr);
    });
  }

  function abrirRecente(ev) {
    var row = ev.target.closest("tr.portal-pedido-row");
    if (row) location.href = row.getAttribute("data-href");
  }

  tbody.addEventListener("click", abrirRecente);
  tbody.addEventListener("keydown", function (ev) {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    ev.preventDefault();
    abrirRecente(ev);
  });

  function renderCanais(canais) {
    listaCanais.innerHTML = "";
    canais = canais || [];
    var comTotal = canais.filter(function (c) {
      return Number(c.total || 0) > 0;
    });
    if (!comTotal.length) {
      canalVazio.classList.remove("d-none");
      return;
    }
    canalVazio.classList.add("d-none");
    var soma = comTotal.reduce(function (acc, c) {
      return acc + Number(c.total || 0);
    }, 0);
    comTotal
      .slice()
      .sort(function (a, b) {
        return Number(b.total || 0) - Number(a.total || 0);
      })
      .forEach(function (c) {
        var total = Number(c.total || 0);
        var pct = soma ? Math.round((total / soma) * 100) : 0;
        var li = document.createElement("li");
        li.className = "ps-canal-item";
        li.innerHTML =
          '<div class="ps-canal-linha"><span>' +
          esc(c.canal_label || c.canal || "—") +
          '</span><span class="ps-canal-num">' +
          esc(total) +
          ' <span class="text-muted">· ' +
          pct +
          "%</span></span></div>" +
          '<div class="ps-canal-barra" aria-hidden="true"><span style="width:' +
          pct +
          '%"></span></div>';
        listaCanais.appendChild(li);
      });
  }

  async function load() {
    loading.classList.remove("d-none");
    content.classList.add("d-none");
    erro.classList.add("d-none");
    var period = PS.resolvePeriod(estado.periodo, estado.de, estado.ate);
    var qs = PS.buildQuery({
      periodo: period.periodo,
      de: period.de,
      ate: period.ate,
    });
    try {
      var res = await PS.req("/dashboard?" + qs);
      var data = await res.json().catch(function () {
        return {};
      });
      loading.classList.add("d-none");
      if (!res.ok) {
        PS.showError(erro, PS.parseDetail(data), load);
        return;
      }
      content.classList.remove("d-none");
      renderKpis(data.kpis);
      renderEmptyPeriodo(data.kpis);
      renderAtencao(data.atencao);
      renderRecentes(data.recentes);
      renderCanais(data.por_canal);
    } catch (ex) {
      loading.classList.add("d-none");
      if (ex && ex.status === 401) return;
      PS.showError(erro, PS.friendlyError(ex, "Não foi possível carregar a visão geral."), load);
    }
  }

  function applyFromUrl() {
    var q = PS.readQuery();
    estado.periodo = q.get("periodo") || "hoje";
    estado.de = q.get("de") || PS.todayISO();
    estado.ate = q.get("ate") || PS.todayISO();
    var deEl = document.getElementById("filtroDe");
    var ateEl = document.getElementById("filtroAte");
    if (deEl) deEl.value = estado.de;
    if (ateEl) ateEl.value = estado.ate;
    syncPeriodButtons();
  }

  document.querySelectorAll(".periodo-btn").forEach(function (btn) {
    btn.addEventListener("click", function () {
      estado.periodo = btn.getAttribute("data-periodo") || "hoje";
      syncPeriodButtons();
      if (estado.periodo !== "custom") load();
    });
  });

  document.getElementById("btnAplicarPeriodo")?.addEventListener("click", function () {
    estado.de = document.getElementById("filtroDe").value || PS.todayISO();
    estado.ate = document.getElementById("filtroAte").value || PS.todayISO();
    estado.periodo = "custom";
    syncPeriodButtons();
    load();
  });

  document.getElementById("btnVer7d")?.addEventListener("click", function () {
    estado.periodo = "7d";
    syncPeriodButtons();
    load();
  });

  PS.bootShell().then(function (ok) {
    if (!ok) return;
    applyFromUrl();
    PS.initDatePicker(document.getElementById("filtroDe"), null, { maxDate: "today" });
    PS.initDatePicker(document.getElementById("filtroAte"), null, { maxDate: "today" });
    load();
  });
})();

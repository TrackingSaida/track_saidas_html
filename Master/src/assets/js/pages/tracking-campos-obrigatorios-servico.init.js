(function () {
  "use strict";

  const API_URL = window.getTrackApiUrl();
  const API_RULES = `${API_URL.replace(/\/+$/, "")}/configuracoes/campos-obrigatorios-pedido`;
  const API_META = `${API_RULES}/meta`;
  const qs = (s) => document.querySelector(s);

  const modalRule = new bootstrap.Modal("#oc-rule");
  const modalDeleteRule = new bootstrap.Modal("#modalDeleteRule");
  let CACHE_RULES = [];
  let CACHE_META = {
    servicos: [],
    contextos: [],
    campos: [],
    contexto_labels: {},
    campos_so_entregue: ["recebedor", "tipo_recebedor", "documento"],
    campos_validos_ausente_ambos: ["foto", "observacao"],
  };
  let SELECTED_ID = null;

  function labelContexto(ctx) {
    const c = String(ctx || "").toUpperCase();
    const fromMeta = CACHE_META.contexto_labels && CACHE_META.contexto_labels[c];
    if (fromMeta) return fromMeta;
    if (c === "ENTREGUE") return "Entregue";
    if (c === "AUSENTE") return "Ocorrência";
    if (c === "AMBOS") return "Ambos";
    return c || "—";
  }

  function camposPermitidosParaContexto(contexto) {
    const c = String(contexto || "").toUpperCase();
    const todos = Array.isArray(CACHE_META.campos) ? CACHE_META.campos : [];
    if (c === "ENTREGUE") return todos.slice();
    const allow = new Set(
      Array.isArray(CACHE_META.campos_validos_ausente_ambos)
        ? CACHE_META.campos_validos_ausente_ambos
        : ["foto", "observacao"]
    );
    return todos.filter((campo) => allow.has(campo));
  }

  function toast(msg, ok = true) {
    const el = document.createElement("div");
    el.className = `toast align-items-center text-bg-${ok ? "primary" : "danger"} border-0 position-fixed bottom-0 end-0 m-3`;
    el.innerHTML = `<div class="d-flex"><div class="toast-body">${msg}</div><button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button></div>`;
    el.style.zIndex = 1080;
    document.body.appendChild(el);
    const t = new bootstrap.Toast(el, { delay: 2500 });
    t.show();
    setTimeout(() => el.remove(), 3000);
  }

  async function http(url, options = {}) {
    const opts = { credentials: "include", headers: { "Content-Type": "application/json" }, ...options };
    const r = await fetch(url, opts);
    if (!r.ok) {
      const text = await r.text().catch(() => "");
      throw new Error(text || r.statusText);
    }
    return r.json().catch(() => null);
  }

  function updateActionButtons() {
    const enabled = !!SELECTED_ID;
    qs("#btnEditRule").disabled = !enabled;
    qs("#btnDeleteRule").disabled = !enabled;
  }

  function renderRows(data) {
    const tbody = qs("#tbody-rules");
    const empty = qs("#emptyRules");
    const term = (qs("#searchRule")?.value || "").trim().toLowerCase();
    const filtered = !term ? data : data.filter((r) =>
      `${r.servico} ${r.contexto} ${(r.campos_obrigatorios || []).join(" ")}`.toLowerCase().includes(term)
    );
    tbody.innerHTML = "";
    if (!filtered.length) {
      empty.classList.remove("d-none");
      return;
    }
    empty.classList.add("d-none");
    const badgeServico = (servico) => {
      const s = String(servico || "").toLowerCase();
      if (s.includes("shopee")) return '<span class="badge bg-warning-subtle text-warning">Shopee</span>';
      if (s.includes("mercado") || s.includes("livre") || s.includes("ml") || s.includes("flex")) {
        return '<span class="badge bg-info-subtle text-info">Mercado Livre</span>';
      }
      return '<span class="badge bg-secondary-subtle text-secondary">Avulso</span>';
    };
    const badgeContexto = (ctx) => {
      const c = String(ctx || "").toUpperCase();
      const label = labelContexto(c);
      if (c === "ENTREGUE") return `<span class="badge bg-success-subtle text-success">${label}</span>`;
      if (c === "AUSENTE") return `<span class="badge bg-danger-subtle text-danger">${label}</span>`;
      return `<span class="badge bg-primary-subtle text-primary">${label}</span>`;
    };
    const badgeCampos = (campos) => {
      const arr = Array.isArray(campos) ? campos : [];
      if (!arr.length) return "—";
      return arr.map((c) => `<span class="badge bg-light text-body me-1 mb-1">${c}</span>`).join("");
    };
    tbody.innerHTML = filtered.map((r) => `
      <tr data-id="${r.id}" class="row-selectable">
        <td class="text-center"><input class="form-check-input sel-row" type="radio" name="sel-rule" value="${r.id}"></td>
        <td>${badgeServico(r.servico)}</td>
        <td>${badgeContexto(r.contexto)}</td>
        <td>${badgeCampos(r.campos_obrigatorios)}</td>
        <td>${r.ativo ? '<span class="badge bg-success-subtle text-success">Ativo</span>' : '<span class="badge bg-secondary-subtle text-secondary">Inativo</span>'}</td>
      </tr>
    `).join("");
  }

  function fillFormOptions() {
    qs("#ruleServico").innerHTML = (CACHE_META.servicos || []).map((s) => `<option value="${s}">${s}</option>`).join("");
    qs("#ruleContexto").innerHTML = (CACHE_META.contextos || [])
      .map((c) => `<option value="${c}">${labelContexto(c)}</option>`)
      .join("");
    renderCamposChecklist(qs("#ruleContexto")?.value || CACHE_META.contextos[0] || "ENTREGUE");
  }

  function renderCamposChecklist(contexto, selectedSet = null) {
    const checklist = qs("#ruleCamposChecklist");
    if (!checklist) return;
    const selected = selectedSet || new Set(
      Array.from(document.querySelectorAll(".rule-campo-check"))
        .filter((el) => el instanceof HTMLInputElement && el.checked)
        .map((el) => el.value)
    );
    const permitidos = camposPermitidosParaContexto(contexto);
    checklist.innerHTML = permitidos.map((c) => `
      <div class="form-check mb-1">
        <input class="form-check-input rule-campo-check" type="checkbox" value="${c}" id="campo_${c}" ${selected.has(c) ? "checked" : ""}>
        <label class="form-check-label" for="campo_${c}">${c}</label>
      </div>
    `).join("") || '<p class="text-muted small mb-0">Nenhum campo disponível para este contexto.</p>';
  }

  function getSelectedRule() {
    return CACHE_RULES.find((r) => String(r.id) === String(SELECTED_ID)) || null;
  }

  function openRuleForm(mode, rule = null) {
    const isEdit = mode === "edit" && rule;
    qs("#ocRuleLabel").textContent = isEdit ? "Editar regra" : "Nova regra";
    qs("#ruleId").value = isEdit ? String(rule.id) : "";
    qs("#ruleServico").value = isEdit ? (rule.servico || "") : (CACHE_META.servicos[0] || "");
    const contexto = isEdit ? (rule.contexto || "") : (CACHE_META.contextos[0] || "");
    qs("#ruleContexto").value = contexto;
    const selected = new Set((isEdit ? (rule.campos_obrigatorios || []) : []).filter((c) =>
      camposPermitidosParaContexto(contexto).includes(c)
    ));
    renderCamposChecklist(contexto, selected);
    qs("#ruleAtivo").checked = isEdit ? !!rule.ativo : true;
    modalRule.show();
  }

  async function loadAll() {
    const [meta, rules] = await Promise.all([http(API_META), http(API_RULES)]);
    CACHE_META = {
      servicos: [],
      contextos: [],
      campos: [],
      contexto_labels: {},
      campos_so_entregue: ["recebedor", "tipo_recebedor", "documento"],
      campos_validos_ausente_ambos: ["foto", "observacao"],
      ...(meta || {}),
    };
    CACHE_RULES = Array.isArray(rules) ? rules : [];
    fillFormOptions();
    renderRows(CACHE_RULES);
  }

  async function saveRule(ev) {
    ev.preventDefault();
    const id = qs("#ruleId").value.trim();
    const payload = {
      servico: qs("#ruleServico").value,
      contexto: qs("#ruleContexto").value,
      campos_obrigatorios: Array.from(document.querySelectorAll(".rule-campo-check"))
        .filter((el) => el instanceof HTMLInputElement && el.checked)
        .map((el) => el.value),
      ativo: !!qs("#ruleAtivo").checked,
    };
    if (!payload.servico || !payload.contexto) {
      toast("Preencha serviço e contexto.", false);
      return;
    }
    const url = id ? `${API_RULES}/${id}` : API_RULES;
    const method = id ? "PUT" : "POST";
    await http(url, { method, body: JSON.stringify(payload) });
    toast(id ? "Regra atualizada." : "Regra criada.");
    modalRule.hide();
    await loadAll();
  }

  function openDeleteRuleModal() {
    const rule = getSelectedRule();
    if (!rule) return;
    modalDeleteRule.show();
  }

  async function confirmDeleteRule() {
    const rule = getSelectedRule();
    if (!rule) return;
    await http(`${API_RULES}/${rule.id}`, { method: "DELETE" });
    SELECTED_ID = null;
    updateActionButtons();
    modalDeleteRule.hide();
    toast("Regra excluída.");
    await loadAll();
  }

  function bindEvents() {
    qs("#btnAddRule")?.addEventListener("click", () => openRuleForm("create"));
    qs("#btnEditRule")?.addEventListener("click", () => {
      const rule = getSelectedRule();
      if (rule) openRuleForm("edit", rule);
    });
    qs("#btnDeleteRule")?.addEventListener("click", () => openDeleteRuleModal());
    qs("#btnConfirmDeleteRule")?.addEventListener("click", () => confirmDeleteRule().catch((e) => toast(e.message || "Erro ao excluir.", false)));
    qs("#formRule")?.addEventListener("submit", (ev) => saveRule(ev).catch((e) => toast(e.message || "Erro ao salvar.", false)));
    qs("#searchRule")?.addEventListener("input", () => renderRows(CACHE_RULES));
    qs("#ruleContexto")?.addEventListener("change", (ev) => {
      const t = ev.target;
      if (!(t instanceof HTMLSelectElement)) return;
      renderCamposChecklist(t.value);
    });

    document.addEventListener("change", (ev) => {
      const t = ev.target;
      if (!(t instanceof HTMLInputElement)) return;
      if (t.classList.contains("sel-row")) {
        SELECTED_ID = t.value || null;
        updateActionButtons();
      }
    });
  }

  async function init() {
    try {
      bindEvents();
      updateActionButtons();
      await loadAll();
    } catch (e) {
      console.error(e);
      toast("Falha ao carregar tela de configuração.", false);
    }
  }

  init();
})();

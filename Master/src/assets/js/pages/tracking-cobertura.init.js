(function () {
  "use strict";

  const API_URL = window.getTrackApiUrl().replace(/\/+$/, "");
  const qs = (s) => document.querySelector(s);
  const MSG_FALHA = "Não foi possível concluir a operação. Tente novamente.";

  let mapaRegioes = [];
  let selecao = {};
  let prefixosManuais = [];
  let expiracaoDias = 30;
  let baseline = "";
  let hydrating = false;
  let cargaOk = false;

  function digitsOnly(v) {
    return String(v || "").replace(/\D/g, "");
  }

  function mensagemUsuario(raw, fallback) {
    const text = String(raw || "").trim();
    if (!text) return fallback || MSG_FALHA;
    const tecnico =
      /psycopg|sqlalchemy|undefinedcolumn|programmingerror|operationalerror|traceback|sqlstate|does not exist|sqlalche\.me|left outer join|\[sql:|select\s+.+\s+from\s+/i.test(
        text
      ) ||
      text.length > 800 ||
      (text.includes("\n") && text.length > 400);
    if (tecnico) return fallback || MSG_FALHA;
    return text;
  }

  function toast(msg, ok = true) {
    const text = ok ? msg : mensagemUsuario(msg, MSG_FALHA);
    if (window.Swal) {
      Swal.fire({
        icon: ok ? "success" : "error",
        title: ok ? "Salvo" : "Erro",
        text,
        timer: ok ? 1600 : undefined,
        showConfirmButton: !ok,
      });
      return;
    }
    alert(text);
  }

  async function parseErrorDetail(r) {
    let detail = r.statusText || "";
    try {
      const j = await r.json();
      detail = j.detail || j.message || detail;
      if (Array.isArray(detail)) detail = detail.map((e) => e.msg || e).join("; ");
    } catch (_) {}
    if (typeof detail !== "string") detail = "";
    if (!detail) {
      if (r.status === 403) detail = "Acesso negado para esta operação.";
      else if (r.status >= 500) detail = "Erro interno. Tente novamente.";
    }
    return mensagemUsuario(detail, MSG_FALHA);
  }

  async function http(url, options = {}) {
    const opts = {
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      ...options,
    };
    let r;
    try {
      r = await fetch(url, opts);
    } catch (_) {
      throw new Error("Falha de rede ao comunicar com o servidor.");
    }
    if (r.status === 401) {
      location.href = "login.html";
      throw new Error("Sessão expirada");
    }
    if (!r.ok) throw new Error(await parseErrorDetail(r));
    return r.json().catch(() => null);
  }

  function prefixosAtuais(cobertura) {
    const out = [];
    const cob = cobertura || {};
    (cob.regioes || []).forEach((reg) => {
      (reg.prefixos || []).forEach((p) => {
        const n = digitsOnly(p);
        if (n.length >= 2 && !out.includes(n)) out.push(n);
      });
    });
    (cob.prefixos_sem_regiao || []).forEach((p) => {
      const n = digitsOnly(p);
      if (n.length >= 2 && !out.includes(n)) out.push(n);
    });
    (cob.prefixos || []).forEach((p) => {
      const n = digitsOnly(p);
      if (n.length >= 2 && !out.includes(n)) out.push(n);
    });
    return out;
  }

  function prefixosDasZonasMarcadas() {
    const out = [];
    mapaRegioes.forEach((reg) => {
      if (!selecao[reg.codigo] || reg.salvavel === false) return;
      (reg.prefixos || []).forEach((p) => {
        const n = digitsOnly(p);
        if (n && !out.includes(n)) out.push(n);
      });
    });
    return out;
  }

  function faixaCobertaPorPrefixos(prefixo, prefixos) {
    const alvo = digitsOnly(prefixo);
    const atuais = (prefixos || []).map(digitsOnly).filter(Boolean);
    if (!alvo || !atuais.length) return false;
    if (atuais.some((p) => alvo.startsWith(p))) return true;
    if (alvo.length >= 8) return false;
    for (let d = 0; d <= 9; d++) {
      if (!faixaCobertaPorPrefixos(alvo + String(d), atuais)) return false;
    }
    return true;
  }

  function manuaisIniciais(cobertura) {
    const zonas = prefixosDasZonasMarcadas();
    return prefixosAtuais(cobertura).filter((p) => !faixaCobertaPorPrefixos(p, zonas));
  }

  function snapshot() {
    return JSON.stringify({
      zonas: mapaRegioes.filter((r) => selecao[r.codigo]).map((r) => r.codigo),
      manuais: prefixosManuais.slice().sort(),
    });
  }

  function isDirty() {
    if (!cargaOk) return false;
    return snapshot() !== baseline;
  }

  function renderDirty() {
    const dirty = isDirty();
    const dock = qs("#coberturaSaveDock");
    const msg = qs("#coberturaDirtyMsg");
    const btn = qs("#btnSalvarCobertura");
    if (dock) dock.classList.toggle("is-dirty", dirty);
    if (msg) {
      msg.textContent = dirty
        ? "Você alterou a cobertura. Salve para aplicar. Se sair sem salvar, as mudanças serão perdidas."
        : "Nenhuma alteração para salvar.";
      msg.classList.toggle("fw-semibold", dirty);
      msg.classList.toggle("text-muted", !dirty);
    }
    if (btn) btn.disabled = !cargaOk || !dirty;
  }

  function marcarBaseline() {
    baseline = snapshot();
    renderDirty();
  }

  function grupoTitulo(grupo) {
    return grupo === "grande_sp" ? "Grande São Paulo" : "Cidade de São Paulo";
  }

  function renderMapa() {
    const lista = qs("#mapaCoberturaLista");
    if (!lista) return;
    lista.innerHTML = "";
    let grupoAtual = "";
    mapaRegioes.forEach((reg) => {
      const codigo = String(reg.codigo || "");
      if (!codigo) return;
      const grupo = String(reg.grupo || "capital");
      if (grupo !== grupoAtual) {
        grupoAtual = grupo;
        const titulo = document.createElement("p");
        titulo.className = "mapa-grupo-titulo";
        titulo.textContent = grupoTitulo(grupo);
        lista.appendChild(titulo);
      }
      const salvavel = reg.salvavel !== false;
      const wrap = document.createElement("div");
      wrap.className = "mapa-zona";
      const check = document.createElement("div");
      check.className = "form-check";
      const input = document.createElement("input");
      input.className = "form-check-input";
      input.type = "checkbox";
      input.id = "mapaRegiao-" + codigo;
      input.checked = !!selecao[codigo] && salvavel;
      input.disabled = !salvavel || !cargaOk;
      input.setAttribute("data-codigo", codigo);
      const lab = document.createElement("label");
      lab.className = "form-check-label";
      lab.htmlFor = input.id;
      lab.textContent = salvavel ? String(reg.nome || codigo) : String(reg.nome || codigo) + " — use as zonas específicas";
      check.appendChild(input);
      check.appendChild(lab);
      wrap.appendChild(check);
      const bairros = (reg.bairros || []).map((b) => String(b || "").trim()).filter(Boolean);
      if (bairros.length) {
        const det = document.createElement("details");
        const sum = document.createElement("summary");
        sum.textContent = "Ver bairros";
        const ul = document.createElement("ul");
        bairros.forEach((nome) => {
          const li = document.createElement("li");
          li.textContent = nome;
          ul.appendChild(li);
        });
        det.appendChild(sum);
        det.appendChild(ul);
        wrap.appendChild(det);
      }
      lista.appendChild(wrap);
    });
  }

  function renderManuais() {
    const lista = qs("#prefixosManuaisLista");
    const empty = qs("#prefixosManuaisEmpty");
    if (!lista) return;
    lista.innerHTML = "";
    if (empty) empty.classList.toggle("d-none", prefixosManuais.length > 0);
    prefixosManuais.forEach((p) => {
      const chip = document.createElement("span");
      chip.className = "ps-prefix-chip";
      chip.textContent = p;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-rm-prefix";
      btn.setAttribute("data-prefix", p);
      btn.setAttribute("aria-label", "Remover prefixo");
      btn.textContent = "×";
      chip.appendChild(btn);
      lista.appendChild(chip);
    });
  }

  function prefixosSobrepostos() {
    const zonas = prefixosDasZonasMarcadas();
    return prefixosManuais.filter((manual) => zonas.some((zona) => manual.startsWith(zona)));
  }

  function montarRegioes() {
    const regioes = [];
    mapaRegioes.forEach((reg) => {
      if (!selecao[reg.codigo] || reg.salvavel === false) return;
      const prefixos = (reg.prefixos || []).map(digitsOnly).filter((p) => p.length >= 2);
      if (!prefixos.length) return;
      regioes.push({ nome: String(reg.nome || reg.codigo), prefixos });
    });
    if (prefixosManuais.length) {
      regioes.push({ nome: "Sem região", prefixos: prefixosManuais.slice() });
    }
    return regioes;
  }

  function matchCepLocal(cep) {
    const digits = digitsOnly(cep);
    if (!digits) return { ok: false, reason: "empty" };
    const regioes = montarRegioes();
    const all = [];
    regioes.forEach((r) => (r.prefixos || []).forEach((p) => all.push({ p, nome: r.nome })));
    if (!all.length) return { ok: true, ilimitado: true };
    for (let i = 0; i < all.length; i++) {
      if (digits.startsWith(all[i].p)) return { ok: true, regiao: all[i].nome, prefixo: all[i].p };
    }
    return { ok: false };
  }

  function travarEdicao(mensagem) {
    cargaOk = false;
    mapaRegioes = [];
    selecao = {};
    prefixosManuais = [];
    renderMapa();
    renderManuais();
    const msg = qs("#mapaCoberturaMsg");
    if (msg) msg.textContent = mensagem || "Não foi possível carregar a cobertura.";
    const dirty = qs("#coberturaDirtyMsg");
    if (dirty) dirty.textContent = "Não foi possível carregar a cobertura. Recarregue a página para tentar de novo.";
    const btn = qs("#btnSalvarCobertura");
    if (btn) btn.disabled = true;
    const input = qs("#prefixoManualInput");
    const add = qs("#btnAddPrefixoManual");
    if (input) input.disabled = true;
    if (add) add.disabled = true;
  }

  function liberarEdicao() {
    cargaOk = true;
    const input = qs("#prefixoManualInput");
    const add = qs("#btnAddPrefixoManual");
    if (input) input.disabled = false;
    if (add) add.disabled = false;
  }

  async function load() {
    hydrating = true;
    cargaOk = false;
    try {
      const me = await http(`${API_URL}/auth/me`);
      if (!me || ![0, 1].includes(Number(me.role))) {
        toast("Acesso restrito a administradores.", false);
        location.href = "index.html";
        return;
      }
      const isOwnerBase = String(me.tipo_owner || "").toLowerCase() === "base";
      const modoClientes = String(me.clientes_modo || (isOwnerBase ? "sellers" : "bases")).toLowerCase();
      const trabalhaSellers = isOwnerBase || modoClientes === "sellers" || modoClientes === "ambos";
      if (!trabalhaSellers) {
        toast("A cobertura só pode ser alterada quando a operação trabalha com sellers.", false);
        location.href = "tracking-politicas-gerais.html";
        return;
      }
      const politicas = await http(`${API_URL}/politicas`);
      expiracaoDias = Number(politicas?.cobertura?.expiracao_dias || 30);
      const data = await http(`${API_URL}/cobertura-mapa`);
      mapaRegioes = Array.isArray(data?.regioes) ? data.regioes : [];
      selecao = {};
      mapaRegioes.forEach((reg) => {
        selecao[reg.codigo] = !!reg.marcado && reg.salvavel !== false;
      });
      prefixosManuais = manuaisIniciais(data?.cobertura || politicas?.cobertura || {});
      liberarEdicao();
      renderMapa();
      renderManuais();
      const msg = qs("#mapaCoberturaMsg");
      if (msg) msg.textContent = "";
    } catch (err) {
      travarEdicao(err.message || "Não foi possível carregar a cobertura.");
      throw err;
    } finally {
      hydrating = false;
      if (cargaOk) marcarBaseline();
    }
  }

  async function salvar() {
    if (!cargaOk) {
      toast("Não foi possível carregar a cobertura. Recarregue a página para tentar de novo.", false);
      return false;
    }
    const sobrepostos = prefixosSobrepostos();
    if (sobrepostos.length) {
      toast(
        "Remova os prefixos manuais que já entram numa zona marcada: " + sobrepostos.join(", ") + ".",
        false
      );
      return false;
    }
    const btn = qs("#btnSalvarCobertura");
    if (btn) btn.disabled = true;
    try {
      await http(`${API_URL}/politicas`, {
        method: "PATCH",
        body: JSON.stringify({
          cobertura: {
            regioes: montarRegioes(),
            expiracao_dias: expiracaoDias,
          },
        }),
      });
      await load();
      toast("Cobertura salva.");
      return true;
    } catch (err) {
      toast(err.message || MSG_FALHA, false);
      renderDirty();
      return false;
    }
  }

  async function confirmLeave() {
    if (!isDirty()) return true;
    if (!window.Swal) return window.confirm("Há alterações não salvas. Sair mesmo assim?");
    const r = await Swal.fire({
      icon: "warning",
      title: "Alterações não salvas",
      text: "Se sair agora, as mudanças desta tela serão perdidas.",
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: "Salvar e sair",
      denyButtonText: "Sair sem salvar",
      cancelButtonText: "Continuar nesta tela",
    });
    if (r.isConfirmed) return salvar();
    if (r.isDenied) return true;
    return false;
  }

  document.addEventListener("DOMContentLoaded", () => {
    qs("#mapaCoberturaLista")?.addEventListener("change", (ev) => {
      const alvo = ev.target;
      if (!cargaOk || !alvo || alvo.getAttribute("data-codigo") == null || alvo.disabled) return;
      selecao[alvo.getAttribute("data-codigo")] = !!alvo.checked;
      if (!hydrating) renderDirty();
    });
    qs("#btnAddPrefixoManual")?.addEventListener("click", () => {
      if (!cargaOk) return;
      const input = qs("#prefixoManualInput");
      const raw = digitsOnly(input?.value);
      if (raw.length < 2) {
        toast("Prefixo deve ter ao menos 2 dígitos.", false);
        return;
      }
      if (!prefixosManuais.includes(raw)) prefixosManuais.push(raw);
      if (input) input.value = "";
      renderManuais();
      renderDirty();
    });
    qs("#prefixoManualInput")?.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      qs("#btnAddPrefixoManual")?.click();
    });
    qs("#prefixosManuaisLista")?.addEventListener("click", (ev) => {
      if (!cargaOk) return;
      const btn = ev.target.closest(".btn-rm-prefix");
      if (!btn) return;
      const pref = btn.getAttribute("data-prefix") || "";
      prefixosManuais = prefixosManuais.filter((p) => p !== pref);
      renderManuais();
      renderDirty();
    });
    qs("#cepTesteCobertura")?.addEventListener("input", (ev) => {
      const d = digitsOnly(ev.target.value).slice(0, 8);
      ev.target.value = d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d;
    });
    qs("#btnTestarCep")?.addEventListener("click", () => {
      const el = qs("#cepTesteResultado");
      const r = matchCepLocal(qs("#cepTesteCobertura")?.value || "");
      if (!el) return;
      if (r.reason === "empty") {
        el.textContent = "Informe um CEP para ver se está coberto.";
        el.className = "small mb-0 mt-2 text-muted";
        return;
      }
      if (r.ilimitado) {
        el.textContent = "Coberto — sem regiões definidas (atende qualquer CEP).";
        el.className = "small mb-0 mt-2 text-success";
        return;
      }
      if (r.ok) {
        el.textContent =
          "Coberto" +
          (r.regiao ? ` na região “${r.regiao}”` : "") +
          (r.prefixo ? ` (prefixo ${r.prefixo})` : "") +
          ".";
        el.className = "small mb-0 mt-2 text-success";
      } else {
        el.textContent = "Fora da área de atendimento com as regiões atuais.";
        el.className = "small mb-0 mt-2 text-danger";
      }
    });
    qs("#btnSalvarCobertura")?.addEventListener("click", () => salvar());
    ["#btnVoltarPoliticas", "#btnVoltarDock"].forEach((sel) => {
      qs(sel)?.addEventListener("click", (ev) => {
        if (!isDirty()) return;
        ev.preventDefault();
        confirmLeave().then((ok) => {
          if (ok) location.href = "tracking-politicas-gerais.html";
        });
      });
    });
    window.addEventListener("beforeunload", (e) => {
      if (!isDirty()) return;
      e.preventDefault();
      e.returnValue = "";
    });
    load().catch((e) => toast(e.message || "Falha ao carregar.", false));
  });
})();

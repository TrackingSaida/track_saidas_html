// assets/js/pages/tracking-entrada-leitura.init.js
(async function () {
  "use strict";

  function apiBase() {
    let base = (window.TRACK_API_URL || "").replace(/\/+$/, "");
    if (!base.endsWith("/api")) base += "/api";
    return base;
  }

  const $ = (id) => document.getElementById(id);
  const inpCod = $("codigo");
  const btnReg = $("btnRegistrar");
  const btnAvulso = $("btnLancarAvulso");
  const msgArea = $("msgArea");
  let modoMonitor = false;
  let busy = false;

  function podeLancarAvulso() {
    const u = window.__USER__ || {};
    const role = Number(u.role);
    if ([0, 1, 2, 3].includes(role)) return true;
    if (role === 4) return u.pode_lancar_avulso !== false;
    return false;
  }
  if (btnAvulso && !podeLancarAvulso()) btnAvulso.classList.add("d-none");

  try {
    if (localStorage.getItem("entradaModoMonitor") === "1") modoMonitor = true;
  } catch (_) {}

  function showMsg(tipo, text) {
    if (!msgArea) return;
    const cls =
      tipo === "erro" ? "alert-danger" :
      tipo === "alerta" ? "alert-warning" :
      "alert-success";
    msgArea.innerHTML = `<div class="alert ${cls} mb-0 py-2">${text}</div>`;
  }

  function setText(id, val) {
    const el = $(id);
    if (el) el.textContent = val;
  }

  function applyModo() {
    const padrao = $("modo-padrao");
    const monitor = $("modo-monitor");
    if (padrao) padrao.classList.toggle("d-none", modoMonitor);
    if (monitor) monitor.classList.toggle("d-none", !modoMonitor);
    const btn = $("btnModoMonitor");
    const btnText = $("btnModoMonitorText");
    if (btn) {
      btn.classList.toggle("btn-outline-primary", !modoMonitor);
      btn.classList.toggle("btn-primary", modoMonitor);
    }
    if (btnText) btnText.textContent = modoMonitor ? "Modo Padrão" : "Modo Monitor";
    if (modoMonitor && inpCod) inpCod.focus();
  }

  $("btnModoMonitor")?.addEventListener("click", () => {
    modoMonitor = !modoMonitor;
    try { localStorage.setItem("entradaModoMonitor", modoMonitor ? "1" : "0"); } catch (_) {}
    applyModo();
  });

  async function req(path, opts) {
    const res = await fetch(apiBase() + path, Object.assign({
      credentials: "include",
      headers: { "Accept": "application/json", "Content-Type": "application/json" },
    }, opts || {}));
    let data = null;
    try { data = await res.json(); } catch (_) {}
    return { res, data, ok: res.ok, status: res.status };
  }

  async function ensureEntradaHabilitada() {
    const { ok, data, status } = await req("/auth/me", { method: "GET", headers: { "Accept": "application/json" } });
    if (status === 401) {
      location.href = "login.html";
      return false;
    }
    if (!ok) return true;
    if (!data?.entrada_obrigatoria_habilitada) {
      await Swal.fire({
        icon: "info",
        title: "Entrada não habilitada",
        text: "Registrar Entrada não está ativo para esta base.",
      });
      location.href = "tracking-leitura.html";
      return false;
    }
    return true;
  }

  function updateResumo(r) {
    const shopee = r?.sum_shopee ?? 0;
    const ml = r?.sum_mercado ?? 0;
    const avulso = r?.sum_avulso ?? 0;
    const total = r?.total ?? (shopee + ml + avulso);
    setText("sum-shopee", String(shopee));
    setText("sum-ml", String(ml));
    setText("sum-avulso", String(avulso));
    setText("sum-total", String(total));
    setText("monitor-shopee", String(shopee));
    setText("monitor-ml", String(ml));
    setText("monitor-avulso", String(avulso));
    setText("monitor-total", String(total));
  }

  function setUltima(codigo, servico) {
    const hora = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setText("ultima-codigo", codigo || "—");
    setText("ultima-hora", hora);
    setText("monitor-ultima-codigo", codigo || "—");
    const badge = $("ultima-servico");
    const badgeM = $("monitor-ultima-servico");
    const label = servico || "—";
    if (badge) badge.textContent = label;
    if (badgeM) badgeM.textContent = label;
  }

  async function refreshResumo() {
    const { ok, data } = await req("/entradas/resumo-dia");
    if (ok) updateResumo(data);
  }

  let filaLimite = 30;
  function fmtColeta(iso) {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (!m) return "—";
    return m[3] + "/" + m[2] + "/" + m[1] + " " + m[4] + ":" + m[5];
  }
  function aplicarControleEntrada(ativo) {
    if (btnAvulso) btnAvulso.classList.toggle("d-none", !!ativo || !podeLancarAvulso());
    $("btnSelecionarAvulso")?.classList.toggle("d-none", !ativo);
    $("fila-coletados-card")?.classList.toggle("d-none", !ativo);
    $("monitor-fila-coletados")?.classList.toggle("d-none", !ativo);
  }
  function renderFila(data) {
    const ativo = !!data?.controle_ativo;
    aplicarControleEntrada(ativo);
    const total = Number(data?.total || 0);
    const itens = Array.isArray(data?.itens) ? data.itens : [];
    setText("fila-coletados-total", String(total));
    const monitor = $("monitor-fila-coletados");
    if (monitor) monitor.textContent = "Coletados sem entrada: " + total;
    const vazio = $("fila-coletados-vazio");
    const wrap = $("fila-coletados-wrap");
    const body = $("fila-coletados-body");
    const mais = $("fila-coletados-mais");
    if (!ativo) return;
    if (vazio) vazio.classList.toggle("d-none", itens.length > 0);
    if (wrap) wrap.classList.toggle("d-none", itens.length === 0);
    if (body) {
      body.replaceChildren();
      itens.forEach((item) => {
        const tr = document.createElement("tr");
        const codigo = document.createElement("td");
        codigo.className = "font-monospace";
        codigo.textContent = item?.codigo || "—";
        const servico = document.createElement("td");
        servico.textContent = item?.servico || "—";
        const quando = document.createElement("td");
        quando.textContent = fmtColeta(item?.coletado_em);
        tr.append(codigo, servico, quando);
        body.appendChild(tr);
      });
    }
    if (mais) mais.classList.toggle("d-none", itens.length >= total || filaLimite >= 100);
  }
  async function refreshFila() {
    const { ok, data } = await req("/entradas/aguardando?limit=" + filaLimite + "&offset=0");
    if (ok) renderFila(data);
  }

  const SCAN_DEBOUNCE_MS = 1500;
  const recentCodes = new Map();
  let modoRemoverLeitura = false;

  function isRecentlyScanned(codigo) {
    const key = String(codigo || "").trim();
    if (!key) return true;
    const ts = recentCodes.get(key) || 0;
    return Date.now() - ts < SCAN_DEBOUNCE_MS;
  }
  function markScanned(codigo) {
    const key = String(codigo || "").trim();
    if (key) recentCodes.set(key, Date.now());
  }

  function setModoRemoverLeitura(ativo) {
    modoRemoverLeitura = !!ativo;
    const btn = $("btnRemoverPorLeitura");
    const banner = $("banner-remover-leitura");
    if (btn) {
      btn.classList.toggle("btn-danger", modoRemoverLeitura);
      btn.classList.toggle("btn-outline-danger", !modoRemoverLeitura);
      btn.innerHTML = modoRemoverLeitura
        ? '<i class="ri-arrow-go-back-line me-1"></i>Voltar a registrar'
        : '<i class="ri-delete-bin-line me-1"></i>Remover por leitura';
    }
    if (banner) banner.classList.toggle("d-none", !modoRemoverLeitura);
  }

  function detalheErro(data) {
    const detail = data?.detail;
    if (typeof detail === "string" && detail) return detail;
    if (detail && typeof detail.message === "string") return detail.message;
    if (typeof data?.message === "string") return data.message;
    return null;
  }

  async function removerLeituraPorCodigoWeb(codigo) {
    const { ok, data, status } = await req("/leituras/remover-por-codigo", {
      method: "POST",
      body: JSON.stringify({ codigo, fluxo: "entrada" }),
    });
    if (status === 401) {
      showMsg("erro", "Sessão expirada. Faça login novamente.");
      return { ok: false, tipo: "auth" };
    }
    if (!ok) {
      showMsg("erro", detalheErro(data) || "Este código não está na leitura.");
      return { ok: false, tipo: "remocao_bloqueada" };
    }
    const codigoRemovido = String(data?.codigo || codigo).trim();
    showMsg("info", "Removido · " + codigoRemovido);
    if (inpCod) { inpCod.value = ""; inpCod.focus(); }
    await refreshResumo();
    return { ok: true, tipo: "removido", codigo: codigoRemovido };
  }

  function isMlQrCompleto(qrRaw) {
    const raw = String(qrRaw || "").trim();
    if (!raw.startsWith("{")) return false;
    return /sender_id/i.test(raw) || /hash_code/i.test(raw);
  }

  function codigoNormalizadoDeQr(raw) {
    const texto = String(raw || "").trim();
    if (!isMlQrCompleto(texto)) return texto.toUpperCase();
    try {
      const obj = JSON.parse(texto);
      const cand = obj?.package_id || obj?.id || obj?.tracking_id || "";
      const digits = String(cand).replace(/\D/g, "");
      if (digits.length >= 11) return digits.slice(0, 11);
    } catch (_) {}
    const m = texto.match(/\d{11,}/);
    return m ? m[0].slice(0, 11) : texto.toUpperCase();
  }

  const qrUpgradeEnviado = new Set();

  async function registrarCodigo(raw, origem) {
    const codigo = String(raw || "").trim();
    if (!codigo || busy) return { ok: false, tipo: "busy" };
    const qrCompletoMl = isMlQrCompleto(codigo);
    const codigoNorm = codigoNormalizadoDeQr(codigo);

    // Sempre debounce do texto bruto (evita loop com QR parado no frame).
    if (origem === "camera" && isRecentlyScanned(codigo)) {
      return { ok: false, tipo: "debounce" };
    }
    if (qrCompletoMl && qrUpgradeEnviado.has(codigoNorm)) {
      return { ok: false, tipo: "debounce" };
    }

    busy = true;
    try {
      if (modoRemoverLeitura) {
        const out = await removerLeituraPorCodigoWeb(codigo);
        if (out?.ok) markScanned(codigo);
        return out;
      }

      markScanned(codigo);
      const body = { codigo, origem: origem || "manual" };
      if (qrCompletoMl) body.qr_payload_raw = codigo;
      const { ok, data, status } = await req("/entradas/ler", {
        method: "POST",
        body: JSON.stringify(body),
      });

      if (status === 401) {
        const msg = "Sessão expirada. Faça login novamente.";
        showMsg("erro", msg);
        return { ok: false, tipo: "auth", mensagem: msg };
      }
      if (status === 403) {
        const msg = data?.detail?.message || data?.detail || "Acesso negado.";
        const texto = typeof msg === "string" ? msg : "Acesso negado.";
        showMsg("erro", texto);
        return { ok: false, tipo: "forbidden", mensagem: texto };
      }
      if (status === 409 && (data?.code === "JA_NA_BASE" || data?.detail?.code === "JA_NA_BASE")) {
        if (qrCompletoMl) qrUpgradeEnviado.add(codigoNorm);
        if (data?.qr_atualizado || data?.detail?.qr_atualizado) {
          showMsg("info", `QR da etiqueta salvo ✓ ${data?.codigo || codigo}`);
          return { ok: true, tipo: "qr_atualizado" };
        }
        if (data?.qr_alerta || data?.detail?.qr_alerta) {
          showMsg("alerta", data?.qr_alerta_mensagem || data?.detail?.qr_alerta_mensagem || "Bipe de novo o QR do Mercado Livre para a etiqueta");
          return { ok: false, tipo: "qr_alerta" };
        }
        showMsg("alerta", data?.message || data?.detail?.message || "Pacote já teve entrada na base.");
        return { ok: false, tipo: "duplicado" };
      }
      if (!ok) {
        const msg = data?.message || data?.detail?.message || data?.detail || "Falha ao registrar entrada.";
        const texto = typeof msg === "string" ? msg : "Falha ao registrar entrada.";
        showMsg("erro", texto);
        return { ok: false, tipo: "erro", mensagem: texto };
      }

      if (qrCompletoMl) qrUpgradeEnviado.add(codigoNorm);
      setUltima(data.codigo || codigo, data.servico || "");
      if (data.qr_atualizado) {
        showMsg("info", `QR da etiqueta salvo ✓ ${data.codigo || codigo}`);
        if (inpCod) { inpCod.value = ""; inpCod.focus(); }
        return { ok: true, tipo: "qr_atualizado" };
      }
      if (data.qr_alerta) {
        showMsg("alerta", data.qr_alerta_mensagem || "Bipe de novo o QR do Mercado Livre para a etiqueta");
      } else {
        showMsg("info", `Entrada registrada ✓ ${data.codigo || codigo}`);
      }
      if (inpCod) { inpCod.value = ""; inpCod.focus(); }
      void refreshFila();
      await refreshResumo();
      return { ok: true, tipo: "ok" };
    } finally {
      busy = false;
    }
  }

  async function abrirSelecionarAvulso() {
    let itemsCache = [];

    function itemMeta(it) {
      const status = it.status_label || it.status || "";
      const motoboy = it.motoboy_nome ? `Motoboy: ${it.motoboy_nome}` : "Sem motoboy";
      return [status, motoboy, it.codigo].filter(Boolean).join(" · ");
    }

    async function renderLista({ q, todosDoDia } = {}) {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (todosDoDia) params.set("todos_do_dia", "true");
      params.set("limit", "50");
      params.set("offset", "0");
      const { ok, data } = await req("/avulsos/pendentes?" + params.toString(), { method: "GET" });
      if (!ok) {
        Swal.showValidationMessage(
          (typeof data?.detail === "string" && data.detail) || data?.message || "Falha ao buscar avulsos."
        );
        return;
      }
      itemsCache = Array.isArray(data?.items) ? data.items : [];
      const box = document.getElementById("avulso-pendentes-lista");
      if (!box) return;
      if (data?.ambiguo) {
        box.innerHTML = `<div class="alert alert-warning py-2 small mb-0">${data.mensagem || "Há vários avulsos. Refine a busca."}</div>`;
        return;
      }
      if (!itemsCache.length) {
        box.innerHTML = `<div class="text-muted small py-2">${data?.mensagem || "Digite para buscar os avulsos de hoje."}</div>`;
        return;
      }
      const firstColetado = itemsCache.findIndex((x) => String(x?.status || "").toLowerCase() === "coletado");
      const checkedIdx = firstColetado >= 0 ? firstColetado : 0;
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
      confirmButtonText: "Registrar entrada",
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
    await registrarCodigo(modal.value.codigo, "manual");
  }

  btnReg?.addEventListener("click", () => registrarCodigo(inpCod?.value, "manual"));
  $("btnSelecionarAvulso")?.addEventListener("click", (e) => {
    e.preventDefault();
    void abrirSelecionarAvulso();
  });
  $("btnRemoverPorLeitura")?.addEventListener("click", (e) => {
    e.preventDefault();
    setModoRemoverLeitura(!modoRemoverLeitura);
    inpCod?.focus();
  });
  inpCod?.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      registrarCodigo(inpCod.value, "manual");
    }
  });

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
      res = await fetch(apiBase() + "/upload/avulso-file", {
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

  btnAvulso?.addEventListener("click", async () => {
    const roleUser = Number(window.__USER__?.role);
    const isStaff = [0, 1, 2, 3].includes(roleUser);
    const exigeFoto = !!(window.__USER__?.avulso_exige_foto);
    const mostrarFoto = exigeFoto || isStaff;

    const fotoFieldHtml = mostrarFoto
      ? (
        '<label class="form-label mb-1" for="swal-foto">Imagem ' +
          (exigeFoto ? '<span class="text-danger">*</span>' : '<span class="text-muted">(opcional)</span>') +
        '</label>' +
        '<input id="swal-foto" type="file" accept="image/*" capture="environment" class="form-control mb-1">' +
        (exigeFoto ? '<div class="form-text">Foto obrigatória ao lançar avulso.</div>' : "")
      )
      : "";

    let camposCfg = [];
    try {
      const sch = await req("/configuracoes/campos-avulso/schema?contexto=ENTRADA_AVULSO", { method: "GET" });
      if (sch?.ok && Array.isArray(sch.data?.campos)) camposCfg = sch.data.campos;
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
      ? (
        '<label class="form-label mb-1" for="swal-ident">Identificação</label>' +
        '<input id="swal-ident" class="form-control mb-3" placeholder="Ex.: Cliente João">'
      )
      : "";
    const quantidadeHtml = usarLegado
      ? (
        '<label class="form-label mb-1" for="swal-qtd">Quantidade</label>' +
        '<input id="swal-qtd" type="number" min="1" max="50" value="1" class="form-control ' + (mostrarFoto ? "mb-3" : "") + '" placeholder="Quantidade">'
      )
      : "";

    const { value: formValues } = await Swal.fire({
      title: "Lançar Avulso (entrada)",
      html:
        '<div class="text-start">' +
        identificacaoHtml +
        camposHtml +
        quantidadeHtml +
        fotoFieldHtml +
        "</div>",
      focusConfirm: false,
      showCancelButton: true,
      confirmButtonText: "Criar",
      cancelButtonText: "Cancelar",
      preConfirm: () => {
        const qtd = usarLegado
          ? Number(document.getElementById("swal-qtd")?.value || 0)
          : 1;
        const fotoEl = document.getElementById("swal-foto");
        const fotoFile = fotoEl && fotoEl.files && fotoEl.files[0] ? fotoEl.files[0] : null;
        const identificacao = usarLegado
          ? ((document.getElementById("swal-ident")?.value || "").trim() || null)
          : null;
        const campos = {};
        for (const c of camposCfg) {
          const el = document.getElementById(`avulso-campo-${c.chave}`);
          const v = String(el?.value || "").trim();
          if (v) campos[c.chave] = v;
          if (c.obrigatorio && !v) {
            Swal.showValidationMessage(`Campo obrigatório: ${c.label}`);
            return false;
          }
        }
        if (usarLegado) {
          if (!qtd || qtd < 1) {
            Swal.showValidationMessage("Informe a quantidade.");
            return false;
          }
          if (qtd > 50) {
            Swal.showValidationMessage("Quantidade máxima é 50.");
            return false;
          }
        }
        if (exigeFoto && !fotoFile) {
          Swal.showValidationMessage("Foto obrigatória para este usuário.");
          return false;
        }
        return { identificacao, quantidade: qtd, fotoFile, campos };
      },
    });
    if (!formValues) return;

    let fotoPayload = {};
    if (formValues.fotoFile) {
      try {
        fotoPayload = await uploadAvulsoPhoto(formValues.fotoFile);
      } catch (uploadErr) {
        await Swal.fire({
          icon: "error",
          title: "Erro",
          text: uploadErr?.message || "Erro ao enviar foto.",
        });
        return;
      }
    }

    const body = {
      identificacao: formValues.identificacao,
      quantidade: formValues.quantidade,
    };
    if (formValues.campos && Object.keys(formValues.campos).length) body.campos = formValues.campos;
    if (fotoPayload.foto_object_key) body.foto_object_key = fotoPayload.foto_object_key;
    if (fotoPayload.photo_id) body.photo_id = fotoPayload.photo_id;

    const { ok, data } = await req("/entradas/lancar-avulso", {
      method: "POST",
      body: JSON.stringify(body),
    });
    if (!ok) {
      const msg = data?.detail?.message || data?.detail || data?.mensagem || "Falha ao lançar avulso.";
      await Swal.fire({ icon: "error", title: "Erro", text: typeof msg === "string" ? msg : "Falha ao lançar avulso." });
      return;
    }
    const codigos = Array.isArray(data?.codigos) ? data.codigos : [];
    if (codigos.length) setUltima(codigos[codigos.length - 1], "Avulso");
    await Swal.fire({
      icon: "success",
      title: "Avulso criado",
      text: data?.mensagem || `${data?.quantidade_criada || formValues.quantidade} pacote(s) na base.`,
    });
    await refreshResumo();
  });

  // Scanner câmera sequencial (mesmo padrão de Registrar Saídas)
  (function scanner() {
    const btnScan = $("btnScan");
    const overlay = $("scanFS");
    const video = $("scanFSVideo");
    const hud = $("scanFSMsg");
    const closeBtn = $("scanCloseBtn");
    if (!btnScan || !overlay || !video) return;

    let stream = null;
    let timer = null;
    let scanLocked = false;
    let zxingReader = null;

    async function stop() {
      scanLocked = false;
      if (timer) { clearInterval(timer); timer = null; }
      if (zxingReader) {
        try { zxingReader.reset(); } catch (_) {}
        zxingReader = null;
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
      video.srcObject = null;
      overlay.classList.remove("show");
      overlay.classList.remove("scan-lock");
      overlay.style.display = "none";
      inpCod?.focus();
    }

    async function processarCodigo(text) {
      const codigo = String(text || "").trim();
      if (!codigo || scanLocked || busy) return;
      if (isRecentlyScanned(codigo)) return;

      scanLocked = true;
      overlay.classList.add("scan-lock");
      if (hud) hud.textContent = "Processando…";
      if (inpCod) inpCod.value = codigo;

      let esperaMs = 200;
      try {
        const result = await registrarCodigo(codigo, "camera");
        if (result?.ok) {
          if (hud) hud.textContent = "OK — próximo código";
        } else if (result?.tipo === "duplicado") {
          if (hud) hud.textContent = "Já na base — próximo";
        } else if (result?.tipo !== "debounce") {
          if (hud) hud.textContent = result?.mensagem || "Erro — tente outro";
          esperaMs = 2500;
        }
      } catch (_) {
        if (hud) hud.textContent = "Erro — tente outro";
        esperaMs = 2500;
      }
      setTimeout(() => {
        scanLocked = false;
        overlay.classList.remove("scan-lock");
        if (hud) hud.textContent = "Aponte para o código";
      }, esperaMs);
    }

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        video.srcObject = stream;
        await video.play();
        overlay.style.display = "block";
        overlay.classList.add("show");
        if (hud) hud.textContent = "Aponte para o código";

        if ("BarcodeDetector" in window) {
          try {
            const detector = new BarcodeDetector({
              formats: ["qr_code", "ean_13", "code_128", "code_39", "itf", "upc_a", "upc_e"],
            });
            timer = setInterval(async () => {
              if (scanLocked || busy) return;
              try {
                const barcodes = await detector.detect(video);
                if (barcodes.length) processarCodigo(barcodes[0].rawValue || "");
              } catch (_) {}
            }, 120);
            return;
          } catch (_) {}
        }

        if (window.ZXingBrowser) {
          zxingReader = new ZXingBrowser.BrowserMultiFormatReader();
          try {
            await zxingReader.decodeFromVideoDevice(null, video, (result) => {
              if (result) processarCodigo(result.getText());
            });
          } catch (_) {
            if (hud) hud.textContent = "Leitor não suportado. Use bipe USB.";
          }
        } else if (hud) {
          hud.textContent = "Câmera sem detector. Digite o código ou use bipe USB.";
        }
      } catch (e) {
        await Swal.fire({ icon: "error", title: "Câmera", text: "Não foi possível acessar a câmera." });
      }
    }

    btnScan.addEventListener("click", (e) => {
      e.preventDefault();
      start();
    });
    closeBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      stop();
    });
    window.entradaStartScanner = start;
    window.entradaStopScanner = stop;
  })();

  applyModo();
  $("fila-coletados-mais")?.addEventListener("click", () => {
    filaLimite = Math.min(filaLimite + 30, 100);
    void refreshFila();
  });
  const ok = await ensureEntradaHabilitada();
  if (!ok) return;
  await refreshResumo();
  void refreshFila();
  inpCod?.focus();
})();

(function () {
  "use strict";

  const API_URL = window.getTrackApiUrl().replace(/\/+$/, "");
  const API = `${API_URL}/politicas`;
  const API_IDENT = `${API_URL}/owner/me/identidade`;
  const API_LOGO = `${API_URL}/owner/me/logo`;
  const FALLBACK_LOGO = "assets/images/logo_rotevo.png";
  const qs = (s) => document.querySelector(s);

  const MSG_FALHA = "Não foi possível concluir a operação. Tente novamente.";

  function mensagemUsuario(raw, fallback) {
    const text = String(raw || "").trim();
    if (!text) return fallback || MSG_FALHA;

    // Mensagens de negócio/API já amigáveis — não mascarar.
    const amigavel =
      /upload|logo|armazenamento|b2|credencial|formato|imagem|arquivo|sessão|acesso restrito|sub_base|owner|indisponível|pré-visualização|preview|máximo|5 mb|png|jpg|webp/i.test(
        text
      ) && text.length <= 240;
    if (amigavel) return text;

    const tecnico =
      /psycopg|sqlalchemy|undefinedcolumn|programmingerror|operationalerror|traceback|sqlstate|does not exist|sqlalche\.me|left outer join|\[sql:|select\s+.+\s+from\s+/i.test(
        text
      ) ||
      text.length > 240 ||
      (text.includes("\n") && text.length > 120);
    if (tecnico) return fallback || MSG_FALHA;
    return text;
  }

  let baselinePoliticas = "";
  let baselineIdentidade = "";
  let hydrating = false;
  /** @type {{nome: string, prefixos: string[]}[]} */
  let regioesState = [];
  let ownerEhBase = false;

  function digitsOnly(v) {
    return String(v || "").replace(/\D/g, "");
  }

  function normalizePrefixo(v) {
    return digitsOnly(v);
  }

  function getRegioesFromUi() {
    return regioesState.map((r) => ({
      nome: String(r.nome || "").trim(),
      prefixos: (r.prefixos || []).map(normalizePrefixo).filter((p) => p.length >= 2),
    }));
  }

  function syncHiddenPrefixos() {
    const all = [];
    getRegioesFromUi().forEach((r) => {
      r.prefixos.forEach((p) => {
        if (!all.includes(p)) all.push(p);
      });
    });
    const ta = qs("#coberturaPrefixos");
    if (ta) ta.value = all.join(", ");
  }

  function renderRegioes() {
    const list = qs("#regioesList");
    const empty = qs("#regioesEmpty");
    if (!list) return;
    list.innerHTML = "";
    const items = getRegioesFromUi();
    if (empty) empty.classList.toggle("d-none", items.length > 0);

    items.forEach((reg, idx) => {
      const card = document.createElement("div");
      card.className = "ps-regiao-card";
      card.setAttribute("data-idx", String(idx));

      const chips = (reg.prefixos || [])
        .map(
          (p) =>
            `<span class="ps-prefix-chip">${escapeHtml(p)}` +
            `<button type="button" class="btn-rm-prefix" data-idx="${idx}" data-prefix="${escapeHtml(p)}" aria-label="Remover prefixo">&times;</button></span>`
        )
        .join("");

      card.innerHTML =
        `<div class="d-flex flex-wrap gap-2 align-items-center justify-content-between">` +
        `<div class="flex-grow-1" style="min-width:180px;max-width:320px;">` +
        `<label class="form-label small mb-1">Nome da região</label>` +
        `<input type="text" class="form-control form-control-sm regiao-nome" data-idx="${idx}" value="${escapeAttr(reg.nome)}" maxlength="120" placeholder="Ex.: Zona Sul">` +
        `</div>` +
        `<button type="button" class="btn btn-sm btn-soft-danger btn-rm-regiao" data-idx="${idx}">Remover região</button>` +
        `</div>` +
        `<div class="ps-regiao-chips mt-2">${chips || '<span class="text-muted small">Nenhum prefixo</span>'}</div>` +
        `<div class="input-group input-group-sm mt-2" style="max-width:280px;">` +
        `<input type="text" class="form-control regiao-prefix-input" data-idx="${idx}" inputmode="numeric" placeholder="Prefixo (ex.: 064)" maxlength="8">` +
        `<button type="button" class="btn btn-soft-primary btn-add-prefix" data-idx="${idx}">Adicionar</button>` +
        `</div>`;
      list.appendChild(card);
    });
    syncHiddenPrefixos();
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/'/g, "&#39;");
  }

  function setRegioesFromApi(cob) {
    cob = cob || {};
    if (Array.isArray(cob.regioes) && cob.regioes.length) {
      regioesState = cob.regioes.map((r) => ({
        nome: String(r.nome || "").trim() || "Sem região",
        prefixos: (r.prefixos || []).map(normalizePrefixo).filter((p) => p.length >= 2),
      }));
      if (Array.isArray(cob.prefixos_sem_regiao) && cob.prefixos_sem_regiao.length) {
        regioesState.push({
          nome: "Sem região",
          prefixos: cob.prefixos_sem_regiao.map(normalizePrefixo).filter((p) => p.length >= 2),
        });
      }
    } else if (Array.isArray(cob.prefixos) && cob.prefixos.length) {
      regioesState = [
        {
          nome: "Sem região",
          prefixos: cob.prefixos.map(normalizePrefixo).filter((p) => p.length >= 2),
        },
      ];
    } else if (Array.isArray(cob.prefixos_sem_regiao) && cob.prefixos_sem_regiao.length) {
      regioesState = [
        {
          nome: "Sem região",
          prefixos: cob.prefixos_sem_regiao.map(normalizePrefixo).filter((p) => p.length >= 2),
        },
      ];
    } else {
      regioesState = [];
    }
    renderRegioes();
  }

  function matchCepLocal(cep) {
    const digits = digitsOnly(cep);
    if (!digits) return { ok: false, reason: "empty" };
    const regs = getRegioesFromUi();
    const allPrefs = [];
    regs.forEach((r) => (r.prefixos || []).forEach((p) => allPrefs.push({ p, nome: r.nome })));
    if (!allPrefs.length) return { ok: true, ilimitado: true };
    for (let i = 0; i < allPrefs.length; i++) {
      if (digits.startsWith(allPrefs[i].p)) {
        return { ok: true, regiao: allPrefs[i].nome, prefixo: allPrefs[i].p };
      }
    }
    return { ok: false };
  }

  function asBoolFlag(value, fallback) {
    if (value === true) return true;
    if (value === 1) return true;
    if (value === "true") return true;
    if (value === "1") return true;
    if (value === false) return false;
    if (value === 0) return false;
    if (value === "false") return false;
    if (value === "0") return false;
    return fallback;
  }

  function fillAvulsoFlags(pad) {
    const src = pad || {};
    const hasColeta = Object.prototype.hasOwnProperty.call(src, "pode_criar_avulso_coleta");
    const hasSaida = Object.prototype.hasOwnProperty.call(src, "pode_criar_avulso_saida");
    if (hasColeta || hasSaida) {
      // Preset: coleta on / saída off quando a chave vier ausente (false explícito da API permanece).
      qs("#defCriarAvulsoColeta").checked = asBoolFlag(src.pode_criar_avulso_coleta, true);
      qs("#defCriarAvulsoSaida").checked = asBoolFlag(src.pode_criar_avulso_saida, false);
      return;
    }
    qs("#defCriarAvulsoColeta").checked = true;
    qs("#defCriarAvulsoSaida").checked = false;
  }

  function snapshotPoliticas() {
    return JSON.stringify({
      clientesModo: qs("#clientesModo")?.value || "bases",
      coleta: !!qs("#coletaHabilitada")?.checked,
      modo: qs("#modoOperacao")?.value || "",
      participantes: qs("#coletaParticipantesModo")?.value || "n",
      bloquear: !!qs("#bloquearSaidaSemColeta")?.checked,
      exigirColeta: !!qs("#exigirColetaAntesEntrada")?.checked,
      entrada: !!qs("#entradaHabilitada")?.checked,
      conferencia: !!qs("#conferenciaHabilitada")?.checked,
      confirmacaoSaida: !!qs("#confirmacaoSaidaSessoesHabilitada")?.checked,
      transferenciaAceite: !!qs("#transferenciaAceiteOrigemHabilitada")?.checked,
      devolucao: !!qs("#devolucaoHabilitada")?.checked,
      provaColetora: !!qs("#verProvaColetora")?.checked,
      pix: (qs("#pixReceber")?.value || "").trim(),
      pixTipo: qs("#pixReceberTipo")?.value || "",
      podeColeta: !!qs("#defPodeColeta")?.checked,
      podeEntrada: !!qs("#defPodeEntrada")?.checked,
      podeSaida: !!qs("#defPodeSaida")?.checked,
      digitar: !!qs("#defDigitarManual")?.checked,
      avulsoColeta: !!qs("#defCriarAvulsoColeta")?.checked,
      avulsoSaida: !!qs("#defCriarAvulsoSaida")?.checked,
      foto: !!qs("#defAvulsoFoto")?.checked,
      aplicar: !!qs("#aplicarAosMotoboys")?.checked,
      regioes: getRegioesFromUi(),
      expiracao: qs("#expiracaoDias")?.value || "",
    });
  }

  function snapshotIdentidade() {
    return JSON.stringify({
      nome: (qs("#nomeExibicao")?.value || "").trim(),
      slogan: (qs("#sloganEtiqueta")?.value || "").trim(),
      contato: (qs("#contatoEtiqueta")?.value || "").trim(),
    });
  }

  function isPoliticasDirty() {
    return snapshotPoliticas() !== baselinePoliticas;
  }

  function isIdentidadeDirty() {
    return snapshotIdentidade() !== baselineIdentidade;
  }

  function isDirty() {
    return isPoliticasDirty() || isIdentidadeDirty();
  }

  function dirtyMessage() {
    const pol = isPoliticasDirty();
    const ident = isIdentidadeDirty();
    if (pol && ident) {
      return "Você alterou políticas e identidade. Salve para aplicar. Se sair sem salvar, as mudanças serão perdidas.";
    }
    if (pol) {
      return "Você alterou as políticas. Salve para aplicar. Se sair sem salvar, as mudanças serão perdidas.";
    }
    if (ident) {
      return "Você alterou a identidade das etiquetas. Salve para aplicar. Se sair sem salvar, as mudanças serão perdidas.";
    }
    return "Nenhuma alteração para salvar.";
  }

  function renderDirty() {
    const dirty = isDirty();
    const dock = qs("#politicasSaveDock");
    const msg = qs("#politicasDirtyMsg");
    const saveBtn = qs("#btnSalvarPoliticas");
    const disc = qs("#btnRecarregar");
    if (dock) dock.classList.toggle("is-dirty", dirty);
    if (msg) {
      msg.textContent = dirtyMessage();
      msg.classList.toggle("fw-semibold", dirty);
      msg.classList.toggle("text-muted", !dirty);
    }
    if (saveBtn) saveBtn.disabled = !dirty;
    if (disc) disc.textContent = dirty ? "Descartar" : "Recarregar";
  }

  function markClean() {
    baselinePoliticas = snapshotPoliticas();
    baselineIdentidade = snapshotIdentidade();
    renderDirty();
  }

  function onFormChanged() {
    if (hydrating) return;
    renderDirty();
  }

  function toast(msg, ok = true, icon) {
    const text = ok ? msg : mensagemUsuario(msg, MSG_FALHA);
    const kind = icon || (ok ? "success" : "error");
    if (window.Swal) {
      Swal.fire({
        icon: kind,
        title: kind === "warning" ? "Atenção" : ok ? "Salvo" : "Erro",
        text,
        timer: ok && kind !== "warning" ? 1600 : undefined,
        showConfirmButton: !ok || kind === "warning",
      });
      return;
    }
    alert(text);
  }

  function loading(title) {
    if (!window.Swal) return;
    Swal.fire({
      title: title || "Carregando…",
      allowOutsideClick: false,
      allowEscapeKey: false,
      didOpen: () => Swal.showLoading(),
    });
  }

  function closeLoading() {
    if (!window.Swal) return;
    try {
      if (Swal.isLoading()) Swal.close();
    } catch (_) {}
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
      else if (r.status === 413) detail = "Arquivo muito grande. Use até 5 MB.";
      else if (r.status === 422) detail = "Arquivo inválido. Use PNG, JPG ou WEBP até 5 MB.";
      else if (r.status === 502 || r.status === 503) detail = "Serviço de upload indisponível no momento.";
      else if (r.status >= 500) detail = "Erro interno ao processar a logo. Tente novamente.";
    }
    return mensagemUsuario(detail, MSG_FALHA);
  }

  async function http(url, options = {}) {
    const opts = {
      credentials: "include",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      ...options,
    };
    if (options.body instanceof FormData) {
      delete opts.headers["Content-Type"];
    }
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
    if (!r.ok) {
      throw new Error(await parseErrorDetail(r));
    }
    return r.json().catch(() => null);
  }

  function setLogoBusy(busy) {
    const btn = qs("#btnEnviarLogo");
    const rem = qs("#btnRemoverLogo");
    if (btn) {
      btn.disabled = !!busy;
      btn.innerHTML = busy
        ? '<span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>Enviando…'
        : "Enviar logo";
    }
    if (rem) rem.disabled = !!busy;
    const box = qs("#logoPreviewBox");
    if (box) box.classList.toggle("opacity-50", !!busy);
  }

  function agendarSalvar() {
    if (hydrating) return;
    renderDirty();
    requestAnimationFrame(function () {
      if (!hydrating) renderDirty();
    });
  }

  // Função isolada de propósito: o uglify juntava este interruptor com os
  // outros e desfazia o "ligado" antes de o Salvar enxergar a mudança.
  function syncExigirColetaAntesEntrada() {
    const caixaExigir = document.getElementById("exigirColetaAntesEntrada");
    const blocoExigir = document.getElementById("exigirColetaAntesEntradaWrap");
    const avisoExigir = document.getElementById("hintColetaEntrada");
    const coletaLigada = !!(document.getElementById("coletaHabilitada") || {}).checked;
    const entradaLigada = !!(document.getElementById("entradaHabilitada") || {}).checked;
    const podeExigirColeta = coletaLigada && entradaLigada;
    if (blocoExigir) blocoExigir.classList.toggle("d-none", !podeExigirColeta);
    if (caixaExigir && podeExigirColeta) {
      caixaExigir.disabled = false;
    } else if (caixaExigir) {
      caixaExigir.disabled = true;
      if (!hydrating) caixaExigir.checked = false;
    }
    if (avisoExigir) {
      const exigeCadeia = !!(podeExigirColeta && caixaExigir && caixaExigir.checked);
      avisoExigir.classList.toggle("d-none", !podeExigirColeta);
      avisoExigir.textContent = exigeCadeia
        ? "A saída exige a coleta e depois a entrada. A entrada só aceita pacote já coletado."
        : "Para realizar a saída, basta que o pacote tenha sido registrado em uma das operações: Coleta ou Entrada.";
    }
  }

  function syncUiDeps() {
    const coletaOn = !!qs("#coletaHabilitada")?.checked;
    const entradaOn = !!qs("#entradaHabilitada")?.checked;

    const modoWrap = qs("#modoOperacaoWrap");
    if (modoWrap) modoWrap.classList.toggle("d-none", !coletaOn);

    const participantesWrap = qs("#coletaParticipantesWrap");
    if (participantesWrap) participantesWrap.classList.toggle("d-none", !coletaOn);

    const bloquearWrap = qs("#bloquearSaidaSemColetaWrap");
    if (bloquearWrap) bloquearWrap.classList.toggle("d-none", !coletaOn);

    syncExigirColetaAntesEntrada();

    // Variáveis dedicadas: evita que o uglify reaproveite o mesmo binding e
    // aplique disabled/opacity no elemento errado.
    const podeEntradaEl = qs("#defPodeEntrada");
    const podeEntradaWrapEl = qs("#defPodeEntradaWrap");
    const podeEntradaHintEl = qs("#defPodeEntradaHint");
    if (podeEntradaEl) {
      podeEntradaEl.disabled = !entradaOn;
      if (!entradaOn && !hydrating) podeEntradaEl.checked = false;
    }
    if (podeEntradaWrapEl) {
      podeEntradaWrapEl.classList.toggle("opacity-50", !entradaOn);
    }
    if (podeEntradaHintEl) {
      podeEntradaHintEl.textContent = entradaOn
        ? "Permite registrar entrada no app. Exceção ao padrão fica no cadastro de Usuários."
        : "Disponível somente com Controle de entrada ativo.";
    }

    const avulsoOn =
      !!qs("#defCriarAvulsoColeta")?.checked || !!qs("#defCriarAvulsoSaida")?.checked;
    const fotoEl = qs("#defAvulsoFoto");
    if (fotoEl) {
      fotoEl.disabled = !avulsoOn;
      // Só zera foto em interação do usuário (não durante hydrate/save).
      if (!avulsoOn && !hydrating) fotoEl.checked = false;
    }

    agendarSalvar();
  }

  function fillForm(data) {
    const op = data?.operacao || {};
    const pad = data?.padroes_motoboy || {};
    if (qs("#clientesModo")) qs("#clientesModo").value = op.clientes_modo || "bases";
    qs("#coletaHabilitada").checked = !!op.coleta_habilitada;
    qs("#modoOperacao").value = op.modo_operacao || "codigo";
    const modoPart = (op.coleta_participantes_modo || "n").toString().trim().toLowerCase();
    if (qs("#coletaParticipantesModo")) {
      qs("#coletaParticipantesModo").value = modoPart === "um" ? "um" : "n";
    }
    qs("#bloquearSaidaSemColeta").checked = !!op.bloquear_saida_sem_coleta;
    if (qs("#exigirColetaAntesEntrada")) {
      qs("#exigirColetaAntesEntrada").checked = !!op.exigir_coleta_antes_da_entrada;
    }
    qs("#entradaHabilitada").checked = !!op.entrada_habilitada;
    qs("#conferenciaHabilitada").checked = !!op.conferencia_saida_habilitada;
    qs("#confirmacaoSaidaSessoesHabilitada").checked = !!op.confirmacao_saida_sessoes_habilitada;
    if (qs("#transferenciaAceiteOrigemHabilitada")) {
      qs("#transferenciaAceiteOrigemHabilitada").checked = !!op.transferencia_aceite_origem_habilitada;
    }
    qs("#devolucaoHabilitada").checked = !!op.devolucao_sub_base_habilitada;
    if (qs("#verProvaColetora")) qs("#verProvaColetora").checked = !!op.ver_prova_entrega_coletora;
    if (window.PixChave) {
      PixChave.preencher(qs("#pixReceberTipo"), qs("#pixReceber"), op.pix_receber_tipo, op.pix_receber);
    } else if (qs("#pixReceber")) {
      qs("#pixReceber").value = op.pix_receber || "";
    }
    qs("#defPodeColeta").checked = !!pad.pode_realizar_coleta;
    if (qs("#defPodeEntrada")) {
      qs("#defPodeEntrada").checked = !!pad.pode_realizar_entrada && !!op.entrada_habilitada;
    }
    qs("#defPodeSaida").checked = pad.pode_ler_saida !== false;
    qs("#defDigitarManual").checked = !!pad.pode_digitar_codigo_manual;
    fillAvulsoFlags(pad);
    const fotoEl = qs("#defAvulsoFoto");
    const fotoFromApi = asBoolFlag(pad.avulso_exige_foto, true);
    if (fotoEl) fotoEl.checked = fotoFromApi;
    qs("#aplicarAosMotoboys").checked = false;
    const cob = data?.cobertura || {};
    setRegioesFromApi(cob);
    if (qs("#expiracaoDias")) qs("#expiracaoDias").value = cob.expiracao_dias || 30;
    // Caller deve manter hydrating=true aqui para syncUiDeps não zerar a foto.
    syncUiDeps();
    if (fotoEl) {
      const avulsoOn =
        !!qs("#defCriarAvulsoColeta")?.checked || !!qs("#defCriarAvulsoSaida")?.checked;
      fotoEl.checked = avulsoOn ? fotoFromApi : false;
    }
  }

  function showFallbackPreview() {
    const img = qs("#logoPreview");
    const ph = qs("#logoPlaceholder");
    if (img) {
      img.src = FALLBACK_LOGO;
      img.alt = "Logo padrão ROTEVO (fallback)";
      img.classList.remove("d-none");
    }
    if (ph) ph.classList.add("d-none");
  }

  function maskPhone(value) {
    const digits = String(value || "").replace(/\D/g, "").slice(0, 11);
    if (digits.length >= 7) return digits.replace(/^(\d{2})(\d{5})(\d{0,4}).*/, "($1) $2-$3");
    if (digits.length >= 3) return digits.replace(/^(\d{2})(\d{0,5}).*/, "($1) $2");
    if (digits.length >= 1) return digits.replace(/^(\d{0,2}).*/, "($1");
    return digits;
  }

  function contatoDigits(value) {
    return String(value || "").replace(/\D/g, "");
  }

  function isContatoOk(value) {
    const d = contatoDigits(value);
    return !d || d.length === 10 || d.length === 11;
  }

  async function fillIdentidade(data) {
    if (qs("#nomeExibicao")) qs("#nomeExibicao").value = data?.nome_fantasia || "";
    if (qs("#sloganEtiqueta")) qs("#sloganEtiqueta").value = data?.slogan || "";
    if (qs("#contatoEtiqueta")) qs("#contatoEtiqueta").value = maskPhone(data?.contato || "");
    const img = qs("#logoPreview");
    const ph = qs("#logoPlaceholder");
    const btnRem = qs("#btnRemoverLogo");
    if (data?.tem_logo) {
      try {
        const presign = await http(`${API_LOGO}/presign-get`, { method: "POST", body: "{}" });
        if (presign?.download_url && img) {
          img.src = presign.download_url;
          img.classList.remove("d-none");
          if (ph) ph.classList.add("d-none");
        } else {
          if (img) img.classList.add("d-none");
          if (ph) {
            ph.textContent = "Logo cadastrada (preview indisponível)";
            ph.classList.remove("d-none");
          }
        }
      } catch (_) {
        if (img) img.classList.add("d-none");
        if (ph) {
          ph.textContent = "Logo cadastrada (preview indisponível)";
          ph.classList.remove("d-none");
        }
      }
      if (btnRem) btnRem.classList.remove("d-none");
    } else {
      showFallbackPreview();
      if (btnRem) btnRem.classList.add("d-none");
    }
  }

  async function load() {
    hydrating = true;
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
      ownerEhBase = trabalhaSellers;
      qs("#cardClientesModo")?.classList.toggle("d-none", isOwnerBase);
      qs("#cardCobertura")?.classList.toggle("d-none", !trabalhaSellers);
      qs("#cardIdentidade")?.classList.remove("d-none");
      const data = await http(API);
      fillForm(data);
      const ident = await http(API_IDENT);
      await fillIdentidade(ident);
      if (trabalhaSellers) await carregarMapaCobertura();
    } finally {
      hydrating = false;
      markClean();
    }
  }

  async function savePoliticas() {
    const aplicar = !!qs("#aplicarAosMotoboys")?.checked;
    if (aplicar) {
      const conf = await Swal.fire({
        icon: "warning",
        title: "Aplicar a todos os motoboys?",
        text: "Isso sobrescreve as permissões atuais dos motoboys desta base.",
        showCancelButton: true,
        confirmButtonText: "Aplicar e salvar",
        cancelButtonText: "Cancelar",
      });
      if (!conf.isConfirmed) return false;
    }

    const pix = window.PixChave
      ? PixChave.ler(qs("#pixReceberTipo"), qs("#pixReceber"))
      : { tipo: null, chave: (qs("#pixReceber")?.value || "").trim() || null, erro: "" };
    if (pix.erro) {
      if (window.PixChave) PixChave.mostrarErro(qs("#pixReceber"), "#pixReceberErro", pix.erro);
      toast(pix.erro, false);
      return false;
    }
    if (window.PixChave) PixChave.mostrarErro(qs("#pixReceber"), "#pixReceberErro", "");

    const modoPartRaw = (qs("#coletaParticipantesModo")?.value || "n").toString().trim().toLowerCase();
    const payload = {
      operacao: {
        clientes_modo: qs("#cardClientesModo")?.classList.contains("d-none")
          ? undefined
          : qs("#clientesModo")?.value || "bases",
        coleta_habilitada: !!qs("#coletaHabilitada").checked,
        modo_operacao: qs("#modoOperacao").value,
        coleta_participantes_modo: modoPartRaw === "um" ? "um" : "n",
        bloquear_saida_sem_coleta: !!qs("#bloquearSaidaSemColeta").checked,
        exigir_coleta_antes_da_entrada:
          !!qs("#coletaHabilitada")?.checked &&
          !!qs("#entradaHabilitada")?.checked &&
          !!qs("#exigirColetaAntesEntrada")?.checked,
        entrada_habilitada: !!qs("#entradaHabilitada").checked,
        conferencia_saida_habilitada: !!qs("#conferenciaHabilitada").checked,
        confirmacao_saida_sessoes_habilitada: !!qs("#confirmacaoSaidaSessoesHabilitada").checked,
        transferencia_aceite_origem_habilitada: !!qs("#transferenciaAceiteOrigemHabilitada")?.checked,
        devolucao_sub_base_habilitada: !!qs("#devolucaoHabilitada").checked,
        ver_prova_entrega_coletora: !!qs("#verProvaColetora")?.checked,
        pix_receber: pix.chave,
        pix_receber_tipo: pix.tipo,
      },
      padroes_motoboy: {
        pode_realizar_coleta: !!qs("#defPodeColeta").checked,
        pode_realizar_entrada: !!qs("#entradaHabilitada")?.checked && !!qs("#defPodeEntrada")?.checked,
        pode_ler_saida: !!qs("#defPodeSaida").checked,
        pode_digitar_codigo_manual: !!qs("#defDigitarManual").checked,
        pode_criar_avulso_coleta: !!qs("#defCriarAvulsoColeta").checked,
        pode_criar_avulso_saida: !!qs("#defCriarAvulsoSaida").checked,
        pode_lancar_avulso: !!(
          qs("#defCriarAvulsoColeta").checked || qs("#defCriarAvulsoSaida").checked
        ),
        avulso_exige_foto: !!qs("#defAvulsoFoto").checked,
      },
      aplicar_padroes_aos_motoboys: aplicar,
      cobertura: ownerEhBase
        ? {
            regioes: getRegioesFromUi()
              .map((r) => ({
                nome: r.nome || (r.prefixos.length ? "Sem região" : ""),
                prefixos: r.prefixos,
              }))
              .filter((r) => !!r.nome),
            expiracao_dias: Number(qs("#expiracaoDias")?.value || 30),
          }
        : {
            expiracao_dias: Number(qs("#expiracaoDias")?.value || 30),
          },
    };

    hydrating = true;
    try {
      let data;
      try {
        data = await http(API, { method: "POST", body: JSON.stringify(payload) });
      } catch (errPix) {
        if (window.PixChave) PixChave.mostrarErro(qs("#pixReceber"), "#pixReceberErro", errPix.message || "");
        throw errPix;
      }
      fillForm(data || {});
      baselinePoliticas = snapshotPoliticas();
      renderDirty();
      return { data: data || {}, aplicar };
    } finally {
      hydrating = false;
    }
  }

  function toastPoliticasResult(result) {
    const data = result && result.data ? result.data : {};
    const aplicar = !!(result && result.aplicar);
    if (!aplicar) {
      toast("Políticas salvas.");
      return;
    }
    const n = Number(data.motoboys_atualizados);
    const sem = Number(data.motoboys_sem_perfil);
    const nOk = Number.isFinite(n) ? n : 0;
    const semOk = Number.isFinite(sem) ? sem : 0;
    if (nOk === 0) {
      toast(
        "Políticas salvas. Nenhum motoboy desta base foi atualizado (sem perfil vinculado).",
        true,
        "warning"
      );
      return;
    }
    let msg = "Políticas salvas. " + nOk + " motoboy(s) atualizado(s) com o padrão.";
    if (semOk > 0) {
      msg += " " + semOk + " sem perfil de motoboy.";
    }
    toast(msg);
  }

  async function saveIdentidade() {
    const contatoRaw = (qs("#contatoEtiqueta")?.value || "").trim();
    if (!isContatoOk(contatoRaw)) {
      toast("Contato inválido. Use DDD + número (10 ou 11 dígitos).", false);
      qs("#contatoEtiqueta")?.focus();
      return false;
    }
    hydrating = true;
    try {
      const data = await http(API_IDENT, {
        method: "POST",
        body: JSON.stringify({
          nome_fantasia: (qs("#nomeExibicao")?.value || "").trim() || null,
          slogan: (qs("#sloganEtiqueta")?.value || "").trim() || null,
          contato: contatoDigits(contatoRaw) || "",
        }),
      });
      await fillIdentidade(data);
    } finally {
      hydrating = false;
    }
    baselineIdentidade = snapshotIdentidade();
    renderDirty();
    return true;
  }

  async function saveAll(ev) {
    if (ev) ev.preventDefault();
    const polDirty = isPoliticasDirty();
    const identDirty = isIdentidadeDirty();
    if (!polDirty && !identDirty) return true;
    try {
      let politicasResult = null;
      if (polDirty) {
        const ok = await savePoliticas();
        if (!ok) return false;
        politicasResult = ok;
      }
      if (identDirty) {
        const okIdent = await saveIdentidade();
        if (!okIdent) return false;
      }
      if (polDirty) toastPoliticasResult(politicasResult);
      else toast("Identidade salva.");
      return true;
    } catch (e) {
      toast(e.message || "Erro ao salvar.", false);
      renderDirty();
      return false;
    }
  }

  async function confirmLeave() {
    if (!isDirty()) return true;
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
    if (r.isConfirmed) return saveAll();
    if (r.isDenied) return true;
    return false;
  }

  async function descartarOuRecarregar() {
    if (isDirty()) {
      const conf = await Swal.fire({
        icon: "warning",
        title: "Descartar alterações?",
        text: "As mudanças voltam ao último valor salvo.",
        showCancelButton: true,
        confirmButtonText: "Descartar",
        cancelButtonText: "Continuar editando",
      });
      if (!conf.isConfirmed) return;
    }
    try {
      await load();
    } catch (e) {
      toast(e.message || "Falha ao recarregar.", false);
    }
  }

  async function uploadLogo(file) {
    if (!file) return;
    let toSend = file;
    try {
      if (typeof window.openLogoCropModal === "function") {
        toSend = await window.openLogoCropModal(file, { title: "Ajustar logo da etiqueta" });
        if (!toSend) return;
      }
    } catch (e) {
      toast(e.message || "Não foi possível abrir o recorte.", false);
      return;
    }

    const fd = new FormData();
    fd.append("file", toSend);
    setLogoBusy(true);
    loading("Enviando logo…");
    // preview local imediato
    const img = qs("#logoPreview");
    const ph = qs("#logoPlaceholder");
    const localUrl = URL.createObjectURL(toSend);
    if (img) {
      img.src = localUrl;
      img.classList.remove("d-none");
    }
    if (ph) ph.classList.add("d-none");

    try {
      const data = await http(API_LOGO, { method: "POST", body: fd, headers: { Accept: "application/json" } });
      closeLoading();
      await fillIdentidade(data);
      baselineIdentidade = snapshotIdentidade();
      renderDirty();
      toast("Logo atualizada.");
    } catch (e) {
      closeLoading();
      toast(e.message || "Erro ao enviar logo.", false);
      // restaura estado do servidor
      try {
        const ident = await http(API_IDENT);
        await fillIdentidade(ident);
      } catch (_) {
        showFallbackPreview();
      }
    } finally {
      URL.revokeObjectURL(localUrl);
      setLogoBusy(false);
    }
  }

  async function removeLogo() {
    setLogoBusy(true);
    loading("Removendo logo…");
    try {
      const data = await http(API_LOGO, { method: "DELETE" });
      closeLoading();
      await fillIdentidade(data);
      baselineIdentidade = snapshotIdentidade();
      renderDirty();
      toast("Logo removida.");
    } catch (e) {
      closeLoading();
      toast(e.message || "Erro ao remover logo.", false);
    } finally {
      setLogoBusy(false);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (window.PixChave) PixChave.ligar(qs("#pixReceberTipo"), qs("#pixReceber"), "#pixReceberErro");
    ["#coletaHabilitada", "#entradaHabilitada", "#exigirColetaAntesEntrada", "#defCriarAvulsoColeta", "#defCriarAvulsoSaida"].forEach((sel) => {
      qs(sel)?.addEventListener("change", syncUiDeps);
    });
    qs("#formPoliticas")?.addEventListener("input", onFormChanged);
    qs("#formPoliticas")?.addEventListener("change", onFormChanged);
    qs("#contatoEtiqueta")?.addEventListener("input", (ev) => {
      ev.target.value = maskPhone(ev.target.value);
      if (isContatoOk(ev.target.value)) ev.target.classList.remove("is-invalid");
      else ev.target.classList.add("is-invalid");
    });
    qs("#btnRecarregar")?.addEventListener("click", () => descartarOuRecarregar());
    qs("#formPoliticas")?.addEventListener("submit", (ev) => saveAll(ev));
    qs("#btnEnviarLogo")?.addEventListener("click", () => qs("#logoFile")?.click());
    qs("#logoFile")?.addEventListener("change", (ev) => {
      const f = ev.target.files && ev.target.files[0];
      uploadLogo(f);
      ev.target.value = "";
    });
    qs("#btnRemoverLogo")?.addEventListener("click", () => removeLogo());

    qs("#btnAddRegiao")?.addEventListener("click", () => {
      regioesState.push({ nome: "", prefixos: [] });
      renderRegioes();
      onFormChanged();
    });

    qs("#regioesList")?.addEventListener("click", (ev) => {
      const rmReg = ev.target.closest(".btn-rm-regiao");
      const addPref = ev.target.closest(".btn-add-prefix");
      const rmPref = ev.target.closest(".btn-rm-prefix");
      if (rmReg) {
        const idx = Number(rmReg.getAttribute("data-idx"));
        regioesState.splice(idx, 1);
        renderRegioes();
        onFormChanged();
        return;
      }
      if (addPref) {
        const idx = Number(addPref.getAttribute("data-idx"));
        const input = qs(`.regiao-prefix-input[data-idx="${idx}"]`);
        const raw = normalizePrefixo(input?.value);
        if (raw.length < 2) {
          toast("Prefixo deve ter ao menos 2 dígitos.", false);
          return;
        }
        if (!regioesState[idx]) return;
        if (!regioesState[idx].prefixos.includes(raw)) {
          regioesState[idx].prefixos.push(raw);
        }
        if (input) input.value = "";
        renderRegioes();
        onFormChanged();
        return;
      }
      if (rmPref) {
        const idx = Number(rmPref.getAttribute("data-idx"));
        const pref = rmPref.getAttribute("data-prefix") || "";
        if (regioesState[idx]) {
          regioesState[idx].prefixos = regioesState[idx].prefixos.filter((p) => p !== pref);
          renderRegioes();
          onFormChanged();
        }
      }
    });

    qs("#regioesList")?.addEventListener("input", (ev) => {
      const nomeEl = ev.target.closest(".regiao-nome");
      if (!nomeEl) return;
      const idx = Number(nomeEl.getAttribute("data-idx"));
      if (regioesState[idx]) {
        regioesState[idx].nome = nomeEl.value;
        syncHiddenPrefixos();
        onFormChanged();
      }
    });

    qs("#regioesList")?.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter") return;
      const input = ev.target.closest(".regiao-prefix-input");
      if (!input) return;
      ev.preventDefault();
      const idx = input.getAttribute("data-idx");
      qs(`.btn-add-prefix[data-idx="${idx}"]`)?.click();
    });

    qs("#cepTesteCobertura")?.addEventListener("input", (ev) => {
      const d = digitsOnly(ev.target.value).slice(0, 8);
      ev.target.value = d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d;
    });

    qs("#btnTestarCep")?.addEventListener("click", () => {
      const el = qs("#cepTesteResultado");
      const cep = qs("#cepTesteCobertura")?.value || "";
      const r = matchCepLocal(cep);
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

    window.addEventListener("beforeunload", (e) => {
      if (!isDirty()) return;
      e.preventDefault();
      e.returnValue = "";
    });
    document.addEventListener(
      "click",
      (ev) => {
        const a = ev.target.closest && ev.target.closest("a[href]");
        if (!a || !isDirty()) return;
        const href = a.getAttribute("href") || "";
        if (!href || href.startsWith("#") || href.toLowerCase().startsWith("javascript:")) return;
        if (a.target === "_blank" || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return;
        ev.preventDefault();
        ev.stopPropagation();
        confirmLeave().then((ok) => {
          if (ok) window.location.href = a.href;
        });
      },
      true
    );
    qs("#mapaCoberturaSvg")?.addEventListener("click", async (ev) => {
      const alvo = ev.target.closest(".mapa-regiao");
      if (!alvo) return;
      const codigo = alvo.getAttribute("data-codigo");
      if (!codigo) return;
      const marcado = alvo.classList.contains("is-on");
      const msg = qs("#mapaCoberturaMsg");
      const estavaSujo = isDirty();
      try {
        let data;
        if (marcado) {
          const extras = (alvo.getAttribute("data-manuais") || "").trim();
          let confirmar = false;
          if (extras) {
            confirmar = window.confirm(
              "Esta região tem prefixo cadastrado à mão. OK remove também esses prefixos. Cancelar retira só os prefixos do mapa."
            );
          }
          data = await http(`${API_URL}/cobertura-mapa/desmarcar`, {
            method: "POST",
            body: JSON.stringify({ codigo, confirmar_manuais: confirmar }),
          });
        } else {
          data = await http(`${API_URL}/cobertura-mapa/marcar`, {
            method: "POST",
            body: JSON.stringify({ codigo }),
          });
        }
        if (data?.cobertura) setRegioesFromApi(data.cobertura);
        renderMapaCobertura(data?.regioes || []);
        if (msg) {
          const mantidos = data?.prefixos_manuais_mantidos || [];
          msg.textContent = mantidos.length
            ? `Prefixos manuais mantidos: ${mantidos.join(", ")}.`
            : "Cobertura atualizada pelo mapa.";
        }
        if (!estavaSujo) markClean();
        else renderDirty();
      } catch (err) {
        toast(err.message || "Não foi possível atualizar o mapa.", false);
      }
    });

    load().catch((e) => toast(e.message || "Falha ao carregar.", false));
  });

  let mapaRegioes = [];

  function renderMapaCobertura(regioes) {
    mapaRegioes = Array.isArray(regioes) ? regioes : [];
    const svg = qs("#mapaCoberturaSvg");
    if (!svg) return;
    svg.innerHTML = "";
    mapaRegioes.forEach((reg) => {
      const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", String(reg.svg_x || 0));
      rect.setAttribute("y", String(reg.svg_y || 0));
      rect.setAttribute("width", String(reg.svg_w || 40));
      rect.setAttribute("height", String(reg.svg_h || 28));
      rect.setAttribute("rx", "4");
      rect.setAttribute("class", "mapa-regiao " + (reg.marcado ? "is-on" : "is-off"));
      rect.setAttribute("data-codigo", reg.codigo || "");
      const nomeReg = String(reg.nome || "");
      const cat = new Set((reg.prefixos || []).map((p) => String(p)));
      const atual = (regioesState || []).find((r) => String(r.nome || "") === nomeReg);
      const extras = ((atual && atual.prefixos) || []).filter((p) => p && !cat.has(p));
      if (extras.length) rect.setAttribute("data-manuais", extras.join(","));
      rect.setAttribute("tabindex", "0");
      rect.setAttribute("role", "button");
      rect.setAttribute("aria-pressed", reg.marcado ? "true" : "false");
      rect.setAttribute("aria-label", `${reg.nome}${reg.marcado ? ", atendida" : ", fora da cobertura"}`);
      const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
      title.textContent = `${reg.nome} (${(reg.prefixos || []).join(", ")})`;
      rect.appendChild(title);
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("class", "mapa-label");
      label.setAttribute("x", String((reg.svg_x || 0) + 4));
      label.setAttribute("y", String((reg.svg_y || 0) + 16));
      label.textContent = String(reg.nome || "").slice(0, 16);
      g.appendChild(rect);
      g.appendChild(label);
      svg.appendChild(g);
    });
  }

  async function carregarMapaCobertura() {
    try {
      const data = await http(`${API_URL}/cobertura-mapa`);
      renderMapaCobertura(data?.regioes || []);
      const msg = qs("#mapaCoberturaMsg");
      if (msg) msg.textContent = "";
    } catch (err) {
      const msg = qs("#mapaCoberturaMsg");
      if (msg) msg.textContent = err.message || "Mapa indisponível.";
    }
  }
})();

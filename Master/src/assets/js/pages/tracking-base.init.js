// tracking-base.init.js
// =======================================================
// CRUD de Bases de Preço
// =======================================================

(function () {
  "use strict";

  const API_URL = window.getTrackApiUrl();
  const API_BASES = `${API_URL}/base/`;
  const API_OWNER_ME = `${API_URL}/owner/me`;

  const qs = (s) => document.querySelector(s);
  const qsa = (s) => Array.from(document.querySelectorAll(s));

  const toast = (msg, ok = true) => {
    const el = document.createElement("div");
    el.className = `toast align-items-center text-bg-${ok ? "primary" : "danger"} border-0 position-fixed bottom-0 end-0 m-3`;
    el.innerHTML = `<div class="d-flex">
        <div class="toast-body">${msg}</div>
        <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
      </div>`;
    el.style.zIndex = 1080;
    document.body.appendChild(el);
    const t = new bootstrap.Toast(el, { delay: 2500 });
    t.show();
    setTimeout(() => el.remove(), 3000);
  };

  const onlyDigits = (s) => (s || "").replace(/\D/g, "");

  // CEP & CNPJ helpers reaproveitando padrão das outras telas
  function maskCep(value) {
    const digits = (value || "").replace(/\D/g, "").slice(0, 8);
    if (digits.length > 5) {
      return digits.replace(/(\d{5})(\d{0,3})/, "$1-$2");
    }
    return digits;
  }

  function maskCnpj(value) {
    const digits = (value || "").replace(/\D/g, "").slice(0, 14);
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return digits.replace(/(\d{2})(\d+)/, "$1.$2");
    if (digits.length <= 8) return digits.replace(/(\d{2})(\d{3})(\d+)/, "$1.$2.$3");
    if (digits.length <= 12) return digits.replace(/(\d{2})(\d{3})(\d{3})(\d+)/, "$1.$2.$3/$4");
    return digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2}).*/, "$1.$2.$3/$4-$5");
  }

  async function lookupCep(cepRaw) {
    const cep = (cepRaw || "").replace(/\D/g, "");
    if (cep.length !== 8) throw new Error("CEP inválido");
    const r = await fetch(`${API_URL}/cep/${cep}`, { credentials: "include" });
    if (r.ok) return r.json();
    // Se o proxy falhou (ex.: 502 no Render), tenta ViaCEP direto
    if (r.status >= 500) {
      const direct = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      if (direct.ok) {
        const data = await direct.json();
        if (data && !data.erro) return data;
      }
    }
    const err = await r.json().catch(() => ({}));
    throw new Error(err.detail || "Falha ao consultar CEP");
  }

  function parseMoeda(valorRaw = "") {
    if (typeof valorRaw === "number") return valorRaw;
    const clean = valorRaw.replace(/[R$\s.]/g, "").replace(",", ".");
    const num = parseFloat(clean);
    return isNaN(num) ? 0 : num;
  }

  function normalizeNome(nomeRaw = "") {
  return nomeRaw.replace(/\s+/g, " ").trim().toUpperCase();
}


 // =======================================================
// API Helpers
// =======================================================
async function http(url, options = {}) {
  const opts = {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options
  };

  const r = await fetch(url, opts);

    if (!r.ok) {
      let errText = "";
      try {
        errText = await r.text();
      } catch (e) {}
      try {
        const j = JSON.parse(errText);
        if (typeof j.detail === "string") errText = j.detail;
        else if (j.detail && typeof j.detail.message === "string") errText = j.detail.message;
      } catch (e) {}
      const err = new Error(errText || r.statusText);
      err.status = r.status;
      throw err;
    }

  // Se houver JSON, retorna JSON
  try {
    return await r.json();
  } catch {
    return null;
  }
}

// =======================================================
// API: Lista de Bases (obedece toggle "Somente ativos")
// =======================================================
async function apiList() {
  const ativoOn = qs("#toggleAtivos")?.checked;

  // ✔ ligado = ativos
  // ✔ desligado = inativos (não "todos")
  const status = ativoOn ? "ativo" : "inativo";

  return http(`${API_BASES}?status=${status}`);
}

// =======================================================
// API: Get Base por ID
// =======================================================
async function apiGet(id) {
  return http(`${API_BASES}${encodeURIComponent(id)}`);
}

// =======================================================
// API: Criar Base
// (inclui suporte para status 409 — duplicidade)
// =======================================================
async function apiCreate(payload) {
  try {
    return await http(API_BASES, {
      method: "POST",
      body: JSON.stringify(payload)
    });
  } catch (err) {
    if (err.status === 409) {
      toast(typeof window.ownerTerm === "function" ? window.ownerTerm("ja_existe_nome") : "Já existe uma base com esse nome nesta sub-base.", false);
      throw err;
    }
    throw err;
  }
}

// =======================================================
// API: Atualizar Base (PATCH)
// =======================================================
async function apiUpdate(id, payload) {
  try {
    return await http(`${API_BASES}${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload)
    });
  } catch (err) {
    if (err.status === 409) {
      toast(typeof window.ownerTerm === "function" ? window.ownerTerm("ja_existe_nome") : "Já existe uma base com esse nome nesta sub-base.", false);
      throw err;
    }
    throw err;
  }
}

// =======================================================
// API: Delete Base
// =======================================================
async function apiDelete(id) {
  return http(`${API_BASES}${encodeURIComponent(id)}`, {
    method: "DELETE"
  });
}


  const LOGO_CANAL = {
    ml: "assets/images/canais/mercado-livre.png",
    shopee: "assets/images/canais/shopee.png",
  };

  function rotuloCanal(canal, autenticado) {
    if (canal === "shopee") return autenticado ? "Shopee autenticada" : "Shopee pendente";
    return autenticado ? "Mercado Livre autenticado" : "Mercado Livre pendente";
  }

  function htmlLogoCanal(canal, autenticado, classe) {
    const titulo = rotuloCanal(canal, autenticado);
    return `<span class="canal-status" title="${titulo}">
      <img class="${classe}" src="${LOGO_CANAL[canal]}" alt="${titulo}">
      <span class="visually-hidden">${titulo}</span>
    </span>`;
  }

  // =======================================================
  // Renderização da Tabela
  // =======================================================
  function buildRow(b) {
    const ativoChecked = b.ativo ? "checked" : "";
    const id = b.id_base || b.id;
    const mlContas = Array.isArray(b.ml_contas) ? b.ml_contas : [];
    const mlNomes = mlContas.map(c => escapeHtmlPortal(c.nickname || String(c.user_id_ml || ""))).join(", ");
    const mlHtml = mlContas.length
      ? `<div class="small text-muted d-flex align-items-center gap-1">${htmlLogoCanal("ml", true, "canal-logo-lista")} ${mlNomes} · <a href="tracking-autenticacao.html">Gerenciar em Autenticação</a></div>`
      : "";
    const shopeeContas = Array.isArray(b.shopee_contas) ? b.shopee_contas : [];
    const shopeeNomes = shopeeContas.map(c => escapeHtmlPortal(c.shop_name || String(c.shop_id || ""))).join(", ");
    const shopeeHtml = shopeeContas.length
      ? `<div class="small text-muted d-flex align-items-center gap-1">${htmlLogoCanal("shopee", true, "canal-logo-lista")} ${shopeeNomes} · <a href="tracking-autenticacao.html">Gerenciar em Autenticação</a></div>`
      : "";
    const entregaHtml = b.entrega_pedidos
      ? `<div class="small text-muted">Entrega pedidos nossos</div>`
      : "";
    const seloCobranca = seloCobrancaCliente(b);
    const precoPendente = Number(b.ml || 0) === 0 && Number(b.shopee || 0) === 0 && Number(b.avulso || 0) === 0;
    const precoHtml = precoPendente ? `<div class="small">Preço pendente</div>` : "";
    return `
      <tr class="row-selectable" data-id="${id}">
        <td class="text-center"><input class="form-check-input sel-row" type="radio" name="sel-base" value="${id}"></td>
        <td>${b.base || ("#" + id)}${seloCobranca}${precoHtml}${entregaHtml}${mlHtml}${shopeeHtml}</td>
        <td class="text-end">R$ ${Number(b.ml).toFixed(2).replace(".", ",")}</td>
        <td class="text-end">R$ ${Number(b.shopee).toFixed(2).replace(".", ",")}</td>
        <td class="text-end">R$ ${Number(b.avulso).toFixed(2).replace(".", ",")}</td>
        <td class="text-center"><input type="checkbox" class="form-check-input" ${ativoChecked} disabled></td>
      </tr>
    `;
  }

  function renderTable(data) {
    const tbody = qs("#tbody-bases");
    if (!tbody) return;
    tbody.innerHTML = "";
    if (!data || !data.length) {
      qs("#empty")?.classList.remove("d-none");
      return;
    }
    qs("#empty")?.classList.add("d-none");
    tbody.innerHTML = data.map(buildRow).join("");
  }

  // =======================================================
  // Estado
  // =======================================================
  let DATA_CACHE = [];
  let LISTA_BRUTA = [];
  let SELECTED_ID = null;
  let OWNER_INFO = null;
  let CURRENT_PAGE = 1;
  let PER_PAGE = 10;
  const FILTROS_LISTA = {
    preco: "",
    autenticacao: "",
    canal: "",
    entrega: "",
    periodo: "",
  };
  const formModal = new bootstrap.Modal("#oc-form");

  async function carregarOwnerInfo() {
    try {
      const owner = await http(API_OWNER_ME);
      OWNER_INFO = owner || null;
    } catch (err) {
      OWNER_INFO = null;
    }
    atualizarCardConviteAuto();
    if (isOwnerTipoBase()) carregarConviteAuto();
  }

  function preencherFormSellerDados(seller) {
    if (!seller) return;
    const setVal = (id, v) => {
      const el = qs(id);
      if (el && v != null) el.value = v || "";
    };
    setVal("#sellerCnpj", seller.cnpj ? maskCnpj(seller.cnpj) : "");
    if (window.PixChave) {
      PixChave.preencher(qs("#sellerPixTipo"), qs("#sellerPix"), seller.chave_pix_tipo, seller.chave_pix);
    } else {
      setVal("#sellerPix", seller.chave_pix || "");
    }
    setVal("#sellerCep", seller.cep ? maskCep(seller.cep) : "");
    setVal("#sellerRua", seller.rua || "");
    setVal("#sellerNumero", seller.numero || "");
    setVal("#sellerComplemento", seller.complemento || "");
    setVal("#sellerBairro", seller.bairro || "");
    setVal("#sellerCidade", seller.cidade || "");
    setVal("#sellerEstado", seller.estado || "");
  }

  let sellerDadosSeq = 0;

  async function carregarSellerDados(baseId = null) {
    if (!OWNER_INFO || !OWNER_INFO.id_owner) return;
    if (baseId == null) return;
    const seq = ++sellerDadosSeq;
    try {
      const url = `${API_URL}/owner/${encodeURIComponent(OWNER_INFO.id_owner)}/seller-dados?base_id=${encodeURIComponent(baseId)}`;
      const seller = await http(url);
      if (seq !== sellerDadosSeq || !seller) return;
      preencherFormSellerDados(seller);
    } catch (err) {
      // se 404 ou outro erro, apenas não preenche
    }
  }

  const PERIODOS_FECHAMENTO = ["semanal", "quinzenal", "mensal"];

  function codigoPeriodoFechamento(codigo) {
    const valor = String(codigo || "").trim().toLowerCase();
    return PERIODOS_FECHAMENTO.includes(valor) ? valor : "";
  }

  function rotuloPeriodoFechamento(codigo) {
    return { semanal: "Semanal", quinzenal: "Quinzenal", mensal: "Mensal" }[codigoPeriodoFechamento(codigo)] || "Nenhum";
  }

  function aplicarPeriodoFechamento(codigo) {
    const select = qs("#periodoFechamento");
    if (!select || select.dataset.tocado === "1") return;
    const valor = codigoPeriodoFechamento(codigo);
    select.dataset.carregado = valor;
    select.value = valor;
    Array.from(select.options).forEach((op) => { op.selected = op.value === valor; });
  }

  function periodoFechamentoDoFormulario() {
    const select = qs("#periodoFechamento");
    if (!select) return null;
    const codigo = select.dataset.tocado === "1" ? select.dataset.escolhido : select.value;
    return codigoPeriodoFechamento(codigo) || null;
  }

  function periodoFechamentoSelecionado() {
    const id = SELECTED_ID ? Number(SELECTED_ID) : null;
    const row = DATA_CACHE.find((b) => (b.id_base || b.id) === id);
    return row?.periodo_fechamento || "";
  }

  function showSellerDetailEmpty(message) {
    const wrap = qs("#seller-detail");
    if (!wrap) return;
    wrap.classList.remove("d-none");
    const empty = qs("#seller-detail-empty");
    const content = qs("#seller-detail-content");
    if (empty) {
      empty.classList.remove("d-none");
      if (typeof message === "string" && message.trim()) {
        empty.textContent = message;
      } else {
        empty.textContent = typeof window.ownerTerm === "function"
          ? window.ownerTerm("selecione_detalhe")
          : "Selecione uma Base na lista acima para ver os detalhes de CNPJ e endereço.";
      }
    }
    if (content) content.classList.add("d-none");
    const nomeEl = qs("#seller-detail-nome");
    if (nomeEl) nomeEl.textContent = "";
  }

  function renderSellerDetail(seller) {
    const wrap = qs("#seller-detail");
    if (!wrap) return;
    const empty = qs("#seller-detail-empty");
    const content = qs("#seller-detail-content");

    const nomeBase = (() => {
      const id = SELECTED_ID ? Number(SELECTED_ID) : null;
      const row = DATA_CACHE.find(b => (b.id_base || b.id) === id);
      return row?.base || "";
    })();

    const setText = (id, value) => {
      const el = qs(id);
      if (el) el.textContent = value || "—";
    };

    const endereco = [seller.rua, seller.numero, seller.complemento].filter(Boolean).join(", ");
    const cidadeUf = [seller.cidade, seller.estado].filter(Boolean).join(" / ");

    const cnpjFormatado = maskCnpj(seller.cnpj || "");
    setText("#s-cnpj", cnpjFormatado);
    setText("#s-pix", window.PixChave ? PixChave.exibir(seller.chave_pix_tipo, seller.chave_pix) : seller.chave_pix);
    setText("#s-periodo", rotuloPeriodoFechamento(periodoFechamentoSelecionado()));
    setText("#s-cep", seller.cep);
    setText("#s-endereco", endereco);
    setText("#s-cidade-uf", cidadeUf);

    const nomeEl = qs("#seller-detail-nome");
    if (nomeEl) nomeEl.textContent = nomeBase ? `(${nomeBase})` : "";

    wrap.classList.remove("d-none");
    if (empty) empty.classList.add("d-none");
    if (content) content.classList.remove("d-none");
    atualizarVisibilidadePortalSeller();
    if (isOwnerTipoBase()) {
      loadPortalAcesso();
      carregarConviteSeller();
    }
  }

  async function loadSellerDetail() {
    if (!OWNER_INFO || !OWNER_INFO.id_owner || !SELECTED_ID) {
      showSellerDetailEmpty();
      return;
    }
    const idPedido = String(SELECTED_ID);
    try {
      const seller = await http(
        `${API_URL}/owner/${encodeURIComponent(OWNER_INFO.id_owner)}/seller-dados?base_id=${encodeURIComponent(idPedido)}`
      );
      if (String(SELECTED_ID || "") !== idPedido) return;
      if (!seller) {
        renderSellerDetail({});
        return;
      }
      renderSellerDetail(seller);
    } catch (err) {
      if (String(SELECTED_ID || "") !== idPedido) return;
      if (err && err.status === 404) {
        renderSellerDetail({});
        return;
      }
      showSellerDetailEmpty(typeof window.ownerTerm === "function" ? window.ownerTerm("sem_dados_detalhe") : "Não há dados de CNPJ e endereço cadastrados para a Base selecionada.");
    }
  }

  // =======================================================
  // CRUD Actions
  // =======================================================
  function getPagedData() {
    const total = DATA_CACHE.length;
    if (total === 0) {
      return { pageItems: [], start: 0, end: 0, total: 0, totalPages: 1 };
    }
    const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
    if (CURRENT_PAGE > totalPages) CURRENT_PAGE = totalPages;
    const startIndex = (CURRENT_PAGE - 1) * PER_PAGE;
    const endIndex = Math.min(startIndex + PER_PAGE, total);
    return {
      pageItems: DATA_CACHE.slice(startIndex, endIndex),
      start: startIndex + 1,
      end: endIndex,
      total,
      totalPages,
    };
  }

  function renderPage() {
    const { pageItems, start, end, total, totalPages } = getPagedData();
    renderTable(pageItems);

    const empty = qs("#empty");
    if (empty) {
      if (total === 0) empty.classList.remove("d-none");
      else empty.classList.add("d-none");
    }

    const pageInfo = qs("#page-info");
    if (pageInfo) {
      if (total === 0) pageInfo.textContent = "Nenhum item";
      else pageInfo.textContent = `Exibindo ${start} a ${end} de ${total}`;
    }

    const pgPrev = qs("#pg-prev");
    const pgNext = qs("#pg-next");
    const pgNumbers = qs("#pg-numbers");

    if (pgPrev) {
      pgPrev.classList.toggle("disabled", CURRENT_PAGE <= 1 || totalPages <= 1);
    }
    if (pgNext) {
      pgNext.classList.toggle("disabled", CURRENT_PAGE >= totalPages || totalPages <= 1);
    }

    if (pgNumbers) {
      if (totalPages <= 1) {
        pgNumbers.innerHTML = "";
      } else {
        let html = "";
        for (let p = 1; p <= totalPages; p++) {
          const active = p === CURRENT_PAGE ? " active" : "";
          html += `<li class="page-item${active}" data-page="${p}"><a class="page-link" href="#">${p}</a></li>`;
        }
        pgNumbers.innerHTML = html;
      }
    }

    if (!SELECTED_ID) return;
    const visivel = pageItems.some((b) => String(b.id_base || b.id) === String(SELECTED_ID));
    if (!visivel) {
      limparSelecaoCliente();
      return;
    }
    const tr = qs(`#tbody-bases tr[data-id="${SELECTED_ID}"]`);
    if (tr) {
      tr.classList.add("table-active");
      const radio = tr.querySelector("input.sel-row");
      if (radio) radio.checked = true;
    }
  }

  function idClienteLista(b) {
    return String(b?.id_base || b?.id || "");
  }

  function nomeClienteLista(b) {
    return String(b?.base || (b?.id_base != null ? "#" + b.id_base : ""));
  }

  function precoPendenteCliente(b) {
    return Number(b?.ml || 0) === 0 && Number(b?.shopee || 0) === 0 && Number(b?.avulso || 0) === 0;
  }

  function clienteTemCanal(b, canal) {
    if (canal === "ml") return Array.isArray(b?.ml_contas) && b.ml_contas.length > 0;
    if (canal === "shopee") return Array.isArray(b?.shopee_contas) && b.shopee_contas.length > 0;
    return false;
  }

  function passaTipoCliente(b) {
    if (clientesModoAtual() !== "ambos") return true;
    const tipo = qs("#filtroTipo")?.value || "";
    if (tipo === "sellers") return clienteEhSellerCobranca(b);
    if (tipo === "bases") return !clienteEhSellerCobranca(b);
    return true;
  }

  function passaFiltrosSecundarios(b) {
    if (FILTROS_LISTA.preco === "pendente" && !precoPendenteCliente(b)) return false;
    if (FILTROS_LISTA.preco === "com_preco" && precoPendenteCliente(b)) return false;
    if (FILTROS_LISTA.autenticacao === "autenticado" && !b.tem_autenticacao) return false;
    if (FILTROS_LISTA.autenticacao === "sem" && b.tem_autenticacao) return false;
    if (FILTROS_LISTA.canal === "ml" && !clienteTemCanal(b, "ml")) return false;
    if (FILTROS_LISTA.canal === "shopee" && !clienteTemCanal(b, "shopee")) return false;
    if (FILTROS_LISTA.canal === "nenhum" && (clienteTemCanal(b, "ml") || clienteTemCanal(b, "shopee"))) return false;
    if (clientesModoAtual() !== "sellers") {
      if (FILTROS_LISTA.entrega === "sim" && !b.entrega_pedidos) return false;
      if (FILTROS_LISTA.entrega === "nao" && b.entrega_pedidos) return false;
    }
    if (FILTROS_LISTA.periodo) {
      const periodo = String(b.periodo_fechamento || "").toLowerCase();
      if (FILTROS_LISTA.periodo === "nenhum") {
        if (periodo) return false;
      } else if (periodo !== FILTROS_LISTA.periodo) return false;
    }
    return true;
  }

  function listaParaSelectCliente() {
    return LISTA_BRUTA
      .filter((b) => passaTipoCliente(b) && passaFiltrosSecundarios(b))
      .slice()
      .sort((a, b) => nomeClienteLista(a).localeCompare(nomeClienteLista(b), "pt-BR"));
  }

  function atualizarSelectCliente() {
    const sel = qs("#filtroCliente");
    if (!sel) return;
    const atual = sel.value;
    const itens = listaParaSelectCliente();
    sel.innerHTML = `<option value="">Todos</option>` + itens.map((b) => {
      const id = escapeHtmlPortal(idClienteLista(b));
      const nome = escapeHtmlPortal(nomeClienteLista(b) || ("#" + idClienteLista(b)));
      return `<option value="${id}">${nome}</option>`;
    }).join("");
    sel.value = atual && itens.some((b) => idClienteLista(b) === atual) ? atual : "";
  }

  function atualizarVisibilidadeFiltrosLista() {
    const modo = clientesModoAtual();
    qs("#wrapFiltroTipo")?.classList.toggle("d-none", modo !== "ambos");
    qs("#wrapFltEntrega")?.classList.toggle("d-none", modo === "sellers");
    if (modo !== "ambos" && qs("#filtroTipo")) qs("#filtroTipo").value = "";
    if (modo === "sellers") FILTROS_LISTA.entrega = "";
  }

  function sincronizarPainelFiltros() {
    if (qs("#flt-preco")) qs("#flt-preco").value = FILTROS_LISTA.preco;
    if (qs("#flt-autenticacao")) qs("#flt-autenticacao").value = FILTROS_LISTA.autenticacao;
    if (qs("#flt-canal")) qs("#flt-canal").value = FILTROS_LISTA.canal;
    if (qs("#flt-entrega")) qs("#flt-entrega").value = FILTROS_LISTA.entrega;
    if (qs("#flt-periodo")) qs("#flt-periodo").value = FILTROS_LISTA.periodo;
  }

  function lerPainelFiltros() {
    FILTROS_LISTA.preco = qs("#flt-preco")?.value || "";
    FILTROS_LISTA.autenticacao = qs("#flt-autenticacao")?.value || "";
    FILTROS_LISTA.canal = qs("#flt-canal")?.value || "";
    FILTROS_LISTA.entrega = clientesModoAtual() === "sellers" ? "" : (qs("#flt-entrega")?.value || "");
    FILTROS_LISTA.periodo = qs("#flt-periodo")?.value || "";
  }

  function atualizarContadorFiltrosLista() {
    const badge = qs("#filtrosContador");
    if (!badge) return;
    let n = 0;
    if (FILTROS_LISTA.preco) n += 1;
    if (FILTROS_LISTA.autenticacao) n += 1;
    if (FILTROS_LISTA.canal) n += 1;
    if (clientesModoAtual() !== "sellers" && FILTROS_LISTA.entrega) n += 1;
    if (FILTROS_LISTA.periodo) n += 1;
    badge.textContent = String(n);
    badge.classList.toggle("d-none", n === 0);
  }

  function fecharDropdownFiltrosLista() {
    const btn = qs("#btnFiltrosIcon");
    if (typeof bootstrap !== "undefined" && btn) bootstrap.Dropdown.getInstance(btn)?.hide();
  }

  function aplicarFiltrosLista({ resetPage = true, limparSelecao = false } = {}) {
    atualizarVisibilidadeFiltrosLista();
    atualizarSelectCliente();
    const term = (qs("#search")?.value || "").toLowerCase();
    const clienteId = qs("#filtroCliente")?.value || "";
    DATA_CACHE = LISTA_BRUTA.filter((b) => {
      if (!passaTipoCliente(b) || !passaFiltrosSecundarios(b)) return false;
      if (clienteId && idClienteLista(b) !== clienteId) return false;
      const nome = nomeClienteLista(b).toLowerCase();
      return nome.includes(term);
    });
    if (resetPage) CURRENT_PAGE = 1;
    atualizarContadorFiltrosLista();
    if (limparSelecao) {
      limparSelecaoCliente();
    } else if (SELECTED_ID && !DATA_CACHE.some((b) => idClienteLista(b) === String(SELECTED_ID))) {
      limparSelecaoCliente();
    }
    renderPage();
  }

  async function listarBases() {
    try {
      const data = await apiList();
      LISTA_BRUTA = Array.isArray(data) ? data : [];
      aplicarFiltrosLista({ limparSelecao: true });
    } catch (err) {
      console.error(err);
      toast(typeof window.ownerTerm === "function" ? window.ownerTerm("falha_carregar_bases") : "Falha ao carregar bases.", false);
    }
  }

  function openForm(modo, data = null) {
    const form = qs("#formBase");
    form.reset();
    form.classList.remove("was-validated");
    qs("#ocLabel").textContent = modo === "edit"
      ? (typeof window.ownerTerm === "function" ? window.ownerTerm("editar_base") : "Editar Base")
      : (typeof window.ownerTerm === "function" ? window.ownerTerm("nova_base") : "Nova Base");

    qs("#baseId").value = data?.id_base || "";
    qs("#base").value = data?.base || "";
    qs("#flex").value = data ? `R$ ${Number(data.ml).toFixed(2).replace(".", ",")}` : "";
    qs("#shopee").value = data ? `R$ ${Number(data.shopee).toFixed(2).replace(".", ",")}` : "";
    qs("#avulso").value = data ? `R$ ${Number(data.avulso).toFixed(2).replace(".", ",")}` : "";
    qs("#ativo").checked = data != null ? !!data.ativo : true;
    const dias = new Set(data?.dias_coleta || [1, 2, 3, 4, 5, 6]);
    qsa(".dia-coleta").forEach((el) => { el.checked = dias.has(Number(el.value)); });
    qs("#agendaConfirmada").checked = !!data?.agenda_coleta_confirmada;
    const chave = Array.from(dias).sort((a, b) => a - b).join(",");
    qs("#agendaPreset").value = ["1,2,3,4,5", "1,2,3,4,5,6"].includes(chave) ? chave : "custom";
    if (window.PixChave) PixChave.limpar(qs("#sellerPixTipo"), qs("#sellerPix"), "#sellerPixErro");
    else if (qs("#sellerPix")) qs("#sellerPix").value = "";
    const periodoSelect = qs("#periodoFechamento");
    if (periodoSelect) {
      delete periodoSelect.dataset.tocado;
      delete periodoSelect.dataset.escolhido;
    }
    aplicarPeriodoFechamento(data?.periodo_fechamento);

    if (qs("#entregaPedidos")) qs("#entregaPedidos").checked = !!data?.entrega_pedidos;
    if (qs("#cobrancaSeller")) qs("#cobrancaSeller").checked = clienteEhSellerCobranca(data);
    limparPrecoPagarForm();
    atualizarBlocoCobrancaSeller(data);
    atualizarBlocoEntregaPedidos(data);
    if (data?.id_base && data?.entrega_pedidos && podeMarcarEntregaPedidos(data)) {
      carregarPrecoPagar(data.id_base);
    }

    atualizarAjudaCamposSeller();
    formModal.show();
  }

  function ownerTipoAtual() {
    return (
      OWNER_INFO?.tipo_owner ||
      window.TIPO_OWNER ||
      "subbase"
    ).toLowerCase();
  }

  function clientesModoAtual() {
    const modo = (
      OWNER_INFO?.clientes_modo ||
      window.CLIENTES_MODO ||
      (ownerTipoAtual() === "base" ? "sellers" : "bases")
    ).toLowerCase();
    if (ownerTipoAtual() === "base") return "sellers";
    if (modo === "sellers" || modo === "ambos") return modo;
    return "bases";
  }

  function isOwnerTipoBase() {
    const modo = clientesModoAtual();
    return modo === "sellers" || modo === "ambos";
  }

  function limparSelecaoCliente() {
    SELECTED_ID = null;
    PORTAL_ACCESS = null;
    CONVITE_SELLER = null;
    if (qs("#btnHeaderEdit")) qs("#btnHeaderEdit").disabled = true;
    if (qs("#btnHeaderDel")) qs("#btnHeaderDel").disabled = true;
    showSellerDetailEmpty();
    atualizarAcoesSellerSelecionado();
  }

  function atualizarAcoesSellerSelecionado() {
    const temSeller = !!SELECTED_ID && isOwnerTipoBase();
    const btnGerarSeller = qs("#btnGerarConviteSeller");
    const btnPortal = qs("#btnGrupoPortalSeller");
    if (btnGerarSeller) btnGerarSeller.disabled = !temSeller;
    if (btnPortal) btnPortal.disabled = !temSeller;
    if (!temSeller) {
      qs("#btnCopiarConviteSeller")?.classList.add("d-none");
      qs("#btnRevogarConviteSeller")?.classList.add("d-none");
      qs("#conviteSellerLinkWrap")?.classList.add("d-none");
      const statusConvite = qs("#conviteSellerStatus");
      if (statusConvite) statusConvite.textContent = "Selecione um seller para gerar o link.";
      const canaisConvite = qs("#conviteSellerCanais");
      if (canaisConvite) canaisConvite.textContent = "Selecione um seller para ver os canais autenticados.";
      const statusPortal = qs("#portal-seller-status");
      if (statusPortal) statusPortal.textContent = "Selecione um seller.";
    }
  }

  function atualizarVisibilidadePortalSeller() {
    const mostra = isOwnerTipoBase();
    qs("#grupoConviteSeller")?.classList.toggle("d-none", !mostra);
    qs("#grupoPortalSeller")?.classList.toggle("d-none", !mostra);
    atualizarAcoesSellerSelecionado();
  }

  function atualizarAjudaCamposSeller() {
    const isSeller = isOwnerTipoBase();
    const cnpjHelp = qs("#sellerCnpjHelp");
    const cepHelp = qs("#sellerCepHelp");
    if (cnpjHelp) {
      cnpjHelp.textContent = "Opcional. Se informar, o CNPJ precisa ser válido.";
    }
    if (cepHelp) {
      cepHelp.textContent = "Opcional. Digite o CEP e saia do campo para preencher o endereço.";
    }
  }

  function clienteEhSellerCobranca(data) {
    if (!data || data.entrega_pedidos) return false;
    return !!(data.cobranca_seller || data.tem_autenticacao);
  }

  function seloCobrancaCliente(b) {
    if (clientesModoAtual() !== "ambos") return "";
    const seller = clienteEhSellerCobranca(b);
    const texto = seller ? "Seller" : "Base";
    const classe = seller ? "bg-primary-subtle text-primary" : "bg-light text-muted";
    return ` <span class="badge ${classe}">${texto}</span>`;
  }

  function podeMarcarEntregaPedidos(data) {
    const modo = clientesModoAtual();
    return (modo === "bases" || modo === "ambos") && !(data && data.tem_autenticacao);
  }

  function atualizarBlocoCobrancaSeller(data) {
    const bloco = qs("#blocoCobrancaSeller");
    const toggle = qs("#cobrancaSeller");
    const help = qs("#cobrancaSellerHelp");
    const mostra = clientesModoAtual() === "ambos";
    if (bloco) bloco.classList.toggle("d-none", !mostra);
    if (!mostra) {
      if (toggle) toggle.checked = false;
      return;
    }
    const entrega = !!qs("#entregaPedidos")?.checked || !!(data && data.entrega_pedidos);
    const autenticado = !!(data && data.tem_autenticacao);
    if (toggle) {
      toggle.disabled = autenticado || entrega;
      if (entrega) toggle.checked = false;
      else if (autenticado) toggle.checked = true;
    }
    if (help) {
      help.textContent = autenticado
        ? "A loja autenticada já conta como seller na cobrança."
        : entrega
          ? "Base que entrega pedidos conta como base na cobrança."
          : "Na cobrança da operação, o volume deste cliente usa o preço de sellers. Autenticar a loja ou usar o convite marca sozinho. Dá para marcar mesmo sem autenticação.";
    }
  }

  function atualizarBlocoEntregaPedidos(data) {
    const bloco = qs("#blocoEntregaPedidos");
    const blocoPreco = qs("#blocoPrecoPagar");
    const toggle = qs("#entregaPedidos");
    const pode = podeMarcarEntregaPedidos(data);
    if (bloco) bloco.classList.toggle("d-none", !pode);
    if (!pode && toggle) toggle.checked = false;
    const ligado = pode && !!toggle?.checked;
    if (blocoPreco) blocoPreco.classList.toggle("d-none", !ligado);
  }

  function formatMoedaInputPagar(valor) {
    if (valor == null || valor === "") return "";
    const n = Number(valor);
    if (!Number.isFinite(n)) return "";
    return `R$ ${n.toFixed(2).replace(".", ",")}`;
  }

  function atualizarBadgePrecoPagar(campo, origem) {
    const el = qs(`#lblPagar${campo}`);
    if (!el) return;
    const proprio = String(origem || "").toLowerCase() === "proprio";
    el.textContent = proprio ? "Preço próprio" : "Padrão";
    el.className = proprio ? "badge bg-warning-subtle text-warning" : "badge bg-light text-muted";
  }

  let PRECO_PAGAR_GLOBAL = { shopee_valor: null, ml_valor: null, avulso_valor: null };

  function limparPrecoPagarForm() {
    PRECO_PAGAR_GLOBAL = { shopee_valor: null, ml_valor: null, avulso_valor: null };
    ["Shopee", "Ml", "Avulso"].forEach((c) => {
      const inp = qs(`#pagar${c}`);
      if (inp) inp.value = "";
      atualizarBadgePrecoPagar(c, "global");
    });
  }

  function aplicarPrecoPagarView(data) {
    const mapa = { Shopee: "shopee_valor", Ml: "ml_valor", Avulso: "avulso_valor" };
    const global = data?.global || {};
    PRECO_PAGAR_GLOBAL = {
      shopee_valor: global.shopee_valor != null ? Number(global.shopee_valor) : null,
      ml_valor: global.ml_valor != null ? Number(global.ml_valor) : null,
      avulso_valor: global.avulso_valor != null ? Number(global.avulso_valor) : null,
    };
    const origem = data?.origem || {};
    const fonte = data?.efetivo || global;
    Object.entries(mapa).forEach(([label, key]) => {
      const inp = qs(`#pagar${label}`);
      if (inp) inp.value = formatMoedaInputPagar(fonte[key]);
      atualizarBadgePrecoPagar(label, origem[key] || "global");
    });
  }

  async function carregarPrecoPagar(idBase) {
    if (!idBase) {
      limparPrecoPagarForm();
      return;
    }
    try {
      const data = await http(`${API_URL}/base-repasse/bases/${encodeURIComponent(idBase)}/preco-pagar`);
      aplicarPrecoPagarView(data);
    } catch (_) {
      limparPrecoPagarForm();
    }
  }

  function valorCanalOuNullSePadrao(inputSel, globalKey) {
    const raw = qs(inputSel)?.value?.trim();
    if (!raw) return null;
    const valor = parseMoeda(raw);
    const padrao = PRECO_PAGAR_GLOBAL[globalKey];
    if (padrao != null && Number(valor) === Number(padrao)) return null;
    return valor;
  }

  async function salvarPrecoPagar(idBase) {
    if (!idBase || !qs("#entregaPedidos")?.checked) return;
    const body = {
      shopee_valor: valorCanalOuNullSePadrao("#pagarShopee", "shopee_valor"),
      ml_valor: valorCanalOuNullSePadrao("#pagarMl", "ml_valor"),
      avulso_valor: valorCanalOuNullSePadrao("#pagarAvulso", "avulso_valor"),
    };
    await http(`${API_URL}/base-repasse/bases/${encodeURIComponent(idBase)}/preco-pagar`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
  }

  function formPayload() {
    const payload = {
      base: normalizeNome(qs("#base").value || ""),
      ml: parseMoeda(qs("#flex").value),
      shopee: parseMoeda(qs("#shopee").value),
      avulso: parseMoeda(qs("#avulso").value),
      ativo: qs("#ativo").checked,
      dias_coleta: qsa(".dia-coleta:checked").map((el) => Number(el.value)),
      agenda_coleta_confirmada: qs("#agendaConfirmada").checked,
      periodo_fechamento: periodoFechamentoDoFormulario(),
    };
    if (podeMarcarEntregaPedidos({ tem_autenticacao: false })) {
      payload.entrega_pedidos = !!qs("#entregaPedidos")?.checked;
    }
    if (clientesModoAtual() === "ambos" && qs("#blocoCobrancaSeller") && !qs("#blocoCobrancaSeller").classList.contains("d-none")) {
      payload.cobranca_seller = !!qs("#cobrancaSeller")?.checked;
    }
    return payload;
  }

  let PORTAL_ACCESS = null;

  function portalSellerUrl() {
    try {
      return new URL("portal-login.html", window.location.href).href;
    } catch (_) {
      const base = String(window.location.href || "").split("?")[0].replace(/[^/]*$/, "");
      return base + "portal-login.html";
    }
  }

  function escapeHtmlPortal(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function textoAcessoPortal(login, senha) {
    const linhas = [
      "Portal do Seller — Rotevo",
      "",
      "Link: " + portalSellerUrl(),
      "Login: " + (login || ""),
    ];
    if (senha) linhas.push("Senha temporária: " + senha);
    linhas.push("", "Entre no link, faça login e troque a senha no primeiro acesso.");
    return linhas.join("\n");
  }

  function copiarTextoPortal(texto, okMsg) {
    const done = () => toast(okMsg || "Dados copiados.");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(texto).then(done).catch(() => {
        toast("Não foi possível copiar. Selecione o texto manualmente.", false);
      });
    }
    const ta = document.createElement("textarea");
    ta.value = texto;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      done();
    } catch (_) {
      toast("Não foi possível copiar. Selecione o texto manualmente.", false);
    }
    ta.remove();
    return Promise.resolve();
  }

  function preencherLinkPortal() {
    const url = portalSellerUrl();
    const a = qs("#portal-seller-url");
    if (!a) return;
    a.href = url;
    a.textContent = url;
  }

  function showPortalSenha(login, senha) {
    const url = portalSellerUrl();
    const texto = textoAcessoPortal(login, senha);
    if (window.Swal) {
      Swal.fire({
        icon: "success",
        title: "Acesso ao portal",
        html:
          `<div class="text-start">` +
          `<p class="mb-2"><strong>Link:</strong> <a href="${escapeHtmlPortal(url)}" target="_blank" rel="noopener">${escapeHtmlPortal(url)}</a></p>` +
          `<p class="mb-2"><strong>Login:</strong> ${escapeHtmlPortal(login || "")}</p>` +
          `<p class="mb-3"><strong>Senha temporária:</strong> ${escapeHtmlPortal(senha || "")}</p>` +
          `<button type="button" class="btn btn-primary w-100" id="btnCopiarAcessoPortal">Copiar link e dados de acesso</button>` +
          `<p class="text-muted small mt-3 mb-0">Cole no WhatsApp ou e-mail do seller. A senha temporária não será exibida de novo.</p>` +
          `</div>`,
        confirmButtonText: "Fechar",
        didOpen: () => {
          document.getElementById("btnCopiarAcessoPortal")?.addEventListener("click", () => {
            copiarTextoPortal(texto, "Link e dados copiados. Cole e envie ao seller.");
          });
        },
      });
      return;
    }
    alert(texto);
  }

  async function loadPortalAcesso() {
    const statusEl = qs("#portal-seller-status");
    const btnLib = qs("#btnPortalLiberar");
    const btnReset = qs("#btnPortalReset");
    const btnOff = qs("#btnPortalDesativar");
    PORTAL_ACCESS = null;
    if (!isOwnerTipoBase()) {
      atualizarVisibilidadePortalSeller();
      return;
    }
    if (!SELECTED_ID || !statusEl) {
      atualizarAcoesSellerSelecionado();
      return;
    }
    try {
      const data = await http(`${API_URL}/portal/acessos?id_base=${encodeURIComponent(SELECTED_ID)}`);
      PORTAL_ACCESS = data;
      const st = data?.status || "sem_acesso";
      if (st === "ativo") {
        statusEl.textContent = `Acesso ativo. Login: ${data.acesso?.login || "—"}.`;
        btnLib?.classList.add("d-none");
        btnReset?.classList.remove("d-none");
        btnOff?.classList.remove("d-none");
      } else if (st === "desativado") {
        statusEl.textContent = "Acesso desativado.";
        btnLib?.classList.add("d-none");
        btnReset?.classList.remove("d-none");
        btnOff?.classList.add("d-none");
      } else {
        statusEl.textContent = "Sem acesso ao portal.";
        btnLib?.classList.remove("d-none");
        btnReset?.classList.add("d-none");
        btnOff?.classList.add("d-none");
      }
    } catch (_) {
      statusEl.textContent = "Portal indisponível para esta operação.";
      btnLib?.classList.add("d-none");
      btnReset?.classList.add("d-none");
      btnOff?.classList.add("d-none");
    }
  }

  // =======================================================
  // Importação via planilha (PRD-002)
  // =======================================================
  let IMPORT_PREVIEW = null;
  let importModal = null;

  function formatMoedaImport(valor) {
    if (valor == null || Number.isNaN(Number(valor))) return "—";
    return "R$ " + Number(valor).toFixed(2).replace(".", ",");
  }

  function escapeHtmlImport(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function setImportStep(step) {
    const file = qs("#import-step-file");
    const preview = qs("#import-step-preview");
    const result = qs("#import-step-result");
    const btnAnalisar = qs("#btnImportAnalisar");
    const btnConfirmar = qs("#btnImportConfirmar");
    const btnVoltar = qs("#btnImportVoltar");

    file?.classList.toggle("d-none", step !== "file");
    preview?.classList.toggle("d-none", step !== "preview");
    result?.classList.toggle("d-none", step !== "result");

    btnAnalisar?.classList.toggle("d-none", step !== "file");
    btnConfirmar?.classList.toggle("d-none", step !== "preview");
    btnVoltar?.classList.toggle("d-none", step !== "preview");

    if (step === "preview") {
      const validas = (IMPORT_PREVIEW?.linhas || []).filter(
        (l) => l.acao === "criar" || l.acao === "atualizar"
      ).length;
      if (btnConfirmar) btnConfirmar.disabled = validas === 0;
    }
  }

  function resetImportModal() {
    IMPORT_PREVIEW = null;
    const input = qs("#importFile");
    if (input) input.value = "";
    const tbody = qs("#import-preview-tbody");
    if (tbody) tbody.innerHTML = "";
    const rtbody = qs("#import-result-tbody");
    if (rtbody) rtbody.innerHTML = "";
    ["imp-criar", "imp-atualizar", "imp-erro", "imp-res-criadas", "imp-res-atualizadas", "imp-res-erros"].forEach((id) => {
      const el = qs("#" + id);
      if (el) el.textContent = "0";
    });
    const btnAnalisar = qs("#btnImportAnalisar");
    const btnConfirmar = qs("#btnImportConfirmar");
    if (btnAnalisar) {
      btnAnalisar.disabled = false;
      btnAnalisar.textContent = "Analisar arquivo";
    }
    if (btnConfirmar) {
      btnConfirmar.disabled = false;
      btnConfirmar.textContent = "Confirmar importação";
    }
    setImportStep("file");
  }

  function openImportModal() {
    if (!importModal) {
      const el = qs("#modalImportBases");
      if (!el) return;
      importModal = new bootstrap.Modal(el);
      el.addEventListener("hidden.bs.modal", () => resetImportModal());
    }
    resetImportModal();
    importModal.show();
  }

  function renderImportPreview(data) {
    IMPORT_PREVIEW = data;
    const resumo = data?.resumo || {};
    const setN = (id, v) => {
      const el = qs("#" + id);
      if (el) el.textContent = String(v ?? 0);
    };
    setN("imp-criar", resumo.criar);
    setN("imp-atualizar", resumo.atualizar);
    setN("imp-erro", resumo.erro);

    const tbody = qs("#import-preview-tbody");
    if (!tbody) return;
    const linhas = data?.linhas || [];
    if (!linhas.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-muted text-center py-3">Nenhuma linha encontrada na planilha.</td></tr>`;
      return;
    }

    tbody.innerHTML = linhas
      .map((l) => {
        const acao = l.acao || "erro";
        let acaoLabel = "Erro";
        let badge = "bg-danger-subtle text-danger";
        if (acao === "criar") {
          acaoLabel = "Criar";
          badge = "bg-success-subtle text-success";
        } else if (acao === "atualizar") {
          acaoLabel = "Atualizar";
          badge = "bg-primary-subtle text-primary";
        }

        let detalhe = l.motivo || "—";
        if (acao === "atualizar" && l.atual) {
          detalhe =
            `Flex ${formatMoedaImport(l.atual.flex)} → ${formatMoedaImport(l.flex)}; ` +
            `Shopee ${formatMoedaImport(l.atual.shopee)} → ${formatMoedaImport(l.shopee)}; ` +
            `Avulso ${formatMoedaImport(l.atual.avulso)} → ${formatMoedaImport(l.avulso)}`;
        } else if (acao === "criar") {
          detalhe = "Nova";
        }

        return (
          `<tr>` +
          `<td>${escapeHtmlImport(l.linha)}</td>` +
          `<td>${escapeHtmlImport(l.base || "—")}</td>` +
          `<td class="text-end">${acao === "erro" ? "—" : formatMoedaImport(l.flex)}</td>` +
          `<td class="text-end">${acao === "erro" ? "—" : formatMoedaImport(l.shopee)}</td>` +
          `<td class="text-end">${acao === "erro" ? "—" : formatMoedaImport(l.avulso)}</td>` +
          `<td><span class="badge ${badge}">${acaoLabel}</span></td>` +
          `<td class="small">${escapeHtmlImport(detalhe)}</td>` +
          `</tr>`
        );
      })
      .join("");
  }

  function renderImportResult(data) {
    const setN = (id, v) => {
      const el = qs("#" + id);
      if (el) el.textContent = String(v ?? 0);
    };
    setN("imp-res-criadas", data?.criadas);
    setN("imp-res-atualizadas", data?.atualizadas);
    setN("imp-res-erros", data?.erros);

    const tbody = qs("#import-result-tbody");
    if (!tbody) return;
    const detalhes = data?.detalhes || [];
    if (!detalhes.length) {
      tbody.innerHTML = `<tr><td colspan="4" class="text-muted text-center py-3">Sem detalhes.</td></tr>`;
      return;
    }
    tbody.innerHTML = detalhes
      .map((d) => {
        const st = d.status || "erro";
        let label = st;
        let badge = "bg-secondary-subtle text-secondary";
        if (st === "criada") {
          label = "Criada";
          badge = "bg-success-subtle text-success";
        } else if (st === "atualizada") {
          label = "Atualizada";
          badge = "bg-primary-subtle text-primary";
        } else if (st === "erro") {
          label = "Erro";
          badge = "bg-danger-subtle text-danger";
        }
        return (
          `<tr>` +
          `<td>${escapeHtmlImport(d.linha)}</td>` +
          `<td>${escapeHtmlImport(d.base || "—")}</td>` +
          `<td><span class="badge ${badge}">${label}</span></td>` +
          `<td class="small">${escapeHtmlImport(d.motivo || "—")}</td>` +
          `</tr>`
        );
      })
      .join("");
  }

  async function baixarModeloImport() {
    try {
      const r = await fetch(`${API_URL}/base/import/modelo`, { credentials: "include" });
      if (!r.ok) {
        let msg = "Não foi possível baixar o modelo.";
        try {
          const j = await r.json();
          if (typeof j.detail === "string") msg = j.detail;
        } catch (_) {}
        throw new Error(msg);
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "modelo-importacao-bases.xlsx";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast(err.message || "Falha ao baixar o modelo.", false);
    }
  }

  async function analisarArquivoImport() {
    const input = qs("#importFile");
    const file = input?.files?.[0];
    if (!file) {
      toast("Selecione um arquivo .xlsx.", false);
      return;
    }
    const btn = qs("#btnImportAnalisar");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Analisando…";
    }
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await fetch(`${API_URL}/base/import/preview`, {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      if (!r.ok) {
        let msg = "Não foi possível analisar a planilha.";
        try {
          const j = await r.json();
          if (typeof j.detail === "string") msg = j.detail;
        } catch (_) {}
        throw new Error(msg);
      }
      const data = await r.json();
      renderImportPreview(data);
      setImportStep("preview");
    } catch (err) {
      toast(err.message || "Falha ao analisar a planilha.", false);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Analisar arquivo";
      }
    }
  }

  async function confirmarArquivoImport() {
    const validas = (IMPORT_PREVIEW?.linhas || []).filter(
      (l) => l.acao === "criar" || l.acao === "atualizar"
    );
    if (!validas.length) {
      toast("Nenhuma linha válida para importar.", false);
      return;
    }
    const btn = qs("#btnImportConfirmar");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Importando…";
    }
    try {
      const payload = {
        linhas: validas.map((l) => ({
          linha: l.linha,
          base: l.base,
          flex: l.flex,
          shopee: l.shopee,
          avulso: l.avulso,
        })),
      };
      const data = await http(`${API_URL}/base/import/confirmar`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      renderImportResult(data);
      setImportStep("result");
      qs("#btnImportVoltar")?.classList.add("d-none");
      qs("#btnImportConfirmar")?.classList.add("d-none");
      await listarBases();
      const criadas = data?.criadas || 0;
      const atualizadas = data?.atualizadas || 0;
      toast(`Importação concluída: ${criadas} criada(s), ${atualizadas} atualizada(s).`);
    } catch (err) {
      toast(err.message || "Falha ao confirmar a importação.", false);
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Confirmar importação";
      }
    }
  }

  // =======================================================
  // Eventos
  // =======================================================
  document.addEventListener("DOMContentLoaded", async () => {
    if (window.PixChave) PixChave.ligar(qs("#sellerPixTipo"), qs("#sellerPix"), "#sellerPixErro");
    qs("#periodoFechamento")?.addEventListener("change", (ev) => {
      ev.currentTarget.dataset.tocado = "1";
      ev.currentTarget.dataset.escolhido = codigoPeriodoFechamento(ev.currentTarget.value);
    });
    qs("#oc-form")?.addEventListener("shown.bs.modal", () => {
      aplicarPeriodoFechamento(qs("#periodoFechamento")?.dataset.carregado);
    });
    preencherLinkPortal();
    await carregarOwnerInfo();
    atualizarVisibilidadePortalSeller();
    atualizarAjudaCamposSeller();
    atualizarVisibilidadeFiltrosLista();

    const perPageSelect = qs("#perPage");
    if (perPageSelect) {
      const val = parseInt(perPageSelect.value, 10);
      if (!Number.isNaN(val) && val > 0) PER_PAGE = val;
      perPageSelect.addEventListener("change", () => {
        const v = parseInt(perPageSelect.value, 10);
        PER_PAGE = !Number.isNaN(v) && v > 0 ? v : 10;
        CURRENT_PAGE = 1;
        renderPage();
      });
    }

    const usuario = typeof window.ensureAuthUser === "function" ? await window.ensureAuthUser() : window.__USER__;
    const agendaCard = qs("#agendaColetaCard");
    const coletaHabilitada = !(usuario?.ignorar_coleta === true || window.IGNORAR_COLETA === true);
    agendaCard?.classList.toggle("d-none", !coletaHabilitada);

    await listarBases();
    await carregarSellerDados();

    qs("#agendaPreset")?.addEventListener("change", (ev) => {
      if (ev.target.value === "custom") return;
      const dias = new Set(ev.target.value.split(",").map(Number));
      qsa(".dia-coleta").forEach((el) => { el.checked = dias.has(Number(el.value)); });
    });
    qsa(".dia-coleta").forEach((el) => el.addEventListener("change", () => {
      const chave = qsa(".dia-coleta:checked").map((item) => Number(item.value)).sort((a, b) => a - b).join(",");
      qs("#agendaPreset").value = ["1,2,3,4,5", "1,2,3,4,5,6"].includes(chave) ? chave : "custom";
    }));

    // Máscaras e auto-preenchimento dos campos de CNPJ/CEP do Seller/Base
    const cnpjEl = qs("#sellerCnpj");
    if (cnpjEl) {
      cnpjEl.addEventListener("input", (ev) => {
        ev.target.value = maskCnpj(ev.target.value);
      });
    }

    const cepEl = qs("#sellerCep");
    if (cepEl) {
      cepEl.addEventListener("input", (ev) => {
        ev.target.value = maskCep(ev.target.value);
      });

      async function buscarCepSeller() {
        const raw = (cepEl.value || "").replace(/\D/g, "");
        if (raw.length === 8) {
          try {
            const data = await lookupCep(raw);
            if (data && !data.erro) {
              qs("#sellerRua").value = data.logradouro || "";
              qs("#sellerBairro").value = data.bairro || "";
              qs("#sellerCidade").value = data.localidade || "";
              qs("#sellerEstado").value = data.uf || "";
              qs("#sellerNumero").focus();
            }
          } catch (e) {
            // falha silenciosa para não travar fluxo
          }
        }
      }

      cepEl.addEventListener("blur", buscarCepSeller);
      cepEl.addEventListener("keyup", function () {
        if ((this.value || "").replace(/\D/g, "").length === 8) buscarCepSeller();
      });
    }

    const tbody = qs("#tbody-bases");
    tbody?.addEventListener("click", (e) => {
      const tr = e.target.closest("tr.row-selectable");
      if (!tr) return;
      qsa("#tbody-bases tr").forEach((r) => r.classList.remove("table-active"));
      tr.classList.add("table-active");
      SELECTED_ID = tr.dataset.id;
      qs("#btnHeaderEdit").disabled = false;
      qs("#btnHeaderDel").disabled = false;
      atualizarAcoesSellerSelecionado();
      loadSellerDetail();
    });

    qs("#search")?.addEventListener("input", () => {
      aplicarFiltrosLista();
    });
    qs("#toggleAtivos")?.addEventListener("change", () => {
      listarBases();
    });
    qs("#filtroTipo")?.addEventListener("change", () => {
      if (qs("#filtroCliente")) qs("#filtroCliente").value = "";
      aplicarFiltrosLista();
    });
    qs("#filtroCliente")?.addEventListener("change", () => {
      aplicarFiltrosLista();
    });
    qs("#btnFiltrosIcon")?.addEventListener("show.bs.dropdown", () => {
      sincronizarPainelFiltros();
    });
    qs("#btnFiltroAplicar")?.addEventListener("click", () => {
      lerPainelFiltros();
      fecharDropdownFiltrosLista();
      aplicarFiltrosLista();
    });
    qs("#btnFiltroLimpar")?.addEventListener("click", () => {
      FILTROS_LISTA.preco = "";
      FILTROS_LISTA.autenticacao = "";
      FILTROS_LISTA.canal = "";
      FILTROS_LISTA.entrega = "";
      FILTROS_LISTA.periodo = "";
      sincronizarPainelFiltros();
      fecharDropdownFiltrosLista();
      aplicarFiltrosLista();
    });

    const pgPrev = qs("#pg-prev");
    const pgNext = qs("#pg-next");
    const pgNumbers = qs("#pg-numbers");

    pgPrev?.addEventListener("click", (e) => {
      e.preventDefault();
      const { total } = getPagedData();
      if (total === 0) return;
      if (CURRENT_PAGE > 1) {
        CURRENT_PAGE -= 1;
        renderPage();
      }
    });

    pgNext?.addEventListener("click", (e) => {
      e.preventDefault();
      const { totalPages, total } = getPagedData();
      if (total === 0) return;
      if (CURRENT_PAGE < totalPages) {
        CURRENT_PAGE += 1;
        renderPage();
      }
    });

    pgNumbers?.addEventListener("click", (e) => {
      const li = e.target.closest("li[data-page]");
      if (!li) return;
      e.preventDefault();
      const page = parseInt(li.getAttribute("data-page"), 10);
      if (!Number.isNaN(page) && page >= 1) {
        CURRENT_PAGE = page;
        renderPage();
      }
    });


    const openNovaBase = () => {
      openForm("create");
      limparSelecaoCliente();
    };

    qs("#entregaPedidos")?.addEventListener("change", () => {
      atualizarBlocoEntregaPedidos({ tem_autenticacao: false, id_base: qs("#baseId")?.value || null });
      atualizarBlocoCobrancaSeller({
        tem_autenticacao: false,
        entrega_pedidos: !!qs("#entregaPedidos")?.checked,
        cobranca_seller: !!qs("#cobrancaSeller")?.checked,
      });
      const idForm = qs("#baseId")?.value;
      if (qs("#entregaPedidos")?.checked && idForm) carregarPrecoPagar(idForm);
    });

    qs("#btnAdd")?.addEventListener("click", openNovaBase);
    qs("#btnAddManual")?.addEventListener("click", openNovaBase);
    qs("#btnImportPlanilha")?.addEventListener("click", () => openImportModal());
    qs("#btnBaixarModeloImport")?.addEventListener("click", () => baixarModeloImport());
    qs("#btnImportAnalisar")?.addEventListener("click", () => analisarArquivoImport());
    qs("#btnImportConfirmar")?.addEventListener("click", () => confirmarArquivoImport());
    qs("#btnImportVoltar")?.addEventListener("click", () => {
      IMPORT_PREVIEW = null;
      setImportStep("file");
    });

    qs("#btnPortalLiberar")?.addEventListener("click", async () => {
      if (!SELECTED_ID || !isOwnerTipoBase()) return;
      try {
        const data = await http(`${API_URL}/portal/acessos`, {
          method: "POST",
          body: JSON.stringify({ id_base: Number(SELECTED_ID) }),
        });
        showPortalSenha(data.login, data.senha_temporaria);
        await loadPortalAcesso();
      } catch (err) {
        toast(err.message || "Não foi possível liberar o portal.", false);
      }
    });

    qs("#btnPortalReset")?.addEventListener("click", async () => {
      const id = PORTAL_ACCESS?.acesso?.id;
      if (!SELECTED_ID || !id || !isOwnerTipoBase()) return;
      try {
        const data = await http(`${API_URL}/portal/acessos/${id}/reset-senha`, { method: "POST", body: "{}" });
        showPortalSenha(data.login, data.senha_temporaria);
        await loadPortalAcesso();
      } catch (err) {
        toast(err.message || "Não foi possível resetar a senha.", false);
      }
    });

    qs("#btnPortalDesativar")?.addEventListener("click", async () => {
      const id = PORTAL_ACCESS?.acesso?.id;
      if (!SELECTED_ID || !id || !isOwnerTipoBase()) return;
      try {
        await http(`${API_URL}/portal/acessos/${id}`, {
          method: "POST",
          body: JSON.stringify({ ativo: false }),
        });
        toast("Acesso ao portal desativado.");
        await loadPortalAcesso();
      } catch (err) {
        toast(err.message || "Não foi possível desativar o acesso.", false);
      }
    });

    qs("#btnCopiarLinkPortal")?.addEventListener("click", () => {
      if (!SELECTED_ID || !isOwnerTipoBase()) return;
      const login = PORTAL_ACCESS?.acesso?.login || "";
      if (!login) {
        copiarTextoPortal(
          "Portal do Seller — Rotevo\n\nLink: " + portalSellerUrl() + "\n\nAinda sem login liberado para este seller.",
          "Link copiado. Liberar acesso para gerar o login."
        );
        return;
      }
      const texto =
        "Portal do Seller — Rotevo\n\n" +
        "Link: " + portalSellerUrl() + "\n" +
        "Login: " + login + "\n\n" +
        "Se o seller ainda não tiver senha, use Resetar senha e copie os dados do aviso.";
      copiarTextoPortal(texto, "Link e login copiados. Cole e envie ao seller.");
    });

    qs("#btnHeaderEdit")?.addEventListener("click", async () => {
      if (!SELECTED_ID) return;
      try {
        const data = await apiGet(SELECTED_ID);
        openForm("edit", data);
        // Carregar Dados do Seller/Base para a base selecionada (preenche CNPJ, CEP, endereço no modal)
        if (OWNER_INFO?.id_owner) {
          const baseId = data?.id_base ?? data?.id ?? Number(SELECTED_ID);
          await carregarSellerDados(baseId);
        }
      } catch (err) {
        toast("Erro ao carregar base.", false);
      }
    });

    qs("#btnHeaderDel")?.addEventListener("click", () => {
      if (!SELECTED_ID) return;
      const modal = new bootstrap.Modal("#modalDelete");
      modal.show();
      qs("#btnConfirmDelete").onclick = async () => {
        try {
          await apiDelete(SELECTED_ID);
          toast("Base excluída.");
          await listarBases();
          modal.hide();
          limparSelecaoCliente();
        } catch (err) {
          toast("Erro ao excluir base.", false);
        }
      };
    });

    qs("#formBase")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const form = ev.currentTarget;
      if (!form.checkValidity()) {
        form.classList.add("was-validated");
        return;
      }

      const id = qs("#baseId").value.trim();
      const payload = formPayload();

      // Validação adicional de CNPJ/Endereço do Seller/Base
      const ownerTipo = ownerTipoAtual();
      const cnpjDig = onlyDigits(qs("#sellerCnpj")?.value || "");
      const cepDig = onlyDigits(qs("#sellerCep")?.value || "");
      const rua = (qs("#sellerRua")?.value || "").trim();
      const numero = (qs("#sellerNumero")?.value || "").trim();
      const bairro = (qs("#sellerBairro")?.value || "").trim();
      const cidade = (qs("#sellerCidade")?.value || "").trim();
      const estado = (qs("#sellerEstado")?.value || "").trim();
      const complemento = (qs("#sellerComplemento")?.value || "").trim();
      const pix = window.PixChave
        ? PixChave.ler(qs("#sellerPixTipo"), qs("#sellerPix"))
        : { tipo: null, chave: (qs("#sellerPix")?.value || "").trim() || null, erro: "" };

      const errosSeller = [];
      const ot = (k) => (typeof window.ownerTerm === "function" ? window.ownerTerm(k) : k);
      if (cnpjDig && cnpjDig.length !== 14) errosSeller.push("CNPJ inválido. Confira os números.");
      if (cepDig && cepDig.length !== 8) errosSeller.push("Informe um CEP com 8 números.");
      if (ownerTipo !== "base" && clientesModoAtual() === "bases" && !payload.base) {
        errosSeller.push(ot("informe_nome_base"));
      }

      if (pix.erro) errosSeller.push(pix.erro);
      if (window.PixChave) PixChave.mostrarErro(qs("#sellerPix"), "#sellerPixErro", pix.erro);

      if (errosSeller.length) {
        toast(errosSeller.join(" "), false);
        return;
      }

      try {
        let baseIdForSeller = id ? Number(id) : null;

        if (id) {
          const updated = await apiUpdate(id, payload);
          baseIdForSeller = updated?.id_base || Number(id);
        } else {
          const created = await apiCreate(payload);
          baseIdForSeller = created?.id_base || null;
        }
        if (payload.entrega_pedidos && baseIdForSeller != null) {
          await salvarPrecoPagar(baseIdForSeller);
        }

        // Atualiza CNPJ/endereço do Seller para este owner/base (um registro por base)
        if (OWNER_INFO && OWNER_INFO.id_owner && baseIdForSeller != null) {
          const bodySeller = {
            base_id: baseIdForSeller,
            cnpj: cnpjDig || null,
            cep: cepDig || null,
            rua: rua || null,
            numero: numero || null,
            complemento: complemento || null,
            bairro: bairro || null,
            cidade: cidade || null,
            estado: estado || null,
            chave_pix: pix.chave,
            chave_pix_tipo: pix.tipo,
          };
          const rSeller = await fetch(`${API_URL}/owner/${encodeURIComponent(OWNER_INFO.id_owner)}/seller-dados`, {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(bodySeller),
          });
          if (!rSeller.ok) {
            const errBody = await rSeller.json().catch(() => ({}));
            const detalhe = errBody.detail || errBody.message;
            const msg = typeof detalhe === "string" && detalhe
              ? detalhe
              : (typeof window.ownerTerm === "function" ? window.ownerTerm("falha_salvar_dados") : "Falha ao salvar dados da Base.");
            if (window.PixChave && /chave PIX|CPF inválido|CNPJ inválido|Celular inválido|E-mail inválido|Chave aleatória/.test(msg)) {
              PixChave.mostrarErro(qs("#sellerPix"), "#sellerPixErro", msg);
            }
            toast(msg, false);
            return;
          }
        }

        toast(id
          ? (typeof window.ownerTerm === "function" ? window.ownerTerm("base_atualizada") : "Base atualizada com sucesso.")
          : (typeof window.ownerTerm === "function" ? window.ownerTerm("base_criada") : "Base criada com sucesso."));
        formModal.hide();
        await listarBases();
      } catch (err) {
        if (err.status === 409) {
          toast("Já existe uma base com esse nome.", false);
        } else {
          toast("Erro ao salvar base.", false);
        }
      }
    });
  });

  function linkOnboarding(token) {
    return new URL(`onboarding-seller.html?c=${encodeURIComponent(token)}`, window.location.href).href;
  }

  function conviteUtilizavel(convite) {
    return !!(convite && convite.ativo && !convite.expirado && !convite.esgotado);
  }

  async function copiarLinkOnboarding(url, okMsg) {
    try {
      await navigator.clipboard.writeText(url);
      toast(okMsg || "Link copiado.");
    } catch (_) {
      toast("Não foi possível copiar. Copie o endereço manualmente.", false);
    }
  }

  function atualizarCardConviteAuto() {
    atualizarVisibilidadePortalSeller();
  }

  let CONVITE_AUTO = null;
  let CONVITE_SELLER = null;

  function renderConviteAuto() {
    const vazio = qs("#conviteSellerAutoVazio");
    const ativo = qs("#conviteSellerAutoAtivo");
    const urlEl = qs("#conviteSellerAutoUrl");
    const meta = qs("#conviteSellerAutoMeta");
    const utilizavel = conviteUtilizavel(CONVITE_AUTO);
    vazio?.classList.toggle("d-none", utilizavel);
    ativo?.classList.toggle("d-none", !utilizavel);
    qs("#btnCopiarConviteSellerAuto")?.classList.toggle("d-none", !utilizavel);
    qs("#btnRevogarConviteSellerAuto")?.classList.toggle("d-none", !utilizavel);
    if (!utilizavel) return;
    const href = linkOnboarding(CONVITE_AUTO.token);
    if (urlEl) {
      urlEl.href = href;
      urlEl.textContent = href;
    }
    if (meta) {
      const usos = CONVITE_AUTO.limite_usos != null ? `${CONVITE_AUTO.usos || 0} de ${CONVITE_AUTO.limite_usos} usos` : `${CONVITE_AUTO.usos || 0} usos`;
      meta.textContent = `Válido até ${new Date(CONVITE_AUTO.expira_em).toLocaleDateString("pt-BR")} · ${usos}`;
    }
  }

  async function carregarConviteAuto() {
    if (!isOwnerTipoBase()) return;
    try {
      const data = await http(`${API_URL}/convite-seller`);
      CONVITE_AUTO = data?.convite || null;
      renderConviteAuto();
    } catch (err) {
      const msg = qs("#conviteSellerAutoMsg");
      if (msg) msg.textContent = err.message || "Não foi possível carregar o link de autocadastro.";
    }
  }

  function sellerSelecionado() {
    if (!SELECTED_ID) return null;
    return DATA_CACHE.find((b) => String(b.id_base || b.id) === String(SELECTED_ID)) || null;
  }

  function htmlCanaisSeller(seller) {
    if (!seller) return "Selecione um seller para ver os canais autenticados.";
    const mlOk = Array.isArray(seller.ml_contas) && seller.ml_contas.length > 0;
    const shopeeOk = Array.isArray(seller.shopee_contas) && seller.shopee_contas.length > 0;
    return `${htmlLogoCanal("ml", mlOk, mlOk ? "canal-logo-ok" : "canal-logo-pendente")}${htmlLogoCanal("shopee", shopeeOk, shopeeOk ? "canal-logo-ok" : "canal-logo-pendente")}`;
  }

  function renderConviteSeller() {
    const wrap = qs("#conviteSellerLinkWrap");
    const urlEl = qs("#conviteSellerUrl");
    const statusEl = qs("#conviteSellerStatus");
    const canaisEl = qs("#conviteSellerCanais");
    const utilizavel = conviteUtilizavel(CONVITE_SELLER);
    wrap?.classList.toggle("d-none", !utilizavel);
    qs("#btnCopiarConviteSeller")?.classList.toggle("d-none", !utilizavel);
    qs("#btnRevogarConviteSeller")?.classList.toggle("d-none", !utilizavel);
    if (canaisEl) canaisEl.innerHTML = htmlCanaisSeller(sellerSelecionado());
    if (!statusEl) return;
    if (!SELECTED_ID) {
      statusEl.textContent = "Selecione um seller para gerar o link.";
      return;
    }
    if (!utilizavel) {
      statusEl.textContent = "Nenhum link ativo para este seller.";
      return;
    }
    const href = linkOnboarding(CONVITE_SELLER.token);
    if (urlEl) {
      urlEl.href = href;
      urlEl.textContent = href;
    }
    statusEl.textContent = `Válido até ${new Date(CONVITE_SELLER.expira_em).toLocaleDateString("pt-BR")}.`;
  }

  async function carregarConviteSeller() {
    if (!isOwnerTipoBase() || !SELECTED_ID) return;
    try {
      const data = await http(`${API_URL}/convite-seller/seller/${encodeURIComponent(SELECTED_ID)}`);
      CONVITE_SELLER = data?.convite || null;
      renderConviteSeller();
    } catch (_) {
      CONVITE_SELLER = null;
      renderConviteSeller();
    }
  }

  qs("#btnGerarConviteSellerAuto")?.addEventListener("click", async () => {
    if (!isOwnerTipoBase()) return;
    try {
      const data = await http(`${API_URL}/convite-seller`, { method: "POST", body: JSON.stringify({}) });
      CONVITE_AUTO = data?.convite || null;
      renderConviteAuto();
      toast("Link de autocadastro gerado.");
    } catch (err) {
      toast(err.message || "Não foi possível gerar o link.", false);
    }
  });
  qs("#btnCopiarConviteSellerAuto")?.addEventListener("click", () => {
    if (!conviteUtilizavel(CONVITE_AUTO)) return;
    copiarLinkOnboarding(linkOnboarding(CONVITE_AUTO.token), "Link de autocadastro copiado.");
  });
  qs("#btnRevogarConviteSellerAuto")?.addEventListener("click", async () => {
    if (!isOwnerTipoBase()) return;
    try {
      await http(`${API_URL}/convite-seller`, { method: "DELETE" });
      CONVITE_AUTO = null;
      renderConviteAuto();
      toast("Link de autocadastro revogado.");
    } catch (err) {
      toast(err.message || "Não foi possível revogar o link.", false);
    }
  });
  qs("#btnGerarConviteSeller")?.addEventListener("click", async () => {
    if (!SELECTED_ID || !isOwnerTipoBase()) return;
    try {
      const data = await http(`${API_URL}/convite-seller/seller/${encodeURIComponent(SELECTED_ID)}`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      CONVITE_SELLER = data?.convite || null;
      renderConviteSeller();
      toast("Link do seller gerado.");
    } catch (err) {
      toast(err.message || "Não foi possível gerar o link.", false);
    }
  });
  qs("#btnCopiarConviteSeller")?.addEventListener("click", () => {
    if (!SELECTED_ID || !conviteUtilizavel(CONVITE_SELLER)) return;
    copiarLinkOnboarding(linkOnboarding(CONVITE_SELLER.token), "Link do seller copiado.");
  });
  qs("#btnRevogarConviteSeller")?.addEventListener("click", async () => {
    if (!SELECTED_ID || !isOwnerTipoBase()) return;
    try {
      await http(`${API_URL}/convite-seller/seller/${encodeURIComponent(SELECTED_ID)}`, { method: "DELETE" });
      CONVITE_SELLER = null;
      renderConviteSeller();
      toast("Link do seller revogado.");
    } catch (err) {
      toast(err.message || "Não foi possível revogar o link.", false);
    }
  });

})();

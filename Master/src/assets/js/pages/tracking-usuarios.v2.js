const API_BASE = window.getTrackApiUrl();
const API = `${API_BASE}/users`;

// =====================================================================
// MÁSCARA DOCUMENTO — CPF 11 dígitos ou RG
// =====================================================================
function maskDocumento(value) {
    const digits = value.replace(/\D/g, "");
    if (digits.length <= 11) {
        return digits
            .replace(/(\d{3})(\d)/, "$1.$2")
            .replace(/(\d{3})(\d)/, "$1.$2")
            .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
    }
    return digits.slice(0, 14);
}

// =====================================================================
// MÁSCARA CNPJ — 00.000.000/0000-00
// =====================================================================
function maskCnpj(value) {
    const digits = value.replace(/\D/g, "").slice(0, 14);
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return digits.replace(/(\d{2})(\d+)/, "$1.$2");
    if (digits.length <= 8) return digits.replace(/(\d{2})(\d{3})(\d+)/, "$1.$2.$3");
    if (digits.length <= 12) return digits.replace(/(\d{2})(\d{3})(\d{3})(\d+)/, "$1.$2.$3/$4");
    return digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2}).*/, "$1.$2.$3/$4-$5");
}

// =====================================================================
// MÁSCARA CEP — 00000-000
// =====================================================================
function maskCep(value) {
    const digits = value.replace(/\D/g, "").slice(0, 8);
    if (digits.length > 5) {
        return digits.replace(/(\d{5})(\d{0,3})/, "$1-$2");
    }
    return digits;
}

/** Formata data de nascimento ISO (YYYY-MM-DD) para DD/MM/AAAA; vazio → "—". */
function formatDataNascimento(value) {
    const raw = (value || "").toString().trim().slice(0, 10);
    if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return "—";
    const [y, m, d] = raw.split("-");
    return `${d}/${m}/${y}`;
}

function currentUserRole() {
    return Number(window.CURRENT_USER?.role);
}

function isCurrentUserRoot() {
    return currentUserRole() === 0;
}

function roleDisplayName(role) {
    return ({
        0: "Root",
        1: "Administrador",
        2: "Operador",
        3: "Coletador",
        4: "Motoboy",
    })[Number(role)] || "Desconhecido";
}

function isStaffOperacionalRole(role) {
    const r = Number(role);
    return r === 0 || r === 1 || r === 2;
}

function ensureRootRoleOptions() {
    if (!isCurrentUserRoot()) {
        const roleSelect = document.getElementById("role");
        if (roleSelect) {
            roleSelect.querySelectorAll('option[value="0"]').forEach(opt => opt.remove());
        }
        return;
    }
    const filterRole = document.getElementById("filterRole");
    if (filterRole && !filterRole.querySelector('option[value="0"]')) {
        const opt = document.createElement("option");
        opt.value = "0";
        opt.textContent = "Root";
        const afterAll = filterRole.querySelector('option[value="all"]');
        if (afterAll && afterAll.nextSibling) {
            filterRole.insertBefore(opt, afterAll.nextSibling);
        } else {
            filterRole.appendChild(opt);
        }
    }
    const roleSelect = document.getElementById("role");
    if (roleSelect && !roleSelect.querySelector('option[value="0"]')) {
        const opt = document.createElement("option");
        opt.value = "0";
        opt.textContent = "Root";
        roleSelect.insertBefore(opt, roleSelect.firstChild);
    }
}

function getSelectedUserRows() {
    return [...document.querySelectorAll(".row-select:checked")]
        .map(el => el.closest("tr"))
        .filter(Boolean);
}

// =====================================================================
// VIA CEP
// =====================================================================
async function lookupCep(cepRaw) {
    const cep = (cepRaw || "").replace(/\D/g, "");
    if (cep.length !== 8) throw new Error("CEP inválido");
    const r = await fetch(`${API_BASE}/cep/${cep}`, { credentials: "include" });
    if (r.ok) return r.json();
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

// =====================================================================
// MÁSCARA DE CELULAR — (99) 99999-9999
// =====================================================================
function maskCellphone(value) {
    value = value.replace(/\D/g, ""); // remove tudo que não for número

    if (value.length > 11) value = value.substring(0, 11);

    // (11) 98888-7777
    if (value.length >= 7) {
        return value.replace(/^(\d{2})(\d{5})(\d{0,4}).*/, "($1) $2-$3");
    }

    // (11) 98888
    if (value.length >= 3) {
        return value.replace(/^(\d{2})(\d{0,5}).*/, "($1) $2");
    }

    // (11
    if (value.length >= 1) {
        return value.replace(/^(\d{0,2}).*/, "($1");
    }

    return value;
}

function gerarLinkWhatsapp(contatoRaw) {
    if (!contatoRaw) return null;

    // mantém só números
    let numero = contatoRaw.toString().replace(/\D/g, "");

    // validar se tem 11 dígitos (celular)
    if (numero.length !== 11) {
        return null; // número inválido → sem link
    }

    // adicionar prefixo brasileiro
    numero = "55" + numero;

    return `https://wa.me/${numero}`;
}




// =====================================================================
// SOMENTE ADMIN (role 0 ou 1).
// =====================================================================
async function refreshCurrentUserFlags() {
    try {
        const me = await fetch(`${API}/me`, { credentials: "include" })
            .then((r) => (r.ok ? r.json() : null));
        if (!me) return null;
        window.CURRENT_USER = { ...(window.CURRENT_USER || {}), ...me };
        return me;
    } catch (_) {
        return null;
    }
}

document.addEventListener("DOMContentLoaded", async () => {

    const me = await refreshCurrentUserFlags();

    if (!me || ![0,1].includes(me.role)) {
        Swal.fire({
            icon: "error",
            title: "Acesso negado",
            text: "Esta área é restrita a administradores."
        }).then(() => location.href = "index.html");
        return;
    }

    ensureRootRoleOptions();

    initUsers();
});


// =====================================================================
// ESTADO GLOBAL
// =====================================================================
let ALL_USERS = [];
let FILTERED = [];
let CURRENT_PAGE = 1;
let PER_PAGE = 5;


// =====================================================================
// INICIALIZAÇÃO
// =====================================================================

function initUsers() {
    document.getElementById("btnAdd").addEventListener("click", openCreate);
    document.getElementById("btnHeaderEdit").addEventListener("click", openEditFromSelection);
    document.getElementById("btnHeaderDel").addEventListener("click", deleteFromSelection);
    const btnReset = document.getElementById("btnHeaderReset");
    if (btnReset) {
        btnReset.addEventListener("click", resetPasswordFromSelection);
    }
    const btnMotoboyOperacional = document.getElementById("btnHeaderMotoboyOperacional");
    if (btnMotoboyOperacional) {
        btnMotoboyOperacional.addEventListener("click", ensureMotoboyOperacionalFromSelection);
    }

    document.getElementById("toggleAtivos").addEventListener("change", applyFilters);
    document.getElementById("search").addEventListener("input", applyFilters);
    const filterRole = document.getElementById("filterRole");
    if (filterRole) {
        filterRole.addEventListener("change", applyFilters);
    }

    const perPageSelect = document.getElementById("perPage");
    if (perPageSelect) {
        const initial = Number(perPageSelect.value);
        if (!Number.isNaN(initial) && initial > 0) {
            PER_PAGE = initial;
        }
        perPageSelect.addEventListener("change", () => {
            const v = Number(perPageSelect.value);
            PER_PAGE = !Number.isNaN(v) && v > 0 ? v : PER_PAGE;
            CURRENT_PAGE = 1;
            renderTable();
        });
    }

    document.getElementById("pg-prev").addEventListener("click", () => changePage(-1));
    document.getElementById("pg-next").addEventListener("click", () => changePage(1));

    document.getElementById("formUser").addEventListener("submit", saveUser);
    document.getElementById("role").addEventListener("change", toggleMotoboySection);
    const podeAvulsoColeta = document.getElementById("podeCriarAvulsoColeta");
    const podeAvulsoSaida = document.getElementById("podeCriarAvulsoSaida");
    if (podeAvulsoColeta) podeAvulsoColeta.addEventListener("change", toggleAvulsoExigeFotoVisibility);
    if (podeAvulsoSaida) podeAvulsoSaida.addEventListener("change", toggleAvulsoExigeFotoVisibility);
    const podeLerColetaEl = document.getElementById("podeLerColeta");
    if (podeLerColetaEl) {
        podeLerColetaEl.addEventListener("change", () => {
            if (podeLerColetaEl.checked) applyAvulsoFromPoliticaOnColetaEnable();
        });
    }

    document.getElementById("contato").addEventListener("input", (ev) => {
        ev.target.value = maskCellphone(ev.target.value);
    });
    document.getElementById("documento").addEventListener("input", (ev) => {
        ev.target.value = maskDocumento(ev.target.value);
    });
    const cnpjInput = document.getElementById("cnpj");
    if (cnpjInput) {
        cnpjInput.addEventListener("input", (ev) => {
            ev.target.value = maskCnpj(ev.target.value);
        });
    }
    document.getElementById("cep").addEventListener("input", (ev) => {
        ev.target.value = maskCep(ev.target.value);
    });
    async function buscarCep() {
        const cepInput = document.getElementById("cep");
        const cep = (cepInput.value || "").replace(/\D/g, "");
        if (cep.length === 8) {
            try {
                const data = await lookupCep(cep);
                if (data && !data.erro) {
                    document.getElementById("rua").value = data.logradouro || "";
                    document.getElementById("bairro").value = data.bairro || "";
                    document.getElementById("cidade").value = data.localidade || "";
                    document.getElementById("estado").value = data.uf || "";
                    document.getElementById("numero").focus();
                }
            } catch (e) {}
        }
    }
    document.getElementById("cep").addEventListener("blur", buscarCep);
    document.getElementById("cep").addEventListener("keyup", function() {
        if ((this.value || "").replace(/\D/g, "").length === 8) buscarCep();
    });

    initConviteMotoboy();
    loadUsers();
}


// =====================================================================
// CONVITE DE MOTOBOY (link de autocadastro)
// =====================================================================

const API_CONVITE = `${API_BASE}/convite-motoboy`;
let CONVITE_STATE = { convite: null, nomeOwner: "" };

function escHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[ch]);
}

function formatDataBr(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
}

async function conviteFetch(path, options = {}) {
    const resp = await fetch(`${API_CONVITE}${path}`, {
        credentials: "include",
        headers: options.body ? { "Content-Type": "application/json" } : undefined,
        ...options,
    });
    const body = await resp.json().catch(() => null);
    if (!resp.ok) {
        const detail = body?.detail;
        const msg = typeof detail === "string" ? detail : (detail?.message || "Falha ao comunicar com o servidor.");
        throw new Error(msg);
    }
    return body;
}

function conviteLink(token) {
    return new URL(`cadastro-motoboy.html?c=${encodeURIComponent(token)}`, window.location.href).href;
}

function conviteMensagem(link) {
    const owner = CONVITE_STATE.nomeOwner || "Nossa equipe";
    return `Olá! ${owner} está te convidando para a equipe de entregas no ROTEVO. ` +
        `Faça seu cadastro por este link (leva uns 3 minutos): ${link}`;
}

function setConviteErro(msg) {
    const box = document.getElementById("conviteErro");
    box.textContent = msg || "";
    box.classList.toggle("d-none", !msg);
}

function renderConvite() {
    const { convite } = CONVITE_STATE;
    const utilizavel = convite && convite.ativo && !convite.expirado && !convite.esgotado;

    document.getElementById("conviteLoading").classList.add("d-none");
    document.getElementById("conviteVazio").classList.toggle("d-none", !!utilizavel);
    document.getElementById("conviteAtivo").classList.toggle("d-none", !utilizavel);

    const aviso = document.getElementById("conviteAvisoInativo");
    if (convite && !utilizavel) {
        aviso.textContent = convite.esgotado
            ? "O link atual atingiu o limite de cadastros. Gere um novo link para continuar convidando."
            : "O link atual expirou. Gere um novo link para continuar convidando.";
        aviso.classList.remove("d-none");
    } else {
        aviso.classList.add("d-none");
    }

    if (!utilizavel) return;

    const link = conviteLink(convite.token);
    document.getElementById("conviteLink").value = link;
    document.getElementById("convitePreview").textContent = conviteMensagem(link);
    const limite = convite.limite_usos ? `${convite.usos} de ${convite.limite_usos} cadastros` : `${convite.usos} cadastros`;
    document.getElementById("conviteMeta").textContent = `Válido até ${formatDataBr(convite.expira_em)} · ${limite}`;
}

function renderConviteCadastros(itens) {
    const wrap = document.getElementById("conviteCadastros");
    if (!itens.length) {
        wrap.innerHTML = `<p class="text-muted mb-0">Ninguém se cadastrou pelo link ainda.</p>`;
        return;
    }
    wrap.innerHTML = `
        <div class="table-responsive">
            <table class="table table-sm align-middle mb-0">
                <thead class="table-light">
                    <tr><th>Nome</th><th>Celular</th><th>Cadastro</th><th>Status</th><th></th></tr>
                </thead>
                <tbody>
                    ${itens.map(it => `
                        <tr>
                            <td>
                                <div class="fw-medium text-body">${escHtml(it.nome || "—")}</div>
                                <div class="text-muted small">@${escHtml(it.username || "")}</div>
                            </td>
                            <td>${escHtml(it.contato ? maskCellphone(String(it.contato)) : "—")}</td>
                            <td>${formatDataBr(it.cadastrado_em)}</td>
                            <td>${it.ativo
                                ? '<span class="badge bg-success-subtle text-success">Ativo</span>'
                                : '<span class="badge bg-secondary-subtle text-secondary">Desativado</span>'}</td>
                            <td class="text-end">
                                <button type="button" class="btn btn-sm btn-soft-primary" data-convite-edit="${Number(it.user_id)}">
                                    <i class="ri-edit-2-line align-bottom"></i> Editar
                                </button>
                            </td>
                        </tr>`).join("")}
                </tbody>
            </table>
        </div>`;
}

async function loadConviteCadastros() {
    const wrap = document.getElementById("conviteCadastros");
    wrap.innerHTML = `<p class="text-muted mb-0">Carregando...</p>`;
    try {
        const data = await conviteFetch("/cadastros");
        renderConviteCadastros(data?.itens || []);
    } catch (err) {
        wrap.innerHTML = `<p class="text-danger mb-0">${escHtml(err.message)}</p>`;
    }
}

async function openConviteModal() {
    setConviteErro("");
    document.getElementById("conviteLoading").classList.remove("d-none");
    document.getElementById("conviteVazio").classList.add("d-none");
    document.getElementById("conviteAtivo").classList.add("d-none");
    bootstrap.Modal.getOrCreateInstance(document.getElementById("modalConvite")).show();

    loadConviteCadastros();
    try {
        const data = await conviteFetch("");
        CONVITE_STATE = { convite: data?.convite || null, nomeOwner: data?.nome_owner || "" };
        renderConvite();
    } catch (err) {
        document.getElementById("conviteLoading").classList.add("d-none");
        setConviteErro(err.message);
    }
}

function lerNumero(id, min, max, fallback) {
    const v = parseInt(document.getElementById(id).value, 10);
    if (Number.isNaN(v)) return fallback;
    return Math.min(max, Math.max(min, v));
}

async function gerarConvite(validadeDias, limiteUsos, btn) {
    setConviteErro("");
    if (btn) btn.disabled = true;
    try {
        const data = await conviteFetch("", {
            method: "POST",
            body: JSON.stringify({ validade_dias: validadeDias, limite_usos: limiteUsos }),
        });
        CONVITE_STATE = { convite: data?.convite || null, nomeOwner: data?.nome_owner || CONVITE_STATE.nomeOwner };
        renderConvite();
    } catch (err) {
        setConviteErro(err.message);
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function copiarConvite() {
    const texto = conviteMensagem(document.getElementById("conviteLink").value);
    const btn = document.getElementById("btnCopiarConvite");
    try {
        await navigator.clipboard.writeText(texto);
    } catch (_) {
        const tmp = document.createElement("textarea");
        tmp.value = texto;
        tmp.setAttribute("readonly", "");
        tmp.style.position = "absolute";
        tmp.style.left = "-9999px";
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand("copy");
        tmp.remove();
    }
    btn.querySelector("span").textContent = "Copiado!";
    setTimeout(() => { btn.querySelector("span").textContent = "Copiar convite"; }, 2000);
}

async function regerarConvite() {
    const atual = CONVITE_STATE.convite;
    const { isConfirmed, value } = await Swal.fire({
        icon: "warning",
        title: "Gerar novo link?",
        html: `
            <p class="mb-3">O link atual deixa de funcionar. Quem já se cadastrou continua ativo.</p>
            <div class="row g-2 text-start">
                <div class="col-6">
                    <label class="form-label" for="swalValidade">Validade (dias)</label>
                    <input type="number" id="swalValidade" class="form-control" min="1" max="30" value="7">
                </div>
                <div class="col-6">
                    <label class="form-label" for="swalLimite">Limite de cadastros</label>
                    <input type="number" id="swalLimite" class="form-control" min="1" max="100" value="${Number(atual?.limite_usos) || 20}">
                </div>
            </div>`,
        showCancelButton: true,
        confirmButtonText: "Gerar novo link",
        cancelButtonText: "Cancelar",
        preConfirm: () => ({
            validade: lerNumero("swalValidade", 1, 30, 7),
            limite: lerNumero("swalLimite", 1, 100, 20),
        }),
    });
    if (!isConfirmed) return;
    await gerarConvite(value.validade, value.limite, document.getElementById("btnRegerarConvite"));
}

async function desativarConvite() {
    const { isConfirmed } = await Swal.fire({
        icon: "warning",
        title: "Desativar link de convite?",
        text: "Ninguém mais conseguirá se cadastrar por este link. Quem já se cadastrou continua ativo.",
        showCancelButton: true,
        confirmButtonText: "Desativar",
        cancelButtonText: "Cancelar",
        confirmButtonColor: "#f06548",
    });
    if (!isConfirmed) return;
    try {
        await conviteFetch("", { method: "DELETE" });
        CONVITE_STATE.convite = null;
        renderConvite();
    } catch (err) {
        setConviteErro(err.message);
    }
}

function initConviteMotoboy() {
    const btn = document.getElementById("btnConvidarMotoboy");
    if (!btn) return;
    btn.addEventListener("click", openConviteModal);

    document.getElementById("btnGerarConvite").addEventListener("click", (ev) => {
        gerarConvite(
            lerNumero("conviteValidade", 1, 30, 7),
            lerNumero("conviteLimite", 1, 100, 20),
            ev.currentTarget
        );
    });
    document.getElementById("btnCopiarConvite").addEventListener("click", copiarConvite);
    document.getElementById("btnRegerarConvite").addEventListener("click", regerarConvite);
    document.getElementById("btnDesativarConvite").addEventListener("click", desativarConvite);

    document.getElementById("conviteCadastros").addEventListener("click", (ev) => {
        const editBtn = ev.target.closest("[data-convite-edit]");
        if (!editBtn) return;
        const userId = Number(editBtn.dataset.conviteEdit);
        const modalEl = document.getElementById("modalConvite");
        modalEl.addEventListener("hidden.bs.modal", () => openEdit(userId), { once: true });
        bootstrap.Modal.getOrCreateInstance(modalEl).hide();
    });

    document.getElementById("modalConvite").addEventListener("hidden.bs.modal", () => {
        loadUsers();
    });
}

function toggleMotoboySection() {
    const role = Number(document.getElementById("role").value);
    const colUser = document.getElementById("colUser");
    const colMotoboy = document.getElementById("colMotoboy");
    const ignorarColeta = (CURRENT_USER && CURRENT_USER.ignorar_coleta) || false;
    const entradaOn = !!(CURRENT_USER && CURRENT_USER.entrada_obrigatoria_habilitada);
    document.getElementById("coletaPermissaoFormGroup")?.classList.toggle("d-none", ignorarColeta);
    document.getElementById("coletaPermissaoDetailGroup")?.classList.toggle("d-none", ignorarColeta);
    // Entrada fica sempre visível no cadastro do motoboy; só desabilita sem Controle de entrada.
    document.getElementById("entradaPermissaoFormGroup")?.classList.remove("d-none");
    document.getElementById("entradaPermissaoDetailGroup")?.classList.remove("d-none");
    const entradaHint = document.getElementById("podeRealizarEntradaHint");
    if (entradaHint) {
      entradaHint.textContent = entradaOn
        ? "Exceção em relação ao padrão da base (Políticas gerais)."
        : "Disponível somente com Controle de entrada ativo nas Políticas gerais.";
    }

    // Username obrigatório para staff (não motoboy). E-mail é sempre opcional.
    const usernameRequired = (role !== 4);
    const reqUsername = document.getElementById("reqUsername");
    if (reqUsername) reqUsername.style.display = usernameRequired ? "" : "none";
    const reqEmail = document.getElementById("reqEmail");
    if (reqEmail) reqEmail.style.display = "none";
    const usernameEl = document.getElementById("username");
    const emailEl = document.getElementById("email");
    const passwordEl = document.getElementById("password");
    const passwordConfirmEl = document.getElementById("passwordConfirm");
    if (usernameEl) {
        if (usernameRequired) {
            usernameEl.classList.add("field-required");
            usernameEl.setAttribute("required", "required");
        } else {
            usernameEl.classList.remove("field-required");
            usernameEl.removeAttribute("required");
        }
    }
    if (emailEl) {
        emailEl.classList.remove("field-required");
        emailEl.removeAttribute("required");
    }
    [passwordEl, passwordConfirmEl].forEach(el => {
        if (!el) return;
        el.classList.remove("field-required");
        el.removeAttribute("required");
    });

    if (role === 4) {
        colUser.classList.remove("col-12");
        colUser.classList.add("col-6");
        colMotoboy.classList.remove("d-none");
        document.getElementById("podeLerColeta").disabled = ignorarColeta;
        if (ignorarColeta) document.getElementById("podeLerColeta").checked = false;
        const podeEntradaEl = document.getElementById("podeRealizarEntrada");
        if (podeEntradaEl) {
            podeEntradaEl.disabled = !entradaOn;
            if (!entradaOn) podeEntradaEl.checked = false;
        }
        toggleAvulsoExigeFotoVisibility();
    } else {
        colUser.classList.remove("col-6");
        colUser.classList.add("col-12");
        colMotoboy.classList.add("d-none");
    }
    const modalBody = document.querySelector("#oc-user .modal-body");
    if (modalBody) modalBody.scrollTop = 0;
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

function fillAvulsoCheckboxes(obj, coletaEl, saidaEl) {
    const src = obj || {};
    const hasColeta = Object.prototype.hasOwnProperty.call(src, "pode_criar_avulso_coleta");
    const hasSaida = Object.prototype.hasOwnProperty.call(src, "pode_criar_avulso_saida");
    if (hasColeta || hasSaida) {
        if (coletaEl) coletaEl.checked = asBoolFlag(src.pode_criar_avulso_coleta, true);
        if (saidaEl) saidaEl.checked = asBoolFlag(src.pode_criar_avulso_saida, false);
        return;
    }
    if (coletaEl) coletaEl.checked = true;
    if (saidaEl) saidaEl.checked = false;
}

function flagAvulsoNovo(obj, key) {
    const src = obj || {};
    if (Object.prototype.hasOwnProperty.call(src, key)) return asBoolFlag(src[key], false);
    return false;
}

function toggleAvulsoExigeFotoVisibility() {
    const coletaEl = document.getElementById("podeCriarAvulsoColeta");
    const saidaEl = document.getElementById("podeCriarAvulsoSaida");
    const wrap = document.getElementById("avulsoExigeFotoWrap");
    const exigeEl = document.getElementById("avulsoExigeFoto");
    if (!wrap) return;
    const show = !!(coletaEl?.checked || saidaEl?.checked);
    wrap.classList.toggle("d-none", !show);
    if (!show && exigeEl) exigeEl.checked = false;
}

/** Cache dos padrões do Owner (GET /politicas) para herança no formulário. */
let cachedPadroesMotoboy = null;

const PRESET_PADROES_MOTOBOY = {
    pode_realizar_coleta: false,
    pode_realizar_entrada: false,
    pode_ler_saida: true,
    pode_digitar_codigo_manual: false,
    pode_criar_avulso_coleta: true,
    pode_criar_avulso_saida: false,
    avulso_exige_foto: true,
};

async function ensurePadroesMotoboyCached() {
    let pad = { ...PRESET_PADROES_MOTOBOY };
    try {
        const r = await fetch(`${API_BASE}/politicas`, {
            credentials: "include",
            headers: { Accept: "application/json" },
        });
        if (r.ok) {
            const data = await r.json();
            if (data?.padroes_motoboy) pad = { ...PRESET_PADROES_MOTOBOY, ...data.padroes_motoboy };
        }
    } catch (_) {}
    cachedPadroesMotoboy = pad;
    return pad;
}

/** Ao habilitar "Pode realizar coleta", herda avulso coleta + foto da política. */
async function applyAvulsoFromPoliticaOnColetaEnable() {
    const pad = await ensurePadroesMotoboyCached();
    const coletaEl = document.getElementById("podeCriarAvulsoColeta");
    const fotoEl = document.getElementById("avulsoExigeFoto");
    if (coletaEl && asBoolFlag(pad.pode_criar_avulso_coleta, true)) {
        coletaEl.checked = true;
    }
    toggleAvulsoExigeFotoVisibility();
    if (fotoEl && (coletaEl?.checked || document.getElementById("podeCriarAvulsoSaida")?.checked)) {
        if (asBoolFlag(pad.avulso_exige_foto, true)) fotoEl.checked = true;
    }
}


// =====================================================================
// CARREGAR USERS
// =====================================================================

async function loadUsers() {

    document.getElementById("tbody-users").innerHTML = `
        <tr><td colspan="8" class="text-center py-4 text-muted">Carregando...</td></tr>
    `;

    try {
        const resp = await fetch(`${API}/all`, { credentials: "include" });
        let errMsg = "Falha ao carregar usuários.";
        if (!resp.ok) {
            try {
                const body = await resp.json();
                if (body && typeof body.detail === "string") errMsg = body.detail;
                else if (body && Array.isArray(body.detail)) errMsg = body.detail.map(d => d.msg || d).join("; ");
            } catch (_) {}
            throw new Error(errMsg);
        }

        let users = await resp.json();

        // Remove o próprio usuário da listagem
        users = users.filter(u => u.id !== CURRENT_USER.id);

        ALL_USERS = users;
        applyFilters();

    } catch (err) {
        console.error(err);
        const msg = (err && err.message) || "Erro ao carregar usuários.";
        document.getElementById("tbody-users").innerHTML = `
            <tr><td colspan="8" class="text-center text-danger py-4">${msg}</td></tr>
        `;
    }
}


// =====================================================================
// FILTROS
// =====================================================================

function applyFilters() {
    const onlyActives = document.getElementById("toggleAtivos").checked;
    const q = document.getElementById("search").value.trim().toLowerCase();
    const roleFilterEl = document.getElementById("filterRole");
    const roleFilter = roleFilterEl ? roleFilterEl.value : "all";

    FILTERED = ALL_USERS.filter(u => {

        if (onlyActives && !u.status) return false;

        if (roleFilter !== "all") {
            const roleNum = Number(roleFilter);
            if (Number(u.role) !== roleNum) return false;
        }

        return (
            (u.nome || "").toLowerCase().includes(q) ||
            (u.sobrenome || "").toLowerCase().includes(q) ||
            (u.email || "").toLowerCase().includes(q) ||
            (u.username || "").toLowerCase().includes(q)
        );
    });

    // Ordenar por nome (asc) e, em seguida, sobrenome — padrão pt-BR
    FILTERED.sort((a, b) => {
        const nomeA = (typeof window.formatPersonName === "function")
          ? window.formatPersonName(a.nome || "")
          : (a.nome || "");
        const nomeB = (typeof window.formatPersonName === "function")
          ? window.formatPersonName(b.nome || "")
          : (b.nome || "");
        const cmpNome = (typeof window.comparePersonNames === "function")
          ? window.comparePersonNames(nomeA, nomeB)
          : nomeA.localeCompare(nomeB, "pt-BR", { sensitivity: "base" });
        if (cmpNome !== 0) return cmpNome;
        const sobA = (typeof window.formatPersonName === "function")
          ? window.formatPersonName(a.sobrenome || "")
          : (a.sobrenome || "");
        const sobB = (typeof window.formatPersonName === "function")
          ? window.formatPersonName(b.sobrenome || "")
          : (b.sobrenome || "");
        return (typeof window.comparePersonNames === "function")
          ? window.comparePersonNames(sobA, sobB)
          : sobA.localeCompare(sobB, "pt-BR", { sensitivity: "base" });
    });

    CURRENT_PAGE = 1;
    renderTable();
}


// =====================================================================
// RENDERIZA TABELA
// =====================================================================

function renderTable() {
    const tbody = document.getElementById("tbody-users");
    const empty = document.getElementById("empty");
    const pageInfo = document.getElementById("page-info-users");

    if (FILTERED.length === 0) {
        tbody.innerHTML = "";
        empty.classList.remove("d-none");
        if (pageInfo) pageInfo.textContent = "Nenhum item";
        return;
    } else {
        empty.classList.add("d-none");
    }

    const start = (CURRENT_PAGE - 1) * PER_PAGE;
    const end = Math.min(start + PER_PAGE, FILTERED.length);
    const rows = FILTERED.slice(start, end);

    tbody.innerHTML = rows.map(u => {

        const roleName = roleDisplayName(u.role);

        return `
        <tr data-id="${u.id}" data-role="${u.role ?? ""}">
            <td><input class="form-check-input row-select" type="checkbox"></td>
            <td>${(typeof window.formatPersonName === "function" ? window.formatPersonName(u.nome || "") : (u.nome || "")) || "-"}</td>
            <td>${(typeof window.formatPersonName === "function" ? window.formatPersonName(u.sobrenome || "") : (u.sobrenome || "")) || "-"}</td>
            <td>${formatDataNascimento(u.data_nascimento)}</td>
            <td>${u.username}</td>
            <td>${u.email || "—"}</td>
           <td>
    ${(() => {
        const formatted = u.contato ? maskCellphone(u.contato) : null;
        const link = gerarLinkWhatsapp(u.contato);

        if (!formatted) return "-";        // sem contato
        if (!link) return formatted;       // contato inválido → exibe sem link

        return `
            <a href="${link}" target="_blank" class="text-success">
                <i class="ri-whatsapp-line me-1"></i>${formatted}
            </a>`;
    })()}
</td>
            <td>${roleName}</td>
            <td>${u.status ? "Ativo" : "Inativo"}</td>
        </tr>`;
    }).join("");

    setupRowSelection();
    renderPagination();
    if (pageInfo) {
        pageInfo.textContent = `Exibindo ${start + 1} a ${end} de ${FILTERED.length}`;
    }
    showMotoboyDetailEmpty();
}


// =====================================================================
// SELEÇÃO
// =====================================================================

function setupRowSelection() {
    const updateRowStyles = () => {
        document.querySelectorAll("#tbody-users tr").forEach(tr => {
            const chk = tr.querySelector(".row-select");
            tr.classList.toggle("row-selected", chk && chk.checked);
        });
    };
    document.querySelectorAll(".row-select").forEach(chk => {
        chk.addEventListener("change", () => {
            // Permitir seleção de apenas um usuário por vez
            if (chk.checked) {
                document.querySelectorAll(".row-select").forEach(other => {
                    if (other !== chk) {
                        other.checked = false;
                    }
                });
            }

            updateRowStyles();
            const ids = getSelectedIds();
            const tr = ids.length === 1 ? document.querySelector(`tr[data-id="${ids[0]}"]`) : null;
            const isMotoboy = tr && Number(tr.dataset.role) === 4;
            document.getElementById("btnHeaderEdit").disabled = ids.length !== 1;
            document.getElementById("btnHeaderDel").disabled = ids.length < 1;
            const btnReset = document.getElementById("btnHeaderReset");
            if (btnReset) {
                btnReset.disabled = ids.length !== 1;
            }
            const btnMotoboyOperacional = document.getElementById("btnHeaderMotoboyOperacional");
            if (btnMotoboyOperacional) {
                const staffRole = tr && isStaffOperacionalRole(tr.dataset.role);
                btnMotoboyOperacional.disabled = ids.length !== 1 || !staffRole;
            }
            if (ids.length === 1 && isMotoboy) {
                loadMotoboyDetailById(ids[0]);
            } else {
                showMotoboyDetailEmpty();
            }
        });
    });
}

function getSelectedIds() {
    return [...document.querySelectorAll(".row-select:checked")]
        .map(el => Number(el.closest("tr").dataset.id));
}

function getSelectedRoles() {
    return [...document.querySelectorAll(".row-select:checked")]
        .map(el => Number(el.closest("tr").dataset.role));
}


// =====================================================================
// PAGINAÇÃO
// =====================================================================

function changePage(delta) {
    const total = Math.ceil(FILTERED.length / PER_PAGE);
    CURRENT_PAGE += delta;

    if (CURRENT_PAGE < 1) CURRENT_PAGE = 1;
    if (CURRENT_PAGE > total) CURRENT_PAGE = total;

    renderTable();
}

function renderPagination() {
    const totalPages = Math.max(1, Math.ceil(FILTERED.length / PER_PAGE));

    document.getElementById("pg-prev").classList.toggle("disabled", CURRENT_PAGE <= 1 || totalPages <= 1);
    document.getElementById("pg-next").classList.toggle("disabled", CURRENT_PAGE >= totalPages || totalPages <= 1);

    const ul = document.getElementById("pg-numbers");
    ul.innerHTML = "";

    if (totalPages > 1) {
        for (let i = 1; i <= totalPages; i++) {
            ul.innerHTML += `
                <li class="page-item ${i === CURRENT_PAGE ? "active" : ""}">
                    <a class="page-link" href="javascript:void(0);" onclick="goToPage(${i})">${i}</a>
                </li>`;
        }
    }
}

function goToPage(n) {
    CURRENT_PAGE = n;
    renderTable();
}


// =====================================================================
// CREATE
// =====================================================================

async function applyPadroesMotoboyDefaults() {
    const pad = await ensurePadroesMotoboyCached();
    document.getElementById("podeLerColeta").checked = !!pad.pode_realizar_coleta;
    const entradaOnPad = !!(CURRENT_USER && CURRENT_USER.entrada_obrigatoria_habilitada);
    const podeEntradaPad = document.getElementById("podeRealizarEntrada");
    if (podeEntradaPad) podeEntradaPad.checked = !!pad.pode_realizar_entrada && entradaOnPad;
    document.getElementById("podeLerSaida").checked = pad.pode_ler_saida !== false;
    document.getElementById("podeDigitarCodigoManual").checked = !!pad.pode_digitar_codigo_manual;
    const podeAvulsoColetaCreate = document.getElementById("podeCriarAvulsoColeta");
    const podeAvulsoSaidaCreate = document.getElementById("podeCriarAvulsoSaida");
    fillAvulsoCheckboxes(pad, podeAvulsoColetaCreate, podeAvulsoSaidaCreate);
    const avulsoExigeCreate = document.getElementById("avulsoExigeFoto");
    const anyCreate = !!(podeAvulsoColetaCreate?.checked || podeAvulsoSaidaCreate?.checked);
    toggleAvulsoExigeFotoVisibility();
    if (avulsoExigeCreate) {
        avulsoExigeCreate.checked = !!(anyCreate && pad.avulso_exige_foto);
    }
}

async function openCreate() {
    await refreshCurrentUserFlags();
    document.getElementById("ocLabel").textContent = "Novo Usuário";
    document.getElementById("userId").value = "";

    document.getElementById("nome").value = "";
    document.getElementById("sobrenome").value = "";
    document.getElementById("dataNascimento").value = "";
    document.getElementById("username").value = "";
    document.getElementById("contato").value = "";
    document.getElementById("email").value = "";
    document.getElementById("password").value = "";
    document.getElementById("passwordConfirm").value = "";
    document.getElementById("statusToggle").checked = true;
    ensureRootRoleOptions();
    document.getElementById("role").value = 2;

    document.getElementById("documento").value = "";
    const cnpjEl = document.getElementById("cnpj");
    if (cnpjEl) cnpjEl.value = "";
    const chavePixEl = document.getElementById("chavePix");
    if (chavePixEl) chavePixEl.value = "";
    document.getElementById("cep").value = "";
    document.getElementById("rua").value = "";
    document.getElementById("numero").value = "";
    document.getElementById("complemento").value = "";
    document.getElementById("bairro").value = "";
    document.getElementById("cidade").value = "";
    document.getElementById("estado").value = "";
    await applyPadroesMotoboyDefaults();

    document.getElementById("groupPassword").classList.remove("d-none");
    document.getElementById("groupPasswordConfirm").classList.remove("d-none");
    document.getElementById("password").classList.remove("is-invalid");
    document.getElementById("passwordConfirm").classList.remove("is-invalid");
    toggleMotoboySection();
    clearMotoboyValidation();

    new bootstrap.Modal("#oc-user").show();
}

function clearMotoboyValidation() {
    ["documento", "cnpj", "chavePix", "cep", "rua", "numero", "bairro", "cidade", "username", "email", "password", "passwordConfirm"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.remove("is-invalid");
    });
}


// =====================================================================
// EDIT
// =====================================================================

function openEditFromSelection() {
    const ids = getSelectedIds();
    if (ids.length === 1) openEdit(ids[0]);
}

async function openEdit(id) {
    await refreshCurrentUserFlags();
    const data = await fetch(`${API}/${id}`, { credentials: "include" })
        .then(r => r.json());

    document.getElementById("ocLabel").textContent = "Editar Usuário";
    document.getElementById("userId").value = id;

    document.getElementById("nome").value = data.nome || "";
    document.getElementById("sobrenome").value = data.sobrenome || "";
    document.getElementById("dataNascimento").value = (data.data_nascimento || "").toString().slice(0, 10);
    document.getElementById("username").value = data.username;
    document.getElementById("contato").value = data.contato || "";
    document.getElementById("email").value = data.email || "";
    document.getElementById("statusToggle").checked = data.status;
    ensureRootRoleOptions();
    const roleVal = Number(data.role);
    document.getElementById("role").value = Number.isFinite(roleVal) ? String(roleVal) : "2";

    const m = data.motoboy || {};
    document.getElementById("documento").value = m.documento || "";
    const cnpjEl = document.getElementById("cnpj");
    if (cnpjEl) cnpjEl.value = m.cnpj || "";
    const chavePixEl = document.getElementById("chavePix");
    if (chavePixEl) chavePixEl.value = m.chave_pix || "";
    document.getElementById("cep").value = m.cep || "";
    document.getElementById("rua").value = m.rua || "";
    document.getElementById("numero").value = m.numero || "";
    document.getElementById("complemento").value = m.complemento || "";
    document.getElementById("bairro").value = m.bairro || "";
    document.getElementById("cidade").value = m.cidade || "";
    document.getElementById("estado").value = m.estado || "";
    document.getElementById("podeLerColeta").checked = !!(m.pode_realizar_coleta ?? m.pode_ler_coleta);
    const entradaOnEdit = !!(CURRENT_USER && CURRENT_USER.entrada_obrigatoria_habilitada);
    const podeEntradaEdit = document.getElementById("podeRealizarEntrada");
    if (podeEntradaEdit) podeEntradaEdit.checked = !!m.pode_realizar_entrada && entradaOnEdit;
    document.getElementById("podeLerSaida").checked = m.pode_ler_saida !== false;
    document.getElementById("podeDigitarCodigoManual").checked = !!m.pode_digitar_codigo_manual;
    const podeAvulsoColetaEdit = document.getElementById("podeCriarAvulsoColeta");
    const podeAvulsoSaidaEdit = document.getElementById("podeCriarAvulsoSaida");
    fillAvulsoCheckboxes(m, podeAvulsoColetaEdit, podeAvulsoSaidaEdit);
    const avulsoExigeEdit = document.getElementById("avulsoExigeFoto");
    const anyAvulsoEdit = !!(podeAvulsoColetaEdit?.checked || podeAvulsoSaidaEdit?.checked);
    toggleAvulsoExigeFotoVisibility();
    if (avulsoExigeEdit) {
        avulsoExigeEdit.checked = !!(anyAvulsoEdit && m.avulso_exige_foto);
    }

    document.getElementById("groupPassword").classList.add("d-none");
    document.getElementById("groupPasswordConfirm").classList.add("d-none");
    toggleMotoboySection();
    clearMotoboyValidation();

    new bootstrap.Modal("#oc-user").show();
}

// =====================================================================
// DETAIL MOTOBOY (exibido ao selecionar, igual Entregadores)
// =====================================================================
function showMotoboyDetailEmpty() {
    const wrap = document.getElementById("motoboy-detail");
    if (!wrap) return;
    wrap.classList.remove("d-none");
    document.getElementById("motoboy-empty")?.classList.remove("d-none");
    document.getElementById("motoboy-content")?.classList.add("d-none");
    const nm = document.getElementById("motoboy-detail-nome");
    if (nm) nm.textContent = "";
}

function renderMotoboyDetail(data) {
    const wrap = document.getElementById("motoboy-detail");
    if (!wrap) return;
    const m = data.motoboy || {};
    const nome = [data.nome, data.sobrenome].filter(Boolean).join(" ").trim();
    const nmEl = document.getElementById("motoboy-detail-nome");
    if (nmEl) nmEl.textContent = nome ? `(${nome})` : "";

    const assign = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.textContent = v || "—";
    };
    assign("d-documento", m.documento);
    assign("d-cnpj", m.cnpj);
    assign("d-chave-pix", m.chave_pix);
    assign("d-contato", data.contato ? maskCellphone(data.contato) : null);
    assign("d-rua", m.rua);
    assign("d-numero", m.numero);
    assign("d-complemento", m.complemento);
    assign("d-bairro", m.bairro);
    assign("d-cidade", m.cidade);
    assign("d-cep", m.cep);
    assign("d-pode-coleta", (m.pode_realizar_coleta ?? m.pode_ler_coleta) ? "Sim" : "Não");
    assign("d-pode-entrada", m.pode_realizar_entrada ? "Sim" : "Não");
    assign("d-pode-saida", m.pode_ler_saida !== false ? "Sim" : "Não");
    assign("d-pode-codigo-manual", m.pode_digitar_codigo_manual ? "Sim" : "Não");
    assign("d-pode-criar-avulso-coleta", flagAvulsoNovo(m, "pode_criar_avulso_coleta") ? "Sim" : "Não");
    assign("d-pode-criar-avulso-saida", flagAvulsoNovo(m, "pode_criar_avulso_saida") ? "Sim" : "Não");
    assign("d-avulso-exige-foto", m.avulso_exige_foto ? "Sim" : "Não");

    wrap.classList.remove("d-none");
    document.getElementById("motoboy-empty")?.classList.add("d-none");
    document.getElementById("motoboy-content")?.classList.remove("d-none");
}

async function loadMotoboyDetailById(userId) {
    try {
        const data = await fetch(`${API}/${userId}`, { credentials: "include" }).then(r => r.json());
        if (data.role === 4 && data.motoboy) {
            renderMotoboyDetail(data);
        } else {
            showMotoboyDetailEmpty();
        }
    } catch {
        showMotoboyDetailEmpty();
    }
}


// =====================================================================
// SALVAR (CREATE / UPDATE) — versão corrigida com validação + erro 401
// =====================================================================

async function saveUser(ev) {
    ev.preventDefault();

    const id = document.getElementById("userId").value;

    const nome = document.getElementById("nome").value.trim();
    const sobrenome = document.getElementById("sobrenome").value.trim();
    const username = document.getElementById("username").value.trim();
    const contato = document.getElementById("contato").value.trim();
    const email = document.getElementById("email").value.trim();
    const senha = document.getElementById("password").value.trim();
    const status = document.getElementById("statusToggle").checked;
    const role = Number(document.getElementById("role").value);

    // -------------------------------------------------------
    // VALIDAÇÃO
    // -------------------------------------------------------
    const erros = [];
    clearMotoboyValidation();

    if (!nome) erros.push("Nome é obrigatório.");
    if (!sobrenome) erros.push("Sobrenome é obrigatório.");
    if (!contato) erros.push("Contato é obrigatório.");

    if (role === 0 && !isCurrentUserRoot()) {
        erros.push("Não é permitido criar ou promover usuário root.");
    }

    // Username obrigatório para staff; e-mail opcional (valida formato se preenchido).
    const usernameRequired = (role !== 4);
    if (usernameRequired && !username) {
        erros.push("Username é obrigatório para este perfil.");
        document.getElementById("username").classList.add("is-invalid");
    }
    if (email && !/^[^@]+@[^@]+\.[^@]+$/.test(email)) {
        erros.push("Formato de e-mail inválido.");
        document.getElementById("email").classList.add("is-invalid");
    }

    const isNew = !id;
    const senhaConfirm = document.getElementById("passwordConfirm").value.trim();
    if (isNew && (senha || senhaConfirm)) {
        if (senha.length < 4) {
            erros.push("Senha deve ter no mínimo 4 caracteres.");
            document.getElementById("password").classList.add("is-invalid");
        } else if (senha !== senhaConfirm) {
            erros.push("As senhas não coincidem.");
            document.getElementById("password").classList.add("is-invalid");
            document.getElementById("passwordConfirm").classList.add("is-invalid");
        }
    }

    if (role === 4) {
        const doc = (document.getElementById("documento").value || "").replace(/\D/g, "");
        const cnpj = (document.getElementById("cnpj").value || "").replace(/\D/g, "");
        const rua = document.getElementById("rua").value.trim();
        const num = document.getElementById("numero").value.trim();
        const bairro = document.getElementById("bairro").value.trim();
        const cidade = document.getElementById("cidade").value.trim();
        const cep = (document.getElementById("cep").value || "").replace(/\D/g, "");
        if (!doc) { erros.push("Documento é obrigatório para Motoboy."); document.getElementById("documento").classList.add("is-invalid"); }
        if (!rua) { erros.push("Rua é obrigatória."); document.getElementById("rua").classList.add("is-invalid"); }
        if (!num) { erros.push("Número é obrigatório."); document.getElementById("numero").classList.add("is-invalid"); }
        if (!bairro) { erros.push("Bairro é obrigatório."); document.getElementById("bairro").classList.add("is-invalid"); }
        if (!cidade) { erros.push("Cidade é obrigatória."); document.getElementById("cidade").classList.add("is-invalid"); }
        if (cep.length !== 8) { erros.push("CEP inválido (8 dígitos)."); document.getElementById("cep").classList.add("is-invalid"); }
    }

    if (erros.length > 0) {
        Swal.fire({
            icon: "error",
            title: "Corrija os campos obrigatórios",
            html: erros.join("<br>")
        });
        return;
    }

    // -------------------------------------------------------
    // MONTAR PAYLOAD
    // -------------------------------------------------------
    const payload = {
        nome,
        sobrenome,
        username,
        contato: contato.replace(/\D/g, ""),
        email: email || null,
        status,
        role,
        data_nascimento: (document.getElementById("dataNascimento").value || "").trim() || null
    };

    if (isNew) payload.password = senha;

    if (role === 4) {
        payload.documento = (document.getElementById("documento").value || "").replace(/\D/g, "");
        payload.cnpj = (document.getElementById("cnpj").value || "").replace(/\D/g, "");
        payload.chave_pix = (document.getElementById("chavePix").value || "").trim() || null;
        payload.rua = document.getElementById("rua").value.trim();
        payload.numero = document.getElementById("numero").value.trim();
        payload.complemento = document.getElementById("complemento").value.trim() || null;
        payload.bairro = document.getElementById("bairro").value.trim();
        payload.cidade = document.getElementById("cidade").value.trim();
        payload.estado = document.getElementById("estado").value.trim() || null;
        payload.cep = (document.getElementById("cep").value || "").replace(/\D/g, "");
        payload.pode_realizar_coleta = document.getElementById("podeLerColeta").checked;
        payload.pode_ler_coleta = payload.pode_realizar_coleta;
        const entradaOnSave = !!(CURRENT_USER && CURRENT_USER.entrada_obrigatoria_habilitada);
        payload.pode_realizar_entrada = entradaOnSave && !!document.getElementById("podeRealizarEntrada")?.checked;
        payload.pode_ler_saida = document.getElementById("podeLerSaida").checked;
        payload.pode_digitar_codigo_manual = document.getElementById("podeDigitarCodigoManual").checked;
        const podeAvulsoColetaEl = document.getElementById("podeCriarAvulsoColeta");
        const podeAvulsoSaidaEl = document.getElementById("podeCriarAvulsoSaida");
        const avulsoExigeEl = document.getElementById("avulsoExigeFoto");
        const podeColeta = podeAvulsoColetaEl ? podeAvulsoColetaEl.checked : true;
        const podeSaida = podeAvulsoSaidaEl ? podeAvulsoSaidaEl.checked : true;
        payload.pode_criar_avulso_coleta = podeColeta;
        payload.pode_criar_avulso_saida = podeSaida;
        payload.avulso_exige_foto = (podeColeta || podeSaida) && avulsoExigeEl ? !!avulsoExigeEl.checked : false;
    }

    try {
        const resp = await fetch(isNew ? `${API}/` : `${API}/${id}`, {
            method: isNew ? "POST" : "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
        });

        // -------------------------------------------------------
        // TRATAR ERROS DO BACKEND
        // -------------------------------------------------------
        if (!resp.ok) {

            // 🔥 se for sessão expirada → redireciona
            if (resp.status === 401) {
                Swal.fire({
                    icon: "warning",
                    title: "Sessão expirada",
                    text: "Faça login novamente para continuar."
                }).then(() => location.href = "login.html");
                return;
            }

            // extrai detalhes do erro
            let mensagem = "Erro ao salvar.";
            let usarHtml = false;
            try {
                const json = await resp.json();
                if (json.detail) {
                    if (Array.isArray(json.detail)) {
                        mensagem = json.detail.map(e => `• ${e.msg}`).join("<br>");
                        usarHtml = true;
                    } else if (typeof json.detail === "object" && json.detail.message) {
                        mensagem = String(json.detail.message);
                    } else {
                        mensagem = String(json.detail);
                    }
                }
            } catch {}

            Swal.fire({
                icon: "error",
                title: "Erro ao salvar",
                ...(usarHtml ? { html: mensagem } : { text: mensagem }),
            });

            return;
        }

        // -------------------------------------------------------
        // SUCESSO!
        // -------------------------------------------------------
        Swal.fire({
            icon: "success",
            title: "Salvo com sucesso!",
            timer: 1200,
            showConfirmButton: false
        });

        bootstrap.Modal.getInstance(document.getElementById("oc-user")).hide();
        loadUsers();

    } catch (err) {
        Swal.fire({
            icon: "error",
            title: "Erro inesperado",
            text: err.message
        });
    }
}


// =====================================================================
// DELETE
// =====================================================================

function deleteFromSelection() {
    const ids = getSelectedIds();
    if (ids.length < 1) return;

    if (!isCurrentUserRoot()) {
        const hasRoot = getSelectedUserRows().some(tr => Number(tr.dataset.role) === 0);
        if (hasRoot) {
            Swal.fire({
                icon: "error",
                title: "Não permitido",
                text: "Não é permitido excluir usuário root."
            });
            return;
        }
    }

    Swal.fire({
        icon: "warning",
        title: "Excluir usuário?",
        text: `Você está prestes a excluir ${ids.length} usuário(s). Esta ação é irreversível.`,
        showCancelButton: true,
        confirmButtonText: "Excluir",
        cancelButtonText: "Cancelar"
    }).then(result => {
        if (result.isConfirmed) deleteUsers(ids);
    });
}

async function deleteUsers(ids) {
    try {
        const falhas = [];
        for (const id of ids) {
            const resp = await fetch(`${API}/${id}`, {
                method: "DELETE",
                credentials: "include"
            });
            if (!resp.ok) {
                let detail = "";
                try {
                    const body = await resp.json();
                    detail = body?.detail || body?.message || "";
                } catch (_) {}
                falhas.push(`${id}${detail ? ` (${detail})` : ""}`);
            }
        }

        if (falhas.length) {
            Swal.fire({
                icon: "error",
                title: "Falha ao excluir",
                text: `Não foi possível excluir: ${falhas.join(", ")}`
            });
        } else {
            Swal.fire({
                icon: "success",
                title: "Excluído!",
                timer: 1000,
                showConfirmButton: false
            });
        }

        loadUsers();

    } catch (err) {
        Swal.fire({
            icon: "error",
            title: "Erro ao excluir",
            text: err.message
        });
    }
}


// =====================================================================
// RESET DE SENHA
// =====================================================================

async function resetPasswordFromSelection() {
    const ids = getSelectedIds();
    if (ids.length !== 1) return;
    const id = ids[0];

    const tr = document.querySelector(`#tbody-users tr[data-id="${id}"]`);
    const nome = tr ? (tr.children[1]?.textContent || "").trim() : "";
    const targetRole = tr ? Number(tr.dataset.role) : null;

    if (!isCurrentUserRoot() && targetRole === 0) {
        await Swal.fire({
            icon: "error",
            title: "Não permitido",
            text: "Não é permitido resetar senha de usuário root."
        });
        return;
    }

    const { isConfirmed } = await Swal.fire({
        icon: "warning",
        title: "Resetar senha do usuário?",
        html: `
            <p>Você está prestes a redefinir a senha do usuário <strong>${nome || id}</strong>.</p>
            <p>A nova senha será <strong>123456</strong> e o usuário será obrigado a trocá-la no próximo login.</p>
        `,
        showCancelButton: true,
        confirmButtonText: "Sim, resetar",
        cancelButtonText: "Cancelar",
    });

    if (!isConfirmed) return;

    try {
        const resp = await fetch(`${API}/${id}/reset-password`, {
            method: "POST",
            credentials: "include",
        });

        if (!resp.ok) {
            if (resp.status === 401) {
                await Swal.fire({
                    icon: "warning",
                    title: "Sessão expirada",
                    text: "Faça login novamente para continuar.",
                });
                location.href = "auth-signin-tracking-v2.html";
                return;
            }

            let mensagem = "Erro ao resetar senha.";
            try {
                const json = await resp.json();
                if (json.detail) mensagem = json.detail;
            } catch {}

            await Swal.fire({
                icon: "error",
                title: "Falha ao resetar",
                text: mensagem,
            });
            return;
        }

        await Swal.fire({
            icon: "success",
            title: "Senha redefinida!",
            html: "A nova senha padrão é <strong>123456</strong>.",
            timer: 2000,
            showConfirmButton: false,
        });

        loadUsers();
    } catch (err) {
        await Swal.fire({
            icon: "error",
            title: "Erro inesperado",
            text: err.message || "Falha ao resetar senha.",
        });
    }
}


// =====================================================================
// MOTOBOY OPERACIONAL (staff 0–2)
// =====================================================================

async function ensureMotoboyOperacionalFromSelection() {
    const ids = getSelectedIds();
    if (ids.length !== 1) return;
    const id = ids[0];

    const tr = document.querySelector(`#tbody-users tr[data-id="${id}"]`);
    const nome = tr ? (tr.children[1]?.textContent || "").trim() : "";
    const targetRole = tr ? Number(tr.dataset.role) : null;

    if (!isStaffOperacionalRole(targetRole)) {
        await Swal.fire({
            icon: "info",
            title: "Perfil incompatível",
            text: "Motoboy operacional aplica-se apenas a root, administrador ou operador.",
        });
        return;
    }

    if (!isCurrentUserRoot() && targetRole === 0) {
        await Swal.fire({
            icon: "error",
            title: "Não permitido",
            text: "Não é permitido alterar usuário root.",
        });
        return;
    }

    const { isConfirmed } = await Swal.fire({
        icon: "question",
        title: "Garantir Motoboy operacional?",
        html: `
            <p>Será criado ou reativado o perfil <strong>Motoboy operacional</strong> de
            <strong>${nome || id}</strong>, necessário para montar carga e creditar entregas no app.</p>
            <p class="text-muted mb-0">Não substitui o cadastro completo de motoboy (role Motoboy).</p>
        `,
        showCancelButton: true,
        confirmButtonText: "Garantir",
        cancelButtonText: "Cancelar",
    });

    if (!isConfirmed) return;

    try {
        const resp = await fetch(`${API}/${id}/motoboy-operacional/ensure`, {
            method: "POST",
            credentials: "include",
        });

        if (!resp.ok) {
            if (resp.status === 401) {
                await Swal.fire({
                    icon: "warning",
                    title: "Sessão expirada",
                    text: "Faça login novamente para continuar.",
                });
                location.href = "auth-signin-tracking-v2.html";
                return;
            }

            let mensagem = "Não foi possível garantir o Motoboy operacional.";
            try {
                const json = await resp.json();
                if (json.detail) {
                    if (typeof json.detail === "object" && json.detail.message) {
                        mensagem = String(json.detail.message);
                    } else {
                        mensagem = String(json.detail);
                    }
                }
            } catch {}

            await Swal.fire({
                icon: "error",
                title: "Falha na operação",
                text: mensagem,
            });
            return;
        }

        const data = await resp.json();
        const criado = !!data.created;
        await Swal.fire({
            icon: "success",
            title: criado ? "Perfil criado!" : "Perfil já existente",
            html: criado
                ? `Motoboy operacional criado (ID <strong>${data.motoboy_id}</strong>). O usuário já pode usar carga e crédito no app.`
                : `Motoboy operacional reativado ou atualizado (ID <strong>${data.motoboy_id}</strong>).`,
            timer: 2800,
            showConfirmButton: true,
        });
    } catch (err) {
        await Swal.fire({
            icon: "error",
            title: "Erro inesperado",
            text: err.message || "Falha ao garantir Motoboy operacional.",
        });
    }
}

/**
 * Página Autenticação — conectar contas (ML Int / Shopee), vincular a conta ao seller cadastrado e sincronizar.
 * ML: /api/ml-int/connect?state=sub_base, /api/ml-int/sellers, PATCH /api/ml-int/sellers/{id}/vinculo, DELETE /api/ml-int/sellers/{id}, POST /api/ml-int/sync-envios.
 * Shopee: /api/shopee/auth-url?redirect=1, /api/shopee/sellers, PATCH /api/shopee/sellers/{shop_id}/vinculo, DELETE /api/shopee/sellers/{shop_id}, POST /api/shopee/sync-envios.
 * Cada seller cadastrado aceita uma única conta por plataforma; o backend responde 409 (code seller_ja_vinculado) se já houver outra.
 * Ao voltar da autenticação (query ml=ok / shopee=ok), atualiza a lista e mostra feedback.
 * Acesso: role 0 (root) sempre; role 1 (admin) só quando tipo_owner === "base".
 */
const API_BASE = window.getTrackApiUrl();

let me = null;

const state = {
    contas: [],
    bases: [],
    filtro: "todas",
    busca: "",
    erro: false,
};

const PLATAFORMA = {
    mercado_livre: {
        nome: "Mercado Livre", sigla: "ML", classe: "bg-warning-subtle text-warning",
        idKey: "user_id_ml", rota: "ml-int", artigo: "do", tipoPedido: "Flex",
    },
    shopee: {
        nome: "Shopee", sigla: "SH", classe: "bg-danger-subtle text-danger",
        idKey: "shop_id", rota: "shopee", artigo: "da", tipoPedido: "Entrega Direta",
    },
};

const STATUS = {
    conectado: { texto: "Conectada", classe: "bg-success-subtle text-success" },
    expirado: { texto: "Sessão expirada", classe: "bg-warning-subtle text-warning" },
    requer_reautorizacao: { texto: "Requer nova autorização", classe: "bg-danger-subtle text-danger" },
};

document.addEventListener("DOMContentLoaded", async () => {
    me = await fetch(`${API_BASE}/auth/me`, { credentials: "include" })
        .then(r => r.ok ? r.json() : null);

    if (!me) {
        if (typeof Swal !== "undefined") {
            Swal.fire({ icon: "error", title: "Sessão inválida", text: "Faça login novamente." })
                .then(() => { window.location.href = "auth-signin-tracking-v2.html"; });
        } else {
            window.location.href = "auth-signin-tracking-v2.html";
        }
        return;
    }

    const role = Number(me.role);
    const tipoOwner = (me.tipo_owner || "").toLowerCase();
    const modoClientes = String(me.clientes_modo || (tipoOwner === "base" ? "sellers" : "bases")).toLowerCase();
    const trabalhaSellers = tipoOwner === "base" || modoClientes === "sellers" || modoClientes === "ambos";

    const allowed = role === 0 || (role === 1 && trabalhaSellers);
    if (!allowed) {
        if (typeof Swal !== "undefined") {
            Swal.fire({
                icon: "error",
                title: "Acesso negado",
                text: "Esta página é restrita a root ou a admin de operação que trabalha com sellers."
            }).then(() => { window.location.href = "index.html"; });
        } else {
            window.location.href = "index.html";
        }
        return;
    }

    initPage();
    checkReturnFromAuth();
});

function initPage() {
    loadSellers();
    loadCoberturaHub();

    document.getElementById("btnGerarLink").addEventListener("click", gerarLink);
    document.getElementById("btnCopiarLink").addEventListener("click", copiarLink);
    document.getElementById("btnAtualizarLista").addEventListener("click", () => loadSellers());
    document.querySelectorAll('input[name="platform"]').forEach(r => r.addEventListener("change", () => {
        document.getElementById("linkResult").classList.add("d-none");
        document.getElementById("authUrl").value = "";
    }));

    document.getElementById("filtrosContas").addEventListener("change", (ev) => {
        if (ev.target.name === "filtroContas") {
            state.filtro = ev.target.value;
            renderContas();
        }
    });
    let buscaTimer = null;
    document.getElementById("buscaContas").addEventListener("input", (ev) => {
        clearTimeout(buscaTimer);
        buscaTimer = setTimeout(() => {
            state.busca = ev.target.value;
            renderContas();
        }, 150);
    });

    const lista = document.getElementById("listaContas");
    lista.addEventListener("change", (ev) => {
        const sel = ev.target.closest("select[data-vinculo]");
        if (sel) aoTrocarVinculo(sel);
    });
    lista.addEventListener("click", (ev) => {
        const btnSync = ev.target.closest("button[data-sync]");
        if (btnSync) return sincronizarSeller(btnSync);
        const btnRemover = ev.target.closest("button[data-remover]");
        if (btnRemover) return removerAutenticacao(btnRemover);
        const btnReauth = ev.target.closest("button[data-reautorizar]");
        if (btnReauth) return irParaGerarLink(btnReauth.getAttribute("data-reautorizar"));
    });
    document.getElementById("estadoContas").addEventListener("click", (ev) => {
        if (ev.target.closest("[data-recarregar]")) loadSellers();
        if (ev.target.closest("[data-limpar-filtros]")) limparFiltros();
    });
}

// ───────────────────────── Utilidades ─────────────────────────

function escapeHtml(text) {
    if (text == null) return "";
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
}

function textoConflitoCobertura(loja, areas) {
    const nome = String(loja || "").trim();
    const area = String(areas || "").trim();
    if (nome && area) {
        return `A loja ${nome} já está autenticada em outra operação. Áreas em conflito: ${area}.`;
    }
    if (nome) {
        return `A loja ${nome} já está autenticada em outra operação com cobertura na mesma área.`;
    }
    return "Esta operação cobre a mesma área de outra operação já autenticada para a sua loja.";
}

function notificar(icon, title, text) {
    if (typeof Swal !== "undefined") {
        const multilinha = String(text || "").indexOf("\n") >= 0;
        Swal.fire({
            icon,
            title,
            ...(multilinha ? { html: String(text).split("\n").map(escapeHtml).join("<br>") } : { text }),
            timer: icon === "success" && !multilinha ? 2500 : undefined,
            showConfirmButton: icon !== "success" || multilinha,
        });
    } else {
        alert(text ? `${title}\n${text}` : title);
    }
}

async function lerErroDetalhe(res) {
    const err = await res.json().catch(() => ({}));
    return err && err.detail;
}

function mensagemDoDetalhe(d, fallback) {
    if (typeof d === "string" && d.trim()) return d.trim();
    if (d && typeof d.message === "string") return d.message;
    return fallback;
}

function normalizar(texto) {
    return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function nickDaConta(row) {
    const nick = (row.user_nickname_ml || row.user_nickname_shopee || "").trim();
    return nick || String(row.user_id_ml != null ? row.user_id_ml : row.shop_id);
}

function idDaConta(row) {
    return row.user_id_ml != null ? row.user_id_ml : row.shop_id;
}

function plataformaParam() {
    const sel = document.querySelector('input[name="platform"]:checked');
    return sel ? sel.value : "ml";
}

function nomeDaBase(idBase) {
    const b = state.bases.find(x => String(x.id_base) === String(idBase));
    return b ? (b.base || `#${b.id_base}`) : null;
}

/** Mapa "plataforma:id_base" → conta que já usa o seller naquela plataforma. */
function donosDosSellers() {
    const mapa = new Map();
    state.contas.forEach(c => {
        if (c.id_base != null) mapa.set(`${c.platform}:${c.id_base}`, c);
    });
    return mapa;
}

function chaveConta(row) {
    return `${row.platform}:${idDaConta(row)}`;
}

function contaPorChave(chave) {
    return state.contas.find(c => chaveConta(c) === chave);
}

function precisaAutorizacao(row) {
    return row.status && row.status !== "conectado";
}

function semSeller(row) {
    return row.id_base == null;
}

// ───────────────────────── Carregamento e render ─────────────────────────

async function loadSellers() {
    renderCarregando();
    try {
        const [mlIntRes, shopeeRes, basesRes] = await Promise.all([
            fetch(`${API_BASE}/ml-int/sellers`, { credentials: "include" }),
            fetch(`${API_BASE}/shopee/sellers`, { credentials: "include" }),
            fetch(`${API_BASE}/base/?status=ativo`, { credentials: "include" })
        ]);
        if (!mlIntRes.ok) throw new Error("ml-int");

        const mlIntList = await mlIntRes.json();
        const shopeeList = shopeeRes.ok ? await shopeeRes.json() : [];
        const basesAll = basesRes.ok ? await basesRes.json() : [];
        state.bases = (Array.isArray(basesAll) ? basesAll : []).filter((b) => !b.entrega_pedidos);

        state.contas = [
            ...mlIntList.map(x => ({ ...x, platform: "mercado_livre" })),
            ...shopeeList.map(x => ({ ...x, platform: "shopee" })),
        ].sort((a, b) => (b.criado_em || "").localeCompare(a.criado_em || ""));
        state.erro = false;
    } catch (_) {
        state.contas = [];
        state.erro = true;
    }
    renderContas();
}

function renderCarregando() {
    const lista = document.getElementById("listaContas");
    const estado = document.getElementById("estadoContas");
    estado.classList.add("d-none");
    lista.innerHTML = [0, 1].map(() => `
        <div class="list-group-item py-3 placeholder-glow" aria-hidden="true">
            <div class="d-flex align-items-center gap-3">
                <span class="placeholder rounded-circle" style="width:2.5rem;height:2.5rem"></span>
                <div class="flex-grow-1">
                    <span class="placeholder col-4 d-block mb-2"></span>
                    <span class="placeholder col-2 d-block"></span>
                </div>
                <span class="placeholder col-3"></span>
            </div>
        </div>`).join("");
}

function atualizarContadores() {
    const total = state.contas.length;
    const sem = state.contas.filter(semSeller).length;
    const atencao = state.contas.filter(precisaAutorizacao).length;
    const set = (k, v) => {
        const el = document.querySelector(`[data-contador="${k}"]`);
        if (el) el.textContent = String(v);
    };
    set("todas", total);
    set("sem_seller", sem);
    set("atencao", atencao);
}

function contasFiltradas() {
    const termo = normalizar(state.busca.trim());
    return state.contas.filter(row => {
        if (state.filtro === "sem_seller" && !semSeller(row)) return false;
        if (state.filtro === "atencao" && !precisaAutorizacao(row)) return false;
        if (!termo) return true;
        const alvo = normalizar([nickDaConta(row), idDaConta(row), row.base_nome || nomeDaBase(row.id_base)].join(" "));
        return alvo.includes(termo);
    });
}

function renderEstado(html) {
    const estado = document.getElementById("estadoContas");
    estado.innerHTML = html;
    estado.classList.remove("d-none");
}

function renderContas() {
    const lista = document.getElementById("listaContas");
    const estado = document.getElementById("estadoContas");
    atualizarContadores();
    lista.innerHTML = "";
    estado.classList.add("d-none");

    if (state.erro) {
        renderEstado(`
            <i class="ri-error-warning-line fs-2 text-danger d-block mb-2"></i>
            <div class="mb-3">Não foi possível carregar as contas conectadas.</div>
            <button type="button" class="btn btn-soft-primary btn-sm" data-recarregar><i class="ri-refresh-line align-bottom me-1"></i> Tentar novamente</button>`);
        return;
    }
    if (state.contas.length === 0) {
        renderEstado(`
            <i class="ri-plug-line fs-2 d-block mb-2"></i>
            <div class="fw-medium text-body">Nenhuma conta conectada ainda</div>
            <div>Gere um link acima e envie ao seller para começar a importar os pedidos.</div>`);
        return;
    }
    const visiveis = contasFiltradas();
    if (visiveis.length === 0) {
        renderEstado(`
            <div class="mb-3">Nenhuma conta encontrada com esse filtro.</div>
            <button type="button" class="btn btn-soft-secondary btn-sm" data-limpar-filtros>Limpar filtros</button>`);
        return;
    }

    const donos = donosDosSellers();
    lista.innerHTML = visiveis.map(row => contaHtml(row, donos)).join("");
}

function contaHtml(row, donos) {
    const plat = PLATAFORMA[row.platform] || { nome: row.platform, sigla: "?", classe: "bg-light text-body" };
    const st = STATUS[row.status] || { texto: row.status || "—", classe: "bg-light text-body" };
    let conectadaEm = "";
    if (row.criado_em) {
        const d = new Date(row.criado_em);
        conectadaEm = isNaN(d) ? "" : ` · conectada em ${d.toLocaleDateString("pt-BR")}`;
    }
    const classeLinha = precisaAutorizacao(row) ? "conta-alerta" : (semSeller(row) ? "conta-pendente" : "");
    const chave = chaveConta(row);

    return `
        <div class="list-group-item py-3 conta-row ${classeLinha}" data-conta="${escapeHtml(chave)}">
            <div class="row g-3 align-items-center">
                <div class="col-12">
                    <div class="d-flex flex-wrap align-items-center justify-content-between gap-3">
                        <div class="d-flex align-items-center gap-3 min-w-0">
                            <span class="conta-plataforma rounded-circle d-inline-flex align-items-center justify-content-center flex-shrink-0 ${plat.classe}" title="${escapeHtml(plat.nome)}">${escapeHtml(plat.sigla)}</span>
                            <div class="min-w-0">
                                <div class="fw-semibold text-truncate">${escapeHtml(nickDaConta(row))}</div>
                                <div class="small text-muted">${escapeHtml(plat.nome)} · ID ${escapeHtml(String(idDaConta(row)))}${escapeHtml(conectadaEm)}</div>
                            </div>
                        </div>
                        <div class="conta-acoes">${acoesHtml(row)}</div>
                    </div>
                </div>
                <div class="col-12 col-md-4">
                    <span class="badge ${st.classe}">${escapeHtml(st.texto)}</span>
                    ${precisaAutorizacao(row) ? `<div><button type="button" class="btn btn-link btn-sm p-0 mt-1" data-reautorizar="${row.platform === "shopee" ? "shopee" : "ml"}">Gerar novo link</button></div>` : ""}
                </div>
                <div class="col-12 col-md-8 conta-vinculo">${vinculoHtml(row, donos)}</div>
            </div>
        </div>`;
}

function vinculoHtml(row, donos) {
    if (!PLATAFORMA[row.platform]) return "";
    const chave = chaveConta(row);
    const atual = row.id_base != null ? String(row.id_base) : "";
    const opcoes = state.bases.map(b => ({ id: String(b.id_base), nome: b.base || `#${b.id_base}` }));
    if (atual && !opcoes.some(o => o.id === atual)) {
        opcoes.unshift({ id: atual, nome: row.base_nome || `#${atual}` });
    }
    const options = ['<option value="">Não associado</option>']
        .concat(opcoes.map(o => {
            const dono = donos.get(`${row.platform}:${o.id}`);
            const ocupado = dono && chaveConta(dono) !== chave;
            const rotulo = ocupado ? `${o.nome} — vinculado a ${nickDaConta(dono)}` : o.nome;
            return `<option value="${escapeHtml(o.id)}"${o.id === atual ? " selected" : ""}${ocupado ? ` data-dono="${escapeHtml(chaveConta(dono))}"` : ""}>${escapeHtml(rotulo)}</option>`;
        }))
        .join("");
    const idSelect = `vinculo-${escapeHtml(chave.replace(":", "-"))}`;
    const aviso = atual
        ? '<div class="small text-success mt-1"><i class="ri-checkbox-circle-line align-bottom me-1"></i>Pedidos importados com este seller</div>'
        : '<div class="small text-muted mt-1">Sem associação. Os pedidos desta conta já podem ser importados.</div>';
    return `
        <label class="form-label small text-muted mb-1" for="${idSelect}">Seller vinculado</label>
        <select class="form-select form-select-sm" id="${idSelect}" data-vinculo="${escapeHtml(chave)}" data-atual="${escapeHtml(atual)}">${options}</select>
        ${aviso}`;
}

function acoesHtml(row) {
    const plat = PLATAFORMA[row.platform];
    if (!plat) return "";
    const podeSync = row.status === "conectado";
    const titulo = row.status !== "conectado"
        ? "A conta precisa ser autorizada novamente"
        : `Importar agora os pedidos ${plat.tipoPedido} pendentes de coleta`;
    return `<div class="d-flex flex-wrap gap-2">
        <button type="button" class="btn btn-soft-primary btn-sm text-nowrap" data-sync="${escapeHtml(chaveConta(row))}" title="${escapeHtml(titulo)}"${podeSync ? "" : " disabled"}>
            <i class="ri-download-cloud-2-line align-bottom me-1"></i> Sincronizar agora
        </button>
        <button type="button" class="btn btn-soft-danger btn-sm text-nowrap" data-remover="${escapeHtml(chaveConta(row))}">
            Remover autenticação
        </button>
    </div>`;
}

function limparFiltros() {
    state.filtro = "todas";
    state.busca = "";
    document.getElementById("filtroTodas").checked = true;
    document.getElementById("buscaContas").value = "";
    renderContas();
}

function destacarConta(chave) {
    if (state.filtro !== "todas" || state.busca) limparFiltros();
    const el = document.querySelector(`[data-conta="${CSS.escape(chave)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("conta-destaque");
    const sel = el.querySelector("select[data-vinculo]");
    if (sel) setTimeout(() => sel.focus(), 400);
    setTimeout(() => el.classList.remove("conta-destaque"), 3500);
}

function irParaGerarLink(plataforma) {
    const radio = document.getElementById(plataforma === "shopee" ? "platformShopee" : "platformMl");
    if (radio) {
        radio.checked = true;
        radio.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const card = document.getElementById("cardConectar");
    card.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => document.getElementById("btnGerarLink").focus(), 400);
}

// ───────────────────────── Vínculo conta ↔ seller ─────────────────────────

async function alertarSellerOcupado({ baseNome, nickDono, chaveDono, platform }) {
    const plat = PLATAFORMA[platform] || PLATAFORMA.mercado_livre;
    const nick = escapeHtml(nickDono);
    const base = escapeHtml(baseNome);
    if (typeof Swal === "undefined") {
        alert(`O seller "${baseNome}" já está vinculado à conta ${nickDono} ${plat.artigo} ${plat.nome}. Desvincule essa conta (Não associado) antes de vincular a esta.`);
        return;
    }
    const r = await Swal.fire({
        icon: "warning",
        title: "Seller já vinculado",
        html: `
            <p class="mb-3">O seller <strong>${base}</strong> já está vinculado à conta <strong>${nick}</strong> ${plat.artigo} ${escapeHtml(plat.nome)}. Cada seller aceita apenas uma conta ${plat.artigo} ${escapeHtml(plat.nome)}.</p>
            <div class="text-start bg-light rounded p-3 small">
                <div class="fw-semibold mb-2">Para vincular o seller correto:</div>
                <ol class="mb-0 ps-3">
                    <li>Na conta <strong>${nick}</strong>, selecione <strong>Não associado</strong>.</li>
                    <li>Volte a esta conta e selecione <strong>${base}</strong>.</li>
                </ol>
            </div>`,
        showCancelButton: true,
        confirmButtonText: `Ir para a conta ${nickDono}`,
        cancelButtonText: "Fechar",
        customClass: { confirmButton: "btn btn-primary me-2", cancelButton: "btn btn-light" },
        buttonsStyling: false,
    });
    if (r.isConfirmed && chaveDono) destacarConta(chaveDono);
}

async function confirmarDesvinculo(nick, baseNome) {
    if (typeof Swal === "undefined") {
        return confirm(`Remover a associação de ${nick} com ${baseNome}? A conta autenticada continua podendo importar os pedidos.`);
    }
    const r = await Swal.fire({
        icon: "question",
        title: "Remover associação?",
        html: `A conta <strong>${escapeHtml(nick)}</strong> deixará de ficar associada a <strong>${escapeHtml(baseNome)}</strong>. A importação dos pedidos continua.`,
        showCancelButton: true,
        confirmButtonText: "Remover vínculo",
        cancelButtonText: "Cancelar",
        customClass: { confirmButton: "btn btn-danger me-2", cancelButton: "btn btn-light" },
        buttonsStyling: false,
    });
    return r.isConfirmed;
}

async function aoTrocarVinculo(sel) {
    const chave = sel.getAttribute("data-vinculo");
    const anterior = sel.getAttribute("data-atual") || "";
    const valor = sel.value;
    const conta = contaPorChave(chave);
    if (!conta) return;
    const nick = nickDaConta(conta);

    const opt = sel.selectedOptions[0];
    const chaveDono = opt ? opt.getAttribute("data-dono") : null;
    if (chaveDono) {
        sel.value = anterior;
        const dono = contaPorChave(chaveDono);
        await alertarSellerOcupado({
            baseNome: nomeDaBase(valor) || `#${valor}`,
            nickDono: dono ? nickDaConta(dono) : chaveDono,
            chaveDono,
            platform: conta.platform,
        });
        return;
    }

    if (!valor && anterior) {
        const ok = await confirmarDesvinculo(nick, conta.base_nome || nomeDaBase(anterior) || `#${anterior}`);
        if (!ok) {
            sel.value = anterior;
            return;
        }
    }

    await salvarVinculo(sel, conta, valor, anterior);
}

async function salvarVinculo(sel, conta, valor, anterior) {
    const plat = PLATAFORMA[conta.platform];
    sel.disabled = true;
    try {
        const res = await fetch(`${API_BASE}/${plat.rota}/sellers/${encodeURIComponent(idDaConta(conta))}/vinculo`, {
            method: "PATCH",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id_base: valor ? Number(valor) : null }),
        });
        if (!res.ok) {
            const detalhe = await lerErroDetalhe(res);
            sel.value = anterior;
            sel.disabled = false;
            if (res.status === 409 && detalhe && detalhe.code === "seller_ja_vinculado") {
                const idDono = detalhe[plat.idKey];
                await alertarSellerOcupado({
                    baseNome: detalhe.base_nome || nomeDaBase(valor) || `#${valor}`,
                    nickDono: detalhe.nickname || String(idDono),
                    chaveDono: idDono != null ? `${conta.platform}:${idDono}` : null,
                    platform: conta.platform,
                });
                loadSellers();
                return;
            }
            notificar("error", "Não foi possível salvar o vínculo", mensagemDoDetalhe(detalhe, "Tente novamente."));
            return;
        }
        const data = await res.json();
        notificar(
            "success",
            data.base_nome ? "Cliente associado" : "Associação removida",
            data.base_nome ? `Pedidos desta conta serão importados como "${data.base_nome}".` : "A conta autenticada continua podendo importar os pedidos."
        );
        loadSellers();
    } catch (_) {
        sel.value = anterior;
        sel.disabled = false;
        notificar("error", "Erro", "Falha de conexão ao salvar o vínculo.");
    }
}

async function confirmarRemocao(nick, plataforma) {
    const texto = `A operação deixa de importar os pedidos de ${nick} ${plataforma}. O cadastro do seller e os pedidos já importados permanecem.`;
    if (typeof Swal === "undefined") return confirm(texto);
    const r = await Swal.fire({
        icon: "warning",
        title: "Remover autenticação?",
        text: texto,
        showCancelButton: true,
        confirmButtonText: "Remover autenticação",
        cancelButtonText: "Cancelar",
        customClass: { confirmButton: "btn btn-danger me-2", cancelButton: "btn btn-light" },
        buttonsStyling: false,
    });
    return r.isConfirmed;
}

async function removerAutenticacao(btn) {
    const conta = contaPorChave(btn.getAttribute("data-remover"));
    if (!conta) return;
    const plat = PLATAFORMA[conta.platform];
    if (!plat) return;
    const nick = nickDaConta(conta);
    const naPlataforma = `${plat.artigo} ${plat.nome}`;
    if (!(await confirmarRemocao(nick, naPlataforma))) return;
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = "Removendo...";
    try {
        const res = await fetch(`${API_BASE}/${plat.rota}/sellers/${encodeURIComponent(idDaConta(conta))}`, {
            method: "DELETE",
            credentials: "include",
        });
        if (!res.ok) throw new Error(mensagemDoDetalhe(await lerErroDetalhe(res), "Não foi possível remover a autenticação."));
        notificar("success", "Autenticação removida", "A operação deixou de importar os pedidos desta loja.");
        loadSellers();
        loadCoberturaHub();
    } catch (e) {
        btn.disabled = false;
        btn.innerHTML = original;
        notificar("error", "Erro", e.message || "Não foi possível remover a autenticação.");
    }
}

// ───────────────────────── Sincronização ─────────────────────────

async function sincronizarSeller(btn) {
    const conta = contaPorChave(btn.getAttribute("data-sync"));
    if (!conta) return;
    const plat = PLATAFORMA[conta.platform];
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Sincronizando...';
    try {
        const res = await fetch(`${API_BASE}/${plat.rota}/sync-envios?${plat.idKey}=${encodeURIComponent(idDaConta(conta))}`, {
            method: "POST",
            credentials: "include",
        });
        if (!res.ok) throw new Error(mensagemDoDetalhe(await lerErroDetalhe(res), "Falha ao sincronizar."));
        const data = await res.json();
        const s = (data.sellers || [])[0] || {};
        const naPlataforma = `${plat.artigo === "do" ? "no" : "na"} ${plat.nome}`;
        const motivos = {
            sem_vinculo: "Não foi possível preparar o cadastro desta conta.",
            requer_reautorizacao: `A conta precisa ser autorizada novamente ${naPlataforma}.`,
            erro_conexao: `Não foi possível acessar a conta ${naPlataforma}.`,
            erro_api_ml: "O Mercado Livre não respondeu. Tente novamente em instantes.",
            erro_api_shopee: "A Shopee não respondeu. Tente novamente em instantes.",
        };
        if (s.motivo) {
            notificar("warning", "Sincronização não concluída", motivos[s.motivo] || "Tente novamente.");
            return;
        }
        const erros = (s.erros || []).length;
        const foraCobertura = s.fora_cobertura || [];
        const linhas = [
            `Pendentes de coleta ${naPlataforma}: ${s.pendentes || 0}`,
            `Novos pedidos importados: ${s.criados || 0}`,
            `Já existiam no sistema: ${s.ja_registrados || 0}`,
        ];
        if (s.sem_rastreio) linhas.push(`Aguardando etiqueta do seller (entram na próxima sincronização): ${s.sem_rastreio}`);
        if (foraCobertura.length) linhas.push(`Fora da área de cobertura: ${foraCobertura.length}`);
        if (erros) linhas.push(`Não importados por erro: ${erros}`);
        if (foraCobertura.length) {
            mostrarForaCobertura(linhas, foraCobertura);
            return;
        }
        notificar(erros ? "warning" : "success", "Sincronização concluída", linhas.join("\n"));
    } catch (e) {
        notificar("error", "Erro", e.message || "Falha ao sincronizar.");
    } finally {
        btn.disabled = false;
        btn.innerHTML = original;
    }
}

function mostrarForaCobertura(linhas, pedidos) {
    if (typeof Swal === "undefined") {
        notificar("warning", "Sincronização concluída", linhas.join("\n"));
        return;
    }
    const itens = pedidos.map((p) => {
        const local = [p.cidade, p.estado].filter(Boolean).join("/");
        const envio = p.pack_id || p.order_sn || p.shipment_id;
        return `<tr>
            <td>${escapeHtml(p.comprador || "—")}</td>
            <td class="text-nowrap">${escapeHtml(p.cep || "sem CEP")}</td>
            <td>${escapeHtml(local || "—")}</td>
            <td class="text-nowrap">${escapeHtml(envio != null ? String(envio) : "—")}</td>
        </tr>`;
    }).join("");
    Swal.fire({
        icon: "warning",
        title: "Sincronização concluída",
        width: 720,
        html: `<div class="text-start">
            <p class="mb-2">${linhas.map(escapeHtml).join("<br>")}</p>
            <p class="mb-2 text-muted fs-13">Estes pedidos não foram importados porque o CEP do destinatário não é atendido pela base. Avise o seller.</p>
            <div class="table-responsive" style="max-height: 280px;">
                <table class="table table-sm table-striped align-middle mb-0 fs-13">
                    <thead><tr><th>Comprador</th><th>CEP</th><th>Cidade</th><th>Nº do pedido</th></tr></thead>
                    <tbody>${itens}</tbody>
                </table>
            </div>
        </div>`,
    });
}

// ───────────────────────── Conectar conta ─────────────────────────

/** Verifica se o usuário voltou da página de sucesso do ML ou Shopee e atualiza a lista. */
function checkReturnFromAuth() {
    const params = new URLSearchParams(window.location.search);
    const retornos = [
        { chave: "ml", texto: "A conta foi autorizada. Você já pode sincronizar os pedidos. Se ela aparecer sem cliente, associe o cadastro nesta tela." },
        { chave: "shopee", texto: "A loja Shopee foi autorizada. Você já pode sincronizar os pedidos. Se ela aparecer sem cliente, associe o cadastro nesta tela." },
    ];
    retornos.forEach(({ chave, texto }) => {
        if (params.get(chave) === "erro" && (params.get("motivo") === "cobertura" || params.get("motivo") === "modo")) {
            const cobertura = params.get("motivo") === "cobertura";
            if (typeof Swal !== "undefined") {
                Swal.fire({
                    icon: "error",
                    title: cobertura ? "Cobertura em conflito" : "Autenticação indisponível",
                    text: cobertura
                        ? textoConflitoCobertura(params.get("loja"), params.get("areas"))
                        : "Disponível apenas quando a operação trabalha com sellers.",
                });
            }
            try {
                const url = new URL(window.location.href);
                url.searchParams.delete(chave);
                url.searchParams.delete("motivo");
                url.searchParams.delete("loja");
                url.searchParams.delete("areas");
                window.history.replaceState({}, "", url.toString());
            } catch (_) {}
            return;
        }
        if (params.get(chave) !== "ok") return;
        if (typeof Swal !== "undefined") {
            Swal.fire({ icon: "success", title: "Conta conectada", text: texto, timer: 3500, showConfirmButton: false });
        }
        try {
            const url = new URL(window.location.href);
            url.searchParams.delete(chave);
            window.history.replaceState({}, "", url.toString());
        } catch (_) {}
    });
}

async function gerarLink() {
    const platform = plataformaParam();
    const btn = document.getElementById("btnGerarLink");
    const original = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Gerando...';
    try {
        const subBase = (me && me.sub_base) ? String(me.sub_base).trim() : "";
        let authUrl;
        if (platform === "ml") {
            if (!subBase) {
                notificar("warning", "Sub-base não definida", "Seu usuário não tem sub-base. Ajuste o cadastro do usuário antes de conectar contas.");
                return;
            }
            const res = await fetch(`${API_BASE}/ml-int/connect?state=${encodeURIComponent(subBase)}`, { credentials: "include" });
            if (!res.ok) throw new Error(mensagemDoDetalhe(await lerErroDetalhe(res), "Erro ao gerar link."));
            const data = await res.json();
            authUrl = data.auth_url || data.url || "";
        } else {
            // O link assinado da Shopee expira em minutos; este endpoint assina na hora do clique do seller.
            const params = new URLSearchParams({ redirect: "1" });
            if (subBase) params.set("state", subBase);
            authUrl = new URL(`${API_BASE}/shopee/auth-url?${params.toString()}`, window.location.href).href;
        }
        document.getElementById("authUrl").value = authUrl;
        document.getElementById("linkResult").classList.remove("d-none");
        document.getElementById("btnCopiarLink").focus();
    } catch (e) {
        notificar("error", "Erro", e.message || "Falha ao gerar link.");
    } finally {
        btn.disabled = false;
        btn.innerHTML = original;
    }
}

async function loadCoberturaHub() {
    const card = document.getElementById("cardCoberturaHub");
    const lista = document.getElementById("listaCoberturaHub");
    if (!card || !lista) return;
    try {
        const res = await fetch(`${API_BASE}/hub/admin/associacoes`, { credentials: "include" });
        if (res.status === 404 || res.status === 403) {
            card.classList.add("d-none");
            return;
        }
        if (!res.ok) {
            card.classList.add("d-none");
            return;
        }
        const data = await res.json();
        if (!data.hub_ativo) {
            card.classList.add("d-none");
            return;
        }
        const itens = data.associacoes || [];
        if (!itens.length) {
            card.classList.remove("d-none");
            lista.innerHTML = '<p class="text-muted mb-0">Nenhuma conta associada a esta operação.</p>';
            return;
        }
        card.classList.remove("d-none");
        lista.innerHTML = itens.map((item) => {
            const nome = (item.conta && (item.conta.nickname || item.conta.external_account_id)) || "Conta";
            const faixas = (item.faixas || []).map((f) => `${f.cep_inicio}-${f.cep_fim}`).join(", ");
            return `<div class="border rounded p-3" data-link="${item.link_id}">
                <div class="fw-semibold mb-1">${escapeHtml(nome)}</div>
                <div class="small text-muted mb-2">${faixas ? escapeHtml(faixas) : "Sem faixa cadastrada. Com uma única operação, a cobertura atual continua valendo."}</div>
                <label class="form-label" for="faixa-${item.link_id}">Nova faixa (CEP inicial e final)</label>
                <div class="d-flex flex-wrap gap-2">
                    <input class="form-control form-control-sm" style="max-width:140px" id="faixa-${item.link_id}" data-inicio placeholder="05000000">
                    <input class="form-control form-control-sm" style="max-width:140px" data-fim placeholder="05999999">
                    <button type="button" class="btn btn-sm btn-primary" data-salvar-cobertura="${item.link_id}">Salvar faixa</button>
                </div>
            </div>`;
        }).join("");
        lista.querySelectorAll("[data-salvar-cobertura]").forEach((btn) => {
            btn.addEventListener("click", () => salvarCoberturaHub(btn.getAttribute("data-salvar-cobertura")));
        });
    } catch (e) {
        card.classList.add("d-none");
    }
}

async function salvarCoberturaHub(linkId) {
    const box = document.querySelector(`[data-link="${linkId}"]`);
    if (!box) return;
    const inicio = (box.querySelector("[data-inicio]").value || "").trim();
    const fim = (box.querySelector("[data-fim]").value || "").trim() || inicio;
    if (!inicio) {
        notificar("error", "Cobertura", "Informe o CEP inicial.");
        return;
    }
    try {
        const resAtual = await fetch(`${API_BASE}/hub/admin/associacoes`, { credentials: "include" });
        if (!resAtual.ok) {
            throw new Error(mensagemDoDetalhe(await lerErroDetalhe(resAtual), "Não foi possível ler a cobertura atual."));
        }
        const atual = await resAtual.json();
        const assoc = (atual.associacoes || []).find((a) => String(a.link_id) === String(linkId));
        if (!assoc) {
            throw new Error("Associação não encontrada. Recarregue a página antes de salvar.");
        }
        const faixas = (assoc.faixas || []).map((f) => ({ cep_inicio: f.cep_inicio, cep_fim: f.cep_fim }));
        faixas.push({ cep_inicio: inicio, cep_fim: fim });
        const res = await fetch(`${API_BASE}/hub/admin/associacoes/${linkId}/cobertura`, {
            method: "PUT",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ faixas }),
        });
        if (!res.ok) throw new Error(mensagemDoDetalhe(await lerErroDetalhe(res), "Não foi possível salvar a cobertura."));
        notificar("success", "Cobertura salva", "A faixa desta operação foi atualizada.");
        loadCoberturaHub();
    } catch (e) {
        notificar("error", "Cobertura", e.message || "Falha ao salvar.");
    }
}

function copiarLink() {
    const input = document.getElementById("authUrl");
    const btn = document.getElementById("btnCopiarLink");
    const url = input.value.trim();
    if (!url) return;
    const feito = () => {
        const original = btn.innerHTML;
        btn.innerHTML = '<i class="ri-check-line align-bottom me-1"></i> Copiado';
        setTimeout(() => { btn.innerHTML = original; }, 1800);
    };
    navigator.clipboard.writeText(url).then(feito).catch(() => {
        input.select();
        document.execCommand("copy");
        feito();
    });
}

const API_BASE = window.getTrackApiUrl();

function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
}

function canalLabel(provider) {
    if (provider === "mercado_livre") return "Mercado Livre";
    if (provider === "shopee") return "Shopee";
    return provider || "-";
}

async function carregarCentral() {
    const res = await fetch(`${API_BASE}/hub/root/contas`, { credentials: "include" });
    if (res.status === 403) {
        document.getElementById("hubAcessoNegado").classList.remove("d-none");
        return;
    }
    if (!res.ok) {
        document.getElementById("hubAcessoNegado").classList.remove("d-none");
        document.getElementById("hubAcessoNegado").textContent = "Não foi possível carregar a Central.";
        return;
    }
    const data = await res.json();
    document.getElementById("hubConteudo").classList.remove("d-none");
    document.getElementById("hubTotalContas").textContent = String((data.indicadores && data.indicadores.contas) || 0);
    document.getElementById("hubTotalPendentes").textContent = String((data.indicadores && data.indicadores.pendentes) || 0);
    const contas = data.contas || [];
    const tbody = document.getElementById("hubTabelaContas");
    const vazio = document.getElementById("hubVazio");
    if (!contas.length) {
        tbody.innerHTML = "";
        vazio.classList.remove("d-none");
        return;
    }
    vazio.classList.add("d-none");
    tbody.innerHTML = contas.map((c) => `<tr>
        <td>${escapeHtml(c.nickname || c.external_account_id)}</td>
        <td>${escapeHtml(canalLabel(c.provider))}</td>
        <td>${escapeHtml(c.status || "-")}</td>
        <td>${escapeHtml(c.origem_sub_base || "-")}</td>
        <td><button type="button" class="btn btn-sm btn-soft-primary" data-conta="${c.id}">Ver</button></td>
    </tr>`).join("");
    tbody.querySelectorAll("[data-conta]").forEach((btn) => {
        btn.addEventListener("click", () => abrirDetalhe(btn.getAttribute("data-conta")));
    });
}

async function consultarPacoteRoot() {
    const codigo = (document.getElementById("hubCodigoPacote").value || "").trim();
    const box = document.getElementById("hubPacoteResultado");
    if (!codigo) {
        box.innerHTML = '<div class="text-muted">Informe o código completo.</div>';
        return;
    }
    const res = await fetch(`${API_BASE}/hub/root/pacotes?codigo=${encodeURIComponent(codigo)}`, { credentials: "include" });
    if (res.status === 403) {
        box.innerHTML = '<div class="text-danger">Consulta restrita ao root.</div>';
        return;
    }
    if (!res.ok) {
        box.innerHTML = '<div class="text-danger">Não foi possível consultar o pacote.</div>';
        return;
    }
    const data = await res.json();
    if (!data.encontrado) {
        box.innerHTML = data.ambiguo
            ? '<div class="text-muted">Há mais de um envio com este código. A consulta não identifica as operações.</div>'
            : '<div class="text-muted">Nenhum envio único encontrado para este código.</div>';
        return;
    }
    const owners = (data.owners || []).map((o) => `<li>${escapeHtml(o.sub_base)} · ${escapeHtml(o.origem === "sync" ? "Owner do sync" : "Leu ou recebeu")} · ${escapeHtml(o.status || "-")}</li>`).join("");
    box.innerHTML = `
        <p class="mb-1"><strong>Owner do sync:</strong> ${escapeHtml(data.owner_sync || "não distribuído")}</p>
        <ul class="mb-0">${owners || '<li class="text-muted">Nenhuma operação leu este código ainda.</li>'}</ul>
    `;
}

async function abrirDetalhe(accountId) {
    const res = await fetch(`${API_BASE}/hub/root/contas/${accountId}`, { credentials: "include" });
    if (!res.ok) return;
    const data = await res.json();
    const card = document.getElementById("hubDetalhe");
    const body = document.getElementById("hubDetalheBody");
    const assoc = (data.associacoes || []).map((a) => {
        const faixas = (a.faixas || []).map((f) => `${f.cep_inicio}–${f.cep_fim}`).join(", ") || "Sem faixa";
        return `<tr>
            <td>${escapeHtml(a.sub_base)}</td>
            <td>${escapeHtml(faixas)}</td>
            <td>${escapeHtml(String(a.pacotes || 0))}</td>
            <td>${escapeHtml(a.status || "-")}</td>
        </tr>`;
    }).join("");
    const pend = (data.pendentes || []).map((p) => `<li>${escapeHtml(p.tracking_code || p.id)} · ${escapeHtml(p.distribution_status)} · CEP ${escapeHtml(p.dest_cep || "não informado")}</li>`).join("");
    body.innerHTML = `
        <p class="mb-2"><strong>${escapeHtml((data.conta && (data.conta.nickname || data.conta.external_account_id)) || "")}</strong></p>
        <div class="table-responsive mb-3">
            <table class="table table-sm">
                <thead><tr><th>Operação</th><th>Cobertura</th><th>Pacotes</th><th>Situação</th></tr></thead>
                <tbody>${assoc || '<tr><td colspan="4" class="text-muted">Nenhuma associação.</td></tr>'}</tbody>
            </table>
        </div>
        <h6>Aguardando distribuição</h6>
        <ul class="mb-0">${pend || '<li class="text-muted">Nenhum pacote pendente.</li>'}</ul>
    `;
    card.classList.remove("d-none");
}

document.addEventListener("DOMContentLoaded", async () => {
    const me = await fetch(`${API_BASE}/auth/me`, { credentials: "include" }).then((r) => (r.ok ? r.json() : null));
    if (!me) {
        window.location.href = "auth-signin-tracking-v2.html";
        return;
    }
    if (Number(me.role) !== 0) {
        document.getElementById("hubAcessoNegado").classList.remove("d-none");
        return;
    }
    document.getElementById("btnHubAtualizar").addEventListener("click", carregarCentral);
    document.getElementById("btnHubConsultarPacote").addEventListener("click", consultarPacoteRoot);
    document.getElementById("btnHubBackfill").addEventListener("click", async () => {
        const res = await fetch(`${API_BASE}/hub/root/backfill-ml`, { method: "POST", credentials: "include" });
        if (res.ok) carregarCentral();
    });
    carregarCentral();
});

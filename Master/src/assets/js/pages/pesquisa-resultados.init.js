/**
 * Painel root — resultados da pesquisa de satisfação (PRD-021).
 * Acesso: role 0 apenas.
 */
(function () {
  "use strict";

  const API_BASE = (window.TRACK_API_URL || "").replace(/\/+$/, "");

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(s) {
    if (s == null) return "";
    const d = document.createElement("div");
    d.textContent = String(s);
    return d.innerHTML;
  }

  async function fetchJson(path) {
    const res = await fetch(API_BASE + path, { credentials: "include" });
    if (res.status === 401) {
      window.location.href = "auth-signin-tracking-v2.html";
      throw new Error("Não autenticado");
    }
    if (res.status === 403) {
      const err = new Error("forbidden");
      err.status = 403;
      throw err;
    }
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }

  function queryParams() {
    const perfil = $("pesquisa-filtro-perfil")?.value || "";
    const os = $("pesquisa-filtro-os")?.value || "";
    const qs = new URLSearchParams();
    if (perfil) qs.set("perfil", perfil);
    if (perfil === "motoboy" && os) qs.set("sistema_operacional", os);
    const s = qs.toString();
    return s ? "?" + s : "";
  }

  function syncOsFilter() {
    const wrap = $("wrap-filtro-os");
    const perfil = $("pesquisa-filtro-perfil")?.value || "";
    if (!wrap) return;
    wrap.style.display = perfil === "motoboy" ? "" : "none";
    if (perfil !== "motoboy" && $("pesquisa-filtro-os")) {
      $("pesquisa-filtro-os").value = "";
    }
  }

  function renderNps(block) {
    if (!block || block.nps == null) return "—";
    return String(block.nps);
  }

  function renderNpsMeta(nps) {
    if (!nps || !nps.total) return "Sem respostas";
    return (
      nps.total +
      " resp. · P " +
      nps.pct_promotores +
      "% · N " +
      nps.pct_neutros +
      "% · D " +
      nps.pct_detratores +
      "%"
    );
  }

  function renderDist(nps) {
    if (!nps || !nps.distribuicao) return "";
    const parts = [];
    for (let i = 0; i <= 10; i++) {
      const v = nps.distribuicao[String(i)] || 0;
      parts.push("<span class='badge bg-light text-dark me-1 mb-1'>" + i + ": " + v + "</span>");
    }
    return parts.join("");
  }

  function renderRanking(items, titulo) {
    if (!items || !items.length) {
      return "<p class='text-muted small mb-2'><strong>" + escapeHtml(titulo) + ":</strong> sem dados</p>";
    }
    const lis = items
      .slice(0, 8)
      .map(function (it) {
        return "<li><code>" + escapeHtml(it.id) + "</code> — " + escapeHtml(it.total) + "</li>";
      })
      .join("");
    return (
      "<div class='mb-3'><strong class='d-block mb-1'>" +
      escapeHtml(titulo) +
      "</strong><ul class='mb-0 ps-3'>" +
      lis +
      "</ul></div>"
    );
  }

  function renderPerfil(bloco, tipo) {
    if (!bloco) return "<p class='text-muted mb-0'>Filtro sem este perfil.</p>";
    if (!bloco.total) return "<p class='text-muted mb-0'>Sem respostas válidas.</p>";
    let html = "";
    html +=
      "<p class='mb-2'><strong>NPS:</strong> " +
      escapeHtml(renderNps(bloco.nps)) +
      " <span class='text-muted'>(" +
      escapeHtml(renderNpsMeta(bloco.nps)) +
      ")</span></p>";
    html += "<div class='mb-3'>" + renderDist(bloco.nps) + "</div>";

    if (tipo === "admin") {
      html += renderRanking(bloco.csat, "CSAT");
      html += renderRanking(bloco.facilidade_admin, "Facilidade");
      if (bloco.a6_por_faixa) {
        ["promotor", "neutro", "detrator"].forEach(function (faixa) {
          const f = bloco.a6_por_faixa[faixa];
          if (!f) return;
          html += renderRanking(
            f.itens,
            "A6 · " + faixa + " (n=" + f.total + ")"
          );
        });
      }
      html += renderRanking(bloco.rankings && bloco.rankings.A7, "Dificuldades (A7)");
      html += renderRanking(bloco.rankings && bloco.rankings.A9, "Fora do ROTEVO (A9)");
      html += renderRanking(
        bloco.outros_sistemas && bloco.outros_sistemas.A18,
        "Outro sistema de gestão (A18)"
      );
      html += renderRanking(bloco.rankings && bloco.rankings.A19, "Por que parou o outro sistema (A19)");
      html += renderRanking(bloco.rankings && bloco.rankings.A20, "O que gostava no outro sistema (A20)");
      html += renderRanking(
        bloco.outros_sistemas && bloco.outros_sistemas.A21,
        "Preferência web vs app (A21)"
      );
      html += renderRanking(bloco.rankings && bloco.rankings.A10, "Prioridades (A10)");
      html += renderRanking(bloco.whatsapp && bloco.whatsapp.A11, "WhatsApp frequência");
      html += renderRanking(bloco.whatsapp && bloco.whatsapp.A12, "WhatsApp tempo");
      html += renderRanking(bloco.whatsapp && bloco.whatsapp.A13, "WhatsApp quem");
      html += renderRanking(bloco.whatsapp && bloco.whatsapp.A14, "WhatsApp o quê");
    } else {
      html += renderRanking(bloco.facilidade_motoboy, "Facilidade");
      html += renderRanking(bloco.ajuda_entrega, "Ajuda a entregar");
      html += renderRanking(bloco.rankings && bloco.rankings.M6, "Mais usados (M6)");
      html += renderRanking(bloco.rankings && bloco.rankings.M9, "Atrapalha (M9)");
      html += renderRanking(bloco.rankings && bloco.rankings.M10, "Outros apps (M10)");
      html += renderRanking(bloco.rankings && bloco.rankings.M11, "Prioridades (M11)");
    }
    return html;
  }

  function renderTextos(items) {
    const box = $("pesquisa-textos");
    if (!box) return;
    if (!items || !items.length) {
      box.innerHTML = "<p class='text-muted mb-0'>Sem textos.</p>";
      return;
    }
    box.innerHTML = items
      .map(function (it) {
        return (
          "<div class='border rounded p-2'>" +
          "<div class='small text-muted mb-1'>" +
          escapeHtml(it.perfil) +
          " · " +
          escapeHtml(it.campo) +
          " · NPS " +
          escapeHtml(it.nps == null ? "—" : it.nps) +
          "</div>" +
          "<div>" +
          escapeHtml(it.texto) +
          "</div></div>"
        );
      })
      .join("");
  }

  function renderBeta(items) {
    const box = $("pesquisa-beta-lista");
    if (!box) return;
    if (!items || !items.length) {
      box.innerHTML = "<p class='text-muted mb-0'>Nenhum contato.</p>";
      return;
    }
    box.innerHTML =
      "<table class='table table-sm align-middle mb-0'><thead><tr>" +
      "<th>Perfil</th><th>WhatsApp</th><th>Quando</th>" +
      "</tr></thead><tbody>" +
      items
        .map(function (it) {
          return (
            "<tr><td>" +
            escapeHtml(it.perfil) +
            "</td><td>" +
            escapeHtml(it.whatsapp) +
            "</td><td class='small text-muted'>" +
            escapeHtml(it.created_at || "") +
            "</td></tr>"
          );
        })
        .join("") +
      "</tbody></table>";
  }

  async function loadAll() {
    syncOsFilter();
    const q = queryParams();
    const textosQ = q ? q + "&limit=80" : "?limit=80";
    const [resumo, textos, beta] = await Promise.all([
      fetchJson("/pesquisa/resumo" + q),
      fetchJson("/pesquisa/textos" + textosQ),
      fetchJson("/pesquisa/beta" + q),
    ]);

    $("pesquisa-campanha-codigo").textContent = (resumo.campanha && resumo.campanha.codigo) || "—";
    $("pesquisa-campanha-status").textContent = resumo.campanha && resumo.campanha.aberta ? "Aberta" : "Encerrada";
    $("pesquisa-nps-consolidado").textContent = renderNps(resumo.consolidado && resumo.consolidado.nps);
    $("pesquisa-nps-consolidado-meta").textContent = renderNpsMeta(resumo.consolidado && resumo.consolidado.nps);
    $("pesquisa-total-validas").textContent = String((resumo.consolidado && resumo.consolidado.total) || 0);
    $("pesquisa-reenvios").textContent = String(resumo.reenvios || 0);
    $("pesquisa-beta-total").textContent = String(resumo.beta_interessados || 0);

    $("pesquisa-bloco-admin").innerHTML = renderPerfil(resumo.admin, "admin");
    $("pesquisa-bloco-motoboy").innerHTML = renderPerfil(resumo.motoboy, "motoboy");
    renderTextos(textos.items || []);
    renderBeta(beta.items || []);
  }

  function downloadCsv(path, filename) {
    const q = queryParams();
    fetch(API_BASE + path + q, { credentials: "include" })
      .then(function (res) {
        if (res.status === 403) throw new Error("forbidden");
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.blob();
      })
      .then(function (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      })
      .catch(function () {
        alert("Não foi possível exportar.");
      });
  }

  async function boot() {
    try {
      if (typeof window.ensureAuth === "function") {
        await window.ensureAuth();
      }
      const me = window.__USER__ || window.CURRENT_USER;
      if (!me || Number(me.role) !== 0) {
        // tenta via API
        try {
          await fetchJson("/pesquisa/resumo");
        } catch (e) {
          if (e.status === 403 || e.message === "forbidden") {
            $("pesquisa-acesso-negado").classList.remove("d-none");
            return;
          }
          throw e;
        }
      }
      $("pesquisa-content").classList.remove("d-none");
      await loadAll();
    } catch (e) {
      if (e && e.status === 403) {
        $("pesquisa-acesso-negado").classList.remove("d-none");
        return;
      }
      console.error(e);
      $("pesquisa-acesso-negado").classList.remove("d-none");
      $("pesquisa-acesso-negado").querySelector("p").textContent =
        "Não foi possível carregar os resultados.";
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    $("pesquisa-btn-refresh")?.addEventListener("click", function () {
      loadAll().catch(console.error);
    });
    $("pesquisa-filtro-perfil")?.addEventListener("change", function () {
      loadAll().catch(console.error);
    });
    $("pesquisa-filtro-os")?.addEventListener("change", function () {
      loadAll().catch(console.error);
    });
    $("pesquisa-btn-csv-respostas")?.addEventListener("click", function () {
      downloadCsv("/pesquisa/export/respostas.csv", "pesquisa-respostas.csv");
    });
    $("pesquisa-btn-csv-beta")?.addEventListener("click", function () {
      downloadCsv("/pesquisa/export/beta.csv", "pesquisa-beta.csv");
    });
    boot();
  });
})();

(function () {
  // ==========================================================
  // CONFIG
  // ==========================================================
  const API_ORIGIN = window.getTrackApiOrigin();
  const LOGIN_PAGE = "auth-signin-tracking-v2.html";

  // ==========================================================
  // STATE (global)
  // ==========================================================
  window.__USER__ = null;
  window.IGNORAR_COLETA = false;
  window.MODO_OPERACAO = "codigo";
  window.BLOQUEAR_SAIDA_SEM_COLETA = false;

  // ==========================================================
  // Helpers
  // ==========================================================
  function isOnLoginPage() {
    try {
      const p = window.location.pathname;
      return (
        p.endsWith("/auth-signin-tracking-v2.html") ||
        p.endsWith("/auth-signin-tracking.html") ||
        p.endsWith("/auth-signin-basic.html")
      );
    } catch (_) {
      return false;
    }
  }

  function isOnProfileSettingsPage() {
    try {
      return window.location.pathname.endsWith("/profile-settings-tracking.html");
    } catch (_) {
      return false;
    }
  }

  function clearAuthMarkers() {
    try {
      localStorage.removeItem("trackingToken");
      localStorage.removeItem("access_token");
      localStorage.removeItem("acess_token");
      localStorage.removeItem("trackingUser");
      localStorage.removeItem("ignorar_coleta");
      sessionStorage.clear();
    } catch (_) {}
  }

  function redirectToLogin(reason = "session_expired") {
    if (isOnLoginPage()) return;

    const current =
      window.location.pathname +
      window.location.search +
      window.location.hash;

    clearAuthMarkers();

    const target =
      `${LOGIN_PAGE}?reason=${encodeURIComponent(reason)}` +
      `&redirect=${encodeURIComponent(current)}`;

    window.location.replace(target);
  }

  // ==========================================================
  // FETCH INTERCEPTOR (401 / 403)
  // ==========================================================
  (function patchFetch() {
    if (!window.fetch) return;

    const originalFetch = window.fetch;

    window.fetch = async function (input, init) {
      const resp = await originalFetch(input, init);

      const url =
        typeof input === "string"
          ? input
          : input && input.url
          ? input.url
          : "";

      const isAuthCall = /\/api\/auth\/(login|token|me)/.test(url);

      if (resp.status === 401 && !isAuthCall && !isOnLoginPage()) {
        redirectToLogin("session_expired");
        return resp;
      }

      if (resp.status === 403) {
        try {
          const data = await resp.clone().json();
          const msg =
            data?.detail ||
            "Sua conta foi bloqueada pelo administrador.";

          if (window.Swal) {
            await Swal.fire({
              icon: "error",
              title: "Acesso bloqueado",
              text: msg,
              confirmButtonText: "OK",
            });
          } else {
            alert(msg);
          }
        } catch (_) {}
        redirectToLogin("owner_blocked");
      }

      return resp;
    };
  })();

  // ==========================================================
  // LOAD LOGGED USER (/auth/me) — promessa compartilhada (Etapa 5B)
  // ==========================================================
  let authUserPromise = null;

  function applyUsuarioLogado(user) {
    if (!user) return null;
    window.__USER__ = user;

    // Troca de senha obrigatória: bloquear acesso às demais páginas até trocar
    if (user.must_change_password === true && !isOnProfileSettingsPage()) {
      window.location.replace(
        window.location.pathname.replace(/[^/]+$/, "profile-settings-tracking.html") +
          "?force_password_change=1"
      );
      return user;
    }

    window.IGNORAR_COLETA = !!user?.ignorar_coleta;
    window.MODO_OPERACAO = user?.modo_operacao || "codigo";
    window.TIPO_OWNER = (user?.tipo_owner || "subbase").toLowerCase();
    window.CLIENTES_MODO = (user?.clientes_modo || (window.TIPO_OWNER === "base" ? "sellers" : "bases")).toLowerCase();
    window.BLOQUEAR_SAIDA_SEM_COLETA = !!user?.bloquear_saida_sem_coleta;
    try {
      localStorage.setItem(
        "ignorar_coleta",
        window.IGNORAR_COLETA ? "1" : "0"
      );
      localStorage.setItem(
        "bloquear_saida_sem_coleta",
        window.BLOQUEAR_SAIDA_SEM_COLETA ? "1" : "0"
      );
    } catch (_) {}

    const nome =
      (user.username || "").trim() ||
      (user.email || "").trim() ||
      "Usuário";

    document
      .querySelectorAll(".user-name-text, .sidebar-user-name-text")
      .forEach((el) => (el.textContent = nome));

    const ddHeader = document.querySelector(
      ".dropdown-menu .dropdown-header"
    );
    if (ddHeader) ddHeader.textContent = `Bem-vindo(a) ${nome}!`;

    if (typeof window.applyOwnerLabels === "function") {
      window.applyOwnerLabels();
    }

    void maybeShowGreetings(user);
    return user;
  }

  function todaySaoPauloYmd() {
    try {
      return new Date().toLocaleDateString("en-CA", {
        timeZone: "America/Sao_Paulo",
      });
    } catch (_) {
      const d = new Date();
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const day = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${day}`;
    }
  }

  function escapeHtmlAniv(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function waitForSwal() {
    if (window.Swal) return Promise.resolve();
    return new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
  }

  function showGreetingSwal(opts) {
    return waitForSwal().then(() => {
      if (!window.Swal) return;
      return Swal.fire({
        icon: opts.icon || "success",
        title: opts.title,
        html: opts.html,
        confirmButtonText: opts.botao || "OK",
      });
    });
  }

  function markSeenOnce(key) {
    try {
      if (localStorage.getItem(key)) return false;
      // Marca antes do Swal: focus da janela pode refazer /auth/me.
      localStorage.setItem(key, "1");
      return true;
    } catch (_) {
      return false;
    }
  }

  function maybeShowAniversarioGreeting(user) {
    const aniv = user && user.aniversario;
    if (!aniv || !aniv.titulo || !aniv.mensagem) return Promise.resolve();
    if (user.must_change_password === true) return Promise.resolve();
    if (isOnLoginPage()) return Promise.resolve();

    const uid = user.id;
    if (uid == null) return Promise.resolve();

    const key = `birthday_greeted_${uid}_${todaySaoPauloYmd()}`;
    if (!markSeenOnce(key)) return Promise.resolve();

    const titulo = String(aniv.titulo || "").trim() || "Feliz aniversário!";
    const mensagem = escapeHtmlAniv(aniv.mensagem).replace(/\n/g, "<br>");
    const botao = (aniv.botao || "OK").trim() || "OK";

    return showGreetingSwal({
      icon: "success",
      title: titulo,
      html: `<div style="text-align:left;white-space:normal;line-height:1.5">${mensagem}</div>`,
      botao,
    });
  }

  function maybeShowParceriaGreeting(user) {
    const parceria = user && user.parceria;
    if (!parceria || !parceria.titulo || !parceria.mensagem) return Promise.resolve();
    if (user.must_change_password === true) return Promise.resolve();
    if (isOnLoginPage()) return Promise.resolve();

    const uid = user.id;
    if (uid == null) return Promise.resolve();

    const key = `partnership_greeted_${uid}_${todaySaoPauloYmd()}`;
    if (!markSeenOnce(key)) return Promise.resolve();

    const titulo = String(parceria.titulo || "").trim() || "Parceria com o Rotevo";
    const mensagem = escapeHtmlAniv(parceria.mensagem).replace(/\n/g, "<br>");
    const botao = (parceria.botao || "OK").trim() || "OK";

    return showGreetingSwal({
      icon: "success",
      title: titulo,
      html: `<div style="text-align:left;white-space:normal;line-height:1.5">${mensagem}</div>`,
      botao,
    });
  }

  function formatDateBrAuth(iso) {
    const m = String(iso || "").slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
  }

  function maybeShowParceriaAlertasRoot(user) {
    const alertas = user && user.parceria_alertas;
    const itens = alertas && Array.isArray(alertas.itens) ? alertas.itens : [];
    if (!alertas || !alertas.titulo || !itens.length) return Promise.resolve();
    if (user.must_change_password === true) return Promise.resolve();
    if (isOnLoginPage()) return Promise.resolve();
    if (Number(user.role) !== 0) return Promise.resolve();

    const uid = user.id;
    if (uid == null) return Promise.resolve();

    const key = `partnership_alert_root_${uid}_${todaySaoPauloYmd()}`;
    if (!markSeenOnce(key)) return Promise.resolve();

    const linhas = itens
      .map((item) => {
        const nome = escapeHtmlAniv(item.nome || "Operação");
        const data = escapeHtmlAniv(formatDateBrAuth(item.data));
        const dias = Number(item.dias_restantes);
        const anos = Number(item.anos);
        const tempo = anos === 1 ? "1 ano" : `${anos} anos`;
        const diasLabel = dias === 1 ? "1 dia" : `${dias} dias`;
        return `<li><strong>${nome}</strong> — ${data} · faltam ${diasLabel} · completa ${tempo}</li>`;
      })
      .join("");

    return showGreetingSwal({
      icon: "info",
      title: String(alertas.titulo || "").trim() || "Aniversários de parceria se aproximando",
      html: `<div style="text-align:left;white-space:normal;line-height:1.5"><p>Prepare o contato com estas operações:</p><ul style="padding-left:1.1rem;margin:0">${linhas}</ul></div>`,
      botao: (alertas.botao || "Entendi").trim() || "Entendi",
    });
  }

  async function maybeShowGreetings(user) {
    await maybeShowAniversarioGreeting(user);
    await maybeShowParceriaGreeting(user);
    await maybeShowParceriaAlertasRoot(user);
  }

  /**
   * Deduplica /auth/me entre user.js e páginas (ex.: Registros).
   * force=true ignora cache em memória (ex.: focus da janela).
   */
  async function ensureAuthUser(options) {
    const force = !!(options && options.force);
    if (!force && window.__USER__) {
      return window.__USER__;
    }
    if (!force && authUserPromise) {
      return authUserPromise;
    }

    const pending = (async () => {
      try {
        const resp = await fetch(`${API_ORIGIN}/api/auth/me`, {
          credentials: "include",
          headers: { Accept: "application/json" },
        });

        if (resp.status === 401) {
          redirectToLogin("session_expired");
          return null;
        }

        if (resp.status === 403) {
          redirectToLogin("owner_blocked");
          return null;
        }

        if (!resp.ok) return null;

        const user = await resp.json();
        return applyUsuarioLogado(user);
      } catch (e) {
        const isNetworkError =
          e?.name === "TypeError" &&
          (e?.message?.includes("fetch") ||
            e?.message?.includes("Failed to fetch") ||
            e?.message?.includes("NetworkError"));
        if (!isNetworkError) {
          console.error("[auth] erro ao carregar usuário:", e);
        }
        return null;
      } finally {
        if (authUserPromise === pending) {
          authUserPromise = null;
        }
      }
    })();

    authUserPromise = pending;
    return pending;
  }

  async function carregarUsuarioLogado(force) {
    return ensureAuthUser({ force: !!force });
  }

  window.ensureAuthUser = ensureAuthUser;

  // ==========================================================
  // BOOT
  // ==========================================================
  document.addEventListener("DOMContentLoaded", () => {
    if (!isOnLoginPage()) carregarUsuarioLogado(false);
  });

  window.addEventListener("focus", () => {
    if (!isOnLoginPage()) carregarUsuarioLogado(true);
  });

})();

/* ==========================================================
   ensureAuth — versão simplificada (cookie-only)
   ========================================================== */
(function (w) {
  "use strict";

  if (w.ensureAuth) return;

  const API_ORIGIN = window.getTrackApiOrigin();
  const API_ME = `${API_ORIGIN}/api/auth/me`;

  async function ensureAuth() {
    try {
      const r = await fetch(API_ME, { credentials: "include" });
      if (r.ok) return;
    } catch (_) {}

    const current =
      w.location.pathname +
      w.location.search +
      w.location.hash;

    w.location.replace(
      `auth-signin-tracking-v2.html?reason=session_expired&redirect=${encodeURIComponent(
        current
      )}`
    );
  }

  w.ensureAuth = ensureAuth;
})(window);

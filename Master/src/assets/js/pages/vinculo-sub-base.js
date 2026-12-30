(function () {
  "use strict";

  const API = (typeof window.getTrackApiUrl === "function" ? window.getTrackApiUrl() : "").replace(/\/+$/, "");
  const params = new URLSearchParams(window.location.search);
  const token = (params.get("c") || "").trim();
  const resumo = document.getElementById("vinculoResumo");
  const msg = document.getElementById("vinculoMsg");
  const btnAceitar = document.getElementById("btnAceitarVinculo");
  const btnLogin = document.getElementById("btnLoginVinculo");

  function mostrar(texto, tipo) {
    msg.className = "alert alert-" + (tipo || "info");
    msg.textContent = texto;
    msg.classList.remove("d-none");
  }

  async function iniciar() {
    if (!token) {
      resumo.textContent = "Link de vínculo inválido.";
      return;
    }
    const info = await fetch(`${API}/public/hub-sub-base/${encodeURIComponent(token)}`).then((r) => (r.ok ? r.json() : null));
    if (!info) {
      resumo.textContent = "Link de vínculo inválido ou revogado.";
      return;
    }
    resumo.textContent = `${info.origem_nome || "A transportadora"} convidou a operação “${info.nome}” para receber pacotes.`;
    const me = await fetch(`${API}/auth/me`, { credentials: "include" }).then((r) => (r.ok ? r.json() : null));
    if (!me) {
      btnLogin.classList.remove("d-none");
      btnLogin.href = `auth-signin-tracking-v2.html?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      return;
    }
    if (Number(me.role) !== 0 && Number(me.role) !== 1) {
      mostrar("Somente o admin da coletora pode aceitar este vínculo.", "warning");
      return;
    }
    if (info.ja_vinculado && info.status === "ativo") {
      mostrar("Este vínculo já foi aceito.", "success");
      return;
    }
    btnAceitar.classList.remove("d-none");
  }

  btnAceitar.addEventListener("click", async () => {
    btnAceitar.disabled = true;
    const res = await fetch(`${API}/hub/sub-base/vinculos/aceitar`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      mostrar(data.detail || data.message || "Não foi possível aceitar o vínculo.", "danger");
      btnAceitar.disabled = false;
      return;
    }
    mostrar("Vínculo aceito. A transportadora já pode enviar pacotes para esta operação.", "success");
    btnAceitar.classList.add("d-none");
  });

  iniciar();
})();

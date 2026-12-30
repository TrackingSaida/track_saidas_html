(function () {
  "use strict";

  const API = (typeof window.getTrackApiUrl === "function" ? window.getTrackApiUrl() : "").replace(/\/+$/, "");
  const params = new URLSearchParams(window.location.search);
  const token = (params.get("c") || "").trim();
  const erroLink = (params.get("erro") || "").trim();
  const USO_KEY = "ob-uso:" + token;
  const DADOS_KEY = "ob-dados:" + token;
  const PORTAL_KEY = "ob-portal:" + token;

  function usoToken() {
    try {
      return (localStorage.getItem(USO_KEY) || "").trim();
    } catch (_) {
      return "";
    }
  }

  function guardarUso(valor) {
    const tk = String(valor || "").trim();
    if (!tk) return;
    try {
      localStorage.setItem(USO_KEY, tk);
    } catch (_) {}
  }

  function dadosPulados() {
    try {
      return localStorage.getItem(DADOS_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function marcarDadosPulados() {
    try {
      localStorage.setItem(DADOS_KEY, "1");
    } catch (_) {}
  }

  function portalPulado() {
    try {
      return localStorage.getItem(PORTAL_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function marcarPortalPulado() {
    try {
      localStorage.setItem(PORTAL_KEY, "1");
    } catch (_) {}
  }

  const qs = (s) => document.querySelector(s);
  const digits = (v) => String(v || "").replace(/\D+/g, "");

  function msg(texto, tipo) {
    const el = qs("#obMsg");
    if (!el) return;
    el.className = "alert alert-" + (tipo || "info");
    el.textContent = texto;
    el.classList.toggle("d-none", !texto);
  }

  function parseDetail(body) {
    const d = body && body.detail;
    if (typeof d === "string") return d;
    if (d && typeof d.message === "string") return d.message;
    return "Não foi possível concluir. Tente novamente.";
  }

  async function api(path, options) {
    const res = await fetch(API + path, {
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      ...options,
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 404 || res.status === 410) throw new Error("Este link não está mais ativo.");
      throw new Error(parseDetail(body));
    }
    return body;
  }

  function fillDados(dados) {
    if (!dados) return;
    qs("#obNome").value = dados.nome || "";
    qs("#obCnpj").value = dados.cnpj || "";
    qs("#obCep").value = dados.cep || "";
    qs("#obRua").value = dados.rua || "";
    qs("#obNumero").value = dados.numero || "";
    qs("#obComplemento").value = dados.complemento || "";
    qs("#obBairro").value = dados.bairro || "";
    qs("#obCidade").value = dados.cidade || "";
    qs("#obEstado").value = dados.estado || "";
  }

  function marcarPassos(p, lojaOk, info) {
    info = info || {};
    qs("#stAceite")?.classList.toggle("is-done", !!p.aceite);
    qs("#stCobertura")?.classList.toggle("is-done", !!p.cobertura);
    qs("#stLoja")?.classList.toggle("is-done", !!lojaOk);
    qs("#stDados")?.classList.toggle("is-done", !!p.cadastro || dadosPulados());
    qs("#stPortal")?.classList.toggle("is-done", !!p.portal || portalPulado());
    qs("#stPortal")?.classList.toggle("d-none", info.portal_disponivel === false);
  }

  function esconderEtapas() {
    ["#obFormAceite", "#obCobertura", "#obLoja", "#obFormCadastro", "#obFormPortal", "#obConcluido"].forEach((sel) => {
      qs(sel)?.classList.add("d-none");
    });
  }

  function textoCobertura(cob) {
    if (!cob || cob.ilimitada) {
      return "Esta operação atende qualquer CEP. Confirme para continuar.";
    }
    return "Confirme a área de cobertura desta operação antes de autenticar a loja.";
  }

  function preencherCobertura(cob) {
    qs("#obCoberturaTexto").textContent = textoCobertura(cob);
    const lista = qs("#obCoberturaLista");
    lista.innerHTML = "";
    (cob && cob.prefixos ? cob.prefixos : []).forEach((p) => {
      const li = document.createElement("li");
      li.textContent = "CEP " + p;
      lista.appendChild(li);
    });
  }

  function mostrarEtapa(info) {
    const p = info.progresso || {};
    const lojaOk = !!(p.ml || p.shopee || info.loja_ja_autenticada);
    marcarPassos(p, lojaOk, info);
    esconderEtapas();
    preencherCobertura(info.cobertura);

    if (!p.aceite) {
      qs("#obFormAceite").classList.remove("d-none");
      qs("#stAceite")?.classList.add("is-on");
      return;
    }
    if (!p.cobertura) {
      qs("#obCobertura").classList.remove("d-none");
      qs("#stCobertura")?.classList.add("is-on");
      return;
    }
    if (!lojaOk) {
      qs("#obLoja").classList.remove("d-none");
      qs("#stLoja")?.classList.add("is-on");
    } else if (!p.cadastro && !dadosPulados()) {
      qs("#obFormCadastro").classList.remove("d-none");
      qs("#stDados")?.classList.add("is-on");
    } else if (info.portal_disponivel && !p.portal && !portalPulado()) {
      qs("#obFormPortal").classList.remove("d-none");
      qs("#stPortal")?.classList.add("is-on");
    } else {
      qs("#obConcluido")?.classList.remove("d-none");
    }

    const partes = [];
    if (p.ml) partes.push("Mercado Livre autenticado");
    if (p.shopee) partes.push("Shopee autenticada");
    qs("#obLojaStatus").textContent = partes.join(" · ") || "Nenhuma loja autenticada ainda.";
    if (info.loja_ja_autenticada) {
      qs("#obLojaAviso").textContent =
        "Sua loja já está autenticada no ROTEVO. Confirme a cobertura desta operação; não é preciso autorizar o marketplace de novo.";
    }
    if (params.get("ml") === "ok" && params.get("ja") === "1") {
      msg("Sua loja já estava autenticada no ROTEVO. A cobertura desta operação foi confirmada.", "success");
    } else if (params.get("shopee") === "ok" && params.get("ja") === "1") {
      msg("Sua loja já estava autenticada no ROTEVO. A cobertura desta operação foi confirmada.", "success");
    } else if (params.get("ml") === "ok") {
      msg("Mercado Livre autenticado.", "success");
    } else if (params.get("shopee") === "ok") {
      msg("Shopee autenticada.", "success");
    }
    if (params.get("motivo") === "cobertura") {
      msg("Esta operação cobre a mesma área de outra operação já autenticada para a sua loja.", "danger");
    } else if (params.get("ml") === "erro") {
      msg("Não foi possível vincular o Mercado Livre. A conta pode já estar em outro seller desta operação.", "danger");
    } else if (params.get("shopee") === "erro") {
      msg("Não foi possível vincular a Shopee. A loja pode já estar em outro seller desta operação.", "danger");
    }
  }

  async function carregar() {
    if (erroLink || !token) {
      qs("#obResumo").textContent = "Este link não está mais ativo.";
      qs("#obInvalid").classList.remove("d-none");
      return;
    }
    try {
      const uso = usoToken();
      const qsUso = uso ? "?u=" + encodeURIComponent(uso) : "";
      const info = await api("/public/convite-seller/" + encodeURIComponent(token) + qsUso);
      if (info.uso_token) guardarUso(info.uso_token);
      if (!info.valido) {
        qs("#obResumo").textContent = info.mensagem || "Este link não está mais ativo.";
        qs("#obInvalid").classList.remove("d-none");
        return;
      }
      qs("#obTitulo").textContent = info.tipo === "seller" ? "Autentique sua loja" : "Cadastre sua loja";
      qs("#obResumo").textContent = (info.nome_owner || "A transportadora") + " convidou você para o ROTEVO.";
      qs("#obFluxo").classList.remove("d-none");
      fillDados(info.dados);
      if (info.seller_nome && !qs("#obNome").value) qs("#obNome").value = info.seller_nome;
      mostrarEtapa(info);
    } catch (err) {
      qs("#obResumo").textContent = err.message || "Este link não está mais ativo.";
      qs("#obInvalid").classList.remove("d-none");
    }
  }

  qs("#obFormAceite")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    msg("");
    try {
      const salvo = await api("/public/convite-seller/" + encodeURIComponent(token) + "/aceite", {
        method: "POST",
        body: JSON.stringify({
          aceite_privacidade: !!qs("#obAceite").checked,
          website: qs("#obWebsite").value,
          uso_token: usoToken() || null,
        }),
      });
      if (salvo.uso_token) guardarUso(salvo.uso_token);
      await carregar();
    } catch (err) {
      msg(err.message, "danger");
    }
  });

  qs("#btnCobertura")?.addEventListener("click", async () => {
    msg("");
    try {
      const salvo = await api("/public/convite-seller/" + encodeURIComponent(token) + "/cobertura", {
        method: "POST",
        body: JSON.stringify({ uso_token: usoToken() || null }),
      });
      if (salvo.uso_token) guardarUso(salvo.uso_token);
      await carregar();
    } catch (err) {
      msg(err.message, "danger");
    }
  });

  qs("#obFormCadastro")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    msg("");
    try {
      const salvo = await api("/public/convite-seller/" + encodeURIComponent(token) + "/cadastro", {
        method: "POST",
        body: JSON.stringify({
          nome: qs("#obNome").value,
          cnpj: digits(qs("#obCnpj").value),
          cep: digits(qs("#obCep").value),
          rua: qs("#obRua").value,
          numero: qs("#obNumero").value,
          complemento: qs("#obComplemento").value,
          bairro: qs("#obBairro").value,
          cidade: qs("#obCidade").value,
          estado: qs("#obEstado").value,
          uso_token: usoToken() || null,
        }),
      });
      if (salvo.uso_token) guardarUso(salvo.uso_token);
      marcarDadosPulados();
      await carregar();
    } catch (err) {
      msg(err.message, "danger");
    }
  });

  qs("#btnPularDados")?.addEventListener("click", () => {
    marcarDadosPulados();
    carregar();
  });

  async function iniciarOauth(canal) {
    msg("");
    try {
      const data = await api("/public/convite-seller/" + encodeURIComponent(token) + "/oauth", {
        method: "POST",
        body: JSON.stringify({ canal, uso_token: usoToken() || null }),
      });
      if (data.ja_autenticada) {
        msg("Sua loja já está autenticada no ROTEVO. Não é preciso autorizar o marketplace de novo.", "success");
        await carregar();
        return;
      }
      if (!data.auth_url) throw new Error("Não foi possível abrir a autenticação.");
      window.location.href = data.auth_url;
    } catch (err) {
      msg(err.message, "danger");
    }
  }

  qs("#btnAuthMl")?.addEventListener("click", () => iniciarOauth("ml"));
  qs("#btnAuthShopee")?.addEventListener("click", () => iniciarOauth("shopee"));
  qs("#btnIrDados")?.addEventListener("click", () => {
    qs("#obLoja").classList.add("d-none");
    qs("#obFormCadastro").classList.remove("d-none");
    qs("#stDados")?.classList.add("is-on");
  });

  qs("#btnPularPortal")?.addEventListener("click", () => {
    marcarPortalPulado();
    carregar();
  });

  qs("#obFormPortal")?.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    msg("");
    try {
      const data = await api("/public/convite-seller/" + encodeURIComponent(token) + "/portal", {
        method: "POST",
        body: JSON.stringify({
          senha: qs("#obSenha").value,
          confirmar_senha: qs("#obSenha2").value,
          uso_token: usoToken() || null,
        }),
      });
      if (window.PortalSeller && data.access_token) {
        window.PortalSeller.setToken(data.access_token);
        window.location.href = "portal-visao-geral.html";
        return;
      }
      window.location.href = "portal-login.html";
    } catch (err) {
      msg(err.message, "danger");
    }
  });

  carregar();
})();

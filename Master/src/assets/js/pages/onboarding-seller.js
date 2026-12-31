(function () {
  "use strict";

  const API = (typeof window.getTrackApiUrl === "function" ? window.getTrackApiUrl() : "").replace(/\/+$/, "");
  const params = new URLSearchParams(window.location.search);
  const token = (params.get("c") || "").trim();
  const erroLink = (params.get("erro") || "").trim();
  const retornoOauth = {
    ml: (params.get("ml") || "").trim(),
    shopee: (params.get("shopee") || "").trim(),
    ja: (params.get("ja") || "").trim(),
    motivo: (params.get("motivo") || "").trim(),
    visto: false,
  };
  const USO_KEY = "ob-uso:" + token;

  let infoAtual = null;
  let etapaManual = null;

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

  function limparUrlPublica() {
    try {
      const url = new URL(window.location.href);
      ["u", "ml", "shopee", "ja", "motivo", "erro"].forEach((chave) => url.searchParams.delete(chave));
      window.history.replaceState({}, "", url.pathname + url.search);
    } catch (_) {}
  }

  const usoUrl = (params.get("u") || "").trim();
  if (usoUrl) guardarUso(usoUrl);
  limparUrlPublica();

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
    if (qs("#obCoberturaCep") && dados.cep && !qs("#obCoberturaCep").value) {
      qs("#obCoberturaCep").value = dados.cep;
    }
  }

  function marcarPassos(p, lojaOk, info) {
    info = info || {};
    qs("#stAceite")?.classList.toggle("is-done", !!p.aceite);
    qs("#stCobertura")?.classList.toggle("is-done", !!p.cobertura);
    qs("#stLoja")?.classList.toggle("is-done", !!lojaOk);
    qs("#stDados")?.classList.toggle("is-done", !!p.cadastro);
    qs("#stPortal")?.classList.toggle("is-done", !!p.portal);
    qs("#stPortal")?.classList.toggle("d-none", info.portal_disponivel === false);
  }

  function esconderEtapas() {
    ["#obFormAceite", "#obCobertura", "#obLoja", "#obFormCadastro", "#obFormPortal", "#obConcluido"].forEach((sel) => {
      qs(sel)?.classList.add("d-none");
    });
    ["#stAceite", "#stCobertura", "#stLoja", "#stDados", "#stPortal"].forEach((sel) => {
      qs(sel)?.classList.remove("is-on");
    });
  }

  function textoCobertura(cob) {
    if (!cob || cob.ilimitada) {
      return "Esta operação ainda não tem área de CEP cadastrada. Se quiser, informe o CEP da loja. Esse passo é opcional.";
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
    const ilimitada = !cob || !!cob.ilimitada;
    qs("#obCoberturaCepWrap")?.classList.toggle("d-none", !ilimitada);
    qs("#btnPularCobertura")?.classList.toggle("d-none", !ilimitada);
    const btn = qs("#btnCobertura");
    if (btn) btn.textContent = ilimitada ? "Continuar" : "Confirmar cobertura";
  }

  function etapaAutomatica(info) {
    const p = info.progresso || {};
    const lojaOk = !!(p.ml || p.shopee || info.loja_ja_autenticada);
    if (!p.aceite) return "aceite";
    if (!p.cobertura) return "cobertura";
    if (!lojaOk) return "loja";
    if (!retornoOauth.visto && (retornoOauth.ml === "ok" || retornoOauth.shopee === "ok")) return "loja";
    if (!p.cadastro) return "dados";
    if (info.portal_disponivel && !p.portal) return "portal";
    return "concluido";
  }

  function mostrarEtapaNome(nome) {
    esconderEtapas();
    if (nome === "aceite") {
      qs("#obFormAceite").classList.remove("d-none");
      qs("#stAceite")?.classList.add("is-on");
      return;
    }
    if (nome === "cobertura") {
      qs("#obCobertura").classList.remove("d-none");
      qs("#stCobertura")?.classList.add("is-on");
      return;
    }
    if (nome === "loja") {
      qs("#obLoja").classList.remove("d-none");
      qs("#stLoja")?.classList.add("is-on");
      return;
    }
    if (nome === "dados") {
      qs("#obFormCadastro").classList.remove("d-none");
      qs("#stDados")?.classList.add("is-on");
      return;
    }
    if (nome === "portal") {
      qs("#obFormPortal").classList.remove("d-none");
      qs("#stPortal")?.classList.add("is-on");
      return;
    }
    qs("#obConcluido")?.classList.remove("d-none");
  }

  function mostrarEtapa(info) {
    const p = info.progresso || {};
    const lojaOk = !!(p.ml || p.shopee || info.loja_ja_autenticada);
    marcarPassos(p, lojaOk, info);
    preencherCobertura(info.cobertura);

    let etapa = etapaManual || etapaAutomatica(info);
    if (etapa === "dados" && !lojaOk) etapa = "loja";
    if (etapa === "portal" && !lojaOk) etapa = "loja";
    if (etapa === "loja" && !p.cobertura) etapa = p.aceite ? "cobertura" : "aceite";
    if (etapa === "cobertura" && !p.aceite) etapa = "aceite";
    mostrarEtapaNome(etapa);
    if (etapa === "aceite" && p.aceite && qs("#obAceite")) qs("#obAceite").checked = true;

    const partes = [];
    if (p.ml) partes.push("Mercado Livre autenticado");
    if (p.shopee) partes.push("Shopee autenticada");
    qs("#obLojaStatus").textContent = partes.join(" · ") || "Nenhuma loja autenticada ainda.";
    qs("#btnIrDados")?.classList.toggle("d-none", !lojaOk);
    if (info.loja_ja_autenticada) {
      qs("#obLojaAviso").textContent =
        "Sua loja já está autenticada no ROTEVO. Avance para continuar; não é preciso autorizar o marketplace de novo.";
    } else {
      qs("#obLojaAviso").textContent = "Autentique pelo menos uma loja para a operação importar os pedidos.";
    }
    if (!retornoOauth.visto && retornoOauth.ml === "ok" && retornoOauth.ja === "1") {
      msg("Sua loja já estava autenticada no ROTEVO. A cobertura desta operação foi confirmada.", "success");
    } else if (!retornoOauth.visto && retornoOauth.shopee === "ok" && retornoOauth.ja === "1") {
      msg("Sua loja já estava autenticada no ROTEVO. A cobertura desta operação foi confirmada.", "success");
    } else if (!retornoOauth.visto && retornoOauth.ml === "ok") {
      msg("Mercado Livre autenticado.", "success");
    } else if (!retornoOauth.visto && retornoOauth.shopee === "ok") {
      msg("Shopee autenticada.", "success");
    }
    if (retornoOauth.motivo === "cobertura") {
      msg("Esta operação cobre a mesma área de outra operação já autenticada para a sua loja.", "danger");
    } else if (retornoOauth.ml === "erro") {
      msg("Não foi possível vincular o Mercado Livre. A conta pode já estar em outro seller desta operação.", "danger");
    } else if (retornoOauth.shopee === "erro") {
      msg("Não foi possível vincular a Shopee. A loja pode já estar em outro seller desta operação.", "danger");
    }
    if (etapa === "loja" && (retornoOauth.ml === "ok" || retornoOauth.shopee === "ok")) {
      retornoOauth.visto = true;
    }
  }

  async function carregar() {
    if (!token) {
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
      infoAtual = info;
      qs("#obTitulo").textContent = info.tipo === "seller" ? "Autentique sua loja" : "Cadastre sua loja";
      qs("#obResumo").textContent = (info.nome_owner || "A transportadora") + " convidou você para o ROTEVO.";
      qs("#obFluxo").classList.remove("d-none");
      fillDados(info.dados);
      if (info.seller_nome && !qs("#obNome").value) qs("#obNome").value = info.seller_nome;
      mostrarEtapa(info);
      if (erroLink) {
        msg("Não foi possível concluir a autenticação da loja. Tente de novo neste mesmo link.", "danger");
      }
    } catch (err) {
      qs("#obResumo").textContent = err.message || "Este link não está mais ativo.";
      qs("#obInvalid").classList.remove("d-none");
    }
  }

  function voltarPara(etapa) {
    etapaManual = etapa;
    msg("");
    if (infoAtual) mostrarEtapa(infoAtual);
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
      etapaManual = null;
      await carregar();
    } catch (err) {
      msg(err.message, "danger");
    }
  });

  async function enviarCobertura(pular) {
    msg("");
    const cep = digits(qs("#obCoberturaCep")?.value || "");
    if (!pular && cep && cep.length !== 8) {
      msg("Informe um CEP com 8 números.", "danger");
      return;
    }
    try {
      const salvo = await api("/public/convite-seller/" + encodeURIComponent(token) + "/cobertura", {
        method: "POST",
        body: JSON.stringify({
          uso_token: usoToken() || null,
          pular: !!pular,
          cep: pular ? null : cep || null,
        }),
      });
      if (salvo.uso_token) guardarUso(salvo.uso_token);
      etapaManual = null;
      await carregar();
    } catch (err) {
      msg(err.message, "danger");
    }
  }

  qs("#btnCobertura")?.addEventListener("click", () => enviarCobertura(false));
  qs("#btnPularCobertura")?.addEventListener("click", () => enviarCobertura(true));
  qs("#btnVoltarCobertura")?.addEventListener("click", () => voltarPara("aceite"));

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
      etapaManual = null;
      await carregar();
    } catch (err) {
      msg(err.message, "danger");
    }
  });

  qs("#btnPularDados")?.addEventListener("click", async () => {
    msg("");
    try {
      const salvo = await api("/public/convite-seller/" + encodeURIComponent(token) + "/cadastro", {
        method: "POST",
        body: JSON.stringify({ pular: true, uso_token: usoToken() || null, website: "" }),
      });
      if (salvo.uso_token) guardarUso(salvo.uso_token);
      etapaManual = null;
      await carregar();
    } catch (err) {
      msg(err.message, "danger");
    }
  });
  qs("#btnVoltarDados")?.addEventListener("click", () => voltarPara("loja"));
  qs("#btnVoltarLoja")?.addEventListener("click", () => voltarPara("cobertura"));
  qs("#btnVoltarPortal")?.addEventListener("click", () => voltarPara("dados"));

  async function iniciarOauth(canal) {
    msg("");
    try {
      const data = await api("/public/convite-seller/" + encodeURIComponent(token) + "/oauth", {
        method: "POST",
        body: JSON.stringify({ canal, uso_token: usoToken() || null }),
      });
      if (data.ja_autenticada) {
        msg("Sua loja já está autenticada no ROTEVO. Não é preciso autorizar o marketplace de novo.", "success");
        etapaManual = "loja";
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
    const p = (infoAtual && infoAtual.progresso) || {};
    const lojaOk = !!(p.ml || p.shopee || (infoAtual && infoAtual.loja_ja_autenticada));
    if (!lojaOk) {
      msg("Autentique pelo menos uma loja para continuar.", "danger");
      return;
    }
    etapaManual = "dados";
    if (infoAtual) mostrarEtapa(infoAtual);
  });

  qs("#btnPularPortal")?.addEventListener("click", async () => {
    msg("");
    try {
      const salvo = await api("/public/convite-seller/" + encodeURIComponent(token) + "/portal", {
        method: "POST",
        body: JSON.stringify({ pular: true, uso_token: usoToken() || null }),
      });
      if (salvo.uso_token) guardarUso(salvo.uso_token);
      etapaManual = null;
      await carregar();
    } catch (err) {
      msg(err.message, "danger");
    }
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

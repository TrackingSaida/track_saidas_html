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
    loja: (params.get("loja") || "").trim(),
    areas: (params.get("areas") || "").trim(),
    visto: false,
  };
  const USO_KEY = "ob-uso:" + token;

  let infoAtual = null;
  let etapaManual = null;
  let mapaRegioes = [];
  let mapaSelecao = {};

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
      ["u", "ml", "shopee", "ja", "motivo", "erro", "loja", "areas"].forEach((chave) => url.searchParams.delete(chave));
      window.history.replaceState({}, "", url.pathname + url.search);
    } catch (_) {}
  }

  const usoUrl = (params.get("u") || "").trim();
  if (usoUrl) guardarUso(usoUrl);
  limparUrlPublica();

  function textoConflitoCobertura(loja, areas) {
    const nome = String(loja || "").trim();
    const area = String(areas || "").trim();
    if (nome && area) {
      return "A loja " + nome + " já está autenticada em outra operação. Áreas em conflito: " + area + ".";
    }
    if (nome) {
      return "A loja " + nome + " já está autenticada em outra operação com cobertura na mesma área.";
    }
    return "Esta operação cobre a mesma área de outra operação já autenticada para a sua loja.";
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
      return "Esta operação ainda não tem área cadastrada. Marque as zonas que a loja atende, ou pule esta etapa.";
    }
    return "Confirme a área de cobertura desta operação antes de autenticar a loja.";
  }

  function regioesMarcadas() {
    return Object.keys(mapaSelecao).filter((codigo) => mapaSelecao[codigo]);
  }

  function grupoTitulo(grupo) {
    return grupo === "grande_sp" ? "Grande São Paulo" : "Cidade de São Paulo";
  }

  function anexarBairros(pai, bairros) {
    const nomes = (bairros || []).map((b) => String(b || "").trim()).filter(Boolean);
    if (!nomes.length) return;
    const det = document.createElement("details");
    const sum = document.createElement("summary");
    sum.textContent = "Ver bairros";
    const ul = document.createElement("ul");
    nomes.forEach((nome) => {
      const li = document.createElement("li");
      li.textContent = nome;
      ul.appendChild(li);
    });
    det.appendChild(sum);
    det.appendChild(ul);
    pai.appendChild(det);
  }

  function renderMapaCobertura(regioes) {
    mapaRegioes = Array.isArray(regioes) ? regioes : [];
    const lista = qs("#obMapaRegioesLista");
    if (!lista) return;
    lista.innerHTML = "";
    let grupoAtual = "";
    mapaRegioes.forEach((reg) => {
      const codigo = String(reg.codigo || "");
      if (!codigo) return;
      const grupo = String(reg.grupo || "capital");
      if (grupo !== grupoAtual) {
        grupoAtual = grupo;
        const titulo = document.createElement("p");
        titulo.className = "ob-grupo-titulo";
        titulo.textContent = grupoTitulo(grupo);
        lista.appendChild(titulo);
      }
      if (mapaSelecao[codigo] == null) mapaSelecao[codigo] = !!reg.marcado;
      const salvavel = reg.salvavel !== false;
      const marcado = salvavel && !!mapaSelecao[codigo];
      const wrap = document.createElement("div");
      wrap.className = "ob-zona" + (salvavel ? "" : " ob-zona-off");
      const check = document.createElement("div");
      check.className = "form-check";
      const input = document.createElement("input");
      input.className = "form-check-input";
      input.type = "checkbox";
      input.id = "obRegiao-" + codigo;
      input.checked = marcado;
      input.disabled = !salvavel;
      input.setAttribute("data-codigo", codigo);
      const lab = document.createElement("label");
      lab.className = "form-check-label";
      lab.htmlFor = input.id;
      lab.textContent = salvavel ? (reg.nome || codigo) : ((reg.nome || codigo) + " — use as zonas específicas");
      check.appendChild(input);
      check.appendChild(lab);
      wrap.appendChild(check);
      anexarBairros(wrap, reg.bairros);
      lista.appendChild(wrap);
    });
  }

  function alternarRegiao(codigo) {
    const chave = String(codigo || "").trim();
    if (!chave) return;
    mapaSelecao[chave] = !mapaSelecao[chave];
    renderMapaCobertura(mapaRegioes);
  }

  function preencherCobertura(cob) {
    qs("#obCoberturaTexto").textContent = textoCobertura(cob);
    const lista = qs("#obCoberturaLista");
    lista.innerHTML = "";
    const regioesOrigem = (cob && cob.regioes) || [];
    const soltos = (cob && cob.prefixos_sem_regiao) || [];
    if (regioesOrigem.length) {
      const ordemGrupo = { capital: 0, grande_sp: 1 };
      const regioes = regioesOrigem.slice().sort((a, b) => {
        const ga = ordemGrupo[String((a && a.grupo) || "")] ?? 2;
        const gb = ordemGrupo[String((b && b.grupo) || "")] ?? 2;
        return ga - gb;
      });
      let grupoAtual = "";
      let grupoEl = null;
      regioes.forEach((reg) => {
        const nome = String((reg && reg.nome) || "").trim();
        if (!nome) return;
        const grupo = String((reg && reg.grupo) || "");
        if (grupo !== grupoAtual) {
          grupoAtual = grupo;
          grupoEl = null;
          if (grupo) {
            grupoEl = document.createElement("div");
            grupoEl.className = "ob-arvore-grupo";
            const cab = document.createElement("p");
            cab.className = "ob-grupo-titulo";
            cab.textContent = grupoTitulo(grupo);
            grupoEl.appendChild(cab);
            lista.appendChild(grupoEl);
          }
        }
        const zona = document.createElement("div");
        zona.className = "ob-arvore-zona";
        const tituloZona = document.createElement("div");
        tituloZona.className = "ob-arvore-zona-nome";
        tituloZona.textContent = nome;
        zona.appendChild(tituloZona);
        anexarBairros(zona, (reg && reg.bairros) || []);
        (grupoEl || lista).appendChild(zona);
      });
      if (soltos.length) {
        const ul = document.createElement("ul");
        ul.className = "ob-cobertura-soltos";
        soltos.forEach((p) => {
          const li = document.createElement("li");
          li.textContent = "CEP " + p;
          ul.appendChild(li);
        });
        lista.appendChild(ul);
      }
    } else if (cob && !cob.ilimitada) {
      const ul = document.createElement("ul");
      ul.className = "ob-cobertura-soltos";
      (cob.prefixos || []).forEach((p) => {
        const li = document.createElement("li");
        li.textContent = "CEP " + p;
        ul.appendChild(li);
      });
      lista.appendChild(ul);
    }
    const ilimitada = !cob || !!cob.ilimitada;
    qs("#obCoberturaMapaWrap")?.classList.toggle("d-none", !ilimitada);
    qs("#btnPularCobertura")?.classList.toggle("d-none", !ilimitada);
    const btn = qs("#btnCobertura");
    if (btn) btn.textContent = ilimitada ? "Continuar" : "Confirmar cobertura";
    if (ilimitada) {
      renderMapaCobertura((cob && cob.mapa && cob.mapa.regioes) || []);
    } else {
      mapaSelecao = {};
      mapaRegioes = [];
    }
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

    const canais = info.canais_autenticados || {};
    const mlOk = !!(p.ml || canais.ml);
    const shopeeOk = !!(p.shopee || canais.shopee);
    const logoStatus = (canal, ok) => {
      const nome = canal === "shopee" ? "Shopee" : "Mercado Livre";
      const estado = ok ? (canal === "shopee" ? "autenticada" : "autenticado") : "pendente";
      const titulo = `${nome} ${estado}`;
      const src = canal === "shopee" ? "assets/images/canais/shopee.png" : "assets/images/canais/mercado-livre.png";
      const classe = ok ? "canal-logo-ok" : "canal-logo-pendente";
      return `<span class="canal-status" title="${titulo}"><img class="${classe}" src="${src}" alt="${titulo}"><span class="visually-hidden">${titulo}</span></span>`;
    };
    qs("#obLojaStatus").innerHTML = logoStatus("ml", mlOk) + logoStatus("shopee", shopeeOk);
    qs("#btnAuthMl")?.classList.toggle("d-none", mlOk);
    qs("#btnAuthShopee")?.classList.toggle("d-none", shopeeOk);
    qs("#btnIrDados")?.classList.toggle("d-none", !lojaOk);
    qs("#btnVerificarLoja")?.classList.toggle("d-none", !!lojaOk);
    if (mlOk && shopeeOk) {
      qs("#obLojaAviso").textContent =
        "Sua loja já está autenticada no ROTEVO. Avance para continuar; não é preciso autorizar o marketplace de novo.";
    } else if (mlOk || shopeeOk) {
      const falta = mlOk ? "Shopee" : "Mercado Livre";
      qs("#obLojaAviso").textContent =
        `Um canal já está autenticado. Ainda falta autenticar ${falta} se quiser importar os pedidos desse marketplace. Você pode avançar com um canal.`;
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
      msg(textoConflitoCobertura(retornoOauth.loja, retornoOauth.areas), "danger");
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
      return false;
    }
    try {
      const uso = usoToken();
      const qsUso = uso ? "?u=" + encodeURIComponent(uso) : "";
      const info = await api("/public/convite-seller/" + encodeURIComponent(token) + qsUso);
      if (info.uso_token) guardarUso(info.uso_token);
      if (!info.valido) {
        qs("#obResumo").textContent = info.mensagem || "Este link não está mais ativo.";
        qs("#obInvalid").classList.remove("d-none");
        return false;
      }
      const primeiraCarga = !infoAtual;
      infoAtual = info;
      qs("#obTitulo").textContent = info.tipo === "seller" ? "Autentique sua loja" : "Cadastre sua loja";
      qs("#obResumo").textContent = (info.nome_owner || "A transportadora") + " convidou você para o ROTEVO.";
      qs("#obFluxo").classList.remove("d-none");
      if (primeiraCarga) fillDados(info.dados);
      if (info.seller_nome && !qs("#obNome").value) qs("#obNome").value = info.seller_nome;
      mostrarEtapa(info);
      if (erroLink) {
        msg("Não foi possível concluir a autenticação da loja. Tente de novo neste mesmo link.", "danger");
      }
      return true;
    } catch (err) {
      if (infoAtual) {
        msg(err.message || "Não foi possível atualizar o status da loja.", "danger");
        return false;
      }
      qs("#obResumo").textContent = err.message || "Este link não está mais ativo.";
      qs("#obInvalid").classList.remove("d-none");
      return false;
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
    const cob = (infoAtual && infoAtual.cobertura) || {};
    const regioes = regioesMarcadas();
    if (!pular && cob.ilimitada && !regioes.length) {
      msg("Marque as áreas que a loja atende, ou pule esta etapa.", "danger");
      return;
    }
    try {
      const salvo = await api("/public/convite-seller/" + encodeURIComponent(token) + "/cobertura", {
        method: "POST",
        body: JSON.stringify({
          uso_token: usoToken() || null,
          pular: !!pular,
          regioes: pular || !cob.ilimitada ? null : regioes,
        }),
      });
      if (salvo.uso_token) guardarUso(salvo.uso_token);
      etapaManual = null;
      mapaSelecao = {};
      await carregar();
    } catch (err) {
      msg(err.message, "danger");
    }
  }

  qs("#obMapaRegioesLista")?.addEventListener("change", (ev) => {
    const alvo = ev.target;
    if (!alvo || alvo.getAttribute("data-codigo") == null || alvo.disabled) return;
    const codigo = alvo.getAttribute("data-codigo");
    mapaSelecao[codigo] = !!alvo.checked;
    renderMapaCobertura(mapaRegioes);
  });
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
        msg(
          canal === "ml"
            ? "Mercado Livre já está autenticado. Não é preciso autorizar de novo."
            : "Shopee já está autenticada. Não é preciso autorizar de novo.",
          "success"
        );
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
  qs("#btnVerificarLoja")?.addEventListener("click", async () => {
    const btn = qs("#btnVerificarLoja");
    if (btn) btn.disabled = true;
    msg("");
    try {
      etapaManual = null;
      const atualizou = await carregar();
      if (!atualizou || !infoAtual) return;
      const p = infoAtual.progresso || {};
      const lojaOk = !!(p.ml || p.shopee || infoAtual.loja_ja_autenticada);
      if (!lojaOk) {
        msg("A autorização ainda não foi concluída. Termine no marketplace e verifique de novo.", "danger");
        return;
      }
      if (p.ml && p.shopee) {
        msg("Mercado Livre autenticado. Shopee autenticada.", "success");
      } else if (p.ml) {
        msg("Mercado Livre autenticado.", "success");
      } else if (p.shopee) {
        msg("Shopee autenticada.", "success");
      } else {
        msg("Sua loja já estava autenticada.", "success");
      }
      etapaManual = "dados";
      mostrarEtapa(infoAtual);
    } catch (err) {
      msg(err.message || "Não foi possível verificar a autenticação.", "danger");
    } finally {
      if (btn) btn.disabled = false;
    }
  });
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

  let ignorarPrimeiroRetorno = true;
  function recarregarAoVoltar() {
    if (ignorarPrimeiroRetorno) {
      ignorarPrimeiroRetorno = false;
      return;
    }
    if (document.visibilityState && document.visibilityState !== "visible") return;
    if (!token) return;
    const progresso = infoAtual && infoAtual.progresso;
    const lojaOk = !!(progresso && (progresso.ml || progresso.shopee || infoAtual.loja_ja_autenticada));
    if (lojaOk) return;
    carregar();
  }

  document.addEventListener("visibilitychange", recarregarAoVoltar);
  window.addEventListener("pageshow", function (ev) {
    if (ev.persisted) ignorarPrimeiroRetorno = false;
    recarregarAoVoltar();
  });

  carregar();
})();

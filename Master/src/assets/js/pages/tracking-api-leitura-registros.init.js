// assets/js/pages/tracking-api-leitura-registros.init.js
// Wrapper oficial da API para listagem/CRUD de SAÍDAS.

(function () {
  // Normaliza base URL
  let baseUrl = (window.TRACK_API_URL || "").replace(/\/+$/, "");
  if (!baseUrl.endsWith("/api")) baseUrl += "/api";
  const BASE = baseUrl;

  if (!window.TrackAPI) window.TrackAPI = {};

  // -------- REQ UTIL --------
  async function req(path, opts) {
    return fetch(BASE + path, Object.assign({
      credentials: "include",
      headers: { "Accept": "application/json" }
    }, opts || {}));
  }

  // ============================================================
  // LISTAR SAÍDAS (limit + offset, compatível com backend novo)
  // Cache em memória da aba: TTL curto, chave por filtros+página.
  // ============================================================
  var LISTAR_CACHE_TTL_MS = 45000;
  var listarCache = new Map();
  var listarInflight = new Map();

  function listarCacheKey(q) {
    return q.toString();
  }

  window.TrackAPI.invalidateListSaidasCache = function () {
    listarCache.clear();
    listarInflight.clear();
  };

  window.TrackAPI.listSaidas = async function (params) {
    const limit  = Number(params?.limit  || params?.pageSize || 200);
    const offset = Number(params?.offset || 0);

    const q = new URLSearchParams();
    if (params?.de)         q.set("de", params.de);
    if (params?.ate)        q.set("ate", params.ate);
    if (params?.criterio_data) q.set("criterio_data", params.criterio_data);
    if (params?.base)       q.set("base", params.base);
    if (params?.entregador) q.set("entregador", params.entregador);
    if (Array.isArray(params?.status)) {
      params.status.forEach(v => { if (v != null && String(v).trim()) q.append("status", String(v).trim()); });
    } else if (params?.status) {
      q.set("status", params.status);
    }
    if (Array.isArray(params?.servico)) {
      params.servico.forEach(v => { if (v != null && String(v).trim()) q.append("servico", String(v).trim()); });
    } else if (params?.servico) {
      q.set("servico", params.servico);
    }
    if (Array.isArray(params?.acao)) {
      params.acao.forEach(v => { if (v != null && String(v).trim()) q.append("acao", String(v).trim()); });
    } else if (params?.acao) {
      q.set("acao", params.acao);
    }
    if (params?.somente_g)  q.set("somente_g", "true");
    if (params?.categoria_g_id) q.set("categoria_g_id", String(params.categoria_g_id));
    if (params?.localizar)  q.set("localizar", params.localizar);
    if (params?.codigo)     q.set("codigo", params.codigo);
    if (params?.codigo_exato) q.set("codigo_exato", "true");
    if (params?.sort)       q.set("sort", params.sort);

    q.set("limit",  String(limit));
    q.set("offset", String(offset));

    const cacheKey = listarCacheKey(q);
    const bypassCache = !!(params?.codigo || params?.localizar || params?.forceRefresh);

    if (!bypassCache) {
      const hit = listarCache.get(cacheKey);
      if (hit && (Date.now() - hit.ts) < LISTAR_CACHE_TTL_MS) {
        return Object.assign({}, hit.data, { fromCache: true });
      }
      if (listarInflight.has(cacheKey)) {
        return listarInflight.get(cacheKey);
      }
    }

    const fetchPromise = (async function () {
      try {
        const res = await req("/saidas/listar?" + q);
        const ok  = res.ok;

        let total = null;
        const hTotal = res.headers.get("X-Total-Count") || res.headers.get("x-total-count");
        if (hTotal != null) total = Number(hTotal);

        let data = null;
        try { data = await res.json(); } catch {}

        let rows = [];
        if (Array.isArray(data)) rows = data;
        else if (Array.isArray(data?.items)) { rows = data.items; if (typeof data.total === 'number') total = data.total; }
        else if (Array.isArray(data?.rows))  { rows = data.rows;  if (typeof data.total === 'number') total = data.total; }
        else if (Array.isArray(data?.data))  { rows = data.data;  if (typeof data.total === 'number') total = data.total; }

        if (total == null) total = offset + rows.length;

        const hasMore = rows.length === limit;

        const sumCandidates = (d, keys) => {
          for (const k of keys) {
            if (d && typeof d[k] !== 'undefined') return d[k];
          }
          return undefined;
        };

        const sumShopee = sumCandidates(data, ['sumShopee', 'sum_shopee', 'shopee']) ?? data?.sums?.shopee ?? data?.meta?.sumShopee;
        const sumMercado = sumCandidates(data, ['sumMercado', 'sum_mercado', 'mercado']) ?? data?.sums?.mercado ?? data?.meta?.sumMercado;
        const sumAvulso = sumCandidates(data, ['sumAvulso', 'sum_avulso', 'avulso']) ?? data?.sums?.avulso ?? data?.meta?.sumAvulso;

        const result = {
          ok,
          status: res.status,
          rows,
          total,
          limit,
          offset,
          hasMore,
          sumShopee: typeof sumShopee === 'number' ? sumShopee : undefined,
          sumMercado: typeof sumMercado === 'number' ? sumMercado : undefined,
          sumAvulso: typeof sumAvulso === 'number' ? sumAvulso : undefined
        };

        if (ok && !bypassCache) {
          listarCache.set(cacheKey, { ts: Date.now(), data: result });
        }
        return result;
      } catch (err) {
        return { ok: false, status: 0, error: String(err?.message || err) };
      } finally {
        listarInflight.delete(cacheKey);
      }
    })();

    if (!bypassCache) {
      listarInflight.set(cacheKey, fetchPromise);
    }
    return fetchPromise;
  };

  window.TrackAPI.exportSaidas = async function (payload) {
    const EXPORT_TIMEOUT_MS = 120000;
    try {
      const ac = new AbortController();
      const to = setTimeout(function () { ac.abort(); }, EXPORT_TIMEOUT_MS);
      let res;
      try {
        res = await req("/saidas/exportar", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Accept": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, text/csv, application/json"
          },
          body: JSON.stringify(payload || {}),
          signal: ac.signal
        });
      } finally {
        clearTimeout(to);
      }

      if (!res.ok) {
        let data = null;
        try { data = await res.json(); } catch (_) {}
        const detail = data && data.detail;
        const error = (typeof detail === "string" && detail.trim())
          ? detail.trim()
          : (detail && typeof detail === "object" && detail.message)
            ? String(detail.message)
            : (data && (data.message || data.error)) || "Não foi possível exportar os registros.";
        return { ok: false, status: res.status, error: error };
      }

      const blob = await res.blob();
      const dispo = res.headers.get("Content-Disposition") || res.headers.get("content-disposition") || "";
      let filename = "";
      const quoted = dispo.match(/filename="([^"]+)"/i);
      const plain = dispo.match(/filename=([^;]+)/i);
      if (quoted) filename = quoted[1];
      else if (plain) filename = String(plain[1] || "").trim();
      return { ok: true, status: res.status, blob: blob, filename: filename };
    } catch (err) {
      const msg = err && err.name === "AbortError"
        ? "A exportação demorou demais. Restrinja os filtros e tente novamente."
        : String((err && err.message) || err || "Não foi possível exportar os registros.");
      return { ok: false, status: 0, error: msg };
    }
  };

  // Timeout para POST /saidas/ler: não adiciona delay em respostas normais; só aborta se travar (rede/servidor).
  const LER_SAIDA_TIMEOUT_MS = 10000; // 10s

  // ============================================================
  // LER SAÍDA (POST /saidas/ler — fluxo unificado de leitura)
  // ============================================================
  // Foco em performance:
  // - 1 único request leve (1 SELECT + 1 INSERT/UPDATE no backend)
  // - Sem GET /saidas/listar?codigo= antes de decidir POST/PATCH
  // - 200/201 tratam idempotência; 409 é reservado para troca de entregador.
  // - Timeout evita request pendurado; em caso de abort, front pode chamar revertOtimista e permitir rebipar.
  window.TrackAPI.lerSaida = async function ({ entregador_id, entregador, motoboy_id, repasse_base_id, codigo, servico, registrar_nao_coletado, qr_payload_raw, id_vinculo_sub_base }) {
    try {
      const body = {
        codigo,
        servico
      };
      if (motoboy_id != null) body.motoboy_id = motoboy_id;
      if (repasse_base_id != null) body.repasse_base_id = repasse_base_id;
      if (entregador_id != null) body.entregador_id = entregador_id;
      if (entregador != null) body.entregador = entregador;
      if (registrar_nao_coletado === true) body.registrar_nao_coletado = true;
      if (qr_payload_raw != null && qr_payload_raw !== "") body.qr_payload_raw = qr_payload_raw;
      if (id_vinculo_sub_base != null) body.id_vinculo_sub_base = id_vinculo_sub_base;

      const ac = new AbortController();
      const to = setTimeout(() => ac.abort(), LER_SAIDA_TIMEOUT_MS);

      let res;
      try {
        res = await req("/saidas/ler", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ac.signal
        });
      } finally {
        clearTimeout(to);
      }

      let data = null;
      try { data = await res.json(); } catch {}

      const code = data?.code;
      const error = res.ok ? null : (data?.message || data?.error || null);
      // Para 409/422, manter data para o front usar (id_saida, entregador_atual, etc.)
      const outData = res.ok ? data : (code ? data : null);
      const backendMs = res.headers.get("X-Backend-Process-Time");
      const backend_processing_ms = backendMs ? parseFloat(backendMs) : null;

      return {
        ok: res.ok,
        status: res.status,
        data: outData,
        error,
        code,
        backend_processing_ms: Number.isFinite(backend_processing_ms) ? backend_processing_ms : null
      };

    } catch (err) {
      const msg = err?.name === "AbortError" ? "Tempo esgotado. Tente bipar novamente." : String(err?.message || err);
      return { ok: false, status: 0, error: msg };
    }
  };

  function mensagemApi(data, fallback) {
    if (!data) return fallback;
    if (typeof data.detail === "string") return data.detail;
    if (data.detail && typeof data.detail === "object") {
      return data.detail.message || data.detail.code || fallback;
    }
    return data.message || data.error || fallback;
  }

  window.TrackAPI.recuperarSessaoSaidaAberta = async function (motoboyId) {
    try {
      const res = await req(`/sessoes-saida/aberta?motoboy_id=${encodeURIComponent(motoboyId)}`);
      let data = null;
      try { data = await res.json(); } catch (_) {}
      return {
        ok: res.ok,
        status: res.status,
        data,
        error: res.ok ? null : mensagemApi(data, "Não foi possível recuperar a leitura em aberto.")
      };
    } catch (err) {
      return { ok: false, status: 0, error: String(err?.message || err) };
    }
  };

  window.TrackAPI.confirmarLeituraSessao = async function ({ motoboy_id, data_ref, sessao_id, versao }) {
    try {
      const body = { motoboy_id, data_ref };
      if (sessao_id != null) body.sessao_id = sessao_id;
      if (versao != null) body.versao = versao;
      const res = await req("/conferencias-saida/confirmar-leitura", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      let data = null;
      try { data = await res.json(); } catch (_) {}
      const code = data?.code || data?.detail?.code || null;
      return {
        ok: res.ok,
        status: res.status,
        data,
        code,
        error: res.ok ? null : mensagemApi(data, "Não foi possível finalizar a leitura.")
      };
    } catch (err) {
      return { ok: false, status: 0, error: String(err?.message || err) };
    }
  };

  window.TrackAPI.listarConferenciasSaida = async function ({ data_inicio, data_fim, aba, motoboy_id }) {
    try {
      const q = new URLSearchParams({
        data_inicio: data_inicio,
        data_fim: data_fim,
        aba: aba || "pendente"
      });
      if (motoboy_id != null) q.set("motoboy_id", String(motoboy_id));
      const res = await req("/conferencias-saida?" + q.toString());
      let data = null;
      try { data = await res.json(); } catch (_) {}
      return {
        ok: res.ok,
        status: res.status,
        data,
        code: data?.code || data?.detail?.code || null,
        error: res.ok ? null : mensagemApi(data, "Não foi possível carregar as conferências.")
      };
    } catch (err) {
      return { ok: false, status: 0, error: String(err?.message || err) };
    }
  };

  window.TrackAPI.detalheConferenciaSaida = async function ({ motoboy_id, data_ref, sessao_id }) {
    try {
      const path = sessao_id != null
        ? "/conferencias-saida/sessoes/" + encodeURIComponent(sessao_id)
        : "/conferencias-saida/" + encodeURIComponent(motoboy_id) + "?data_ref=" + encodeURIComponent(data_ref);
      const res = await req(path);
      let data = null;
      try { data = await res.json(); } catch (_) {}
      return {
        ok: res.ok,
        status: res.status,
        data,
        code: data?.code || data?.detail?.code || null,
        error: res.ok ? null : mensagemApi(data, "Não foi possível abrir a conferência.")
      };
    } catch (err) {
      return { ok: false, status: 0, error: String(err?.message || err) };
    }
  };

  window.TrackAPI.conferirSaida = async function ({ motoboy_id, data_ref, sessao_id }) {
    try {
      const porSessao = sessao_id != null;
      const res = await req(
        porSessao
          ? "/conferencias-saida/sessoes/" + encodeURIComponent(sessao_id) + "/conferir"
          : "/conferencias-saida/" + encodeURIComponent(motoboy_id) + "/conferir",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: porSessao ? "{}" : JSON.stringify({ data_ref: data_ref })
        }
      );
      let data = null;
      try { data = await res.json(); } catch (_) {}
      return {
        ok: res.ok,
        status: res.status,
        data,
        code: data?.code || data?.detail?.code || null,
        error: res.ok ? null : mensagemApi(data, "Não foi possível concluir a conferência.")
      };
    } catch (err) {
      return { ok: false, status: 0, error: String(err?.message || err) };
    }
  };

  window.TrackAPI.confirmarNovaSaidaMesmoEntregador = async function ({ id_saida, motoboy_id, entregador_id, entregador, repasse_base_id, origem }) {
    try {
      const body = { id_saida };
      if (motoboy_id != null) body.motoboy_id = motoboy_id;
      if (entregador_id != null) body.entregador_id = entregador_id;
      if (entregador != null) body.entregador = entregador;
      if (repasse_base_id != null) body.repasse_base_id = repasse_base_id;
      if (origem != null) body.origem = origem;
      const res = await req("/saidas/confirmar-nova-saida-mesmo-entregador", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
      let data = null;
      try { data = await res.json(); } catch {}
      return {
        ok: res.ok,
        status: res.status,
        data: data,
        error: res.ok ? null : (data?.message || data?.error || null),
        code: data?.code
      };
    } catch (err) {
      return { ok: false, status: 0, error: String(err?.message || err) };
    }
  };

  // ============================================================
  // REGISTRAR SAÍDA (legado — mantido para compatibilidade)
  // ============================================================
  window.TrackAPI.registerSaida = async function ({ entregador_id, entregador, codigo, servico, status, qr_payload_raw }) {
    try {
      const body = { codigo, servico, status };
      if (entregador_id != null) body.entregador_id = entregador_id;
      if (entregador != null) body.entregador = entregador;
      if (qr_payload_raw != null && qr_payload_raw !== "") body.qr_payload_raw = qr_payload_raw;
      const res = await req("/saidas/registrar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });

      let data = null;
      try { data = await res.json(); } catch {}

      return { ok: res.ok, status: res.status, data, error: data?.error };

    } catch (err) {
      return { ok: false, status: 0, error: String(err?.message || err) };
    }
  };

  window.TrackAPI.lancarAvulso = async function ({
    identificacao,
    quantidade,
    motoboy_id,
    repasse_base_id,
    entregador_id,
    entregador,
    foto_object_key,
    photo_id,
    campos,
    motivo_excepcional,
  }) {
    try {
      const body = { quantidade };
      if (identificacao != null) body.identificacao = identificacao;
      if (motoboy_id != null) body.motoboy_id = motoboy_id;
      if (repasse_base_id != null) body.repasse_base_id = repasse_base_id;
      if (entregador_id != null) body.entregador_id = entregador_id;
      if (entregador != null) body.entregador = entregador;
      if (foto_object_key) body.foto_object_key = foto_object_key;
      if (photo_id) body.photo_id = photo_id;
      if (campos && typeof campos === "object") body.campos = campos;
      if (motivo_excepcional) body.motivo_excepcional = motivo_excepcional;
      const res = await req("/pedidos/lancar-avulso", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      let data = null;
      try { data = await res.json(); } catch {}
      const errDetail = data?.detail;
      const error = res.ok ? null : (
        (typeof errDetail === "string" ? errDetail : null) ||
        (errDetail && typeof errDetail === "object" ? errDetail.message : null) ||
        data?.message ||
        data?.error ||
        null
      );
      const code = data?.code || (errDetail && typeof errDetail === "object" ? errDetail.code : null);
      return { ok: res.ok, status: res.status, data, error, code };
    } catch (err) {
      return { ok: false, status: 0, error: String(err?.message || err) };
    }
  };

  window.TrackAPI.listAvulsosPendentes = async function ({ q, identificadores, todos_do_dia, limit, offset } = {}) {
    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (identificadores && typeof identificadores === "object" && Object.keys(identificadores).length) {
        params.set("identificadores", JSON.stringify(identificadores));
      }
      if (todos_do_dia) params.set("todos_do_dia", "true");
      if (limit != null) params.set("limit", String(limit));
      if (offset != null) params.set("offset", String(offset));
      const qs = params.toString();
      const res = await req(`/avulsos/pendentes${qs ? `?${qs}` : ""}`, { method: "GET" });
      let data = null;
      try { data = await res.json(); } catch {}
      return { ok: res.ok, status: res.status, data, error: res.ok ? null : (data?.detail || data?.message || "Erro") };
    } catch (err) {
      return { ok: false, status: 0, error: String(err?.message || err) };
    }
  };

  window.TrackAPI.schemaCamposAvulso = async function ({ contexto } = {}) {
    try {
      const params = new URLSearchParams();
      params.set("contexto", contexto || "TODOS_AVULSO");
      const res = await req(`/configuracoes/campos-avulso/schema?${params}`, { method: "GET" });
      let data = null;
      try { data = await res.json(); } catch {}
      return { ok: res.ok, status: res.status, data, error: res.ok ? null : (data?.detail || data?.message || "Erro") };
    } catch (err) {
      return { ok: false, status: 0, error: String(err?.message || err) };
    }
  };

  window.TrackAPI.getAvulsoDetalhe = async function (idSaida) {
    try {
      const res = await req(`/avulsos/${encodeURIComponent(String(idSaida))}`, { method: "GET" });
      let data = null;
      try { data = await res.json(); } catch {}
      return { ok: res.ok, status: res.status, data, error: res.ok ? null : (data?.detail || data?.message || "Erro") };
    } catch (err) {
      return { ok: false, status: 0, error: String(err?.message || err) };
    }
  };

  /** @deprecated use schemaCamposAvulso para formulários operacionais */
  window.TrackAPI.listCamposAvulso = window.TrackAPI.schemaCamposAvulso;

  // ============================================================
  // BUSCAR POR CÓDIGO
  // ============================================================
  window.TrackAPI.getSaidaPorCodigo = async function (codigo) {
    if (!codigo) return null;
    try {
      const res = await req(
        "/saidas/listar?codigo=" + encodeURIComponent(codigo) + "&codigo_exato=true"
      );
      let data = null; try { data = await res.json(); } catch {}
      if (Array.isArray(data) && data.length > 0) return data[0];
      if (Array.isArray(data?.data) && data.data.length > 0) return data.data[0];
      return null;
    } catch {
      return null;
    }
  };

  // ============================================================
  // ATUALIZAR SAÍDA
  // ============================================================
  window.TrackAPI.updateSaida = async function (id, payload) {
    const res = await req("/saidas/" + encodeURIComponent(id), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {})
    });
    let data = null; try { data = await res.json(); } catch {}
    var detail = data?.detail;
    var errorMsg = data?.error || null;
    if (typeof detail === "string") errorMsg = detail;
    else if (detail && typeof detail === "object" && detail.message) errorMsg = detail.message;
    return {
      ok: res.ok,
      status: res.status,
      data,
      error: errorMsg,
      code: (detail && typeof detail === "object" && detail.code) || data?.code || null,
      transferencia_id:
        (detail && typeof detail === "object" && detail.transferencia_id) ||
        data?.transferencia_id ||
        null
    };
  };

  window.TrackAPI.cancelarTransferencia = async function (transferenciaId) {
    const res = await req(
      "/saidas/transferencias/" + encodeURIComponent(transferenciaId) + "/cancelar",
      { method: "POST" }
    );
    let data = null; try { data = await res.json(); } catch {}
    var detail = data?.detail;
    var errorMsg = null;
    if (typeof detail === "string") errorMsg = detail;
    else if (detail && typeof detail === "object" && detail.message) errorMsg = detail.message;
    return { ok: res.ok, status: res.status, data, error: errorMsg };
  };

  // ============================================================
  // TRANSFERIR BASE DA COLETA (ledger + Saida.base)
  // ============================================================
  window.TrackAPI.transferirBaseColeta = async function (idsSaida, baseDestino) {
    const res = await req("/coletas/operacionais/transferir-base", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ids_saida: (idsSaida || []).map(Number).filter(Boolean),
        base_destino: String(baseDestino || "").trim(),
        origem_cliente: "web"
      })
    });
    let data = null; try { data = await res.json(); } catch {}
    var detail = data?.detail;
    var errorMsg = null;
    if (typeof detail === "string") errorMsg = detail;
    else if (detail && typeof detail === "object" && detail.message) errorMsg = detail.message;
    else if (data?.error) errorMsg = data.error;
    return { ok: res.ok, status: res.status, data, error: errorMsg };
  };

  // ============================================================
  // EXCLUIR SAÍDA
  // ============================================================
  window.TrackAPI.deleteSaida = async function (id) {
    const res = await req("/saidas/" + encodeURIComponent(id), { method: "DELETE" });
    let data = null; try { data = await res.json(); } catch {}
    return { ok: res.ok, status: res.status, data, error: data?.error };
  };

  // ============================================================
  // REMOVER LEITURA (regra unificada)
  // ============================================================
  window.TrackAPI.avaliarRemocaoLeitura = async function (idSaida) {
    const res = await req("/leituras/" + encodeURIComponent(idSaida) + "/remocao");
    let data = null; try { data = await res.json(); } catch {}
    const detail = data?.detail;
    const errorMsg =
      (typeof detail === "string" && detail) ||
      detail?.message ||
      data?.message ||
      data?.error ||
      null;
    return { ok: res.ok, status: res.status, data, error: errorMsg };
  };

  window.TrackAPI.removerLeitura = async function (idSaida, motivo) {
    const res = await req("/leituras/" + encodeURIComponent(idSaida) + "/remover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(motivo ? { motivo } : {}),
    });
    let data = null; try { data = await res.json(); } catch {}
    const detail = data?.detail;
    const errorMsg =
      (typeof detail === "string" && detail) ||
      detail?.message ||
      data?.message ||
      data?.error ||
      null;
    return { ok: res.ok, status: res.status, data, error: errorMsg };
  };

  window.TrackAPI.removerLeituraPorCodigo = async function (payload) {
    const res = await req("/leituras/remover-por-codigo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload || {}),
    });
    let data = null; try { data = await res.json(); } catch {}
    const detail = data?.detail;
    const errorMsg =
      (typeof detail === "string" && detail) ||
      detail?.message ||
      data?.message ||
      data?.error ||
      null;
    return { ok: res.ok, status: res.status, data, error: errorMsg };
  };

  // ============================================================
  // LISTA ENTREGADORES (legado)
  // ============================================================
  window.TrackAPI.getEntregadores = async function () {
    const res = await req("/entregadores?status=ativo");
    let data = null; try { data = await res.json(); } catch {}
    return data;
  };

  // ============================================================
  // LISTA MOTOBOYS (users role=4)
  // ============================================================
  window.TrackAPI.getMotoboys = async function () {
    const res = await req("/users/motoboys");
    let data = null; try { data = await res.json(); } catch {}
    return Array.isArray(data) ? data : (data?.data || []);
  };

})();

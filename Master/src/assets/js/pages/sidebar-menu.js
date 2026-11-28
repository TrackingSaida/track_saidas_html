/* Menu lateral dinâmico (/api/ui/menu) — arquivo externo para não quebrar o parse HTML do <script> inline */
(function () {
  "use strict";

  if (!window.__SIDEBAR_BUILT__) window.__SIDEBAR_BUILT__ = false;
  if (!window.__SIDEBAR_BUILDING__) window.__SIDEBAR_BUILDING__ = false;
  if (!window.__SIDEBAR_SCHEDULED__) window.__SIDEBAR_SCHEDULED__ = false;

  function scheduleMountOnce() {
    if (window.__SIDEBAR_SCHEDULED__) return;
    window.__SIDEBAR_SCHEDULED__ = true;

    var launch = function () {
      setTimeout(montarSidebar, 0);
    };
    var readyDOM =
      document.readyState === "interactive" || document.readyState === "complete";
    var readyBS = typeof window.bootstrap !== "undefined";

    if (readyDOM && readyBS) {
      launch();
    } else {
      if (!readyDOM) document.addEventListener("DOMContentLoaded", launch, { once: true });
      if (!readyBS) window.addEventListener("load", launch, { once: true });
    }
  }

  function escapeAttr(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (ch) {
      if (ch === "&") return "&" + "amp;";
      if (ch === "<") return "&" + "lt;";
      if (ch === ">") return "&" + "gt;";
      if (ch === '"') return "&" + "quot;";
      return ch;
    });
  }

  function tipAttrs(hint, opts) {
    var h = String(hint || "").trim();
    if (!h) return "";
    var bootstrapTip = !opts || opts.bootstrapTip !== false;
    if (!bootstrapTip) return ' title="' + escapeAttr(h) + '"';
    return (
      ' title="' +
      escapeAttr(h) +
      '" data-bs-toggle="tooltip" data-bs-placement="right" data-bs-custom-class="rv-menu-tooltip"'
    );
  }

  async function montarSidebar() {
    if (window.__SIDEBAR_BUILT__ || window.__SIDEBAR_BUILDING__) return;
    window.__SIDEBAR_BUILDING__ = true;
    var nav = document.getElementById("navbar-nav");
    if (!nav) {
      window.__SIDEBAR_BUILDING__ = false;
      return;
    }

    var API_BASE = window.getTrackApiOrigin();
    var LOGIN_URL = "auth-login-tracking.html";

    var fetchOpts = {
      method: "GET",
      credentials: "include",
    };

    var toId = function (label) {
      return (
        "sidebar-" +
        String(label || "")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "")
      );
    };

    var currentFile = (location.pathname.split("/").pop() || "").toLowerCase();

    var makeItem = function (href, label, icon, hint) {
      var isActive = currentFile && href && href.toLowerCase().endsWith(currentFile);
      var iconHtml = icon ? '<i class="' + icon + ' me-1"></i>' : "";
      return (
        '<li class="nav-item"><a href="' +
        (href || "#") +
        '" class="nav-link ' +
        (isActive ? "active" : "") +
        '"' +
        tipAttrs(hint) +
        ">" +
        iconHtml +
        label +
        "</a></li>"
      );
    };

    var makeGroup = function (id, icon, title, innerHTML, hint) {
      return (
        '<li class="nav-item">' +
        '<a class="nav-link menu-link" href="javascript:void(0)" data-bs-toggle="collapse" data-bs-target="#' +
        id +
        '" role="button" aria-expanded="false" aria-controls="' +
        id +
        '"' +
        tipAttrs(hint, { bootstrapTip: false }) +
        ">" +
        '<i class="' +
        (icon || "") +
        '"></i>' +
        "<span>" +
        title +
        "</span>" +
        '<span class="menu-arrow"></span>' +
        "</a>" +
        '<div class="collapse menu-dropdown" id="' +
        id +
        '">' +
        '<ul class="nav nav-sm flex-column" id="' +
        id +
        '-list">' +
        innerHTML +
        "</ul>" +
        "</div>" +
        "</li>"
      );
    };

    var initMenuTooltips = function (root) {
      if (!root || typeof bootstrap === "undefined" || !bootstrap.Tooltip) return;
      root.querySelectorAll('[data-bs-toggle="tooltip"]').forEach(function (el) {
        bootstrap.Tooltip.getOrCreateInstance(el, {
          container: "body",
          trigger: "hover",
          delay: { show: 280, hide: 80 },
        });
      });
    };

    var wireSiblingAccordion = function (listEl) {
      if (!listEl || typeof bootstrap === "undefined") return;
      listEl
        .querySelectorAll(":scope > li.nav-item > a.menu-link[data-bs-toggle='collapse']")
        .forEach(function (trigger) {
          trigger.addEventListener("click", function () {
            var targetSel = trigger.getAttribute("data-bs-target");
            var target = targetSel ? document.querySelector(targetSel) : null;
            listEl.querySelectorAll(":scope > li.nav-item > .menu-dropdown.show").forEach(function (open) {
              if (open === target) return;
              bootstrap.Collapse.getOrCreateInstance(open, { toggle: false }).hide();
            });
          });
        });
    };

    try {
      var resp = await fetch(API_BASE + "/api/ui/menu", fetchOpts);
      if (resp.status === 401) {
        window.location.href = LOGIN_URL;
        return;
      }
      if (!resp.ok) throw new Error("HTTP " + resp.status);
      var data = await resp.json();
      var serverMenu = Array.isArray(data.menu) ? data.menu : [];

      nav.querySelectorAll(":scope > li:not(.menu-title)").forEach(function (el) {
        el.remove();
      });

      var norm = function (s) {
        return String(s || "")
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "");
      };

      var operacao = serverMenu.find(function (s) {
        return norm(s.section).includes("oper");
      });
      var dashboards = serverMenu.find(function (s) {
        var name = norm(s.section);
        return name === "dashboards" || name.includes("indicador");
      });
      var cadastros = serverMenu.find(function (s) {
        return norm(s.section).includes("cadastr");
      });
      var config = serverMenu.find(function (s) {
        return norm(s.section).includes("config");
      });
      var financeiro = serverMenu.find(function (s) {
        return norm(s.section).includes("financeiro");
      });

      var opHTML = "";
      if (operacao) {
        var opItems = operacao.items || [];
        var grupoDiretos = opItems.filter(function (i) {
          return !i.group;
        });
        var grupoScanner = opItems.filter(function (i) {
          return i.group === "scanner" || i.group === "leituras";
        });
        var grupoConsultas = opItems.filter(function (i) {
          return i.group === "consultas" || i.group === "registros";
        });

        opHTML += grupoDiretos
          .map(function (i) {
            return makeItem(i.href, i.label, i.icon, i.hint);
          })
          .join("");

        if (grupoScanner.length) {
          opHTML += makeGroup(
            toId("Scanner"),
            "ri-qr-scan-2-line",
            "Scanner",
            grupoScanner
              .map(function (i) {
                return makeItem(i.href, i.label, i.icon, i.hint);
              })
              .join(""),
            "Leituras de coletas, saídas e entrada"
          );
        }

        if (grupoConsultas.length) {
          opHTML += makeGroup(
            toId("Consultas"),
            "ri-folder-open-line",
            "Consultas",
            grupoConsultas
              .map(function (i) {
                return makeItem(i.href, i.label, i.icon, i.hint);
              })
              .join(""),
            "Consultas de pedidos, coletas e avisos"
          );
        }
      }

      var finHTML = "";
      if (financeiro) {
        var itensFinanceiro = financeiro.items || [];
        var grupoEntregas = itensFinanceiro.filter(function (i) {
          return i.group === "entregas" || i.group === "saidas";
        });
        var grupoColetas = itensFinanceiro.filter(function (i) {
          return i.group === "coletas";
        });
        var diretos = itensFinanceiro.filter(function (i) {
          return !i.group;
        });
        if (grupoEntregas.length) {
          finHTML += makeGroup(
            toId("Financeiro Entregas"),
            "ri-e-bike-2-line",
            "Entregas",
            grupoEntregas
              .map(function (i) {
                return makeItem(i.href, i.label, i.icon, i.hint);
              })
              .join(""),
            "Fechamento e a pagar dos entregadores"
          );
        }
        if (grupoColetas.length) {
          finHTML += makeGroup(
            toId("Financeiro Coletas"),
            "ri-inbox-unarchive-line",
            "Coletas",
            grupoColetas
              .map(function (i) {
                return makeItem(i.href, i.label, i.icon, i.hint);
              })
              .join(""),
            "Fechamento e a receber de bases"
          );
        }
        finHTML += diretos
          .map(function (i) {
            return makeItem(i.href, i.label, i.icon, i.hint);
          })
          .join("");
      }

      var dashHTML = dashboards
        ? dashboards.items
            .map(function (i) {
              return makeItem(i.href, i.label, i.icon, i.hint);
            })
            .join("")
        : "";
      var cadHTML = cadastros
        ? (cadastros.items || [])
            .map(function (i) {
              return makeItem(i.href, i.label, i.icon, i.hint);
            })
            .join("")
        : "";
      var cfgHTML = config
        ? (config.items || [])
            .map(function (i) {
              return makeItem(i.href, i.label, i.icon, i.hint);
            })
            .join("")
        : "";

      var finalHTML = "";
      if (operacao) {
        finalHTML += makeGroup(
          toId(operacao.section),
          operacao.icon,
          operacao.section,
          opHTML,
          "Leituras, consultas e acompanhamento do dia"
        );
      }
      if (financeiro && finHTML) {
        finalHTML += makeGroup(
          toId(financeiro.section),
          financeiro.icon,
          financeiro.section,
          finHTML,
          "Fechamentos, a pagar e a receber"
        );
      }
      if (dashboards) {
        finalHTML += makeGroup(
          toId(dashboards.section),
          dashboards.icon,
          dashboards.section,
          dashHTML,
          "Painéis e indicadores da operação"
        );
      }
      if (cadastros && cadHTML) {
        finalHTML += makeGroup(
          toId(cadastros.section),
          cadastros.icon,
          cadastros.section,
          cadHTML,
          "Cadastros de bases, usuários e preços"
        );
      }
      if (config) {
        finalHTML += makeGroup(
          toId(config.section),
          config.icon,
          config.section,
          cfgHTML,
          "Políticas, comprovante e guia do usuário"
        );
      }

      nav.insertAdjacentHTML("beforeend", finalHTML);

      wireSiblingAccordion(nav);
      nav.querySelectorAll(":scope > li.nav-item > .menu-dropdown > ul.nav").forEach(function (list) {
        wireSiblingAccordion(list);
      });

      var activeLink = nav.querySelector(".nav-link.active");
      if (activeLink && typeof bootstrap !== "undefined") {
        var collapse = activeLink.closest(".menu-dropdown");
        while (collapse) {
          bootstrap.Collapse.getOrCreateInstance(collapse, { toggle: false }).show();
          var trigger = nav.querySelector('[data-bs-target="#' + collapse.id + '"]');
          if (trigger) trigger.setAttribute("aria-expanded", "true");
          var parentEl = collapse.parentElement;
          collapse = parentEl ? parentEl.closest(".menu-dropdown") : null;
        }
      }

      initMenuTooltips(nav);

      nav.style.visibility = "visible";
      nav.style.opacity = "1";
      if (window.dispatchEvent) window.dispatchEvent(new Event("resize"));
      window.__SIDEBAR_BUILT__ = true;
      window.__SIDEBAR_BUILDING__ = false;
    } catch (e) {
      window.__SIDEBAR_BUILDING__ = false;
      console.error("Erro ao montar sidebar:", e);
    }
  }

  scheduleMountOnce();
})();

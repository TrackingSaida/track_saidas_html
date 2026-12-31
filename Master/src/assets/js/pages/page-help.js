/* Ajuda contextual flutuante (?) por tela — mapa estático por arquivo HTML */
(function () {
  "use strict";

  var PAGE_HELP = {
    "tracking-acompanhamento.html": {
      title: "Acompanhamento do Dia",
      body: "Use esta tela para acompanhar a operação do dia e cobrar quem está parado ou com risco.",
      steps: [
        "Filtre por data e veja a triagem no topo.",
        "Abra Detalhes do motoboy para volumes e links aos pedidos.",
        "Clique nos cards D+0/D+1 para ver quem compõe o prazo.",
      ],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-registros.html": {
      title: "Pedidos",
      body: "Liste, filtre e investigue pedidos — inclusive ocorrências e comprovantes.",
      steps: [
        "Use filtros de data, status e motoboy.",
        "Abra o detalhe do pedido para histórico e ações.",
        "Gere etiqueta a partir do registro quando precisar.",
      ],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-leitura.html": {
      title: "Scanner · Saídas",
      body: "Bipe ou informe o código para colocar pacotes em distribuição.",
      steps: [
        "Confirme a data e o entregador quando pedido.",
        "Leia os códigos em sequência.",
        "Revise erros de leitura antes de seguir.",
      ],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-coleta-leitura.html": {
      title: "Scanner · Coletas",
      body: "Registre coletas com bip ou leitura de código.",
      steps: ["Confirme o contexto da coleta.", "Leia os códigos.", "Revise pendências."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-entrada-leitura.html": {
      title: "Scanner · Entrada",
      body: "Registre a entrada dos pacotes na base.",
      steps: ["Confirme a data.", "Leia os códigos de entrada.", "Confira o resumo."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-coletas-operacao.html": {
      title: "Consultas · Coletas",
      body: "Consulte coletas e o andamento da operação.",
      steps: ["Filtre por período e status.", "Abra detalhes da coleta.", "Acompanhe pendências."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-conferencia-saida.html": {
      title: "Conferência de saída",
      body: "Confira volumes antes de liberar a distribuição.",
      steps: ["Selecione o lote ou período.", "Confira contagens.", "Libere ou ajuste divergências."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-avisos.html": {
      title: "Avisos da base",
      body: "Comunicados e avisos para a equipe da base.",
      steps: ["Leia avisos ativos.", "Publique novos avisos se for admin.", "Arquive o que não vale mais."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-entregadores-resumo.html": {
      title: "Fechamento de motoboys",
      body: "Feche o período, confira valores e prepare o pagamento dos motoboys.",
      steps: ["Escolha o período.", "Revise contagens e exceções.", "Confirme o fechamento."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-entregadores-a-pagar.html": {
      title: "A pagar",
      body: "Valores a pagar aos entregadores.",
      steps: ["Filtre o período.", "Confira totais por motoboy.", "Marque ou exporte para pagamento."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-coletas-resumo.html": {
      title: "Fechamento de bases",
      body: "Feche o período das bases ou sellers.",
      steps: ["Escolha o período e a base.", "Revise volumes e valores.", "Confirme o fechamento."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-bases-a-receber.html": {
      title: "A receber",
      body: "Valores a receber de bases ou sellers.",
      steps: ["Filtre o período.", "Confira totais.", "Acompanhe recebimentos."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-contabilidade.html": {
      title: "Contabilidade",
      body: "Visão contábil e conciliação de valores.",
      steps: ["Escolha o recorte.", "Concilie lançamentos.", "Exporte se necessário."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-cobranca-owners.html": {
      title: "Cobrança de contas",
      body: "Cobrança e faturamento das contas ROTEVO.",
      steps: ["Revise contas em aberto.", "Abra o detalhe da conta.", "Registre cobranças ou ajustes."],
      guia: "tracking-guia-usuario.html",
    },
    "dashboard-admin.html": {
      title: "Painel admin",
      body: "Indicadores gerais da plataforma.",
      steps: ["Explore os blocos de indicador.", "Filtre por período quando disponível."],
      guia: "tracking-guia-usuario.html",
    },
    "dashboard-visao-360.html": {
      title: "Visão 360",
      body: "Visão consolidada da operação da conta.",
      steps: ["Revise o resumo do dia.", "Navegue aos detalhes pelos cards."],
      guia: "tracking-guia-usuario.html",
    },
    "dashboard-coletas.html": {
      title: "Indicadores · Coletas",
      body: "Indicadores de coletas.",
      steps: ["Escolha o período.", "Compare volumes e status."],
      guia: "tracking-guia-usuario.html",
    },
    "dashboard-saidas.html": {
      title: "Indicadores · Saídas",
      body: "Indicadores de saídas e prazos (D+0/D+1).",
      steps: ["Escolha o período.", "Analise prazos e volumes por serviço."],
      guia: "tracking-guia-usuario.html",
    },
    "dashboard-financeiro.html": {
      title: "Indicadores · Financeiro",
      body: "Indicadores financeiros da operação.",
      steps: ["Escolha o período.", "Compare a pagar, a receber e fechamentos."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-base.html": {
      title: "Cadastro · Bases",
      body: "Cadastro de bases ou sellers.",
      steps: ["Liste e busque cadastros.", "Crie ou edite conforme permissão."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-usuarios.html": {
      title: "Cadastro · Usuários",
      body: "Usuários, perfis e acessos.",
      steps: ["Busque usuários.", "Ajuste perfil e status."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-valores-entrega.html": {
      title: "Preços de entrega",
      body: "Tabelas e exceções de preço de entrega.",
      steps: ["Revise categorias.", "Cadastre exceções com cuidado."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-autenticacao.html": {
      title: "Autenticação",
      body: "Integrações e tokens de canais.",
      steps: ["Revise canais conectados.", "Atualize tokens quando expirarem.", "Remover autenticação interrompe a importação desta operação. O seller e os pedidos antigos permanecem."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-aniversariantes.html": {
      title: "Aniversariantes",
      body: "Aniversariantes da equipe.",
      steps: ["Veja a lista do mês.", "Atualize datas no cadastro se precisar."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-politicas-gerais.html": {
      title: "Políticas gerais",
      body: "Regras gerais da operação.",
      steps: ["Revise as políticas ativas.", "Altere somente com alinhamento da operação.", "A área de cobertura abre numa página própria."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-cobertura.html": {
      title: "Área de cobertura",
      body: "Zonas que esta operação atende em São Paulo e Grande São Paulo.",
      steps: ["Marque as zonas atendidas.", "Abra Ver bairros para conferir.", "Salve para aplicar. Sem zona e sem prefixo, a operação atende qualquer CEP."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-campos-obrigatorios-servico.html": {
      title: "Comprovante de entrega",
      body: "Campos obrigatórios do comprovante por serviço.",
      steps: ["Escolha o serviço.", "Defina o que é obrigatório na entrega."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-campos-avulso.html": {
      title: "Campos do avulso",
      body: "Campos extras para envios avulsos.",
      steps: ["Revise os campos ativos.", "Inclua só o necessário para o fluxo."],
      guia: "tracking-guia-usuario.html",
    },
    "tracking-guia-usuario.html": {
      title: "Guia do usuário",
      body: "Documentação e tutoriais do ROTEVO.",
      steps: ["Busque o tema.", "Abra o tutorial ou artigo."],
      guia: null,
    },
    "admin-owners.html": {
      title: "Contas",
      body: "Administração das contas da plataforma, inclusive a data de criação da parceria.",
      steps: ["Busque a conta.", "Abra o detalhe para ajustes.", "Confira ou informe a data de criação."],
      guia: "tracking-guia-usuario.html",
    },
  };

  function currentFile() {
    return (location.pathname.split("/").pop() || "").toLowerCase();
  }

  function helpForPage() {
    var file = currentFile();
    return (
      PAGE_HELP[file] || {
        title: document.title || "Esta tela",
        body: "Use o menu à esquerda para navegar. Em caso de dúvida, abra o Guia do usuário.",
        steps: ["Localize a ação no menu Operação, Financeiro ou Cadastros.", "Use filtros da tela antes de alterar dados."],
        guia: "tracking-guia-usuario.html",
      }
    );
  }

  function escapeHtml(s) {
    var d = document.createElement("div");
    d.textContent = s == null ? "" : String(s);
    return d.innerHTML;
  }

  function ensureUi() {
    if (document.getElementById("rv-page-help-fab")) return;
    if (document.body && document.body.getAttribute("data-layout") === undefined && !document.querySelector(".app-menu")) {
      // ainda assim monta se houver layout-wrapper típico do produto
    }
    if (!document.getElementById("layout-wrapper") && !document.querySelector(".app-menu")) return;

    var fab = document.createElement("button");
    fab.type = "button";
    fab.id = "rv-page-help-fab";
    fab.className = "rv-page-help-fab";
    fab.setAttribute("aria-expanded", "false");
    fab.setAttribute("aria-controls", "rv-page-help-panel");
    fab.title = "Ajuda desta tela";
    fab.innerHTML = '<i class="ri-question-line" aria-hidden="true"></i>';

    var panel = document.createElement("div");
    panel.id = "rv-page-help-panel";
    panel.className = "rv-page-help-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-labelledby", "rv-page-help-title");
    panel.hidden = true;

    document.body.appendChild(panel);
    document.body.appendChild(fab);

    function render() {
      var h = helpForPage();
      var steps = (h.steps || [])
        .map(function (s) {
          return "<li>" + escapeHtml(s) + "</li>";
        })
        .join("");
      var guia =
        h.guia
          ? '<a class="rv-page-help-guia" href="' + escapeHtml(h.guia) + '">Ver no Guia →</a>'
          : "";
      panel.innerHTML =
        '<button type="button" class="rv-page-help-close" aria-label="Fechar ajuda">×</button>' +
        '<p class="rv-page-help-kicker">Ajuda desta tela</p>' +
        '<h3 id="rv-page-help-title">' +
        escapeHtml(h.title) +
        "</h3>" +
        "<p>" +
        escapeHtml(h.body) +
        "</p>" +
        (steps ? '<ol class="rv-page-help-steps">' + steps + "</ol>" : "") +
        '<div class="rv-page-help-actions">' +
        guia +
        "</div>";
      var closeBtn = panel.querySelector(".rv-page-help-close");
      if (closeBtn) closeBtn.addEventListener("click", close);
    }

    function open() {
      render();
      panel.hidden = false;
      panel.classList.add("is-open");
      fab.setAttribute("aria-expanded", "true");
    }

    function close() {
      panel.hidden = true;
      panel.classList.remove("is-open");
      fab.setAttribute("aria-expanded", "false");
    }

    fab.addEventListener("click", function () {
      if (panel.classList.contains("is-open")) close();
      else open();
    });

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") close();
    });

    document.addEventListener("click", function (ev) {
      if (!panel.classList.contains("is-open")) return;
      if (panel.contains(ev.target) || fab.contains(ev.target)) return;
      close();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ensureUi);
  } else {
    ensureUi();
  }
})();

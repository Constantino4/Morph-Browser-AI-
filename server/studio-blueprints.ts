import type { StudioRuntime } from './studio-service';

export type StudioDomainKind =
  | 'ecommerce_luxury'
  | 'ecommerce_marketplace'
  | 'saas_dashboard'
  | 'landing_marketing'
  | 'ai_assistant'
  | 'game3d'
  | 'game2d'
  | 'server_cli';

export interface StudioDomainBlueprint {
  kind: StudioDomainKind;
  label: string;
  fontsLinkHtml: string;
  paletteTokensHint: string;
  surfaceContract: string;
  logicContract: string;
  plannedFiles: string[];
  highlightRoles: Array<{
    key: string;
    label: string;
    aspectRatio: '16:9' | '4:3' | '1:1';
    promptBuilder: (userPrompt: string) => string;
  }>;
}

export function classifyStudioDomain(prompt: string, runtime: StudioRuntime): StudioDomainKind {
  if (runtime === 'game3d') return 'game3d';
  if (runtime === 'game2d') return 'game2d';
  if (runtime !== 'web') return 'server_cli';

  const low = prompt.toLowerCase();

  if (
    /\b(chat\s*ia|chatbot|assistente\s+ia|gpt|copilot|ai\s+chat|gerador\s+de\s+texto|tutor\s+ia|nexus\s*chat|pergunt(a|ar)\s+ia)\b/i.test(
      low
    )
  ) {
    return 'ai_assistant';
  }

  if (
    /\b(zara|massimo\s*dutti|boutique|moda|vestu[áa]rio|roupa|atelier|alta\s*costura|perfumaria|cosm[ée]tica|joalharia|rel[óo]gios|sneakers|cal[çc]ado|streetwear|decora[çc][ãa]o|m[óo]veis|editorial\s+shop)\b/i.test(
      low
    )
  ) {
    return 'ecommerce_luxury';
  }

  if (
    /\b(loja|e-?commerce|marketplace|amazon|kiwify|hotmart|shopee|mercado\s*livre|shein|shopify|vitrine|cat[áa]logo|produtos|infoprodutos|checkout|carrinho|supermercado|farm[áa]cia|eletr[óo]nica|livraria)\b/i.test(
      low
    )
  ) {
    return 'ecommerce_marketplace';
  }

  if (
    /\b(dashboard|painel|crm|erp|saas|analytics|m[ée]tricas|finan[çc]as|fatura[çc][ãa]o|gest[ãa]o|kanban|tarefas|invent[áa]rio|rh|admin|relat[óo]rios|backoffice|monitor|banco|carteira|investimentos|agenda|calend[áa]rio)\b/i.test(
      low
    )
  ) {
    return 'saas_dashboard';
  }

  return 'landing_marketing';
}

export function getDomainBlueprint(kind: StudioDomainKind, prompt: string): StudioDomainBlueprint {
  const low = prompt.toLowerCase();

  switch (kind) {
    case 'ecommerce_luxury':
      return {
        kind,
        label: 'E-Commerce Editorial & Moda de Luxo (padrão Zara / Aesop / Farfetch)',
        fontsLinkHtml:
          '<link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">',
        paletteTokensHint:
          'Galeria clara editorial: --bg: #FFFFFF; --surface: #F7F6F2; --surface-hover: #EFECE6; --ink: #111111; --ink-muted: #64625D; --border: #E5E3DC; --accent: #111111; --accent-contrast: #FFFFFF; --danger: #B91C1C; --success: #15803D; --radius: 2px; --font-display: "Cormorant Garamond", Georgia, serif; --font-body: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif.',
        surfaceContract: `ESTRUTURA COMERCIAL OBRIGATÓRIA DE LOJA EDITORIAL (NÃO SIMPLIFICAR):
1. TOP BAR STICKY (3 zonas equilibradas, height 68px, border-bottom 1px solid var(--border)):
   - Esquerda: Marca tipográfica elegante em tracking amplo (ex. <a class="brand-logo" href="#top">NOME</a>) sem subtítulos nem badges colados.
   - Centro (desktop): 4 a 5 links de categoria limpos numa linha ("Novidades", "Mulher", "Homem", "Acessórios", "Lookbook") com classe .nav-link + botão menu mobile no telemóvel.
   - Direita: Barra/botão de Pesquisa rápida (input #search-input limpo com lupa), Botão Conta/Encomendas (#orders-trigger) e Botão Cesto (#cart-trigger) com contador #cart-count e total #header-cart-total.
2. HERO EDITORIAL ASSIMÉTRICO SPLIT (grid 1.05fr 1fr em desktop, min-height 520px, background var(--surface)):
   - Coluna Esquerda (padding 48px 40px): Eyebrow discreto em 11px uppercase tracking 0.16em · Título Display grande em Cormorant Garamond clamp(2.4rem, 4.6vw, 4.1rem) com line-height 1.04 · Subtítulo conciso 2 linhas · 2 ações claras (.btn-primary "Explorar Coleção" + .btn-outline "Ver Destaques") · Faixa discreta de 3 garantias reais ("Envio 24h", "Algodão Orgânico", "Trocas 30 dias").
   - Coluna Direita: Imagem fotográfica full-bleed <img id="hero-img" alt="..." /> com object-fit: cover, altura 100%, min-height 380px e legenda discreta no canto inferior direito (sem texto gigante a tapar o centro da foto).
3. BARRA DE FILTROS E ORDENAÇÃO SEGMENTADA (#catalog-toolbar):
   - Esquerda: Tabs/botões limpos de categoria (ex.: "Tudo", "Mulher", "Homem", "Calçado", "Acessórios") com estado .is-active bem marcado.
   - Direita: Contador real de artigos (#results-count) + Select estilizado de ordenação (#sort-select: Destaque, Menor Preço, Maior Preço, Novidades) + Select de tamanho/coleção (#collection-filter).
4. GRELHA UNIFORME DE PRODUTOS (#product-grid):
   - Desktop: grid-template-columns: repeat(4, minmax(0, 1fr)) ou repeat(auto-fill, minmax(260px, 1fr)), gap: 28px 20px. Mobile (<= 768px): 2 colunas compactas ou 1 coluna conforme largura, gap 16px.
   - Cartão (.product-card): Fundo #FFFFFF limpo, área de imagem aspect-ratio: 3/4 com overflow hidden, hover zoom suave (scale 1.03), botão rápido de favorito + botão de vista rápida/adicionar ao passar o rato. Abaixo da imagem: categoria/material em 11px uppercase muted · Título do artigo 15px font-weight 600 · Linha preço tabular-nums (ex. 89,90 €) + mini chips discretos de cores disponíveis · Botão full-width ".btn-add" estilizado com padding, borda 1px solid var(--ink), hover preenchido a preto com texto branco!
5. SECÇÃO LOOKBOOK / HISTÓRIA DA MARCA (2 colunas equilibradas com editorial de materiais/atelier e botão para filtrar coleção).
6. FOOTER COMERCIAL COMPLETO (3 colunas: Marca & Manifesto, Atendimento & Lojas, Newsletter funcional #newsletter-form com input email + botão subscrever + mensagem de confirmação).
7. OVERLAYS INTERATIVOS COMPLETOS NO HTML:
   - Modal Produto Quick-View (#product-modal): Imagem grande à esquerda (NUNCA deixar src="" vazio no HTML — inicializa src com um SVG placeholder ou define hidden até abrir!), nome, preço, referência SKU, descrição detalhada, composição, seletor interativo de tamanhos (.size-chip: XS, S, M, L, XL), seletor de cor, botão "Adicionar ao Cesto" (#modal-add-btn) e fechar (#close-modal-btn).
   - Drawer Lateral do Cesto (#cart-drawer + #drawer-backdrop): Barra de progresso de portes grátis ("Faltam X€ para envio gratuito"), lista de itens (#cart-items) com miniatura, tamanho escolhido, botões - / + e remover, campo código promocional (#promo-input + #apply-promo-btn, ex: ZARA10 / BEMVINDO10), resumo Subtotal/Desconto/Envio/Total e Formulário de Checkout (#checkout-form: Nome, Email, Morada, Método de Pagamento + botão #checkout-submit-btn) + Modal/Vista de Encomendas (#orders-modal).
8. CSS DE PRODUÇÃO OBRIGATÓRIO:
   - Define estilos completos para ALL buttons (button, .btn-primary, .btn-outline, .btn-add, .nav-btn, .tab-btn, .icon-btn), inputs, selects, modal, drawer, toast notifications (#toast-container), :focus-visible e animações suaves.
   - RESPONSIVIDADE MOBILE INVIOLÁVEL (@media (max-width: 768px)): o header e a barra de pesquisa NÃO podem ultrapassar 100vw (usa grid-template-columns: auto 1fr auto, .search-box { min-width: 0; max-width: 100%; }, #search-input { width: 100%; min-width: 0; }, oculta links desktop longos atrás do menu mobile e garante scrollWidth <= innerWidth).`,
        logicContract: `CONTRATO DE LÓGICA, DADOS E IMAGENS (OBRIGATÓRIO):
- Em src/data/catalog.js: exporta pelo menos 10 a 12 peças autênticas com id, name, category, collection, price, originalPrice (opcional), tag (máx. 1 discreta), description rica, composition (ex: "100% Lã Virgem Italiana"), sizes (["XS","S","M","L","XL"]), colors ([{name, hex}]), stock, imageKey ("spotlight1" | "spotlight2" | "spotlight3" | null) e svgVariant ("coat"|"shirt"|"dress"|"trousers"|"bag"|"shoes").
- Em src/app.js: importa { STUDIO_ASSETS, makeSvgFallback } de './assets/media.js'.
  * ATENÇÃO CRÍTICA: makeSvgFallback(...) devolve um URL "data:image/svg+xml;charset=utf-8,..." (NÃO devolve código <svg> HTML!).
  * POR ISSO usa SEMPRE: const imgSrc = (p.imageKey && STUDIO_ASSETS[p.imageKey]) || makeSvgFallback(p.name, p.accent || '#111111', '#f3f1eb', p.svgVariant || 'coat'); e renderiza SEMPRE dentro de <img src="\${imgSrc}" alt="\${p.name}" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block;" />! NUNCA injetes o retorno de makeSvgFallback fora de um atributo src="..."!
  * Coloca STUDIO_ASSETS.hero no #hero-img e usa OBRIGATORIAMENTE spotlight1, spotlight2 e spotlight3 nos 3 primeiros artigos!
- Em src/api/localServer.js:
  * Usa um helper safeGet/safeSet com try/catch em volta de localStorage para funcionar mesmo em iframes restritos.
  * Persistência completa (cesto com id+size+color+qty, favoritos, código promo, histórico de encomendas).
  * Métodos puros para filtrar (categoria, pesquisa textual instantânea, coleção), ordenar, gerir quantidades (+/-), aplicar cupão BEMVINDO10 (-10%), finalizar encomenda validando campos e guardando recibo com nº de encomenda.
- Em src/app.js:
  * Liga 100% dos IDs e classes criados em index.html (pesquisa, tabs de categoria, ordenação, cliques no cartão para abrir Quick-View modal com escolha de tamanho/cor, botão adicionar direto, abertura/fecho do drawer com backdrop, cupão, checkout e newsletter). Zero botões mortos!`,
        plannedFiles: [
          'index.html',
          'styles/tokens.css',
          'styles/layout.css',
          'src/assets/media.js',
          'src/data/catalog.js',
          'src/api/localServer.js',
          'src/app.js',
        ],
        highlightRoles: [
          {
            key: 'hero',
            label: 'Campanha Editorial Principal',
            aspectRatio: '16:9',
            promptBuilder: (p) =>
              `High-fashion minimalist editorial campaign photography for modern urban fashion house, architectural concrete and warm travertine backdrop, crisp natural daylight, luxury tailoring silhouettes, magazine quality, related to: ${p.slice(0, 110)}`,
          },
          {
            key: 'spotlight1',
            label: 'Peça Destaque 1',
            aspectRatio: '4:3',
            promptBuilder: (p) =>
              `Minimalist studio product photography of structured tailored wool overcoat and knitwear on warm off-white stone surface, clean soft studio shadows, Zara Massimo Dutti aesthetic, related to: ${p.slice(0, 90)}`,
          },
          {
            key: 'spotlight2',
            label: 'Peça Destaque 2',
            aspectRatio: '4:3',
            promptBuilder: (p) =>
              `Minimalist luxury fashion photography of leather ankle boots and architectural structured handbag on warm limestone pedestal, directional natural lighting, clean editorial composition, related to: ${p.slice(0, 90)}`,
          },
          {
            key: 'spotlight3',
            label: 'Peça Destaque 3',
            aspectRatio: '4:3',
            promptBuilder: (p) =>
              `High-contrast studio fashion lookbook detail of crisp tailored blazer and linen trousers on neutral gallery backdrop, soft daylight, luxury retail photography, related to: ${p.slice(0, 90)}`,
          },
        ],
      };

    case 'ecommerce_marketplace': {
      const isKiwifyDark = /\b(kiwify|hotmart|infoproduto|curso|digital|saas\s*shop)\b/i.test(low);
      const isAmazon = /\b(amazon|mercadolivre|mercado\s*livre)\b/i.test(low);
      const paletteHint = isKiwifyDark
        ? 'Tema plataforma digital moderna: --bg: #09090B; --surface: #121318; --surface-2: #191B23; --ink: #F8FAFC; --ink-muted: #94A3B8; --border: rgba(255,255,255,0.1); --primary: #10B981; --primary-hover: #059669; --accent: #34D399; --radius: 10px; --font-display: "Outfit", system-ui, sans-serif; --font-body: "Plus Jakarta Sans", system-ui, sans-serif;'
        : isAmazon
          ? 'Tema marketplace comercial autêntico: --bg: #F3F4F6; --nav-bg: #131921; --subnav-bg: #232F3E; --surface: #FFFFFF; --ink: #0F172A; --ink-muted: #475569; --border: #E2E8F0; --primary: #F59E0B; --primary-ink: #111827; --accent: #2563EB; --radius: 8px; --font-display: "Archivo", system-ui, sans-serif; --font-body: "DM Sans", system-ui, sans-serif;'
          : 'Tema comércio eletrónico limpo: --bg: #F8FAFC; --surface: #FFFFFF; --ink: #0F172A; --ink-muted: #475569; --border: #E2E8F0; --primary: #2563EB; --accent: #0EA5E9; --radius: 10px; --font-display: "Outfit", system-ui, sans-serif; --font-body: "Plus Jakarta Sans", system-ui, sans-serif;';

      return {
        kind,
        label: isKiwifyDark ? 'Marketplace Digital & Checkout (Kiwify / Infoprodutos)' : 'Marketplace & Loja Multi-Departamento (Amazon / Retail)',
        fontsLinkHtml:
          '<link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;700&family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600&family=Outfit:wght@600;700&display=swap" rel="stylesheet">',
        paletteTokensHint: paletteHint,
        surfaceContract: `ESTRUTURA COMERCIAL DE MARKETPLACE / PLATAFORMA DIGITAL:
1. HEADER MULTI-FUNÇÃO + BARRA DE DEPARTAMENTOS:
   - Faixa Principal: Logótipo sólido · Barra de pesquisa completa com select de categoria (#search-cat) + input (#search-input) + botão pesquisar · Botões rápidos: Pedidos (#orders-btn) e Carrinho (#cart-trigger) com badge #cart-count e total.
   - Sub-barra de departamentos limpa: "Todo o Catálogo" + 5 categorias reais com estado ativo (.dept-pill.is-active).
2. HERO PROMOCIONAL COMPACTO + MÉTRICAS REAIS:
   - Card hero em 2 colunas (Esquerda: headline clara clamp(1.85rem, 3.6vw, 3rem), proposta de valor concreta, botão principal + secundário; Direita: <img id="hero-img" /> 16:9 limpo sem textos sobrepostos).
3. WORKSPACE DE CATÁLOGO (Sidebar Filtros 240px à esquerda em desktop + Grelha 3 colunas à direita; em <= 768px barra horizontal compacta de filtros):
   - Filtros reais: Faixa de Preço (#price-range), Avaliação mínima, Apenas Envio Rápido/Destaque, Ordenação (#sort-select).
   - Cartões de Produto (.product-card): Imagem 4:3 limpa + Categoria + Título 2 linhas + Estrelas & nº de avaliações (ex: "★ 4.8 (124)") + Entrega/Entrega Digital + Preço tabular-nums + Botões "Adicionar" e "Detalhes".
4. MODAL DETALHE (#product-modal — nunca deixar <img src=""> vazio no HTML!), GAVETA CARRINHO/CHECKOUT (#cart-drawer com steppers +/-, cupão, pagamento Cartão/MBWay/Pix simulado localmente com validação e recibo de encomenda) E FOOTER 3 COLUNAS. Inclui @media (max-width: 768px) garantindo zero overflow horizontal no telemóvel (min-width: 0 nos inputs/flex).`,
        logicContract: `CONTRATO DE DADOS E INTERATIVIDADE:
- 10 a 12 itens autênticos em src/data/catalog.js com imageKey ('spotlight1' | 'spotlight2' | 'spotlight3' | null).
- ATENÇÃO CRÍTICA: makeSvgFallback(...) devolve um URL data:image/svg+xml (NÃO código <svg>!) — renderiza SEMPRE dentro de <img src="\${imgSrc}" ...> tanto para STUDIO_ASSETS quanto para makeSvgFallback!
- Pesquisa em tempo real + filtros combinados (categoria + preço + avaliação + pesquisa + ordenação) + carrinho e pedidos persistentes com safe localStorage (try/catch) via src/api/localServer.js.
- TODOS os botões e formulários com estados visuais CSS completos e event listeners funcionais em src/app.js.`,
        plannedFiles: [
          'index.html',
          'styles/tokens.css',
          'styles/layout.css',
          'src/assets/media.js',
          'src/data/catalog.js',
          'src/api/localServer.js',
          'src/app.js',
        ],
        highlightRoles: [
          {
            key: 'hero',
            label: 'Destaque Principal Marketplace',
            aspectRatio: '16:9',
            promptBuilder: (p) =>
              `Modern commercial e-commerce hero visual banner showcasing flagship products neatly arranged on clean architectural studio backdrop, crisp lighting, sharp focus, no text overlay, subject: ${p.slice(0, 120)}`,
          },
          {
            key: 'spotlight1',
            label: 'Produto Destaque 1',
            aspectRatio: '4:3',
            promptBuilder: (p) =>
              `Clean commercial product photograph of flagship item from ${p.slice(0, 100)}, minimalist studio lighting, high detail, crisp neutral surface, no text`,
          },
          {
            key: 'spotlight2',
            label: 'Produto Destaque 2',
            aspectRatio: '4:3',
            promptBuilder: (p) =>
              `Modern studio showcase photograph of second featured product for ${p.slice(0, 100)}, clean studio desk background, soft shadows, high detail, no text`,
          },
          {
            key: 'spotlight3',
            label: 'Produto Destaque 3',
            aspectRatio: '4:3',
            promptBuilder: (p) =>
              `Crisp lifestyle product photograph of third featured product for ${p.slice(0, 100)}, modern workspace aesthetic, natural lighting, no text`,
          },
        ],
      };
    }

    case 'saas_dashboard':
      return {
        kind,
        label: 'SaaS Workspace & Painel Analítico (padrão Linear / Stripe / Notion)',
        fontsLinkHtml:
          '<link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Outfit:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">',
        paletteTokensHint:
          'Workspace SaaS profissional 1px-border: --bg: #0B0F17; --surface: #111827; --surface-alt: #161F30; --ink: #F8FAFC; --ink-muted: #94A3B8; --border: rgba(148,163,184,0.16); --primary: #3B82F6; --success: #10B981; --warning: #F59E0B; --danger: #EF4444; --radius: 10px; --font-display: "Outfit", system-ui, sans-serif; --font-body: "Plus Jakarta Sans", system-ui, sans-serif; --font-mono: "JetBrains Mono", monospace.',
        surfaceContract: `ESTRUTURA SAAS WORKSPACE PROFISSIONAL (ZERO CARTÕES DECORATIVOS FALSOS):
1. SHELL RESPONSIVA SIDEBAR + TOPBAR:
   - Sidebar esquerda (248px desktop, gaveta retrátil no telemóvel <= 768px): Marca + 4 secções navegáveis reais (Visão Geral, Operações/Registos, Analytics, Definições) com alternância real de vistas (#view-overview, #view-records, #view-analytics, #view-settings).
   - Topbar com título/breadcrumb da vista atual, input de pesquisa global (#global-search), filtro de período (#period-select: 7d / 30d / 90d) e botão primário (+ Novo Registo #new-record-btn).
2. LINHA DE 4 KPIs REAIS (grid 4 colunas em desktop, 2x2 tablet, 1 col mobile):
   - Calculados dinamicamente em tempo real a partir dos registos existentes (font-variant-numeric: tabular-nums, variação %, ícone SVG discreto). PROIBIDO métricas inventadas tipo "INNOVATION SCORE 94%".
3. GRÁFICO ANALÍTICO SVG INTERATIVO + DISTRIBUIÇÃO POR ESTADO:
   - Gráfico SVG dinâmico (#analytics-chart) gerado em JS com barras/linha responsiva, eixos legíveis e tooltip ao passar o rato + painel lateral com breakdown real por categoria/estado.
4. TABELA CRUD ALTA DENSIDADE (#records-table):
   - Filtros por estado (Todos, Ativo, Pendente, Concluído), cabeçalhos ordenáveis, linhas compactas (altura ~42px) com alinhamento à esquerda para texto e à direita para valores tabular-nums, botões Editar/Alterar Estado/Apagar e Exportar CSV (#export-csv-btn).
5. MODAL CRIAR/EDITAR (#record-modal) + DRAWER DETALHE (#detail-drawer) com validação completa e persistência localStorage.`,
        logicContract: `CONTRATO DE DADOS & INTERAÇÕES SAAS:
- 10 a 12 registos ricos e realistas no domínio pedido em src/data/catalog.js (com datas, valores financeiros ou métricas reais, responsáveis, estados).
- Recalcular KPIs, gráfico SVG e tabela instantaneamente após qualquer criação, edição, remoção, pesquisa, ordenação ou mudança de período!
- Persistir tudo em localStorage via src/api/localServer.js + incluir Exportar CSV funcional e Preferências na vista Definições.`,
        plannedFiles: [
          'index.html',
          'styles/tokens.css',
          'styles/layout.css',
          'src/assets/media.js',
          'src/data/catalog.js',
          'src/api/localServer.js',
          'src/app.js',
        ],
        highlightRoles: [
          {
            key: 'hero',
            label: 'Avatar / Capa Workspace',
            aspectRatio: '16:9',
            promptBuilder: (p) =>
              `Minimalist dark architectural technology environment abstract geometric composition with subtle cobalt and emerald lighting, ultra clean corporate SaaS header art, no text: ${p.slice(0, 100)}`,
          },
        ],
      };

    case 'ai_assistant':
      return {
        kind,
        label: 'Aplicação Inteligente IA (ligada ao servidor via window.MorphAI.ask)',
        fontsLinkHtml:
          '<link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">',
        paletteTokensHint:
          'Workspace IA limpo: --bg: #090C12; --sidebar: #0F141E; --surface: #151C2A; --ink: #F1F5F9; --ink-muted: #94A3B8; --border: rgba(148,163,184,0.16); --primary: #2563EB; --accent: #38BDF8; --radius: 12px; --font-body: "Plus Jakarta Sans", system-ui, sans-serif; --font-mono: "JetBrains Mono", monospace.',
        surfaceContract: `ESTRUTURA DE WORKSPACE IA REAL:
1. LAYOUT 2 PAINÉIS RESPONSIVO (100vh):
   - Sidebar esquerda (260px desktop, gaveta no telemóvel): Botão "+ Nova Conversa" (#new-chat-btn), lista persistente de sessões (#conversations-list), seletor de Modo/Especialidade (#assistant-mode) e limpar histórico.
   - Área principal: Topbar limpa com nome do assistente e botão menu mobile · Thread de mensagens (#chat-messages) com estado inicial rico (título + 4 cartões de sugestão clicáveis) · Compositor fixo em baixo (#chat-form: textarea auto-expansível #prompt-input + botão Enviar #send-btn).
2. FORMATAÇÃO RICA DE MENSAGENS:
   - Mensagens do utilizador alinhadas e limpas; respostas da IA formatadas com parágrafos, listas, negrito e blocos de código com botão Copiar.`,
        logicContract: `CONTRATO OBRIGATÓRIO DE IA REAL (PROIBIDO MOCK/SIMULAÇÃO):
- USA OBRIGATORIAMENTE: const reply = await window.MorphAI.ask(userText, { systemPrompt, history });
- PROIBIDO gerar respostas falsas como "Processado com sucesso para:", "Latência 42ms", "Análise de conformidade: OK".
- Mostra indicador de carregamento animado real enquanto aguarda a resposta do servidor, trata erros graciosamente e persiste todas as conversas no localStorage.`,
        plannedFiles: [
          'index.html',
          'styles/tokens.css',
          'styles/layout.css',
          'src/assets/media.js',
          'src/data/catalog.js',
          'src/api/localServer.js',
          'src/app.js',
        ],
        highlightRoles: [],
      };

    case 'landing_marketing':
      return {
        kind,
        label: 'Site Institucional / Landing Page Comercial (padrão Agência / Produto)',
        fontsLinkHtml:
          '<link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">',
        paletteTokensHint:
          'Editorial de alto contraste: --bg: #FAFAFA; --surface: #FFFFFF; --surface-muted: #F1F5F9; --ink: #09090B; --ink-muted: #52525B; --border: #E4E4E7; --primary: #1D4ED8; --accent: #0F172A; --radius: 10px; --font-display: "Bricolage Grotesque", system-ui, sans-serif; --font-body: "DM Sans", system-ui, sans-serif;',
        surfaceContract: `ESTRUTURA DE SITE COMERCIAL / LANDING DE ALTA CONVERSÃO:
1. TOP BAR 3 ZONAS (Marca limpa à esquerda · 4 links de navegação ao centro · 1 CTA principal à direita + toggle mobile).
2. HERO ARQUITETURAL (2 colunas): Headline forte clamp(2.25rem, 4.4vw, 3.85rem), proposta de valor concreta sem buzzwords vazios, 2 botões claros + Prova numérica real adjacente, e à direita visual <img id="hero-img" /> 16:9 enquadrado com caption limpa.
3. BENTO GRID DE CAPACIDADES / SERVIÇOS (layout assimétrico com col-span-2 + col-span-1 e imagens STUDIO_ASSETS.spotlight1 / spotlight2 integradas).
4. SECÇÃO INTERATIVA REAL DO DOMÍNIO (ex.: Calculadora interativa de orçamento/plano, Configurador de serviços ou Simulador com atualização ao vivo + Casos de Estudo clicáveis em modal).
5. FORMULÁRIO DE CONTACTO / AGENDAMENTO VALIDADO (#lead-form com persistência localStorage e confirmação imediata) + FOOTER 3 COLUNAS.`,
        logicContract: `CONTRATO DE INTERATIVIDADE LANDING:
- Usa STUDIO_ASSETS.hero, STUDIO_ASSETS.spotlight1, STUDIO_ASSETS.spotlight2 nas secções reais do site (ZERO <img> vazio).
- Inclui dados reais de serviços, casos de estudo e perguntas frequentes em src/data/catalog.js.
- Validação real do formulário de contacto/reserva, simulador interativo de orçamento com cálculo imediato, modal de detalhes de projetos e scroll suave em src/app.js.`,
        plannedFiles: [
          'index.html',
          'styles/tokens.css',
          'styles/layout.css',
          'src/assets/media.js',
          'src/data/catalog.js',
          'src/api/localServer.js',
          'src/app.js',
        ],
        highlightRoles: [
          {
            key: 'hero',
            label: 'Imagem Principal do Site',
            aspectRatio: '16:9',
            promptBuilder: (p) =>
              `Editorial architectural commercial photography showcasing modern studio or flagship service environment, sharp natural daylight, clean minimalist composition, no text, theme: ${p.slice(0, 120)}`,
          },
          {
            key: 'spotlight1',
            label: 'Destaque Serviço 1',
            aspectRatio: '4:3',
            promptBuilder: (p) =>
              `High-resolution clean photography representing core product or craft detail for ${p.slice(0, 100)}, minimalist studio setting, no text`,
          },
          {
            key: 'spotlight2',
            label: 'Destaque Serviço 2',
            aspectRatio: '4:3',
            promptBuilder: (p) =>
              `Editorial wide-angle visual of modern collaborative team workspace and craft craftsmanship for ${p.slice(0, 100)}, realistic photography, no text`,
          },
        ],
      };

    case 'game3d': {
      const isShaderFocus = /\b(shader|glsl|vert|frag|p[óo]s-processamento|bloom|fresnel|raymarching|[áa]gua|holograma|fogo|lava)\b/i.test(low);
      const isVehicleOrTerrain = /\b(carro|ve[íi]culo|conduzir|suspens[ãa]o|corrida|terreno|heightmap|ilha|montanha|voo|avi[ãa]o)\b/i.test(low);
      const modeTitle = isShaderFocus
        ? 'Laboratório WebGL & Shaders GLSL GPU (Motor 3D Modular)'
        : isVehicleOrTerrain
          ? 'Motor 3D: Terreno Heightmap, Física & Câmara Dinâmica'
          : 'Motor 3D Modular (Física, ECS, Shaders GLSL, IA A* & Áudio 3D)';

      return {
        kind,
        label: modeTitle,
        fontsLinkHtml:
          '<link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@600;700&family=JetBrains+Mono:wght@500;600&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap" rel="stylesheet">',
        paletteTokensHint:
          'HUD translúcido limpo sobre palco WebGL 3D real: --hud-bg: rgba(9,13,24,0.78); --hud-border: rgba(255,255,255,0.16); --ink: #F8FAFC; --accent: #38BDF8; --gold: #F59E0B; --danger: #EF4444; --success: #10B981; --font-display: "Chakra Petch", system-ui, sans-serif;',
        surfaceContract: `SUPERFÍCIE OBRIGATÓRIA DE PALCO WEBGL 3D (${modeTitle}):
- Palco WebGL #viewport com <canvas id="game-canvas"></canvas> em ecrã inteiro (100vw × 100vh, overflow: hidden, touch-action: none).
- O mundo 3D animado já está visível e vivo atrás de um overlay inicial translúcido compacto (rgba(7,11,20,0.68)) com um botão direto ("Iniciar").
- HUD leve nos cantos com font-variant-numeric: tabular-nums, controlo de mute, qualidade e controlos táteis automáticos em ecrãs touch.
- Em index.html liga <link rel="stylesheet" href="./styles/hud.css"> e <script type="module" src="./src/game/main.js"></script>. PROIBIDO backdrop-filter sobre WebGL ou cartões estáticos a bloquear a cena 3D.`,
        logicContract: `ARQUITETURA MODULAR DO MOTOR 3D INTEGRADO (src/engine/*):
O empacotador disponibiliza automaticamente estes módulos puros reutilizáveis (SEM jogos prontos nem clones forçados):
1. Renderer & Pós-Processamento ('../engine/renderer.js'):
   import { createAAARenderer, createAtmosphericSkyDome, createInstancedBatch, createLODGroup } from '../engine/renderer.js';
   - Sempre usar if (engine.isSoftwareGl) engine.afterDraw(tick); else requestAnimationFrame(tick); no loop!
2. Física 3D, Colisões, Raycast & Veículos ('../engine/physics.js'):
   import { PhysicsWorld, Rigidbody, Collider, VehiclePhysics } from '../engine/physics.js';
3. ECS, Prefabs, EventBus, Save & NetSync ('../engine/ecs.js'):
   import { World, PrefabRegistry, EventBus, SaveSystem, NetSync } from '../engine/ecs.js';
4. Shaders GLSL GPU ('../engine/shaders.js' + ficheiros virtuais .vert/.frag/.glsl importáveis como string):
   import { createWaterShaderMaterial, createFireLavaShaderMaterial, createForceFieldShaderMaterial, createDissolveMaterial, createFoliageWindMaterial, createToonMaterial, createVolumetricBeamMaterial } from '../engine/shaders.js';
5. Terreno Procedural ('../engine/terrain.js'):
   import { TerrainEngine } from '../engine/terrain.js';
6. IA NavGrid A* & Behavior FSM ('../engine/ai.js'):
   import { NavGrid, BehaviorAgent, AttackTokenPool } from '../engine/ai.js';
7. Animação Esquelética GLB & IK ('../engine/animation.js'):
   import { AnimationStateMachine, solveTwoBoneIK, triggerRagdollPose, createAnimatedCharacter } from '../engine/animation.js';
8. Partículas VFX Zero-GC ('../engine/particles.js'):
   import { ParticleSystem } from '../engine/particles.js';
9. Áudio 3D Espacial HRTF ('../engine/audio.js'):
   import { MorphAudioSynth, SpatialAudioEngine } from '../engine/audio.js';
10. Input Unificado & Câmara Rig ('../engine/input.js'):
    import { InputManager, CameraRig } from '../engine/input.js';
11. Texturas PBR Procedurais ('../engine/textures.js'):
    import { createTerrainTexture, createAsphaltRoadTexture, createSidewalkTexture, createFacadeTexture, createContactShadowTexture } from '../engine/textures.js';
12. Veículos 3D Detalhados ('../engine/vehicles.js'):
    import { createVehicleMesh } from '../engine/vehicles.js';

Constrói exatamente o que o utilizador pediu combinando estes módulos puros com código modular limpo, sem imitar jogos comerciais nem copiar marcas externas.`,
        plannedFiles: [
          'index.html',
          'styles/hud.css',
          'src/game/config.js',
          'src/game/main.js',
        ],
        highlightRoles: [],
      };
    }

    case 'game2d':
      return {
        kind,
        label: 'Jogo 2D Arcade / Estratégia a 60fps em HTML5 Canvas',
        fontsLinkHtml:
          '<link rel="preconnect" href="https://fonts.googleapis.com">\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n  <link href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@600;700&family=JetBrains+Mono:wght@500;600&family=Plus+Jakarta+Sans:wght@400;600&display=swap" rel="stylesheet">',
        paletteTokensHint:
          'Arena Canvas 2D nítida: --hud-bg: rgba(10,16,29,0.75); --ink: #F8FAFC; --accent: #38BDF8; --gold: #F59E0B; --danger: #EF4444;',
        surfaceContract: `ESTRUTURA DE JOGO 2D CANVAS FULL-VIEWPORT:
- <canvas id="gameCanvas"> full viewport com devicePixelRatio nítido.
- Overlay translúcido compacto de Início (#start-overlay + #start-btn) com fundo já animado + HUD limpo nos cantos + Controlos táteis responsivos em ecrãs touch + Ecrã Game Over com botão Jogar Novamente (#restart-btn).`,
        logicContract: `CONTRATO TÉCNICO JOGO 2D:
- Máquina de estados clara (MENU | PLAYING | PAUSED | GAMEOVER), loop requestAnimationFrame com delta-time clamped, física/colisões precisas, sprites vetoriais detalhados no Canvas (sombras, partículas, feedback de impacto), Web Audio SFX (src/game/audio.js) e persistência de recorde em localStorage.`,
        plannedFiles: ['index.html', 'styles/hud.css', 'src/game/audio.js', 'src/game/engine.js'],
        highlightRoles: [],
      };

    default:
      return {
        kind: 'server_cli',
        label: 'Programa Modular de Terminal',
        fontsLinkHtml: '',
        paletteTokensHint: '',
        surfaceContract: '',
        logicContract: '',
        plannedFiles: [],
        highlightRoles: [],
      };
  }
}

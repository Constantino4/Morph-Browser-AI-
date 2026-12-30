import * as cheerio from 'cheerio';
import type { UserGeoContext } from './geo-context.js';

export interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

const REGIONAL_PLATFORMS: Array<{
  keywords: string[];
  title: string;
  snippet: string;
  byCountry: Record<string, { url: string; source: string; title?: string; snippet?: string }>;
  defaultEntry: { url: string; source: string };
}> = [
  {
    keywords: ['betway'],
    title: 'Betway - Apostas Desportivas e Casino Online',
    snippet: 'Plataforma oficial da Betway adaptada à região do utilizador.',
    byCountry: {
      MZ: {
        url: 'https://www.betway.co.mz/',
        source: 'betway.co.mz',
        title: 'Betway Moçambique - Apostas Desportivas',
        snippet: 'Portal oficial da Betway para Moçambique (.co.mz).',
      },
      PT: {
        url: 'https://www.betway.pt/',
        source: 'betway.pt',
        title: 'Betway Portugal',
        snippet: 'Portal oficial da Betway para Portugal (.pt).',
      },
      BR: {
        url: 'https://www.betway.bet.br/',
        source: 'betway.bet.br',
        title: 'Betway Brasil',
        snippet: 'Portal oficial da Betway para o Brasil (.bet.br).',
      },
      ZA: {
        url: 'https://www.betway.co.za/',
        source: 'betway.co.za',
        title: 'Betway South Africa',
        snippet: 'Official Betway South Africa portal.',
      },
    },
    defaultEntry: { url: 'https://www.betway.com/', source: 'betway.com' },
  },
  {
    keywords: ['placard'],
    title: 'Placard - Apostas Desportivas',
    snippet: 'Plataforma oficial de apostas desportivas Placard.',
    byCountry: {
      MZ: {
        url: 'https://www.placard.co.mz/',
        source: 'placard.co.mz',
        title: 'Placard Moçambique - Apostas Online',
        snippet: 'Portal oficial do Placard em Moçambique (.co.mz).',
      },
      PT: {
        url: 'https://www.placard.pt/',
        source: 'placard.pt',
        title: 'Placard.pt - Apostas Online',
        snippet: 'Portal oficial do Placard em Portugal (.pt).',
      },
    },
    defaultEntry: { url: 'https://www.placard.pt/', source: 'placard.pt' },
  },
  {
    keywords: ['elephant bet', 'elephantbet'],
    title: 'Elephant Bet - Apostas Online',
    snippet: 'Casa de apostas Elephant Bet.',
    byCountry: {
      MZ: {
        url: 'https://www.elephantbet.co.mz/',
        source: 'elephantbet.co.mz',
        title: 'Elephant Bet Moçambique',
        snippet: 'Portal oficial Elephant Bet Moçambique (.co.mz).',
      },
      AO: {
        url: 'https://www.elephantbet.co.ao/',
        source: 'elephantbet.co.ao',
        title: 'Elephant Bet Angola',
        snippet: 'Portal oficial Elephant Bet Angola (.co.ao).',
      },
    },
    defaultEntry: { url: 'https://www.elephantbet.co.mz/', source: 'elephantbet.co.mz' },
  },
  {
    keywords: ['bantubet', 'bantu bet'],
    title: 'BantuBet - Apostas Desportivas',
    snippet: 'Plataforma oficial BantuBet.',
    byCountry: {
      MZ: {
        url: 'https://www.bantubet.co.mz/',
        source: 'bantubet.co.mz',
        title: 'BantuBet Moçambique',
        snippet: 'Portal oficial BantuBet Moçambique (.co.mz).',
      },
      AO: {
        url: 'https://www.bantubet.co.ao/',
        source: 'bantubet.co.ao',
        title: 'BantuBet Angola',
        snippet: 'Portal oficial BantuBet Angola (.co.ao).',
      },
    },
    defaultEntry: { url: 'https://www.bantubet.co.mz/', source: 'bantubet.co.mz' },
  },
  {
    keywords: ['premier bet', 'premierbet'],
    title: 'Premier Bet - Apostas Desportivas',
    snippet: 'Plataforma oficial Premier Bet.',
    byCountry: {
      MZ: {
        url: 'https://www.premierbet.co.mz/',
        source: 'premierbet.co.mz',
        title: 'Premier Bet Moçambique',
        snippet: 'Portal oficial Premier Bet Moçambique (.co.mz).',
      },
      AO: {
        url: 'https://www.premierbet.co.ao/',
        source: 'premierbet.co.ao',
        title: 'Premier Bet Angola',
        snippet: 'Portal oficial Premier Bet Angola (.co.ao).',
      },
    },
    defaultEntry: { url: 'https://www.premierbet.co.mz/', source: 'premierbet.co.mz' },
  },
  {
    keywords: ['vodacom'],
    title: 'Vodacom - Telecomunicações e M-Pesa',
    snippet: 'Portal oficial da operadora Vodacom.',
    byCountry: {
      MZ: {
        url: 'https://www.vm.co.mz/',
        source: 'vm.co.mz',
        title: 'Vodacom Moçambique',
        snippet: 'Site oficial da Vodacom Moçambique (vm.co.mz).',
      },
      ZA: {
        url: 'https://www.vodacom.co.za/',
        source: 'vodacom.co.za',
        title: 'Vodacom South Africa',
        snippet: 'Official Vodacom South Africa website.',
      },
    },
    defaultEntry: { url: 'https://www.vm.co.mz/', source: 'vm.co.mz' },
  },
];

const POPULAR_PLATFORMS: Array<{
  keywords: string[];
  title: string;
  url: string;
  signupUrl?: string;
  snippet: string;
  source: string;
}> = [
  {
    keywords: ['obsidian', 'obsidian md'],
    title: 'Obsidian - Sharpen your thinking',
    url: 'https://obsidian.md/',
    signupUrl: 'https://obsidian.md/account',
    snippet: 'Base de conhecimento privada e flexível baseada em ficheiros Markdown locais.',
    source: 'obsidian.md',
  },
  {
    keywords: ['grok imagine', 'grok image', 'grok gerador', 'grok imagem'],
    title: 'Grok Imagine - xAI',
    url: 'https://grok.com/',
    snippet: 'Plataforma oficial do Grok da xAI para geração de imagens e conversação.',
    source: 'grok.com',
  },
  {
    keywords: ['grok', 'xai', 'x.ai'],
    title: 'Grok - xAI',
    url: 'https://grok.com/',
    snippet: 'Plataforma oficial do Grok da xAI.',
    source: 'grok.com',
  },
  {
    keywords: ['chatgpt', 'openai', 'gpt 4', 'gpt-4o'],
    title: 'ChatGPT - OpenAI',
    url: 'https://chatgpt.com/',
    snippet: 'Plataforma oficial da OpenAI.',
    source: 'chatgpt.com',
  },
  {
    keywords: ['midjourney', 'mid journey'],
    title: 'Midjourney',
    url: 'https://www.midjourney.com/',
    snippet: 'Plataforma oficial da Midjourney.',
    source: 'midjourney.com',
  },
  {
    keywords: ['claude', 'anthropic'],
    title: 'Claude AI - Anthropic',
    url: 'https://claude.ai/',
    snippet: 'Plataforma oficial Claude da Anthropic.',
    source: 'claude.ai',
  },
  {
    keywords: ['canva'],
    title: 'Canva - Design Visual e Apresentações',
    url: 'https://www.canva.com/pt_pt/',
    snippet: 'Ferramenta online de design gráfico, apresentações e materiais comerciais.',
    source: 'canva.com',
  },
  {
    keywords: ['notion'],
    title: 'Notion - Espaço de Trabalho Conectado',
    url: 'https://www.notion.so/',
    snippet: 'Documentos, CRM, wikis e gestão de projetos.',
    source: 'notion.so',
  },
  {
    keywords: ['figma'],
    title: 'Figma - Design de Interface Colaborativo',
    url: 'https://www.figma.com/',
    snippet: 'Plataforma de UI/UX design e prototipagem.',
    source: 'figma.com',
  },
  {
    keywords: ['runway', 'runwayml', 'gen 3'],
    title: 'Runway - AI Video Creation',
    url: 'https://runwayml.com/',
    snippet: 'Plataforma de geração e edição de vídeo por IA.',
    source: 'runwayml.com',
  },
  {
    keywords: ['elevenlabs', 'eleven labs'],
    title: 'ElevenLabs - Síntese de Voz',
    url: 'https://elevenlabs.io/',
    snippet: 'Plataforma de síntese e clonagem de voz.',
    source: 'elevenlabs.io',
  },
  {
    keywords: ['suno', 'suno ai'],
    title: 'Suno - Criação de Música',
    url: 'https://suno.com/',
    snippet: 'Plataforma de criação musical.',
    source: 'suno.com',
  },
  {
    keywords: ['perplexity', 'perplexity ai'],
    title: 'Perplexity AI',
    url: 'https://www.perplexity.ai/',
    snippet: 'Motor de pesquisa e resposta conversacional.',
    source: 'perplexity.ai',
  },
  {
    keywords: ['github'],
    title: 'GitHub',
    url: 'https://github.com/',
    snippet: 'Plataforma de hospedagem de código e colaboração.',
    source: 'github.com',
  },
  {
    keywords: ['linkedin'],
    title: 'LinkedIn - Rede Profissional e Prospeção B2B',
    url: 'https://www.linkedin.com/',
    snippet: 'Rede profissional ideal para encontrar decisores, clientes B2B e parcerias.',
    source: 'linkedin.com',
  },
  {
    keywords: ['instagram'],
    title: 'Instagram',
    url: 'https://www.instagram.com/',
    snippet: 'Rede social para presença de marca, anúncios visuais e contacto direto.',
    source: 'instagram.com',
  },
  {
    keywords: ['facebook', 'meta business'],
    title: 'Facebook / Meta Business',
    url: 'https://www.facebook.com/',
    snippet: 'Plataforma social, grupos locais, Marketplace e Meta Ads.',
    source: 'facebook.com',
  },
  {
    keywords: ['whatsapp', 'whatsapp business'],
    title: 'WhatsApp Business',
    url: 'https://business.whatsapp.com/',
    snippet: 'Canal direto de atendimento comercial e catálogos para clientes.',
    source: 'business.whatsapp.com',
  },
  {
    keywords: ['tiktok'],
    title: 'TikTok for Business',
    url: 'https://www.tiktok.com/',
    snippet: 'Plataforma de vídeo curto e aquisição orgânica/paga de clientes.',
    source: 'tiktok.com',
  },
  {
    keywords: ['youtube'],
    title: 'YouTube',
    url: 'https://www.youtube.com/',
    snippet: 'Plataforma de vídeo e conteúdos educativos ou comerciais.',
    source: 'youtube.com',
  },
  {
    keywords: ['google business', 'perfil de empresa', 'google meu negocio', 'google meu negócio'],
    title: 'Perfil de Empresa no Google',
    url: 'https://www.google.com/business/',
    snippet: 'Ferramenta gratuita do Google para aparecer em pesquisas locais e no Google Maps.',
    source: 'google.com',
  },
  {
    keywords: ['shopify'],
    title: 'Shopify - Plataforma de Comércio Eletrónico',
    url: 'https://www.shopify.com/',
    snippet: 'Plataforma completa para criar loja online e gerir vendas.',
    source: 'shopify.com',
  },
  {
    keywords: ['hubspot'],
    title: 'HubSpot - CRM e Marketing',
    url: 'https://www.hubspot.com/',
    snippet: 'CRM gratuito, captação de leads e automação comercial.',
    source: 'hubspot.com',
  },
  {
    keywords: ['mailchimp'],
    title: 'Mailchimp - Email Marketing',
    url: 'https://mailchimp.com/',
    snippet: 'Campanhas de email marketing e páginas de captura.',
    source: 'mailchimp.com',
  },
  {
    keywords: ['brevo', 'sendinblue'],
    title: 'Brevo - CRM e Email Marketing',
    url: 'https://www.brevo.com/',
    snippet: 'Plataforma de email marketing, automação, WhatsApp e CRM.',
    source: 'brevo.com',
  },
  {
    keywords: ['activecampaign', 'active campaign'],
    title: 'ActiveCampaign - Automação de Marketing',
    url: 'https://www.activecampaign.com/',
    snippet: 'Automação de marketing, email e CRM comercial.',
    source: 'activecampaign.com',
  },
  {
    keywords: ['stripe'],
    title: 'Stripe - Pagamentos Online',
    url: 'https://stripe.com/',
    snippet: 'Infraestrutura de pagamentos, subscrições e faturação online.',
    source: 'stripe.com',
  },
  {
    keywords: ['olx'],
    title: 'OLX - Anúncios e Classificados',
    url: 'https://www.olx.pt/',
    snippet: 'Marketplace para divulgar serviços e encontrar procura local.',
    source: 'olx.pt',
  },
  {
    keywords: ['mercado livre', 'mercadolivre'],
    title: 'Mercado Livre',
    url: 'https://www.mercadolivre.com.br/',
    snippet: 'Marketplace de vendas online na América Latina.',
    source: 'mercadolivre.com.br',
  },
  {
    keywords: ['wordpress'],
    title: 'WordPress.com',
    url: 'https://wordpress.com/',
    snippet: 'Plataforma para criar websites e páginas de captação.',
    source: 'wordpress.com',
  },
  {
    keywords: ['gmail', 'google mail'],
    title: 'Gmail',
    url: 'https://mail.google.com/',
    snippet: 'Serviço de correio eletrónico profissional e pessoal da Google.',
    source: 'mail.google.com',
  },
  {
    keywords: ['apollo', 'apollo.io'],
    title: 'Apollo.io - Prospeção B2B',
    url: 'https://www.apollo.io/',
    snippet: 'Base de dados comercial e ferramenta de prospeção B2B.',
    source: 'apollo.io',
  },
  {
    keywords: ['zaask'],
    title: 'Zaask - Pedidos de Orçamento e Clientes',
    url: 'https://www.zaask.pt/',
    snippet: 'Plataforma portuguesa que liga prestadores de serviços a novos clientes.',
    source: 'zaask.pt',
  },
  {
    keywords: ['getninjas'],
    title: 'GetNinjas - Contratação de Serviços',
    url: 'https://www.getninjas.com.br/',
    snippet: 'Plataforma brasileira de pedidos de serviços e captação de clientes.',
    source: 'getninjas.com.br',
  },
  {
    keywords: ['linear', 'linear.app'],
    title: 'Linear - Planeamento e Gestão de Produto',
    url: 'https://linear.app/',
    signupUrl: 'https://linear.app/signup',
    snippet: 'Plataforma moderna para gestão de projetos, issues e equipas de produto.',
    source: 'linear.app',
  },
  {
    keywords: ['vercel'],
    title: 'Vercel - Cloud & Frontend Platform',
    url: 'https://vercel.com/',
    signupUrl: 'https://vercel.com/signup',
    snippet: 'Plataforma para alojamento web, Next.js e aplicações modernas.',
    source: 'vercel.com',
  },
  {
    keywords: ['supabase'],
    title: 'Supabase - Base de Dados e Autenticação Open Source',
    url: 'https://supabase.com/',
    signupUrl: 'https://supabase.com/dashboard/sign-up',
    snippet: 'Plataforma Postgres com autenticação, storage e APIs instantâneas.',
    source: 'supabase.com',
  },
  {
    keywords: ['trello'],
    title: 'Trello - Quadros Kanban e Tarefas',
    url: 'https://trello.com/',
    signupUrl: 'https://trello.com/signup',
    snippet: 'Organização visual de projetos e fluxos comerciais.',
    source: 'trello.com',
  },
  {
    keywords: ['asana'],
    title: 'Asana - Gestão de Trabalho em Equipa',
    url: 'https://asana.com/',
    snippet: 'Coordenação de tarefas, metas e campanhas.',
    source: 'asana.com',
  },
  {
    keywords: ['slack'],
    title: 'Slack - Comunicação Empresarial',
    url: 'https://slack.com/',
    snippet: 'Canais de equipa e integrações para empresas.',
    source: 'slack.com',
  },
  {
    keywords: ['discord'],
    title: 'Discord - Comunidades e Voz',
    url: 'https://discord.com/',
    signupUrl: 'https://discord.com/register',
    snippet: 'Servidores de comunidade, atendimento e voz.',
    source: 'discord.com',
  },
  {
    keywords: ['gitlab'],
    title: 'GitLab - Plataforma DevSecOps',
    url: 'https://about.gitlab.com/',
    signupUrl: 'https://gitlab.com/users/sign_up',
    snippet: 'Repositórios Git, CI/CD e colaboração de software.',
    source: 'gitlab.com',
  },
  {
    keywords: ['airtable'],
    title: 'Airtable - Base de Dados e CRM Visual',
    url: 'https://www.airtable.com/',
    signupUrl: 'https://airtable.com/signup',
    snippet: 'Folhas de cálculo relacionais e CRM flexível.',
    source: 'airtable.com',
  },
  {
    keywords: ['webflow'],
    title: 'Webflow - Criação Visual de Websites',
    url: 'https://webflow.com/',
    signupUrl: 'https://webflow.com/signup',
    snippet: 'Plataforma profissional para websites e landing pages.',
    source: 'webflow.com',
  },
  {
    keywords: ['framer'],
    title: 'Framer - Design e Publicação Web',
    url: 'https://www.framer.com/',
    signupUrl: 'https://www.framer.com/signup/',
    snippet: 'Construtor rápido de páginas e portfólios modernos.',
    source: 'framer.com',
  },
  {
    keywords: ['pipedrive'],
    title: 'Pipedrive - CRM de Vendas',
    url: 'https://www.pipedrive.com/',
    snippet: 'CRM visual focado em funil comercial e fecho de negócios.',
    source: 'pipedrive.com',
  },
  {
    keywords: ['salesforce'],
    title: 'Salesforce - CRM Corporativo',
    url: 'https://www.salesforce.com/',
    snippet: 'Plataforma líder de gestão comercial e atendimento.',
    source: 'salesforce.com',
  },
  {
    keywords: ['hotmart'],
    title: 'Hotmart - Produtos Digitais e Vendas',
    url: 'https://hotmart.com/pt-br',
    snippet: 'Plataforma de infoprodutos, checkout e afiliados.',
    source: 'hotmart.com',
  },
  {
    keywords: ['zapier'],
    title: 'Zapier - Automação de Fluxos',
    url: 'https://zapier.com/',
    signupUrl: 'https://zapier.com/sign-up',
    snippet: 'Liga milhares de aplicações e automatiza tarefas.',
    source: 'zapier.com',
  },
  {
    keywords: ['make', 'integromat'],
    title: 'Make - Automação Visual de Processos',
    url: 'https://www.make.com/',
    signupUrl: 'https://www.make.com/en/register',
    snippet: 'Construtor visual de integrações e workflows.',
    source: 'make.com',
  },
  {
    keywords: ['n8n'],
    title: 'n8n - Automação de Workflows com IA',
    url: 'https://n8n.io/',
    snippet: 'Automação extensível de fluxos e agentes.',
    source: 'n8n.io',
  },
  {
    keywords: ['dropbox'],
    title: 'Dropbox - Armazenamento na Nuvem',
    url: 'https://www.dropbox.com/',
    snippet: 'Partilha e backup de ficheiros na nuvem.',
    source: 'dropbox.com',
  },
  {
    keywords: ['zoom'],
    title: 'Zoom - Videoconferência e Reuniões',
    url: 'https://zoom.us/',
    signupUrl: 'https://zoom.us/signup',
    snippet: 'Chamadas de vídeo e webinars comerciais.',
    source: 'zoom.us',
  },
  {
    keywords: ['spotify'],
    title: 'Spotify',
    url: 'https://open.spotify.com/',
    signupUrl: 'https://www.spotify.com/signup',
    snippet: 'Música e podcasts em streaming.',
    source: 'spotify.com',
  },
  {
    keywords: ['clickup'],
    title: 'ClickUp - Produtividade e Projetos',
    url: 'https://clickup.com/',
    signupUrl: 'https://app.clickup.com/signup',
    snippet: 'Gestão completa de tarefas, docs e equipas.',
    source: 'clickup.com',
  },
  {
    keywords: ['monday', 'monday.com'],
    title: 'monday.com - Work OS e CRM',
    url: 'https://monday.com/',
    snippet: 'Gestão de fluxos, vendas e equipas.',
    source: 'monday.com',
  },
];

export { POPULAR_PLATFORMS };

function resolveRegionalPlatformEntry(
  rp: (typeof REGIONAL_PLATFORMS)[number],
  queryLower: string,
  userGeo?: UserGeoContext
) {
  let explicitCode = '';
  if (/\b(mo[çc]ambique|mozambique|maputo|matola|beira|nampula)\b/i.test(queryLower)) explicitCode = 'MZ';
  else if (/\b(portugal|lisboa|porto|braga|coimbra)\b/i.test(queryLower)) explicitCode = 'PT';
  else if (/\b(brasil|brazil|s[ãa]o paulo|rio de janeiro)\b/i.test(queryLower)) explicitCode = 'BR';
  else if (/\b(angola|luanda|benguela)\b/i.test(queryLower)) explicitCode = 'AO';
  else if (/\b(south africa|[áa]frica do sul|johannesburg)\b/i.test(queryLower)) explicitCode = 'ZA';

  const code = explicitCode || userGeo?.countryCode || '';
  const hit = (code && rp.byCountry[code]) || rp.defaultEntry;
  const resolvedTitle =
    'title' in hit && typeof hit.title === 'string' && hit.title ? hit.title : rp.title;
  const resolvedSnippet =
    'snippet' in hit && typeof hit.snippet === 'string' && hit.snippet ? hit.snippet : rp.snippet;
  return {
    keywords: rp.keywords,
    title: resolvedTitle,
    url: hit.url,
    snippet: resolvedSnippet,
    source: hit.source,
  };
}

export function findMatchingPlatform(query: string, userGeo?: UserGeoContext) {
  if (!query) return null;
  const q = query.toLowerCase().trim();
  // Check regional override for OLX too
  if (/\bolx\b/i.test(q) && userGeo?.countryCode) {
    if (userGeo.countryCode === 'MZ') {
      return {
        keywords: ['olx'],
        title: 'OLX Moçambique - Classificados',
        url: 'https://www.olx.co.mz/',
        snippet: 'Marketplace local em Moçambique.',
        source: 'olx.co.mz',
      };
    }
    if (userGeo.countryCode === 'BR') {
      return {
        keywords: ['olx'],
        title: 'OLX Brasil - Classificados',
        url: 'https://www.olx.com.br/',
        snippet: 'Marketplace local no Brasil.',
        source: 'olx.com.br',
      };
    }
    if (userGeo.countryCode === 'AO') {
      return {
        keywords: ['olx'],
        title: 'OLX Angola - Classificados',
        url: 'https://www.olx.co.ao/',
        snippet: 'Marketplace local em Angola.',
        source: 'olx.co.ao',
      };
    }
  }
  for (const rp of REGIONAL_PLATFORMS) {
    if (rp.keywords.some(k => q.includes(k))) {
      return resolveRegionalPlatformEntry(rp, q, userGeo);
    }
  }
  // Sort longest keyword first so 'grok imagine' beats 'grok' and 'whatsapp business' beats 'whatsapp'
  for (const p of POPULAR_PLATFORMS) {
    if (p.keywords.some(k => q.includes(k))) {
      return p;
    }
  }
  return null;
}

export function findAllMatchingPlatforms(query: string, limit: number = 4, userGeo?: UserGeoContext) {
  if (!query) return [];
  const q = query.toLowerCase().trim();
  const matches: Array<{
    platform: (typeof POPULAR_PLATFORMS)[number];
    pos: number;
  }> = [];
  const seenUrls = new Set<string>();

  for (const rp of REGIONAL_PLATFORMS) {
    let earliest = -1;
    for (const k of rp.keywords) {
      const idx = q.indexOf(k);
      if (idx !== -1 && (earliest === -1 || idx < earliest)) {
        earliest = idx;
      }
    }
    if (earliest !== -1) {
      const resolved = resolveRegionalPlatformEntry(rp, q, userGeo);
      if (!seenUrls.has(resolved.url)) {
        seenUrls.add(resolved.url);
        matches.push({ platform: resolved, pos: earliest });
      }
    }
  }

  for (const p of POPULAR_PLATFORMS) {
    if (seenUrls.has(p.url)) continue;
    let earliest = -1;
    for (const k of p.keywords) {
      const idx = q.indexOf(k);
      if (idx !== -1 && (earliest === -1 || idx < earliest)) {
        earliest = idx;
      }
    }
    if (earliest !== -1) {
      const resolved =
        p.keywords.includes('olx') && userGeo ? findMatchingPlatform('olx', userGeo) || p : p;
      seenUrls.add(resolved.url);
      matches.push({ platform: resolved, pos: earliest });
    }
  }

  return matches
    .sort((a, b) => a.pos - b.pos)
    .slice(0, limit)
    .map(m => m.platform);
}

export function isRegionSensitiveQuery(text: string): boolean {
  const low = text.toLowerCase();
  const alreadyMentionsLocation =
    /\b(mo[çc]ambique|mozambique|maputo|beira|nampula|portugal|lisboa|porto|brasil|brazil|s[ãa]o paulo|rio de janeiro|angola|luanda|cabo verde|praia|espanha|madrid|frança|reino unido)\b/i.test(
      low
    );
  if (alreadyMentionsLocation) return false;

  return /\b(betway|placard|elephant\s*bet|elephantbet|premier\s*bet|premierbet|bantubet|bantu\s*bet|1xbet|betano|888bets|apostas?|cassino|casino|olx|vodacom|movitel|tmcel|m-pesa|mpesa|emola|e-mola|supermercado|restaurante|farm[áa]cia|hospital|operadora|banco)\b/i.test(
    low
  );
}

/**
 * Returns true ONLY when the user asks a genuine encyclopedic / knowledge question
 * (e.g. "o que é...", "quem foi...", "história de...", "como funciona...").
 * Platforms, shopping comparisons, and business goals must NEVER fall back to Wikipedia.
 */
export function isEncyclopedicQuery(rawPrompt: string): boolean {
  const low = rawPrompt.toLowerCase().trim();
  if (/\b(wikip[eé]dia|wiki|enciclop[eé]dia)\b/i.test(low)) {
    return true;
  }
  // Never treat platform opening or buying/client goals as encyclopedic
  if (
    /\b(abre|abra|abrir|acede|aceder|acessa|acessar|entra no|vai para|criar conta|login|sign up|clientes|vendas|fornecedores|comprar|pre[çc]o|abaixo de|compar|site oficial)\b/i.test(low)
  ) {
    return false;
  }
  return (
    /^(o que [eé]|o que s[ãa]o|quem [eé]|quem foi|defini[çc][ãa]o de|significado de|hist[óo]ria d[aoe]|biografia d[aoe]|explica|explique|como surgiu|conceito de)\b/i.test(low) ||
    /\b(o que [eé] um|o que significa|hist[óo]ria d[aoe]|biografia de)\b/i.test(low)
  );
}

const STOP_WORDS = new Set([
  'procura', 'procure', 'procurar', 'pesquisa', 'pesquise', 'pesquisar', 'encontra', 'encontre', 'encontrar',
  'busca', 'buscar', 'busque', 'compara', 'compare', 'comparar', 'várias', 'varias', 'vários', 'varios', 'opções', 'opcoes',
  'diz', 'diga', 'diz-me', 'diga-me', 'fala', 'me', 'qual', 'quais', 'tem', 'têm', 'quero', 'preciso',
  'abre', 'abra', 'abrir', 'acede', 'aceda', 'aceder', 'acessa', 'acessar', 'vai', 'ir', 'navega', 'navegar',
  'mostra', 'mostrar', 'mostre', 'veja', 'ver', 'olha', 'olhar', 'favor', 'por', 'para', 'com', 'sem', 'uma', 'uns',
  'umas', 'que', 'dos', 'das', 'nos', 'nas', 'pelos', 'pelas', 'sobre', 'como', 'onde', 'quando',
  'fazer', 'faz', 'faça', 'faca', 'depois', 'disso', 'tudo', 'isso', 'essa', 'esse', 'este', 'esta',
  'sei', 'lá', 'la', 'aqui', 'ali', 'plataforma', 'site', 'página', 'pagina', 'oficial', 'link',
  'fim', 'resumo', 'resume', 'resuma', 'pontos', 'principais', 'agora', 'entao', 'então', 'essencial',
  'the', 'and', 'for', 'with', 'find', 'search', 'compare', 'open', 'best', 'tell', 'what', 'which',
]);

/**
 * Extracts ONLY the core actionable directive from long multi-line (20-30 line) prompts,
 * discarding background stories, complaints, and meta instructions about how the app works.
 */
export function extractEssentialDirective(rawPrompt: string): string {
  const normalized = (rawPrompt || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return '';

  const lines = normalized
    .split(/\n+/)
    .map(l => l.trim())
    .filter(Boolean);

  // Split further by sentence terminators
  const clauses: string[] = [];
  for (const line of lines) {
    const parts = line.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
    clauses.push(...parts);
  }

  if (clauses.length <= 1 && normalized.length <= 180) {
    return normalized;
  }

  const actionVerbRegex = /\b(procure|procura|procurar|pesquise|pesquisa|pesquisar|abre|abra|abrir|acede|aceda|aceder|acessa|acessar|fa[çc]a|faz|fazer|encontre|encontra|encontrar|ache|acha|achar|busque|busca|buscar|compara|compare|comparar|cria|crie|criar|vai\s+para|entra\s+n[oa]|descobre|descubra|resume|resuma|lista|liste|mapeia|mapeie|agenda|agende|marcar?)\b/i;

  const scored = clauses.map((clause, idx) => {
    const low = clause.toLowerCase();
    let score = 0;

    // Positive: explicit execution verb
    const verbMatch = clause.match(actionVerbRegex);
    if (verbMatch) {
      score += 10;
      // Later clauses in long explanations are very often the actual final request
      if (idx >= Math.floor(clauses.length * 0.5)) {
        score += 4;
      }
    }

    // Explicit command transitions ("no fim,", "agora,", "objetivo:", "tarefa:")
    if (/\b(no fim|por fim|agora|resumindo|em suma|objetivo:|tarefa:|faz isso:|procura isto:)\b/i.test(low)) {
      score += 5;
    }

    // Concrete entity / domain / product / currency signals
    if (/https?:\/\/[^\s]+/i.test(clause) || /\b[a-z0-9-]{2,}\.(?:com|pt|co\.mz|com\.br|io|ai|md|app)\b/i.test(clause)) {
      score += 8;
    }
    if (/\b(samsung|iphone|apple|xiaomi|betway|placard|obsidian|chatgpt|canva|github|clientes?|fornecedores?|restaurantes?|telem[óo]ve(?:l|is)|celulares?)\b/i.test(low)) {
      score += 5;
    }

    // Negative: meta-commentary about app architecture or troubleshooting examples
    if (
      /\b(o\s+aplicativo\s+deve|o\s+app\s+deve|na\s+pr[eé]-visualiza[çc][ãa]o|no\s+backend|no\s+frontend|n[ãa]o\s+importa\s+se\s+eu\s+escrever|por\s+exemplo,\s*procure|me\s+diga\s+o\s+que\s+(?:falta|achas)|o\s+que\s+posso\s+melhorar|por\s+que\s+(?:que\s+)?aparece|tela\s+preta)\b/i.test(
        low
      )
    ) {
      score -= 14;
    }

    // Prefer crisp actionable sentences over 200-char narrative dumps
    if (clause.length > 220) {
      score -= 3;
    }

    return { clause, score, idx };
  });

  const best = scored
    .filter(s => s.score > 0)
    .sort((a, b) => b.score - a.score || b.idx - a.idx);

  if (best.length > 0) {
    let top = best[0].clause;
    // Strip leading transition fluff before the actual verb (e.g. "No fim, procura X" -> "procura X")
    const verbPos = top.search(actionVerbRegex);
    if (verbPos > 0 && verbPos < 45) {
      const prefix = top.slice(0, verbPos).toLowerCase();
      if (/^(?:no fim|por fim|ent[ãa]o|agora|depois|resumindo|bom|olha|ent[aã]o agora|por favor|quero que)[,\s:;-]+/.test(prefix) || prefix.split(/\s+/).length <= 5) {
        top = top.slice(verbPos).trim();
      }
    }
    return top;
  }

  // Fallback: last compact non-meta sentence
  return clauses[clauses.length - 1] || normalized.slice(0, 220);
}

const NON_BRAND_WORDS = new Set([
  'navegador', 'browser', 'aba', 'separador', 'pagina', 'página', 'plataforma', 'site', 'website',
  'conta', 'sistema', 'aqui', 'mesma', 'mesmo', 'continuar', 'continua', 'retomar', 'retoma',
  'voltar', 'volta', 'atual', 'anterior', 'web', 'internet', 'google', 'mapa', 'maps',
  'telemovel', 'telemóvel', 'telemoveis', 'telemóveis', 'celular', 'celulares', 'telefone', 'telefones',
  'produto', 'produtos', 'loja', 'lojas', 'empresa', 'empresas', 'cliente', 'clientes',
  'reuniao', 'reunião', 'agenda', 'calendario', 'calendário', 'hoje', 'amanha', 'amanhã',
  'agora', 'resto', 'melhor', 'melhores', 'barato', 'baratos', 'novo', 'nova', 'novos', 'novas',
  'esse', 'essa', 'este', 'esta', 'isso', 'isto', 'aquele', 'aquela', 'estava', 'onde', 'tenta',
]);

export function isParkedDomainContent(title: string, text: string): boolean {
  const combined = `${title || ''} ${text || ''}`.toLowerCase();
  return (
    combined.includes('domain is for sale') ||
    combined.includes('this domain is for sale') ||
    combined.includes('buy this domain') ||
    combined.includes('domínio está à venda') ||
    combined.includes('dominio esta a venda') ||
    combined.includes('sedo.com') ||
    combined.includes('hugedomains') ||
    combined.includes('dan.com') ||
    combined.includes('afternic') ||
    combined.includes('domain parking') ||
    combined.includes('inquire about this domain')
  );
}

export function extractSearchKeywords(rawPrompt: string): string {
  const essential = extractEssentialDirective(rawPrompt);
  const cleaned = essential
    .replace(/https?:\/\/[^\s]+/gi, ' ')
    .replace(/[?!.,;:()[\]{}"'«»]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const rawTokens = cleaned.split(' ').filter(Boolean);
  const filtered: string[] = [];

  for (const tok of rawTokens) {
    const low = tok.toLowerCase();
    if (
      low === 'os' || low === 'as' || low === 'o' || low === 'a' || low === 'e' ||
      low === 'de' || low === 'do' || low === 'da' || low === 'em' || low === 'no' ||
      low === 'na' || low === 'um'
    ) {
      continue;
    }
    if (STOP_WORDS.has(low)) continue;
    filtered.push(tok);
  }

  if (filtered.length >= 2) {
    return filtered.slice(0, 8).join(' ');
  }
  if (filtered.length === 1) {
    return filtered[0];
  }
  return cleaned.split(' ').slice(0, 6).join(' ');
}

/**
 * Resolves explicit platform or verified domain URLs (e.g. "abre o Notion", "abre a Betway")
 * using the user's detected geo region when applicable.
 */
export async function resolveDirectPlatformOrDomain(
  rawPrompt: string,
  allowDomainGuess: boolean = false,
  userGeo?: UserGeoContext
): Promise<SearchResultItem | null> {
  const essential = extractEssentialDirective(rawPrompt);
  const known = findMatchingPlatform(essential, userGeo) || findMatchingPlatform(rawPrompt, userGeo);
  if (known) {
    return {
      title: known.title,
      url: known.url,
      snippet: known.snippet,
      source: known.source,
    };
  }

  // Check if user explicitly provided a real domain like "obsidian.md" or "betway.co.mz"
  const domainMatch = essential.match(/\b([a-z0-9-]{2,}\.(?:co\.mz|com\.mz|co\.ao|com\.br|bet\.br|com|pt|io|ai|net|org|app|co|dev|es|fr|md))\b/i);
  if (domainMatch) {
    const host = domainMatch[1].toLowerCase();
    const url = `https://${host}`;
    return {
      title: host,
      url,
      snippet: `Acesso direto ao site ${host}`,
      source: host,
    };
  }

  // Only probe TLDs as a secondary fallback (never ahead of organic search, and never for generic words!)
  if (!allowDomainGuess) {
    return null;
  }

  const openBrandMatch = essential.match(
    /\b(?:abre|abra|abrir|acede|aceda|aceder|acessa|acessar|entra\s+n[oa]|vai\s+para)\s+(?:o\s+|a\s+|site\s+d[oa]\s+|plataforma\s+)?([a-z0-9-]{3,24})\b/i
  );
  if (openBrandMatch) {
    const slug = openBrandMatch[1].toLowerCase();
    if (!STOP_WORDS.has(slug) && !NON_BRAND_WORDS.has(slug)) {
      const regionalCandidates: string[] = [];
      if (userGeo?.countryCode === 'MZ') regionalCandidates.push(`https://www.${slug}.co.mz/`);
      if (userGeo?.countryCode === 'PT') regionalCandidates.push(`https://www.${slug}.pt/`);
      if (userGeo?.countryCode === 'BR') regionalCandidates.push(`https://www.${slug}.com.br/`);
      if (userGeo?.countryCode === 'AO') regionalCandidates.push(`https://www.${slug}.co.ao/`);

      const candidates = [
        ...regionalCandidates,
        `https://${slug}.md/`,
        `https://www.${slug}.com/`,
        `https://${slug}.app/`,
        `https://${slug}.ai/`,
        `https://${slug}.pt/`,
        `https://${slug}.io/`,
      ];
      for (const candidateUrl of candidates) {
        try {
          const res = await fetch(candidateUrl, {
            method: 'GET',
            redirect: 'follow',
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36',
            },
            signal: AbortSignal.timeout(2500),
          });
          if (res.status < 400) {
            const html = await res.text().catch(() => '');
            const titleMatch = html.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
            const pageTitle = titleMatch ? titleMatch[1].trim() : '';
            if (isParkedDomainContent(pageTitle, html.slice(0, 3000))) {
              continue;
            }
            const finalUrl = res.url || candidateUrl;
            const host = new URL(finalUrl).hostname.replace(/^www\./, '');
            return {
              title: pageTitle || host,
              url: finalUrl,
              snippet: `Site oficial detetado diretamente (${finalUrl})`,
              source: host,
            };
          }
        } catch {
          // Try next TLD
        }
      }
    }
  }

  return null;
}

export class SearchEngine {
  private static cache = new Map<string, { ts: number; items: SearchResultItem[] }>();
  private static ddgCooldownUntil = 0;
  private static newsCooldownUntil = 0;
  private static bingCooldownUntil = 0;

  private static isValidOrganicUrl(url: string, allowWikipedia: boolean): boolean {
    if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) return false;
    const low = url.toLowerCase();
    if (
      low.includes('duckduckgo.com/y.js') ||
      low.includes('duckduckgo.com/duckduckgo-help') ||
      low.includes('bing.com/aclick') ||
      low.includes('googleadservices.com') ||
      low.includes('doubleclick.net') ||
      low.includes('dartwinner.com') ||
      low.includes('ads.txt') ||
      /\/(?:pt|en)?\/?block(?:\?|$|\/)/i.test(low)
    ) {
      return false;
    }
    if (!allowWikipedia && (low.includes('wikipedia.org') || low.includes('wikimedia.org'))) {
      return false;
    }
    return true;
  }

  private static decodeDdgHref(rawHref: string): string {
    let targetUrl = rawHref;
    if (rawHref.includes('uddg=')) {
      try {
        const parsed = new URL(rawHref, 'https://duckduckgo.com');
        const uddg = parsed.searchParams.get('uddg');
        if (uddg) {
          targetUrl = decodeURIComponent(uddg);
        }
      } catch {}
    } else if (rawHref.startsWith('//')) {
      targetUrl = 'https:' + rawHref;
    }
    return targetUrl;
  }

  private static decodeBingHref(rawHref: string): string {
    if (!rawHref) return '';
    try {
      if (rawHref.includes('bing.com/ck/a')) {
        const parsed = new URL(rawHref);
        const u = parsed.searchParams.get('u');
        if (u && u.startsWith('a1')) {
          const b64 = u.slice(2).replace(/-/g, '+').replace(/_/g, '/');
          const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
          const decoded = Buffer.from(padded, 'base64').toString('utf8');
          if (decoded.startsWith('http://') || decoded.startsWith('https://')) {
            return decoded;
          }
        }
      }
    } catch {}
    return rawHref;
  }

  private static async queryBingHtml(
    query: string,
    allowWikipedia: boolean,
    countryCode?: string
  ): Promise<SearchResultItem[]> {
    const out: SearchResultItem[] = [];
    if (Date.now() < this.bingCooldownUntil) {
      return out;
    }
    try {
      const bingUrl = `https://www.bing.com/search?q=${encodeURIComponent(query)}`;
      const res = await fetch(bingUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': countryCode === 'BR' ? 'pt-BR,pt;q=0.9,en;q=0.7' : 'pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7',
        },
        signal: AbortSignal.timeout(5000),
      });
      if (res.status === 429 || res.status === 403) {
        this.bingCooldownUntil = Date.now() + 2 * 60 * 1000;
        return out;
      }
      if (!res.ok) return out;
      const html = await res.text();
      const $ = cheerio.load(html);

      $('li.b_algo').each((_, el) => {
        const $el = $(el);
        const $a = $el.find('h2 a').first();
        const title = $a.text().trim();
        const rawHref = $a.attr('href') || '';
        const targetUrl = this.decodeBingHref(rawHref);
        const snippet = $el.find('.b_caption p').text().replace(/\s+/g, ' ').trim();

        if (title && this.isValidOrganicUrl(targetUrl, allowWikipedia)) {
          let source = 'Web';
          try {
            source = new URL(targetUrl).hostname.replace(/^www\./, '');
          } catch {}
          out.push({
            title,
            url: targetUrl,
            snippet: snippet || title,
            source,
          });
        }
      });
    } catch {
      this.bingCooldownUntil = Date.now() + 60 * 1000;
    }
    return out;
  }

  private static async queryDuckDuckGoHtml(
    query: string,
    allowWikipedia: boolean
  ): Promise<{ items: SearchResultItem[]; rateLimited: boolean }> {
    const out: SearchResultItem[] = [];
    if (Date.now() < this.ddgCooldownUntil) {
      return { items: out, rateLimited: true };
    }
    const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(ddgUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7',
          },
          signal: AbortSignal.timeout(4500),
        });
        if (res.status === 202 || res.status === 429 || res.status === 403) {
          this.ddgCooldownUntil = Date.now() + 90 * 1000;
          return { items: out, rateLimited: true };
        }
        if (!res.ok) return { items: out, rateLimited: false };
        const html = await res.text();
        const $ = cheerio.load(html);

        $('.result').each((_, el) => {
          const $el = $(el);
          const title = $el.find('.result__title a, a.result__url').first().text().trim();
          const rawHref = $el.find('.result__title a, a.result__url').first().attr('href') || '';
          const snippet = $el.find('.result__snippet').text().trim();
          const targetUrl = this.decodeDdgHref(rawHref);

          if (title && this.isValidOrganicUrl(targetUrl, allowWikipedia)) {
            let source = 'Web';
            try {
              source = new URL(targetUrl).hostname.replace(/^www\./, '');
            } catch {}
            out.push({
              title,
              url: targetUrl,
              snippet: snippet.replace(/<[^>]+>/g, '').trim() || title,
              source,
            });
          }
        });
        return { items: out, rateLimited: false };
      } catch {
        if (attempt === 0) {
          await new Promise(r => setTimeout(r, 250));
          continue;
        }
        this.ddgCooldownUntil = Date.now() + 45 * 1000;
      }
    }
    return { items: out, rateLimited: false };
  }

  private static async queryDuckDuckGoLite(
    query: string,
    allowWikipedia: boolean
  ): Promise<{ items: SearchResultItem[]; rateLimited: boolean }> {
    const out: SearchResultItem[] = [];
    if (Date.now() < this.ddgCooldownUntil) {
      return { items: out, rateLimited: true };
    }
    try {
      const ddgUrl = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;
      const res = await fetch(ddgUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
          'Accept-Language': 'pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7',
        },
        signal: AbortSignal.timeout(4500),
      });
      if (res.status === 202 || res.status === 429 || res.status === 403) {
        this.ddgCooldownUntil = Date.now() + 90 * 1000;
        return { items: out, rateLimited: true };
      }
      if (!res.ok) return { items: out, rateLimited: false };
      const html = await res.text();
      const $ = cheerio.load(html);

      $('a.result-link').each((_, el) => {
        const $el = $(el);
        const title = $el.text().trim();
        const rawHref = $el.attr('href') || '';
        const targetUrl = this.decodeDdgHref(rawHref);
        if (title && this.isValidOrganicUrl(targetUrl, allowWikipedia)) {
          let source = 'Web';
          try {
            source = new URL(targetUrl).hostname.replace(/^www\./, '');
          } catch {}
          out.push({
            title,
            url: targetUrl,
            snippet: title,
            source,
          });
        }
      });
    } catch {
      this.ddgCooldownUntil = Date.now() + 45 * 1000;
    }
    return { items: out, rateLimited: false };
  }

  private static async queryGoogleNewsRss(query: string): Promise<SearchResultItem[]> {
    const out: SearchResultItem[] = [];
    if (Date.now() < this.newsCooldownUntil) {
      return out;
    }
    try {
      const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=pt-PT&gl=PT&ceid=PT:pt-150`;
      const res = await fetch(rssUrl, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36' },
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) {
        this.newsCooldownUntil = Date.now() + 3 * 60 * 1000;
        return out;
      }
      const xml = await res.text();
      const $ = cheerio.load(xml, { xmlMode: true });
      $('item')
        .slice(0, 8)
        .each((_, el) => {
          const title = $(el).find('title').text().trim();
          const sourceUrl = $(el).find('source').attr('url') || '';
          const link = $(el).find('link').text().trim();
          const sourceName = $(el).find('source').text().trim() || 'Web';
          const pubDate = $(el).find('pubDate').text().trim();
          const chosenUrl = sourceUrl.startsWith('http') ? sourceUrl : link;
          if (title && chosenUrl && !chosenUrl.includes('wikipedia.org')) {
            out.push({
              title,
              url: chosenUrl,
              snippet: `${sourceName}${pubDate ? ` (${pubDate.slice(0, 16)})` : ''} — ${title}`,
              source: sourceName,
            });
          }
        });
    } catch {
      this.newsCooldownUntil = Date.now() + 5 * 60 * 1000;
    }
    return out;
  }

  private static async queryWikipedia(query: string, lang: 'pt' | 'en' = 'pt'): Promise<SearchResultItem[]> {
    const out: SearchResultItem[] = [];
    try {
      const wikiSearchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=&format=json&srlimit=4`;
      const res = await fetch(wikiSearchUrl, {
        headers: { 'User-Agent': 'MorphAIBrowser/2.0' },
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const data = (await res.json()) as any;
        for (const hit of (data.query?.search || [])) {
          out.push({
            title: `${hit.title} — Wikipédia`,
            url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(hit.title.replace(/ /g, '_'))}`,
            snippet: String(hit.snippet || hit.title).replace(/<[^>]+>/g, ''),
            source: `${lang}.wikipedia.org`,
          });
        }
      }
    } catch {}
    return out;
  }

  private static extractCompactCoreTerms(extracted: string): string {
    const noiseWords = new Set([
      'melhor', 'melhores', 'abaixo', 'acima', 'menor', 'maior', 'barato', 'baratos',
      'relação', 'relacao', 'qualidade', 'preço', 'preco', 'preços', 'precos',
      'dólares', 'dolares', 'euros', 'reais', 'custo', 'beneficio', 'benefício',
      'opções', 'opcoes', 'várias', 'varias', 'clica', 'opção', 'opcao', 'campos', 'passos', 'aparecem',
    ]);
    const core = extracted
      .split(/\s+/)
      .filter(t => t.length >= 3 && !/^\d+$/.test(t) && !noiseWords.has(t.toLowerCase()));
    return core.slice(0, 3).join(' ') || extracted.split(/\s+/).slice(0, 2).join(' ');
  }

  public static async search(
    query: string,
    options?: { allowWikipedia?: boolean; userGeo?: UserGeoContext }
  ): Promise<SearchResultItem[]> {
    const trimmed = extractEssentialDirective(query.trim());
    if (!trimmed) return [];

    const userGeo = options?.userGeo;
    const encyclopedic = isEncyclopedicQuery(trimmed);
    const allowWikipedia = options?.allowWikipedia !== undefined ? options.allowWikipedia : encyclopedic;

    const extracted = extractSearchKeywords(trimmed);
    const regionalSuffix =
      userGeo && isRegionSensitiveQuery(trimmed) && !encyclopedic ? ` ${userGeo.countryNamePt}` : '';
    const searchQueryText = `${extracted || trimmed}${regionalSuffix}`.trim();

    const cacheKey = `${userGeo?.countryCode || 'XX'}:${allowWikipedia ? 'wiki:' : 'web:'}${searchQueryText.toLowerCase()}`;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.ts < 10 * 60 * 1000 && cached.items.length > 0) {
      return cached.items;
    }

    const shortExtracted = extracted.split(' ').slice(0, 4).join(' ');
    const compactCore = this.extractCompactCoreTerms(extracted);

    const results: SearchResultItem[] = [];
    const seenUrls = new Set<string>();

    const normalizeAccents = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const coreTokens = (compactCore || shortExtracted || extracted)
      .split(/\s+/)
      .map(normalizeAccents)
      .filter(t => t.length >= 4 && !/^\d+$/.test(t));

    const addResult = (item: SearchResultItem) => {
      if (!this.isValidOrganicUrl(item.url, allowWikipedia) || seenUrls.has(item.url)) return;
      if (isParkedDomainContent(item.title, item.snippet)) return;
      if (coreTokens.length > 0) {
        const hay = normalizeAccents(`${item.title} ${item.snippet} ${item.url}`);
        const hasAnyOverlap = coreTokens.some(t => hay.includes(t) || (t.includes('telem') && hay.includes('smartphon')));
        if (!hasAnyOverlap) return;
      }
      seenUrls.add(item.url);
      results.push(item);
    };

    // 1. Known platform or explicit domain match (geo-aware)
    const directPlatform = await resolveDirectPlatformOrDomain(trimmed, false, userGeo);
    if (directPlatform && !encyclopedic) {
      addResult(directPlatform);
    }

    // 2. Live DuckDuckGo HTML search
    const ddg1 = await this.queryDuckDuckGoHtml(searchQueryText, allowWikipedia);
    ddg1.items.forEach(addResult);

    // 2B. Fast Bing HTML search fallback with user country hint
    if (results.length < 3) {
      const bingItems = await this.queryBingHtml(searchQueryText, allowWikipedia, userGeo?.countryCode);
      bingItems.forEach(addResult);
    }

    if (results.length < 3 && compactCore && compactCore !== extracted) {
      const compactRegional = `${compactCore}${regionalSuffix}`.trim();
      const ddgCompact = await this.queryDuckDuckGoHtml(compactRegional, allowWikipedia);
      ddgCompact.items.forEach(addResult);
      if (results.length < 3) {
        const bingCompact = await this.queryBingHtml(compactRegional, allowWikipedia, userGeo?.countryCode);
        bingCompact.forEach(addResult);
      }
    }

    if (results.length < 2) {
      const baseCompact = shortExtracted || compactCore || extracted;
      const normalizedCompact = baseCompact
        .replace(/\b(telem[óo]ve(?:l|is)|celulares?)\b/gi, /\b(galaxy|iphone|xiaomi|redmi)\b/i.test(baseCompact) ? '' : 'Galaxy')
        .replace(/\b(melhor|melhores|rela[çc][ãa]o|qualidade|pre[çc]o|op[çc][õo]es|v[áa]rias|d[óo]lares|euros|reais)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (normalizedCompact && normalizedCompact !== compactCore) {
        const bingNorm = await this.queryBingHtml(`${normalizedCompact}${regionalSuffix}`.trim(), allowWikipedia, userGeo?.countryCode);
        bingNorm.forEach(addResult);
      }
    }

    if (!ddg1.rateLimited && results.length < 3 && shortExtracted && shortExtracted !== extracted) {
      const ddg2 = await this.queryDuckDuckGoLite(`${shortExtracted}${regionalSuffix}`.trim(), allowWikipedia);
      ddg2.items.forEach(addResult);
    }

    // 3. Only probe guessed TLDs (prioritizing regional TLD) as fallback if organic search had 0 results
    if (!directPlatform && !encyclopedic && results.length === 0) {
      const guessedDomain = await resolveDirectPlatformOrDomain(trimmed, true, userGeo);
      if (guessedDomain) addResult(guessedDomain);
    }

    // 4. Real web publisher news/articles fallback
    if (results.length < 2) {
      const newsQuery = `${compactCore || shortExtracted || extracted}${regionalSuffix}`.trim();
      const newsItems = await this.queryGoogleNewsRss(newsQuery);
      newsItems.forEach(addResult);
    }

    // 5. Wikipedia API ONLY when the query is genuinely encyclopedic
    if (allowWikipedia && results.length < 3) {
      const wikiPt = await this.queryWikipedia(compactCore || shortExtracted || extracted, 'pt');
      wikiPt.forEach(addResult);
      if (results.length === 0) {
        const wikiEn = await this.queryWikipedia(compactCore || shortExtracted || extracted, 'en');
        wikiEn.forEach(addResult);
      }
    }

    const finalResults = results.slice(0, 10);
    if (finalResults.length > 0) {
      this.cache.set(cacheKey, { ts: Date.now(), items: finalResults });
    }
    return finalResults;
  }
}

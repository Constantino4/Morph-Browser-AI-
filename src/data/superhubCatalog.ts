import type {
  DepartmentSpec,
  DocumentTemplateId,
  SuperHubCategoryDef,
  SuperHubSectionId,
} from '../types/superhub';

export const SUPERHUB_NAV_CATEGORIES: SuperHubCategoryDef[] = [
  {
    id: 'core',
    label: 'Centro & Visão Geral',
    items: [
      {
        id: 'dashboard',
        label: 'Home / Dashboard',
        shortLabel: 'Início',
        iconKey: 'layoutDashboard',
        keywords: ['inicio', 'home', 'dashboard', 'resumo', 'visao geral'],
        description: 'Painel principal com metas, métricas e atalhos rápidos.',
      },
      {
        id: 'ai_hub',
        label: 'Morph AI Hub',
        shortLabel: 'AI Hub',
        iconKey: 'network',
        keywords: ['hub', 'cerebro', 'orquestrador', 'plano', 'objetivo', 'multiagente'],
        description: 'Cérebro central que interpreta objetivos e coordena apenas os departamentos necessários.',
      },
    ],
  },
  {
    id: 'productivity',
    label: 'Execução & Produtividade',
    items: [
      {
        id: 'personal',
        label: 'Personal Assistant',
        shortLabel: 'Pessoal',
        iconKey: 'calendar',
        keywords: ['pessoal', 'agenda', 'lembretes', 'objetivos', 'organizar', 'semana'],
        description: 'Assistente pessoal com agenda, lembretes, metas e planeamento diário.',
      },
      {
        id: 'tasks',
        label: 'My Tasks',
        shortLabel: 'Tarefas',
        iconKey: 'checkSquare',
        keywords: ['tarefas', 'tasks', 'agendadas', 'execucao', 'lembretes'],
        description: 'Tarefas sincronizadas, trabalhos em segundo plano e agendamentos.',
      },
      {
        id: 'communication',
        label: 'Communication Center',
        shortLabel: 'Comunicação',
        iconKey: 'mail',
        keywords: ['email', 'gmail', 'mensagens', 'respostas', 'comunicacao', 'cartas'],
        description: 'Redação, resumo e resposta de e-mails e mensagens profissionais.',
      },
      {
        id: 'meetings',
        label: 'AI Meeting Assistant',
        shortLabel: 'Reuniões',
        iconKey: 'users',
        keywords: ['reunioes', 'meetings', 'ata', 'transcricao', 'decisoes', 'acoes'],
        description: 'Resumo de reuniões com consentimento, decisões, tarefas e ata formal.',
      },
      {
        id: 'workspace',
        label: 'Workspace',
        shortLabel: 'Workspace',
        iconKey: 'folderKanban',
        keywords: ['workspace', 'projetos', 'notas', 'arquivos', 'cofre'],
        description: 'Projetos unificados ligados a notas, relatórios e tarefas.',
      },
    ],
  },
  {
    id: 'business_finance',
    label: 'Negócios & Finanças',
    items: [
      {
        id: 'business_center',
        label: 'Business Center',
        shortLabel: 'Negócios',
        iconKey: 'briefcase',
        keywords: ['negocios', 'business', 'loja', 'fornecedores', 'concorrentes', 'afiliados', 'leads'],
        description: 'Planos empresariais, pesquisa de mercado, fornecedores e expansão.',
      },
      {
        id: 'shopping',
        label: 'Shopping Intelligence',
        shortLabel: 'Compras',
        iconKey: 'bag',
        keywords: ['compras', 'shopping', 'precos', 'comparar', 'produtos', 'lojas'],
        description: 'Comparação fundamentada de produtos, preços reais e lojas online.',
      },
      {
        id: 'finance',
        label: 'Finance Organizer',
        shortLabel: 'Finanças',
        iconKey: 'wallet',
        keywords: ['financas', 'orcamento', 'despesas', 'receitas', 'poupanca', 'graficos'],
        description: 'Registo manual de receitas e despesas com gráficos e metas de poupança.',
      },
      {
        id: 'reports',
        label: 'Relatórios',
        shortLabel: 'Relatórios',
        iconKey: 'fileSpreadsheet',
        keywords: ['relatorios', 'reports', 'pdf', 'docx', 'csv', 'exportar'],
        description: 'Relatórios profissionais estruturados com exportação PDF, DOCX e CSV.',
      },
    ],
  },
  {
    id: 'creation_web',
    label: 'Criação & Web',
    items: [
      {
        id: 'creator',
        label: 'AI Creator',
        shortLabel: 'Criador',
        iconKey: 'clapperboard',
        keywords: ['criador', 'creator', 'imagem', 'video', 'musica', 'audio', 'roteiro', 'anuncio'],
        description: 'Roteiros, legendas, briefings criativos e geração multimédia quando ativa.',
      },
      {
        id: 'website_builder',
        label: 'Website Builder',
        shortLabel: 'Websites',
        iconKey: 'layout',
        keywords: ['site', 'website', 'landing page', 'loja online', 'portfolio', 'web'],
        description: 'Planeamento estruturado com passagem direta para o Estúdio de Código.',
      },
      {
        id: 'developer_studio',
        label: 'Developer Studio',
        shortLabel: 'Código',
        iconKey: 'code',
        keywords: ['dev', 'developer', 'codigo', 'app', 'api', 'arquitetura', 'jogo'],
        description: 'Especificação técnica e criação real de apps, scripts e jogos no Estúdio.',
      },
      {
        id: 'documents',
        label: 'Document Studio',
        shortLabel: 'Documentos',
        iconKey: 'fileText',
        keywords: ['documentos', 'curriculo', 'cv', 'carta', 'proposta', 'apresentacao', 'pdf', 'docx'],
        description: 'Criação e edição de currículos, propostas, cartas, roteiros e tabelas.',
      },
    ],
  },
  {
    id: 'knowledge_data',
    label: 'Conhecimento & Dados',
    items: [
      {
        id: 'academy',
        label: 'Learning Academy',
        shortLabel: 'Academia',
        iconKey: 'graduation',
        keywords: ['estudo', 'academy', 'cursos', 'tutor', 'exercicios', 'exames', 'idiomas', 'livros'],
        description: 'Tutor IA, planos de estudo, exercícios, preparação de testes e idiomas.',
      },
      {
        id: 'data_intelligence',
        label: 'Data Intelligence',
        shortLabel: 'Dados',
        iconKey: 'barChart',
        keywords: ['dados', 'csv', 'json', 'graficos', 'tabela', 'analise', 'tendencias'],
        description: 'Importação CSV/TSV/JSON com gráficos interativos e conclusões por IA.',
      },
      {
        id: 'vision',
        label: 'AI Vision',
        shortLabel: 'Visão',
        iconKey: 'eye',
        keywords: ['visao', 'imagem', 'ocr', 'foto', 'captura', 'grafico', 'documento'],
        description: 'Leitura multimodal de imagens, documentos digitalizados, capturas e gráficos.',
      },
      {
        id: 'translator',
        label: 'AI Translator',
        shortLabel: 'Tradutor',
        iconKey: 'languages',
        keywords: ['tradutor', 'traduzir', 'idiomas', 'portugues', 'ingles', 'localizacao'],
        description: 'Tradução fiel ao contexto para textos, documentos, mensagens e transcrições.',
      },
      {
        id: 'voice',
        label: 'AI Voice',
        shortLabel: 'Voz',
        iconKey: 'mic',
        keywords: ['voz', 'voice', 'audio', 'falar', 'ditado', 'leitura', 'tts'],
        description: 'Atalho para voz em tempo real, leitura em voz alta e notas de voz.',
      },
    ],
  },
  {
    id: 'life_specialties',
    label: 'Vida & Especialidades',
    items: [
      {
        id: 'travel',
        label: 'Travel Assistant',
        shortLabel: 'Viagens',
        iconKey: 'plane',
        keywords: ['viagens', 'travel', 'voos', 'hoteis', 'roteiro', 'vistos', 'turismo'],
        description: 'Roteiros, alojamento, transporte, estimativas e requisitos de viagem.',
      },
      {
        id: 'career',
        label: 'Career Assistant',
        shortLabel: 'Carreira',
        iconKey: 'compass',
        keywords: ['carreira', 'emprego', 'remoto', 'cv', 'entrevista', 'candidatura', 'freelancer'],
        description: 'Vagas remotas, revisão de CV, cartas de apresentação e treino de entrevista.',
      },
      {
        id: 'health',
        label: 'Health Information',
        shortLabel: 'Saúde',
        iconKey: 'heartPulse',
        keywords: ['saude', 'medico', 'termos', 'consulta', 'bem-estar', 'educativo'],
        description: 'Informação educativa de saúde e preparação de perguntas para o médico.',
      },
      {
        id: 'legal',
        label: 'Legal Information',
        shortLabel: 'Jurídico',
        iconKey: 'scale',
        keywords: ['juridico', 'legal', 'leis', 'contrato', 'jurisdicao', 'advogado'],
        description: 'Conceitos jurídicos por jurisdição, pesquisa de leis públicas e notas de contrato.',
      },
    ],
  },
  {
    id: 'catalog_system',
    label: 'Catálogo & Sistema',
    items: [
      {
        id: 'agents',
        label: 'AI Agents',
        shortLabel: 'Agentes',
        iconKey: 'bot',
        keywords: ['agentes', 'business', 'marketing', 'freelancer', 'research', 'study'],
        description: 'Os 8 agentes especializados e agentes personalizados do ecossistema.',
      },
      {
        id: 'tools',
        label: 'AI Tools',
        shortLabel: 'Ferramentas',
        iconKey: 'wrench',
        keywords: ['ferramentas', 'tools', 'biblioteca', '25'],
        description: 'Biblioteca completa de 25 ferramentas profissionais especializadas.',
      },
      {
        id: 'marketplace',
        label: 'AI Marketplace',
        shortLabel: 'Marketplace',
        iconKey: 'store',
        keywords: ['marketplace', 'instalar', 'catalogo', 'novo agente'],
        description: 'Ativação e criação de agentes personalizados.',
      },
      {
        id: 'workflows',
        label: 'AI Workflows',
        shortLabel: 'Workflows',
        iconKey: 'gitBranch',
        keywords: ['workflows', 'fluxos', 'automacao', 'sequencia'],
        description: 'Sequências reutilizáveis passo a passo entre agentes e ferramentas.',
      },
      {
        id: 'memory',
        label: 'AI Memory',
        shortLabel: 'Memória',
        iconKey: 'brain',
        keywords: ['memoria', 'preferencias', 'contexto', 'historico'],
        description: 'Preferências autorizadas, metas e histórico de execuções.',
      },
    ],
  },
];

export const ALL_SUPERHUB_NAV_ITEMS = SUPERHUB_NAV_CATEGORIES.flatMap((c) => c.items);

export function getSuperHubNavLabel(id: SuperHubSectionId): string {
  return ALL_SUPERHUB_NAV_ITEMS.find((item) => item.id === id)?.label || id;
}

export const HUB_EXAMPLE_GOALS = [
  {
    title: 'Abrir uma loja online',
    prompt:
      'Quero abrir uma loja online de acessórios para telemóveis, mas ainda não tenho fornecedores nem uma estratégia de lançamento.',
  },
  {
    title: 'Criar vídeo publicitário',
    prompt:
      'Quero criar um vídeo publicitário curto para divulgar a minha empresa nas redes sociais com roteiro, tendências e estratégia.',
  },
  {
    title: 'Encontrar trabalho remoto',
    prompt:
      'Quero encontrar trabalho remoto que não exija experiência, melhorar o meu currículo e preparar candidaturas reais.',
  },
  {
    title: 'Planeamento de viagem',
    prompt:
      'Quero organizar uma viagem de 7 dias de Moçambique para Portugal com estimativa de orçamento, roteiro e requisitos de visto.',
  },
];

export const DEPARTMENT_SPECS: Record<string, DepartmentSpec> = {
  business_center: {
    id: 'business_center',
    name: 'Business Center',
    tagline: 'Planeamento empresarial, mercado, fornecedores, afiliados e expansão.',
    description:
      'Estruture planos de negócio, identifique produtos viáveis, compare fornecedores reais e analise concorrentes para negócios físicos, digitais, e-commerce ou serviços.',
    iconKey: 'briefcase',
    requiresWebGrounding: true,
    quickExamples: [
      'Plano de negócio para micro-loja online de acessórios tecnológicos em Moçambique',
      'Fornecedores confiáveis de embalagens sustentáveis com envio internacional',
      'Análise de concorrentes e oportunidades para serviços de marketing digital B2B',
    ],
    modes: [
      {
        id: 'business_plan',
        label: 'Plano de Negócio',
        description: 'Modelo de negócio, público, custos, canais e plano de lançamento.',
        defaultPrompt: 'Elabora um plano de negócio realista e acionável.',
        fields: [
          { key: 'idea', label: 'Ideia ou empresa', type: 'text', required: true, placeholder: 'Ex.: Loja online de acessórios para telemóvel' },
          { key: 'businessType', label: 'Tipo de negócio', type: 'select', placeholder: '', options: ['E-commerce', 'Serviços', 'Negócio físico', 'Produto digital', 'Afiliados'] },
          { key: 'market', label: 'Mercado / país alvo', type: 'text', placeholder: 'Ex.: Moçambique, Portugal ou Brasil' },
          { key: 'budget', label: 'Orçamento estimado (opcional)', type: 'text', placeholder: 'Ex.: 500 USD / 30 000 MZN' },
        ],
      },
      {
        id: 'suppliers',
        label: 'Fornecedores & Produtos',
        description: 'Pesquisa fundamentada de produtos, margens e fornecedores reais.',
        defaultPrompt: 'Identifica produtos promissores e fornecedores reais com links verificáveis.',
        fields: [
          { key: 'product', label: 'Produto ou nicho', type: 'text', required: true, placeholder: 'Ex.: Capas magnéticas e carregadores rápidos' },
          { key: 'region', label: 'Região de compra / entrega', type: 'text', placeholder: 'Ex.: China -> Moçambique ou Europa' },
          { key: 'volume', label: 'Volume inicial', type: 'text', placeholder: 'Ex.: 50 a 200 unidades' },
        ],
      },
      {
        id: 'competitors_leads',
        label: 'Concorrentes & Leads',
        description: 'Mapeamento de concorrência, posicionamento e potenciais parceiros.',
        defaultPrompt: 'Compara concorrentes reais, diferenciais e oportunidades de prospeção.',
        fields: [
          { key: 'sector', label: 'Setor / nicho', type: 'text', required: true, placeholder: 'Ex.: Agências de social media em Maputo' },
          { key: 'competitors', label: 'Concorrentes ou URLs (opcional)', type: 'textarea', placeholder: 'Cole nomes ou links para comparar' },
        ],
      },
    ],
  },
  academy: {
    id: 'academy',
    name: 'Learning Academy',
    tagline: 'Tutor IA, planos de estudo, exercícios, idiomas e preparação para exames.',
    description:
      'Aprenda qualquer matéria ao seu ritmo com explicações claras, cursos personalizados, quizzes práticos, resumos de livros e apoio a idiomas.',
    iconKey: 'graduation',
    requiresWebGrounding: true,
    quickExamples: [
      'Plano de 4 semanas para aprender JavaScript do zero com exercícios',
      'Explicação simples de juros compostos com 5 problemas resolvidos',
      'Resumo estruturado e ideias-chave do livro Hábitos Atómicos',
    ],
    modes: [
      {
        id: 'tutor',
        label: 'Tutor IA & Explicação',
        description: 'Explica qualquer conceito adaptado ao nível do estudante.',
        defaultPrompt: 'Explica de forma clara com exemplos práticos e exercícios de revisão.',
        fields: [
          { key: 'topic', label: 'Matéria ou tema', type: 'text', required: true, placeholder: 'Ex.: Equações diferenciais, História de África, SQL' },
          { key: 'level', label: 'Nível atual', type: 'select', placeholder: '', options: ['Iniciante', 'Intermédio', 'Avançado', 'Preparação para exame'] },
          { key: 'doubts', label: 'Dúvida específica (opcional)', type: 'textarea', placeholder: 'O que está mais difícil de compreender?' },
        ],
      },
      {
        id: 'quiz',
        label: 'Exercícios & Testes',
        description: 'Gera perguntas, teste prático e gabarito comentado.',
        defaultPrompt: 'Cria um quiz prático com soluções comentadas no final.',
        fields: [
          { key: 'subject', label: 'Disciplina ou tópico', type: 'text', required: true, placeholder: 'Ex.: Gramática inglesa B2 ou Redes de computadores' },
          { key: 'count', label: 'Formato / quantidade', type: 'select', placeholder: '', options: ['5 perguntas rápidas', '10 perguntas variadas', 'Simulado com dissertação'] },
        ],
      },
      {
        id: 'course_plan',
        label: 'Plano / Curso / Livro',
        description: 'Estrutura um plano de estudo semanal ou resume um livro/curso.',
        defaultPrompt: 'Cria um plano de aprendizagem estruturado com recursos gratuitos reais.',
        fields: [
          { key: 'goal', label: 'Objetivo ou livro', type: 'text', required: true, placeholder: 'Ex.: Inglês profissional em 60 dias ou livro O Investidor Inteligente' },
          { key: 'time', label: 'Tempo disponível por semana', type: 'text', placeholder: 'Ex.: 5 horas por semana' },
        ],
      },
    ],
  },
  shopping: {
    id: 'shopping',
    name: 'Shopping Intelligence',
    tagline: 'Comparação fundamentada de produtos, lojas e preços reais.',
    description:
      'Compare especificações, vantagens, limitações e links reais de compra antes de decidir. Nenhum preço ou link é inventado.',
    iconKey: 'bag',
    requiresWebGrounding: true,
    disclaimer:
      'Os preços, stock e condições de envio alteram-se com frequência nos sites externos. Confirme sempre o valor final na loja antes de comprar.',
    quickExamples: [
      'Melhores portáteis até 600 USD para programação e estudos em 2026',
      'Comparar auscultadores sem fios até 100 EUR com cancelamento de ruído',
      'Lista de compras económica para montar um home office ergonómico',
    ],
    modes: [
      {
        id: 'compare',
        label: 'Comparar Produtos',
        description: 'Pesquisa modelos reais, preços observados e prós/contras.',
        defaultPrompt: 'Pesquisa opções reais disponíveis atualmente, compara especificações e inclui apenas links e preços verificados.',
        fields: [
          { key: 'query', label: 'Produto ou categoria', type: 'text', required: true, placeholder: 'Ex.: Smartphone 5G até 300 USD com boa bateria' },
          { key: 'country', label: 'País / loja preferencial', type: 'text', placeholder: 'Ex.: Portugal, Europa, Amazon, Moçambique' },
          { key: 'criteria', label: 'Prioridades', type: 'textarea', placeholder: 'Ex.: Durabilidade, garantia, bateria, câmera' },
        ],
      },
      {
        id: 'shopping_list',
        label: 'Lista de Compras Inteligente',
        description: 'Organiza itens essenciais, alternativas económicas e prioridades.',
        defaultPrompt: 'Organiza uma lista de compras clara com prioridades e faixas de preço reais pesquisadas.',
        fields: [
          { key: 'occasion', label: 'Objetivo da compra', type: 'text', required: true, placeholder: 'Ex.: Montar estúdio de gravação de vídeos para YouTube' },
          { key: 'budget', label: 'Orçamento máximo', type: 'text', placeholder: 'Ex.: 400 USD' },
        ],
      },
    ],
  },
  travel: {
    id: 'travel',
    name: 'Travel Assistant',
    tagline: 'Roteiros, transporte, alojamento, orçamentos e requisitos de visto.',
    description:
      'Organize viagens pessoais ou de trabalho com itinerários realistas, estimativas separadas de custos e links para fontes oficiais de vistos e requisitos.',
    iconKey: 'plane',
    requiresWebGrounding: true,
    disclaimer:
      'Requisitos de visto, vacinas e preços de voos podem mudar sem aviso. Valide sempre em consulados, embaixadas e companhias oficiais.',
    quickExamples: [
      'Viagem de 7 dias de Moçambique para Portugal com roteiro Lisboa e Porto',
      'Fim de semana económico em Lisboa com transporte público e museus gratuitos',
      'Checklist documental e vistos de turismo para entrar no Espaço Schengen',
    ],
    modes: [
      {
        id: 'itinerary',
        label: 'Roteiro & Orçamento',
        description: 'Cria itinerário dia a dia, transporte, estadia e estimativa de gastos.',
        defaultPrompt: 'Monta um roteiro realista com estimativa clara de despesas e dicas práticas.',
        fields: [
          { key: 'origin', label: 'Origem', type: 'text', placeholder: 'Ex.: Maputo, Moçambique' },
          { key: 'destination', label: 'Destino', type: 'text', required: true, placeholder: 'Ex.: Lisboa e Porto, Portugal' },
          { key: 'duration', label: 'Duração / datas', type: 'text', placeholder: 'Ex.: 7 dias em setembro' },
          { key: 'style', label: 'Estilo & orçamento', type: 'select', placeholder: '', options: ['Económico', 'Equilibrado', 'Confortável', 'Negócios'] },
        ],
      },
      {
        id: 'visa_docs',
        label: 'Vistos & Requisitos',
        description: 'Pesquisa regras oficiais de entrada, documentos e prazos.',
        defaultPrompt: 'Pesquisa requisitos oficiais de entrada, documentos e vistos com links de fontes oficiais.',
        fields: [
          { key: 'passport', label: 'Nacionalidade do passaporte', type: 'text', required: true, placeholder: 'Ex.: Moçambicana' },
          { key: 'destination', label: 'País de destino', type: 'text', required: true, placeholder: 'Ex.: Portugal (Espaço Schengen)' },
          { key: 'purpose', label: 'Motivo da viagem', type: 'select', placeholder: '', options: ['Turismo', 'Estudos', 'Trabalho', 'Negócios', 'Trânsito'] },
        ],
      },
    ],
  },
  communication: {
    id: 'communication',
    name: 'Communication Center',
    tagline: 'Redação, resposta e resumo de e-mails e mensagens profissionais.',
    description:
      'Prepare e-mails claros, respostas diplomáticas, mensagens comerciais e resumos de longas conversas. Se ligar o Google Workspace, aceda também ao Gmail real.',
    iconKey: 'mail',
    requiresWebGrounding: false,
    quickExamples: [
      'E-mail formal a solicitar orçamento a um fornecedor internacional',
      'Resposta profissional e educada a pedir extensão de prazo num projeto',
      'Mensagem curta de seguimento para cliente após envio de proposta',
    ],
    modes: [
      {
        id: 'draft_email',
        label: 'Redigir E-mail / Mensagem',
        description: 'Cria assunto, corpo objetivo e variação curta ou formal.',
        defaultPrompt: 'Redige uma comunicação clara, natural e profissional pronta a enviar.',
        fields: [
          { key: 'recipient', label: 'Destinatário / relação', type: 'text', placeholder: 'Ex.: Gestor comercial, recrutador, cliente' },
          { key: 'objective', label: 'Objetivo da mensagem', type: 'textarea', required: true, placeholder: 'O que pretende comunicar ou pedir?' },
          { key: 'tone', label: 'Tom', type: 'select', placeholder: '', options: ['Profissional e direto', 'Formal', 'Cordial e próximo', 'Persuasivo comercial', 'Firme e diplomático'] },
        ],
      },
      {
        id: 'summarize_reply',
        label: 'Resumir & Responder',
        description: 'Resume mensagens longas e sugere resposta adequada.',
        defaultPrompt: 'Resume os pontos essenciais da mensagem recebida e propõe uma resposta pronta.',
        fields: [
          { key: 'incoming', label: 'Texto / e-mail recebido', type: 'textarea', required: true, placeholder: 'Cole aqui a conversa ou e-mail recebido' },
          { key: 'goal', label: 'Como pretende responder?', type: 'text', placeholder: 'Ex.: Aceitar com condição de prazo até sexta-feira' },
        ],
      },
    ],
  },
  career: {
    id: 'career',
    name: 'Career Assistant',
    tagline: 'Trabalho remoto, análise de CV, cartas de apresentação e entrevistas.',
    description:
      'Encontre oportunidades reais de emprego e freelancing, detete lacunas de competências, melhore o currículo e pratique perguntas de entrevista.',
    iconKey: 'compass',
    requiresWebGrounding: true,
    quickExamples: [
      'Plataformas e vagas remotas reais para apoio ao cliente sem experiência prévia',
      'Perguntas difíceis de entrevista para assistente virtual e como responder',
      'Análise de lacunas para passar de vendas presenciais para vendas remotas',
    ],
    modes: [
      {
        id: 'remote_jobs',
        label: 'Pesquisar Emprego / Remoto',
        description: 'Identifica vagas, requisitos e plataformas confiáveis.',
        defaultPrompt: 'Pesquisa oportunidades reais e plataformas confiáveis de trabalho remoto com links verificáveis.',
        fields: [
          { key: 'role', label: 'Área ou cargo desejado', type: 'text', required: true, placeholder: 'Ex.: Apoio ao cliente, design, programação, assistente virtual' },
          { key: 'experience', label: 'Nível de experiência', type: 'select', placeholder: '', options: ['Sem experiência / entrada', 'Júnior (1–2 anos)', 'Pleno', 'Sénior', 'Freelancer'] },
          { key: 'languages', label: 'Idiomas', type: 'text', placeholder: 'Ex.: Português fluente, Inglês intermédio' },
        ],
      },
      {
        id: 'cv_cover',
        label: 'Melhorar CV & Carta',
        description: 'Revisa pontos fortes, palavras-chave e cria carta direcionada.',
        defaultPrompt: 'Analisa o perfil fornecido, sugere melhorias concretas no CV e escreve uma carta de apresentação personalizada.',
        fields: [
          { key: 'profile', label: 'Resumo do CV / experiência atual', type: 'textarea', required: true, placeholder: 'Cole o texto do seu CV ou experiência' },
          { key: 'targetJob', label: 'Vaga ou área alvo', type: 'text', required: true, placeholder: 'Ex.: Coordenador de suporte remoto' },
        ],
      },
      {
        id: 'interview',
        label: 'Preparar Entrevista',
        description: 'Perguntas prováveis, respostas estruturadas e dúvidas para o recrutador.',
        defaultPrompt: 'Prepara um guião completo de entrevista com perguntas prováveis e estrutura de resposta.',
        fields: [
          { key: 'role', label: 'Cargo e empresa (opcional)', type: 'text', required: true, placeholder: 'Ex.: Analista júnior numa fintech' },
          { key: 'weakness', label: 'Pontos onde sente mais receio', type: 'textarea', placeholder: 'Ex.: Pouca experiência formal, inglês falado' },
        ],
      },
    ],
  },
  health: {
    id: 'health',
    name: 'Health Information',
    tagline: 'Informação educativa, termos médicos e preparação de consultas.',
    description:
      'Compreenda conceitos de saúde, hábitos preventivos e terminologia clínica em linguagem acessível, e prepare perguntas objetivas para levar ao profissional de saúde.',
    iconKey: 'heartPulse',
    requiresWebGrounding: true,
    disclaimer:
      'Aviso educativo: esta ferramenta fornece apenas informação geral de saúde. Não realiza diagnósticos, não prescreve medicamentos nem substitui a avaliação de um médico ou profissional qualificado. Em caso de urgência, procure assistência médica imediata.',
    quickExamples: [
      'O que significa hemoglobina glicada (HbA1c) e que perguntas fazer ao médico',
      'Hábitos comprovados para melhorar a qualidade do sono',
      'Explicação simples da diferença entre colesterol LDL e HDL',
    ],
    modes: [
      {
        id: 'concept',
        label: 'Explicar Termo ou Conceito',
        description: 'Traduz linguagem clínica para explicação clara e baseada em fontes.',
        defaultPrompt: 'Explica de forma educativa com base em fontes médicas confiáveis e inclui um lembrete claro de consulta médica.',
        fields: [
          { key: 'topic', label: 'Termo médico, exame ou tema', type: 'text', required: true, placeholder: 'Ex.: Tensão arterial, ferritina, apneia do sono' },
          { key: 'context', label: 'Contexto (opcional)', type: 'textarea', placeholder: 'O que pretende compreender melhor?' },
        ],
      },
      {
        id: 'consult_prep',
        label: 'Preparar Consulta',
        description: 'Lista perguntas úteis e informações relevantes para levar ao médico.',
        defaultPrompt: 'Prepara uma lista prática de perguntas e registos úteis para levar à consulta médica (sem diagnosticar).',
        fields: [
          { key: 'reason', label: 'Motivo da consulta / especialidade', type: 'text', required: true, placeholder: 'Ex.: Consulta de rotina ou cardiologia' },
          { key: 'notes', label: 'Questões que quer esclarecer', type: 'textarea', placeholder: 'Ex.: Sono irregular, dúvidas sobre exames' },
        ],
      },
    ],
  },
  legal: {
    id: 'legal',
    name: 'Legal Information',
    tagline: 'Conceitos jurídicos por jurisdição, pesquisa de leis públicas e notas de contrato.',
    description:
      'Pesquise legislação pública, compreenda cláusulas frequentes e prepare questões estruturadas antes de consultar um advogado na sua jurisdição.',
    iconKey: 'scale',
    requiresWebGrounding: true,
    requiresJurisdiction: true,
    disclaimer:
      'Aviso informativo: o conteúdo gerado não constitui parecer jurídico nem substitui o acompanhamento de um advogado inscrito na ordem profissional da jurisdição aplicável. Indique sempre o país correto e valide as fontes oficiais.',
    quickExamples: [
      'Cláusulas essenciais num contrato de prestação de serviços freelancer em Portugal',
      'Passos gerais para registar uma empresa em Moçambique (fontes oficiais)',
      'Direitos gerais do consumidor em compras online na União Europeia',
    ],
    modes: [
      {
        id: 'legislation',
        label: 'Conceitos & Legislação',
        description: 'Pesquisa leis públicas e conceitos básicos para o país indicado.',
        defaultPrompt: 'Pesquisa conceitos jurídicos e legislação pública aplicável à jurisdição indicada, citando fontes oficiais verificáveis.',
        fields: [
          { key: 'jurisdiction', label: 'Jurisdição / país', type: 'text', required: true, placeholder: 'Ex.: Moçambique, Portugal, Brasil' },
          { key: 'topic', label: 'Tema jurídico', type: 'text', required: true, placeholder: 'Ex.: Direitos laborais, registo de marca, arrendamento' },
          { key: 'question', label: 'Pergunta objetiva', type: 'textarea', placeholder: 'Descreva o contexto geral (sem dados privados sensíveis)' },
        ],
      },
      {
        id: 'contract_notes',
        label: 'Rever Notas de Contrato',
        description: 'Aponta riscos comuns, cláusulas em falta e perguntas para o advogado.',
        defaultPrompt: 'Analisa as cláusulas fornecidas à luz da jurisdição indicada, destaca pontos de atenção e sugere perguntas para um advogado.',
        fields: [
          { key: 'jurisdiction', label: 'Jurisdição / país', type: 'text', required: true, placeholder: 'Ex.: Portugal' },
          { key: 'excerpt', label: 'Excerto ou tipo de contrato', type: 'textarea', required: true, placeholder: 'Cole o texto (remova dados pessoais ou confidenciais)' },
        ],
      },
    ],
  },
};

export const DOCUMENT_TEMPLATES: Array<{
  id: DocumentTemplateId;
  label: string;
  description: string;
  placeholder: string;
}> = [
  {
    id: 'cv',
    label: 'Currículo (CV)',
    description: 'Estrutura profissional clara com resumo, experiência, competências e formação.',
    placeholder: 'Ex.: Nome, cargo pretendido, experiências principais, formação, idiomas e contactos.',
  },
  {
    id: 'proposal',
    label: 'Proposta Comercial',
    description: 'Contexto do cliente, solução, cronograma, investimento e próximos passos.',
    placeholder: 'Ex.: Proposta de gestão de redes sociais por 3 meses para clínica odontológica.',
  },
  {
    id: 'letter',
    label: 'Carta Formal / Apresentação',
    description: 'Carta pronta para candidaturas, pedidos oficiais ou parcerias.',
    placeholder: 'Ex.: Carta de apresentação para vaga remota de apoio ao cliente.',
  },
  {
    id: 'report',
    label: 'Relatório Estruturado',
    description: 'Resumo executivo, análise por secções, conclusões e recomendações.',
    placeholder: 'Ex.: Relatório trimestral de vendas e tendências de atendimento.',
  },
  {
    id: 'script',
    label: 'Roteiro (Vídeo / Áudio)',
    description: 'Gancho inicial, cenas/blocos, locução, texto no ecrã e chamada para ação.',
    placeholder: 'Ex.: Roteiro de 45 segundos para anúncio de loja online no Instagram Reels.',
  },
  {
    id: 'presentation',
    label: 'Apresentação (Slides)',
    description: 'Tópicos por slide prontos para passar para PowerPoint ou Google Slides.',
    placeholder: 'Ex.: Pitch deck de 8 slides para startup de entregas urbanas.',
  },
  {
    id: 'table',
    label: 'Tabela / Matriz',
    description: 'Quadro estruturado pronto para exportação CSV, PDF ou DOCX.',
    placeholder: 'Ex.: Tabela comparativa de 5 ferramentas de email marketing com planos e prós/contras.',
  },
];

export const TRANSLATOR_LANGUAGES = [
  'Auto-detetar',
  'Português (PT)',
  'Português (BR)',
  'English',
  'Español',
  'Français',
  'Deutsch',
  'Italiano',
  'Nederlands',
  'العربية',
  '中文 (简体)',
  '日本語',
  'Kiswahili',
];

export const FINANCE_CATEGORIES = {
  income: ['Salário', 'Freelance', 'Vendas', 'Consultoria', 'Investimentos', 'Outros rendimentos'],
  expense: [
    'Habitação',
    'Alimentação',
    'Transporte',
    'Saúde',
    'Educação',
    'Subscrições & Software',
    'Marketing & Negócio',
    'Lazer',
    'Outros',
  ],
};

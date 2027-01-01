/**
 * Pure intent & Portuguese typo-tolerant action/auth routing helpers.
 * Keeps conversational chat strictly separate from actionable browser/login/signup commands
 * (including short follow-ups like "Fassa isso vc" or "Fassa login com o Google, não por email").
 */

export function normalizeActionText(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/e-mail/g, 'email')
    .replace(/[!?.,;:…"'()[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    // Common Portuguese typos / informal spellings
    .replace(/\bfass[ao]\b/g, 'faca')
    .replace(/\bcomess[ea]\b/g, 'comece')
    .replace(/\bcomec[ae]\s+a\b/g, 'comece a')
    .replace(/\bli\s+nks\b/g, 'links')
    .replace(/\bliks\b/g, 'links')
    .replace(/\blinke\b/g, 'link')
    .replace(/\bsensao\b/g, 'sessao')
    .replace(/\bsesao\b/g, 'sessao')
    .replace(/\bsencao\b/g, 'sessao')
    .replace(/\bcomicao\b/g, 'comissao')
    .replace(/\bamazon\s*\.?\s*br\b/g, 'amazon brasil')
    .replace(/\bvc\b/g, 'voce')
    .replace(/\btu\b/g, 'voce')
    .replace(/\bloguin\b/g, 'login')
    .replace(/\bgoo+gle\b/g, 'google')
    .replace(/\bclik[ae]\b/g, 'clica')
    .replace(/\bcliqu[ea]\b/g, 'clica')
    .replace(/\bcrea\b/g, 'cria')
    .replace(/\bcarrege\b/g, 'carrega')
    .replace(/\bregist[ae]r\b/g, 'registrar')
    .replace(/\bcadast[ae]r\b/g, 'cadastrar')
    .replace(/\bsign\s+in\b/g, 'signin')
    .replace(/\bsign\s+up\b/g, 'signup')
    .replace(/\blog\s+in\b/g, 'login')
    .replace(/\bpor\s+favor\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isEducationalAuthQuestion(text: string): boolean {
  const norm = normalizeActionText(text);
  return /^(?:o\s+que\s+e|como\s+funciona|explica|explique|me\s+explica|qual\s+a\s+diferenca|porque|por\s+que|e\s+seguro|vale\s+a\s+pena|como\s+proteger|como\s+defender|como\s+posso\s+aprender|tutorial\s+de)\b/i.test(
    norm
  );
}

export function isGoogleAuthChoice(text: string): boolean {
  const norm = normalizeActionText(text);
  if (isEducationalAuthQuestion(text)) return false;
  return (
    /\b(?:com\s+o?\s*google|usa\s+o?\s*google|usar\s+o?\s*google|via\s+google|pelo\s+google|entrar\s+com\s+o?\s*google|continuar\s+com\s+o?\s*google|login\s+com\s+o?\s*google|faca\s+login\s+com\s+o?\s*google|faz\s+login\s+com\s+o?\s*google|fazer\s+login\s+com\s+o?\s*google|google\s+sso|oauth\s+google|nao\s+por\s+email|sem\s+email|nao\s+use\s+email|nao\s+usar\s+email)\b/i.test(
      norm
    )
  );
}

export function hasAuthActionDirective(text: string): boolean {
  const norm = normalizeActionText(text);
  if (!norm || isEducationalAuthQuestion(text)) return false;
  if (isGoogleAuthChoice(text)) return true;
  return /\b(?:faca\s+login|faz\s+login|fazer\s+login|comece\s+a\s+fazer\s+o?\s*login|login\s+n[ao]|entrar\s+n[ao]|entra\s+n[ao]|entra\s+com|entrar\s+com|inicia(?:r)?\s+sessao|aceder\s+a\s+conta|acessar\s+a\s+conta|signin|signup|faca\s+conta|faz\s+conta|cria(?:r|e)?\s+(?:uma\s+)?conta|faca\s+(?:uma\s+)?conta|faz\s+(?:uma\s+)?conta|fazer\s+(?:uma\s+)?conta|abrir\s+(?:uma\s+)?conta|nova\s+conta|registrar(?:\s+me)?|cadastrar(?:\s+me)?|faca\s+o?\s*registo|faz\s+o?\s*registo|faca\s+o?\s*registro|faz\s+o?\s*registro|faca\s+o?\s*cadastro|faz\s+o?\s*cadastro|cria(?:r|e)?\s+o?\s*meu\s+cadastro|inicia(?:r)?\s+com|continuar\s+com)\b/i.test(
    norm
  );
}

export function hasDownloadActionDirective(text: string): boolean {
  const norm = normalizeActionText(text);
  if (!norm || isEducationalAuthQuestion(text)) return false;
  return /\b(?:baixa(?:r)?|descarrega(?:r)?|transferir|faz(?:er)?\s+(?:o\s+)?download|faca\s+(?:o\s+)?download|download\s+(?:d[aoe]|desse|dessa|disso|do|da)|salva(?:r)?\s+(?:esse|essa|este|esta|o|a)\s+(?:ficheiro|arquivo|pdf|imagem|foto|video|documento|planilha|relatorio|fatura|contrato|ebook|audio))\b/i.test(
    norm
  );
}

export function hasLoggedInFollowUpOrLinkDirective(text: string): boolean {
  const norm = normalizeActionText(text);
  if (!norm || isEducationalAuthQuestion(text)) return false;
  return /\b(?:ja\s+iniciei\s+(?:a\s+)?sessao|ja\s+fiz\s+login|ja\s+entrei|estou\s+logad[oa]|sessao\s+iniciada|que\s+veres|o\s+que\s+ves|o\s+que\s+aparece|sugere(?:\s+me)?\s+(?:alguns\s+)?produtos|sugerir\s+(?:alguns\s+)?produtos|mostra(?:\s+me)?\s+(?:os\s+)?produtos|voce\s+gera\s+links?|gera(?:r)?\s+(?:o\s+|os\s+)?links?|pega(?:r)?\s+(?:o\s+|os\s+)?links?|tira(?:r)?\s+(?:o\s+|os\s+)?links?|obter\s+(?:o\s+|os\s+)?links?|copia(?:r)?\s+(?:o\s+|os\s+)?links?|link\s+de\s+afiliado|links\s+de\s+afiliado|link\s+do\s+produto|link\s+de\s+produto|links?\s+da\s+amazon|sitestripe|amzn\s*\.?\s*to)\b/i.test(
    norm
  );
}

export function hasNavigationOrExtractionDirective(text: string): boolean {
  const norm = normalizeActionText(text);
  if (!norm || isEducationalAuthQuestion(text)) return false;
  // Exclude internal UI control words handled separately
  if (/^(?:abre|abra|abrir|vai|va)\s+(?:o|a|as|os)?\s*(?:definicoes|configuracoes|seguranca|privacidade|cofre|notas|estudio|mapa|alertas|tema|barra)\b/i.test(norm)) {
    return false;
  }
  return (
    /https?:\/\/[^\s]+/i.test(text || '') ||
    /\b(?:abra|abre|abrir|acede|aceda|aceder|acessa|acessar|visita|visite|va\s+n[ao]|vai\s+n[ao]|vai\s+ao|va\s+ao|vai\s+para(?:\s+o|\s+a)?|va\s+para(?:\s+o|\s+a)?|entra\s+n[ao]|entre\s+n[ao]|entrar\s+n[ao])\s+[a-z0-9]/i.test(
      norm
    ) ||
    /\b(?:procure|procura|busca|busque|pesquisa|pesquise)\s+.{2,60}\s+(?:n[ao]|no\s+site\s+d[ao])\s+[a-z0-9]/i.test(
      norm
    ) ||
    /\b(?:procura|procure|pesquisa|pesquise|busca|busque)\s+(?:ai|la|na\s+internet|na\s+web|no\s+navegador|no\s+google)\b/i.test(
      norm
    ) ||
    /\b(?:faz(?:er)?|faca)\s+(?:uma\s+)?(?:pesquisa|busca)\b/i.test(norm) ||
    /\b(?:ve|ver|olha|verifica|confirma)\s+(?:na\s+internet|na\s+web|no\s+navegador|no\s+site)\b/i.test(norm) ||
    /\b(?:abra\s+(?:entao\s+)?(?:essa|esta|a)\s+(?:aba|pagina)|abre\s+(?:entao\s+)?(?:essa|esta|a)\s+(?:aba|pagina)|me\s+(?:de|da|mande|traga|trabalho)\s+os\s+links|links\s+de\s+divulgacao|links\s+de\s+afiliado|mais\s+vendidos\s+n[ao]\s+amazon)\b/i.test(
      norm
    )
  );
}

export function hasButtonOrFormActionDirective(text: string): boolean {
  const norm = normalizeActionText(text);
  if (!norm || isEducationalAuthQuestion(text)) return false;
  return /\b(?:clica\s+(?:no|na|nesse|nessa|nisso|em|aqui|la|ai|por\s+mim)|carrega\s+(?:no|na|nesse|nessa|nisso|em|aqui|la|ai|por\s+mim)|aperta\s+(?:no|na|nesse|nessa|em)|pressiona\s+(?:no|na|o|a)|seleciona\s+(?:o|a|esse|essa)|escolhe\s+(?:o|a|esse|essa)|preenche\s+(?:o|a|esse|essa|isso|os|as|meu|minha)|preencher\s+(?:o|a|isso|formulario)|envia\s+(?:o\s+formulario|isso)|submete\s+(?:o\s+formulario|isso)|aceita\s+(?:os\s+cookies|os\s+termos))\b/i.test(
    norm
  );
}

export function isShortFollowUpExecutionCommand(text: string): boolean {
  const norm = normalizeActionText(text);
  if (!norm) return false;
  return /^(?:(?:sim|ok|vai|pode|claro|certo|por\s+favor)\s+)?(?:sim|ok|vai|pode|claro|certo|avanca|prossegue|autorizacao|autorizo|podes?\s+avancar|pode\s+avancar|amazon\s+brasil|amazon\s+es|amazon\s+com|os\s+mais\s+vendidos|mais\s+vendidos|de\s+me\s+os\s+links|me\s+de\s+os\s+links|abre\s+ai|abre\s+la|abra\s+essa\s+aba|faca\s+isso(?:\s+voce|\s+por\s+mim|\s+ai|\s+agora|\s+mesmo)?|faz\s+isso(?:\s+voce|\s+por\s+mim|\s+ai|\s+agora|\s+mesmo)?|faca\s+voce(?:\s+mesmo)?|faz\s+voce(?:\s+mesmo)?|faca\s+por\s+mim|faz\s+por\s+mim|pode\s+fazer(?:\s+isso)?(?:\s+voce)?|pode\s+abrir|pode\s+clicar(?:\s+nisso|\s+nele|\s+ai)?|pode\s+entrar|pode\s+continuar|pode\s+prosseguir|clica\s+ai|clica\s+nele|clica\s+nisso|carrega\s+ai|carrega\s+nele|carrega\s+nisso|continua(?:\s+ai|\s+isso)?|executa(?:\s+isso)?|tenta\s+de\s+novo|tenta\s+novamente|tenta\s+outra\s+vez|tenta\s+fazer(?:\s+isso)?|com\s+o?\s*google|usa\s+o?\s*google|usar\s+o?\s*google|nao\s+por\s+email|sem\s+email|escolhe\s+google|vai\s+pelo\s+google|entrar\s+com\s+o?\s*google|continuar\s+com\s+o?\s*google|faca\s+login|faz\s+login|fazer\s+login|entra\s+ai|entra\s+logo|cria\s+a\s+conta|cria\s+conta|faca\s+a\s+conta|faz\s+a\s+conta|o\s+primeiro|o\s+segundo|o\s+terceiro|esse\s+mesmo|essa\s+mesma)$/i.test(
    norm
  );
}

/**
 * Detects short topical replies (e.g., "Produtos de cozinha", "Eletronicos", "Air Fryer")
 * directly answering the assistant's previous browser/platform prompt or offer.
 */
export function isContextualBrowserReply(text: string, lastAssistantText?: string): boolean {
  const norm = normalizeActionText(text);
  const lastNorm = normalizeActionText(lastAssistantText || '');
  if (!norm || !lastNorm) return false;
  const wordCount = norm.split(' ').length;
  if (wordCount > 6) return false;
  if (/^(?:nao|cancela|esquec|deixa|para|obrigad|obg|valeu|tchau|adeus)\b/i.test(norm)) {
    return false;
  }
  const assistantOfferedAction =
    /\b(?:qual\s+(?:e\s+)?(?:o\s+)?(?:nicho|categoria|tema|produto|item|marca|destes|deles)|por\s+qual\s+destes|queres\s+que\s+(?:eu\s+)?(?:abra|entre|procure|pesquise|clique|gere)|queres\s+que\s+procuremos|posso\s+(?:abrir|navegar|entrar|procurar|pesquisar|extrair|gerar)|diz\s+me\s+qual|assim\s+que\s+me\s+disseres|inicia(?:r)?\s+sessao|podes\s+iniciar\s+sessao|barra\s+de\s+ferramentas\s+do\s+associado|sitestripe|link\s+de\s+afiliado|mais\s+vendidos)\b/i.test(
      lastNorm
    );
  return assistantOfferedAction;
}

export function hasBrowserOrAuthConversationContext(params: {
  activeUrl?: string;
  lastVisitedUrl?: string;
  lastAssistantText?: string;
}): boolean {
  const activeUrl = (params.activeUrl || '').trim();
  const lastVisitedUrl = (params.lastVisitedUrl || '').trim();
  if (activeUrl.startsWith('http://') || activeUrl.startsWith('https://')) {
    return true;
  }
  if (lastVisitedUrl.startsWith('http://') || lastVisitedUrl.startsWith('https://')) {
    return true;
  }
  const lastText = normalizeActionText(params.lastAssistantText || '');
  if (!lastText) return false;
  return /\b(?:login|logar|signin|signup|criar\s+conta|nova\s+conta|registar|registrar|cadastrar|entrar\s+com\s+o?\s*google|continuar\s+com\s+o?\s*google|botao|formulario|carregar\s+nesse|clicar\s+no|clica\s+no|acede\s+a\s+pagina|pagina\s+de\s+login|sessao|autenticacao|sso|oauth|autoriz|amazon|associados|afiliado|sitestripe|mais\s+vendidos|hotmart|kiwify|stripe|canva|github|facebook|instagram|whatsapp|linkedin|shopify|wordpress)\b/i.test(
    lastText
  );
}

export function shouldRouteToBrowserAction(params: {
  text: string;
  activeUrl?: string;
  lastVisitedUrl?: string;
  lastAssistantText?: string;
}): boolean {
  const { text, activeUrl, lastVisitedUrl, lastAssistantText } = params;
  if (!text || !text.trim()) return false;
  if (isEducationalAuthQuestion(text)) return false;

  if (
    hasAuthActionDirective(text) ||
    hasButtonOrFormActionDirective(text) ||
    hasNavigationOrExtractionDirective(text) ||
    hasDownloadActionDirective(text)
  ) {
    return true;
  }

  const hasBrowserCtx = hasBrowserOrAuthConversationContext({
    activeUrl,
    lastVisitedUrl,
    lastAssistantText,
  });

  if (hasBrowserCtx && hasLoggedInFollowUpOrLinkDirective(text)) {
    return true;
  }

  if (hasBrowserCtx && isShortFollowUpExecutionCommand(text)) {
    return true;
  }

  if (hasBrowserCtx && isContextualBrowserReply(text, lastAssistantText)) {
    return true;
  }

  return false;
}

export function isContinuationDirective(text: string): boolean {
  const norm = normalizeActionText(text);
  return (
    /\b(?:continua|continuar|retoma|retomar|mesma\s+plataforma|plataforma\s+que\s+(?:eu\s+)?estava|nesta\s+pagina|na\s+aba\s+(?:atual|ativa)|mesmo\s+site|segue\s+daqui|volta\s+a\s+tentar|tenta\s+de\s+novo|tenta\s+novamente|tenta\s+outra\s+vez|ja\s+iniciei\s+(?:a\s+)?sessao|ja\s+fiz\s+login|ja\s+entrei|estou\s+logad[oa])\b/i.test(
      norm
    ) || isShortFollowUpExecutionCommand(text)
  );
}


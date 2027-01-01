import test from 'node:test';
import assert from 'node:assert/strict';
import {
  looksLikeManualInstructionDelegation,
  isRealExternalBlockerReported,
  prioritizeInteractiveElements,
  findNextExecutableActionElement,
  shouldBlockPrematureFinish,
} from './executor-guard';

test('detects OpenAI screenshot manual tutorial delegation', () => {
  const openaiReply = `Pronto, já abri a página da OpenAI (platform.openai.com) no navegador!
Vê a aba que acabei de abrir e segue estes passos simples:
1. Clica no botão para Entrar (Login) e escolhe continuar com a tua conta Google.
2. Depois de entrares no painel principal da OpenAI, olha para o menu lateral esquerdo para encontrar "API keys".
3. Clica em "Create new secret key", dá-lhe um nome qualquer e copia o código longo.`;

  assert.equal(looksLikeManualInstructionDelegation(openaiReply), true);
  assert.equal(isRealExternalBlockerReported(openaiReply), false);
});

test('detects Typebot screenshot manual tutorial delegation', () => {
  const typebotReply = `Perfeito! Já abri a página do Typebot (https://typebot.io) na tua aba.
Vamos dar os passos seguintes para o por a funcionar:
1. Entrar na Plataforma: No canto superior ou na página principal, clica para entrar/criar conta.
2. Criar um Novo Bot: Depois de entrares no teu painel, clica em "Create a typebot".
3. Ligar a Inteligência da OpenAI: Dentro do editor visual, vais adicionar um bloco de conversa e colar aquela chave de API.`;

  assert.equal(looksLikeManualInstructionDelegation(typebotReply), true);
  assert.equal(isRealExternalBlockerReported(typebotReply), false);
});

test('does not false-positive on honest external blocker summary', () => {
  const blockerReply =
    'Abri o site e cliquei em "Continuar com Google", mas a página pediu verificação em duas etapas (2FA) / CAPTCHA. Completa só esse código no ecrã para continuarmos.';

  assert.equal(looksLikeManualInstructionDelegation(blockerReply), false);
  assert.equal(isRealExternalBlockerReported(blockerReply), true);
});

test('prioritizeInteractiveElements promotes Login and Google SSO above generic nav links', () => {
  const navNoise = Array.from({ length: 24 }, (_, i) => ({
    id: String(i + 1),
    tag: 'a',
    text: `Documentation section ${i + 1}`,
    href: `https://example.com/docs/${i + 1}`,
  }));
  const elements = [
    ...navNoise,
    { id: '25', tag: 'a', text: 'Privacy Policy', href: 'https://example.com/privacy' },
    { id: '26', tag: 'button', text: 'Log in', href: 'https://example.com/login' },
    { id: '27', tag: 'button', text: 'Continue with Google' },
    { id: '28', tag: 'button', text: 'Create new secret key' },
  ];

  const prioritized = prioritizeInteractiveElements(
    elements,
    'Entra na OpenAI com Google e cria API key',
    10
  );

  assert.equal(prioritized[0].id, '28');
  assert.ok(prioritized.slice(0, 4).some((e) => e.id === '27'));
  assert.ok(prioritized.slice(0, 4).some((e) => e.id === '26'));
  assert.ok(!prioritized.slice(0, 10).some((e) => e.id === '25'));
});

test('findNextExecutableActionElement picks best entry/action button and skips cookies/legal', () => {
  const els = [
    { id: '1', tag: 'button', text: 'Accept cookies' },
    { id: '2', tag: 'a', text: 'Terms of Service', href: '/terms' },
    { id: '3', tag: 'a', text: 'Log in', href: '/login' },
    { id: '4', tag: 'button', text: 'Create a typebot' },
  ];

  const next = findNextExecutableActionElement(els, 'Abre o Typebot e cria um bot');
  assert.ok(next);
  assert.equal(next.id, '4');
});

test('shouldBlockPrematureFinish blocks manual tutorial after open_url when button exists', () => {
  const res = shouldBlockPrematureFinish({
    objective: 'Entra na OpenAI e gera uma chave API',
    summaryText:
      'Já abri a OpenAI. Segue estes passos simples:\n1. Clica no botão para Entrar (Login).\n2. Vai ao menu API keys.',
    visitedRealHttpPage: true,
    didInteractiveActionThisRun: false,
    hitRealBlocker: false,
    userConfirmedDenial: false,
    nudgeCount: 0,
    interactiveElements: [
      { id: '1', tag: 'a', text: 'Docs', href: '/docs' },
      { id: '9', tag: 'button', text: 'Log in', href: '/login' },
    ],
  });

  assert.equal(res.block, true);
  assert.equal(res.suggestedElement?.id, '9');
  assert.match(res.reason || '', /#9/);
  assert.match(res.reason || '', /click_element/);
});

test('shouldBlockPrematureFinish allows exit on real blocker, user denial, educational query, or max nudges', () => {
  const base = {
    objective: 'Entra na OpenAI e gera uma chave API',
    summaryText: 'Já abri a OpenAI e cliquei em Entrar, mas apareceu CAPTCHA.',
    visitedRealHttpPage: true,
    didInteractiveActionThisRun: true,
    hitRealBlocker: false,
    userConfirmedDenial: false,
    nudgeCount: 0,
    interactiveElements: [{ id: '9', tag: 'button', text: 'Log in' }],
  };

  assert.equal(shouldBlockPrematureFinish(base).block, false);
  assert.equal(shouldBlockPrematureFinish({ ...base, hitRealBlocker: true }).block, false);
  assert.equal(shouldBlockPrematureFinish({ ...base, userConfirmedDenial: true }).block, false);
  assert.equal(shouldBlockPrematureFinish({ ...base, nudgeCount: 2 }).block, false);
  assert.equal(
    shouldBlockPrematureFinish({
      ...base,
      objective: 'Como funciona criar uma chave API na OpenAI?',
      didInteractiveActionThisRun: false,
      summaryText: '1. Clica em Entrar. 2. Vai a API keys.',
    }).block,
    false
  );
});

test('detects Amazon screenshot passive deflection replies instead of extracting real links', () => {
  const amazonReply1 =
    'Como estou com o navegador pronto, diz-me: queres que procuremos utensílios inovadores? Posso abrir a página de mais vendidos da Amazon.com.br. Por qual destes dois caminhos arrancamos?';
  const amazonReply2 =
    'Eu encontro o produto perfeito, abro a página exata e indico-te exatamente onde clicares na barra para copiares o teu link de afiliado num segundo. Qual dos produtos anteriores queres que eu abra agora?';

  assert.equal(looksLikeManualInstructionDelegation(amazonReply1), true);
  assert.equal(looksLikeManualInstructionDelegation(amazonReply2), true);
});


import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeActionText,
  isGoogleAuthChoice,
  hasAuthActionDirective,
  hasButtonOrFormActionDirective,
  isShortFollowUpExecutionCommand,
  isContinuationDirective,
  shouldRouteToBrowserAction,
} from './intent-routing';

test('normalizes common Portuguese typos from user screenshots', () => {
  assert.equal(normalizeActionText('Fassa login com o Google, não por email'), 'faca login com o google nao por email');
  assert.equal(normalizeActionText('Fassa isso vc'), 'faca isso voce');
  assert.equal(normalizeActionText('clika no botão'), 'clica no botao');
});

test('routes explicit login and Google SSO directives to browser action even without active tab', () => {
  assert.equal(
    shouldRouteToBrowserAction({
      text: 'Fassa login com o Google, não por email',
      activeUrl: 'about:blank',
    }),
    true
  );
  assert.equal(isGoogleAuthChoice('Fassa login com o Google, não por email'), true);
  assert.equal(hasAuthActionDirective('cria conta na plataforma'), true);
  assert.equal(hasButtonOrFormActionDirective('clica no botão Continuar com Google'), true);
});

test('routes short follow-up "Fassa isso vc" to browser action when login/browser context exists', () => {
  assert.equal(
    shouldRouteToBrowserAction({
      text: 'Fassa isso vc',
      activeUrl: 'about:blank',
      lastAssistantText: 'Clica no botão "Entrar com o Google" na página de login da Hotmart.',
    }),
    true
  );
  assert.equal(
    shouldRouteToBrowserAction({
      text: 'Fassa isso vc',
      activeUrl: 'https://sso.hotmart.com/login',
    }),
    true
  );
  assert.equal(isShortFollowUpExecutionCommand('Fassa isso vc'), true);
  assert.equal(isContinuationDirective('Fassa isso vc'), true);
});

test('keeps greetings and educational auth questions conversational', () => {
  assert.equal(shouldRouteToBrowserAction({ text: 'oy', activeUrl: 'about:blank' }), false);
  assert.equal(shouldRouteToBrowserAction({ text: 'olá tudo bem?', activeUrl: 'https://sso.hotmart.com/login' }), false);
  assert.equal(
    shouldRouteToBrowserAction({
      text: 'Explica-me como funciona o login com Google OAuth',
      activeUrl: 'about:blank',
    }),
    false
  );
  assert.equal(
    shouldRouteToBrowserAction({
      text: 'Fassa isso vc',
      activeUrl: 'about:blank',
      lastAssistantText: 'Olá! Em que te posso ajudar hoje?',
    }),
    false
  );
});

test('routes first-message commands for any public platform directly to browser action', () => {
  assert.equal(shouldRouteToBrowserAction({ text: 'abre o youtube', activeUrl: 'about:blank' }), true);
  assert.equal(shouldRouteToBrowserAction({ text: 'entra no instagram e vê as mensagens', activeUrl: 'about:blank' }), true);
  assert.equal(shouldRouteToBrowserAction({ text: 'vai na amazon brasil e procura os mais vendidos', activeUrl: 'about:blank' }), true);
  assert.equal(shouldRouteToBrowserAction({ text: 'procura teclado mecanico no mercado livre', activeUrl: 'about:blank' }), true);
  assert.equal(shouldRouteToBrowserAction({ text: 'abre https://stripe.com', activeUrl: 'about:blank' }), true);
  assert.equal(shouldRouteToBrowserAction({ text: 'faz uma pesquisa sobre laptops', activeUrl: 'about:blank' }), true);
  assert.equal(shouldRouteToBrowserAction({ text: 'verifica na internet o horário de hoje', activeUrl: 'about:blank' }), true);
  assert.equal(shouldRouteToBrowserAction({ text: 'abre as definições', activeUrl: 'about:blank' }), false);
  assert.equal(shouldRouteToBrowserAction({ text: 'como funciona o paypal?', activeUrl: 'about:blank' }), false);
});

test('routes exact Amazon screenshot follow-ups and download requests directly to browser executor', () => {
  assert.equal(normalizeActionText('Ja iniciei a sensao'), 'ja iniciei a sessao');
  assert.equal(
    shouldRouteToBrowserAction({
      text: 'Ja iniciei a sensao , podes me sugerir alguns produtos que veres',
      activeUrl: 'https://associados.amazon.com.br/home',
    }),
    true
  );
  assert.equal(
    shouldRouteToBrowserAction({
      text: 'Produtos de cozinha',
      activeUrl: 'https://associados.amazon.com.br/home',
      lastAssistantText: 'Diz-me qual é o nicho ou a categoria em que te queres focar — tecnologia, livros ou cozinha?',
    }),
    true
  );
  assert.equal(
    shouldRouteToBrowserAction({
      text: 'Sim',
      activeUrl: 'https://associados.amazon.com.br/home',
      lastAssistantText: 'Posso abrir a página de mais vendidos da Amazon.com.br nessa categoria agora mesmo.',
    }),
    true
  );
  assert.equal(
    shouldRouteToBrowserAction({
      text: 'Vc gera links?',
      activeUrl: 'https://www.amazon.com.br/dp/B08EXAMPLE',
    }),
    true
  );
  assert.equal(
    shouldRouteToBrowserAction({
      text: 'baixa esse pdf da fatura',
      activeUrl: 'about:blank',
    }),
    true
  );
  assert.equal(
    shouldRouteToBrowserAction({
      text: 'Sim',
      activeUrl: 'about:blank',
      lastAssistantText: 'Olá! Como estás hoje?',
    }),
    false
  );
});



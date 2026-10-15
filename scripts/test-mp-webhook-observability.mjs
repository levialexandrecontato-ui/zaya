import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { registerHooks } from 'node:module';
import { mock } from 'node:test';

// Native Node tests execute the actual handler and service, with only the
// store factory and provider transport replaced. No env files are loaded.
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('@/')) return next(new URL('../src/' + specifier.slice(2) + '.ts', import.meta.url).href, context);
  if (specifier === 'next/server') return next('next/server.js', context);
  if (specifier.startsWith('.') && context.parentURL?.includes('/src/') && !/\.[a-z]+$/.test(specifier)) return next(new URL(specifier + '.ts', context.parentURL).href, context);
  return next(specifier, context);
} });
const originalFetch = globalThis.fetch;
let unexpectedNetwork = 0;
globalThis.fetch = async () => { unexpectedNetwork++; throw new Error('Real network forbidden in this test'); };
const providerModule = await import('../src/lib/mercadopago/client.ts');
const { CheckoutError } = await import('../src/lib/checkout/store.ts');
const { createWebhookDiagnostics } = await import('../src/lib/mercadopago/webhook-diagnostics.ts');
// Load the real reconciliation first, retaining its existing error classes.
await import('../src/lib/checkout/service.ts');
let storeFactory, providerFactory;
mock.module(new URL('../src/lib/checkout/store.ts', import.meta.url).href, { namedExports: { CheckoutError, checkoutStore: () => storeFactory() } });
mock.module(new URL('../src/lib/mercadopago/client.ts', import.meta.url).href, { namedExports: { ...providerModule, mercadoPagoClient: observer => providerFactory(observer) } });
const { POST } = await import('../src/app/api/webhooks/mercadopago/route.ts');

const originalSecret = process.env.MERCADO_PAGO_WEBHOOK_SECRET;
const secret = randomBytes(32).toString('hex'), credential = randomBytes(32).toString('hex');
const orderId = 'ORDLOCALOBSERVABILITY001', attemptId = randomUUID(), requestId = randomUUID();
const privateSentinel = 'PRIVATE_SENTINEL_' + randomUUID();
const captured = [], originalError = console.error, originalInfo = console.info;
console.error = value => captured.push(value);
console.info = value => captured.push(value);
const checks = [];
let calls, actions;
function reset({ response, transportError, storeError, context, initStoreError, initProviderError } = {}) {
  captured.length = 0; calls = []; actions = [];
  process.env.MERCADO_PAGO_WEBHOOK_SECRET = secret;
  storeFactory = () => {
    if (initStoreError) throw initStoreError;
    return { async command(action, document, token) {
      actions.push({ action, document, token });
      if (storeError?.action === action) throw storeError.error;
      if (action === 'context') return context ?? { missing: true };
      return {};
    } };
  };
  providerFactory = observer => {
    if (initProviderError) throw initProviderError;
    return providerModule.createMercadoPagoClient({ accessToken: credential, observeOrderGet: observer, fetcher: async (url, init) => {
      calls.push({ url, init });
      if (transportError) throw transportError;
      return response ? response() : Response.json({ id: orderId });
    } });
  };
}
function request({ body = { type: 'order', data: { id: orderId }, private: privateSentinel }, signature, query = `type=order&data.id=${orderId}`, length } = {}) {
  const ts = '1792032798238';
  const signed = `ts=${ts},v1=${createHmac('sha256', secret).update(`id:${orderId};request-id:${requestId};ts:${ts};`).digest('hex')}`;
  const req = new Request('http://localhost/api/webhooks/mercadopago?' + query, { method: 'POST', headers: { 'x-request-id': requestId, 'x-signature': signature ?? signed, ...(length ? { 'content-length': length } : {}) }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  Object.defineProperty(req, 'nextUrl', { value: new URL(req.url) });
  return req;
}
function logs() { return captured.map(value => JSON.parse(value)); }
function failure(stage, code) {
  const events = logs(), event = events.at(-1);
  assert.equal(event.marker, 'MP_WEBHOOK_PROCESSING_FAILURE');
  assert.equal(event.stage, stage); assert.equal(event.error_code, code);
  assert.ok(Number.isInteger(event.duration_ms) && event.duration_ms >= 0);
  assert.match(event.execution_id, /^[a-f0-9-]{36}$/);
  assert.ok(events.every(e => e.execution_id === event.execution_id));
}
async function responseIs(req, status, body) {
  const result = await POST(req);
  assert.equal(result.status, status); assert.deepEqual(await result.json(), body);
  assert.equal(result.headers.get('cache-control'), 'private, no-store, max-age=0');
  assert.equal(result.headers.get('referrer-policy'), 'no-referrer');
  return result;
}
function assertSanitized() {
  const text = JSON.stringify(captured);
  for (const forbidden of [privateSentinel, secret, credential, orderId, attemptId, requestId]) assert.ok(!text.includes(forbidden), 'Forbidden data in captured diagnostics');
  for (const event of logs()) {
    const allowed = event.marker === 'MP_WEBHOOK_ORDER_GET' ? ['execution_id', 'marker', 'outcome', 'duration_ms', 'http_status'] : ['execution_id', 'marker', 'stage', 'duration_ms', 'error_code'];
    assert.ok(Object.keys(event).every(key => allowed.includes(key)));
  }
}
async function check(name, operation) { await operation(); assertSanitized(); checks.push(name); console.log('PASS ' + name); }
function paidOrder() {
  return { id: orderId, type: 'online', processing_mode: 'automatic', country_code: 'BRA', currency_id: 'BRL', external_reference: attemptId, total_amount: '100.00', total_paid_amount: '100.00', status: 'processed', status_detail: 'accredited', transactions: { payments: [{ id: 'PAYLOCALOBSERVABILITY001', amount: '100.00', paid_amount: '100.00', status: 'processed', status_detail: 'accredited', payment_method: { id: 'pix', type: 'bank_transfer' } }] } };
}
try {
  await check('Missing webhook secret: distinct config marker, same 503, no store/GET', async () => {
    reset(); delete process.env.MERCADO_PAGO_WEBHOOK_SECRET;
    await responseIs(request(), 503, { received: false });
    assert.equal(calls.length, 0); assert.equal(actions.length, 0);
    assert.equal(logs().length, 1);
    assert.equal(logs()[0].marker, 'MP_WEBHOOK_CONFIG_UNAVAILABLE');
    assert.equal(logs()[0].stage, 'configuration');
  });
  for (const [name, input, status, body] of [
    ['HMAC rejection', { signature: 'invalid' }, 401, { received: false }],
    ['Duplicate ID', { query: `data.id=${orderId}&data.id=${orderId}` }, 401, { received: false }],
    ['Malformed body', { body: '{' }, 400, { received: false }],
    ['Oversized body', { length: '32769' }, 400, { received: false }],
    ['Streaming size limit', { body: { type: 'order', data: { id: orderId }, large: 'a'.repeat(32769) } }, 400, { received: false }],
    ['Body ID mismatch', { body: { type: 'order', data: { id: orderId + 'x' } } }, 400, { received: false }],
    ['Ignored type', { body: { type: 'payment' } }, 200, { received: true, ignored: true }],
  ]) await check(name + ' preserves HTTP contract and makes no GET', async () => {
    reset(); await responseIs(request(input), status, body);
    assert.equal(calls.length, 0); assert.equal(captured.length, 0);
  });
  for (const [stage, field, error, code] of [
    ['initialize_store', 'initStoreError', new CheckoutError('CHECKOUT_UNAVAILABLE'), 'CHECKOUT_UNAVAILABLE'],
    ['initialize_store', 'initStoreError', new Error(privateSentinel), 'UNEXPECTED_ERROR'],
    ['initialize_provider', 'initProviderError', new providerModule.MercadoPagoError('MP_UNAVAILABLE'), 'MP_UNAVAILABLE'],
  ]) await check(stage + ' failure is distinguishable without raw error', async () => {
    reset({ [field]: error }); await responseIs(request(), 503, { received: false });
    failure(stage, code); assert.equal(calls.length, 0);
  });
  for (const status of [400, 401, 403, 404, 429, 500, 503]) await check('GET HTTP ' + status + ': status logged, same retryable webhook 503', async () => {
    reset({ response: () => new Response(privateSentinel, { status }) });
    await responseIs(request(), 503, { received: false });
    failure('order_response_validation', 'MP_HTTP_' + status);
    assert.deepEqual(logs().slice(0, 2).map(e => [e.outcome, e.http_status]), [['attempt', undefined], ['response', status]]);
    assert.equal(calls.length, 1); assert.equal(actions.length, 0);
  });
  await check('Transport failure: attempt + transport marker, no invented HTTP status', async () => {
    reset({ transportError: new Error(privateSentinel) });
    await responseIs(request(), 503, { received: false }); failure('order_get', 'MP_NETWORK_UNCERTAIN');
    assert.deepEqual(logs().slice(0, 2).map(e => e.outcome), ['attempt', 'transport_failure']);
    assert.ok(logs().every(e => !('http_status' in e)));
  });
  await check('GET 200 invalid JSON: response recorded, parsing failure distinguished', async () => {
    reset({ response: () => new Response('{') });
    await responseIs(request(), 503, { received: false }); failure('order_response_validation', 'MP_INVALID_RESPONSE');
    assert.equal(logs()[1].http_status, 200);
  });
  await check('GET 200 unreadable body remains a sanitized invalid-response failure', async () => {
    reset({ response: () => new Response(new ReadableStream({ start(controller) { controller.error(new Error(privateSentinel)); } })) });
    await responseIs(request(), 503, { received: false }); failure('order_response_validation', 'MP_INVALID_RESPONSE');
    assert.equal(logs()[1].http_status, 200);
  });
  await check('Successful GET with unknown context remains acknowledged, no reconciliation', async () => {
    reset(); await responseIs(request(), 200, { received: true });
    assert.deepEqual(actions.map(a => a.action), ['context']);
    assert.deepEqual(logs().map(e => e.outcome), ['attempt', 'response']);
    assert.equal(calls[0].url, 'https://api.mercadopago.com/v1/orders/' + orderId);
    assert.equal(calls[0].init.method, 'GET'); assert.equal(calls[0].init.redirect, 'error');
    assert.equal(calls[0].init.cache, 'no-store'); assert.ok(calls[0].init.signal);
    assert.equal(calls[0].init.headers.Authorization, 'Bearer ' + credential);
  });
  for (const [action, error] of [['context', new CheckoutError('OWNERSHIP_DENIED')], ['reconcile', new CheckoutError('CHECKOUT_REVIEW')]]) await check('RPC ' + action + ' failure retains existing code and 503', async () => {
    reset({ response: () => Response.json(paidOrder()), context: { attempt_id: attemptId, order_id: orderId, amount_cents: '10000' }, storeError: { action, error } });
    await responseIs(request(), 503, { received: false }); failure('rpc_' + action, error.code);
    assert.ok(!actions.some(a => a.action === 'prepare'));
  });
  await check('Order mismatch and issue RPC retain existing order and failure stage', async () => {
    reset({ response: () => Response.json(paidOrder()), context: { attempt_id: attemptId, order_id: orderId, amount_cents: '1' } });
    await responseIs(request(), 503, { received: false }); failure('reconciliation', 'ORDER_MISMATCH');
    assert.deepEqual(actions.map(a => a.action), ['context', 'issue']);
    reset({ response: () => Response.json(paidOrder()), context: { attempt_id: attemptId, order_id: orderId, amount_cents: '1' }, storeError: { action: 'issue', error: new CheckoutError('CHECKOUT_UNAVAILABLE') } });
    await responseIs(request(), 503, { received: false }); failure('rpc_issue', 'CHECKOUT_UNAVAILABLE');
  });
  await check('Repeated valid notifications preserve reconciliation inputs and operation count', async () => {
    reset({ response: () => Response.json(paidOrder()), context: { attempt_id: attemptId, order_id: orderId, amount_cents: '10000' } });
    await responseIs(request(), 200, { received: true }); await responseIs(request(), 200, { received: true });
    assert.deepEqual(actions.map(a => a.action), ['context', 'reconcile', 'context', 'reconcile']);
    assert.deepEqual(actions[1].document, actions[3].document);
    assert.equal(actions[1].document.state, 'paid');
    assert.notEqual(logs()[0].execution_id, logs()[2].execution_id);
  });
  await check('No diagnostic field leaks error messages, names, stacks, arbitrary codes or request data', async () => {
    reset();
    const diagnostics = createWebhookDiagnostics();
    const rawError = new Error(privateSentinel); rawError.name = privateSentinel; rawError.stack = privateSentinel;
    for (const error of [rawError, { code: privateSentinel }, { code: 'MP_HTTP_401_' + privateSentinel }, { get code() { throw new Error(privateSentinel); } }]) diagnostics.failure('MP_WEBHOOK_PROCESSING_FAILURE', error);
    assert.ok(logs().every(e => e.error_code === 'UNEXPECTED_ERROR'));
    for (const event of logs()) assert.deepEqual(Object.keys(event).sort(), ['duration_ms', 'error_code', 'execution_id', 'marker', 'stage']);
    const text = JSON.stringify(captured);
    for (const forbidden of [privateSentinel, secret, credential, orderId, attemptId, requestId]) assert.ok(!text.includes(forbidden));
    const original = new Error(privateSentinel);
    await assert.rejects(() => diagnostics.run('rpc_context', async () => { throw original; }), error => error === original);
    let reads = 0;
    diagnostics.failure('MP_WEBHOOK_PROCESSING_FAILURE', { get code() { return ++reads === 1 ? 'MP_HTTP_401' : privateSentinel; } });
    assert.equal(reads, 1); assert.equal(logs().at(-1).error_code, 'MP_HTTP_401');
  });
  await check('Throwing logger cannot change config failure, processing failure or success', async () => {
    const capture = console.error, captureInfo = console.info;
    console.error = () => { throw new Error(privateSentinel); };
    console.info = () => { throw new Error(privateSentinel); };
    try {
      reset(); delete process.env.MERCADO_PAGO_WEBHOOK_SECRET; await responseIs(request(), 503, { received: false });
      reset({ transportError: new Error(privateSentinel) }); await responseIs(request(), 503, { received: false });
      reset(); await responseIs(request(), 200, { received: true });
    } finally { console.error = capture; console.info = captureInfo; }
  });
  await check('Throwing GET observer cannot change success, HTTP error or transport error', async () => {
    const observer = () => { throw new Error(privateSentinel); };
    for (const mode of ['success', 'http', 'transport']) {
      const client = providerModule.createMercadoPagoClient({ accessToken: credential, observeOrderGet: observer, fetcher: async () => {
        if (mode === 'transport') throw new Error(privateSentinel);
        return mode === 'http' ? new Response('', { status: 401 }) : Response.json({ id: orderId });
      } });
      if (mode === 'success') assert.equal((await client.getOrder(orderId)).id, orderId);
      else await assert.rejects(() => client.getOrder(orderId), e => e.code === (mode === 'http' ? 'MP_HTTP_401' : 'MP_NETWORK_UNCERTAIN'));
    }
  });
  assert.equal(unexpectedNetwork, 0);
  console.log(`Webhook observability passed: ${checks.length} groups. All transports mocked; zero real network calls.`);
} finally {
  console.error = originalError; console.info = originalInfo; globalThis.fetch = originalFetch;
  if (originalSecret === undefined) delete process.env.MERCADO_PAGO_WEBHOOK_SECRET; else process.env.MERCADO_PAGO_WEBHOOK_SECRET = originalSecret;
  mock.restoreAll();
}

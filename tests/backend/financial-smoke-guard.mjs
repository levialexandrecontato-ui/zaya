// A production financial smoke is not permission to edit real catalog/stock.
// Protect both page fetch/forms and APIRequestContext, which bypass page routing.
export function assertReadOnlySmokeRequest(origin, target, method = 'GET') {
  const url = new URL(typeof target === 'string' ? target : target.url(), origin);
  const verb = method.toUpperCase();
  if (['api.mercadopago.com', 'graph.facebook.com'].includes(url.hostname)) throw new Error('READ_ONLY_SMOKE_BLOCKED');
  if (['GET', 'HEAD', 'OPTIONS'].includes(verb)) return;
  if (url.origin === origin && verb === 'POST' && ['/admin/login', '/admin'].includes(url.pathname)) return; // Existing Auth login/logout server actions only.
  throw new Error('READ_ONLY_SMOKE_BLOCKED');
}

export async function installReadOnlyFinancialSmoke(context, {origin}) {
  const approved = new URL(origin).origin;
  const counts = {blockedPageRequests: 0, blockedApiRequests: 0};
  await context.route('**/*', async route => {
    const request = route.request();
    try {assertReadOnlySmokeRequest(approved, request.url(), request.method());}
    catch {counts.blockedPageRequests++;await route.abort('blockedbyclient');return;}
    await route.continue();
  });
  for (const name of ['fetch', 'get', 'head', 'post', 'put', 'patch', 'delete']) {
    const original = context.request[name].bind(context.request);
    context.request[name] = async (url, options = {}) => {
      const method = name === 'fetch' ? (options.method || 'GET') : name.toUpperCase();
      try {assertReadOnlySmokeRequest(approved, url, method);}
      catch {counts.blockedApiRequests++;throw new Error('READ_ONLY_SMOKE_BLOCKED');}
      return original(url, options);
    };
  }
  return counts;
}

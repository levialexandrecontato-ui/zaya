import assert from 'node:assert/strict';

// Real commercial records are never fixtures. Reject unsafe SQL before any
// credential, HTTP call or CLI invocation; PostgreSQL READ ONLY enforces it.
export function assertReadOnlyRemoteProbe(sql) {
  assert.equal(typeof sql, 'string');
  const plain = sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\r\n]*/g, '').trim();
  assert.match(plain, /^begin\s+read\s+only\s*;/i, 'Remote probes require BEGIN READ ONLY');
  assert.match(plain, /rollback\s*;\s*$/i, 'Remote probes require a final ROLLBACK');
  for (const match of plain.matchAll(/\bexecute\s+('(?:[^']|'')*'|[^;]+)/gi)) {
    assert.match(match[1], /^'(?:set local role (?:anon|authenticated)|reset role)'$/i, 'Only fixed role changes may use EXECUTE');
  }
  const code = plain.replace(/'(?:[^']|'')*'/g, "''");
  assert.ok(!/\b(?:insert|update|delete|truncate|create|alter|drop|commit|grant|revoke|copy|call)\b/i.test(code), 'Remote probes cannot contain writes or DDL');
  assert.ok(!/\b(?:admin_component_(?:stock|details|save)|admin_product_(?:composition|demo|builder)|admin_(?:save_product|set_product_components|builder_component|builder_image|notification_settings)|commerce_cart|checkout_command|meta_notification_command)\s*\(/i.test(code), 'Mutating RPCs belong in isolated local fixtures');
  assert.ok(!/set_config\s*\(\s*'(?:transaction_read_only|default_transaction_read_only)'/i.test(plain), 'READ ONLY cannot be weakened');
  assert.ok(!/\bset\s+(?:(?:local|session)\s+)?(?:transaction|session characteristics as transaction)\s+read\s+write\b/i.test(code), 'READ ONLY cannot be changed to READ WRITE');
  assert.equal((code.match(/\bbegin\s+read\s+only\s*;/gi) || []).length, 1);
}

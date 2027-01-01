#!/usr/bin/env node
import assert from 'node:assert/strict';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PORT = 8788;
const BASE = `http://127.0.0.1:${PORT}`;
const CWD = process.cwd();

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error('Wrangler dev server did not start in time');
}

async function runTests() {
  // 1. Setup .dev.vars if missing for local test
  const devVarsPath = path.join(CWD, '.dev.vars');
  const createdDevVars = !fs.existsSync(devVarsPath);
  const adminPass = 'TestAdmin123!';
  const hash = execSync(`node scripts/hash-password.mjs "${adminPass}"`, { encoding: 'utf8' }).trim();
  if (createdDevVars) {
    fs.writeFileSync(
      devVarsPath,
      [
        `ADMIN_PASSWORD_HASH="${hash}"`,
        `JWT_SECRET="test-jwt-secret-key-32-characters-long"`,
        `IP_HASH_SALT="test-ip-salt-value"`,
        `SITE_ORIGIN="http://127.0.0.1:${PORT}"`,
      ].join('\n'),
      'utf8'
    );
  }

  // 2. Fresh local D1 reset + migrate + seed
  execSync('rm -rf .wrangler/state/v3/d1', { stdio: 'inherit' });
  execSync('npx wrangler d1 migrations apply bini-polo-db --local', {
    input: 'y\n',
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  execSync('node scripts/seed.mjs --local', { stdio: 'inherit' });

  // 3. Start wrangler dev
  const proc = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--local'], {
    cwd: CWD,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let logs = '';
  proc.stdout.on('data', (d) => (logs += d.toString()));
  proc.stderr.on('data', (d) => (logs += d.toString()));

  try {
    await waitForServer();

    // Test 1: Public config + HTML asset serving
    const cfgRes = await fetch(`${BASE}/api/config`);
    assert.equal(cfgRes.status, 200);
    const cfgData = await cfgRes.json();
    assert.equal(cfgData.products.length, 3);

    const htmlRes = await fetch(`${BASE}/`);
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get('x-frame-options'), 'DENY');

    // Test 2: Incomplete lead upsert
    const leadRes = await fetch(`${BASE}/api/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Lead User',
        phone: '01711223344',
        address: 'Mirpur 10, Dhaka',
        area: 'inside_dhaka',
        lines: [{ productId: 'bini-polo-olive-brown', size: 'L', qty: 1 }],
      }),
    });
    assert.equal(leadRes.status, 200);

    // Test 3: Create order with tampered clientTotal (server must recalculate to 1650)
    const ordRes = await fetch(`${BASE}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'রহিম আহমেদ',
        phone: '+8801711223344',
        address: 'বাসা ১২, রোড ৫, মিরপুর-১০, ঢাকা',
        area: 'outside_dhaka',
        lines: [
          { productId: 'bini-polo-olive-brown', size: 'L', qty: 1 },
          { productId: 'bini-polo-off-white', size: 'XL', qty: 1 },
        ],
        orderBump: false,
        website: '',
        clientTotal: 100, // tampered!
      }),
    });
    assert.equal(ordRes.status, 201);
    const ordData = await ordRes.json();
    assert.match(ordData.orderNo, /^BP-\d{2}-\d{6}$/);
    assert.equal(ordData.total, 1650);
    assert.equal(ordData.deliveryFee, 0);

    // Test 4: Honeypot filled -> fake 201, NOT saved
    const hpRes = await fetch(`${BASE}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Spam Bot',
        phone: '01899887766',
        address: 'Bot Address 123456',
        area: 'inside_dhaka',
        lines: [{ productId: 'bini-polo-olive-brown', size: 'M', qty: 1 }],
        website: 'http://spam.example.com',
      }),
    });
    assert.equal(hpRes.status, 201);

    // Test 5: Duplicate within 24h -> 409 order_restriction
    const dupRes = await fetch(`${BASE}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'রহিম আহমেদ',
        phone: '01711223344',
        address: 'বাসা ১২, রোড ৫, মিরপুর-১০, ঢাকা',
        area: 'inside_dhaka',
        lines: [{ productId: 'bini-polo-olive-brown', size: 'L', qty: 1 }],
      }),
    });
    assert.equal(dupRes.status, 409);
    const dupData = await dupRes.json();
    assert.equal(dupData.order_restriction, true);

    // Test 6: Post-purchase upsell within 15 min
    const upRes = await fetch(`${BASE}/api/orders/${ordData.orderNo}/items`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: 'bini-polo-white-melange', size: 'M' }),
    });
    assert.equal(upRes.status, 200);
    const upData = await upRes.json();
    assert.equal(upData.total, 1650 + 590);

    // Test 7: Public track endpoint (no address leaked)
    const trRes = await fetch(`${BASE}/api/orders/track?order=${ordData.orderNo}&phone=01711223344`);
    assert.equal(trRes.status, 200);
    const trData = await trRes.json();
    assert.equal(trData.order.orderNo, ordData.orderNo);
    assert.equal(trData.order.address, undefined);

    // Test 8: Bulk inquiry
    const bulkRes = await fetch(`${BASE}/api/bulk-inquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        company: 'Tech BD Ltd',
        contactName: 'Karim',
        phone: '01911223344',
        qtyRange: '100-300',
        colors: 'Olive Brown',
      }),
    });
    assert.equal(bulkRes.status, 201);

    // Test 9: Admin Login, verify honeypot wasn't saved, lead was converted, blacklist, CSV
    const loginRes = await fetch(`${BASE}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminPass }),
    });
    assert.equal(loginRes.status, 200);
    const cookie = loginRes.headers.get('set-cookie').split(';')[0];

    const admOrdersRes = await fetch(`${BASE}/api/admin/orders`, {
      headers: { Cookie: cookie },
    });
    assert.equal(admOrdersRes.status, 200);
    const admOrders = await admOrdersRes.json();
    assert.equal(admOrders.orders.length, 1); // Honeypot bot order was NOT saved!

    const openLeadsRes = await fetch(`${BASE}/api/admin/leads?status=OPEN`, {
      headers: { Cookie: cookie },
    });
    const openLeads = await openLeadsRes.json();
    assert.equal(openLeads.leads.length, 0); // Lead was auto-converted!

    // Blacklist customer & verify 403
    await fetch(`${BASE}/api/admin/customers/01711223344`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ isBlacklisted: true }),
    });
    const blRes = await fetch(`${BASE}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Blocked',
        phone: '01711223344',
        address: 'Some valid address in Dhaka',
        area: 'inside_dhaka',
        lines: [{ productId: 'bini-polo-olive-brown', size: 'L', qty: 1 }],
      }),
    });
    assert.equal(blRes.status, 403);

    // Rate limit: 6th attempt -> 429
    // We already made: 1 (ordRes), 2 (dupRes), 3 (blRes) = 3 attempts from 127.0.0.1
    // Make 2 more valid attempts -> 4, 5, then 6th should be 429!
    for (let i = 0; i < 2; i++) {
      await fetch(`${BASE}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Rate Test',
          phone: `0161122334${i}`,
          address: 'Dhaka Bangladesh Road 5',
          area: 'inside_dhaka',
          lines: [{ productId: 'bini-polo-olive-brown', size: 'L', qty: 1 }],
        }),
      });
    }
    const rlRes = await fetch(`${BASE}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Rate Limit 6th',
        phone: '01611223349',
        address: 'Dhaka Bangladesh Road 5',
        area: 'inside_dhaka',
        lines: [{ productId: 'bini-polo-olive-brown', size: 'L', qty: 1 }],
      }),
    });
    assert.equal(rlRes.status, 429);

    // CSV export
    const csvRes = await fetch(`${BASE}/api/admin/export.csv`, {
      headers: { Cookie: cookie },
    });
    assert.equal(csvRes.status, 200);
    const csvText = await csvRes.text();
    assert.ok(csvText.includes(ordData.orderNo));

    console.log('\n✅ ALL 9 INTEGRATION TESTS PASSED!');
  } catch (err) {
    console.error('Integration test failed:', err);
    console.error('Wrangler logs:\n', logs);
    process.exitCode = 1;
  } finally {
    proc.kill('SIGTERM');
    if (createdDevVars && fs.existsSync(devVarsPath)) {
      fs.unlinkSync(devVarsPath);
    }
  }
}

runTests();


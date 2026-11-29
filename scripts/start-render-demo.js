import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { handleChardikalaSandbox } from './chardikala-sandbox.js';

// A deliberately isolated storefront integration sandbox. No UPI/banking integration,
// customer data, order creation, settlement verification, or persistent payment state.
const port = Number(process.env.PORT || 10000);
const money = (paise) => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const safeAmount = (raw) => {
  if (typeof raw !== 'string' || !/^[1-9][0-9]{0,8}$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 100 && value <= 100000000 ? value : null;
};
const shell = (body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SnapUPI — Test Only</title><style>body{margin:0;padding:32px;background:#f4eee5;color:#24201e;font:16px system-ui}main{max-width:460px;margin:48px auto;background:#fff;padding:30px;border-radius:18px;box-shadow:0 12px 40px #24201e14}h1{font-family:Georgia,serif;letter-spacing:.04em}button,a.button{display:inline-block;background:#24201e;color:#fff;border:0;border-radius:8px;padding:13px 16px;margin:7px 7px 0 0;text-decoration:none;cursor:pointer}small,.warning{color:#9b410d}p{line-height:1.5}</style></head><body><main>${body}</main></body></html>`;
const landing = shell('<small>SIMULATION ONLY — NO MONEY TRANSFER</small><h1>SnapUPI</h1><p>CHARDIKALA gateway sandbox</p><p>Open the storefront checkout to start a test with your bag total. This service does not handle real payments.</p>');
const json = (res, code, value) => { res.writeHead(code, {'Content-Type':'application/json; charset=utf-8'}); res.end(JSON.stringify(value)); };
const readBody = async (req) => {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 512) throw new Error('Request too large');
  }
  return new URLSearchParams(body);
};
const server = http.createServer(async (req,res) => {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname.startsWith('/sandbox/api/')) {
    return handleChardikalaSandbox(req, res, url, json);
  }
  if (req.method === 'GET' && url.pathname === '/health') return json(res,200,{status:'UP',service:'snapupi-simulator',mode:'simulation',livePayments:false});
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
    return res.end(landing);
  }
  if (req.method === 'GET' && url.pathname === '/sandbox/checkout') {
    const amountPaise = safeAmount(url.searchParams.get('amountPaise'));
    if (amountPaise === null) return json(res,400,{error:'Invalid sandbox amount'});
    const page = shell(`<small>SIMULATION ONLY — NO MONEY TRANSFER</small><h1>CHARDIKALA × SnapUPI</h1><p>Cart total (test display only)</p><h2>${money(amountPaise)}</h2><p class="warning">This does not place an order, send UPI money, or mark any order as paid.</p><form method="post" action="/sandbox/simulate"><input type="hidden" name="amountPaise" value="${amountPaise}"><button type="submit" name="outcome" value="success">Simulate success</button><button type="submit" name="outcome" value="failure">Simulate failure</button><button type="submit" name="outcome" value="cancelled">Cancel test</button></form><p>No bank, UPI or customer information is collected.</p>`);
    res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
    return res.end(page);
  }
  if (req.method === 'POST' && (url.pathname === '/sandbox/simulate' || url.pathname === '/simulate')) {
    let form;
    try { form = await readBody(req); } catch { return json(res,413,{error:'Request too large'}); }
    const outcome = form.get('outcome');
    if (!['success','failure','cancelled'].includes(outcome)) return json(res,400,{error:'Invalid simulated outcome'});
    const amountPaise = url.pathname === '/simulate' ? 99900 : safeAmount(form.get('amountPaise'));
    if (amountPaise === null) return json(res,400,{error:'Invalid sandbox amount'});
    const result = {testId:randomUUID(),mode:'simulation',outcome,amountPaise,currency:'INR',settled:false,livePayments:false,orderCreated:false};
    if (url.pathname === '/simulate') return json(res,200,result); // backward-compatible demo endpoint
    const page = shell(`<small>SIMULATION ONLY — NO MONEY TRANSFER</small><h1>Test ${outcome}</h1><p>Demo amount: ${money(amountPaise)}</p><p class="warning">No order was placed and no money moved. This is not a payment receipt.</p><p>Test reference: ${result.testId}</p><a class="button" href="/">Back to demo</a>`);
    res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
    return res.end(page);
  }
  return json(res,404,{error:'Not found'});
});
server.requestTimeout = 10000;
server.listen(port, '0.0.0.0', () => console.log('SnapUPI synthetic simulator listening on ' + port));

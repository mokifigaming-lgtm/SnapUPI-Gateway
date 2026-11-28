import http from 'node:http';
import { randomUUID } from 'node:crypto';

const port = Number(process.env.PORT || 10000);
const page = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>SnapUPI Test Checkout</title><style>body{font:16px system-ui;background:#f4eee5;color:#24201e;margin:0;padding:32px}main{max-width:420px;margin:40px auto;background:white;padding:28px;border-radius:16px}button{padding:12px;margin:5px;border:1px solid #ccc;border-radius:8px;background:#24201e;color:white}small{color:#80502a}pre{white-space:pre-wrap}</style><main><small>SIMULATION ONLY — NO MONEY TRANSFER</small><h1>SnapUPI</h1><p>CHARDIKALA test checkout</p><h2>₹999.00</h2><p>Choose a synthetic payment outcome.</p><form method="post" action="/simulate"><button name="outcome" value="success">Simulate success</button><button name="outcome" value="failure">Simulate failure</button><button name="outcome" value="cancelled">Cancel</button></form><p>No UPI ID, bank account or customer details are collected.</p></main></html>`;
const server = http.createServer(async (req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
  const json=(code,data)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
  if(req.method==='GET' && req.url==='/health') return json(200,{status:'UP',service:'snapupi-simulator',mode:'simulation',livePayments:false});
  if(req.method==='GET' && req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(page);}
  if(req.method==='POST' && req.url==='/simulate'){
    let body='';
    try{for await(const chunk of req){body+=chunk;if(body.length>256)return json(413,{error:'Request too large'});}}catch{return json(400,{error:'Invalid request'});}
    const outcome=new URLSearchParams(body).get('outcome');
    if(!['success','failure','cancelled'].includes(outcome))return json(400,{error:'Invalid simulated outcome'});
    return json(200,{testId:randomUUID(),mode:'simulation',outcome,amountPaise:99900,currency:'INR',settled:false,livePayments:false});
  }
  return json(404,{error:'Not found'});
});
server.requestTimeout=10000;
server.listen(port,'0.0.0.0',()=>console.log('SnapUPI synthetic simulator listening on '+port));

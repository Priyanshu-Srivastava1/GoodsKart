/** Hosted Razorpay Standard Checkout page. Works in Expo Go (opened in the in-app browser), on the web and in a dev build. */

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** JSON for an inline <script>: no "</script>" breakouts. */
const js = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '');

const shell = (title: string, body: string, script = '') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>${esc(title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,system-ui,Segoe UI,Roboto,sans-serif;background:#F5F7FB;color:#0B1B3F}
.wrap{max-width:440px;margin:0 auto;padding:28px 20px}.card{background:#fff;border-radius:20px;padding:24px;box-shadow:0 2px 10px rgba(11,27,63,.06)}
.brand{font-weight:800;color:#1E5EFF;font-size:20px;margin-bottom:18px}.muted{color:#5B6B8C;font-size:14px}.amt{font-size:36px;font-weight:800;margin:6px 0 2px}
.row{display:flex;justify-content:space-between;padding:10px 0;border-top:1px solid #EEF1F6;font-size:15px}
button,.btn{display:block;width:100%;border:0;border-radius:14px;padding:16px;font-size:17px;font-weight:700;text-align:center;text-decoration:none;margin-top:16px;cursor:pointer}
.pri{background:#1E5EFF;color:#fff}.ok{background:#16A34A;color:#fff}.sec{background:#EEF3FF;color:#1E5EFF}
.badge{display:inline-block;background:#FEF3C7;color:#92400E;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:700}
.msg{margin-top:14px;padding:12px 14px;border-radius:12px;font-size:15px;display:none}.err{background:#FEE2E2;color:#991B1B}.good{background:#DCFCE7;color:#166534}
.note{font-size:12px;color:#5B6B8C;margin-top:16px;line-height:1.5}
</style></head><body><div class="wrap"><div class="brand">Apna Vahaan</div>${body}</div>${script}</body></html>`;

export interface CheckoutPageData {
  keyId: string;
  orderId: string;
  amount: number;
  amountText: string;
  bookingCode: string;
  route: string;
  phone: string | null;
  name: string;
  status: string;
  mode: string;
  returnUrl: string;
  verifyUrl: string;
}

export function checkoutPage(d: CheckoutPageData): string {
  const paid = ['AUTHORIZED', 'CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(d.status);
  const body = `<div class="card">
  ${d.mode === 'test' ? '<span class="badge">Razorpay TEST MODE · no real money</span>' : ''}
  <div class="muted" style="margin-top:12px">Pay Apna Vahaan · Apna Vahaan को भुगतान</div>
  <div class="amt">${esc(d.amountText)}</div>
  <div class="row"><span class="muted">Booking</span><b>${esc(d.bookingCode)}</b></div>
  <div class="row"><span class="muted">Route</span><b>${esc(d.route)}</b></div>
  <div id="msg" class="msg"></div>
  ${paid ? `<div class="msg good" style="display:block">Already paid · भुगतान हो चुका है</div><a class="btn sec" href="${esc(d.returnUrl)}">Back to Apna Vahaan</a>` : `<button id="pay" class="pri">Pay ${esc(d.amountText)}</button><a id="back" class="btn sec" href="${esc(d.returnUrl)}&status=cancelled">Back to Apna Vahaan</a>`}
  <p class="note">Secure payment by Razorpay. The money goes to Apna Vahaan's Razorpay account for this booking. Apna Vahaan does not hold it in escrow.</p>
</div>`;
  const script = paid
    ? ''
    : `<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<script>
(function(){
  var d=${js({ key: d.keyId, order: d.orderId, amount: d.amount, code: d.bookingCode, route: d.route, phone: d.phone, name: d.name, back: d.returnUrl, verify: d.verifyUrl })};
  var msg=document.getElementById('msg'), pay=document.getElementById('pay');
  function show(t,cls){msg.textContent=t;msg.className='msg '+cls;msg.style.display='block';}
  function done(){pay.style.display='none';document.getElementById('back').textContent='Back to Apna Vahaan';document.getElementById('back').href=d.back+'&status=paid';document.getElementById('back').className='btn ok';setTimeout(function(){location.href=d.back+'&status=paid';},1500);}
  if(!window.Razorpay){show('Could not load Razorpay. Check your internet and reload this page.','err');pay.disabled=true;return;}
  var rzp=new Razorpay({key:d.key,amount:d.amount,currency:'INR',name:'Apna Vahaan',description:'Booking '+d.code+' · '+d.route,order_id:d.order,
    prefill:{contact:d.phone?'+91'+d.phone:undefined,name:d.name},theme:{color:'#1E5EFF'},
    modal:{ondismiss:function(){show('Payment not completed. You can try again.','err');pay.disabled=false;}},
    handler:function(r){show('Checking payment…','good');
      fetch(d.verify,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(r)})
      .then(function(x){return x.json().then(function(j){return {ok:x.ok,j:j};});})
      .then(function(x){if(x.ok){show('Payment successful · भुगतान सफल','good');done();}else{show((x.j&&x.j.message)||'Payment could not be verified','err');}})
      .catch(function(){show('Payment made, but we could not confirm it yet. It will update in the app shortly.','err');});}});
  rzp.on('payment.failed',function(r){show((r&&r.error&&r.error.description)||'Payment failed. Try again.','err');pay.disabled=false;});
  pay.onclick=function(){pay.disabled=true;rzp.open();};
})();
</script>`;
  return shell(`Pay ${d.amountText} · Apna Vahaan`, body, script);
}

export function messagePage(title: string, text: string): string {
  return shell(title, `<div class="card"><h2 style="margin-top:0">${esc(title)}</h2><p class="muted">${esc(text)}</p></div>`);
}

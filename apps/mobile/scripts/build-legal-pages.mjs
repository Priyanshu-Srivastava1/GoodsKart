// Builds the public policy pages Razorpay (and customers) need: Terms, Privacy, Refund & Cancellation,
// Shipping / Service Delivery, and Contact. Plain HTML in apps/mobile/public, so they open without JavaScript
// and search engines / Razorpay's review can read them. They are copied into the website build as-is.
// Edit apps/mobile/legal/details.json, then run: npm run legal -w @goodskart/mobile
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const d = JSON.parse(fs.readFileSync(path.join(here, '..', 'legal', 'details.json'), 'utf8'));
const out = path.join(here, '..', 'public');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const B = esc(d.brand);
const L = esc(d.legalName);
const gst = d.gstin ? `<br>GSTIN: ${esc(d.gstin)}` : '';
const mail = `<a href="mailto:${esc(d.email)}">${esc(d.email)}</a>`;

// No phone in details.json: the pages show the email only.
const phone = esc(d.phone ?? '');

const nav = [
  ['terms', 'Terms'], ['privacy', 'Privacy'], ['refund', 'Refunds & Cancellation'], ['shipping', 'Service Delivery'], ['contact', 'Contact'],
];

function page(slug, title, body) {
  const links = nav.map(([s, t]) => (s === slug ? `<strong>${t}</strong>` : `<a href="/${s}.html">${t}</a>`)).join(' · ');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} | ${B}</title><meta name="description" content="${title} for ${B}, operated by ${L}.">
<link rel="icon" href="/favicon.ico">
<style>
body{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1b2333;background:#f6f8fc}
header{background:#0B1B3F;padding:16px 20px}header img{display:block;height:24px;width:auto}
main{max-width:820px;margin:0 auto;padding:24px 20px 48px;background:#fff;min-height:70vh}
h1{font-size:28px;margin:8px 0 4px}h2{font-size:19px;margin:28px 0 6px}.muted{color:#5b6475;font-size:14px}
nav{font-size:14px;margin:0 0 18px;line-height:2}a{color:#1E5EFF}footer{text-align:center;font-size:13px;color:#5b6475;padding:20px}
</style></head><body>
<header><a href="/"><img src="/logo-on-dark.svg" width="184" height="24" alt="${B}"></a></header>
<main><nav>${links}</nav><h1>${title}</h1><p class="muted">Last updated: ${esc(d.updated)}</p>
${body}
</main>
<footer>${B} is operated by ${L}, ${esc(d.address)}. Support: ${mail}${phone && ` · ${phone}`}</footer>
</body></html>
`;
}

const pages = {
  terms: ['Terms and Conditions', `
<p>These terms apply to the ${B} website and app (the "Platform"), operated by ${L} ("${B}", "we", "us"), ${esc(d.businessType)} at ${esc(d.address)}. By creating an account or using the Platform you agree to them.</p>
<h2>1. What ${B} does</h2>
<p>${B} is an online marketplace that connects people and businesses who need goods moved ("Suppliers") with truck owners and drivers ("Drivers"). Suppliers post loads, Drivers offer trucks, and the two agree a trip through the Platform. ${B} provides the listing, booking, tracking and payment tools. Unless a booking says otherwise, the Driver carries the goods and is responsible for the transport.</p>
<h2>2. Accounts</h2>
<p>You sign in with your own Indian mobile number and a password you choose, a one-time code by SMS or WhatsApp, or your Google account. You must be 18 or older, give true details, and keep your password and phone secure. Drivers must upload a valid driving licence, vehicle RC and other documents we ask for, and keep them up to date. We may verify documents and may suspend accounts that give false information or misuse the Platform.</p>
<h2>3. Bookings and fares</h2>
<p>The fare is shown before a Supplier confirms a booking. Prices are in Indian Rupees (INR) and include applicable taxes unless stated. Loading, unloading, tolls, waiting charges and similar extras are as agreed in the booking.</p>
<h2>4. Payments</h2>
<p>The Supplier pays the fare directly to the Driver, by the Driver's own UPI QR code shown on ${B} or in cash. That money goes straight to the Driver: ${B} does not receive, hold or guarantee it. Such a fare is shown as paid once the Driver confirms receiving it.</p>
<p>Where online payment is offered, it is processed by Razorpay, a licensed payment aggregator, and counts as paid only after Razorpay confirms it. We do not see or store your card, UPI PIN or bank login. Refunds follow our <a href="/refund.html">Refund and Cancellation Policy</a>.</p>
<h2>5. Goods you may not send</h2>
<p>Suppliers must not book transport for illegal, prohibited, hazardous or undeclared goods, and must pack goods properly and give correct weight and description. Drivers may refuse a load that does not match its description.</p>
<h2>6. Conduct</h2>
<p>Do not misuse the Platform, impersonate others, post false loads or trucks, or try to take payments outside the Platform for bookings made on it.</p>
<h2>7. Liability</h2>
<p>We work to keep the Platform available and accurate but do not promise it will be uninterrupted. To the extent the law allows, ${B}'s total liability for any claim about a booking is limited to the amount paid to ${B} for that booking. Claims for loss or damage to goods in transit are first raised with the Driver; we will help with records and contact details.</p>
<h2>8. Changes and ending</h2>
<p>We may update these terms and will post the new version here. You may stop using the Platform at any time. We may suspend or close accounts that break these terms.</p>
<h2>9. Law and disputes</h2>
<p>These terms are governed by the laws of India. Courts at ${esc(d.city)}, ${esc(d.state)} have jurisdiction. Please contact us first at ${mail}; we aim to resolve complaints within 30 days.</p>
<h2>10. Grievance officer</h2>
<p>Under the Information Technology Act, 2000 and the Consumer Protection (E-Commerce) Rules, 2020, complaints can be sent to our grievance officer at ${mail}${phone && `, ${phone}`}, ${esc(d.address)}. We acknowledge complaints within 48 hours.</p>`],

  privacy: ['Privacy Policy', `
<p>This policy explains how ${L} ("${B}") collects and uses personal data on the ${B} Platform, in line with the Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000.</p>
<h2>What we collect</h2>
<ul>
<li><b>Account:</b> mobile number, name, password (stored only in scrambled form, so we cannot read it), your Google name, email and account id if you use Google sign-in, role (Driver or Supplier), business name, addresses.</li>
<li><b>Driver documents:</b> driving licence, vehicle RC, truck photos and details you upload for verification. Our team may look up the RC and licence numbers on the government Parivahan website and keep the result and validity dates.</li>
<li><b>Location:</b> a Driver's live location only while a trip page is open and sharing is on, so the Supplier can track the shipment. Pickup and drop addresses for loads.</li>
<li><b>Payments:</b> payment status and amount, how the fare was paid, and Razorpay reference ids for online payments. Card and bank details are handled by Razorpay, not us. A Driver may add a UPI ID to be paid by QR code.</li>
<li><b>Technical:</b> device and browser type, IP address and logs needed to run and secure the service.</li>
</ul>
<h2>Why we use it</h2>
<p>To create your account and sign you in, verify Drivers, match loads and trucks, show live tracking, take payments and refunds, send booking messages and OTPs, prevent fraud, and meet legal duties (for example tax records).</p>
<h2>Who we share it with</h2>
<p>The other party in your booking (for example the Driver's name, phone, truck number and UPI ID with the Supplier); service providers who work for us (Razorpay for payments, SMS providers for OTPs, WhatsApp (Meta) if you confirm your number with a WhatsApp message, Google Maps for maps and routes, our hosting provider); and authorities when the law requires. We do not sell personal data.</p>
<h2>How long we keep it</h2>
<p>While your account is open, and after that only as long as tax, accounting or legal rules require (usually up to 8 years for payment records). Live location points are kept only for the trip record.</p>
<h2>Your choices</h2>
<p>You can see and correct your details in the app, turn off location sharing, and ask us to delete your account or get a copy of your data by writing to ${mail}. We reply within 30 days.</p>
<h2>Security</h2>
<p>Data is sent over HTTPS, stored on secured servers, and access is limited to staff who need it.</p>
<h2>Contact</h2>
<p>Grievance officer: ${mail}${phone && `, ${phone}`}, ${esc(d.address)}.</p>`],

  refund: ['Refund and Cancellation Policy', `
<p>This policy applies to payments made on ${B} to ${L} for truck bookings. A fare paid directly to the Driver, by UPI or in cash, never reaches us, so we cannot refund it: settle it with the Driver, and contact us if you need help.</p>
<h2>Cancellation by the Supplier</h2>
<ul>
<li><b>Before a truck is assigned:</b> cancel free of charge. Any amount paid is refunded in full.</li>
<li><b>After a truck is assigned but before it reaches the pickup point:</b> full refund, minus any cancellation charge shown in the booking (if none is shown, there is no charge).</li>
<li><b>After the truck reaches pickup or loading has started:</b> the booking can still be cancelled, but the Driver's waiting or travel charges agreed in the booking may be deducted.</li>
<li><b>After the trip is complete:</b> no cancellation. If there is a problem with the service, contact us and we will review it.</li>
</ul>
<h2>Cancellation by the Driver or by ${B}</h2>
<p>If the Driver cancels or we cannot provide a truck, you get a full refund, or you may choose another truck at the same fare.</p>
<h2>Payment failures and double charges</h2>
<p>If money left your account but the booking shows unpaid, or you were charged twice, the extra amount is refunded automatically, usually within 5 to 7 working days. You can also write to us.</p>
<h2>How refunds are paid</h2>
<p>Refunds go back to the original payment method (card, UPI, net banking or wallet) through Razorpay. Once we approve a refund it is started within 2 working days and normally reaches you within 5 to 7 working days, depending on your bank.</p>
<h2>How to ask</h2>
<p>Write to ${mail} ${phone && `or call ${phone} (${esc(d.hours)}) `}with your booking number.</p>`],

  shipping: ['Shipping and Service Delivery Policy', `
<p>${B} does not ship physical products. It is a service: booking a truck to move your goods.</p>
<h2>How the service is delivered</h2>
<p>After you confirm and pay for a booking, the booking and the assigned Driver's details appear in your ${B} account straight away, and you receive updates there. The truck goes to the pickup address on the agreed date and time and takes the goods to the drop address. You can track the trip live on the Platform while the Driver shares location.</p>
<h2>Timelines</h2>
<p>Pickup date and time are those agreed in the booking. Travel time depends on distance, road, weather and checkpost conditions; the estimate shown is a guide, not a guarantee.</p>
<h2>Service area</h2>
<p>Bookings can be made across India, subject to a truck being available for the route.</p>
<h2>Delays or problems</h2>
<p>Contact us at ${mail}${phone && ` or ${phone}`} and we will help with the Driver and, where our <a href="/refund.html">Refund Policy</a> applies, with a refund.</p>`],

  contact: ['Contact Us', `
<p>We are happy to help with bookings, payments, refunds or your account.</p>
<p><b>${L}</b><br>${esc(d.address)}${gst}</p>
<p>Email: ${mail}${phone && `<br>Phone: ${phone}`}<br>Hours: ${esc(d.hours)}</p>
<p>Please include your booking number if your question is about a booking. We reply within 1 working day.</p>
<h2>Grievance officer</h2>
<p>Complaints under the IT Act and Consumer Protection (E-Commerce) Rules: ${mail}. We acknowledge within 48 hours and aim to resolve within 30 days.</p>`],
};

for (const [slug, [title, body]] of Object.entries(pages)) {
  fs.writeFileSync(path.join(out, `${slug}.html`), page(slug, title, body.trim()));
}
const todo = Object.entries(d).filter(([k, v]) => typeof v === 'string' && v.startsWith('[')).map(([k]) => k);
console.log(`Wrote ${Object.keys(pages).length} pages to ${out}`);
if (todo.length) console.log(`Still to fill in legal/details.json: ${todo.join(', ')}`);

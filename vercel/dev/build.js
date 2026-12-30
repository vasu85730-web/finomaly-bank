// Builds public/index.html from the claude.ai version of the bank (../index.html).
// The bank, Finomaly and the encryption are unchanged; only sign-in wording and the runtime differ.
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, '../../index.html'), OUT = path.join(__dirname, '../public/index.html');
let html = fs.readFileSync(SRC, 'utf8');
const GOOGLE = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;
const SWITCH = `<a class="switch-acct" href="/api/auth/logout">Use a different Google account</a>`;
const edits = [
  ['<head>', '<head>\n<script src="/runtime.js"></script>'],
  ['.idchip b{display:block}', '.idchip b{display:block}.switch-acct{display:inline-block;margin:-8px 0 16px;font-size:14px}.gbtn{display:flex;align-items:center;justify-content:center;gap:10px;background:#fff;color:#1f1f1f;border:1px solid #c4c7c5;font-weight:600;text-decoration:none}.gbtn:hover{background:#f6f8fc;color:#1f1f1f}'],
  ["if (!window.claude?.use) { S.idState = 'noruntime';", "if (window.FNB) await window.FNB.ready;\n  if (!window.claude?.use) { S.idState = 'noruntime';"],
  ['"Still connecting to the bank. If this page is open outside claude.ai, open the link there instead."', '"Still connecting to the bank. Check your connection, then reload the page."'],
  ['box.innerHTML = `<h2>Sign in to continue</h2><div class="note n-info">Your bank login is linked to the Google account you use for Claude. Sign in to claude.ai with your Gmail, then open this link again.</div><p class="muted small">Once you\'re signed in, the bank remembers you on every visit.</p>`; return;',
   "const F = window.FNB || {}, setup = (F.missing || []).filter(m => /GOOGLE/.test(m)).length;\n    const why = {cancelled: 'Sign-in was cancelled. Try again when you are ready.', expired: 'That sign-in took too long. Please try again.', failed: \"Google didn't confirm the sign-in. Please try again.\"}[F.signinError] || '';\n    box.innerHTML = `<h2>Sign in to Finomaly Bank</h2><p class=\"muted\" style=\"margin:-6px 0 18px\">Use your Google account. The bank remembers you on this device for 30 days.</p>${why ? `<div class=\"note n-warn\">${why}</div>` : ''}${setup ? '<div class=\"note n-warn\">Google sign-in isn\\'t set up on this site yet. The bank owner needs to add the Google client ID and secret in Vercel.</div>' : `<a class=\"btn block gbtn\" href=\"${F.signIn || '/api/auth/login'}\">${GOOGLE_SVG}Continue with Google</a>`}<p class=\"hint\" style=\"margin-top:12px\">Google shares only your name, email address and profile picture with the bank. Your banking password and typing check come next.</p>`; return;"],
  ["${esc(m.email || 'Signed in with your Claude account')}</span></div></div>`;", "${esc(m.email || 'Signed in with Google')}</span></div></div>" + SWITCH + '`;'],
  ['${esc(a.type)} ${esc(mask(a.accountNo))}</span></div></div>', '${esc(a.type)} ${esc(mask(a.accountNo))}</span></div></div>' + SWITCH],
  ["\"Gmail isn't connected to this Claude account. Connect it in claude.ai Settings, Connectors.\"", "\"The bank's alert email isn't set up yet. The owner needs to add GMAIL_USER and GMAIL_APP_PASSWORD in Vercel.\""],
  ["'Gmail needs reconnecting in claude.ai Settings, Connectors.'", "\"Gmail refused the bank's app password. The owner needs to update GMAIL_APP_PASSWORD in Vercel.\""],
  ["from the owner's Claude account.</p>", "from the owner's Google account.</p>"],
  ["'Sign in to claude.ai first, then open this link again.'", "'Sign in with Google first.'"],
  ['Your account is tied to this Claude sign-in, so the bank recognises you whenever you open the link.', 'Your account is tied to this Google sign-in, so the bank recognises you whenever you come back.'],
  ['and only from your own Claude account.</p>', 'and only from your own Google account.</p>'],
  ["Open Share at the top of this console and add each friend's Gmail as an Editor. Viewers from outside your organisation can look but can't open an account. Each friend signs in to claude.ai with their Google account, and the bank remembers them by that sign-in.",
   "Send friends this site's link (Copy link, at the top of this console). Each friend signs in with their Google account, and the bank remembers them by that sign-in. Only your Google account, the one set as OWNER_EMAIL, can open this console."],
  ['<claude-share></claude-share>', `<button class="btn ghost sm" type="button" onclick="navigator.clipboard?.writeText(location.origin).then(()=>{this.textContent='Link copied'})">Copy link</button>`],
  ["\"Your access to this page doesn't let you save. Ask the bank owner to add your Gmail as an Editor of the page.\"", "'The bank refused that change. Sign in again, then retry.'"],
  ['id="oEmail" type="email" autocomplete="email" inputmode="email" value="${esc(p.email)}">', 'id="oEmail" type="email" autocomplete="email" inputmode="email" value="${esc(S.me?.email || p.email)}" readonly><small class="hint">Alerts go to the Gmail you signed in with.</small>'],
  ['id="cEmail" type="email" autocomplete="email" value="${esc(a.email)}">', 'id="cEmail" type="email" autocomplete="email" value="${esc(S.me?.email || a.email)}" readonly><small class="hint">Alerts go to the Gmail you signed in with.</small>']
];
for (const [a, b] of edits) {
  const n = html.split(a).length - 1;
  if (n !== 1) throw new Error(`expected one match, found ${n}: ${a.slice(0, 80)}`);
  html = html.replace(a, () => b);
}
html = html.replace('const hot = window.claude?.hot;', () => 'const GOOGLE_SVG = `' + GOOGLE + '`;\nconst hot = window.claude?.hot;');
if (/claude\.ai|Claude account|claude-share/.test(html)) throw new Error('claude.ai wording left: ' + html.match(/.{40}(claude\.ai|Claude account|claude-share).{40}/)[0]);
fs.writeFileSync(OUT, html);
console.log('built', path.relative(process.cwd(), OUT), html.length, 'bytes');

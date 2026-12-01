/* Admin: gentle reminder to switch on two-step verification (authenticator app).
   Shown only to people whose account can see money or manage staff (administrators, branch admins, accountants) while 2-step is still OFF.
   It never blocks anything: it is a dismissible note at the top of the page and a shortcut to Admin Profile where 2-step is switched on. */
(function () {
  const EXT = window.BCTI_ADMIN_EXT;
  if (!EXT || !EXT.api) return;
  const { sb, $, V } = EXT.api;
  const KEY = 'bcti-mfa-nudge';
  let state = 'unknown';            // unknown | on | off
  let checking = false, uid = null, last = 0;
  const dismissed = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
  const relevant = (m) => m && (m.role === 'admin' || ['branch_admin', 'accountant'].includes(m.staff_title || ''));

  async function check() {
    if (checking) return; checking = true; last = Date.now();
    try {
      const { data, error } = await sb.auth.mfa.listFactors();
      state = error ? 'unknown' : ((data && data.totp || []).some((f) => f.status === 'verified') ? 'on' : 'off');
    } catch (e) { state = 'unknown'; }
    checking = false; show();
  }
  function show() {
    const v = V(); if (!v || $('#mfanudge') || state !== 'off' || dismissed() || !relevant(EXT.api.me)) return;
    if (v.querySelector('#profileview, #pf')) return;                                  // already on the profile screen
    const d = document.createElement('div'); d.id = 'mfanudge';
    d.style.cssText = 'display:flex;gap:.7rem;align-items:center;flex-wrap:wrap;margin-bottom:1rem;padding:.65rem .9rem;border-radius:.8rem;background:#fff4e5;border:1px solid #f1d19a;color:#7a4a00;font-size:.86rem';
    d.innerHTML = '<span><b>Protect this account.</b> Turn on two-step verification so a stolen password alone cannot open student and fee records.</span>' +
      '<button class="btn btn-primary btn-sm" type="button" id="mfago">Set up now</button><button class="btn btn-ghost btn-sm" type="button" id="mfano">Remind me later</button>';
    v.prepend(d);
    $('#mfago').addEventListener('click', () => EXT.api.go('profile'));
    $('#mfano').addEventListener('click', () => { try { sessionStorage.setItem(KEY, '1'); } catch (e) { /* ignore */ } d.remove(); });
  }
  new MutationObserver(() => {
    const m = EXT.api.me, u = m && m.user_id;
    if (!u) { state = 'unknown'; uid = null; return; }
    if (u !== uid) { uid = u; state = 'unknown'; }
    if (state === 'unknown' || (state === 'off' && Date.now() - last > 60000)) check(); else show();
  }).observe(document.body, { childList: true, subtree: true });
})();

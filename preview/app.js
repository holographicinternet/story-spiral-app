/* Story Spiral — a story passed around a circle. The same page runs on the web and inside the iPhone app.
   Back end: Supabase (accounts, turn rules, audio, live updates) and the functions in supabase/functions.
   Add ?mock to the address to play against a stand-in back end in this browser.            */
{
const SUPABASE_URL = 'https://iukykyccmveuwlnnynqk.supabase.co';
const SUPABASE_KEY = 'sb_publishable_y2eeA0Y9_qp5dUlD8LwZjA_TeWc-XSP'; // publishable: safe in the page; the database rules do the guarding

const WEB = 'https://holographicinternet.github.io/story-spiral-app/';   // where links lead, also from inside the iPhone app
const NATIVE = window.webkit?.messageHandlers?.spiral || null;
const nativeWaits = new Map(); let nativeN = 0;
const native = (type, o = {}) => new Promise((res, rej) => { const id = ++nativeN; nativeWaits.set(id, {res, rej}); NATIVE.postMessage({...o, type, id}); });
const linkTo = hash => (NATIVE ? WEB : location.origin + location.pathname + location.search) + hash;
// the screen inside a pasted or opened link, if it is one of ours
const hashIn = t => { t = String(t || ''); const m = t.match(/#\/(join\/[0-9a-f]{16}(?:\/[0-9a-f-]{36})?|listen\/[0-9a-f]{32}|s\/[0-9a-f-]{36})/i); if (m) return '#/' + m[1]; const c = t.trim().match(/^[0-9a-f]{16}$/i); return c ? '#/join/' + c[0] : null; };
let ME = null;   // your profile, once signed in

const $ = id => document.getElementById(id);
const view = $('view');
const PLAY = '<svg viewBox="0 0 16 16"><path d="M3.5 1.5l11 6.5-11 6.5z" fill="currentColor"/></svg>';
const WAVE = '<svg viewBox="0 0 24 24" fill="none" stroke="#1a1714" stroke-width="1.6" stroke-linecap="round"><path d="M2 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0"/><path d="M2 17c2-3 4-3 6 0s4 3 6 0 4-3 6 0" opacity=".5"/></svg>';
const SPIN = '<svg viewBox="0 0 16 16" class="spin"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="24 40" stroke-linecap="round"/></svg>';
const PAUSE = '<svg viewBox="0 0 16 16"><rect x="3" y="1.5" width="3.6" height="13" fill="currentColor"/><rect x="9.4" y="1.5" width="3.6" height="13" fill="currentColor"/></svg>';
// Palette (brief): each seat has a voice colour; text uses a readable ink of it; keyword fills are pale.
const SEAT = ['#EF3A9D', '#3155A4', '#FF4815', '#009B58', '#F9C900', '#008D91', '#65BFEB'];
const seatColor = seat => SEAT[((seat || 0) % SEAT.length + SEAT.length) % SEAT.length];
const INK = {'#ef3a9d': '#C91F7E', '#ff4815': '#D23A0C', '#009b58': '#00854B', '#f9c900': '#8C6F00', '#65bfeb': '#1C78AA'};
const inkOf = c => INK[String(c || '').toLowerCase()] || c || 'var(--ink)';
const ON = {'#f9c900': '#171717', '#65bfeb': '#171717'};
const onOf = c => ON[String(c || '').toLowerCase()] || '#FFFFFF';
const PALE = {'#65e849': '#9BDDAE', '#009e49': '#9BDDAE', '#62a8e5': '#A6D9F2', '#00b5b0': '#9ADBD7', '#008d91': '#9ADBD7', '#ffbf00': '#F9C900', '#ffe800': '#F9D600',
  '#ff48b0': '#F6BBD5', '#3255a4': '#B3C3E8', '#bc75d1': '#DFC3EB', '#7652a2': '#CDBCE3', '#ff5c24': '#FFBCA6', '#f02832': '#F8AEB1', '#91405c': '#DDB0C0'};
const pale = b => PALE[String(b || '').toLowerCase()] || b;
const lum = h => { const n = parseInt(String(h).slice(1), 16); return ((n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114) / 255; };
const gcol = g => { const c = (GLYPHS[g] || GLYPHS.theme).c; return lum(c) > .62 ? '#171717' : c; };   // a glyph on a pale fill
// Highlights are the story's own threads, found by the narrator: characters (pink), places (blue), objects (green),
// themes (yellow). First mention gets a fill and its symbol; when a thread comes back it gets a fine line.
const KIND = {character: ['#FF48B0', 'person'], place: ['#62A8E5', 'mountain'], object: ['#65E849', 'key'], theme: ['#FFE800', 'star']};
const sing = w => w.replace(/(?<=\w{3})(es|s)$/, '');
function threadMarks(toks, threads, seen) {
  const pats = [];
  (threads || []).forEach(t => (t.terms || []).forEach(term => { const ws = tokens(String(term)).map(x => sing(x.n)).filter(Boolean); if (ws.length) pats.push({t, ws}); }));
  pats.sort((a, b) => b.ws.length - a.ws.length);
  const out = toks.map(() => null);
  for (let i = 0; i < toks.length; i++) {
    const p = pats.find(p => p.ws.every((w, j) => toks[i + j] && sing(toks[i + j].n) === w)); if (!p) continue;
    const [band, g0] = KIND[p.t.kind] || KIND.theme, g = GLYPHS[p.t.glyph] ? p.t.glyph : g0, key = String(p.t.label).toLowerCase(), again = seen.has(key);
    seen.add(key);
    p.ws.forEach((_, j) => { out[i + j] = {g, band, again, lead: j === 0}; });
    i += p.ws.length - 1;
  }
  return out;
}
// whole: the story-level threads (Collective, or a Surprise reveal that has ended); otherwise each passage's own
function storyMarks(list, whole) {
  const seen = new Set(), out = new Map();
  [...list].sort((a, b) => a.n - b.n).forEach(s => out.set(s.id, threadMarks(tokens(s.transcript || ''), whole || s.threads, seen)));
  return out;
}
const wholeOf = st => (st.mode === 'collective' || st.status === 'ended') ? st.threads : null;
// ask the narrator to catch up (quietly; it's only notes)
const narrating = new Set();
function narrate(storyId, force) { const k = storyId + (force ? '!' : ''); if (narrating.has(k) || !api.narrate) return; narrating.add(k); api.narrate(storyId, force).then(r => { if (!r?.skipped) document.dispatchEvent(new CustomEvent('narrated', {detail: storyId})); }).catch(() => {}).finally(() => setTimeout(() => narrating.delete(k), 4000)); }
const MODES = {corpse: 'Surprise reveal', collective: 'Collective'};
const LOOKS = ['swiss', 'type', 'pervette'];
let LOOK = (() => { const q = new URLSearchParams(location.search).get('look'); let l = q; if (!l) { try { l = localStorage.getItem('ssa-look'); } catch (e) {} } if (!LOOKS.includes(l)) l = 'type'; /* Typewriter is the default look */ if (q) { try { localStorage.setItem('ssa-look', l); } catch (e) {} } return l; })();
document.documentElement.dataset.look = LOOK;
const WINDOWS = [[5, '5 min'], [10, '10 min'], [60, '1 hour'], [720, '12 hours'], [1440, '1 day'], [2880, '2 days'], [7200, '5 days'], [0, 'No time limit']];

let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => t.style.opacity = 0, 3200); }
const errText = e => (e && (e.message || e.error_description || e.error)) || String(e);
const getName = () => { try { return localStorage.getItem('ssa-name') || ''; } catch (e) { return ''; } };
const setName = n => { try { localStorage.setItem('ssa-name', n); } catch (e) {} };

/* ---------------- back end ---------------- */
function supabaseApi() {
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {auth: {persistSession: true, autoRefreshToken: true}});
  const ok = r => { if (r.error) throw r.error; return r.data; };
  let uid = null;
  return {
    async init() { const {data: {session}} = await sb.auth.getSession(); sb.auth.onAuthStateChange((ev, x) => { uid = x?.user?.id || null; if (ev === 'PASSWORD_RECOVERY') setTimeout(newPasswordView, 50); if (ev === 'SIGNED_OUT' && ME) { ME = null; paintMe(); setTimeout(route, 0); } }); return uid = session?.user?.id || null; },
    async signUp(email, password, name) { const d = ok(await sb.auth.signUp({email, password, options: {data: {name}, emailRedirectTo: WEB}})); if (!d.session) throw new Error('Check your email for a link to finish making your account.'); uid = d.user.id; },
    async signIn(email, password) { uid = ok(await sb.auth.signInWithPassword({email, password})).user.id; },
    async appleSignIn(r) { uid = ok(await sb.auth.signInWithIdToken({provider: 'apple', token: r.token, nonce: r.nonce})).user.id; },
    async signOut() { if (NATIVE) { try { const r = await native('push', {ask: false}); if (r.token) await sb.rpc('forget_device', {p_token: r.token}); } catch (e) {} } await sb.auth.signOut({scope: 'local'}); uid = null; },
    forgot: async email => ok(await sb.auth.resetPasswordForEmail(email, {redirectTo: WEB})),
    setPassword: async password => ok(await sb.auth.updateUser({password})),
    profile: async () => ok(await sb.from('profiles').select('*').eq('user_id', uid).maybeSingle()),
    saveProfile: async o => ok(await sb.rpc('save_profile', {p_name: o.name ?? null, p_ai_ok: o.ai_ok ?? null, p_email_turns: o.email_turns ?? null})),
    saveAi: async (voice, words) => ok(await sb.rpc('save_ai', {p_voice: voice ?? null, p_words: words ?? null})),
    saveDevice: async (t, sandbox) => ok(await sb.rpc('save_device', {p_token: t, p_sandbox: !!sandbox})),
    async deleteAccount() { const r = await sb.functions.invoke('account', {body: {action: 'delete'}}); if (r.error || r.data?.error) throw new Error(r.data?.error || 'That didn’t work. Try again in a moment.'); await sb.auth.signOut({scope: 'local'}); uid = null; },
    myBlocks: async () => ok(await sb.rpc('my_blocks')), block: async (u, on) => ok(await sb.rpc('block_person', {p_user: u, p_on: on})),
    report: async (reason, o) => ok(await sb.rpc('report', {p_reason: reason, p_story: o.story || null, p_section: o.section || null, p_user: o.user || null})),
    reportShared: async (token, reason) => ok(await sb.rpc('report_shared', {p_token: token, p_reason: reason})),
    amAdmin: async () => ok(await sb.rpc('am_admin')), admin: async () => ok(await sb.rpc('admin_overview')),
    adminBanish: async (u, on) => ok(await sb.rpc('admin_banish', {p_user: u, p_on: on})), adminStory: async (id, down) => ok(await sb.rpc('admin_story', {p_story: id, p_down: down})),
    adminPart: async id => ok(await sb.rpc('admin_take_down_part', {p_section: id})), adminResolve: async id => ok(await sb.rpc('admin_resolve', {p_report: id})),
    invite: async c => ok(await sb.from('circle_invites').select('code').eq('circle_id', c).maybeSingle())?.code,
    resetInvite: async c => ok(await sb.rpc('reset_invite', {p_circle: c})), leaveCircle: async c => ok(await sb.rpc('leave_circle', {p_circle: c})),
    removePlayer: async (c, u) => ok(await sb.rpc('remove_player', {p_circle: c, p_user: u})), wake: async st => ok(await sb.rpc('wake_story', {p_story: st})),
    shareToken: async st => ok(await sb.from('shares').select('token,shared_by').eq('story_id', st).maybeSingle()),
    shareStory: async st => ok(await sb.rpc('share_story', {p_story: st})), unshareStory: async st => ok(await sb.rpc('unshare_story', {p_story: st})),
    keepShare: async t => ok(await sb.rpc('keep_share', {p_token: t})), dropShare: async st => ok(await sb.rpc('drop_share', {p_story: st})), sharedWithMe: async () => ok(await sb.rpc('shared_with_me')),
    async listen(token) { const r = await sb.functions.invoke('listen', {body: {token}}); if (r.error || r.data?.error) return null; return r.data; },
    uid: () => uid,
    myCircles: async () => ok(await sb.from('circles').select('*').order('created_at', {ascending: false})),
    circle: async id => ok(await sb.from('circles').select('*').eq('id', id).maybeSingle()),
    players: async c => ok(await sb.from('players').select('*').eq('circle_id', c).order('seat')),
    stories: async c => ok(await sb.from('stories').select('*').eq('circle_id', c).order('created_at', {ascending: false})),
    allMyStories: async () => ok(await sb.from('stories').select('*').order('updated_at', {ascending: false})),
    story: async id => ok(await sb.from('stories').select('*').eq('id', id).maybeSingle()),
    sections: async s => ok(await sb.from('sections').select('*').eq('story_id', s).order('n')),
    createCircle: async name => ok(await sb.rpc('create_circle', {p_name: name})),
    joinCircle: async code => ok(await sb.rpc('join_circle', {p_code: code})),
    startStory: async o => ok(await sb.rpc('start_story', {p_circle: o.circle, p_title: o.title, p_mode: o.mode, p_window_minutes: o.window, p_max_turns: o.maxTurns || null})),
    submit: async (story, path, duration, transcript, segments) => ok(await sb.rpc('submit_section', {p_story: story, p_audio_path: path, p_duration: duration, p_transcript: transcript, p_segments: segments || null})),
    tick: async story => ok(await sb.rpc('tick_story', {p_story: story})),
    endStory: async story => ok(await sb.rpc('end_story', {p_story: story})),
    invitePreview: async (code, story) => ok(await sb.rpc('invite_preview', {p_code: code, p_story: story})),
    skipTurn: async story => ok(await sb.rpc('skip_turn', {p_story: story})),
    setHidden: async (story, on) => ok(await sb.rpc('set_story_hidden', {p_story: story, p_on: on})),
    finished: async () => ok(await sb.from('stories').select('*').eq('status', 'ended').order('updated_at', {ascending: false})),
    updateTranscript: async (sec, text) => ok(await sb.rpc('update_transcript', {p_section: sec, p_transcript: text})),
    async upload(path, blob, type) { ok(await sb.storage.from('sections').upload(path, blob, {contentType: type, upsert: false})); },
    async audioUrl(path) { const r = await sb.storage.from('sections').createSignedUrl(path, 3600); if (r.error) throw r.error; return r.data.signedUrl; },
    async narrate(story, force) { const r = await sb.functions.invoke('narrate', {body: {story, force: !!force}}); if (r.error) throw r.error; return r.data; },
    async transcribe(path) {
      const r = await sb.functions.invoke('transcribe', {body: {path}});
      if (r.error) { let msg = r.error.message; try { const b = await r.error.context.json(); msg = b.error || msg; } catch (e) {} throw new Error(msg); }
      if (r.data?.error) throw new Error(r.data.error);
      return r.data;
    },
    watch(tables, cb) {
      const ch = sb.channel('w' + Math.random().toString(36).slice(2));
      for (const [table, filter] of tables) ch.on('postgres_changes', {event: '*', schema: 'public', table, ...(filter ? {filter} : {})}, cb);
      ch.subscribe();
      return () => sb.removeChannel(ch);
    },
  };
}
const api = /[?&]mock\b/.test(location.search) && window.mockApi ? window.mockApi() : supabaseApi();
{ const raw = api.players; api.players = async c => (await raw(c)).map(p => ({...p, color: seatColor(p.seat)})); }
{ const raw = api.audioUrl, cache = new Map(); const primeUrl = (p, u) => cache.set(p, {u, exp: Date.now() + 50 * 60000}); api.prime = primeUrl; api.audioUrl = async p => { const c = cache.get(p); if (c && c.exp > Date.now()) return c.u; const u = await raw(p); cache.set(p, {u, exp: Date.now() + 50 * 60000}); return u; }; }
const setMe = players => { const me = players.find(p => p.user_id === api.uid()); const c = me ? me.color : '#171717'; document.documentElement.style.setProperty('--me', c); document.documentElement.style.setProperty('--me-on', onOf(c)); };

/* ---------------- turn state ---------------- */
const deadline = st => st.window_minutes > 0 ? new Date(st.turn_started_at).getTime() + st.window_minutes * 60000 : Infinity;   // 0 = no time limit
function turnState(st, players) {
  const me = players.find(p => p.user_id === api.uid());
  const holder = players.find(p => p.seat === st.turn_seat);
  const now = Date.now(), d = deadline(st);
  if (st.status === 'ended') return {kind: 'ended', holder, me};
  if (st.turn_count > 0 && players.length < 2) return {kind: 'alone', holder, me};   // nobody to pass to yet: it waits for the next person to join
  if (me && holder && me.seat === holder.seat && !(now > d && (st.idle_passes || 0) >= players.length)) return {kind: 'mine', holder, me, left: d - now};
  if (now > d && (st.idle_passes || 0) >= players.length) return {kind: 'resting', holder, me};   // a whole round with no voice: it waits to be woken
  if (now > d) return {kind: 'passing', holder, me};   // time's up: it moves to the next person on the next tick
  return {kind: 'waiting', holder, me, left: d - now};
}
const clock = ms => { if (!isFinite(ms)) return ''; ms = Math.max(0, ms); const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${String(s % 60).padStart(2, '0')}`; };
function turnLine(ts) {
  if (ts.kind === 'ended') return 'Complete';
  if (ts.kind === 'resting') return 'Resting';
  if (ts.kind === 'alone') return 'Waiting for someone to join';
  if (ts.kind === 'mine') return !isFinite(ts.left) ? 'Your turn' : ts.left <= 0 ? 'Time’s up · passing on' : `Your turn · ${clock(ts.left)} left`;
  if (ts.kind === 'passing') return `Time’s up · passing on`;
  return `${ts.holder ? ts.holder.name : 'Someone'}'s turn${isFinite(ts.left) ? ' · ' + clock(ts.left) : ''}`;
}

/* ---------------- router ---------------- */
let cleanup = [];
function leave() { cleanup.forEach(f => { try { f(); } catch (e) {} }); cleanup = []; }
function every(ms, f) { const t = setInterval(f, ms); cleanup.push(() => clearInterval(t)); }
let lastHash = null;
async function route() {
  leave(); setCrumb('#/', 'Story Spiral'); if (location.hash !== lastHash) { lastHash = location.hash; scrollTo(0, 0); }
  const h = location.hash.replace(/^#\/?/, '');
  const [a, b, c] = h.split('/');
  try {
    if (a === 'listen' && b) return c === 'print' ? printView(null, b) : listenView(b);
    if (a === 'join' && b && !api.uid()) return joinView(b, c);
    if (!api.uid()) return signInView();
    if (!ME) await loadMe();
    if (ME?.banned_at) { view.innerHTML = `<h2>This account is closed</h2><p class="sub">You can’t use Story Spiral with it any more. If you think that’s a mistake, write to <a href="mailto:${CONTACT}">${CONTACT}</a>.</p><button class="link" id="out">Sign out</button>`; $('out').onclick = async () => { await api.signOut(); ME = null; paintMe(); go('#/'); route(); }; return; }
    if (!ME?.name) return nameView();
    if (a === 'you') return await youView();
    if (a === 'admin') return await adminView();
    if (a === 'join' && b) return await joinView(b, c);
    if (a === 'new') return newCircleView();
    if (a === 'c' && b && c === 'new') return await newStoryView(b);
    if (a === 'c' && b) return await circleView(b);
    if (a === 's' && b && c === 'turn') return await turnView(b);
    if (a === 's' && b && c === 'print') return await printView(b);
    if (a === 's' && b) return await storyView(b);
    if (a === 'archive') return await archiveView();
    return await homeView();
  } catch (e) { view.innerHTML = `<p class="err">Something went wrong: ${esc(errText(e))}</p><a class="btn" href="#/">Home</a>`; }
}
addEventListener('hashchange', route);
async function loadMe() { ME = api.uid() ? await api.profile() : null; if (ME?.name) setName(ME.name); paintMe(); askPush(false); }
// the header carries the way back: the key goes home, the label says where back leads
function setCrumb(href, label) { const c = $('crumb'); if (!c) return; c.href = href || '#/'; c.textContent = label; }
let lastTap = null; document.addEventListener('pointerdown', e => { lastTap = e.target.closest('button, a'); }, true);
// a small confirmation right beside the thing you pressed
function confirmBeside(el, text) { if (!el || !el.isConnected) return toast(text); el.parentElement.querySelectorAll(':scope > .ok').forEach(x => x.remove()); el.insertAdjacentHTML('afterend', `<span class="ok" role="status">${esc(text)}</span>`); setTimeout(() => el.parentElement?.querySelector(':scope > .ok')?.remove(), 2300); }
const go = h => { if (location.hash === h) route(); else location.hash = h; };
function paintMe() { $('meBtn').innerHTML = ME ? `<i></i>${esc(ME.name || 'You')}` : 'Sign in'; }
function paintLooks() { document.querySelectorAll('button[data-look]').forEach(b => b.setAttribute('aria-pressed', b.dataset.look === LOOK)); }
document.querySelectorAll('button[data-look]').forEach(b => b.onclick = () => { LOOK = b.dataset.look; try { localStorage.setItem('ssa-look', LOOK); } catch (e) {} document.documentElement.dataset.look = LOOK; paintLooks(); route(); });
paintLooks();
$('meBtn').onclick = () => { if (ME) go('#/you'); else { leave(); signInView('', 'in'); } };

/* ---------------- people: sign in, your account ---------------- */
const CONTACT = 'play@infinitegame.cards';
const RULES = `By carrying on you agree to the <a href="rules.html">circle rules</a> and <a href="privacy.html">privacy notes</a>.`;
// Signing in. `intro` says what's waiting behind it (an invitation, usually).
function signInView(intro = '', mode = 'up') {
  setCrumb('#/', 'Story Spiral');
  const up = mode === 'up', lost = mode === 'lost';
  view.innerHTML = `${intro || `<div class="hero">${heroSpiral()}<h1>Story Spiral</h1><p>A story passed around a circle of voices. Each one carries it on, and it comes back changed.</p></div>`}
    <form id="f" class="signin"><h3>${up ? 'Make your account' : lost ? 'Forgotten password' : 'Welcome back'}</h3>
      ${NATIVE && !lost ? '<button class="btn apple" id="apple" type="button">Continue with Apple</button><p class="or">or with email</p>' : ''}
      ${up ? `<div class="field"><label for="pn">Your name in the circle</label><input class="in" id="pn" required maxlength="40" autocomplete="nickname" value="${esc(getName())}"></div>` : ''}
      <div class="field"><label for="em">Email</label><input class="in" id="em" type="email" required autocomplete="email" autocapitalize="off"></div>
      ${lost ? '' : `<div class="field"><label for="pw">Password</label><input class="in" id="pw" type="password" required minlength="8" autocomplete="${up ? 'new-password' : 'current-password'}">${up ? '<small>At least 8 characters.</small>' : ''}</div>`}
      <p class="err" id="er"></p>
      <div class="row"><button class="btn" id="goIn">${up ? 'Make my account' : lost ? 'Send me a link' : 'Sign in'}</button>
        <button class="link" type="button" id="swap">${up ? 'I have an account' : 'Make an account'}</button>${up ? '' : `<button class="link" type="button" id="lost">${lost ? 'Back to sign in' : 'Forgotten password'}</button>`}</div>
      <p class="note">${up ? RULES : ''}</p></form>`;
  $('swap').onclick = () => signInView(intro, up ? 'in' : 'up');
  if ($('lost')) $('lost').onclick = () => signInView(intro, lost ? 'in' : 'lost');
  const done = async () => { await loadMe(); route(); };
  if ($('apple')) $('apple').onclick = async () => { try { const r = await native('apple'); if (r.name) setName(r.name); await api.appleSignIn(r); await done(); } catch (e) { if (!/cancel/i.test(errText(e))) $('er').textContent = errText(e); } };
  $('f').onsubmit = async e => {
    e.preventDefault(); const em = $('em').value.trim(), b = $('goIn'); $('er').textContent = ''; b.disabled = true;
    try {
      if (lost) { await api.forgot(em); $('er').textContent = ''; toast('If that email has an account, a link is on its way.'); }
      else if (up) { const n = $('pn').value.trim(); setName(n); await api.signUp(em, $('pw').value, n); await done(); }
      else { await api.signIn(em, $('pw').value); await done(); }
    } catch (er) { $('er').textContent = errText(er); } finally { b.disabled = false; }
  };
}
// after a reset link: choose a new password
function newPasswordView() {
  view.innerHTML = `<form id="f" class="signin"><h3>Choose a new password</h3><div class="field"><label for="pw">New password</label><input class="in" id="pw" type="password" required minlength="8" autocomplete="new-password"></div><p class="err" id="er"></p><button class="btn">Save it</button></form>`;
  $('f').onsubmit = async e => { e.preventDefault(); try { await api.setPassword($('pw').value); toast('Saved.'); go('#/'); } catch (er) { $('er').textContent = errText(er); } };
}
// signed in without a name yet (Apple can keep it back)
function nameView() {
  view.innerHTML = `<form id="f" class="signin"><h3>What should the circle call you?</h3><div class="field"><label for="pn">Your name in the circle</label><input class="in" id="pn" required maxlength="40" value="${esc(getName())}"></div><p class="err" id="er"></p><button class="btn">That’s me</button><p class="note">${RULES}</p></form>`;
  $('f').onsubmit = async e => { e.preventDefault(); try { ME = await api.saveProfile({name: $('pn').value.trim()}); setName(ME.name); paintMe(); route(); } catch (er) { $('er').textContent = errText(er); } };
}
async function youView() {
  setCrumb('#/', '← Story Spiral');
  const [blocks, admin] = await Promise.all([api.myBlocks(), api.amAdmin()]);
  view.innerHTML = `<h2>You</h2>
    <form id="f"><div class="field"><label for="pn">Your name in the circle</label><input class="in" id="pn" required maxlength="40" value="${esc(ME.name)}"></div><button class="btn">Save</button></form>
    <div class="you"><div class="k">Your voice</div>
      ${NATIVE ? `<p class="note">Your recordings are turned into words on this phone. They’re never sent to OpenAI.</p><label class="tick"><input type="checkbox" id="ai" ${ME.ai_ok ? 'checked' : ''}><span>Use my words for the story’s notes<small>Sends the words, not your voice, to OpenAI for the “So far” notes and highlights.</small></span></label>`
        : `<label class="tick"><input type="checkbox" id="ai" ${ME.voice_ok && ME.ai_ok ? 'checked' : ''}><span>Write out my recordings for me<small>Sends them to OpenAI to be turned into words, and uses the words for the story’s short notes. When this is off, you type out what you said before you pass a part on.</small></span></label>`}
      <label class="tick"><input type="checkbox" id="mail" ${ME.email_turns ? 'checked' : ''}><span>Email me when a story comes round to me</span></label>
      ${NATIVE ? '<div class="row"><button class="link" id="push">Turn on alerts on this phone</button></div>' : ''}</div>
    ${blocks.length ? `<div class="you"><div class="k">People you’ve blocked</div>${blocks.map(b => `<div class="prow"><span>${esc(b.name)}</span><button class="link small" data-unblock="${b.user_id}">Unblock</button></div>`).join('')}</div>` : ''}
    <div class="you"><div class="k">Everything else</div><div class="links">
      ${admin ? '<a class="link" href="#/admin">Admin</a>' : ''}<a class="link" href="rules.html">Circle rules</a><a class="link" href="privacy.html">Privacy</a><a class="link" href="mailto:${CONTACT}">Write to us</a>
      <button class="link" id="out">Sign out</button><button class="link danger" id="del">Delete my account</button></div></div>`;
  $('f').onsubmit = async e => { e.preventDefault(); try { ME = await api.saveProfile({name: $('pn').value.trim()}); setName(ME.name); paintMe(); toast('Saved.'); } catch (er) { toast(errText(er)); } };
  const flip = (id, key) => $(id).onchange = async () => { try { ME = await api.saveProfile({[key]: $(id).checked}); toast('Saved.'); } catch (er) { $(id).checked = !$(id).checked; toast(errText(er)); } };
  flip('mail', 'email_turns');
  $('ai').onchange = async () => { const v = $('ai').checked; try { ME = await api.saveAi(NATIVE ? null : v, v); toast('Saved.'); } catch (er) { $('ai').checked = !v; toast(errText(er)); } };
  if ($('push')) $('push').onclick = () => askPush(true);
  view.querySelectorAll('[data-unblock]').forEach(b => b.onclick = async () => { try { await api.block(b.dataset.unblock, false); youView(); } catch (e) { toast(errText(e)); } });
  $('out').onclick = async () => { try { await api.signOut(); } catch (e) {} ME = null; paintMe(); go('#/'); };
  $('del').onclick = async () => {
    if (!confirm('Delete your account? Your recordings and your words are removed from every story, and this can’t be undone.')) return;
    if (!confirm('Are you sure? The parts you told will be gone for everyone in your circles.')) return;
    $('del').textContent = 'Deleting…'; try { await api.deleteAccount(); ME = null; setName(''); paintMe(); toast('Your account is deleted.'); go('#/'); } catch (e) { $('del').textContent = 'Delete my account'; toast(errText(e)); }
  };
}
// Who writes out a recording: the iPhone does it by itself; on the web it's OpenAI, if this person has said yes.
const canWriteOut = () => !!NATIVE || !!ME.voice_ok;
const mustAskAi = () => NATIVE ? ME.ai_ok == null : ME.voice_ok == null;
// asked once, before a first recording
function askAi(el, then) {
  el.innerHTML = NATIVE ? `<div class="ask"><h3>May your words help keep the story’s notes?</h3>
    <p>Your recording is turned into words here on your phone, and your voice is never sent to another company to do it.</p>
    <p>The story also keeps short “So far” notes and highlights. To write those, the <b>words</b> are sent to <b>OpenAI</b>, another company.</p>
    <p class="note">If you say no, your part is still in the story, just not in its notes. You can change this any time under your name.</p>
    <div class="row"><button class="btn me-col" id="aiY">Yes, use my words</button><button class="link" id="aiN">No, leave mine out</button></div></div>`
  : `<div class="ask"><h3>Shall we write out your voice?</h3>
    <p>Every part joins the spiral as words. To turn your recording into words, it’s sent to <b>OpenAI</b>, another company. The words are also used to keep the story’s short “So far” notes.</p>
    <p class="note">If you’d rather not, nothing you record is sent to them, and you type out what you said before you pass it on. You can change this any time under your name.</p>
    <div class="row"><button class="btn me-col" id="aiY">Yes, write it out</button><button class="link" id="aiN">No, I’ll type my words</button></div></div>`;
  const pick = v => async () => { try { ME = await api.saveAi(NATIVE ? null : v, v); then(); } catch (e) { toast(errText(e)); } };
  $('aiY').onclick = pick(true); $('aiN').onclick = pick(false);
}
/* ---------------- report and block ---------------- */
async function reportThing(what, send) {
  const why = prompt(`What’s wrong with ${what}? We read every report.`); if (why === null) return;
  try { await send(why.trim()); toast('Thank you. We’ll look at it.'); } catch (e) { toast(errText(e)); }
}
async function blockPerson(id, name) {
  if (!confirm(`Block ${name}? You won’t hear or read their parts any more, and they can’t join circles you start. They aren’t told.`)) return;
  try { await api.block(id, true); toast(`${name} is blocked.`); route(); } catch (e) { toast(errText(e)); }
}
/* ---------------- admin ---------------- */
async function adminView() {
  setCrumb('#/you', '← You');
  const d = await api.admin(), SRC = {person: 'From', listener: 'From a listener', filter: 'Caught by the filter'};
  const act = (el, sure, f) => el.onclick = async () => { if (sure && !confirm(sure)) return; try { await f(); adminView(); } catch (e) { toast(errText(e)); } };
  view.innerHTML = `<h2>Admin</h2><p class="sub">${[[d.counts.people, 'person', 'people'], [d.counts.circles, 'circle', 'circles'], [d.counts.stories, 'story', 'stories'], [d.counts.parts, 'part', 'parts']].map(([n, a, b]) => `${n} ${n === 1 ? a : b}`).join(' · ')}</p>
    <div class="you"><div class="k">Reports waiting (${d.reports.length})</div>${d.reports.map((r, i) => `<div class="rep"><p><b>${esc(r.reason)}</b></p>
      <p class="note">${SRC[r.source]}${r.source === 'person' ? ' ' + esc(r.reporter || 'someone who has left') : ''}${r.about ? ` · about ${esc(r.about)}` : ''}${r.title ? ` · “${esc(r.title)}”, ${esc(r.circle || '')}` : ''}${r.held ? ' · held back for now' : ''}${r.taken_down ? ' · story is down' : ''}</p>
      ${r.transcript ? `<blockquote>${esc(r.transcript)}</blockquote>` : ''}
      <div class="row">${r.audio_path ? `<button class="link small" data-hear="${i}">Listen</button>` : ''}${r.section_id && r.kind === 'voice' ? `<button class="link small" data-part="${i}">Take the part down</button>` : ''}${r.story_id ? `<button class="link small" data-story="${i}">${r.taken_down ? 'Put the story back' : 'Take the story down'}</button>` : ''}${r.about_user ? `<button class="link small danger" data-ban="${i}">Banish ${esc(r.about || 'them')}</button>` : ''}<button class="link small" data-ok="${i}">Done with this</button></div></div>`).join('') || '<p class="empty">Nothing waiting.</p>'}</div>
    <div class="you"><div class="k">People</div>${d.people.map((p, i) => `<div class="rep"><p><b>${esc(p.name || 'No name yet')}</b> <span class="note">${esc(p.email || '')} · ${p.parts} ${p.parts === 1 ? 'part' : 'parts'}${p.admin ? ' · admin' : ''}${p.banned_at ? ' · banished' : ''}</span></p>
      <div class="row">${p.circles.map((c, k) => p.admin ? '' : `<button class="link small" data-out="${i}.${k}">Remove from “${esc(c.name)}”</button>`).join('')}${p.admin ? '' : `<button class="link small danger" data-pban="${i}">${p.banned_at ? 'Let them back' : 'Banish'}</button>`}</div></div>`).join('')}</div>`;
  const R = b => d.reports[+Object.values(b.dataset)[0]], q = (s, f) => view.querySelectorAll(`[${s}]`).forEach(f);
  q('data-hear', b => b.onclick = async () => { try { audio.src = await api.audioUrl(R(b).audio_path); playingId = null; audio.play(); } catch (e) { toast(errText(e)); } });
  q('data-part', b => act(b, 'Take this part down for good? Its recording is deleted.', () => api.adminPart(R(b).section_id)));
  q('data-story', b => act(b, R(b).taken_down ? '' : 'Take this story down for everyone? You can put it back later.', () => api.adminStory(R(b).story_id, !R(b).taken_down)));
  q('data-ban', b => act(b, 'Banish them from the whole app? They leave every circle and can’t come back with this email or Apple account. Their past parts stay.', () => api.adminBanish(R(b).about_user, true)));
  q('data-ok', b => act(b, '', () => api.adminResolve(R(b).id)));
  q('data-pban', b => { const p = d.people[+b.dataset.pban]; act(b, p.banned_at ? '' : `Banish ${p.name} from the whole app? They leave every circle and can’t come back with this email or Apple account. Their past parts stay.`, () => api.adminBanish(p.user_id, !p.banned_at)); });
  q('data-out', b => { const [i, k] = b.dataset.out.split('.'), p = d.people[i], c = p.circles[k]; act(b, `Remove ${p.name} from “${c.name}”? The circle gets a new invite link.`, () => api.removePlayer(c.id, p.user_id)); });
}
/* ---------------- the iPhone app around this page (absent on the web) ---------------- */
function haptic(kind) { if (NATIVE) NATIVE.postMessage({type: 'haptic', kind}); else if (kind !== 'tick' && navigator.vibrate) try { navigator.vibrate(10); } catch (e) {} }
async function askPush(say) {
  if (!NATIVE || !ME) return;
  try { const r = await native('push', {ask: !!say}); if (r.token) { await api.saveDevice(r.token, r.sandbox); if (say) toast('Alerts are on.'); } else if (say) toast('Alerts are off for Story Spiral in your iPhone’s Settings.'); } catch (e) { if (say) toast(errText(e)); }
}
if (NATIVE) window.SpiralNative = {
  reply(id, ok, data) { const p = nativeWaits.get(id); if (!p) return; nativeWaits.delete(id); ok ? p.res(data || {}) : p.rej(new Error(data?.error || 'Something went wrong')); },
  open(link) { const h = hashIn(link); if (h) go(h); },
  resumed() { document.dispatchEvent(new Event('app-resumed')); },
  level(v) { document.documentElement.style.setProperty('--lvl', v); },
};

/* ---------------- home ---------------- */
// The opening composition: the invitation itself written round a spiral, with a few coloured voices on it.
function heroSpiral() {
  const C = 210, r0 = 52, r1 = 196, gap = 25, turns = (r1 - r0) / gap, pts = [];
  for (let th = 0; th <= turns * 2 * Math.PI; th += .04) { const r = r0 + gap * th / (2 * Math.PI), a = th - Math.PI / 2; pts.push(`${(C + r * Math.cos(a)).toFixed(1)} ${(C + r * Math.sin(a)).toFixed(1)}`); }
  const lines = [['A story goes out around the circle', '#EF3A9D'], ['and comes back changed.', '#3155A4'], ['Listen to where the last voice left it,', '#FF4815'], ['then let it come through.', '#009B58'], ['Follow the voice before you.', '#008D91']];
  let spans = '', k = 0, n = 0; while (n < 640) { const [t, c] = lines[k++ % lines.length]; spans += `<tspan fill="${c}">${esc(t)} · </tspan>`; n += t.length + 3; }
  const dot = (f, c) => { const th = f * turns * 2 * Math.PI, r = r0 + gap * th / (2 * Math.PI) + 4.5, a = th - Math.PI / 2; return `<circle cx="${(C + r * Math.cos(a)).toFixed(1)}" cy="${(C + r * Math.sin(a)).toFixed(1)}" r="7" fill="${c}"/>`; };
  const dots = [[.12, '#F9C900'], [.27, '#65BFEB'], [.41, '#EF3A9D'], [.56, '#009B58'], [.68, '#FF4815'], [.83, '#F9C900'], [.93, '#3155A4']].map(([f, c]) => dot(f, c)).join('');
  return `<svg viewBox="0 0 420 420" role="img" aria-label="A spiral of words: a story goes out around the circle and comes back changed.">
    <defs><path id="heroPath" d="M${pts.join(' L')}"/><radialGradient id="heroFade"><stop offset="78%" stop-color="#fff"/><stop offset="100%" stop-color="#000"/></radialGradient><mask id="heroMask"><rect width="420" height="420" fill="url(#heroFade)"/></mask></defs>
    <g mask="url(#heroMask)"><g class="heroTurn">${dots}<text font-family="Inter, Helvetica, Arial, sans-serif" font-size="14.5" font-weight="500" letter-spacing=".2"><textPath href="#heroPath">${spans}</textPath></text></g></g>
    <image href="key-mark.png" x="${C - 38}" y="${C - 22}" width="76" height="44"/></svg>`;
}
// Home: people arrive by invitation, so it orients them — what's waiting for you, then your circles.
// Starting a circle is a small link at the bottom for now.
const pasteForm = `<form class="paste" id="pasteF"><input class="in" id="pasteI" placeholder="Paste an invite or a story link" aria-label="Paste an invite or a story link" autocapitalize="off" autocomplete="off"><button class="btn">Open</button></form>`;
function wirePaste() { if ($('pasteF')) $('pasteF').onsubmit = e => { e.preventDefault(); const h = hashIn($('pasteI').value); if (h) go(h); else toast('That doesn’t look like a Story Spiral link.'); }; }
async function homeView() {
  const [circles, stories] = await Promise.all([api.myCircles(), api.allMyStories()]);
  if (!circles.length) {
    view.innerHTML = `<div class="hero">${heroSpiral()}
        <h1>Story Spiral</h1><p>A story passed around a circle of voices. Each one carries it on, and it comes back changed.</p>
        <p style="color:var(--ink)">Story Spiral is played in circles, by invitation. Open the invite link you were sent, paste it here, or start a circle of your own.</p></div>
      ${pasteForm}
      <p class="note" style="margin-top:40px;text-align:center"><a class="link small" href="#/archive">The archive</a> <span style="padding:0 8px">·</span> <a class="link small" href="#/new">Start a new circle</a></p>`;
    wirePaste(); return;
  }
  const people = Object.fromEntries(await Promise.all(circles.map(async c => [c.id, await api.players(c.id)])));
  // turns whose time has run out are handed on first, so home never shows a frozen clock
  const stale = stories.filter(st => st.status === 'open' && people[st.circle_id] && Date.now() > deadline(st));
  if (stale.length) { await Promise.all(stale.map(st => api.tick(st.id).catch(() => {}))); const fresh = await api.allMyStories(); stories.splice(0, stories.length, ...fresh); }
  const states = stories.filter(st => people[st.circle_id]).map(st => ({st, ts: turnState(st, people[st.circle_id])}));
  const waiting = states.filter(({ts}) => ts.kind === 'mine');
  const circleOf = id => circles.find(c => c.id === id) || {};
  const order = [...circles].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || String(a.id).localeCompare(String(b.id))).map(c => c.id);   // oldest first, so a circle keeps its colour as new ones arrive
  const tone = id => CIRCLE_TONES[Math.max(0, order.indexOf(id)) % CIRCLE_TONES.length];
  const toneVars = id => { const [pale, bright, on] = tone(id); return `--cc:${pale};--cb:${bright};--con:${on}`; };
  const timeLeft = ts => !isFinite(ts.left) ? 'No time limit' : ts.left <= 0 ? 'Time’s up' : `${clock(ts.left)} left`;
  // Home as a small library: each circle is a volume, its stories the table of contents.
  const roman = n => { let r = '', v = n; for (const [a, b] of [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]) while (v >= a) { r += b; v -= a; } return r; };
  const toldBy = ps => { const n = ps.map(p => `<span style="color:${inkOf(p.color)}">${esc(p.name)}</span>`); return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' &amp; ' + n[n.length - 1]; };
  const where = ts => ts.kind === 'ended' ? '<span class="fin">fin.</span>' : ts.kind === 'mine' ? '<b>your turn</b>' : ts.kind === 'alone' ? 'awaiting a voice' : ts.kind === 'resting' ? 'resting' : ts.kind === 'passing' ? 'passing on' : `${esc(ts.holder?.name || 'someone')}’s turn`;
  const vols = order.slice().reverse().filter(id => circles.some(c => c.id === id));   // newest volume first
  view.innerHTML = `
    ${waiting.length ? `<section class="hm-next"><div class="hm-k">A story waits for your voice</div>
      ${waiting.map(({st, ts}) => `<a class="nextcard" href="#/s/${st.id}/turn">
        <span class="nc-circle">${esc(circleOf(st.circle_id).name || '')}</span>
        <span class="nc-title">${esc(st.title)}</span>
        <span class="nc-foot"><span class="nc-time">${esc(timeLeft(ts))}</span><span class="nc-go">Take your turn <span aria-hidden="true">→</span></span></span></a>`).join('')}</section>` : ''}
    <section class="hm-circles"><div class="hm-k">Your library</div>
    ${vols.map(id => {
      const c = circleOf(id), ss = states.filter(x => x.st.circle_id === id).sort((a, b) => String(a.st.created_at).localeCompare(String(b.st.created_at)));
      return `<article class="vol" data-c="${id}" style="${toneVars(id)}"><div class="vol-in">
        <div class="vol-no">Volume ${roman(order.indexOf(id) + 1)}</div>
        <a class="vol-title" href="#/c/${id}">${esc(c.name)}</a>
        <div class="vol-by">told by ${toldBy(people[id])}</div>
        ${ss.length ? `<ol class="toc">${ss.map(({st, ts}, k) => `<li><a href="#/s/${st.id}${ts.kind === 'mine' ? '/turn' : ''}"><span class="n">${roman(k + 1)}.</span><span class="t">${esc(st.title)}</span><span class="lead" aria-hidden="true"></span><span class="w">${where(ts)}</span></a></li>`).join('')}</ol>` : '<p class="vol-empty">Its first story is yet to be told.</p>'}
        <a class="vol-new" href="#/c/${id}/new">Begin a new story</a>
      </div></article>`;
    }).join('')}</section>
    <p class="hm-links"><a class="link small" href="#/archive">The archive</a><a class="link small" href="#/new">Start a new circle</a></p>${pasteForm}`;
  wirePaste();
  view.querySelectorAll('.vol').forEach(card => card.addEventListener('click', e => { if (!e.target.closest('a')) go('#/c/' + card.dataset.c); }));
  every(1000, () => states.forEach(({st}) => { const el = view.querySelector(`[data-st="${st.id}"]`); if (el) el.outerHTML = stateHtml(turnState(st, people[st.circle_id]), st); }));
}
// each circle keeps one light Riso tone (and a bright one for its "your turn" card)
// the primaries lead (yellow, red, blue), in turn, so neighbouring circles never share a colour
const CIRCLE_TONES = [['#FFF0A0', '#FFDD00', '#0d0d0d'], ['#FFD3C6', '#FF4815', '#0d0d0d'], ['#D0DDF4', '#1F4FB8', '#FFFFFF']];
const hashStr = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h; };

/* ---------------- circles ---------------- */
function newCircleView() {
  setCrumb('#/', '← Story Spiral');
  view.innerHTML = `<h2>Start a circle</h2><p class="sub">A small group who will pass stories between them.</p>
    <form id="f"><div class="field"><label for="cn">Circle name</label><input class="in" id="cn" required maxlength="80" placeholder="The Wandering Star"></div>
    <p class="err" id="er"></p><div class="row"><button class="btn pink">Start the circle</button><a class="link" href="#/">Cancel</a></div></form>`;
  $('f').onsubmit = async e => {
    e.preventDefault();
    try { const c = await api.createCircle($('cn').value.trim()); go('#/c/' + c.id); } catch (er) { $('er').textContent = errText(er); }
  };
}
// An invite link: #/join/<code> for a circle, or #/join/<code>/<story> to join and go straight into that story.
async function joinView(code, storyId) {
  try { code = decodeURIComponent(code); } catch (e) {}
  code = (code.toLowerCase().match(/[0-9a-f]{16}/) || [''])[0];   // invite codes are 16 characters; ignore anything pasted onto them
  let pv = null; try { pv = api.invitePreview ? await api.invitePreview(code, storyId || null) : null; } catch (e) {}
  const voices = pv?.voices?.length ? pv.voices.slice(0, 6).map(esc).join(', ') + (pv.voices.length > 6 ? '…' : '') : '';
  const story = pv?.story;
  if (!pv) { view.innerHTML = '<h2>This invite has closed</h2><p class="sub">The link may have been replaced. Ask the person who sent it for a new one.</p><a class="link" href="#/">Home</a>'; return; }
  const intro = `<div style="padding-top:18px"><img src="key-mark.png" width="92" height="52" alt=""></div>
    ${story ? `<h2>You’re invited to carry on “${esc(story)}”</h2>
      <p class="sub">A story is being passed around the circle${pv.circle ? ` “${esc(pv.circle)}”` : ''}${voices ? ` (${voices})` : ''}. Join, listen to where it’s got to, then add your voice when it comes round to you.</p>`
    : `<h2>You’re invited into a circle${pv?.circle ? `: “${esc(pv.circle)}”` : ''}</h2><p class="sub">${voices ? `With ${voices}. ` : ''}A story is passed around the circle. Join, and when it comes round to you, carry it on.</p>`}
`;
  if (!api.uid()) return signInView(intro);   // once they're in, this same link opens again
  view.innerHTML = `${intro}<form id="f"><p class="err" id="er"></p><button class="btn pink">${story ? 'Join and listen' : 'Join the circle'}</button><p class="note">You’ll be known here as ${esc(ME?.name || '')}.</p></form>`;
  $('f').onsubmit = async e => { e.preventDefault(); try { const id = await api.joinCircle(code); haptic('soft'); go(story ? '#/s/' + storyId : '#/c/' + id); askPush(true); } catch (er) { $('er').textContent = errText(er); } };
}
const inviteUrl = (code, storyId) => linkTo(`#/join/${code}${storyId ? '/' + storyId : ''}`);
// invite someone into the circle and straight into this story
async function inviteToStory(st, players) {
  const code = await api.invite(st.circle_id); if (!code) return;
  const me = (players || []).find(p => p.user_id === api.uid());
  share(st.title, `${me?.name ? me.name + ' invites you' : 'You’re invited'} to carry on “${st.title}”, a story passed around our circle. Listen to where it’s got to, then add your voice:`, inviteUrl(code, st.id));
}
async function share(title, text, url) {
  // the words go with the link, so a message reads e.g. "It's your turn in “The river” …" and not just a bare title
  if (NATIVE) { native('share', {text: text || title, url}).catch(() => {}); return; }
  if (navigator.share) { try { await navigator.share(text ? {text: text + ' ', url} : {title, url}); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const at = lastTap, full = text ? `${text} ${url}` : url; try { await navigator.clipboard.writeText(full); confirmBeside(at, text ? 'Message copied' : 'Link copied'); } catch (e) { prompt('Copy this', full); }
}
const stateHtml = (ts, s) => `<span class="state ${ts.kind}" data-st="${s.id}">${ts.holder && ts.kind !== 'ended' ? `<i class="disc" style="background:${ts.holder.color}"></i>` : ''}${esc(turnLine(ts))}</span>`;
async function circleView(id) {
  let [c, players, stories, code] = await Promise.all([api.circle(id), api.players(id), api.stories(id), api.invite(id)]);
  if (!c) { view.innerHTML = '<p class="empty">This circle isn’t open to you.</p><a class="link" href="#/">Home</a>'; return; }
  setMe(players);
  setCrumb('#/', '← Your circles');
  const gather = () => {
    const S = 360, C = S / 2, R = 104, slots = players.length + 1;
    const seat = (i, body) => { const a = -Math.PI / 2 + i * 2 * Math.PI / slots; return body(C + R * Math.cos(a), C + R * Math.sin(a), a); };
    const dots = players.map((p, i) => seat(i, (x, y, a) => `<circle cx="${x}" cy="${y}" r="19" fill="${p.color}"/><text x="${x}" y="${y + 5}" text-anchor="middle" font-size="15" font-weight="600" fill="${onOf(p.color)}">${esc((p.name || '?').trim()[0].toUpperCase())}</text>
      ${(() => { const cx = Math.cos(a), sy = Math.sin(a), side = cx > .35 ? 'start' : cx < -.35 ? 'end' : 'middle', d = side === 'middle' ? 34 : 27, lx = x + cx * d, ly = y + sy * d + (side === 'middle' ? (sy < 0 ? -2 : 10) : 4.5);
        return `<text x="${lx}" y="${ly}" text-anchor="${side}" font-size="12.5" fill="#2b2b2b">${esc((p.name || '').slice(0, 18))}${p.user_id === api.uid() ? ' (you)' : ''}</text>`; })()}`)).join('');
    const open = seat(players.length, (x, y) => `<a href="#" id="seatInv" aria-label="Invite someone to the next seat"><circle cx="${x}" cy="${y}" r="18" fill="#fff" stroke="#171717" stroke-width="1.2" stroke-dasharray="3 3"/><text x="${x}" y="${y + 6}" text-anchor="middle" font-size="18" fill="#171717">+</text></a>`);
    return `<svg viewBox="-70 0 ${S + 140} ${S}" role="img" aria-label="The circle: ${players.length} ${players.length === 1 ? 'voice' : 'voices'}, in passing order" font-family="Inter, Helvetica, Arial, sans-serif">
      <circle cx="${C}" cy="${C}" r="${R + 2}" fill="#F6F5F1"/><text x="${C}" y="${C - 2}" text-anchor="middle" font-size="26" font-weight="500" fill="#171717">${players.length}</text><text x="${C}" y="${C + 18}" text-anchor="middle" font-size="12.5" fill="#6b6b6b">${players.length === 1 ? 'voice' : 'voices'} · passing order ↻</text>${dots}${open}</svg>`;
  };
  const paint = () => {
    view.innerHTML = `<h2>${esc(c.name)}</h2>
      <div class="voices">${players.map(p => `<span><i class="disc lg" style="background:${p.color}"></i>${esc(p.name)}${p.user_id === api.uid() ? ' <span style="color:var(--mute)">(you)</span>' : ''}</span>`).join('')}<span class="open"><i class="disc lg"></i>next seat open</span></div>
      <div class="invite"><span class="k">Invite people in. They take the next open seat, which sets the passing order.</span><code>${esc(inviteUrl(code))}</code><div><button class="link small" id="inv" type="button">Share the invite</button></div></div>
      <div class="heading"><span>Stories</span></div>
      <div id="stories">${stories.length ? stories.map(s => { const ts = turnState(s, players); return `<a class="item" href="#/s/${s.id}"><span class="t">${esc(s.title)}</span>${stateHtml(ts, s)}<span class="m">${MODES[s.mode]} · ${s.turn_count} ${s.turn_count === 1 ? 'section' : 'sections'}</span></a>`; }).join('') : '<p class="empty">No stories yet. Start one, then pass it on.</p>'}</div>
      <div class="row" style="margin-top:18px"><a class="btn me-col" href="#/c/${id}/new">Start a story</a></div>
      <details class="care"><summary>The people here</summary>${players.filter(p => p.user_id !== api.uid()).map(p => `<div class="prow"><span><i class="disc" style="background:${p.color}"></i> ${esc(p.name)}</span><span class="row">${c.created_by === api.uid() ? `<button class="link small" data-rm="${p.user_id}">Remove</button>` : ''}<button class="link small" data-bl="${p.user_id}">Block</button><button class="link small" data-rp="${p.user_id}">Report</button></span></div>`).join('')}
        <div class="row">${c.created_by === api.uid() ? '<button class="link small" id="newInv">Make a new invite link</button>' : ''}<button class="link small danger" id="lv">Leave the circle</button></div></details>`;
    const nameOf = u => players.find(p => p.user_id === u)?.name || 'them';
    view.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { if (!confirm(`Remove ${nameOf(b.dataset.rm)} from the circle? Their parts stay in the stories, and the invite link changes.`)) return; try { await api.removePlayer(id, b.dataset.rm); route(); } catch (e) { toast(errText(e)); } });
    view.querySelectorAll('[data-bl]').forEach(b => b.onclick = () => blockPerson(b.dataset.bl, nameOf(b.dataset.bl)));
    view.querySelectorAll('[data-rp]').forEach(b => b.onclick = () => reportThing(nameOf(b.dataset.rp), why => api.report(why, {user: b.dataset.rp})));
    if ($('newInv')) $('newInv').onclick = async () => { if (!confirm('Make a new invite link? The old one stops working.')) return; try { code = await api.resetInvite(id); paint(); toast('The old link no longer works.'); } catch (e) { toast(errText(e)); } };
    $('lv').onclick = async () => { if (!confirm(players.length < 2 ? 'Leave? You’re the only one here, so the circle and its stories will be deleted.' : 'Leave this circle? Your parts stay in its stories, but you won’t see them any more.')) return; try { await api.leaveCircle(id); go('#/'); } catch (e) { toast(errText(e)); } };
    $('inv').onclick = () => share(c.name, `Join our circle “${c.name}”`, inviteUrl(code));

  };
  cleanup.push(() => { audio.pause(); Ambient.stop(1); });
  paint();
  every(1000, () => stories.forEach(s => { const el = view.querySelector(`[data-st="${s.id}"]`); if (el) { const ts = turnState(s, players); el.outerHTML = stateHtml(ts, s); } }));
  cleanup.push(api.watch([['stories', `circle_id=eq.${id}`], ['players', `circle_id=eq.${id}`]], async () => {
    const [p2, s2] = await Promise.all([api.players(id), api.stories(id)]); players.splice(0, players.length, ...p2); stories.splice(0, stories.length, ...s2); paint();
  }));
}
// small diagrams for the two ways to play: everyone sees every voice, or each sees only the one before
const modeArt = mode => { const cols = ['#EF3A9D', '#3155A4', '#FF4815', '#009B58', '#F9C900']; return `<svg viewBox="0 0 150 46" aria-hidden="true">${cols.map((c, i) => { const x = 15 + i * 30, last = i === cols.length - 1, prev = i === cols.length - 2; return mode === 'collective' ? `<circle cx="${x}" cy="23" r="10" fill="${c}" stroke="#fff" stroke-width="1.6"/>` : last ? `<circle cx="${x}" cy="23" r="10" fill="#fff"/><text x="${x}" y="28" text-anchor="middle" font-size="13" font-weight="700" fill="#171717" font-family="Inter, sans-serif">?</text>` : prev ? `<circle cx="${x}" cy="23" r="10" fill="${c}" stroke="#fff" stroke-width="1.6"/>` : `<circle cx="${x}" cy="23" r="9.4" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".55"/>`; }).join('')}</svg>`; };
// How many turns: turn the dial, step it, or type a number. Each turn is a dot on a spiral, in the colour of whoever speaks it.
// 0 means it keeps going round until someone ends it.
function turnDial(players, start = 0) {
  const MAX = 200, S = 260, C = S / 2, me = Math.max(0, players.findIndex(p => p.user_id === api.uid()));
  let n = start, last = start || 12;
  const voice = k => players[(me + k) % players.length], fmtTurns = k => `${k} ${k === 1 ? 'turn' : 'turns'}`;
  const art = () => {
    const shown = n || 36, pts = []; let gap = 15.5, r0 = 56;
    // walk outward along the spiral, one dot every step; tighten it until the whole story fits the dial
    for (let tries = 0; tries < 40; tries++) {
      pts.length = 0; let th = 0;
      for (let k = 0; k < shown; k++) { const r = r0 + gap * th / (2 * Math.PI); pts.push([C + r * Math.cos(th - Math.PI / 2), C + r * Math.sin(th - Math.PI / 2), r]); th += gap * 1.02 / r; }
      if (pts[pts.length - 1][2] + gap / 2 <= C - 3) break; gap *= .94;
    }
    return pts.map(([x, y], k) => n ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(gap * .4).toFixed(1)}" fill="${voice(k).color}"${k === n - 1 ? ' class="lastdot"' : ''}/>` : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(gap * .34).toFixed(1)}" fill="${voice(k).color}" opacity="${(1 - k / shown).toFixed(2)}"/>`).join('');
  };
  const say = () => {
    if (!n) return 'It keeps going round until you end it.';
    const p = players.length; if (p < 2) return `The story ends after ${fmtTurns(n)}.`;
    const lo = Math.floor(n / p), hi = Math.ceil(n / p); return lo === hi ? `${lo === 1 ? 'Once' : lo === 2 ? 'Twice' : lo + ' times'} round the circle.` : lo ? `Each voice speaks ${lo} or ${hi} times.` : `Only the first ${n} of you will speak.`;
  };
  const paint = typing => {
    $('dialArt').innerHTML = art(); if (!typing) $('mt').value = n || ''; $('mth').textContent = say();
    $('dial').setAttribute('aria-valuenow', n); $('dial').setAttribute('aria-valuetext', n ? fmtTurns(n) : 'Keeps going round'); $('mtInf').setAttribute('aria-pressed', !n); $('mtDn').disabled = !n; $('mtUp').disabled = n >= MAX;
  };
  const set = (v, typing) => { v = Math.max(0, Math.min(MAX, Math.round(v) || 0)); if (v === n && !typing) return; n = v; if (n) last = n; paint(typing); };
  const html = `<div class="field"><label for="mt">How many turns</label>
    <div class="dialwrap"><button type="button" class="step" id="mtDn" aria-label="One turn fewer">−</button>
      <div class="dial" id="dial" role="slider" tabindex="0" aria-label="How many turns" aria-valuemin="0" aria-valuemax="${MAX}"><svg viewBox="0 0 ${S} ${S}" aria-hidden="true"><circle cx="${C}" cy="${C}" r="${C - 1}" class="rim"/><g id="dialArt"></g></svg>
        <input id="mt" inputmode="numeric" maxlength="3" placeholder="∞" autocomplete="off" aria-label="Type the number of turns"></div>
      <button type="button" class="step" id="mtUp" aria-label="One turn more">+</button></div>
    <small id="mth" class="dialsay"></small><button type="button" class="link small" id="mtInf" aria-pressed="true">Keep going round</button></div>`;
  const wire = () => {
    const el = $('dial'); let drag = null;
    const ang = e => { const b = el.getBoundingClientRect(); return Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2); };
    el.addEventListener('pointerdown', e => { if (e.target.id === 'mt' || e.button > 0) return; e.preventDefault(); el.setPointerCapture(e.pointerId); drag = {a: ang(e), at: n}; });
    // a full turn of the dial is twelve turns of the story
    el.addEventListener('pointermove', e => { if (!drag) return; const a = ang(e); let d = a - drag.a; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; drag.a = a; drag.at = Math.max(0, Math.min(MAX, drag.at + d * 12 / (2 * Math.PI))); if (Math.round(drag.at) !== n) { set(drag.at); haptic('tick'); } });
    const up = () => { drag = null; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('keydown', e => { if (e.target.id === 'mt') return; const d = {ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10}[e.key]; if (d) { e.preventDefault(); set(n + d); } });
    $('mt').addEventListener('input', () => { const v = $('mt').value.replace(/\D/g, ''); $('mt').value = v; set(+v, true); });
    $('mt').addEventListener('change', () => paint());
    $('mt').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('mt').blur(); } });
    $('mtDn').onclick = () => set(n - 1); $('mtUp').onclick = () => set(n + 1);
    $('mtInf').onclick = () => { set(n ? 0 : last); };
    paint();
  };
  return {html, wire, value: () => n};
}
async function newStoryView(circleId) {
  const players = await api.players(circleId); if (!players.length) return go('#/');
  setMe(players); const dial = turnDial(players);
  setCrumb('#/c/' + circleId, '← Circle');
  const HELP = {collective: 'Everyone follows the whole spiral as it grows.', corpse: 'Each voice hears only the part before theirs. All is revealed at the end.'};
  view.innerHTML = `<h2>Start a story</h2>
    <form id="f" style="margin-top:18px">
      <div class="field"><label for="tt">Title</label><input class="in" id="tt" required maxlength="120" placeholder="The river that appeared"></div>
      <div class="picks">
        <div class="field"><label for="md">How it’s played</label><select class="pick" id="md"><option value="collective">Collective</option><option value="corpse">Surprise reveal</option></select><small id="mdh">${HELP.collective}</small></div>
        <div class="field"><label for="wn">Time for each turn</label><select class="pick" id="wn">${WINDOWS.map(([v, l]) => `<option value="${v}"${v === 1440 ? ' selected' : ''}>${l}</option>`).join('')}</select><small>If it runs out, the turn passes to the next person.</small></div>
        ${dial.html}
      </div>
      <p class="note">Each recording is 30 seconds to a minute and a half. You begin the story.</p>
      <p class="err" id="er"></p><button class="btn me-col">Start the story</button>
    </form>`;
  dial.wire();
  $('md').onchange = () => $('mdh').textContent = HELP[$('md').value];
  $('f').onsubmit = async e => {
    e.preventDefault();
    try { const st = await api.startStory({circle: circleId, title: $('tt').value.trim(), prompt: '', mode: $('md').value, window: +$('wn').value, maxTurns: dial.value() || null}); go('#/s/' + st.id); }
    catch (er) { $('er').textContent = errText(er); }
  };
}

/* ---------------- story ---------------- */
// Words are spans (for following along and tapping to listen). First mentions of a keyword get a pale
// fill with its symbol, kept on one line with the word; later mentions get a fine line in that colour.
function sectionText(s, marks) {
  const toks = tokens(s.transcript || ''); marks = marks || [];
  return toks.map((tk, i) => {
    const mk = marks[i];
    if (mk && !mk.again) return `<span class="w hl k-${({'#FF48B0': 'character', '#62A8E5': 'place', '#65E849': 'object', '#FFE800': 'theme'})[mk.band] || 'theme'}" data-i="${i}" style="background:${pale(mk.band)}">${mk.lead !== false ? glyphSVG(mk.g, gcol(mk.g)) : ''}${esc(tk.raw)}</span>`;
    if (mk) return `<span class="w again" data-i="${i}" style="text-decoration-color:${mk.band}">${esc(tk.raw)}</span>`;
    return `<span class="w" data-i="${i}">${esc(tk.raw)}</span>`;
  }).join(' ');
}
const playIcon = () => PLAY;
// A story someone shared by link: heard and read, nothing else.
async function listenView(token) {
  const d = await api.listen(token);
  if (!d?.story) { view.innerHTML = '<p class="empty">This story isn’t being shared any more.</p><a class="link" href="#/">Home</a>'; return; }
  if (api.uid()) api.keepShare(token).catch(() => {});
  return storyView(d.story.id, {token, ...d});
}
const voicesOf = secs => [...new Map(secs.filter(s => s.kind === 'voice').map(s => [s.seat, {seat: s.seat, name: s.name, color: seatColor(s.seat)}])).values()].sort((a, b) => a.seat - b.seat);
const primeShared = secs => secs.forEach(s => { if (s.url) api.prime(s.audio_path, s.url); });
async function storyView(id, shared) {
  let st = shared ? shared.story : await api.story(id);
  if (!st) { view.innerHTML = '<p class="empty">This story isn’t open to you.</p><a class="link" href="#/">Home</a>'; return; }
  let [players, secs, link] = shared ? [voicesOf(shared.sections), shared.sections, null] : await Promise.all([api.players(st.circle_id), api.sections(id), api.shareToken(id)]);
  if (shared) primeShared(secs);
  const listening = !!shared;   // an audience: the finished story to hear and read, nothing to do
  if (!listening) { try { await api.tick(id); st = await api.story(id); } catch (e) {} }
  const colorOf = s => (s.seat == null ? '#999' : seatColor(s.seat));
  document.body.classList.add('wide');
  if (listening) setCrumb(api.uid() ? '#/archive' : '#/', api.uid() ? '← Archive' : 'Story Spiral');
  else { setCrumb('#/c/' + st.circle_id, '← Circle'); api.circle(st.circle_id).then(c => { if (c && location.hash.includes(id)) setCrumb('#/c/' + st.circle_id, '← ' + c.name); }).catch(() => {}); }
  // leaving: take the spiral away first, then narrow the page, so it's a hard cut (no squeezed canvas in between)
  cleanup.push(() => { const cv = $('spiral'); if (cv) cv.closest('.layout')?.remove(); document.body.classList.remove('wide'); });
  let spiral = null;
  const paint = () => {
    setMe(players);
    const whole = st.mode === 'collective' || st.status === 'ended';
    const marks = storyMarks(secs, wholeOf(st));
    const rows = [];
    const lastSeen = [...secs].reverse().find(x => x.kind === 'voice' && x.transcript);
    if (whole && st.summary) rows.push(`<div class="sofar"><div class="k">So far</div><p>${esc(st.summary)}</p></div>`);
    else if (!whole && lastSeen?.gist) rows.push(`<div class="sofar"><div class="k">The last passage</div><p>${esc(lastSeen.gist)}</p></div>`);
    if (!listening && lastSeen && (whole ? st.narrated_n !== st.turn_count : !lastSeen.gist)) narrate(id);
    if (whole && st.status === 'ended' && st.summary && rows.length) rows[0] = rows[0].replace('>So far<', '>The story<');
    if (st.prompt) rows.push(`<div class="sec"><div class="who" style="color:var(--mute);font-weight:400">Where it begins</div><div class="prompt">${esc(st.prompt)}</div></div>`);
    for (let n = 1; n <= st.turn_count; n++) {
      const s = secs.find(x => x.n === n);
      if (!s) { rows.push(`<div class="sec hidden"><div class="who"><i class="disc ring"></i><span class="m">Section ${n}</span></div><div class="txt">${whole ? 'This part isn’t shown to you.' : 'Hidden until the story is complete.'}</div></div>`); continue; }
      const c = colorOf(s);
      if (s.kind === 'gone') { rows.push('<div class="sec wind"><div class="who"><i class="disc ring"></i><span class="m">A voice was here</span></div></div>'); continue; }
      rows.push(`<div class="sec" data-id="${s.id}" style="--vc:${inkOf(c)}"><div class="who">${s.audio_path ? `<button class="pbtn" data-play="${s.id}" style="background:${c};color:${onOf(c)}" aria-label="Listen to ${esc(s.name || 'this part')}">${playIcon(onOf(c))}</button>` : `<i class="disc lg" style="background:${c}"></i>`}<span class="nm">${esc(s.name || '')}</span><span class="m">${s.duration ? fmt(s.duration) : 'written'}${s.caught ? ' · caught it' : ''}</span></div>
        <p class="txt" style="color:${inkOf(c)}">${s.transcript ? sectionText(s, marks.get(s.id)) : '<span style="color:var(--mute);font-style:italic">(voice only)</span>'}</p>
        ${s.user_id === api.uid() && !listening ? `<button class="link small fix" data-edit="${s.id}">Fix my words</button>` : !listening && s.user_id !== api.uid() ? `<button class="link small fix quiet" data-rep="${s.id}">Report</button>` : ''}</div>`);
    }
    if (!rows.length) rows.push('<p class="empty">Nothing yet. The first voice is on its way.</p>');
    view.innerHTML = `<div class="layout"><div class="storyhead"><h2>${esc(st.title)}</h2>
      <div class="meta"><span>${MODES[st.mode]}</span><span>${st.turn_count}${st.max_turns ? ' of ' + st.max_turns : ''} ${(st.max_turns || st.turn_count) === 1 ? 'section' : 'sections'}</span><span class="dots" aria-label="The circle">${players.map(p => `<i class="disc${p.seat === st.turn_seat && st.status === 'open' ? '' : ''}" title="${esc(p.name)}" style="background:${p.color};${p.seat === st.turn_seat && st.status === 'open' ? 'box-shadow:0 0 0 2px #fff,0 0 0 3px var(--ink)' : ''}"></i>`).join('')}</span></div></div>
      ${listening ? '' : '<div class="strip" id="banner"></div>'}
        <div class="stagewrap"><div class="stage"><canvas id="spiral" aria-label="The story as a spiral. Turn around the centre to travel through it; let go and it plays on. Tap to play or stop."></canvas></div><div class="controls" id="ctl"></div></div>
        <div class="transcript"><div id="secs">${rows.join('')}</div>
          ${st.status === 'ended' ? finishedHtml(st, listening, link) : `<div class="row" style="margin:24px 0">${st.created_by === api.uid() ? '<button class="link" id="endBtn">End the story</button>' : ''}<button class="link" id="storyInv">Invite someone to this story</button><button class="link" id="linkBtn">Share with the circle</button></div>`}</div>
      </div>`;
    bannerKey = ''; paintBanner();
    view.querySelectorAll('[data-play]').forEach(b => b.onclick = () => { const s = secs.find(x => x.id === b.dataset.play); spiral?.jumpTo(s); playSection(s, 0, b); });
    view.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => editWords(secs.find(s => s.id === b.dataset.edit)));
    $('secs').addEventListener('click', e => { const w = e.target.closest('.w'); if (!w || !spiral) return; const sec = w.closest('.sec'); spiral.seek(sec.dataset.id, +w.dataset.i); });
    view.querySelectorAll('[data-rep]').forEach(b => b.onclick = () => reportThing('this part', why => api.report(why, {section: b.dataset.rep})));
    if ($('endBtn')) $('endBtn').onclick = async () => { if (!confirm('End this story for everyone? The whole spiral will be revealed.')) return; try { await api.endStory(id); narrate(id, true); } catch (e) { toast(errText(e)); } };
    if (st.status === 'ended') wireFinished(st, secs, {listening, link, shared, relink: l => { link = l; paint(); }}, () => paint());
    if ($('storyInv')) $('storyInv').onclick = () => inviteToStory(st, players);
    if ($('linkBtn')) $('linkBtn').onclick = () => share(st.title, `“${st.title}” in our circle`, linkTo(`#/s/${id}`));
    if (spiral?.dispose) spiral.dispose();
    spiral = makeSpiral($('spiral'), st, secs, players, $('ctl'), $('secs'), marks);
  };
  let bannerKey = '';
  const paintBanner = () => {
    const ts = turnState(st, players), b = $('banner'); if (!b) return;
    // Rebuild only when the state changes; otherwise just tick the clock, so taps are never lost mid-update.
    const key = ts.kind + ':' + (ts.holder?.seat ?? '') + ':' + st.turn_count + ':' + st.status;
    const clk = b.querySelector('.clock');
    const clockText = () => (ts.kind === 'mine' || ts.kind === 'waiting') && !isFinite(ts.left) ? 'No time limit' : ts.kind === 'mine' ? (ts.left < 0 ? 'Time’s up · it passes on' : `${clock(ts.left)} remaining`) : ts.kind === 'passing' ? 'Time’s up · passing to the next voice' : `${clock(ts.left)} remaining`;
    if (key === bannerKey && clk) { if (['mine', 'passing', 'waiting'].includes(ts.kind)) clk.textContent = clockText(); return; }
    bannerKey = key;
    const disc = c => `<i class="disc lg" style="background:${c}"></i>`;
    let html;
    if (ts.kind === 'ended') html = `${disc('var(--ink)')}<b>The story is complete.</b><span class="clock">Every voice is revealed.</span>`;
    else if (ts.kind === 'alone') html = `<i class="disc lg ring"></i><b>Waiting for the next voice.</b><span class="clock">It passes to whoever joins the circle next.</span><span class="act"><button class="btn me-col" id="inviteBtn">Invite someone</button></span>`;
    else if (ts.kind === 'mine') html = `${disc(ts.me.color)}<b>It’s come round to you.</b><span class="clock">${clockText()}</span><span class="act"><button class="btn me-col" id="goTurn">Take your turn</button><button class="link" id="passBtn">Pass to the next voice</button></span>`;
    else if (ts.kind === 'resting') html = `<i class="disc lg ring"></i><b>The story is resting.</b><span class="clock">It went all the way round without a voice.</span><span class="act"><button class="btn me-col" id="wakeBtn">Wake it</button></span>`;
    else if (ts.kind === 'passing') { html = `${disc(ts.holder?.color || 'var(--ink)')}<b>${esc(ts.holder?.name || 'Someone')}’s time ran out.</b><span class="clock">${clockText()}</span>`; api.tick(id).catch(() => {}); }
    else html = `${disc(ts.holder?.color || 'var(--ink)')}<b>With ${esc(ts.holder?.name || 'someone')}</b><span class="clock">${clockText()}</span><span class="act"><button class="link" id="nudge">Nudge ${esc(ts.holder?.name || '')}</button><button class="link" id="skipBtn">Skip to the next voice</button></span>`;
    b.innerHTML = html;
    if ($('goTurn')) $('goTurn').onclick = () => go('#/s/' + id + '/turn');
    if ($('inviteBtn')) $('inviteBtn').onclick = () => inviteToStory(st, players);
    if ($('wakeBtn')) $('wakeBtn').onclick = async () => { try { await api.wake(id); go('#/s/' + id + '/turn'); } catch (e) { toast(errText(e)); refresh(); } };
    if ($('skipBtn')) $('skipBtn').onclick = async () => {
      if (!confirm(`Skip ${ts.holder?.name || 'this person'}’s turn? The story moves on to the next voice in the circle.`)) return;
      try { await api.skipTurn(id); toast('Passed to the next voice.'); await refresh(); } catch (e) { toast(errText(e)); }
    };
    if ($('passBtn')) $('passBtn').onclick = async () => {
      if (!confirm('Pass your turn? The story moves on to the next voice in the circle.')) return;
      try { await api.skipTurn(id); toast('Passed to the next voice.'); await refresh(); } catch (e) { toast(errText(e)); }
    };
    if ($('nudge')) $('nudge').onclick = () => share(st.title, `It’s your turn in “${st.title}”. Listen to where it’s got to, then carry it on:`, linkTo(`#/s/${id}`));
  };
  let lastKind = turnState(st, players).kind;
  const refresh = async () => {
    const s2 = await api.story(id); if (!s2) return route();
    [st, players, secs, link] = [s2, ...await Promise.all([api.players(s2.circle_id), api.sections(id), api.shareToken(id)])];
    const k = turnState(st, players).kind;
    if (k === 'mine' && lastKind !== 'mine') notifyTurn(st);
    lastKind = k; paint();
  };
  const back = () => { if (!listening) refresh().catch(() => {}); }; document.addEventListener('app-resumed', back); cleanup.push(() => document.removeEventListener('app-resumed', back));
  cleanup.push(() => { audio.pause(); Ambient.stop(1); });
  paint();
  if (listening) return;
  every(1000, () => { const k = turnState(st, players).kind; if (k !== lastKind) { lastKind = k; paint(); } else paintBanner(); });
  every(20000, async () => { try { await api.tick(id); } catch (e) {} });
  cleanup.push(api.watch([['stories', `id=eq.${id}`], ['sections', `story_id=eq.${id}`]], refresh));
  const onNarrated = e => { if (e.detail === id) refresh(); };   // the narrator's notes arrived
  document.addEventListener('narrated', onNarrated); cleanup.push(() => document.removeEventListener('narrated', onNarrated));
}
/* ---------------- a finished story: keep it, share it with an audience ---------------- */
const listenUrl = token => linkTo('#/listen/' + token);
function finishedHtml(st, listening, link) {
  const keeper = st.created_by === api.uid();
  const share = listening ? '' : link ? `<p class="note">Anyone with the link can hear and read this story. They can’t see the circle or anything else in it.</p>
      <div class="row"><button class="btn me-col" id="pubCopy">Send the link</button><button class="link" id="pubOff">Stop sharing</button></div>`
    : `<p class="note">A link lets anyone hear and read this finished story, and nothing else. Everyone’s voices in it will be heard.</p><div class="row"><button class="btn me-col" id="pubOn">Share this story</button></div>`;
  const hideBtn = keeper && !listening ? `<button class="link" id="hideBtn">${st.archive_hidden ? 'Show in the archive' : 'Hide from the archive'}</button>` : '';
  return `<div class="keep"><div class="k">Keep it</div>
    <div class="row"><button class="link" id="pdfBtn">Save as PDF</button><button class="link" id="audBtn">Download the whole recording</button>${hideBtn}</div>
    ${share ? `<div class="k" style="margin-top:26px">Share it</div>${share}` : ''}
    <div class="row"><button class="link small quiet" id="repStory">Report this story</button></div></div>`;
}
function wireFinished(st, secs, {listening, link, shared, relink}, repaint) {
  const send = t => share(st.title, `Listen to “${st.title}”, a story told by a circle of voices:`, listenUrl(t));
  $('pdfBtn').onclick = () => go(shared ? `#/listen/${shared.token}/print` : `#/s/${st.id}/print`);
  $('audBtn').onclick = () => downloadAudio(st, secs, $('audBtn'));
  $('repStory').onclick = () => reportThing('this story', why => shared ? api.reportShared(shared.token, why) : api.report(why, {story: st.id}));
  if ($('pubOn')) $('pubOn').onclick = async () => { try { const token = await api.shareStory(st.id); relink({token, shared_by: api.uid()}); send(token); } catch (e) { toast(errText(e)); } };
  if ($('pubOff')) $('pubOff').onclick = async () => { if (!confirm('Stop sharing? The link will stop working.')) return; try { await api.unshareStory(st.id); relink(null); } catch (e) { toast(errText(e)); } };
  if ($('pubCopy')) $('pubCopy').onclick = () => send(link.token);
  if ($('hideBtn')) $('hideBtn').onclick = async () => { try { await api.setHidden(st.id, !st.archive_hidden); st.archive_hidden = !st.archive_hidden; toast(st.archive_hidden ? 'Hidden from the archive.' : 'Back in the archive.'); repaint(); } catch (e) { toast(errText(e)); } };
}

// The whole recording: every voice in order, joined with a short breath between, as one MP3.
let lameP = null;
const loadLame = () => lameP || (lameP = new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'lamejs.js?v=1'; sc.onload = () => res(window.lamejs); sc.onerror = () => { lameP = null; rej(new Error('Couldn’t load the encoder')); }; document.head.appendChild(sc); }));
async function downloadAudio(st, secs, btn) {
  if (btn._file) return saveFile(btn._file, btn);
  if (btn._busy) return; btn._busy = true;
  const label = btn.textContent, say = t => { if (btn.isConnected) btn.textContent = t; };
  try {
    const vs = secs.filter(s => s.audio_path).sort((a, b) => a.n - b.n);
    if (!vs.length) throw new Error('There are no recordings in this story.');
    const SR = 44100, AC = window.OfflineAudioContext || window.webkitOfflineAudioContext, dec = new AC(1, 1, SR);
    const lame = loadLame(), parts = [];
    for (let i = 0; i < vs.length; i++) {
      say(`Gathering voices… ${i + 1} of ${vs.length}`);
      const ab = await (await fetch(await api.audioUrl(vs[i].audio_path))).arrayBuffer();
      parts.push(await new Promise((res, rej) => { const p = dec.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); }));
    }
    const gap = Math.round(SR * .9), head = Math.round(SR * .4);
    const total = head + parts.reduce((n, b) => n + b.length, 0) + gap * vs.length;
    const pcm = new Int16Array(total); let at = head;
    for (const b of parts) {
      const ch = b.numberOfChannels, d0 = b.getChannelData(0), d1 = ch > 1 ? b.getChannelData(1) : null, fade = Math.min(Math.round(SR * .012), b.length >> 1);
      for (let i = 0; i < b.length; i++) {
        let v = d1 ? (d0[i] + d1[i]) / 2 : d0[i];
        if (i < fade) v *= i / fade; else if (i > b.length - fade) v *= (b.length - i) / fade;   // no clicks at the joins
        pcm[at + i] = Math.max(-32768, Math.min(32767, v * 32767));
      }
      at += b.length + gap;
    }
    const L = await lame, enc = new L.Mp3Encoder(1, SR, 96), out = [], step = 1152;
    for (let i = 0; i < total; i += step) {
      const m = enc.encodeBuffer(pcm.subarray(i, i + step)); if (m.length) out.push(m);
      if (i % (step * 400) === 0) { say(`Making the file… ${Math.round(i / total * 100)}%`); await new Promise(r => setTimeout(r, 0)); }
    }
    const end = enc.flush(); if (end.length) out.push(end);
    const name = (st.title || 'Story').replace(/[^\p{L}\p{N} _.-]+/gu, '').trim() || 'Story';
    btn._file = new File(out, `${name} - Story Spiral.mp3`, {type: 'audio/mpeg'});
    say('Save the recording ↓'); toast('The recording is ready. Tap to save it.');
  } catch (e) { say(label); toast(errText(e)); }
  finally { btn._busy = false; }
}
const b64Of = b => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result.split(',')[1]); f.onerror = () => rej(f.error); f.readAsDataURL(b); });
async function saveFile(file, btn) {
  if (NATIVE) { try { await native('file', {name: file.name, b64: await b64Of(file)}); } catch (e) { toast(errText(e)); } return; }
  try { if (navigator.canShare?.({files: [file]})) { await navigator.share({files: [file], title: file.name}); return; } } catch (e) { if (e.name === 'AbortError') return; }
  const u = URL.createObjectURL(file), a = document.createElement('a'); a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
}

// The story as a page to keep: its words wound into a spiral, then every passage with its voice. Print it, or save it as a PDF.
function storySpiralSVG(secs, colorOf) {
  const vs = secs.filter(s => s.transcript), chars = vs.reduce((n, s) => n + s.transcript.length + 3, 0);
  if (!chars) return '';
  const f = 10, gap = f * 1.42, cw = f * .56, r0 = 30, L = chars * cw, r1 = Math.sqrt(L * gap / Math.PI + r0 * r0) + gap, C = r1 + 6, pts = [];
  for (let th = 0, r = r0; r < r1; th += Math.min(.05, 6 / r)) { r = r0 + gap * th / (2 * Math.PI); const a = th - Math.PI / 2; pts.push(`${(C + r * Math.cos(a)).toFixed(1)} ${(C + r * Math.sin(a)).toFixed(1)}`); }
  const spans = vs.map(s => `<tspan fill="${inkOf(colorOf(s))}">${esc(s.transcript.replace(/\s+/g, ' ').trim())} · </tspan>`).join('');
  const face = LOOK === 'type' ? '"Courier Prime", "Courier New", monospace' : 'Inter, Helvetica, Arial, sans-serif';
  return `<svg class="pspiral" viewBox="0 0 ${2 * C} ${2 * C}" role="img" aria-label="The story wound into a spiral"><defs><path id="pPath" d="M${pts.join(' L')}"/></defs>
    <text font-family='${face}' font-size="${f}"><textPath href="#pPath">${spans}</textPath></text></svg>`;
}
async function printView(id, token) {
  const d = token ? await api.listen(token) : null, st = token ? d?.story : await api.story(id);
  if (!st) { view.innerHTML = '<p class="empty">This story isn’t open to you.</p>'; return; }
  const secs = d ? d.sections : await api.sections(id);
  const colorOf = s => (s.seat == null ? '#999' : seatColor(s.seat));
  setCrumb(token ? '#/listen/' + token : '#/s/' + id, '← The story');
  const voices = [...new Map(secs.filter(s => s.kind === 'voice').map(s => [s.seat, s])).values()];
  const when = new Date(st.updated_at || st.created_at || Date.now()).toLocaleDateString(undefined, {year: 'numeric', month: 'long', day: 'numeric'});
  document.body.classList.add('printing'); cleanup.push(() => document.body.classList.remove('printing'));
  view.innerHTML = `<div class="noprint row" style="margin:6px 0 26px"><button class="btn me-col" id="doPrint">Save as PDF</button><span class="note" style="margin:0">Choose “Save as PDF” (on a phone: Print, then Share or Save to Files).</span></div>
    <article class="pdoc">
      <div class="pmeta">Story Spiral</div>
      <h1>${esc(st.title)}</h1>
      <div class="pmeta">${MODES[st.mode]} · ${secs.filter(s => s.kind === 'voice').length} passages · ${esc(when)}</div>
      <div class="pvoices">${voices.map(s => `<span style="color:${inkOf(colorOf(s))}"><i class="disc" style="background:${colorOf(s)}"></i>${esc(s.name || '')}</span>`).join('')}</div>
      ${storySpiralSVG(secs, colorOf)}
      ${st.summary && st.status === 'ended' ? `<div class="psum"><div class="k">The story</div><p>${esc(st.summary)}</p></div>` : ''}
      ${secs.filter(s => s.kind === 'voice').map(s => `<section class="ppass"><div class="who" style="color:${inkOf(colorOf(s))}"><i class="disc" style="background:${colorOf(s)}"></i>${esc(s.name || '')}<span class="m">${s.duration ? fmt(s.duration) : ''}</span></div><p>${esc(s.transcript || '(voice only)')}</p></section>`).join('')}
    </article>`;
  $('doPrint').onclick = () => NATIVE ? native('print', {title: st.title}).catch(e => toast(errText(e))) : window.print();
  if (document.fonts) await document.fonts.ready.catch(() => {});
}

// The archive: finished stories from your circles, and any whose link you opened. There is no public feed.
// Laid out as a stack of coloured tabs (like index sheets): each shows its number and title; tap to open it.
const PV_OBJ = ['typewriter', 'cassette', 'telephone', 'lips', 'chain', 'pen', 'handset'];
async function archiveView() {
  setCrumb('#/', '← Story Spiral');
  const [own0, sharedIn] = await Promise.all([api.finished(), api.sharedWithMe()]);
  const all = [...own0, ...sharedIn.map(x => ({...x, shared: true}))].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  const myCircles = await api.myCircles();
  const mineCircles = new Set(myCircles.map(c => c.id));
  // the person who started a story (or its circle) can hide it from the archive; hidden ones vanish for everyone else
  const canHide = st => !st.shared && (st.created_by === api.uid() || myCircles.some(c => c.id === st.circle_id && c.created_by === api.uid()));
  const day = st => new Date(st.updated_at || st.created_at).toLocaleDateString(undefined, {month: 'short', day: 'numeric', year: 'numeric'});
  const icon = (st, i) => LOOK === 'pervette' ? '' : glyphSVG((st.threads || [])[0]?.glyph || ['spiral', 'feather', 'wave', 'candle', 'shell', 'book', 'portal'][i % 7], '#0d0d0d', 'tabglyph');
  let showHidden = false;
  const tabHtml = (st, i, open) => { const own = !st.shared; const words = (st.title || '').trim().split(/\s+/); return `
      <section class="tab${open ? ' open' : ''}${st.archive_hidden ? ' is-hidden' : ''}" data-i="${i}" style="--k:${i}">
        <button class="tabhead" aria-expanded="${open}" aria-controls="tb${i}">
          <span class="num">${i + 1}</span>
          <span class="tt"><span class="t1">${esc(words.slice(0, Math.ceil(words.length / 2)).join(' '))}</span><span class="t2">${esc(words.slice(Math.ceil(words.length / 2)).join(' '))}</span></span>
          <span class="cap"><b>${MODES[st.mode]}</b><b>${st.turn_count} ${st.turn_count === 1 ? 'passage' : 'passages'}</b><i>${st.archive_hidden ? 'Hidden from the archive' : own ? 'From your circles' : 'Shared with you'}</i></span>
          <span class="ico">${icon(st, i)}</span>
        </button>
        <div class="tabbody" id="tb${i}"><div class="tbin">
          ${st.summary ? `<p class="sum">${esc(st.summary)}</p>` : ''}
          <div class="tabfoot"><a class="go" href="${own ? '#/s/' + st.id : '#/listen/' + st.token}"><span class="arr">→</span>Listen</a><a class="link small" href="${own ? '#/s/' + st.id : '#/listen/' + st.token}/print">Save as PDF</a>${own ? '' : `<button class="link small" data-drop="${st.id}">Put it away</button>`}${canHide(st) ? `<button class="link small" data-hide="${st.id}">${st.archive_hidden ? 'Show in the archive' : 'Hide from the archive'}</button>` : ''}<span class="date">${esc(day(st))}</span></div>
        </div></div>
      </section>`; };
  const paint = () => {
    const shown = all.filter(st => !st.archive_hidden), hidden = all.filter(st => st.archive_hidden && canHide(st));
    const list = showHidden ? [...shown, ...hidden] : shown;
    view.innerHTML = `<h2 class="sheethead">The archive <span>${shown.length} ${shown.length === 1 ? 'story' : 'stories'}</span></h2>
      ${list.length ? `<div class="sheet">${list.map((st, i) => tabHtml(st, i, i === 0)).join('')}</div>` : `<p class="empty">No finished stories ${hidden.length ? 'showing' : 'yet'}. When a story ends, it comes to rest here.</p>`}
      ${hidden.length ? `<p class="note hidnote">${hidden.length} hidden by you · <button class="link small" id="togHidden">${showHidden ? 'Put them away' : 'Show them'}</button></p>` : ''}`;
    view.querySelectorAll('.tabhead').forEach(b => b.onclick = () => {
      const tab = b.closest('.tab'), was = tab.classList.contains('open');
      view.querySelectorAll('.tab.open').forEach(t => { t.classList.remove('open'); t.querySelector('.tabhead').setAttribute('aria-expanded', 'false'); });
      if (!was) { tab.classList.add('open'); b.setAttribute('aria-expanded', 'true'); }
    });
    view.querySelectorAll('[data-hide]').forEach(b => b.onclick = async () => {
      const st = all.find(x => x.id === b.dataset.hide);
      try { await api.setHidden(st.id, !st.archive_hidden); st.archive_hidden = !st.archive_hidden; toast(st.archive_hidden ? `“${st.title}” is hidden from the archive.` : `“${st.title}” is back in the archive.`); paint(); } catch (e) { toast(errText(e)); }
    });
    view.querySelectorAll('[data-drop]').forEach(b => b.onclick = async () => { try { await api.dropShare(b.dataset.drop); all.splice(all.findIndex(x => x.id === b.dataset.drop), 1); paint(); } catch (e) { toast(errText(e)); } });
    if ($('togHidden')) $('togHidden').onclick = () => { showHidden = !showHidden; paint(); };
  };
  paint();
}

function notifyTurn(st) {
  document.title = '● Your turn · Story Spiral';
  toast('It’s your turn.');
  try { if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('It’s your turn', {body: st.title, icon: 'icon-192.png'}); } catch (e) {}
}
addEventListener('focus', () => { document.title = 'Story Spiral'; });
function editWords(s) {
  const el = view.querySelector(`[data-edit="${s.id}"]`).closest('.sec');
  el.innerHTML = `<div class="field"><label for="ew">Your words</label><textarea class="words" id="ew">${esc(s.transcript || '')}</textarea></div><div class="row"><button class="btn me-col" id="ewSave">Save</button><button class="link" id="ewX">Cancel</button></div>`;
  $('ewX').onclick = route;
  $('ewSave').onclick = async () => { if (!$('ew').value.trim()) return toast('Your part needs its words.'); try { await api.updateTranscript(s.id, $('ew').value); narrate(s.story_id, true); toast('Saved'); route(); } catch (e) { toast(errText(e)); } };
}

/* ---------------- playback ---------------- */
const audio = $('audio');
let playingId = null, playBtn = null;
let playReq = 0, seekGuard = null, playPending = 0;   // playPending: when Play was pressed and the voice hasn't started yet   // seekGuard: where playback is meant to start, so the spiral doesn't follow a half-finished seek
async function playSection(s, t = 0, btn = null) {
  if (!s?.audio_path) return;
  if (playingId === s.id && !audio.paused && !t) { audio.pause(); return; }
  const my = ++playReq;   // a newer tap wins; older requests quietly drop out
  playPending = performance.now(); if (btn) btn.innerHTML = SPIN;
  try {
    if (playingId !== s.id) { const u = await api.audioUrl(s.audio_path); if (my !== playReq) return; audio.src = u; playingId = s.id; }
    await new Promise(r => { if (audio.readyState >= 1) r(); else { audio.onloadedmetadata = r; setTimeout(r, 2000); } });
    seekGuard = {id: s.id, t, until: performance.now() + 4000};
    try { audio.currentTime = t; } catch (e) {}
    if (audio.seeking) await new Promise(r => { audio.addEventListener('seeked', r, {once: true}); setTimeout(r, 1500); });
    if (my !== playReq) return;
    await audio.play();
    if (t > 1 && Math.abs(audio.currentTime - t) > 1.5) { try { audio.currentTime = t; } catch (e) {} }
    if (playBtn) playBtn.innerHTML = PLAY; playBtn = btn; if (btn) btn.innerHTML = PAUSE;
  } catch (e) { if (e?.name === 'AbortError' || my !== playReq) return; playPending = 0; if (btn) btn.innerHTML = PLAY; toast('Couldn’t play that: ' + errText(e)); }
}
// the voice has actually started (or stopped): the waiting is over
audio.addEventListener('playing', () => { playPending = 0; });
audio.addEventListener('pause', () => { if (playBtn) playBtn.innerHTML = PLAY; });
audio.addEventListener('play', () => { if (playBtn) playBtn.innerHTML = PAUSE; });

/* ---------------- your turn: record, transcribe, pass it on ---------------- */
async function turnView(id) {
  const st = await api.story(id); if (!st) return go('#/');
  const [players, secs] = await Promise.all([api.players(st.circle_id), api.sections(id)]);
  const ts = turnState(st, players);
  const graceMine = ts.me && st.skipped_seat === ts.me.seat && st.skipped_at && Date.now() < new Date(st.skipped_at).getTime() + 600000;
  if (!(ts.kind === 'mine' || graceMine)) { toast('It isn’t your turn right now.'); return go('#/s/' + id); }
  const prev = [...secs].reverse().find(s => s.kind === 'voice');
  const minS = st.min_sec, maxS = st.max_sec;
  const canRec = !!NATIVE || !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  setMe(players);
  const me = players.find(p => p.user_id === api.uid()), myC = me?.color || '#171717';
  const pc = prev ? (players.find(p => p.seat === prev.seat) || {}).color || '#171717' : null;
  setCrumb('#/s/' + id, '← ' + st.title);
  const whole = st.mode === 'collective';
  const before = prev ? (whole ? st.summary_prev : null) : null;
  view.innerHTML = `<h2>${esc(st.title)}</h2>
    ${graceMine && ts.kind !== 'mine' ? `<p class="sub">Your time ran out, but you can still pass your part on for a few minutes.</p>` : ''}
    ${before ? `<div class="sofar"><div class="k">Previously</div><p>${esc(before)}</p></div>` : ''}
    ${prev ? `<div class="prev"><div class="k">${prev.audio_path ? `<button class="pbtn" id="prevPlay" style="background:${pc};color:${onOf(pc)}" aria-label="Listen to ${esc(prev.name || 'the last voice')}">${PLAY}</button>` : `<i class="disc lg" style="background:${pc}"></i>`}Where ${esc(prev.name || 'the last voice')} left it</div><p class="txt" style="color:${inkOf(pc)}">${prev.transcript ? sectionText(prev, storyMarks([prev], whole ? st.threads : null).get(prev.id)) : '<i>(voice only)</i>'}</p>${!whole && prev.gist ? `<p class="gist">${esc(prev.gist)}</p>` : ''}</div>`
      : st.prompt ? `<div class="prev"><div class="k">Where it begins</div><div class="prompt" style="margin:0">${esc(st.prompt)}</div></div>` : `<div class="prev"><div class="k">You begin the story.</div><div class="prompt" style="margin:0">Start from the middle, if that’s where it finds you.</div></div>`}
    <div id="stage"></div>`;
  if ($('prevPlay')) $('prevPlay').onclick = () => playSection(prev, 0, $('prevPlay'));
  const stage = $('stage');
  let rec = null, chunks = [], t0 = 0, tick = null, blob = null, type = '', dur = 0, path = null, segments = null;
  const R = 74, C = 2 * Math.PI * R, minFrac = minS / maxS;
  const ring = (frac, recording) => {
    const a = -Math.PI / 2 + 2 * Math.PI * minFrac, mx = 84 + Math.cos(a) * R, my = 84 + Math.sin(a) * R;
    return `<svg viewBox="0 0 168 168" style="pointer-events:none"><circle cx="84" cy="84" r="${R}" fill="none" stroke="#d9d9d9" stroke-width="1"/>
      <circle class="prog" cx="84" cy="84" r="${R}" fill="none" stroke="${frac >= minFrac ? myC : '#171717'}" stroke-width="4" stroke-dasharray="${C * frac} ${C}" transform="rotate(-90 84 84)"/>
      <path d="M${84 + Math.cos(a) * (R - 7)} ${84 + Math.sin(a) * (R - 7)}L${84 + Math.cos(a) * (R + 7)} ${84 + Math.sin(a) * (R + 7)}" stroke="#171717" stroke-width="1.2"/>
      <circle cx="84" cy="84" r="54" fill="${myC}"/>${recording ? `<rect x="70" y="70" width="28" height="28" fill="${onOf(myC)}"/>` : `<circle cx="84" cy="84" r="12" fill="${onOf(myC)}"/>`}</svg>`;
  };
  // move the progress ring in place; never redraw the button while it can be tapped
  const setRing = frac => { const c = $('rb')?.querySelector('.prog'); if (!c) return; c.setAttribute('stroke-dasharray', `${C * frac} ${C}`); c.setAttribute('stroke', frac >= minFrac ? myC : '#171717'); };
  function idle(msg) {
    stage.innerHTML = `<div class="rec"><button class="recbtn" id="rb" aria-label="Start recording">${ring(0, false)}</button><div class="timer">0:00</div>
      <div class="status">${msg || `Tap and let it come through · ${fmt(minS)} to ${fmt(maxS)}`}</div></div>
      ${canRec ? '' : '<p class="note" style="text-align:center">This browser can’t record. Upload a voice memo instead.</p>'}
      ${canRec ? `<label class="ambrow"><input type="checkbox" id="ambRec" ${Ambient.enabled() ? 'checked' : ''}> Ambience while you record · best with headphones</label>` : ''}
      <div class="alts"><button class="link" id="upIt">Upload a voice memo</button>${/[?&]mock\b/.test(location.search) ? '<button class="link" id="writeIt">Write (test mode only)</button>' : ''}</div>
      <input type="file" id="upF" accept="audio/*,.m4a,.mp3,.wav,.aac,.caf" hidden>`;
    $('rb').onclick = start; $('rb').disabled = !canRec;
    if ($('writeIt')) $('writeIt').onclick = () => review(true);   // test mode only: every real part is a recording
    $('upIt').onclick = () => $('upF').click();
    if ($('ambRec')) $('ambRec').onchange = () => Ambient.setEnabled($('ambRec').checked);
    $('upF').onchange = () => { const f = $('upF').files[0]; if (f) useMemo(f); };
  }
  // A voice memo counts just like a recording: same length rules, same review and transcription.
  async function useMemo(f) {
    if (f.size > 20 * 1024 * 1024) return idle('That file is over 20 MB. Try a shorter memo.');
    const d = await new Promise(res => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => res(a.duration); a.onerror = () => res(NaN); a.src = URL.createObjectURL(f); setTimeout(() => res(NaN), 6000); });
    if (isFinite(d) && d < minS - .5) return idle(`That memo is ${fmt(d)}. Parts need at least ${fmt(minS)}.`);
    if (isFinite(d) && d > maxS + .5) return idle(`That memo is ${fmt(d)}. Parts can be up to ${fmt(maxS)}: trim it in Voice Memos and try again.`);
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    type = f.type && f.type !== 'audio/x-m4a' ? f.type : ({m4a: 'audio/mp4', mp3: 'audio/mpeg', wav: 'audio/wav', aac: 'audio/aac', ogg: 'audio/ogg', webm: 'audio/webm', caf: 'audio/x-caf'}[ext] || 'audio/mp4');
    blob = f; dur = isFinite(d) ? d : 0; review(false);
  }
  // In the iPhone app the phone itself records, which survives a locked screen and gives a clean file.
  async function startNative() {
    let gone = false, over = false; const mySeat = me?.seat ?? 0; cleanup.push(() => { gone = true; clearInterval(tick); Ambient.stop(1); if (!over) native('record.cancel').catch(() => {}); });
    try { await native('record.ready'); } catch (e) { return idle('The microphone is off for Story Spiral. Turn it on in your iPhone’s Settings, or upload a voice memo.'); }
    Ambient.start(st.id, mySeat, .28);
    stage.innerHTML = `<div class="rec"><div class="countin" id="ci">3</div><div class="status">Get ready…</div></div>`;
    for (const n of [3, 2, 1]) { if ($('ci')) $('ci').textContent = n; haptic('tick'); await new Promise(r => setTimeout(r, 800)); if (gone) return; }
    Ambient.start(st.id, mySeat, .13);
    try { await native('record.start', {max: maxS}); } catch (e) { over = true; Ambient.stop(1); return idle(errText(e)); }
    haptic('firm'); t0 = Date.now();
    stage.innerHTML = `<div class="rec"><button class="recbtn" id="rb" aria-label="Stop recording">${ring(0, true)}</button><div class="timer" id="tm">0:00</div><div class="status" id="ss">Keep going: at least ${fmt(minS)}</div></div>`;
    const end = async () => {
      if (over) return; over = true; clearInterval(tick); Ambient.stop(1.5); haptic('firm');
      try { const r = await native('record.stop'); const b = atob(r.b64), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); type = 'audio/mp4'; blob = new Blob([u], {type}); dur = Math.min(maxS, r.duration); if (gone) return; if (dur < minS - .5) return idle(`That recording stopped at ${fmt(dur)}. Parts need at least ${fmt(minS)}.`); review(false); } catch (e) { if (!gone) idle(errText(e)); }
    };
    $('rb').onclick = () => { if ((Date.now() - t0) / 1000 >= minS) end(); else toast(`Keep going: at least ${fmt(minS)}`); };
    let felt = false;
    tick = setInterval(() => {
      const s = (Date.now() - t0) / 1000; if (!$('tm')) return clearInterval(tick);
      $('tm').textContent = fmt(s); setRing(Math.min(1, s / maxS)); if (!felt && s >= minS) { felt = true; haptic('soft'); }
      $('ss').textContent = s < minS ? `Keep going: at least ${fmt(minS)}` : s > maxS - 15 ? `${Math.max(0, Math.ceil(maxS - s))} seconds left` : 'Tap to finish';
      if (s >= maxS) end();
    }, 200);
  }
  async function start() {
    if (NATIVE) return startNative();
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}}); } catch (e) { return idle('The microphone is off for this page. Allow it in your browser settings, or upload a voice memo.'); }
    type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
    rec = new MediaRecorder(stream, type ? {mimeType: type} : undefined); chunks = [];
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); type = (rec.mimeType || type || 'audio/webm').split(';')[0]; blob = new Blob(chunks, {type}); review(false); };
    // Count in: the mic has a moment to wake (phones ramp their levels up for the first second or so) and the
    // ambience opens fuller during the count, then settles under the voice before recording starts.
    const mySeat = (players.find(p => p.user_id === api.uid()) || {}).seat ?? 0;
    Ambient.start(st.id, mySeat, .28);
    stage.innerHTML = `<div class="rec"><div class="countin" id="ci">3</div><div class="status">Get ready…</div></div>`;
    let gone = false; cleanup.push(() => { gone = true; });
    for (const n of [3, 2, 1]) { if ($('ci')) $('ci').textContent = n; await new Promise(r => setTimeout(r, 800)); if (gone) { stream.getTracks().forEach(t => t.stop()); return; } }
    Ambient.start(st.id, mySeat, .13);
    rec.start(1000); t0 = Date.now();
    stage.innerHTML = `<div class="rec"><button class="recbtn" id="rb" aria-label="Stop recording">${ring(0, true)}</button><div class="timer" id="tm">0:00</div><div class="status" id="ss">Keep going: at least ${fmt(minS)}</div></div>`;
    let done = false;
    const finish = e => { e.preventDefault(); if (done) return; if ((Date.now() - t0) / 1000 >= minS) { done = true; stop(); } else toast(`Keep going: at least ${fmt(minS)}`); };
    $('rb').addEventListener('pointerup', finish); $('rb').addEventListener('click', finish);
    tick = setInterval(() => {
      const s = (Date.now() - t0) / 1000;
      if (!$('tm')) return clearInterval(tick);
      $('tm').textContent = fmt(s); setRing(Math.min(1, s / maxS));
      $('ss').textContent = s < minS ? `Keep going: at least ${fmt(minS)}` : s > maxS - 15 ? `${Math.ceil(maxS - s)} seconds left` : 'Tap to finish';
      if (s >= maxS) stop();
    }, 200);
    cleanup.push(() => { clearInterval(tick); Ambient.stop(1); if (rec && rec.state !== 'inactive') rec.stop(); });
  }
  function stop() { Ambient.stop(1.5); clearInterval(tick); dur = Math.min(maxS, (Date.now() - t0) / 1000); if (rec.state !== 'inactive') rec.stop(); }
  async function review(writing) {
    if (!stage.isConnected) return;   // they've gone to another screen
    const url = blob && !writing ? URL.createObjectURL(blob) : null;
    stage.innerHTML = `${url ? `<div class="player"><button class="pbtn" id="rvPlay" style="background:${myC};color:${onOf(myC)}" aria-label="Play your recording">${PLAY}</button><input type="range" id="rvSeek" min="0" max="1000" value="0" aria-label="Position in your recording"><span class="tm" id="rvTm">0:00</span><audio id="rvA" src="${url}" preload="metadata"></audio></div>` : ''}
      <div class="field"><label for="tx">${writing ? 'Your part' : 'Your words'} <small id="txs">${writing ? '' : canWriteOut() ? '· Transcribing…' : ''}</small></label><textarea class="words" id="tx" placeholder="${writing ? 'Carry the story on…' : canWriteOut() ? '' : 'Type out what you said'}"></textarea></div>
      ${writing || !canWriteOut() ? '' : NATIVE ? '<p class="note">Written out here on your phone. Fix anything before you pass it on.</p>' : '<p class="note">Your recording is sent to OpenAI to be written out, and the story’s words are used to keep its short “So far” notes. Fix anything before you pass it on.</p>'}
      <p class="err" id="er"></p>
      <div class="row"><button class="btn me-col" id="pass">Pass it on</button><button class="link" id="again">Record again</button></div>`;
    if (url) {
      const a = $('rvA'), sk = $('rvSeek'), tm = $('rvTm'), pbn = $('rvPlay'); let dragging = false;
      const d = () => isFinite(a.duration) && a.duration ? a.duration : dur || 1;
      pbn.onclick = () => { if (a.paused) { audio.pause(); a.play().catch(() => {}); } else a.pause(); };
      a.onplay = () => pbn.innerHTML = PAUSE; a.onpause = a.onended = () => pbn.innerHTML = PLAY;
      a.ontimeupdate = () => { if (!dragging) sk.value = Math.round(a.currentTime / d() * 1000); tm.textContent = fmt(a.currentTime) + ' / ' + fmt(d()); };
      a.onloadedmetadata = () => tm.textContent = '0:00 / ' + fmt(d());
      sk.oninput = () => { dragging = true; tm.textContent = fmt(sk.value / 1000 * d()) + ' / ' + fmt(d()); };
      sk.onchange = () => { a.currentTime = sk.value / 1000 * d(); dragging = false; };
      cleanup.push(() => a.pause());
    }
    $('again').onclick = () => { blob = null; path = null; segments = null; idle(); };
    $('pass').onclick = pass;
    if (writing) { path = null; return; }
    $('pass').disabled = true;
    try {
      const ext = type.includes('mp4') || type.includes('m4a') ? 'm4a' : type.includes('mpeg') ? 'mp3' : type.includes('wav') ? 'wav' : type.includes('aac') ? 'aac' : type.includes('ogg') ? 'ogg' : 'webm';
      path = `${id}/${api.uid()}/${(crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36))}.${ext}`;
      await api.upload(path, blob, type);
      $('pass').disabled = false;
      if (canWriteOut()) await writeOut();
    } catch (e) { $('er').textContent = 'The recording didn’t upload: ' + errText(e) + '. Try Record again.'; $('pass').disabled = true; path = null; }
  }
  // turn the recording into words; every part goes on with its words
  async function writeOut() {
    const say = $('txs'); say.textContent = '· Transcribing…';
    const again = why => { say.innerHTML = `· ${esc(why)} <button class="link small" type="button" id="reTx">Try again</button> or type out what you said.`; $('reTx').onclick = e => { e.preventDefault(); writeOut(); }; };
    try {
      const r = NATIVE ? await native('transcribe', {b64: await b64Of(blob), name: path.split('/').pop()}) : await api.transcribe(path); if (!stage.isConnected || !$('tx')) return;
      if (!(r.text || '').trim()) return again('We couldn’t make out any words.');
      if (!$('tx').value.trim()) { segments = r.segments || null; $('tx').value = r.text; }
      say.textContent = '· Fix anything before you pass it on';
    } catch (e) { if (stage.isConnected && $('tx')) again('It couldn’t be written out just now.'); }
  }
  async function pass() {
    if (!$('tx').value.trim()) { $('er').textContent = canWriteOut() && /Transcribing/.test($('txs').textContent) ? 'Your words are still being written out. One moment.' : 'Your part needs its words. Type out what you said, then pass it on.'; $('tx').focus(); return; }
    $('er').textContent = ''; $('pass').disabled = true;
    try {
      await api.submit(id, path, path ? Math.round(dur * 10) / 10 : null, $('tx').value, segments);
      narrate(id, true); haptic('done');
      const s2 = await api.story(id), nxt = players.find(p => p.seat === s2.turn_seat);
      const nc = nxt?.color || '#171717';
      stage.innerHTML = `<div class="done">${passArt(s2, players, me, nxt)}
        <h2 style="margin:0">${s2.status === 'ended' ? 'The story is complete' : players.length < 2 ? 'Your part is in' : 'It’s on its way'}</h2>
        <p class="status">${s2.status === 'ended' ? 'That was the last turn. The whole story is revealed.' : players.length < 2 ? 'There’s no one else in the circle yet. It will pass to whoever joins next.' : `Passed to ${esc(nxt?.name || 'the next voice')}.`}</p>
        <div class="row" style="justify-content:center">${s2.status === 'ended' ? '' : players.length < 2 ? '<button class="btn" id="invite2">Invite someone</button>' : `<button class="btn" id="tell" style="background:${nc};color:${onOf(nc)}">Tell ${esc(nxt?.name || 'them')}</button>`}<a class="link" href="#/s/${id}">Back to the story</a></div></div>`;
      if ($('invite2')) $('invite2').onclick = () => inviteToStory(st, players);
      if ($('tell')) $('tell').onclick = () => share(st.title, `It’s your turn in “${st.title}”. Listen to where it’s got to, then carry it on:`, linkTo(`#/s/${id}`));
    } catch (e) { $('er').textContent = errText(e); $('pass').disabled = false; }
  }
  if (mustAskAi()) askAi(stage, idle); else idle();
}

// The end of a turn: the circle itself, with the story travelling from your seat to the next one.
// A finished story shows every turn it took, wound into a spiral.
function passArt(st, players, me, nxt) {
  const S = 220, C = S / 2, at = (a, r) => [C + r * Math.cos(a), C + r * Math.sin(a)];
  if (st.status === 'ended') {
    const n = Math.max(1, st.turn_count), gap = Math.min(26, Math.sqrt(26000 / n)), dots = []; let th = 1.6;
    for (let k = 0; k < n; k++) { const r = gap * th / (2 * Math.PI) + 4, [x, y] = at(th, r); dots.push([x, y, r]); th += gap / Math.max(r, gap * .5); }
    const k = Math.min(1.6, (C - 12) / (dots[n - 1][2] + gap / 2)), who = i => players[i % players.length];
    return `<svg class="passart" viewBox="0 0 ${S} ${S}" aria-hidden="true"><g transform="translate(${C} ${C}) scale(${k.toFixed(3)}) translate(${-C} ${-C})">${dots.map(([x, y], i) => `<circle class="pop" style="animation-delay:${Math.min(1.4, i * .07).toFixed(2)}s" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(gap * .38).toFixed(1)}" fill="${who(i).color}"/>`).join('')}</g></svg>`;
  }
  const alone = players.length < 2, ring = alone ? [me, null] : players, N = ring.length, R = 78, mine = alone ? 0 : ring.findIndex(p => p.user_id === me.user_id), to = alone ? 1 : ring.findIndex(p => p.seat === nxt?.seat);
  // your seat sits at the left, so the story always travels up and over
  const a = i => Math.PI + ((i - mine + N) % N) * 2 * Math.PI / N, small = Math.min(15, Math.max(5, 150 / N)), big = Math.max(small, 19);
  const span = ((to - mine + N) % N || N) * 2 * Math.PI / N, [x0, y0] = at(Math.PI, R), [x1, y1] = at(Math.PI + span, R);
  const path = `M${x0.toFixed(1)} ${y0.toFixed(1)}A${R} ${R} 0 ${span > Math.PI + .001 ? 1 : 0} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`, nc = alone ? 'none' : ring[to].color;
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  return `<svg class="passart" viewBox="0 0 ${S} ${S}" aria-hidden="true"><circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="currentColor" stroke-width="1" opacity=".22"/>
    <path class="travel" d="${path}" pathLength="1" fill="none" stroke="${me.color}" stroke-width="3" stroke-linecap="round"/>
    ${ring.map((p, i) => { if (i === to && !alone) return ''; const [x, y] = at(a(i), R); return p ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${small}" fill="${p.color}"/>` : `<circle class="seat" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${big}" stroke="currentColor" stroke-width="1.4" stroke-dasharray="3 4"/>`; }).join('')}
    ${calm ? '' : `<circle r="6" fill="${me.color}" opacity="0"><animate attributeName="opacity" values="1;1;0" keyTimes="0;.9;1" begin=".25s" dur="1.1s" fill="freeze"/><animateMotion path="${path}" begin=".25s" dur="1.1s" calcMode="spline" keyTimes="0;1" keySplines=".45 0 .2 1" fill="freeze"/></circle>`}
    ${alone ? '' : `<g class="arrive" style="transform-origin:${x1.toFixed(1)}px ${y1.toFixed(1)}px"><circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="${big + 6}" fill="none" stroke="${nc}" stroke-width="1.6"/><circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="${big}" fill="${nc}"/><text x="${x1.toFixed(1)}" y="${(y1 + 5.5).toFixed(1)}" text-anchor="middle" font-size="16" font-weight="600" fill="${onOf(nc)}">${esc((ring[to].name || '?').trim()[0]?.toUpperCase() || '?')}</text></g>`}</svg>`;
}

// Seconds into the recording for each word: from the transcript's timed segments when there are some.
function wordTimes(s, toks) {
  const N = toks.length || 1, out = toks.map((_, i) => s.duration ? i / N * s.duration : 0);
  if (s.segments?.length) {
    let wi = 0;
    s.segments.forEach((seg, j) => {
      const k = tokens(seg.text || '').length, end = s.segments[j + 1]?.t ?? seg.t + (seg.d || k * .4);
      for (let q = 0; q < k && wi + q < toks.length; q++) out[wi + q] = seg.t + (q / Math.max(1, k)) * (end - seg.t);
      wi += k;
    });
  }
  return out;
}

/* ---------------- the story spiral ----------------
   A fixed spiral centred in the frame; the words flow along it. Newest at the needle (top),
   older words wind inward and shrink to coloured dots. Each voice is underlined in its colour.
   Drag around the centre to travel; the caption shows the sentence under the needle.          */
/* Scrub: while the spiral turns, the voices play in short grains, reversed going back
   (the same engine as the Medicine Theater archive). Buffers are kept per section. */
const Scrub = {
  ac: null, bufs: new Map(), loading: new Map(), lastT: null, lastId: null, lastAt: 0,
  ctx() {
    if (!this.ac) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; try { this.ac = new AC({sampleRate: 22050}); } catch (e) { this.ac = new AC(); } }
    if (this.ac.state === 'suspended') this.ac.resume().catch(() => {});
    return this.ac;
  },
  load(s) {
    if (!s?.audio_path || this.bufs.has(s.id) || this.loading.has(s.id)) return;
    this.loading.set(s.id, (async () => {
      try {
        const src = await api.audioUrl(s.audio_path); const ab = await (await fetch(src)).arrayBuffer();
        const ac = this.ctx(); if (!ac) return;
        const buf = await new Promise((res, rej) => { const p = ac.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
        this.bufs.set(s.id, buf);
      } catch (e) {} finally { this.loading.delete(s.id); }
    })());
  },
  at(s, t) {
    if (!s || t == null) return; const b = this.bufs.get(s.id); if (!b) { this.load(s); return; }
    const now = performance.now();
    if (this.lastT == null || this.lastId !== s.id) { this.lastT = t; this.lastId = s.id; this.lastAt = now; return; }
    if (now - this.lastAt < 38) return;
    const d = t - this.lastT; if (Math.abs(d) < .004) { this.lastAt = now; return; }
    const rate = Math.min(1.9, Math.max(.55, Math.abs(d) / ((now - this.lastAt) / 1000)));
    this.grain(b, t, rate, d < 0 ? -1 : 1); this.lastT = t; this.lastAt = now;
  },
  reset() { this.lastT = null; this.lastId = null; },
  grain(b, t, rate, dir) {
    const ac = this.ctx(); if (!ac) return; const sr = b.sampleRate, g = Math.floor(sr * .095);
    const st = Math.floor(t * sr) - (dir < 0 ? 0 : g);   // forward: the bit just before t; back: the bit just after, reversed
    if (st < 0 || st + g > b.length) return;
    const out = ac.createBuffer(1, g, sr), src = b.getChannelData(0), o = out.getChannelData(0);
    for (let i = 0; i < g; i++) o[i] = (dir < 0 ? src[st + g - 1 - i] : src[st + i]) * Math.sin(Math.PI * i / g);
    const n = ac.createBufferSource(); n.buffer = out; n.playbackRate.value = rate;
    const gn = ac.createGain(); gn.gain.value = .85; n.connect(gn); gn.connect(ac.destination); n.start();
  },
};

const ICON = {
  minus: '<svg viewBox="0 0 16 16"><path d="M3 8h10" stroke="#171717" stroke-width="1.4"/></svg>',
  plus: '<svg viewBox="0 0 16 16"><path d="M3 8h10M8 3v10" stroke="#171717" stroke-width="1.4"/></svg>',
  fit: '<svg viewBox="0 0 16 16" fill="none" stroke="#171717" stroke-width="1.3"><circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="1.4" fill="#171717" stroke="none"/></svg>',
  prev: '<svg viewBox="0 0 16 16"><path d="M3 2v12" stroke="#171717" stroke-width="1.5"/><path d="M14 2L5 8l9 6z" fill="#171717"/></svg>',
  next: '<svg viewBox="0 0 16 16"><path d="M13 2v12" stroke="#171717" stroke-width="1.5"/><path d="M2 2l9 6-9 6z" fill="#171717"/></svg>',
};
function makeSpiral(cv, st, secs, players, ctl, list, marksBy) {
  const own = [];   // torn down when the spiral is rebuilt
  const ctx = cv.getContext('2d'), F = 17;
  const colorOf = s => (s.seat == null ? '#999' : seatColor(s.seat));
  const meas = document.createElement('canvas').getContext('2d');
  const TYPE = LOOK === 'type', PV = LOOK === 'pervette';   // Pervette: black on pink, hot-pink and black bands, a bookish serif
  const HOT = '#C8156A', PV_INK = '#160F12';
  const pvBand = b => b ? 'thread' : null;   // Pervette marks threads by colour alone (ink among the magenta), no fills
  const font = px => PV ? `400 ${px * 1.08}px Newsreader, Georgia, serif` : TYPE ? `400 ${px}px "Courier Prime", "Courier New", monospace` : `400 ${px}px Inter, "Helvetica Neue", Helvetica, Arial, sans-serif`;   // the spiral sets its words in a sans (or the typewriter face)
  const serif = px => PV ? `italic 400 ${px * .9}px "Bodoni Moda", "Bodoni 72", Didot, Georgia, serif` : TYPE ? `400 ${px * .8}px "Courier Prime", "Courier New", monospace` : `400 ${px * .74}px Inter, "Helvetica Neue", Helvetica, Arial, sans-serif`;   // the centre word in the spiral's own face
  let items = [], xc = 0, W = 0, H = 0, zf = 1, cur = -1, dpr = 1;
  marksBy = marksBy || storyMarks(secs, wholeOf(st));
  function build() {
    meas.font = font(F); const sp = meas.measureText(' ').width;
    items = []; let x = 0;
    for (let n = 1; n <= st.turn_count; n++) {
      const s = secs.find(q => q.n === n);
      if (!s) { for (let k = 0; k < 3; k++) { items.push({kind: 'hidden', x: x + 6, w: 12}); x += 18; } x += 14; continue; }
      const col = colorOf(s);
      items.push({kind: 'start', s, col: PV ? HOT : col, ink: PV ? HOT : inkOf(col), x: x + 11, w: 22}); x += 30;
      if (s.kind === 'gone') { const t = 'a voice was here'; let w = 0; const ch = [...t].map(c => { const cw = meas.measureText(c).width; const r = [c, w + cw / 2]; w += cw; return r; }); items.push({kind: 'w', s, i: 0, t, ch, w, x: x + w / 2, col, ink: '#a3a3a3', mute: true}); x += w + 24; continue; }
      const toks = tokens(s.transcript || (s.audio_path ? '(voice)' : ''));
      const marks = marksBy.get(s.id) || [];
      const times = wordTimes(s, toks);
      toks.forEach((tk, i) => {
        const mk = marks[i] && !marks[i].again ? marks[i] : null;
        if (mk && mk.lead !== false && !PV) { const gw = F * .9; items.push({kind: 'g', s, g: mk.g, band: pale(mk.band), w: gw, x: x + 3 + gw / 2}); x += gw + 5; }
        let w = 0; const ch = [...tk.raw].map(c => { const cw = meas.measureText(c).width; const r = [c, w + cw / 2]; w += cw; return r; });
        items.push({kind: 'w', s, i, t: tk.raw, ch, time: times[i], w, x: x + w / 2, col, ink: PV ? HOT : inkOf(col), band: mk ? (PV ? (mk.again ? null : pvBand(mk.band)) : pale(mk.band)) : null});
        x += w + sp;
      });
      x += 30;
    }
    xc = items.length ? items[items.length - 1].x : 0;
    setX(xc);
  }
  // Geometry: the needle ring sits near the edge; earlier words wind inward and stop at a clear centre,
  // where the word under the needle is shown large.
  // Geometry: one fixed scale. The needle ring sits just inside the edge; words beyond it fade away,
  // and earlier words wind inward, fading out round a clear centre that shows the word under the needle.
  const geo = () => { const fs = F * zf, g = fs * 1.6, Rl = Math.min(W, H) / 2 - 2; return {fs, g, Rl, Rn: Math.max(fs * 3.2, Rl - fs * 2.6), rh: Math.max(Math.min(W, H) * .14, 44)}; };
  function place(dx) {
    const {g, Rn} = geo(), u = dx * zf; let phi, rho, lam;
    if (u >= 0) { phi = (-Rn + Math.sqrt(Rn * Rn + g * u / Math.PI)) * (2 * Math.PI / g); rho = Rn + g * phi / (2 * Math.PI); lam = 1; }
    else { phi = u / Rn; rho = Rn * Math.exp(phi * g / (2 * Math.PI * Rn)); lam = rho / Rn; }
    const a = -Math.PI / 2 + phi; return {x: W / 2 + rho * Math.cos(a), y: H / 2 + rho * Math.sin(a), a, lam, rho};
  }
  const idxAt = x => { let lo = 0, hi = items.length - 1; if (hi < 0) return -1; if (x < items[0].x) return 0; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (items[m].x <= x) lo = m; else hi = m - 1; } return lo; };
  let primeT = null;
  function prime() {
    clearTimeout(primeT);
    primeT = setTimeout(() => {
      const s = sectionHere(); if (!alive || !audio.paused || !s?.audio_path || playingId === s.id) return;
      api.audioUrl(s.audio_path).then(u => { if (alive && audio.paused && playingId !== s.id && sectionHere() === s) { audio.preload = 'auto'; audio.src = u; playingId = s.id; } }).catch(() => {});
    }, 300);
  }
  function setX(x) {
    xc = Math.max(items[0]?.x ?? 0, Math.min(items[items.length - 1]?.x ?? 0, x));
    let k = idxAt(xc); while (items[k] && items[k].kind !== 'w' && items[k + 1]) k++;
    if (k !== cur) { const was = items[cur]?.s; cur = k; follow(); if (items[k]?.s && items[k].s !== was) prime(); if (items[k]?.s) { Ambient.voice(items[k].s.seat); Scrub.load(items[k].s); const nx = nextVoice(items[k].s); if (nx) Scrub.load(nx); } paintPlay(); }
    draw();
  }
  // the transcript follows the needle
  let lastEl = null;
  function follow() {
    const it = items[cur]; if (lastEl) lastEl.classList.remove('now'); lastEl = null;
    if (!it || !it.s || it.kind !== 'w' || !list) return;
    const el = list.querySelector(`.sec[data-id="${it.s.id}"] .w[data-i="${it.i}"]`); if (!el) return;
    el.classList.add('now'); lastEl = el;
    if (isMine() && matchMedia('(min-width:980px)').matches) { const r = el.getBoundingClientRect(); if (r.top < 90 || r.bottom > innerHeight - 40) el.scrollIntoView({block: 'center', behavior: 'smooth'}); }
  }
  // seconds into a section's recording under the needle (null where there's no voice)
  function timeAt(x) {
    const k = idxAt(x), it = items[k]; if (!it || !it.s?.audio_path) return null;
    if (it.kind === 'start') return 0;
    let a = k; while (items[a] && items[a].time == null && a > 0 && items[a].s === it.s) a--;
    let n = k + 1; while (items[n] && items[n].s === it.s && items[n].time == null) n++;
    const A = items[a], N = items[n];
    if (!A || A.s !== it.s || A.time == null) return 0;
    if (N && N.s === it.s && N.time != null && N.x > A.x) return A.time + (N.time - A.time) * Math.min(1, Math.max(0, (x - A.x) / (N.x - A.x)));
    return A.time;
  }
  function xAtTime(s, t) {
    let best = null;
    for (let k = 0; k < items.length; k++) {
      const it = items[k]; if (it.s !== s || it.time == null) continue;
      if (it.time <= t) best = k; else { if (best == null) return it.x; const a = items[best]; return a.x + (it.x - a.x) * ((t - a.time) / Math.max(.001, it.time - a.time)); }
    }
    return best == null ? null : items[best].x;
  }
  const voiced = () => [...new Set(items.filter(i => i.s?.audio_path).map(i => i.s))];
  const sections = () => [...new Set(items.filter(i => i.s).map(i => i.s))];
  const nextVoice = s => { const v = voiced(); return v[v.indexOf(s) + 1] || null; };
  const startX = s => items.find(i => i.s === s)?.x;
  const sectionHere = () => { const it = items[idxAt(xc)]; return it?.s || items[cur]?.s || null; };
  const isMine = () => !audio.paused && voiced().some(s => s.id === playingId);
  // play from the needle; at the end of one voice, run on into the next
  function playHere(fromScrub) {
    const s = sectionHere(); if (!s?.audio_path && fromScrub) return;
    if (!s?.audio_path) {   // a written part: play on from the nearest recording (ahead, else from the first one)
      const vs = voiced(), v = vs.find(q => startX(q) >= xc) || vs[0];
      if (v) { setX(startX(v)); return playSection(v, 0); }
      return toast('This story has only written parts so far: no recordings to play yet.');
    }
    const v = voiced(); if (s === v[v.length - 1] && xc >= items[items.length - 1].x - 1) { if (fromScrub) return; const f = v[0]; setX(startX(f)); return playSection(f, 0); }
    playSection(s, Math.max(0, timeAt(xc) ?? 0));
  }
  const onEnded = () => { const s = voiced().find(q => q.id === playingId); const nx = s && nextVoice(s); if (nx && !drag) { setX(startX(nx)); playSection(nx, 0); } else if (!nx) Ambient.outro(); };
  audio.addEventListener('ended', onEnded); own.push(() => audio.removeEventListener('ended', onEnded));
  // controls: zoom out · fit · zoom in | previous voice · play · next voice | ambience
  ctl.innerHTML = `<button class="amb" id="amb" aria-pressed="true">${WAVE}<span>Ambience</span></button>`;
  const pb = {_on: false};
  function paintPlay() { pb._on = isMine(); cv.setAttribute('aria-pressed', pb._on); draw(); }
  const togglePlay = () => { Scrub.ctx(); if (playPending) { playReq++; playPending = 0; audio.pause(); draw(); return; } if (isMine()) { audio.pause(); Ambient.stop(); } else playHere(); };   // a tap while loading cancels
  cv.tabIndex = 0; cv.setAttribute('role', 'button');
  cv.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); togglePlay(); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); setX(xc + (e.key === 'ArrowRight' ? 40 : -40)); } });
  const ab = $('amb'), paintAmb = () => { ab.setAttribute('aria-pressed', Ambient.enabled()); ab.querySelector('span').textContent = Ambient.enabled() ? 'Ambience' : 'Ambience off'; };
  paintAmb(); ab.onclick = () => { Ambient.setEnabled(!Ambient.enabled()); paintAmb(); if (Ambient.enabled() && isMine()) Ambient.start(st.id, sectionHere()?.seat ?? 0, .22); };
  function draw() {
    if (!W) return;
    const ink = '#171717';
    const {fs, Rn, rh, Rl} = geo();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    if (PV) { ctx.fillStyle = '#FBF3F5'; ctx.beginPath(); ctx.arc(W / 2, H / 2, Rl, 0, 7); ctx.fill(); }   // Pervette: the spiral sits on a white disc
    // soft edges: words fade into the clear centre and fade off past the outer ring; nothing is hard-cropped
    const alphaAt = rho => Math.max(0, Math.min(1, (rho - rh) / (rh * .4), (Rl - rho) / (fs * 1.4)));
    // a curve offset from the text path: baseline + k font sizes, sampled along x
    const along = (x0, x1, k, fn) => { const step = Math.max(1.5, 3 / zf); for (let x = x0; x <= x1 + .01; x += step) { const q = place(Math.min(x, x1) - xc); fn(q, q.rho + fs * q.lam * k); } };
    // the path itself, a hairline just under the letters, only where the story is
    if (items.length > 1) {
      ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = 1; let pen = false; ctx.beginPath();
      along(items[0].x - 10, items[items.length - 1].x + 10, -.32, (q, r) => {
        const a = alphaAt(q.rho); if (a < .35) { pen = false; return; }
        const X = W / 2 + r * Math.cos(q.a), Y = H / 2 + r * Math.sin(q.a); if (!pen) { ctx.moveTo(X, Y); pen = true; } else ctx.lineTo(X, Y);
      });
      ctx.stroke();
    }
    // keyword bands follow the curve, behind their letters
    ctx.lineCap = 'butt';
    for (const it of items) {
      if (!it.band) continue;
      const qc = place(it.x - xc), a = alphaAt(qc.rho); if (a <= .01 || fs * qc.lam < 4) continue;
      ctx.globalAlpha = a; ctx.strokeStyle = it.band; ctx.lineWidth = fs * qc.lam * 1.3; ctx.beginPath(); let first = true;
      along(it.x - it.w / 2 - 3, it.x + it.w / 2 + 3, .36, (q, r) => { const X = W / 2 + r * Math.cos(q.a), Y = H / 2 + r * Math.sin(q.a); if (first) { ctx.moveTo(X, Y); first = false; } else ctx.lineTo(X, Y); });
      ctx.stroke();
    }
    // the word passing the playhead: a pink band along the curve, so the eye knows which line to follow
    const ci = items[cur];
    if (ci && ci.kind === 'w' && ci.s && !ci.mute) {
      const qc = place(ci.x - xc), a = alphaAt(qc.rho);
      if (a > .01 && fs * qc.lam >= 4) {
        ctx.globalAlpha = a; ctx.strokeStyle = PV ? PV_INK : '#FFB3D9'; ctx.lineWidth = fs * qc.lam * 1.32; ctx.beginPath(); let first = true;
        along(ci.x - ci.w / 2 - 4, ci.x + ci.w / 2 + 4, .36, (q, r) => { const X = W / 2 + r * Math.cos(q.a), Y = H / 2 + r * Math.sin(q.a); if (first) { ctx.moveTo(X, Y); first = false; } else ctx.lineTo(X, Y); });
        ctx.stroke();
      }
    }
    // letters: each one sits on the spiral as its baseline and turns with it
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = font(F);
    const setAt = (q, lift) => { const r = q.rho + fs * q.lam * lift, X = W / 2 + r * Math.cos(q.a), Y = H / 2 + r * Math.sin(q.a), sc = zf * q.lam, an = q.a + Math.PI / 2, c = Math.cos(an) * sc, sn = Math.sin(an) * sc; ctx.setTransform(dpr * c, dpr * sn, -dpr * sn, dpr * c, dpr * X, dpr * Y); };
    for (let n = 0; n < items.length; n++) {
      const it = items[n], qc = place(it.x - xc), a = alphaAt(qc.rho); if (a <= .01) continue;
      const px = fs * qc.lam;
      if (it.kind === 'hidden') { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = a; ctx.fillStyle = '#cfcfcf'; ctx.beginPath(); ctx.arc(qc.x, qc.y, Math.max(1.2, px * .2), 0, 7); ctx.fill(); continue; }
      if (it.kind === 'start') { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = a; const r = qc.rho + px * .36, z = Math.max(3, Math.min(10, px * .55)); ctx.fillStyle = it.col; ctx.beginPath(); ctx.arc(W / 2 + r * Math.cos(qc.a), H / 2 + r * Math.sin(qc.a), z, 0, 7); ctx.fill(); continue; }
      if (px < 4) { if (n % 2 === 0) { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = a * .55; ctx.fillStyle = it.band || it.ink; ctx.beginPath(); ctx.arc(qc.x, qc.y, Math.max(.8, px * .3), 0, 7); ctx.fill(); } continue; }
      if (it.kind === 'g') { ctx.globalAlpha = a; setAt(qc, .36); const gw = it.w * .92; ctx.drawImage(glyphImg(it.g, gcol(it.g)), -gw / 2, -gw / 2, gw, gw); continue; }
      ctx.fillStyle = PV ? (n === cur ? '#F3C6D4' : it.band ? PV_INK : HOT) : (it.band || n === cur) ? ink : it.ink;
      const left = it.x - it.w / 2;
      for (const [c, off] of it.ch) { const q = place(left + off - xc), al = alphaAt(q.rho); if (al <= .01) continue; ctx.globalAlpha = al; setAt(q, 0); ctx.fillText(c, 0, 0); }
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalAlpha = 1;
    // the playhead: a fine line and a point, just outside the needle ring
    const ty = H / 2 - Rn - fs * 1.05;
    ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(W / 2, ty); ctx.lineTo(W / 2, ty - 10); ctx.stroke();
    ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(W / 2, ty - 13, 3, 0, 7); ctx.fill();
    // the centre: the word under the needle, then a small play / pause mark (tap the centre), then who and when
    const it = items[cur];
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    if (it && it.s && it.kind === 'w') {
      const word = it.mute ? '~' : it.t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || it.t;
      let size = Math.min(rh * .72, 60); ctx.font = serif(size); const wd = ctx.measureText(word).width; if (wd > rh * 1.7) { size *= rh * 1.7 / wd; ctx.font = serif(size); }
      const base = H / 2 + size * .1;
      ctx.fillStyle = PV ? PV_INK : it.ink; ctx.fillText(word, W / 2, base);   // Pervette: the centre word in ink
      // play is a small triangle, pause two bars: centred under the word, never a disc over the spiral's centre
      const my = base + Math.max(13, size * .3), m = 6.5, col = it.s.audio_path ? (PV ? PV_INK : colorOf(it.s)) : '#cfcfcf';
      ctx.fillStyle = col; ctx.beginPath();
      if (playPending && performance.now() - playPending < 15000) { ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; const a0 = performance.now() / 160; ctx.arc(W / 2, my, m * .95, a0, a0 + Math.PI * 1.35); ctx.stroke(); ctx.beginPath(); }
      else if (pb._on) { ctx.rect(W / 2 - m * .85, my - m, m * .6, m * 2); ctx.rect(W / 2 + m * .25, my - m, m * .6, m * 2); }
      else { ctx.moveTo(W / 2 - m * .75, my - m); ctx.lineTo(W / 2 + m * 1.05, my); ctx.lineTo(W / 2 - m * .75, my + m); ctx.closePath(); }
      ctx.fill();
      ctx.font = PV ? `500 ${Math.max(9.5, Math.min(10.5, rh * .1))}px Inter, Helvetica, sans-serif` : `400 ${Math.max(11, Math.min(12.5, rh * .12))}px Inter, Helvetica, sans-serif`; ctx.fillStyle = PV ? '#6b4b57' : '#6b6b6b';
      const t = timeAt(xc); ctx.fillText(`${it.s.name || ''}${t != null ? ' · ' + fmt(t) : ''}`, W / 2, my + m + 15);
    } else if (!items.length) {
      ctx.font = `italic ${Math.min(rh * .3, 28)}px "Instrument Serif", Georgia, serif`; ctx.fillStyle = '#6b6b6b';
      ctx.fillText('The first voice', W / 2, H / 2 - 4); ctx.fillText('is on its way', W / 2, H / 2 + Math.min(rh * .3, 28));
    }
  }
  window.__redrawSpiral = draw; own.push(() => { if (window.__redrawSpiral === draw) window.__redrawSpiral = null; });
  // the one default scale: type grows a little with the space it has
  function resize() { dpr = devicePixelRatio || 1; W = cv.clientWidth; H = cv.clientHeight; if (!W) return; cv.width = W * dpr; cv.height = H * dpr; zf = Math.max(.95, Math.min(1.4, Math.min(W, H) / 360)); draw(); }
  let turnFelt = 0, drag = null, vel = 0, inertia = false, wasPlaying = false, alive = true; const ang = (x, y) => Math.atan2(y - H / 2, x - W / 2);
  const scrubHere = () => { const s = sectionHere(); if (s) Scrub.at(s, timeAt(xc)); };
  function settle() { Scrub.reset(); wasPlaying = false; playHere(true); }
  // One finger turns. The canvas lets the page take up/down swipes (touch-action: pan-y), so on a phone you can
  // scroll past the spiral; a turn that starts sideways (top or bottom of the ring) stays with the spiral.
  cv.addEventListener('pointerdown', e => {
    if (e.button > 0) return;
    Scrub.ctx(); voiced().forEach(v => Scrub.load(v)); inertia = false; vel = 0;
    drag = {a: ang(e.offsetX, e.offsetY), t: performance.now(), x0: e.offsetX, y0: e.offsetY, t0: performance.now(), moved: 0, id: e.pointerId};
  });
  cv.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id || Math.hypot(e.offsetX - W / 2, e.offsetY - H / 2) < 16) return;
    const a = ang(e.offsetX, e.offsetY); let da = a - drag.a; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
    turnFelt += Math.abs(da); if (turnFelt > .26) { turnFelt = 0; haptic('tick'); }
    const dx = -da * geo().Rn / zf, now = performance.now(), dt = Math.max(8, now - drag.t);
    const was = drag.moved; drag.moved = Math.max(drag.moved, Math.hypot(e.offsetX - drag.x0, e.offsetY - drag.y0)); if (drag.moved < 8) { drag.a = a; return; }
    if (was < 8) {
      // a mostly up/down swipe is the page scrolling: leave the spiral exactly where it is
      if (e.pointerType !== 'mouse' && Math.abs(e.offsetY - drag.y0) > Math.abs(e.offsetX - drag.x0)) { drag = null; return; }
      try { cv.setPointerCapture(e.pointerId); } catch (er) {} if (isMine()) { wasPlaying = true; audio.pause(); }   // a turn has begun
    }
    setX(xc + dx); vel = vel * .6 + (dx / dt) * .4; drag.a = a; drag.t = now; scrubHere();
  });
  const up = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const turned = drag.moved >= 8, tap = !turned && performance.now() - drag.t0 < 400 && e.type === 'pointerup'; drag = null;
    if (tap) { Scrub.reset(); togglePlay(); return; }                 // tap anywhere (the centre is the natural place): play / pause
    if (!turned) return;                                              // the page took it as a scroll
    if (Math.abs(vel) > .12) inertia = true; else settle();           // turn and let go: it plays on from there
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  // trackpad: sideways swipes turn the spiral; up/down scroll the page as usual
  let wheelT = null;
  cv.addEventListener('wheel', e => { if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault(); Scrub.ctx(); if (isMine()) { wasPlaying = true; audio.pause(); } setX(xc + e.deltaX * .6); scrubHere(); clearTimeout(wheelT); wheelT = setTimeout(settle, 250); }, {passive: false});
  function tick() {
    if (!alive) return; requestAnimationFrame(tick);
    if (playPending) draw();
    if (inertia) { vel *= .9; if (Math.abs(vel) < .02) { inertia = false; vel = 0; settle(); } else { setX(xc + vel * 16); scrubHere(); } return; }
    if (!drag && isMine() && !audio.seeking && audio.readyState >= 3) {
      const g = seekGuard; if (g && g.id === playingId && performance.now() < g.until && Math.abs(audio.currentTime - g.t) > 1.2) { /* still landing: hold still */ }
      else { seekGuard = null; const s = voiced().find(q => q.id === playingId), x = s && xAtTime(s, audio.currentTime); if (x != null && Math.abs(x - xc) > .3) setX(x); }
    }
    const on = isMine(); if (on !== pb._on) { paintPlay(); if (on) Ambient.start(st.id, sectionHere()?.seat ?? 0, .22); else if (!drag && !inertia && !wasPlaying && !audio.ended) Ambient.stop(); }
  }
  requestAnimationFrame(tick); own.push(() => { alive = false; });
  const ro = new ResizeObserver(resize); ro.observe(cv); own.push(() => ro.disconnect());
  if (document.fonts) { document.fonts.load(font(F)).then(() => { if (alive) build(); }).catch(() => {}); document.fonts.ready.then(() => { if (alive) build(); }); }
  resize(); build(); paintPlay();
  const dispose = () => own.forEach(f => { try { f(); } catch (e) {} });
  cleanup.push(dispose);
  return {
    draw, dispose,
    jumpTo(s) { const x = startX(s); if (x != null) setX(x); },
    seek(secId, i) { const it = items.find(q => q.kind === 'w' && q.s?.id === secId && q.i === i); if (!it) return; Scrub.ctx(); setX(it.x); if (it.s.audio_path) playSection(it.s, Math.max(0, (it.time || 0) - .15)); },
  };
}

/* ---------------- start ---------------- */
(async () => {
  paintMe();
  try { await api.init(); await loadMe(); }
  catch (e) { view.innerHTML = `<p class="err">Couldn’t reach Story Spiral: ${esc(errText(e))}</p><button class="btn" onclick="location.reload()">Try again</button>`; return; }
  if (/^#(access_token|error|type=)/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);   // back from an email link
  route();
})();
}

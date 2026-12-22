/* Stand-in back end for trying Story Spiral without Supabase: add ?mock to the address.
   State lives in this browser's localStorage, shared by its tabs; each tab is a different player
   (add &as=<name> to pin one). It follows the same turn rules as the real database.        */
window.mockApi = () => {
  const KEY = 'ssa-mock-db';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {circles: [], players: [], stories: [], sections: [], audio: {}}; } catch (e) { return {circles: [], players: [], stories: [], sections: [], audio: {}}; } };
  const save = db => { localStorage.setItem(KEY, JSON.stringify(db)); bc && bc.postMessage('x'); listeners.forEach(f => f()); };
  const id = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
  const COLORS = ['#FF48B0', '#3255A4', '#FFE800', '#00B5B0', '#BC75D1', '#65E849', '#62A8E5', '#FFBF00'];
  const bc = 'BroadcastChannel' in window ? new BroadcastChannel('ssa-mock') : null;
  const listeners = new Set();
  if (bc) bc.onmessage = () => listeners.forEach(f => f());
  addEventListener('storage', e => { if (e.key === KEY) listeners.forEach(f => f()); });
  const as = new URLSearchParams(location.search).get('as');
  let uid = as ? 'u-' + as.toLowerCase() : sessionStorage.getItem('ssa-mock-uid');
  const member = (db, c) => db.players.some(p => p.circle_id === c && p.user_id === uid);
  const nextSeat = (db, c, s) => { const seats = db.players.filter(p => p.circle_id === c).map(p => p.seat).sort((a, b) => a - b); return seats.find(x => x > s) ?? seats[0]; };
  const opened = st => Date.now() > new Date(st.turn_started_at).getTime() + st.window_minutes * 60000;
  const canSee = (db, sec) => {
    const st = db.stories.find(x => x.id === sec.story_id), me = db.players.find(p => p.circle_id === st.circle_id && p.user_id === uid);
    if (!me) return false; if ((db.blocks || []).some(b => b.by === uid && b.who === sec.user_id)) return false;
    if (st.mode === 'collective' || st.status === 'ended' || sec.user_id === uid || sec.kind === 'gone') return true;
    const lastVoice = Math.max(...db.sections.filter(x => x.story_id === st.id && x.kind === 'voice').map(x => x.n));
    const grace = me.seat === st.skipped_seat && st.skipped_at && Date.now() < new Date(st.skipped_at).getTime() + 600000;
    return sec.n === lastVoice && (me.seat === st.turn_seat || grace);
  };
  const code16 = () => [0, 0].map(() => Math.random().toString(16).slice(2, 10).padEnd(8, '0')).join('');
  const nowIso = () => new Date().toISOString();
  return {
    async init() { const db = load(); db.people ||= {}; if (as && uid && !db.people[uid]) { db.people[uid] = {user_id: uid, name: as, ai_ok: true, voice_ok: true, email_turns: true}; localStorage.setItem(KEY, JSON.stringify(db)); } if (uid && !db.people[uid]) uid = null; return uid; },
    async signUp(email, pw, name) { const db = load(); db.people ||= {}; uid = 'u-' + email.toLowerCase(); if (db.people[uid]) { uid = null; throw new Error('User already registered'); } db.people[uid] = {user_id: uid, name, email, pw: pw.length, ai_ok: null, email_turns: true}; sessionStorage.setItem('ssa-mock-uid', uid); save(db); },
    async signIn(email) { const db = load(); const u = 'u-' + email.toLowerCase(); if (!db.people?.[u]) throw new Error('Invalid login credentials'); uid = u; sessionStorage.setItem('ssa-mock-uid', uid); },
    async signOut() { uid = null; sessionStorage.removeItem('ssa-mock-uid'); }, async forgot() {}, async setPassword() {},
    async profile() { return load().people[uid] || null; },
    async saveProfile(o) { const db = load(); const p = db.people[uid]; if (o.name) { p.name = o.name; db.players.forEach(x => { if (x.user_id === uid) x.name = o.name; }); } if (o.ai_ok != null) p.ai_ok = o.ai_ok; if (o.email_turns != null) p.email_turns = o.email_turns; save(db); return p; },
    async saveAi(voice, words) { const db = load(); const p = db.people[uid]; if (voice != null) p.voice_ok = voice; if (words != null) p.ai_ok = words; save(db); return p; },
    async saveDevice() {}, async deleteAccount() { const db = load(); db.sections.forEach(x => { if (x.user_id === uid) Object.assign(x, {kind: 'gone', name: null, transcript: null, audio_path: null, user_id: null}); }); db.players = db.players.filter(p => p.user_id !== uid); delete db.people[uid]; uid = null; sessionStorage.removeItem('ssa-mock-uid'); save(db); },
    async myBlocks() { const db = load(); return (db.blocks || []).filter(b => b.by === uid).map(b => ({user_id: b.who, name: db.people[b.who]?.name})); },
    async block(who, on) { const db = load(); db.blocks = (db.blocks || []).filter(b => !(b.by === uid && b.who === who)); if (on) db.blocks.push({by: uid, who}); save(db); },
    async report(reason, o) { const db = load(); (db.reports ||= []).push({id: id(), source: 'person', reason, reporter: db.people[uid].name, story_id: o.story || db.sections.find(x => x.id === o.section)?.story_id, section_id: o.section, about_user: o.user || db.sections.find(x => x.id === o.section)?.user_id}); save(db); },
    async reportShared(token, reason) { const db = load(); (db.reports ||= []).push({id: id(), source: 'listener', reason, story_id: db.shares.find(x => x.token === token)?.story_id}); save(db); },
    async amAdmin() { return as === 'Mark'; },
    async admin() { const db = load(); return {reports: (db.reports || []).map(r => { const s = db.stories.find(x => x.id === r.story_id), c = s && db.circles.find(x => x.id === s.circle_id), x = db.sections.find(x => x.id === r.section_id); return {...r, title: s?.title, taken_down: s?.taken_down, circle: c?.name, about: db.people[r.about_user]?.name, transcript: x?.transcript, audio_path: x?.audio_path, kind: x?.kind}; }), people: Object.values(db.people).map(p => ({...p, admin: p.name === 'Mark', parts: db.sections.filter(x => x.user_id === p.user_id).length, circles: db.players.filter(y => y.user_id === p.user_id).map(y => db.circles.find(c => c.id === y.circle_id))})), counts: {people: Object.keys(db.people).length, circles: db.circles.length, stories: db.stories.length, parts: db.sections.length}}; },
    async adminBanish(u, on) { const db = load(); db.people[u].banned_at = on ? nowIso() : null; if (on) db.players = db.players.filter(p => p.user_id !== u); save(db); },
    async adminStory(sid, down) { const db = load(); db.stories.find(x => x.id === sid).taken_down = down; save(db); },
    async adminPart(x) { const db = load(); Object.assign(db.sections.find(s => s.id === x), {kind: 'gone', transcript: null, audio_path: null, name: null}); save(db); },
    async adminResolve(x) { const db = load(); db.reports = db.reports.filter(r => r.id !== x); save(db); },
    async invite(c) { return load().circles.find(x => x.id === c)?.invite_code; },
    async resetInvite(c) { const db = load(); const x = db.circles.find(x => x.id === c); x.invite_code = code16(); save(db); return x.invite_code; },
    async deleteCircle(c) { const db = load(); db.circles = db.circles.filter(x => x.id !== c); db.players = db.players.filter(p => p.circle_id !== c); db.stories = db.stories.filter(x => x.circle_id !== c); save(db); },
    async leaveCircle(c) { const db = load(); db.players = db.players.filter(p => !(p.circle_id === c && p.user_id === uid)); save(db); },
    async removePlayer(c, u) { const db = load(); db.players = db.players.filter(p => !(p.circle_id === c && p.user_id === u)); save(db); },
    async wake(sid) { const db = load(); const st = db.stories.find(x => x.id === sid); Object.assign(st, {turn_seat: db.players.find(p => p.circle_id === st.circle_id && p.user_id === uid).seat, turn_started_at: nowIso(), idle_passes: 0}); save(db); },
    async shareToken(sid) { return (load().shares || []).find(x => x.story_id === sid) || null; },
    async shareStory(sid) { const db = load(); db.shares ||= []; let x = db.shares.find(x => x.story_id === sid); if (!x) { x = {story_id: sid, token: code16() + code16(), shared_by: uid}; db.shares.push(x); save(db); } return x.token; },
    async unshareStory(sid) { const db = load(); db.shares = db.shares.filter(x => x.story_id !== sid); save(db); },
    async keepShare(t) { const db = load(); const x = (db.shares || []).find(x => x.token === t), st = db.stories.find(s => s.id === x?.story_id); if (!st || member(db, st.circle_id) || (db.kept || []).some(k => k.by === uid && k.story_id === st.id)) return; (db.kept ||= []).push({by: uid, story_id: st.id}); save(db); },
    async dropShare(sid) { const db = load(); db.kept = (db.kept || []).filter(k => !(k.by === uid && k.story_id === sid)); save(db); },
    async sharedWithMe() { const db = load(); return (db.kept || []).filter(k => k.by === uid).map(k => ({...db.stories.find(s => s.id === k.story_id), token: (db.shares || []).find(x => x.story_id === k.story_id)?.token})).filter(x => x.token); },
    async listen(t) { const db = load(); const x = (db.shares || []).find(x => x.token === t), st = x && db.stories.find(s => s.id === x.story_id); return st ? {story: st, sections: db.sections.filter(s => s.story_id === st.id).map(s => ({...s, user_id: undefined, url: db.audio[s.audio_path]}))} : null; },
    uid: () => uid,
    async myCircles() { const db = load(); return db.circles.filter(c => member(db, c.id)).reverse(); },
    async circle(cid) { const db = load(); return member(db, cid) ? db.circles.find(c => c.id === cid) : null; },
    async players(cid) { const db = load(); return member(db, cid) ? db.players.filter(p => p.circle_id === cid).sort((a, b) => a.seat - b.seat) : []; },
    async stories(cid) { const db = load(); return member(db, cid) ? db.stories.filter(s => s.circle_id === cid).reverse() : []; },
    async allMyStories() { const db = load(); return db.stories.filter(s => member(db, s.circle_id)); },
    async story(sid) { const db = load(); const s = db.stories.find(x => x.id === sid); return s && !s.taken_down && member(db, s.circle_id) ? s : null; },
    async finished() { const db = load(); return db.stories.filter(s => s.status === 'ended' && !s.taken_down && member(db, s.circle_id)).reverse(); },
    async skipTurn(sid) { const db = load(); const st = db.stories.find(x => x.id === sid); const seats = db.players.filter(p => p.circle_id === st.circle_id).map(p => p.seat).sort((a, b) => a - b); if (seats.length < 2) throw new Error('There’s no one else to pass it to yet'); st.turn_seat = seats.find(x => x > st.turn_seat) ?? seats[0]; st.turn_started_at = nowIso(); st.skipped_seat = null; st.skipped_at = null; save(db); },
    async setHidden(sid, on) { const db = load(); const st = db.stories.find(x => x.id === sid); if (st.created_by !== uid) throw new Error('Only the person who started it can hide it'); st.archive_hidden = !!on; save(db); },
    async sections(sid) { const db = load(); return db.sections.filter(x => x.story_id === sid && canSee(db, x)).sort((a, b) => a.n - b.n); },
    async createCircle(name) { const db = load(), player = db.people[uid].name; const c = {id: id(), name, invite_code: code16(), created_by: uid, created_at: nowIso()}; db.circles.push(c); db.players.push({circle_id: c.id, user_id: uid, name: player, color: COLORS[0], seat: 0}); save(db); return c; },
    async invitePreview(code, story) { const db = load(); const c = db.circles.find(x => x.invite_code === code.toLowerCase()); if (!c) return null; const st = db.stories.find(x => x.id === story && x.circle_id === c.id); return {circle: c.name, voices: db.players.filter(p => p.circle_id === c.id).sort((a, b) => a.seat - b.seat).map(p => p.name), story: st ? st.title : null, story_open: st ? st.status === 'open' : null, sections: st ? st.turn_count : null}; },
    async joinCircle(code) {
      const db = load(), player = db.people[uid].name; const c = db.circles.find(x => x.invite_code === code.toLowerCase()); if (!c) throw new Error('No circle with that invite');
      const ex = db.players.find(p => p.circle_id === c.id && p.user_id === uid);
      if (ex) ex.name = player; else { const s = Math.max(-1, ...db.players.filter(p => p.circle_id === c.id).map(p => p.seat)) + 1; db.players.push({circle_id: c.id, user_id: uid, name: player, color: COLORS[s % 8], seat: s});
        db.stories.filter(st => st.circle_id === c.id && st.status === 'open' && st.turn_count > 0).forEach(st => { const last = db.sections.filter(x => x.story_id === st.id).sort((a, b) => b.n - a.n)[0]; if (last && last.seat === st.turn_seat) Object.assign(st, {turn_seat: s, turn_started_at: nowIso()}); }); }
      save(db); return c.id;
    },
    async startStory(o) {
      const db = load(); const me = db.players.find(p => p.circle_id === o.circle && p.user_id === uid); if (!me) throw new Error('Not in this circle');
      const st = {id: id(), circle_id: o.circle, title: o.title, prompt: o.prompt || null, mode: o.mode, window_minutes: o.window, min_sec: 30, max_sec: 90, max_turns: o.maxTurns || null, status: 'open', turn_seat: me.seat, turn_started_at: nowIso(), turn_count: 0, created_by: uid, created_at: nowIso(), updated_at: nowIso()};
      db.stories.push(st); save(db); return st;
    },
    async submit(sid, path, duration, transcript, segments) {
      const db = load(); const st = db.stories.find(x => x.id === sid); if (!st) throw new Error('Story not found');
      if (st.status !== 'open') throw new Error('This story has ended');
      const me = db.players.find(p => p.circle_id === st.circle_id && p.user_id === uid); if (!me) throw new Error('Not in this circle');
      const late = me.seat === st.skipped_seat && st.skipped_at && Date.now() < new Date(st.skipped_at).getTime() + 600000;
      if (me.seat !== st.turn_seat && !late) throw new Error('Your turn has passed to the next person');
      if (!path && !/[?&]mock\b/.test(location.search)) throw new Error('Each part needs a recording');
      if (!path && !(transcript || '').trim()) throw new Error('Nothing to pass on');
      const sec = {id: id(), story_id: sid, n: st.turn_count + 1, user_id: uid, name: me.name, seat: me.seat, kind: 'voice', caught: false, audio_path: path, duration, transcript: (transcript || '').trim() || null, segments, created_at: nowIso()};
      db.sections.push(sec);
      Object.assign(st, {idle_passes: 0, skipped_seat: null, skipped_at: null, turn_seat: nextSeat(db, st.circle_id, me.seat), turn_started_at: nowIso(), turn_count: st.turn_count + 1, updated_at: nowIso(), status: st.max_turns && st.turn_count + 1 >= st.max_turns ? 'ended' : 'open'});
      save(db); return sec;
    },
    async tick(sid) {
      const db = load(); const st = db.stories.find(x => x.id === sid); if (!st || st.status !== 'open') return;
      if (db.players.filter(p => p.circle_id === st.circle_id).length < 2) return;
      if (!(st.window_minutes > 0)) return;   // no time limit
      if ((st.idle_passes || 0) >= db.players.filter(p => p.circle_id === st.circle_id).length) return;
      if (Date.now() > new Date(st.turn_started_at).getTime() + st.window_minutes * 60000) {   // time's up: it passes to the next person
        Object.assign(st, {idle_passes: (st.idle_passes || 0) + 1, skipped_seat: st.turn_seat, skipped_at: nowIso(), turn_seat: nextSeat(db, st.circle_id, st.turn_seat), turn_started_at: nowIso(), updated_at: nowIso()});
        save(db);
      }
    },
    async endStory(sid) { const db = load(); const st = db.stories.find(x => x.id === sid); if (st.created_by !== uid) throw new Error('Only the person who started it can end it'); st.status = 'ended'; save(db); },
    async updateTranscript(secId, text) { const db = load(); const s = db.sections.find(x => x.id === secId && x.user_id === uid); if (!s) throw new Error('Only your own section'); s.transcript = text.trim() || null; save(db); },
    async upload(path, blob) { const url = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); }); const db = load(); db.audio[path] = url; save(db); },
    async audioUrl(path) { return load().audio[path]; },
    // stand-in narrator: recurring longer words become threads; first and last sentences make the notes
    async narrate(sid) {
      await new Promise(r => setTimeout(r, 300)); const db = load(); const st = db.stories.find(x => x.id === sid); if (!st) return;
      const vs = db.sections.filter(x => x.story_id === sid && x.kind === 'voice' && x.transcript).sort((a, b) => a.n - b.n); if (!vs.length) return;
      const first = t => (String(t).match(/[^.!?]+[.!?]?/) || [''])[0].trim();
      const words = s => (s.transcript.toLowerCase().match(/[a-z’']{5,}/g) || []);
      const count = {}; vs.forEach(s => new Set(words(s)).forEach(w => count[w] = (count[w] || 0) + 1));
      const kinds = ['character', 'place', 'object', 'theme'], glyphs = ['person', 'mountain', 'key', 'star'];
      const threads = Object.entries(count).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([w], i) => ({label: w, kind: kinds[i % 4], terms: [w], glyph: glyphs[i % 4]}));
      const last = vs[vs.length - 1], lastW = [...new Set(words(last))].slice(0, 3).map((w, i) => ({label: w, kind: kinds[i % 4], terms: [w], glyph: glyphs[i % 4]}));
      vs.forEach(s => s.gist = first(s.transcript)); last.threads = lastW;
      if (st.mode === 'collective' || st.status === 'ended') { st.summary = vs.map(s => first(s.transcript)).slice(0, 3).join(' '); st.summary_prev = vs.length > 1 ? first(vs[vs.length - 2].transcript) : null; st.threads = threads; st.narrated_n = st.turn_count; }
      save(db);
    },
    async transcribe() { await new Promise(r => setTimeout(r, 600)); return {text: 'The river carried the town’s bells downstream, and we followed their ringing toward the wandering star.', segments: null}; },
    watch(_t, cb) { listeners.add(cb); return () => listeners.delete(cb); },
  };
};

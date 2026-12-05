// Amayadori Share — the hidden page of the Mac app.
// - presence: a PeerJS peer whose id comes from this Mac's secret, so only paired Quests can find it
// - pairing: a second peer whose id comes from the network's public address; a Quest on the same Wi-Fi
//   finds it, the Mac asks "許可しますか？" once, and hands over the secret
// - sharing: when a paired Quest says {connect}, the screen(s) are captured without any picker and
//   sent as calls to that Quest's peer (the lounge page answers them like the old share page's calls)
(function () {
  'use strict';
  const LS_K = 'amayadori.mac.k', LS_TWO = 'amayadori.mac.two';
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const sha = async t => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
  const hmac = async (key, msg) => {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg)));
  };
  const rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));
  let K = localStorage.getItem(LS_K);
  if (!/^[0-9a-f]{64}$/.test(K || '')) { K = rnd(32); localStorage.setItem(LS_K, K); }
  let two = localStorage.getItem(LS_TWO) !== '0';
  let host = 'Mac';

  const st = { server: 'connecting', sharing: false, to: '', perm: '', paired: 0, error: '' };
  function report() {
    let text;
    if (st.perm === 'denied') text = '画面収録の許可が必要です（システム設定）';
    else if (st.sharing) text = '共有中（' + (st.layout || 'そのまま') + '）：' + (st.to || 'Quest') + ' に画面を送っています';
    else if (st.server === 'open') text = '待機中：Quest で Mac の方を見て「Connect」を押してください';
    else if (st.server === 'down') text = '中継サーバーにつながりません。つなぎ直しています…';
    else text = '準備中…';
    if (st.error && !st.sharing) text = st.error;
    window.api && window.api.status({ text, sharing: st.sharing, two, perm: st.perm });
  }

  /* ---------- presence: paired Quests connect here ---------- */
  let pres = null, presRetry = null, shareConn = null, streams = [], calls = [];
  const conns = new Set();
  async function presStart() {
    clearTimeout(presRetry);
    if (pres && !pres.destroyed) return;
    const id = 'amayadori-mac-' + (await sha(K)).slice(0, 24);
    const p = new Peer(id, { debug: 0 }); pres = p;
    p.on('open', () => { st.server = 'open'; st.error = ''; report(); });
    p.on('connection', conn => {
      const nonce = rnd(16); let ok = false;
      conn.on('open', () => conn.send({ challenge: nonce, name: host }));
      conn.on('data', async d => {
        if (!d || typeof d !== 'object') return;
        if (d.auth && !ok) {
          ok = String(d.auth) === await hmac(K, 'vr:' + nonce);
          if (!ok) { try { conn.close(); } catch (e) { } return; }
          conn.label2 = String(d.name || 'Quest').slice(0, 30); conns.add(conn);
          conn.send({ ready: true, name: host, sharing: shareConn === conn && st.sharing });
          return;
        }
        if (!ok) return;
        if (d.connect) startShare(conn, String(d.mode || 'mirror'), Number(d.scale) || 1);
        else if (d.stop) stopShare();
        else if (d.ping) conn.send({ pong: true });
      });
      conn.on('close', () => { conns.delete(conn); if (shareConn === conn) stopShare(true); });
      conn.on('error', () => { });
    });
    p.on('disconnected', () => { st.server = 'down'; report(); setTimeout(() => { if (!p.destroyed && p.disconnected) try { p.reconnect(); } catch (e) { } }, 2500); });
    p.on('error', e => {
      const t = e && e.type;
      if (t === 'unavailable-id' || t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') {
        st.server = 'down'; report(); try { p.destroy(); } catch (x) { } pres = null; presRetry = setTimeout(presStart, t === 'unavailable-id' ? 6000 : 8000);
      }
    });
  }

  /* ---------- sharing ---------- */
  const boost = (pc, rate) => {
    try {
      for (const s of pc.getSenders()) {
        if (!s.track || s.track.kind !== 'video') continue;
        const q = s.getParameters(); q.encodings = q.encodings && q.encodings.length ? q.encodings : [{}];
        q.encodings[0].maxBitrate = rate || 10e6; q.degradationPreference = 'maintain-resolution'; s.setParameters(q).catch(() => { });
      }
    } catch (e) { }
  };
  // 'mirror': the Mac's own screens. The others make virtual screens first (see vdisplay.m), like Vision Pro.
  const LAYOUTS = { ultra: [[5120, 1440]], dual: [[1920, 1080], [1920, 1080]], triple: [[1920, 1080], [1920, 1080], [1920, 1080]] };
  const LNAME = { mirror: 'そのまま', ultra: 'ウルトラワイド', dual: '2画面', triple: '3画面' };
  // the wide screen's text size: the picture sent is always 5120x1440; larger text = Retina screen that looks smaller
  const ULTRA = { 1: { size: [5120, 1440], name: '文字 小' }, 1.5: { size: [3840, 1080, 2], name: '文字 中' }, 2: { size: [2560, 720, 2], name: '文字 大' } };
  async function capture(src, w, h) {
    const s = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: src.id, maxWidth: Math.max(2560, w || 0), maxHeight: Math.max(1600, h || 0), maxFrameRate: 30 } }
    });
    const tr = s.getVideoTracks()[0]; try { tr.contentHint = 'text'; } catch (e) { }
    return s;
  }
  let sharing = 0; // bumps on every start/stop so a slow start can tell it was cancelled
  let layout = 'mirror';
  async function startShare(conn, mode, scale) {
    const my = ++sharing;
    stopStreams();
    if (!LAYOUTS[mode]) mode = 'mirror';
    shareConn = conn; st.to = conn.label2 || 'Quest';
    let list = [];
    try { list = await window.api.sources(); } catch (e) { list = []; }
    if (my !== sharing) return;
    if (!list.length) { st.perm = 'denied'; report(); try { conn.send({ fail: 'perm' }); } catch (e) { } return; }
    st.perm = 'granted';
    let picks = list.slice(0, two ? 2 : 1).map(s => ({ src: s, w: 0, h: 0 }));
    if (mode !== 'mirror') {
      const U = ULTRA[scale] || ULTRA[1];
      const sizes = mode === 'ultra' ? [U.size] : LAYOUTS[mode];
      const r = await window.api.vdisplays(sizes).catch(() => ({ error: 'ipc' }));
      if (my !== sharing) { window.api.vdisplaysStop(); return; }
      let ok = false;
      if (r && r.ids) {
        for (let t = 0; t < 40 && !ok; t++) { // wait until the new screens can be captured
          list = await window.api.sources().catch(() => []);
          ok = r.ids.every(id => list.some(s => s.display === id));
          if (!ok) await new Promise(z => setTimeout(z, 250));
        }
      }
      if (my !== sharing) { window.api.vdisplaysStop(); return; }
      if (ok) picks = r.ids.map((id, i) => ({ src: list.find(s => s.display === id), w: mode === 'ultra' ? 5120 : sizes[i][0], h: mode === 'ultra' ? 1440 : sizes[i][1] })); // (a Retina wide screen is captured scaled to 5120x1440)
      else { window.api.vdisplaysStop(); try { conn.send({ fail: 'vdisplay', msg: (r && r.error) || 'sources' }); } catch (e) { } mode = 'mirror'; }
    }
    layout = mode;
    const got = [];
    for (const p of picks) {
      try { got.push(await capture(p.src, p.w, p.h)); } catch (e) { if (!got.length) { report(); try { conn.send({ fail: 'capture', msg: String(e && e.message || e) }); } catch (x) { } window.api.vdisplaysStop(); return; } }
    }
    if (my !== sharing) { got.forEach(s => s.getTracks().forEach(t => t.stop())); window.api.vdisplaysStop(); return; }
    streams = got;
    const rate = mode === 'ultra' ? 32e6 : mode === 'triple' ? 14e6 : mode === 'dual' ? 18e6 : 20e6;
    streams.forEach((s, i) => {
      const call = pres.call(conn.peer, s, { metadata: { slot: i, layout: mode, n: streams.length } });
      calls.push(call);
      const pc = call.peerConnection;
      if (pc) pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'connected') boost(pc, rate); });
      s.getVideoTracks()[0].addEventListener('ended', () => { if (streams.includes(s)) stopShare(); });
    });
    st.sharing = true; st.layout = LNAME[mode] + (mode === 'ultra' ? '・' + (ULTRA[scale] || ULTRA[1]).name : ''); st.error = ''; report();
    try { conn.send({ sharing: true, screens: streams.length, layout: mode }); } catch (e) { }
  }
  function stopStreams() {
    for (const c of calls) try { c.close(); } catch (e) { }
    calls = [];
    for (const s of streams) s.getTracks().forEach(t => t.stop());
    streams = [];
    if (layout !== 'mirror') { layout = 'mirror'; try { window.api.vdisplaysStop(); } catch (e) { } }
  }
  function stopShare(gone) {
    sharing++;
    const c = shareConn; shareConn = null;
    if (c && !gone) try { c.send({ bye: true }); } catch (e) { }
    stopStreams(); st.sharing = false; report();
  }

  /* ---------- pairing on the same network ---------- */
  // the public IPv4 address as a STUN server sees it: the same for every device behind this Wi-Fi's router
  function publicIP() {
    return new Promise(res => {
      let done = false, pc;
      const fin = v => { if (done) return; done = true; try { pc.close(); } catch (e) { } res(v); };
      try {
        pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] });
        pc.createDataChannel('ip');
        pc.onicecandidate = e => {
          if (!e.candidate) { fin(null); return; }
          const m = / (\d{1,3}(?:\.\d{1,3}){3}) \d+ typ srflx/.exec(e.candidate.candidate);
          if (m) fin(m[1]);
        };
        pc.createOffer().then(o => pc.setLocalDescription(o)).catch(() => fin(null));
      } catch (e) { fin(null); }
      setTimeout(() => fin(null), 6000);
    });
  }
  let pair = null, pairIP = null, asking = false;
  async function pairCheck() {
    const ip = await publicIP();
    if (!ip) return;
    if (ip === pairIP && pair && !pair.destroyed) return;
    pairIP = ip;
    if (pair) try { pair.destroy(); } catch (e) { }
    const id = 'amayadori-pair-' + (await sha('amayadori-lan:' + ip)).slice(0, 20);
    const p = new Peer(id, { debug: 0 }); pair = p;
    p.on('connection', conn => {
      conn.on('data', async d => {
        if (!d || !d.pair || asking) return;
        asking = true;
        let ok = false;
        try { ok = await window.api.askPair(String(d.name || 'Quest').slice(0, 30)); } catch (e) { ok = false; }
        asking = false;
        try { conn.send(ok ? { pairOk: K, name: host } : { pairNo: true }); } catch (e) { }
        setTimeout(() => { try { conn.close(); } catch (e) { } }, 1500);
      });
      conn.on('error', () => { });
    });
    p.on('disconnected', () => setTimeout(() => { if (!p.destroyed && p.disconnected) try { p.reconnect(); } catch (e) { } }, 3000));
    p.on('error', e => { const t = e && e.type; if (t === 'unavailable-id' || t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') { try { p.destroy(); } catch (x) { } if (pair === p) { pair = null; pairIP = null; } } });
  }

  /* ---------- commands from the menu bar ---------- */
  window.api && window.api.onCommand(c => {
    if (c === 'stop') stopShare();
    else if (c === 'two-on' || c === 'two-off') { two = c === 'two-on'; localStorage.setItem(LS_TWO, two ? '1' : '0'); report(); }
    else if (c === 'unpair') {
      stopShare();
      for (const x of conns) try { x.close(); } catch (e) { }
      conns.clear();
      K = rnd(32); localStorage.setItem(LS_K, K);
      if (pres) try { pres.destroy(); } catch (e) { }
      pres = null; st.server = 'connecting'; report(); presStart();
    }
  });

  (async () => {
    try { const i = await window.api.info(); host = (i.host || 'Mac').replace(/\.local$/, ''); } catch (e) { }
    report();
    if (!window.Peer) { st.error = '接続の仕組みを読み込めませんでした'; report(); return; }
    presStart();
    pairCheck(); setInterval(pairCheck, 90000);
    // the window never sleeps; still, if the relay dropped us silently, come back
    setInterval(() => { if (!pres || pres.destroyed) presStart(); }, 15000);
  })();
  window.__amaShare = { st, get K() { return K; }, startShare, stopShare }; // for tests
})();

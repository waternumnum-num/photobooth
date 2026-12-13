(() => {
  'use strict';

  const C = window.CONFIG;
  // หน้าแรก: ภาพพื้นหลังจาก Drive (ตั้งผ่าน config.json: homeBackground ฯลฯ)
  C.home = Object.assign({ background: '', textColor: '', overlay: '', showTitle: true, buttonPosition: 'center', buttonBottom: null, buttonScale: 1, buttonText: 'เริ่ม', buttonColor: '', buttonTextColor: '' }, C.home || {});
  const ABORT = Symbol('abort');
  const FONT = "'Prompt','Leelawadee UI','Noto Sans Thai',Tahoma,sans-serif";
  const W = C.photo.outW, H = C.photo.outH;
  const DEMO = !C.apiUrl || /YOUR_|XXXX/i.test(C.apiUrl);

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  const el = {
    cam: $('#cam'), stage: $('#stage'), wish: $('#wish-canvas'),
    countdown: $('#countdown'), wishCountdown: $('#wish-countdown'), flash: $('#flash'),
    ready: $('#btn-ready'), wishReady: $('#btn-wish-ready'), wishStop: $('#btn-wish-stop'),
    uploading: $('#uploading'), popup: $('#popup'), modal: $('#modal'),
  };
  const stageCtx = el.stage.getContext('2d');
  const wishCtx = el.wish.getContext('2d');

  const state = {
    session: 0, screen: 'home', busy: false, lastActivity: Date.now(),
    themeId: null, shots: [], liveIndex: -1, finalCanvas: null,
    cam: null, recorder: null, recTimer: null, modalResolve: null,
  };

  /* ---------------------------------------------------------
     ตัวช่วยทั่วไป
  --------------------------------------------------------- */
  const sleep = (ms, sess) => new Promise((res, rej) =>
    setTimeout(() => (sess === state.session ? res() : rej(ABORT)), ms));

  const curTheme = () => C.themes.find((t) => t.id === state.themeId) || null;

  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r || 0, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // วาดวิดีโอแบบ "cover" ลงกรอบ (ผู้เรียกต้อง clip เอง) รองรับกระจกและการหมุนกล้อง
  function drawCover(ctx, src, vw, vh, x, y, w, h, mirror, rot) {
    const swap = rot === 90 || rot === 270 || rot === -90;
    const ew = swap ? vh : vw, eh = swap ? vw : vh;
    const s = Math.max(w / ew, h / eh);
    ctx.save();
    ctx.translate(x + w / 2, y + h / 2);
    if (mirror) ctx.scale(-1, 1);
    if (rot) ctx.rotate((rot * Math.PI) / 180);
    ctx.drawImage(src, (-vw * s) / 2, (-vh * s) / 2, vw * s, vh * s);
    ctx.restore();
  }

  function fitText(ctx, text, weight, size, maxW) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    while (ctx.measureText(text).width > maxW && size > 24) {
      size -= 4;
      ctx.font = `${weight} ${size}px ${FONT}`;
    }
  }

  const canvasToBlob = (cv, type, q) => new Promise((res, rej) =>
    cv.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), type, q));

  const blobToBase64 = (blob) => new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result).split(',')[1]);
    fr.onerror = () => rej(fr.error);
    fr.readAsDataURL(blob);
  });

  function saveLocal(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 15000);
  }

  function fname(prefix, ext) {
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    const rnd = Math.random().toString(36).slice(2, 8);
    return `${prefix}_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}_${rnd}.${ext}`;
  }

  /* ---------------------------------------------------------
     วาดกรอบรูป (ใช้ทั้งพรีวิว, thumbnail และไฟล์จริง)
  --------------------------------------------------------- */
  function paintBackground(ctx, th) {
    if (th.bg.length > 1) {
      const g = ctx.createLinearGradient(0, 0, W * 0.35, H);
      th.bg.forEach((c, i) => g.addColorStop(i / (th.bg.length - 1), c));
      ctx.fillStyle = g;
    } else ctx.fillStyle = th.bg[0];
    ctx.fillRect(0, 0, W, H);

    if (th.deco === 'dots') {
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      for (let y = 45; y < H; y += 90) for (let x = 45 + ((y / 90) % 2 ? 45 : 0); x < W; x += 90) {
        ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (th.deco === 'film') {
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (let y = 30; y < H; y += 70) {
        rr(ctx, 16, y, 24, 38, 6); ctx.fill();
        rr(ctx, W - 40, y, 24, 38, 6); ctx.fill();
      }
    }
    if (th.frame) {
      const f = th.frame;
      ctx.strokeStyle = f.color; ctx.lineWidth = f.width;
      rr(ctx, f.inset, f.inset, W - f.inset * 2, H - f.inset * 2, f.radius || 0);
      ctx.stroke();
    }
  }

  function paintCaption(ctx, th) {
    const bottom = Math.max(...th.slots.map((s) => s.y + s.h));
    const space = H - bottom;
    ctx.fillStyle = th.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitText(ctx, C.eventTitle || '', 700, 76, W - 200);
    ctx.fillText(C.eventTitle || '', W / 2, bottom + space * 0.42);
    fitText(ctx, C.eventSubtitle || '', 400, 40, W - 240);
    ctx.globalAlpha = 0.85;
    ctx.fillText(C.eventSubtitle || '', W / 2, bottom + space * 0.72);
    ctx.globalAlpha = 1;
  }

  // ภาพประกอบจาก Drive (เช่น ภาพบ่าวสาว) ที่โหลดแล้ว: { 'couple1.jpg': Image }
  const assetImgs = {};

  // วาดภาพลงกรอบสี่เหลี่ยม (มุมโค้ง/วงกลมได้) แบบ cover หรือ contain
  function drawFitted(ctx, img, o) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!iw || !ih) return;
    ctx.save();
    rr(ctx, o.x, o.y, o.w, o.h, o.radius || 0);
    ctx.clip();
    const sc = o.fit === 'contain' ? Math.min(o.w / iw, o.h / ih) : Math.max(o.w / iw, o.h / ih);
    const dw = iw * sc, dh = ih * sc;
    const fx = isNum(o.focusX) ? o.focusX : 0.5;   // 0..1 เลื่อนจุดโฟกัสเมื่อภาพถูกครอป
    const fy = isNum(o.focusY) ? o.focusY : 0.5;
    ctx.drawImage(img, o.x + (o.w - dw) * fx, o.y + (o.h - dh) * fy, dw, dh);
    ctx.restore();
    if (o.border && o.border.width) {
      ctx.strokeStyle = o.border.color; ctx.lineWidth = o.border.width;
      rr(ctx, o.x, o.y, o.w, o.h, o.radius || 0); ctx.stroke();
    }
  }

  // o = { shots: [canvas], liveIndex: number }
  function compose(ctx, th, scale, o) {
    o = o || {};
    const shots = o.shots || [];
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    paintBackground(ctx, th);

    (th.images || []).forEach((im) => {
      const img = assetImgs[im.name];
      if (img) drawFitted(ctx, img, im);
    });

    th.slots.forEach((s, i) => {
      ctx.save();
      rr(ctx, s.x, s.y, s.w, s.h, th.radius);
      ctx.clip();
      if (shots[i]) {
        ctx.drawImage(shots[i], s.x, s.y, s.w, s.h);
      } else if (o.liveIndex === i && el.cam.videoWidth > 0) {
        drawCover(ctx, el.cam, el.cam.videoWidth, el.cam.videoHeight, s.x, s.y, s.w, s.h,
          C.photo.mirrorPreview, C.camera.rotate);
      } else {
        ctx.fillStyle = th.placeholder;
        ctx.fillRect(s.x, s.y, s.w, s.h);
        if (th.slots.length > 1) {
          ctx.fillStyle = th.text; ctx.globalAlpha = 0.35;
          ctx.font = `700 ${Math.min(s.w, s.h) * 0.3}px ${FONT}`;
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(i + 1), s.x + s.w / 2, s.y + s.h / 2);
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
      if (th.slotBorder && th.slotBorder.width) {
        ctx.strokeStyle = th.slotBorder.color; ctx.lineWidth = th.slotBorder.width;
        rr(ctx, s.x, s.y, s.w, s.h, th.radius); ctx.stroke();
      }
    });

    paintCaption(ctx, th);
    if (th._overlay) ctx.drawImage(th._overlay, 0, 0, W, H);
    ctx.restore();
  }

  function loadOverlay(th) {
    return new Promise((res) => {
      if (!th.overlay) return res();
      const img = new Image();
      img.onload = () => { th._overlay = img; res(); };
      img.onerror = () => { th._overlay = null; res(); };
      img.src = th.overlay + '?v=' + Date.now();
    });
  }

  function buildLayoutGrid() {
    const grid = $('#layout-grid');
    grid.innerHTML = '';
    C.themes.forEach((th, i) => {
      const card = document.createElement('button');
      card.className = 'layout-card';
      card.dataset.id = th.id;
      const cv = document.createElement('canvas');
      cv.width = 300; cv.height = 450;
      compose(cv.getContext('2d'), th, 300 / W, { shots: [], liveIndex: -1 });
      const lbl = document.createElement('div');
      lbl.className = 'lbl'; lbl.textContent = `${i + 1}. ${th.name}`;
      const sub = document.createElement('div');
      sub.className = 'sub'; sub.textContent = `${th.slots.length} ภาพ`;
      card.append(cv, lbl, sub);
      if (th.id === state.themeId) card.classList.add('selected');
      card.addEventListener('click', () => {
        if (state.busy) return;
        state.themeId = th.id;
        $$('.layout-card').forEach((c) => c.classList.toggle('selected', c === card));
        $('#btn-layout-enter').disabled = false;
      });
      grid.appendChild(card);
    });
  }

  /* ---------------------------------------------------------
     สถานะ / หน้าจอ
  --------------------------------------------------------- */
  function show(name) {
    state.screen = name;
    $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
  }

  function hideModal() { el.modal.hidden = true; state.modalResolve = null; }

  function resetAll() {
    state.session++;
    state.busy = false;
    clearInterval(state.recTimer); state.recTimer = null;
    if (state.recorder && state.recorder.state !== 'inactive') { try { state.recorder.stop(); } catch (e) {} }
    state.recorder = null;
    stopCamera();
    state.themeId = null; state.shots = []; state.liveIndex = -1; state.finalCanvas = null;
    $$('.layout-card').forEach((c) => c.classList.remove('selected'));
    $('#btn-layout-enter').disabled = true;
    $('#qr-code').innerHTML = ''; $('#qr-preview').removeAttribute('src');
    el.ready.hidden = false; el.ready.disabled = true;
    el.wishReady.hidden = false; el.wishReady.disabled = true; el.wishStop.hidden = true;
    $('#rec-badge').hidden = true; $('#wish-bar').style.width = '0';
    $('#wish-timer').textContent = `0:00 / ${fmt(C.video.maxSec)}`;
    el.countdown.hidden = true; el.wishCountdown.hidden = true;
    el.uploading.hidden = true; el.popup.hidden = true;
    if (state.modalResolve) { const r = state.modalResolve; hideModal(); r('abort'); } else hideModal();
  }

  function goHome() { resetAll(); show('home'); }

  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  function modal({ title, text, buttons }) {
    return new Promise((resolve) => {
      $('#modal-title').textContent = title;
      $('#modal-text').textContent = text;
      const box = $('#modal-actions');
      box.innerHTML = '';
      buttons.forEach((b) => {
        const x = document.createElement('button');
        x.className = 'btn ' + (b.primary ? 'btn-primary' : 'btn-ghost');
        x.textContent = b.label;
        x.onclick = () => { hideModal(); resolve(b.value); };
        box.appendChild(x);
      });
      state.modalResolve = resolve;
      el.modal.hidden = false;
    });
  }

  async function fatal(msg) {
    await modal({ title: 'เกิดข้อผิดพลาด', text: msg, buttons: [{ label: 'ตกลง', value: 'ok', primary: true }] });
    goHome();
  }

  async function popup(text, ms, sess) {
    $('#popup-text').textContent = text;
    el.popup.hidden = false;
    try { await sleep(ms, sess); } finally { el.popup.hidden = true; }
  }

  async function runCountdown(box, n, sess) {
    for (let k = n; k >= 1; k--) {
      box.textContent = k; box.hidden = false;
      box.classList.remove('tick'); void box.offsetWidth; box.classList.add('tick');
      await sleep(1000, sess);
    }
    box.hidden = true;
  }

  function flash() {
    el.flash.classList.add('on');
    setTimeout(() => el.flash.classList.remove('on'), 120);
  }

  /* ---------------------------------------------------------
     กล้อง
  --------------------------------------------------------- */
  function stopCamera() {
    if (state.cam) state.cam.getTracks().forEach((t) => t.stop());
    state.cam = null;
    el.cam.srcObject = null;
  }

  async function startCamera(withAudio, sess) {
    stopCamera();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('เบราว์เซอร์นี้เปิดกล้องไม่ได้ (ต้องเปิดผ่าน http://localhost หรือ https)');
    }
    const cam = C.camera;
    const base = { width: { ideal: cam.width }, height: { ideal: cam.height }, frameRate: { ideal: cam.frameRate } };
    const open = async (video, micId) => {
      const audio = withAudio
        ? { echoCancellation: true, noiseSuppression: true, ...(micId ? { deviceId: { exact: micId } } : {}) }
        : false;
      try {
        return await navigator.mediaDevices.getUserMedia({ video, audio });
      } catch (err) {
        if (withAudio) {            // ไม่มีไมค์ → อัดแบบไม่มีเสียงแทน
          console.warn('ไม่พบไมค์/ไม่ได้รับสิทธิ์ไมค์', err);
          return await navigator.mediaDevices.getUserMedia({ video, audio: false });
        }
        throw err;
      }
    };
    let stream = await open(base);
    if (cam.deviceLabelHint || (withAudio && cam.micLabelHint)) {
      try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const find = (kind, hint) => hint
          ? devs.find((d) => d.kind === kind && d.label.toLowerCase().includes(hint.toLowerCase()))
          : null;
        const vm = find('videoinput', cam.deviceLabelHint);
        const am = withAudio ? find('audioinput', cam.micLabelHint) : null;
        const at = stream.getAudioTracks()[0];
        const needV = vm && vm.deviceId !== stream.getVideoTracks()[0].getSettings().deviceId;
        const needA = am && !(at && at.getSettings().deviceId === am.deviceId);
        if (needV || needA) {
          stream.getTracks().forEach((t) => t.stop());
          try {
            stream = await open(vm ? { ...base, deviceId: { exact: vm.deviceId } } : base, am && am.deviceId);
          } catch (e2) {
            console.warn('เปิดอุปกรณ์ตามชื่อไม่สำเร็จ ใช้อุปกรณ์เริ่มต้นแทน', e2);
            stream = await open(base);
          }
        }
      } catch (e) { console.warn('เลือกกล้อง/ไมค์ตามชื่อไม่สำเร็จ', e); }
    }
    if (sess !== state.session) { stream.getTracks().forEach((t) => t.stop()); throw ABORT; }
    state.cam = stream;
    el.cam.srcObject = stream;
    await el.cam.play();
    const t0 = Date.now();
    while (!el.cam.videoWidth && Date.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 50));
    if (sess !== state.session) { stopCamera(); throw ABORT; }
    if (!el.cam.videoWidth) throw new Error('กล้องไม่ส่งภาพ กรุณาตรวจสอบสายกล้อง');
  }

  /* ---------------------------------------------------------
     อัปโหลดไป Google Apps Script
  --------------------------------------------------------- */
  async function uploadOnce(blob, kind, filename) {
    if (DEMO) {
      console.warn('DEMO MODE: ไม่ได้อัปโหลดจริง (ยังไม่ได้ตั้งค่า apiUrl)');
      await new Promise((r) => setTimeout(r, 1500));
      return { ok: true, id: 'demo', url: 'https://example.com/demo/' + filename, downloadUrl: 'https://example.com/demo/' + filename };
    }
    const data = await blobToBase64(blob);
    const payload = JSON.stringify({
      token: C.token, kind, filename, mime: (blob.type || '').split(';')[0], data,
    });
    let lastErr;
    for (let a = 1; a <= C.upload.retries; a++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), C.upload.timeoutSec * 1000);
      try {
        // text/plain = simple request → ไม่ติด CORS preflight ของ Apps Script
        const res = await fetch(C.apiUrl, {
          method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: payload, signal: ctrl.signal,
        });
        const j = await res.json();
        if (j && j.ok) return j;
        throw new Error((j && j.error) || 'upload failed');
      } catch (err) {
        lastErr = err;
        console.warn(`อัปโหลดครั้งที่ ${a} ไม่สำเร็จ`, err);
        if (String(err && err.message).includes('unauthorized')) break;
        await new Promise((r) => setTimeout(r, 1000 * a));
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastErr;
  }

  // คืน object ผลลัพธ์ | null ถ้าผู้ใช้เลือก "ข้าม" | throw ABORT ถ้ากลับหน้าแรก
  async function uploadFlow(blob, kind, filename, sess) {
    if (C.upload.alsoSaveLocal) saveLocal(blob, filename);
    for (;;) {
      el.uploading.hidden = false;
      try {
        const r = await uploadOnce(blob, kind, filename);
        if (sess !== state.session) throw ABORT;
        el.uploading.hidden = true;
        return r;
      } catch (err) {
        el.uploading.hidden = true;
        if (err === ABORT || sess !== state.session) throw ABORT;
        console.error(err);
        const choice = await modal({
          title: 'บันทึกไม่สำเร็จ',
          text: 'กรุณาตรวจสอบสัญญาณอินเทอร์เน็ต แล้วกด "ลองใหม่"',
          buttons: [
            { label: 'ลองใหม่', value: 'retry', primary: true },
            { label: 'ข้าม (เก็บไว้ในเครื่อง)', value: 'skip' },
          ],
        });
        if (choice === 'abort' || sess !== state.session) throw ABORT;
        if (choice === 'skip') {
          if (C.upload.saveLocalOnFail && !C.upload.alsoSaveLocal) saveLocal(blob, filename);
          return null;
        }
      }
    }
  }

  /* ---------------------------------------------------------
     โหมดถ่ายรูป
  --------------------------------------------------------- */
  async function enterShoot() {
    const th = curTheme();
    if (!th) return;
    const sess = state.session;
    state.shots = []; state.liveIndex = 0; state.finalCanvas = null;
    $('#shoot-progress').textContent = `${th.slots.length} ภาพ`;
    el.ready.hidden = false; el.ready.disabled = true;
    show('shoot');
    try {
      await startCamera(false, sess);
      el.ready.disabled = false;
    } catch (e) {
      if (e !== ABORT) { console.error(e); fatal(e.message || 'ไม่สามารถเปิดกล้องได้'); }
    }
  }

  function captureShot(slot) {
    const cv = document.createElement('canvas');
    cv.width = slot.w; cv.height = slot.h;
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    drawCover(ctx, el.cam, el.cam.videoWidth, el.cam.videoHeight, 0, 0, slot.w, slot.h,
      C.photo.mirrorOutput, C.camera.rotate);
    return cv;
  }

  function renderFinal(th) {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    compose(cv.getContext('2d'), th, 1, { shots: state.shots, liveIndex: -1 });
    return cv;
  }

  async function startShoot() {
    if (state.busy) return;
    const th = curTheme();
    if (!th) return;
    state.busy = true;
    const sess = state.session;
    try {
      el.ready.hidden = true;
      state.shots = [];
      const n = th.slots.length;
      for (let i = 0; i < n; i++) {
        state.liveIndex = i;
        $('#shoot-progress').textContent = `ภาพที่ ${i + 1}/${n}`;
        await runCountdown(el.countdown, C.photo.countdownSec, sess);
        flash();
        state.shots.push(captureShot(th.slots[i]));
        state.liveIndex = -1;
        if (i < n - 1) await sleep(C.photo.pauseAfterShotMs, sess);
      }
      $('#shoot-progress').textContent = 'เรียบร้อย';
      stopCamera();
      const final = renderFinal(th);
      state.finalCanvas = final;
      const blob = await canvasToBlob(final, 'image/jpeg', C.photo.quality);
      const res = await uploadFlow(blob, 'photo', fname('photo', 'jpg'), sess);
      if (!res) {
        await popup('บันทึกไว้ในเครื่องแล้ว', 1800, sess);
        goHome();
        return;
      }
      await popup('บันทึกสำเร็จ', 1500, sess);
      const url = (C.qrTarget === 'download' && res.downloadUrl) ? res.downloadUrl : res.url;
      showQR(url);
    } catch (e) {
      if (e !== ABORT) { console.error(e); await fatal(e.message || 'เกิดข้อผิดพลาดระหว่างถ่ายภาพ'); }
    } finally {
      if (sess === state.session) state.busy = false;
    }
  }

  function showQR(url) {
    const box = $('#qr-code');
    box.innerHTML = '';
    if (typeof QRCode !== 'undefined') {
      new QRCode(box, { text: url, width: 420, height: 420, colorDark: '#000000', colorLight: '#ffffff',
        correctLevel: QRCode.CorrectLevel.M });
    } else {
      box.textContent = url;   // ไม่มีอินเทอร์เน็ตโหลดไลบรารี QR → แสดงลิงก์แทน
    }
    if (state.finalCanvas) $('#qr-preview').src = state.finalCanvas.toDataURL('image/jpeg', 0.8);
    show('qr');
  }

  /* ---------------------------------------------------------
     โหมดบันทึกคำอวยพร
  --------------------------------------------------------- */
  async function enterWish() {
    const sess = state.session;
    el.wishReady.hidden = false; el.wishReady.disabled = true; el.wishStop.hidden = true;
    $('#wish-timer').textContent = `0:00 / ${fmt(C.video.maxSec)}`;
    show('wish');
    try {
      await startCamera(true, sess);
      el.wishReady.disabled = false;
    } catch (e) {
      if (e !== ABORT) { console.error(e); fatal(e.message || 'ไม่สามารถเปิดกล้องได้'); }
    }
  }

  function pickMime() {
    const list = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4',
      'video/webm;codecs=h264,opus', 'video/webm;codecs=vp8,opus', 'video/webm',
    ];
    return list.find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
  }

  async function startRecord() {
    if (state.busy) return;
    state.busy = true;
    const sess = state.session;
    try {
      el.wishReady.hidden = true;
      if (C.video.countdownSec > 0) await runCountdown(el.wishCountdown, C.video.countdownSec, sess);

      const stream = el.wish.captureStream(C.video.fps);
      state.cam.getAudioTracks().forEach((t) => stream.addTrack(t));
      const mime = pickMime();
      const rec = new MediaRecorder(stream, {
        ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: C.video.bitsPerSecond,
      });
      const chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      const stopped = new Promise((res) => { rec.onstop = res; });
      state.recorder = rec;
      rec.start(1000);

      el.wishStop.hidden = false;
      $('#rec-badge').hidden = false;
      const t0 = performance.now();
      state.recTimer = setInterval(() => {
        const sec = (performance.now() - t0) / 1000;
        $('#wish-timer').textContent = `${fmt(sec)} / ${fmt(C.video.maxSec)}`;
        $('#wish-bar').style.width = Math.min(100, (sec / C.video.maxSec) * 100) + '%';
        if (sec >= C.video.maxSec && rec.state === 'recording') rec.stop();
      }, 100);

      await stopped;
      clearInterval(state.recTimer); state.recTimer = null;
      if (sess !== state.session) throw ABORT;       // กดกลับหน้าแรกระหว่างอัด → ทิ้งไฟล์

      el.wishStop.hidden = true; $('#rec-badge').hidden = true;
      stopCamera();
      const baseMime = (mime || 'video/webm').split(';')[0];
      const blob = new Blob(chunks, { type: baseMime });
      if (blob.size < 1000) throw new Error('บันทึกวิดีโอไม่สำเร็จ ลองใหม่อีกครั้ง');
      const ext = baseMime.includes('mp4') ? 'mp4' : 'webm';
      const res = await uploadFlow(blob, 'video', fname('wish', ext), sess);
      await popup(res ? 'บันทึกสำเร็จ' : 'บันทึกไว้ในเครื่องแล้ว', 1500, sess);
      show('thanks');
    } catch (e) {
      if (e !== ABORT) { console.error(e); await fatal(e.message || 'เกิดข้อผิดพลาดระหว่างบันทึกวิดีโอ'); }
    } finally {
      clearInterval(state.recTimer);
      if (sess === state.session) { state.busy = false; state.recorder = null; }
    }
  }

  function drawWish() {
    const cw = el.wish.width, ch = el.wish.height;
    const ctx = wishCtx;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, cw, ch);
    if (el.cam.videoWidth > 0 && state.cam) {
      drawCover(ctx, el.cam, el.cam.videoWidth, el.cam.videoHeight, 0, 0, cw, ch, false, C.camera.rotate);
    }
    const g = ctx.createLinearGradient(0, ch - 170, 0, ch);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = g; ctx.fillRect(0, ch - 170, cw, 170);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    fitText(ctx, C.eventTitle || '', 600, 36, cw - 80);
    ctx.fillText(C.eventTitle || '', cw / 2, ch - 55);
  }

  /* ---------------------------------------------------------
     ลูปวาด
  --------------------------------------------------------- */
  let lastDraw = 0;
  function loop(ts) {
    requestAnimationFrame(loop);
    if (ts - lastDraw < 30) return;      // ~30 fps
    lastDraw = ts;
    if (state.screen === 'shoot') {
      const th = curTheme();
      if (th) compose(stageCtx, th, C.photo.previewScale, { shots: state.shots, liveIndex: state.liveIndex });
    } else if (state.screen === 'wish') {
      drawWish();
    }
  }

  /* ---------------------------------------------------------
     ผูกปุ่ม + ระบบ kiosk
  --------------------------------------------------------- */
  /* ---------------------------------------------------------
     ดึงค่าตั้งค่า + กรอบ + ภาพประกอบ (เช่น ภาพบ่าวสาว) จาก Apps Script (Drive) พร้อมแคช
  --------------------------------------------------------- */
  async function apiGet(params, timeoutMs) {
    const url = C.apiUrl + (C.apiUrl.includes('?') ? '&' : '?') +
      new URLSearchParams({ token: C.token, ...params }).toString();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 20000);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      const j = await res.json();
      if (!j || !j.ok) throw new Error((j && j.error) || 'api error');
      return j;
    } finally { clearTimeout(timer); }
  }

  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const frameKey = (id) => 'https://photobooth.local/frame/' + id;

  function setBadge(text) {
    const b = $('#demo-badge');
    b.textContent = text;
    b.hidden = false;
  }

  // รับเฉพาะค่าที่ปลอดภัยจาก config.json ใน Drive (ไม่ยอมให้เปลี่ยนขนาดผืนผ้าใบ ฯลฯ)
  function applyRemoteConfig(rc) {
    if (!rc || typeof rc !== 'object') return;
    ['eventTitle', 'eventSubtitle'].forEach((k) => { if (typeof rc[k] === 'string') C[k] = rc[k]; });
    if (rc.qrTarget === 'view' || rc.qrTarget === 'download') C.qrTarget = rc.qrTarget;
    if (isNum(rc.idleTimeoutSec)) C.idleTimeoutSec = rc.idleTimeoutSec;
    // หน้าแรก: ชื่อไฟล์ภาพในโฟลเดอร์ Frames + ตัวเลือกการแสดงผล (กรองค่าให้เป็นสี/ข้อความปลอดภัยเท่านั้น)
    const safeCss = (v) => typeof v === 'string' && /^[#a-zA-Z0-9(),.%\s-]{1,60}$/.test(v);
    if (typeof rc.homeBackground === 'string' && rc.homeBackground && !/[\/\\]/.test(rc.homeBackground)) C.home.background = rc.homeBackground;
    if (safeCss(rc.homeTextColor)) C.home.textColor = rc.homeTextColor;
    if (safeCss(rc.homeOverlay)) C.home.overlay = rc.homeOverlay;
    if (typeof rc.homeShowTitle === 'boolean') C.home.showTitle = rc.homeShowTitle;
    if (isNum(rc.homeButtonBottom) && rc.homeButtonBottom >= 0 && rc.homeButtonBottom <= 90) C.home.buttonBottom = rc.homeButtonBottom;
    if (isNum(rc.homeButtonScale) && rc.homeButtonScale >= 0.4 && rc.homeButtonScale <= 1.6) C.home.buttonScale = rc.homeButtonScale;
    const safeBg = (v) => typeof v === 'string' && /^[#a-zA-Z0-9(),.%\s-]{1,120}$/.test(v);
    if (safeBg(rc.homeButtonColor)) C.home.buttonColor = rc.homeButtonColor;
    if (safeCss(rc.homeButtonTextColor)) C.home.buttonTextColor = rc.homeButtonTextColor;
    if (typeof rc.homeButtonText === 'string' && rc.homeButtonText.trim() && rc.homeButtonText.length <= 20) C.home.buttonText = rc.homeButtonText.trim();
    if (rc.homeButtonPosition === 'bottom' || rc.homeButtonPosition === 'center') C.home.buttonPosition = rc.homeButtonPosition;
    const allow = {
      photo: ['countdownSec', 'pauseAfterShotMs', 'quality', 'mirrorPreview', 'mirrorOutput'],
      video: ['maxSec', 'countdownSec'],
    };
    Object.keys(allow).forEach((g) => {
      if (rc[g] && typeof rc[g] === 'object') {
        allow[g].forEach((k) => { if (rc[g][k] !== undefined) C[g][k] = rc[g][k]; });
      }
    });
    if (rc.themes && typeof rc.themes === 'object') {
      C.themes.forEach((th) => {
        const o = rc.themes[String(th.id)];
        if (!o || typeof o !== 'object') return;
        const { slots, id, _overlay, overlay, images, ...rest } = o;
        Object.assign(th, rest);
        if (Array.isArray(images)) {
          th.images = images
            .filter((im) => im && typeof im.name === 'string' && isNum(im.x) && isNum(im.y) && isNum(im.w) && isNum(im.h))
            .slice(0, 8)
            .map((im) => ({
              name: im.name, x: im.x, y: im.y, w: im.w, h: im.h,
              fit: im.fit === 'contain' ? 'contain' : 'cover',
              radius: isNum(im.radius) ? im.radius : 0,
              focusX: im.focusX, focusY: im.focusY,
              border: im.border && isNum(im.border.width) && typeof im.border.color === 'string'
                ? { color: im.border.color, width: im.border.width } : null,
            }));
        }
        if (Array.isArray(slots) && slots.length &&
            slots.every((s) => s && isNum(s.x) && isNum(s.y) && isNum(s.w) && isNum(s.h))) {
          th.slots = slots;
        }
      });
    }
  }

  function imgFromBlob(blob) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('bad frame image'));
      img.src = URL.createObjectURL(blob);
    });
  }

  // ดึงภาพจาก Apps Script พร้อมแคช (Cache API) ใช้ที่แคชไว้เมื่อเวอร์ชันตรงหรือออฟไลน์
  // opt = { cacheUrl, verKey, meta, offline, params, label }
  async function loadCachedImage(opt) {
    let cache = null;
    try { cache = await caches.open('photobooth-frames'); } catch (e) {}
    const cachedV = Number(lsGet(opt.verKey) || 0);
    const fromCache = async () => {
      if (!cache) return null;
      const r = await cache.match(opt.cacheUrl).catch(() => null);
      return r ? r.blob() : null;
    };
    let blob = null;
    if (cachedV && (opt.offline || (opt.meta && opt.meta.v === cachedV))) blob = await fromCache();
    if (!blob && opt.meta && !opt.offline) {
      try {
        const j = await apiGet(opt.params, 60000);
        const mime = j.mime || 'image/png';
        blob = await (await fetch('data:' + mime + ';base64,' + j.data)).blob();
        if (cache) {
          await cache.put(opt.cacheUrl, new Response(blob, { headers: { 'Content-Type': mime } }));
          lsSet(opt.verKey, String(j.v));
        }
      } catch (e) {
        console.warn('โหลด', opt.label, 'ไม่สำเร็จ ใช้ที่แคชไว้ (ถ้ามี)', e);
        blob = await fromCache();
      }
    }
    if (!blob) return null;
    try { return await imgFromBlob(blob); } catch (e) { console.warn(e); return null; }
  }

  async function loadRemoteFrame(th, meta, offline) {
    const img = await loadCachedImage({
      cacheUrl: frameKey(th.id), verKey: 'pb_fv_' + th.id, meta, offline,
      params: { action: 'frame', n: th.id }, label: 'กรอบ ' + th.id,
    });
    if (img) th._overlay = img;
  }

  async function loadRemoteAsset(name, meta, offline) {
    const img = await loadCachedImage({
      cacheUrl: 'https://photobooth.local/asset/' + encodeURIComponent(name),
      verKey: 'pb_av_' + name, meta, offline,
      params: { action: 'asset', name }, label: 'ภาพ ' + name,
    });
    if (img) assetImgs[name] = img;
  }

  async function loadRemote() {
    if (DEMO) return;
    let data = null, offline = false;
    try {
      data = await apiGet({ action: 'config' }, 20000);
      lsSet('pb_remote', JSON.stringify({ config: data.config, frames: data.frames, assets: data.assets }));
    } catch (e) {
      console.warn('ดึงค่าตั้งค่าจาก Apps Script ไม่สำเร็จ ใช้ค่าที่แคชไว้', e);
      offline = true;
      try { data = JSON.parse(lsGet('pb_remote')); } catch (e2) { data = null; }
    }
    if (!data) { setBadge('เชื่อมต่อ Drive ไม่ได้: ใช้กรอบตัวอย่าง'); return; }
    applyRemoteConfig(data.config);
    const names = new Set();
    C.themes.forEach((th) => (th.images || []).forEach((im) => names.add(im.name)));
    if (C.home.background) names.add(C.home.background);
    const missing = [], failed = [];
    await Promise.all([
      ...C.themes.map((th) => loadRemoteFrame(th, data.frames && data.frames[String(th.id)], offline)),
      ...Array.from(names).map(async (n) => {
        const meta = data.assets && data.assets[n];
        if (!meta && !offline) { missing.push(n); return; }
        await loadRemoteAsset(n, meta, offline);
        if (!assetImgs[n] && !offline) failed.push(n);
      }),
    ]);
    if (offline) setBadge('ออฟไลน์: ใช้กรอบและค่าที่แคชไว้');
    else if (missing.length) setBadge('ไม่พบไฟล์ในโฟลเดอร์ Frames: ' + missing.join(', '));
    else if (failed.length) setBadge('โหลดภาพไม่สำเร็จ (ไฟล์ใหญ่เกิน 3MB หรือเสีย?): ' + failed.join(', '));
  }

  function applyHome() {
    const scr = $('#screen-home'), h = C.home;
    const img = h.background && assetImgs[h.background];
    if (img) {
      const layers = [];
      if (h.overlay) layers.push('linear-gradient(' + h.overlay + ',' + h.overlay + ')');
      layers.push('url("' + img.src + '")');
      scr.style.backgroundImage = layers.join(',');
    } else {
      scr.style.backgroundImage = '';
    }
    if (h.textColor) scr.style.setProperty('--home-ink', h.textColor);
    else scr.style.removeProperty('--home-ink');
    $('#screen-home .hero').hidden = h.showTitle === false;
    const bottomMode = h.buttonPosition === 'bottom' || h.buttonBottom !== null;
    scr.classList.toggle('pos-bottom', bottomMode);
    if (h.buttonBottom !== null) scr.style.setProperty('--btn-bottom', h.buttonBottom + 'vh'); else scr.style.removeProperty('--btn-bottom');
    scr.style.setProperty('--btn-scale', String(h.buttonScale));
    if (h.buttonColor) scr.style.setProperty('--btn-bg', h.buttonColor); else scr.style.removeProperty('--btn-bg');
    if (h.buttonTextColor) scr.style.setProperty('--btn-ink', h.buttonTextColor); else scr.style.removeProperty('--btn-ink');
    scr.classList.toggle('custom-btn', !!h.buttonColor);
    const hb = $('#btn-enter'); if (hb && !hb.disabled) hb.textContent = h.buttonText;
  }

  function bind(node, fn) {
    let last = 0;
    node.addEventListener('click', (ev) => {
      const now = Date.now();
      if (now - last < 450 || node.disabled) return;   // กันกดรัว
      last = now;
      fn(ev);
    });
  }

  function init() {
    $('#home-title').textContent = C.eventTitle || '';
    $('#home-sub').textContent = C.eventSubtitle || '';
    $('#demo-badge').hidden = !DEMO;

    el.stage.width = Math.round(W * C.photo.previewScale);
    el.stage.height = Math.round(H * C.photo.previewScale);
    el.wish.width = C.video.width;
    el.wish.height = C.video.height;
    $('#wish-timer').textContent = `0:00 / ${fmt(C.video.maxSec)}`;

    $$('[data-action="home"]').forEach((b) => bind(b, goHome));
    bind($('#btn-enter'), () => show('mode'));
    bind($('#btn-mode-photo'), () => { resetAll(); show('layout'); });
    bind($('#btn-mode-wish'), () => { resetAll(); enterWish(); });
    bind($('#btn-layout-enter'), enterShoot);
    bind(el.ready, startShoot);
    bind($('#btn-qr-done'), goHome);
    bind(el.wishReady, startRecord);
    bind(el.wishStop, () => { if (state.recorder && state.recorder.state === 'recording') state.recorder.stop(); });
    bind($('#btn-thanks-done'), goHome);

    // ไม่มีใครแตะ → กลับหน้าแรก
    ['pointerdown', 'touchstart', 'keydown'].forEach((ev) =>
      document.addEventListener(ev, () => { state.lastActivity = Date.now(); }, { passive: true, capture: true }));
    setInterval(() => {
      if (state.screen !== 'home' && !state.busy && Date.now() - state.lastActivity > C.idleTimeoutSec * 1000) goHome();
    }, 1000);

    // ปิดเมนูคลิกขวา / pinch-zoom / ลากเลือก
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('touchstart', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    document.addEventListener('dragstart', (e) => e.preventDefault());

    // กันหน้าจอดับ (ถ้าเบราว์เซอร์รองรับ)
    const wake = async () => { try { if (navigator.wakeLock) await navigator.wakeLock.request('screen'); } catch (e) {} };
    wake();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });

    show('home');
    requestAnimationFrame(loop);
  }

  async function boot() {
    await Promise.all(C.themes.map(loadOverlay));
    try {
      await Promise.race([
        Promise.all([document.fonts.load(`700 40px Prompt`), document.fonts.load(`400 40px Prompt`)]),
        new Promise((r) => setTimeout(r, 2000)),
      ]);
    } catch (e) {}
    buildLayoutGrid();
    init();
    if (DEMO) return;

    // ล็อกปุ่ม Enter จนกว่าจะโหลดกรอบ/ค่าจาก Drive เสร็จ (รอสูงสุด 25 วินาที)
    const btn = $('#btn-enter');
    btn.disabled = true; btn.textContent = 'กำลังโหลด...';
    const refresh = () => {
      $('#home-title').textContent = C.eventTitle || '';
      $('#home-sub').textContent = C.eventSubtitle || '';
      applyHome();
      buildLayoutGrid();
      btn.disabled = false; btn.textContent = C.home.buttonText;
    };
    const p = loadRemote().catch((e) => console.warn('loadRemote', e)).then(refresh);
    await Promise.race([p, new Promise((r) => setTimeout(r, 25000))]);
    btn.disabled = false; btn.textContent = C.home.buttonText;
  }

  boot();
})();

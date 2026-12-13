/* ==========================================================
   ตั้งค่า Photobooth — แก้เฉพาะไฟล์นี้
   ========================================================== */
(function () {
  // พิกัดช่องรูปบนผืนผ้าใบขนาด 1200 x 1800 (outW x outH)
  const ONE = [{ x: 100, y: 120, w: 1000, h: 1300 }];
  const FOUR = [
    { x: 60,  y: 120, w: 520, h: 680 },
    { x: 620, y: 120, w: 520, h: 680 },
    { x: 60,  y: 840, w: 520, h: 680 },
    { x: 620, y: 840, w: 520, h: 680 },
  ];

  window.CONFIG = {
    eventTitle: 'Our Special Day',            // ชื่องาน (พิมพ์ลงบนกรอบและหน้าแรก)
    eventSubtitle: 'Thank you for celebrating with us',

    // URL ของ Apps Script Web App (ลงท้าย /exec) — ถ้ายังไม่ตั้งจะเข้า DEMO MODE (ไม่อัปโหลดจริง)
    apiUrl: 'YOUR_SCRIPT_ID_URL',
    token: 'CHANGE_ME_TOKEN',                 // ต้องตรงกับ TOKEN ใน Code.gs

    camera: {
      width: 1920, height: 1080, frameRate: 30,   // ถ้า N250 กระตุก ให้ลดเป็น 1280x720
      deviceLabelHint: 'C922',                    // เลือกกล้องที่ชื่อมีข้อความนี้ (เว้นว่าง '' = กล้องเริ่มต้น)
      micLabelHint: 'C922',                       // เลือกไมค์ที่ชื่อมีข้อความนี้ (เว้นว่าง '' = ไมค์เริ่มต้น เช่น ไมค์โน้ตบุ๊ก)
      rotate: 0,                                  // 0 = วางกล้องแนวนอนปกติ | 90 หรือ 270 = หมุนกล้องตั้งแนวตั้ง
    },

    photo: {
      outW: 1200, outH: 1800,       // ขนาดภาพผลลัพธ์ (4x6 นิ้ว)
      previewScale: 0.5,            // ขนาดพรีวิวบนจอ (ลดถ้าเครื่องช้า)
      countdownSec: 5,              // นับถอยหลังก่อนถ่ายแต่ละภาพ
      pauseAfterShotMs: 1200,       // หน่วงหลังถ่ายแต่ละภาพ (กรอบ 4 ภาพ)
      quality: 0.92,                // คุณภาพ JPEG
      mirrorPreview: true,          // พรีวิวแบบกระจก (ใช้กับช่องถ่ายรูปเท่านั้น)
      mirrorOutput: false,          // ภาพที่บันทึก: false = ไม่กลับซ้ายขวา
    },

    video: {
      maxSec: 20,                   // ความยาวสูงสุดของคำอวยพร
      countdownSec: 0,              // นับถอยหลังก่อนอัด (0 = เริ่มทันทีเมื่อกด Ready)
      width: 720, height: 1280,     // ขนาดวิดีโอ (แนวตั้ง 9:16)
      fps: 30,
      bitsPerSecond: 3000000,       // ~3 Mbps → 20 วินาที ≈ 7.5MB
    },

    qrTarget: 'view',               // 'view' = หน้าดูรูปใน Drive | 'download' = ลิงก์ดาวน์โหลดตรง
    idleTimeoutSec: 90,             // ไม่มีใครแตะกี่วินาทีให้กลับหน้าแรก

    upload: {
      retries: 4,                   // ลองส่งซ้ำอัตโนมัติ
      timeoutSec: 120,
      saveLocalOnFail: true,        // ส่งไม่สำเร็จแล้วกด "ข้าม" → ดาวน์โหลดไฟล์เก็บในเครื่อง
      alsoSaveLocal: false,         // true = สำรองลงเครื่องทุกไฟล์ (ไปที่โฟลเดอร์ Downloads)
    },

    /* กรอบ 6 แบบ: 1-3 = 1 ภาพ, 4-6 = 4 ภาพ
       ใช้กรอบของคุณเอง: ใส่ overlay เป็น PNG โปร่งใส 1200x1800 เช่น 'frames/frame1.png'
       (ถ้าไม่มีไฟล์ จะใช้กรอบที่วาดด้วยโค้ดแทนอัตโนมัติ) */
    /*themes: [
      { id: 1, name: 'Classic', slots: ONE, bg: ['#ffffff'], text: '#222222', placeholder: '#e9edf3',
        radius: 24, slotBorder: { color: '#222222', width: 6 },
        frame: { inset: 36, width: 4, color: '#222222', radius: 10 }, overlay: 'frames/frame1.png' },
      { id: 2, name: 'Blush', slots: ONE, bg: ['#ffe3ec', '#ffbfd3'], text: '#8a2a4d', placeholder: 'rgba(255,255,255,.6)',
        radius: 70, slotBorder: { color: '#ffffff', width: 16 }, deco: 'dots', overlay: 'frames/frame2.png' },
      { id: 3, name: 'Midnight Gold', slots: ONE, bg: ['#0f1b3d', '#1d3170'], text: '#f3d58a', placeholder: 'rgba(255,255,255,.12)',
        radius: 12, slotBorder: { color: '#f3d58a', width: 8 },
        frame: { inset: 40, width: 5, color: '#f3d58a', radius: 0 }, overlay: 'frames/frame3.png' },
      { id: 4, name: 'Mint Fresh', slots: FOUR, bg: ['#e6fff4', '#b8f0d6'], text: '#1d6b4d', placeholder: 'rgba(255,255,255,.65)',
        radius: 30, slotBorder: { color: '#ffffff', width: 12 }, deco: 'dots', overlay: 'frames/frame4.png' },
      { id: 5, name: 'Film Strip', slots: FOUR, bg: ['#111111'], text: '#ffffff', placeholder: '#2b2b2b',
        radius: 6, slotBorder: { color: '#ffffff', width: 6 }, deco: 'film', overlay: 'frames/frame5.png' },
      { id: 6, name: 'Sunset', slots: FOUR, bg: ['#ff9a5a', '#ff5e8a', '#7b4bd1'], text: '#ffffff', placeholder: 'rgba(255,255,255,.25)',
        radius: 28, slotBorder: { color: '#ffffff', width: 10 }, overlay: 'frames/frame6.png' },
    ],*/

    themes: [
      { 
        id: 1, name: 'Pure Ivory', slots: ONE, 
        bg: ['#faf8f5'], text: '#2c2c2c', placeholder: '#efece6',
        radius: 0, slotBorder: { color: '#dcd6cd', width: 3 },
        frame: { inset: 48, width: 2, color: '#dcd6cd', radius: 0 }, 
        overlay: 'frames/frame1.png' 
      },
      { 
        id: 2, name: 'Warm Sand', slots: ONE, 
        bg: ['#f3ece1', '#e6dccd'], text: '#5c4d3c', placeholder: 'rgba(255,255,255,.7)',
        radius: 24, slotBorder: { color: '#ffffff', width: 14 },
        overlay: 'frames/frame2.png' 
      },
      { 
        id: 3, name: 'Sage Minimal', slots: ONE, 
        bg: ['#eef1ec'], text: '#3d4a3e', placeholder: '#ffffff',
        radius: 8, slotBorder: { color: '#9aa899', width: 4 },
        frame: { inset: 40, width: 2, color: '#9aa899', radius: 4 }, 
        overlay: 'frames/frame3.png' 
      },
      { 
        id: 4, name: 'Champagne Gold', slots: FOUR, 
        bg: ['#fcfaf7'], text: '#8c7355', placeholder: '#f2ede4',
        radius: 12, slotBorder: { color: '#c5b093', width: 4 },
        frame: { inset: 36, width: 3, color: '#c5b093', radius: 8 }, 
        overlay: 'frames/frame4.png' 
      },
      { 
        id: 5, name: 'Modern Noir', slots: FOUR, 
        bg: ['#1c1c1c'], text: '#f5f2eb', placeholder: '#2e2e2e',
        radius: 0, slotBorder: { color: '#f5f2eb', width: 4 },
        overlay: 'frames/frame5.png' 
      },
      { 
        id: 6, name: 'Dusty Rose', slots: FOUR, 
        bg: ['#f7ebeb', '#edd8d8'], text: '#6e4e4e', placeholder: 'rgba(255,255,255,.75)',
        radius: 20, slotBorder: { color: '#ffffff', width: 10 },
        overlay: 'frames/frame6.png' 
      },
    ],

  };



  /* ---------- ค่าลับ (apiUrl/token) ไม่เก็บใน repo: ส่งผ่านลิงก์ครั้งแรก แล้วเบราว์เซอร์จำไว้ ----------
     เปิดครั้งแรกด้วยลิงก์:  https://.../photobooth/#api=<URL /exec>&token=<TOKEN>
       → ระบบเก็บค่าไว้ในเครื่อง (localStorage) แล้ว "ลบออกจากช่อง URL" ทันที
         (ไม่ค้างในประวัติ/บุ๊กมาร์ก/หน้าจอ) ครั้งต่อไปเปิดลิงก์เปล่า ๆ ได้เลย
     ตัวเลือกอื่น (ใส่หลัง # ได้ทุกเมื่อ):
       &forget=1  ลบ api/token ที่จำไว้ในเครื่องนี้
       &demo=1    ไม่อัปโหลดจริง (ทดสอบ UI อย่างเดียว)
       &fast=1    นับถอยหลัง 2 วินาที / คำอวยพรสูงสุด 8 วินาที
       &cam=720   ขอกล้อง 1280x720 (ลดภาระเครื่อง)                                           */
  try {
    const C = window.CONFIG;
    const ls = {
      get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
      set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
      del(k) { try { localStorage.removeItem(k); } catch (e) {} },
    };
    const q = new URLSearchParams(location.hash.replace(/^#/, '') + '&' + location.search.replace(/^\?/, ''));

    if (q.get('forget')) { ls.del('pb_api'); ls.del('pb_token'); }

    const newApi = q.get('api'), newToken = q.get('token');
    if (newApi) ls.set('pb_api', newApi);
    if (newToken) ls.set('pb_token', newToken);

    const api = newApi || ls.get('pb_api');
    const token = newToken || ls.get('pb_token');
    if (api) C.apiUrl = api;
    if (token) C.token = token;

    if (q.get('demo')) C.apiUrl = '';
    if (q.get('fast')) { C.photo.countdownSec = 2; C.video.maxSec = 8; }
    if (q.get('cam') === '720') { C.camera.width = 1280; C.camera.height = 720; }

    // ซ่อนค่าลับออกจาก URL แต่ลบเฉพาะเมื่อเก็บลงเครื่องสำเร็จ (กันกรณีเบราว์เซอร์ปิด localStorage)
    const saved = (!newApi || ls.get('pb_api') === newApi) && (!newToken || ls.get('pb_token') === newToken);
    if ((newApi || newToken || q.get('forget')) && saved && window.history && history.replaceState) {
      ['api', 'token', 'forget'].forEach((k) => q.delete(k));
      const rest = q.toString();
      history.replaceState(null, '', location.pathname + (rest ? '#' + rest : ''));
    }
  } catch (e) {}
})();

// อัปเดตตัวเองแบบเดียวกับ Check Biz (KBLUpdater ใน PGSG-ERP/CheckBiz---Switch)
//
// แต่ละรุ่นคือรายการไฟล์พร้อม SHA-256 (release.json) ที่ลงลายเซ็นด้วยกุญแจรุ่น (ECDSA P-256) แบบออฟไลน์
// (scripts/release.mjs) แล้วเก็บไว้ใน GitHub repo สาธารณะ PGSG-ERP/Auto-Count-Numbers-releases
// เมื่อมีรุ่นที่ใหม่กว่าและลายเซ็นถูกต้อง ส่วนขยายจะโหลดไฟล์ ตรวจทุกไฟล์กับรายการที่ลงลายเซ็นไว้ แล้วส่งให้
// ตัวช่วยที่ Install-Updater.cmd ลงทะเบียนไว้ (native messaging host com.jed89.acn.updater) เขียนทับไฟล์ใน
// โฟลเดอร์ของส่วนขยายเอง แล้วรีโหลด — ไม่ต้องล็อกอิน ไม่ต้องโหลด zip ใหม่
export const HOST = 'com.jed89.acn.updater';
export const RELEASE_BASE = 'https://raw.githubusercontent.com/PGSG-ERP/Auto-Count-Numbers-releases/main';
// ครึ่งสาธารณะของกุญแจรุ่น — ต้องตรงกับ updater/host.ps1 (scripts/release.mjs ตรวจให้)
export const RELEASE_KEY = Object.freeze({
  kty: 'EC', crv: 'P-256',
  x: 'bxWvbwe3DacG2Wa-9uiIDKiTVfkA3BqLO-gUM1QfpcE',
  y: 'VQLNrPOPPaBUJU5z5mlFWPcSIBuGuwTDbg841Srec-s',
});
// ไฟล์ที่รุ่นใหม่เขียนได้: ไฟล์ส่วนขยายที่ราก หรือใน lib/ icons/ เท่านั้น (ไม่มีทางเขียนตัวช่วยหรือไฟล์นอกโฟลเดอร์)
export const SAFE_PATH = /^(?:(?:lib|icons)\/)?[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)*\.(?:js|json|html|css|png|svg)$/;
export const RETRY_ALARM = 'acn-update-retry';

const STATE_KEY = 'acnUpdate';
const TITLE = 'ตรวจนับจำนวนเลขธนาคาร';
const SETUP = 'ดับเบิลคลิก Install-Updater.cmd ในโฟลเดอร์ส่วนขยาย';
const ERROR_RETRY_MINUTES = 15;
const REQUEST_MS = 30000;
const COMMIT_MS = 120000; // โปรแกรมสแกนไวรัสอาจกักไฟล์ใหม่ไว้สักพัก
const MAX_FILES = 100;
const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 8 * 1024 * 1024;

function versionParts(value) {
  const parts = String(value).split('.');
  return parts.length >= 1 && parts.length <= 4 && parts.every((part) => /^\d{1,5}$/.test(part)) ? parts.map(Number) : null;
}
// ลำดับเลขรุ่นแบบ Chrome: ตัวเลขคั่นจุดไม่เกิน 4 ส่วน ส่วนที่ไม่มีนับเป็น 0
function newer(candidate, current) {
  const a = versionParts(candidate);
  const b = versionParts(current);
  if (!a || !b) return false;
  for (let i = 0; i < 4; i++) {
    const difference = (a[i] || 0) - (b[i] || 0);
    if (difference) return difference > 0;
  }
  return false;
}
const decodeUrl = (value) =>
  Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4)), (c) => c.charCodeAt(0));
const hex = (buffer) => Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
function toBase64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
const failure = (message, code = 'error') => Object.assign(new Error(message), { code });
// ข้อความจากตัวช่วยอาจมี path ของ Windows (มีชื่อผู้ใช้) — เหลือแค่ชื่อไฟล์
const withoutPaths = (text) => String(text || '').replace(/(?:\b[A-Za-z]:|\\\\)(?:(?:[^\\\r\n"']|'(?=[^\s.,;:)'"]))*\\)+/g, '');

export function describe(value, version) {
  const latest = value.latest || '';
  const reason = withoutPaths(value.message);
  switch (value.state) {
    case 'installing': return { tone: 'busy', text: `กำลังอัปเดตเป็นรุ่น ${latest}…` };
    case 'installed':
      return value.latest === version
        ? { tone: 'ok', text: `อัปเดตเป็นรุ่น ${version} แล้ว · อัปเดตอัตโนมัติเปิดอยู่` }
        : { tone: 'busy', text: `กำลังอัปเดตเป็นรุ่น ${latest}…` };
    case 'no-helper': return { tone: 'warn', text: `มีรุ่นใหม่ ${latest} · ${SETUP} เพื่อให้อัปเดตเอง` };
    case 'helper-error':
      return { tone: 'warn', text: reason ? `อัปเดตไม่สำเร็จ: ${reason}` : 'ตัวอัปเดตเปิดไม่ได้ · ลองเรียก Install-Updater.cmd อีกครั้ง' };
    case 'folder-mismatch':
      return { tone: 'warn', text: `มีรุ่นใหม่ ${latest} แต่ตัวอัปเดตลงทะเบียนโฟลเดอร์อื่นไว้ · เรียก Install-Updater.cmd ในโฟลเดอร์ที่ Chrome โหลดอยู่` };
    case 'error': return { tone: 'warn', text: `อัปเดตไม่สำเร็จ: ${reason} · จะลองอีกครั้งภายหลัง` };
    case 'offline': return { tone: 'muted', text: `รุ่น ${version} · ยังติดต่อที่เก็บรุ่นใหม่ไม่ได้` };
    case 'current':
      if (value.helper === false && value.helperCode === 'helper-error') {
        return { tone: 'warn', text: reason ? `รุ่น ${version} · ตัวอัปเดตใช้ไม่ได้: ${reason}` : `รุ่น ${version} · ตัวอัปเดตเปิดไม่ได้ · ลองเรียก Install-Updater.cmd อีกครั้ง` };
      }
      if (value.helper === false) return { tone: 'warn', text: `รุ่น ${version} · ยังไม่ได้ติดตั้งตัวอัปเดต: ${SETUP}` };
      return { tone: 'ok', text: `รุ่น ${version} ล่าสุด · อัปเดตอัตโนมัติเปิดอยู่` };
    default: return { tone: 'muted', text: `รุ่น ${version} · กำลังตรวจรุ่นใหม่…` };
  }
}

export function createSelfUpdater({
  fetch, base, releaseKey, getManifest, connectNative, lastError, storage, action, reload,
  setTimer = setTimeout, retry = () => {},
}) {
  let running = null;

  async function get(url, as) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_MS);
    try {
      const response = await fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal });
      if (!response.ok) throw failure(`ที่เก็บรุ่นใหม่ตอบกลับไม่สำเร็จ (${response.status})`, 'network');
      return as === 'bytes' ? new Uint8Array(await response.arrayBuffer()) : await response.text();
    } catch (error) {
      throw error.code ? error : failure('ติดต่อที่เก็บรุ่นใหม่ไม่ได้', 'network');
    } finally {
      clearTimeout(timer);
    }
  }

  async function signedBy(text, signature) {
    if (!/^[A-Za-z0-9_-]{86}$/.test(signature)) return false;
    const key = await crypto.subtle.importKey('jwk', releaseKey, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, decodeUrl(signature), new TextEncoder().encode(text));
  }

  async function latestRelease() {
    const [text, sig] = await Promise.all([get(`${base}/release.json`), get(`${base}/release.sig`)]);
    const signature = sig.trim();
    if (text.length > 200000 || !(await signedBy(text, signature))) throw failure('ลายเซ็นของรุ่นใหม่ไม่ถูกต้อง จึงไม่อัปเดต');
    const release = JSON.parse(text);
    const files = release?.files;
    if (release?.format !== 1 || !versionParts(release.version) || !Array.isArray(files) || !files.length || files.length > MAX_FILES
      || files.some((f) => !SAFE_PATH.test(f?.path || '') || !/^[0-9a-f]{64}$/.test(f.sha256 || '')
        || !Number.isSafeInteger(f.size) || f.size < 0 || f.size > MAX_FILE_BYTES)
      || new Set(files.map((f) => f.path.toLowerCase())).size !== files.length || !files.some((f) => f.path === 'manifest.json')) {
      throw failure('รายการไฟล์ของรุ่นใหม่ไม่ถูกต้อง จึงไม่อัปเดต');
    }
    return { version: release.version, files, text, signature };
  }

  const nativeError = (message) => (/not found|forbidden/i.test(message || '') ? 'no-helper' : 'helper-error');

  // คุยกับตัวช่วยหนึ่งรอบ: ทุกข้อความได้คำตอบหนึ่งข้อความตามลำดับ
  function openHelper() {
    const waiting = [];
    let closed = '';
    let port;
    try {
      port = connectNative();
    } catch (error) {
      closed = String(error?.message || 'Specified native messaging host not found.');
    }
    if (port) {
      port.onMessage.addListener((reply) => waiting.shift()?.(reply));
      port.onDisconnect.addListener(() => {
        closed = lastError() || 'ตัวอัปเดตหยุดทำงานก่อนเขียนไฟล์เสร็จ';
        for (const resolve of waiting.splice(0)) resolve({ ok: false, error: closed, disconnected: true });
      });
    }
    return {
      send(message, wait = REQUEST_MS) {
        if (closed) return Promise.resolve({ ok: false, error: closed, disconnected: true });
        return new Promise((resolve) => {
          const timer = setTimeout(() => resolve({ ok: false, error: 'ตัวอัปเดตตอบช้าเกินไป' }), wait);
          waiting.push((reply) => { clearTimeout(timer); resolve(reply); });
          try { port.postMessage(message); } catch (error) { waiting.pop(); clearTimeout(timer); resolve({ ok: false, error: String(error?.message || error), disconnected: true }); }
        });
      },
      close() { try { port?.disconnect(); } catch { /* already closed */ } },
    };
  }

  async function hello() {
    const helper = openHelper();
    try {
      const reply = await helper.send({ type: 'hello' });
      if (reply?.ok) return { ok: true, version: reply.version };
      if (reply?.disconnected) return { ok: false, code: nativeError(reply.error), error: '' };
      return { ok: false, code: 'helper-error', error: withoutPaths(reply?.error).slice(0, 300) };
    } finally {
      helper.close();
    }
  }

  async function download(release) {
    const files = [];
    let total = 0;
    for (const entry of release.files) {
      const bytes = await get(`${base}/v/${release.version}/${entry.path}`, 'bytes');
      total += bytes.length;
      if (bytes.length !== entry.size || total > MAX_TOTAL_BYTES) throw failure(`ไฟล์ ${entry.path} มีขนาดไม่ตรงกับลายเซ็น`);
      if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== entry.sha256) throw failure(`ไฟล์ ${entry.path} ไม่ตรงกับลายเซ็น`);
      files.push({ path: entry.path, data: toBase64(bytes), sha256: entry.sha256, bytes });
    }
    // manifest ใหม่ต้องเป็นส่วนขยายตัวเดิม (key เดิม) — รุ่นใหม่ไม่มีทางกลายเป็นส่วนขยายอื่น
    const next = JSON.parse(new TextDecoder().decode(files.find((f) => f.path === 'manifest.json').bytes));
    const current = getManifest();
    if (next.version !== release.version || !current.key || next.key !== current.key) {
      throw failure('manifest ของรุ่นใหม่ไม่ตรงกับส่วนขยายนี้ จึงไม่อัปเดต');
    }
    const browser = Number(/Chrome\/(\d+)/.exec(globalThis.navigator?.userAgent || '')?.[1]) || 0;
    if (browser && Number(String(next.minimum_chrome_version || '0').split('.')[0]) > browser) {
      throw failure('รุ่นใหม่ต้องใช้ Chrome / Edge ที่ใหม่กว่านี้ กรุณาอัปเดตเบราว์เซอร์ก่อน');
    }
    return files;
  }

  async function write(release, files) {
    const helper = openHelper();
    try {
      // ตัวช่วยตรวจลายเซ็นเองอีกชั้น และรับเฉพาะไฟล์/ขนาด/แฮชที่อยู่ในรายการ
      let reply = await helper.send({ type: 'begin', manifest: release.text, signature: release.signature });
      for (const file of files) {
        if (!reply?.ok) break;
        reply = await helper.send({ type: 'file', path: file.path, data: file.data, sha256: file.sha256 });
      }
      if (reply?.ok) reply = await helper.send({ type: 'commit', version: release.version }, COMMIT_MS);
      if (!reply?.ok) {
        await helper.send({ type: 'abort' });
        throw failure(reply?.error || 'ตัวอัปเดตเขียนไฟล์ไม่สำเร็จ', 'helper-error');
      }
    } finally {
      helper.close();
    }
  }

  async function saved() {
    return (await storage.get(STATE_KEY))[STATE_KEY] || {};
  }
  async function save(patch) {
    const version = getManifest().version;
    const value = { ...(await saved()), ...patch, version, checkedAt: Date.now() };
    await storage.set({ [STATE_KEY]: value });
    const { tone, text } = describe(value, version);
    await action.setBadgeText({ text: tone === 'warn' ? '!' : '' });
    if (tone === 'warn') await action.setBadgeBackgroundColor({ color: '#DC2626' });
    await action.setTitle({ title: `${TITLE} — ${text}` });
    return value;
  }
  const reloadSoon = () => setTimer(() => reload(), 50);

  async function run() {
    const current = getManifest().version;
    try {
      const release = await latestRelease();
      const found = { latest: release.version, message: '' };
      const helperState = (h) => ({ helper: h.ok, helperCode: h.ok ? '' : h.code });
      if (!newer(release.version, current)) {
        const helper = await hello(); // เพื่อบอกสถานะ: ติดตั้งตัวช่วยแล้วหรือยัง
        return save({ ...found, ...helperState(helper), state: 'current', message: helper.ok ? '' : helper.error });
      }
      const helper = await hello();
      if (!helper.ok) return save({ ...found, ...helperState(helper), state: helper.code, message: helper.error });
      // โฟลเดอร์ถูกอัปเดตไปแล้ว (เช่นจากโปรไฟล์ Chrome อื่น): รีโหลดครั้งเดียวเพื่อใช้ไฟล์ใหม่
      if (versionParts(helper.version) && newer(helper.version, current)) {
        if ((await saved()).reloadFor === helper.version) return save({ ...found, ...helperState(helper), state: 'folder-mismatch' });
        await save({ ...found, ...helperState(helper), state: 'installed', reloadFor: helper.version });
        reloadSoon();
        return saved();
      }
      const files = await download(release);
      await save({ ...found, ...helperState(helper), state: 'installing' });
      await write(release, files);
      await save({ ...found, state: 'installed', from: current, reloadFor: release.version });
      reloadSoon();
      return saved();
    } catch (error) {
      retry(ERROR_RETRY_MINUTES);
      const state = error.code === 'network' ? 'offline' : error.code === 'helper-error' ? 'helper-error' : 'error';
      return save({ state, message: withoutPaths(error.message || 'อัปเดตไม่สำเร็จ').slice(0, 300) });
    }
  }

  function check() {
    if (running) return running;
    running = run().finally(() => { running = null; });
    return running;
  }

  return { check, saved };
}

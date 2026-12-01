// ตรวจนับจำนวนเลขธนาคาร — background (service worker)
// เก็บตารางธนาคารให้ content.js และอัปเดตตัวเองจากรุ่นที่ลงลายเซ็นไว้ (แบบ Check Biz) ทุก 60 นาที / ตอนเปิด Chrome / กดไอคอน
import { validateRules } from './lib/rules.js';
import { createSelfUpdater, HOST, RELEASE_BASE, RELEASE_KEY, RETRY_ALARM } from './lib/self-update.js';

const ALARM = 'acn-update';
const CHECK_EVERY_MINUTES = 60;

// content script อ่านไฟล์ในส่วนขยายตรงๆ ไม่ได้ จึงเก็บตารางที่มากับส่วนขยายไว้ใน storage ให้
async function publishRules() {
  const res = await fetch(chrome.runtime.getURL('rules.json'));
  const parsed = validateRules(await res.json());
  if (!parsed.ok) throw new Error(`rules.json ไม่ถูกต้อง: ${parsed.error}`);
  await chrome.storage.local.set({ acnRules: parsed.rules });
  return parsed.rules;
}

const updater = createSelfUpdater({
  fetch: (url, init) => fetch(url, init),
  base: RELEASE_BASE,
  releaseKey: RELEASE_KEY,
  getManifest: () => chrome.runtime.getManifest(),
  connectNative: () => chrome.runtime.connectNative(HOST),
  lastError: () => chrome.runtime.lastError?.message,
  storage: chrome.storage.local,
  action: chrome.action,
  reload: () => chrome.runtime.reload(),
  retry: (minutes) => chrome.alarms.create(RETRY_ALARM, { delayInMinutes: minutes }),
});

async function start() {
  await publishRules();
  // alarm หายไปเมื่ออัปเดต/รีโหลด — สร้างใหม่ และกระจายเวลาเช็กครั้งแรกไม่ให้ทุกเครื่องเช็กพร้อมกัน
  if (!(await chrome.alarms.get(ALARM))) {
    await chrome.alarms.create(ALARM, { delayInMinutes: 1 + Math.random() * 4, periodInMinutes: CHECK_EVERY_MINUTES });
  }
  return updater.check();
}

chrome.runtime.onInstalled.addListener(() => { start(); });
chrome.runtime.onStartup.addListener(() => { start(); });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM || alarm.name === RETRY_ALARM) updater.check();
});
chrome.action.onClicked.addListener(() => { updater.check(); });

// content.js ขอตารางตอนที่ยังไม่มีใน storage (เช่น เพิ่งติดตั้ง)
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== 'acn:getRules') return false;
  publishRules().then(sendResponse, () => sendResponse(null));
  return true;
});

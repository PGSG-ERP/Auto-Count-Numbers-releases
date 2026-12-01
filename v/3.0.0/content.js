// ตรวจนับจำนวนเลขธนาคาร — content script (ใช้ตอนไม่ได้เปิด "Allow User Scripts")
// รัน checker.js ที่ติดมากับส่วนขยาย ด้วยตารางธนาคารล่าสุดที่ background เก็บไว้จาก Jed89
(async () => {
  let { acnRules } = await chrome.storage.local.get("acnRules");
  if (!acnRules) acnRules = await chrome.runtime.sendMessage({ type: "acn:getRules" });
  if (acnRules) AcnChecker.run(acnRules);
})();

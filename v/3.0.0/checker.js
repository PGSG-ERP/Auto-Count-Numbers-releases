// Auto Count Numbers — ตัวตรวจจำนวนหลักเลขบัญชีบนหน้าเว็บ
// เป็น classic script: รันได้ทั้งแบบ content script และแบบ user script (โค้ดที่อัปเดตจาก Jed89)
// ตารางธนาคารส่งเข้ามาเป็นข้อมูล (rules.json) ผ่าน AcnChecker.run(rules)
(function (global) {
  "use strict";

  function normalize(text) {
    return String(text).replace(/\s+/g, "").toLowerCase();
  }

  // ธนาคารแรกในตารางที่ keyword ตรง — ลำดับในตารางสำคัญ (ชื่อเฉพาะต้องมาก่อนคำสั้นที่ซ้อนอยู่ในชื่อ)
  function detectBank(text, rules) {
    const clean = normalize(text);
    for (const bank of rules.banks) {
      if (bank.keywords.some((k) => clean.includes(k))) return bank;
    }
    return null;
  }

  // [10, 14, 16] -> "10/14/16 หลัก"
  function formatExpected(digits) {
    return [...digits].sort((a, b) => a - b).join("/") + " หลัก";
  }

  function addStyle(document) {
    if (document.getElementById("anim-style")) return;
    const style = document.createElement("style");
    style.id = "anim-style";
    style.innerHTML = `
      @keyframes blink {0%,100%{opacity:1}50%{opacity:.3}}
      @keyframes bounce {0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}

      .ok-anim{
        background:#28a745;color:#fff;padding:2px 6px;border-radius:6px;
        margin-left:6px;font-weight:bold;
        animation:blink 1s infinite,bounce .6s infinite;
      }

      .fail-anim{
        background:#ff0000;color:#fff;padding:2px 6px;border-radius:6px;
        margin-left:6px;font-weight:bold;
        animation:blink 1s infinite,bounce .6s infinite;
      }
    `;
    document.head.appendChild(style);
  }

  function run(rules) {
    const document = global.document;
    if (rules.blockedUrls.some((url) => global.location.href.includes(url))) return;

    // กันรันซ้ำบนหน้าเดียวกัน (เช่น content script กับ user script) — DOM ใช้ร่วมกันทุก world
    const root = document.documentElement;
    if (root.dataset.acnChecker) return;
    root.dataset.acnChecker = "1";

    console.log("✅ BANK ACCOUNT CHECKER");
    addStyle(document);

    const shownPopup = new Set();
    const processedRows = new WeakSet();

    function showPopup(msg) {
      if (document.querySelectorAll(".popup-ok").length > 3) return;

      const div = document.createElement("div");
      div.className = "popup-ok";
      div.innerText = msg;

      Object.assign(div.style, {
        position: "fixed",
        top: "20px",
        right: "20px",
        background: "#28a745",
        color: "#fff",
        padding: "10px 14px",
        borderRadius: "8px",
        fontWeight: "bold",
        zIndex: "9999"
      });

      document.body.appendChild(div);
      global.setTimeout(() => div.remove(), 1500);
    }

    function processRow(tr) {
      if (processedRows.has(tr)) return;

      const tds = tr.querySelectorAll("td");
      if (tds.length < 2) return;

      const numCell = tds[0];
      const bankCell = tds[1];

      const bank = detectBank(bankCell.innerText, rules);
      if (!bank) return;

      const raw = numCell.innerText.trim();
      const count = raw.replace(/\D/g, "").length;

      bankCell.querySelector(".check-mark")?.remove();

      const mark = document.createElement("span");
      mark.className = "check-mark";
      mark.style.marginLeft = "6px";
      mark.style.fontWeight = "bold";
      mark.style.fontSize = "12px";

      if (bank.digits.includes(count)) {
        const dot = document.createElement("span");
        dot.style.width = "10px";
        dot.style.height = "10px";
        dot.style.borderRadius = "50%";
        dot.style.display = "inline-block";
        dot.style.marginRight = "6px";
        dot.style.background = bank.color;

        const text = document.createElement("span");
        text.innerText = `เลขบัญชีมี ${count} ตัว `;

        const badge = document.createElement("span");
        badge.className = "ok-anim";
        badge.innerText = "ถูกแล้ว";

        mark.appendChild(dot);
        mark.appendChild(text);
        mark.appendChild(badge);

        if (!shownPopup.has(raw)) {
          showPopup(`✅ เลขบัญชีมี ${count} ตัว`);
          shownPopup.add(raw);
        }

        tr.style.background = "#f0fff4";
      } else {
        // ❌ ผิด
        mark.style.color = "red";

        const text = document.createElement("span");
        text.innerText = `❌ มี ${count} ตัว (ควร ${formatExpected(bank.digits)}) `;

        const badge = document.createElement("span");
        badge.className = "fail-anim";
        badge.innerText = "ตีกลับเลย";

        mark.appendChild(text);
        mark.appendChild(badge);

        tr.style.background = "#faa0a0";
      }

      bankCell.appendChild(mark);
      processedRows.add(tr);
    }

    function scan() {
      document.querySelectorAll("tr").forEach(processRow);
    }

    const observer = new global.MutationObserver(scan);
    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    scan();
  }

  global.AcnChecker = { run, detectBank, formatExpected };
})(globalThis);

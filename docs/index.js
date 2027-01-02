(() => {
  const root = document.documentElement;
  const isZh = root.dataset.defaultLang === "zh" || (root.lang || "").toLowerCase().startsWith("zh");

  const L = isZh
    ? {
        copied: "已复制到剪贴板",
        copy: "复制",
        copiedBtn: "已复制",
        ok: "健康",
        bitrot: "静默翻转",
        missing: "缺盘",
        data: "数据",
        parity: "校验",
        qHealthy: "/readyz 200 OK · 全盘健康（RS 满冗余）",
        qDegraded: "/readyz 200 OK · 降级可读，支持自动重建与自愈",
        qLost: "/readyz 503 Service Unavailable · 故障盘超过校验余量",
        rsDefaultNote: "lin-s3 v0.3.10 生产内置固定 RS(4, 2)（d0..d5 六盘目录，每片 SHA-256 + CRC32C）。点击上方磁盘可模拟缺盘或 bit-rot。",
        rsCompareNote: "对比估算：RS({k}, {m}) 理论冗余与开销（lin-s3 v0.3.10 当前固定运行 RS(4, 2)）。",
        faultDetail: "当前 {ok}/{n} 盘健康（{rot} 翻转，{miss} 缺盘），最多可容忍 {m} 盘故障。",
        diskReset: "已重置全部 6 块磁盘为健康状态"
      }
    : {
        copied: "Copied to clipboard",
        copy: "Copy",
        copiedBtn: "Copied",
        ok: "OK",
        bitrot: "Bit-rot",
        missing: "Missing",
        data: "DATA",
        parity: "PARITY",
        qHealthy: "/readyz 200 OK · All shards healthy (full RS redundancy)",
        qDegraded: "/readyz 200 OK · Degraded read OK; auto-reconstruct & heal ready",
        qLost: "/readyz 503 Service Unavailable · Faults exceed parity budget",
        rsDefaultNote: "lin-s3 v0.3.10 ships fixed RS(4, 2) across d0..d5 with per-shard SHA-256 + CRC32C. Click disks above to inject missing or bit-rot faults.",
        rsCompareNote: "Sizing comparison for RS({k}, {m}) theoretical overhead (lin-s3 v0.3.10 currently runs fixed RS(4, 2)).",
        faultDetail: "{ok}/{n} healthy ({rot} bit-rot, {miss} missing); tolerates up to {m} simultaneous disk faults.",
        diskReset: "Reset all 6 disks to healthy"
      };

  const toastEl = document.getElementById("toast");
  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2000);
  }

  // Theme toggle (persists to localStorage['lin-doc-theme'])
  const themeBtn = document.getElementById("themeBtn");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      try { localStorage.setItem("lin-doc-theme", next); } catch {}
    });
  }

  // Mobile nav drawer
  const menuBtn = document.getElementById("menuBtn");
  const mainNav = document.getElementById("mainNav");
  if (menuBtn && mainNav) {
    menuBtn.addEventListener("click", () => {
      const open = !mainNav.classList.contains("open");
      mainNav.classList.toggle("open", open);
      menuBtn.setAttribute("aria-expanded", String(open));
    });
    mainNav.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => {
        mainNav.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
      });
    });
  }

  // Clipboard helper
  async function copyText(text, btn) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); } catch {}
      ta.remove();
    }
    if (btn) {
      btn.classList.add("copied");
      const span = btn.querySelector("span[data-copy-label]");
      if (span) span.textContent = L.copiedBtn;
      setTimeout(() => {
        btn.classList.remove("copied");
        if (span) span.textContent = L.copy;
      }, 1500);
    }
    showToast(L.copied);
  }

  document.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", () => copyText(btn.getAttribute("data-copy") || "", btn));
  });
  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = document.getElementById(btn.getAttribute("data-copy-target") || "");
      if (target) copyText(target.textContent || "", btn);
    });
  });

  // Hero code tabs
  const heroTabs = document.querySelectorAll("[data-hero-tab]");
  const heroPanels = document.querySelectorAll("[data-hero-panel]");
  const heroCopyBtn = document.getElementById("heroCopyBtn");
  const heroFootTag = document.getElementById("heroFootTag");
  if (heroTabs.length && heroPanels.length) {
    let activeTab = heroTabs[0].getAttribute("data-hero-tab");
    heroTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        activeTab = tab.getAttribute("data-hero-tab");
        heroTabs.forEach((t) => {
          const on = t === tab;
          t.classList.toggle("active", on);
          t.setAttribute("aria-selected", String(on));
        });
        heroPanels.forEach((p) => {
          const on = p.getAttribute("data-hero-panel") === activeTab;
          p.hidden = !on;
          if (on && heroFootTag && p.dataset.foot) heroFootTag.textContent = p.dataset.foot;
        });
      });
    });
    if (heroCopyBtn) {
      heroCopyBtn.addEventListener("click", () => {
        const panel = document.querySelector(`[data-hero-panel="${activeTab}"]`);
        if (panel) copyText(panel.textContent || "", heroCopyBtn);
      });
    }
  }

  // Interactive Proof Block A: Reed-Solomon RS(k, m) Erasure Calculator & 6-Disk Fault Simulator
  const rsPresets = document.querySelectorAll("[data-rs-k]");
  const rsObjInput = document.getElementById("rsObjMb");
  const rsRawInput = document.getElementById("rsRawTb");
  const diskGrid = document.getElementById("rsDiskGrid");
  const resetDisksBtn = document.getElementById("resetDisksBtn");

  if (rsPresets.length && diskGrid) {
    let curK = 4;
    let curM = 2;
    const states = ["ok", "ok", "ok", "ok", "ok", "ok"]; // d0..d5 interactive simulator
    const cycle = { ok: "bitrot", bitrot: "missing", missing: "ok" };

    function fmtSize(mb) {
      if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GiB`;
      if (mb >= 1) return `${mb.toFixed(2)} MiB`;
      return `${Math.round(mb * 1024)} KiB`;
    }

    function renderRs() {
      const n = curK + curM;
      const overhead = n / curK;
      const eff = (curK / n) * 100;
      const objMb = Math.max(0.1, Number(rsObjInput ? rsObjInput.value : 64) || 64);
      const rawTb = Math.max(1, Number(rsRawInput ? rsRawInput.value : 12) || 12);
      const shardMb = objMb / curK;
      const storedMb = shardMb * n;
      const usableTb = rawTb * (curK / n);

      const setTxt = (id, v) => {
        const el = document.getElementById(id);
        if (el) el.textContent = v;
      };
      setTxt("rsStatOverhead", `${overhead.toFixed(2)}×`);
      setTxt("rsStatEff", `${eff.toFixed(1)}%`);
      setTxt("rsStatShard", fmtSize(shardMb));
      setTxt("rsStatUsable", `${usableTb.toFixed(2)} TB`);
      setTxt("rsStatStored", fmtSize(storedMb));
      setTxt("rsStatTolerance", `${curM} / ${n}`);

      const noteEl = document.getElementById("rsNote");
      if (noteEl) {
        noteEl.textContent = curK === 4 && curM === 2
          ? L.rsDefaultNote
          : L.rsCompareNote.replace("{k}", String(curK)).replace("{m}", String(curM));
      }

      // 6-disk d0..d5 interactive simulator (always models lin-s3's real RS(4+2) quorum)
      let okCount = 0;
      let rotCount = 0;
      let missCount = 0;
      diskGrid.querySelectorAll(".disk-tile").forEach((tile, idx) => {
        const st = states[idx] || "ok";
        tile.setAttribute("data-state", st);
        const stateEl = tile.querySelector(".disk-state");
        if (stateEl) stateEl.textContent = st === "ok" ? L.ok : st === "bitrot" ? L.bitrot : L.missing;
        if (st === "ok") okCount += 1;
        else if (st === "bitrot") rotCount += 1;
        else missCount += 1;
      });
      const faults = rotCount + missCount;
      const badge = document.getElementById("rsQuorumBadge");
      const detail = document.getElementById("rsQuorumDetail");
      if (badge) {
        badge.classList.remove("ok", "warn", "fail");
        if (faults === 0) {
          badge.classList.add("ok");
          badge.textContent = L.qHealthy;
        } else if (faults <= 2) {
          badge.classList.add("warn");
          badge.textContent = L.qDegraded;
        } else {
          badge.classList.add("fail");
          badge.textContent = L.qLost;
        }
      }
      if (detail) {
        detail.textContent = L.faultDetail
          .replace("{ok}", String(okCount))
          .replace("{n}", "6")
          .replace("{rot}", String(rotCount))
          .replace("{miss}", String(missCount))
          .replace("{m}", "2");
      }
    }

    rsPresets.forEach((btn) => {
      btn.addEventListener("click", () => {
        curK = Number(btn.getAttribute("data-rs-k")) || 4;
        curM = Number(btn.getAttribute("data-rs-m")) || 2;
        rsPresets.forEach((b) => b.classList.toggle("active", b === btn));
        renderRs();
      });
    });

    diskGrid.querySelectorAll(".disk-tile").forEach((tile, idx) => {
      tile.addEventListener("click", () => {
        states[idx] = cycle[states[idx]] || "ok";
        renderRs();
      });
    });

    if (resetDisksBtn) {
      resetDisksBtn.addEventListener("click", () => {
        for (let i = 0; i < states.length; i += 1) states[i] = "ok";
        renderRs();
        showToast(L.diskReset);
      });
    }
    if (rsObjInput) rsObjInput.addEventListener("input", renderRs);
    if (rsRawInput) rsRawInput.addEventListener("input", renderRs);
    renderRs();
  }

  // Interactive Proof Block B: lin-s3 Deployment Command & SigV4 Snippet Builder
  const transportBtns = document.querySelectorAll("[data-transport]");
  const deployMode = document.getElementById("deployMode");
  const deployRegion = document.getElementById("deployRegion");
  const deployMem = document.getElementById("deployMem");
  const deployIamWal = document.getElementById("deployIamWal");
  const deployTotp = document.getElementById("deployTotp");
  const deployCmdOut = document.getElementById("deployCmdOut");
  const sigv4CmdOut = document.getElementById("sigv4CmdOut");

  if (transportBtns.length && deployCmdOut) {
    let transport = "tls";

    function renderDeploy() {
      const mode = deployMode ? deployMode.value : "prod";
      const region = (deployRegion ? deployRegion.value.trim() : "") || "us-east-1";
      const mem = deployMem ? deployMem.value : "512MiB";
      const withWalKey = deployIamWal ? deployIamWal.checked : true;
      const withTotp = deployTotp ? deployTotp.checked : false;

      const envLines = [
        `export LIN_S3_ROOT_USER=adminroot`,
        `export LIN_S3_ROOT_PASSWORD="StrongProductionPassword!2026"`
      ];
      if (withWalKey) envLines.push(`export LIN_S3_IAM_WAL_KEY="IndependentMasterKeyForIamWal!2026"`);
      if (withTotp) envLines.push(`export LIN_S3_TOTP_SECRET="JBSWY3DPEHPK3PXP"`);

      const isHttps = transport !== "http";
      const listen = isHttps ? "0.0.0.0:9443" : "127.0.0.1:9000";
      const flags = [
        `  --listen ${listen}`,
        `  --data-dir ./data`,
        `  --mode ${mode}`,
        `  --region ${region}`
      ];
      if (mem !== "unlimited") flags.push(`  --memory-limit ${mem}`);
      if (transport === "tls" || transport === "mtls" || transport === "dual") {
        flags.push(`  --tls-cert ./certs/server.pem`);
        flags.push(`  --tls-key ./certs/server-key.pem`);
      }
      if (transport === "mtls") {
        flags.push(`  --tls-client-ca ./certs/client-ca.pem`);
        flags.push(`  --tls-require-client-auth`);
      }
      if (transport === "dual") {
        flags.push(`  --tlcp-listen 0.0.0.0:9444`);
        flags.push(`  --tlcp-sign-cert ./gm/sign.der --tlcp-sign-key ./gm/sign.key`);
        flags.push(`  --tlcp-enc-cert ./gm/enc.der --tlcp-enc-key ./gm/enc.key`);
      }

      deployCmdOut.textContent = `${envLines.join("\n")}\nlin run ./cmd/lin-s3 -- \\\n${flags.join(" \\\n")}`;

      if (sigv4CmdOut) {
        const scheme = isHttps ? "https" : "http";
        const host = isHttps ? "127.0.0.1:9443" : "127.0.0.1:9000";
        const extraCurl = transport === "mtls"
          ? " --cacert ./certs/server.pem --cert ./certs/client.pem --key ./certs/client-key.pem"
          : isHttps ? " --cacert ./certs/server.pem" : "";
        sigv4CmdOut.textContent = [
          `# 1. Health & RS(4+2) quorum readiness probe`,
          `curl -fsS${extraCurl} ${scheme}://${host}/readyz`,
          ``,
          `# 2. Signed S3 PutObject via AWS SigV4`,
          `curl -X PUT${extraCurl} \\`,
          `  --aws-sigv4 "aws:amz:${region}:s3" \\`,
          `  --user "adminroot:StrongProductionPassword!2026" \\`,
          `  -H "x-amz-content-sha256: UNSIGNED-PAYLOAD" \\`,
          `  --data-binary @archive.tar.zst \\`,
          `  ${scheme}://${host}/backups/archive.tar.zst`
        ].join("\n");
      }
    }

    transportBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        transport = btn.getAttribute("data-transport") || "tls";
        transportBtns.forEach((b) => b.classList.toggle("active", b === btn));
        renderDeploy();
      });
    });
    [deployMode, deployRegion, deployMem, deployIamWal, deployTotp].forEach((el) => {
      if (el) el.addEventListener("input", renderDeploy);
      if (el) el.addEventListener("change", renderDeploy);
    });
    renderDeploy();
  }
})();

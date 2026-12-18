/**
 * Site behaviour (the only script on the site; loaded with `defer`).
 *  1. Tabs        [data-tab] buttons show the matching #tab-<name> panel.
 *  2. Tab links   [data-goto] links switch tab and scroll to the tab bar;
 *                 /#tab-<name> in the URL opens that tab on load.
 *  3. Copy link   [data-copy] buttons copy their URL to the clipboard.
 *  4. Externals   links to other sites open in a new tab (noopener).
 *  5. Pagination  .paged[data-page-size] shows its article.row children N at a
 *                 time; h3.sub headings are hidden when none of their rows show.
 *  6. Grid glow   when the pointer slows down, the blueprint grid's intersections
 *                 near it light up softly; a click draws a circle, like a
 *                 compass; quick repeat clicks draw bigger concentric ones (up to 5) (desktop pointers only; off for reduced motion).
 */
(() => {
  "use strict";

  // 1–2. Tabs
  const tabButtons = document.querySelectorAll("[data-tab]");
  const tabBar = document.querySelector(".tabs");

  const showTab = (name) => {
    tabButtons.forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
    document.querySelectorAll(".tab").forEach((panel) => { panel.hidden = panel.id !== `tab-${name}`; });
  };

  tabButtons.forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

  const fromHash = location.hash.match(/^#tab-([\w-]+)$/);
  if (fromHash && document.getElementById(`tab-${fromHash[1]}`)) showTab(fromHash[1]);

  document.querySelectorAll("[data-goto]").forEach((a) => a.addEventListener("click", (e) => {
    if (!tabBar) return;               // not on the home page: follow the href
    e.preventDefault();
    showTab(a.dataset.goto);
    tabBar.scrollIntoView({ behavior: "smooth", block: "start" });
  }));

  // 3. Copy link
  document.querySelectorAll("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    const label = b.textContent;
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      b.textContent = "Copied";
    } catch {
      b.textContent = "Copy failed";
    }
    setTimeout(() => { b.textContent = label; }, 1500);
  }));

  // 4. External links
  document.querySelectorAll("a[href^='http']").forEach((a) => {
    if (a.host !== location.host) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
    }
  });

  // 5. Pagination
  document.querySelectorAll(".paged[data-page-size]").forEach((box) => {
    const size = Number(box.dataset.pageSize);
    const rows = [...box.querySelectorAll(":scope > article.row")];
    const heads = [...box.querySelectorAll(":scope > h3")];
    const pages = Math.ceil(rows.length / size);
    if (pages < 2) return;

    const nav = document.createElement("nav");
    nav.className = "pager";
    nav.setAttribute("aria-label", "Pages");
    box.after(nav);

    const button = (label, page, opts = {}) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      if (opts.current) b.setAttribute("aria-current", "page");
      if (opts.disabled) b.disabled = true;
      if (opts.label) b.setAttribute("aria-label", opts.label);
      b.addEventListener("click", () => { show(page); (tabBar || box).scrollIntoView({ behavior: "smooth", block: "start" }); });
      return b;
    };

    const show = (page) => {
      rows.forEach((r, i) => { r.hidden = Math.floor(i / size) !== page; });
      heads.forEach((h) => {
        let n = h.nextElementSibling, visible = false;
        while (n && n.tagName !== "H3") { if (n.matches("article.row") && !n.hidden) { visible = true; break; } n = n.nextElementSibling; }
        h.hidden = !visible;
      });
      nav.replaceChildren(
        button("‹", page - 1, { disabled: page === 0, label: "Previous page" }),
        ...Array.from({ length: pages }, (_, p) => button(String(p + 1), p, { current: p === page })),
        button("›", page + 1, { disabled: page === pages - 1, label: "Next page" }),
      );
    };
    show(0);
  });

  // 6. Grid glow
  if (matchMedia("(pointer: fine)").matches && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const GRID = 28;          // px between grid lines (site.css: body background-size)
    const RADIUS = 150;       // px around the pointer that can light up (mostly toward the bottom-right)
    const OFFSET = [2, 4];    // glow centre relative to the pointer: a touch below-right of the compass head
    const canvas = document.createElement("canvas");
    canvas.className = "grid-glow";
    canvas.setAttribute("aria-hidden", "true");
    document.body.prepend(canvas);
    const ctx = canvas.getContext("2d");
    let x = -1e4, y = -1e4, lastX = 0, lastY = 0, lastT = 0;
    let speed = 1e3, glow = 0, frame = 0;
    const rings = [];         // clicks: {x, y, radius, t0}; each draws a circle then fades
    const RING_R0 = 28, RING_STEP = 14, RING_MAX = 5;   // 28, 42, 56, 70, 84 px
    const CHAIN_MS = 450, CHAIN_PX = 24;               // a click this soon and this close continues the chain
    const DRAW_MS = 420, FADE_MS = 650;
    let chain = null;                                  // {x, y, n, t}
    const ringsDone = (r, t) => t - r.t0 > DRAW_MS + FADE_MS;

    const resize = () => {
      const dpr = devicePixelRatio || 1;
      canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw();
    };

    const drawRings = (t) => {
      ctx.lineWidth = 1.2;
      for (const r of rings) {
        const fade = Math.max(0, (t - r.t0 - DRAW_MS) / FADE_MS);
        const p = Math.min(1, Math.max(0, (t - r.t0) / DRAW_MS));
        const sweep = 1 - (1 - p) ** 3;            // ease-out, like a compass swing
        ctx.strokeStyle = `rgba(207,224,255,${(0.9 * (1 - fade)).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.radius, -Math.PI / 2, -Math.PI / 2 + sweep * 2 * Math.PI); ctx.stroke();
      }
    };

    const draw = (t = performance.now()) => {
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      drawRings(t);
      if (glow < 0.01) return;
      // grid lines sit at multiples of GRID in page coordinates
      const ox = -scrollX % GRID, oy = -scrollY % GRID;
      for (let gx = ox + Math.ceil((x - RADIUS - ox) / GRID) * GRID; gx <= x + RADIUS; gx += GRID) {
        for (let gy = oy + Math.ceil((y - RADIUS - oy) / GRID) * GRID; gy <= y + RADIUS; gy += GRID) {
          const dx = gx - x, dy = gy - y, d = Math.hypot(dx, dy);
          if (d > RADIUS) continue;
          // lean toward the bottom-right: full strength along that diagonal, none toward the top-left
          const lean = d < 1 ? 1 : (1 + (dx + dy) / (d * Math.SQRT2)) / 2;
          const a = glow * (1 - d / RADIUS) * lean;
          ctx.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`;
          ctx.beginPath(); ctx.arc(gx + 0.5, gy + 0.5, 1.2 + 1.6 * a, 0, 7); ctx.fill();
        }
      }
    };

    const tick = (t) => {
      speed *= 0.8;                                  // speed fades when the pointer stops
      const target = Math.max(0, 1 - speed / 900);   // slower pointer, brighter glow
      glow += (target - glow) * 0.25;
      while (rings.length && ringsDone(rings[0], t)) rings.shift();
      draw(t);
      frame = (Math.abs(target - glow) > 0.005 || speed > 5 || rings.length) ? requestAnimationFrame(tick) : 0;
    };
    const wake = () => { if (!frame) frame = requestAnimationFrame(tick); };

    addEventListener("pointermove", (e) => {
      const dt = Math.max(1, e.timeStamp - lastT);
      speed = Math.max(speed * 0.5, Math.hypot(e.clientX - lastX, e.clientY - lastY) / dt * 1000);
      lastX = e.clientX; lastY = e.clientY; lastT = e.timeStamp;
      x = lastX + OFFSET[0]; y = lastY + OFFSET[1];
      wake();
    }, { passive: true });
    addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      const now = performance.now();
      const near = chain && now - chain.t < CHAIN_MS && Math.hypot(e.clientX - chain.x, e.clientY - chain.y) < CHAIN_PX;
      chain = near && chain.n < RING_MAX ? { ...chain, n: chain.n + 1, t: now } : { x: e.clientX, y: e.clientY, n: 1, t: now };
      rings.push({ x: chain.x, y: chain.y, radius: RING_R0 + RING_STEP * (chain.n - 1), t0: now });
      if (rings.length > 10) rings.shift();
      wake();
    }, { passive: true });
    document.addEventListener("pointerleave", () => { speed = 1e3; wake(); });
    addEventListener("scroll", () => { speed = Math.max(speed, 800); wake(); }, { passive: true });
    addEventListener("resize", resize);
    resize();
  }
})();

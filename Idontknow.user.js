// ==UserScript==
// @name         nhentai Random / Blacklist helper
// @namespace    local.nhentai.helper
// @version      1.1
// @description  Nút Random/Page ngẫu nhiên, tự bỏ qua truyện có tag trong blacklist, stack tag đã bỏ qua, tìm tag trên ehwiki
// @homepageURL  https://github.com/YOUR_USER/YOUR_REPO
// @supportURL   https://github.com/YOUR_USER/YOUR_REPO/issues
// @downloadURL  https://raw.githubusercontent.com/YOUR_USER/YOUR_REPO/main/nhentai-helper.user.js
// @updateURL    https://raw.githubusercontent.com/YOUR_USER/YOUR_REPO/main/nhentai-helper.user.js
// @match        https://nhentai.net/*
// @grant        none
// @noframes
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';

  /* ================== CẤU HÌNH ================== */

  // Thêm tag vào đây (không phân biệt hoa/thường)
  const BLACKLIST = [
        "scat","yaoi","males only","guro" ,"blood","monster","no penetration"
  ];

  const RANDOM_URL = 'https://nhentai.net/random/';
  const STACK_KEY = 'nhh_stack';   // sessionStorage: mất khi đóng tab/web
  const BYPASS_KEY = 'nhh_bypass'; // gallery mở lại từ stack, không bị chặn nữa
  const BOX_ID = 'nhh-box';

  /* ================== TIỆN ÍCH ================== */

  const blackSet = new Set(BLACKLIST.map(t => t.trim().toLowerCase()));

  const load = (key) => {
    try { return JSON.parse(sessionStorage.getItem(key)) || []; }
    catch { return []; }
  };
  const save = (key, val) => {
    try { sessionStorage.setItem(key, JSON.stringify(val)); } catch { /* bỏ qua */ }
  };
  const normPath = (p) => p.replace(/\/+$/, '');

  // Luôn tính lại theo URL hiện tại, không cache
  const pageInfo = () => {
    const p = location.pathname;
    return {
      path: p,
      isGallery: /^\/g\/\d+\/?$/.test(p),       // /g/<id>
      isReader: /^\/g\/\d+\/\d+\/?$/.test(p),   // /g/<id>/<page>
      isTagPage: /^\/tag\/[^/]+/.test(p),       // /tag/<tag>
      isSearchPage: /^\/search/.test(p),        // /search<arg>
    };
  };

  /* ================== KIỂM TRA BLACKLIST ================== */

  let checkToken = 0;

  function checkBlacklist(token, tries) {
    if (token !== checkToken) return; // đã chuyển sang trang khác
    const info = pageInfo();
    if (!info.isGallery) return;
    if (load(BYPASS_KEY).includes(normPath(info.path))) return;

    const els = document.querySelectorAll('span.tags span.name');
    if (els.length === 0) {
      // Nội dung có thể chưa tải xong: thử lại tối đa ~5 giây
      if (tries < 20) setTimeout(() => checkBlacklist(token, tries + 1), 250);
      return;
    }

    const hit = [...els]
      .map(el => el.textContent.trim())
      .find(n => blackSet.has(n.toLowerCase()));

    if (hit) {
      const stack = load(STACK_KEY);
      if (!stack.some(e => e.url === location.href)) {
        stack.push({ url: location.href, tag: hit });
        save(STACK_KEY, stack);
      }
      location.replace(RANDOM_URL);
    }
  }

  /* ================== GIAO DIỆN ================== */

  const makeButton = (label, onClick) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.type = 'button';
    Object.assign(b.style, {
      padding: '6px 12px',
      border: 'none',
      borderRadius: '6px',
      background: 'rgba(237, 37, 83, 0.92)',
      color: '#fff',
      font: 'bold 13px sans-serif',
      cursor: 'pointer',
      boxShadow: '0 2px 6px rgba(0,0,0,.4)',
    });
    b.addEventListener('click', onClick);
    return b;
  };

  function randomPage() {
    const pageOf = (href) => {
      try {
        return parseInt(new URL(href, location.href).searchParams.get('page'), 10) || 0;
      } catch { return 0; }
    };

    const lastLink = document.querySelector('a.last');
    let max = lastLink ? pageOf(lastLink.getAttribute('href')) : 0;

    // Dự phòng: trang cuối có thể không có a.last
    if (!max) {
      document.querySelectorAll('section.pagination a').forEach(a => {
        max = Math.max(max, pageOf(a.getAttribute('href')));
      });
      max = Math.max(max, pageOf(location.href), 1);
    }

    const n = Math.floor(Math.random() * max) + 1;
    const target = new URL(lastLink ? lastLink.href : location.href);
    target.searchParams.set('page', n);
    location.href = target.toString();
  }

  function renderUI() {
    const old = document.getElementById(BOX_ID);
    if (old) old.remove();
    if (!document.body) return;

    const info = pageInfo();
    if (info.isReader) return; // /g/<id>/<page>: không hiện nút nào

    const box = document.createElement('div');
    box.id = BOX_ID;
    Object.assign(box.style, {
      position: 'fixed',
      left: '10px',
      bottom: '10px',
      zIndex: '2147483647',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: '6px',
    });

    // Search (chỉ trên /tag/<tag>)
    if (info.isTagPage) {
      box.appendChild(makeButton('Search', () => {
        const el = document.querySelector('h1 span.name') || document.querySelector('span.name');
        if (!el) return;
        window.open(
          'https://ehwiki.org/wiki/Special:Search?search=' + encodeURIComponent(el.textContent.trim()),
          '_blank'
        );
      }));
    }

    // Nút stack "%s(%d)" — đọc stack mới nhất mỗi lần dựng
    const stack = load(STACK_KEY);
    if (stack.length > 0) {
      const last = stack[stack.length - 1];
      box.appendChild(makeButton(`${last.tag}(${stack.length})`, () => {
        const s = load(STACK_KEY);
        const top = s.pop();
        if (!top) return;
        save(STACK_KEY, s);

        const bypass = load(BYPASS_KEY);
        bypass.push(normPath(new URL(top.url).pathname));
        save(BYPASS_KEY, bypass);

        location.href = top.url;
      }));
    }

    // Rd / Pg
    if (info.isTagPage || info.isSearchPage) {
      box.appendChild(makeButton('Pg', randomPage));
    } else {
      box.appendChild(makeButton('Rd', () => { location.href = RANDOM_URL; }));
    }

    document.body.appendChild(box);
  }

  /* ================== THEO DÕI ĐỔI TRANG ================== */

  let lastHref = null;

  function route() {
    lastHref = location.href;
    const token = ++checkToken;
    renderUI();
    checkBlacklist(token, 0);
  }

  // Quay lại/tiến tới từ bộ nhớ đệm trình duyệt (bfcache)
  window.addEventListener('pageshow', route);
  window.addEventListener('popstate', route);
  window.addEventListener('hashchange', route);

  // Đổi URL bằng history API (không tải lại trang)
  for (const m of ['pushState', 'replaceState']) {
    const orig = history[m];
    history[m] = function () {
      const r = orig.apply(this, arguments);
      setTimeout(route, 0);
      return r;
    };
  }

  // Dự phòng: URL đổi hoặc nút bị mất/thừa so với trang hiện tại
  setInterval(() => {
    if (!document.body) return;
    const needBox = !pageInfo().isReader;
    const hasBox = !!document.getElementById(BOX_ID);
    if (location.href !== lastHref || needBox !== hasBox) route();
  }, 400);

  route();
})();

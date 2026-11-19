/* Satchel — a pocket file viewer. Plain classic script: no modules, no build step.
   Files are read with the File API and never leave the device. */
(function () {
  'use strict';

  var APP_NAME = 'Satchel';
  var SETTINGS_KEY = 'pocketViewer.settings';
  var TEXT_SIZES = [14, 16, 18, 20, 22];
  var MB = 1024 * 1024;
  var PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/';
  var HLJS = 'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/';
  var LIB = {
    pdf: PDFJS + 'build/pdf.min.js',
    pdfWorker: PDFJS + 'build/pdf.worker.min.js',
    cmaps: PDFJS + 'cmaps/',
    fonts: PDFJS + 'standard_fonts/',
    marked: 'https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js',
    purify: 'https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.1.6/purify.min.js',
    hljs: HLJS + 'highlight.min.js',
    hljsLight: HLJS + 'styles/github.min.css',
    hljsDark: HLJS + 'styles/github-dark.min.css',
    jszip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
    mammoth: 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js'
  };

  /* ================================================================
     Small helpers
     ================================================================ */
  function $(id) { return document.getElementById(id); }

  function h(tag, props, kids) {
    var el = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    if (kids != null) add(el, kids);
    return el;
  }
  function add(el, kids) {
    (Array.isArray(kids) ? kids : [kids]).forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function fmtInt(n) { return Number(n).toLocaleString('en-US'); }
  function fmtSize(n) {
    if (n < MB) return (n / 1024).toFixed(n < 10 * 1024 ? 1 : 0) + ' KB';
    return (n / MB).toFixed(n < 100 * MB ? 1 : 0) + ' MB';
  }
  function fmtDuration(s) {
    if (!isFinite(s)) return 'unknown';
    s = Math.round(s);
    var hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    return (hh ? hh + ':' + String(mm).padStart(2, '0') : mm) + ':' + String(ss).padStart(2, '0');
  }
  function ago(t) {
    var sec = (Date.now() - t) / 1000;
    if (sec < 60) return 'just now';
    var min = Math.floor(sec / 60);
    if (min < 60) return min + ' min ago';
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var then = new Date(t); then.setHours(0, 0, 0, 0);
    var days = Math.round((today - then) / 864e5);
    if (days <= 0) return Math.floor(min / 60) + ' h ago';
    if (days === 1) return 'yesterday';
    if (days < 7) return days + ' days ago';
    return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: days > 300 ? 'numeric' : undefined });
  }
  function extOf(name) {
    var n = String(name || '').toLowerCase();
    var base = n.split('/').pop();
    if (base === 'dockerfile' || base === 'makefile' || base === 'gnumakefile') return base === 'gnumakefile' ? 'makefile' : base;
    var i = base.lastIndexOf('.');
    return i > 0 ? base.slice(i + 1) : '';
  }
  function userError(msg) { var e = new Error(msg); e.userMessage = msg; return e; }

  var ICONS = {
    back: '<path d="M15 18l-6-6 6-6"/>',
    more: '<circle cx="12" cy="5" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="19" r="1.4" fill="currentColor"/>',
    close: '<path d="M18 6L6 18M6 6l12 12"/>',
    up: '<path d="M18 15l-6-6-6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    right: '<path d="M9 6l6 6-6 6"/>',
    open: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 11v5M9.5 13.5L12 11l2.5 2.5"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    code: '<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M14 5l-4 14"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>',
    file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    minus: '<path d="M5 12h14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    wrap: '<path d="M3 6h18M3 12h15a3 3 0 0 1 0 6h-4M3 18h7"/><path d="M16 16l-2 2 2 2"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.01"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    expand: '<path d="M7 9l5-5 5 5M7 15l5 5 5-5"/>',
    collapse: '<path d="M7 4l5 5 5-5M7 20l5-5 5 5"/>',
    binary: '<path d="M6 4v6M4 4h2M4 10h4M14 4h4v6h-4zM14 14v6M12 14h2M12 20h4M4 14h4v6H4z"/>'
  };
  function ic(name) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>'; }

  var toastTimer = 0;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  /* ================================================================
     Formats
     ================================================================ */
  var FORMAT_INFO = {
    pdf: ['PDF document', 'PDF'], markdown: ['Markdown', 'MD'], docx: ['Word document', 'DOC'],
    xlsx: ['Excel workbook', 'XLS'], csv: ['Table (CSV)', 'CSV'], json: ['JSON', 'JSON'],
    code: ['Source code', 'CODE'], text: ['Plain text', 'TXT'], image: ['Image', 'IMG'],
    audio: ['Audio', 'AUD'], video: ['Video', 'VID'], html: ['HTML page', 'HTML'],
    zip: ['ZIP archive', 'ZIP'], hex: ['Binary (hex view)', 'BIN']
  };
  var CODE_LANG = {
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
    py: 'python', rb: 'ruby', go: 'go', rs: 'rust', java: 'java', kt: 'kotlin', kts: 'kotlin', swift: 'swift',
    dart: 'dart', c: 'c', h: 'c', cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp', cs: 'csharp',
    php: 'php', sh: 'bash', bash: 'bash', zsh: 'bash', ps1: 'powershell', sql: 'sql', css: 'css', scss: 'scss',
    less: 'less', xml: 'xml', xsl: 'xml', plist: 'xml', yaml: 'yaml', yml: 'yaml', toml: 'ini', ini: 'ini',
    cfg: 'ini', conf: 'ini', env: 'bash', properties: 'ini', lua: 'lua', r: 'r', pl: 'perl', pm: 'perl',
    gradle: 'gradle', dockerfile: 'dockerfile', makefile: 'makefile', mk: 'makefile', vue: 'xml', svelte: 'xml',
    graphql: 'graphql', gql: 'graphql', diff: 'diff', patch: 'diff', m: 'objectivec', vb: 'vbnet', bat: 'dos', cmd: 'dos'
  };
  /* Languages missing from the common highlight.js bundle fall back to a close relative. */
  var LANG_FALLBACK = { dart: 'typescript', powershell: 'bash', dockerfile: 'bash', gradle: 'java', dos: 'bash' };
  var LANG_NAME = {
    javascript: 'JavaScript', typescript: 'TypeScript', python: 'Python', ruby: 'Ruby', go: 'Go', rust: 'Rust',
    java: 'Java', kotlin: 'Kotlin', swift: 'Swift', dart: 'Dart', c: 'C', cpp: 'C++', csharp: 'C#', php: 'PHP',
    bash: 'Shell', powershell: 'PowerShell', sql: 'SQL', css: 'CSS', scss: 'SCSS', less: 'Less', xml: 'XML',
    yaml: 'YAML', ini: 'Config', lua: 'Lua', r: 'R', perl: 'Perl', gradle: 'Gradle', dockerfile: 'Dockerfile',
    makefile: 'Makefile', graphql: 'GraphQL', diff: 'Diff', objectivec: 'Objective-C', vbnet: 'VB.NET', dos: 'Batch',
    json: 'JSON', markdown: 'Markdown'
  };
  var EXT_FORMAT = {
    pdf: 'pdf', md: 'markdown', markdown: 'markdown', mdown: 'markdown', mkd: 'markdown', mdx: 'markdown',
    docx: 'docx', xlsx: 'xlsx', xlsm: 'xlsx', csv: 'csv', tsv: 'csv', tab: 'csv',
    json: 'json', geojson: 'json', webmanifest: 'json', jsonc: 'code', map: 'json',
    txt: 'text', log: 'text', text: 'text',
    html: 'html', htm: 'html', xhtml: 'html', zip: 'zip',
    png: 'image', jpg: 'image', jpeg: 'image', jfif: 'image', gif: 'image', webp: 'image', bmp: 'image',
    svg: 'image', avif: 'image', ico: 'image', heic: 'image',
    mp3: 'audio', wav: 'audio', ogg: 'audio', oga: 'audio', opus: 'audio', m4a: 'audio', aac: 'audio', flac: 'audio', weba: 'audio',
    mp4: 'video', m4v: 'video', webm: 'video', mov: 'video', ogv: 'video', mkv: 'video'
  };
  Object.keys(CODE_LANG).forEach(function (e) { if (!EXT_FORMAT[e]) EXT_FORMAT[e] = 'code'; });
  CODE_LANG.jsonc = 'json';
  var MIME_BY_EXT = {
    pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
    bmp: 'image/bmp', svg: 'image/svg+xml', avif: 'image/avif', ico: 'image/x-icon', mp3: 'audio/mpeg', wav: 'audio/wav',
    ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac',
    mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg',
    json: 'application/json', md: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values', txt: 'text/plain',
    html: 'text/html', htm: 'text/html', zip: 'application/zip', xml: 'application/xml',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  };

  function guessFormat(name) { return EXT_FORMAT[extOf(name)] || 'hex'; }

  function startsWith(b, sig, at) {
    at = at || 0;
    if (b.length < at + sig.length) return false;
    for (var i = 0; i < sig.length; i++) if (sig[i] !== null && b[at + i] !== sig[i]) return false;
    return true;
  }

  async function detect(file, name) {
    var head = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
    var ext = extOf(name);
    var byExt = EXT_FORMAT[ext];

    if (startsWith(head, [0x25, 0x50, 0x44, 0x46])) return { format: 'pdf' };
    if (startsWith(head, [0x50, 0x4B, 0x03, 0x04]) || startsWith(head, [0x50, 0x4B, 0x05, 0x06])) {
      try {
        var JSZip = await libs.jszip();
        var zip = await JSZip.loadAsync(file);
        if (zip.file('word/document.xml')) return { format: 'docx', zip: zip };
        if (zip.file('xl/workbook.xml')) return { format: 'xlsx', zip: zip };
        return { format: 'zip', zip: zip };
      } catch (e) {
        if (e && e.userMessage) throw e;
        return { format: (byExt === 'docx' || byExt === 'xlsx') ? byExt : 'zip' };
      }
    }
    if (startsWith(head, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) ||
        startsWith(head, [0xFF, 0xD8, 0xFF]) ||
        startsWith(head, [0x47, 0x49, 0x46, 0x38]) ||
        (startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8)) ||
        (startsWith(head, [0x42, 0x4D, null, null, null, null, 0, 0, 0, 0]) && (!byExt || byExt === 'image'))) {
      return { format: 'image' };
    }
    if (byExt) return { format: byExt };
    var type = file.type || '';
    if (/^image\//.test(type)) return { format: 'image' };
    if (/^audio\//.test(type)) return { format: 'audio' };
    if (/^video\//.test(type)) return { format: 'video' };
    if (head.indexOf(0) === -1) {
      try { new TextDecoder('utf-8', { fatal: true }).decode(head, { stream: true }); return { format: 'text' }; } catch (e) { /* not UTF-8 */ }
    }
    return { format: 'hex' };
  }

  function formatLabel(fmt, name) {
    var base = (FORMAT_INFO[fmt] || FORMAT_INFO.hex)[0];
    var ext = extOf(name);
    if (fmt === 'code' && CODE_LANG[ext]) return base + ' (' + (LANG_NAME[CODE_LANG[ext]] || ext.toUpperCase()) + ')';
    if (fmt === 'csv' && ext === 'tsv') return 'Table (TSV)';
    if (fmt === 'image' && ext) return 'Image (' + ext.toUpperCase() + ')';
    return base;
  }

  /* ================================================================
     Library loading: each one the first time a file needs it
     ================================================================ */
  var scriptCache = {};
  function libError() {
    return userError(navigator.onLine === false
      ? 'The viewer for this format has not been downloaded yet; connect to the internet once and try again.'
      : 'The viewer for this format could not be downloaded.');
  }
  function loadScript(url) {
    if (!scriptCache[url]) {
      scriptCache[url] = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = url;
        s.async = true;
        s.onload = function () { resolve(); };
        s.onerror = function () { delete scriptCache[url]; s.remove(); reject(libError()); };
        document.head.appendChild(s);
      });
    }
    return scriptCache[url];
  }
  function once(fn) {
    var p = null;
    return function () {
      if (!p) p = fn().catch(function (e) { p = null; throw (e && e.userMessage) ? e : libError(); });
      return p;
    };
  }
  var hljsLinks = null;
  var libs = {
    pdf: once(function () {
      return loadScript(LIB.pdf)
        .then(function () { return fetch(LIB.pdfWorker); })
        .then(function (r) { if (!r.ok) throw libError(); return r.blob(); })
        .then(function (b) {
          var lib = window.pdfjsLib;
          lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([b], { type: 'text/javascript' }));
          return lib;
        });
    }),
    marked: once(function () { return loadScript(LIB.marked).then(function () { return window.marked; }); }),
    purify: once(function () { return loadScript(LIB.purify).then(function () { return window.DOMPurify; }); }),
    jszip: once(function () { return loadScript(LIB.jszip).then(function () { return window.JSZip; }); }),
    mammoth: once(function () { return loadScript(LIB.mammoth).then(function () { return window.mammoth; }); }),
    hljs: once(function () {
      if (!hljsLinks) {
        hljsLinks = [h('link', { rel: 'stylesheet', href: LIB.hljsLight }), h('link', { rel: 'stylesheet', href: LIB.hljsDark })];
        hljsLinks.forEach(function (l) { document.head.appendChild(l); });
        syncHljsTheme();
      }
      return loadScript(LIB.hljs).then(function () {
        window.hljs.configure({ ignoreUnescapedHTML: true });
        return window.hljs;
      });
    })
  };
  function syncHljsTheme() {
    if (!hljsLinks) return;
    var dark = isDark();
    hljsLinks[0].disabled = dark;
    hljsLinks[1].disabled = !dark;
  }

  /* ================================================================
     Settings
     ================================================================ */
  var settings = { theme: 'system', textSize: 16 };
  try {
    var saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    if (['system', 'light', 'dark'].indexOf(saved.theme) > -1) settings.theme = saved.theme;
    if (TEXT_SIZES.indexOf(saved.textSize) > -1) settings.textSize = saved.textSize;
  } catch (e) { /* storage unavailable */ }
  var darkQuery = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function isDark() { return settings.theme === 'dark' || (settings.theme === 'system' && !!darkQuery && darkQuery.matches); }
  function applySettings() {
    var root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
    root.style.setProperty('--reading-size', settings.textSize + 'px');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark() ? '#0A4A4E' : '#0E5E63');
    syncHljsTheme();
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* ignore */ }
    applySettings();
  }
  if (darkQuery) {
    var onScheme = function () { applySettings(); };
    if (darkQuery.addEventListener) darkQuery.addEventListener('change', onScheme);
    else if (darkQuery.addListener) darkQuery.addListener(onScheme);
  }

  /* ================================================================
     Recent files (IndexedDB "pocketViewer" / "recent")
     ================================================================ */
  var RECENT_MAX = 20, RECENT_BYTES = 150 * MB;
  var recentUnavailable = false;
  var dbPromise = null;
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise(function (resolve, reject) {
        if (!window.indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
        var req;
        try { req = indexedDB.open('pocketViewer', 1); } catch (e) { reject(e); return; }
        req.onupgradeneeded = function () {
          if (!req.result.objectStoreNames.contains('recent')) req.result.createObjectStore('recent', { keyPath: 'id' });
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error('IndexedDB failed')); };
        req.onblocked = function () { reject(new Error('IndexedDB blocked')); };
      });
    }
    return dbPromise;
  }
  function idb(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var tx = d.transaction('recent', mode);
        var store = tx.objectStore('recent');
        var result;
        var r = fn(store);
        if (r) r.onsuccess = function () { result = r.result; };
        tx.oncomplete = function () { resolve(result); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error || new Error('aborted')); };
      });
    });
  }
  function recentAll() {
    return idb('readonly', function (s) { return s.getAll(); }).then(function (list) {
      return (list || []).sort(function (a, b) { return b.lastOpened - a.lastOpened; });
    });
  }
  function recentId(file) { return [file.name, file.size, file.lastModified || 0].join('|'); }
  async function recentAdd(frame) {
    var file = frame.file;
    if (file.size > RECENT_BYTES) return;
    var rec = {
      id: recentId(file), file: file, name: frame.name, size: file.size, type: file.type || '',
      format: frame.format, lastOpened: Date.now(), lastModified: file.lastModified || 0
    };
    try {
      await idb('readwrite', function (s) { return s.put(rec); });
      var list = await recentAll();
      var total = list.reduce(function (t, r) { return t + (r.size || 0); }, 0);
      var drop = [];
      while (list.length > RECENT_MAX || total > RECENT_BYTES) {
        var old = list.pop();
        total -= old.size || 0;
        drop.push(old.id);
      }
      if (drop.length) await idb('readwrite', function (s) { drop.forEach(function (id) { s.delete(id); }); });
      recentUnavailable = false;
    } catch (e) {
      recentUnavailable = true;
    }
    renderRecent();
  }
  function recentRemove(id) {
    return idb('readwrite', function (s) { return s.delete(id); }).catch(function () {}).then(renderRecent);
  }
  function recentClear() {
    return idb('readwrite', function (s) { return s.clear(); }).catch(function () {}).then(renderRecent);
  }

  function renderRecent() {
    var list = $('recent-list'), note = $('recent-note'), clearBtn = $('clear-recent');
    return recentAll().then(function (items) {
      list.replaceChildren();
      items.forEach(function (r) {
        var li = h('li', { class: 'recent-item', 'data-name': r.name });
        var open = h('button', { class: 'recent-open', type: 'button', 'aria-label': 'Open ' + r.name }, [
          h('span', { class: 'badge', 'data-f': r.format, text: (FORMAT_INFO[r.format] || FORMAT_INFO.hex)[1] }),
          h('span', { class: 'recent-text' }, [
            h('span', { class: 'recent-name', text: r.name }),
            h('span', { class: 'recent-meta', text: fmtSize(r.size) + ' · ' + ago(r.lastOpened) })
          ])
        ]);
        open.addEventListener('click', function () { openRecent(r.id); });
        var rm = h('button', { class: 'icon-btn recent-remove', type: 'button', 'aria-label': 'Remove ' + r.name + ' from recent', html: ic('close') });
        rm.addEventListener('click', function () { recentRemove(r.id); });
        add(li, [open, rm]);
        list.appendChild(li);
      });
      clearBtn.hidden = !items.length;
      note.hidden = items.length > 0 && !recentUnavailable;
      note.textContent = recentUnavailable ? 'Recent files are unavailable in this browser.' : 'Files you open appear here.';
    }).catch(function () {
      recentUnavailable = true;
      list.replaceChildren();
      clearBtn.hidden = true;
      note.hidden = false;
      note.textContent = 'Recent files are unavailable in this browser.';
    });
  }

  function openRecent(id) {
    idb('readonly', function (s) { return s.get(id); }).then(function (rec) {
      if (!rec || !rec.file) { toast('That file is no longer stored.'); renderRecent(); return; }
      var f = rec.file;
      if (!(f instanceof File)) f = new File([f], rec.name, { type: rec.type, lastModified: rec.lastModified });
      openFile(f, {});
    }).catch(function () { toast('That file could not be read back.'); });
  }

  /* ================================================================
     Navigation: a stack of frames and sheets mirrored in history
     ================================================================ */
  var stack = [];          // entries: { kind: 'frame', ... } | { kind: 'sheet' }
  var currentFrame = null; // the frame shown in the viewer
  var currentView = null;  // its rendered view

  function pushEntry(entry) {
    stack.push(entry);
    history.pushState({ sv: stack.length }, '');
  }
  function topEntry() { return stack[stack.length - 1]; }
  function topFrame() {
    for (var i = stack.length - 1; i >= 0; i--) if (stack[i].kind === 'frame') return stack[i];
    return null;
  }
  window.addEventListener('popstate', function (e) {
    var target = (e.state && e.state.sv) || 0;
    if (target > stack.length) { history.replaceState({ sv: stack.length }, ''); return; }
    while (stack.length > target) {
      var top = stack.pop();
      if (top.kind === 'sheet') hideSheet();
      else if (top === currentFrame) destroyView();
    }
    var f = topFrame();
    if (!f) showHome();
    else if (f !== currentFrame) renderFrame(f);
  });

  function showHome() {
    currentFrame = null;
    destroyView();
    $('viewer').classList.remove('active');
    $('home').classList.add('active');
    document.title = APP_NAME;
    renderRecent();
  }
  function showViewer() {
    $('home').classList.remove('active');
    $('viewer').classList.add('active');
  }
  function closeAll() { if (stack.length) history.go(-stack.length); }

  /* ================================================================
     Sheets
     ================================================================ */
  var sheetOpen = false;
  var sheetReturnFocus = null;
  function openSheet(title, body) {
    $('sheet-title').textContent = title;
    var sb = $('sheet-body');
    sb.replaceChildren();
    add(sb, body);
    if (!sheetOpen) {
      sheetReturnFocus = document.activeElement;
      pushEntry({ kind: 'sheet' });
      sheetOpen = true;
      $('sheet').classList.add('open');
      $('sheet').setAttribute('aria-hidden', 'false');
      $('sheet-backdrop').classList.add('open');
    }
    $('sheet').scrollTop = 0;
    setTimeout(function () {
      var first = $('sheet-body').querySelector('input, button, a[href]') || $('sheet-close');
      if (first && sheetOpen) first.focus({ preventScroll: true });
    }, 30);
  }
  function hideSheet() {
    sheetOpen = false;
    $('sheet').classList.remove('open');
    $('sheet').setAttribute('aria-hidden', 'true');
    $('sheet-backdrop').classList.remove('open');
    var active = document.activeElement;
    var focusLost = !active || active === document.body || $('sheet').contains(active);
    if (focusLost && sheetReturnFocus && document.contains(sheetReturnFocus)) { try { sheetReturnFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    sheetReturnFocus = null;
  }
  function closeSheet() {
    if (sheetOpen && topEntry() && topEntry().kind === 'sheet') history.back();
    else if (sheetOpen) hideSheet();
  }

  function menuList(items) {
    return h('ul', { class: 'menu-list' }, items.map(function (it) {
      var b = h('button', { type: 'button', html: ic(it.icon) + '<span>' + esc(it.label) + '</span>' });
      b.addEventListener('click', it.run);
      return h('li', null, b);
    }));
  }

  /* ================================================================
     Viewer frames
     ================================================================ */
  function openFile(file, opts) {
    opts = opts || {};
    var frame = { kind: 'frame', file: file, name: file.name || 'Untitled', fromZip: !!opts.fromZip, format: null, zip: null, scrollTop: 0, stored: false };
    pushEntry(frame);
    renderFrame(frame);
  }

  function setVState(fmt, state) {
    var v = $('viewer');
    v.setAttribute('data-format', fmt);
    v.setAttribute('data-state', state);
  }

  function makeView(frame) {
    return {
      frame: frame, alive: true, format: null, cleanups: [], urls: [],
      findRoot: null, toggleSource: false, sourceMode: false,
      body: $('viewer-body'),
      url: function (blob) { var u = URL.createObjectURL(blob); this.urls.push(u); return u; },
      onClose: function (fn) { this.cleanups.push(fn); }
    };
  }
  function resetView(view) {
    closeFind();
    view.cleanups.splice(0).forEach(function (fn) { try { fn(); } catch (e) { /* ignore */ } });
    view.urls.splice(0).forEach(function (u) { URL.revokeObjectURL(u); });
    view.findRoot = null;
    view.body.replaceChildren();
  }
  function destroyView() {
    if (!currentView) return;
    currentView.alive = false;
    resetView(currentView);
    currentView = null;
  }
  function showLoading(view) {
    view.body.replaceChildren(h('div', { class: 'loading viewer-scroll', role: 'status' }, [
      h('div', { class: 'spinner', 'aria-hidden': 'true' }),
      h('p', { text: 'Opening ' + view.frame.name + '…' })
    ]));
  }
  function mount(view, root) {
    if (!view.alive) return false;
    view.body.replaceChildren(root);
    return true;
  }

  async function renderFrame(frame) {
    destroyView();
    closeFind();
    currentFrame = frame;
    var view = makeView(frame);
    currentView = view;
    showViewer();
    $('viewer-title').textContent = frame.name;
    document.title = frame.name + ' · ' + APP_NAME;
    var fmt = frame.format || guessFormat(frame.name);
    setVState(fmt, 'loading');
    showLoading(view);
    try {
      if (!frame.format) {
        var r = await detect(frame.file, frame.name);
        frame.format = r.format;
        frame.zip = r.zip || null;
      }
      if (!view.alive) return;
      if (!frame.fromZip && !frame.stored) { frame.stored = true; recentAdd(frame); }
      await runViewer(view, frame.format);
    } catch (err) {
      if (view.alive) showError(view, err);
    }
  }

  async function runViewer(view, fmt) {
    view.format = fmt;
    view.toggleSource = false;
    setVState(fmt, 'loading');
    await VIEWERS[fmt](view);
    if (view.alive && view.format === fmt) setVState(fmt, 'ready');
  }

  function rerun(view, fmt) {
    if (!view.alive) return Promise.resolve();
    resetView(view);
    showLoading(view);
    return runViewer(view, fmt || view.format).catch(function (err) { if (view.alive) showError(view, err); });
  }

  function reasonFor(fmt, err) {
    if (err && err.userMessage) return err.userMessage;
    if (err && err.name === 'PasswordException') return 'This PDF is password-protected, which ' + APP_NAME + ' cannot open.';
    var r = {
      pdf: 'This PDF could not be read; it may be damaged or incomplete.',
      docx: 'This Word document could not be read; it may be damaged or not a .docx file.',
      xlsx: 'This workbook could not be read; it may be damaged or not an .xlsx file.',
      zip: 'This archive could not be read; it may be damaged, encrypted or not a ZIP file.',
      image: 'This browser cannot decode this image.',
      markdown: 'This Markdown file could not be read.',
      csv: 'This table could not be read.',
      audio: 'This browser cannot play this audio format.',
      video: 'This browser cannot play this video format.'
    };
    return r[fmt] || 'This file could not be opened.';
  }

  function showError(view, err) {
    if (window.console && err && !err.userMessage) console.warn(err);
    resetView(view);
    setVState(view.format || view.frame.format || 'hex', 'error');
    var hexBtn = h('button', { class: 'btn primary', type: 'button', html: ic('binary') + '<span>Show as hex</span>' });
    hexBtn.addEventListener('click', function () { view.sourceMode = false; rerun(view, 'hex'); });
    var backBtn = h('button', { class: 'btn', type: 'button', html: ic('back') + '<span>Back</span>' });
    backBtn.addEventListener('click', function () { history.back(); });
    view.body.replaceChildren(h('div', { class: 'vroot' }, h('div', { class: 'viewer-scroll' },
      h('div', { class: 'error-card', role: 'alert' }, [
        h('div', { html: ic('alert') }),
        h('h2', { text: view.frame.name }),
        h('p', { text: reasonFor(view.format || view.frame.format, err) }),
        h('div', { class: 'btn-row' }, [hexBtn, backBtn])
      ]))));
  }

  /* ================================================================
     Viewer menu, info, share
     ================================================================ */
  function canFind(view) { return !!(view && (view.findRoot || (view.format === 'json' && !view.sourceMode && view.jsonTree))); }

  function openViewerMenu() {
    var view = currentView;
    if (!view) return;
    var items = [{ icon: 'info', label: 'File info', run: showInfo }];
    if (canFind(view)) items.push({ icon: 'search', label: 'Find', run: function () { closeSheet(); openFind(); } });
    if (view.toggleSource) {
      items.push({ icon: view.sourceMode ? 'eye' : 'code', label: view.sourceMode ? 'Rendered' : 'Source', run: function () {
        closeSheet();
        view.sourceMode = !view.sourceMode;
        rerun(view);
      } });
    }
    items.push({ icon: 'share', label: 'Share', run: shareFile });
    items.push({ icon: 'close', label: 'Close', run: closeAll });
    openSheet(view.frame.name, menuList(items));
  }

  function showInfo() {
    var f = currentFrame;
    if (!f) return;
    var file = f.file;
    var rows = [
      ['Name', f.name],
      ['Size', fmtSize(file.size) + ' (' + fmtInt(file.size) + ' bytes)'],
      ['Type', file.type || MIME_BY_EXT[extOf(f.name)] || 'unknown'],
      ['Modified', file.lastModified ? new Date(file.lastModified).toLocaleString() : 'unknown'],
      ['Format', formatLabel(f.format || 'hex', f.name)]
    ];
    if (f.fromZip) rows.push(['From', 'Inside a ZIP archive']);
    var dl = h('dl', { class: 'info' });
    rows.forEach(function (r) { add(dl, [h('dt', { text: r[0] }), h('dd', { text: r[1] })]); });
    openSheet('File info', dl);
  }

  function shareFile() {
    var f = currentFrame, view = currentView;
    if (!f || !view) return;
    var file = f.file instanceof File ? f.file : new File([f.file], f.name, { type: f.file.type || '' });
    var ok = false;
    try { ok = !!(navigator.canShare && navigator.share && navigator.canShare({ files: [file] })); } catch (e) { ok = false; }
    if (ok) {
      closeSheet();
      navigator.share({ files: [file], title: f.name }).catch(function () {});
      return;
    }
    var a = h('a', { class: 'btn primary', href: view.url(file), download: f.name, html: ic('download') + '<span>Download file</span>' });
    a.addEventListener('click', function () { setTimeout(closeSheet, 100); });
    openSheet('Share', [
      h('p', { text: 'Sharing files is not available in this browser. You can save a copy instead.' }),
      h('div', { class: 'btn-row' }, a)
    ]);
  }

  /* ================================================================
     Find
     ================================================================ */
  var BLOCK_SEL = '.ln,td,th,li,p,h1,h2,h3,h4,h5,h6,pre,blockquote,dt,dd,div';
  var MAX_MARKS = 20000;
  var find = { open: false, marks: [], groups: [], cur: -1, total: 0, timer: 0, q: null };

  function openFind() {
    var view = currentView;
    if (!view) return;
    if (!view.findRoot && view.format === 'json' && !view.sourceMode) {
      view.sourceMode = true;
      rerun(view).then(function () { if (view.findRoot) openFind(); });
      return;
    }
    if (!view.findRoot) return;
    find.open = true;
    $('find-bar').hidden = false;
    var input = $('find-input');
    input.focus();
    input.select();
    if (input.value) runFind();
    else updateFindCount();
  }
  function closeFind() {
    clearMarks();
    find.open = false;
    find.q = null;
    $('find-bar').hidden = true;
  }
  function refreshFind() { if (find.open) runFind(); }
  function clearMarks() {
    var parents = new Set();
    find.marks.forEach(function (m) {
      var p = m.parentNode;
      if (!p) return;
      while (m.firstChild) p.insertBefore(m.firstChild, m);
      p.removeChild(m);
      parents.add(p);
    });
    parents.forEach(function (p) { p.normalize(); });
    find.marks = []; find.groups = []; find.cur = -1; find.total = 0;
  }
  function runFind() {
    clearMarks();
    var view = currentView;
    var root = view && view.findRoot;
    var q = $('find-input').value;
    find.q = q;
    if (!root || !q || !root.isConnected) { updateFindCount(); return; }

    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    var nodes = [], starts = [], text = '', lastBlock = null, n;
    while ((n = walker.nextNode())) {
      var p = n.parentElement;
      if (!p || p.closest('script,style')) continue;
      var block = p.closest(BLOCK_SEL);
      if (block !== lastBlock) { if (text) text += '\n'; lastBlock = block; }
      nodes.push(n); starts.push(text.length); text += n.data;
    }
    var re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    var matches = [], m;
    while ((m = re.exec(text))) {
      matches.push([m.index, m.index + m[0].length]);
      if (!m[0].length) re.lastIndex++;
    }
    find.total = matches.length;

    var segs = [], k = 0;
    for (var i = 0; i < matches.length && i < MAX_MARKS; i++) {
      var s = matches[i][0], e = matches[i][1];
      while (k < nodes.length - 1 && starts[k] + nodes[k].data.length <= s) k++;
      for (var j = k; j < nodes.length && starts[j] < e; j++) {
        var from = Math.max(s, starts[j]) - starts[j];
        var to = Math.min(e, starts[j] + nodes[j].data.length) - starts[j];
        if (to > from) segs.push({ k: j, from: from, to: to, m: i });
      }
    }
    var groups = [];
    for (var g = segs.length - 1; g >= 0; g--) {
      var sg = segs[g], node = nodes[sg.k];
      if (sg.to < node.data.length) node.splitText(sg.to);
      var mid = sg.from > 0 ? node.splitText(sg.from) : node;
      var mark = document.createElement('mark');
      mark.className = 'find-hit';
      mid.parentNode.insertBefore(mark, mid);
      mark.appendChild(mid);
      (groups[sg.m] || (groups[sg.m] = [])).unshift(mark);
      find.marks.push(mark);
    }
    find.groups = groups;
    find.cur = groups.length ? 0 : -1;
    showCurrent();
  }
  function showCurrent() {
    find.marks.forEach(function (mk) { mk.classList.remove('cur'); });
    var grp = find.groups[find.cur];
    if (grp) {
      grp.forEach(function (mk) { mk.classList.add('cur'); });
      grp[0].scrollIntoView({ block: 'center', inline: 'center' });
    }
    updateFindCount();
  }
  function updateFindCount() {
    $('find-count').textContent = find.total ? (find.cur + 1) + ' of ' + fmtInt(find.total) : (find.q ? 'No matches' : '0 of 0');
    $('find-prev').disabled = $('find-next').disabled = find.groups.length < 2;
  }
  function stepFind(d) {
    if ($('find-input').value !== find.q) { runFind(); return; }
    if (!find.groups.length) return;
    find.cur = (find.cur + d + find.groups.length) % find.groups.length;
    showCurrent();
  }

  /* ================================================================
     Shared building blocks
     ================================================================ */
  function subbar(info, buttons) {
    return h('div', { class: 'subbar' }, [h('span', { class: 'subbar-info', text: info || '' })].concat(buttons || []));
  }
  function chip(icon, label, pressed, onClick, aria) {
    var b = h('button', { class: 'chip', type: 'button', 'aria-pressed': pressed == null ? null : String(!!pressed), 'aria-label': aria || null, html: ic(icon) + (label ? '<span>' + esc(label) + '</span>' : '') });
    b.addEventListener('click', onClick);
    return b;
  }
  function notice(text, cls) { return h('p', { class: 'notice' + (cls ? ' ' + cls : ''), text: text }); }

  /* Split highlight.js HTML into lines, re-opening spans that cross a line break. */
  function splitHighlighted(html) {
    var lines = [], open = [], cur = '';
    var re = /<span[^>]*>|<\/span>|\n|[^<\n]+/g, m;
    while ((m = re.exec(html))) {
      var t = m[0];
      if (t === '\n') { lines.push(cur + '</span>'.repeat(open.length)); cur = open.join(''); }
      else if (t === '</span>') { open.pop(); cur += t; }
      else if (t.charAt(0) === '<') { open.push(t); cur += t; }
      else cur += t;
    }
    lines.push(cur + '</span>'.repeat(open.length));
    return lines;
  }

  function resolveLang(hljs, lang) {
    if (!lang) return null;
    if (hljs.getLanguage(lang)) return lang;
    var fb = LANG_FALLBACK[lang];
    return fb && hljs.getLanguage(fb) ? fb : null;
  }

  /* A line-numbered, optionally highlighted text view. */
  async function codeBlock(view, text, o) {
    o = o || {};
    text = text.replace(/\r\n?/g, '\n');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    if (text.slice(-1) === '\n') text = text.slice(0, -1);
    var html = null;
    if (o.highlight && o.lang) {
      try {
        var hl = await libs.hljs();
        var lang = resolveLang(hl, o.lang);
        if (lang) html = hl.highlight(text, { language: lang, ignoreIllegals: true }).value;
      } catch (e) { html = null; /* show it plain */ }
    }
    if (!view.alive) return;
    var lines = html != null ? splitHighlighted(html) : esc(text).split('\n');
    var wrap = !!o.wrap;
    var code = h('div', { class: 'code' + (wrap ? ' wrap' : '') });
    code.style.setProperty('--gw', String(lines.length).length + 'ch');
    code.innerHTML = '<div class="ln"><span class="lc">' + lines.join('</span></div><div class="ln"><span class="lc">') + '</span></div>';
    var wrapBtn = chip('wrap', 'Wrap', wrap, function () {
      wrap = !wrap;
      code.classList.toggle('wrap', wrap);
      wrapBtn.setAttribute('aria-pressed', String(wrap));
    });
    var info = (o.label ? o.label + ' · ' : '') + fmtInt(lines.length) + (lines.length === 1 ? ' line' : ' lines');
    var scroll = h('div', { class: 'viewer-scroll code-scroll' }, code);
    var root = h('div', { class: 'vroot' }, [subbar(info, (o.buttons || []).concat(wrapBtn))].concat(o.notices || [], [scroll]));
    if (!mount(view, root)) return;
    view.findRoot = code;
    if (o.errorLine && code.children[o.errorLine - 1]) {
      var bad = code.children[o.errorLine - 1];
      bad.classList.add('ln-err');
      bad.scrollIntoView({ block: 'center' });
    }
  }

  var purifyHooked = false;
  function sanitize(DOMPurify, html) {
    if (!purifyHooked) {
      purifyHooked = true;
      DOMPurify.addHook('afterSanitizeAttributes', function (node) {
        if (node.tagName === 'A' && node.hasAttribute('href')) {
          if (node.getAttribute('href').charAt(0) !== '#') {
            node.setAttribute('target', '_blank');
            node.setAttribute('rel', 'noopener noreferrer');
          }
        }
        // Nothing may be fetched from the network: only inline and blob sources survive.
        ['src', 'poster', 'background'].forEach(function (a) {
          if (node.hasAttribute && node.hasAttribute(a) && !/^(data:|blob:)/i.test(node.getAttribute(a).trim())) {
            if (a === 'src') node.setAttribute('data-blocked-src', node.getAttribute(a));
            node.removeAttribute(a);
          }
        });
        if (node.hasAttribute && node.hasAttribute('srcset')) node.removeAttribute('srcset');
      });
    }
    return DOMPurify.sanitize(html, {
      ADD_ATTR: ['target'],
      FORBID_TAGS: ['style', 'form', 'link', 'meta', 'base'],
      FORBID_ATTR: ['style', 'action', 'formaction']
    });
  }
  function replaceBlockedImages(root) {
    root.querySelectorAll('[data-blocked-src]').forEach(function (el) {
      var label = el.getAttribute('alt') || el.getAttribute('title') || 'image';
      el.replaceWith(h('span', { class: 'blocked-img', title: 'External images are not loaded', text: '🖼 ' + label }));
    });
  }

  /* ================================================================
     Viewers
     ================================================================ */
  var VIEWERS = {};

  /* ---------- PDF ---------- */
  VIEWERS.pdf = async function (view) {
    var r = await Promise.all([libs.pdf(), view.frame.file.arrayBuffer()]);
    var pdfjsLib = r[0];
    var task = pdfjsLib.getDocument({
      data: new Uint8Array(r[1]),
      cMapUrl: LIB.cmaps, cMapPacked: true,
      standardFontDataUrl: LIB.fonts,
      isEvalSupported: false
    });
    view.onClose(function () { try { task.destroy(); } catch (e) { /* ignore */ } });
    var doc = await task.promise;
    if (!view.alive) return;
    var p1 = await doc.getPage(1);
    if (!view.alive) return;
    var vp1 = p1.getViewport({ scale: 1 });
    var n = doc.numPages;
    var zoom = 1;
    var STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

    var pagesEl = h('div', { class: 'pdf-pages' });
    var scroll = h('div', { class: 'viewer-scroll pdf-scroll' }, pagesEl);
    var pill = h('button', { class: 'pdf-pill', type: 'button', 'aria-label': 'Go to page', text: 'Page 1 / ' + n });
    var zoomLabel = h('span', { class: 'zoom-label', 'aria-live': 'polite', text: '100%' });
    var minus = chip('minus', '', null, function () { stepZoom(-1); }, 'Zoom out');
    var plus = chip('plus', '', null, function () { stepZoom(1); }, 'Zoom in');
    var root = h('div', { class: 'vroot' }, [subbar(fmtInt(n) + (n === 1 ? ' page' : ' pages'), [minus, zoomLabel, plus]), scroll, pill]);

    var pages = [];
    for (var i = 0; i < n; i++) {
      var el = h('div', { class: 'pdf-page', 'data-page': i + 1, 'aria-label': 'Page ' + (i + 1) });
      pagesEl.appendChild(el);
      pages.push({ i: i + 1, w: vp1.width, h: vp1.height, page: i === 0 ? p1 : null, loading: null, el: el, canvas: null, task: null, want: 0 });
    }
    if (!mount(view, root)) return;

    function baseScale() { return clamp(Math.min(scroll.clientWidth - 32, 1000), 120, 4000) / vp1.width; }
    function sizeOne(p) {
      var b = baseScale() * zoom;
      p.el.style.width = Math.round(p.w * b) + 'px';
      p.el.style.height = Math.round(p.h * b) + 'px';
    }
    function layout() {
      pages.forEach(sizeOne);
      zoomLabel.textContent = Math.round(zoom * 100) + '%';
      minus.disabled = zoom <= 0.5;
      plus.disabled = zoom >= 4;
    }
    function getPage(p) {
      if (p.page) return Promise.resolve(p.page);
      if (!p.loading) {
        p.loading = doc.getPage(p.i).then(function (pg) {
          p.page = pg;
          var v = pg.getViewport({ scale: 1 });
          if (v.width !== p.w || v.height !== p.h) { p.w = v.width; p.h = v.height; sizeOne(p); }
          return pg;
        });
      }
      return p.loading;
    }
    function render(p) {
      if (p.want === zoom) return;
      var z = zoom;
      p.want = z;
      if (p.task) { p.task.cancel(); p.task = null; }
      getPage(p).then(function (pg) {
        if (!view.alive || p.want !== z) return;
        var dpr = window.devicePixelRatio || 1;
        var s = baseScale() * z * dpr;
        var maxS = Math.sqrt(16e6 / (p.w * p.h)); // stay under mobile canvas limits
        if (s > maxS) s = maxS;
        var vp = pg.getViewport({ scale: s });
        var c = document.createElement('canvas');
        c.width = Math.floor(vp.width);
        c.height = Math.floor(vp.height);
        var t = pg.render({ canvasContext: c.getContext('2d'), viewport: vp });
        p.task = t;
        t.promise.then(function () {
          if (p.task !== t) { c.width = c.height = 0; return; }
          p.task = null;
          if (p.canvas) { p.canvas.width = p.canvas.height = 0; p.canvas.remove(); }
          p.canvas = c;
          p.el.appendChild(c);
        }, function () {
          c.width = c.height = 0;
          if (p.task === t) { p.task = null; p.want = 0; }
        });
      }).catch(function () { p.want = 0; });
    }
    function free(p) {
      if (p.task) { p.task.cancel(); p.task = null; }
      if (p.canvas) { p.canvas.width = p.canvas.height = 0; p.canvas.remove(); p.canvas = null; }
      p.want = 0;
    }
    var current = 1;
    function update() {
      if (!view.alive) return;
      var top = scroll.scrollTop, vh = scroll.clientHeight || 600;
      var cur = 1;
      for (var k = 0; k < pages.length; k++) {
        var p = pages[k], y = p.el.offsetTop, ph = p.el.offsetHeight;
        if (y + ph > top - vh && y < top + 2 * vh) render(p);
        else if (y + ph < top - 3 * vh || y > top + 4 * vh) { if (p.canvas || p.task || p.want) free(p); }
        if (y <= top + vh * 0.4) cur = p.i;
      }
      if (cur !== current || !pill.dataset.init) {
        current = cur;
        pill.dataset.init = '1';
        pill.textContent = 'Page ' + cur + ' / ' + n;
      }
    }
    var raf = 0;
    function schedule() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; update(); }); }
    scroll.addEventListener('scroll', schedule, { passive: true });

    function applyZoom(z, fx, fy) {
      z = clamp(z, 0.5, 4);
      if (Math.abs(z - zoom) < 0.001) return;
      if (fx == null) { fx = scroll.clientWidth / 2; fy = scroll.clientHeight / 2; }
      var ratio = z / zoom;
      var cx = scroll.scrollLeft + fx, cy = scroll.scrollTop + fy;
      zoom = z;
      layout();
      scroll.scrollLeft = cx * ratio - fx;
      scroll.scrollTop = cy * ratio - fy;
      update();
    }
    function stepZoom(d) {
      var next = d > 0 ? STEPS.find(function (s) { return s > zoom + 0.001; }) : STEPS.slice().reverse().find(function (s) { return s < zoom - 0.001; });
      if (next) applyZoom(next);
    }

    /* Pinch and double-tap with Pointer Events; native scrolling stays on for one finger. */
    var ptrs = new Map(), pinch = null, lastTap = null, downAt = null, wasPinch = false;
    function rel(x, y) { var rc = scroll.getBoundingClientRect(); return { x: x - rc.left, y: y - rc.top }; }
    scroll.addEventListener('pointerdown', function (e) {
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) { downAt = { x: e.clientX, y: e.clientY, moved: false }; wasPinch = false; }
      if (ptrs.size === 2) {
        var pts = Array.from(ptrs.values());
        var mid = rel((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
        pinch = { d0: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1, z0: zoom, mid: mid, s: 1 };
        pagesEl.style.transformOrigin = (scroll.scrollLeft + mid.x) + 'px ' + (scroll.scrollTop + mid.y) + 'px';
        wasPinch = true;
      }
    });
    scroll.addEventListener('pointermove', function (e) {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 10) downAt.moved = true;
      if (pinch && ptrs.size >= 2) {
        var pts = Array.from(ptrs.values());
        var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        pinch.s = clamp(d / pinch.d0, 0.5 / pinch.z0, 4 / pinch.z0);
        pagesEl.style.transform = 'scale(' + pinch.s + ')';
      }
    });
    function endPtr(e) {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (pinch && ptrs.size < 2) {
        var pz = pinch;
        pinch = null;
        pagesEl.style.transform = '';
        applyZoom(pz.z0 * pz.s, pz.mid.x, pz.mid.y);
      }
      if (e.type === 'pointerup' && ptrs.size === 0 && !wasPinch && downAt && !downAt.moved) {
        var now = Date.now();
        if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
          var pt = rel(e.clientX, e.clientY);
          applyZoom(zoom < 1.5 ? 2 : 1, pt.x, pt.y);
          lastTap = null;
        } else lastTap = { t: now, x: e.clientX, y: e.clientY };
      }
    }
    scroll.addEventListener('pointerup', endPtr);
    scroll.addEventListener('pointercancel', endPtr);
    // Keep the browser from turning a two-finger gesture into a scroll, so the pinch keeps its pointers.
    scroll.addEventListener('touchmove', function (e) { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
    scroll.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return;
      e.preventDefault();
      var pt = rel(e.clientX, e.clientY);
      applyZoom(zoom * Math.exp(-e.deltaY * 0.01), pt.x, pt.y);
    }, { passive: false });
    scroll.addEventListener('dblclick', function (e) { e.preventDefault(); });

    pill.addEventListener('click', function () {
      var input = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: n, value: current, 'aria-label': 'Page number' });
      var go = h('button', { class: 'btn primary', type: 'button', text: 'Go' });
      function jump() {
        var k = clamp(parseInt(input.value, 10) || 1, 1, n);
        closeSheet();
        scroll.scrollTop = pages[k - 1].el.offsetTop - 8;
        update();
      }
      go.addEventListener('click', jump);
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') jump(); });
      openSheet('Go to page', [h('p', { text: 'Page 1 to ' + n }), h('div', { class: 'goto-row' }, [input, go])]);
    });

    function onResize() { layout(); update(); }
    window.addEventListener('resize', onResize);
    view.onClose(function () {
      window.removeEventListener('resize', onResize);
      if (raf) cancelAnimationFrame(raf);
      pages.forEach(free);
      try { doc.destroy(); } catch (e) { /* ignore */ }
    });
    layout();
    update();
  };

  /* ---------- Markdown ---------- */
  function slug(s) {
    return s.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, '').replace(/\s+/g, '-');
  }
  VIEWERS.markdown = async function (view) {
    view.toggleSource = true;
    var text = await view.frame.file.text();
    if (view.sourceMode) {
      await codeBlock(view, text, { lang: 'markdown', highlight: view.frame.file.size <= 2 * MB, wrap: true, label: 'Markdown source' });
      view.toggleSource = true;
      return;
    }
    var r = await Promise.all([libs.marked(), libs.purify()]);
    var marked = r[0], DOMPurify = r[1];
    var html = marked.parse(text.replace(/^﻿/, ''), { gfm: true });
    var article = h('article', { class: 'reading md-body', html: sanitize(DOMPurify, html) });
    replaceBlockedImages(article);

    var heads = [], used = {};
    article.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(function (hd) {
      var base = 'h-' + (slug(hd.textContent) || 'section'), id = base, k = 1;
      while (used[id]) id = base + '-' + (k++);
      used[id] = true;
      hd.id = id;
      if (/^H[1-3]$/.test(hd.tagName)) heads.push(hd);
    });
    article.addEventListener('click', function (e) {
      var a = e.target.closest('a[href^="#"]');
      if (!a) return;
      e.preventDefault();
      var frag = a.getAttribute('href').slice(1);
      try { frag = decodeURIComponent(frag); } catch (err) { /* keep it raw */ }
      if (!frag) return;
      var target = article.querySelector('#h-' + CSS.escape(frag.toLowerCase())) || article.querySelector('#' + CSS.escape(frag));
      if (target) target.scrollIntoView({ block: 'start' });
    });

    var blocks = article.querySelectorAll('pre code');
    if (blocks.length) {
      try {
        var hl = await libs.hljs();
        blocks.forEach(function (c) {
          var m = /language-([\w+#-]+)/.exec(c.className || '');
          var lang = m && resolveLang(hl, m[1].toLowerCase());
          if (lang) {
            c.className = 'language-' + lang;
            hl.highlightElement(c);
          }
        });
      } catch (e) { /* code stays plain */ }
    }
    if (!view.alive) return;
    if (!article.textContent.trim() && !article.querySelector('img,span.blocked-img')) {
      article.appendChild(h('p', { class: 'empty-note', text: 'This Markdown file is empty.' }));
    }

    var buttons = [];
    if (heads.length) {
      buttons.push(chip('list', 'Contents', null, function () {
        var items = heads.map(function (hd) {
          var b = h('a', { href: '#' + hd.id, class: 'lv' + hd.tagName.charAt(1), text: hd.textContent });
          b.addEventListener('click', function (e) {
            e.preventDefault();
            closeSheet();
            setTimeout(function () { hd.scrollIntoView({ block: 'start' }); }, 30);
          });
          return h('li', null, b);
        });
        openSheet('Contents', h('ul', { class: 'menu-list toc' }, items));
      }));
    }
    var scroll = h('div', { class: 'viewer-scroll' }, article);
    var words = (article.textContent.match(/\S+/g) || []).length;
    if (!mount(view, h('div', { class: 'vroot' }, [subbar('Markdown · ' + fmtInt(words) + ' words', buttons), scroll]))) return;
    view.findRoot = article;
  };

  /* ---------- plain text and code ---------- */
  async function viewText(view) {
    var file = view.frame.file, name = view.frame.name, ext = extOf(name);
    var isCode = view.format === 'code';
    var truncated = file.size > 5 * MB;
    var text = await (truncated ? file.slice(0, 5 * MB) : file).text();
    var notices = [];
    if (truncated) notices.push(notice('Showing the first 5 MB of ' + fmtSize(file.size) + '.'));
    else if (isCode && file.size > 2 * MB) notices.push(notice('This file is over 2 MB, so it is shown without highlighting.'));
    var lang = isCode ? CODE_LANG[ext] : null;
    await codeBlock(view, text, {
      lang: lang, highlight: isCode && file.size <= 2 * MB, wrap: !isCode, notices: notices,
      label: isCode ? (LANG_NAME[lang] || 'Code') : 'Text'
    });
  }
  VIEWERS.code = viewText;
  VIEWERS.text = viewText;

  /* ---------- JSON ---------- */
  VIEWERS.json = async function (view) {
    var text = (await view.frame.file.text()).replace(/^﻿/, '');
    var data, error = null;
    try { data = JSON.parse(text); } catch (e) { error = e; }
    if (error) {
      var msg = String(error.message || error);
      var line = null, lm = /line (\d+)/i.exec(msg), pm = /position (\d+)/i.exec(msg);
      if (lm) line = +lm[1];
      else if (pm) line = text.slice(0, +pm[1]).split('\n').length;
      else if (!text.trim()) msg = 'The file is empty.';
      view.jsonTree = false;
      await codeBlock(view, text, {
        lang: 'json', highlight: view.frame.file.size <= 2 * MB, wrap: false, label: 'JSON',
        errorLine: line,
        notices: [notice('Invalid JSON' + (line ? ' on line ' + line : '') + ': ' + msg.replace(/^JSON\.parse: /, ''), 'error-line')]
      });
      return;
    }
    view.toggleSource = true;
    if (view.sourceMode) {
      view.jsonTree = false;
      await codeBlock(view, text, { lang: 'json', highlight: view.frame.file.size <= 2 * MB, wrap: false, label: 'JSON source' });
      view.toggleSource = true;
      return;
    }
    view.jsonTree = true;
    var tree = h('div', { class: 'json-tree', role: 'tree' });
    var nodes = new WeakMap();

    function valueSpan(v) {
      if (v === null) return h('span', { class: 'jv j-null', text: 'null' });
      if (typeof v === 'string') return h('span', { class: 'jv j-str', text: JSON.stringify(v) });
      if (typeof v === 'number') return h('span', { class: 'jv j-num', text: String(v) });
      if (typeof v === 'boolean') return h('span', { class: 'jv j-bool', text: String(v) });
      return h('span', { class: 'jv', text: String(v) });
    }
    function keySpan(key) { return key == null ? null : h('span', { class: 'jk', text: (typeof key === 'number' ? key : JSON.stringify(key)) + ':' }); }
    function build(key, v, depth) {
      if (v === null || typeof v !== 'object') {
        var leaf = h('div', { class: 'jrow jleaf', role: 'treeitem' }, [h('span', { class: 'jcaret' }), keySpan(key), valueSpan(v)]);
        leaf.style.setProperty('--d', depth);
        return leaf;
      }
      var isArr = Array.isArray(v);
      var keys = isArr ? null : Object.keys(v);
      var count = isArr ? v.length : keys.length;
      var openB = isArr ? '[' : '{', closeB = isArr ? ']' : '}';
      var node = h('div', { class: 'jnode', role: 'treeitem', 'aria-expanded': 'false' });
      var row = h('button', { class: 'jrow', type: 'button' }, [
        h('span', { class: 'jcaret', html: ic('right') }), keySpan(key),
        h('span', { class: 'jb', text: openB }),
        h('span', { class: 'jsum', text: '…' + closeB + ' ' + fmtInt(count) + (isArr ? (count === 1 ? ' item' : ' items') : (count === 1 ? ' key' : ' keys')) })
      ]);
      row.style.setProperty('--d', depth);
      var kids = h('div', { class: 'jkids', role: 'group' });
      var close = h('div', { class: 'jrow jclose' }, [h('span', { class: 'jcaret' }), h('span', { class: 'jb', text: closeB })]);
      close.style.setProperty('--d', depth);
      add(node, [row, kids, close]);
      var st = { node: node, built: false, v: v, isArr: isArr, keys: keys, depth: depth, kids: kids };
      nodes.set(node, st);
      return node;
    }
    function ensureKids(st) {
      if (st.built) return;
      st.built = true;
      var frag = document.createDocumentFragment();
      if (st.isArr) st.v.forEach(function (x, i) { frag.appendChild(build(i, x, st.depth + 1)); });
      else st.keys.forEach(function (k) { frag.appendChild(build(k, st.v[k], st.depth + 1)); });
      st.kids.appendChild(frag);
    }
    function setOpen(node, open) {
      var st = nodes.get(node);
      if (!st) return;
      if (open) ensureKids(st);
      node.classList.toggle('open', open);
      node.setAttribute('aria-expanded', String(open));
    }
    function openTo(node, levels) {
      setOpen(node, true);
      if (levels > 1) Array.from(nodes.get(node).kids.children).forEach(function (c) { if (nodes.has(c)) openTo(c, levels - 1); });
    }
    function setAll(open) {
      var top = tree.firstElementChild;
      if (!nodes.has(top)) return;
      var queue = [top];
      while (queue.length) {
        var nd = queue.shift();
        setOpen(nd, open || nd === top);
        if (open || nd === top) Array.from(nodes.get(nd).kids.children).forEach(function (c) { if (nodes.has(c)) queue.push(c); });
        else nd.querySelectorAll('.jnode.open').forEach(function (c) { setOpen(c, false); });
      }
    }
    tree.addEventListener('click', function (e) {
      var row = e.target.closest('button.jrow');
      if (!row) return;
      var node = row.parentElement;
      setOpen(node, !node.classList.contains('open'));
    });
    var top = build(null, data, 0);
    tree.appendChild(top);
    if (nodes.has(top)) openTo(top, 2);
    var buttons = nodes.has(top) ? [
      chip('expand', 'Expand all', null, function () { setAll(true); }),
      chip('collapse', 'Collapse all', null, function () { setAll(false); })
    ] : [];
    var kind = Array.isArray(data) ? 'Array · ' + fmtInt(data.length) + ' items' : (data && typeof data === 'object') ? 'Object · ' + fmtInt(Object.keys(data).length) + ' keys' : 'Value';
    mount(view, h('div', { class: 'vroot' }, [subbar(kind, buttons), h('div', { class: 'viewer-scroll' }, tree)]));
  };

  /* ---------- tables: CSV, TSV and XLSX sheets ---------- */
  function detectDelimiter(text, ext) {
    if (ext === 'tsv' || ext === 'tab') return '\t';
    var sample = text.slice(0, 64 * 1024);
    var lines = [], cur = '', inQ = false;
    for (var i = 0; i < sample.length && lines.length < 10; i++) {
      var ch = sample[i];
      if (ch === '"') inQ = !inQ;
      if ((ch === '\n' || ch === '\r') && !inQ) { if (cur.trim()) lines.push(cur); cur = ''; continue; }
      if (!inQ) cur += ch;
    }
    if (cur.trim() && lines.length < 10) lines.push(cur);
    var best = ',', bestScore = -1;
    [',', ';', '\t'].forEach(function (d) {
      var counts = lines.map(function (l) { return l.split(d).length - 1; });
      var first = counts[0] || 0;
      if (!first) return;
      var consistent = counts.every(function (c) { return c === first; });
      var score = (consistent ? 1000 : 0) + first;
      if (score > bestScore) { bestScore = score; best = d; }
    });
    return best;
  }
  function parseCSV(text, d) {
    var rows = [], row = [], field = '', inQ = false, i = 0, n = text.length, start = 0;
    if (text.charCodeAt(0) === 0xFEFF) i = start = 1;
    for (; i < n; i++) {
      var ch = text.charCodeAt(i);
      if (inQ) {
        if (ch === 34) {
          if (text.charCodeAt(i + 1) === 34) { field += text.slice(start, i + 1); i++; start = i + 1; }
          else { field += text.slice(start, i); inQ = false; start = i + 1; }
        }
        continue;
      }
      if (ch === 34 && field === '' && start === i) { inQ = true; start = i + 1; continue; }
      if (text[i] === d) { row.push(field + text.slice(start, i)); field = ''; start = i + 1; continue; }
      if (ch === 10 || ch === 13) {
        row.push(field + text.slice(start, i)); field = '';
        rows.push(row); row = [];
        if (ch === 13 && text.charCodeAt(i + 1) === 10) i++;
        start = i + 1;
      }
    }
    if (inQ) field += text.slice(start);
    else field += text.slice(start, n);
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    while (rows.length && rows[rows.length - 1].length === 1 && rows[rows.length - 1][0] === '') rows.pop();
    return rows;
  }
  var collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  function toNum(s) {
    if (typeof s !== 'string') return null;
    var t = s.trim();
    if (!t) return null;
    if (/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return parseFloat(t);
    if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) return parseFloat(t.replace(/,/g, ''));
    return null;
  }
  var MAX_ROWS = 5000;
  function renderTable(view, host, rows) {
    host.replaceChildren();
    var ncol = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    if (!rows.length || !ncol) {
      host.appendChild(h('div', { class: 'viewer-scroll' }, h('p', { class: 'empty-note', text: 'This table is empty.' })));
      view.findRoot = null;
      return;
    }
    function pad(r) { var c = r.slice(0, ncol); while (c.length < ncol) c.push(''); return c; }
    var header = pad(rows[0]);
    var data = rows.slice(1).map(function (r, i) { return { r: pad(r), i: i }; });
    var sortCol = -1, sortDir = 0;
    var table = h('table', { class: 'grid' });
    var scroll = h('div', { class: 'viewer-scroll table-scroll' }, table);
    var info = fmtInt(data.length) + (data.length === 1 ? ' row' : ' rows') + ' · ' + ncol + (ncol === 1 ? ' column' : ' columns');
    add(host, [subbar(info)]);
    if (data.length > MAX_ROWS) host.appendChild(notice('Showing the first ' + fmtInt(MAX_ROWS) + ' of ' + fmtInt(data.length) + ' rows.'));
    host.appendChild(scroll);

    function draw() {
      var list = data;
      if (sortDir) {
        var nums = data.map(function (d) { return toNum(d.r[sortCol]); });
        list = data.slice().sort(function (a, b) {
          var va = a.r[sortCol], vb = b.r[sortCol];
          var ea = va.trim() === '', eb = vb.trim() === '';
          if (ea || eb) return ea === eb ? a.i - b.i : (ea ? 1 : -1); // empty cells always last
          var na = nums[a.i], nb = nums[b.i], c;
          if (na != null && nb != null) c = na - nb;
          else if (na != null) c = -1;
          else if (nb != null) c = 1;
          else c = collator.compare(va, vb);
          return (c * sortDir) || (a.i - b.i);
        });
      }
      var out = ['<thead><tr>'];
      header.forEach(function (t, c) {
        var ind = c === sortCol && sortDir ? (sortDir > 0 ? '▲' : '▼') : '';
        var aria = c === sortCol && sortDir ? (sortDir > 0 ? 'ascending' : 'descending') : 'none';
        out.push('<th scope="col" aria-sort="' + aria + '"><button type="button" data-c="' + c + '"><span>' + (esc(t) || '&nbsp;') + '</span><span class="sort-ind" aria-hidden="true">' + ind + '</span></button></th>');
      });
      out.push('</tr></thead><tbody>');
      var shown = list.length > MAX_ROWS ? list.slice(0, MAX_ROWS) : list;
      for (var i = 0; i < shown.length; i++) {
        var r = shown[i].r;
        out.push('<tr data-i="' + shown[i].i + '">');
        for (var c = 0; c < ncol; c++) out.push('<td><div class="cv">' + esc(r[c]) + '</div></td>');
        out.push('</tr>');
      }
      out.push('</tbody>');
      table.innerHTML = out.join('');
      requestAnimationFrame(markCut);
      refreshFind();
    }
    function markCut() {
      var cells = table.querySelectorAll('td .cv');
      for (var i = 0; i < cells.length; i++) if (cells[i].scrollWidth > cells[i].clientWidth + 1) cells[i].classList.add('cut');
    }
    table.addEventListener('click', function (e) {
      var btn = e.target.closest('th button');
      if (btn) {
        var c = +btn.getAttribute('data-c');
        if (c !== sortCol) { sortCol = c; sortDir = 1; }
        else if (sortDir === 1) sortDir = -1;
        else if (sortDir === -1) { sortDir = 0; sortCol = -1; }
        else sortDir = 1;
        draw();
        return;
      }
      var cv = e.target.closest('td .cv');
      if (cv && cv.scrollWidth > cv.clientWidth + 1) {
        var td = cv.parentElement, tr = td.parentElement;
        var col = td.cellIndex, rowIdx = +tr.getAttribute('data-i');
        var name = header[col] || 'Column ' + (col + 1);
        openSheet(name, h('p', { class: 'cell-full', text: data[rowIdx].r[col] }));
      }
    });
    view.findRoot = table;
    draw();
  }

  VIEWERS.csv = async function (view) {
    var text = await view.frame.file.text();
    var rows = parseCSV(text, detectDelimiter(text, extOf(view.frame.name)));
    var host = h('div', { class: 'table-host' });
    if (!mount(view, h('div', { class: 'vroot' }, host))) return;
    renderTable(view, host, rows);
  };

  /* XLSX: JSZip + DOMParser, no spreadsheet library. */
  function xmlDoc(s) {
    var d = new DOMParser().parseFromString(s, 'application/xml');
    if (d.getElementsByTagName('parsererror').length) throw userError('This workbook contains XML that could not be read.');
    return d;
  }
  function byName(node, name) { return Array.prototype.slice.call(node.getElementsByTagNameNS('*', name)); }
  function childNamed(node, name) {
    for (var c = node.firstElementChild; c; c = c.nextElementSibling) if (c.localName === name) return c;
    return null;
  }
  function richText(el) {
    return byName(el, 't').filter(function (t) { return t.parentNode.localName !== 'rPh'; }).map(function (t) { return t.textContent; }).join('');
  }
  function resolvePath(base, target) {
    if (target.charAt(0) === '/') return target.slice(1);
    var parts = (base + target).split('/'), out = [];
    parts.forEach(function (p) { if (p === '..') out.pop(); else if (p && p !== '.') out.push(p); });
    return out.join('/');
  }
  function colIndex(ref) {
    var n = 0;
    for (var i = 0; i < ref.length; i++) {
      var c = ref.charCodeAt(i);
      if (c >= 65 && c <= 90) n = n * 26 + (c - 64);
      else if (c >= 97 && c <= 122) n = n * 26 + (c - 96);
      else break;
    }
    return n - 1;
  }
  var DATE_FMT_IDS = { 14: 'date', 15: 'date', 16: 'date', 17: 'date', 18: 'time', 19: 'time', 20: 'time', 21: 'time', 22: 'datetime', 45: 'time', 46: 'time', 47: 'time' };
  function fmtKind(code) {
    var c = code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    var hasDate = /[dy]|m{3,}/i.test(c);
    var hasTime = /[hs]/i.test(c);
    if (hasDate && hasTime) return 'datetime';
    if (hasDate) return 'date';
    if (hasTime && /h/i.test(c)) return 'time';
    return null;
  }
  function fmtSerial(v, kind) {
    var d = new Date(Math.round((v - 25569) * 864e5));
    if (isNaN(d)) return String(v);
    var p = function (x) { return String(x).padStart(2, '0'); };
    var date = d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
    var time = p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()) + (d.getUTCSeconds() ? ':' + p(d.getUTCSeconds()) : '');
    if (kind === 'time') return time;
    if (kind === 'datetime') return date + ' ' + time;
    return date;
  }
  function fmtNumber(v) {
    var n = Number(v);
    if (!isFinite(n)) return v;
    if (/^-?\d+$/.test(v)) return v;
    return String(parseFloat(n.toPrecision(15)));
  }
  async function readWorkbook(zip) {
    var text = function (p) { var f = zip.file(p); return f ? f.async('string') : Promise.resolve(null); };
    var wbXml = await text('xl/workbook.xml');
    if (!wbXml) throw userError('This workbook has no sheet list.');
    var wb = xmlDoc(wbXml);
    var rels = {}, relTypes = {};
    var relsXml = await text('xl/_rels/workbook.xml.rels');
    if (relsXml) byName(xmlDoc(relsXml), 'Relationship').forEach(function (r) {
      rels[r.getAttribute('Id')] = r.getAttribute('Target');
      relTypes[(r.getAttribute('Type') || '').split('/').pop()] = r.getAttribute('Target');
    });
    var shared = [];
    var ssXml = await text(relTypes.sharedStrings ? resolvePath('xl/', relTypes.sharedStrings) : 'xl/sharedStrings.xml');
    if (ssXml) shared = byName(xmlDoc(ssXml), 'si').map(richText);

    var dateXf = [];
    var stXml = await text(relTypes.styles ? resolvePath('xl/', relTypes.styles) : 'xl/styles.xml');
    if (stXml) {
      var st = xmlDoc(stXml), custom = {};
      byName(st, 'numFmt').forEach(function (f) { custom[f.getAttribute('numFmtId')] = f.getAttribute('formatCode') || ''; });
      var xfs = byName(st, 'cellXfs')[0];
      if (xfs) Array.prototype.forEach.call(xfs.children, function (xf, i) {
        var id = +xf.getAttribute('numFmtId');
        dateXf[i] = DATE_FMT_IDS[id] || (custom[id] != null ? fmtKind(custom[id]) : null);
      });
    }

    var sheets = byName(wb, 'sheet').map(function (s, i) {
      var rid = null;
      Array.prototype.forEach.call(s.attributes, function (a) { if (a.localName === 'id' && a.prefix) rid = a.value; });
      var target = rels[rid] || ('worksheets/sheet' + (i + 1) + '.xml');
      return { name: s.getAttribute('name') || 'Sheet ' + (i + 1), path: resolvePath('xl/', target), hidden: s.getAttribute('state') === 'hidden' };
    });
    return { sheets: sheets, shared: shared, dateXf: dateXf };
  }
  var MAX_COLS = 1000;
  async function readSheet(zip, wb, sheet) {
    var f = zip.file(sheet.path);
    if (!f) return [];
    var doc = xmlDoc(await f.async('string'));
    var rows = [], maxCol = 0, rIdx = -1;
    byName(doc, 'row').forEach(function (rowEl) {
      var ra = rowEl.getAttribute('r');
      rIdx = ra ? +ra - 1 : rIdx + 1;
      var row = rows[rIdx] || (rows[rIdx] = []);
      var cIdx = -1;
      for (var c = rowEl.firstElementChild; c; c = c.nextElementSibling) {
        if (c.localName !== 'c') continue;
        var ref = c.getAttribute('r');
        cIdx = ref ? colIndex(ref) : cIdx + 1;
        if (cIdx < 0 || cIdx >= MAX_COLS) continue;
        var t = c.getAttribute('t') || 'n';
        var vEl = childNamed(c, 'v');
        var v = vEl ? vEl.textContent : '';
        var out;
        if (t === 's') out = v === '' ? '' : (wb.shared[+v] != null ? wb.shared[+v] : '');
        else if (t === 'b') out = v === '' ? '' : (v === '1' || v === 'true' ? 'TRUE' : 'FALSE');
        else if (t === 'inlineStr') { var is = childNamed(c, 'is'); out = is ? richText(is) : v; }
        else if (t === 'str' || t === 'e' || t === 'd') out = v;
        else if (v === '') out = '';
        else {
          var kind = wb.dateXf[+(c.getAttribute('s') || 0)];
          out = kind ? fmtSerial(+v, kind) : fmtNumber(v);
        }
        if (out !== '') { row[cIdx] = out; if (cIdx + 1 > maxCol) maxCol = cIdx + 1; }
      }
    });
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i] || (rows[i] = []);
      for (var j = 0; j < maxCol; j++) if (r[j] == null) r[j] = '';
    }
    while (rows.length && rows[rows.length - 1].every(function (x) { return x === ''; })) rows.pop();
    return rows;
  }
  VIEWERS.xlsx = async function (view) {
    var frame = view.frame;
    var zip = frame.zip || (frame.zip = await (await libs.jszip()).loadAsync(frame.file));
    var wb = await readWorkbook(zip);
    if (!wb.sheets.length) throw userError('This workbook has no sheets.');
    if (!view.alive) return;
    var host = h('div', { class: 'table-host' });
    var tabs = h('div', { class: 'sheet-tabs', role: 'tablist', 'aria-label': 'Sheets' });
    var cache = [];
    var buttons = wb.sheets.map(function (s, i) {
      var b = h('button', { type: 'button', role: 'tab', 'aria-selected': 'false', title: s.name, text: s.name + (s.hidden ? ' (hidden)' : '') });
      b.addEventListener('click', function () { show(i).catch(function (e) { showError(view, e); }); });
      tabs.appendChild(b);
      return b;
    });
    async function show(i) {
      buttons.forEach(function (b, k) { b.setAttribute('aria-selected', String(k === i)); });
      buttons[i].scrollIntoView({ inline: 'nearest', block: 'nearest' });
      if (!cache[i]) cache[i] = await readSheet(zip, wb, wb.sheets[i]);
      if (!view.alive) return;
      renderTable(view, host, cache[i]);
    }
    if (!mount(view, h('div', { class: 'vroot' }, [host, tabs]))) return;
    await show(0);
  };

  /* ---------- DOCX ---------- */
  VIEWERS.docx = async function (view) {
    var r = await Promise.all([libs.mammoth(), libs.purify(), view.frame.file.arrayBuffer()]);
    var mammoth = r[0], DOMPurify = r[1];
    var result = await mammoth.convertToHtml({ arrayBuffer: r[2] });
    if (!view.alive) return;
    var article = h('article', { class: 'reading docx-body', html: sanitize(DOMPurify, result.value || '') });
    replaceBlockedImages(article);
    if (!article.textContent.trim() && !article.querySelector('img')) article.appendChild(h('p', { class: 'empty-note', text: 'This document has no text.' }));
    var words = (article.textContent.match(/\S+/g) || []).length;
    if (!mount(view, h('div', { class: 'vroot' }, [subbar('Word document · ' + fmtInt(words) + ' words'), h('div', { class: 'viewer-scroll' }, article)]))) return;
    view.findRoot = article;
  };

  /* ---------- images ---------- */
  function svgSize(text) {
    var m = /<svg\b[^>]*>/i.exec(text);
    if (!m) return null;
    var tag = m[0];
    var w = /\bwidth\s*=\s*["']?([\d.]+)(px)?["'\s>]/i.exec(tag), hh = /\bheight\s*=\s*["']?([\d.]+)(px)?["'\s>]/i.exec(tag);
    if (w && hh) return [parseFloat(w[1]), parseFloat(hh[1])];
    var vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
    if (vb) return [parseFloat(vb[1]), parseFloat(vb[2])];
    return null;
  }
  VIEWERS.image = async function (view) {
    var file = view.frame.file, ext = extOf(view.frame.name);
    var head = '';
    var isSvg = ext === 'svg' || file.type === 'image/svg+xml';
    if (!isSvg && file.size < 64 * 1024 * 1024 && !/^image\/(png|jpe?g|gif|webp|bmp|avif)/.test(file.type)) {
      head = await file.slice(0, 512).text();
      isSvg = /<svg[\s>]/i.test(head);
    }
    if (isSvg) view.toggleSource = true;
    if (isSvg && view.sourceMode) {
      await codeBlock(view, await file.text(), { lang: 'xml', highlight: file.size <= 2 * MB, wrap: true, label: 'SVG source' });
      view.toggleSource = true;
      return;
    }
    var svgText = isSvg ? await file.text() : null;
    // SVG goes through <img> from a Blob URL — never inlined, so its scripts cannot run.
    var blob = isSvg ? new Blob([file], { type: 'image/svg+xml' }) : file;
    var img = h('img', { alt: view.frame.name, draggable: 'false', decoding: 'async' });
    var stage = h('div', { class: 'viewer-scroll img-stage', role: 'img', 'aria-label': view.frame.name }, img);
    var zoomInfo = h('span', { class: 'subbar-info' });
    var root = h('div', { class: 'vroot' }, [h('div', { class: 'subbar' }, zoomInfo), stage]);
    await new Promise(function (resolve, reject) {
      img.onload = resolve;
      img.onerror = function () { reject(userError('This browser cannot decode this image.')); };
      img.src = view.url(blob);
    });
    if (!mount(view, root)) return;

    var nw = img.naturalWidth, nh = img.naturalHeight;
    if (isSvg) {
      var sz = svgSize(svgText);
      if (sz && (!nw || !nh)) { nw = sz[0]; nh = sz[1]; }
    }
    if (!nw || !nh) { nw = 300; nh = 300; }
    img.style.width = nw + 'px';
    img.style.height = nh + 'px';
    zoomInfo.textContent = (isSvg ? 'SVG' : ext.toUpperCase() || 'Image') + ' · ' + Math.round(nw) + ' × ' + Math.round(nh);

    var s0 = 1, k = 1, tx = 0, ty = 0, W = 0, H = 0;
    function fit() {
      W = stage.clientWidth; H = stage.clientHeight;
      s0 = Math.min(W / nw, H / nh);
      if (!isSvg && s0 > 1) s0 = Math.min(s0, Math.max(1, Math.min(4, 256 / Math.max(nw, nh)))); // don't blow small bitmaps up to mush
      clampPan();
      apply();
    }
    function clampPan() {
      var sw = nw * s0 * k, sh = nh * s0 * k;
      tx = sw <= W ? (W - sw) / 2 : clamp(tx, W - sw, 0);
      ty = sh <= H ? (H - sh) / 2 : clamp(ty, H - sh, 0);
    }
    function apply() {
      img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + (s0 * k) + ')';
      stage.classList.toggle('zoomed', k > 1.001);
    }
    function zoomAt(nk, px, py) {
      nk = clamp(nk, 1, 8);
      var ix = (px - tx) / (s0 * k), iy = (py - ty) / (s0 * k);
      k = nk;
      tx = px - ix * s0 * k;
      ty = py - iy * s0 * k;
      clampPan();
      apply();
    }
    var ptrs = new Map(), pinch = null, drag = null, lastTap = null, moved = false, multi = false;
    function local(e) { var r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    stage.addEventListener('pointerdown', function (e) {
      stage.setPointerCapture && stage.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, local(e));
      if (ptrs.size === 1) { drag = { x: e.clientX, y: e.clientY, tx: tx, ty: ty }; moved = false; multi = false; }
      if (ptrs.size === 2) {
        var p = Array.from(ptrs.values());
        var mid = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
        pinch = { d0: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, k0: k, ix: (mid.x - tx) / (s0 * k), iy: (mid.y - ty) / (s0 * k) };
        multi = true;
        drag = null;
      }
    });
    stage.addEventListener('pointermove', function (e) {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, local(e));
      if (pinch && ptrs.size >= 2) {
        var p = Array.from(ptrs.values());
        var mid = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
        k = clamp(pinch.k0 * Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) / pinch.d0, 1, 8);
        tx = mid.x - pinch.ix * s0 * k;
        ty = mid.y - pinch.iy * s0 * k;
        clampPan();
        apply();
      } else if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) > 8) moved = true;
        if (k > 1.001) { tx = drag.tx + dx; ty = drag.ty + dy; clampPan(); apply(); }
      }
    });
    function up(e) {
      if (!ptrs.has(e.pointerId)) return;
      var pt = ptrs.get(e.pointerId);
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (ptrs.size === 1) {
        var rest = Array.from(ptrs.values())[0], r = stage.getBoundingClientRect();
        drag = { x: rest.x + r.left, y: rest.y + r.top, tx: tx, ty: ty };
      }
      if (ptrs.size === 0) {
        drag = null;
        if (e.type === 'pointerup' && !moved && !multi) {
          var now = Date.now();
          if (lastTap && now - lastTap.t < 320 && Math.hypot(pt.x - lastTap.x, pt.y - lastTap.y) < 30) {
            if (k > 1.001) { k = 1; clampPan(); apply(); } else zoomAt(2.5, pt.x, pt.y);
            lastTap = null;
          } else lastTap = { t: now, x: pt.x, y: pt.y };
        }
      }
    }
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      var pt = local(e);
      zoomAt(k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), pt.x, pt.y);
    }, { passive: false });
    window.addEventListener('resize', fit);
    view.onClose(function () { window.removeEventListener('resize', fit); });
    fit();
  };

  /* ---------- audio and video ---------- */
  function viewMedia(view) {
    var isVideo = view.format === 'video';
    var file = view.frame.file;
    var el = h(isVideo ? 'video' : 'audio', { controls: true, preload: 'metadata', playsinline: isVideo ? true : null });
    var dur = h('p', { class: 'media-dur', text: 'Duration: loading…' });
    var kids = isVideo ? [el, h('p', { class: 'media-name', text: view.frame.name }), dur]
      : [h('div', { class: 'media-art', html: ic('music') }), h('p', { class: 'media-name', text: view.frame.name }), dur, el];
    var root = h('div', { class: 'vroot' }, h('div', { class: 'viewer-scroll media-scroll' }, kids));
    view.onClose(function () { try { el.pause(); el.removeAttribute('src'); el.load(); } catch (e) { /* ignore */ } });
    var kind = isVideo ? 'video' : 'audio';
    var unsupported = function () { return userError('This browser cannot play this ' + kind + ' format.'); };
    return new Promise(function (resolve, reject) {
      var done = false;
      function ok() { if (!done) { done = true; resolve(); } }
      el.addEventListener('loadedmetadata', function () {
        dur.textContent = 'Duration: ' + fmtDuration(el.duration);
        ok();
      });
      el.addEventListener('durationchange', function () { if (isFinite(el.duration)) dur.textContent = 'Duration: ' + fmtDuration(el.duration); });
      el.addEventListener('error', function () {
        if (!done) { done = true; reject(unsupported()); }
        else if (view.alive) showError(view, unsupported());
      });
      setTimeout(function () { if (!done) { dur.textContent = 'Duration: unknown'; ok(); } }, 5000);
      if (!mount(view, root)) { ok(); return; }
      el.src = view.url(file);
    });
  }
  VIEWERS.audio = viewMedia;
  VIEWERS.video = viewMedia;

  /* ---------- HTML ---------- */
  var FRAME_CSP = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; media-src data: blob:; style-src \'unsafe-inline\'; font-src data:">';
  VIEWERS.html = async function (view) {
    view.toggleSource = true;
    var text = await view.frame.file.text();
    if (view.sourceMode) {
      await codeBlock(view, text, { lang: 'xml', highlight: view.frame.file.size <= 2 * MB, wrap: true, label: 'HTML source' });
      view.toggleSource = true;
      return;
    }
    // sandbox="" — no scripts, no forms, no same-origin; the CSP also stops any network fetch.
    var frame = h('iframe', { class: 'viewer-scroll html-frame', sandbox: '', referrerpolicy: 'no-referrer', title: view.frame.name });
    var dt = /^\s*<!doctype[^>]*>/i.exec(text);
    frame.srcdoc = dt ? dt[0] + FRAME_CSP + text.slice(dt[0].length) : FRAME_CSP + text;
    mount(view, h('div', { class: 'vroot' }, [subbar('HTML page · scripts are off'), frame]));
  };

  /* ---------- ZIP ---------- */
  var ZIP_MAX_ENTRY = 50 * MB;
  VIEWERS.zip = async function (view) {
    var frame = view.frame;
    var zip = frame.zip || (frame.zip = await (await libs.jszip()).loadAsync(frame.file));
    if (!view.alive) return;
    var root = { dirs: {}, files: [], size: 0 };
    var count = 0, total = 0;
    Object.keys(zip.files).forEach(function (path) {
      var entry = zip.files[path];
      if (/^__MACOSX\//.test(path) || /(^|\/)\.DS_Store$/.test(path)) return;
      var parts = path.split('/').filter(Boolean);
      if (!parts.length) return;
      var node = root;
      var dirParts = entry.dir ? parts : parts.slice(0, -1);
      dirParts.forEach(function (p) { node = node.dirs[p] || (node.dirs[p] = { dirs: {}, files: [], size: 0 }); });
      if (!entry.dir) {
        var size = (entry._data && entry._data.uncompressedSize) || 0;
        node.files.push({ name: parts[parts.length - 1], entry: entry, size: size });
        count++; total += size;
      }
    });
    function sizeOf(nd) {
      var s = nd.files.reduce(function (t, f) { return t + f.size; }, 0);
      Object.keys(nd.dirs).forEach(function (k) { s += sizeOf(nd.dirs[k]); });
      return (nd.size = s);
    }
    sizeOf(root);
    var list = h('ul', { class: 'zip-list' });
    var entries = [];
    function walk(nd, depth) {
      Object.keys(nd.dirs).sort(collator.compare).forEach(function (k) {
        var d = nd.dirs[k];
        var li = h('li', { class: 'zip-row zip-dir' }, [h('span', { html: ic('folder') }), h('span', { class: 'zip-name', text: k + '/' }), h('span', { class: 'zip-size', text: fmtSize(d.size) })]);
        li.style.setProperty('--d', Math.min(depth, 8));
        list.appendChild(li);
        walk(d, depth + 1);
      });
      nd.files.sort(function (a, b) { return collator.compare(a.name, b.name); }).forEach(function (f) {
        var b = h('button', { class: 'zip-row', type: 'button', 'data-idx': entries.length, 'aria-label': 'Open ' + f.name + ', ' + fmtSize(f.size) }, [
          h('span', { html: ic('file') }), h('span', { class: 'zip-name', text: f.name }), h('span', { class: 'zip-size', text: fmtSize(f.size) })
        ]);
        b.style.setProperty('--d', Math.min(depth, 8));
        entries.push(f);
        list.appendChild(h('li', null, b));
      });
    }
    walk(root, 0);
    if (!count) list.appendChild(h('li', { class: 'empty-note', text: 'This archive is empty.' }));
    var scroll = h('div', { class: 'viewer-scroll' }, list);
    var busy = false;
    list.addEventListener('click', function (e) {
      var b = e.target.closest('button.zip-row');
      if (!b || busy) return;
      var f = entries[+b.getAttribute('data-idx')];
      if (f.size > ZIP_MAX_ENTRY) { toast(f.name + ' is over 50 MB uncompressed, too large to open here.'); return; }
      busy = true;
      frame.scrollTop = scroll.scrollTop;
      f.entry.async('blob').then(function (blob) {
        busy = false;
        if (!view.alive) return;
        var type = MIME_BY_EXT[extOf(f.name)] || '';
        openFile(new File([blob], f.name, { type: type, lastModified: f.entry.date ? f.entry.date.getTime() : Date.now() }), { fromZip: true });
      }, function () {
        busy = false;
        toast(f.name + ' could not be extracted; it may be encrypted or damaged.');
      });
    });
    if (!mount(view, h('div', { class: 'vroot' }, [subbar(fmtInt(count) + (count === 1 ? ' file' : ' files') + ' · ' + fmtSize(total) + ' total'), scroll]))) return;
    scroll.scrollTop = frame.scrollTop || 0;
  };

  /* ---------- hex ---------- */
  VIEWERS.hex = async function (view) {
    var file = view.frame.file;
    var LIMIT = 64 * 1024;
    var bytes = new Uint8Array(await file.slice(0, LIMIT).arrayBuffer());
    if (!view.alive) return;
    var HEX = [];
    for (var i = 0; i < 256; i++) HEX.push((i < 16 ? '0' : '') + i.toString(16));
    var out = [];
    for (var off = 0; off < bytes.length; off += 16) {
      var hex = '', asc = '';
      for (var j = 0; j < 16; j++) {
        if (off + j < bytes.length) {
          var b = bytes[off + j];
          hex += HEX[b] + (j === 7 ? '  ' : ' ');
          asc += b >= 32 && b < 127 ? String.fromCharCode(b) : '.';
        } else hex += j === 7 ? '    ' : '   ';
      }
      out.push('<span class="o">' + off.toString(16).padStart(8, '0') + '</span>  ' + hex + ' <span class="a">' + esc(asc) + '</span>');
    }
    var pre = h('pre', { class: 'hex', html: out.join('\n') || 'This file is empty.' });
    var notes = [];
    if (file.size > LIMIT) notes.push(notice('Showing the first 64 KB of ' + fmtSize(file.size) + ' (' + fmtInt(file.size) + ' bytes).'));
    mount(view, h('div', { class: 'vroot' }, [subbar('Hex · ' + fmtInt(file.size) + ' bytes')].concat(notes, [h('div', { class: 'viewer-scroll' }, pre)])));
    view.findRoot = pre;
  };

  /* ================================================================
     Home: open, drop, settings, formats
     ================================================================ */
  function openSettings() {
    function seg(options, value, onPick) {
      var wrap = h('div', { class: 'seg', role: 'group' });
      options.forEach(function (o) {
        var b = h('button', { type: 'button', 'aria-pressed': String(o.value === value), 'aria-label': o.aria || null, html: o.html || esc(o.label) });
        b.addEventListener('click', function () {
          wrap.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          onPick(o.value);
        });
        wrap.appendChild(b);
      });
      return wrap;
    }
    var preview = h('p', { class: 'size-preview', text: 'Text in documents and code is shown at ' + settings.textSize + ' px.' });
    preview.style.fontSize = settings.textSize + 'px';
    openSheet('Settings', [
      h('span', { class: 'field-label', text: 'Theme' }),
      seg([{ label: 'System', value: 'system' }, { label: 'Light', value: 'light' }, { label: 'Dark', value: 'dark' }], settings.theme, function (v) {
        settings.theme = v; saveSettings();
      }),
      h('span', { class: 'field-label', text: 'Text size' }),
      seg(TEXT_SIZES.map(function (s, i) {
        return { value: s, aria: s + ' pixels', html: '<span style="font-size:' + (13 + i * 2) + 'px">A</span>' };
      }), settings.textSize, function (v) {
        settings.textSize = v; saveSettings();
        preview.textContent = 'Text in documents and code is shown at ' + v + ' px.';
        preview.style.fontSize = v + 'px';
      }),
      preview,
      h('div', { class: 'btn-row' }, (function () {
        var b = h('button', { class: 'btn', type: 'button', text: 'Supported formats' });
        b.addEventListener('click', openFormats);
        return b;
      })())
    ]);
  }

  function openFormats() {
    var groups = [
      ['pdf', 'PDF', 'Pages, pinch and double-tap zoom, go to page'],
      ['markdown', 'Markdown', '.md .markdown — tables, task lists, code, contents'],
      ['docx', 'Word', '.docx — text, tables and images'],
      ['xlsx', 'Excel', '.xlsx — every sheet as a tab'],
      ['csv', 'CSV and TSV', 'Sortable table, sticky header'],
      ['json', 'JSON', 'Collapsible tree or source'],
      ['code', 'Code', 'js ts jsx tsx mjs cjs py rb go rs java kt swift dart c h cpp hpp cs php sh bash ps1 sql css scss less xml yaml yml toml ini cfg conf env lua r pl gradle Dockerfile Makefile'],
      ['text', 'Plain text', '.txt .log and any other UTF-8 text'],
      ['html', 'HTML', 'Shown with scripts switched off, or as source'],
      ['image', 'Images', 'PNG JPEG GIF WebP BMP SVG AVIF — pinch to zoom'],
      ['audio', 'Audio', 'MP3 WAV OGG M4A AAC FLAC Opus (as your browser supports)'],
      ['video', 'Video', 'MP4 WebM MOV OGV (as your browser supports)'],
      ['zip', 'ZIP', 'Browse and open the files inside, even ZIPs in ZIPs'],
      ['hex', 'Anything else', 'Hex and ASCII view of the first 64 KB']
    ];
    openSheet('Formats', [
      h('p', { text: 'Everything opens on this device. Nothing is uploaded.' }),
      h('ul', { class: 'formats-list' }, groups.map(function (g) {
        return h('li', null, [
          h('span', { class: 'badge', 'data-f': g[0], text: FORMAT_INFO[g[0]][1] }),
          h('span', null, [h('strong', { text: g[1] }), h('span', { class: 'ext', text: g[2] })])
        ]);
      }))
    ]);
  }

  function confirmClear() {
    var cancel = h('button', { class: 'btn', type: 'button', text: 'Cancel' });
    cancel.addEventListener('click', closeSheet);
    var ok = h('button', { class: 'btn danger', type: 'button', text: 'Clear all' });
    ok.addEventListener('click', function () { closeSheet(); recentClear(); });
    openSheet('Clear recent files?', [
      h('p', { text: 'This removes every recent file stored by ' + APP_NAME + ' on this device. The original files are not touched.' }),
      h('div', { class: 'btn-row' }, [cancel, ok])
    ]);
  }

  function init() {
    $('open-btn').innerHTML = ic('open') + '<span>Open file</span>';
    $('privacy-icon').outerHTML = ic('lock');
    $('home-menu-btn').innerHTML = ic('settings');
    $('back-btn').innerHTML = ic('back');
    $('viewer-menu-btn').innerHTML = ic('more');
    $('find-prev').innerHTML = ic('up');
    $('find-next').innerHTML = ic('down');
    $('find-close').innerHTML = ic('close');
    $('sheet-close').innerHTML = ic('close');

    var input = $('file-input');
    $('open-btn').addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      if (f) openFile(f, {});
      input.value = '';
    });
    $('home-menu-btn').addEventListener('click', openSettings);
    $('formats-btn').addEventListener('click', openFormats);
    $('clear-recent').addEventListener('click', confirmClear);
    $('back-btn').addEventListener('click', function () { history.back(); });
    $('viewer-menu-btn').addEventListener('click', openViewerMenu);
    $('sheet-close').addEventListener('click', closeSheet);
    $('sheet-backdrop').addEventListener('click', closeSheet);

    var fi = $('find-input');
    fi.addEventListener('input', function () {
      clearTimeout(find.timer);
      find.timer = setTimeout(runFind, 180);
    });
    fi.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); clearTimeout(find.timer); stepFind(e.shiftKey ? -1 : 1); }
      else if (e.key === 'Escape') { e.preventDefault(); closeFind(); }
    });
    $('find-next').addEventListener('click', function () { stepFind(1); });
    $('find-prev').addEventListener('click', function () { stepFind(-1); });
    $('find-close').addEventListener('click', closeFind);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && sheetOpen) { e.preventDefault(); closeSheet(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && currentView && canFind(currentView) && !sheetOpen) {
        e.preventDefault();
        openFind();
      }
    });

    // Desktop: the whole home screen is a drop zone. Elsewhere, a stray drop must not navigate away.
    var home = $('home'), depth = 0;
    window.addEventListener('dragover', function (e) { e.preventDefault(); });
    window.addEventListener('drop', function (e) { e.preventDefault(); });
    home.addEventListener('dragenter', function (e) { e.preventDefault(); depth++; home.classList.add('dragging'); });
    home.addEventListener('dragleave', function () { if (--depth <= 0) { depth = 0; home.classList.remove('dragging'); } });
    home.addEventListener('drop', function (e) {
      e.preventDefault();
      depth = 0;
      home.classList.remove('dragging');
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f && home.classList.contains('active')) openFile(f, {});
    });

    history.replaceState({ sv: 0 }, '');
    applySettings();
    renderRecent();
    document.addEventListener('visibilitychange', function () { if (!document.hidden && !currentFrame) renderRecent(); });

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
    }
  }

  init();
})();

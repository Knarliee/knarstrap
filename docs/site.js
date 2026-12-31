/* Knarstrap website: navigation, download links, platform picker, tabs, reveal, stars. */
(function () {
  'use strict';

  const VERSION = document.body.getAttribute('data-version') || '1.0.0';
  const FILES = {
    win: { key: 'win', card: 'win', install: 'win', label: 'Windows 10 / 11', file: 'Knarstrap-' + VERSION + '-Windows-x64.zip' },
    macArm: { key: 'macArm', card: 'mac-arm', install: 'mac-arm', label: 'macOS · Apple silicon', file: 'Knarstrap-' + VERSION + '-macOS-arm64.zip' },
    macX64: { key: 'macX64', card: 'mac-x64', install: 'mac-arm', label: 'macOS · Intel', file: 'Knarstrap-' + VERSION + '-macOS-x64.zip' },
    linux: { key: 'linux', card: 'linux', install: 'linux', label: 'Linux x64', file: 'Knarstrap-' + VERSION + '-Linux-x64.tar.gz' },
  };

  /* ---------- GitHub link handling ---------- */
  function githubRepo() {
    const host = location.hostname;
    if (!host.endsWith('.github.io')) return null;
    const user = host.split('.')[0];
    const parts = location.pathname.split('/').filter(Boolean);
    const repo = parts.length && !parts[0].includes('.') ? parts[0] : host;
    return { user, repo, url: 'https://github.com/' + user + '/' + repo };
  }

  function wireGithub() {
    const repo = githubRepo();
    if (!repo) return;
    document.querySelectorAll('a[data-release]').forEach((a) => {
      a.href = repo.url + '/releases/download/v' + VERSION + '/' + a.getAttribute('data-release');
    });
    document.querySelectorAll('a[data-source-link]').forEach((a) => {
      a.href = repo.url;
      a.hidden = false;
    });
    document.querySelectorAll('a[data-releases-link]').forEach((a) => {
      a.href = repo.url + '/releases';
      a.hidden = false;
    });
  }

  /* ---------- Header and mobile menu ---------- */
  function wireHeader() {
    const header = document.querySelector('.site-header');
    const btn = document.getElementById('menuBtn');
    const nav = document.getElementById('siteNav');
    if (!header) return;

    const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 18);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    if (btn && nav) {
      const setOpen = (open) => {
        btn.setAttribute('aria-expanded', String(open));
        btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
        nav.classList.toggle('open', open);
      };
      btn.addEventListener('click', () => setOpen(btn.getAttribute('aria-expanded') !== 'true'));
      nav.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setOpen(false)));
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') setOpen(false);
      });
      document.addEventListener('click', (e) => {
        if (!nav.contains(e.target) && !btn.contains(e.target)) setOpen(false);
      });
      window.addEventListener('resize', () => {
        if (window.innerWidth > 980) setOpen(false);
      });
    }
  }

  /* ---------- Pick the right file for this system ---------- */
  function markSystem(info) {
    const heroLink = document.getElementById('heroDownload');
    const heroOs = document.getElementById('heroOs');
    if (heroLink) {
      heroLink.setAttribute('data-release', info.file);
      heroLink.setAttribute('href', 'downloads/' + info.file);
      if (heroOs) heroOs.textContent = info.label;
    }
    const card = document.querySelector('[data-os-card="' + info.card + '"]');
    if (card) {
      card.classList.add('is-detected');
      const top = card.querySelector('.dl-top');
      if (top && !top.querySelector('.detected-badge')) {
        const badge = document.createElement('span');
        badge.className = 'detected-badge';
        badge.textContent = 'Your system';
        top.appendChild(badge);
      }
    }
    const install = document.querySelector('[data-install-card="' + info.install + '"]');
    if (install) install.classList.add('is-detected');
    wireGithub();
  }

  function detectSystem() {
    const uaData = navigator.userAgentData;
    const platform = (uaData && uaData.platform) || navigator.platform || '';
    const ua = navigator.userAgent || '';
    if (/android|iphone|ipad|ipod/i.test(ua)) return null;
    if (/win/i.test(platform) || /windows/i.test(ua)) return FILES.win;
    if (/mac/i.test(platform) || /mac os x/i.test(ua)) return FILES.macArm;
    if (/linux|x11/i.test(platform) || /linux|x11/i.test(ua)) return FILES.linux;
    return null;
  }

  function wirePlatform() {
    const base = detectSystem();
    if (!base) return;
    markSystem(base);
    // On macOS, try to tell Intel and Apple silicon apart when the browser allows it.
    if (base.key === 'macArm' && navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
      navigator.userAgentData.getHighEntropyValues(['architecture']).then((data) => {
        if (data && data.architecture === 'x86') markSystem(FILES.macX64);
      }).catch(() => {});
    }
  }

  /* ---------- Profile tabs ---------- */
  function wireTabs() {
    const tabs = Array.from(document.querySelectorAll('[data-tab]'));
    if (!tabs.length) return;
    const panels = Array.from(document.querySelectorAll('[data-panel]'));

    function select(tab, focus) {
      const name = tab.getAttribute('data-tab');
      tabs.forEach((t) => {
        const on = t === tab;
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', String(on));
        t.setAttribute('tabindex', on ? '0' : '-1');
      });
      panels.forEach((p) => {
        const on = p.getAttribute('data-panel') === name;
        p.classList.toggle('active', on);
        p.hidden = !on;
      });
      if (focus) tab.focus();
    }

    tabs.forEach((tab, i) => {
      tab.addEventListener('click', () => select(tab, false));
      tab.addEventListener('keydown', (e) => {
        let next = null;
        if (e.key === 'ArrowRight') next = tabs[(i + 1) % tabs.length];
        if (e.key === 'ArrowLeft') next = tabs[(i - 1 + tabs.length) % tabs.length];
        if (e.key === 'Home') next = tabs[0];
        if (e.key === 'End') next = tabs[tabs.length - 1];
        if (next) {
          e.preventDefault();
          select(next, true);
        }
      });
    });
  }

  /* ---------- Reveal on scroll ---------- */
  function wireReveal() {
    const items = Array.from(document.querySelectorAll('.reveal'));
    if (!items.length) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -7% 0px', threshold: 0.06 });
    items.forEach((el) => io.observe(el));
  }

  /* ---------- Hero star field ---------- */
  function wireStars() {
    const canvas = document.getElementById('stars');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, stars = [], raf = 0, t = 0, last = 0;

    function resize() {
      const hero = canvas.parentElement;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = hero.clientWidth;
      H = hero.clientHeight;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = Math.max(28, Math.min(120, Math.round((W * H) / 17000)));
      stars = [];
      for (let i = 0; i < count; i++) {
        stars.push({
          x: Math.random() * W,
          y: Math.random() * H,
          r: 0.45 + Math.random() * 1.15,
          a: 0.18 + Math.random() * 0.45,
          ph: Math.random() * Math.PI * 2,
          sp: 0.3 + Math.random() * 0.9,
          blue: Math.random() > 0.55,
        });
      }
    }

    function draw(now) {
      if (!last) last = now;
      t += Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, W, H);
      for (const s of stars) {
        const tw = reduce ? 1 : 0.55 + 0.45 * Math.sin(t * s.sp + s.ph);
        ctx.fillStyle = s.blue
          ? 'rgba(155, 190, 255, ' + (s.a * tw).toFixed(3) + ')'
          : 'rgba(230, 238, 255, ' + (s.a * tw).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!reduce && !document.hidden) raf = requestAnimationFrame(draw);
    }

    function start() {
      cancelAnimationFrame(raf);
      last = 0;
      raf = requestAnimationFrame(draw);
    }

    resize();
    if (reduce) {
      draw(0);
    } else {
      start();
    }
    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resize();
        if (reduce) draw(0);
      }, 120);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else if (!reduce) start();
    });
  }

  function init() {
    wireHeader();
    wireGithub();
    wirePlatform();
    wireTabs();
    wireReveal();
    wireStars();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

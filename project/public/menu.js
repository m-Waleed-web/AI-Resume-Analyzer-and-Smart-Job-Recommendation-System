// Mobile side menu (hamburger drawer)
(function () {
  const header = document.querySelector('.site-header .header-inner');
  if (!header || document.querySelector('.menu-btn')) return;

  const btn = document.createElement('button');
  btn.className = 'menu-btn';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'Open menu');
  btn.innerHTML = '<span></span><span></span><span></span>';
  header.appendChild(btn);

  const overlay = document.createElement('div');
  overlay.className = 'menu-overlay';
  document.body.appendChild(overlay);

  const drawer = document.createElement('nav');
  drawer.className = 'side-menu';
  drawer.innerHTML =
    '<div class="side-menu-head"><span>AI RESUME ANALYZER</span>' +
    '<button type="button" class="menu-close" aria-label="Close menu">✕</button></div>' +
    '<a href="/">Home</a>' +
    '<a href="/about.html">About</a>' +
    '<a href="/assistant.html">Assistant</a>' +
    '<a href="/checker.html">CV Check</a>' +
    '<a href="/extension.html">Extension</a>' +
    '<a href="/login.html">Login</a>';
  document.body.appendChild(drawer);

  const here = location.pathname;
  drawer.querySelectorAll('a').forEach((a) => {
    if (a.getAttribute('href') === here) a.classList.add('active');
  });

  function open() {
    drawer.classList.add('open');
    overlay.classList.add('show');
    document.body.style.overflow = 'hidden';
  }
  function close() {
    drawer.classList.remove('open');
    overlay.classList.remove('show');
    document.body.style.overflow = '';
  }
  btn.addEventListener('click', open);
  overlay.addEventListener('click', close);
  drawer.querySelector('.menu-close').addEventListener('click', close);
})();

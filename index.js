// =========================================================
// SoluTelecom — index.js
// =========================================================

document.addEventListener('DOMContentLoaded', () => {
  initMobileNav();
  initHeaderShadow();
  initActiveLink();
  initScrollReveal();
  initCounters();
  initServiceModal();
  initNavExtras();
  initLogin();
  initContactForm();
  initYear();
});

/* ---------------------------------------------------------
   Mobile nav: build a hamburger button and toggle the menu
--------------------------------------------------------- */
function initMobileNav(){
  const nav = document.querySelector('header nav');
  const links = document.querySelector('.nav-links');
  const actions = document.querySelector('.nav-actions');
  if (!nav || !links) return;

  const toggle = document.createElement('button');
  toggle.className = 'nav-toggle';
  toggle.setAttribute('aria-label', 'Abrir menú');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.innerHTML = '<span></span><span></span><span></span>';
  (actions || nav).appendChild(toggle);

  toggle.addEventListener('click', () => {
    const isOpen = links.classList.toggle('open');
    toggle.classList.toggle('open', isOpen);
    toggle.setAttribute('aria-expanded', String(isOpen));
  });

  links.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', () => {
      links.classList.remove('open');
      toggle.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });
}

/* ---------------------------------------------------------
   Header gets a shadow once the page scrolls
--------------------------------------------------------- */
function initHeaderShadow(){
  const header = document.querySelector('header');
  if (!header) return;
  const onScroll = () => {
    header.style.boxShadow = window.scrollY > 8
      ? '0 8px 24px -18px rgba(0,0,0,.8)'
      : 'none';
  };
  document.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}

/* ---------------------------------------------------------
   Highlight the nav link of the section currently in view
--------------------------------------------------------- */
function initActiveLink(){
  const links = document.querySelectorAll('.nav-links a[href^="#"]');
  if (!links.length) return;

  const map = new Map();
  links.forEach(a => {
    const section = document.querySelector(a.getAttribute('href'));
    if (section) map.set(section, a);
  });

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      const link = map.get(entry.target);
      if (!link) return;
      if (entry.isIntersecting) {
        links.forEach(l => l.classList.remove('active'));
        link.classList.add('active');
      }
    });
  }, { rootMargin: '-40% 0px -55% 0px' });

  map.forEach((_, section) => observer.observe(section));
}

/* ---------------------------------------------------------
   Fade-up reveal for elements marked .reveal
--------------------------------------------------------- */
function initScrollReveal(){
  const targets = document.querySelectorAll('.reveal');
  if (!targets.length) return;

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.2 });

  targets.forEach(el => observer.observe(el));
}

/* ---------------------------------------------------------
   Animated number counters for elements with [data-count]
--------------------------------------------------------- */
function initCounters(){
  const counters = document.querySelectorAll('[data-count]');
  if (!counters.length) return;

  const animate = (el) => {
    const target = parseFloat(el.getAttribute('data-count')) || 0;
    const suffix = el.getAttribute('data-suffix') || '';
    const duration = 1400;
    const start = performance.now();

    const step = (now) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = Math.round(target * eased) + suffix;
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        animate(entry.target);
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.4 });

  counters.forEach(el => observer.observe(el));
}

/* ---------------------------------------------------------
   Servicios: pantalla completa. El contenido vive en index.html
   (cada <article id="svc-...">); aquí solo se muestra el elegido.
--------------------------------------------------------- */
function initServiceModal(){
  const modal = document.getElementById('svcModal');
  if (!modal) return;
  const panels = modal.querySelectorAll('.svc-detail');

  document.querySelectorAll('[data-service]').forEach(card => {
    card.addEventListener('click', () => {
      panels.forEach(p => { p.hidden = p.id !== 'svc-' + card.dataset.service; });
      modal.showModal();
      modal.scrollTop = 0;
    });
  });
  modal.querySelector('.modal-close').addEventListener('click', () => modal.close());
  modal.querySelectorAll('.svc-cta').forEach(a => a.addEventListener('click', () => modal.close()));
}

/* ---------------------------------------------------------
   Nav extras: carrito desplegable
--------------------------------------------------------- */
function initNavExtras(){
  const btn = document.getElementById('cartBtn');
  const panel = document.getElementById('cartPanel');
  if (!btn || !panel) return;

  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    panel.hidden = !panel.hidden;
    btn.setAttribute('aria-expanded', String(!panel.hidden));
  });
  document.addEventListener('click', () => {
    panel.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
  });
  panel.addEventListener('click', (e) => e.stopPropagation());
}

/* ---------------------------------------------------------
   Login: abrir/cerrar y mostrar contraseña
   (el inicio de sesión real está en auth.js)
--------------------------------------------------------- */
function initLogin(){
  const modal = document.getElementById('loginModal');
  const openBtn = document.getElementById('loginBtn');
  if (!modal || !openBtn) return;
  const pass = document.getElementById('loginPass');

  openBtn.addEventListener('click', () => {
    if (document.body.dataset.user) return; // con sesión iniciada, auth.js cierra la sesión
    document.getElementById('loginMsg').textContent = '';
    modal.showModal();
  });
  modal.querySelector('.modal-close').addEventListener('click', () => modal.close());
  modal.addEventListener('click', (e) => { if (e.target === modal) modal.close(); });
  document.getElementById('pwToggle').addEventListener('click', () => {
    pass.type = pass.type === 'password' ? 'text' : 'password';
  });
}

/* ---------------------------------------------------------
   Step-by-step quote form (service, location, size, date, contact)
   Sends to the server's /contacto; if it fails, offers WhatsApp
   with everything already filled in.
--------------------------------------------------------- */
function initContactForm(){
  const form = document.getElementById('contactForm');
  if (!form) return;
  const $ = (id) => document.getElementById(id);
  const val = (id) => ($(id)?.value || '').trim();
  const radio = (n) => form.querySelector(`input[name="${n}"]:checked`)?.value || '';
  const pasos = Array.from(form.querySelectorAll('.cz-paso'));
  const etiquetas = Array.from(form.querySelectorAll('.cz-pasos li'));
  const msg = $('contactoMsg'), wa = $('contactoWa'), err = $('czError');
  const atras = $('czAtras'), sig = $('czSiguiente'), enviar = $('contactoEnviar');
  let paso = 1;

  const datos = () => ({
    servicio: radio('servicio'),
    estado: val('czEstado'), ciudad: val('czCiudad'),
    alcance: radio('alcance'), detalle: val('mensaje'),
    cuando: radio('cuando'),
    nombre: val('nombre'), empresa: val('empresa'), correo: val('correo'), telefono: val('telefono'),
  });
  const mensajeCompleto = (d) => [
    d.ciudad || d.estado ? `Ubicación: ${[d.ciudad, d.estado].filter(Boolean).join(', ')}` : '',
    d.alcance && `Tamaño: ${d.alcance}`,
    d.cuando && `Para cuándo: ${d.cuando}`,
    d.detalle && `Detalles: ${d.detalle}`,
  ].filter(Boolean).join('\n');
  const textoWa = () => {
    const d = datos();
    const partes = ['Hola, quiero cotizar un proyecto.', d.servicio && 'Servicio: ' + d.servicio, d.nombre && 'Nombre: ' + d.nombre,
      d.empresa && 'Empresa: ' + d.empresa, mensajeCompleto(d)].filter(Boolean);
    return 'https://wa.me/523335034338?text=' + encodeURIComponent(partes.join('\n'));
  };

  // which fields each step needs
  const validar = (n) => {
    const d = datos();
    if (n === 1 && !d.servicio) return 'Elige un servicio.';
    if (n === 2 && (!d.estado || !d.ciudad)) return 'Escribe el estado y la ciudad.';
    if (n === 3 && !d.alcance) return 'Elige el tamaño aproximado.';
    if (n === 4 && !d.cuando) return 'Elige para cuándo lo necesitas.';
    if (n === 5) {
      if (!d.nombre) return 'Escribe tu nombre.';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.correo)) return 'Revisa tu correo.';
    }
    return '';
  };

  const mostrar = (n) => {
    paso = n;
    pasos.forEach((f) => { f.hidden = Number(f.dataset.paso) !== n; });
    etiquetas.forEach((li, i) => { li.classList.toggle('activo', i === n - 1); li.classList.toggle('hecho', i < n - 1); });
    $('czBarra').style.width = (n / pasos.length) * 100 + '%';
    atras.hidden = n === 1;
    sig.hidden = n === pasos.length;
    enviar.hidden = n !== pasos.length;
    err.textContent = '';
    if (n === pasos.length) {
      const d = datos();
      $('czResumen').innerHTML = [['Servicio', d.servicio], ['Ubicación', [d.ciudad, d.estado].filter(Boolean).join(', ')], ['Tamaño', d.alcance], ['Para cuándo', d.cuando]]
        .map(([k, v]) => `<div><span>${k}</span><strong>${String(v).replace(/[<>&]/g, '')}</strong></div>`).join('');
    }
  };
  const avanzar = () => {
    const e = validar(paso);
    if (e) { err.textContent = e; return; }
    mostrar(paso + 1);
    pasos[paso - 1].querySelector('input:not([type=radio]), select, textarea')?.focus({ preventScroll: true });
  };
  sig.addEventListener('click', avanzar);
  atras.addEventListener('click', () => mostrar(paso - 1));
  // picking a chip moves on by itself (steps 1, 4)
  form.addEventListener('change', (e) => {
    if (e.target.matches('input[name="servicio"], input[name="cuando"]')) setTimeout(avanzar, 180);
  });
  // Enter key = Siguiente (except in the text area)
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && paso < pasos.length && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); avanzar(); }
  });
  form.addEventListener('input', () => { if (wa) wa.href = textoWa(); });
  form.addEventListener('change', () => { if (wa) wa.href = textoWa(); });

  // a service card's "Cotizar" button can pre-pick the service
  window.cotizarServicio = (nombre) => {
    const r = Array.from(form.querySelectorAll('input[name="servicio"]')).find((x) => x.value === nombre);
    if (r) { r.checked = true; mostrar(2); }
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fallo = validar(5);
    if (fallo) { err.textContent = fallo; return; }
    const d = datos();
    const cuerpo = { nombre: d.nombre, empresa: d.empresa, correo: d.correo, telefono: d.telefono,
      servicio: d.servicio, mensaje: mensajeCompleto(d), sitio: val('sitio') };
    enviar.disabled = true;
    enviar.textContent = 'Enviando…';
    msg.style.color = '';
    try {
      const r = await fetch(API_PAGOS + '/contacto', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'No se pudo enviar.');
      form.reset();
      mostrar(1);
      msg.style.color = '#7ee787';
      msg.textContent = '¡Gracias! Recibimos tu solicitud y te enviamos una confirmación a tu correo.';
    } catch (er) {
      msg.style.color = '#ff9b93';
      msg.innerHTML = 'No pudimos enviar tu solicitud en este momento. <a href="' + textoWa() + '" target="_blank" rel="noopener" style="color:#25D366;font-weight:600">Envíala por WhatsApp</a>, ya va con lo que escribiste.';
    } finally {
      enviar.disabled = false;
      enviar.textContent = 'Enviar solicitud';
    }
  });
  mostrar(1);
}

/* ---------------------------------------------------------
   Footer year
--------------------------------------------------------- */
function initYear(){
  const el = document.getElementById('year');
  if (el) el.textContent = new Date().getFullYear();
}


// ...your existing code stays here, untouched...


// ===== new code starts here =====
// ===== Syscom products menu + catalog page =====
const CARPETA = "catjson";
const PRECIO_CAMPO = "precio_lista"; // others: precio_1, precio_especial, precio_descuento, precio_map
const IVA = 0.16;                    // Mexico VAT; set to 0 to show prices without IVA
const MARGEN = 0;                    // extra % on top of the price rule (0 = none; the rule is in calcularPrecio)
const DESCUENTO = 0;                 // discount for later: 0.10 = -10% (0 = none)
// delivery estimate shown before buying: business days (keep equal to DIAS_ENTREGA on the server)
const DIAS_ENTREGA_WEB = [2, 5];
let entregaHoy = null;
const ICONO_CAMION = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/></svg>';
const TIPO_CAMBIO_RESPALDO = 18.5;   // used only if the exchange rate file can't be read
const CORREO_VENTAS = "solutelecom2025@gmail.com";
const POR_PAGINA = 24;

const limpiar = (t) => String(t == null ? "" : t).replace(/\s+/g, " ").trim();
const esc = (t) =>
  limpiar(t)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

async function cargarJSON(archivo) {
  const res = await fetch(`./${CARPETA}/${archivo}.json`);
  if (!res.ok) throw new Error(`No se encontró ${CARPETA}/${archivo}.json`);
  return res.json();
}

let arbol = [];
let listaProductos = [];
let tipoCambio = TIPO_CAMBIO_RESPALDO;
let tipoCambioReal = false;
let vista = { id: null, productos: [], pagina: 1, orden: "", q: "" };
let peticionActual = 0;
let ocultos = [];
const cacheProductos = new Map();

/* ---------- Data loading ---------- */
async function leerProductos() {
  for (const ruta of ["./productos.json", "./catjson/productos.json"]) {
    try {
      const res = await fetch(ruta);
      if (res.ok) return res.json();
    } catch (e) {
      // try the next path
    }
  }
  throw new Error("No se encontró productos.json");
}

function extraerTC(d) {
  if (typeof d === "number") return d;
  if (typeof d === "string") return parseFloat(d);
  if (d && typeof d === "object") {
    for (const k of ["normal", "tipo_cambio", "tipocambio", "tipoCambio", "valor"]) {
      if (d[k] != null) {
        const n = parseFloat(d[k]);
        if (!isNaN(n)) return n;
      }
    }
    for (const v of Object.values(d)) {
      const n = extraerTC(v);
      if (n && !isNaN(n)) return n;
    }
  }
  return null;
}

async function cargarTipoCambio() {
  const rutas = [
    "./catjson/tipodecas.json",
    "./tipodecas.json",
    "./catjson/tipodecambio.json",
    "./tipodecambio.json",
  ];
  for (const ruta of rutas) {
    try {
      const res = await fetch(ruta);
      if (!res.ok) continue;
      const n = extraerTC(await res.json());
      if (n && n > 5 && n < 100) return n;
    } catch (e) {
      // try the next path
    }
  }
  return null;
}

// The full product list (productos.json) is heavy, so it is only downloaded
// when the store server can't answer. Normally the server does the searching.
let promesaLista = null;
function obtenerListaProductos() {
  if (!promesaLista) {
    promesaLista = fetch(`./${CARPETA}/buscador.json`)
      .then((r) => {
        if (!r.ok) throw new Error("sin buscador.json");
        return r.json();
      })
      .then((d) => {
        // [id, titulo, marca, modelo, precio_lista, precio_especial, existencia, foto, [categorias]]
        listaProductos = (d.p || []).map((f) => ({
          producto_id: f[0],
          titulo: f[1],
          marca: f[2],
          modelo: f[3],
          precios: { precio_lista: f[4], precio_especial: f[5], precio_map: f[9], precio_descuento: f[10] },
          total_existencia: f[6],
          img_portada: !f[7] ? "" : f[7][0] === "!" ? f[7].slice(1) : d.base + f[7],
          _cats: f[8] || [],
        }));
        return listaProductos;
      })
      .catch(() =>
        // older sites without buscador.json: use the small sample list
        leerProductos()
          .then((g) => (listaProductos = Array.isArray(g) ? g : g.productos || []))
          .catch(() => (listaProductos = []))
      );
  }
  return promesaLista;
}

async function cargarDatos() {
  const [a, t] = await Promise.allSettled([cargarJSON("arbol"), cargarTipoCambio()]);
  if (a.status === "fulfilled") arbol = a.value;
  if (t.status === "fulfilled" && t.value) {
    tipoCambio = t.value;
    tipoCambioReal = true;
  }
}

/* ---------- Side menu ---------- */
function crearMenuProductos() {
  // "Productos" button: opens the sidebar on tablets and phones
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "prod-btn";
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-controls", "prodSidebar");
  btn.innerHTML = `
    <svg class="prod-grid-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
    <span>Productos</span>`;
  btn.setAttribute("aria-label", "Productos");
  const actions = document.querySelector(".nav-actions");
  const nav = document.querySelector("header nav");
  if (actions) actions.prepend(btn);
  else if (nav) nav.appendChild(btn);

  const ICONO = {
    buscar: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    carrito: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 12.4a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L22 8H6"/>',
    factura: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
  };
  const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

  const sb = document.createElement("aside");
  sb.className = "sb";
  sb.id = "prodSidebar";
  sb.setAttribute("aria-label", "Productos");
  sb.innerHTML = `
    <form class="sb-search" role="search">
      ${svg(ICONO.buscar)}
      <input type="search" name="q" placeholder="Buscar productos…" aria-label="Buscar productos">
    </form>
    <p class="sb-label">Categorías</p>
    <div class="sb-scroll"><ul class="sb-nav sb-cats"><li class="sb-label" style="margin:6px">Cargando…</li></ul></div>
    <p class="sb-label">Tienda</p>
    <ul class="sb-nav">
      <li><a href="#/carrito"><span class="sb-ico">${svg(ICONO.carrito)}</span><span class="sb-txt">Carrito</span><span class="sb-count" id="sbCartCount"></span></a></li>
      <li><a href="#facturacion"><span class="sb-ico">${svg(ICONO.factura)}</span><span class="sb-txt">Facturación</span></a></li>
    </ul>`;

  const fly = document.createElement("div");
  fly.className = "sb-fly";
  fly.id = "prodDrawer"; // kept for the page code that skips it when showing the catalog
  fly.innerHTML = `
    <div class="sb-fly-head">
      <button type="button" class="sb-fly-back">‹ Categorías</button>
      <h3></h3>
      <button type="button" class="sb-fly-close" aria-label="Cerrar">&times;</button>
    </div>
    <div class="sb-fly-body"></div>`;

  const overlay = document.createElement("div");
  overlay.className = "sb-overlay";

  document.body.append(sb, fly, overlay);
  document.body.classList.add("con-sidebar");

  const lista = sb.querySelector(".sb-cats");
  const titulo = fly.querySelector("h3");
  const cuerpo = fly.querySelector(".sb-fly-body");
  const esMovil = () => window.matchMedia("(max-width: 1100px)").matches;

  function abrirMovil() {
    sb.classList.add("mobile-open");
    overlay.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
  }

  // clicked buttons keep focus; let it go so the sidebar can fold back
  const soltarFoco = () => {
    if (sb.contains(document.activeElement) || fly.contains(document.activeElement)) document.activeElement.blur();
  };

  function cerrarTodo() {
    soltarFoco();
    sb.classList.remove("mobile-open", "is-open");
    fly.classList.remove("open");
    overlay.classList.remove("open");
    btn.setAttribute("aria-expanded", "false");
    lista.querySelectorAll("button.active").forEach((b) => b.classList.remove("active"));
  }

  function cerrarFly() {
    soltarFoco();
    fly.classList.remove("open");
    sb.classList.remove("is-open");
    lista.querySelectorAll("button.active").forEach((b) => b.classList.remove("active"));
    if (!esMovil()) overlay.classList.remove("open");
  }

  function seleccionar(id) {
    const cat = arbol.find((c) => c.id === id);
    if (!cat) return;
    lista.querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.id === id));

    const columnas = (cat.subcategorias || [])
      .map((n2) => {
        const hijos = n2.subcategorias || [];
        if (!hijos.length) {
          return `<div class="prod-col prod-leaf"><h4><a href="#" data-sub="${esc(n2.id)}">${esc(n2.nombre)} ›</a></h4></div>`;
        }
        return `
          <div class="prod-col">
            <h4><a href="#" data-sub="${esc(n2.id)}">${esc(n2.nombre)}</a></h4>
            <ul>${hijos.map((n3) => `<li><a href="#" data-sub="${esc(n3.id)}">${esc(n3.nombre)}</a></li>`).join("")}</ul>
          </div>`;
      })
      .join("");

    titulo.innerHTML = `<a href="#" data-sub="${esc(cat.id)}">${esc(cat.nombre)} ›</a>`;
    cuerpo.innerHTML = columnas
      ? `<div class="prod-grid">${columnas}</div>`
      : `<p>Ver todos los productos de <a href="#" data-sub="${esc(cat.id)}" style="color:var(--yellow-300)">${esc(cat.nombre)}</a>.</p>`;
    cuerpo.scrollTop = 0;

    sb.classList.add("is-open");
    fly.classList.add("open");
    overlay.classList.add("open");
  }

  async function iniciar() {
    await datosListos;
    if (!arbol.length) {
      lista.innerHTML = `<li class="prod-error">No se encontró ${CARPETA}/arbol.json</li>`;
      return;
    }
    lista.innerHTML = arbol
      .map(
        (c) => `<li><button type="button" data-id="${esc(c.id)}" title="${esc(c.nombre)}">
            <span class="sb-ico">${svg(iconoCategoria(c.nombre))}</span>
            <span class="sb-txt">${esc(c.nombre)}</span>
            ${svg(ICONO.chev).replace("<svg", '<svg class="sb-chev"')}
          </button></li>`
      )
      .join("");
  }

  btn.addEventListener("click", () => (sb.classList.contains("mobile-open") ? cerrarTodo() : abrirMovil()));
  overlay.addEventListener("click", cerrarTodo);
  fly.querySelector(".sb-fly-close").addEventListener("click", () => (esMovil() ? cerrarTodo() : cerrarFly()));
  fly.querySelector(".sb-fly-back").addEventListener("click", cerrarFly);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") cerrarTodo();
  });

  lista.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-id]");
    if (!b) return;
    if (b.classList.contains("active") && fly.classList.contains("open")) cerrarFly();
    else seleccionar(b.dataset.id);
  });

  // any heading or link opens that category's page
  fly.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-sub]");
    if (!a) return;
    e.preventDefault();
    const destino = "#/categoria/" + a.dataset.sub;
    cerrarTodo();
    if (location.hash === destino) enrutar();
    else location.hash = destino;
  });

  // links in the "Tienda" block close the mobile menu
  sb.addEventListener("click", (e) => {
    if (e.target.closest(".sb-nav a")) cerrarTodo();
  });

  sb.querySelector(".sb-search").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = e.target.elements.q.value.trim();
    if (!q) return;
    e.target.elements.q.blur();
    cerrarTodo();
    irABusqueda(q);
  });

  // remove the bottom fade once the list is scrolled to the end
  const scroll = sb.querySelector(".sb-scroll");
  const revisarFinal = () =>
    scroll.classList.toggle("al-final", scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 4);
  scroll.addEventListener("scroll", revisarFinal, { passive: true });
  datosListos.then(() => setTimeout(revisarFinal, 50));

  iniciar();
}

// A simple line icon for each Syscom category, picked by its name
function iconoCategoria(nombre) {
  const n = String(nombre || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const iconos = [
    [/video|camara|cctv|vigilancia/, '<path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/>'],
    [/radio/, '<rect x="5" y="8" width="14" height="13" rx="2"/><path d="M8 8 16 3M9 13h6M9 17h6"/>'],
    [/red|network|it\b|wifi|inalambric/, '<path d="M12 20h.01M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 14 0M2 9.5a15 15 0 0 1 20 0"/>'],
    [/fibra|optic/, '<path d="M2 12h4l2-8 4 16 2-8h4"/><circle cx="20" cy="12" r="2"/>'],
    [/cable|cableado|estructurado/, '<path d="M4 4v6a4 4 0 0 0 4 4h8a4 4 0 0 1 4 4v2"/><circle cx="4" cy="4" r="2"/><circle cx="20" cy="20" r="2"/>'],
    [/acceso|asistencia/, '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 9.2-9.2M17 6l3 3M14 9l2 2"/>'],
    [/fuego|incendio|deteccion/, '<path d="M12 22a7 7 0 0 0 7-7c0-4-3-6-4-9-1 3-3 4-4 4 0-2-1-4-2-6-2 3-4 7-4 11a7 7 0 0 0 7 7z"/>'],
    [/intrusion|alarma|automatiza/, '<path d="M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5z"/>'],
    [/herramienta|ferreteria/, '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>'],
    [/energia|solar|ups|electric/, '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'],
    [/iot|gps|telematica|rastreo/, '<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>'],
    [/audio|sonido|voceo/, '<path d="M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>'],
    [/telefon|voz/, '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>'],
    [/marketing|promocion|libro|capacitacion/, '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15 8a5 5 0 0 1 0 8"/>'],
    [/monitor|pantalla|display/, '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>'],
    [/almacen|disco|servidor|storage/, '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/>'],
  ];
  const hallado = iconos.find(([re]) => re.test(n));
  return hallado ? hallado[1] : '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>';
}

/* ---------- Prices (USD from Syscom -> MXN with IVA) ---------- */
// Promo price field from Syscom (must be the same as PRECIO_PROMO_CAMPO on the server).
// Empty = no promos. It is only used when it is LOWER than the list price.
const PRECIO_PROMO_CAMPO = "precio_especial";

/* ---------- Sales calendar (promos.js: Buen Fin, Hot Sale, ...) — same rules as the server ---------- */
const FECHA_OK = /^\d{4}-\d{2}-\d{2}$/;
const CAMPANAS = ((window.PROMOS && window.PROMOS.campanas) || []).filter(
  (c) => c && Number(c.descuento) > 0 && FECHA_OK.test(c.inicio || "") && FECHA_OK.test(c.fin || "")
);
// Mexico City is UTC-6 all year (no daylight saving since 2022)
const inicioCampana = (c) => Date.parse(c.inicio + "T00:00:00-06:00");
const finCampana = (c) => Date.parse(c.fin + "T23:59:59-06:00");
const pctCampana = (c) => Math.min(50, Math.max(0, Number(c.descuento) || 0)) / 100;
function campanaActiva(t) {
  const ahora = t || Date.now();
  return CAMPANAS.find((c) => ahora >= inicioCampana(c) && ahora <= finCampana(c)) || null;
}
function campanaPara(p) {
  const c = campanaActiva();
  if (!c) return null;
  const marca = String((p && p.marca) || "").toUpperCase().trim();
  const lista = (a) => (Array.isArray(a) ? a : []).map((x) => String(x).toUpperCase().trim()).filter(Boolean);
  const solo = lista(c.marcas);
  if (solo.length && !solo.includes(marca)) return null;
  if (lista(c.excluir).includes(marca)) return null;
  return c;
}

// ---------- PRICING RULE (identical in index.js and pagos-server.mjs) ----------
// Normal price = Syscom's MAP price (precio_map: the lowest price brands allow to advertise,
// usually ~25% over your Syscom cost). It is NEVER below the "floor": your cost + Mercado Pago's
// fee + GANANCIA_MINIMA, and at least cost + 8%. So no sale loses money.
const GANANCIA_MINIMA = 40;  // MXN you keep at least on each unit, after Mercado Pago and Syscom
const COMISION_MP = 0.0349;  // Mercado Pago: 3.49% + $4, both + IVA
const FIJO_MP = 4;
const numPrecio = (v) => {
  const n = parseFloat(v);
  return isNaN(n) ? NaN : n;
};
// lowest USD price (before IVA) that still leaves GANANCIA_MINIMA after all costs
function pisoUSD(costo, tc) {
  const costoIva = costo * tc * (1 + IVA);
  const conIva = Math.max(costoIva * 1.08, (costoIva + FIJO_MP * (1 + IVA) + GANANCIA_MINIMA) / (1 - COMISION_MP * (1 + IVA)));
  return conIva / (1 + IVA) / tc;
}
function calcularPrecio(p, tc) {
  const pr = (p && p.precios) || {};
  const lista = numPrecio(pr.precio_lista);
  const especialRaw = numPrecio(pr.precio_especial);
  const map = numPrecio(pr.precio_map);
  const costo = numPrecio(pr.precio_descuento);
  if (!(lista > 0)) return { usd: NaN, antes: null, campana: null, especial: NaN, lista: NaN, normal: NaN };
  const especial = especialRaw > 0 && especialRaw < lista ? especialRaw : lista;
  const piso = costo > 0 ? pisoUSD(costo, tc) : 0;
  const normal = Math.max(map > 0 ? map : especial, piso);
  let usd = normal;
  let campana = campanaPara(p);
  if (campana) {
    // by default a campaign never goes below MAP (brand rule); "respetar_map": false allows it, down to the floor
    const minimo = campana.respetar_map === false ? piso : Math.max(piso, map > 0 ? map : 0);
    usd = Math.max(minimo, normal * (1 - pctCampana(campana)));
    if (usd >= normal - 1e-9) {
      usd = normal;
      campana = null; // no real extra discount on this product: don't label it
    }
  }
  return { usd, antes: usd < lista - 1e-9 ? lista : null, campana, especial, lista, normal };
}

// USD base price of a product (uses the page's exchange rate)
function precioBase(p) {
  return calcularPrecio(p, typeof tipoCambio === "number" ? tipoCambio : 18.5);
}

// IVA breakdown of a price that already includes IVA
function desgloseIva(totalConIva) {
  const iva = typeof IVA === "number" ? IVA : 0.16;
  const sinIva = Math.round((totalConIva / (1 + iva)) * 100) / 100;
  return { sinIva, iva: Math.round((totalConIva - sinIva) * 100) / 100 };
}

// Big price box (quick view + product page), like Syscom's:
// list price crossed out, special price, final price, and the IVA breakdown.
// Prices are shown WITH IVA (in Mexico the consumer price must include taxes).
function htmlCajaPrecio(p) {
  const b = precioBase(p);
  if (isNaN(b.usd)) return '<div class="pcj"><div class="pcj-final">Consultar precio</div></div>';
  const final = precioUnitario(b.usd);
  const lista = precioUnitario(b.lista);
  const especial = precioUnitario(b.especial);
  const { sinIva, iva } = desgloseIva(final);
  const pct = (a, z) => Math.round((1 - z / a) * 100);
  const hayEspecial = especial < lista - 0.5 && especial > final + 0.5;
  let filas = "";
  if (b.antes) filas += `<div class="pcj-lista">Precio de lista <s>${dinero(lista)}</s></div>`;
  // like Syscom: special price in green (not crossed out), then the price you pay in big
  if (hayEspecial) filas += `<div class="pcj-esp">Precio especial: ${dinero(especial)} <span>MXN</span></div>`;
  if (b.antes) {
    if (b.campana) filas += `<div class="pcj-campana">Precio ${esc(b.campana.nombre)} · -${pct(lista, final)}%</div>`;
    else if (!hayEspecial) filas += `<div class="pcj-esp">Precio en línea · ahorras ${dinero(lista - final)} (-${pct(lista, final)}%)</div>`;
  }
  return `<div class="pcj">
      ${filas}
      <div class="pcj-final">${dinero(final)} <span>MXN</span></div>
      <div class="pcj-iva">IVA incluido · ${dinero(sinIva)} + IVA ${dinero(iva)}</div>
      <details class="pcj-ayuda">
        <summary>¿Cómo funcionan nuestros precios?</summary>
        <ul>
          <li><b>Precio de lista:</b> precio de referencia del fabricante; casi nadie lo paga.</li>
          <li><b>Precio especial:</b> precio regular de distribuidor al público.</li>
          <li><b>Precio en línea:</b> nuestro precio comprando en esta tienda, más bajo que los dos anteriores.</li>
          ${b.campana ? `<li><b>Precio ${esc(b.campana.nombre)}:</b> descuento extra de temporada, hasta el ${esc(b.campana.fin.split("-").reverse().join("/"))}.</li>` : ""}
          <li><b>Lo que pagas:</b> el precio grande, con IVA (16%) incluido. El envío se calcula con tu código postal antes de pagar.</li>
          <li>¿Compras por volumen o para un proyecto? <a href="#contacto">Pide una cotización</a> y te damos precio especial.</li>
        </ul>
      </details>
    </div>`;
}

function precioUSD(p) {
  const n = precioBase(p).usd;
  return isNaN(n) ? Infinity : n;
}

// price block shared by the cards and the carousel
function htmlPrecio(p) {
  const b = precioBase(p);
  if (isNaN(b.usd)) return { html: "Consultar precio", descuento: 0 };
  const ahora = dinero(precioUnitario(b.usd));
  if (!b.antes) return { html: "MXN " + ahora + " <small>IVA incluido</small>", descuento: 0 };
  const descuento = Math.round((1 - b.usd / b.antes) * 100);
  const etiqueta = b.campana ? "Precio " + esc(b.campana.nombre) : "Precio en línea";
  return {
    html:
      `<span class="pr-lista">Precio de lista <s>MXN ${dinero(precioUnitario(b.antes))}</s></span>` +
      `<span class="pr-esp${b.campana ? " pr-campana" : ""}">${etiqueta}${descuento > 0 ? ` · -${descuento}%` : ""}</span>` +
      `MXN ${ahora} <small>IVA incluido</small>`,
    descuento,
    campana: b.campana,
  };
}

function formatoPesos(usd) {
  const n = parseFloat(usd);
  if (isNaN(n)) return null;
  return dinero(precioUnitario(n));
}

/* ---------- Products of a category (leaf or heading) ---------- */
function pertenece(p, id) {
  const enLista = (p.categorias || []).some((c) => c.id === id);
  const enTodas = (p.categorias_producto_todas || []).some((cadena) =>
    cadena.some((c) => c.id === id)
  );
  return enLista || enTodas;
}

function buscarNodo(id, nodos = arbol) {
  for (const n of nodos) {
    if (n.id === id) return n;
    const r = buscarNodo(id, n.subcategorias || []);
    if (r) return r;
  }
  return null;
}

// every leaf category under a node (a leaf returns itself)
function hojasDe(nodo) {
  const hijos = nodo.subcategorias || [];
  if (!hijos.length) return [nodo.id];
  let ids = [];
  hijos.forEach((h) => {
    ids = ids.concat(hojasDe(h));
  });
  return ids;
}

async function leerArchivoProductos(id) {
  if (cacheProductos.has(id)) return cacheProductos.get(id);
  let lista = [];
  try {
    const res = await fetch(`./${CARPETA}/prod-${id}.json`);
    if (res.ok) {
      const datos = await res.json();
      lista = datos.productos || [];
    }
  } catch (e) {
    // no file for this category
  }
  cacheProductos.set(id, lista);
  return lista;
}

async function productosDeCategoria(id, progreso) {
  const nodo = buscarNodo(id);
  const ids = nodo ? hojasDe(nodo) : [id];
  const vistos = new Map();
  const LOTE = 12;

  for (let i = 0; i < ids.length; i += LOTE) {
    const lote = ids.slice(i, i + LOTE);
    const listas = await Promise.all(lote.map(leerArchivoProductos));
    listas.forEach((l) =>
      l.forEach((p) => {
        if (!vistos.has(p.producto_id)) vistos.set(p.producto_id, p);
      })
    );
    if (progreso) progreso(Math.min(i + LOTE, ids.length), ids.length);
  }

  let resultado = Array.from(vistos.values());
  if (!resultado.length) resultado = (await obtenerListaProductos()).filter((p) => pertenece(p, id));
  return resultado;
}

/* ---------- Catalog page ---------- */
function rutaDe(id, nodos = arbol, camino = []) {
  for (const n of nodos) {
    const actual = camino.concat([{ id: n.id, nombre: limpiar(n.nombre) }]);
    if (n.id === id) return actual;
    const r = rutaDe(id, n.subcategorias || [], actual);
    if (r) return r;
  }
  return null;
}

// filters for the product lists (brand, price, only in stock)
let filtros = { marca: "", min: "", max: "", stock: true };

function precioMXN(p) {
  const u = precioBase(p).usd;
  return isNaN(u) ? null : precioUnitario(u);
}

function productosFiltrados() {
  const q = vista.q.toLowerCase();
  const min = filtros.min === "" ? null : Number(filtros.min);
  const max = filtros.max === "" ? null : Number(filtros.max);
  let lista = vista.productos.filter((p) => {
    if (q && !((p.titulo || "") + " " + (p.marca || "") + " " + (p.modelo || "")).toLowerCase().includes(q)) return false;
    if (filtros.marca && p.marca !== filtros.marca) return false;
    if (filtros.stock && !((Number(p.total_existencia) || 0) > 0)) return false;
    if (min !== null || max !== null) {
      const precio = precioMXN(p);
      if (precio === null) return false;
      if (min !== null && precio < min) return false;
      if (max !== null && precio > max) return false;
    }
    return true;
  });
  if (vista.orden) {
    lista = lista.slice().sort((a, b) => {
      const pa = precioUSD(a);
      const pb = precioUSD(b);
      if (pa === Infinity && pb === Infinity) return 0;
      if (pa === Infinity) return 1;
      if (pb === Infinity) return -1;
      return vista.orden === "asc" ? pa - pb : pb - pa;
    });
  }
  return lista;
}

// Products shown anywhere on the page, so "Comprar" and "Poner al carrito" find them
const productosMostrados = new Map();
function recordarProducto(p) {
  if (p && p.producto_id != null) productosMostrados.set(String(p.producto_id), p);
}
function buscarProductoMostrado(id) {
  return (
    productosMostrados.get(String(id)) ||
    (vista.productos || []).find((x) => String(x.producto_id) === String(id)) ||
    null
  );
}

// One product card (used by the catalog, the search and the home page)
// Simple on purpose: photo, name, price, stock and one button. The rest is in the quick view.
function htmlTarjeta(p) {
  recordarProducto(p);
  const precio = htmlPrecio(p);
  const stock = Number(p.total_existencia) || 0;
  const id = esc(p.producto_id);
  return `
    <article class="pc-card" data-vista="${id}" tabindex="0" role="button" aria-label="Ver ${esc(p.titulo)}">
      <div class="pc-img">
        <img src="${esc(p.img_portada)}" alt="" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">
        ${precio.descuento > 0 ? `<span class="pc-badge${precio.campana ? " pc-badge-campana" : ""}">${precio.campana ? esc(precio.campana.nombre) + " " : ""}-${precio.descuento}%</span>` : ""}
      </div>
      <div class="pc-body">
        <span class="pc-brand">${esc(p.marca)}</span>
        <h3 class="pc-title">${esc(p.titulo)}</h3>
        <strong class="pc-price">${precio.html}</strong>
        ${stock > 0
          ? `<button type="button" class="pc-stock ok pc-stock-btn" data-disp="${id}" title="Ver existencias por sucursal">● ${stock.toLocaleString("es-MX")} en existencia <span aria-hidden="true">›</span></button>`
          : `<span class="pc-stock no">Sin existencia</span>`}
        ${stock > 0 ? htmlLlegaCorto() : ""}
        ${
          stock > 0
            ? `<button type="button" class="pc-btn pc-agregar" data-add="${id}">Agregar al carrito</button>`
            : `<button type="button" class="pc-btn pc-agregar pc-cotizar" data-vista="${id}">Cotizar</button>`
        }
      </div>
    </article>`;
}

function pintarCatalogo() {
  const grid = document.getElementById("productosGrid");
  const info = document.getElementById("catalogoInfo");
  const pager = document.getElementById("paginacion");
  if (!grid) return;

  const lista = productosFiltrados();
  const paginas = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  if (vista.pagina > paginas) vista.pagina = paginas;
  const inicio = (vista.pagina - 1) * POR_PAGINA;
  const pagina = lista.slice(inicio, inicio + POR_PAGINA);

  info.textContent =
    lista.length +
    " producto(s) · Precios en MXN, IVA " +
    (IVA ? "incluido" : "no incluido") +
    " · Tipo de cambio $" +
    tipoCambio.toFixed(2) +
    (tipoCambioReal ? "" : " (referencia)");

  if (!lista.length) {
    const conFiltros = filtros.marca || filtros.min !== "" || filtros.max !== "" || vista.q;
    grid.innerHTML = conFiltros
      ? '<p>Ningún producto coincide con los filtros. <button type="button" class="pc-f-limpiar" onclick="document.getElementById(\'fLimpiar\').click()">Quitar filtros</button></p>'
      : "<p>No hay productos con existencia en esta categoría. Desmarca “Solo con existencia” en Filtros para ver todos.</p>";
    pager.innerHTML = "";
    return;
  }

  grid.innerHTML = pagina.map(htmlTarjeta).join("");

  pager.innerHTML =
    paginas > 1
      ? `<button type="button" data-pag="${vista.pagina - 1}" ${vista.pagina === 1 ? "disabled" : ""}>‹ Anterior</button>
         <span>Página ${vista.pagina} de ${paginas}</span>
         <button type="button" data-pag="${vista.pagina + 1}" ${vista.pagina === paginas ? "disabled" : ""}>Siguiente ›</button>`
      : "";
}

function pintarMigas(id) {
  const migas = document.getElementById("catMigas");
  const titulo = document.getElementById("catalogoTitulo");
  const ruta = rutaDe(id) || [];

  if (titulo) titulo.textContent = ruta.length ? ruta[ruta.length - 1].nombre : "Productos";
  if (!migas) return;

  const partes = ['<a href="#top">Inicio</a>'];
  ruta.forEach((n, i) => {
    partes.push(
      i === ruta.length - 1
        ? `<span>${esc(n.nombre)}</span>`
        : `<a href="#/categoria/${esc(n.id)}">${esc(n.nombre)}</a>`
    );
  });
  migas.innerHTML = partes.join(" › ");
}

/* ---------- Show the catalog as its own page ---------- */
// hides every block of the home page except the header, the menu and floating buttons
function ocultarInicio() {
  if (ocultos.length) return;
  Array.from(document.body.children).forEach((el) => {
    if (["HEADER", "SCRIPT", "STYLE", "LINK", "DIALOG"].includes(el.tagName)) return;
        if (el.id === "catalogo" || el.id === "prodDrawer" || el.id === "carritoPage" || el.id === "productoPage") return;
    if (el.classList.contains("prod-overlay")) return;
    if (getComputedStyle(el).position === "fixed") return;
    el.classList.add("oculto-catalogo");
    ocultos.push(el);
  });
}

function mostrarInicio() {
  ocultos.forEach((el) => el.classList.remove("oculto-catalogo"));
  ocultos = [];
}

async function abrirCatalogo(id) {
  const mia = ++peticionActual;
  ocultarInicio();
  document.body.classList.add("vista-catalogo");

  const grid = document.getElementById("productosGrid");
  const info = document.getElementById("catalogoInfo");
  const pager = document.getElementById("paginacion");
  if (grid) grid.innerHTML = htmlEsqueletos(8);
  if (pager) pager.innerHTML = "";
  window.scrollTo(0, 0);

  await datosListos;
  if (mia !== peticionActual) return;
  pintarMigas(id);

  const productos = await productosDeCategoria(id, (hechos, total) => {
    if (mia === peticionActual && info) info.textContent = "Cargando… " + hechos + " de " + total;
  });
  if (mia !== peticionActual) return;

  vista = { id, productos, pagina: 1, orden: "", q: "" };
  prepararFiltros();
  document.getElementById("buscarProducto").value = "";
  document.getElementById("ordenProducto").value = "";
  pintarCatalogo();
}

function cerrarCatalogo() {
  if (!document.body.classList.contains("vista-catalogo")) return;
  peticionActual++;
  mostrarInicio();
  document.body.classList.remove("vista-catalogo");

  const h = location.hash;
  if (h.length > 1 && !h.startsWith("#/")) {
    try {
      const el = document.querySelector(h);
      if (el) el.scrollIntoView();
    } catch (e) {
      // not a valid selector
    }
  } else {
    window.scrollTo(0, 0);
  }
}

async function enrutar() {
  const m = location.hash.match(/^#\/categoria\/(\d+)/);
  const b = location.hash.match(/^#\/buscar\/(.+)$/);
  if (m) await abrirCatalogo(m[1]);
  else if (b) {
    let q = "";
    try {
      q = decodeURIComponent(b[1]);
    } catch (e) {
      q = b[1];
    }
    await abrirBusqueda(q);
  } else cerrarCatalogo();
}

function prepararFiltros() {
  filtros = { marca: "", min: "", max: "", stock: true };
  const sel = document.getElementById("fMarca");
  if (!sel) return;
  const cuenta = new Map();
  vista.productos.forEach((p) => p.marca && cuenta.set(p.marca, (cuenta.get(p.marca) || 0) + 1));
  sel.innerHTML =
    '<option value="">Todas</option>' +
    Array.from(cuenta)
      .sort((a, b) => a[0].localeCompare(b[0], "es"))
      .map(([m, n]) => `<option value="${esc(m)}">${esc(m)} (${n})</option>`)
      .join("");
  document.getElementById("fMin").value = "";
  document.getElementById("fMax").value = "";
  document.getElementById("fStock").checked = true;
  pintarCuentaFiltros();
}

function pintarCuentaFiltros() {
  const n = (filtros.marca ? 1 : 0) + (filtros.min !== "" ? 1 : 0) + (filtros.max !== "" ? 1 : 0) + (filtros.stock ? 0 : 1);
  const el = document.getElementById("filtrosCuenta");
  if (el) el.textContent = n ? `(${n})` : "";
}

(function eventosFiltros() {
  const caja = document.getElementById("filtros");
  const btn = document.getElementById("filtrosBtn");
  if (!caja || !btn) return;
  btn.addEventListener("click", () => {
    caja.hidden = !caja.hidden;
    btn.setAttribute("aria-expanded", String(!caja.hidden));
  });
  const leer = () => {
    filtros = {
      marca: document.getElementById("fMarca").value,
      min: document.getElementById("fMin").value.trim(),
      max: document.getElementById("fMax").value.trim(),
      stock: document.getElementById("fStock").checked,
    };
    vista.pagina = 1;
    pintarCuentaFiltros();
    pintarCatalogo();
  };
  let t = null;
  caja.addEventListener("change", leer);
  caja.addEventListener("input", (e) => {
    if (e.target.type !== "number") return;
    clearTimeout(t);
    t = setTimeout(leer, 400);
  });
  document.getElementById("fLimpiar").addEventListener("click", () => {
    document.getElementById("fMarca").value = "";
    document.getElementById("fMin").value = "";
    document.getElementById("fMax").value = "";
    document.getElementById("fStock").checked = true;
    leer();
  });
})();

function iniciarEventosCatalogo() {
  const buscar = document.getElementById("buscarProducto");
  const orden = document.getElementById("ordenProducto");
  const pager = document.getElementById("paginacion");

  if (buscar) {
    buscar.addEventListener("input", () => {
      vista.q = buscar.value.trim();
      vista.pagina = 1;
      pintarCatalogo();
    });
  }
  if (orden) {
    orden.addEventListener("change", () => {
      vista.orden = orden.value;
      vista.pagina = 1;
      pintarCatalogo();
    });
  }
  if (pager) {
    pager.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-pag]");
      if (!b || b.disabled) return;
      vista.pagina = Number(b.dataset.pag);
      pintarCatalogo();
      document.getElementById("catalogo").scrollIntoView({ block: "start" });
    });
  }
}

/* ---------- Start ---------- */
const datosListos = cargarDatos();
crearMenuProductos();
iniciarEventosCatalogo();
window.addEventListener("hashchange", enrutar);
datosListos.then(enrutar);



function pagarCarrito(btn) {
  if (!carrito.length) return;
  return pagarItems(
    carrito.map((i) => ({ producto_id: i.id, cantidad: i.qty })),
    btn
  );
}


// ===== Shopping cart (own page) + Mercado Pago =====
// Address of pagos-server.mjs: localhost while testing, your online server when the site is live
const API_PAGOS_ONLINE = "https://api.solutelecom.mx"; // your server on Railway (DNS record in Hostinger)
const API_PAGOS = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "http://localhost:3001"
  : API_PAGOS_ONLINE;
window.API_PAGOS = API_PAGOS;
const CLAVE_CARRITO = "solutelecom_carrito";
let carrito = [];

const ICONO_BASURA =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/></svg>';

function guardarCarrito() {
  try {
    localStorage.setItem(CLAVE_CARRITO, JSON.stringify(carrito));
  } catch (e) {
    // storage not available
  }
}

function cargarCarrito() {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE_CARRITO) || "[]");
    carrito = Array.isArray(d) ? d.filter((i) => i && i.id && i.qty > 0) : [];
  } catch (e) {
    carrito = [];
  }
}

// same rule as the server: USD + margin - discount, x exchange rate, + IVA
function precioUnitario(usd) {
  const m = typeof MARGEN === "number" ? MARGEN : 0.02;
  const d = typeof DESCUENTO === "number" ? DESCUENTO : 0;
  const iva = typeof IVA === "number" ? IVA : 0.16;
  const tc = typeof tipoCambio === "number" ? tipoCambio : 18.5;
  return Math.round(usd * (1 + m) * (1 - d) * tc * (1 + iva) * 100) / 100;
}

function dinero(n) {
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(n);
}

function agregarAlCarrito(p, cantidad = 1) {
  const n = Math.max(1, Math.floor(Number(cantidad) || 1));
  const usd = precioBase(p).usd;
  const max = Number(p.total_existencia) || 0;
  if (isNaN(usd) || max <= 0) return false;

  const id = String(p.producto_id);
  const actual = carrito.find((i) => i.id === id);
  if (actual) {
    actual.qty = Math.min(actual.qty + n, max, 100);
    actual.max = max;
    actual.sel = true;
  } else {
    carrito.push({
      id,
      titulo: p.titulo || p.modelo,
      marca: p.marca || "",
      modelo: p.modelo || "",
      img: p.img_portada || "",
      usd,
      max,
      qty: Math.min(n, max, 100),
      sel: true,
    });
  }
  guardarCarrito();
  renderCarrito();
  return true;
}

// updates the header button, and the cart page when it is open
function renderCarrito() {
  const btn = document.getElementById("cartBtn");
  const cantidad = carrito.reduce((s, i) => s + i.qty, 0);
  if (btn) btn.textContent = "Carrito" + (cantidad ? " (" + cantidad + ")" : "");
  const enBarra = document.getElementById("sbCartCount");
  if (enBarra) enBarra.textContent = cantidad ? String(cantidad) : "";
  const prodBtn = document.querySelector(".prod-btn");
  if (prodBtn) prodBtn.setAttribute("data-carrito", cantidad ? String(cantidad) : "");
  if (document.body.classList.contains("vista-carrito")) pintarPaginaCarrito();
}
const CLAVE_DATOS = "solutelecom_datos";
let pasoCarrito = "carrito"; // "carrito" | "datos"

const ESTADOS = ["Aguascalientes", "Baja California", "Baja California Sur", "Campeche", "Chiapas", "Chihuahua", "Ciudad de México", "Coahuila", "Colima", "Durango", "Estado de México", "Guanajuato", "Guerrero", "Hidalgo", "Jalisco", "Michoacán", "Morelos", "Nayarit", "Nuevo León", "Oaxaca", "Puebla", "Querétaro", "Quintana Roo", "San Luis Potosí", "Sinaloa", "Sonora", "Tabasco", "Tamaulipas", "Tlaxcala", "Veracruz", "Yucatán", "Zacatecas"];
const REGIMENES = ["601 - General de Ley Personas Morales", "612 - Personas Físicas con Actividades Empresariales y Profesionales", "626 - Régimen Simplificado de Confianza (RESICO)", "605 - Sueldos y Salarios", "616 - Sin obligaciones fiscales"];
const USOS_CFDI = ["G01 - Adquisición de mercancías", "G03 - Gastos en general", "S01 - Sin efectos fiscales"];

function leerDatos() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_DATOS) || "{}") || {};
  } catch (e) {
    return {};
  }
}

function guardarDatos(d) {
  try {
    localStorage.setItem(CLAVE_DATOS, JSON.stringify(d));
  } catch (e) {
    // storage not available
  }
}

function guardarDatosForm(form) {
  const d = leerDatos();
  new FormData(form).forEach((v, k) => {
    if (k !== "acepto") d[k] = String(v);
  });
  d.factura = !!(form.elements.factura && form.elements.factura.checked);
  guardarDatos(d);
}

function cfCampo(nombre, etiqueta, o = {}) {
  const d = leerDatos();
  return `<label class="cf-field ${o.cls || ""}"><span>${etiqueta}</span><input name="${nombre}" type="${o.tipo || "text"}" value="${esc(d[nombre] || "")}" ${o.req === false ? "" : "required"} ${o.attrs || ""}></label>`;
}

function cfSelect(nombre, etiqueta, opciones) {
  const d = leerDatos();
  const ops = opciones
    .map((o) => `<option value="${esc(o)}" ${d[nombre] === o ? "selected" : ""}>${esc(o)}</option>`)
    .join("");
  return `<label class="cf-field"><span>${etiqueta}</span><select name="${nombre}" required><option value="">Selecciona…</option>${ops}</select></label>`;
}

// Signed-in customers: fill in empty fields from "Mi cuenta"
function aplicarCuenta() {
  const c = window.cuentaCliente;
  if (!c) return;
  const d = leerDatos();
  const dir = (c.direcciones || [])[0];
  if (dir && !d.calle) Object.assign(d, dir);
  if (!d.email && c.email) d.email = c.email;
  if (!d.telefono && c.telefono) d.telefono = c.telefono;
  if (c.fiscal && c.fiscal.rfc && !d.rfc) Object.assign(d, c.fiscal);
  guardarDatos(d);
}

function htmlDireccionesGuardadas() {
  const c = window.cuentaCliente;
  const lista = (c && c.direcciones) || [];
  if (!lista.length) {
    return c
      ? `<p class="cf-guardadas-nota">¿Compras seguido? Guarda tus direcciones en <a href="#" data-cuenta-dir>Mi cuenta</a>.</p>`
      : "";
  }
  return `<label class="cf-field cf-full cf-guardadas"><span>Usar una dirección guardada</span>
      <select id="dirGuardada">
        <option value="">Elegir…</option>
        ${lista.map((d, i) => `<option value="${i}">${esc(d.nombre)} · ${esc(d.calle)} ${esc(d.numero)}, ${esc(d.ciudad)}</option>`).join("")}
      </select></label>`;
}

function htmlFormulario() {
  aplicarCuenta();
  const d = leerDatos();
  const fact = !!d.factura;
  return `
    <form id="datosForm" class="cp-card cf-card" autocomplete="on">
      <h3>Datos de entrega</h3>
      ${htmlDireccionesGuardadas()}
      <div class="cf-grid">
        ${cfCampo("nombre", "Nombre completo", { cls: "cf-full", attrs: 'autocomplete="name"' })}
        ${cfCampo("telefono", "Teléfono (10 dígitos)", { tipo: "tel", attrs: 'minlength="10" autocomplete="tel"' })}
        ${cfCampo("email", "Correo electrónico", { tipo: "email", attrs: 'autocomplete="email"' })}
        ${cfCampo("calle", "Calle", { cls: "cf-wide", attrs: 'autocomplete="address-line1"' })}
        ${cfCampo("numero", "Número", { cls: "cf-narrow" })}
        ${cfCampo("colonia", "Colonia")}
        ${cfCampo("cp", "Código postal", { attrs: 'pattern="[0-9]{5}" maxlength="5" inputmode="numeric" autocomplete="postal-code"' })}
        ${cfCampo("ciudad", "Ciudad o municipio")}
        ${cfSelect("estado", "Estado", ESTADOS)}
        <label class="cf-field cf-full"><span>Referencias de entrega (opcional)</span><textarea name="referencias" rows="2">${esc(d.referencias || "")}</textarea></label>
      </div>

      <label class="cp-check cf-fact"><input type="checkbox" name="factura" ${fact ? "checked" : ""}> Necesito factura (CFDI)</label>
      ${
        fact
          ? `<div class="cf-grid">
        ${cfCampo("rfc", "RFC", { attrs: 'pattern="[A-Za-zÑñ&]{3,4}[0-9]{6}[A-Za-z0-9]{3}" maxlength="13" style="text-transform:uppercase"' })}
        ${cfCampo("razon", "Nombre o razón social")}
        <p class="cf-hint">Escríbelo exactamente como en tu Constancia de Situación Fiscal, sin “S.A. de C.V.”. Tu factura llegará a tu correo al aprobarse el pago.</p>
        ${cfCampo("cpfiscal", "Código postal fiscal", { attrs: 'pattern="[0-9]{5}" maxlength="5" inputmode="numeric"' })}
        ${cfSelect("regimen", "Régimen fiscal", REGIMENES)}
        ${cfSelect("usocfdi", "Uso de CFDI", USOS_CFDI)}
      </div>`
          : ""
      }

      <p class="cf-note">El costo de envío se calcula con tu dirección y se suma al total.</p>
      <label class="cp-check cf-terms"><input type="checkbox" name="acepto" required> <span>Acepto los <a href="terminos.html" target="_blank">términos y condiciones</a> y el <a href="privacidad.html" target="_blank">aviso de privacidad</a>.</span></label>
    </form>`;
}

// Carrito → Datos de entrega → Pago, shown at the top of the cart pages
function htmlPasosCompra(n) {
  const pasos = ["Carrito", "Datos de entrega", "Pago seguro"];
  return `<ol class="cp-pasos" aria-label="Pasos de compra">${pasos
    .map((t, i) => `<li class="${i + 1 < n ? "hecho" : i + 1 === n ? "activo" : ""}"${i + 1 === n ? ' aria-current="step"' : ""}><span>${i + 1 < n ? "✓" : i + 1}</span>${t}</li>`)
    .join("")}</ol>
    <div class="cp-progreso" aria-hidden="true"><span style="width:${Math.round(((n - 1) / 2) * 100)}%"></span></div>`;
}
const HTML_CONFIANZA = `<ul class="cp-confianza">
  <li><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>Pago seguro con Mercado Pago</li>
  <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z"/><path d="m9 12 2 2 4-4"/></svg>Garantía del fabricante</li>
  <li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6M9 13h6M9 17h6"/></svg>Factura CFDI automática</li>
</ul>`;

function pintarPaginaCarrito() {
  const pagina = document.getElementById("carritoPage");
  if (!pagina) return;

  try {
    if (!carrito.length) {
      pasoCarrito = "carrito";
      pagina.innerHTML = `
        <div class="cp-wrap">
          <h2>Carrito</h2>
          <div class="cp-card cp-empty">
            <p>Tu carrito está vacío.</p>
            <button type="button" class="pc-btn cp-pay" data-cp="productos">Ver productos</button>
          </div>
        </div>`;
      return;
    }

    const elegidos = carrito.filter((i) => i.sel !== false);
    if (!elegidos.length && pasoCarrito === "datos") pasoCarrito = "carrito";

    const todos = elegidos.length === carrito.length;
    let subtotal = 0;
    let unidades = 0;
    elegidos.forEach((i) => {
      subtotal += Math.round(precioUnitario(i.usd) * i.qty * 100) / 100;
      unidades += i.qty;
    });

    // ---- Step 2: delivery data ----
    if (pasoCarrito === "datos") {
      const lineas = elegidos
        .map(
          (i) =>
            `<div class="cp-line"><span>${esc(String(i.titulo).slice(0, 50))} × ${i.qty}</span><span>${dinero(Math.round(precioUnitario(i.usd) * i.qty * 100) / 100)}</span></div>`
        )
        .join("");

      pagina.innerHTML = `
        <div class="cp-wrap">
          ${htmlPasosCompra(2)}
          <h2>Datos de entrega</h2>
          <div class="cp-layout">
            ${htmlFormulario()}
            <aside class="cp-card cp-summary">
              <h3>Resumen de compra</h3>
              ${lineas}
              <div class="cp-line"><span>Envío</span><span id="cpEnvio">Completa tu dirección</span></div>
              <p class="cp-llega" id="cpLlega" hidden></p>
              <div class="cp-line cp-iva-linea"><span>Subtotal sin IVA</span><span id="cpSinIva">${dinero(desgloseIva(subtotal).sinIva)}</span></div>
              <div class="cp-line cp-iva-linea"><span>IVA (16%)</span><span id="cpIvaMonto">${dinero(desgloseIva(subtotal).iva)}</span></div>
              <div class="cp-total"><span>Total</span><strong id="cpTotal" data-subtotal="${subtotal}">${dinero(subtotal)}</strong></div>
              <small id="cpEnvioMsg" class="cp-envio-msg"></small>
              <small class="cp-iva">IVA incluido</small>
              <button type="submit" form="datosForm" class="pc-btn cp-pay" id="cpPagar" disabled>Pagar con Mercado Pago</button>
              ${HTML_CONFIANZA}
              <p class="cp-note sello-pago"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>Pago seguro con Mercado Pago: tarjeta, efectivo o transferencia SPEI. Tus datos de tarjeta nunca pasan por nuestra página.</p>
              <button type="button" class="cp-back cp-linkbtn" data-cp="volver">← Volver al carrito</button>
            </aside>
          </div>
        </div>`;
      return;
    }

    // ---- Step 1: the cart ----
    const filas = carrito
      .map((i) => {
        const unit = precioUnitario(i.usd);
        return `
          <div class="cp-item">
            <label class="cp-check"><input type="checkbox" data-cp="sel" data-id="${esc(i.id)}" ${i.sel !== false ? "checked" : ""} aria-label="Seleccionar"></label>
            <img class="cp-img" src="${esc(i.img)}" alt="" onerror="this.style.visibility='hidden'">
            <div class="cp-main">
              <div class="cp-top">
                <span class="cp-title">${esc(i.titulo)}</span>
                <button type="button" class="cp-del" data-cp="quitar" data-id="${esc(i.id)}" aria-label="Eliminar">${ICONO_BASURA}</button>
              </div>
              <span class="cp-sub">${esc(i.marca)}${i.modelo ? " · " + esc(i.modelo) : ""}</span>
              <div class="cp-qtyrow">
                <div class="cp-stepper">
                  <button type="button" data-cp="menos" data-id="${esc(i.id)}" ${i.qty <= 1 ? "disabled" : ""} aria-label="Menos">−</button>
                  <span>${i.qty}</span>
                  <button type="button" data-cp="mas" data-id="${esc(i.id)}" ${i.qty >= i.max ? "disabled" : ""} aria-label="Más">+</button>
                </div>
                <span class="cp-stock">${i.max} disponibles</span>
              </div>
            </div>
            <div class="cp-price">
              <strong>${dinero(Math.round(unit * i.qty * 100) / 100)}</strong>
              ${i.qty > 1 ? `<small>${dinero(unit)} c/u</small>` : ""}
            </div>
          </div>`;
      })
      .join("");

    pagina.innerHTML = `
      <div class="cp-wrap">
        ${htmlPasosCompra(1)}
        <h2>Carrito</h2>
        <div class="cp-layout">
          <div class="cp-list">
            <div class="cp-card">
              <div class="cp-head">
                <label class="cp-check"><input type="checkbox" data-cp="todos" ${todos ? "checked" : ""}> Todos los productos</label>
                <button type="button" class="cp-link" data-cp="vaciar">Vaciar carrito</button>
              </div>
              ${filas}
            </div>
          </div>
          <aside class="cp-card cp-summary">
            <h3>Resumen de compra</h3>
            <div class="cp-line"><span>Productos (${unidades})</span><span>${dinero(subtotal)}</span></div>
            <div class="cp-line"><span>Envío</span><span>Se calcula con tu dirección</span></div>
            <p class="cp-llega">${ICONO_CAMION}<span>${esc(textoEntrega(entregaDesdeHoy()))} <small>(si compras hoy)</small></span></p>
            <div class="cp-line cp-iva-linea"><span>Subtotal sin IVA</span><span>${dinero(desgloseIva(subtotal).sinIva)}</span></div>
            <div class="cp-line cp-iva-linea"><span>IVA (16%)</span><span>${dinero(desgloseIva(subtotal).iva)}</span></div>
            <div class="cp-total"><span>Subtotal</span><strong>${dinero(subtotal)}</strong></div>
            <small class="cp-iva">IVA incluido · el envío se calcula con tu dirección</small>
            <button type="button" class="pc-btn cp-pay" data-cp="continuar" ${elegidos.length ? "" : "disabled"}>Continuar compra</button>
            ${HTML_CONFIANZA}
            <button type="button" class="cp-linkbtn cp-cot" data-cp="cotizacion" ${elegidos.length ? "" : "disabled"}>Descargar cotización (PDF)</button>
            <p class="cp-note">Pago seguro con Mercado Pago: tarjeta, efectivo o transferencia SPEI.</p>
            <a class="cp-back" href="#top">← Seguir comprando</a>
          </aside>
        </div>
      </div>`;
  } catch (err) {
    console.error("Error al dibujar el carrito:", err);
    pagina.innerHTML =
      '<div class="cp-wrap"><p>No se pudo mostrar el carrito: ' + esc(err.message) + "</p></div>";
  }
}
///
async function pagarItems(items, btn, cliente) {
  const texto = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Un momento…";

  try {
    const cabeceras = { "Content-Type": "application/json" };
    const token = window.obtenerTokenCuenta ? await window.obtenerTokenCuenta() : null;
    if (token) cabeceras.Authorization = "Bearer " + token;
    const r = await fetch(API_PAGOS + "/crear-pago", {
      method: "POST",
      headers: cabeceras,
      body: JSON.stringify({ items, cliente }),
    });
    const d = await r.json();
    if (d.precio_cambio) {
      // a price went up at the supplier: no payment was made; offer WhatsApp with the cart already written
      const caja = document.getElementById("cpEnvioMsg");
      const lista = (Array.isArray(items) ? items : []).map((i) => {
        const p = carrito.find((c) => String(c.id) === String(i.producto_id)) || {};
        return `${i.cantidad} x ${p.modelo || p.nombre || p.titulo || i.producto_id}`;
      });
      const wa = "https://wa.me/523335034338?text=" + encodeURIComponent("Hola, quiero cotizar con el precio de hoy:\n" + lista.join("\n"));
      const html = `${d.error} <a href="${wa}" target="_blank" rel="noopener" style="color:#25D366;font-weight:700">Escribir por WhatsApp</a>`;
      if (caja) {
        caja.innerHTML = html;
        caja.style.color = "#ffb4a8";
      } else {
        alert(d.error);
      }
      btn.disabled = false;
      btn.textContent = texto;
      return;
    }
    if (!r.ok || !d.init_point) throw new Error(d.error || "Error");
    window.location.href = d.init_point;
  } catch (err) {
    alert("No se pudo iniciar el pago: " + err.message);
    btn.disabled = false;
    btn.textContent = texto;
  }
}

// clicks inside the cart page
function clicPaginaCarrito(e) {
  const el = e.target.closest("[data-cp]");
  if (!el) return;
  const acc = el.dataset.cp;

  if (acc === "continuar") {
    if (!carrito.some((i) => i.sel !== false)) return;
    pasoCarrito = "datos";
    pintarPaginaCarrito();
    window.scrollTo(0, 0);
    return;
  }
  if (acc === "volver") {
    pasoCarrito = "carrito";
    pintarPaginaCarrito();
    window.scrollTo(0, 0);
    return;
  }
  if (acc === "productos") {
    location.hash = "#top";
    setTimeout(() => {
      const b = document.querySelector(".prod-btn");
      if (b) b.click();
    }, 80);
    return;
  }
  if (acc === "vaciar") {
    carrito = [];
  } else if (acc === "todos") {
    const v = el.checked;
    carrito.forEach((i) => {
      i.sel = v;
    });
  } else {
    const item = carrito.find((i) => i.id === el.dataset.id);
    if (!item) return;
    if (acc === "mas") item.qty = Math.min(item.qty + 1, item.max, 100);
    if (acc === "menos") item.qty = Math.max(1, item.qty - 1);
    if (acc === "quitar") item.qty = 0;
    if (acc === "sel") item.sel = el.checked;
  }

  carrito = carrito.filter((i) => i.qty > 0);
  guardarCarrito();
  renderCarrito();
}

// "Comprar" and "Poner al carrito" buttons on the product cards
document.addEventListener("click", async (e) => {
  const add = e.target.closest("button[data-add]");
  const buy = e.target.closest("button[data-buy]");
  if (!add && !buy) return;

  const boton = add || buy;
  const id = boton.dataset.add || boton.dataset.buy;
  
  // Ensure we search using the correct property key (producto_id)
  const p = buscarProductoMostrado(id);
  if (!p) return;

  const cantidad = Number(boton.dataset.qty) || 1;
  if (add) {
    if (!agregarAlCarrito(p, cantidad)) return;
    if (window.cerrarVistaRapida) window.cerrarVistaRapida();
    if (window.abrirCarritoLateral) window.abrirCarritoLateral(p.producto_id);
    return;
  }

  // Comprar: add this product, select only it, and go to the delivery data step
  if (window.cerrarVistaRapida) window.cerrarVistaRapida();
  if (!agregarAlCarrito(p, cantidad)) return;
  
  // Make sure cart item matching uses the correct property (change 'i.id' to 'i.producto_id' if needed)
  carrito.forEach((i) => {
    const itemId = String(i.producto_id || i.id);
    i.sel = itemId === String(id);
  });
  
  guardarCarrito();
  pasoCarrito = "datos";
  if (location.hash === "#/carrito") renderCarrito();
  else location.hash = "#/carrito";
});

// show / hide the cart page (#/carrito)
function rutaCarrito() {
  const body = document.body;

  if (location.hash === "#/carrito") {
    body.classList.remove("vista-catalogo");
    ocultarInicio();
    body.classList.add("vista-carrito");
    pintarPaginaCarrito();
    window.scrollTo(0, 0);
    return;
  }

  if (!body.classList.contains("vista-carrito")) return;
  body.classList.remove("vista-carrito");

  // going to a category: the catalog code takes over
  if (/^#\/(categoria|buscar)\//.test(location.hash)) return;

  mostrarInicio();
  const h = location.hash;
  if (h.length > 1 && !h.startsWith("#/")) {
    try {
      const el = document.querySelector(h);
      if (el) el.scrollIntoView();
    } catch (e) {
      // not a valid selector
    }
  } else {
    window.scrollTo(0, 0);
  }
}

(function iniciarCarrito() {
  cargarCarrito();

  // empty the cart after an approved payment
  if (new URLSearchParams(location.search).get("pago") === "exitoso") {
    carrito = [];
    guardarCarrito();
  }

  let pagina = document.getElementById("carritoPage");
  if (!pagina) {
    pagina = document.createElement("section");
    pagina.id = "carritoPage";
    pagina.className = "cp-section";
    document.body.appendChild(pagina);
  }
  pagina.addEventListener("click", clicPaginaCarrito);

  // the header "Carrito" button opens the page instead of a dropdown
  document.addEventListener(
    "click",
    (e) => {
      if (!e.target.closest("#cartBtn")) return;
      e.preventDefault();
      e.stopPropagation();
      location.hash = "#/carrito";
    },
    true
  );

  window.addEventListener("hashchange", rutaCarrito);
  renderCarrito();
  datosListos.then(renderCarrito); // recalculate prices once the exchange rate loads
  rutaCarrito();
})();


// ===== Cart page styles (self-contained) =====
(function estilosCarrito() {
  if (document.getElementById("cp-styles")) return;

  const css = `
    #carritoPage { display: none; min-height: 70vh; padding: 32px 20px 70px; color: #fff; box-sizing: border-box; }
    body.vista-carrito #carritoPage { display: block; }
    #carritoPage *, #carritoPage *::before, #carritoPage *::after { box-sizing: border-box; }

    .cp-wrap { max-width: 1100px; margin: 0 auto; }
    .cp-wrap h2 { margin: 0 0 20px; font-size: 1.8rem; }

    .cp-layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 20px; align-items: start; }

    .cp-card { background: #1a1a1d; border: 1px solid #2b2b2f; border-radius: 14px; overflow: hidden; }

    .cp-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 20px; }
    .cp-check { display: flex; align-items: center; gap: 12px; cursor: pointer; font-weight: 600; }
    .cp-check input { width: 18px; height: 18px; accent-color: #ffd21f; cursor: pointer; margin: 0; }
    .cp-link { background: none; border: 0; padding: 0; color: #ffd21f; font: inherit; cursor: pointer; }
    .cp-link:hover { text-decoration: underline; }

    .cp-item { display: grid; grid-template-columns: auto 96px minmax(0, 1fr) auto; gap: 16px; align-items: start; padding: 18px 20px; border-top: 1px solid #2b2b2f; }
    .cp-img { width: 96px; height: 96px; object-fit: contain; background: #fff; border-radius: 10px; display: block; }

    .cp-main { min-width: 0; }
    .cp-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
    .cp-title { line-height: 1.35; font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .cp-sub { display: block; margin-top: 4px; color: #9a9aa0; font-size: 0.85rem; }
    .cp-del { background: none; border: 0; color: #9a9aa0; cursor: pointer; padding: 4px; line-height: 0; flex: none; }
    .cp-del:hover { color: #ff7b72; }

    .cp-qtyrow { display: flex; align-items: center; flex-wrap: wrap; gap: 14px; margin-top: 12px; }
    .cp-stepper { display: inline-flex; align-items: center; border: 1px solid #3a3a3f; border-radius: 8px; overflow: hidden; background: #111113; }
    .cp-stepper button { width: 34px; height: 34px; background: transparent; border: 0; color: #ffd21f; font-size: 1.2rem; cursor: pointer; padding: 0; }
    .cp-stepper button:hover:not(:disabled) { background: #232327; }
    .cp-stepper button:disabled { color: #555; cursor: default; }
    .cp-stepper span { min-width: 38px; text-align: center; }
    .cp-stock { color: #9a9aa0; font-size: 0.85rem; }

    .cp-price { text-align: right; white-space: nowrap; }
    .cp-price strong { display: block; font-size: 1.2rem; }
    .cp-price small { color: #9a9aa0; }

    .cp-summary { padding: 22px; position: sticky; top: 96px; }
    .cp-summary h3 { margin: 0 0 14px; font-size: 1.15rem; }
    .cp-line, .cp-total { display: flex; justify-content: space-between; gap: 10px; padding: 6px 0; }
    .cp-total { margin-top: 8px; padding-top: 14px; border-top: 1px solid #2b2b2f; font-size: 1.2rem; }
    .cp-iva { display: block; margin-bottom: 16px; color: #9a9aa0; }
    .cp-pay { display: block; width: 100%; padding: 14px; border: 0; border-radius: 10px; background: #ffd21f; color: #111; font: inherit; font-weight: 700; cursor: pointer; text-align: center; }
    .cp-pay:hover:not(:disabled) { background: #ffe066; }
    .cp-pay:disabled { opacity: 0.5; cursor: not-allowed; }
    .cp-note { margin: 12px 0 0; font-size: 0.78rem; color: #9a9aa0; text-align: center; }
    .cp-back { display: block; margin-top: 14px; text-align: center; color: #ffd21f; text-decoration: none; }
    .cp-back:hover { text-decoration: underline; }

    .cp-empty { padding: 48px 20px; text-align: center; }
    .cp-empty p { margin: 0 0 18px; }
    .cp-empty .cp-pay { display: inline-block; width: auto; padding: 12px 28px; }

    @media (max-width: 860px) {
      .cp-layout { grid-template-columns: 1fr; }
      .cp-item { grid-template-columns: auto 72px minmax(0, 1fr); }
      .cp-img { width: 72px; height: 72px; }
      .cp-price { grid-column: 3; text-align: left; }
      .cp-summary { position: static; }
    }
  `;

  const st = document.createElement("style");
  st.id = "cp-styles";
  st.textContent = css;
  document.head.appendChild(st);
})();

// ===== Delivery form: events and styles =====
(function formularioEntrega() {
  const pagina = document.getElementById("carritoPage");
  if (pagina) {
    pagina.addEventListener("input", (e) => {
      const f = e.target.closest("#datosForm");
      if (f) guardarDatosForm(f);
    });

    pagina.addEventListener("change", (e) => {
      const f = e.target.closest("#datosForm");
      if (!f) return;
      guardarDatosForm(f);
      if (e.target.name === "factura") pintarPaginaCarrito();
    });

    pagina.addEventListener("submit", (e) => {
      const f = e.target.closest("#datosForm");
      if (!f) return;
      e.preventDefault();
      guardarDatosForm(f);

      const elegidos = carrito.filter((i) => i.sel !== false);
      if (!elegidos.length) return;

      const btn = document.querySelector('button[form="datosForm"]');
      pagarItems(
        elegidos.map((i) => ({ producto_id: i.id, cantidad: i.qty })),
        btn,
        leerDatos()
      );
    });
  }

  if (document.getElementById("cf-styles")) return;
  const css = `
    .cf-card { padding: 22px; }
    .cf-card h3 { margin: 0 0 16px; }
    .cf-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 14px; margin-bottom: 8px; }
    .cf-field { display: flex; flex-direction: column; gap: 6px; grid-column: span 3; font-size: 0.9rem; color: #c9ccd4; }
    .cf-field.cf-full { grid-column: 1 / -1; }
    .cf-field.cf-wide { grid-column: span 4; }
    .cf-field.cf-narrow { grid-column: span 2; }
    .cf-field input, .cf-field select, .cf-field textarea { width: 100%; padding: 12px; background: #111113; border: 1px solid #3a3a3f; border-radius: 8px; color: #fff; font: inherit; }
    .cf-field textarea { resize: vertical; min-height: 70px; }
    .cf-field input:focus, .cf-field select:focus, .cf-field textarea:focus { outline: none; border-color: #ffd21f; }
    .cf-field input:user-invalid, .cf-field select:user-invalid { border-color: #ff7b72; }
    .cf-fact { margin: 18px 0 12px; }
    .cf-terms { margin-top: 14px; font-size: 0.9rem; font-weight: 400; }
    .cf-note { margin: 6px 0 0; color: #9a9aa0; font-size: 0.85rem; }
    .cp-linkbtn { display: block; width: 100%; background: none; border: 0; font: inherit; cursor: pointer; }
    @media (max-width: 600px) {
      .cf-field, .cf-field.cf-wide, .cf-field.cf-narrow { grid-column: 1 / -1; }
    }
  `;
  const st = document.createElement("style");
  st.id = "cf-styles";
  st.textContent = css;
  document.head.appendChild(st);
})();

// ===== Postal code: fills state, city and colonias =====
const cacheCPpagina = {};

const sinAcentos = (t) =>
  String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

const tituloCase = (t) =>
  String(t || "").toLowerCase().replace(/(^|\s)([a-záéíóúñü])/g, (m, a, b) => a + b.toUpperCase());

function estadoDeSyscom(nombre) {
  const n = sinAcentos(nombre);
  const alias = {
    "DISTRITO FEDERAL": "Ciudad de México",
    "CDMX": "Ciudad de México",
    "MEXICO": "Estado de México",
  };
  if (alias[n]) return alias[n];
  return (
    ESTADOS.find((e) => sinAcentos(e) === n) ||
    ESTADOS.find((e) => n.startsWith(sinAcentos(e))) ||
    ""
  );
}

async function consultarCP(cp) {
  if (cacheCPpagina[cp]) return cacheCPpagina[cp];
  const r = await fetch(API_PAGOS + "/cp/" + cp);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || "Error");
  cacheCPpagina[cp] = d;
  return d;
}

// modo "input": the customer changed the postal code. modo "abrir": the form was just drawn.
async function enlazarCP(modo) {
  const f = document.getElementById("datosForm");
  if (!f) return;
  const cp = (f.elements.cp.value || "").trim();

  let msg = f.querySelector("#cpMsg");
  if (!msg) {
    msg = document.createElement("small");
    msg.id = "cpMsg";
    msg.className = "cf-note";
    msg.style.gridColumn = "1 / -1";
    f.elements.cp.closest("label").insertAdjacentElement("afterend", msg);
  }

  if (!/^\d{5}$/.test(cp)) {
    msg.textContent = "";
    return;
  }

  try {
    const d = await consultarCP(cp);
    if ((f.elements.cp.value || "").trim() !== cp) return; // changed meanwhile

    const est = estadoDeSyscom(d.estado);
    const cambio = modo === "input";
    const distinto = !!est && f.elements.estado.value !== est;

    if (est && (cambio || !f.elements.estado.value || distinto)) f.elements.estado.value = est;
    if (d.municipio && (cambio || !f.elements.ciudad.value || distinto)) {
      f.elements.ciudad.value = tituloCase(d.municipio);
    }

    let dl = document.getElementById("coloniasLista");
    if (!dl) {
      dl = document.createElement("datalist");
      dl.id = "coloniasLista";
      f.appendChild(dl);
    }
    dl.innerHTML = (d.colonias || []).map((c) => `<option value="${esc(tituloCase(c))}">`).join("");
    f.elements.colonia.setAttribute("list", "coloniasLista");

    const colonia = f.elements.colonia.value;
    if (
      colonia &&
      (cambio || distinto) &&
      !(d.colonias || []).some((c) => sinAcentos(c) === sinAcentos(colonia))
    ) {
      f.elements.colonia.value = "";
    }

    msg.textContent = d.zona_extendida
      ? "Zona extendida: el envío puede tardar más o tener costo adicional."
      : d.colonias && d.colonias.length
      ? "Elige tu colonia de la lista o escríbela."
      : "";
    guardarDatosForm(f);
    programarCotizacion(0);
  } catch (err) {
    msg.textContent = "No se pudo consultar el código postal. Captura tu estado y ciudad.";
  }
}

(function enlazarCodigoPostal() {
  const pagina = document.getElementById("carritoPage");
  if (!pagina) return;

  pagina.addEventListener("input", (e) => {
    if (e.target && e.target.name === "cp") enlazarCP("input");
  });

  // when the form is drawn (or redrawn), check the postal code that is already filled in
  new MutationObserver(() => {
    const f = document.getElementById("datosForm");
    if (f && !f.dataset.cpListo) {
      f.dataset.cpListo = "1";
      enlazarCP("abrir");
      programarCotizacion(0);
    }
  }).observe(pagina, { childList: true });
})();


// ===== Shipping quote (Syscom, through our server) =====
let envioActual = { clave: "", envio: null, error: "", entrega: null };

// "jue 20 nov" from "2026-11-20"
function fechaEntrega(iso) {
  try {
    return new Date(iso + "T12:00:00Z").toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  } catch (e) {
    return iso;
  }
}
// Delivery estimate before buying: business days from today (keep equal to DIAS_ENTREGA on the server)
function entregaDesdeHoy() {
  const hoy = new Date().toDateString();
  if (entregaHoy && entregaHoy.dia === hoy) return entregaHoy.e;
  const sumar = (n) => {
    const d = new Date();
    let k = 0;
    while (k < n) {
      d.setDate(d.getDate() + 1);
      if (d.getDay() !== 0 && d.getDay() !== 6) k++;
    }
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const e = { min: DIAS_ENTREGA_WEB[0], max: DIAS_ENTREGA_WEB[1], desde: sumar(DIAS_ENTREGA_WEB[0]), hasta: sumar(DIAS_ENTREGA_WEB[1]) };
  entregaHoy = { dia: hoy, e };
  return e;
}
// "mié 19"
function diaCorto(iso) {
  try {
    return new Date(iso + "T12:00:00Z").toLocaleDateString("es-MX", { weekday: "short", day: "numeric", timeZone: "UTC" }).replace(",", "");
  } catch (e) {
    return iso;
  }
}
function htmlLlegaCorto() {
  const e = entregaDesdeHoy();
  return `<span class="pc-llega">${ICONO_CAMION}Llega ${diaCorto(e.desde)} – ${diaCorto(e.hasta)}</span>`;
}

function textoEntrega(e) {
  if (!e || !e.desde) return "";
  return e.desde === e.hasta ? `Llega el ${fechaEntrega(e.desde)}` : `Llega entre el ${fechaEntrega(e.desde)} y el ${fechaEntrega(e.hasta)}`;
}
let timerCotizacion = null;
let cotizacionEnCurso = 0;

const CAMPOS_DIRECCION = ["nombre", "telefono", "calle", "numero", "colonia", "cp", "ciudad", "estado"];

function claveEnvio(f, elegidos) {
  return JSON.stringify([
    elegidos.map((i) => [i.id, i.qty]),
    CAMPOS_DIRECCION.map((n) => (f.elements[n] ? f.elements[n].value.trim() : "")),
  ]);
}

function pintarEnvio(estado, texto) {
  const celda = document.getElementById("cpEnvio");
  const total = document.getElementById("cpTotal");
  const msg = document.getElementById("cpEnvioMsg");
  const pagar = document.getElementById("cpPagar");
  if (!celda || !total) return;

  const subtotal = parseFloat(total.dataset.subtotal) || 0;
  const llega = document.getElementById("cpLlega");
  if (llega) {
    const t = estado === "ok" ? textoEntrega(envioActual.entrega) : "";
    llega.hidden = !t;
    llega.innerHTML = t ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/></svg><span>${t} <small>(estimado, días hábiles)</small></span>` : "";
  }
  if (estado === "ok") {
    celda.textContent = envioActual.envio > 0 ? dinero(envioActual.envio) : "Gratis";
    total.textContent = dinero(Math.round((subtotal + envioActual.envio) * 100) / 100);
  } else {
    celda.textContent = estado === "cargando" ? "Calculando…" : "—";
    total.textContent = dinero(subtotal);
  }
  // IVA breakdown of the whole total (shipping already includes IVA too)
  const totalConIva = estado === "ok" ? Math.round((subtotal + envioActual.envio) * 100) / 100 : subtotal;
  const d = desgloseIva(totalConIva);
  const sinIvaEl = document.getElementById("cpSinIva");
  const ivaEl = document.getElementById("cpIvaMonto");
  if (sinIvaEl) sinIvaEl.textContent = dinero(d.sinIva);
  if (ivaEl) ivaEl.textContent = dinero(d.iva);
  if (msg) msg.textContent = estado === "error" ? texto : "";
  if (pagar) pagar.disabled = estado !== "ok";
}

function programarCotizacion(espera = 700) {
  clearTimeout(timerCotizacion);
  timerCotizacion = setTimeout(cotizarEnvioPagina, espera);
}

async function cotizarEnvioPagina() {
  const f = document.getElementById("datosForm");
  if (!f) return;
  const elegidos = carrito.filter((i) => i.sel !== false);
  if (!elegidos.length) return;

  const completo = CAMPOS_DIRECCION.every((n) => f.elements[n] && f.elements[n].value.trim() && f.elements[n].checkValidity());
  if (!completo) {
    pintarEnvio("vacio");
    const celda = document.getElementById("cpEnvio");
    if (celda) celda.textContent = "Completa tu dirección";
    return;
  }

  const clave = claveEnvio(f, elegidos);
  if (clave === envioActual.clave) {
    // same cart and address: reuse the last answer
    return envioActual.error ? pintarEnvio("error", envioActual.error) : pintarEnvio("ok");
  }

  const mia = ++cotizacionEnCurso;
  pintarEnvio("cargando");
  try {
    const r = await fetch(API_PAGOS + "/cotizar-envio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: elegidos.map((i) => ({ producto_id: i.id, cantidad: i.qty })),
        cliente: leerDatos(),
      }),
    });
    const d = await r.json().catch(() => ({}));
    if (mia !== cotizacionEnCurso) return; // the address changed meanwhile

    if (r.ok && typeof d.envio === "number") {
      envioActual = { clave, envio: d.envio, error: "", entrega: d.entrega || null };
      pintarEnvio("ok");
    } else {
      envioActual = { clave, envio: null, error: d.error || "No se pudo calcular el envío" };
      pintarEnvio("error", envioActual.error);
    }
  } catch (err) {
    if (mia !== cotizacionEnCurso) return;
    envioActual = { clave: "", envio: null, error: "" }; // network problem: try again next time
    pintarEnvio("error", "No se pudo calcular el envío. Revisa tu conexión.");
  }
}

(function enlazarCotizacion() {
  const pagina = document.getElementById("carritoPage");
  if (!pagina) return;
  pagina.addEventListener("input", (e) => {
    if (e.target.closest("#datosForm") && CAMPOS_DIRECCION.includes(e.target.name)) programarCotizacion();
  });
  pagina.addEventListener("change", (e) => {
    if (e.target.closest("#datosForm") && CAMPOS_DIRECCION.includes(e.target.name)) programarCotizacion(0);
  });

  const st = document.createElement("style");
  st.textContent = ".cp-envio-msg { display: block; margin: -8px 0 12px; color: #ff7b72; font-size: 0.85rem; } .cp-envio-msg:empty { display: none; }";
  document.head.appendChild(st);
})();

// =========================================================
// Product search (#/buscar/...), 3D header, carousel,
// and stock per state/city
// =========================================================
const sinAcentosQ = (t) =>
  String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// asks the server (it has the whole catalog); if it is not reachable, searches the local list
// asks the server (it has the whole catalog); if it is not reachable, searches catjson/buscador.json
async function buscarProductos(q, limite = 240) {
  try {
    const r = await fetch(API_PAGOS + "/buscar?q=" + encodeURIComponent(q) + "&limit=" + limite);
    if (r.ok) {
      const d = await r.json();
      return { total: d.total || 0, productos: d.productos || [], categorias: d.categorias || { sub: [], cat: [] }, sugerencia: d.sugerencia || null, corregido: d.corregido || null };
    }
  } catch (e) {
    // server not reachable: search locally
  }
  await datosListos;
  await obtenerListaProductos();
  if (!motorLocal || motorLocal.lista !== listaProductos) {
    const lista = listaProductos;
    motorLocal = {
      lista,
      m: crearMotorBusqueda(lista, (p) => ({
        titulo: p.titulo,
        marca: p.marca,
        modelo: p.modelo,
        categorias: Array.from(new Set((p._cats || []).flatMap((id) => rutaCacheada(id).map((n) => n.nombre)))),
        existencia: p.total_existencia,
        precio: !isNaN(precioBase(p).usd),
        foto: !!p.img_portada,
      })),
    };
  }
  const r = motorLocal.m.buscar(q);
  return {
    total: r.total,
    productos: r.resultados.slice(0, limite).map((e) => e.p),
    categorias: mbCategoriasTop(r.resultados, (p) => (p._cats || []).map(rutaCacheada)),
    corregido: r.corregido,
    sugerencia: null,
  };
}
let motorLocal = null;
const rutasCache = new Map();
function rutaCacheada(id) {
  if (!rutasCache.has(id)) rutasCache.set(id, rutaDe(id) || []);
  return rutasCache.get(id);
}

// ---------- Search engine (the same code runs in index.js and pagos-server.mjs) ----------
// - Matches whole words or word beginnings ("hdmi ina" finds "HDMI inalámbrico", not "máquina")
// - Plurals and gender don't matter (cámaras = cámara, inalámbrica = inalámbrico)
// - Also searches the category names, so "cerraduras" finds products whose title doesn't say it
// - Fixes typos automatically when nothing matches
// - Ranks: exact model > words in the title > brand > category, in-stock first
const MB_SINONIMOS = {
  inalambric: ["wifi", "wireless"],
  wifi: ["inalambric", "wireless"],
  chap: ["cerradur"],
  cerradur: ["chap"],
  bocin: ["altavoz", "parlant"],
  altavoz: ["bocin"],
  audifon: ["auricular", "diadem"],
  nobreak: ["ups"],
  ups: ["nobreak"],
  conmutador: ["switch"],
  switch: ["conmutador"],
  hdd: ["disc"],
  camer: ["camar"],
};
const MB_VACIAS = new Set(["de", "la", "el", "los", "las", "para", "con", "y", "en", "del", "a", "o", "un", "una", "por"]);

function mbNormal(t) {
  return String(t || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/wi-?fi/g, "wifi")
    .replace(/no[\s-]?break/g, "nobreak")
    .replace(/(\d+(?:\.\d+)?)\s*mpx?\b/g, "$1 megapixel")
    .replace(/\bmegapixeles\b/g, "megapixel")
    // "4 megapixel" -> "4megapixel megapixel" so "4mp" doesn't match any other "4"
    .replace(/(\d+(?:\.\d+)?)\s*megapixel\b/g, "$1megapixel megapixel")
    // "1000 VA" = "1000VA", "1 TB" = "1TB", "12 V" = "12V" ...
    .replace(/(\d)\s+(kva|va|kw|w|vca|vcc|vdc|vac|v|mah|ah|tb|gb|mb|mm|cm|m|ft|ghz|mhz|khz|hz|db|pulgadas|mts)\b/g, "$1$2")
    .replace(/\bcat\s*(5e|6a|6|7)\b/g, "cat$1");
}
// light Spanish stem: drop plural (-es / -s) and the last a/e/o, so camara/camaras/camaras -> camar
function mbRaiz(w) {
  if (w.length <= 3 || /\d/.test(w)) return w;
  let r = w;
  if (r.length > 4 && r.endsWith("es")) r = r.slice(0, -2);
  else if (r.endsWith("s")) r = r.slice(0, -1);
  if (r.length > 3 && /[aeo]$/.test(r)) r = r.slice(0, -1);
  return r;
}
function mbPalabras(t) {
  return mbNormal(t).split(/[^a-z0-9]+/).filter((w) => w && !MB_VACIAS.has(w));
}
const mbCompacto = (t) => mbNormal(t).replace(/[^a-z0-9]/g, "");

function mbDistancia(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const fila = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      fila[j] = Math.min(prev[j] + 1, fila[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (fila[j] < menor) menor = fila[j];
    }
    if (menor > max) return max + 1;
    prev = fila;
  }
  return prev[b.length];
}

// lista: products; datosDe(p) -> { titulo, marca, modelo, categorias: [names], existencia, precio (bool), foto (bool) }
function crearMotorBusqueda(lista, datosDe) {
  let fichas = null;
  let vocab = null;

  function preparar() {
    if (fichas) return;
    fichas = lista.map((p) => {
      const d = datosDe(p);
      const tit = mbPalabras(d.titulo).map(mbRaiz);
      return {
        p,
        tit,
        titSet: new Set(tit),
        marca: new Set(mbPalabras(d.marca).map(mbRaiz)),
        cats: new Set(mbPalabras((d.categorias || []).join(" ")).map(mbRaiz)),
        modelo: mbCompacto(d.modelo),
        modPal: new Set(mbPalabras(d.modelo)),
        frase: " " + mbPalabras(d.titulo).join(" ") + " ",
        // "Compatible con radios Kenwood", "Refacción para..." -> accessory, not the product itself
        accesorio: /\b(compatible|refaccion|repuesto|carcasa|funda|soporte|montaje|bracket|adaptador|accesorio)/.test(mbNormal(d.titulo)),
        stock: Number(d.existencia) || 0,
        precio: !!d.precio,
        foto: !!d.foto,
      };
    });
  }

  function vocabulario() {
    if (vocab) return vocab;
    preparar();
    const cuenta = new Map(); // stem -> how many products
    const forma = new Map(); // stem -> { word: count } to show a readable word
    for (const p of lista) {
      const d = datosDe(p);
      const vistas = new Set();
      for (const w of mbPalabras([d.titulo, d.marca, (d.categorias || []).join(" ")].join(" "))) {
        if (w.length < 3 || /\d/.test(w)) continue;
        const r = mbRaiz(w);
        if (!vistas.has(r)) {
          vistas.add(r);
          cuenta.set(r, (cuenta.get(r) || 0) + 1);
        }
        const m = forma.get(r) || {};
        m[w] = (m[w] || 0) + 1;
        forma.set(r, m);
      }
    }
    vocab = { lista: Array.from(cuenta).filter(([, n]) => n >= 2), cuenta, forma };
    return vocab;
  }

  // best score of one query word against a token set (0 = no match)
  function enConjunto(set, w, exacto, prefijo) {
    if (set.has(w)) return exacto;
    if (w.length < 2) return 0;
    for (const t of set) if (t.length > w.length && t.startsWith(w)) return prefijo;
    return 0;
  }

  // -> [score, found in the title?]
  function puntuarPalabra(f, w, original) {
    let mejor = 0;
    let titulo = false;
    const alternativas = [w].concat((MB_SINONIMOS[w] || []).map(mbRaiz));
    alternativas.forEach((a, i) => {
      const k = i === 0 ? 1 : 0.8;
      const t = k * enConjunto(f.titSet, a, 10, 6);
      const m = k * enConjunto(f.marca, a, 9, 5);
      if (t || m >= 9) titulo = true; // the brand counts as "in the name"
      mejor = Math.max(mejor, t, m, k * enConjunto(f.cats, a, 3, 2));
    });
    if (f.modPal.has(original)) mejor = Math.max(mejor, 12);
    // model numbers: "433" or "tt433" inside "TT-433MINI"
    const c = original.replace(/[^a-z0-9]/g, "");
    if (c.length >= 3 && /\d/.test(c) && f.modelo.startsWith(c)) mejor = Math.max(mejor, 14);
    else if (c.length >= 4 && /\d/.test(c) && f.modelo.includes(c)) mejor = Math.max(mejor, 11);
    else if (c.length >= 4 && f.modelo.startsWith(c)) mejor = Math.max(mejor, 12);
    return [mejor, titulo || mejor >= 11];
  }

  function correr(originales, permitirFalta) {
    const palabras = originales.map(mbRaiz);
    const frase = " " + originales.join(" ");
    const compacto = originales.join("");
    const buscaAccesorio = originales.some((w) => /^(compatib|refacc|repuest|carcas|fund|soport|montaj|bracket|adaptad|accesori)/.test(w));
    const salida = [];
    for (const f of fichas) {
      // the whole search is the model ("TT-433MINI", "ds2cd1043") -> always a match
      if (compacto.length >= 4 && /\d/.test(compacto) && f.modelo.startsWith(compacto)) {
        salida.push({ p: f.p, puntos: (f.modelo === compacto ? 300 : 150) + (f.stock > 0 ? 10 : 0) - f.modelo.length / 10 });
        continue;
      }
      let puntos = 0;
      let faltan = 0;
      let enTitulo = 0;
      for (let i = 0; i < palabras.length; i++) {
        const [s, tit] = puntuarPalabra(f, palabras[i], originales[i]);
        if (!s) {
          if (++faltan > permitirFalta) break;
          continue;
        }
        puntos += s;
        if (tit) enTitulo++;
      }
      if (faltan > permitirFalta) continue;
      if (compacto.length >= 3 && f.modelo === compacto) puntos += 200;
      if (originales.length > 1 && f.frase.includes(frase + " ")) puntos += 8;
      else if (originales.length > 1 && f.frase.includes(frase)) puntos += 5;
      if (enTitulo === palabras.length) puntos += 8;
      // the first word of the name is the kind of product ("Cámara ...", "Radio ...")
      if (f.tit.length && palabras.some((w) => f.tit[0] === w || (w.length >= 3 && f.tit[0].startsWith(w)))) puntos += 10;
      if (f.accesorio && !buscaAccesorio) puntos -= 8;
      if (f.stock > 0) puntos += 10 + Math.min(5, Math.log10(f.stock + 1) * 2.5);
      if (!f.precio) puntos -= 20;
      if (!f.foto) puntos -= 5;
      puntos -= faltan * 25;
      puntos -= f.tit.length / 40; // a shorter, more specific title wins a tie
      salida.push({ p: f.p, puntos });
    }
    salida.sort((a, b) => b.puntos - a.puntos);
    return salida;
  }

  function corregir(originales) {
    const v = vocabulario();
    let cambio = false;
    const nuevas = originales.map((w) => {
      const r = mbRaiz(w);
      if (w.length < 3 || /\d/.test(w) || v.cuenta.has(r)) return w;
      if (v.lista.some(([k]) => k.startsWith(r))) return w;
      const max = r.length <= 4 ? 1 : 2;
      let mejor = null;
      for (const [k, n] of v.lista) {
        const d = mbDistancia(r, k, max);
        if (d <= max && (!mejor || d < mejor.d || (d === mejor.d && n > mejor.n))) mejor = { k, d, n };
      }
      if (!mejor) return w;
      cambio = true;
      // show a readable word: the most common full word in the catalog with that stem
      const formas = Object.entries(v.forma.get(mejor.k) || {}).sort((a, b) => b[1] - a[1]);
      return formas.length ? formas[0][0] : mejor.k;
    });
    return cambio ? nuevas : null;
  }

  return {
    // -> { total, resultados: [{p, puntos}], corregido: "texto" | null }
    buscar(q) {
      preparar();
      const originales = mbPalabras(q);
      if (!originales.length) return { total: 0, resultados: [], corregido: null };
      let r = correr(originales, 0);
      let corregido = null;
      if (!r.length) {
        const c = corregir(originales);
        if (c) {
          r = correr(c, 0);
          if (r.length) corregido = c.join(" ");
        }
      }
      // long searches: if nothing has every word, show what has all but one
      if (!r.length && originales.length >= 3) r = correr(originales, 1);
      return { total: r.length, resultados: r, corregido };
    },
  };
}

// most common categories among the best results (weighted by position)
function mbCategoriasTop(resultados, categoriasDeProducto, k1 = 6, k2 = 5) {
  const sub = new Map();
  const cat = new Map();
  resultados.slice(0, 80).forEach(({ p }, i) => {
    const peso = 1 / (1 + i / 20);
    for (const ruta of categoriasDeProducto(p)) {
      if (!ruta.length) continue;
      const hoja = ruta[ruta.length - 1];
      const a = sub.get(hoja.id) || { id: hoja.id, nombre: hoja.nombre, n: 0, w: 0 };
      a.n++;
      a.w += peso;
      sub.set(hoja.id, a);
      if (ruta.length >= 2) {
        const m = ruta[1];
        const b = cat.get(m.id) || { id: m.id, nombre: m.nombre, n: 0, w: 0 };
        b.n++;
        b.w += peso;
        cat.set(m.id, b);
      }
    }
  });
  const top = (m, k) =>
    Array.from(m.values())
      .sort((a, b) => b.w - a.w)
      .slice(0, k)
      .map(({ id, nombre, n }) => ({ id, nombre, n }));
  return { sub: top(sub, k1), cat: top(cat, k2) };
}
// ---------- end of search engine ----------

// recent searches (this browser only)
const CLAVE_BUSQUEDAS = "solutelecom_busquedas";
function busquedasRecientes() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_BUSQUEDAS) || "[]");
  } catch (e) {
    return [];
  }
}
function recordarBusqueda(q) {
  const t = String(q || "").trim();
  if (t.length < 2) return;
  const lista = [t].concat(busquedasRecientes().filter((x) => x.toLowerCase() !== t.toLowerCase())).slice(0, 6);
  try {
    localStorage.setItem(CLAVE_BUSQUEDAS, JSON.stringify(lista));
  } catch (e) {
    // storage not available
  }
}

function irABusqueda(q) {
  recordarBusqueda(q);
  const destino = "#/buscar/" + encodeURIComponent(q.trim());
  if (location.hash === destino) enrutar();
  else location.hash = destino;
}

async function abrirBusqueda(q) {
  const mia = ++peticionActual;
  ocultarInicio();
  document.body.classList.add("vista-catalogo");

  const grid = document.getElementById("productosGrid");
  const info = document.getElementById("catalogoInfo");
  const pager = document.getElementById("paginacion");
  const titulo = document.getElementById("catalogoTitulo");
  const migas = document.getElementById("catMigas");
  if (grid) grid.innerHTML = htmlEsqueletos(8);
  if (pager) pager.innerHTML = "";
  if (info) info.textContent = "";
  if (titulo) titulo.textContent = `Resultados para “${q}”`;
  if (migas) migas.innerHTML = '<a href="#top">Inicio</a> › <span>Búsqueda</span>';
  window.scrollTo(0, 0);

  const r = await buscarProductos(q);
  if (mia !== peticionActual) return;

  vista = { id: null, productos: r.productos, pagina: 1, orden: "", q: "" };
  prepararFiltros();
  const buscar = document.getElementById("buscarProducto");
  buscar.value = "";
  buscar.placeholder = "Filtrar estos resultados";
  document.getElementById("ordenProducto").value = "";
  pintarCatalogo();
  if (!r.productos.length && grid) {
    grid.innerHTML = r.sugerencia
      ? `<p>No encontramos productos para “${esc(q)}”. ¿Quisiste decir <a class="quisiste" href="#/buscar/${encodeURIComponent(r.sugerencia)}">${esc(r.sugerencia)}</a>?</p>`
      : `<p>No encontramos productos para “${esc(q)}”. Prueba con otra palabra o con el modelo.</p>`;
  }
  if (info && r.corregido) {
    info.textContent = `Mostrando resultados para “${r.corregido}” · ` + info.textContent;
  }
  if (info && r.total > r.productos.length) {
    info.textContent += ` · Mostrando los primeros ${r.productos.length} de ${r.total}, escribe algo más específico`;
  }
}

// the category page resets the search box text
(function () {
  const original = abrirCatalogo;
  abrirCatalogo = async function (id) {
    const buscar = document.getElementById("buscarProducto");
    if (buscar) buscar.placeholder = "Buscar en esta categoría";
    return original(id);
  };
})();

// ----- Hero search with live suggestions -----
(function buscadorHero() {
  const form = document.getElementById("heroSearch");
  const input = document.getElementById("heroQ");
  const caja = document.getElementById("heroSug");
  if (!form || !input || !caja) return;

  let timer = null;
  let ultima = 0;
  let activo = -1;

  const cerrar = () => {
    caja.hidden = true;
    activo = -1;
    input.setAttribute("aria-expanded", "false");
  };
  const items = () => Array.from(caja.querySelectorAll(".hs-item"));

  async function sugerir() {
    const q = input.value.trim();
    if (q.length < 2) return cerrar();
    const mia = ++ultima;
    const r = await buscarProductos(q, 8);
    if (mia !== ultima) return;

    const cats = r.categorias || { sub: [], cat: [] };
    const lista = (t, arr) =>
      arr.length
        ? `<h5>${t}</h5><ul>${arr.map((c) => `<li><a href="#/categoria/${esc(c.id)}">${esc(c.nombre)}</a></li>`).join("")}</ul>`
        : "";
    const columna = lista("Subcategorías relevantes", cats.sub || []) + lista("Categorías", cats.cat || []);

    const productosHtml = r.productos.length
      ? (r.corregido ? `<p class="hs-empty">Mostrando resultados para “${esc(r.corregido)}”</p>` : "") +
        r.productos
          .map((p) => {
            recordarProducto(p);
            const b = precioBase(p);
            const stock = Number(p.total_existencia) || 0;
            const id = esc(p.producto_id);
            return `<div class="hs-item" role="option" data-vista="${id}" tabindex="-1">
                <img src="${esc(p.img_portada)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
                <div class="hs-info">
                  <span class="hs-t">${esc(p.titulo)}</span>
                  <span class="hs-m"><span>${esc(p.modelo)}</span><span class="hs-marca">${esc(p.marca)}</span></span>
                  <div class="hs-fila">
                    <span class="hs-p">${isNaN(b.usd) ? "Consultar" : "MXN " + dinero(precioUnitario(b.usd))}<small>IVA incluido</small></span>
                    ${stock > 0 ? `<span class="hs-stock">${stock > 500 ? "500+" : stock}</span>` : `<span class="hs-stock no">Sin stock</span>`}
                    ${
                      stock > 0
                        ? `<span class="hs-cant"><button type="button" data-sq="-1" aria-label="Menos">−</button><input type="number" value="1" min="1" max="${Math.min(stock, 100)}" aria-label="Cantidad"><button type="button" data-sq="1" aria-label="Más">+</button></span>
                           <button type="button" class="hs-add" data-add="${id}" data-qty="1">Agregar</button>`
                        : ""
                    }
                  </div>
                </div>
              </div>`;
          })
          .join("") +
        `<a class="hs-all" href="#/buscar/${encodeURIComponent(q)}">Ver los ${r.total.toLocaleString("es-MX")} resultados ›</a>`
      : r.sugerencia
      ? `<p class="hs-empty">Sin resultados para “${esc(q)}”. ¿Quisiste decir <a class="quisiste" href="#" data-quisiste="${esc(r.sugerencia)}">${esc(r.sugerencia)}</a>?</p>`
      : `<p class="hs-empty">Sin resultados para “${esc(q)}”. Prueba con otra palabra o el modelo.</p>`;

    caja.innerHTML = `${columna ? `<div class="hs-cats">${columna}</div>` : ""}<div class="hs-prods">${productosHtml}</div>`;
    caja.classList.toggle("con-cats", !!columna);
    caja.hidden = false;
    activo = -1;
    input.setAttribute("aria-expanded", "true");
  }

  // quantity buttons inside the suggestions
  caja.addEventListener("click", (e) => {
    const b = e.target.closest("[data-sq]");
    if (!b) return;
    e.stopPropagation();
    const fila = b.closest(".hs-item");
    const campo = fila.querySelector(".hs-cant input");
    const max = Number(campo.max) || 100;
    campo.value = Math.min(Math.max((Number(campo.value) || 1) + Number(b.dataset.sq), 1), max);
    fila.querySelector(".hs-add").dataset.qty = campo.value;
  });
  caja.addEventListener("change", (e) => {
    if (!e.target.matches(".hs-cant input")) return;
    const max = Number(e.target.max) || 100;
    e.target.value = Math.min(Math.max(Math.floor(Number(e.target.value) || 1), 1), max);
    e.target.closest(".hs-item").querySelector(".hs-add").dataset.qty = e.target.value;
  });
  caja.addEventListener("click", (e) => {
    if (e.target.closest(".hs-cant input")) e.stopPropagation();
  }, true);

  function mostrarRecientes() {
    const lista = busquedasRecientes();
    if (input.value.trim() || !lista.length) return;
    caja.classList.remove("con-cats");
    caja.innerHTML = `<div class="hs-prods hs-recientes">
        <div class="hs-rec-head"><span>Búsquedas recientes</span><button type="button" data-rec-borrar>Borrar</button></div>
        ${lista.map((t) => `<a href="#" class="hs-rec" data-quisiste="${esc(t)}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>${esc(t)}</a>`).join("")}
      </div>`;
    caja.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }
  input.addEventListener("focus", mostrarRecientes);
  input.addEventListener("input", () => {
    clearTimeout(timer);
    if (!input.value.trim()) return mostrarRecientes();
    timer = setTimeout(sugerir, 220);
  });
  // "¿Quisiste decir…?" and recent searches: run that search
  caja.addEventListener("click", (e) => {
    const borrar = e.target.closest("[data-rec-borrar]");
    if (borrar) {
      e.stopPropagation();
      try { localStorage.removeItem(CLAVE_BUSQUEDAS); } catch (err) { /* ignore */ }
      return cerrar();
    }
    const q = e.target.closest("[data-quisiste]");
    if (!q) return;
    e.preventDefault();
    e.stopPropagation();
    input.value = q.dataset.quisiste;
    sugerir();
    input.focus();
  });

  input.addEventListener("keydown", (e) => {
    const lista = items();
    if (caja.hidden || !lista.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      activo = (activo + (e.key === "ArrowDown" ? 1 : -1) + lista.length) % lista.length;
      lista.forEach((a, i) => a.classList.toggle("active", i === activo));
    } else if (e.key === "Enter" && activo >= 0) {
      e.preventDefault();
      cerrar();
      if (window.abrirVistaRapida) window.abrirVistaRapida(lista[activo].dataset.vista);
    } else if (e.key === "Escape") {
      cerrar();
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return input.focus();
    cerrar();
    irABusqueda(q);
  });

  caja.addEventListener("click", (e) => {
    if (e.target.closest("[data-quisiste], [data-rec-borrar]")) return;
    if (e.target.closest("a, [data-add]") || (e.target.closest("[data-vista]") && !e.target.closest(".hs-cant"))) {
      recordarBusqueda(input.value);
      cerrar();
    }
  });
  document.addEventListener("click", (e) => {
    if (!form.contains(e.target)) cerrar();
  });
})();

// ----- 3D header: the waves and the grid floor follow the mouse -----
(function header3D() {
  const hero = document.getElementById("hero");
  if (!hero) return;
  if (!window.matchMedia("(pointer: fine)").matches) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  let pendiente = null;
  hero.addEventListener("mousemove", (e) => {
    const caja = hero.getBoundingClientRect();
    const x = (e.clientX - caja.left) / caja.width - 0.5;
    const y = (e.clientY - caja.top) / caja.height - 0.5;
    if (pendiente) return;
    pendiente = requestAnimationFrame(() => {
      hero.style.setProperty("--ry", (x * 8).toFixed(2) + "deg");
      hero.style.setProperty("--rx", (y * -6).toFixed(2) + "deg");
      pendiente = null;
    });
  });
  hero.addEventListener("mouseleave", () => {
    hero.style.setProperty("--ry", "0deg");
    hero.style.setProperty("--rx", "0deg");
  });
})();

// ----- 3D carousel of featured products -----
(function carrusel3D() {
  const cont = document.getElementById("heroCarousel");
  const ring = document.getElementById("hcRing");
  if (!cont || !ring) return;

  const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let productos = [];
  let paso = 36;
  let angulo = 0;
  let objetivo = null;
  let pausado = false;
  let arrastre = null;
  let movido = false;
  let antes = performance.now();

  async function cargar() {
    let lista = [];
    try {
      const r = await fetch(API_PAGOS + "/destacados");
      if (r.ok) lista = (await r.json()).productos || [];
    } catch (e) {
      // server not reachable: use the local list
    }
    if (!lista.length) {
      await datosListos;
      // without the server: also a different set every 30 minutes
      const periodo = Math.floor(Date.now() / (30 * 60000));
      await obtenerListaProductos();
      const buenos = listaProductos.filter(
        (p) => (Number(p.total_existencia) || 0) >= 5 && p.img_portada && !isNaN(precioBase(p).usd)
      );
      const inicio = buenos.length ? (periodo * 10) % buenos.length : 0;
      lista = buenos.slice(inicio, inicio + 10);
      if (lista.length < 10) lista = lista.concat(buenos.slice(0, 10 - lista.length));
    }
    productos = lista.slice(0, 10);
    if (productos.length < 4) return; // not enough to make a ring
    pintar();
    cont.hidden = false;
    medir();
    requestAnimationFrame(cuadro);
  }

  function pintar() {
    paso = 360 / productos.length;
    ring.style.setProperty("--step", paso + "deg");
    ring.innerHTML = productos
      .map((p, i) => {
        const b = precioBase(p);
        const precio = isNaN(b.usd) ? "Consultar" : dinero(precioUnitario(b.usd));
        const desc = b.antes ? Math.round((1 - b.usd / b.antes) * 100) : 0;
        return `<a class="hc-card" style="--i:${i}" data-i="${i}" draggable="false"
                   href="#/buscar/${encodeURIComponent(p.modelo || p.titulo)}" aria-label="${esc(p.titulo)}">
            <div class="hc-img"><img src="${esc(p.img_portada)}" alt="" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'"></div>
            ${desc > 0 ? `<span class="hc-badge">-${desc}%</span>` : ""}
            <div class="hc-body">
              <span class="hc-brand">${esc(p.marca)}</span>
              <span class="hc-title">${esc(p.titulo)}</span>
              <span class="hc-price">${b.antes ? `<s>${dinero(precioUnitario(b.antes))}</s>` : ""}${precio}</span>
            </div>
          </a>`;
      })
      .join("");
  }

  // ring radius from the card width, so the cards never overlap
  function medir() {
    const w = parseFloat(getComputedStyle(cont).getPropertyValue("--card-w")) || 200;
    const r = Math.round(w / 2 / Math.tan(Math.PI / productos.length)) + 26;
    cont.style.setProperty("--r", r + "px");
  }
  window.addEventListener("resize", () => productos.length && medir());

  function cuadro(ahora) {
    const dt = Math.min(ahora - antes, 50);
    antes = ahora;

    if (objetivo !== null) {
      angulo += (objetivo - angulo) * Math.min(1, dt / 140);
      if (Math.abs(objetivo - angulo) < 0.05) {
        angulo = objetivo;
        objetivo = null;
      }
    } else if (!pausado && !arrastre && !reducido) {
      angulo -= dt * 0.012; // about 12 degrees per second
    }
    ring.style.setProperty("--angle", angulo + "deg");

    // the card facing the visitor is bright, the ones behind are dimmer
    const tarjetas = ring.children;
    for (let i = 0; i < tarjetas.length; i++) {
      const rel = (((i * paso + angulo) % 360) + 540) % 360 - 180;
      const frente = Math.cos((rel * Math.PI) / 180);
      tarjetas[i].style.filter = `brightness(${(0.42 + 0.58 * Math.max(frente, 0)).toFixed(2)})`;
      tarjetas[i].classList.toggle("front", Math.abs(rel) < paso / 2);
    }
    requestAnimationFrame(cuadro);
  }

  const ajustar = (a) => Math.round(a / paso) * paso;

  cont.addEventListener("click", (e) => {
    const flecha = e.target.closest("[data-hc]");
    if (flecha) objetivo = ajustar(objetivo ?? angulo) - Number(flecha.dataset.hc) * paso;
  });

  // a card that is not in front rotates into view instead of opening
  ring.addEventListener("click", (e) => {
    const card = e.target.closest(".hc-card");
    if (!card) return;
    if (movido) {
      e.preventDefault();
      return;
    }
    if (!card.classList.contains("front")) {
      e.preventDefault();
      const i = Number(card.dataset.i);
      const destino = -i * paso;
      objetivo = angulo + ((((destino - angulo) % 360) + 540) % 360 - 180);
    }
  });

  // drag to spin
  ring.addEventListener("pointerdown", (e) => {
    arrastre = { x: e.clientX, a: angulo };
    movido = false;
    objetivo = null;
  });
  window.addEventListener("pointermove", (e) => {
    if (!arrastre) return;
    const dx = e.clientX - arrastre.x;
    if (Math.abs(dx) > 6) {
      movido = true;
      ring.classList.add("dragging");
    }
    if (movido) angulo = arrastre.a + dx * 0.35;
  });
  window.addEventListener("pointerup", () => {
    if (!arrastre) return;
    arrastre = null;
    ring.classList.remove("dragging");
    if (movido) objetivo = ajustar(angulo);
    setTimeout(() => (movido = false), 0);
  });

  cont.addEventListener("mouseenter", () => (pausado = true));
  cont.addEventListener("mouseleave", () => (pausado = false));
  cont.addEventListener("focusin", () => (pausado = true));
  cont.addEventListener("focusout", () => (pausado = false));

  cargar();
})();

// ----- Stock per branch, Syscom style: every branch listed, "Mi sucursal" first -----
// Syscom branches in the same order Syscom shows them (branches it sends that are not here are added at the end)
const SUCURSALES_SYSCOM = [
  ["Aguascalientes", "Aguascalientes"], ["Cancún", "Quintana Roo"], ["Cd. Juárez", "Chihuahua"],
  ["Matriz Chihuahua", "Chihuahua"], ["Chihuahua Norte", "Chihuahua"], ["Culiacán", "Sinaloa"],
  ["Guadalajara", "Jalisco"], ["Hermosillo", "Sonora"], ["La Paz", "Baja California Sur"], ["León", "Guanajuato"],
  ["Mérida", "Yucatán"], ["México Norte", "Ciudad de México"], ["México Sureste", "Ciudad de México"],
  ["Monterrey", "Nuevo León"], ["Monterrey Centro", "Nuevo León"], ["Oaxaca", "Oaxaca"], ["Puebla", "Puebla"],
  ["Querétaro", "Querétaro"], ["San Luis Potosí", "San Luis Potosí"], ["Tepotzotlán", "Estado de México"],
  ["Tijuana", "Baja California"], ["Toluca", "Estado de México"], ["Torreón", "Coahuila"],
  ["Veracruz", "Veracruz"], ["Villahermosa", "Tabasco"],
];
// customer's state -> closest Syscom branch (for the "sugerida para ti" branch)
const SUCURSAL_POR_ESTADO = {
  "Aguascalientes": "Aguascalientes", "Baja California": "Tijuana", "Baja California Sur": "La Paz", "Campeche": "Mérida",
  "Chiapas": "Villahermosa", "Chihuahua": "Matriz Chihuahua", "Ciudad de México": "México Norte", "Coahuila": "Torreón",
  "Colima": "Guadalajara", "Durango": "Torreón", "Estado de México": "Tepotzotlán", "Guanajuato": "León", "Guerrero": "México Sureste",
  "Hidalgo": "México Norte", "Jalisco": "Guadalajara", "Michoacán": "Guadalajara", "Morelos": "México Sureste", "Nayarit": "Guadalajara",
  "Nuevo León": "Monterrey", "Oaxaca": "Oaxaca", "Puebla": "Puebla", "Querétaro": "Querétaro", "Quintana Roo": "Cancún",
  "San Luis Potosí": "San Luis Potosí", "Sinaloa": "Culiacán", "Sonora": "Hermosillo", "Tabasco": "Villahermosa",
  "Tamaulipas": "Monterrey", "Tlaxcala": "Puebla", "Veracruz": "Veracruz", "Yucatán": "Mérida", "Zacatecas": "Aguascalientes",
};
const CLAVE_SUCURSAL = "solutelecom_sucursal";
const CLAVE_SOLO_TOTAL = "solutelecom_solo_total";
const PIN_SUC = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>';
const ESTRELLA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/></svg>';
const claveSuc = (t) => sinAcentosQ(t).replace(/\b(cd|matriz|sucursal)\b/g, "").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();

function leerLocal(k) {
  try { return localStorage.getItem(k) || ""; } catch (e) { return ""; }
}
function guardarLocal(k, v) {
  try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) { /* storage not available */ }
}
// { nombre, sugerida } : the branch the customer picked, or one suggested from their saved address
function miSucursal() {
  const elegida = leerLocal(CLAVE_SUCURSAL);
  if (elegida) return { nombre: elegida, sugerida: false };
  const estado = (typeof leerDatos === "function" && leerDatos().estado) || "";
  return SUCURSAL_POR_ESTADO[estado] ? { nombre: SUCURSAL_POR_ESTADO[estado], sugerida: true } : null;
}

// joins Syscom's data with the full branch list
function listaCompletaSucursales(sucursales) {
  const porClave = new Map();
  for (const s of sucursales || []) porClave.set(claveSuc(s.sucursal), s);
  const usadas = new Set();
  const lista = SUCURSALES_SYSCOM.map(([nombre, estado]) => {
    const k = claveSuc(nombre);
    const s = porClave.get(k);
    if (s) usadas.add(k);
    return { sucursal: nombre, estado, nuevo: s ? s.nuevo || 0 : 0, transito: s ? s.transito || 0 : 0, caja_abierta: s ? s.caja_abierta || 0 : 0 };
  });
  for (const [k, s] of porClave) if (!usadas.has(k)) lista.push({ ...s });
  return lista;
}

function resumenExistencias(sucursales) {
  const con = (sucursales || []).filter((s) => s.nuevo > 0);
  if (!con.length) return "";
  const estados = new Set(con.map((s) => s.estado || s.sucursal));
  return `En ${con.length} ${con.length === 1 ? "sucursal" : "sucursales"} de ${estados.size} ${estados.size === 1 ? "estado" : "estados"}`;
}

// asks the server for one product's branches; tries twice (the server may be waking up)
async function pedirExistencias(id) {
  const g = sucursalesCache.get(String(id));
  if (g && (g.sucursales || []).length) return g;
  let ultimo;
  for (let intento = 0; intento < 2; intento++) {
    try {
      const r = await fetch(API_PAGOS + "/existencias/" + encodeURIComponent(id));
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(d.error || "El servidor respondió " + r.status), { definitivo: r.status < 500 });
      sucursalesCache.set(String(id), d);
      return d;
    } catch (e) {
      ultimo = e;
      if (e.definitivo) break;
      await new Promise((ok) => setTimeout(ok, 2500));
    }
  }
  throw new Error(
    ultimo && ultimo.message === "Failed to fetch"
      ? "No pudimos consultar las sucursales en este momento (el servidor no respondió)."
      : (ultimo && ultimo.message) || "No se pudo consultar el desglose."
  );
}
// loads and paints the branch list of product "id" inside "cont"
async function cargarListaSucursales(cont, id, modelo, alTotal) {
  if (!cont) return;
  cont.dataset.id = id;
  cont.dataset.modelo = modelo || "";
  cont._reintentar = () => cargarListaSucursales(cont, id, modelo, alTotal);
  pintarListaSucursales(cont, null);
  try {
    const d = await pedirExistencias(id);
    if (cont.dataset.id !== String(id)) return;
    if (alTotal && d.total) alTotal(d);
    pintarListaSucursales(cont, d.sucursales || []);
    return d;
  } catch (err) {
    if (cont.dataset.id === String(id)) pintarListaSucursales(cont, [], err.message);
  }
}

// paints the whole block (my-branch bar + table) inside "cont"; sucursales = null while loading
function pintarListaSucursales(cont, sucursales, aviso) {
  if (!cont) return;
  cont._suc = sucursales;
  cont._aviso = aviso || "";
  const n = (v) => Number(v || 0).toLocaleString("es-MX");
  const mia = miSucursal();
  const soloTotal = leerLocal(CLAVE_SOLO_TOTAL) === "1";
  const lista = listaCompletaSucursales(sucursales || []);
  const claveMia = mia ? claveSuc(mia.nombre) : "";
  const filaMia = lista.find((s) => claveSuc(s.sucursal) === claveMia);
  const ordenada = filaMia ? [filaMia, ...lista.filter((s) => s !== filaMia)] : lista;

  const barra = `<div class="suc-barra">
      <span>${mia
        ? `Mi sucursal: <b>${esc(mia.nombre)}</b>${mia.sugerida ? " <small>(sugerida para ti)</small>" : ""}${
            filaMia && !soloTotal && sucursales && sucursales.length ? (filaMia.nuevo ? ` · <em class="suc-ok">${n(filaMia.nuevo)} disponibles</em>` : ' · <em class="suc-no">sin piezas aquí</em>') : ""}`
        : "Elige tu sucursal más cercana"}</span>
      <span class="suc-links">
        <button type="button" data-suc="cambiar">${mia ? "Cambiar" : "Elegir"}</button>
        <button type="button" data-suc="solo">${soloTotal ? "Ver sucursales" : "Solo total"}</button>
      </span>
    </div>
    <div class="suc-elegir" hidden>
      <div class="suc-elegir-top">
        <strong>Elige tu sucursal</strong>
        <button type="button" class="suc-cerrar" data-suc="cerrar" aria-label="Cerrar">&times;</button>
      </div>
      <input type="search" class="suc-buscar" placeholder="Buscar ciudad o estado…" aria-label="Buscar sucursal">
      <div class="suc-opciones">
        ${lista
          .map(
            (s) => `<button type="button" class="suc-op${claveSuc(s.sucursal) === claveMia ? " on" : ""}" data-suc="elegir" data-nombre="${esc(s.sucursal)}" data-buscar="${esc(sinAcentosQ(s.sucursal + " " + (s.estado || "")))}">
              ${PIN_SUC}<span><b>${esc(s.sucursal)}</b><small>${esc(s.estado || "")}</small></span>
              ${sucursales && sucursales.length ? (s.nuevo ? `<em class="disp-n">${n(s.nuevo)}</em>` : '<em class="suc-op-cero">0</em>') : ""}
            </button>`
          )
          .join("")}
      </div>
    </div>`;

  let cuerpo;
  if (sucursales === null) cuerpo = '<p class="disp-msg">Consultando existencias…</p>';
  else if (soloTotal) cuerpo = "";
  else if (!sucursales.length)
    cuerpo = `<p class="disp-msg">${esc(aviso || "Syscom no envió el desglose por sucursal de este producto.")}<br><small>El total de existencias sí está actualizado.</small></p>
      <div class="suc-acciones">${cont.dataset.id ? `<button type="button" class="btn btn-outline" data-suc="reintentar">Reintentar</button>` : ""}
      <a class="btn btn-outline" href="https://wa.me/${WHATSAPP_VENTAS}?text=${encodeURIComponent("Hola, ¿en qué sucursal tienen el producto " + (cont.dataset.modelo || cont.dataset.id || "") + "?")}" target="_blank" rel="noopener">Preguntar por WhatsApp</a></div>`;
  else
    cuerpo = `<div class="suc-tabla" role="table" aria-label="Existencias por sucursal">
        <div class="suc-fila suc-th" role="row"><span role="columnheader">Sucursal</span><span role="columnheader">Nuevo</span><span role="columnheader">${ICONO_CAMION}En tránsito</span><span role="columnheader">Caja abierta</span></div>
        ${ordenada
          .map((s) => {
            const esMia = claveSuc(s.sucursal) === claveMia;
            return `<div class="suc-fila${esMia ? " es-mia" : ""}${s.nuevo ? " con" : ""}" role="row">
              <span class="suc-nombre" role="cell">${PIN_SUC}<span title="${esc(s.estado || "")}">${esc(s.sucursal)}</span>${esMia ? '<i class="suc-tag">Mi sucursal</i>' : ""}
                <button type="button" class="suc-estrella${esMia ? " on" : ""}" data-suc="estrella" data-nombre="${esc(s.sucursal)}" aria-label="${esMia ? "Es mi sucursal" : "Elegir " + esc(s.sucursal) + " como mi sucursal"}" title="${esMia ? "Mi sucursal" : "Elegir como mi sucursal"}">${ESTRELLA}</button></span>
              <span role="cell">${s.nuevo ? `<span class="disp-n">${n(s.nuevo)}</span>` : ""}</span>
              <span role="cell">${s.transito ? `<span class="disp-t">${n(s.transito)}</span>` : ""}</span>
              <span role="cell">${s.caja_abierta ? `<span class="disp-t">${n(s.caja_abierta)}</span>` : ""}</span>
            </div>`;
          })
          .join("")}
      </div>`;
  const resumen = sucursales && sucursales.length && !soloTotal ? resumenExistencias(sucursales) : "";
  cont.innerHTML = barra + (resumen ? `<p class="suc-resumen">${resumen}</p>` : "") + cuerpo;
}
function repintarListasSucursales() {
  document.querySelectorAll(".suc-comp").forEach((c) => {
    if (c._suc !== undefined) pintarListaSucursales(c, c._suc, c._aviso);
  });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-suc]");
  if (!b) return;
  const accion = b.dataset.suc;
  if (accion === "cambiar" || accion === "cerrar") {
    const comp = b.closest(".suc-comp");
    const panel = comp.querySelector(".suc-elegir");
    const abrir = accion === "cambiar" && panel.hidden;
    panel.hidden = !abrir;
    comp.classList.toggle("eligiendo", abrir);
    if (abrir) {
      const q = panel.querySelector(".suc-buscar");
      q.value = "";
      panel.querySelectorAll(".suc-op").forEach((o) => (o.hidden = false));
      const on = panel.querySelector(".suc-op.on");
      if (on) on.scrollIntoView({ block: "nearest" });
      if (window.matchMedia("(min-width: 700px)").matches) q.focus();
    }
  } else if (accion === "elegir") {
    guardarLocal(CLAVE_SUCURSAL, b.dataset.nombre);
    repintarListasSucursales();
  } else if (accion === "solo") {
    guardarLocal(CLAVE_SOLO_TOTAL, leerLocal(CLAVE_SOLO_TOTAL) === "1" ? "" : "1");
    repintarListasSucursales();
  } else if (accion === "reintentar") {
    const cont = b.closest(".suc-comp");
    if (cont && cont._reintentar) cont._reintentar();
  } else if (accion === "estrella") {
    guardarLocal(CLAVE_SUCURSAL, b.dataset.nombre);
    repintarListasSucursales();
  }
});
document.addEventListener("input", (e) => {
  const q = e.target.closest(".suc-buscar");
  if (!q) return;
  const t = sinAcentosQ(q.value).trim();
  q.closest(".suc-elegir").querySelectorAll(".suc-op").forEach((o) => (o.hidden = !!t && !o.dataset.buscar.includes(t)));
});

// ----- Availability window (opened from the stock line of any product) -----
(function disponibilidad() {
  const modal = document.getElementById("dispModal");
  if (!modal) return;
  const titulo = document.getElementById("dispTitle");
  const total = document.getElementById("dispTotal");
  const cont = document.getElementById("dispLista");

  async function abrir(id) {
    const p = buscarProductoMostrado(id);
    titulo.textContent = "Disponibilidad" + (p && p.modelo ? " · " + p.modelo : "");
    total.textContent = p ? (Number(p.total_existencia) || 0).toLocaleString("es-MX") + " unidades" : "—";
    if (!modal.open) modal.showModal();
    cargarListaSucursales(cont, String(id), p && p.modelo, (d) => {
      total.textContent = Number(d.total).toLocaleString("es-MX") + " unidades";
    });
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-disp]");
    if (b && b.dataset.disp) abrir(b.dataset.disp);
  });
  modal.querySelector(".disp-close").addEventListener("click", () => modal.close());
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.close();
  });
})();

// =========================================================
// WhatsApp tooltip: shows once a few seconds after loading
// =========================================================
(function whatsappTip() {
  const wa = document.querySelector(".wa-fab");
  if (!wa) return;
  const tip = document.createElement("span");
  tip.className = "wa-tip";
  tip.textContent = "¿Dudas con tu proyecto? Escríbenos";
  wa.appendChild(tip);
  setTimeout(() => {
    wa.classList.add("tip-on");
    setTimeout(() => wa.classList.remove("tip-on"), 6000);
  }, 4000);
})();


// =========================================================
// Header height: the sidebar and menus sit right below it
// =========================================================
(function altoHeader() {
  const header = document.querySelector("body > header");
  if (!header) return;
  // its own variable: --header-h also sizes the header itself, which would make it grow forever
  // the header scrolls away, so this is how much of it is still on screen (0 once it is gone)
  let pendiente = false;
  const medir = () => {
    pendiente = false;
    const visible = Math.max(0, Math.round(header.getBoundingClientRect().bottom));
    document.documentElement.style.setProperty("--alto-header", visible + "px");
  };
  const pedir = () => {
    if (!pendiente) {
      pendiente = true;
      requestAnimationFrame(medir);
    }
  };
  medir();
  window.addEventListener("scroll", pedir, { passive: true });
  window.addEventListener("resize", pedir);
  if (window.ResizeObserver) new ResizeObserver(pedir).observe(header);
})();

// =========================================================
// Account chip: photo (or initials) + name once signed in
// =========================================================
// auth.js can pass the user's data with:
//   window.mostrarCuenta({ nombre: "Ramón Torres", foto: "https://…" })   // on sign in
//   window.mostrarCuenta(null)                                          // on sign out
// Without it, the chip uses the name auth.js writes in "loginLabel" and shows initials.
(function cuentaUsuario() {
  const avatar = document.getElementById("navAvatar");
  const label = document.getElementById("loginLabel");
  if (!avatar || !label) return;
  const ICONO = avatar.innerHTML;
  let pintando = false;

  const iniciales = (nombre) =>
    String(nombre || "")
      .replace(/[^\p{L}\s]/gu, " ")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase();

  function pintar() {
    if (pintando) return;
    pintando = true;
    const conSesion = !!document.body.dataset.user;
    const u = window.usuarioActual || {};

    if (!conSesion) {
      avatar.innerHTML = ICONO;
      if (label.textContent.trim() !== "Iniciar Sesión") label.textContent = "Iniciar Sesión";
      document.getElementById("loginBtn").title = "";
    } else {
      const textoActual = label.textContent.trim();
      const nombre =
        u.nombre ||
        (textoActual && !/^(iniciar sesi[oó]n|cerrar sesi[oó]n|salir)$/i.test(textoActual) ? textoActual : "") ||
        "Mi cuenta";
      const corto = nombre.split(/\s+/).slice(0, 2).join(" ");
      if (label.textContent !== corto) label.textContent = corto;

      if (u.foto) {
        if (!avatar.querySelector("img") || avatar.querySelector("img").src !== u.foto) {
          avatar.innerHTML = "";
          const img = document.createElement("img");
          img.alt = "";
          img.referrerPolicy = "no-referrer";
          img.src = u.foto;
          img.onerror = () => (avatar.textContent = iniciales(nombre) || "•");
          avatar.appendChild(img);
        }
      } else {
        avatar.textContent = iniciales(nombre) || "•";
      }
      document.getElementById("loginBtn").title = nombre + (u.email ? " · " + u.email : "");
    }
    pintando = false;
  }

  window.mostrarCuenta = (u) => {
    window.usuarioActual = u || null;
    pintar();
  };

  // follow auth.js: it marks the body with data-user and may write the name in the label
  new MutationObserver(pintar).observe(document.body, { attributes: true, attributeFilter: ["data-user"] });
  new MutationObserver(pintar).observe(label, { childList: true, characterData: true, subtree: true });
  pintar();
})();

// =========================================================
// Branch stock shown on each card, without clicking
// Cards ask the server in groups when they come into view.
// =========================================================
const sucursalesCache = new Map(); // id -> { total, sucursales }
const sucursalesPendientes = new Set();
let sucursalesTimer = null;

function pintarSucursalesEn(caja, info) {
  const con = (info.sucursales || []).filter((s) => s.nuevo > 0).sort((a, b) => b.nuevo - a.nuevo);
  if (!con.length) {
    caja.innerHTML = '<span class="pc-suc-cargando">Stock en tránsito o bajo pedido</span>';
    return;
  }
  const top = con.slice(0, 3);
  caja.innerHTML =
    top
      .map((s) => `<span class="pc-suc-item" title="${esc(s.estado || s.sucursal)}">${esc(s.sucursal)} <b>${s.nuevo.toLocaleString("es-MX")}</b></span>`)
      .join("") +
    (con.length > 3 ? `<span class="pc-suc-mas">+${con.length - 3} sucursales</span>` : "");
}

async function pedirSucursales() {
  sucursalesTimer = null;
  const ids = Array.from(sucursalesPendientes).slice(0, 60);
  ids.forEach((id) => sucursalesPendientes.delete(id));
  if (!ids.length) return;
  let datos = {};
  try {
    const r = await fetch(API_PAGOS + "/existencias-lote?ids=" + ids.join(","));
    if (r.ok) datos = await r.json();
  } catch (e) {
    // server not reachable: the cards keep the total only
  }
  ids.forEach((id) => {
    if (datos[id]) sucursalesCache.set(id, datos[id]);
    document.querySelectorAll(`.pc-suc[data-suc="${id}"]`).forEach((caja) => {
      if (datos[id]) pintarSucursalesEn(caja, datos[id]);
      else caja.remove(); // no breakdown available: the "Ver todas" button still works
    });
  });
  if (sucursalesPendientes.size) pedirSucursales();
}

const observadorSucursales =
  "IntersectionObserver" in window
    ? new IntersectionObserver(
        (entradas) => {
          entradas.forEach((e) => {
            if (!e.isIntersecting) return;
            observadorSucursales.unobserve(e.target);
            const id = e.target.dataset.suc;
            if (sucursalesCache.has(id)) return pintarSucursalesEn(e.target, sucursalesCache.get(id));
            sucursalesPendientes.add(id);
            if (!sucursalesTimer) sucursalesTimer = setTimeout(pedirSucursales, 150);
          });
        },
        { rootMargin: "300px 0px" }
      )
    : null;

function cargarSucursales(contenedor) {
  if (!contenedor) return;
  contenedor.querySelectorAll(".pc-suc[data-suc]").forEach((caja) => {
    if (observadorSucursales) observadorSucursales.observe(caja);
    else {
      sucursalesPendientes.add(caja.dataset.suc);
      if (!sucursalesTimer) sucursalesTimer = setTimeout(pedirSucursales, 150);
    }
  });
}

// =========================================================
// Home page: "Productos en existencia" (no search needed)
// =========================================================
(function productosInicio() {
  const grid = document.getElementById("inicioGrid");
  const mas = document.getElementById("inicioMas");
  const info = document.getElementById("inicioInfo");
  if (!grid || !mas) return;
  let pagina = 0;
  let paginas = 1;
  let cargando = false;

  async function cargar() {
    if (cargando || pagina >= paginas) return;
    cargando = true;
    mas.disabled = true;
    mas.textContent = "Cargando…";
    let d = null;
    try {
      const r = await fetch(API_PAGOS + "/en-existencia?pagina=" + (pagina + 1));
      if (r.ok) d = await r.json();
    } catch (e) {
      // server not reachable: use the local list
    }
    if (!d) {
      await datosListos;
      await obtenerListaProductos();
      const buenos = listaProductos.filter(
        (p) => (Number(p.total_existencia) || 0) >= 5 && p.img_portada && !isNaN(precioBase(p).usd)
      );
      // a different starting point every 30 minutes
      const giro = buenos.length ? (Math.floor(Date.now() / (30 * 60000)) * 12) % buenos.length : 0;
      const ordenados = buenos.slice(giro).concat(buenos.slice(0, giro));
      const desde = pagina * 12;
      d = { total: buenos.length, paginas: Math.max(1, Math.ceil(buenos.length / 12)), productos: ordenados.slice(desde, desde + 12) };
    }
    pagina += 1;
    paginas = d.paginas || 1;
    if (pagina === 1) grid.innerHTML = "";
    const temp = document.createElement("div");
    temp.innerHTML = (d.productos || []).map(htmlTarjeta).join("");
    const nuevos = Array.from(temp.children);
    nuevos.forEach((n) => grid.appendChild(n));
    if (info && d.total) info.textContent = d.total.toLocaleString("es-MX") + " productos con existencia";
    if (!grid.children.length) grid.innerHTML = "<p>Pronto verás aquí nuestros productos.</p>";
    mas.hidden = pagina >= paginas;
    mas.disabled = false;
    mas.textContent = "Ver más productos";
    cargando = false;
  }

  mas.addEventListener("click", cargar);
  // load when the section gets close to the screen
  if ("IntersectionObserver" in window) {
    const o = new IntersectionObserver((e) => {
      if (e[0].isIntersecting) {
        o.disconnect();
        cargar();
      }
    }, { rootMargin: "400px 0px" });
    o.observe(grid);
  } else cargar();
})();


// pick a saved address in checkout
document.addEventListener("change", (e) => {
  if (e.target.id !== "dirGuardada" || e.target.value === "") return;
  const dir = ((window.cuentaCliente || {}).direcciones || [])[Number(e.target.value)];
  const f = document.getElementById("datosForm");
  if (!dir || !f) return;
  ["nombre", "telefono", "calle", "numero", "colonia", "cp", "ciudad", "estado", "referencias"].forEach((k) => {
    if (f.elements[k] && dir[k] != null) f.elements[k].value = dir[k];
  });
  guardarDatosForm(f);
  if (typeof enlazarCP === "function") enlazarCP("abrir");
  if (typeof programarCotizacion === "function") programarCotizacion(0);
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-cuenta-dir]")) return;
  e.preventDefault();
  if (window.abrirMiCuenta) window.abrirMiCuenta("direcciones");
});
// when the account finishes loading while the delivery form is open, refresh it once
document.addEventListener("cuenta-lista", () => {
  if (document.body.classList.contains("vista-carrito") && pasoCarrito === "datos" && !leerDatos().calle) pintarPaginaCarrito();
});

// =========================================================
// Quick view: click a card to see the product in detail
// =========================================================
const WHATSAPP_VENTAS = "523335034338";

(function vistaRapida() {
  const dlg = document.createElement("dialog");
  dlg.className = "modal qv-modal";
  dlg.setAttribute("aria-labelledby", "qvTitulo");
  dlg.innerHTML = `
    <button type="button" class="modal-close" aria-label="Cerrar">&times;</button>
    <div class="qv-grid">
      <div class="qv-foto"><img id="qvImg" alt=""></div>
      <div class="qv-info">
        <span class="pc-brand" id="qvMarca"></span>
        <h3 id="qvTitulo"></h3>
        <span class="qv-modelo" id="qvModelo"></span>
        <div class="qv-precio" id="qvPrecio"></div>
        <span class="pc-stock" id="qvStock"></span>
        <p class="seg-llega qv-llega" id="qvLlega" hidden></p>
        <div class="qv-comprar" id="qvComprar">
          <div class="qv-cant">
            <button type="button" data-qv="menos" aria-label="Menos">−</button>
            <input type="number" id="qvCant" value="1" min="1" aria-label="Cantidad">
            <button type="button" data-qv="mas" aria-label="Más">+</button>
          </div>
          <button type="button" class="btn qv-agregar" id="qvAgregar" data-add="">Agregar al carrito</button>
          <button type="button" class="btn btn-outline" id="qvComprarYa" data-buy="">Comprar ahora</button>
        </div>
        <a class="qv-pagina" id="qvPagina" href="#">Ver ficha completa: fotos, características y documentos →</a>
        <a class="qv-wa" id="qvWa" target="_blank" rel="noopener">Cotizar por WhatsApp</a>
        <div class="qv-suc">
          <div class="qv-suc-head"><strong>Disponible en</strong><button type="button" class="pc-disp" id="qvTodas" data-disp="">Ver todas las sucursales</button></div>
          <div class="pc-suc" id="qvSuc"><span class="pc-suc-cargando">Consultando sucursales…</span></div>
        </div>
        <ul class="qv-trust">
          <li>Envío a todo México</li><li>Factura CFDI automática</li><li>Garantía del fabricante</li>
        </ul>
      </div>
    </div>
    <div class="qv-rel" id="qvRel" hidden>
      <h4>Va bien con</h4>
      <div class="qv-rel-grid" id="qvRelGrid"></div>
    </div>`;
  document.body.appendChild(dlg);

  let actual = null;
  const $q = (id) => document.getElementById(id);

  function cantidad() {
    const max = Math.min(Number(actual && actual.total_existencia) || 1, 100);
    let n = Math.floor(Number($q("qvCant").value) || 1);
    n = Math.min(Math.max(n, 1), max);
    $q("qvCant").value = n;
    $q("qvAgregar").dataset.qty = n;
    $q("qvComprarYa").dataset.qty = n;
    return n;
  }

  async function cargarSucursalesQV(id) {
    const caja = $q("qvSuc");
    const pintar = (info) => {
      if (actual && String(actual.producto_id) === id) pintarSucursalesEn(caja, info);
    };
    if (sucursalesCache.has(id)) return pintar(sucursalesCache.get(id));
    caja.innerHTML = '<span class="pc-suc-cargando">Consultando sucursales…</span>';
    try {
      const r = await fetch(API_PAGOS + "/existencias/" + encodeURIComponent(id));
      if (!r.ok) throw new Error();
      const d = await r.json();
      sucursalesCache.set(id, d);
      pintar(d);
    } catch (e) {
      if (actual && String(actual.producto_id) === id) caja.innerHTML = '<span class="pc-suc-cargando">Desglose no disponible en este momento.</span>';
    }
  }

  async function cargarRelacionados(id) {
    $q("qvRel").hidden = true;
    try {
      const r = await fetch(API_PAGOS + "/relacionados/" + encodeURIComponent(id));
      if (!r.ok) return;
      const d = await r.json();
      if (!actual || String(actual.producto_id) !== id || !(d.productos || []).length) return;
      $q("qvRelGrid").innerHTML = d.productos
        .map((q) => {
          recordarProducto(q);
          const b = precioBase(q);
          return `<div class="qv-rel-item" data-vista="${esc(q.producto_id)}" tabindex="0" role="button">
              <img src="${esc(q.img_portada)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
              <span class="qv-rel-t">${esc(q.titulo)}</span>
              <span class="qv-rel-p">${isNaN(b.usd) ? "" : dinero(precioUnitario(b.usd))}</span>
              <button type="button" class="qv-rel-add" data-add="${esc(q.producto_id)}" aria-label="Agregar ${esc(q.titulo)}">+</button>
            </div>`;
        })
        .join("");
      $q("qvRel").hidden = false;
    } catch (e) {
      // server not reachable: no suggestions
    }
  }

  function abrir(id) {
    const p = buscarProductoMostrado(id);
    if (!p) return;
    actual = p;
    const stock = Number(p.total_existencia) || 0;
    const precio = htmlPrecio(p);
    $q("qvImg").src = p.img_portada || "";
    $q("qvMarca").textContent = p.marca || "";
    $q("qvTitulo").textContent = p.titulo || "";
    $q("qvModelo").textContent = "Modelo: " + (p.modelo || "—");
    $q("qvPrecio").innerHTML = htmlCajaPrecio(p);
    $q("qvStock").className = "pc-stock " + (stock > 0 ? "ok" : "no");
    $q("qvStock").textContent = stock > 0 ? "● " + stock.toLocaleString("es-MX") + " en existencia" : "Sin existencia por ahora";
    $q("qvComprar").hidden = stock <= 0;
    const llega = $q("qvLlega");
    llega.hidden = stock <= 0;
    if (stock > 0) llega.innerHTML = `${esc(textoEntrega(entregaDesdeHoy()))}<small>Si compras hoy · estimado en días hábiles</small>`;
    $q("qvPagina").href = "#/producto/" + encodeURIComponent(p.producto_id);
    $q("qvCant").max = Math.min(stock || 1, 100);
    $q("qvCant").value = 1;
    $q("qvAgregar").dataset.add = p.producto_id;
    $q("qvComprarYa").dataset.buy = p.producto_id;
    $q("qvTodas").dataset.disp = p.producto_id;
    cantidad();
    const texto = `Hola, quiero cotizar: ${p.titulo || ""} (Modelo: ${p.modelo || ""}, ${p.marca || ""})`;
    $q("qvWa").href = "https://wa.me/" + WHATSAPP_VENTAS + "?text=" + encodeURIComponent(texto);
    $q("qvSuc").closest(".qv-suc").hidden = stock <= 0;
    if (stock > 0) cargarSucursalesQV(String(p.producto_id));
    cargarRelacionados(String(p.producto_id));
    dlg.querySelector(".qv-grid").scrollTop = 0;
    if (!dlg.open) dlg.showModal();
  }
  window.abrirVistaRapida = abrir;
  window.cerrarVistaRapida = () => dlg.open && dlg.close();

  // open from a card (but not when the click was on a button inside it)
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-vista]");
    if (!t) return;
    if (e.target.closest("button[data-disp]")) return;
    if (e.target.closest("button[data-add], button[data-buy]") && !e.target.closest("button[data-vista]")) return;
    e.preventDefault();
    abrir(t.dataset.vista);
  });
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches("[data-vista][tabindex]")) {
      e.preventDefault();
      abrir(e.target.dataset.vista);
    }
  });
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg) dlg.close();
    if (e.target.closest("#qvPagina")) dlg.close();
    const b = e.target.closest("[data-qv]");
    if (!b) return;
    $q("qvCant").value = Number($q("qvCant").value || 1) + (b.dataset.qv === "mas" ? 1 : -1);
    cantidad();
  });
  $q("qvCant").addEventListener("change", cantidad);
  dlg.querySelector(".modal-close").addEventListener("click", () => dlg.close());
})();

// =========================================================
// Slide-in cart after adding a product
// =========================================================
(function carritoLateral() {
  const panel = document.createElement("aside");
  panel.className = "cl-panel";
  panel.setAttribute("aria-label", "Carrito");
  panel.innerHTML = `
    <div class="cl-head">
      <strong>Agregado al carrito ✓</strong>
      <button type="button" class="cl-cerrar" aria-label="Cerrar">&times;</button>
    </div>
    <div class="cl-items" id="clItems"></div>
    <div class="cl-foot">
      <div class="cl-sub"><span>Subtotal</span><strong id="clSub"></strong></div>
      <small>IVA incluido · el envío se calcula con tu dirección</small>
      <a href="#/carrito" class="btn cl-pagar" data-cl="pagar">Ir a pagar</a>
      <button type="button" class="btn btn-outline" data-cl="seguir">Seguir comprando</button>
      <button type="button" class="cl-cot" data-cl="cotizacion">Descargar cotización (PDF)</button>
    </div>`;
  const velo = document.createElement("div");
  velo.className = "cl-velo";
  document.body.append(velo, panel);

  function pintar(resaltar) {
    const items = carrito.filter((i) => i.qty > 0);
    let sub = 0;
    document.getElementById("clItems").innerHTML = items.length
      ? items
          .map((i) => {
            const unit = precioUnitario(i.usd);
            sub += Math.round(unit * i.qty * 100) / 100;
            return `<div class="cl-item${String(i.id) === String(resaltar) ? " nuevo" : ""}">
                <img src="${esc(i.img)}" alt="" onerror="this.style.visibility='hidden'">
                <div><span class="cl-t">${esc(i.titulo)}</span><span class="cl-q">${i.qty} × ${dinero(unit)}</span></div>
                <strong>${dinero(Math.round(unit * i.qty * 100) / 100)}</strong>
              </div>`;
          })
          .join("")
      : "<p>Tu carrito está vacío.</p>";
    document.getElementById("clSub").textContent = dinero(sub);
  }

  function abrir(resaltar) {
    pintar(resaltar);
    panel.classList.add("open");
    velo.classList.add("open");
  }
  function cerrar() {
    panel.classList.remove("open");
    velo.classList.remove("open");
  }
  window.abrirCarritoLateral = abrir;

  velo.addEventListener("click", cerrar);
  panel.querySelector(".cl-cerrar").addEventListener("click", cerrar);
  document.addEventListener("keydown", (e) => e.key === "Escape" && cerrar());
  panel.addEventListener("click", (e) => {
    const b = e.target.closest("[data-cl]");
    if (!b) return;
    if (b.dataset.cl === "seguir") cerrar();
    if (b.dataset.cl === "pagar") cerrar();
    if (b.dataset.cl === "cotizacion") generarCotizacion();
  });
})();

// =========================================================
// PDF quote (opens a printable page; "Guardar como PDF")
// =========================================================
function generarCotizacion() {
  const items = carrito.filter((i) => i.qty > 0 && i.sel !== false);
  if (!items.length) return alert("Agrega productos al carrito para generar la cotización.");
  const ahora = new Date();
  const dos = (n) => String(n).padStart(2, "0");
  const folio = `COT-${ahora.getFullYear()}${dos(ahora.getMonth() + 1)}${dos(ahora.getDate())}-${dos(ahora.getHours())}${dos(ahora.getMinutes())}`;
  const vigencia = new Date(ahora.getTime() + 7 * 86400000);
  const fecha = (d) => d.toLocaleDateString("es-MX", { day: "2-digit", month: "long", year: "numeric" });
  const c = window.cuentaCliente || {};
  const d = leerDatos();
  const cliente = {
    nombre: d.razon || d.nombre || c.nombre || "",
    rfc: d.rfc || (c.fiscal && c.fiscal.rfc) || "",
    email: d.email || c.email || "",
    tel: d.telefono || c.telefono || "",
  };
  const fIVA = 1 + (typeof IVA === "number" ? IVA : 0.16);
  let subtotal = 0;
  const filas = items
    .map((i, n) => {
      const unit = precioUnitario(i.usd) / fIVA;
      const imp = unit * i.qty;
      subtotal += imp;
      return `<tr><td>${n + 1}</td><td>${esc(i.modelo)}</td><td>${esc(i.titulo)}<br><small>${esc(i.marca)}</small></td>
        <td class="n">${i.qty}</td><td class="n">${dinero(unit)}</td><td class="n">${dinero(imp)}</td></tr>`;
    })
    .join("");
  const iva = subtotal * (fIVA - 1);
  const logo = new URL("photos/solutelecom-logo-transparent.png", location.href).href;

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${folio} · SoluTelecom</title>
  <style>
    *{box-sizing:border-box} body{font:13px/1.45 Arial,Helvetica,sans-serif;color:#1d1d1f;margin:0;padding:32px}
    .top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #f5b400;padding-bottom:16px;margin-bottom:20px}
    .top img{height:48px} h1{font-size:22px;margin:0 0 4px} .muted{color:#666}
    .cols{display:flex;gap:24px;margin-bottom:20px} .box{flex:1;border:1px solid #ddd;border-radius:6px;padding:10px 12px}
    .box b{display:block;font-size:11px;text-transform:uppercase;color:#888;margin-bottom:4px}
    table{width:100%;border-collapse:collapse} th{background:#1d1d1f;color:#fff;text-align:left;padding:8px;font-size:12px}
    td{padding:8px;border-bottom:1px solid #e5e5e5;vertical-align:top} td small{color:#888} .n{text-align:right;white-space:nowrap}
    .tot{margin:16px 0 0 auto;width:280px} .tot div{display:flex;justify-content:space-between;padding:4px 0}
    .tot .g{border-top:2px solid #1d1d1f;margin-top:6px;padding-top:8px;font-size:16px;font-weight:bold}
    .notas{margin-top:28px;font-size:11.5px;color:#555} .notas li{margin-bottom:4px}
    .pie{margin-top:28px;border-top:1px solid #ddd;padding-top:12px;font-size:11.5px;color:#666;display:flex;justify-content:space-between}
    .btn{position:fixed;bottom:20px;right:20px;background:#f5b400;border:0;padding:12px 20px;border-radius:6px;font-weight:bold;cursor:pointer;box-shadow:0 6px 16px rgba(0,0,0,.25)}
    @media print{.btn{display:none} body{padding:0}}
  </style></head><body>
  <button class="btn" onclick="print()">Guardar como PDF</button>
  <div class="top">
    <img src="${logo}" alt="SoluTelecom" onerror="this.outerHTML='<h2>SoluTelecom</h2>'">
    <div style="text-align:right"><h1>Cotización</h1><div class="muted">Folio <b>${folio}</b></div>
      <div class="muted">Fecha: ${fecha(ahora)}</div><div class="muted">Vigencia: ${fecha(vigencia)}</div></div>
  </div>
  <div class="cols">
    <div class="box"><b>Cliente</b>${esc(cliente.nombre) || "Público en general"}${cliente.rfc ? "<br>RFC: " + esc(cliente.rfc) : ""}${cliente.email ? "<br>" + esc(cliente.email) : ""}${cliente.tel ? "<br>Tel. " + esc(cliente.tel) : ""}</div>
    <div class="box"><b>Proveedor</b>SoluTelecom<br>Progreso, Monterrey, N.L. · C.P. 64420<br>${esc(CORREO_VENTAS)}<br>Tel. 33 21 86 58 21</div>
  </div>
  <table><thead><tr><th>#</th><th>Modelo</th><th>Descripción</th><th class="n">Cant.</th><th class="n">P. unitario</th><th class="n">Importe</th></tr></thead>
  <tbody>${filas}</tbody></table>
  <div class="tot"><div><span>Subtotal</span><span>${dinero(subtotal)}</span></div>
    <div><span>IVA ${Math.round((fIVA - 1) * 100)}%</span><span>${dinero(iva)}</span></div>
    <div class="g"><span>Total MXN</span><span>${dinero(subtotal + iva)}</span></div></div>
  <ul class="notas">
    <li>Precios en pesos mexicanos. Tipo de cambio de referencia: $${(typeof tipoCambio === "number" ? tipoCambio : 0).toFixed(2)} MXN/USD.</li>
    <li>Precios sujetos a cambio sin previo aviso después de la fecha de vigencia y a disponibilidad de existencias.</li>
    <li>No incluye envío ni instalación; el envío se calcula al confirmar la dirección de entrega.</li>
    <li>Para confirmar tu pedido, compra en solutelecom.mx o responde a esta cotización por correo o WhatsApp indicando el folio.</li>
  </ul>
  <div class="pie"><span>SoluTelecom · solutelecom.mx</span><span>${esc(CORREO_VENTAS)} · WhatsApp 33 21 86 58 21</span></div>
  <script>setTimeout(function(){print()},600)<\/script>
  </body></html>`;

  const w = window.open("", "_blank");
  if (!w) return alert("Permite las ventanas emergentes para descargar la cotización.");
  w.document.open();
  w.document.write(html);
  w.document.close();
}
document.addEventListener("click", (e) => {
  if (e.target.closest('[data-cp="cotizacion"]')) generarCotizacion();
});

// =========================================================
// Loading placeholders (gray cards while products load)
// =========================================================
function htmlEsqueletos(n = 8) {
  return Array.from({ length: n }, () => `
    <div class="pc-card sk-card" aria-hidden="true">
      <div class="pc-img sk"></div>
      <div class="pc-body"><span class="sk sk-l" style="width:40%"></span><span class="sk sk-l"></span><span class="sk sk-l" style="width:70%"></span><span class="sk sk-l sk-g" style="width:50%"></span><span class="sk sk-b"></span></div>
    </div>`).join("");
}
(function esqueletosIniciales() {
  const g = document.getElementById("inicioGrid");
  if (g && !g.children.length) g.innerHTML = htmlEsqueletos(8);
})();

// =========================================================
// "Vistos recientemente" (this browser only)
// =========================================================
const CLAVE_VISTOS = "solutelecom_vistos";
function leerVistos() {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE_VISTOS) || "[]");
    return Array.isArray(d) ? d : [];
  } catch (e) {
    return [];
  }
}
function recordarVisto(p) {
  if (!p || p.producto_id == null) return;
  const corto = {
    producto_id: String(p.producto_id),
    titulo: p.titulo,
    marca: p.marca,
    modelo: p.modelo,
    img_portada: p.img_portada,
    precios: p.precios,
    total_existencia: p.total_existencia,
  };
  const lista = [corto].concat(leerVistos().filter((x) => x.producto_id !== corto.producto_id)).slice(0, 12);
  try {
    localStorage.setItem(CLAVE_VISTOS, JSON.stringify(lista));
  } catch (e) {
    // storage not available
  }
  pintarVistos();
}
function pintarVistos() {
  const sec = document.getElementById("vistos");
  const fila = document.getElementById("vistosFila");
  if (!sec || !fila) return;
  const lista = leerVistos();
  sec.hidden = !lista.length;
  fila.innerHTML = lista
    .map((p) => {
      recordarProducto(p);
      const b = precioBase(p);
      return `<div class="vistos-item" data-vista="${esc(p.producto_id)}" tabindex="0" role="button" aria-label="${esc(p.titulo)}">
          <img src="${esc(p.img_portada)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
          <span class="vistos-t">${esc(p.titulo)}</span>
          <strong>${isNaN(b.usd) ? "Consultar" : dinero(precioUnitario(b.usd))}</strong>
        </div>`;
    })
    .join("");
}
(function iniciarVistos() {
  // remember every product opened in the quick view
  const original = window.abrirVistaRapida;
  if (original) {
    window.abrirVistaRapida = (id) => {
      original(id);
      recordarVisto(buscarProductoMostrado(id));
    };
  }
  document.addEventListener(
    "click",
    (e) => {
      const t = e.target.closest("[data-vista]");
      if (t && !e.target.closest("button[data-add], button[data-buy], button[data-disp]")) setTimeout(() => recordarVisto(buscarProductoMostrado(t.dataset.vista)), 0);
    },
    true
  );
  const borrar = document.getElementById("vistosBorrar");
  if (borrar)
    borrar.addEventListener("click", () => {
      try {
        localStorage.removeItem(CLAVE_VISTOS);
      } catch (e) {
        // ignore
      }
      pintarVistos();
    });
  pintarVistos();
})();

// =========================================================
// Bottom bar on phones: Inicio · Categorías · Buscar · Carrito · Cuenta
// =========================================================
(function barraInferior() {
  const ico = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const nav = document.createElement("nav");
  nav.className = "bb";
  nav.setAttribute("aria-label", "Navegación rápida");
  nav.innerHTML = `
    <a href="#top" data-bb="inicio">${ico('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>')}<span>Inicio</span></a>
    <button type="button" data-bb="categorias">${ico('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>')}<span>Categorías</span></button>
    <button type="button" data-bb="buscar">${ico('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>')}<span>Buscar</span></button>
    <a href="#/carrito" data-bb="carrito">${ico('<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 12.4a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L22 8H6"/>')}<span>Carrito</span><b class="bb-num" id="bbNum"></b></a>
    <button type="button" data-bb="cuenta">${ico('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>')}<span>Cuenta</span></button>`;
  document.body.appendChild(nav);

  nav.addEventListener("click", (e) => {
    const b = e.target.closest("[data-bb]");
    if (!b) return;
    const que = b.dataset.bb;
    if (que === "inicio") {
      e.preventDefault();
      if (location.hash.startsWith("#/")) location.hash = "#top";
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    if (que === "categorias") document.querySelector(".prod-btn")?.click();
    if (que === "buscar") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      setTimeout(() => document.getElementById("heroQ")?.focus(), 250);
    }
    if (que === "cuenta") document.getElementById("loginBtn")?.click();
  });

  // highlight where you are, and the cart count
  const marcar = () => {
    const h = location.hash;
    nav.querySelectorAll("[data-bb]").forEach((x) => x.classList.remove("on"));
    const activo = h === "#/carrito" ? "carrito" : h.startsWith("#/") ? "" : "inicio";
    if (activo) nav.querySelector(`[data-bb="${activo}"]`).classList.add("on");
  };
  window.addEventListener("hashchange", marcar);
  marcar();
  const contar = () => {
    const n = (typeof carrito !== "undefined" ? carrito : []).reduce((s, i) => s + (i.qty || 0), 0);
    document.getElementById("bbNum").textContent = n ? String(n) : "";
  };
  contar();
  const sb = document.getElementById("sbCartCount");
  if (sb) new MutationObserver(contar).observe(sb, { childList: true, characterData: true, subtree: true });
})();

// =========================================================
// Content sections filled from contenido.js
// (gallery, case studies, testimonials, certifications, team,
//  safety & quality, careers, coverage map, hero video, analytics)
// Each section stays hidden until it has real content.
// =========================================================
(function () {
  const C = window.CONTENIDO || {};
  const $ = (id) => document.getElementById(id);
  const h = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const lista = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);
  const mostrar = (id) => { const el = $(id); if (el) el.hidden = false; };
  const iniciales = (n) => String(n || "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");

  // ---------- gallery + case studies ----------
  const galeria = lista(C.galeria).filter((g) => g.foto);
  const casos = lista(C.casos).filter((c) => c.titulo || c.cliente);
  if (galeria.length || casos.length) {
    mostrar("proyectos");
    if (casos.length) {
      const g = $("casosGrid");
      g.hidden = false;
      g.innerHTML = casos.map((c) => `
        <article class="caso reveal">
          ${c.foto ? `<img src="${h(c.foto)}" alt="${h(c.titulo)}" loading="lazy">` : ""}
          <div class="caso-cuerpo">
            <span class="caso-cliente">${h(c.cliente)}${c.lugar ? " · " + h(c.lugar) : ""}</span>
            <h3>${h(c.titulo)}</h3>
            <dl>
              ${c.problema ? `<dt>Reto</dt><dd>${h(c.problema)}</dd>` : ""}
              ${c.solucion ? `<dt>Solución</dt><dd>${h(c.solucion)}</dd>` : ""}
              ${c.resultado ? `<dt>Resultado</dt><dd>${h(c.resultado)}</dd>` : ""}
            </dl>
            ${lista(c.cifras).length ? `<ul class="caso-cifras">${lista(c.cifras).map((x) => `<li><strong>${h(x.valor)}</strong><span>${h(x.etiqueta)}</span></li>`).join("")}</ul>` : ""}
          </div>
        </article>`).join("");
    }
    $("galeriaGrid").innerHTML = galeria.map((f, i) => `
      <button type="button" class="galeria-item reveal" data-foto="${i}">
        <img src="${h(f.foto)}" alt="${h(f.titulo)}" loading="lazy">
        <span><strong>${h(f.titulo)}</strong>${f.lugar ? `<small>${h(f.lugar)}</small>` : ""}</span>
      </button>`).join("");

    // lightbox
    const caja = document.createElement("dialog");
    caja.className = "foto-grande";
    caja.innerHTML = `<button type="button" class="fg-cerrar" aria-label="Cerrar">&times;</button>
      <button type="button" class="fg-nav" data-fg="-1" aria-label="Anterior">‹</button>
      <figure><img alt=""><figcaption></figcaption></figure>
      <button type="button" class="fg-nav" data-fg="1" aria-label="Siguiente">›</button>`;
    document.body.appendChild(caja);
    let actual = 0;
    const ver = (i) => {
      actual = (i + galeria.length) % galeria.length;
      const f = galeria[actual];
      caja.querySelector("img").src = f.foto;
      caja.querySelector("img").alt = f.titulo || "";
      caja.querySelector("figcaption").textContent = [f.titulo, f.lugar].filter(Boolean).join(" · ");
    };
    $("galeriaGrid").addEventListener("click", (e) => {
      const b = e.target.closest("[data-foto]");
      if (!b) return;
      ver(Number(b.dataset.foto));
      caja.showModal();
    });
    caja.addEventListener("click", (e) => {
      if (e.target === caja || e.target.closest(".fg-cerrar")) caja.close();
      const n = e.target.closest("[data-fg]");
      if (n) ver(actual + Number(n.dataset.fg));
    });
    caja.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") ver(actual + 1);
      if (e.key === "ArrowLeft") ver(actual - 1);
    });
    caja.querySelectorAll(".fg-nav").forEach((b) => (b.hidden = galeria.length < 2));
  }

  // ---------- testimonials ----------
  const testi = lista(C.testimonios).filter((t) => t.texto && t.nombre);
  if (testi.length) {
    mostrar("testimonios");
    $("testiGrid").innerHTML = testi.map((t) => `
      <figure class="testi reveal">
        <svg class="testi-comillas" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 7H6a2 2 0 0 0-2 2v4h4v4H4M20 7h-4a2 2 0 0 0-2 2v4h4v4h-4"/></svg>
        <blockquote>${h(t.texto)}</blockquote>
        <figcaption>
          ${t.foto ? `<img src="${h(t.foto)}" alt="" loading="lazy">` : `<span class="testi-ini">${h(iniciales(t.nombre))}</span>`}
          <span><strong>${h(t.nombre)}</strong><small>${h([t.puesto, t.empresa].filter(Boolean).join(" · "))}</small></span>
        </figcaption>
      </figure>`).join("");
  }

  // ---------- certifications ----------
  const certs = lista(C.certificaciones).filter((c) => c.nombre);
  if (certs.length) {
    mostrar("certificaciones");
    $("certGrid").innerHTML = certs.map((c) => `
      <li class="cert reveal">
        ${c.logo ? `<img src="${h(c.logo)}" alt="" loading="lazy">` : `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z"/><path d="m9 12 2 2 4-4"/></svg>`}
        <span><strong>${h(c.nombre)}</strong>${c.detalle ? `<small>${h(c.detalle)}</small>` : ""}</span>
      </li>`).join("");
  }

  // ---------- team ----------
  const equipo = lista(C.equipo).filter((p) => p.nombre);
  if (equipo.length) {
    mostrar("equipo");
    $("equipoGrid").innerHTML = equipo.map((p) => `
      <li class="persona reveal">
        ${p.foto ? `<img src="${h(p.foto)}" alt="${h(p.nombre)}" loading="lazy">` : `<span class="persona-ini">${h(iniciales(p.nombre))}</span>`}
        <strong>${h(p.nombre)}</strong><small>${h(p.puesto)}</small>
      </li>`).join("");
  }

  // ---------- safety & quality ----------
  const hse = C.seguridad || {};
  if (hse.mostrar && lista(hse.puntos).length) {
    mostrar("seguridad");
    $("hseGrid").innerHTML = lista(hse.puntos).map((p, i) => `
      <div class="hse-item reveal"><span class="hse-num">${String(i + 1).padStart(2, "0")}</span><h3>${h(p.titulo)}</h3><p>${h(p.texto)}</p></div>`).join("");
  }

  // ---------- careers ----------
  const empleo = C.empleo || {};
  if (empleo.mostrar) {
    mostrar("empleo");
    $("empleoPuestos").innerHTML = lista(empleo.puestos).map((p) => `<li>${h(p)}</li>`).join("");
  } else {
    document.querySelectorAll("[data-empleo-link]").forEach((a) => a.remove());
  }

  // ---------- coverage map (one tile per state) ----------
  const TILES = [
    ["BC", "Baja California", 0, 0], ["SON", "Sonora", 1, 0], ["CHH", "Chihuahua", 2, 0], ["COA", "Coahuila", 3, 0], ["NL", "Nuevo León", 4, 0],
    ["BCS", "Baja California Sur", 0, 1], ["SIN", "Sinaloa", 1, 1], ["DUR", "Durango", 2, 1], ["ZAC", "Zacatecas", 3, 1], ["SLP", "San Luis Potosí", 4, 1], ["TAM", "Tamaulipas", 5, 1],
    ["NAY", "Nayarit", 1, 2], ["JAL", "Jalisco", 2, 2], ["AGS", "Aguascalientes", 3, 2], ["GTO", "Guanajuato", 4, 2], ["QRO", "Querétaro", 5, 2], ["HGO", "Hidalgo", 6, 2],
    ["COL", "Colima", 2, 3], ["MIC", "Michoacán", 3, 3], ["MEX", "Estado de México", 4, 3], ["CDMX", "Ciudad de México", 5, 3], ["TLX", "Tlaxcala", 6, 3], ["VER", "Veracruz", 7, 3], ["YUC", "Yucatán", 9, 3],
    ["GRO", "Guerrero", 3, 4], ["MOR", "Morelos", 4, 4], ["PUE", "Puebla", 5, 4], ["TAB", "Tabasco", 7, 4], ["CAM", "Campeche", 8, 4], ["QROO", "Quintana Roo", 9, 4],
    ["OAX", "Oaxaca", 5, 5], ["CHP", "Chiapas", 6, 5],
  ];
  const CIUDADES = {
    NL: "Monterrey", COA: "Torreón, Saltillo", DUR: "Durango", BC: "Tijuana", JAL: "Guadalajara", GTO: "León",
    AGS: "Aguascalientes", SLP: "San Luis Potosí", QRO: "Querétaro", CDMX: "Ciudad de México", PUE: "Puebla",
    TAM: "Tampico", VER: "Veracruz", TAB: "Villahermosa", YUC: "Mérida",
  };
  const PRINCIPALES = ["NL", "COA", "JAL", "GTO"];
  const activos = new Set(lista(C.estados).map((x) => String(x).toUpperCase()));
  const mapa = $("mapaMx");
  if (mapa && activos.size) {
    const T = 52, G = 6;
    const svg = TILES.map(([k, nombre, x, y]) => {
      const on = activos.has(k);
      const cls = "mx-t" + (on ? " on" : "") + (on && PRINCIPALES.includes(k) ? " main" : "");
      const tip = nombre + (on ? " · " + (CIUDADES[k] || "Con presencia") : "");
      return `<g class="${cls}" transform="translate(${x * (T + G)},${y * (T + G)})" tabindex="${on ? 0 : -1}" role="img" aria-label="${h(tip)}">
        <title>${h(tip)}</title><rect width="${T}" height="${T}" rx="9"/><text x="${T / 2}" y="${T / 2 + 5}">${k}</text></g>`;
    }).join("");
    const W = 10 * (T + G) - G, H = 6 * (T + G) - G;
    mapa.innerHTML = `
      <div class="mx-cabecera"><strong>${activos.size} estados con presencia</strong>
        <span class="mx-ley"><i class="on"></i>Presencia <i class="main"></i>Ciudad principal <i></i>Sin cobertura aún</span></div>
      <svg viewBox="0 0 ${W} ${H}" class="mx-svg">${svg}</svg>
      <p class="mx-info" id="mxInfo">Pasa el cursor o toca un estado para ver las ciudades.</p>`;
    const info = $("mxInfo");
    const describir = (g) => { if (g) info.textContent = g.getAttribute("aria-label"); };
    mapa.addEventListener("mouseover", (e) => describir(e.target.closest(".mx-t")));
    mapa.addEventListener("focusin", (e) => describir(e.target.closest(".mx-t")));
    mapa.addEventListener("click", (e) => describir(e.target.closest(".mx-t")));
  }

  // ---------- hero video (only if contenido.js has one; skipped on slow/data-saver connections) ----------
  const vid = C.videoPortada;
  const ahorro = navigator.connection && (navigator.connection.saveData || /2g/.test(navigator.connection.effectiveType || ""));
  const quieto = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (vid && !ahorro && !quieto && $("heroVideo")) {
    const caja = $("heroVideo");
    const v = document.createElement("video");
    Object.assign(v, { muted: true, loop: true, autoplay: true, playsInline: true, preload: "metadata" });
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.src = vid;
    v.addEventListener("error", () => caja.remove());
    v.addEventListener("loadeddata", () => { caja.hidden = false; document.getElementById("hero")?.classList.add("con-video"); });
    caja.appendChild(v);
  }

  // ---------- analytics (off until an ID is set in contenido.js) ----------
  if (/^G-[A-Z0-9]+$/i.test(C.googleAnalytics || "")) {
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + C.googleAnalytics;
    document.head.appendChild(s);
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    gtag("js", new Date());
    gtag("config", C.googleAnalytics);
  }
  if (/^\d{6,20}$/.test(C.metaPixel || "")) {
    !(function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = "2.0"; n.queue = [];
      t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
    fbq("init", C.metaPixel);
    fbq("track", "PageView");
  }
})();

// =========================================================
// Order tracking (like Mercado Libre): "Rastrear pedido" window,
// confirmation after paying, and the shared timeline.
// Links: #/rastreo  or  #/rastreo/web-123...
// =========================================================
(function () {
  const h = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pesos = (n) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(n) || 0);
  const fechaHora = (iso) =>
    new Date(iso).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  // timeline used here and in Mi cuenta → Mis pedidos
  window.htmlSeguimiento = function (p) {
    const pasos = p.pasos || [];
    const ultimo = pasos.reduce((n, x, i) => (x.fecha ? i : n), -1);
    const iconos = {
      pagado: '<path d="M5 12l4 4 10-10"/>',
      preparando: '<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
      enviado: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="17.5" r="1.6"/><circle cx="17" cy="17.5" r="1.6"/>',
      entregado: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M9 20v-6h6v6"/>',
    };
    const llega = p.entrega && p.estado && p.estado.clave !== "cancelado" ? textoEntrega(p.entrega) : "";
    return `
      ${llega ? `<p class="seg-llega">${h(llega)}<small>Estimado en días hábiles${p.fletera ? " · " + h(p.fletera) : ""}</small></p>` : ""}
      ${p.estado && p.estado.clave === "entregado" ? '<p class="seg-llega seg-ok">¡Entregado!</p>' : ""}
      <ol class="seg">
        ${pasos
          .map(
            (x, i) => `<li class="${x.fecha ? "hecho" : ""} ${i === ultimo ? "actual" : ""}">
              <span class="seg-ico"><svg viewBox="0 0 24 24" aria-hidden="true">${iconos[x.clave] || ""}</svg></span>
              <div><strong>${h(x.titulo)}</strong>${x.fecha ? `<small>${h(fechaHora(x.fecha))}</small>` : ""}
              ${x.clave === "enviado" && p.guia && p.guia.numero
                ? `<div class="seg-guia">${h(p.guia.fletera)} · Guía <b>${h(p.guia.numero)}</b>${p.guia.url ? ` <a href="${h(p.guia.url)}" target="_blank" rel="noopener">Rastrear en la paquetería ↗</a>` : ""}</div>`
                : ""}
              </div></li>`
          )
          .join("")}
      </ol>`;
  };

  // ---------- the "Rastrear pedido" window ----------
  const dlg = document.createElement("dialog");
  dlg.className = "rastreo-dlg";
  dlg.innerHTML = `
    <button type="button" class="rastreo-cerrar" aria-label="Cerrar">&times;</button>
    <h2>Rastrear pedido</h2>
    <p class="rastreo-sub">Escribe el número de pedido y el correo con el que compraste. Los encuentras en tu correo de confirmación.</p>
    <form class="rastreo-form" id="rastreoForm">
      <label>Número de pedido<input name="pedido" placeholder="web-1793..." required autocomplete="off"></label>
      <label>Correo<input name="correo" type="email" placeholder="tu@correo.com" required autocomplete="email"></label>
      <button class="btn" type="submit">Buscar</button>
    </form>
    <p class="rastreo-msg" id="rastreoMsg" role="status"></p>
    <div id="rastreoRes"></div>`;
  document.body.appendChild(dlg);
  const form = dlg.querySelector("#rastreoForm");
  const msg = dlg.querySelector("#rastreoMsg");
  const res = dlg.querySelector("#rastreoRes");

  function abrir(ref) {
    if (ref) form.elements.pedido.value = ref;
    const cuenta = window.cuentaCliente;
    if (cuenta && cuenta.email && !form.elements.correo.value) form.elements.correo.value = cuenta.email;
    res.innerHTML = "";
    msg.textContent = "";
    if (!dlg.open) dlg.showModal();
    (ref ? form.elements.correo : form.elements.pedido).focus();
  }
  function cerrar() {
    if (dlg.open) dlg.close();
  }
  dlg.addEventListener("close", () => {
    if (location.hash.startsWith("#/rastreo")) history.replaceState(null, "", location.pathname + location.search);
  });
  dlg.addEventListener("click", (e) => {
    if (e.target === dlg || e.target.closest(".rastreo-cerrar")) cerrar();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const pedido = form.elements.pedido.value.trim();
    const correo = form.elements.correo.value.trim();
    msg.textContent = "Buscando…";
    res.innerHTML = "";
    try {
      const r = await fetch(`${API_PAGOS}/rastreo?pedido=${encodeURIComponent(pedido)}&correo=${encodeURIComponent(correo)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "No pudimos buscar tu pedido.");
      const p = d.pedido;
      msg.textContent = "";
      res.innerHTML = `
        <div class="rastreo-ped">
          <header><div><strong>${h(p.referencia)}</strong><small>${new Date(p.fecha).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" })}${p.ciudad ? " · Envío a " + h(p.ciudad) : ""}</small></div>
          <span class="ped-estado ped-${h(p.estado.clave)}">${h(p.estado.texto)}</span></header>
          ${window.htmlSeguimiento(p)}
          <ul class="ped-prods">${p.productos.map((l) => `<li><span>${l.cantidad} × ${h(l.titulo)}</span><b>${pesos(l.precio_unitario * l.cantidad)}</b></li>`).join("")}</ul>
          <div class="ped-total"><span>Total (con envío)</span><b>${pesos(p.total)}</b></div>
        </div>`;
    } catch (err) {
      msg.textContent = err.message === "Failed to fetch" ? "No pudimos conectarnos. Intenta de nuevo en un minuto." : err.message;
    }
  });

  function revisarRuta() {
    const m = location.hash.match(/^#\/rastreo(?:\/([\w-]+))?/);
    if (m) abrir(m[1] || "");
  }
  window.addEventListener("hashchange", revisarRuta);
  revisarRuta();
  window.abrirRastreo = abrir;

  // ---------- message after coming back from Mercado Pago ----------
  const q = new URLSearchParams(location.search);
  const resultado = q.get("pago");
  const ref = q.get("pedido");
  if (!resultado) return;
  history.replaceState(null, "", location.pathname + location.hash); // so a refresh doesn't show it again

  const aviso = document.createElement("dialog");
  aviso.className = "rastreo-dlg pago-dlg";
  const textos = {
    exitoso: ["¡Pago aprobado!", "Gracias por tu compra. Te enviamos la confirmación a tu correo y te avisaremos cuando salga tu paquete.", "ok"],
    pendiente: ["Pago pendiente", "Si pagaste en efectivo o por SPEI, tu pedido se surte en cuanto Mercado Pago confirme el pago. Te avisaremos por correo.", "pend"],
    fallido: ["No se completó el pago", "No se hizo ningún cargo. Tu carrito sigue guardado para que lo intentes de nuevo o con otro medio de pago.", "mal"],
  };
  const [titulo, texto, tipo] = textos[resultado] || textos.pendiente;
  aviso.innerHTML = `
    <button type="button" class="rastreo-cerrar" aria-label="Cerrar">&times;</button>
    <div class="pago-ico pago-${tipo}">${tipo === "ok" ? "✓" : tipo === "mal" ? "!" : "…"}</div>
    <h2>${titulo}</h2>
    <p class="rastreo-sub">${texto}</p>
    ${ref ? `<p class="pago-ref">Número de pedido: <b>${h(ref)}</b></p>` : ""}
    <p class="seg-llega" id="pagoLlega" hidden></p>
    <div class="pago-acciones">
      ${resultado === "fallido" ? '<a class="btn" href="#/carrito">Volver al carrito</a>' : ref ? `<a class="btn" href="#/rastreo/${h(ref)}">Ver el estado de mi pedido</a>` : ""}
      <button type="button" class="btn btn-outline" data-cerrar>Seguir comprando</button>
    </div>`;
  document.body.appendChild(aviso);
  aviso.addEventListener("click", (e) => {
    if (e.target === aviso || e.target.closest(".rastreo-cerrar, [data-cerrar]")) aviso.close();
    if (e.target.closest('a[href^="#/"]')) aviso.close();
  });
  aviso.showModal();
  if (ref && resultado !== "fallido") {
    fetch(`${API_PAGOS}/pedido-resumen/${encodeURIComponent(ref)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const t = d && textoEntrega(d.entrega);
        const el = aviso.querySelector("#pagoLlega");
        if (t && el) {
          el.innerHTML = `${h(t)}<small>Estimado en días hábiles${d.fletera ? " · " + h(d.fletera) : ""}</small>`;
          el.hidden = false;
        }
      })
      .catch(() => {});
  }
})();

// =========================================================
// Product page: #/producto/<id>
// Large photos, price, stock per branch, delivery estimate, specs, datasheets,
// related products, and a link to share on WhatsApp.
// =========================================================
(function paginaProducto() {
  const pagina = document.createElement("section");
  pagina.id = "productoPage";
  pagina.className = "pp-section";
  document.body.appendChild(pagina);
  let actual = null;
  let pedido = 0;

  const ruta = () => (location.hash.match(/^#\/producto\/(\d{1,10})/) || [])[1] || null;

  async function datosBasicos(id) {
    let p = buscarProductoMostrado(id);
    if (p) return p;
    try {
      const lista = await obtenerListaProductos();
      p = (lista || []).find((x) => String(x.producto_id) === String(id)) || null;
    } catch (e) {
      p = null;
    }
    return p;
  }

  function htmlGaleria(imgs, titulo) {
    const lista = imgs.length ? imgs : [""];
    return `<div class="pp-galeria">
      <div class="pp-foto"><img id="ppFoto" src="${esc(lista[0])}" alt="${esc(titulo)}" onerror="this.style.visibility='hidden'"></div>
      ${lista.length > 1
        ? `<div class="pp-miniaturas">${lista
            .map((u, i) => `<button type="button" class="${i === 0 ? "on" : ""}" data-pp-foto="${esc(u)}" aria-label="Foto ${i + 1}"><img src="${esc(u)}" alt="" loading="lazy" onerror="this.parentNode.remove()"></button>`)
            .join("")}</div>`
        : ""}
    </div>`;
  }

  function pintar(p, info) {
    recordarProducto(p);
    const d = (info && info.detalle) || {};
    const stock = Number(p.total_existencia) || 0;
    const precio = htmlPrecio(p);
    const url = location.origin + location.pathname + "#/producto/" + p.producto_id;
    const cats = ((info && info.categorias) || []).slice().sort((a, b) => (a.nivel || 0) - (b.nivel || 0));
    const compartir = `${p.titulo} (${p.modelo}) en SoluTelecom: ${url}`;
    const cotizar = `Hola, quiero cotizar: ${p.titulo} (Modelo: ${p.modelo}, ${p.marca}) ${url}`;
    document.title = `${p.titulo} · SoluTelecom`;

    pagina.innerHTML = `
      <div class="pp-wrap">
        <nav class="pp-migas" aria-label="Ruta">
          <button type="button" class="pp-volver" data-pp="volver">← Volver</button>
          <a href="#top">Tienda</a>${cats.map((c) => ` <span>›</span> <a href="#/categoria/${esc(c.id)}">${esc(c.nombre)}</a>`).join("")}
        </nav>
        <div class="pp-grid">
          ${htmlGaleria(d.imagenes && d.imagenes.length ? d.imagenes : [p.img_portada].filter(Boolean), p.titulo)}
          <div class="pp-info">
            <span class="pc-brand">${esc(p.marca)}</span>
            <h1 class="pp-titulo">${esc(p.titulo)}</h1>
            <span class="qv-modelo">Modelo: ${esc(p.modelo || "—")} · Código ${esc(p.producto_id)}</span>
            <div class="pp-precio">${htmlCajaPrecio(p)}</div>
            ${stock > 0
              ? `<button type="button" class="pc-stock ok pc-stock-btn" data-pp="existencias">● ${stock.toLocaleString("es-MX")} en existencia · <u>ver sucursales</u></button>`
              : `<span class="pc-stock no">Sin existencia por ahora</span>`}
            ${stock > 0 ? `<p class="seg-llega">${esc(textoEntrega(entregaDesdeHoy()))}<small>Si compras hoy · envío a todo México · estimado en días hábiles</small></p>` : ""}
            ${stock > 0
              ? `<div class="qv-comprar">
                  <div class="qv-cant">
                    <button type="button" data-pp="menos" aria-label="Menos">−</button>
                    <input type="number" id="ppCant" value="1" min="1" max="${Math.min(stock, 100)}" aria-label="Cantidad">
                    <button type="button" data-pp="mas" aria-label="Más">+</button>
                  </div>
                  <button type="button" class="btn qv-agregar" id="ppAgregar" data-add="${esc(p.producto_id)}" data-qty="1">Agregar al carrito</button>
                  <button type="button" class="btn btn-outline" id="ppComprar" data-buy="${esc(p.producto_id)}" data-qty="1">Comprar ahora</button>
                </div>`
              : `<a class="btn" href="https://wa.me/${WHATSAPP_VENTAS}?text=${encodeURIComponent(cotizar)}" target="_blank" rel="noopener">Pedir disponibilidad por WhatsApp</a>`}
            <div class="pp-acciones">
              <a class="pp-accion" href="https://wa.me/?text=${encodeURIComponent(compartir)}" target="_blank" rel="noopener">${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13"/></svg>'}Compartir por WhatsApp</a>
              <button type="button" class="pp-accion" data-pp="copiar">${'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>'}<span>Copiar enlace</span></button>
              ${stock > 0 ? `<a class="pp-accion" href="https://wa.me/${WHATSAPP_VENTAS}?text=${encodeURIComponent(cotizar)}" target="_blank" rel="noopener">${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 0 1-13.5 7.8L3 21l1.2-4.5A9 9 0 1 1 21 12z"/></svg>'}Dudas o volumen: WhatsApp</a>` : ""}
            </div>
            ${stock > 0 ? `<div class="qv-suc"><div class="qv-suc-head"><strong>Disponible en</strong></div><div class="pc-suc" id="ppSuc"><span class="pc-suc-cargando">Consultando sucursales…</span></div></div>` : ""}
            ${HTML_CONFIANZA}
          </div>
        </div>

        ${stock > 0
          ? `<section class="pp-bloque" id="ppExist">
              <h2>Existencias por sucursal</h2>
              <div class="suc-comp" id="ppExistLista"></div>
              <p class="pp-aviso">Existencias de nuestro proveedor en tiempo real. El envío sale de la sucursal más cercana con stock.</p>
            </section>`
          : ""}
        ${d.caracteristicas && d.caracteristicas.length
          ? `<section class="pp-bloque"><h2>Características</h2><ul class="pp-carac">${d.caracteristicas.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></section>`
          : ""}
        ${d.descripcion && d.descripcion.length
          ? `<section class="pp-bloque"><h2>Descripción</h2>${d.descripcion.map((l) => `<p>${esc(l)}</p>`).join("")}</section>`
          : ""}
        ${d.recursos && d.recursos.length
          ? `<section class="pp-bloque"><h2>Documentos</h2><ul class="pp-docs">${d.recursos
              .map((r) => `<li><a href="${esc(r.url)}" target="_blank" rel="noopener">${'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 2h9l5 5v15H6z"/><path d="M14 2v6h6"/></svg>'}${esc(r.nombre)}</a></li>`)
              .join("")}</ul></section>`
          : ""}
        ${!info ? `<p class="pp-aviso">Mostrando la información básica. Las fotos adicionales y la ficha técnica se cargan cuando la tienda está en línea.</p>` : ""}
        <section class="pp-bloque" id="ppRel" hidden><h2>Va bien con</h2><div class="pc-grid pp-rel-grid" id="ppRelGrid"></div></section>
      </div>`;

    if (stock > 0) cargarSucursales(String(p.producto_id));
    cargarRelacionados(String(p.producto_id));
  }

  function pintarExistencias(lista, aviso) {
    pintarListaSucursales(document.getElementById("ppExistLista"), lista, aviso);
  }

  async function cargarSucursales(id) {
    const p = buscarProductoMostrado(id);
    const d = await cargarListaSucursales(document.getElementById("ppExistLista"), id, p && p.modelo);
    const caja = document.getElementById("ppSuc");
    if (!caja || actual !== id) return;
    if (d) pintarSucursalesEn(caja, d);
    else caja.innerHTML = '<span class="pc-suc-cargando">Desglose no disponible en este momento.</span>';
  }

  async function cargarRelacionados(id) {
    try {
      const r = await fetch(API_PAGOS + "/relacionados/" + encodeURIComponent(id));
      if (!r.ok) return;
      const d = await r.json();
      const lista = (d.productos || []).slice(0, 8);
      if (actual !== id || !lista.length) return;
      document.getElementById("ppRelGrid").innerHTML = lista.map(htmlTarjeta).join("");
      document.getElementById("ppRel").hidden = false;
    } catch (e) {
      // no suggestions when the server is offline
    }
  }

  async function abrir(id) {
    const mio = ++pedido;
    actual = id;
    document.body.classList.remove("vista-catalogo", "vista-carrito");
    ocultarInicio();
    document.body.classList.add("vista-producto");
    if (window.cerrarVistaRapida) window.cerrarVistaRapida();
    window.scrollTo(0, 0);
    pagina.innerHTML = `<div class="pp-wrap"><div class="pp-grid"><div class="pp-galeria"><div class="pp-foto pc-skel"></div></div><div class="pp-info"><div class="pc-skel" style="height:22px;width:40%"></div><div class="pc-skel" style="height:64px"></div><div class="pc-skel" style="height:34px;width:50%"></div></div></div></div>`;

    let info = null;
    try {
      const r = await fetch(API_PAGOS + "/producto/" + encodeURIComponent(id));
      if (r.ok) info = await r.json();
    } catch (e) {
      info = null;
    }
    if (mio !== pedido) return;
    const p = info && info.producto_id ? info : await datosBasicos(id);
    if (mio !== pedido) return;
    if (!p) {
      pagina.innerHTML = `<div class="pp-wrap"><h1 class="pp-titulo">No encontramos este producto</h1><p>Puede que ya no esté disponible. <a href="#top">Volver a la tienda</a></p></div>`;
      return;
    }
    pintar(p, info);
  }

  function cerrar() {
    if (!document.body.classList.contains("vista-producto")) return;
    document.body.classList.remove("vista-producto");
    actual = null;
    document.title = TITULO_SITIO;
    // another page (catalog, search, cart) takes over and keeps the home hidden
    if (/^#\/(categoria|buscar|carrito)/.test(location.hash)) return;
    mostrarInicio();
    const h = location.hash;
    if (h.length > 1 && !h.startsWith("#/")) {
      try {
        const el = document.querySelector(h);
        if (el) el.scrollIntoView();
      } catch (e) {
        // not a valid selector
      }
    } else window.scrollTo(0, 0);
  }

  const TITULO_SITIO = document.title;
  function revisar() {
    const id = ruta();
    if (id) abrir(id);
    else cerrar();
  }
  window.addEventListener("hashchange", revisar);
  if (ruta()) setTimeout(revisar, 0); // after the other routers ran

  pagina.addEventListener("click", async (e) => {
    const foto = e.target.closest("[data-pp-foto]");
    if (foto) {
      document.getElementById("ppFoto").src = foto.dataset.ppFoto;
      pagina.querySelectorAll(".pp-miniaturas button").forEach((b) => b.classList.toggle("on", b === foto));
      return;
    }
    const b = e.target.closest("[data-pp]");
    if (!b) return;
    const accion = b.dataset.pp;
    if (accion === "volver") {
      if (history.length > 1) history.back();
      else location.hash = "#top";
    } else if (accion === "copiar") {
      const url = location.origin + location.pathname + "#/producto/" + actual;
      try {
        await navigator.clipboard.writeText(url);
        b.querySelector("span").textContent = "¡Enlace copiado!";
      } catch (err) {
        prompt("Copia este enlace:", url);
      }
      setTimeout(() => b.querySelector("span") && (b.querySelector("span").textContent = "Copiar enlace"), 2500);
    } else if (accion === "existencias") {
      const bloque = document.getElementById("ppExist");
      if (bloque) bloque.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (accion === "menos" || accion === "mas") {
      const campo = document.getElementById("ppCant");
      const max = Number(campo.max) || 1;
      const n = Math.min(Math.max((Number(campo.value) || 1) + (accion === "mas" ? 1 : -1), 1), max);
      campo.value = n;
      document.getElementById("ppAgregar").dataset.qty = n;
      document.getElementById("ppComprar").dataset.qty = n;
    }
  });
  pagina.addEventListener("change", (e) => {
    if (e.target.id !== "ppCant") return;
    const max = Number(e.target.max) || 1;
    const n = Math.min(Math.max(Math.floor(Number(e.target.value) || 1), 1), max);
    e.target.value = n;
    document.getElementById("ppAgregar").dataset.qty = n;
    document.getElementById("ppComprar").dataset.qty = n;
  });
})();


// =========================================================
// Sale banner (Buen Fin, Hot Sale, ...) with a countdown — from promos.js
// =========================================================
(function bannerCampana() {
  const c = campanaActiva();
  const header = document.querySelector("body > header");
  // prices are already at Syscom's MAP: a campaign that respects MAP gives no real discount,
  // so no banner (never advertise a discount the customer doesn't get)
  if (!c || !header || c.respetar_map !== false) return;
  const barra = document.createElement("div");
  barra.className = "promo-barra";
  barra.setAttribute("role", "status");
  barra.innerHTML = `<span class="promo-fuego" aria-hidden="true">🔥</span>
    <b>${esc(c.nombre)}</b><span class="promo-sep">·</span><span>${esc(c.mensaje || Math.round(pctCampana(c) * 100) + "% de descuento")}</span>
    <span class="promo-reloj">Termina en <time id="promoReloj">—</time></span>`;
  header.prepend(barra);
  const reloj = barra.querySelector("#promoReloj");
  const dos = (n) => String(n).padStart(2, "0");
  const tic = () => {
    const falta = finCampana(c) - Date.now();
    if (falta <= 0) {
      barra.remove();
      return location.reload();
    }
    const d = Math.floor(falta / 86400000);
    const h = Math.floor((falta % 86400000) / 3600000);
    const m = Math.floor((falta % 3600000) / 60000);
    const sg = Math.floor((falta % 60000) / 1000);
    reloj.textContent = (d ? d + "d " : "") + dos(h) + ":" + dos(m) + ":" + dos(sg);
    setTimeout(tic, 1000);
  };
  tic();
})();

// =========================================================
// Light / dark mode — the visitor chooses with the sun/moon button; the choice is remembered.
// (index.html sets data-modo before the page paints, so there is no flash.)
// Preview: ?modo=claro or ?modo=oscuro
// =========================================================
(function modoClaroOscuro() {
  const CLAVE = "solutelecom_modo";
  const html = document.documentElement;
  const actual = () => (html.getAttribute("data-modo") === "claro" ? "claro" : "oscuro");
  const SOL = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>';
  const LUNA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg>';
  const botones = [];
  function pintar() {
    const claro = actual() === "claro";
    botones.forEach((b) => {
      b.innerHTML = claro ? LUNA : SOL;
      b.setAttribute("aria-label", claro ? "Cambiar a modo oscuro" : "Cambiar a modo claro");
      b.title = claro ? "Modo oscuro" : "Modo claro";
      b.setAttribute("aria-pressed", claro ? "true" : "false");
    });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", claro ? "#f5f6f8" : "#0c0c0e");
  }
  function cambiar() {
    const nuevo = actual() === "claro" ? "oscuro" : "claro";
    html.classList.add("modo-cambiando");
    html.setAttribute("data-modo", nuevo);
    try { localStorage.setItem(CLAVE, nuevo); } catch (e) { /* storage off */ }
    pintar();
    setTimeout(() => html.classList.remove("modo-cambiando"), 400);
  }
  // the button sits in the header, next to the account icon (desktop and phone)
  const acciones = document.querySelector("body > header .nav-actions");
  if (!acciones) return;
  const boton = document.createElement("button");
  boton.type = "button";
  boton.className = "modo-btn";
  const cuenta = acciones.querySelector("#loginBtn");
  cuenta ? acciones.insertBefore(boton, cuenta) : acciones.prepend(boton);
  boton.addEventListener("click", cambiar);
  botones.push(boton);
  pintar();
})();

// =========================================================
// Seasonal themes (Navidad, Halloween, Día de Muertos, Fiestas Patrias, ...) — dates in promos.js "temas"
//  - decorated strip under the menu + greeting bar
//  - a hat (or crown...) on the logo, or a whole holiday logo ("logo": "photos/logo-navidad.png" in promos.js)
//  - a short opening animation once per visit (Santa's sleigh, a pumpkin with bats, a calavera)
//  - falling snow / leaves / petals, and a holiday background in the hero and in the photo section
// Preview any theme: ?tema=navidad (halloween, muertos, patrias, amor, madres, escolar)
// =========================================================
(function temaTemporada() {
  const temas = (window.PROMOS && window.PROMOS.temas) || [];
  const VALIDOS = ["navidad", "halloween", "muertos", "patrias", "amor", "madres", "escolar"];
  let elegido = null;
  let vistaPrevia = false;
  try {
    const q = new URLSearchParams(location.search).get("tema");
    if (q && VALIDOS.includes(q)) {
      elegido = temas.find((t) => t.tema === q) || { tema: q, saludo: "" };
      vistaPrevia = true;
    }
  } catch (e) { /* old browser */ }
  if (!elegido) {
    // today's month-day in Mexico City (UTC-6)
    const mx = new Date(Date.now() - 6 * 3600000);
    const hoy = String(mx.getUTCMonth() + 1).padStart(2, "0") + "-" + String(mx.getUTCDate()).padStart(2, "0");
    const MD = /^\d{2}-\d{2}$/;
    elegido = temas.find((t) => {
      if (!t || !VALIDOS.includes(t.tema) || !MD.test(t.desde || "") || !MD.test(t.hasta || "")) return false;
      return t.desde <= t.hasta ? hoy >= t.desde && hoy <= t.hasta : hoy >= t.desde || hoy <= t.hasta;
    });
  }
  if (!elegido) return;
  const tema = elegido.tema;
  document.body.classList.add("tema-" + tema);
  const quieto = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const header = document.querySelector("body > header");
  if (header) {
    // decorative strip under the header (lights, papel picado, flag colors...)
    const tira = document.createElement("div");
    tira.className = "tema-tira";
    tira.setAttribute("aria-hidden", "true");
    header.appendChild(tira);

    // greeting bar, only when there is no sale banner; the visitor can close it
    const clave = "solutelecom_saludo_" + tema + "_" + new Date().getFullYear();
    let cerrado = false;
    try { cerrado = localStorage.getItem(clave) === "1"; } catch (e) { /* storage off */ }
    if (elegido.saludo && !cerrado && !header.querySelector(".promo-barra")) {
      const bar = document.createElement("div");
      bar.className = "tema-saludo";
      bar.innerHTML = `<span>${esc(elegido.saludo)}</span><button type="button" aria-label="Cerrar saludo">&times;</button>`;
      bar.querySelector("button").addEventListener("click", () => {
        bar.remove();
        try { localStorage.setItem(clave, "1"); } catch (e) { /* storage off */ }
      });
      header.prepend(bar);
    }
  }

  // ----- the logo: a holiday logo file if promos.js names one, otherwise a hat on the "ST" circle -----
  const GORROS = {
    navidad:
      '<svg viewBox="0 0 64 50"><path d="M8 40C11 22 22 9 37 7c11-1 18 6 20 15l-6 3c-2-6-6-9-11-8 3 9 7 16 13 23z" fill="#d6262c"/><path d="M37 7c11-1 18 6 20 15l-6 3c-2-6-6-9-11-8z" fill="#b51d23"/><rect x="3" y="36" width="52" height="12" rx="6" fill="#fff"/><circle cx="56" cy="25" r="7" fill="#fff"/></svg>',
    halloween:
      '<svg viewBox="0 0 64 56"><path d="M18 41 34 3c5 1 10 6 14 13l-8 1 4 24z" fill="#5b2f86" stroke="#c9a6ff" stroke-width="1.2"/><ellipse cx="31" cy="44" rx="29" ry="8" fill="#5b2f86" stroke="#c9a6ff" stroke-width="1.2"/><rect x="18" y="34" width="26" height="6" fill="#ff7a00"/><rect x="28" y="34" width="6" height="6" fill="#ffd23f"/></svg>',
    muertos:
      '<svg viewBox="0 0 72 30"><g fill="#ff8c00"><circle cx="10" cy="18" r="8"/><circle cx="26" cy="12" r="9"/><circle cx="44" cy="12" r="9"/><circle cx="61" cy="18" r="8"/></g><g fill="#ffb627"><circle cx="10" cy="18" r="4"/><circle cx="26" cy="12" r="4.5"/><circle cx="44" cy="12" r="4.5"/><circle cx="61" cy="18" r="4"/></g><g fill="#e8418c"><circle cx="35" cy="22" r="5"/></g></svg>',
    patrias:
      '<svg viewBox="0 0 72 40"><ellipse cx="36" cy="32" rx="34" ry="7" fill="#7a4b1d"/><path d="M22 31c0-12 6-24 14-24s14 12 14 24z" fill="#a8692c"/><path d="M22 27h28v4H22z" fill="#006847"/><path d="M22 27h9.3v4H22z" fill="#006847"/><path d="M31.3 27h9.4v4h-9.4z" fill="#fff"/><path d="M40.7 27H50v4h-9.3z" fill="#ce1126"/></svg>',
    amor:
      '<svg viewBox="0 0 48 44"><path d="M24 42S2 28 2 14C2 7 7 2 13.5 2 18 2 22 5 24 9c2-4 6-7 10.5-7C41 2 46 7 46 14c0 14-22 28-22 28z" fill="#ff4d7d" stroke="#fff" stroke-width="2"/></svg>',
    madres:
      '<svg viewBox="0 0 48 40"><g fill="#ff8fb1"><circle cx="24" cy="10" r="8"/><circle cx="13" cy="19" r="8"/><circle cx="35" cy="19" r="8"/><circle cx="17" cy="30" r="8"/><circle cx="31" cy="30" r="8"/></g><circle cx="24" cy="21" r="6" fill="#ffd23f"/></svg>',
    escolar:
      '<svg viewBox="0 0 64 44"><path d="M2 16 32 4l30 12-30 12z" fill="#1d2540"/><path d="M14 22v10c0 4 8 8 18 8s18-4 18-8V22l-18 7z" fill="#2b3456"/><path d="M56 18v14" stroke="#ffd23f" stroke-width="2.5"/><circle cx="56" cy="34" r="3" fill="#ffd23f"/></svg>',
  };
  if (elegido.logo) {
    document.querySelectorAll("img.brand-logo").forEach((img) => {
      const original = img.getAttribute("src");
      img.onerror = () => { img.onerror = null; img.src = original; }; // missing file -> normal logo
      img.src = elegido.logo;
    });
  } else if (GORROS[tema]) {
    document.querySelectorAll("a.brand").forEach((a) => {
      if (a.querySelector(".logo-gorro")) return;
      const g = document.createElement("span");
      g.className = "logo-gorro logo-gorro-" + tema;
      g.setAttribute("aria-hidden", "true");
      g.innerHTML = GORROS[tema];
      a.appendChild(g);
    });
  }

  // ----- holiday background in the hero and in the photo section -----
  const escena = document.querySelector("#hero .hero-scene");
  if (escena) {
    const fondo = document.createElement("div");
    fondo.className = "tema-fondo tema-fondo-" + tema;
    fondo.setAttribute("aria-hidden", "true");
    escena.appendChild(fondo);
  }
  const fotos = document.getElementById("proyectos");
  if (fotos) fotos.classList.add("tema-fotos");

  // ----- falling snow (Navidad), leaves (Halloween), petals (Día de Muertos) -----
  const particulas = { navidad: ["❄", "❅", "❆"], halloween: ["🍂", "🍁", "🍂", "🍁", "🦇"], muertos: ["🌼", "✿"] }[tema];
  if (particulas && !quieto) {
    const capa = document.createElement("div");
    capa.className = "tema-caen tema-caen-" + tema;
    capa.setAttribute("aria-hidden", "true");
    const n = window.innerWidth < 700 ? 14 : 28;
    let html = "";
    for (let i = 0; i < n; i++) {
      const dur = (tema === "halloween" ? 11 : 9) + Math.random() * 10;
      html += `<span style="left:${(Math.random() * 100).toFixed(1)}%;font-size:${(tema === "halloween" ? 14 : 10) + Math.round(Math.random() * 12)}px;animation-duration:${dur.toFixed(1)}s,${(3 + Math.random() * 3).toFixed(1)}s;animation-delay:-${(Math.random() * dur).toFixed(1)}s,0s;opacity:${(0.35 + Math.random() * 0.45).toFixed(2)}">${particulas[i % particulas.length]}</span>`;
    }
    capa.innerHTML = html;
    document.body.appendChild(capa);
  }

  // ----- Christmas: Santa stays in the hero (home page), floating near the moon -----
  const heroSanta = tema === "navidad" && document.getElementById("hero");
  if (heroSanta && !heroSanta.querySelector(".santa-flota")) {
    const santa = document.createElement("button");
    santa.type = "button";
    santa.className = "santa-flota";
    santa.setAttribute("aria-label", "Santa Claus te saluda");
    santa.innerHTML = '<span class="sf-cuerpo"><span class="sf-renos" aria-hidden="true">🦌🦌</span><span class="sf-trineo" aria-hidden="true"><i>🎅</i>🛷</span></span><span class="sf-globo">¡Jo, jo, jo! Felices fiestas 🎄</span>';
    let t;
    santa.addEventListener("click", () => {
      santa.classList.add("hablando");
      clearTimeout(t);
      t = setTimeout(() => santa.classList.remove("hablando"), 2600);
    });
    heroSanta.appendChild(santa);
  }

  // ----- opening animation, once per visit (always in a ?tema= preview) -----
  const INTROS = {
    navidad: `<div class="ti-trineo"><span class="ti-renos">🦌🦌</span><span class="ti-santa"><i>🎅</i>🛷</span><span class="ti-jojo">¡Jo, jo, jo!</span></div>`,
    halloween: `<div class="ti-calabaza">🎃</div><span class="ti-bat b1">🦇</span><span class="ti-bat b2">🦇</span><span class="ti-bat b3">🦇</span><span class="ti-bat b4">🦇</span>`,
    muertos: `<div class="ti-calavera">💀</div><span class="ti-flor f1">🌼</span><span class="ti-flor f2">🌼</span><span class="ti-flor f3">🌼</span><span class="ti-flor f4">🌼</span>`,
  };
  const claveIntro = "solutelecom_intro_" + tema;
  let yaVisto = false;
  try { yaVisto = sessionStorage.getItem(claveIntro) === "1"; } catch (e) { /* storage off */ }
  if (INTROS[tema] && !quieto && (vistaPrevia || !yaVisto)) {
    try { sessionStorage.setItem(claveIntro, "1"); } catch (e) { /* storage off */ }
    const intro = document.createElement("div");
    intro.className = "tema-intro tema-intro-" + tema;
    intro.setAttribute("aria-hidden", "true");
    intro.innerHTML = INTROS[tema];
    document.body.appendChild(intro);
    setTimeout(() => intro.remove(), tema === "navidad" ? 5200 : 3200);
  }
})();
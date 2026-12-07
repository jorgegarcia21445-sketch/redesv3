// pagos-server.mjs — quotes shipping with Syscom, charges with Mercado Pago,
// and orders from Syscom once the payment is approved
import express from "express";
import cors from "cors";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID, createHmac, timingSafeEqual, createVerify } from "node:crypto";

const TOKEN = (process.env.MP_ACCESS_TOKEN || "").replace(/["'\s]/g, "");
const SYSCOM_TOKEN = (process.env.SYSCOM_TOKEN || "").replace(/["'\s]/g, "");
const SYSCOM_API = process.env.SYSCOM_API || "https://developers.syscom.mx/api/v1";
const MP_API = process.env.MP_API || "https://api.mercadopago.com";

console.log(`Mercado Pago token: ${TOKEN.length} characters, starts with ${TOKEN.slice(0, 8)}`);
console.log(`Syscom token: ${SYSCOM_TOKEN.length} characters, starts with ${SYSCOM_TOKEN.slice(0, 8)}`);

// Safety check: the Mercado Pago token always starts with APP_USR-
if (!TOKEN.startsWith("APP_USR-")) {
  console.error("MP_ACCESS_TOKEN must be the Mercado Pago Access Token (it starts with APP_USR-).");
  process.exit(1);
}
if (!SYSCOM_TOKEN) console.warn("SYSCOM_TOKEN not set: the postal code lookup is disabled.");

// catalog folder: CATJSON if set; otherwise the catjson folder next to this file (it comes with the
// GitHub repo, so on Hostinger the catalog is already on disk); otherwise your Windows folder
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const CATJSON =
  process.env.CATJSON ||
  (fs.existsSync(path.join(AQUI, "catjson")) ? path.join(AQUI, "catjson") : "C:/Users/jg477/Documents/Webpage_Redes/catjson");
const SITE = process.env.SITE || "http://127.0.0.1:5500";                              // your site's address
// Orders folder. On Hostinger the app runs inside "hbuilds", which can be replaced on every deploy,
// so if the folder would end up in there it is moved next to hbuilds (and old orders are copied over).
const CARPETA_PEDIDOS = (() => {
  const pedida = path.resolve(process.env.CARPETA_PEDIDOS || "C:/Users/jg477/Documents/pedidos-solutelecom");
  const partes = pedida.split(path.sep);
  const i = partes.lastIndexOf("hbuilds");
  if (i <= 0) return pedida;
  const segura = path.join(partes.slice(0, i).join(path.sep) || path.sep, path.basename(pedida));
  try {
    fs.mkdirSync(segura, { recursive: true });
    if (fs.existsSync(pedida)) {
      let n = 0;
      for (const f of fs.readdirSync(pedida)) {
        const destino = path.join(segura, f);
        if (f.endsWith(".json") && !fs.existsSync(destino)) {
          fs.copyFileSync(path.join(pedida, f), destino);
          n++;
        }
      }
      if (n) console.log(`Pedidos copiados a la carpeta permanente: ${n}`);
    }
    return segura;
  } catch (e) {
    console.error("No se pudo usar la carpeta permanente, se queda en:", pedida, e.message);
    return pedida;
  }
})();
fs.mkdirSync(CARPETA_PEDIDOS, { recursive: true });
console.log("Carpeta de pedidos:", CARPETA_PEDIDOS);

// Same price rules as the page
const MARGEN = 0; // extra % on top of the price rule (must match index.js; the rule is in calcularPrecio)
const DESCUENTO = 0;
const IVA = 0.16;
const PRECIO_CAMPO = "precio_lista";
// Promo price field from Syscom (must be the same in index.js). Empty = promos off.
// Only used when it is LOWER than the list price.
const PRECIO_PROMO_CAMPO = process.env.PRECIO_PROMO_CAMPO ?? "precio_especial";

// ----- Sales calendar: promos.js (the same file the site loads) -----
// read at start and again every 5 minutes, so a git push of promos.js is enough
const FECHA_OK = /^\d{4}-\d{2}-\d{2}$/;
let CAMPANAS = [];
function leerCampanas() {
  try {
    const src = fs.readFileSync(path.join(AQUI, "promos.js"), "utf8");
    const i = src.indexOf("window.PROMOS");
    const json = src.slice(src.indexOf("=", i) + 1).trim().replace(/;\s*$/, "");
    const d = JSON.parse(json);
    CAMPANAS = (d.campanas || []).filter((c) => c && Number(c.descuento) > 0 && FECHA_OK.test(c.inicio || "") && FECHA_OK.test(c.fin || ""));
  } catch (e) {
    if (e.code !== "ENOENT") console.error("promos.js no se pudo leer (revisa comillas y comas):", e.message);
    CAMPANAS = [];
  }
}
leerCampanas();
setInterval(leerCampanas, 5 * 60 * 1000).unref();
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

// USD base price of a product (uses the server's exchange rate)
function precioBaseUSD(p) {
  return calcularPrecio(p, leerTipoCambio());
}
const TIPO_CAMBIO_RESPALDO = 18.5;

// ----- Syscom order settings -----
// (docs: https://developers.syscom.mx/docs/carrito)
//   SYSCOM_METODO_PAGO: how YOU pay Syscom. "transferencia" (no credit needed),
//                       or "credito-30" etc. once Syscom gives you a credit line.
//   SYSCOM_FLETERAS:    fletera codes from "obtener fleteras", in order of preference,
//                       separated by commas. The first one that covers the customer's CP is used.
//   SYSCOM_CFDI:        Syscom invoices YOU (e.g. G01).
const SYSCOM_METODO_PAGO = process.env.SYSCOM_METODO_PAGO || "transferencia";
const SYSCOM_FLETERAS = (process.env.SYSCOM_FLETERAS || process.env.SYSCOM_FLETERA || "")
  .split(",")
  .map((f) => f.trim())
  .filter(Boolean);
const SYSCOM_CFDI = process.env.SYSCOM_CFDI || "G01";
// true = Syscom only quotes (nothing is bought). Set SYSCOM_PRUEBA=no when everything works.
const SYSCOM_PRUEBA = process.env.SYSCOM_PRUEBA !== "no";
// Does Syscom's shipping cost already include IVA? Check one quote and set ENVIO_SIN_IVA=si if not.
const ENVIO_SIN_IVA = process.env.ENVIO_SIN_IVA === "si";
// Secret from Mercado Pago > Your integrations > Webhooks (to check notifications are real)
const MP_WEBHOOK_SECRET = (process.env.MP_WEBHOOK_SECRET || "").trim();

if (!SYSCOM_TOKEN || !SYSCOM_FLETERAS.length) {
  console.warn("SYSCOM_TOKEN or SYSCOM_FLETERAS not set: shipping can't be quoted and payments are disabled.");
}
console.log(`Syscom: pay with "${SYSCOM_METODO_PAGO}", fleteras [${SYSCOM_FLETERAS.join(", ")}]`);
console.log(`Syscom orders: ${SYSCOM_PRUEBA ? "TEST MODE (nothing is bought)" : "REAL"}`);

function extraerTC(d) {
  if (typeof d === "number") return d;
  if (typeof d === "string") return parseFloat(d);
  if (d && typeof d === "object") {
    for (const k of ["normal", "tipo_cambio", "tipocambio", "tipoCambio", "valor"]) {
      if (d[k] != null && !isNaN(parseFloat(d[k]))) return parseFloat(d[k]);
    }
    for (const v of Object.values(d)) {
      const n = extraerTC(v);
      if (n && !isNaN(n)) return n;
    }
  }
  return null;
}

// ----- Product catalog -----
// Local:  CATJSON = your catjson folder (reads the files from disk)
// Online: CATALOGO_URL = your site's catjson address, e.g. https://your-site.netlify.app/catjson
//         (the server downloads the same files your page uses, and refreshes them every 6 hours)
const CATALOGO_URL = (process.env.CATALOGO_URL || "").replace(/\/+$/, "");
let productos = new Map(); // producto_id -> product
let indice = [];      // search index: [{ p, texto, modelo }]
let destacados = [];  // products for the home page carousel
let motor = null;     // search engine (rebuilt when the catalog loads)
let periodoDestacados = -1; // which 30-minute period the featured products belong to
let enExistencia = { periodo: -1, lista: [] }; // home page in-stock list
let tipoCambioActual = TIPO_CAMBIO_RESPALDO;
let catalogoListo = false;

function leerTipoCambio() {
  return tipoCambioActual;
}

function cargarCatalogoLocal() {
  for (const r of [path.join(CATJSON, "tipodecas.json"), path.join(CATJSON, "..", "tipodecas.json")]) {
    try {
      const n = extraerTC(JSON.parse(fs.readFileSync(r, "utf8")));
      if (n && n > 5 && n < 100) {
        tipoCambioActual = n;
        break;
      }
    } catch (e) {
      // try the next path
    }
  }
  const nuevos = new Map();
  for (const f of fs.readdirSync(CATJSON)) {
    if (!/^prod-.*\.json$/.test(f)) continue;
    const datos = JSON.parse(fs.readFileSync(path.join(CATJSON, f), "utf8"));
    for (const p of datos.productos || []) nuevos.set(String(p.producto_id), p);
  }
  return nuevos;
}

async function bajarJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} en ${url}`);
  return r.json();
}

async function cargarCatalogoRemoto() {
  for (const url of [`${CATALOGO_URL}/tipodecas.json`, `${CATALOGO_URL}/../tipodecas.json`]) {
    try {
      const n = extraerTC(await bajarJSON(url));
      if (n && n > 5 && n < 100) {
        tipoCambioActual = n;
        break;
      }
    } catch (e) {
      // try the next one
    }
  }

  // every category id in arbol.json -> its prod-<id>.json (missing ones are skipped)
  const arbol = await bajarJSON(`${CATALOGO_URL}/arbol.json`);
  const ids = [];
  (function recorrer(nodos) {
    for (const n of nodos || []) {
      ids.push(n.id);
      recorrer(n.subcategorias);
    }
  })(arbol);

  const nuevos = new Map();
  const LOTE = 20;
  for (let i = 0; i < ids.length; i += LOTE) {
    const listas = await Promise.all(
      ids.slice(i, i + LOTE).map((id) =>
        bajarJSON(`${CATALOGO_URL}/prod-${encodeURIComponent(id)}.json`).catch(() => null)
      )
    );
    for (const datos of listas) {
      for (const p of (datos && datos.productos) || []) nuevos.set(String(p.producto_id), p);
    }
  }
  return nuevos;
}

let reintento = null;
async function cargarCatalogo() {
  try {
    let nuevos = null;
    // 1) the catalog files on this server's disk (fast, no network)
    if (fs.existsSync(CATJSON)) {
      try {
        nuevos = cargarCatalogoLocal();
      } catch (e) {
        console.error("Local catalog failed:", e.message);
      }
    }
    // 2) otherwise download them from the website
    if ((!nuevos || !nuevos.size) && CATALOGO_URL) nuevos = await cargarCatalogoRemoto();
    if (!nuevos || !nuevos.size) throw new Error("no products found");
    productos = nuevos;
    construirIndice();
    catalogoListo = true;
    console.log(`${productos.size} products loaded, exchange rate ${tipoCambioActual}`);
  } catch (e) {
    // keep the previous catalog if a refresh fails; if there is none yet, try again in 1 minute
    console.error("Could not load the catalog:", e.message);
    if (!catalogoListo && !reintento) {
      reintento = setTimeout(() => {
        reintento = null;
        cargarCatalogo();
      }, 60 * 1000);
    }
  }
}

cargarCatalogo();
setInterval(cargarCatalogo, 6 * 60 * 60 * 1000);

const app = express();
app.set("trust proxy", 1); // behind the host's proxy: use the visitor's real IP for the limits
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// Only your website may call this server from a browser.
// ORIGENES: comma-separated, e.g. https://solutelecom.netlify.app,https://www.solutelecom.mx
// The site in SITE (and its www. version) is always allowed, so a typo in ORIGENES can't break the store.
const limpiarOrigen = (o) => String(o || "").trim().replace(/^["']|["']$/g, "").replace(/\/+$/, "").toLowerCase();
const ORIGENES = (() => {
  const lista = (process.env.ORIGENES || "").split(/[,\s]+/).map(limpiarOrigen).filter(Boolean);
  try {
    const u = new URL(SITE);
    if (u.hostname !== "127.0.0.1" && u.hostname !== "localhost") {
      const sinWww = u.hostname.replace(/^www\./, "");
      lista.push(`${u.protocol}//${sinWww}`, `${u.protocol}//www.${sinWww}`);
    }
  } catch (e) {
    // SITE is not a full address
  }
  return Array.from(new Set(lista));
})();
console.log("Sitios permitidos (CORS):", ORIGENES.length ? ORIGENES.join(", ") : "todos (modo local)");
const rechazados = new Set();
app.use(
  cors({
    origin: (origen, listo) => {
      if (!origen || !ORIGENES.length) return listo(null, true); // local testing / server-to-server
      const ok = ORIGENES.includes(limpiarOrigen(origen));
      if (!ok && !rechazados.has(origen) && rechazados.size < 20) {
        rechazados.add(origen);
        console.warn("CORS: sitio rechazado:", origen, "(agrégalo a ORIGENES si es tuyo)");
      }
      listo(null, ok);
    },
  })
);

app.get("/ping", (req, res) => res.send("pong"));

// ----- Postal code lookup (Syscom) -----
const cacheCP = new Map();

async function syscomGet(ruta) {
  // 15 s limit: if Syscom hangs, the customer gets a clear answer instead of a cut connection
  const r = await fetch(`${SYSCOM_API}${ruta}`, {
    headers: { Authorization: `Bearer ${SYSCOM_TOKEN}`, Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  }).catch((e) => {
    throw new Error(e && e.name === "TimeoutError" ? "Syscom tardó demasiado en responder" : "Sin conexión con Syscom");
  });
  if (!r.ok) throw new Error(`Syscom ${r.status} en ${ruta}`);
  return r.json();
}

async function buscarCP(cp) {
  if (cacheCP.has(cp)) return cacheCP.get(cp);

  const [est, col] = await Promise.allSettled([
    syscomGet(`/carrito/estados/${cp}`),
    syscomGet(`/carrito/colonias/${cp}`),
  ]);
  if (est.status === "rejected") console.error(est.reason.message);
  if (col.status === "rejected") console.error(col.reason.message);

  const e = est.status === "fulfilled" ? (est.value.estado || [])[0] : null;
  const colonias = col.status === "fulfilled" ? col.value.colonias || [] : [];
  if (!e && !colonias.length) return null;

  const salida = {
    cp,
    municipio: e ? e.municipio : "",
    estado: e ? e.estado_nombre : "",
    zona_extendida: e ? String(e.zona_extendida).toLowerCase().startsWith("s") : false,
    colonias,
    syscom_estado: e || null, // Syscom's own record (has the state id the order needs)
  };
  cacheCP.set(cp, salida);
  return salida;
}

app.get("/cp/:cp", async (req, res) => {
  const cp = String(req.params.cp || "");
  if (!/^\d{5}$/.test(cp)) return res.status(400).json({ error: "Código postal no válido" });
  if (!SYSCOM_TOKEN) return res.status(503).json({ error: "Servicio no disponible" });

  if (demasiadas(req, "cp", 30)) return res.status(429).json({ error: "Demasiadas consultas" });

  const d = await buscarCP(cp);
  if (!d) return res.status(404).json({ error: "Código postal no encontrado" });
  const { syscom_estado, ...publico } = d; // the page doesn't need Syscom's raw record
  res.json(publico);
});

// ----- Shared helpers -----
const limpio = (v, max = 120) =>
  String(v == null ? "" : v).replace(/[\r\n\t]+/g, " ").trim().slice(0, max);
const norm = (s) =>
  String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().trim();
const redondear = (n) => Math.round(n * 100) / 100;

// simple limit per IP and per route
const limites = new Map();
function demasiadas(req, ruta, max) {
  const clave = ruta + "|" + req.ip;
  const ahora = Date.now();
  const lista = (limites.get(clave) || []).filter((t) => ahora - t < 60000);
  if (lista.length >= max) return true;
  lista.push(ahora);
  limites.set(clave, lista);
  return false;
}

// Cart from the browser -> checked lines with OUR prices
function revisarCarrito(lista) {
  if (!Array.isArray(lista) || !lista.length || lista.length > 30) {
    return { error: "Carrito no válido" };
  }
  const tc = leerTipoCambio();
  const lineas = [];
  for (const it of lista) {
    const p = productos.get(String(it.producto_id));
    const qty = Number.parseInt(it.cantidad, 10);
    if (!p || !(qty >= 1 && qty <= 100)) return { error: "Producto o cantidad no válidos" };
    if (qty > (Number(p.total_existencia) || 0)) {
      return { error: `Sin existencia suficiente: ${p.modelo}` };
    }
    // The price is calculated HERE, never taken from the browser
    const { usd } = precioBaseUSD(p);
    if (isNaN(usd)) return { error: "Producto sin precio" };
    lineas.push({
      producto_id: String(p.producto_id),
      modelo: p.modelo || "",
      marca: p.marca || "",
      titulo: String(p.titulo || p.modelo).slice(0, 250),
      cantidad: qty,
      precio_unitario: redondear(usd * (1 + MARGEN) * (1 - DESCUENTO) * tc * (1 + IVA)),
      // for the customer's invoice (SAT codes come with Syscom's product data when available)
      clave_sat: String(p.sat_key || p.clave_sat || p.clave_producto_sat || "").replace(/\D/g, "").slice(0, 8),
      unidad_sat: String(
        (p.unidad_de_medida && (p.unidad_de_medida.clave_unidad_sat || p.unidad_de_medida.codigo_unidad)) || ""
      ).slice(0, 3),
    });
  }
  return { lineas };
}

// Delivery data from the browser -> checked customer
// paraCotizar: only the address is needed (email, factura... come later)
function revisarCliente(d = {}, paraCotizar = false) {
  const cliente = {
    nombre: limpio(d.nombre),
    telefono: limpio(d.telefono, 20),
    email: limpio(d.email),
    calle: limpio(d.calle, 100),
    numero: limpio(d.numero, 20),
    colonia: limpio(d.colonia, 100),
    cp: limpio(d.cp, 5),
    ciudad: limpio(d.ciudad, 100),
    estado: limpio(d.estado),
    referencias: limpio(d.referencias, 300),
    factura: d.factura === true || d.factura === "true",
  };
  if (cliente.factura) {
    cliente.rfc = limpio(d.rfc, 13).toUpperCase();
    cliente.razon = limpio(d.razon, 200);
    cliente.cpfiscal = limpio(d.cpfiscal, 5);
    cliente.regimen = limpio(d.regimen, 80);
    cliente.usocfdi = limpio(d.usocfdi, 80);
  }

  const direccionOk =
    cliente.nombre &&
    cliente.calle &&
    cliente.numero &&
    cliente.colonia &&
    cliente.ciudad &&
    cliente.estado &&
    /^\d{5}$/.test(cliente.cp) &&
    cliente.telefono.replace(/\D/g, "").length >= 10;
  if (!direccionOk) return { error: "Faltan datos de entrega o son incorrectos" };
  if (paraCotizar) return { cliente };

  const restoOk =
    /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cliente.email) &&
    (!cliente.factura ||
      (/^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(cliente.rfc) &&
        cliente.razon &&
        /^\d{5}$/.test(cliente.cpfiscal)));
  if (!restoOk) return { error: "Faltan datos de entrega o son incorrectos" };
  return { cliente };
}

// The postal code must exist and belong to the chosen state.
// Returns Syscom's state code (estado_sat, e.g. "CHIH"), needed for the order.
async function revisarCP(cliente) {
  const info = await buscarCP(cliente.cp);
  if (!info) return { error: "El código postal no existe" };

  const equivalentes = { "DISTRITO FEDERAL": "CIUDAD DE MEXICO", "MEXICO": "ESTADO DE MEXICO" };
  const delCP = equivalentes[norm(info.estado)] || norm(info.estado);
  const elegido = norm(cliente.estado);
  if (!delCP.startsWith(elegido) && !elegido.startsWith(delCP)) {
    return { error: "El estado no coincide con el código postal" };
  }

  const estadoSat = info.syscom_estado && info.syscom_estado.estado_sat;
  if (!estadoSat) return { error: "No se pudo validar el código postal, intenta de nuevo" };
  return { estadoSat: String(estadoSat).slice(0, 4) };
}

// ----- Syscom: quote and order -----
async function syscomPost(ruta, cuerpo) {
  const r = await fetch(`${SYSCOM_API}${ruta}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${SYSCOM_TOKEN}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  let data = texto;
  try {
    data = JSON.parse(texto);
  } catch (e) {
    // keep the plain text
  }
  return { ok: r.ok, status: r.status, data };
}

// Syscom answers 200 OK even when it rejects ({ "error": "..." }), so check both
function errorSyscom(s) {
  const d = s.data && typeof s.data === "object" ? s.data : {};
  if (s.ok && !d.error) return null;
  let msg = d.error || d.message || (typeof s.data === "string" ? s.data.slice(0, 200) : "");
  if (Array.isArray(d.detalles) && d.detalles.length) msg += " " + JSON.stringify(d.detalles);
  return {
    status: s.status,
    codigo: d.error_code || null,
    mensaje: String(msg || `Syscom respondió ${s.status}`).slice(0, 500),
  };
}

// removes accents but keeps upper/lower case ("Zúñiga" -> "Zuniga")
const sinAcentoMayus = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// "generar pedido" body, exactly as documented by Syscom
function cuerpoSyscom({ lineas, cliente, estadoSat, fletera, referencia, real }) {
  const cuerpo = {
    tipo_entrega: "domicilio",
    direccion: {
      // without accents: Syscom's system turns "Zúñiga" into "Z&Uacute;&Ntilde;iga" on the shipping label
      atencion_a: sinAcentoMayus(cliente.nombre).slice(0, 120),
      calle: sinAcentoMayus(cliente.calle).slice(0, 100),
      num_ext: sinAcentoMayus(cliente.numero).slice(0, 20),
      colonia: sinAcentoMayus(cliente.colonia).slice(0, 100),
      ciudad: sinAcentoMayus(cliente.ciudad).slice(0, 100),
      estado: estadoSat,
      pais: "MEX",
      codigo_postal: cliente.cp,
      telefono: cliente.telefono.replace(/\D/g, "").slice(-10),
    },
    fletera,
    moneda: "mxn",
    uso_cfdi: SYSCOM_CFDI,
    metodo_pago: SYSCOM_METODO_PAGO,
    productos: lineas.map((l) => ({
      id: Number(l.producto_id),
      cantidad: l.cantidad,
      tipo: "nuevo",
    })),
  };
  if (referencia) cuerpo.orden_compra = referencia;
  if (real) cuerpo.ordenar = true; // creates the real order and reserves stock
  else cuerpo.testmode = true;     // only quotes, nothing is created
  return cuerpo;
}

// Finds the shipping cost in Syscom's quote.
// If Syscom uses a different name, set ENVIO_CAMPO to its path (e.g. "totales.flete").
function extraerEnvio(data) {
  if (process.env.ENVIO_CAMPO) {
    const v = process.env.ENVIO_CAMPO.split(".").reduce((o, k) => (o == null ? o : o[k]), data);
    const n = parseFloat(v);
    return isNaN(n) ? null : n;
  }
  const hallados = [];
  (function buscar(o, ruta) {
    if (!o || typeof o !== "object") return;
    for (const [k, v] of Object.entries(o)) {
      const r = ruta ? `${ruta}.${k}` : k;
      if (Array.isArray(v)) continue; // product lists: skip per-product values
      if (v && typeof v === "object") buscar(v, r);
      else if (/flete|envio/i.test(k) && v !== "" && v !== null && typeof v !== "boolean" && !isNaN(Number(v))) {
        hallados.push({ ruta: r, valor: Number(v) });
      }
    }
  })(data, "");
  if (!hallados.length) return null;
  // the most "total" one: prefer names with "total", then the shortest path
  hallados.sort(
    (a, b) =>
      (/total/i.test(b.ruta) ? 1 : 0) - (/total/i.test(a.ruta) ? 1 : 0) ||
      a.ruta.split(".").length - b.ruta.split(".").length
  );
  return hallados[0].valor;
}

function buscarValor(o, clave) {
  if (!o || typeof o !== "object") return null;
  if (o[clave] != null) return o[clave];
  for (const v of Object.values(o)) {
    const r = buscarValor(v, clave);
    if (r != null) return r;
  }
  return null;
}

const cacheCotizaciones = new Map(); // same cart + address for 10 minutes -> same quote
let ultimaCotizacion = null;

// Asks Syscom for the shipping cost, trying each fletera until one covers the CP
async function cotizarEnvio(lineas, cliente, estadoSat) {
  if (!SYSCOM_TOKEN || !SYSCOM_FLETERAS.length) {
    return { error: "El envío no está disponible en este momento" };
  }
  const clave = JSON.stringify([
    lineas.map((l) => [l.producto_id, l.cantidad]),
    cliente.cp, cliente.calle, cliente.numero, cliente.colonia, cliente.ciudad, estadoSat,
  ]);
  const guardada = cacheCotizaciones.get(clave);
  if (guardada && Date.now() - guardada.t < 10 * 60000) return guardada.r;

  let ultimoError = null;
  for (const fletera of SYSCOM_FLETERAS) {
    const s = await syscomPost(
      "/carrito/generar",
      cuerpoSyscom({ lineas, cliente, estadoSat, fletera, real: false })
    );
    const err = errorSyscom(s);

    // keep the last answer so you can check the field names (also at /admin/ultima-cotizacion)
    ultimaCotizacion = { fecha: new Date().toISOString(), fletera, status: s.status, respuesta: s.data };
    try {
      fs.writeFileSync(path.join(CARPETA_PEDIDOS, "ultima-cotizacion-syscom.json"), JSON.stringify(ultimaCotizacion, null, 2));
    } catch (e) {
      console.error("No se pudo guardar ultima-cotizacion-syscom.json:", e.message);
    }
    if (s.data && s.data.totales) console.log(`Cotización Syscom (${fletera}):`, JSON.stringify(s.data.totales));

    if (err) {
      ultimoError = err;
      console.error(`Cotización Syscom con ${fletera}: ${err.status} ${err.mensaje}`);
      // no coverage for this CP or address problem with this fletera: try the next one
      if (err.status === 422 || String(err.codigo) === "9015") continue;
      break;
    }

    const costo = extraerEnvio(s.data);
    if (costo == null) {
      console.error(
        "No encontré el costo de envío en la respuesta de Syscom. Revisa ultima-cotizacion-syscom.json y pon su ruta en ENVIO_CAMPO."
      );
      return { error: "No se pudo calcular el envío" };
    }
    const t = (s.data && s.data.totales) || {};
    const r = {
      fletera,
      envio: redondear(costo * (ENVIO_SIN_IVA ? 1 + IVA : 1)),
      // what Syscom will charge you (products + shipping, with IVA), for the price check
      costoSyscom: parseFloat(t.total) || null,
      costoLineas: (Array.isArray(s.data && s.data.productos) ? s.data.productos : []).map((x) => ({
        id: String(x.id),
        modelo: x.modelo,
        cantidad: Number(x.cantidad) || 0,
        precio_unitario: parseFloat(x.precio_unitario) || 0,
      })),
    };
    cacheCotizaciones.set(clave, { t: Date.now(), r });
    return r;
  }

  if (ultimoError && (ultimoError.status === 422 || String(ultimoError.codigo) === "9015")) {
    return { error: "No hay envío disponible a tu dirección. Revisa tu código postal y colonia." };
  }
  if (ultimoError && /existencia/i.test(ultimoError.mensaje)) {
    return { error: "Uno de los productos ya no tiene existencia suficiente" };
  }
  return { error: "No se pudo calcular el envío, intenta de nuevo" };
}

// =========================================================
// Product search, featured products and stock per branch
// =========================================================
function sinAcento(t) {
  return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}


function construirIndice() {
  indice = [];
  for (const p of productos.values()) {
    indice.push({
      p,
      texto: sinAcento([p.titulo, p.marca, p.modelo].join(" ")),
      modelo: sinAcento(p.modelo),
    });
  }

  // search engine: titles, brands, models and category names
  motor = crearMotorBusqueda(
    indice.map((x) => x.p),
    (p) => ({
      titulo: p.titulo,
      marca: p.marca,
      modelo: p.modelo,
      categorias: (Array.isArray(p.categorias) ? p.categorias : []).map((c) => c && c.nombre).filter(Boolean),
      existencia: p.total_existencia,
      precio: !isNaN(precioBaseUSD(p).usd),
      foto: !!p.img_portada,
    })
  );
  periodoDestacados = -1; // pick the featured products again with the new catalog
  enExistencia = { periodo: -1, lista: [] };
}

// ----- Featured products: a new set every 30 minutes -----
const MINUTOS_POR_ROTACION = 30; // carousel and home products: a new random set every 30 minutes

// the same "random" order for everyone during the same 30 minutes
function mezclar(lista, semilla) {
  let a = semilla >>> 0;
  const azar = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const copia = lista.slice();
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
}

function elegirDestacados() {
  const periodo = Math.floor(Date.now() / (MINUTOS_POR_ROTACION * 60000));
  if (periodo === periodoDestacados && destacados.length) return destacados;
  periodoDestacados = periodo;

  // good candidates: in stock, with photo and price
  const candidatos = indice
    .map((x) => x.p)
    .filter((p) => (Number(p.total_existencia) || 0) >= 5 && p.img_portada && !isNaN(precioBaseUSD(p).usd));

  // one per brand first, so the ring looks varied
  const elegidos = [];
  const marcas = new Set();
  const mezclados = mezclar(candidatos, periodo);
  for (const p of mezclados) {
    if (elegidos.length >= 10) break;
    if (marcas.has(p.marca)) continue;
    marcas.add(p.marca);
    elegidos.push(p);
  }
  for (const p of mezclados) {
    if (elegidos.length >= 10) break;
    if (!elegidos.includes(p)) elegidos.push(p);
  }
  destacados = elegidos;
  return destacados;
}

// only what the page needs (keeps answers small)
const paraPagina = (p) => ({
  producto_id: p.producto_id,
  titulo: p.titulo,
  marca: p.marca,
  modelo: p.modelo,
  img_portada: p.img_portada,
  precios: p.precios,
  total_existencia: p.total_existencia,
});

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

app.get("/buscar", (req, res) => {
  if (demasiadas(req, "buscar", 90)) return res.status(429).json({ error: "Demasiadas consultas" });
  if (!catalogoListo || !motor) return res.status(503).json({ error: "Tienda iniciando, intenta en un minuto" });

  const q = limpio(req.query.q, 80);
  const limite = Math.min(Math.max(parseInt(req.query.limit, 10) || 240, 1), 240);
  const r = motor.buscar(q);

  // category path of a product, level 1 first (for "Subcategorías relevantes")
  const rutas = (p) => {
    const cs = (Array.isArray(p.categorias) ? p.categorias : [])
      .filter((c) => c && c.id)
      .map((c) => ({ id: String(c.id), nombre: limpio(c.nombre, 80), nivel: Number(c.nivel) || 0 }))
      .sort((a, b) => a.nivel - b.nivel);
    return cs.length ? [cs] : [];
  };

  res.json({
    total: r.total,
    productos: r.resultados.slice(0, limite).map((e) => paraPagina(e.p)),
    categorias: mbCategoriasTop(r.resultados, rutas),
    corregido: r.corregido,
    sugerencia: null,
  });
});

app.get("/destacados", (req, res) => {
  if (!catalogoListo) return res.status(503).json({ error: "Tienda iniciando" });
  res.json({ productos: elegirDestacados().map(paraPagina) });
});

// Syscom branch -> state (to show "Ciudad · Estado")
const ESTADO_SUCURSAL = [
  ["aguascalientes", "Aguascalientes"], ["cancun", "Quintana Roo"], ["juarez", "Chihuahua"],
  ["chihuahua", "Chihuahua"], ["culiacan", "Sinaloa"], ["guadalajara", "Jalisco"],
  ["hermosillo", "Sonora"], ["la paz", "Baja California Sur"], ["leon", "Guanajuato"],
  ["merida", "Yucatán"], ["mexico", "CDMX / Edo. Méx."], ["monterrey", "Nuevo León"],
  ["oaxaca", "Oaxaca"], ["puebla", "Puebla"], ["queretaro", "Querétaro"], ["tijuana", "Baja California"],
  ["mexicali", "Baja California"], ["veracruz", "Veracruz"], ["villahermosa", "Tabasco"],
  ["torreon", "Coahuila"], ["saltillo", "Coahuila"], ["san luis", "San Luis Potosí"],
  ["tuxtla", "Chiapas"], ["morelia", "Michoacán"], ["toluca", "Estado de México"],
  ["durango", "Durango"], ["zacatecas", "Zacatecas"], ["tampico", "Tamaulipas"],
  ["reynosa", "Tamaulipas"], ["obregon", "Sonora"], ["mazatlan", "Sinaloa"], ["acapulco", "Guerrero"],
  ["pachuca", "Hidalgo"], ["cuernavaca", "Morelos"], ["tepic", "Nayarit"], ["colima", "Colima"],
  ["campeche", "Campeche"], ["chetumal", "Quintana Roo"], ["tlaxcala", "Tlaxcala"], ["xalapa", "Veracruz"],
  ["tepotzotlan", "Estado de México"], ["cdmx", "CDMX / Edo. Méx."], ["matriz", "Chihuahua"],
];
function estadoDeSucursal(nombre) {
  const n = sinAcento(nombre).replace(/[_-]+/g, " ");
  const hallado = ESTADO_SUCURSAL.find(([clave]) => n.includes(clave));
  return hallado ? hallado[1] : "";
}

const numero = (v) => {
  const n = parseFloat(v);
  return isNaN(n) ? 0 : n;
};
const bonito = (t) =>
  String(t || "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

// common branch names written with their accents
const ACENTOS = {
  cancun: "Cancún", juarez: "Juárez", leon: "León", merida: "Mérida", queretaro: "Querétaro",
  culiacan: "Culiacán", torreon: "Torreón", mexico: "México", obregon: "Obregón", mazatlan: "Mazatlán",
  potosi: "Potosí", cd: "Cd.", tuxtla: "Tuxtla", gutierrez: "Gutiérrez", leon_: "León",
};
const conAcentos = (t) =>
  String(t || "").replace(/\p{L}+/gu, (w) => ACENTOS[sinAcento(w)] || w);

// Syscom's existencia.detalle -> [{ sucursal, estado, nuevo, transito, caja_abierta }]
// Written to accept the shapes Syscom uses (list of rows, or an object per warehouse).
// Syscom's branch keys -> the names Syscom shows on its site
const NOMBRE_SUCURSAL = {
  chihuahua: "Matriz Chihuahua", chihuahua_cedi: "Chihuahua Norte", mexico: "México Norte", mexico_sur: "México Sureste",
  mexico_sureste: "México Sureste", mexico_norte: "México Norte", cd_juarez: "Cd. Juárez", juarez: "Cd. Juárez",
  monterrey_centro: "Monterrey Centro", san_luis_potosi: "San Luis Potosí", la_paz: "La Paz", tepotzotlan: "Tepotzotlán",
};
const nombreSucursal = (k) => NOMBRE_SUCURSAL[sinAcento(String(k)).toLowerCase().trim().replace(/[\s-]+/g, "_")] || conAcentos(bonito(k));

// keys of Syscom's existencia object that are NOT branches
const NO_SUCURSAL = /^(nuevo|total|asterisco|usado|caja_abierta|transito|en_transito|reservado|apartado|disponible|detalle|a|b|c|d)$/i;
const pareceSucursal = (k) => !NO_SUCURSAL.test(k) && (!!estadoDeSucursal(k) || /^(cd|matriz|monterrey|mexico)/i.test(sinAcento(k)));
function sucursalesDe(existencia, producto) {
  let det = existencia && existencia.detalle;
  // Syscom may send the branches in another field, or directly inside "existencia"
  if (!det || (typeof det === "object" && !Object.keys(det).length)) {
    const p = producto || {};
    det = p.inventario || p.inventarios || p.existencias || p.almacenes || p.sucursales || null;
    if (!det && existencia && typeof existencia === "object") {
      const directas = Object.entries(existencia).filter(([k]) => pareceSucursal(k));
      if (directas.length) det = Object.fromEntries(directas);
    }
  }
  // Real Syscom shape: detalle = { nuevo: { puebla: 7, monterrey: 40, ... }, (transito / caja abierta the same way) }
  // -> turn it into one entry per branch: { puebla: { nuevo: 7, transito: 0, caja_abierta: 0 }, ... }
  if (det && !Array.isArray(det) && typeof det === "object" &&
      Object.entries(det).some(([k, v]) => /^(nuevo|transito|en_transito|caja_abierta|asterisco|usado)$/i.test(k) && v && typeof v === "object")) {
    const porSucursal = new Map();
    for (const [tipo, lista] of Object.entries(det)) {
      if (!lista || typeof lista !== "object") continue;
      const campo = /transito/i.test(tipo) ? "transito" : /^nuevo$/i.test(tipo) ? "nuevo" : "caja_abierta";
      for (const [suc, v] of Object.entries(lista)) {
        const cant = v && typeof v === "object" ? Object.values(v).reduce((t, x) => t + numero(x), 0) : numero(v);
        const fila = porSucursal.get(suc) || { nuevo: 0, transito: 0, caja_abierta: 0 };
        fila[campo] += cant;
        porSucursal.set(suc, fila);
      }
    }
    det = Object.fromEntries(porSucursal);
  }
  const filas = [];
  const agregar = (nombre, info) => {
    if (!nombre) return;
    let nuevo = 0, transito = 0, caja = 0;
    if (typeof info === "number" || typeof info === "string") nuevo = numero(info);
    else if (info && typeof info === "object") {
      nuevo = numero(info.nuevo ?? info.existencia ?? info.cantidad ?? info.stock ?? info.total);
      transito = numero(info.transito ?? info.en_transito ?? info.transito_nuevo);
      for (const k of ["a", "b", "c", "caja_abierta", "asterisco"]) {
        const v = info[k];
        caja += v && typeof v === "object" ? Object.values(v).reduce((s, x) => s + numero(x), 0) : numero(v);
      }
    }
    filas.push({ sucursal: nombreSucursal(nombre), estado: estadoDeSucursal(nombre), nuevo, transito, caja_abierta: caja });
  };

  if (Array.isArray(det)) {
    for (const f of det) {
      if (!f || typeof f !== "object") continue;
      agregar(f.sucursal || f.almacen || f.nombre || f.ubicacion || f.key, f);
    }
  } else if (det && typeof det === "object") {
    for (const [nombre, info] of Object.entries(det)) agregar(nombre, info);
  }

  // join rows of the same branch
  const juntas = new Map();
  for (const f of filas) {
    const prev = juntas.get(f.sucursal);
    if (!prev) juntas.set(f.sucursal, f);
    else {
      prev.nuevo += f.nuevo;
      prev.transito += f.transito;
      prev.caja_abierta += f.caja_abierta;
    }
  }
  // every branch, including the ones with 0, in alphabetical order
  return Array.from(juntas.values()).sort((a, b) => a.sucursal.localeCompare(b.sucursal, "es"));
}

const cacheExistencias = new Map(); // 10 minutes per product

app.get("/existencias/:id", async (req, res) => {
  if (demasiadas(req, "existencias", 30)) return res.status(429).json({ error: "Demasiadas consultas" });
  const id = String(req.params.id || "");
  if (!/^\d{1,10}$/.test(id) || !productos.has(id)) {
    return res.status(404).json({ error: "Este producto no está en el catálogo del servidor (reinicia el servidor si acabas de actualizar el catálogo)." });
  }
  if (!SYSCOM_TOKEN) return res.status(503).json({ error: "Falta SYSCOM_TOKEN en el servidor." });

  const guardada = cacheExistencias.get(id);
  if (guardada && Date.now() - guardada.t < 10 * 60000) return res.json(guardada.d);

  try {
    const d = await syscomGet(`/productos/${id}?inventarios=true`);
    try {
      fs.writeFileSync(
        path.join(CARPETA_PEDIDOS, "ultima-existencia-syscom.json"),
        JSON.stringify({ fecha: new Date().toISOString(), id, existencia: d.existencia, total: d.total_existencia }, null, 2)
      );
    } catch (e) {
      // not important
    }
    const sucursales = sucursalesDe(d.existencia, d);
    const total = numero(d.total_existencia) || sucursales.reduce((s, f) => s + f.nuevo, 0);
    const salida = { id, total, sucursales };
    cacheExistencias.set(id, { t: Date.now(), d: salida });
    res.json(salida);
  } catch (e) {
    console.error("Existencias Syscom:", e.message);
    const codigo = (String(e.message).match(/Syscom (\d{3})/) || [])[1];
    const motivo =
      codigo === "401" ? "el token de Syscom expiró o no es válido" :
      codigo === "403" ? "tu token de Syscom no tiene permiso para consultar productos" :
      codigo === "404" ? "Syscom ya no tiene este producto disponible" :
      codigo === "429" ? "demasiadas consultas a Syscom, espera un minuto" :
      codigo ? `Syscom respondió ${codigo}` : "no hubo conexión con Syscom";
    res.status(502).json({ error: `No se pudo consultar el desglose: ${motivo}.` });
  }
});


// =========================================================
// Product page: catalog price + Syscom's full details (photos, specs, datasheets)
//   GET /producto/:id   (cached 6 h; if Syscom doesn't answer, the catalog data is sent)
// =========================================================
const cacheDetalle = new Map();
// Syscom's description comes as HTML: keep only the text, one paragraph per line
function textoPlano(html) {
  return String(html || "")
    .replace(/<\s*(br|\/p|\/li|\/div|\/h\d|\/tr)\s*\/?>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 40);
}
const urlSegura = (u) => (/^https:\/\/[^\s"'<>]+$/i.test(String(u || "")) ? String(u) : "");

app.get("/producto/:id", async (req, res) => {
  if (demasiadas(req, "producto", 40)) return res.status(429).json({ error: "Demasiadas consultas" });
  const id = String(req.params.id || "");
  const base = /^\d{1,10}$/.test(id) ? productos.get(id) : null;
  if (!base) return res.status(404).json({ error: "Producto no encontrado" });
  const salida = { ...paraPagina(base), categorias: (base.categorias || []).map((c) => ({ id: String(c.id), nombre: c.nombre, nivel: c.nivel })), detalle: null };

  const g = cacheDetalle.get(id);
  if (g && Date.now() - g.t < 6 * 3600000) return res.json({ ...salida, detalle: g.d });
  if (!SYSCOM_TOKEN) return res.json(salida);
  try {
    const d = await syscomGet(`/productos/${id}`);
    const imagenes = (Array.isArray(d.imagenes) ? d.imagenes : [])
      .slice()
      .sort((a, b) => (Number(a.orden) || 0) - (Number(b.orden) || 0))
      .map((x) => urlSegura(x && (x.imagen || x.url)))
      .filter(Boolean);
    const detalle = {
      imagenes: Array.from(new Set([urlSegura(d.img_portada || base.img_portada), ...imagenes].filter(Boolean))).slice(0, 12),
      caracteristicas: (Array.isArray(d.caracteristicas) ? d.caracteristicas : []).map((c) => String(c).replace(/<[^>]+>/g, "").trim()).filter(Boolean).slice(0, 30),
      descripcion: textoPlano(d.descripcion),
      recursos: (Array.isArray(d.recursos) ? d.recursos : [])
        .map((r) => ({ nombre: String((r && (r.recurso || r.nombre)) || "Documento").slice(0, 80), url: urlSegura(r && (r.path || r.url)) }))
        .filter((r) => r.url)
        .slice(0, 8),
      peso: d.peso || null,
      marca_logo: urlSegura(d.marca_logo),
    };
    cacheDetalle.set(id, { t: Date.now(), d: detalle });
    if (cacheDetalle.size > 800) cacheDetalle.delete(cacheDetalle.keys().next().value);
    res.json({ ...salida, detalle });
  } catch (e) {
    console.error("Detalle Syscom:", id, e.message);
    res.json(salida); // the page still works with the catalog data
  }
});

// Stock per branch for many products at once (one Syscom call for the whole page)
// GET /existencias-lote?ids=1,2,3   ->  { "1": { total, sucursales: [...] }, ... }
// Admin: see exactly what Syscom sends for one product's stock (to check the branch breakdown)
//   https://api.solutelecom.mx/admin/existencia-cruda/227541?clave=ADMIN_KEY
app.get("/admin/existencia-cruda/:id", async (req, res) => {
  if (!esAdmin(req)) return res.sendStatus(403);
  const id = String(req.params.id || "");
  if (!/^\d{1,10}$/.test(id)) return res.status(400).json({ error: "id inválido" });
  try {
    const d = await syscomGet(`/productos/${id}?inventarios=true`);
    const p = Array.isArray(d) ? d[0] : d;
    const extra = {};
    for (const [k, v] of Object.entries(p || {})) {
      if (/exist|invent|almac|sucurs|stock|precio/i.test(k)) extra[k] = v;
    }
    res.json({ campos_del_producto: Object.keys(p || {}), stock: extra, sucursales_leidas: sucursalesDe(p && p.existencia, p) });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

app.get("/existencias-lote", async (req, res) => {
  if (demasiadas(req, "existencias-lote", 40)) return res.status(429).json({ error: "Demasiadas consultas" });
  if (!SYSCOM_TOKEN) return res.status(503).json({ error: "Falta SYSCOM_TOKEN en el servidor." });

  const ids = Array.from(
    new Set(String(req.query.ids || "").split(",").map((x) => x.trim()).filter((x) => /^\d{1,10}$/.test(x) && productos.has(x)))
  ).slice(0, 60);
  const salida = {};
  const faltan = [];
  for (const id of ids) {
    const g = cacheExistencias.get(id);
    if (g && Date.now() - g.t < 10 * 60000) salida[id] = g.d;
    else faltan.push(id);
  }

  if (faltan.length) {
    try {
      let d = await syscomGet(`/productos/${faltan.join(",")}?inventarios=true`);
      if (!Array.isArray(d)) d = [d];
      for (const p of d) {
        const id = String(p && p.producto_id);
        if (!faltan.includes(id)) continue;
        const sucursales = sucursalesDe(p.existencia, p);
        const total = numero(p.total_existencia) || sucursales.reduce((s, f) => s + f.nuevo, 0);
        const info = { id, total, sucursales };
        cacheExistencias.set(id, { t: Date.now(), d: info });
        salida[id] = info;
      }
    } catch (e) {
      console.error("Existencias (lote) Syscom:", e.message);
      if (!Object.keys(salida).length) return res.status(502).json({ error: "No se pudo consultar el inventario" });
    }
  }
  res.json(salida);
});

// "Va bien con…": complementary products for one product
// Each rule: if the product's title matches "si", suggest products that match each "sugerir" pattern.
const COMPLEMENTOS = [
  { si: /\b(camara|bala|domo|turret|ptz|eyeball)\b/, sugerir: [/\b(nvr|dvr|xvr)\b/, /disco duro|\bhdd\b/, /fuente de (poder|alimentacion)/, /\bbalun|transceptor/, /cable utp|bobina/, /switch poe/] },
  { si: /\b(nvr|dvr|xvr)\b/, sugerir: [/\b(camara|bala|domo|turret)\b/, /disco duro|\bhdd\b/, /switch poe/, /cable utp|bobina/, /monitor/] },
  { si: /\bswitch\b/, sugerir: [/cable utp|bobina/, /conector rj45|plug rj45/, /patch cord/, /gabinete|rack/, /access point|punto de acceso/] },
  { si: /access point|punto de acceso/, sugerir: [/switch poe/, /inyector poe/, /cable utp|bobina/, /conector rj45|plug rj45/] },
  { si: /cable utp|bobina/, sugerir: [/conector rj45|plug rj45/, /pinza|ponchadora/, /\bjack\b/, /patch panel/, /probador|tester/] },
  { si: /fibra optica|fibra/, sugerir: [/conector|fast connector/, /cleaver|cortadora/, /distribuidor|odf/, /jumper|patch cord/, /fusionadora/] },
  { si: /panel de alarma|alarma/, sugerir: [/sensor|detector/, /contacto magnetico/, /sirena/, /teclado/, /bateria/] },
  { si: /control de acceso|lectora|cerradura/, sugerir: [/cerradura|electroiman/, /boton de salida/, /fuente de (poder|alimentacion)/, /tarjeta|tag/] },
];

function mejorPara(patron, excluir, marca) {
  let mejor = null;
  let puntos = -1;
  for (const x of indice) {
    const p = x.p;
    if (excluir.has(String(p.producto_id))) continue;
    if (!patron.test(x.texto)) continue;
    const stock = Number(p.total_existencia) || 0;
    if (stock <= 0 || !p.img_portada || isNaN(precioBaseUSD(p).usd)) continue;
    const pts = (p.marca === marca ? 1000 : 0) + Math.min(stock, 999);
    if (pts > puntos) {
      puntos = pts;
      mejor = p;
    }
  }
  return mejor;
}

const cacheRelacionados = new Map();
app.get("/relacionados/:id", (req, res) => {
  if (!catalogoListo) return res.status(503).json({ error: "Tienda iniciando" });
  const id = String(req.params.id || "");
  const p = productos.get(id);
  if (!p) return res.status(404).json({ error: "Producto no encontrado" });
  if (cacheRelacionados.has(id)) return res.json(cacheRelacionados.get(id));

  const texto = sinAcento([p.titulo, p.modelo].join(" "));
  const excluir = new Set([id]);
  const lista = [];
  const regla = COMPLEMENTOS.find((r) => r.si.test(texto));
  for (const patron of (regla && regla.sugerir) || []) {
    const q = mejorPara(patron, excluir, p.marca);
    if (q) {
      lista.push(q);
      excluir.add(String(q.producto_id));
    }
    if (lista.length >= 6) break;
  }
  // fill with similar products of the same brand
  if (lista.length < 4) {
    const primera = (texto.match(/[a-z]{4,}/) || [""])[0];
    for (const x of indice) {
      if (lista.length >= 6) break;
      const q = x.p;
      if (excluir.has(String(q.producto_id)) || q.marca !== p.marca || !x.texto.includes(primera)) continue;
      if ((Number(q.total_existencia) || 0) <= 0 || !q.img_portada) continue;
      lista.push(q);
      excluir.add(String(q.producto_id));
    }
  }
  const salida = { productos: lista.map(paraPagina) };
  if (cacheRelacionados.size > 5000) cacheRelacionados.clear();
  cacheRelacionados.set(id, salida);
  res.json(salida);
});

// In-stock products for the home page, a different mix every 30 minutes
// GET /en-existencia?pagina=1  ->  { total, paginas, productos }
app.get("/en-existencia", (req, res) => {
  if (!catalogoListo) return res.status(503).json({ error: "Tienda iniciando" });
  const POR_PAGINA = 12;
  const periodo = Math.floor(Date.now() / (MINUTOS_POR_ROTACION * 60000));
  if (!enExistencia.lista.length || enExistencia.periodo !== periodo) {
    const buenos = indice
      .map((x) => x.p)
      .filter((p) => (Number(p.total_existencia) || 0) >= 5 && p.img_portada && !isNaN(precioBaseUSD(p).usd));
    enExistencia = { periodo, lista: mezclar(buenos, periodo + 7919) };
  }
  const total = enExistencia.lista.length;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const pagina = Math.min(Math.max(parseInt(req.query.pagina, 10) || 1, 1), paginas);
  res.json({
    total,
    paginas,
    pagina,
    productos: enExistencia.lista.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA).map(paraPagina),
  });
});

// ----- Shipping quote for the checkout page -----
app.post("/cotizar-envio", async (req, res) => {
  if (!catalogoListo) return res.status(503).json({ error: "Tienda iniciando, intenta en un minuto" });
  if (demasiadas(req, "cotizar", 20)) return res.status(429).json({ error: "Demasiadas consultas" });
  const cuerpo = req.body || {};

  const c = revisarCarrito(cuerpo.items);
  if (c.error) return res.status(400).json({ error: c.error });
  const k = revisarCliente(cuerpo.cliente, true);
  if (k.error) return res.status(400).json({ error: k.error });
  const e = await revisarCP(k.cliente);
  if (e.error) return res.status(400).json({ error: e.error });

  const q = await cotizarEnvio(c.lineas, k.cliente, e.estadoSat);
  if (q.error) return res.status(400).json({ error: q.error });
  res.json({ envio: q.envio, entrega: estimarEntrega(new Date(), q.fletera) });
});

// ----- Payment -----
app.post("/crear-pago", async (req, res) => {
  if (!catalogoListo) return res.status(503).json({ error: "Tienda iniciando, intenta en un minuto" });
  if (demasiadas(req, "pago", 10)) return res.status(429).json({ error: "Demasiadas consultas" });
  const cuerpo = req.body || {};
  const lista = Array.isArray(cuerpo.items)
    ? cuerpo.items
    : [{ producto_id: cuerpo.producto_id, cantidad: cuerpo.cantidad }];

  const c = revisarCarrito(lista);
  if (c.error) return res.status(400).json({ error: c.error });
  const k = revisarCliente(cuerpo.cliente);
  if (k.error) return res.status(400).json({ error: k.error });
  const e = await revisarCP(k.cliente);
  if (e.error) return res.status(400).json({ error: e.error });

  // Shipping is quoted with Syscom HERE too, so the customer pays exactly what Syscom will charge
  const q = await cotizarEnvio(c.lineas, k.cliente, e.estadoSat);
  if (q.error) return res.status(400).json({ error: q.error });

  // PRICE SAFETY CHECK: never sell below what Syscom charges today (+ room for the Mercado Pago fee)
  const precio = revisarMargen(c.lineas, q);
  if (precio.error) return res.status(409).json({ error: precio.error, precio_cambio: true });

  const itemsMP = c.lineas.map((l) => ({
    title: l.titulo,
    unit_price: l.precio_unitario.toFixed(2),
    quantity: l.cantidad,
  }));
  if (q.envio > 0) {
    itemsMP.push({ title: "Envío a domicilio", unit_price: q.envio.toFixed(2), quantity: 1 });
  }
  const centavos = itemsMP.reduce(
    (s, i) => s + Math.round(parseFloat(i.unit_price) * 100) * i.quantity,
    0
  );

  const referencia = `web-${Date.now()}`;
  const orden = {
    type: "online",
    processing_mode: "manual",
    total_amount: (centavos / 100).toFixed(2),
    external_reference: referencia,
    items: itemsMP,
    config: {
      online: {
        success_url: `${SITE}/index.html?pago=exitoso&pedido=${referencia}`,
        failure_url: `${SITE}/index.html?pago=fallido&pedido=${referencia}`,
        pending_url: `${SITE}/index.html?pago=pendiente&pedido=${referencia}`,
      },
    },
  };

  // Save the order BEFORE creating the payment, so it is never lost
  const pedido = {
    referencia,
    fecha: new Date().toISOString(),
    estado: "pago iniciado",
    total: orden.total_amount,
    envio: q.envio,
    fletera: q.fletera,
    estado_sat: e.estadoSat,
    productos: c.lineas,
    cliente: k.cliente,
  };
  const cuenta = await usuarioDeToken(req);
  if (cuenta) pedido.uid = cuenta.uid;
  const archivoPedido = path.join(CARPETA_PEDIDOS, `${referencia}.json`);
  try {
    guardarPedido(archivoPedido, pedido);
    console.log("Pedido guardado:", referencia);
  } catch (err) {
    console.error("No se pudo guardar el pedido:", err.message);
    return res.status(500).json({ error: "Error del servidor" });
  }

  try {
    const r = await fetch(`${MP_API}/v1/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${TOKEN}`,
        "X-Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify(orden),
    });
    const texto = await r.text();
    let data = {};
    try {
      data = JSON.parse(texto);
    } catch (err) {
      // empty or not JSON
    }

    if (!r.ok || !data.checkout_url) {
      console.error("Mercado Pago respondió:", r.status, texto.slice(0, 300));
      return res.status(502).json({ error: "No se pudo crear el pago" });
    }

    try {
      guardarPedido(archivoPedido, { ...pedido, mp_order_id: data.id });
    } catch (err) {
      // the order was already saved before
    }
    res.json({ id: data.id, init_point: data.checkout_url });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: "Error del servidor" });
  }
});

// =========================================================
// After the payment: Mercado Pago notifies us -> we order from Syscom
// =========================================================
function leerPedido(referencia) {
  if (!/^web-\d+$/.test(referencia || "")) return null; // only our own file names
  const archivo = path.join(CARPETA_PEDIDOS, `${referencia}.json`);
  try {
    return { archivo, pedido: JSON.parse(fs.readFileSync(archivo, "utf8")) };
  } catch (e) {
    return null;
  }
}

function guardarPedido(archivo, pedido) {
  fs.writeFileSync(archivo, JSON.stringify(pedido, null, 2));
}

// Checks that the notification really comes from Mercado Pago (if the secret is set)
function firmaValida(req, dataId) {
  if (!MP_WEBHOOK_SECRET) return true;
  const firma = String(req.get("x-signature") || "");
  const requestId = String(req.get("x-request-id") || "");
  const partes = Object.fromEntries(firma.split(",").map((p) => p.split("=").map((x) => x.trim())));
  if (!partes.ts || !partes.v1) return false;
  const manifiesto = `id:${String(dataId).toLowerCase()};request-id:${requestId};ts:${partes.ts};`;
  const esperada = createHmac("sha256", MP_WEBHOOK_SECRET).update(manifiesto).digest("hex");
  try {
    return timingSafeEqual(Buffer.from(esperada), Buffer.from(partes.v1));
  } catch (e) {
    return false;
  }
}

const enProceso = new Set(); // stops two notifications ordering the same thing twice

// ----- Customer invoice (CFDI 4.0) with Facturapi -----
// FACTURAPI_KEY: your secret key from facturapi.io (sk_test_... for tests, sk_live_... for real invoices)
const FACTURAPI_KEY = (process.env.FACTURAPI_KEY || "").trim();
const FACTURAPI_API = process.env.FACTURAPI_API || "https://www.facturapi.io/v2";
// SAT product code used when Syscom's data has none (ask your accountant for the best one)
const FACTURA_CLAVE_DEFAULT = process.env.FACTURA_CLAVE_DEFAULT || "01010101";
console.log(`Facturación automática: ${FACTURAPI_KEY ? (FACTURAPI_KEY.startsWith("sk_test") ? "PRUEBA" : "ACTIVA") : "apagada (falta FACTURAPI_KEY)"}`);

// how the customer paid, in SAT codes (forma de pago)
function formaPagoSAT(mp) {
  const pagos = (mp.transactions && mp.transactions.payments) || [];
  const tipo = String((pagos[0] && pagos[0].payment_method && pagos[0].payment_method.type) || "");
  return (
    { credit_card: "04", debit_card: "28", bank_transfer: "03", ticket: "01", atm: "01", account_money: "06" }[tipo] ||
    "04"
  );
}

async function facturapi(ruta, cuerpo) {
  const r = await fetch(`${FACTURAPI_API}${ruta}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${FACTURAPI_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  const texto = await r.text();
  let data = {};
  try {
    data = JSON.parse(texto);
  } catch (e) {
    data = { message: texto.slice(0, 300) };
  }
  return { ok: r.ok, status: r.status, data };
}

async function facturarPedido(pedido, mp) {
  const c = pedido.cliente;
  const factura = {
    customer: {
      legal_name: String(c.razon || "").toUpperCase().trim(),
      tax_id: c.rfc,
      tax_system: (String(c.regimen || "").match(/^\d{3}/) || [""])[0],
      email: c.email,
      address: { zip: c.cpfiscal },
    },
    items: pedido.productos.map((l) => ({
      quantity: l.cantidad,
      product: {
        description: `${l.titulo}`.slice(0, 1000),
        product_key: l.clave_sat && l.clave_sat.length === 8 ? l.clave_sat : FACTURA_CLAVE_DEFAULT,
        unit_key: l.unidad_sat || "H87",
        price: l.precio_unitario,
        tax_included: true,
        sku: l.modelo || undefined,
      },
    })),
    use: (String(c.usocfdi || "").match(/^[A-Z]\d{2}/) || ["G03"])[0],
    payment_form: formaPagoSAT(mp),
    payment_method: "PUE",
    external_id: pedido.referencia,
  };
  if (Number(pedido.envio) > 0) {
    factura.items.push({
      quantity: 1,
      product: {
        description: "Servicio de envío a domicilio",
        product_key: "78102203",
        unit_key: "E48",
        price: Number(pedido.envio),
        tax_included: true,
      },
    });
  }

  const f = await facturapi("/invoices", factura);
  if (!f.ok) {
    return { ok: false, error: String(f.data.message || `Facturapi ${f.status}`).slice(0, 500), enviado: factura };
  }
  // email the PDF and XML to the customer
  const e = await facturapi(`/invoices/${encodeURIComponent(f.data.id)}/email`, { email: c.email });
  return {
    ok: true,
    id: f.data.id,
    uuid: f.data.uuid || null,
    folio: [f.data.series, f.data.folio_number].filter(Boolean).join("-") || null,
    total: f.data.total,
    correo_enviado: e.ok,
    prueba: FACTURAPI_KEY.startsWith("sk_test"),
  };
}

async function procesarPagoAprobado(mpOrderId) {
  // 1. Ask Mercado Pago directly: never trust the notification alone
  const r = await fetch(`${MP_API}/v1/orders/${encodeURIComponent(mpOrderId)}`, {
    headers: { Authorization: `Bearer ${TOKEN}` },
  });
  if (!r.ok) {
    console.error("No se pudo consultar la orden de Mercado Pago:", r.status);
    return;
  }
  const mp = await r.json();
  const referencia = mp.external_reference;
  console.log(`Mercado Pago ${mpOrderId}: ${mp.status} / ${mp.status_detail} (${referencia})`);

  const encontrado = leerPedido(referencia);
  if (!encontrado) {
    console.error("Pedido no encontrado para", referencia);
    return;
  }
  const { archivo, pedido } = encontrado;
  const quiereFactura = !!(pedido.cliente && pedido.cliente.factura);
  const syscomListo = pedido.syscom && pedido.syscom.ok;
  const facturaLista = !quiereFactura || (pedido.factura && pedido.factura.ok);
  if (syscomListo && facturaLista) return; // nothing left to do

  if (mp.status !== "processed") {
    // pending, cancelled, rejected... just record it
    if (!String(pedido.estado).startsWith("pagado")) {
      pedido.estado = `pago ${mp.status}`;
      guardarPedido(archivo, pedido);
    }
    return;
  }

  // 2. The amount paid must match what we charged
  const pagado = parseFloat(mp.total_paid_amount || mp.total_amount);
  if (Math.abs(pagado - parseFloat(pedido.total)) > 0.01) {
    pedido.estado = "REVISAR: monto pagado distinto";
    guardarPedido(archivo, pedido);
    console.error(`Monto distinto en ${referencia}: pagó ${pagado}, esperado ${pedido.total}`);
    return;
  }

  if (enProceso.has(referencia)) return;
  enProceso.add(referencia);
  try {
    pedido.mp_order_id = mpOrderId;
    pedido.fecha_pago = pedido.fecha_pago || new Date().toISOString();

    // 3. Order from Syscom (only once)
    if (!syscomListo) {
      const cuerpo = cuerpoSyscom({
        lineas: pedido.productos,
        cliente: pedido.cliente,
        estadoSat: pedido.estado_sat,
        fletera: pedido.fletera,
        referencia,
        real: !SYSCOM_PRUEBA,
      });
      const s = await syscomPost("/carrito/generar", cuerpo);
      const err = errorSyscom(s);
      pedido.syscom = {
        ok: !err,
        prueba: SYSCOM_PRUEBA,
        fecha: new Date().toISOString(),
        folio_pedido: err ? null : buscarValor(s.data, "folio_pedido"),
        error: err,
        enviado: cuerpo,
        respuesta: s.data,
      };
      if (err) console.error(`Syscom rechazó ${referencia} (${err.status}): ${err.mensaje}`);
      else console.log(`Syscom aceptó ${referencia}: folio ${pedido.syscom.folio_pedido || "(prueba)"}`);
    }

    // 4. Customer invoice (only if they asked for one, only once)
    if (quiereFactura && !(pedido.factura && pedido.factura.ok)) {
      if (!FACTURAPI_KEY) {
        pedido.factura = { ok: false, error: "Facturación automática apagada: falta FACTURAPI_KEY" };
      } else {
        try {
          pedido.factura = { fecha: new Date().toISOString(), ...(await facturarPedido(pedido, mp)) };
        } catch (e) {
          pedido.factura = { ok: false, error: e.message };
        }
      }
      if (pedido.factura.ok) console.log(`Factura emitida ${referencia}: ${pedido.factura.folio || pedido.factura.id}`);
      else console.error(`Factura NO emitida ${referencia}: ${pedido.factura.error}`);
    }

    // 5. One status line you can read at a glance
    const partes = ["pagado"];
    if (pedido.syscom.ok) {
      partes.push(SYSCOM_PRUEBA ? "pedido Syscom de PRUEBA" : `pedido Syscom ${pedido.syscom.folio_pedido || ""}`.trim());
    } else partes.push("ERROR SYSCOM: revisar a mano");
    if (quiereFactura) partes.push(pedido.factura.ok ? `factura ${pedido.factura.folio || "emitida"}` : "ERROR FACTURA: revisar a mano");
    pedido.estado = partes.join(" · ");
    guardarPedido(archivo, pedido);

    // 6. Confirmation email (only once)
    if (!pedido.correo_confirmacion) {
      pedido.correo_confirmacion = (await correoConfirmacion(pedido)) ? new Date().toISOString() : null;
      if (pedido.correo_confirmacion) guardarPedido(archivo, pedido);
    }
  } finally {
    enProceso.delete(referencia);
  }
}

// Mercado Pago calls this address. It must be public: localhost won't work.
app.post("/webhook-mp", (req, res) => {
  const tipo = (req.body && req.body.type) || req.query.type || req.query.topic;
  const dataId = (req.body && req.body.data && req.body.data.id) || req.query["data.id"] || req.query.id;

  if (!dataId || !firmaValida(req, dataId)) return res.sendStatus(401);
  res.sendStatus(200); // answer quickly, or Mercado Pago keeps retrying

  if (tipo !== "order") return; // we only use the Orders API
  procesarPagoAprobado(String(dataId)).catch((e) =>
    console.error("Error procesando el pago:", e.message)
  );
});

// See Syscom's last shipping quote: https://api.solutelecom.mx/admin/ultima-cotizacion?clave=ADMIN_KEY
app.get("/admin/ultima-cotizacion", (req, res) => {
  if (!esAdmin(req)) return res.sendStatus(403);
  let datos = ultimaCotizacion;
  if (!datos) {
    try {
      datos = JSON.parse(fs.readFileSync(path.join(CARPETA_PEDIDOS, "ultima-cotizacion-syscom.json"), "utf8"));
    } catch (e) {
      // none yet
    }
  }
  res.json(datos || { aviso: "Todavía no hay cotizaciones. Calcula un envío en la tienda y vuelve a abrir esta página." });
});

// Retry the Syscom order for a paid order by hand: open in your browser
//   http://localhost:3001/reintentar/web-123...?clave=YOUR_ADMIN_KEY
app.get("/reintentar/:ref", async (req, res) => {
  if (!esAdmin(req)) return res.sendStatus(403);
  const encontrado = leerPedido(req.params.ref);
  if (!encontrado || !encontrado.pedido.mp_order_id) return res.status(404).json({ error: "Pedido no encontrado" });
  await procesarPagoAprobado(encontrado.pedido.mp_order_id);
  const despues = leerPedido(req.params.ref).pedido;
  if (String(req.headers.accept || "").includes("text/html")) {
    const fac = despues.factura;
    const partes = [`${despues.referencia}: ${despues.estado}`];
    if (fac && !fac.ok) partes.push(`Factura: ${fac.error}`);
    return responderAdmin(res, paginaAdmin(req, partes.join(" · ")));
  }
  res.json({ estado: despues.estado, syscom: despues.syscom && despues.syscom.error, factura: despues.factura && (despues.factura.error || despues.factura.folio) });
});

// =========================================================
// Email (SMTP): contact form, order confirmation, shipping notice
// =========================================================
// .env:
//   SMTP_HOST=smtp.hostinger.com   SMTP_PORT=465
//   SMTP_USER=ventas@solutelecom.mx   SMTP_PASS=...
//   CORREO_VENTAS=ventas@solutelecom.mx   (where contact messages and order copies go)
// With Gmail use SMTP_HOST=smtp.gmail.com and an "app password" (not your normal password).
let transporte = null;
try {
  const nodemailer = (await import("nodemailer")).default;
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const puerto = Number(process.env.SMTP_PORT) || 465;
    transporte = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: puerto,
      secure: puerto === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
} catch (e) {
  // nodemailer not installed
}
const CORREO_VENTAS = process.env.CORREO_VENTAS || process.env.SMTP_USER || "";
const REMITENTE = `SoluTelecom <${process.env.SMTP_USER || CORREO_VENTAS}>`;
console.log(`Correo: ${transporte ? "activo (" + process.env.SMTP_USER + ")" : "apagado (falta SMTP_HOST/SMTP_USER/SMTP_PASS o 'npm install nodemailer')"}`);

const API_URL = (process.env.API_URL || "https://api.solutelecom.mx").replace(/\/+$/, "");
const fechaCorta = (iso) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const escHtml = (t) =>
  String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pesos = (n) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(n) || 0);

async function enviarCorreo({ para, asunto, html, texto, responderA }) {
  if (!transporte || !para) return false;
  try {
    await transporte.sendMail({ from: REMITENTE, to: para, subject: asunto, html, text: texto, replyTo: responderA });
    return true;
  } catch (e) {
    console.error("No se pudo enviar el correo:", e.message);
    return false;
  }
}

// one simple email layout for every message
function plantilla(titulo, cuerpoHtml) {
  return `<!doctype html><html><body style="margin:0;background:#f3f3f5;font-family:Arial,Helvetica,sans-serif;color:#1d1d1f">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f3f5;padding:24px 0"><tr><td align="center">
  <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:10px;overflow:hidden">
    <tr><td style="background:#0c0c0e;padding:18px 24px;border-bottom:4px solid #f5b400">
      <img src="${SITE}/photos/solutelecom-logo-transparent.png" alt="SoluTelecom" height="36" style="display:block;height:36px"></td></tr>
    <tr><td style="padding:28px 24px"><h1 style="font-size:21px;margin:0 0 16px">${titulo}</h1>${cuerpoHtml}</td></tr>
    <tr><td style="padding:16px 24px;background:#fafafa;font-size:12px;color:#777">
      SoluTelecom · ${escHtml(CORREO_VENTAS)} · WhatsApp 33 21 86 58 21 · <a href="${SITE}" style="color:#b47f00">solutelecom.mx</a></td></tr>
  </table></td></tr></table></body></html>`;
}

function tablaProductos(pedido) {
  const filas = (pedido.productos || [])
    .map(
      (l) => `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">${escHtml(l.titulo)}<br><small style="color:#888">${escHtml(l.modelo)} · ${l.cantidad} × ${pesos(l.precio_unitario)}</small></td>
        <td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap">${pesos(l.precio_unitario * l.cantidad)}</td></tr>`
    )
    .join("");
  return `<table width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">${filas}
    <tr><td style="padding:8px 0">Envío</td><td style="text-align:right">${pesos(pedido.envio)}</td></tr>
    <tr><td style="padding:8px 0;font-weight:bold;font-size:16px">Total (IVA incluido)</td><td style="text-align:right;font-weight:bold;font-size:16px">${pesos(pedido.total)}</td></tr></table>`;
}

async function correoConfirmacion(pedido) {
  const c = pedido.cliente || {};
  const dir = `${escHtml(c.calle)} ${escHtml(c.numero)}, ${escHtml(c.colonia)}, ${escHtml(c.ciudad)}, ${escHtml(c.estado)}, C.P. ${escHtml(c.cp)}`;
  const html = plantilla(
    "¡Gracias por tu compra!",
    `<p style="font-size:15px;line-height:1.5">Hola ${escHtml((c.nombre || "").split(" ")[0])}, recibimos tu pago. Tu pedido <b>${escHtml(pedido.referencia)}</b> ya está en preparación.</p>
     ${tablaProductos(pedido)}
     <p style="font-size:14px;line-height:1.5;margin-top:18px"><b>Se enviará a:</b><br>${escHtml(c.nombre)}<br>${dir}</p>
     ${(() => {
       const e = seguimientoPedido(pedido).entrega;
       return e ? `<p style="font-size:15px;line-height:1.5;background:#fff7d6;border:1px solid #f5d36b;border-radius:8px;padding:12px 14px">📦 Llega aproximadamente <b>${fechaCorta(e.desde)} – ${fechaCorta(e.hasta)}</b></p>` : "";
     })()}
     <p style="font-size:14px;line-height:1.5">Te enviaremos otro correo con el número de guía cuando salga tu paquete.</p>
     <p><a href="${SITE}/#/rastreo/${escHtml(pedido.referencia)}" style="display:inline-block;background:#f5b400;color:#111;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:6px">Ver el estado de mi pedido</a></p>
     ${c.factura ? '<p style="font-size:14px">Tu factura CFDI llegará en un correo aparte.</p>' : ""}`
  );
  const ok = await enviarCorreo({ para: c.email, asunto: `Pedido ${pedido.referencia} confirmado · SoluTelecom`, html, responderA: CORREO_VENTAS });
  // copy for you
  await enviarCorreo({
    para: CORREO_VENTAS,
    asunto: `Nuevo pedido pagado ${pedido.referencia} · ${pesos(pedido.total)}`,
    html: plantilla(
      `Nuevo pedido ${escHtml(pedido.referencia)}`,
      `<p>Estado: <b>${escHtml(pedido.estado)}</b></p>
       ${costoSyscom(pedido) != null ? `<p style="font-size:15px;background:#fff7d6;border:1px solid #f5d36b;border-radius:8px;padding:12px 14px">Pagar a Syscom: <b>${pesos(costoSyscom(pedido))}</b> · folio <b>${escHtml((pedido.syscom && pedido.syscom.folio_pedido) || "PRUEBA")}</b></p>` : ""}
       ${tablaProductos(pedido)}<p>${escHtml(c.nombre)} · ${escHtml(c.email)} · ${escHtml(c.telefono)}<br>${dir}</p>
       ${c.factura ? `<p>Factura: <b>${pedido.factura && pedido.factura.ok ? `emitida ${escHtml(pedido.factura.folio || "")}` : `NO emitida (${escHtml((pedido.factura && pedido.factura.error) || "")})`}</b> · RFC ${escHtml(c.rfc)}</p>` : ""}
       <p><a href="${API_URL}/admin" style="color:#b47f00">Abrir la página de pedidos</a></p>`
    ),
  });
  return ok;
}

// "it arrived" email, sent once when an order is marked delivered (automatic or by hand)
async function correoEntregado(pedido) {
  const c = pedido.cliente || {};
  const html = plantilla(
    "¡Tu pedido llegó! ✅",
    `<p style="font-size:15px;line-height:1.5">Hola ${escHtml((c.nombre || "").split(" ")[0])}, tu pedido <b>${escHtml(pedido.referencia)}</b> fue entregado. Gracias por comprar en SoluTelecom.</p>
     ${tablaProductos(pedido)}
     <p style="font-size:14px;line-height:1.5;margin-top:18px">¿Algo no llegó bien o necesitas ayuda con la instalación? Responde este correo o escríbenos por WhatsApp y te ayudamos.</p>
     <p style="font-size:14px;line-height:1.5">Revisa nuestra <a href="${SITE}/garantias.html" style="color:#b47f00">política de garantías y devoluciones</a>.</p>`
  );
  return enviarCorreo({ para: c.email, asunto: `Tu pedido ${pedido.referencia} fue entregado · SoluTelecom`, html, responderA: CORREO_VENTAS });
}
async function avisarEntregado(archivo, pedido) {
  if (pedido.correo_entregado) return;
  if (await correoEntregado(pedido)) {
    pedido.correo_entregado = new Date().toISOString();
    guardarPedido(archivo, pedido);
  }
}

async function correoEnvio(pedido) {
  const c = pedido.cliente || {};
  const g = pedido.guia || {};
  const html = plantilla(
    "Tu pedido va en camino 🚚",
    `<p style="font-size:15px;line-height:1.5">Hola ${escHtml((c.nombre || "").split(" ")[0])}, tu pedido <b>${escHtml(pedido.referencia)}</b> ya salió.</p>
     <p style="font-size:15px;line-height:1.6;background:#fff7d6;border:1px solid #f5d36b;border-radius:8px;padding:12px 14px">
       Paquetería: <b>${escHtml(g.fletera)}</b><br>Número de guía: <b style="font-size:17px">${escHtml(g.numero)}</b></p>
     ${g.url ? `<p><a href="${escHtml(g.url)}" style="display:inline-block;background:#f5b400;color:#111;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:6px">Rastrear mi paquete</a></p>` : ""}
     <p style="font-size:14px">También puedes ver el estado en <a href="${SITE}/#/rastreo/${escHtml(pedido.referencia)}" style="color:#b47f00">solutelecom.mx → Rastrear pedido</a>.</p>
     ${tablaProductos(pedido)}`
  );
  return enviarCorreo({ para: c.email, asunto: `Tu pedido ${pedido.referencia} va en camino · Guía ${g.numero}`, html, responderA: CORREO_VENTAS });
}

// tracking pages of each carrier
function urlRastreo(fletera, guia) {
  const f = sinAcento(fletera).replace(/[^a-z]/g, "");
  const g = encodeURIComponent(guia);
  if (f.includes("paquete")) return `https://www.paquetexpress.com.mx/rastreo/${g}`;
  if (f.includes("fedex")) return `https://www.fedex.com/fedextrack/?trknbr=${g}`;
  if (f.includes("estafeta")) return `https://rastreositecorp.estafeta.com/Tracking/searchByGet?wayBill=${g}&wayBillType=1&isShipmentDetail=False`;
  if (f.includes("dhl")) return `https://www.dhl.com/mx-es/home/rastreo.html?tracking-id=${g}`;
  return "";
}



// =========================================================
// Price safety check
// The catalog is a snapshot, but Syscom's quote has TODAY's cost. If what the customer would pay is not
// at least that cost + MARGEN_MINIMO (default 8%, covers the Mercado Pago fee), the sale is stopped
// before the customer pays, and the store is told which product to review.
// =========================================================
const MARGEN_MINIMO = (() => {
  const n = parseFloat(process.env.MARGEN_MINIMO);
  return isNaN(n) ? 0.08 : n;
})();
const alertasPrecio = new Map(); // product -> last warning time (one email per product per day)

function revisarMargen(lineas, q) {
  if (!q || !q.costoSyscom) return { ok: true }; // Syscom didn't send totals: don't block
  const cobro = lineas.reduce((s, l) => s + l.precio_unitario * l.cantidad, 0) + (q.envio || 0);
  const minimo = q.costoSyscom * (1 + MARGEN_MINIMO);
  if (cobro >= minimo) return { ok: true };

  // which products went up: Syscom's price (+ IVA) vs what we charge
  const caros = [];
  for (const l of lineas) {
    const sys = (q.costoLineas || []).find((x) => x.id === String(l.producto_id) || x.modelo === l.modelo);
    if (sys && sys.precio_unitario * (1 + IVA) * (1 + MARGEN_MINIMO) > l.precio_unitario) {
      caros.push({ modelo: l.modelo, titulo: l.titulo, cobramos: l.precio_unitario, costo_con_iva: redondear(sys.precio_unitario * (1 + IVA)) });
    }
  }
  console.warn("PRECIO BLOQUEADO: cobro", redondear(cobro), "· costo Syscom", q.costoSyscom, "·", JSON.stringify(caros));
  avisarPrecio(caros, cobro, q.costoSyscom).catch(() => {});
  const nombres = caros.map((x) => x.modelo).filter(Boolean).join(", ");
  return {
    error:
      `El precio ${caros.length === 1 ? "de un producto" : "de algunos productos"}${nombres ? ` (${nombres})` : ""} cambió con nuestro proveedor y lo estamos actualizando. ` +
      "Escríbenos por WhatsApp y te damos el precio de hoy.",
  };
}

async function avisarPrecio(caros, cobro, costo) {
  const clave = caros.map((x) => x.modelo).join(",") || "carrito";
  if (Date.now() - (alertasPrecio.get(clave) || 0) < 86400000) return;
  alertasPrecio.set(clave, Date.now());
  if (!transporte || !CORREO_VENTAS) return;
  const filas = caros
    .map((x) => `<tr><td style="padding:6px">${escHtml(x.modelo)}</td><td style="padding:6px">${escHtml(x.titulo)}</td><td style="padding:6px;text-align:right">${pesos(x.cobramos)}</td><td style="padding:6px;text-align:right"><b>${pesos(x.costo_con_iva)}</b></td></tr>`)
    .join("");
  await enviarCorreo({
    para: CORREO_VENTAS,
    asunto: "Precio bloqueado en la tienda: revisa el catálogo",
    html: plantilla(
      "Una venta se detuvo por precio",
      `<p>Un cliente intentó pagar <b>${pesos(cobro)}</b>, pero hoy Syscom te cobraría <b>${pesos(costo)}</b> (con IVA y envío). La venta se detuvo antes del pago para que no pierdas dinero.</p>
       ${filas ? `<table style="width:100%;border-collapse:collapse;font-size:13px"><tr><th align="left" style="padding:6px">Modelo</th><th align="left" style="padding:6px">Producto</th><th align="right" style="padding:6px">Cobramos</th><th align="right" style="padding:6px">Costo hoy</th></tr>${filas}</table>` : ""}
       <p>Para arreglarlo, vuelve a descargar el catálogo de Syscom y súbelo (node descargar-productos.js todas, node generar-buscador.mjs, git push).</p>`
    ),
  });
}

// =========================================================
// Delivery estimate and order timeline (customer tracking)
// =========================================================
// DIAS_ENTREGA: business days from payment to delivery, e.g. "2-5" (default). Next-day services use 1-2.
const DIAS_ENTREGA = (() => {
  const m = String(process.env.DIAS_ENTREGA || "2-5").match(/(\d+)\s*-\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2])] : [2, 5];
})();
// counts business days (Mon-Fri) in Mexico City time
function sumarDiasHabiles(desde, dias) {
  const d = new Date(desde.getTime() - 6 * 3600000); // UTC-6
  let n = 0;
  while (n < dias) {
    d.setUTCDate(d.getUTCDate() + 1);
    const w = d.getUTCDay();
    if (w !== 0 && w !== 6) n++;
  }
  return d.toISOString().slice(0, 10);
}
function estimarEntrega(desde, fletera) {
  const [min, max] = /siguiente/i.test(String(fletera || "")) ? [1, 2] : DIAS_ENTREGA;
  return { min, max, desde: sumarDiasHabiles(desde, min), hasta: sumarDiasHabiles(desde, max) };
}

const NOMBRE_FLETERA = { fedex: "FedEx", dhl: "DHL", estafeta: "Estafeta", paquete_express: "Paquetexpress" };

// steps the customer sees (like Mercado Libre): pago -> preparando -> en camino -> entregado
function seguimientoPedido(p) {
  const pagado = String(p.estado).startsWith("pagado");
  const pasos = [
    { clave: "pagado", titulo: "Pago confirmado", fecha: pagado ? p.fecha_pago || p.fecha : null },
    { clave: "preparando", titulo: "Preparando tu pedido", fecha: pagado && p.syscom && p.syscom.ok ? p.syscom.fecha : null },
    { clave: "enviado", titulo: "En camino", fecha: p.guia && p.guia.numero ? p.guia.fecha : null },
    { clave: "entregado", titulo: "Entregado", fecha: p.entregado || null },
  ];
  const base = pagado && p.fecha_pago ? new Date(p.fecha_pago) : null;
  return {
    pasos,
    entrega: base && !p.entregado ? estimarEntrega(base, p.fletera) : null,
    fletera: NOMBRE_FLETERA[p.fletera] || p.fletera || "",
  };
}

// what a customer may see about an order (no address, no internal notes)
function pedidoParaCliente(p) {
  return {
    referencia: p.referencia,
    fecha: p.fecha,
    total: p.total,
    envio: p.envio,
    estado: estadoCliente(p),
    ...seguimientoPedido(p),
    ciudad: p.cliente ? [p.cliente.ciudad, p.cliente.estado].filter(Boolean).join(", ") : "",
    productos: (p.productos || []).map((l) => ({ titulo: l.titulo, modelo: l.modelo, cantidad: l.cantidad, precio_unitario: l.precio_unitario })),
    guia: p.guia || null,
    factura: p.factura && p.factura.ok ? { folio: p.factura.folio } : null,
  };
}

// Public tracking: order number + the email used to buy (no account needed)
//   GET /rastreo?pedido=web-123&correo=cliente@mail.com
app.get("/rastreo", (req, res) => {
  if (demasiadas(req, "rastreo", 15)) return res.status(429).json({ error: "Demasiadas consultas, intenta en un minuto." });
  const ref = limpio(req.query.pedido, 40).replace(/\s+/g, "");
  const correo = limpio(req.query.correo, 120).toLowerCase();
  const enc = leerPedido(ref);
  const coincide = enc && correo && String((enc.pedido.cliente || {}).email || "").toLowerCase() === correo;
  if (!coincide) return res.status(404).json({ error: "No encontramos un pedido con ese número y correo. Revisa que sean los del correo de confirmación." });
  res.json({ pedido: pedidoParaCliente(enc.pedido) });
});

// After paying, the page shows the order (only the order number is needed, and only basic info is shown)
app.get("/pedido-resumen/:ref", (req, res) => {
  if (demasiadas(req, "resumen", 20)) return res.status(429).json({ error: "Demasiadas consultas" });
  const enc = leerPedido(req.params.ref);
  if (!enc) return res.status(404).json({ error: "Pedido no encontrado" });
  const p = enc.pedido;
  const s = seguimientoPedido(p);
  // only a very recent order can be looked up without the email
  if (Date.now() - Date.parse(p.fecha) > 2 * 86400000) return res.status(404).json({ error: "Pedido no encontrado" });
  res.json({ referencia: p.referencia, estado: estadoCliente(p), entrega: s.entrega || estimarEntrega(new Date(), p.fletera), fletera: s.fletera, total: p.total });
});

// ---------- Contact form ----------
app.post("/contacto", async (req, res) => {
  if (demasiadas(req, "contacto", 5)) return res.status(429).json({ error: "Demasiados mensajes, intenta en un minuto." });
  const d = req.body || {};
  if (d.sitio) return res.json({ ok: true }); // hidden field: only bots fill it
  const m = {
    nombre: limpio(d.nombre, 100),
    empresa: limpio(d.empresa, 120),
    correo: limpio(d.correo, 120),
    telefono: limpio(d.telefono, 30),
    servicio: limpio(d.servicio, 80),
    mensaje: String(d.mensaje == null ? "" : d.mensaje).trim().slice(0, 3000),
  };
  if (!m.nombre || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m.correo) || m.mensaje.length < 5) {
    return res.status(400).json({ error: "Revisa tu nombre, correo y mensaje." });
  }
  if (!transporte) return res.status(503).json({ error: "El envío de mensajes no está disponible en este momento." });

  const filas = [["Nombre", m.nombre], ["Empresa", m.empresa], ["Correo", m.correo], ["Teléfono", m.telefono], ["Servicio", m.servicio]]
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#777">${k}</td><td>${escHtml(v)}</td></tr>`)
    .join("");
  const ok = await enviarCorreo({
    para: CORREO_VENTAS,
    asunto: `Solicitud de proyecto — ${m.nombre}${m.empresa ? " (" + m.empresa + ")" : ""}`,
    html: plantilla("Nueva solicitud desde la web", `<table style="font-size:14px">${filas}</table><p style="white-space:pre-wrap;font-size:14px;line-height:1.5;border-top:1px solid #eee;padding-top:12px">${escHtml(m.mensaje)}</p>`),
    responderA: m.correo,
  });
  if (!ok) return res.status(502).json({ error: "No se pudo enviar el mensaje." });

  // short acknowledgment for the visitor
  enviarCorreo({
    para: m.correo,
    asunto: "Recibimos tu solicitud · SoluTelecom",
    html: plantilla("Recibimos tu solicitud", `<p style="font-size:15px;line-height:1.5">Hola ${escHtml(m.nombre.split(" ")[0])}, gracias por escribirnos. Revisaremos tu proyecto y te responderemos en menos de 24 horas hábiles.</p>`),
    responderA: CORREO_VENTAS,
  });
  res.json({ ok: true });
});

// =========================================================
// Customer accounts: verify the Firebase sign-in token
// =========================================================
const FIREBASE_PROJECT = process.env.FIREBASE_PROJECT_ID || "solutelecom-66b77";
let certsGoogle = { t: 0, certs: {} };

async function certificadosFirebase() {
  if (Date.now() - certsGoogle.t < 3600000 && Object.keys(certsGoogle.certs).length) return certsGoogle.certs;
  const r = await fetch(process.env.FIREBASE_CERTS_URL || "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com");
  if (!r.ok) throw new Error("No se pudieron leer los certificados de Firebase");
  certsGoogle = { t: Date.now(), certs: await r.json() };
  return certsGoogle.certs;
}

const b64url = (s) => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

// returns { uid, email, email_verified } or null
async function usuarioDeToken(req) {
  const h = String(req.get("authorization") || "");
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token || token.split(".").length !== 3) return null;
  try {
    const [cab, carga, firma] = token.split(".");
    const head = JSON.parse(b64url(cab).toString("utf8"));
    const p = JSON.parse(b64url(carga).toString("utf8"));
    const ahora = Math.floor(Date.now() / 1000);
    if (head.alg !== "RS256" || p.aud !== FIREBASE_PROJECT || p.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT}`) return null;
    if (!p.sub || p.exp < ahora || p.iat > ahora + 300) return null;
    const cert = (await certificadosFirebase())[head.kid];
    if (!cert) return null;
    const v = createVerify("RSA-SHA256");
    v.update(`${cab}.${carga}`);
    if (!v.verify(cert, b64url(firma))) return null;
    return { uid: p.sub, email: String(p.email || "").toLowerCase(), email_verified: !!p.email_verified };
  } catch (e) {
    return null;
  }
}

// friendly status for the customer
function estadoCliente(p) {
  if (p.entregado) return { clave: "entregado", texto: "Entregado" };
  if (p.guia && p.guia.numero) return { clave: "enviado", texto: "En camino" };
  if (String(p.estado).startsWith("pagado")) {
    if (p.syscom && p.syscom.ok) return { clave: "preparando", texto: "Preparando envío" };
    return { clave: "revision", texto: "En revisión: te contactaremos" };
  }
  if (/rejected|cancel|failed/.test(String(p.estado))) return { clave: "cancelado", texto: "Pago no completado" };
  return { clave: "pendiente", texto: "Pago pendiente" };
}

app.get("/mis-pedidos", async (req, res) => {
  if (demasiadas(req, "mis-pedidos", 30)) return res.status(429).json({ error: "Demasiadas consultas" });
  const u = await usuarioDeToken(req);
  if (!u) return res.status(401).json({ error: "Inicia sesión para ver tus pedidos." });
  const lista = [];
  for (const f of fs.readdirSync(CARPETA_PEDIDOS)) {
    if (!/^web-\d+\.json$/.test(f)) continue;
    let p;
    try {
      p = JSON.parse(fs.readFileSync(path.join(CARPETA_PEDIDOS, f), "utf8"));
    } catch (e) {
      continue;
    }
    const delUsuario =
      p.uid === u.uid || (u.email_verified && u.email && String((p.cliente || {}).email || "").toLowerCase() === u.email);
    if (!delUsuario) continue;
    if (p.estado === "pago iniciado" && Date.now() - Date.parse(p.fecha) > 86400000) continue; // abandoned checkouts
    lista.push(pedidoParaCliente(p));
  }
  lista.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
  res.json({ pedidos: lista.slice(0, 50) });
});

// Add the tracking number by hand (emails the customer):
//   http://localhost:3001/admin/guia/web-123...?clave=ADMIN_KEY&fletera=PAQUETEXPRESS&guia=ABC123
app.get("/admin/guia/:ref", async (req, res) => {
  if (!esAdmin(req)) return res.sendStatus(403);
  const encontrado = leerPedido(req.params.ref);
  if (!encontrado) return res.status(404).json({ error: "Pedido no encontrado" });
  const numero = limpio(req.query.guia, 40);
  const fletera = limpio(req.query.fletera, 40) || encontrado.pedido.fletera || "";
  if (!numero) return res.status(400).json({ error: "Falta ?guia=" });
  const { archivo, pedido } = encontrado;
  pedido.guia = { numero, fletera, url: urlRastreo(fletera, numero), fecha: new Date().toISOString() };
  if (!pedido.syscom_pagado) pedido.syscom_pagado = pedido.guia.fecha;
  guardarPedido(archivo, pedido);
  const enviado = await correoEnvio(pedido);
  if (enviado) {
    pedido.correo_envio = new Date().toISOString();
    guardarPedido(archivo, pedido);
  }
  res.json({ ok: true, guia: pedido.guia, correo_enviado: enviado });
});


// =========================================================
// Admin: orders page  https://api.solutelecom.mx/admin/pedidos?clave=ADMIN_KEY
// What to pay Syscom, tracking numbers, delivered.
// =========================================================
// You are admin if the link has ?clave=ADMIN_KEY, or if you signed in at /admin (cookie that lasts 30 days)
const COOKIE_ADMIN = "st_admin";
function tokenAdmin() {
  return createHmac("sha256", String(process.env.ADMIN_KEY || "")).update("solutelecom-admin-v1").digest("hex");
}
function cookieAdmin(req) {
  const c = String(req.headers.cookie || "").split(";").map((x) => x.trim()).find((x) => x.startsWith(COOKIE_ADMIN + "="));
  return c ? decodeURIComponent(c.slice(COOKIE_ADMIN.length + 1)) : "";
}
function igualSeguro(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
function esAdmin(req) {
  if (!process.env.ADMIN_KEY) return false;
  const clave = (req.query && req.query.clave) || (req.body && req.body.clave);
  if (clave && igualSeguro(clave, process.env.ADMIN_KEY)) return true;
  const c = cookieAdmin(req);
  return !!c && igualSeguro(c, tokenAdmin());
}
function ponerCookieAdmin(req, res, valor, segundos) {
  const segura = req.secure || String(req.headers["x-forwarded-proto"] || "").includes("https");
  res.setHeader("Set-Cookie", `${COOKIE_ADMIN}=${encodeURIComponent(valor)}; Path=/; Max-Age=${segundos}; HttpOnly; SameSite=Lax${segura ? "; Secure" : ""}`);
}
function irA(res, url) {
  res.statusCode = 303;
  res.setHeader("Location", url);
  res.end();
}
function paginaEntrar(error) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Admin · SoluTelecom</title><style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0c0c0e;color:#e9e9ee;font:15px/1.5 system-ui,Segoe UI,Arial,sans-serif;padding:20px}
form{width:min(380px,100%);background:#17171b;border:1px solid #2a2a31;border-radius:14px;padding:28px}
h1{font-size:22px;margin:0 0 4px}p{color:#9a9aa5;margin:0 0 20px}label{display:block;font-weight:600;margin-bottom:6px}
input{width:100%;padding:12px 14px;border-radius:9px;border:1px solid #33333b;background:#0c0c0e;color:#fff;font:inherit}
input:focus{outline:2px solid #f5b400;border-color:transparent}
button{width:100%;margin-top:16px;padding:12px;border:0;border-radius:9px;background:#f5b400;color:#111;font:inherit;font-weight:700;cursor:pointer}
.err{background:#3a1717;border:1px solid #7a2d2d;color:#ffb3ad;padding:9px 12px;border-radius:8px;margin-bottom:14px}
</style></head><body><form method="post" action="/admin">
<h1>Pedidos · SoluTelecom</h1><p>Entra con tu clave de administrador. Este navegador la recordará 30 días.</p>
${error ? `<div class="err">${error}</div>` : ""}
<label for="clave">Clave (ADMIN_KEY)</label><input id="clave" name="clave" type="password" autocomplete="current-password" autofocus required>
<button>Entrar</button></form></body></html>`;
}

// Sign-in page: save https://api.solutelecom.mx/admin as a bookmark
app.get("/admin", (req, res) => {
  if (esAdmin(req)) return irA(res, "/admin/pedidos");
  responderAdmin(res, paginaEntrar(""));
});
app.post("/admin", (req, res) => {
  if (demasiadas(req, "admin-entrar", 8)) return responderAdmin(res.status(429), paginaEntrar("Demasiados intentos. Espera un minuto."));
  const clave = String((req.body && req.body.clave) || "");
  if (!process.env.ADMIN_KEY || !igualSeguro(clave, process.env.ADMIN_KEY)) {
    console.warn("Admin: clave incorrecta desde", req.ip);
    return responderAdmin(res.status(401), paginaEntrar("Clave incorrecta."));
  }
  ponerCookieAdmin(req, res, tokenAdmin(), 30 * 86400);
  irA(res, "/admin/pedidos");
});
// sends one test email to CORREO_VENTAS so you can check the SMTP settings
app.get("/admin/probar-correo", async (req, res) => {
  if (!esAdmin(req)) return irA(res, "/admin");
  if (demasiadas(req, "probar-correo", 5)) return responderAdmin(res.status(429), paginaAdmin(req, "Espera un minuto antes de otra prueba."));
  let aviso;
  if (!transporte) aviso = "Correo apagado: faltan SMTP_HOST, SMTP_USER o SMTP_PASS en Hostinger.";
  else {
    try {
      await transporte.sendMail({
        from: REMITENTE,
        to: CORREO_VENTAS,
        subject: "Prueba de correo · SoluTelecom",
        html: plantilla("El correo funciona ✅", `<p style="font-size:15px">Los avisos de pedidos y los correos a clientes salen desde <b>${escHtml(process.env.SMTP_USER)}</b>.</p>`),
      });
      aviso = `Correo de prueba enviado a ${CORREO_VENTAS}. Revisa la bandeja (y spam).`;
    } catch (e) {
      aviso = `El correo NO salió: ${e.message}`;
    }
  }
  responderAdmin(res, paginaAdmin(req, aviso));
});
app.get("/admin/salir", (req, res) => {
  ponerCookieAdmin(req, res, "", 0);
  irA(res, "/admin");
});

// what Syscom charges you for an order (from Syscom's own answer)
function costoSyscom(p) {
  const t = p.syscom && p.syscom.respuesta && p.syscom.respuesta.totales;
  const total = t ? parseFloat(t.total) : NaN;
  return isNaN(total) ? null : total;
}

function etapaAdmin(p) {
  const pagado = String(p.estado).startsWith("pagado");
  if (!pagado) return /rejected|cancel|failed/.test(String(p.estado)) ? "cancelado" : "sin-pago";
  if (!(p.syscom && p.syscom.ok)) return "revisar";
  if (p.entregado) return "entregado";
  if (p.guia && p.guia.numero) return "camino";
  if (!p.syscom_pagado) return "pagar";
  return "guia";
}
const ETAPAS = [
  ["pagar", "Por pagar a Syscom"],
  ["guia", "Esperando guía"],
  ["camino", "En camino"],
  ["entregado", "Entregados"],
  ["revisar", "Revisar"],
  ["todos", "Todos"],
];

function leerTodosLosPedidos() {
  const lista = [];
  for (const f of fs.readdirSync(CARPETA_PEDIDOS)) {
    if (!/^web-\d+\.json$/.test(f)) continue;
    try {
      lista.push(JSON.parse(fs.readFileSync(path.join(CARPETA_PEDIDOS, f), "utf8")));
    } catch (e) {
      // unreadable file: skip
    }
  }
  return lista.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
}

function paginaAdmin(req, aviso) {
  const clave = escHtml((req.query && req.query.clave) || (req.body && req.body.clave) || "");
  const ver = ETAPAS.some(([k]) => k === req.query.ver) ? req.query.ver : "pagar";
  const todos = leerTodosLosPedidos().filter((p) => etapaAdmin(p) !== "sin-pago" || Date.now() - Date.parse(p.fecha) < 86400000);
  const cuenta = Object.fromEntries(ETAPAS.map(([k]) => [k, k === "todos" ? todos.length : todos.filter((p) => etapaAdmin(p) === k).length]));
  const lista = ver === "todos" ? todos : todos.filter((p) => etapaAdmin(p) === ver);
  const fecha = (iso) => (iso ? new Date(iso).toLocaleString("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
  const opcionesFletera = (sel) =>
    ["fedex", "paquete_express", "estafeta", "dhl", "otra"].map((f) => `<option value="${f}"${f === sel ? " selected" : ""}>${NOMBRE_FLETERA[f] || "Otra"}</option>`).join("");

  const tarjetas = lista
    .map((p) => {
      const c = p.cliente || {};
      const costo = costoSyscom(p);
      const cobrado = parseFloat(p.total) || 0;
      const etapa = etapaAdmin(p);
      const folio = (p.syscom && p.syscom.folio_pedido) || (p.syscom && p.syscom.prueba ? "PRUEBA" : "—");
      const form = (accion, contenido, boton, extra = "") =>
        `<form method="post" action="/admin/pedidos/${escHtml(p.referencia)}?ver=${ver}" ${extra}><input type="hidden" name="clave" value="${clave}"><input type="hidden" name="accion" value="${accion}">${contenido}<button>${boton}</button></form>`;
      return `<article class="p e-${etapa}">
        <header><div><b>${escHtml(p.referencia)}</b><small>${fecha(p.fecha_pago || p.fecha)}</small></div><span class="tag">${escHtml((ETAPAS.find(([k]) => k === etapa) || [, etapa])[1])}</span></header>
        <div class="grid">
          <div><small>Cliente</small>${escHtml(c.nombre)}<br><a href="mailto:${escHtml(c.email)}">${escHtml(c.email)}</a> · ${escHtml(c.telefono)}<br>${escHtml(c.ciudad)}, ${escHtml(c.estado)} · C.P. ${escHtml(c.cp)}</div>
          <div><small>Productos</small>${(p.productos || []).map((l) => `<b>${l.cantidad} ×</b> ${escHtml(l.titulo || "")}<br><small>Modelo ${escHtml(l.modelo || "")}</small>`).join("<br>")}</div>
          <div><small>Cobrado al cliente</small><b>${pesos(cobrado)}</b><br><small>Envío ${pesos(p.envio)} · ${escHtml(NOMBRE_FLETERA[p.fletera] || p.fletera || "")}</small></div>
          <div class="pagar"><small>Pagar a Syscom</small><b>${costo != null ? pesos(costo) : "—"}</b><br><small>Folio <b>${escHtml(folio)}</b>${costo != null ? ` · margen aprox. ${pesos(cobrado - costo)} antes de comisión MP` : ""}</small></div>
        </div>
        ${etapaAdmin(p) === "sin-pago" && p.mp_order_id ? `<p class="err">Todavía no se confirma el pago. Si el cliente ya pagó: <a href="/reintentar/${escHtml(p.referencia)}?clave=${clave}">Revisar pago con Mercado Pago</a></p>` : ""}
        ${p.syscom && p.syscom.error ? `<p class="err">Syscom: ${escHtml(p.syscom.error.mensaje || JSON.stringify(p.syscom.error))} · <a href="/reintentar/${escHtml(p.referencia)}?clave=${clave}">Reintentar pedido a Syscom</a></p>` : ""}
        ${c.factura ? (p.factura && p.factura.ok
          ? `<p>Factura <b>${escHtml(p.factura.folio || p.factura.id)}</b>${p.factura.prueba ? " (PRUEBA, sin validez)" : ""} · RFC ${escHtml(c.rfc)} · ${p.factura.correo_enviado ? "enviada al cliente" : "<span class=err>correo de factura NO enviado</span>"}</p>`
          : String(p.estado).startsWith("pagado") ? `<p class="err">Factura NO emitida: ${escHtml((p.factura && p.factura.error) || "pendiente")} · RFC ${escHtml(c.rfc)} · <a href="/reintentar/${escHtml(p.referencia)}">Reintentar factura</a></p>` : "") : ""}
        ${p.guia && p.guia.numero ? `<p>Guía: <b>${escHtml(p.guia.fletera)} ${escHtml(p.guia.numero)}</b> ${p.guia.url ? `<a href="${escHtml(p.guia.url)}" target="_blank" rel="noopener">rastrear</a>` : ""} · ${p.correo_envio ? "correo enviado al cliente" : "<span class=err>correo NO enviado</span>"}</p>` : ""}
        <div class="acciones">
          ${etapa === "pagar" ? form("pagado_syscom", "", "✔ Ya le pagué a Syscom") : ""}
          ${["pagar", "guia", "camino"].includes(etapa)
            ? form("guia", `<select name="fletera">${opcionesFletera((p.guia && p.guia.fletera) || p.fletera)}</select><input name="guia" placeholder="Número de guía" value="${escHtml((p.guia && p.guia.numero) || "")}" required>`, p.guia ? "Cambiar guía y reenviar correo" : "Guardar guía y avisar al cliente", 'class="fguia"')
            : ""}
          ${etapa === "camino" ? form("entregado", "", "✔ Marcar entregado") : ""}
        </div>
      </article>`;
    })
    .join("");

  // one payment for everything pending: total + folios for the concepto
  let resumen = "";
  if (ver === "pagar" && lista.length) {
    const conCosto = lista.filter((p) => costoSyscom(p) != null);
    const total = conCosto.reduce((s, p) => s + costoSyscom(p), 0);
    const folios = lista.map((p) => (p.syscom && p.syscom.folio_pedido) || "PRUEBA");
    // Mercado Pago / SPEI: only letters, numbers and spaces, max 40 characters
    // "576-7657347/26-API" -> "576 7657347" (the reference 5888137 goes in "Número de referencia")
    const limpio = (f) => String(f).split("/")[0].replace(/[^A-Za-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
    let concepto = folios.length === 1 ? "Folio " : "Folios ";
    for (const f of folios.map(limpio)) {
      if ((concepto + f).length > 40) break;
      concepto += f + " ";
    }
    concepto = concepto.trim();
    resumen = `<section class="resumen">
      <div><small>Total a pagar a Syscom (${lista.length} pedido${lista.length === 1 ? "" : "s"})</small><b>${pesos(total)}</b>${
        conCosto.length < lista.length ? `<small class="err">${lista.length - conCosto.length} pedido(s) sin monto de Syscom: revísalos en syscom.mx</small>` : ""
      }</div>
      <div><small>CLABE Syscom (pesos)</small><b class="copiable">012150004455969203</b><small>Referencia <b>5888137</b></small></div>
      <div><small>Concepto sugerido</small><b class="copiable chico">${escHtml(concepto)}</b><small>${concepto.length > 40 ? "Si tu banco no acepta un concepto tan largo, paga cada pedido por separado." : "&nbsp;"}</small></div>
      <form method="post" action="/admin/pedidos/todos?ver=pagar" onsubmit="return confirm('¿Ya enviaste ${escHtml(pesos(total))} a Syscom? Se marcarán ${lista.length} pedido(s) como pagados.')">
        <input type="hidden" name="clave" value="${clave}"><input type="hidden" name="accion" value="pagado_syscom_todos">
        <input type="hidden" name="refs" value="${escHtml(lista.map((p) => p.referencia).join(","))}">
        <button>✔ Ya pagué todo esto a Syscom</button>
      </form>
    </section>`;
  }

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Pedidos · SoluTelecom</title><style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#0c0c0e;color:#e9e9ee;font:14px/1.45 system-ui,Segoe UI,Arial,sans-serif;padding:20px 16px 60px}
h1{font-size:22px;margin:0 0 4px}.sub{color:#9a9aa5;margin:0 0 18px}a{color:#f5b400}
nav{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px}nav a{padding:8px 12px;border-radius:99px;border:1px solid #2c2c33;color:#cfd0d6;text-decoration:none}nav a.on{background:#f5b400;color:#111;border-color:#f5b400;font-weight:700}nav a i{font-style:normal;opacity:.7;margin-left:4px}
.aviso{background:#16331d;border:1px solid #2e6b3c;color:#9be8a8;padding:10px 14px;border-radius:8px;margin-bottom:16px}.aviso.mal{background:#3a1717;border-color:#7a2d2d;color:#ffb3ad}
.p{background:#17171b;border:1px solid #2a2a31;border-radius:10px;padding:16px;margin-bottom:14px;max-width:1100px}.p header{display:flex;justify-content:space-between;gap:10px;margin-bottom:12px}.p header small{display:block;color:#8e8e99}
.tag{font-size:12px;padding:4px 10px;border-radius:99px;background:#2a2a31;white-space:nowrap;align-self:flex-start}.e-pagar .tag{background:#f5b400;color:#111}.e-revisar .tag{background:#7a2d2d}.e-camino .tag{background:#1f4f8a}.e-entregado .tag{background:#2e6b3c}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px}.grid small{display:block;color:#8e8e99;font-size:12px}.pagar b{font-size:18px;color:#f5b400}
.err{color:#ff9b93}.acciones{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px;padding-top:14px;border-top:1px solid #2a2a31}
form{display:flex;flex-wrap:wrap;gap:8px;margin:0}input,select{background:#0c0c0e;color:#fff;border:1px solid #33333b;border-radius:6px;padding:8px 10px;font:inherit}input{min-width:200px}
button{background:#f5b400;color:#111;border:0;border-radius:6px;padding:9px 14px;font-weight:700;cursor:pointer}.vacio{color:#8e8e99}
.resumen{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;align-items:end;max-width:1100px;margin-bottom:18px;padding:18px;border-radius:10px;background:#2a2410;border:1px solid #6b5410}
.resumen small{display:block;color:#c9b98a;font-size:12px}.resumen b{display:block;font-size:20px;color:#f5b400}.resumen b.chico{font-size:14px;color:#fff;word-break:break-word}.resumen .copiable{user-select:all}
</style></head><body>
<h1>Pedidos</h1><p class="sub">Syscom en modo ${SYSCOM_PRUEBA ? "<b>PRUEBA</b> (no compra nada)" : "<b>REAL</b>"} · Correo ${transporte ? `<b>activo</b> (avisos a ${escHtml(CORREO_VENTAS)}) · <a href="/admin/probar-correo">Enviar correo de prueba</a>` : "<b>apagado</b> (faltan SMTP_HOST / SMTP_USER / SMTP_PASS)"} · Facturas ${FACTURAPI_KEY ? (FACTURAPI_KEY.startsWith("sk_test") ? "<b>modo PRUEBA</b>" : "<b>activas</b>") : "<b>apagadas</b> (falta FACTURAPI_KEY)"} · <a href="/admin/salir">Salir</a></p>
${aviso ? `<div class="aviso ${aviso.startsWith("Error") ? "mal" : ""}">${escHtml(aviso)}</div>` : ""}
<nav>${ETAPAS.map(([k, t]) => `<a href="?clave=${clave}&ver=${k}" class="${k === ver ? "on" : ""}">${t}<i>${cuenta[k]}</i></a>`).join("")}</nav>
${resumen}
${tarjetas || '<p class="vacio">No hay pedidos en esta lista.</p>'}
</body></html>`;
}

function responderAdmin(res, html) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(html);
}

app.get("/admin/pedidos", (req, res) => {
  if (!esAdmin(req)) return irA(res, "/admin");
  // old links with ?clave=...: remember this browser and remove the key from the address bar
  if (req.query.clave) {
    ponerCookieAdmin(req, res, tokenAdmin(), 30 * 86400);
    return irA(res, "/admin/pedidos" + (req.query.ver ? "?ver=" + encodeURIComponent(req.query.ver) : ""));
  }
  responderAdmin(res, paginaAdmin(req, String(req.query.aviso || "").slice(0, 400)));
});

// opening an order's address directly (refresh, back button, reopened tab): go to the list
app.get("/admin/pedidos/:ref", (req, res) => {
  irA(res, "/admin/pedidos" + (req.query.ver ? "?ver=" + encodeURIComponent(req.query.ver) : ""));
});

app.post("/admin/pedidos/:ref", async (req, res) => {
  req.body = req.body || {};
  if (!esAdmin(req)) return irA(res, "/admin");
  req.query.clave = req.body.clave;
  if (req.params.ref === "todos" && req.body.accion === "pagado_syscom_todos") {
    let n = 0;
    for (const ref of String(req.body.refs || "").split(",")) {
      const e = leerPedido(ref.trim());
      if (!e || etapaAdmin(e.pedido) !== "pagar") continue;
      e.pedido.syscom_pagado = new Date().toISOString();
      guardarPedido(e.archivo, e.pedido);
      n++;
    }
    return responderAdmin(res, paginaAdmin(req, n ? `${n} pedido(s) marcados como pagados a Syscom.` : "Ya estaban marcados como pagados a Syscom (revisa la pestaña Esperando guía)."));
  }
  const enc = leerPedido(req.params.ref);
  if (!enc) return responderAdmin(res, paginaAdmin(req, "Error: pedido no encontrado"));
  const { archivo, pedido } = enc;
  let aviso = "";
  const accion = req.body.accion;
  if (accion === "pagado_syscom") {
    pedido.syscom_pagado = new Date().toISOString();
    aviso = `${pedido.referencia}: marcado como pagado a Syscom.`;
  } else if (accion === "guia") {
    const numero = limpio(req.body.guia, 40).replace(/\s+/g, "");
    const fletera = limpio(req.body.fletera, 40);
    if (!numero) return responderAdmin(res, paginaAdmin(req, "Error: escribe el número de guía"));
    const nombre = NOMBRE_FLETERA[fletera] || fletera;
    pedido.guia = { numero, fletera: nombre, url: urlRastreo(nombre, numero), fecha: new Date().toISOString() };
    if (!pedido.syscom_pagado) pedido.syscom_pagado = pedido.guia.fecha; // Syscom only ships paid orders
    guardarPedido(archivo, pedido);
    pedido.correo_envio = (await correoEnvio(pedido)) ? new Date().toISOString() : null;
    aviso = pedido.correo_envio
      ? `${pedido.referencia}: guía guardada y correo enviado a ${pedido.cliente.email}.`
      : `${pedido.referencia}: guía guardada. El correo NO se envió (revisa SMTP); el cliente sí la ve en su cuenta y en Rastrear pedido.`;
  } else if (accion === "entregado") {
    pedido.entregado = new Date().toISOString();
    guardarPedido(archivo, pedido);
    await avisarEntregado(archivo, pedido);
    aviso = `${pedido.referencia}: marcado como entregado${pedido.correo_entregado ? ` y correo enviado a ${pedido.cliente.email}` : " (correo NO enviado: revisa SMTP)"}.`;
  } else {
    return responderAdmin(res, paginaAdmin(req, "Error: acción desconocida"));
  }
  guardarPedido(archivo, pedido);
  // back to the list with a normal address, so refreshing never repeats the action
  const ver = ETAPAS.some(([k]) => k === req.query.ver) ? req.query.ver : "pagar";
  irA(res, `/admin/pedidos?ver=${ver}&aviso=${encodeURIComponent(aviso)}`);
});

// Admin: see exactly what Syscom's invoice data says about one order (guía, delivery status)
//   https://api.solutelecom.mx/admin/factura-cruda/7657347   (any part of the Syscom folio)
app.get("/admin/factura-cruda/:folio", async (req, res) => {
  if (!esAdmin(req)) return res.sendStatus(403);
  const buscado = String(req.params.folio || "").replace(/[^0-9A-Za-z-]/g, "");
  if (buscado.length < 5) return res.status(400).json({ error: "escribe al menos 5 caracteres del folio" });
  try {
    const d = await syscomGet(process.env.SYSCOM_FACTURAS_RUTA || "/facturas");
    const lista = Array.isArray(d) ? d : d.facturas || d.data || [];
    const f = lista.find((x) => JSON.stringify(x).includes(buscado));
    res.json({
      campos_respuesta: Array.isArray(d) ? "lista" : Object.keys(d || {}),
      facturas_recibidas: lista.length,
      campos_factura: f ? Object.keys(f) : null,
      factura: f || null,
    });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

// =========================================================
// Automatic shipping updates
// 1) Every hour, Syscom's invoices (/facturas) give the guía as soon as Syscom ships:
//    it is saved on the order and the customer is emailed. On by default (SYSCOM_GUIAS_AUTO=no turns it off).
//    Syscom's real format (checked Nov 26, 2026):
//    entrega.proceso_entrega: [{ guias: "385094807475", fletera: "FEDEX TERRESTRE", estado: "Enviado", fecha }]
// 2) Delivered: if Syscom's "estado" ever says "Entregado", the order is marked delivered.
// 3) FedEx guías: with FEDEX_API_KEY + FEDEX_SECRET (free, developer.fedex.com, Track API),
//    the server asks FedEx every 2 hours and marks the order delivered when FedEx does.
// =========================================================
function pedidosEnCurso() {
  const lista = [];
  for (const f of fs.readdirSync(CARPETA_PEDIDOS)) {
    if (!/^web-\d+\.json$/.test(f)) continue;
    const enc = leerPedido(f.replace(/\.json$/, ""));
    if (!enc) continue;
    const p = enc.pedido;
    if (p.entregado || !String(p.estado || "").startsWith("pagado")) continue;
    lista.push(enc);
  }
  return lista;
}

function marcarEntregado(enc, fecha, fuente, detalle) {
  const p = enc.pedido;
  if (p.entregado) return;
  const t = Date.parse(fecha);
  p.entregado = isNaN(t) ? new Date().toISOString() : new Date(t).toISOString();
  p.entrega_confirmada = { fuente, detalle: detalle || "", revisado: new Date().toISOString() };
  guardarPedido(enc.archivo, p);
  console.log(`Entregado (${fuente}): ${p.referencia}${detalle ? " · " + detalle : ""}`);
  avisarEntregado(enc.archivo, p).catch((e) => console.error("Correo de entregado:", e.message));
}

async function facturasSyscom() {
  const ruta = process.env.SYSCOM_FACTURAS_RUTA || "/facturas";
  const d = await syscomGet(ruta);
  let lista = d.facturas || [];
  // newest invoices come first; one more page covers a busy week
  if (Number(d.paginas) > 1) {
    try {
      const d2 = await syscomGet(ruta + (ruta.includes("?") ? "&" : "?") + "pagina=2");
      lista = lista.concat(d2.facturas || []);
    } catch (e) { /* page 1 is enough */ }
  }
  return lista;
}

async function buscarGuiasSyscom() {
  if (process.env.SYSCOM_GUIAS_AUTO === "no" || !SYSCOM_TOKEN) return;
  const enCurso = pedidosEnCurso().filter((e) => e.pedido.syscom && e.pedido.syscom.folio_pedido);
  if (!enCurso.length) return;
  try {
    const facturas = await facturasSyscom();
    for (const enc of enCurso) {
      const p = enc.pedido;
      const fac = facturas.find((x) => x.folio_pedido === p.syscom.folio_pedido);
      const envios = ((fac && fac.entrega && fac.entrega.proceso_entrega) || []).filter(
        (e) => /^[A-Z0-9]{8,}$/.test(String(e.guias || "").trim()) && !/interno/i.test(e.fletera || "")
      );
      if (!envios.length) continue;
      const e = envios[envios.length - 1];
      if (!(p.guia && p.guia.numero)) {
        const numero = String(e.guias).trim();
        p.guia = { numero, fletera: e.fletera, url: urlRastreo(e.fletera, numero), fecha: new Date().toISOString(), auto: true };
        if (!p.syscom_pagado) p.syscom_pagado = p.guia.fecha; // Syscom only ships paid orders
        guardarPedido(enc.archivo, p);
        p.correo_envio = (await correoEnvio(p)) ? new Date().toISOString() : null;
        guardarPedido(enc.archivo, p);
        console.log(`Guía encontrada para ${p.referencia}: ${e.fletera} ${numero}`);
      }
      // delivered: Syscom writes it in "estado" or "mensaje" of a delivery step ("Entregado")
      const pasos = (fac.entrega && fac.entrega.proceso_entrega) || [];
      const ent = pasos.find((x) => /\bentregad[oa]\b/i.test(`${x.estado || ""} ${x.mensaje || ""}`) && !/\bno entregad/i.test(`${x.estado || ""} ${x.mensaje || ""}`));
      if (ent) marcarEntregado(enc, ent.fecha, "Syscom", ent.estado || ent.mensaje);
    }
  } catch (e) {
    console.error("Guías Syscom:", e.message);
  }
}
setTimeout(buscarGuiasSyscom, 2 * 60 * 1000).unref();
setInterval(buscarGuiasSyscom, 60 * 60 * 1000).unref();

// ----- FedEx Track API (optional) -----
const FEDEX_API = process.env.FEDEX_API_URL || "https://apis.fedex.com";
let tokenFedex = { valor: "", vence: 0 };
async function fedexToken() {
  if (tokenFedex.valor && Date.now() < tokenFedex.vence) return tokenFedex.valor;
  const r = await fetch(FEDEX_API + "/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: process.env.FEDEX_API_KEY, client_secret: process.env.FEDEX_SECRET }),
    signal: AbortSignal.timeout(15000),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.access_token) throw new Error("FedEx no dio acceso (revisa FEDEX_API_KEY y FEDEX_SECRET): " + r.status);
  tokenFedex = { valor: d.access_token, vence: Date.now() + Math.max(60, Number(d.expires_in || 3600) - 120) * 1000 };
  return tokenFedex.valor;
}

async function revisarEntregasFedex() {
  if (!process.env.FEDEX_API_KEY || !process.env.FEDEX_SECRET) return;
  const lista = pedidosEnCurso().filter((e) => e.pedido.guia && /fedex/i.test(e.pedido.guia.fletera || "") && e.pedido.guia.numero);
  if (!lista.length) return;
  try {
    const token = await fedexToken();
    for (let i = 0; i < lista.length; i += 30) {
      const grupo = lista.slice(i, i + 30);
      const r = await fetch(FEDEX_API + "/track/v1/trackingnumbers", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token, "X-locale": "es_MX" },
        body: JSON.stringify({ includeDetailedScans: false, trackingInfo: grupo.map((e) => ({ trackingNumberInfo: { trackingNumber: e.pedido.guia.numero } })) }),
        signal: AbortSignal.timeout(20000),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error("FedEx respondió " + r.status);
      for (const c of (d.output && d.output.completeTrackResults) || []) {
        const res = (c.trackResults || [])[0] || {};
        const enc = grupo.find((e) => e.pedido.guia.numero === c.trackingNumber);
        if (!enc) continue;
        const st = res.latestStatusDetail || {};
        enc.pedido.guia.estado_paqueteria = { codigo: st.code || "", texto: st.description || st.statusByLocale || "", revisado: new Date().toISOString() };
        guardarPedido(enc.archivo, enc.pedido);
        if (st.code === "DL") {
          const f = (res.dateAndTimes || []).find((x) => x.type === "ACTUAL_DELIVERY");
          const quien = res.deliveryDetails && res.deliveryDetails.receivedByName;
          marcarEntregado(enc, f && f.dateTime, "FedEx", quien ? "Recibió: " + quien : "");
        }
      }
    }
  } catch (e) {
    console.error("Rastreo FedEx:", e.message);
  }
}
setTimeout(revisarEntregasFedex, 3 * 60 * 1000).unref();
setInterval(revisarEntregasFedex, 2 * 60 * 60 * 1000).unref();

// Always answer with JSON, and print the real error in this window
// Quick check that the server is up: https://api.solutelecom.mx/salud
app.get("/salud", (req, res) => res.json({ ok: true, catalogo: catalogoListo, productos: productos.size, hora: new Date().toISOString() }));

app.use((req, res) => res.status(404).json({ error: "Ruta no encontrada" }));
// Safety net: an unexpected error is written to the logs instead of stopping the whole server
process.on("unhandledRejection", (e) => console.error("Error sin atrapar (el servidor sigue funcionando):", e && e.stack ? e.stack : e));
process.on("uncaughtException", (e) => console.error("Excepción sin atrapar (el servidor sigue funcionando):", e && e.stack ? e.stack : e));

app.use((err, req, res, next) => {
  console.error("Error del servidor:", err);
  res.status(500).json({ error: "Error del servidor" });
});

const PUERTO = Number(process.env.PORT) || 3001; // the host sets PORT online
app.listen(PUERTO, () => console.log(`Server running on port ${PUERTO}`));
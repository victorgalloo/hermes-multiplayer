// Hermes Multiplayer OS · escritorio interactivo. Las cifras salen de Supabase; nada de aquí escribe en la base.
(() => {
'use strict';
const $ = id => document.getElementById(id);
const C = window.CM_CONFIG || {};
const APP = window.HM_APP || './';
const REPO = C.repo || 'https://github.com/victorgalloo/hermes-multiplayer';
const num = n => Number(n || 0).toLocaleString('es-MX');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const G = {
  Comercial: { e: '💼', q: 'Prospecta, da seguimiento y prepara cada llamada.', s: ['Prospección', 'Seguimiento', 'Pre-llamada', 'Propuestas'], d: 'Lee conversaciones y pipeline; no ve cobranza.' },
  Administración: { e: '🧾', q: 'Contratos, cobranza y control del gasto en modelos.', s: ['Contratos', 'Cobranza', 'Presupuesto de tokens'], d: 'Lee consumo y accesos; no ve conversaciones de clientes.' },
  Implementación: { e: '🛠️', q: 'Da de alta al cliente y deja su cuenta configurada.', s: ['Alta de cliente', 'Configuración', 'Capacitación'], d: 'Lee la ficha del cliente; escribe solo en su cuenta.' },
  Operación: { e: '⚙️', q: 'Atiende el día a día: conversaciones, citas y errores.', s: ['Conversaciones', 'Citas', 'Monitoreo de errores'], d: 'Datos personales ocultos antes de llegar a un modelo.' },
  Diseño: { e: '🎨', q: 'Mismo contexto compartido, con sus skills propias.', s: ['Propuestas y presentaciones', 'Redes y anuncios', 'Video', 'Páginas web'], d: 'Lee tono y cifras aprobadas; no ve datos de clientes.' }
};
const PASOS = [
  ['🙋', 'Persona', 'Alguien del equipo pide algo desde su chat o el tablero.'],
  ['🏢', 'Gerencia', 'La gerencia correcta lo toma con sus subagentes y sus permisos.'],
  ['🗄️', 'Supabase', 'La base oculta datos personales, revisa el presupuesto y lo registra.'],
  ['🤖', 'Modelos', 'Claude reparte el trabajo y los modelos abiertos hacen la talacha. Cada llamada se mide en tokens.'],
  ['📘', 'Skill nueva', 'Si fue algo nuevo, queda escrito como skill para todo el equipo.']
];
const SUGERIDAS = ['¿Cuál es el horario de atención?', '¿Qué documentos necesito para inscribirme?', 'Resume en 3 puntos lo que sabe la empresa'];

const W = {
  inicio: { i: '👋', n: 'Bienvenida', t: 'Bienvenida.md', w: 470, x: .06, y: 40, h: `<h1>Bienvenido al escritorio</h1>
<p>Esto es <b>Hermes Multiplayer</b>: un agente compartido por toda la empresa. Cada área tiene su gerencia de agentes y todas leen el mismo conocimiento.</p>
<p><b>Lo valioso:</b> cada tarea resuelta deja una <b>skill</b>. La siguiente vez no improvisa.</p>
<h2>Pregúntale algo ahora</h2>
<div>${SUGERIDAS.map((q, n) => `<button class="btn s ch" data-ask="${n}">${esc(q)}</button>`).join('')}</div>
<p class="nota">Entra como el Colegio de demostración y manda la pregunta en la demo en vivo.</p>
<h2>Recorrido</h2>
<button class="btn" data-o="flujo">Cómo fluye una tarea</button><button class="btn s" data-o="gerencias">Gerencias</button><button class="btn s" data-o="seguridad">Seguridad</button>` },
  demo: { i: '🚀', n: 'Demo en vivo', t: 'Demo en vivo · Hermes Multiplayer', w: 980, hh: .82, x: .12, y: 10, p0: 1, h: `<iframe title="Demo en vivo" data-src="${APP}"></iframe>` },
  gerencias: { i: '🏢', n: 'Gerencias', t: 'Gerencias de agentes', w: 540, x: .34, y: 60, h: `<div class="tabs" id="gt"></div><div id="gb"></div>` },
  flujo: { i: '🔀', n: 'Cómo fluye', t: 'Cómo fluye una tarea', w: 600, x: .22, y: 110, h: `<div class="prog"><div id="fp"></div></div><div class="flow" id="fl"></div>
<div class="row" id="ft"></div><button class="btn s ch" id="fa">▶ Reproducir</button><button class="btn s ch" data-o="demo">Verlo de verdad en la demo</button>` },
  seguridad: { i: '🔒', n: 'Seguridad', t: 'Seguridad y gobierno de datos', w: 470, x: .55, y: 30, h: `<h1>17 de 17 ataques bloqueados</h1>
<p>Una prueba pública ataca el proyecto real: sin sesión y como un cliente queriendo leer a otro.</p>
<div class="row"><span>🙈</span><div><b>Datos personales ocultos</b><br>Correos, teléfonos, CURP y tarjetas se reemplazan antes de entrar a la fila.</div></div>
<div class="row"><span>🚪</span><div><b>Una sola puerta</b><br>Cada organización ve solo lo suyo y todo queda en bitácora.</div></div>
<div class="row"><span>🧾</span><div><b>Mejor que licencias sueltas</b><br>Con cuentas personales nadie sabe qué dato salió ni cuánto se gastó. Aquí sí.</div></div>
<a class="btn" target="_blank" rel="noopener" href="${REPO}/blob/main/pruebas/seguridad.py">Ver la prueba</a><a class="btn s" target="_blank" rel="noopener" href="${REPO}/blob/main/docs/SEGURIDAD.md">Leer el porqué</a>` },
  sala: { i: '📡', n: 'Sala en vivo', t: 'Sala en vivo · últimas tareas', w: 460, x: .6, y: 150, h: `<p class="nota" style="margin:0 0 6px">Solo tipo de equipo, estado y tokens. Los textos son de cada equipo.</p><div id="sala"><p class="nota">Cargando.</p></div>` },
  video: { i: '🧠', n: 'Conocimiento', t: 'conocimiento-crece.mp4', w: 860, x: .1, y: 20, p0: 1, h: `<video data-src="media/conocimiento-crece.mp4" poster="media/conocimiento-crece.jpg" controls loop muted playsinline></video>` },
  subtenants: { i: '🌱', n: 'Subtenants', t: 'De SuperLeads a cada cliente', w: 440, x: .08, y: 200, h: `<p>Primero SuperLeads lo vive por dentro. Después cada cliente recibe la misma estructura como su propio espacio.</p>
<div class="row"><span>📋</span><div><b>Hereda la plantilla</b><br>Gerencias, subagentes y reglas de datos ya probadas.</div></div>
<div class="row"><span>🧠</span><div><b>Hereda las skills, no los datos</b><br>Los procedimientos viajan; la información de cada quien no.</div></div>
<div class="row"><span>🔐</span><div><b>Su conocimiento es suyo</b><br>Solo sube a la base compartida si un admin lo aprueba y sin datos personales.</div></div>
<p class="nota"><span class="pill av">Planeado</span> La demo de hoy muestra la empresa, sus áreas y dos clientes de ejemplo.</p>` },
  tableros: { i: '📊', n: 'Tableros', t: 'Tableros', w: 420, x: .62, y: 240, h: `<p>Cinco vistas en vivo desde Supabase, cada quien con lo de su organización:</p>
${['Decisiones', 'Operación', 'Administración', 'Devs', 'Ciberseguridad'].map(x => `<span class="pill">${x}</span>`).join('')}
<p class="nota" style="margin-top:10px">Se ven con sesión. Entra en la demo como «Admin de la empresa».</p><button class="btn" data-o="demo">Abrir la demo</button>` },
  terminal: { i: '⌨️', n: 'Terminal', t: 'hermes · terminal', w: 520, x: .4, y: 180, p0: 1, h: `<div class="term" id="term"><div class="o" id="to"></div><form id="tf" autocomplete="off"><span>hermes&gt;</span><input id="ti" aria-label="Comando" spellcheck="false"></form></div>` },
  codigo: { i: '🐙', n: 'Código', t: 'Código y documentos', w: 400, x: .5, y: 90, h: `<p>Todo el código es público.</p>
<a class="btn" target="_blank" rel="noopener" href="${REPO}">Repositorio en GitHub</a><a class="btn s" target="_blank" rel="noopener" href="${REPO}/blob/main/docs/ARQUITECTURA.md">Arquitectura</a><a class="btn s" target="_blank" rel="noopener" href="${REPO}/blob/main/docs/COMO-LO-HICIMOS.md">Cómo lo hicimos</a>` }
};

// ── Escritorio y ventanas ──
const desk = $('desk'), tareas = $('tareas');
let z = 100, activa = null;
const BAR = 38, DOCK = 46;
for (const k in W) {
  const w = W[k], b = document.createElement('button');
  b.className = 'ico'; b.type = 'button'; b.dataset.o = k; b.innerHTML = `<span>${w.i}</span>${w.n}`; desk.appendChild(b);
  const d = document.createElement('section');
  d.className = 'win'; d.id = 'w-' + k; d.setAttribute('aria-label', w.t);
  d.innerHTML = `<div class="tb"><span class="t">${w.i} ${w.t}</span><i data-m="min" title="Minimizar">_</i><i data-m="max" title="Maximizar">□</i><i data-m="x" title="Cerrar">✕</i></div><div class="bd${w.p0 ? ' p0' : ''}">${w.h}</div>`;
  document.body.appendChild(d);
  d.addEventListener('pointerdown', () => foco(k));
  const tb = d.querySelector('.tb');
  tb.addEventListener('dblclick', e => { if (!e.target.dataset.m) d.classList.toggle('max'); });
  tb.addEventListener('pointerdown', e => {
    if (e.target.dataset.m || d.classList.contains('max') || innerWidth < 700) return;
    const ox = e.clientX - d.offsetLeft, oy = e.clientY - d.offsetTop;
    tb.setPointerCapture(e.pointerId);
    const mv = ev => {
      d.style.left = Math.max(80 - d.offsetWidth, Math.min(innerWidth - 80, ev.clientX - ox)) + 'px';
      d.style.top = Math.max(BAR, Math.min(innerHeight - DOCK - 40, ev.clientY - oy)) + 'px';
    };
    tb.addEventListener('pointermove', mv);
    tb.addEventListener('pointerup', () => tb.removeEventListener('pointermove', mv), { once: true });
  });
  tb.addEventListener('click', e => {
    const m = e.target.dataset.m; if (!m) return;
    if (m === 'x') cerrar(k); else if (m === 'min') { d.classList.remove('on'); d.dataset.min = 1; activa = null; dock(); } else d.classList.toggle('max');
  });
}
function foco(k) {
  const d = $('w-' + k); d.style.zIndex = ++z; activa = k;
  document.querySelectorAll('.win.act').forEach(x => x.classList.remove('act')); d.classList.add('act'); dock();
}
function abrir(k) {
  const d = $('w-' + k), w = W[k]; if (!d) return false;
  if (!d.dataset.puesta) {
    const ancho = Math.min(w.w, innerWidth - 16);
    d.style.width = ancho + 'px';
    if (w.hh) d.style.height = Math.round((innerHeight - BAR - DOCK) * w.hh) + 'px';
    d.style.left = Math.max(8, Math.min(Math.round(innerWidth * w.x), innerWidth - ancho - 8)) + 'px';
    d.style.top = (BAR + w.y) + 'px';
    d.dataset.puesta = 1;
  }
  d.classList.add('on'); delete d.dataset.min; d.dataset.abierta = 1; foco(k);
  d.querySelectorAll('[data-src]').forEach(m => { if (!m.getAttribute('src')) m.src = m.dataset.src; });
  if (k === 'video') d.querySelector('video').play().catch(() => {});
  if (k === 'sala') sala();
  if (k === 'terminal') setTimeout(() => $('ti').focus(), 50);
  if (k === 'flujo' && !d.dataset.visto) { d.dataset.visto = 1; reproducir(); }
  return true;
}
function cerrar(k) {
  const d = $('w-' + k); d.classList.remove('on', 'max'); delete d.dataset.abierta; delete d.dataset.min;
  const v = d.querySelector('video'); if (v) v.pause();
  if (activa === k) activa = null; dock();
}
function dock() {
  tareas.innerHTML = Object.keys(W).filter(k => $('w-' + k).dataset.abierta).map(k =>
    `<button class="tk${k === activa ? ' a' : ''}${$('w-' + k).dataset.min ? ' min' : ''}" data-tk="${k}">${W[k].i} ${W[k].n}</button>`).join('');
}
document.addEventListener('click', e => {
  const o = e.target.closest('[data-o]'); if (o) { e.preventDefault(); abrir(o.dataset.o); return; }
  const t = e.target.closest('[data-tk]');
  if (t) { const k = t.dataset.tk, d = $('w-' + k); if (k === activa && d.classList.contains('on')) { d.classList.remove('on'); d.dataset.min = 1; activa = null; dock(); } else abrir(k); return; }
  const a = e.target.closest('[data-ask]'); if (a) preguntar(SUGERIDAS[a.dataset.ask]);
});
document.addEventListener('keydown', e => {
  const enCampo = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  if (e.key === 'Escape' && activa) cerrar(activa);
  else if (e.key === '/' && !enCampo) { e.preventDefault(); abrir('terminal'); }
});

// ── Gerencias ──
const gt = $('gt'), gb = $('gb');
function ger(n) {
  const g = G[n]; [...gt.children].forEach(b => b.classList.toggle('a', b.dataset.g === n));
  gb.innerHTML = `<p><b>${g.e} ${n}.</b> ${g.q}</p><h2>Subagentes</h2>${g.s.map(s => `<span class="pill">${s}</span>`).join('')}
<h2>Gobierno de datos</h2><div class="row"><span>🛡️</span><div>${g.d}</div></div>
<p class="nota"><span class="pill av">Diseño de la arquitectura</span> Todas leen el mismo contexto compartido de la empresa.</p>`;
}
Object.keys(G).forEach(n => { const b = document.createElement('button'); b.dataset.g = n; b.textContent = G[n].e + ' ' + n; b.onclick = () => ger(n); gt.appendChild(b); });
ger('Comercial');

// ── Flujo de una tarea ──
const fl = $('fl'); let fi = 0, ft = null;
fl.innerHTML = PASOS.map((p, i) => `<button type="button" data-f="${i}"><small>${p[0]}</small>${p[1]}</button>`).join('');
function paso(i) {
  fi = i; [...fl.children].forEach((b, n) => b.classList.toggle('a', n === i));
  $('fp').style.width = ((i + 1) / PASOS.length * 100) + '%';
  $('ft').innerHTML = `<span>${i + 1}</span><div><b>${PASOS[i][1]}</b><br>${PASOS[i][2]}</div>`;
}
function reproducir() { clearInterval(ft); paso(0); ft = setInterval(() => { if (fi >= PASOS.length - 1) return clearInterval(ft); paso(fi + 1); }, 1800); }
fl.addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (b) { clearInterval(ft); paso(+b.dataset.f); } });
$('fa').onclick = reproducir; paso(0);

// ── Video del encabezado ──
const vid = $('vid'), vb = $('vid-b');
const alterna = () => { if (vid.paused) vid.play(); else vid.pause(); };
vid.addEventListener('click', alterna); vb.addEventListener('click', alterna);
vid.addEventListener('pause', () => vb.textContent = 'Reproducir'); vid.addEventListener('play', () => vb.textContent = 'Pausar');

// ── Datos en vivo (solo lectura, con la llave pública) ──
const sb = (C.url && window.supabase) ? window.supabase.createClient(C.url, C.anonKey, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'hm-os' } }) : null;
let ultimo = null;
async function cifras() {
  if (!sb || document.hidden) return;
  const { data, error } = await sb.rpc('cm_resumen_publico');
  if (error || !data) { $('vivo-t').textContent = 'Sin conexión a la base'; if (!ultimo) $('cifras-nota').textContent = 'No se pudieron leer las cifras de la base.'; return; }
  ultimo = data; $('vivo-t').textContent = 'En vivo desde Supabase';
  const c = [['Organizaciones', data.orgs], ['Notas compartidas', data.notas], ['Tareas resueltas', data.tareas_listas], ['Tokens medidos', Number(data.tokens_frontera || 0) + Number(data.tokens_abiertos || 0)]];
  $('cifras').innerHTML = c.map(([t, n]) => `<div class="cifra"><b>${num(n)}</b><span>${t}</span></div>`).join('');
}
const TIPO = { cliente: 'Un cliente', area: 'Un área interna', empresa: 'La empresa' };
const ESTADO = { en_fila: 'en fila', trabajando: 'trabajando', lista: 'lista', rechazada: 'rechazada' };
const hace = s => s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h`;
async function sala() {
  if (!sb || document.hidden || !$('w-sala').classList.contains('on')) return;
  const { data, error } = await sb.rpc('cm_actividad_publica');
  if (error || !Array.isArray(data)) { $('sala').innerHTML = '<p class="nota">No se pudo leer la sala.</p>'; return; }
  $('sala').innerHTML = data.length ? data.map(t => `<div class="fila ${esc(t.estado)}"><span class="pt"></span><b>${TIPO[t.tipo] || 'Un equipo'}</b><span>${ESTADO[t.estado] || esc(t.estado)}</span><span>${num(t.tokens)} tokens</span><span class="cu">hace ${hace(t.hace_s)}</span></div>`).join('')
    : '<p class="nota">Todavía nadie pide nada. Sé el primero.</p>';
}
if (sb) { cifras(); setInterval(cifras, 5000); setInterval(sala, 5000); } else { $('vivo-t').textContent = 'Sin configuración'; $('cifras-nota').textContent = 'No cargó la configuración de Supabase.'; }

// ── Preguntar desde el escritorio: manda la pregunta dentro de la demo incrustada ──
function preguntar(q) {
  abrir('demo');
  const f = $('w-demo').querySelector('iframe');
  const manda = () => setTimeout(() => {
    try {
      const d = f.contentDocument, priv = d.getElementById('privado');
      if (priv && !priv.hidden) { d.getElementById('pedir-texto').value = q; d.getElementById('f-pedir').requestSubmit(); }
      else { d.getElementById('j-texto').value = q; d.getElementById('f-juega').requestSubmit(); }
    } catch (e) { /* otro origen o la demo cambió: queda abierta para preguntar a mano */ }
  }, 1500);
  let listo = false; try { listo = f.contentDocument && f.contentDocument.readyState === 'complete' && !!f.contentDocument.getElementById('f-juega'); } catch (e) {}
  if (listo) manda(); else f.addEventListener('load', manda, { once: true });
}

// ── Terminal ──
const to = $('to');
const di = h => { to.innerHTML += h + '\n'; $('term').scrollTop = 1e6; };
const AYUDA = `<b>ayuda</b>      esta lista\n<b>abrir</b> x    ${Object.keys(W).join(', ')}\n<b>cifras</b>     lo que hay en la base ahora\n<b>preguntar</b>  manda una pregunta a la demo\n<b>limpiar</b>    borra la pantalla`;
di('Hermes Multiplayer OS. Escribe <b>ayuda</b>.');
$('term').addEventListener('click', () => $('ti').focus());
$('tf').addEventListener('submit', e => {
  e.preventDefault(); const v = $('ti').value.trim(); $('ti').value = ''; if (!v) return;
  di('<span style="color:#6fd39b">hermes&gt;</span> ' + esc(v));
  const [c, ...r] = v.split(/\s+/), a = r.join(' '), cmd = c.toLowerCase();
  if (cmd === 'ayuda' || cmd === 'help') di(AYUDA);
  else if (cmd === 'limpiar' || cmd === 'clear') to.innerHTML = '';
  else if (cmd === 'cifras') di(ultimo ? Object.entries(ultimo).map(([k, n]) => `${k.padEnd(18)} <b>${num(n)}</b>`).join('\n') : 'Todavía no llegan las cifras de la base.');
  else if (cmd === 'preguntar') { if (a) { di('Mandando a la demo.'); preguntar(a.slice(0, 400)); } else di('Uso: preguntar ¿cuál es el horario?'); }
  else if (cmd === 'abrir' || W[cmd]) { const k = (W[cmd] ? cmd : a.toLowerCase()); di(W[k] ? (abrir(k), 'Abierto: ' + W[k].n) : 'No existe esa ventana. Prueba: ' + Object.keys(W).join(', ')); if (W[k] && k !== 'terminal') return; }
  else di('No conozco ese comando. Escribe <b>ayuda</b>.');
  $('ti').focus();
});

const reloj = () => $('clk').textContent = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
reloj(); setInterval(reloj, 20000);
const h = location.hash.slice(1); if (W[h]) abrir(h);
})();

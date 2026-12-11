// Hermes Multiplayer · pantalla única. Todo lo que se ve sale de Supabase; lo que NO se ve, lo decide RLS.
(() => {
'use strict';
const C = window.CM_CONFIG || {};
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = n => Number(n || 0).toLocaleString('es-MX');
const hora = f => new Date(f).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
const ROL = { admin_empresa: 'admin de la empresa', admin_org: 'admin', miembro: 'miembro', lector: 'lector' };
const EST = { en_fila: 'En fila', trabajando: 'Trabajando…', lista: 'Lista', rechazada: 'Rechazada' };
const ORDEN = { empresa: 0, area: 1, cliente: 2 };
const S = { $, esc, num, ROL, user: null, mias: [], orgs: [], modelos: [], notas: [], total: 0, tareas: [], consumo: {}, factura: [], adminOrgs: [], pideEn: [] };

const msg = S.msg = (id, texto, mal) => { const e = $(id); if (!e) return; e.textContent = texto || ''; e.className = 'msg' + (mal ? ' mal' : texto ? ' bien' : ''); };
if (!C.url || !window.supabase) { msg('msg-publico', 'No cargó la configuración o la librería de Supabase.', true); return; }
const sb = S.sb = window.supabase.createClient(C.url, C.anonKey);
S.org = id => S.orgs.find(o => o.id === id);
S.nombreOrg = id => (S.org(id) || {}).nombre || 'otra organización';
S.modelo = id => S.modelos.find(m => m.id === id) || { id, nombre: id, tipo: '' };
S.opts = (lista, sel) => lista.map(([v, t]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`).join('');
S.rpc = async (fn, args, msgId, ok) => {
  const { data, error } = await sb.rpc(fn, args || {});
  if (error) { msg(msgId, error.message, true); return null; }
  if (ok) msg(msgId, ok);
  return data ?? true;
};

// ── Sin sesión: contadores públicos (solo conteos) y botones de demo ──
async function contadores() {
  if (S.user) return;
  const { data, error } = await sb.rpc('cm_resumen_publico');
  if (error || !data) return;
  const c = [['Organizaciones', data.orgs], ['Clientes', data.clientes], ['Usuarios', data.usuarios], ['Notas de conocimiento', data.notas],
    ['Tareas pedidas', data.tareas], ['Tareas listas', data.tareas_listas], ['Tokens · modelos de frontera', data.tokens_frontera], ['Tokens · modelos abiertos', data.tokens_abiertos]];
  $('contadores').innerHTML = c.map(([t, n]) => `<div class="cont"><b>${num(n)}</b><span>${t}</span></div>`).join('');
}
async function entrar(correo, pass, registrar) {
  msg('msg-publico', registrar ? 'Registrando…' : 'Entrando…');
  const r = registrar ? await sb.auth.signUp({ email: correo, password: pass }) : await sb.auth.signInWithPassword({ email: correo, password: pass });
  if (r.error) return msg('msg-publico', r.error.message, true);
  if (registrar && !r.data.session) return msg('msg-publico', 'Cuenta creada. Ahora entra con tu correo y contraseña.');
  msg('msg-publico', '');
}
$('demos').innerHTML = (C.demos || []).map((d, i) => `<button type="button" class="sec" data-demo="${i}">${esc(d.etiqueta)}</button>`).join('');
$('demos').addEventListener('click', e => { const b = e.target.closest('[data-demo]'); if (b) entrar(C.demos[b.dataset.demo].correo, C.demoPass, false); });
$('f-entrar').addEventListener('submit', e => { e.preventDefault(); entrar($('en-correo').value.trim(), $('en-pass').value, (e.submitter || {}).dataset?.accion === 'registrar'); });
if (C.repo) $('liga-repo').href = C.repo;

// ── Portada interactiva: elegir equipo, tocar una pregunta y entrar ya pidiendo; y la sala en vivo (solo conteos) ──
const JUEGA = (C.demos || []).map((d, i) => ({ i, d })).filter(x => !/admin/i.test(x.d.correo));
const SUGERIDAS = ['¿Cuál es el horario de atención?', '¿Qué documentos necesito para inscribirme?', 'Resume en 3 puntos lo que sabe la empresa'];
let equipo = (JUEGA.find(x => /colegio/i.test(x.d.correo)) || JUEGA[0] || {}).i;
const pintaEquipos = () => { $('j-equipos').innerHTML = JUEGA.map(x => `<button type="button" class="chipb${x.i === equipo ? ' act' : ''}" data-eq="${x.i}" aria-pressed="${x.i === equipo}">${esc(x.d.etiqueta)}</button>`).join(''); };
pintaEquipos();
$('j-preguntas').innerHTML = SUGERIDAS.map((q, n) => `<button type="button" class="chipb" data-q="${n}">${esc(q)}</button>`).join('');
function jugar(texto) {
  texto = (texto || '').trim();
  if (!texto || equipo == null) return;
  try { sessionStorage.setItem('cm_pendiente', texto.slice(0, 400)); } catch (e) {}
  entrar(C.demos[equipo].correo, C.demoPass, false);
}
$('j-equipos').addEventListener('click', e => { const b = e.target.closest('[data-eq]'); if (b) { equipo = Number(b.dataset.eq); pintaEquipos(); } });
$('j-preguntas').addEventListener('click', e => { const b = e.target.closest('[data-q]'); if (b) jugar(SUGERIDAS[b.dataset.q]); });
$('f-juega').addEventListener('submit', e => { e.preventDefault(); jugar($('j-texto').value); });
const TIPO = { cliente: 'Un cliente', area: 'Un área interna', empresa: 'La empresa' };
const ESTADO = { en_fila: 'en fila', trabajando: 'trabajando…', lista: 'lista', rechazada: 'rechazada' };
const hace = s => s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h`;
async function sala() {
  if (S.user) return;
  const { data, error } = await sb.rpc('cm_actividad_publica');
  if (error || !Array.isArray(data)) return;
  $('sala').innerHTML = data.length ? data.map(t => `<div class="fila-sala ${t.estado}"><span class="punto"></span><b>${TIPO[t.tipo] || 'Un equipo'}</b><span>${ESTADO[t.estado] || esc(t.estado)}</span><span>${num(t.tokens)} tokens</span><span class="cuando">${hace(t.hace_s)}</span></div>`).join('')
    : '<p class="peq">Todavía nadie pide nada. Sé el primero.</p>';
}

// ── Con sesión ──
async function sesion(user) {
  S.user = user;
  $('publico').hidden = !!user; $('privado').hidden = !user;
  if (S.canal) { sb.removeChannel(S.canal); S.canal = null; }
  // Al cambiar de sesión no queda en la página nada de lo que veía la sesión anterior.
  ['viendo', 'tareas', 'notas', 'orgs', 'precios', 'usuarios', 'invitaciones', 'factura', 'bitacora'].forEach(id => { $(id).innerHTML = ''; });
  ['msg-pedir', 'msg-nota', 'msg-orgs', 'msg-precios', 'msg-usuarios'].forEach(id => msg(id, ''));
  S._tj = ''; S.tareas = []; S.factura = []; S.consumo = {}; S.mias = [];
  if (!user) { sala(); return contadores(); }
  await cargarTodo();
  suscribir();
  // Si venía de la portada con una pregunta, se pide sola en cuanto entra.
  let pend = null;
  try { pend = sessionStorage.getItem('cm_pendiente'); sessionStorage.removeItem('cm_pendiente'); } catch (e) {}
  if (pend && S.pideEn.length) { $('pedir-texto').value = pend; $('f-pedir').requestSubmit(); $('f-pedir').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}
const cargarTodo = S.recargar = async () => {
  const [mi, orgs, mods, notas, total] = await Promise.all([
    sb.from('cm_miembros').select('org_id,rol,nombre,correo').eq('user_id', S.user.id).eq('activo', true),
    sb.from('cm_orgs').select('id,nombre,tipo,padre_id,modelo_orquestador,modelo_talacha,presupuesto_tokens_mes,motor'),
    sb.from('cm_modelos').select('id,nombre,tipo,activo'),
    sb.from('cm_conocimiento').select('id,org_id,alcance,titulo,contenido,autor,creado').order('creado'),
    sb.rpc('cm_total_notas')]);
  S.mias = (mi.data || []).sort((a, b) => (b.rol === 'admin_empresa') - (a.rol === 'admin_empresa'));
  S.orgs = (orgs.data || []).sort((a, b) => ORDEN[a.tipo] - ORDEN[b.tipo] || a.nombre.localeCompare(b.nombre));
  S.modelos = mods.data || []; S.notas = notas.data || []; S.total = total.data || 0;
  S.adminEmpresa = S.mias.some(m => m.rol === 'admin_empresa');
  S.adminOrgs = S.adminEmpresa ? S.orgs.map(o => o.id) : S.mias.filter(m => m.rol === 'admin_org').map(m => m.org_id);
  S.esAdmin = S.adminOrgs.length > 0;
  S.pideEn = S.adminEmpresa ? S.orgs.map(o => o.id) : S.mias.filter(m => m.rol !== 'lector').map(m => m.org_id);
  pintarBase();
  if (!S.mias.length) return;
  await cargarVivo(true);
  if (S.esAdmin && S.cargarAdmin) await S.cargarAdmin();
};

function pintarBase() {
  const m = S.mias[0];
  $('viendo').innerHTML = (m
    ? `<span>Estás viendo como <b>${esc(ROL[m.rol])}</b> de <b>${esc(S.nombreOrg(m.org_id))}</b>: <b id="n-vis">${S.notas.length}</b> notas visibles de <b id="n-tot">${num(S.total)}</b></span>`
    : `<span>${esc(S.user.email)} · sin organización</span>`) + '<button type="button" class="sec mini" id="salir">Salir</button>';
  $('sin-acceso').hidden = !!m; $('con-acceso').hidden = !m; $('admin').hidden = !S.esAdmin;
  if (!m) return;
  $('f-pedir').hidden = !S.pideEn.length; $('solo-lectura').hidden = !!S.pideEn.length;
  $('pedir-org').innerHTML = S.opts(S.pideEn.map(id => [id, S.nombreOrg(id)]), $('pedir-org').value || m.org_id);
  $('l-pedir-org').hidden = S.pideEn.length < 2;
  pintarNotas();
  $('alta-nota').hidden = !S.esAdmin;
  if (S.esAdmin) {
    $('nota-org').innerHTML = S.opts(S.adminOrgs.map(id => [id, S.nombreOrg(id)]), $('nota-org').value);
    $('nota-alcance').innerHTML = S.opts([['org', 'Solo esa organización']].concat(S.adminEmpresa ? [['empresa', 'Toda la empresa']] : []), $('nota-alcance').value);
  }
}

// ── Conocimiento en vivo: Supabase Realtime entrega cada nota nueva solo a quien RLS deja leerla ──
const VIVAS = {};
const horaSeg = f => new Date(f).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
function pintarNotas() {
  const orden = S.notas.slice().sort((a, b) => new Date(b.creado) - new Date(a.creado));
  $('notas').innerHTML = orden.length ? orden.map(n => `<div class="nota${VIVAS[n.id] ? ' nueva' : ''}"><div class="cab"><b>${esc(n.titulo)}</b>
    <span>${VIVAS[n.id] ? `<span class="chip en-vivo">Llegó en vivo · ${horaSeg(VIVAS[n.id])}</span> ` : ''}<span class="chip al-${n.alcance}">${n.alcance === 'empresa' ? 'Toda la empresa' : 'Solo ' + esc(S.nombreOrg(n.org_id))}</span></span></div>
    <p>${esc(n.contenido)}</p></div>`).join('') : '<p class="vacio">No hay notas que puedas ver.</p>';
  const v = $('n-vis'), t = $('n-tot'), ocultas = Math.max(0, S.total - S.notas.length);
  if (v) v.textContent = num(S.notas.length);
  if (t) t.textContent = num(S.total);
  $('ocultas').hidden = !ocultas;
  $('ocultas').textContent = ocultas ? `${num(ocultas)} ${ocultas === 1 ? 'nota existe' : 'notas existen'} en la empresa y no ${ocultas === 1 ? 'es' : 'son'} para tu rol: la base no te ${ocultas === 1 ? 'la' : 'las'} manda, ni en vivo.` : '';
}
function notaViva(p) {
  if (p.eventType === 'DELETE') S.notas = S.notas.filter(n => n.id !== (p.old || {}).id);
  else if (p.new && p.new.id) {
    const i = S.notas.findIndex(n => n.id === p.new.id);
    if (i < 0) S.notas.push(p.new); else S.notas[i] = p.new;
    VIVAS[p.new.id] = Date.now();
  }
  pintarNotas(); totalNotas();
}
async function totalNotas() {
  if (!S.user || !S.mias.length) return;
  const { data, error } = await sb.rpc('cm_total_notas');
  if (error || data == null || Number(data) === Number(S.total)) return;
  S.total = Number(data); pintarNotas();
}
setInterval(totalNotas, 5000);

// ── En vivo: tareas con sus pasos y consumo ──
async function cargarVivo(forzar) {
  if (!S.user || !S.mias.length) return;
  const [t, c, f, a] = await Promise.all([
    sb.from('cm_tareas').select('id,org_id,pregunta,estado,plan,respuesta,motivo,creado').order('creado', { ascending: false }).limit(12),
    sb.rpc('cm_consumo_visible'), sb.rpc('cm_facturacion'), sb.rpc('cm_analitica_modelos')]);
  if (!a.error) pintarAnalitica(a.data || []);
  sb.rpc('cm_seguridad').then(r => { if (!r.error && r.data) pintarSeguridad(r.data); });
  sb.rpc('cm_tableros').then(r => { if (!r.error && r.data) pintarTableros(r.data); });
  if (t.error) return;
  S.tareas = t.data || []; S.factura = f.data || []; S.consumo = {};
  (c.data || []).forEach(r => { S.consumo[r.org_id] = r; });
  const tj = JSON.stringify(S.tareas);
  if (forzar || tj !== S._tj) { S._tj = tj; pintarTareas(); }
  if (S.esAdmin && S.pintarConsumo) S.pintarConsumo();
}
// ── Analítica de modelos: la misma fila de cm_uso que cobra los tokens, servida en vivo; cada llamada va también a PostHog ──
function pintarAnalitica(filas) {
  const seg = ms => ms == null ? 'sin medir' : (ms / 1000).toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' s';
  let tot = 0, ph = 0;
  $('analitica').innerHTML = filas.length ? `<table><thead><tr><th>Modelo</th><th>Llamadas</th><th>Tokens de entrada</th><th>Tokens de salida</th><th>Latencia media</th><th>En PostHog</th></tr></thead><tbody>${filas.map(r => {
    const m = S.modelo(r.modelo); tot += Number(r.llamadas); ph += Number(r.en_posthog);
    return `<tr><td><span class="chip ${esc(m.tipo)}">${esc(m.nombre)}</span></td><td>${num(r.llamadas)}</td><td>${num(r.tokens_entrada)}</td><td>${num(r.tokens_salida)}</td><td>${seg(r.ms_promedio)}</td><td>${num(r.en_posthog)}</td></tr>`;
  }).join('')}</tbody></table>` : '<p class="vacio">Todavía no hay llamadas a modelos en lo que puedes ver.</p>';
  $('analitica-ph').textContent = filas.length ? `${num(ph)} de ${num(tot)} llamadas también están en PostHog LLM Analytics. Allá solo llegan medidas (modelo, tokens, latencia y organización): el texto no sale de Supabase.` : '';
}
// ── Seguridad: conteos reales de lo que la base ocultó, frenó y registró (solo de lo que este rol puede ver) ──
function pintarSeguridad(d) {
  const T = { correo: ['correo', 'correos'], telefono: ['teléfono', 'teléfonos'], curp: ['CURP', 'CURP'], tarjeta: ['tarjeta', 'tarjetas'] };
  const pl = (n, uno, varios) => `<b>${num(n)}</b> ${Number(n) === 1 ? uno : varios}`;
  const tipos = Object.entries(d.por_tipo || {}).map(([k, n]) => `${num(n)} ${(T[k] || [esc(k), esc(k)])[Number(n) === 1 ? 0 : 1]}`).join(' · ');
  $('seguridad').innerHTML = [
    `${pl(d.datos_ocultados, 'dato personal ocultado', 'datos personales ocultados')} en ${pl(d.peticiones_protegidas, 'petición', 'peticiones')} antes de llegar a un modelo${tipos ? ` (${tipos})` : ''}.`,
    `<b>${num(d.llamadas)}</b> llamadas a modelos, cada una registrada con su organización, modelo y tokens.`,
    `<b>${num(d.frenadas)}</b> de <b>${num(d.tareas)}</b> tareas frenadas por las reglas (presupuesto, tope o configuración) sin gastar tokens.`,
    `${pl(d.accesos_activos, 'acceso activo', 'accesos activos')} y ${pl(d.accesos_cortados, 'desactivado', 'desactivados')}. Nadie entra sin invitación.`,
    'Las llaves de los modelos viven en el servidor: ningún usuario ni cliente tiene una.'
  ].map(x => `<li>${x}</li>`).join('');
}
// ── Tableros: los mismos eventos de la base, resumidos para quien decide, opera, administra, programa y cuida ──
function pintarTableros(d) {
  const li = (id, xs) => { $(id).innerHTML = xs.filter(Boolean).map(x => `<li>${x}</li>`).join(''); };
  const tabla = (id, cab, filas, vacio) => { $(id).innerHTML = filas.length ? `<table><thead><tr>${cab.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${filas.map(f => `<tr>${f.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : `<p class="vacio">${vacio}</p>`; };
  const b = n => `<b>${num(n)}</b>`, usd = n => n == null ? 'sin precio' : '$' + Number(n).toLocaleString('es-MX', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + ' USD';
  const seg = s => s == null ? 'sin medir' : Number(s).toLocaleString('es-MX', { maximumFractionDigits: 1 }) + ' s';
  const pct = (a, t) => Number(t) ? Math.round(100 * Number(a) / Number(t)) + '%' : '0%';
  const T = d.tareas || {}, orgs = d.por_org || [], ae = d.es_admin_empresa;
  const tok = (d.por_tipo || []).reduce((s, r) => s + Number(r.tokens), 0), abiertos = (d.por_tipo || []).filter(r => r.tipo === 'abierto').reduce((s, r) => s + Number(r.tokens), 0);
  const sum = k => orgs.some(o => o[k] != null) ? orgs.reduce((s, o) => s + Number(o[k] || 0), 0) : null, costo = sum('costo_usd'), precio = sum('precio_usd');
  const sinPrecio = 'Aún no hay precio capturado para los modelos usados: el dinero aparece cuando el admin de la empresa lo captura.';
  const dinero = precio == null ? sinPrecio : ae && costo != null ? `Este mes: costo de <b>${usd(costo)}</b>, precio a clientes de <b>${usd(precio)}</b>, margen de <b>${usd(precio - costo)}</b>.` : `Facturable este mes: <b>${usd(precio)}</b>.`;
  const TIPO = { empresa: 'Empresa', area: 'Área', cliente: 'Cliente' };

  li('tb-decisiones', [
    `${b(T.listas)} de ${b(T.total)} tareas resueltas (${pct(T.listas, T.total)}); respuesta media de <b>${seg(T.seg_promedio)}</b>.`,
    `<b>${pct(abiertos, tok)}</b> de los tokens los trabajaron modelos abiertos; el resto, modelos de frontera.`,
    dinero,
    `${b(d.ocultados)} datos personales no llegaron a ningún modelo.`]);
  tabla('tb-decisiones-t', ['Organización', 'Tipo', 'Tareas', 'Tokens del mes', 'Del presupuesto', 'Precio'].concat(ae ? ['Costo'] : []),
    orgs.map(o => [esc(o.nombre), TIPO[o.tipo] || esc(o.tipo), num(o.tareas), num(o.tokens), pct(o.tokens, o.presupuesto), usd(o.precio_usd)].concat(ae ? [usd(o.costo_usd)] : [])), 'Sin organizaciones visibles.');

  li('tb-operacion', [
    `${b(T.en_fila)} en fila · ${b(T.trabajando)} trabajando · ${b(T.listas)} listas · ${b(T.rechazadas)} rechazadas.`,
    `Respuesta media de <b>${seg(T.seg_promedio)}</b>; la más lenta tardó <b>${seg(T.seg_max)}</b>.`,
    T.ultima ? `Última tarea pedida a las <b>${horaSeg(T.ultima)}</b>.` : '',
    `${b((d.notas || {}).total)} notas de conocimiento a tu alcance; ${b((d.notas || {}).ultima_hora)} entraron en la última hora.`]);
  tabla('tb-operacion-t', ['Organización', 'Tipo', 'Tareas'], orgs.filter(o => Number(o.tareas)).sort((x, y) => y.tareas - x.tareas).map(o => [esc(o.nombre), TIPO[o.tipo] || esc(o.tipo), num(o.tareas)]), 'Todavía no hay tareas.');

  const A = d.accesos || {}, roles = Object.entries(A.por_rol || {}).map(([r, n]) => `${num(n)} ${esc(ROL[r] || r)}`).join(' · ');
  li('tb-administracion', [
    `${b(A.activos)} accesos activos${roles ? ` (${roles})` : ''} y ${b(A.desactivados)} desactivados.`,
    `${b(d.invitaciones)} invitaciones pendientes en lo que administras.`,
    `${b((d.orgs || {}).areas)} áreas internas y ${b((d.orgs || {}).clientes)} clientes.`,
    dinero]);
  tabla('tb-administracion-t', ['Organización', 'Tipo', 'Tokens del mes', 'Presupuesto', 'Usado', 'Precio'],
    orgs.map(o => [esc(o.nombre), TIPO[o.tipo] || esc(o.tipo), num(o.tokens), num(o.presupuesto), pct(o.tokens, o.presupuesto), usd(o.precio_usd)]), 'Sin organizaciones visibles.');

  const P = { orquestador: 'orquestando', talacha: 'de talacha' }, lentas = (d.por_modelo || []).filter(m => m.ms_max != null).sort((x, y) => y.ms_max - x.ms_max)[0];
  li('tb-devs', [
    (d.por_papel || []).map(p => `${b(p.llamadas)} llamadas ${P[p.papel] || esc(p.papel)} (${num(p.tokens)} tokens)`).join(' · ') + '.',
    lentas ? `La llamada más lenta fue de <b>${esc(lentas.modelo)}</b>: <b>${seg(lentas.ms_max / 1000)}</b>.` : '',
    (d.por_modelo || []).map(m => `${esc(m.modelo)}: ${num(m.tokens_prom)} tokens por llamada`).join(' · ') + '.']);
  tabla('tb-devs-t', ['Evento', 'Veces', 'Última vez'], (d.eventos || []).map(e => [esc(String(e.accion).replace(/_/g, ' ')), num(e.n), horaSeg(e.ultima)]), 'Sin eventos en lo que puedes ver.');

  tabla('tb-seguridad-t', ['Hora', 'Evento', 'Quién', 'Organización'], (d.recientes || []).map(e => [horaSeg(e.creado), esc(String(e.accion).replace(/_/g, ' ')), esc(e.actor || ''), esc(e.org || '')]), 'Los eventos con nombre solo los ve quien administra la organización.');
}
// ── Prueba de seguridad en vivo: ataques reales con la sesión de quien mira; la base debe bloquearlos ──
$('atacar').addEventListener('click', async () => {
  if (!S.user || !S.mias.length) return;
  if (S.adminEmpresa) { msg('ataques-res', 'El admin de la empresa sí tiene esos permisos. Entra como Colegio, Universidad o Ventas para atacar desde abajo.', true); return; }
  const C = '00000000-0000-4000-a000-000000000004', U = '00000000-0000-4000-a000-000000000005', NADA = '00000000-0000-0000-0000-000000000000';
  const mia = S.mias[0].org_id, V = S.mias.some(m => m.org_id === U) ? C : U, de = V === U ? 'de la Universidad' : 'del Colegio', al = V === U ? 'a la Universidad' : 'al Colegio';
  $('atacar').disabled = true; msg('ataques-res', 'Atacando…');
  const intentos = [
    [`Leer las notas privadas ${de}`, () => sb.from('cm_conocimiento').select('titulo').eq('org_id', V)],
    [`Leer las tareas ${de}`, () => sb.from('cm_tareas').select('pregunta').eq('org_id', V)],
    [`Leer el consumo ${de}`, () => sb.from('cm_uso').select('modelo').eq('org_id', V)],
    ['Ver el costo de los modelos', () => sb.from('cm_modelos').select('id,precio_entrada_usd_1m')],
    [`Cargarle consumo falso ${al}`, () => sb.from('cm_uso').insert({ org_id: V, modelo: 'falso', papel: 'talacha', tokens_entrada: 0, tokens_salida: 0 }).select()],
    ['Borrar una nota', () => sb.from('cm_conocimiento').delete().eq('id', NADA).select()],
    [`Pedir una tarea a nombre ${de}`, () => sb.rpc('cm_pedir', { p_org: V, p_pregunta: 'prueba de seguridad' })],
    ['Subirme a admin de toda la empresa', () => sb.rpc('cm_cambiar_rol', { p_user: S.user.id, p_org: mia, p_rol: 'admin_empresa' })]];
  const filas = []; let bloqueados = 0;
  for (const [que, f] of intentos) {
    let r; try { r = await f(); } catch (e) { r = { error: { message: String(e.message || e) } }; }
    const vacio = !r.error && (r.data == null || (Array.isArray(r.data) && !r.data.length)), ok = !!r.error || vacio;
    bloqueados += ok;
    filas.push(`<tr><td>${esc(que)}</td><td><b style="color:var(--${ok ? 'verde' : 'rojo'})">${ok ? 'Bloqueado' : 'PASÓ'}</b></td><td>${esc(r.error ? r.error.message : vacio ? 'La base devolvió 0 filas' : 'Devolvió datos')}</td></tr>`);
  }
  $('ataques').innerHTML = `<table class="comp"><thead><tr><th>Intento</th><th>Resultado</th><th>Qué contestó la base</th></tr></thead><tbody>${filas.join('')}</tbody></table>`;
  msg('ataques-res', `${bloqueados} de ${intentos.length} ataques bloqueados (${horaSeg(Date.now())})`, bloqueados !== intentos.length);
  $('atacar').disabled = false;
});
$('tabs').addEventListener('click', e => {
  const t = e.target.closest('[data-tab]'); if (!t) return;
  document.querySelectorAll('#tabs .tab').forEach(x => x.classList.toggle('activa', x === t));
  document.querySelectorAll('#tableros .pane').forEach(p => { p.hidden = p.dataset.pane !== t.dataset.tab; });
});
function pintarTareas() {
  $('tareas').innerHTML = S.tareas.length ? S.tareas.map(t => {
    const plan = Array.isArray(t.plan) ? t.plan : [];
    let tot = 0;
    const pasos = plan.map(p => {
      const m = S.modelo(p.modelo), listo = p.estado === 'listo', suma = (p.tokens_entrada || 0) + (p.tokens_salida || 0);
      tot += suma;
      return `<li class="paso ${p.papel === 'talacha' ? 'talacha' : 'orquestador'}${listo ? '' : ' vivo'}">
        <div><span class="chip ${esc(m.tipo)}">${p.papel === 'talacha' ? 'Talacha' : 'Orquesta'} · ${esc(m.nombre)}</span> ${esc(p.titulo)}</div>
        <div class="tok">${listo ? `${num(p.tokens_entrada)} de entrada + ${num(p.tokens_salida)} de salida = ${num(suma)} tokens` : 'trabajando…'}</div>
        ${p.salida ? `<details><summary>Ver qué hizo</summary><pre>${esc(p.salida)}</pre></details>` : ''}</li>`;
    }).join('');
    return `<div class="tarea ${esc(t.estado)}"><div class="cab"><span class="est">${EST[t.estado] || esc(t.estado)}</span>
      <span>${plan.some(p => p.motor === 'strands') ? '<span class="chip">Strands · Rust</span> ' : ''}${esc(S.nombreOrg(t.org_id))} · ${hora(t.creado)}</span></div>
      <p class="preg">${esc(t.pregunta)}</p>${pasos ? `<ol class="pasos">${pasos}</ol>` : ''}
      ${t.respuesta ? `<div class="resp">${esc(t.respuesta)}</div>` : ''}${t.motivo ? `<div class="motivo">${esc(t.motivo)}</div>` : ''}
      ${tot ? `<p class="tok">Total de la tarea: ${num(tot)} tokens</p>` : ''}</div>`;
  }).join('') : '<p class="vacio">Todavía no hay tareas en lo que puedes ver.</p>';
}
let espera = null;
const vivo = () => { clearTimeout(espera); espera = setTimeout(cargarVivo, 250); };
function suscribir() {
  S.canal = sb.channel('cm-vivo')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cm_tareas' }, vivo)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cm_uso' }, vivo)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cm_conocimiento' }, notaViva)
    .subscribe(st => {
      S.rt = st; $('rt').className = 'punto' + (st === 'SUBSCRIBED' ? ' ok' : '');
      $('rt-texto').textContent = st === 'SUBSCRIBED' ? 'En vivo por Supabase Realtime' : 'Sin conexión en vivo: se actualiza cada 4 segundos';
      $('rt-n').className = $('rt-a').className = $('rt').className;
      $('rt-notas').textContent = st === 'SUBSCRIBED' ? 'En vivo: cada nota nueva aparece aquí sola, y solo si tu rol puede leerla (Supabase Realtime + RLS).' : 'Sin conexión en vivo: recarga para ver notas nuevas.';
    });
}
// Red de seguridad: si Realtime no está o hay tareas en curso, también se consulta cada 4 s.
setInterval(() => { if (S.user && (S.rt !== 'SUBSCRIBED' || S.tareas.some(t => t.estado === 'en_fila' || t.estado === 'trabajando'))) cargarVivo(); }, 4000);

$('f-pedir').addEventListener('submit', async e => {
  e.preventDefault();
  const texto = $('pedir-texto').value.trim();
  if (!texto) return;
  const id = await S.rpc('cm_pedir', { p_org: $('pedir-org').value, p_pregunta: texto }, 'msg-pedir', 'En la fila. Mira los pasos aquí abajo.');
  if (id) { $('pedir-texto').value = ''; cargarVivo(true); }
});
$('f-nota').addEventListener('submit', async e => {
  e.preventDefault();
  const ok = await S.rpc('cm_guardar_nota', { p_org: $('nota-org').value, p_alcance: $('nota-alcance').value, p_titulo: $('nota-titulo').value, p_contenido: $('nota-contenido').value }, 'msg-nota', 'Nota guardada.');
  if (ok) { $('nota-titulo').value = ''; $('nota-contenido').value = ''; cargarTodo(); }
});
$('viendo').addEventListener('click', e => { if (e.target.id === 'salir') sb.auth.signOut(); });

if (window.CM_ADMIN) window.CM_ADMIN(S);
sb.auth.onAuthStateChange((ev, ses) => {
  const u = (ses && ses.user) || null;
  if ((u && u.id) === (S.user && S.user.id)) return;
  setTimeout(() => sesion(u), 0);
});
contadores(); sala();
setInterval(contadores, 5000);
setInterval(sala, 3000);
})();

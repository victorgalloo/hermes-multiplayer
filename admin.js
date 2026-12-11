// Hermes Multiplayer · secciones de administración. La base vuelve a validar cada acción (funciones security definer).
window.CM_ADMIN = function (S) {
'use strict';
const { $, esc, num, sb } = S;
const TIPO = { empresa: 'Empresa', area: 'Área interna', cliente: 'Cliente' };
const ROLES = [['admin_empresa', 'Admin de la empresa'], ['admin_org', 'Admin de su organización'], ['miembro', 'Miembro'], ['lector', 'Lector']];
const usd = v => v == null ? 'sin precio' : '$' + Number(v).toFixed(4);
const rolesPara = org => ROLES.filter(([r]) => r !== 'admin_empresa' || (S.adminEmpresa && org && !org.padre_id));

S.cargarAdmin = async () => {
  const [m, i, b, p, v] = await Promise.all([
    sb.from('cm_miembros').select('user_id,org_id,rol,nombre,correo,activo').order('correo'),
    sb.from('cm_invitaciones').select('id,correo,org_id,rol,creado').eq('usada', false).order('creado', { ascending: false }),
    sb.from('cm_bitacora').select('id,org_id,actor,accion,detalle,creado').order('id', { ascending: false }).limit(30),
    S.adminEmpresa ? sb.rpc('cm_admin_precios') : Promise.resolve({ data: [] }),
    sb.from('cm_baul').select('id,org_id,servicio,usuario,guardado_por,creado,usos,ultimo_uso').order('creado', { ascending: false })]);
  S.miembros = m.data || []; S.invit = i.data || []; S.bit = b.data || []; S.precios = p.data || []; S.baul = v.data || [];
  pintarOrgs(); pintarPrecios(); pintarUsuarios(); pintarBaul(); pintarBitacora(); S.pintarConsumo();
};

function pintarOrgs() {
  const front = S.modelos.filter(m => m.tipo === 'frontera' && m.activo).map(m => [m.id, m.nombre]);
  const todos = S.modelos.filter(m => m.activo).map(m => [m.id, `${m.nombre} (${m.tipo})`]);
  $('orgs').innerHTML = S.orgs.filter(o => S.adminOrgs.includes(o.id)).map(o => {
    const mar = (S.consumo[o.id] || {}).margen_pct;
    const cuerpo = S.adminEmpresa
      ? `<div class="rej"><label>Orquesta<select name="orq">${S.opts(front, o.modelo_orquestador)}</select></label>
          <label>Talacha<select name="tal">${S.opts(todos, o.modelo_talacha)}</select></label>
          <label>Presupuesto (tokens al mes)<input name="pres" type="number" min="0" step="1000" value="${esc(o.presupuesto_tokens_mes)}"></label>
          <label>Margen %<input name="mar" type="number" min="0" max="500" step="0.5" value="${esc(mar ?? 0)}"></label>
          <button type="button" class="sec mini" data-guardar-org="${o.id}">Guardar</button></div>`
      : `<p class="peq">Orquesta: ${esc(S.modelo(o.modelo_orquestador).nombre)} · Talacha: ${esc(S.modelo(o.modelo_talacha).nombre)}</p>`;
    return `<div class="org ${o.tipo}" data-org="${o.id}"><div class="cab"><b>${o.padre_id ? '└ ' : ''}${esc(o.nombre)}</b><span class="chip">${TIPO[o.tipo]}</span></div>
      ${cuerpo}<div class="barra"><i id="bar-${o.id}"></i></div><p class="peq" id="cons-${o.id}"></p></div>`;
  }).join('');
  $('f-cliente').hidden = !S.adminEmpresa;
}

S.pintarConsumo = () => {
  S.orgs.forEach(o => {
    const bar = $('bar-' + o.id), txt = $('cons-' + o.id);
    if (!bar || !txt) return;
    const c = Number((S.consumo[o.id] || {}).consumo || 0), p = Number(o.presupuesto_tokens_mes || 0);
    const pct = p > 0 ? Math.min(100, (c / p) * 100) : (c > 0 ? 100 : 0);
    bar.style.width = pct + '%'; bar.className = pct >= 90 ? 'alto' : '';
    txt.textContent = `${num(c)} de ${num(p)} tokens este mes (${pct.toFixed(1)}%)`;
  });
  pintarFactura();
};

function filasFactura() {
  return S.factura.map(r => ({ ...r, org: S.org(r.org_id) || { nombre: 'otra', tipo: '' }, m: S.modelo(r.modelo) }))
    .sort((a, b) => a.org.nombre.localeCompare(b.org.nombre) || a.m.nombre.localeCompare(b.m.nombre));
}
function pintarFactura() {
  const filas = filasFactura(), ae = S.adminEmpresa;
  if (!filas.length) { $('factura').innerHTML = '<p class="vacio">Sin consumo este mes en lo que administras.</p>'; return; }
  $('factura').innerHTML = `<table><thead><tr><th>Organización</th><th>Modelo</th><th>Llamadas</th><th>Entrada</th><th>Salida</th>${ae ? '<th>Costo USD</th><th>Margen</th>' : ''}<th>Precio USD</th></tr></thead><tbody>` +
    filas.map(r => `<tr><td>${esc(r.org.nombre)}</td><td><span class="chip ${esc(r.m.tipo)}">${esc(r.m.nombre)}</span></td><td>${num(r.llamadas)}</td><td>${num(r.tokens_entrada)}</td><td>${num(r.tokens_salida)}</td>
      ${ae ? `<td>${usd(r.costo_usd)}</td><td>${r.margen_pct == null ? '' : Number(r.margen_pct) + '%'}</td>` : ''}<td>${usd(r.precio_usd)}</td></tr>`).join('') + '</tbody></table>';
}
$('csv').addEventListener('click', () => {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const cab = ['organizacion', 'tipo_org', 'modelo', 'tipo_modelo', 'llamadas', 'tokens_entrada', 'tokens_salida', 'costo_usd', 'margen_pct', 'precio_usd'];
  const filas = filasFactura().map(r => [r.org.nombre, r.org.tipo, r.modelo, r.m.tipo, r.llamadas, r.tokens_entrada, r.tokens_salida, r.costo_usd, r.margen_pct, r.precio_usd].map(q).join(','));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + [cab.join(',')].concat(filas).join('\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = 'consumo-hermes-' + new Date().toISOString().slice(0, 7) + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
});

function pintarPrecios() {
  $('bloque-precios').hidden = !S.adminEmpresa;
  if (!S.adminEmpresa) return;
  $('precios').innerHTML = S.precios.map(p => { const m = S.modelo(p.id); return `<div class="fila" data-modelo="${esc(p.id)}"><div class="cab"><b>${esc(m.nombre)}</b><span class="chip ${esc(m.tipo)}">${esc(m.tipo)}</span></div>
    <div class="rej"><label>Entrada<input name="ent" type="number" min="0" step="0.01" value="${esc(p.precio_entrada_usd_1m ?? '')}" placeholder="sin precio"></label>
    <label>Salida<input name="sal" type="number" min="0" step="0.01" value="${esc(p.precio_salida_usd_1m ?? '')}" placeholder="sin precio"></label>
    <button type="button" class="sec mini" data-guardar-precio>Guardar precio</button></div></div>`; }).join('');
}

function pintarUsuarios() {
  $('inv-org').innerHTML = S.opts(S.adminOrgs.map(id => [id, S.nombreOrg(id)]), $('inv-org').value);
  $('inv-rol').innerHTML = S.opts(rolesPara(S.org($('inv-org').value)), $('inv-rol').value || 'miembro');
  $('usuarios').innerHTML = S.miembros.filter(u => S.adminOrgs.includes(u.org_id)).map(u => {
    const yo = u.user_id === S.user.id;
    return `<div class="fila" data-user="${u.user_id}" data-org="${u.org_id}"><div class="cab"><b>${esc(u.correo || u.nombre)}</b><span>${esc(S.nombreOrg(u.org_id))}${u.activo ? '' : ' · desactivado'}</span></div>
      <div class="controles"><select data-rol ${yo ? 'disabled' : ''}>${S.opts(rolesPara(S.org(u.org_id)).concat(u.rol === 'admin_empresa' && !S.adminEmpresa ? [ROLES[0]] : []), u.rol)}</select>
      <button type="button" class="sec mini" data-activar="${u.activo ? 0 : 1}" ${yo ? 'disabled' : ''}>${yo ? 'Tú' : u.activo ? 'Desactivar' : 'Activar'}</button></div></div>`;
  }).join('');
  $('invitaciones').innerHTML = S.invit.length ? '<h3>Invitaciones pendientes</h3>' + S.invit.map(i =>
    `<div class="bit"><b>${esc(i.correo)}</b> · ${esc(S.nombreOrg(i.org_id))} · ${esc((ROLES.find(r => r[0] === i.rol) || [0, i.rol])[1])}</div>`).join('') : '';
}

// ── Baúl de contraseñas: aquí solo hay metadatos; la contraseña sale del navegador ya cifrada para el agente ──
function pintarBaul() {
  $('baul-org').innerHTML = S.opts(S.adminOrgs.map(id => [id, S.nombreOrg(id)]), $('baul-org').value);
  $('baul-demo').hidden = !/@demo\.constanza\.app$/i.test(S.user.email || '');
  $('baul').innerHTML = S.baul.length ? S.baul.map(s => {
    const uso = s.usos ? `el agente la usó ${num(s.usos)} ${Number(s.usos) === 1 ? 'vez' : 'veces'}, la última el ${new Date(s.ultimo_uso).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}` : 'el agente no la ha usado';
    return `<div class="fila" data-secreto="${s.id}"><div class="cab"><b>${esc(s.servicio)}</b><span>${esc(S.nombreOrg(s.org_id))}</span></div>
      <div class="controles"><span class="peq">${esc(s.usuario || 'Sin usuario')} · contraseña cifrada · ${uso}</span>
      <button type="button" class="sec mini" data-borrar-secreto>Borrar</button></div></div>`;
  }).join('') : '<p class="vacio">El baúl está vacío.</p>';
}
async function cifrarParaAgente(texto) {
  const bytes = new TextEncoder().encode(texto);
  if (bytes.length > 190) throw new Error('larga');
  const der = Uint8Array.from(atob((window.CM_CONFIG || {}).baulLlave || ''), c => c.charCodeAt(0));
  const llave = await crypto.subtle.importKey('spki', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const sobre = new Uint8Array(await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, llave, bytes));
  return btoa(String.fromCharCode(...sobre));
}
$('f-baul').addEventListener('submit', async e => {
  e.preventDefault();
  const campo = $('baul-pass');
  let sobre;
  try { sobre = await cifrarParaAgente(campo.value); }
  catch (err) { S.msg('msg-baul', err.message === 'larga' ? 'Esa contraseña es demasiado larga para el baúl (máximo 190 caracteres). No se envió.' : 'No pude cifrar la contraseña en este navegador, así que no la envié.', true); return; }
  campo.value = '';
  const ok = await S.rpc('cm_baul_guardar', { p_org: $('baul-org').value, p_servicio: $('baul-servicio').value, p_usuario: $('baul-usuario').value, p_sobre: sobre },
    'msg-baul', 'Guardada. Se cifró aquí, en tu navegador; desde ahora solo el agente puede abrirla.');
  if (ok) { $('baul-servicio').value = ''; $('baul-usuario').value = ''; S.recargar(); }
});
$('baul').addEventListener('click', async e => {
  const b = e.target.closest('[data-borrar-secreto]'); if (!b) return;
  const ok = await S.rpc('cm_baul_borrar', { p_id: b.closest('.fila').dataset.secreto }, 'msg-baul', 'Borrada del baúl. El agente ya no puede usarla.');
  if (ok) S.recargar();
});

function pintarBitacora() {
  $('bitacora').innerHTML = S.bit.length ? S.bit.map(b => `<div class="bit">${new Date(b.creado).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })} ·
    <b>${esc(b.accion)}</b> · ${esc(b.actor)} · ${esc(S.nombreOrg(b.org_id))}<br>${esc(JSON.stringify(b.detalle))}</div>`).join('') : '<p class="vacio">Sin movimientos.</p>';
}

// ── Acciones ──
$('orgs').addEventListener('click', async e => {
  const b = e.target.closest('[data-guardar-org]'); if (!b) return;
  const c = b.closest('.org'), v = n => c.querySelector(`[name=${n}]`).value;
  const ok = await S.rpc('cm_config_org', { p_org: b.dataset.guardarOrg, p_orquestador: v('orq'), p_talacha: v('tal'), p_presupuesto: Number(v('pres')), p_margen: Number(v('mar')) }, 'msg-orgs', 'Configuración guardada.');
  if (ok) S.recargar();
});
$('f-cliente').addEventListener('submit', async e => {
  e.preventDefault();
  const ok = await S.rpc('cm_crear_cliente', { p_nombre: $('cliente-nombre').value }, 'msg-orgs', 'Cliente dado de alta. Ya puedes invitar a su gente.');
  if (ok) { $('cliente-nombre').value = ''; S.recargar(); }
});
$('precios').addEventListener('click', async e => {
  const b = e.target.closest('[data-guardar-precio]'); if (!b) return;
  const c = b.closest('.fila'), v = n => { const x = c.querySelector(`[name=${n}]`).value; return x === '' ? null : Number(x); };
  const ok = await S.rpc('cm_precio_modelo', { p_id: c.dataset.modelo, p_entrada: v('ent'), p_salida: v('sal') }, 'msg-precios', 'Precio guardado.');
  if (ok) S.recargar();
});
$('inv-org').addEventListener('change', () => { $('inv-rol').innerHTML = S.opts(rolesPara(S.org($('inv-org').value)), $('inv-rol').value); });
$('f-invitar').addEventListener('submit', async e => {
  e.preventDefault();
  const r = await S.rpc('cm_invitar', { p_correo: $('inv-correo').value, p_org: $('inv-org').value, p_rol: $('inv-rol').value }, 'msg-usuarios');
  if (!r) return;
  S.msg('msg-usuarios', r === 'agregado' ? 'Ya tenía cuenta: quedó agregado con ese rol.' : 'Invitación lista: cuando se registre con ese correo, entra con ese rol.');
  $('inv-correo').value = ''; S.recargar();
});
$('usuarios').addEventListener('change', async e => {
  if (!e.target.matches('[data-rol]')) return;
  const f = e.target.closest('.fila');
  await S.rpc('cm_cambiar_rol', { p_user: f.dataset.user, p_org: f.dataset.org, p_rol: e.target.value }, 'msg-usuarios', 'Rol cambiado.');
  S.recargar();
});
$('usuarios').addEventListener('click', async e => {
  const b = e.target.closest('[data-activar]'); if (!b) return;
  const f = b.closest('.fila');
  const ok = await S.rpc('cm_activar', { p_user: f.dataset.user, p_org: f.dataset.org, p_activo: b.dataset.activar === '1' }, 'msg-usuarios', b.dataset.activar === '1' ? 'Usuario activado.' : 'Usuario desactivado: ya no ve nada de esta organización.');
  if (ok) S.recargar();
});
};

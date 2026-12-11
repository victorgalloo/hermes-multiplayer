// Mapa en vivo de Hermes Multiplayer. Lee cm_actividad_publica (solo tipo de equipo, estado y tokens) y anima
// cada tarea real: el equipo pide, Claude orquesta, un modelo abierto hace la talacha y Supabase mide los tokens.
// No inventa actividad: sin tareas nuevas, el mapa solo respira.
(() => {
  const C = window.CM_CONFIG, caja = document.getElementById('vivo');
  if (!C || !caja) return;
  const NS = 'http://www.w3.org/2000/svg';
  const VIA = {
    area: 'M40,48 C104,48 112,116 154,118', cliente: 'M40,120 L154,120', empresa: 'M40,192 C104,192 112,124 154,122',
    ida: 'M204,110 C250,104 266,72 311,72', vuelta: 'M311,72 C266,72 250,104 204,110', mide: 'M204,130 C250,136 266,168 311,168'
  };
  const NOMBRE = { area: 'Un área interna', cliente: 'Un cliente', empresa: 'La empresa' };
  caja.innerHTML = `<svg viewBox="0 0 360 240" role="img" aria-label="Mapa en vivo: los equipos piden, Claude orquesta, los modelos abiertos trabajan y Supabase mide los tokens">
    ${Object.entries(VIA).filter(([k]) => k !== 'vuelta').map(([k, d]) => `<path class="via" id="via-${k}" d="${d}"/>`).join('')}
    <circle class="halo" cx="180" cy="120" r="30"/><circle class="anillo" cx="180" cy="120" r="26"/><circle class="giro" cx="180" cy="120" r="26"/>
    <text class="t1" x="180" y="119" text-anchor="middle">Claude</text><text class="t2" x="180" y="132" text-anchor="middle">orquesta</text>
    <circle class="nodo" id="n-area" cx="40" cy="48" r="6"/><text x="30" y="34">Áreas internas</text>
    <circle class="nodo" id="n-cliente" cx="40" cy="120" r="6"/><text x="30" y="106">Clientes</text>
    <circle class="nodo" id="n-empresa" cx="40" cy="192" r="6"/><text x="30" y="212">Empresa</text>
    <circle class="nodo" id="n-ida" cx="318" cy="72" r="7"/><text x="330" y="42" text-anchor="end">Modelos abiertos</text><text class="t2" x="330" y="54" text-anchor="end">hacen la talacha</text>
    <circle class="nodo" id="n-mide" cx="318" cy="168" r="7"/><text x="330" y="192" text-anchor="end">Supabase</text><text class="t2" x="330" y="204" text-anchor="end">mide cada token</text>
    <g id="vivo-capa"></g></svg><p class="vivo-estado" id="vivo-estado" aria-live="polite"></p>`;
  const svg = caja.querySelector('svg'), capa = svg.querySelector('#vivo-capa'), estado = document.getElementById('vivo-estado');
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const num = n => Number(n || 0).toLocaleString('es-MX');
  const hace = s => s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h`;
  const prende = (id, ms) => { const e = svg.querySelector('#' + id); if (!e) return; e.classList.add('on'); setTimeout(() => e.classList.remove('on'), ms); };
  // Una bolita recorre el camino `via` en `ms` milisegundos, después de `espera`.
  function pulso(via, ms, espera) {
    setTimeout(() => {
      prende('via-' + (via === 'vuelta' ? 'ida' : via), ms + 700); prende('n-' + (via === 'vuelta' ? 'ida' : via), ms + 900);
      if (quieto) return;
      const c = document.createElementNS(NS, 'circle'); c.setAttribute('r', 4.5); c.setAttribute('class', 'pulso');
      const a = document.createElementNS(NS, 'animateMotion');
      a.setAttribute('dur', ms + 'ms'); a.setAttribute('path', VIA[via]); a.setAttribute('fill', 'freeze'); a.setAttribute('begin', 'indefinite');
      a.setAttribute('calcMode', 'spline'); a.setAttribute('keyTimes', '0;1'); a.setAttribute('keySplines', '.4 0 .2 1');
      c.appendChild(a); capa.appendChild(c); a.beginElement(); setTimeout(() => c.remove(), ms + 60);
    }, espera || 0);
  }
  function mas(tokens, espera) {
    setTimeout(() => {
      const t = document.createElementNS(NS, 'text'); t.setAttribute('class', 'mas'); t.setAttribute('x', 276); t.setAttribute('y', 196); t.setAttribute('text-anchor', 'end');
      t.textContent = '+' + num(tokens) + ' tokens'; capa.appendChild(t); setTimeout(() => t.remove(), 2700);
    }, espera);
  }
  const visto = new Map(); let primera = true;
  async function tic() {
    if (document.hidden) return;
    let d;
    try {
      const r = await fetch(C.url + '/rest/v1/rpc/cm_actividad_publica', { method: 'POST', headers: { apikey: C.anonKey, Authorization: 'Bearer ' + C.anonKey, 'Content-Type': 'application/json' }, body: '{}' });
      d = await r.json();
    } catch (e) { return; }
    if (!Array.isArray(d)) return;
    let curso = 0;
    d.slice().reverse().forEach((t, i) => {
      const antes = visto.get(t.k), via = VIA[t.tipo] ? t.tipo : 'cliente', vivo = t.estado === 'en_fila' || t.estado === 'trabajando';
      if (vivo) curso++;
      if (!primera) {
        if (antes === undefined) pulso(via, 800, i * 150);                                   // alguien acaba de pedir
        if (vivo) { pulso('ida', 700, 850 + i * 150); pulso('vuelta', 700, 1600 + i * 150); } // Claude reparte y recibe
        if (t.estado === 'lista' && antes !== 'lista') { pulso('mide', 700, antes === undefined ? 900 : 0); mas(t.tokens, antes === undefined ? 1500 : 600); }
      }
      visto.set(t.k, t.estado);
    });
    primera = false;
    caja.classList.toggle('activo', curso > 0);
    const u = d[0];
    estado.innerHTML = curso ? `<b>${curso} ${curso === 1 ? 'tarea' : 'tareas'} en curso</b> ahora mismo`
      : u ? `Última tarea: ${NOMBRE[u.tipo] || 'un equipo'} · ${num(u.tokens)}\u00a0tokens · hace\u00a0${hace(u.hace_s).replace(' ', '\u00a0')}` : 'Todavía nadie pide nada. Sé el primero.';
  }
  tic(); setInterval(tic, 2500);
})();

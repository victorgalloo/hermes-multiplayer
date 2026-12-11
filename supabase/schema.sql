-- Hermes Multiplayer · esquema (idempotente). Todo con prefijo cm_ en public.
create extension if not exists pgcrypto;

-- ───────────── Tablas ─────────────
create table if not exists public.cm_orgs (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  tipo text not null check (tipo in ('empresa','area','cliente')),
  padre_id uuid references public.cm_orgs(id) on delete cascade,
  modelo_orquestador text,
  modelo_talacha text,
  presupuesto_tokens_mes bigint not null default 200000,
  margen_pct numeric not null default 30,
  creado timestamptz not null default now()
);

create table if not exists public.cm_miembros (
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.cm_orgs(id) on delete cascade,
  rol text not null check (rol in ('admin_empresa','admin_org','miembro','lector')),
  nombre text,
  correo text,
  activo boolean not null default true,
  creado timestamptz not null default now(),
  primary key (user_id, org_id)
);

create table if not exists public.cm_invitaciones (
  id uuid primary key default gen_random_uuid(),
  correo text not null,
  org_id uuid not null references public.cm_orgs(id) on delete cascade,
  rol text not null check (rol in ('admin_empresa','admin_org','miembro','lector')),
  invitado_por uuid,
  usada boolean not null default false,
  creado timestamptz not null default now()
);

create table if not exists public.cm_modelos (
  id text primary key,
  nombre text not null,
  tipo text not null check (tipo in ('frontera','abierto')),
  precio_entrada_usd_1m numeric,
  precio_salida_usd_1m numeric,
  activo boolean not null default true
);

create table if not exists public.cm_conocimiento (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.cm_orgs(id) on delete cascade,
  alcance text not null check (alcance in ('empresa','org')),
  titulo text not null,
  contenido text not null,
  autor text,
  creado timestamptz not null default now()
);

create table if not exists public.cm_tareas (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.cm_orgs(id) on delete cascade,
  usuario_id uuid,
  pregunta text not null,
  estado text not null default 'en_fila' check (estado in ('en_fila','trabajando','lista','rechazada')),
  plan jsonb not null default '[]'::jsonb,
  respuesta text,
  motivo text,
  creado timestamptz not null default now(),
  terminado timestamptz
);
create index if not exists cm_tareas_estado_idx on public.cm_tareas (estado, creado);

create table if not exists public.cm_uso (
  id bigserial primary key,
  tarea_id uuid references public.cm_tareas(id) on delete set null,
  org_id uuid not null references public.cm_orgs(id) on delete cascade,
  usuario_id uuid,
  modelo text not null,
  papel text not null check (papel in ('orquestador','talacha')),
  tokens_entrada integer not null default 0,
  tokens_salida integer not null default 0,
  creado timestamptz not null default now()
);
create index if not exists cm_uso_org_idx on public.cm_uso (org_id, creado);

create table if not exists public.cm_bitacora (
  id bigserial primary key,
  org_id uuid,
  actor text,
  accion text not null,
  detalle jsonb not null default '{}'::jsonb,
  creado timestamptz not null default now()
);

-- ───────────── Helpers (security definer: evitan recursión de RLS) ─────────────
create or replace function public.cm_raiz(p_org uuid) returns uuid
language sql stable security definer set search_path = public as $$
  with recursive sube as (
    select id, padre_id from cm_orgs where id = p_org
    union all
    select o.id, o.padre_id from cm_orgs o join sube s on o.id = s.padre_id
  )
  select id from sube where padre_id is null limit 1
$$;

create or replace function public.cm_mis_orgs() returns setof uuid
language sql stable security definer set search_path = public as $$
  select org_id from cm_miembros where user_id = auth.uid() and activo
$$;

create or replace function public.cm_mi_empresa() returns uuid
language sql stable security definer set search_path = public as $$
  select cm_raiz(org_id) from cm_miembros
  where user_id = auth.uid() and activo
  order by (rol = 'admin_empresa') desc limit 1
$$;

create or replace function public.cm_es_admin_empresa() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from cm_miembros m join cm_orgs o on o.id = m.org_id
    where m.user_id = auth.uid() and m.activo and m.rol = 'admin_empresa' and o.padre_id is null)
$$;

-- Cuentas de demo pública (su contraseña está en config.js): pueden ver todo lo de su rol, pero no cambian
-- usuarios, invitaciones ni presupuestos, para que un visitante no le descomponga la demo a los demás.
create or replace function public.cm_es_demo() returns boolean
language sql stable set search_path = public as $$
  select coalesce(lower(auth.jwt() ->> 'email') like '%@demo.constanza.app', false)
$$;

create or replace function public.cm_es_admin_de(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from cm_miembros m
    where m.user_id = auth.uid() and m.activo and (
      (m.rol = 'admin_empresa' and m.org_id = cm_raiz(p_org)) or
      (m.rol = 'admin_org' and m.org_id = p_org)))
$$;

create or replace function public.cm_mi_rol(p_org uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from cm_miembros where user_id = auth.uid() and activo
                 and rol = 'admin_empresa' and org_id = cm_raiz(p_org)) then 'admin_empresa'
    else (select rol from cm_miembros where user_id = auth.uid() and activo and org_id = p_org)
  end
$$;

create or replace function public.cm_log(p_org uuid, p_accion text, p_detalle jsonb) returns void
language sql security definer set search_path = public as $$
  insert into cm_bitacora (org_id, actor, accion, detalle)
  values (p_org, coalesce((select email from auth.users where id = auth.uid()), 'sistema'), p_accion, coalesce(p_detalle, '{}'::jsonb))
$$;

create or replace function public.cm_consumo_mes(p_org uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(sum(tokens_entrada + tokens_salida), 0)::bigint from cm_uso
  where org_id = p_org and creado >= date_trunc('month', now())
$$;

-- ───────────── RLS ─────────────
alter table public.cm_orgs enable row level security;
alter table public.cm_miembros enable row level security;
alter table public.cm_invitaciones enable row level security;
alter table public.cm_modelos enable row level security;
alter table public.cm_conocimiento enable row level security;
alter table public.cm_tareas enable row level security;
alter table public.cm_uso enable row level security;
alter table public.cm_bitacora enable row level security;

-- Solo lectura para usuarios; toda escritura pasa por funciones.
revoke insert, update, delete, truncate on public.cm_orgs, public.cm_miembros, public.cm_invitaciones,
  public.cm_modelos, public.cm_conocimiento, public.cm_tareas, public.cm_uso, public.cm_bitacora from anon, authenticated;
revoke all on public.cm_orgs, public.cm_miembros, public.cm_invitaciones, public.cm_modelos,
  public.cm_conocimiento, public.cm_tareas, public.cm_uso, public.cm_bitacora from anon;
grant select on public.cm_miembros, public.cm_invitaciones,
  public.cm_conocimiento, public.cm_tareas, public.cm_uso, public.cm_bitacora to authenticated;
-- Precios de costo y margen NO se leen directo (un cliente no debe ver el costo ni el margen):
-- permiso por columna; lo demás sale por cm_admin_precios() y cm_facturacion().
revoke select on public.cm_orgs, public.cm_modelos from authenticated;
grant select (id, nombre, tipo, padre_id, modelo_orquestador, modelo_talacha, presupuesto_tokens_mes, creado)
  on public.cm_orgs to authenticated;
grant select (id, nombre, tipo, activo) on public.cm_modelos to authenticated;

drop policy if exists cm_orgs_ver on public.cm_orgs;
create policy cm_orgs_ver on public.cm_orgs for select to authenticated
  using (id in (select cm_mis_orgs()) or id = cm_mi_empresa() or cm_es_admin_de(id));

drop policy if exists cm_miembros_ver on public.cm_miembros;
create policy cm_miembros_ver on public.cm_miembros for select to authenticated
  using (user_id = auth.uid() or cm_es_admin_de(org_id));

drop policy if exists cm_inv_ver on public.cm_invitaciones;
create policy cm_inv_ver on public.cm_invitaciones for select to authenticated
  using (cm_es_admin_de(org_id));

drop policy if exists cm_modelos_ver on public.cm_modelos;
create policy cm_modelos_ver on public.cm_modelos for select to authenticated using (true);

-- Conocimiento: lo de alcance 'empresa' de mi empresa raíz + lo de alcance 'org' de MI org (o lo que administro).
drop policy if exists cm_con_ver on public.cm_conocimiento;
create policy cm_con_ver on public.cm_conocimiento for select to authenticated
  using (
    (alcance = 'empresa' and org_id = cm_mi_empresa())
    or (alcance = 'org' and (org_id in (select cm_mis_orgs()) or cm_es_admin_de(org_id)))
  );

drop policy if exists cm_tareas_ver on public.cm_tareas;
create policy cm_tareas_ver on public.cm_tareas for select to authenticated
  using (org_id in (select cm_mis_orgs()) or cm_es_admin_de(org_id));

drop policy if exists cm_uso_ver on public.cm_uso;
create policy cm_uso_ver on public.cm_uso for select to authenticated
  using (org_id in (select cm_mis_orgs()) or cm_es_admin_de(org_id));

drop policy if exists cm_bit_ver on public.cm_bitacora;
create policy cm_bit_ver on public.cm_bitacora for select to authenticated
  using (org_id is not null and cm_es_admin_de(org_id));

-- ───────────── Funciones de escritura ─────────────
create or replace function public.cm_pedir(p_org uuid, p_pregunta text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_rol text; v_id uuid; v_pres bigint; v_cons bigint; v_preg text := btrim(coalesce(p_pregunta, ''));
begin
  v_rol := cm_mi_rol(p_org);
  if v_rol is null or v_rol = 'lector' then raise exception 'Sin permiso para pedir tareas en esta organización'; end if;
  if length(v_preg) = 0 or length(v_preg) > 400 then raise exception 'La pregunta debe tener entre 1 y 400 caracteres'; end if;
  select presupuesto_tokens_mes into v_pres from cm_orgs where id = p_org;
  v_cons := cm_consumo_mes(p_org);
  if v_cons >= v_pres then
    insert into cm_tareas (org_id, usuario_id, pregunta, estado, motivo, terminado)
    values (p_org, auth.uid(), v_preg, 'rechazada', format('Presupuesto del mes agotado (%s de %s tokens)', v_cons, v_pres), now())
    returning id into v_id;
    perform cm_log(p_org, 'tarea_rechazada_presupuesto', jsonb_build_object('tarea', v_id, 'consumo', v_cons, 'presupuesto', v_pres));
    return v_id;
  end if;
  insert into cm_tareas (org_id, usuario_id, pregunta) values (p_org, auth.uid(), v_preg) returning id into v_id;
  perform cm_log(p_org, 'tarea_pedida', jsonb_build_object('tarea', v_id));
  return v_id;
end $$;

create or replace function public.cm_invitar(p_correo text, p_org uuid, p_rol text) returns text
language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_correo text := lower(btrim(p_correo));
begin
  if not cm_es_admin_de(p_org) then raise exception 'Solo un admin de esta organización puede invitar'; end if;
  if cm_es_demo() then raise exception 'Cuenta de demo pública: aquí no se cambian usuarios ni presupuestos. Con una cuenta propia de admin, sí.'; end if;
  if p_rol not in ('admin_empresa','admin_org','miembro','lector') then raise exception 'Rol inválido'; end if;
  if p_rol = 'admin_empresa' and (not cm_es_admin_empresa() or cm_raiz(p_org) <> p_org) then
    raise exception 'admin_empresa solo lo da un admin de la empresa, en la empresa raíz'; end if;
  if v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Correo inválido'; end if;
  select id into v_uid from auth.users where lower(email) = v_correo;
  if v_uid is not null then
    insert into cm_miembros (user_id, org_id, rol, nombre, correo)
    values (v_uid, p_org, p_rol, split_part(v_correo, '@', 1), v_correo)
    on conflict (user_id, org_id) do update set rol = excluded.rol, activo = true;
    perform cm_log(p_org, 'miembro_agregado', jsonb_build_object('correo', v_correo, 'rol', p_rol));
    return 'agregado';
  end if;
  insert into cm_invitaciones (correo, org_id, rol, invitado_por) values (v_correo, p_org, p_rol, auth.uid());
  perform cm_log(p_org, 'invitacion', jsonb_build_object('correo', v_correo, 'rol', p_rol));
  return 'invitado';
end $$;

-- Al registrarse: la invitación se vuelve membresía. Sin invitación, sin acceso.
create or replace function public.cm_al_registrarse() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select * from cm_invitaciones where lower(correo) = lower(new.email) and not usada loop
    insert into cm_miembros (user_id, org_id, rol, nombre, correo)
    values (new.id, r.org_id, r.rol, split_part(new.email, '@', 1), lower(new.email))
    on conflict (user_id, org_id) do update set rol = excluded.rol, activo = true;
    update cm_invitaciones set usada = true where id = r.id;
    insert into cm_bitacora (org_id, actor, accion, detalle)
    values (r.org_id, lower(new.email), 'invitacion_usada', jsonb_build_object('rol', r.rol));
  end loop;
  return new;
end $$;

drop trigger if exists cm_al_registrarse on auth.users;
create trigger cm_al_registrarse after insert on auth.users
  for each row execute function public.cm_al_registrarse();

create or replace function public.cm_cambiar_rol(p_user uuid, p_org uuid, p_rol text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not cm_es_admin_de(p_org) then raise exception 'Sin permiso'; end if;
  if cm_es_demo() then raise exception 'Cuenta de demo pública: aquí no se cambian usuarios ni presupuestos. Con una cuenta propia de admin, sí.'; end if;
  if p_user = auth.uid() then raise exception 'No puedes cambiar tu propio rol'; end if;
  if p_rol not in ('admin_empresa','admin_org','miembro','lector') then raise exception 'Rol inválido'; end if;
  if p_rol = 'admin_empresa' and (not cm_es_admin_empresa() or cm_raiz(p_org) <> p_org) then raise exception 'Sin permiso para dar admin_empresa'; end if;
  if not cm_es_admin_empresa() and exists (select 1 from cm_miembros where user_id = p_user and org_id = p_org and rol = 'admin_empresa') then
    raise exception 'Sin permiso'; end if;
  update cm_miembros set rol = p_rol where user_id = p_user and org_id = p_org;
  if not found then raise exception 'Esa persona no es miembro de la organización'; end if;
  perform cm_log(p_org, 'rol_cambiado', jsonb_build_object('user', p_user, 'rol', p_rol));
end $$;

create or replace function public.cm_activar(p_user uuid, p_org uuid, p_activo boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not cm_es_admin_de(p_org) then raise exception 'Sin permiso'; end if;
  if cm_es_demo() then raise exception 'Cuenta de demo pública: aquí no se cambian usuarios ni presupuestos. Con una cuenta propia de admin, sí.'; end if;
  if p_user = auth.uid() then raise exception 'No puedes desactivarte a ti'; end if;
  if not cm_es_admin_empresa() and exists (select 1 from cm_miembros where user_id = p_user and org_id = p_org and rol = 'admin_empresa') then
    raise exception 'Sin permiso'; end if;
  update cm_miembros set activo = p_activo where user_id = p_user and org_id = p_org;
  if not found then raise exception 'Esa persona no es miembro de la organización'; end if;
  perform cm_log(p_org, case when p_activo then 'miembro_activado' else 'miembro_desactivado' end, jsonb_build_object('user', p_user));
end $$;

create or replace function public.cm_config_org(p_org uuid, p_orquestador text, p_talacha text, p_presupuesto bigint, p_margen numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (cm_es_admin_empresa() and cm_raiz(p_org) = cm_mi_empresa()) then raise exception 'Solo el admin de la empresa configura modelos y presupuesto'; end if;
  if cm_es_demo() then raise exception 'Cuenta de demo pública: aquí no se cambian usuarios ni presupuestos. Con una cuenta propia de admin, sí.'; end if;
  if not exists (select 1 from cm_modelos where id = p_orquestador and tipo = 'frontera' and activo) then raise exception 'El orquestador debe ser un modelo de frontera activo'; end if;
  if not exists (select 1 from cm_modelos where id = p_talacha and activo) then raise exception 'Modelo de talacha desconocido'; end if;
  if p_presupuesto is null or p_presupuesto < 0 or p_margen is null or p_margen < 0 or p_margen > 500 then raise exception 'Presupuesto o margen inválido'; end if;
  update cm_orgs set modelo_orquestador = p_orquestador, modelo_talacha = p_talacha,
    presupuesto_tokens_mes = p_presupuesto, margen_pct = p_margen where id = p_org;
  perform cm_log(p_org, 'org_configurada', jsonb_build_object('orquestador', p_orquestador, 'talacha', p_talacha, 'presupuesto', p_presupuesto, 'margen', p_margen));
end $$;

create or replace function public.cm_precio_modelo(p_id text, p_entrada numeric, p_salida numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not cm_es_admin_empresa() then raise exception 'Solo el admin de la empresa captura precios'; end if;
  if (p_entrada is not null and p_entrada < 0) or (p_salida is not null and p_salida < 0) then raise exception 'Precio inválido'; end if;
  update cm_modelos set precio_entrada_usd_1m = p_entrada, precio_salida_usd_1m = p_salida where id = p_id;
  if not found then raise exception 'Modelo desconocido'; end if;
  perform cm_log(cm_mi_empresa(), 'precio_capturado', jsonb_build_object('modelo', p_id, 'entrada', p_entrada, 'salida', p_salida));
end $$;

create or replace function public.cm_guardar_nota(p_org uuid, p_alcance text, p_titulo text, p_contenido text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_org uuid := p_org;
begin
  if length(btrim(coalesce(p_titulo,''))) = 0 or length(p_titulo) > 120 then raise exception 'Título de 1 a 120 caracteres'; end if;
  if length(btrim(coalesce(p_contenido,''))) = 0 or length(p_contenido) > 2000 then raise exception 'Contenido de 1 a 2000 caracteres'; end if;
  if p_alcance = 'empresa' then
    if not cm_es_admin_empresa() then raise exception 'Solo el admin de la empresa publica para toda la empresa'; end if;
    v_org := cm_mi_empresa();
  elsif p_alcance = 'org' then
    if not cm_es_admin_de(p_org) then raise exception 'Solo un admin de esta organización agrega notas'; end if;
  else raise exception 'Alcance inválido'; end if;
  insert into cm_conocimiento (org_id, alcance, titulo, contenido, autor)
  values (v_org, p_alcance, btrim(p_titulo), btrim(p_contenido), (select email from auth.users where id = auth.uid()))
  returning id into v_id;
  perform cm_log(v_org, 'nota_guardada', jsonb_build_object('nota', v_id, 'alcance', p_alcance));
  return v_id;
end $$;

create or replace function public.cm_crear_cliente(p_nombre text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_raiz uuid := cm_mi_empresa(); v_id uuid; r cm_orgs;
begin
  if not cm_es_admin_empresa() then raise exception 'Solo el admin de la empresa crea clientes'; end if;
  if length(btrim(coalesce(p_nombre,''))) = 0 or length(p_nombre) > 80 then raise exception 'Nombre de 1 a 80 caracteres'; end if;
  select * into r from cm_orgs where id = v_raiz;
  insert into cm_orgs (nombre, tipo, padre_id, modelo_orquestador, modelo_talacha, presupuesto_tokens_mes, margen_pct)
  values (btrim(p_nombre), 'cliente', v_raiz, r.modelo_orquestador, r.modelo_talacha, 100000, r.margen_pct)
  returning id into v_id;
  perform cm_log(v_id, 'cliente_creado', jsonb_build_object('nombre', btrim(p_nombre)));
  return v_id;
end $$;

-- Conteo total de notas de mi empresa (para «N visibles de M»). Solo un número.
create or replace function public.cm_total_notas() returns bigint
language sql stable security definer set search_path = public as $$
  select count(*) from cm_conocimiento where cm_raiz(org_id) = cm_mi_empresa()
$$;

-- Consumo del mes por org (respeta lo que el usuario puede ver).
drop function if exists public.cm_consumo_visible();
create function public.cm_consumo_visible() returns table (org_id uuid, consumo bigint, margen_pct numeric)
language sql stable security definer set search_path = public as $$
  select o.id, cm_consumo_mes(o.id), case when cm_es_admin_empresa() then o.margen_pct end from cm_orgs o
  where o.id in (select cm_mis_orgs()) or cm_es_admin_de(o.id)
$$;

-- Precios de costo: solo el admin de la empresa.
create or replace function public.cm_admin_precios() returns table (id text, precio_entrada_usd_1m numeric, precio_salida_usd_1m numeric)
language sql stable security definer set search_path = public as $$
  select m.id, m.precio_entrada_usd_1m, m.precio_salida_usd_1m from cm_modelos m where cm_es_admin_empresa()
$$;

-- Facturación del mes por org y modelo. Costo y margen solo para admin_empresa; el cliente ve su precio final.
-- Sin precio capturado = NULL (no se inventa nada).
create or replace function public.cm_facturacion() returns table (
  org_id uuid, modelo text, llamadas bigint, tokens_entrada bigint, tokens_salida bigint,
  costo_usd numeric, precio_usd numeric, margen_pct numeric)
language sql stable security definer set search_path = public as $$
  select a.org_id, a.modelo, a.llamadas, a.te, a.ts,
    case when cm_es_admin_empresa() then round(a.te * m.precio_entrada_usd_1m / 1e6 + a.ts * m.precio_salida_usd_1m / 1e6, 6) end,
    round((a.te * m.precio_entrada_usd_1m / 1e6 + a.ts * m.precio_salida_usd_1m / 1e6) * (1 + o.margen_pct / 100), 6),
    case when cm_es_admin_empresa() then o.margen_pct end
  from (
    select u.org_id, u.modelo, count(*)::bigint llamadas, sum(u.tokens_entrada)::bigint te, sum(u.tokens_salida)::bigint ts
    from cm_uso u
    where u.creado >= date_trunc('month', now())
      and (u.org_id in (select cm_mis_orgs()) or cm_es_admin_de(u.org_id))
    group by u.org_id, u.modelo) a
  join cm_orgs o on o.id = a.org_id
  left join cm_modelos m on m.id = a.modelo
$$;

-- Público: SOLO conteos.
create or replace function public.cm_resumen_publico() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'orgs', (select count(*) from cm_orgs),
    'clientes', (select count(*) from cm_orgs where tipo = 'cliente'),
    'usuarios', (select count(distinct user_id) from cm_miembros where activo),
    'notas', (select count(*) from cm_conocimiento),
    'tareas', (select count(*) from cm_tareas),
    'tareas_listas', (select count(*) from cm_tareas where estado = 'lista'),
    'tokens_frontera', (select coalesce(sum(u.tokens_entrada + u.tokens_salida), 0) from cm_uso u join cm_modelos m on m.id = u.modelo where m.tipo = 'frontera'),
    'tokens_abiertos', (select coalesce(sum(u.tokens_entrada + u.tokens_salida), 0) from cm_uso u join cm_modelos m on m.id = u.modelo where m.tipo = 'abierto')
  )
$$;

-- Permisos de ejecución
do $$
declare f text;
begin
  foreach f in array array[
    'cm_raiz(uuid)','cm_mis_orgs()','cm_mi_empresa()','cm_es_admin_empresa()','cm_es_admin_de(uuid)','cm_mi_rol(uuid)',
    'cm_log(uuid,text,jsonb)','cm_consumo_mes(uuid)','cm_pedir(uuid,text)','cm_invitar(text,uuid,text)',
    'cm_cambiar_rol(uuid,uuid,text)','cm_activar(uuid,uuid,boolean)','cm_config_org(uuid,text,text,bigint,numeric)',
    'cm_precio_modelo(text,numeric,numeric)','cm_guardar_nota(uuid,text,text,text)','cm_crear_cliente(text)',
    'cm_total_notas()','cm_consumo_visible()','cm_resumen_publico()','cm_al_registrarse()',
    'cm_admin_precios()','cm_facturacion()']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
  end loop;
  foreach f in array array[
    'cm_raiz(uuid)','cm_mis_orgs()','cm_mi_empresa()','cm_es_admin_empresa()','cm_es_admin_de(uuid)','cm_mi_rol(uuid)',
    'cm_pedir(uuid,text)','cm_invitar(text,uuid,text)',
    'cm_cambiar_rol(uuid,uuid,text)','cm_activar(uuid,uuid,boolean)','cm_config_org(uuid,text,text,bigint,numeric)',
    'cm_precio_modelo(text,numeric,numeric)','cm_guardar_nota(uuid,text,text,text)','cm_crear_cliente(text)',
    'cm_total_notas()','cm_consumo_visible()','cm_resumen_publico()','cm_admin_precios()','cm_facturacion()']
  loop
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.cm_log(uuid,text,jsonb) from authenticated;
-- El consumo del mes de una organización solo lo leen las funciones internas y el trabajador:
-- sin esto, un cliente con sesión podía pedir el total de tokens de otra organización.
revoke execute on function public.cm_consumo_mes(uuid) from authenticated;
revoke all on function public.cm_es_demo() from public, anon;
grant execute on function public.cm_es_demo() to authenticated;
grant execute on function public.cm_resumen_publico() to anon;

-- Analítica de modelos: latencia de cada llamada y si también quedó registrada en PostHog LLM Analytics.
alter table public.cm_uso add column if not exists ms integer;
alter table public.cm_uso add column if not exists en_posthog boolean not null default false;
-- security invoker: pasa por la política cm_uso_ver, así cada quien ve solo la analítica de lo que puede leer.
create or replace function public.cm_analitica_modelos() returns table (
  modelo text, llamadas bigint, tokens_entrada bigint, tokens_salida bigint, ms_promedio integer, medidas bigint, en_posthog bigint, ultima timestamptz)
language sql stable security invoker set search_path = public as $$
  select u.modelo, count(*)::bigint, sum(u.tokens_entrada)::bigint, sum(u.tokens_salida)::bigint,
         round(avg(u.ms))::integer, count(u.ms)::bigint, count(*) filter (where u.en_posthog)::bigint, max(u.creado)
  from cm_uso u group by u.modelo order by count(*) desc, u.modelo
$$;
revoke all on function public.cm_analitica_modelos() from public, anon;
grant execute on function public.cm_analitica_modelos() to authenticated;

-- ───────────── Seguridad: datos personales fuera de los modelos ─────────────
-- Antes de que una petición entre a la fila (y de ahí a cualquier modelo) se ocultan correos, CURP,
-- números de tarjeta y teléfonos. El texto original no se guarda; en la bitácora queda solo el tipo y la cantidad.
create or replace function public.cm_enmascarar(p text, out texto text, out hallazgos jsonb)
language plpgsql immutable set search_path = public as $$
declare
  reglas text[][] := array[
    array['correo',   '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}',          '[correo oculto]'],
    array['curp',     '\m[A-Za-z]{4}[0-9]{6}[HMhm][A-Za-z]{5}[A-Za-z0-9]{2}\M',   '[CURP oculta]'],
    array['tarjeta',  '\m(?:[0-9][ -]?){12,18}[0-9]\M',                           '[tarjeta oculta]'],
    array['telefono', '(?:\+52[ -]?)?\m(?:[0-9][ -]?){9}[0-9]\M',                 '[teléfono oculto]']];
  i int; n int;
begin
  texto := coalesce(p, ''); hallazgos := '{}'::jsonb;
  for i in 1 .. array_length(reglas, 1) loop
    select count(*) into n from regexp_matches(texto, reglas[i][2], 'g');
    if n > 0 then
      texto := regexp_replace(texto, reglas[i][2], reglas[i][3], 'g');
      hallazgos := hallazgos || jsonb_build_object(reglas[i][1], n);
    end if;
  end loop;
end $$;

create or replace function public.cm_tg_proteger_tarea() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  select * into r from cm_enmascarar(new.pregunta);
  if r.hallazgos <> '{}'::jsonb then
    new.pregunta := r.texto;
    perform cm_log(new.org_id, 'dato_sensible_ocultado', jsonb_build_object('tarea', new.id, 'tipos', r.hallazgos));
  end if;
  return new;
end $$;
drop trigger if exists cm_proteger_tarea on public.cm_tareas;
create trigger cm_proteger_tarea before insert on public.cm_tareas
  for each row execute function public.cm_tg_proteger_tarea();

-- Tablero de seguridad: solo conteos, y solo de las organizaciones que quien pregunta puede ver.
create or replace function public.cm_seguridad() returns json
language sql stable security definer set search_path = public as $$
  with mias as (select o.id from cm_orgs o where o.id in (select cm_mis_orgs()) or cm_es_admin_de(o.id)),
  b as (select detalle from cm_bitacora where accion = 'dato_sensible_ocultado' and org_id in (select id from mias))
  select json_build_object(
    'peticiones_protegidas', (select count(*) from b),
    'datos_ocultados', (select coalesce(sum(v.value::int), 0) from b, jsonb_each_text(b.detalle -> 'tipos') v),
    'por_tipo', (select coalesce(jsonb_object_agg(k, s), '{}'::jsonb) from (
        select v.key k, sum(v.value::int) s from b, jsonb_each_text(b.detalle -> 'tipos') v group by v.key) x),
    'tareas', (select count(*) from cm_tareas where org_id in (select id from mias)),
    'frenadas', (select count(*) from cm_tareas where estado = 'rechazada' and org_id in (select id from mias)),
    'llamadas', (select count(*) from cm_uso where org_id in (select id from mias)),
    'accesos_activos', (select count(*) from cm_miembros where activo and org_id in (select id from mias)),
    'accesos_cortados', (select count(*) from cm_miembros where not activo and org_id in (select id from mias)))
$$;
revoke all on function public.cm_enmascarar(text) from public, anon;
revoke all on function public.cm_tg_proteger_tarea() from public, anon, authenticated;
revoke all on function public.cm_seguridad() from public, anon;
grant execute on function public.cm_seguridad() to authenticated;

-- ───────────── Tableros: todos los eventos de la plataforma, resumidos por audiencia ─────────────
-- Solo conteos y sumas de las organizaciones que quien pregunta puede ver. El costo solo sale para el admin
-- de la empresa y los eventos con nombre de usuario solo para quien administra esa organización.
create or replace function public.cm_tableros() returns json
language sql stable security definer set search_path = public as $$
  with mias as (select o.* from cm_orgs o where o.id in (select cm_mis_orgs()) or cm_es_admin_de(o.id)),
  adm as (select o.id from cm_orgs o where cm_es_admin_de(o.id)),
  t as (select * from cm_tareas where org_id in (select id from mias)),
  u as (select x.*, m.tipo, m.nombre, m.precio_entrada_usd_1m pe, m.precio_salida_usd_1m ps
        from cm_uso x left join cm_modelos m on m.id = x.modelo where x.org_id in (select id from mias)),
  b as (select * from cm_bitacora where org_id in (select id from mias)),
  mi as (select * from cm_miembros where org_id in (select id from mias))
  select json_build_object(
    'es_admin_empresa', cm_es_admin_empresa(),
    'tareas', (select json_build_object('total', count(*), 'listas', count(*) filter (where estado = 'lista'),
        'en_fila', count(*) filter (where estado = 'en_fila'), 'trabajando', count(*) filter (where estado = 'trabajando'),
        'rechazadas', count(*) filter (where estado = 'rechazada'),
        'seg_promedio', round((avg(extract(epoch from (terminado - creado))) filter (where estado = 'lista'))::numeric, 1),
        'seg_max', round((max(extract(epoch from (terminado - creado))) filter (where estado = 'lista'))::numeric, 1),
        'ultima', max(creado)) from t),
    'por_org', (select coalesce(json_agg(x order by x.tokens desc, x.nombre), '[]'::json) from (
        select o.nombre, o.tipo, o.presupuesto_tokens_mes presupuesto,
          (select count(*) from t where t.org_id = o.id) tareas,
          coalesce((select sum(tokens_entrada + tokens_salida) from u where u.org_id = o.id and u.creado >= date_trunc('month', now())), 0) tokens,
          case when cm_es_admin_empresa() then (select round(sum(tokens_entrada * pe / 1e6 + tokens_salida * ps / 1e6), 4)
            from u where u.org_id = o.id and u.creado >= date_trunc('month', now())) end costo_usd,
          (select round(sum((tokens_entrada * pe / 1e6 + tokens_salida * ps / 1e6) * (1 + o.margen_pct / 100)), 4)
            from u where u.org_id = o.id and u.creado >= date_trunc('month', now())) precio_usd
        from mias o) x),
    'por_tipo', (select coalesce(json_agg(x), '[]'::json) from (
        select coalesce(tipo, 'sin tipo') tipo, count(*) llamadas, sum(tokens_entrada + tokens_salida) tokens from u group by 1 order by 1) x),
    'por_modelo', (select coalesce(json_agg(x), '[]'::json) from (
        select coalesce(nombre, modelo) modelo, tipo, count(*) llamadas, round(avg(ms)) ms_prom, max(ms) ms_max,
          round(avg(tokens_entrada + tokens_salida)) tokens_prom, count(*) filter (where en_posthog) en_posthog
        from u group by 1, 2 order by 3 desc) x),
    'por_papel', (select coalesce(json_agg(x), '[]'::json) from (
        select papel, count(*) llamadas, sum(tokens_entrada + tokens_salida) tokens from u group by 1 order by 1) x),
    'eventos', (select coalesce(json_agg(x), '[]'::json) from (
        select accion, count(*) n, max(creado) ultima from b group by 1 order by 2 desc, 1) x),
    'recientes', (select coalesce(json_agg(x), '[]'::json) from (
        select b.accion, b.actor, b.creado, (select nombre from cm_orgs o where o.id = b.org_id) org
        from b where b.org_id in (select id from adm) order by b.id desc limit 12) x),
    'accesos', (select json_build_object('activos', count(*) filter (where activo), 'desactivados', count(*) filter (where not activo),
        'por_rol', (select coalesce(jsonb_object_agg(rol, n), '{}'::jsonb) from (select rol, count(*) n from mi where activo group by 1) r)) from mi),
    'invitaciones', (select count(*) from cm_invitaciones i where not i.usada and i.org_id in (select id from adm)),
    'orgs', (select json_build_object('areas', count(*) filter (where tipo = 'area'), 'clientes', count(*) filter (where tipo = 'cliente')) from mias),
    'notas', (select json_build_object('total', count(*), 'empresa', count(*) filter (where alcance = 'empresa'),
        'ultima_hora', count(*) filter (where creado >= now() - interval '1 hour')) from cm_conocimiento c
        where (c.alcance = 'empresa' and c.org_id = cm_mi_empresa()) or (c.alcance = 'org' and c.org_id in (select id from mias))),
    'ocultados', (select coalesce(sum(v.value::int), 0) from b, jsonb_each_text(b.detalle -> 'tipos') v where b.accion = 'dato_sensible_ocultado'))
$$;
revoke all on function public.cm_tableros() from public, anon;
grant execute on function public.cm_tableros() to authenticated;

-- Realtime
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'cm_tareas') then
    alter publication supabase_realtime add table public.cm_tareas; end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'cm_uso') then
    alter publication supabase_realtime add table public.cm_uso; end if;
  -- Conocimiento en vivo: Realtime revisa la política cm_con_ver por cada suscriptor,
  -- así que una nota nueva solo le llega a quien RLS deja leerla.
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'cm_conocimiento') then
    alter publication supabase_realtime add table public.cm_conocimiento; end if;
end $$;

-- Actividad pública de la sala (portada sin sesión): solo tipo de equipo, estado, tokens y hace cuánto.
-- Sin nombres de organización, sin preguntas y sin respuestas.
create or replace function public.cm_actividad_publica() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('tipo', x.tipo, 'estado', x.estado, 'hace_s', x.hace_s,
    'tokens', x.tokens, 'modelos', x.modelos) order by x.creado desc), '[]'::json)
  from (
    select t.creado, o.tipo, t.estado, greatest(extract(epoch from (now() - t.creado))::int, 0) as hace_s,
      (select coalesce(sum(u.tokens_entrada + u.tokens_salida), 0) from cm_uso u where u.tarea_id = t.id) as tokens,
      (select count(distinct u.modelo) from cm_uso u where u.tarea_id = t.id) as modelos
    from cm_tareas t join cm_orgs o on o.id = t.org_id
    order by t.creado desc limit 6) x
$$;
revoke all on function public.cm_actividad_publica() from public;
grant execute on function public.cm_actividad_publica() to anon, authenticated;

-- ── Baúl de contraseñas ──
-- El cliente guarda la contraseña de un servicio para que el agente haga la implementación. La contraseña se cifra
-- en el navegador con la llave pública del agente (RSA-OAEP) y lo que llega aquí es el sobre cerrado, que además se
-- guarda en Supabase Vault. Nadie lo abre desde la plataforma: ni el cliente, ni el admin de la empresa, ni un modelo.
-- Solo el agente (service_role + su llave privada, que vive en su servidor) y cada uso queda en la bitácora.
create table if not exists public.cm_baul (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.cm_orgs(id) on delete cascade,
  servicio text not null check (char_length(servicio) between 1 and 60),
  usuario text not null default '' check (char_length(usuario) <= 120),
  secreto_id uuid not null,
  guardado_por text not null,
  creado timestamptz not null default now(),
  usos integer not null default 0,
  ultimo_uso timestamptz
);
alter table public.cm_baul enable row level security;
revoke all on public.cm_baul from anon, authenticated;
-- Solo metadatos, y solo a quien administra esa organización. La columna del secreto no se concede a nadie.
grant select (id, org_id, servicio, usuario, guardado_por, creado, usos, ultimo_uso) on public.cm_baul to authenticated;
drop policy if exists cm_baul_ver on public.cm_baul;
create policy cm_baul_ver on public.cm_baul for select to authenticated using (cm_es_admin_de(org_id));

create or replace function public.cm_baul_guardar(p_org uuid, p_servicio text, p_usuario text, p_sobre text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_sec uuid; v_id uuid;
begin
  if not cm_es_admin_de(p_org) then raise exception 'Solo un admin de esta organización guarda contraseñas en su baúl'; end if;
  if coalesce(btrim(p_servicio), '') = '' then raise exception 'Falta el nombre del servicio'; end if;
  -- Un sobre RSA-2048 en base64 mide exactamente 344 caracteres: así no entra una contraseña en texto claro.
  if p_sobre is null or p_sobre !~ '^[A-Za-z0-9+/]{171}[A-Za-z0-9+/]{171}==$' then raise exception 'El baúl solo recibe la contraseña ya cifrada en tu navegador'; end if;
  if (select count(*) from cm_baul where org_id = p_org) >= 10 then raise exception 'Este baúl ya tiene 10 contraseñas: borra una antes de guardar otra'; end if;
  v_sec := vault.create_secret(p_sobre, 'cm_baul_' || gen_random_uuid()::text, 'Hermes Multiplayer · baúl');
  insert into cm_baul (org_id, servicio, usuario, secreto_id, guardado_por)
  values (p_org, left(btrim(p_servicio), 60), left(coalesce(btrim(p_usuario), ''), 120), v_sec, coalesce(auth.jwt() ->> 'email', 'sistema'))
  returning id into v_id;
  perform cm_log(p_org, 'secreto_guardado', jsonb_build_object('servicio', left(btrim(p_servicio), 60)));
  return v_id;
end $$;

create or replace function public.cm_baul_borrar(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r public.cm_baul;
begin
  select * into r from cm_baul where id = p_id;
  if not found or not cm_es_admin_de(r.org_id) then raise exception 'Sin permiso para borrar esa contraseña'; end if;
  delete from vault.secrets where id = r.secreto_id;
  delete from cm_baul where id = p_id;
  perform cm_log(r.org_id, 'secreto_borrado', jsonb_build_object('servicio', r.servicio));
end $$;

-- Solo el agente: entrega el sobre cerrado, cuenta el uso y lo deja en la bitácora con su motivo.
create or replace function public.cm_baul_usar(p_id uuid, p_motivo text) returns text
language plpgsql security definer set search_path = public as $$
declare r public.cm_baul; v text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Solo el agente abre el baúl'; end if;
  if coalesce(btrim(p_motivo), '') = '' then raise exception 'Falta el motivo: sin motivo no se abre el baúl'; end if;
  select * into r from cm_baul where id = p_id;
  if not found then raise exception 'Esa contraseña no existe'; end if;
  select decrypted_secret into v from vault.decrypted_secrets where id = r.secreto_id;
  update cm_baul set usos = usos + 1, ultimo_uso = now() where id = p_id;
  insert into cm_bitacora (org_id, actor, accion, detalle)
  values (r.org_id, 'agente', 'secreto_usado', jsonb_build_object('servicio', r.servicio, 'motivo', left(btrim(p_motivo), 200)));
  return v;
end $$;

revoke all on function public.cm_baul_guardar(uuid,text,text,text) from public, anon;
revoke all on function public.cm_baul_borrar(uuid) from public, anon;
grant execute on function public.cm_baul_guardar(uuid,text,text,text), public.cm_baul_borrar(uuid) to authenticated;
revoke all on function public.cm_baul_usar(uuid,text) from public, anon, authenticated;
grant execute on function public.cm_baul_usar(uuid,text) to service_role;

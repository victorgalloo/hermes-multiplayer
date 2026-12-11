-- Constanza Multiplayer · semilla (idempotente). TODO es ficticio: el repo es público.

-- Modelos probados con llamadas reales a Bedrock (us-east-1). Precios NULL: los captura el admin en pantalla.
insert into public.cm_modelos (id, nombre, tipo) values
  ('global.anthropic.claude-fable-5-2', 'Claude Fable 5.2', 'frontera'),
  ('us.anthropic.claude-opus-5-5',      'Claude Opus 5.5',  'frontera'),
  ('deepseek.v3.2',                     'DeepSeek V3.2',    'abierto'),
  ('qwen.qwen3-next-80b-a3b',           'Qwen3 Next 80B',   'abierto'),
  ('openai.gpt-oss-120b-1:0',           'GPT-OSS 120B',     'abierto')
on conflict (id) do update set nombre = excluded.nombre, tipo = excluded.tipo;

-- Empresa raíz, áreas internas y clientes (cada cliente con su propio modelo de talacha).
insert into public.cm_orgs (id, nombre, tipo, padre_id, modelo_orquestador, modelo_talacha, presupuesto_tokens_mes, margen_pct) values
  ('00000000-0000-4000-a000-000000000001', 'SuperLeads (demo)', 'empresa', null,
     'global.anthropic.claude-fable-5-2', 'openai.gpt-oss-120b-1:0', 500000, 30)
on conflict (id) do nothing;
insert into public.cm_orgs (id, nombre, tipo, padre_id, modelo_orquestador, modelo_talacha, presupuesto_tokens_mes, margen_pct) values
  ('00000000-0000-4000-a000-000000000002', 'Ventas', 'area', '00000000-0000-4000-a000-000000000001',
     'global.anthropic.claude-fable-5-2', 'openai.gpt-oss-120b-1:0', 200000, 0),
  ('00000000-0000-4000-a000-000000000003', 'Operaciones', 'area', '00000000-0000-4000-a000-000000000001',
     'global.anthropic.claude-fable-5-2', 'deepseek.v3.2', 200000, 0),
  ('00000000-0000-4000-a000-000000000004', 'Colegio Ejemplo Norte', 'cliente', '00000000-0000-4000-a000-000000000001',
     'global.anthropic.claude-fable-5-2', 'deepseek.v3.2', 150000, 30),
  ('00000000-0000-4000-a000-000000000005', 'Universidad Ejemplo Sur', 'cliente', '00000000-0000-4000-a000-000000000001',
     'global.anthropic.claude-fable-5-2', 'qwen.qwen3-next-80b-a3b', 150000, 40)
on conflict (id) do nothing;

-- Conocimiento de ejemplo: 2 de toda la empresa, 1 por cliente, 1 de Ventas.
insert into public.cm_conocimiento (id, org_id, alcance, titulo, contenido, autor) values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000001', 'empresa',
   'Horario de atención (ejemplo)',
   'Ejemplo: el equipo atiende de lunes a viernes de 9:00 a 18:00, hora del centro de México. Fuera de horario se responde al siguiente día hábil.',
   'semilla'),
  ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-a000-000000000001', 'empresa',
   'Tono de respuesta (ejemplo)',
   'Ejemplo: respuestas cortas, claras y en español de México. Primero la respuesta, luego el detalle. Nunca prometer fechas que no estén en una nota.',
   'semilla'),
  ('00000000-0000-4000-b000-000000000003', '00000000-0000-4000-a000-000000000004', 'org',
   'Inscripciones del colegio (ejemplo)',
   'Ejemplo: en el Colegio Ejemplo Norte las inscripciones abren en febrero. Requisitos de ejemplo: acta de nacimiento, boleta anterior y entrevista con la familia. Cupo de ejemplo: 25 alumnos por grupo.',
   'semilla'),
  ('00000000-0000-4000-b000-000000000004', '00000000-0000-4000-a000-000000000005', 'org',
   'Becas de la universidad (ejemplo)',
   'Ejemplo: en la Universidad Ejemplo Sur la beca de excelencia pide promedio mínimo de 9.0 y se solicita en mayo. La beca deportiva se pide en junio con carta del entrenador.',
   'semilla'),
  ('00000000-0000-4000-b000-000000000005', '00000000-0000-4000-a000-000000000002', 'org',
   'Guion de primera llamada (ejemplo)',
   'Ejemplo: en la primera llamada Ventas pregunta tres cosas: cuántos prospectos llegan al mes, quién les contesta y en cuánto tiempo. No se habla de precio hasta la segunda llamada.',
   'semilla')
on conflict (id) do nothing;

# Plan de integración multiempresa de VENTARA POS

Estado: análisis de integración, sin cambios al POS ni a producción.

## Límites de seguridad

- La rama de trabajo es `multiempresa/interfaz-prueba`; no se integra a `main`.
- La única base de datos permitida para esta fase es el proyecto Supabase de pruebas `ventara-multiempresa-pruebas`.
- No cambiar el proyecto Supabase de producción, dominio, DNS, GitHub Pages ni datos reales.
- No desplegar el POS de esta rama hasta eliminar y verificar todas las referencias a los servicios de producción.

## Hallazgos del análisis del código actual

1. El archivo `index.html` del POS inicializa Supabase con una URL y una clave publicable del proyecto de producción. Por tanto, no se debe publicar ni ejecutar esta copia para pruebas multiempresa tal como está.
2. El inicio de sesión actual usa `ventara_auth_email`, después consulta `ventara_accounts` y espera exactamente una cuenta por usuario (`maybeSingle()`). No contempla todavía que una persona pueda pertenecer a varias empresas y elegir una.
3. La carga y persistencia de datos se hacen en una fila de `ventara_state` por `company_id`. Este modelo puede servir como primera etapa de migración, siempre que la tabla esté en el proyecto de pruebas, tenga RLS estricto y cada operación valide la membresía de la empresa.
4. La numeración de facturas usa la RPC `ventara_next_invoice_number` con `p_company_id`. Esa función debe migrarse y probarse en la base de pruebas antes de habilitar facturación.
5. El almacenamiento local usa una clave fija (`ventara_pos_v1`). Debe separarse por empresa y usuario, o evitarse como fuente de verdad, para que los datos locales de una empresa no se mezclen con los de otra.
6. La base de pruebas contiene el núcleo multiempresa (empresas, membresías, roles, permisos, catálogo de módulos y configuraciones), pero todavía no contiene las tablas operativas del POS (`ventara_accounts`, `ventara_state`) ni sus RPC. No se debe conectar el frontend actual a esta base hasta construir y verificar esa capa.

## Arquitectura objetivo

- Identidad global: una cuenta de autenticación por persona.
- Membresías: una persona puede pertenecer a una o varias empresas; cada membresía determina su rol y estado.
- Selector: después de iniciar sesión, cargar únicamente las empresas donde la persona tenga membresía activa y permitir elegir una.
- Contexto de empresa: al seleccionar, fijar el `company_id` de sesión para todas las consultas, escrituras, archivos y consecutivos.
- Datos operativos: inicialmente se puede conservar el estado JSON del POS en una fila por empresa, protegido por RLS. Las tablas relacionales nuevas deben incluir `company_id` y políticas equivalentes.
- Módulos y permisos: leer la configuración desde el catálogo y asignaciones de módulos por empresa; las reglas críticas deben validarse en la base de datos, no solo ocultando botones en el navegador.
- Superadministración: acciones separadas y auditadas; no otorgar privilegios de administrador de plataforma a usuarios normales.

## Fases de trabajo

### Fase 1 — aislamiento técnico
- Crear en la base de pruebas las tablas operativas mínimas, con claves foráneas a `companies`.
- Diseñar políticas RLS para lectura, inserción y actualización según membresía activa y rol.
- Migrar a pruebas la reserva de consecutivos con secuencia independiente por empresa.
- Mantener todos los datos de prueba ficticios.

### Fase 2 — autenticación y selector
- Cambiar el flujo para que, después de autenticar, se consulten todas las membresías activas.
- Mostrar el selector de empresa si hay más de una.
- No cargar el POS hasta que exista una empresa seleccionada y autorizada.
- Resolver roles y módulos para esa empresa.

### Fase 3 — conexión del POS
- Sustituir el identificador de empresa único heredado por un contexto de empresa validado.
- Aislar persistencia local por empresa/usuario.
- Conectar primero solo lectura; después habilitar escrituras controladas.
- Revisar ventas, inventario, clientes, crédito, compras, caja, usuarios y reportes para confirmar que todas las operaciones están dentro del contexto de empresa.

### Fase 4 — pruebas de aislamiento
- Usuario A: solo Ferretería Oliva Demo.
- Usuario B: solo Lavadero Demo.
- Verificar que A no pueda leer ni modificar datos de B, ni cambiando manualmente filtros o parámetros.
- Verificar que consecutivos, módulos, roles y configuraciones sean independientes.
- Probar además un usuario con membresía en ambas empresas.

### Fase 5 — revisión antes de cualquier producción
- Auditoría de RLS, funciones, permisos, claves, almacenamiento y registros.
- Pruebas funcionales y de regresión de cada módulo.
- Solo después de aprobación explícita, preparar un plan separado para migrar datos reales y cambiar el dominio. Esta fase no autoriza cambios de producción.

## Criterio para avanzar

No se conectará ni desplegará el POS hasta que el frontend de pruebas apunte exclusivamente al proyecto Supabase de pruebas, la capa operativa esté creada con RLS y la prueba de aislamiento entre dos usuarios sea satisfactoria.


## Avance verificado — 18 de diciembre de 2026

### Fase 1 — base operativa aislada (implementada en pruebas)

Se creó y aplicó la migración `20261218170000_create_ventara_operational_multiempresa_foundation.sql` únicamente en el proyecto Supabase `ventara-multiempresa-pruebas`.

Incluye:

- `ventara_accounts`: cuentas asociadas a una empresa y a una membresía; una misma identidad puede tener una cuenta distinta por empresa.
- `ventara_state`: estado operativo del POS en una fila independiente por empresa.
- `ventara_invoice_counters`: consecutivos separados por empresa, con prefijos de demostración `D` y `L`.
- RLS habilitado en las tres tablas, con políticas por membresía activa y rol.
- La RPC de consecutivos valida identidad, membresía activa y permiso `sales.write`; no permite ejecutar a `anon`.

Verificaciones realizadas:

- Las tres tablas nuevas tienen RLS activado.
- Se verificó que un usuario sin membresía no ve filas de `ventara_state` (0 filas).
- Se verificó que la cuenta demo autorizada ve las dos filas de las dos empresas demo a las que actualmente pertenece.
- Se verificó que `anon` no puede ejecutar la RPC de consecutivos.

Nota de seguridad: el Advisor marca la RPC de consecutivos por ser una función `SECURITY DEFINER` ejecutable por usuarios autenticados. Es una operación privilegiada deliberada y acotada: valida membresía y permiso antes de incrementar solo el contador de la empresa indicada. No se debe quitar esa protección sin sustituirla por un mecanismo transaccional igualmente seguro. El Advisor también señala que la protección contra contraseñas filtradas está desactivada en Auth; no se modificó esa configuración durante esta migración.

### Lo que todavía no está hecho

- El frontend del POS aún no fue conectado a estas tablas.
- El login actual todavía presupone una sola empresa por usuario; falta implementar el selector después de iniciar sesión.
- No se importaron datos reales ni se habilitó facturación operativa.
- No se creó un segundo usuario de prueba: la verificación de aislamiento entre dos identidades distintas queda pendiente antes de abrir escrituras del POS.

No publicar esta rama como producción. No conectar el dominio ni la base de datos real.


### Fase 2 — primera pantalla de contexto multiempresa (18 de diciembre de 2026)

Se creó `multiempresa-pos-prueba.html` en la rama aislada. Es una pantalla independiente del POS de producción y se conecta exclusivamente al proyecto Supabase de pruebas.

Comportamiento implementado:
- Inicio de sesión con Supabase Auth del proyecto de pruebas.
- Consulta de membresías activas del usuario autenticado.
- Selector que muestra únicamente empresas autorizadas.
- Revalidación de la membresía al cambiar de empresa.
- Carga de módulos y estado operativo filtrados por el `company_id` seleccionado.
- Indicadores de conteo de productos, clientes, ventas y compras, sin mostrar ni modificar registros.
- Aviso cuando falta la cuenta operativa POS individual de esa empresa.
- No hay escrituras, ventas, inventario, abonos, compras ni reserva de consecutivos en esta pantalla.

Verificación adicional de datos en la base de pruebas:
- Hay dos filas de estado operativo ficticio, una por empresa.
- La identidad demo existente tiene dos membresías activas.
- La tabla `ventara_accounts` todavía tiene cero cuentas vinculadas. Por tanto, la pantalla no puede abrir el POS operativo; lo bloquea de forma intencional.

Archivo de prueba: `multiempresa-pos-prueba.html` en la rama `multiempresa/interfaz-prueba`.

URL de vista previa del archivo en GitHub:
https://github.com/juandavidrodriguez-ai/ventara-pos/blob/multiempresa/interfaz-prueba/multiempresa-pos-prueba.html

Esta pantalla no se ha desplegado ni conectado al dominio. No modifica `index.html`, `main`, GitHub Pages, Vercel de producción, dominio, DNS ni Supabase de producción.

### Próximo bloqueo antes de conectar módulos del POS

Hay que provisionar de forma segura una cuenta operativa por membresía (sin elevar el rol de consulta a administrador), y crear una segunda identidad demo con membresía exclusiva al Lavadero. Después se probará que cada identidad solo vea su empresa. No habilitar escrituras hasta completar esa prueba.


### Fase 2.1 — alta de segunda identidad de prueba (18 de diciembre de 2026)

Se amplió la pantalla aislada para permitir:
- Crear una identidad de prueba mediante Supabase Auth (correo nuevo y contraseña nueva de prueba).
- Confirmar el registro por correo cuando el proyecto tenga confirmación de email habilitada.
- Solicitar desde la sesión autenticada una membresía `viewer` únicamente para Lavadero Demo, aprovechando la política RLS de auto-incorporación limitada a las dos empresas ficticias.
- Mantener las operaciones del POS bloqueadas y sin crear una cuenta operativa.

La membresía de auto-incorporación está restringida en RLS a `auth.uid()`, rol `viewer`, estado `active` y los UUID de las dos empresas demo. No permite autoasignarse permisos de administrador ni entrar a empresas reales.

Validación del archivo después del cambio: JavaScript compila sin errores de sintaxis; referencia únicamente al proyecto Supabase de pruebas; alta de usuario y acceso demo de consulta; no hay llamadas de actualización o eliminación. La única escritura es el alta de membresía viewer en el Lavadero Demo, autorizada por la política RLS existente.

Pendiente para ejecutar el ensayo A/B:
- Abrir esta versión desde una URL de prueba publicada; el archivo aún no se ha desplegado.
- Confirmar que la URL de retorno de confirmación de correo esté permitida en la configuración Auth del proyecto de pruebas.
- Registrar una segunda identidad con un correo controlado por el usuario y completar confirmación de correo si está activa.
- Comprobar que esa segunda identidad solo vea Lavadero Demo y que la primera conserve sus membresías demo actuales.


### Vista previa publicada para la prueba (18 de diciembre de 2026)

Se publicó una vista previa independiente en el proyecto Vercel `ventara-multiempresa-demo`, con un archivo estático autocontenido. Deployment `dpl_3VdfQiMxH5xRJVXLBmG6t7Jann6N`, estado `READY`, URL:
https://ventara-multiempresa-demo-ido3odllf-juandavidrodriguez-9469.vercel.app/

La publicación es una vista previa sin alias ni dominio asignado; no se promovió a producción ni se tocó el deployment anterior ni la configuración de dominios. El contenido se comprobó mediante respuesta HTTP 200 y se verificó que el HTML servido corresponde a la pantalla de pruebas y apunta al proyecto Supabase de pruebas.

Antes de que el registro por correo funcione, puede ser necesario añadir la URL exacta de la vista previa a Authentication → URL Configuration → Redirect URLs en el proyecto Supabase de pruebas. No cambiar Site URL ni activar/desactivar confirmación de correo como atajo.

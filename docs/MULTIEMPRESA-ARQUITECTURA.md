# Ventara POS — arquitectura multiempresa (diagnóstico inicial)

**Estado:** diseño y auditoría; no aplicar cambios en producción.  
**Rama de trabajo:** `multiempresa/arquitectura-inicial`  
**Base de código de partida:** commit `8c3d82623272f8b8de22a5d951b03dbbf084fd92` de `main`.

## 1. Objetivo

Un único acceso en `ventara.com.co`. Tras autenticarse, cada usuario ve las empresas a las que pertenece y elige el contexto activo. Los datos, usuarios, permisos, consecutivos, archivos, configuración y módulos de cada empresa quedan aislados. El núcleo de Ventara se mantiene común; la activación y configuración de módulos es por empresa. Un superadministrador de la plataforma gestiona empresas, licencias y módulos sin recibir acceso operativo implícito a los datos comerciales.

## 2. Reglas que no se negocian

- No modificar `main`, GitHub Pages, DNS ni el proyecto Supabase de producción durante el diseño y las pruebas.
- No cambiar el flujo de Auth ni `index.html` hasta tener pruebas de regresión y un plan de compatibilidad.
- No borrar tablas, políticas, funciones, triggers, consecutivos ni respaldos existentes por parecer duplicados.
- Conservar los UUID de empresa existentes y la totalidad del estado JSON, auditoría, respaldos y números de factura.
- Toda migración debe ser aditiva primero, reversible cuando sea posible y verificada con consultas antes/después.
- La interfaz nunca es una frontera de seguridad: el aislamiento se exige en PostgreSQL/RLS y Storage.

## 3. Hallazgos verificados en el estado actual

### Aplicación
- La app es una SPA estática que parte de `index.html`; no hay un proyecto frontend con compilación detectado en la raíz.
- El cliente usa Supabase JS desde CDN y una publishable key.
- `loadAccount()` consulta `ventara_accounts` con `.eq('user_id', ...).maybeSingle()`; asigna un único `currentCompanyId` y carga `ventara_state` para esa empresa. No existe todavía un selector multiempresa en ese flujo.
- El guardado de estado usa RPC y/o consultas a `ventara_state`; la numeración de facturas usa `ventara_next_invoice_number`.
- README conserva una descripción de fases iniciales y no representa por completo el estado actual desplegado.

### Modelo de datos
- Existen dos tablas con propósito de empresa: `public.ventara_companies` y `public.companies`.
- `ventara_companies` es la tabla vinculada actualmente a `ventara_accounts`, `ventara_state`, `ventara_invoice_numbers` y `ventara_audit`; contiene la empresa operativa actual.
- `public.companies` aparece vacía, pero es referenciada por tablas normalizadas nuevas (`products`, `sales`, `cash_registers`, `cash_sessions`, `inventory_movements`, `audit_logs`) y por el SQL histórico `supabase/production-hardening.sql`.
- `ventara_accounts` contiene cuatro cuentas activas asociadas a la empresa actual.
- `company_users` contiene una sola membresía y su FK apunta a `ventara_companies`; no representa todavía a todas las cuentas actuales.
- Las tablas normalizadas nuevas existen y tienen RLS, pero las tablas comerciales consultadas (`products`, `sales`, etc.) aparecen vacías. La app operativa conserva el estado comercial en `ventara_state.state` (JSONB).
- Hay 16 tablas en `public` y una tabla en `private` dentro del inventario consultado.

### Seguridad y RLS
- RLS está habilitado en las tablas inspeccionadas.
- No tienen políticas las tablas `public.ventara_invoice_numbers`, `public.ventara_state_safety_backups` y `private.ventara_state_backups`. Para las dos tablas públicas se observaron RLS activo y ausencia de políticas; se debe revisar además grants y uso previsto antes de cualquier cambio.
- Varias tablas normalizadas tienen solo políticas SELECT o INSERT/SELECT; no se debe asumir que el CRUD está completo ni que la política coincide con el rol funcional esperado.
- Las funciones `user_company_ids()`, `ventara_my_company_id()`, `ventara_my_role()`, `ventara_get_my_account()`, `ventara_load_state()` y `ventara_save_state()` reflejan una cuenta/empresa única o usan `LIMIT 1`.
- El asesor de Supabase reporta funciones SECURITY DEFINER ejecutables por roles externos, entre ellas `ventara_auth_email(text)` y `ventara_next_invoice_number(uuid)`; estas funciones tienen controles internos distintos. También señala funciones trigger (`handle_new_user()`, `ventara_guard_invoice_numbers()`) cuyo hallazgo requiere validación específica porque son funciones de trigger.
- En tablas normalizadas como `companies` y `company_users` existen grants amplios para `anon` y `authenticated`; RLS restringe filas, pero se debe aplicar mínimo privilegio también a nivel de grants.
- La protección de consecutivos de factura es crítica: no modificar su lógica hasta revisar triggers, migraciones, registros y pruebas de no reutilización.

## 4. Decisión de diseño provisional

No se declara todavía una tabla canónica definitiva. La migración tiene que resolver la duplicidad entre `companies` y `ventara_companies` sin interrumpir el sistema actual.

Criterio recomendado para el plan de migración:
1. Tratar `ventara_companies` como registro operativo legado que hoy sostiene cuentas, estado y consecutivos.
2. Tratar `companies` como estructura normalizada nueva actualmente vacía.
3. En el entorno de pruebas, reconciliar ambas usando el mismo UUID de empresa, validar todas las FK y comparar recuentos antes de elegir una única fuente de verdad.
4. No cambiar la producción ni eliminar la tabla legado durante esta fase.
5. La aplicación debe resolver membresías desde una relación usuario-empresa plural; nunca depender de `.maybeSingle()` ni de `LIMIT 1` para seleccionar el tenant activo.

## 5. Modelo objetivo

### Entidades principales

- `companies`: empresa/tenant, estado, identificadores tributarios y configuración general.
- `company_memberships` (evolución compatible de `company_users`): relación N:M entre usuarios y empresas, con estado, rol y fechas.
- `profiles`: identidad global del usuario; no contiene datos comerciales de un tenant.
- `roles` y `permissions`: permisos por acción, asignables a nivel de empresa.
- `company_modules`: módulo, habilitado/deshabilitado, configuración JSON y límites por empresa.
- `subscriptions` / `licenses`: plan, vigencia, estado y límites de uso.
- `platform_admins`: autorización explícita para operaciones de plataforma; no usar `user_metadata` editable por el usuario para autorizar privilegios.
- Tablas operativas: cada fila raíz incluye `company_id NOT NULL`; tablas hijas validan que sus referencias pertenezcan a la misma empresa.
- Archivos: rutas y políticas de Storage segmentadas por UUID de empresa.

### Flujo de acceso

1. El usuario se autentica con el proveedor Auth actual.
2. El backend/consulta autorizada obtiene todas sus membresías activas.
3. Si tiene una empresa, se puede entrar directamente; si tiene varias, aparece selector.
4. La selección de empresa se guarda como contexto de interfaz, pero nunca se acepta como autorización por sí sola.
5. Cada consulta y mutación se valida contra la membresía activa del usuario en la base de datos.
6. Un usuario puede pertenecer a varias empresas con roles diferentes en cada una.

### Aislamiento de datos

- RLS activado en cada tabla expuesta.
- SELECT, INSERT, UPDATE y DELETE con políticas explícitas según operaciones realmente permitidas.
- UPDATE requiere tanto `USING` como `WITH CHECK`.
- Toda escritura comprueba `company_id` y la membresía activa; no confiar en un `company_id` enviado desde el navegador.
- Tablas hijas validan tenant a través del registro padre y evitan referencias cruzadas entre empresas.
- Funciones privilegiadas en esquema no expuesto, con `search_path` fijo, comprobación de `auth.uid()` y permisos EXECUTE mínimos.
- Grants de Data API revisados junto con RLS; no conceder CRUD a `anon` por defecto.
- Vistas evaluadas para que no omitan RLS (usar comportamiento security-invoker cuando aplique).
- Storage con políticas por empresa, no solo carpetas ocultas en la UI.

## 6. Plan por fases

### Fase A — auditoría y respaldo
- Obtener snapshot/export consistente de esquema y datos del proyecto de producción por canal soportado.
- Verificar y documentar restauración antes de tocar datos.
- Inventariar tablas, columnas, FK, índices, triggers, funciones, grants, políticas, buckets y migraciones.
- Registrar conteos y checksums de tablas críticas, incluyendo `ventara_state`, respaldos y consecutivos.

### Fase B — copia aislada
- Mantener esta rama Git separada de `main`.
- Crear un proyecto Supabase de pruebas independiente; no reutilizar Auth ni datos reales de clientes para pruebas funcionales.
- Restaurar una copia saneada/anónima de datos de muestra; nunca copiar secretos al repositorio.
- Confirmar que GitHub Pages sigue apuntando a `main` y que la rama no se publica a clientes.

### Fase C — modelo y RLS
- Reconciliar las dos tablas de empresa preservando UUID y FKs.
- Completar membresías para usuarios existentes con validación explícita.
- Definir roles y permisos por empresa, y administración de plataforma por separado.
- Diseñar y probar políticas con dos tenants ficticios y usuarios con membresía simple, múltiple y revocada.
- Probar lectura, inserción, actualización, eliminación, acceso cruzado, IDs manipulados, RPC y Storage.

### Fase D — aplicación
- Crear selector de empresa y contexto de tenant sin cambiar inicialmente el login.
- Sustituir la resolución de empresa única por membresías plurales.
- Adaptar guardado/carga de estado y consecutivos para recibir contexto autorizado, manteniendo la reserva atómica y la inmutabilidad de facturas.
- Añadir configuración de módulos por empresa y panel de superadministrador.
- Regresión completa de caja, ventas, crédito, inventario, compras, cartera, CxP, usuarios e impresión.

### Fase E — lanzamiento controlado
- Revisión de seguridad y restauración ensayada.
- Piloto con empresas de prueba.
- Despliegue en subdominio de pruebas.
- Aprobación explícita antes de migración de datos, cambio DNS o sustitución de producción.

## 7. Bloqueos antes de implementar

1. No hay todavía un respaldo completo exportado y una restauración ensayada documentados en esta rama.
2. No se ha creado un proyecto Supabase separado para pruebas.
3. No se ha probado el aislamiento entre dos empresas ficticias.
4. No se ha definido todavía el catálogo final de roles, permisos y módulos.
5. Las alertas RLS/grants/SECURITY DEFINER deben clasificarse una por una para no romper login ni reservas de consecutivos.

**Conclusión:** hay cimientos reutilizables, pero no existe aún una implementación multiempresa completa y demostrablemente aislada. Esta rama es el espacio de diseño y pruebas; producción permanece intacta.


## Estado de la prueba técnica (18 de diciembre de 2026)

Se creó un proyecto Supabase independiente llamado `ventara-multiempresa-pruebas` (plan Free), sin importar datos ni usuarios de producción.

Implementado únicamente en este proyecto de pruebas:
- Catálogo de empresas, membresías, roles, permisos y administradores de plataforma.
- Catálogo de módulos y configuración independiente por empresa.
- Tabla de registros ficticios con `company_id` obligatorio.
- RLS habilitado en las nueve tablas del prototipo.
- Funciones auxiliares de autorización en el esquema no expuesto `private`, con `search_path` fijo y ejecución restringida.
- Privilegios de `anon` retirados de las tablas y de los privilegios por defecto.
- Restricción para impedir que un administrador de empresa eleve a otro usuario al rol de propietario.

Empresas ficticias:
- Ferretería Oliva Demo: ventas, inventario, crédito, compras, cuentas por pagar, caja y reportes.
- Lavadero Demo: ventas, caja y reportes; ventas configuradas en modo de servicios.

Pruebas ejecutadas en transacciones revertidas:
- Un usuario de Ferretería solo consulta sus registros y su empresa.
- Un usuario de Lavadero solo consulta sus registros y su empresa.
- Un usuario no puede modificar módulos ni registros de la otra empresa.
- La administración de módulos propios funciona y los módulos de la otra empresa permanecen aislados.
- Un administrador no puede asignar el rol de propietario a otro usuario.
- Tras retirar privilegios de `anon`, las pruebas de aislamiento siguen pasando.

Resultado de Supabase Security Advisors en este prototipo: sin alertas (`lints: []`).

Migraciones registradas:
- `20261218161254_create_multiempresa_core_and_demo_data`
- `20261218161314_tighten_company_admin_membership_grants`
- `20261218161402_revoke_anon_access_from_multiempresa_tables`

**Alcance y pendientes:** esto demuestra que el aislamiento de datos y la configuración modular son viables en la base de datos de prueba. Todavía no implementa ni valida el inicio de sesión visual, selector de empresas, panel de superadministrador, permisos completos por módulo en la interfaz, ni la adaptación del frontend actual. No copiar ni migrar datos de producción hasta completar esas pruebas y el plan de respaldo/restauración.


## Segunda etapa — selector de empresas y prueba de acceso (18 de diciembre de 2026)

Se añadió un prototipo separado en `multiempresa-demo.html` y se publicó como Edge Function del proyecto aislado `ventara-multiempresa-pruebas`:
- Función: `multiempresa-demo`, estado reportado por Supabase: ACTIVE, versión 2.
- Sirve únicamente la interfaz de demostración; no recibe ni expone claves secretas.
- El navegador usa la publishable key del proyecto de pruebas y Supabase Auth.
- La página permite crear/iniciar sesión de usuarios de prueba, incorporarse a las empresas demo, ver el selector de empresas, consultar los módulos habilitados y ver registros ficticios.
- La página no se conecta al proyecto de producción ni usa el login de clientes.

Seguridad de la incorporación demo:
- Se sustituyó una primera función SECURITY DEFINER pública por una política RLS de inserción directa.
- Un usuario autenticado solo puede agregarse a las dos empresas ficticias y únicamente con rol `viewer`.
- No puede asignarse a sí mismo propietario o administrador.
- El Security Advisor volvió a quedar sin alertas después de retirar la función SECURITY DEFINER pública.

Pruebas adicionales en transacciones revertidas:
- Un usuario con membresía en dos empresas ve exactamente dos empresas y tres registros ficticios.
- Un usuario con membresía en una sola empresa ve exactamente una empresa y un registro.
- Un usuario nuevo puede incorporarse como `viewer` y solo ve la empresa a la que se agregó.
- La política bloquea el intento de autoasignarse el rol `owner`.

**Pendiente de prueba manual:** crear dos cuentas demo desde la interfaz, verificar el comportamiento real del correo de confirmación de Auth en el navegador y comprobar la experiencia visual en escritorio/móvil. La publicación de la Edge Function se reporta ACTIVE, pero la respuesta HTTP y el flujo de navegador no han sido verificados desde esta sesión. La URL de esta demostración no debe compartirse como acceso de producción.

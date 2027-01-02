<div align="center">
  <img src="../assets/logo.svg" width="72" height="72" alt="Logo de Agy Powertools" />
  <h1>Agy Powertools</h1>
  <p><strong>Plugin local de mejoras para Antigravity 2.0</strong></p>
  <p>13 idiomas de interfaz, estadísticas de contexto y uso, cambio entre varias cuentas, estimación de cuotas, proxy sin TUN, sincronización multidispositivo, soporte para SSH y WSL2, subagentes con modelos de terceros</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/releases"><img src="https://img.shields.io/github/v/release/WhiteBr1ck/agy-powertools?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/WhiteBr1ck/agy-powertools/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/WhiteBr1ck/agy-powertools?label=License&color=16a34a" height="20" alt="Licencia MIT" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.43%2B-0f172a" height="20" alt="Antigravity 2.33-2.43+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Plataforma" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="../README.md">简体中文</a> | <a href="README_ZH_TW.md">繁體中文</a> | <a href="../README_EN.md">English</a> | <a href="README_FR.md">Français</a> | <a href="README_JA.md">日本語</a> | <a href="README_KO.md">한국어</a> | <a href="README_DE.md">Deutsch</a> | <strong>Español</strong> | <a href="README_RU.md">Русский</a> | <a href="README_VI.md">Tiếng Việt</a> | <a href="README_PT_BR.md">Português (BR)</a> | <a href="README_TR.md">Türkçe</a> | <a href="README_TH.md">ไทย</a> | <a href="README_AR.md">العربية</a></p>
  <p>
    <a href="#capturas-de-pantalla">Capturas de pantalla</a> |
    <a href="#funciones">Funciones</a> |
    <a href="#estable-frente-a-beta">Estable frente a Beta</a> |
    <a href="#instalación">Instalación</a> |
    <a href="#configuración">Configuración</a> |
    <a href="#registro-de-cambios">Registro de cambios</a>
  </p>
</div>

<p align="center">
  <img src="./images/hero-workspace.png" alt="Espacio de trabajo de Agy Powertools" width="100%" />
</p>

> Se conecta a Antigravity 2.0 a través de la interfaz de depuración local y lee las bases de datos de sesión y los registros locales en modo de solo lectura. No modifica los archivos de instalación del cliente ni abre páginas web externas.

---

## Capturas de pantalla

<table>
  <tr>
    <th width="50%">Indicadores del compositor, cuota de doble anillo y barra Git</th>
    <th width="50%">Progreso, cuota y subagentes en Resumen</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-composer.png" alt="Paneles de contexto, velocidad, cuota y barra Git del compositor" width="100%" />
      <p>Consulta el desglose de contexto, las curvas dobles de velocidad reciente y acierto de caché, y las cuotas de 5 horas y semanal (con marca de ritmo de 7 días en Beta) junto al compositor, con una barra opcional de ramas Git sobre la entrada (Beta).</p>
    </td>
    <td>
      <img src="./images/card-overview-panel.png" alt="Progreso de tareas, cuota y subagentes en Resumen" width="100%" />
      <p>Muestra barras de progreso en vivo, listas de tareas, recuento de llamadas a herramientas, cuotas de la cuenta activa y subagentes vinculados en el panel derecho de Resumen, con fijación en ventanas estrechas.</p>
    </td>
  </tr>
  <tr>
    <th>Resumen de uso (Claro)</th>
    <th>Resumen de uso (Oscuro)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-dashboard-light.png" alt="Resumen de uso en tema claro" width="100%" />
      <p>Resume solicitudes, tokens, tasa de acierto de caché, costo estimado, mapa de calor de actividad y estado de los modelos para el ciclo de cuota semanal actual, con filtros por cuenta y fuente.</p>
    </td>
    <td>
      <img src="./images/card-dashboard-dark.png" alt="Resumen de uso en tema oscuro" width="100%" />
      <p>Sigue automáticamente los temas claro y oscuro del cliente, comparando la proporción de tokens, proporción de costo, tasa de acierto de caché y tiempo hasta el primer token entre modelos.</p>
    </td>
  </tr>
  <tr>
    <th>Eventos de solicitudes y filtros de fuente</th>
    <th>Cambio entre varias cuentas, cuentas regresivas y curvas de consumo (Desactivado por defecto)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-requests.png" alt="Eventos de solicitudes y filtros de fuente" width="100%" />
      <p>Filtra solicitudes individuales por cuenta, fuente, modelo, conversación y resultado, señalando caídas de caché en intervalos cortos, compactaciones y el enrutamiento real del modelo de respuesta (Beta).</p>
    </td>
    <td>
      <img src="./images/card-accounts.png" alt="Cambio entre varias cuentas y curvas de consumo de cuota" width="100%" />
      <p>Almacena y cambia varias cuentas de Google localmente mediante el almacén de credenciales del sistema operativo, mostrando cuotas de 5 horas y semanales, cuentas regresivas de reinicio y curvas locales de consumo (Beta).</p>
    </td>
  </tr>
  <tr>
    <th>Configuración por categorías, 13 idiomas y temas personalizados</th>
    <th>Opciones de cuenta, proxy sin TUN y control de actualizaciones</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-settings.png" alt="Configuración por categorías y temas CSS personalizados" width="100%" />
      <p>Seis pestañas por categorías con búsqueda entre pestañas, 13 idiomas de interfaz, fuentes y grosores locales, diseño compacto, tinte de burbujas de usuario y CSS personalizado con varios temas.</p>
    </td>
    <td>
      <img src="./images/card-proxy.png" alt="Opciones de cuenta y configuración de proxy sin TUN" width="100%" />
      <p>Enruta Antigravity mediante un proxy HTTP o SOCKS5 sin TUN a nivel de sistema, con detección automática de proxy local, prueba de conectividad y accesos directos de inicio directo en Windows.</p>
    </td>
  </tr>
  <tr>
    <th>IA avanzada y subagentes externos (Beta, desactivado por defecto)</th>
    <th>Sincronización multidispositivo, WebDAV y canales de actualización</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-ai-assist.png" alt="Funciones avanzadas de IA y selector de modelos multicolumna" width="100%" />
      <p>Incluye traducción del pensamiento, traducción automática de títulos, predicción de intención en el compositor, mejora de prompts y subagentes MCP respaldados por Codex local, Claude Code CLI o modelos personalizados.</p>
    </td>
    <td>
      <img src="./images/card-channels.png" alt="Sincronización del sistema y selector de canal de actualización" width="100%" />
      <p>Agrega el uso entre dispositivos mediante una carpeta compartida o SSH, sincroniza ajustes no confidenciales por WebDAV (Beta) y cambia entre los canales Estable y Beta en Acerca de.</p>
    </td>
  </tr>
</table>

---

## Funciones

- **13 idiomas de interfaz**: Compatible con chino simplificado y tradicional, inglés, francés, japonés, coreano, alemán, español, ruso, vietnamita, portugués de Brasil, turco y tailandés en menús, diálogos, configuración y paneles de Swarm sin alterar los mensajes del chat ni los bloques de código; admite recarga en caliente de `custom-i18n.json`.
- **Indicadores de contexto, velocidad y cuota**: Muestra el desglose por categoría de contexto, reutilización de caché y recuento de compactaciones junto al compositor, junto con curvas dobles de rendimiento y acierto de caché, tiempo hasta el primer token y anillos concéntricos opcionales de cuota `5h + Semanal` y halo perimetral.
- **Panel local de uso y sincronización multidispositivo**: Agrega una página `Powertools` en la barra lateral (y un panel emergente rápido opcional en la barra de título) que combina el uso de escritorio y de `agy` CLI, con 16 divisas de visualización con tipos de cambio en vivo y agregación opcional entre dispositivos mediante carpeta compartida o SSH (el contenido de los chats nunca se sincroniza).
- **Diseño, búsqueda de texto completo y Resumen**: Ofrece espaciado compacto, tinte para burbujas de mensajes del usuario, control de fuentes locales y CSS personalizado; amplía la búsqueda nativa a cuerpos de mensajes, bloques de código y comandos de terminal; muestra progreso de tareas, estado de subagentes y cuotas en Resumen, además del contador de no leídos en la barra de tareas cuando terminan chats en segundo plano.
- **Acciones de sesión y ayudas de entrada**: Bifurca un nuevo chat desde cualquier respuesta, edita mensajes enviados en su lugar, exporta conversaciones a Markdown, abre archivos en editores externos con salto de línea mediante **Abrir con >**, arrastra carpetas para crear proyectos, convierte archivos locales de más de 20 MB en menciones nativas y convierte opcionalmente textos largos pegados en adjuntos `.txt`.
- **Cambio entre varias cuentas y proxy sin TUN (desactivados por defecto)**: Aísla varias cuentas de Google mediante el Administrador de credenciales de Windows, Llavero de macOS o Secret Service de Linux con cambio automático opcional al agotarse la cuota y una vista dual exclusiva para Gemini; enruta Antigravity por HTTP o SOCKS5 con detección de proxy local, pruebas de conectividad y Forzar HTTP/1.1.
- **Soporte para SSH remoto y WSL2**: Lee sesiones remotas y telemetría de uso en ventanas SSH de escritorio sin instalar nada en el servidor; gestiona el puente entre Windows y WSL2, el aislamiento de credenciales y los reinicios.
- **Funciones experimentales de IA (desactivadas por defecto)**: Ofrece traducción del pensamiento (motor integrado sin inicio de sesión o modelo de IA personalizado), traducción automática de títulos de nuevos chats, predicción de intención en línea con `Tab`, proveedores personalizados de 4 protocolos (OpenAI, OpenAI Responses, Anthropic, Gemini) y subagentes externos MCP con Codex local o modelos personalizados.

---

## Estable frente a Beta

Powertools mantiene dos canales de lanzamiento, **Estable** y **Beta**, que comparten la misma configuración local y los mismos datos de uso.

| Elemento | Estable | Beta |
| --- | --- | --- |
| Línea de versión | `v2.20.x` | `v2.21.0-beta.x` |
| Canal predeterminado | Activo en instalaciones nuevas | Opcional desde Configuración |
| Frecuencia de lanzamiento | Más pausada, centrada en correcciones verificadas y compatibilidad con el cliente | Más frecuente, incorporando nuevas funciones mientras se estabilizan |
| Recomendado para | Uso diario donde importa un comportamiento predecible | Probar funciones próximas y enviar comentarios |

### Cómo cambiar de canal

1. Abre **Powertools -> Configuración** y desplázate hasta la sección **Acerca de** al final de cualquier pestaña de ajustes (como **Sistema** o **Cuentas y proxy**).
2. Cambia **Canal de actualización** a **Beta** o **Estable** y haz clic en **Buscar actualizaciones** para instalar.
3. Volver de Beta a Estable **no fuerza una degradación de versión**. El plugin permanece en la compilación actual hasta que se publique una versión Estable más reciente. Cambiar de canal conserva la configuración, las cuentas guardadas y el historial local de uso.

### Novedades de v2.21 Beta

- La **biblioteca de prompts** está activada de forma predeterminada. Inserta prompts desde el menú `+` del compositor o guarda el texto seleccionado con un clic derecho.
- **Orden de proyectos y vista previa del borde**: orden natural de los proyectos de la barra lateral por número inicial (cambio ascendente/descendente en un clic y colocación automática) y vista previa en vivo del borde luminoso en los ajustes.
- **Mejoras en subagentes externos**: aislamiento opcional en Git worktree con diff, fusión y limpieza, adjuntos de imágenes locales y directorios locales de habilidades en solo lectura para trabajadores API directos, y detención bajo demanda.

### Novedades en v2.20.0 Estable

Las siguientes funciones de `v2.20.0-beta.x` ya forman parte de `v2.20.0` Estable (las próximas funciones experimentales llegarán primero a `v2.21.0-beta.x`):

- **Espacio de trabajo y vistas previas sin conexión**: Barra de estado Git y selector de ramas en el compositor (abrir carpeta del espacio de trabajo, buscar y cambiar ramas locales, revisar checkouts de worktrees, desactivada por defecto); vista previa sin conexión de Office para `.xlsx`, `.csv`, `.tsv` y `.docx` (desactivada por defecto); vista previa de HTML local en el navegador integrado (desactivada por defecto).
- **Ayudas de IA y subagentes externos**: Backend local **Claude Code CLI** para subagentes externos; selector unificado multicolumna de proveedor, modelo y nivel de razonamiento; mejorador de prompts en el compositor (`Alt+Shift+E` por defecto con grabación de atajo personalizado y restauración en un clic, desactivado por defecto); idioma de destino de traducción independiente y prompt personalizado para la traducción de títulos en la barra lateral.
- **Planificación de cuotas y fuentes adicionales**: Línea local de ritmo semanal de 7 días y referencia de presupuesto diario; instantáneas locales de cuota sin conexión, notas de cuenta y curvas de consumo al hacer clic; fuentes adicionales de uso configurables (activar o desactivar la fusión de `agy` CLI, incluir sesiones locales de T3 Code Antigravity ACP e incluir opcionalmente modelos de verificación previa de seguridad); observación del modelo de respuesta real y variante de enrutamiento en estadísticas y eventos de solicitudes.
- **Temas, sincronización y opciones de interfaz**: Gestor de CSS personalizado con varios temas (4 preajustes integrados incluido `pixel-mascots`, archivos `.css` por tema y restablecimiento de preajustes); sincronización WebDAV para ajustes no confidenciales, temas CSS, diccionarios personalizados y notas de cuenta; límite de frecuencia de cuadros de animaciones en macOS (15 a 60 FPS); prefijos de fecha de creación en la barra lateral, expansión automática de bloques de pensamiento principales y contracción automática de tarjetas de herramientas MCP; directorio seleccionado de extensiones complementarias con detección local.

---

## Funciones inútiles (pero geniales)

<p align="center">
  <img src="./images/card-border-beam.webp" alt="Vista previa del borde luminoso del compositor al trabajar" width="100%" />
</p>

<p align="center">
  <img src="./images/card-sidebar-beam.webp" alt="Vista previa del borde luminoso de conversaciones activas en la barra lateral" width="100%" />
</p>

<p align="center">
  <img src="./images/card-progress-orb.webp" alt="Vista previa de la esfera 3D de partículas de progreso de tareas" width="100%" />
</p>

- **Borde luminoso del compositor al trabajar (desactivado por defecto)**: Usa un shader WebGL ligero para animar el borde del compositor mientras el agente trabaja y detiene el renderizado al quedar inactivo, con 6 paletas de colores y control de velocidad de `0.25x - 2.0x`.
- **Borde luminoso en la barra lateral (desactivado por defecto)**: Destaca las conversaciones activas en la barra lateral con los estilos **Barrido inferior**, **Pulso interno** o **Pulso externo**, cambiando a ámbar cuando espera aprobación.
- **Esfera 3D de progreso de tareas (alternable por separado)**: Renderiza una esfera 3D de partículas en la tarjeta Progreso de tareas del panel derecho de Resumen que cambia entre 5 estados en vivo (Resolviendo, Buscando, Trabajando, Redactando y Conectando), pausándose automáticamente cuando la ventana pierde el foco o queda oculta; puede desactivarse por separado en **Configuración -> Estadísticas y chat** para conservar solo la lista de tareas y la barra de puntos.

---

## Instalación

> Requisitos: tener Antigravity instalado y haberlo iniciado al menos una vez. Usa Node.js local `>= 22.13` o recurre al `agy-node` incluido con Antigravity. No requiere `npm install` ni permisos de administrador.

### Opción 1: Dejar que un agente lo instale (recomendado)

Envía este prompt a Antigravity o a otro agente local de programación:

> Instala Agy Powertools desde https://github.com/WhiteBr1ck/agy-powertools . Lee primero README_EN.md y docs/INSTALL_AGENT.md, y ejecuta el instalador unificado que proporciona el proyecto usando Node.js local o el entorno incluido con Antigravity. Conserva intactos los demás plugins, ajustes de cuentas e historial de chats, y no cierres por la fuerza el cliente en ejecución. Verifica la versión instalada al finalizar y avísame si hace falta reiniciar el cliente.

Consulta la [Guía de instalación para agentes](INSTALL_AGENT.md) para más detalles.

### Opción 2: Línea de comandos

Descarga y extrae el último archivo ZIP desde [Releases](https://github.com/WhiteBr1ck/agy-powertools/releases) (o clona este repositorio) y ejecuta:

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux / WSL2
sh ./install.sh
```

Reinstalar conserva los ajustes guardados y no cierra Antigravity por la fuerza. Reinicia Antigravity cuando termines tu tarea; **Powertools** aparecerá en la barra lateral izquierda. En macOS, abrir la aplicación original reinicia automáticamente una vez con el parámetro de depuración cuando es necesario, o puedes crear una aplicación de inicio directo en `~/Applications/Antigravity (Powertools).app` desde Configuración (si se fija en el Dock, la aplicación original firmada se abre como un icono separado del Dock por la coincidencia de identificador de paquete de macOS; elimina el lanzador en cualquier momento desde **Configuración -> Sistema** o moviéndolo a la Papelera).

Al iniciar por primera vez tras una actualización, Powertools migra la caché de uso de las fuentes activadas a `db-events-cache.sqlite` y `usage-history-cache.sqlite`. Después de cada migración correcta, conserva el archivo JSON original como copia de seguridad con la extensión `*.json.migrated.bak` para sistemas sin SQLite. Si la migración se interrumpe o la carpeta es de solo lectura, Powertools vuelve a intentarlo al iniciar o actualizar los datos. Las bases de datos originales de las conversaciones no cambian.

**Si Antigravity no puede conectarse en el primer inicio y Powertools no aparece** (sin TUN ni proxy del sistema): Antigravity desactiva los complementos sin conexión. En Windows, cierra Antigravity por completo y ejecuta esto en PowerShell con tu puerto. Después, activa el proxy integrado en los ajustes de cuenta y red de Powertools.

```powershell
$env:HTTP_PROXY = $env:HTTPS_PROXY = 'http://127.0.0.1:7890'
Start-Process "$env:LOCALAPPDATA\Programs\antigravity\Antigravity.exe" -ArgumentList '--proxy-server=http://127.0.0.1:7890'
```

### Actualizaciones y desinstalación

- **Actualizaciones dentro de la app**: Abre **Powertools -> Configuración -> Acerca de -> Buscar actualizaciones** y haz clic en **Instalar actualización**. Los paquetes se verifican con SHA-256 y se revierten automáticamente si el inicio falla.
- **Desinstalación**: Ejecuta `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1` (Windows) o `sh ./uninstall.sh` (macOS / Linux / WSL2). Añade `--keep-settings` para conservar las preferencias. El historial nativo de chats, las cuentas y los demás plugins no se modifican.

---

## Configuración

Todas las opciones se aplican al instante en las 6 pestañas por categorías de **Powertools -> Configuración**, con búsqueda entre pestañas, restablecimiento por sección, exportación/importación JSON y restablecimiento completo.

<details>
<summary><strong>Ver todos los ajustes, variables de entorno y rutas</strong></summary>

### General

| Ajuste | Predeterminado | Descripción |
| --- | --- | --- |
| Activar Powertools | Activado | Interruptor principal; pausa las mejoras de interfaz conservando los ajustes guardados |
| Idioma | Idioma del sistema | Elige entre 13 idiomas de interfaz |
| Fuente local y grosor | Predeterminado del cliente | Busca fuentes locales y define la fuente y el grosor de interfaz/código (la terminal mantiene el predeterminado) |
| Diseño compacto | Activado | Ajusta el interlineado, el espaciado entre bloques y las filas de herramientas conservando el tamaño de fuente del cliente |
| Teñir burbujas de mensajes del usuario | Desactivado | Agrega tinte de fondo y borde a los mensajes del usuario con preajustes, color personalizado e intensidad |
| CSS personalizado | Desactivado | Archivo local `custom.css` con recarga en caliente; Beta añade un gestor con varios temas y 4 preajustes integrados |
| Vista rápida en la barra de título | Desactivado | Agrega un botón arriba a la derecha para abrir el panel emergente de Powertools sobre el chat activo |

### Movimiento y barra lateral

| Ajuste | Predeterminado | Descripción |
| --- | --- | --- |
| Frecuencia de cuadros de las animaciones (Beta) | Seguir la pantalla | Limita los indicadores de estado y la esfera 3D a 15, 24, 30, 45 o 60 FPS en macOS |
| Borde luminoso del compositor al trabajar | Desactivado | Borde luminoso animado mientras trabaja con 6 paletas y control de velocidad |
| Halo de cuota en el compositor | Desactivado | Dibuja la cuota restante alrededor del borde del compositor con opciones de ventana y tono |
| Borde luminoso en chats activos de la barra lateral | Desactivado | Barrido o pulso en chats activos de la barra lateral (ámbar al esperar aprobación) |
| Mostrar fecha de creación en los títulos de la barra lateral (Beta) | Desactivado | Agrega un prefijo discreto `MM-DD` sin cambiar los títulos guardados |
| Grupo de conversaciones en ejecución en la barra lateral | Desactivado | Fija chats activos, subagentes y elementos pendientes de aprobación arriba en la barra lateral |
| Conversaciones por proyecto | `Predeterminado (6)` | Controla los chats visibles por proyecto (`Predeterminado (6)`, `1-10` o `Mostrar todo`) |
| Contador de no leídos en la barra de tareas | Activado | Muestra el recuento de no leídos `(N)` en el título de la ventana cuando terminan chats en segundo plano |
| Esquema persistente / Mantener Resumen | Activado | Mantiene visible la navegación por turnos y conserva el estado del panel Resumen entre chats |
| Fijar Resumen en ventanas estrechas | Desactivado | Mantiene Resumen acoplado en ventanas estrechas (también alternable desde el icono de fijar en Resumen) |
| Barra de worktree y ramas en el compositor (Beta) | Desactivado | Muestra la ruta del espacio de trabajo y un selector con búsqueda de ramas Git locales sobre el compositor |

### Estadísticas y chat

| Ajuste | Predeterminado | Descripción |
| --- | --- | --- |
| Fusionar fuentes de uso externas | CLI activado / demás desactivadas | Fusiona el uso de `agy` CLI; Beta añade interruptor independiente para CLI, T3 Code ACP local y modelos de verificación previa de seguridad |
| Unidad de tokens / Divisa | `K/M/B` / `USD` | Estimaciones con las tarifas públicas estándar de la API, unidades compactas o chinas y 16 divisas con tipos de cambio actualizados |
| Biblioteca de prompts | Activada | Elige «Insertar prompt» en el menú `+` del compositor. Haz clic derecho en el texto seleccionado y elige «Guardar como prompt» |
| Anillo de contexto / Velocidad y estadísticas | Activado | Desglose de contexto e indicador de velocidad con estilos semántico, discreto o solo icono |
| Indicador de cuota en el compositor | Desactivado | Muestra la cuota `Automático`, `5h`, `Semanal` o concéntrica `5h + Semanal` junto al anillo de contexto |
| Progreso de tareas / Cuota en Resumen | Activado / Desactivado | Esfera 3D (alternable por separado), barra de progreso de 20 puntos, lista de pasos y cuotas de cuenta/Codex |
| Estadísticas de subagentes / Duración del turno / Pie de respuesta | Activado / Activado / Desactivado | Uso por subagente, encabezados de duración de turno (clic para herramientas) y estadísticas al pie de la respuesta |
| Actualizaciones por etapa / Búsqueda y lectura en paralelo | Desactivado / Desactivado | Breves avances plegados al finalizar; guía opcional para agrupar lecturas de archivos |
| Expandir automáticamente los bloques de pensamiento (Beta) | Desactivado | Mantiene expandidos los bloques de pensamiento del chat principal respetando el plegado manual |
| Contraer automáticamente las tarjetas de herramientas MCP (Beta) | Desactivado | Contrae tarjetas MCP finalizadas (o por defecto) sin ocultar tarjetas activas, pendientes o fallidas |
| Búsqueda de texto completo en el selector nativo | Activado | Busca en cuerpos de mensajes, bloques de código y comandos de terminal dentro de la búsqueda nativa |
| Bifurcación / Edición / Exportación / Menú de archivos | Activado | Bifurcación de sesiones, edición en línea, exportación a Markdown, **Abrir con >** y análisis al pegar `ssh` |
| Adjuntar automáticamente texto largo pegado | Desactivado | Convierte texto plano que supera el umbral (`1K-8K` caracteres) en adjuntos `.txt` privados |
| Vista previa de Office (Beta) | Desactivado | Vista previa sin conexión de `.xlsx`, `.csv`, `.tsv` y `.docx` con búsqueda, hojas y esquema |
| Vista previa de HTML local (Beta) | Desactivado | Abre archivos locales `.html` / `.htm` en el navegador integrado mediante un token de bucle local aleatorio |
| Soltar carpetas en la barra lateral | Activado | Arrastra carpetas locales a la barra lateral para crear o abrir proyectos |

### Cuentas y proxy

| Ajuste | Predeterminado | Descripción |
| --- | --- | --- |
| Activar cambio entre varias cuentas | Desactivado | Activación opcional con aviso de riesgo; selector en barra lateral, opción para ocultar cuota de Claude/GPT y cambio automático |
| Proxy de aplicación (sin TUN) | Desactivado | Proxy HTTP / SOCKS5 / HTTPS con detección automática, prueba de conectividad, Forzar HTTP/1.1 y acceso directo |

### Sistema

| Ajuste | Predeterminado | Descripción |
| --- | --- | --- |
| Reinicio automático en macOS / App de inicio directo | Activado / Opcional | Reinicia automáticamente una vez con el parámetro de depuración al inicio en frío, o crea un lanzador en `~/Applications` |
| Objetivo de contexto (Experimental) | `Predeterminado` | Elige `Predeterminado`, `256K`, `500K` o `1M` (`Predeterminado` deja sin cambios el comportamiento del cliente) |
| Sincronización de uso multidispositivo | Desactivado | Agrega el uso por carpeta compartida o SSH (sin cuerpos de chat) con exportación respetuosa con la privacidad |
| Sincronización WebDAV (Beta) | Desactivado | Sincroniza ajustes no confidenciales, temas CSS, diccionarios personalizados y notas de cuenta sin subir credenciales |
| Copia y restablecimiento de ajustes | - | Exporta o importa ajustes JSON portables (sin secretos) o restaura los valores predeterminados |
| Canal de actualización | `Estable` | Cambia entre Estable y Beta en Acerca de sin degradación forzada |

### Avanzado (Beta)

| Ajuste | Predeterminado | Descripción |
| --- | --- | --- |
| Traducción del pensamiento / de la actividad | Desactivado | Traduce bloques de pensamiento y resúmenes de pasos con motor gratuito integrado o modelo de IA personalizado; Beta añade idioma de destino independiente |
| Traducir automáticamente títulos de nuevas conversaciones | Desactivado | Traduce en su lugar títulos generados automáticamente en otro idioma; Beta añade prompt personalizado |
| Predicción de intención en el compositor | Desactivado | Sugerencias de continuación en línea con `Tab` cuando el compositor está vacío e inactivo |
| Mejorador de prompts del compositor (Beta) | Desactivado | Reescritura en su lugar del borrador con `Alt+Shift+E` (atajo personalizable) usando contexto del espacio de trabajo y restauración en un clic |
| Subagentes (Powertools) | Desactivado | Delega tareas locales del repositorio por MCP a Codex local, Claude Code CLI (Beta) o modelos personalizados |
| Proveedores personalizados y selector de modelos | - | Configura proveedores OpenAI, OpenAI Responses, Anthropic y Gemini con selección unificada multicolumna |

### Variables de entorno y rutas

| Nombre / Ruta | Descripción |
| --- | --- |
| `ANTIGRAVITY_USER_DATA_DIR` | Directorio personalizado de datos de usuario de Antigravity para perfiles aislados |
| `ANTIGRAVITY_CLI_DATA_DIR` | Directorio personalizado de datos de `agy` CLI (por defecto `~/.gemini/antigravity-cli`) |
| `ANTIGRAVITY_CDP_PORT_FILE` | Ruta explícita a `DevToolsActivePort` (también respeta `AGY_BROWSER_ACTIVE_PORT_FILE`) |
| `~/.gemini/config/plugins/agy-powertools/` | Archivos instalados del plugin y scripts de ejecución |
| `~/.gemini/antigravity/plugin_data/agy-powertools/` | Configuración guardada, metadatos de cuentas, historial de cuotas y caché de precios |

</details>

---

## Extensiones de la comunidad

Las extensiones siguientes son mantenidas y publicadas de forma independiente por autores de la comunidad y no se incluyen en las versiones oficiales de Powertools. Funcionan junto a Powertools usando límites documentados; la instalación, compatibilidad y reportes de errores corresponden al repositorio de cada proyecto. Revisa el código de terceros antes de instalarlo.

- **[agy-supplier-models](https://github.com/holoiallo/agy-supplier-models)** (por [`@holoiallo`](https://github.com/holoiallo), [Releases](https://github.com/holoiallo/agy-supplier-models/releases)): Reutiliza la configuración de proveedores personalizados de Powertools para exponer modelos de terceros en el selector nativo de modelos para el chat principal y llamadas a herramientas.
- **[agy-colab-panel](https://github.com/cyscjl/agy-colab-panel)** (por [`@cyscjl`](https://github.com/cyscjl), [Releases](https://github.com/cyscjl/agy-colab-panel/releases)): Muestra el saldo de CU de Google Colab y el uso de RAM/GPU dentro de Antigravity con soporte de keep-alive y cola automática.
- **[agy-powertools-mods-windows-tray](https://github.com/Arcueid77/agy-powertools-mods-windows-tray)** (por [`@Arcueid77`](https://github.com/Arcueid77), [Releases](https://github.com/Arcueid77/agy-powertools-mods-windows-tray/releases)): Asistente opcional de bandeja del sistema para Windows x64 que oculta ventanas minimizadas de Antigravity y las restaura al instante.
- **[agy-powertools-mods-agent-commander](https://github.com/buguoshixc/agent-commander)** (por [`@buguoshixc`](https://github.com/buguoshixc), [Releases](https://github.com/buguoshixc/agent-commander/releases)): Conecta agentes de programación ACP/CLI locales (DSH, Qoder Desktop/CLI, OpenCode, Gemini CLI) con los subagentes de Powertools y el MCP oficial.

**Crear una extensión complementaria**: Consulta la [Guía de creación de plugins complementarios](COMPANION_PLUGINS.md).

---

## Registro de cambios

### v2.21.0-beta.38

**Correcciones**
- **ai** Se corrige que la predicción de intención y la mejora de prompts no devolvieran nada cuando el servicio de IA solo admite streaming o con algunos modelos que razonan primero (#952, PR #953)
- **privacy** Se corrige que las cookies y algunos tokens de acceso de las solicitudes pegadas no se ocultaran antes de enviarse al servicio de IA (#955, PR #956)

### v2.21.0-beta.37

**Novedades**
- **accounts** El cambio automático de cuenta ya puede hacerse sin esperar a que terminen las tareas. Desactivado por defecto. Al activarlo, cambia en cuanto la cuota llega al límite y se interrumpen las conversaciones y los subagentes en curso (#951)

**Correcciones**
- **quota** Se corrige que la estimación de la cuota al 100 % se quedara en - tras un uso intenso justo al empezar un ciclo (PR #942)
- **subagents** Se corrige que la barra lateral mostrara menos subtareas de las reales mientras los miembros de Swarm esperan tareas en segundo plano (PR #948)
- **subagents** Se corrige que el panel del subagente de Codex mostrara dos veces el mismo texto tras usar una herramienta (#945, PR #946)
- **sidebar** Se corrige que las conversaciones vistas desde Remote Control en la web desaparecieran del grupo de la barra lateral o siguieran como no leídas (PR #949)
- **requests** Se corrige que la tabla de solicitudes obligara a desplazarse en horizontal en ventanas estrechas (#950)
- **files** Se corrige que la vista previa de CSV metiera el resto del archivo en una sola celda cuando una celda contiene comillas (PR #944)

### v2.21.0-beta.36

**Novedades**
- **accounts** El cambio automático de cuenta tiene un nuevo umbral para cambiar antes, con entre un 2 % y un 20 % restante. Por defecto sigue esperando a que se agote la cuota. Con un umbral, la cuota real se consulta al terminar una conversación
- **plugins** Se añaden al directorio de complementos Mobile Web (usar Antigravity del ordenador desde el navegador del móvil) y ZMemory (memoria del proyecto en Markdown) (PR #863, PR #931)

**Correcciones**
- **ssh** Se corrige que el resumen y las solicitudes cargaran sin fin o agotaran el tiempo con una conexión SSH lenta y un historial largo (PR #941)
- **context** Se corrige que faltaran las categorías de contexto y que la velocidad pudiera quedarse en una solicitud antigua al ver una conversación de otro ordenador (#936)
- **sidebar** Se corrige que la tarjeta propia de Antigravity se viera un instante detrás de la tarjeta de la barra lateral (#938)
- **requests** Se corrigen los textos superpuestos en la tabla de solicitudes en algunos idiomas (#939, PR #940)
- **files** Se corrige que la vista previa de CSV separara mal las columnas cuando una celda contiene saltos de línea (PR #935)

<details>
<summary>v2.21.0-beta.35 / v2.20.0</summary>

### v2.21.0-beta.35

**Novedades**
- **ai** La mejora de prompts también funciona al editar un mensaje enviado o mientras una conversación está en curso. Si cambias de conversación durante la reescritura, el resultado se inserta al volver
- **subagents** Puedes enviar indicaciones a un subagente de Codex mientras se ejecuta, sin esperar a que termine (PR #916)
- **conversation** El despliegue automático de los bloques de razonamiento y el plegado de las tarjetas MCP también se aplican a los paneles de subagentes y preguntas laterales (PR #917)
- **quota** Los restablecimientos de cuota muestran la cuenta atrás y la hora exacta (PR #920)
- **sidebar** En el grupo de conversaciones en curso de la barra lateral, las leídas aparecen debajo de las que se están ejecutando (#933)
- **plugins** Se añade Family Usage al directorio de complementos. Reúne el uso de los dispositivos de un grupo familiar (PR #925)

**Correcciones**
- **accounts** Se corrige que el cambio automático de cuenta no hiciera nada al terminar la cuenta atrás, sin explicación, si había otras conversaciones en curso. Ahora indica que está esperando y cambia cuando terminan
- **accounts** El cambio automático tiene en cuenta la cuota de 5 horas, la semanal y el plan, en lugar de elegir una cuenta con poca cuota semanal porque la de 5 horas es algo mayor
- **pricing** Los costes de las conversaciones y del resumen usan los precios definidos en la página de precios. Carbon se calcula por defecto al triple del precio oficial de la API y se puede cambiar
- **subagents** Se corrige que el panel de subagente acoplado a la derecha desapareciera al cambiar de conversación (#919, PR #926)
- **overview** Se corrige que las tarjetas de progreso y cuota aparecieran a veces encima de las secciones propias de Antigravity (PR #921)
- **quota** Se corrige que no se mostrara la hora de restablecimiento cuando la cuota volvía al 100 % a mitad de ciclo (PR #920)
- **composer** Se corrige que los nombres largos de subagentes junto al cuadro de entrada se cortaran sin puntos suspensivos (PR #913)
- **files** Se corrige que en Windows la ventana del editor quedara a veces oculta al abrir un archivo en VS Code u otro editor (#927, PR #932)
- **wsl** Se corrige que en WSL la opción de abrir la carpeta de un archivo abriera siempre Documentos (#929)
- **macos** Se corrige que los reinicios automáticos en macOS y Linux cerraran a veces una ventana recién abierta (#934)

### v2.21.0-beta.34

**Novedades**
- **ai** La mejora de prompts puede adaptar el orden y la redacción al modelo seleccionado. Desactivado de forma predeterminada (PR #904)
- **ai** Se ocultan más formatos de claves en el contenido enviado a servicios de IA (PR #905)

**Correcciones**
- **update** Se corrigen las actualizaciones en la aplicación que en Windows fallaban y volvían a la versión anterior cuando otro programa usa la carpeta del plugin. Si la actualización a esta versión también falla, instálala manualmente una vez (#910)
- **accounts** Se corrige que la cuenta a veces no cambiara automáticamente cuando el mensaje de cuota agotada no está en inglés
- **subagents** Se corrige la longitud de contexto demasiado pequeña de Kimi K3, GLM-5.4, MiniMax M4 y Qwen4, que también podía compactar la conversación demasiado pronto (#912)
- **subagents** Se corrige que no se cargaran los modelos de subagentes de un plugin complementario cuando este tarda en iniciarse (#909)

### v2.21.0-beta.33

**Novedades**
- **composer** Al pegar varios archivos se adjuntan todos, no solo el primero. A partir de 5 adjuntos, los demás archivos locales se insertan como referencias (PR #899)
- **composer** Se pueden pegar carpetas en el cuadro de entrada y se insertan como referencias de carpeta (PR #899)

**Correcciones**
- **quota** Se corrigen la fecha y el orden incorrectos del ciclo anterior en el gráfico de evolución de la cuota tras un restablecimiento anticipado

### v2.21.0-beta.32

**Novedades**
- **plugins** Se añade Token Stats, que muestra el desglose del uso de tokens, a la lista de plugins complementarios (PR #895)
- **pricing** Los costes muy pequeños se muestran como `< $0.0001` en lugar de cero (PR #893)

**Correcciones**
- **overview** Se corrige un área invisible pero pulsable que quedaba a la derecha al contraer el resumen fijado con el atajo o el botón (PR #889)
- **overview** Se corrige el cambio continuo de posición de las tarjetas al usar un plugin complementario que también añade tarjetas al resumen (PR #887)
- **quota** Se corrige que el uso anterior a un restablecimiento de la cuota a veces siguiera contando en la semana actual (PR #898)
- **quota** Se corrige que la estimación de la cuota semanal pudiera quedarse en `-` tras usar la cuota en otro dispositivo (#896)
- **wsl** Se corrige que el contexto y la velocidad desaparecieran repetidamente en la ventana de Windows cuando otro equipo se conecta a WSL por SSH, o al ejecutar la versión de Linux de Antigravity en WSL (#897)
- **files** Se indica el motivo cuando no se puede previsualizar un archivo de Office fuera de la carpeta del proyecto actual (#829)
- **perf** El resumen rápido de la barra de título deja de actualizarse mientras la ventana está oculta (PR #892)

### v2.21.0-beta.31

**Novedades**
- **subagents** El panel de subagentes muestra en directo el razonamiento, las respuestas y las acciones en curso de Claude Code y Codex (PR #875)
- **subagents** Puedes enviar indicaciones a un subagente de Claude Code mientras se ejecuta. Con los que no lo admiten, como Codex, "Encolar" envía el mensaje al terminar la tarea actual (PR #877)
- **providers** Los proveedores Magpie importados con un clic mantienen su lista de modelos sincronizada, y los proveedores locales ya configurados se pueden actualizar con un clic. Los que tienen modelos elegidos a mano no se cambian automáticamente (#867, PR #868)

**Correcciones**
- **subagents** Se corrige que los subagentes ya terminados siguieran esperando, o agotaran el tiempo y perdieran el resultado, porque un programa que habían iniciado seguía en marcha
- **sidebar** Se corrige que cambiar el número de conversaciones por proyecto en la barra lateral no tuviera efecto en Antigravity 2.43 y posteriores (PR #880)
- **subagents** Se corrige que el texto sin enviar apareciera en otra sesión al cambiar entre sesiones de subagentes (PR #875)

### v2.21.0-beta.30

**Novedades**
- **subagents** Los detalles del contexto indican cuándo empieza la compactación automática y cuántas veces se ha compactado (PR #873)
- **subagents** Un subagente de proveedor personalizado que repite la misma acción sin cambios en el resultado recibe primero un aviso y se detiene si nada cambia
- **subagents** Nuevo ajuste "Límite de tiempo por paso", que detiene un subagente de proveedor personalizado cuando un paso tarda demasiado; sin límite por defecto

**Correcciones**
- **startup** Se acorta el inicio del plugin y se reducen los casos en que algunas funciones no se cargaban en equipos lentos (#858, PR #883)
- **sidebar** Se corrige que toda la interfaz fallara con un error al usar un plugin complementario que también modifica la barra lateral (#872, PR #878)
- **subagents** Se corrige que los modelos de Claude Code con contexto de 1M se mostraran como 200k (PR #873)
- **subagents** Se corrige que los subagentes de plugins complementarios no mostraran una pregunta pendiente de respuesta y usaran un tiempo de espera incorrecto (PR #873)
- **quota** Se corrigen las estimaciones de cuota que aún podían salir muy infladas al empezar un ciclo nuevo o restaurarse la cuota a mitad de ciclo (#885)
- **updates** Se corrige la descarga de actualizaciones a través de un proxy con algunas versiones de Node.js. Si la actualización a esta versión sigue fallando, desactiva el proxy e inténtalo de nuevo, o instálala manualmente (#886)
- **proxy** Se corrige la conexión a través de un proxy con direcciones HTTPS escritas como dirección IP (#874, PR #876)
- **subagents** Se corrige que los subagentes de Codex mostraran el uso total de una ejecución como uso del contexto, a veces con un 100 % erróneo (#871)

### v2.21.0-beta.29

**Novedades**
- **language** Si Antigravity ya usa el mismo idioma, se conserva su propia traducción y el plugin solo completa el texto que falta (#859)
- **subagents** Se puede definir la longitud de contexto de cada modelo de proveedor personalizado para los subagentes externos
- **files** Mantén pulsada Option / Alt y haz clic en un archivo para abrirlo con la aplicación predeterminada (PR #869)
- **mods** La página de plugins complementarios permite buscar actualizaciones de los plugins seleccionados instalados. Solo avisa de las versiones nuevas, nunca las instala automáticamente (#856, PR #866)
- **remote-control** Nuevo interruptor para el uso de conversaciones de otros dispositivos, que puedes desactivar si cargan despacio; activado por defecto (#845)

**Correcciones**
- **quota** Se corrigen las estimaciones de cuota muy infladas o mostradas como `-` tras restaurarse la cuota a mitad de ciclo, como en el reinicio de Navidad (#862, #865)
- **quota** Se corrigen las estimaciones demasiado altas cuando la cuota se descuenta con unos minutos de retraso y se tomaba por uso de otro dispositivo (#857)
- **compatibility** Se corrige que el plugin no apareciera y avisara de una incompatibilidad falsa al iniciar en equipos lentos (#858)
- **fonts** Se corrige un posible bloqueo al arrastrar la barra de desplazamiento de la lista de fuentes (#838)
- **remote-control** Se reducen los bloqueos al cargar mensajes antiguos en conversaciones de otros dispositivos (#845)
- **progress** Se corrige que una lista de tareas antigua sin terminar siguiera visible tras acabar los turnos posteriores (#864)
- **sync** Se reduce el tráfico de la carpeta de sincronización; los historiales grandes se sincronizan con menos frecuencia (#850)

### v2.21.0-beta.28

**Novedades**
- **quota** La curva de consumo semanal ahora conserva toda la semana, muestra escala y fechas, e indica la cuota restante de cada punto al pasar el cursor (#854, PR #855)

**Correcciones**
- **fonts** Se corrige el bloqueo de la aplicación al abrir la lista de fuentes cuando hay muchas fuentes instaladas (#838, PR #848)
- **remote-control** Se corrigen las conversaciones de otros dispositivos que se quedaban cargando y los mensajes antiguos que a menudo no se cargaban (#845, PR #849)

### v2.21.0-beta.27

**Novedades**
- **sidebar** Nuevo selector de dispositivo en la barra lateral para filtrar por dispositivo los proyectos, las conversaciones y los chats fijados y en curso; desactivado por defecto (#805, PR #846)
- **quota** Los registros locales de cuota sin conexión se pueden eliminar uno a uno. Solo se borra el registro local y vuelve a aparecer al iniciar sesión de nuevo en esa cuenta (#842)
- **subagents** Nuevo interruptor «Usar siempre el permiso de arriba»: los subagentes mantienen el permiso elegido en Ajustes y el chat principal no puede reducirlo; desactivado por defecto (#836)

### v2.21.0-beta.26

**Correcciones**
- **accounts** Se corrige que el cambio automático de cuenta no se activara cuando la cuota estaba agotada pero aún se mostraba un pequeño resto. Ahora se encuentran cuentas candidatas para Orchestrator (Neon / Carbon) y modelos de proveedores personalizados, y se omiten las cuentas sin el modelo actual (#833)
- **auto-allow** Se corrige que la autorización automática de permisos no funcionara cuando Antigravity usa su propia interfaz en un idioma distinto del inglés (#840)
- **providers** Se corrige el rechazo de las solicitudes a CommandCode por falta del identificador de sesión (#839)
- **updates** Las actualizaciones automáticas se aplazan mientras haya subagentes externos en ejecución, para no interrumpir su trabajo (PR #844)
- **install** Se corrigen los fallos de instalación y actualización cuando `.gemini` está en una unidad exFAT (#843)
- **git** Se corrige que las ramas con el mismo nombre que una etiqueta aparecieran mal en la lista del cuadro de entrada y no se pudiera cambiar a ellas (PR #834)

### v2.21.0-beta.25

**Correcciones**
- **prompt-enhance** La mejora de prompts ya no elimina las referencias `@archivo` ni los comandos de barra. Las preguntas siguen siendo preguntas y no se convierten en peticiones de cambiar código
- **overview** Se corrige la desaparición del panel de resumen al mover la ventana entre pantallas con distinta escala (PR #832)
- **proxy** Se corrige que los proxies con solo contraseña la perdieran y no conectaran tras reiniciar desde la aplicación (PR #827)
- **subagents** Se corrige que se reactivara la conversación original cuando otra había asumido la espera de un subagente externo (#828)
- **drafts** Se corrige un aviso falso de envío no confirmado tras enviar mensajes con listas, títulos o citas (PR #831)

### v2.21.0-beta.24

**Novedades**
- **intent** Predicción de intención en el cuadro de preguntas paralelas (`/btw`). Sigue el interruptor de predicción de intención existente y `Tab` acepta la sugerencia (#793, PR #811)
- **docs** Se añade una guía en árabe (#566, PR #809)

**Correcciones**
- **translate** Se corrige la retraducción completa de los bloques de razonamiento al terminar. Los párrafos ya traducidos se conservan y solo se traducen los que faltan (#822)
- **remote-control** Se corrige la falta de contexto, velocidad y uso en conversaciones largas de Remote Control. En conversaciones extremadamente largas aún pueden no mostrarse (PR #810)
- **quota** Se corrige que los registros de cuota semanal de distintas cuentas se afectaran entre sí cuando el modo multicuenta está desactivado y no se puede leer el correo de la cuenta (#814)

### v2.21.0-beta.23

**Correcciones**
- **compat** Adaptación a la nueva estructura de filas de ajustes en Antigravity 2.43.0 para corregir el bloqueo por compatibilidad al iniciar el plugin tras actualizar (#817, #819, PR #812)
- **i18n** Compatibilidad con la interfaz multilingüe oficial de Antigravity 2.42+ / 2.43.0 para estilos de grupos laterales, menú contextual, copiar solo la respuesta final, estado en vivo y etiquetas de duración en turco (PR #821)
- **subagents** Corrección de la validación de rutas relativas de imágenes en macOS cuando el espacio de trabajo está en un directorio con enlace simbólico

### v2.21.0-beta.22

**Novedades**
- **subagents** Compatibilidad con imágenes adjuntas en todos los motores de subagentes externos (Native Codex, Claude Code, proveedores de IA personalizados con visión y adaptadores complementarios compatibles), con detección automática de capacidad visual y avisos claros cuando no se admiten imágenes
- **subagents** Añadidos selector de imágenes, pegado de capturas y carga por arrastrar y soltar en el panel lateral y a pantalla completa de subagentes (hasta 4 imágenes de 5 MB cada una), con miniaturas en el historial y vista ampliada al hacer clic

### v2.21.0-beta.21

**Correcciones**
- **overview** Se mantiene estable el rango semanal activo al actualizar la cuota para evitar que la vista general parpadee entre el uso de hoy y el de toda la semana
- **quota** Reparación automática de registros semanales fijados a mitad de ciclo por picos breves previos al 100 %, recuperando los totales de la semana completa sin perder el historial de consumo

### v2.21.0-beta.20

**Novedades**
- **cloud-sync** Añadido almacenamiento de objetos compatible con S3 (Cloudflare R2, AWS S3, MinIO, Backblaze B2) para la sincronización en la nube con selector WebDAV/S3 en Ajustes y credenciales en el llavero del sistema (#383, PR #787, PR #788)
- **providers** Compatibilidad con encabezados HTTP personalizados por proveedor de IA (`Name: value` por línea u objeto JSON) en detección de modelos, pruebas, traducción, predicción, mejora de prompts y subagentes externos, con eliminación entre orígenes y ocultación en errores (PR #798)
- **plugins** Añadidos Project Style (degradados, iconos e insignias por proyecto, PR #791) y Command Hang Guard (limita tiempos de notificación de comandos en segundo plano, PR #808) al directorio de extensiones comunitarias

**Correcciones**
- **settings** Idioma de destino unificado en la parte superior del grupo Traducción junto al motor de traducción, eliminando selectores duplicados y ocultando el panel vacío de títulos sin motor IA (#807)
- **quota** Corregido el cálculo del inicio del ciclo semanal ante pequeñas variaciones de reinicio, picos breves al 100 % o pausas tras el reinicio
- **sidebar** Suprimidos los estados activos residuales de conversaciones finalizadas y subagentes colgados para evitar indicadores atascados en la barra lateral (PR #792)
- **sidebar** Reintento automático del límite de conversaciones visibles por proyecto cuando la barra lateral se monta tarde al iniciar (#800, PR #804)
- **drafts** Omitido el seguimiento temporal de envío en menús de comandos barra y comandos barra simples para evitar falsos avisos de borrador no enviado (#797, PR #803)
- **providers** Ampliado el límite de claves API personalizadas de 512 a 8192 caracteres con aviso al omitir entradas guardadas no válidas (#801, PR #802)
- **intent** Aumentado el límite de tokens de salida para modelos de razonamiento Gemini en la predicción de intención para evitar sugerencias vacías (#795, PR #796)
- **companion** Actualización automática de cuotas de adaptadores complementarios al cambiar ajustes, recuperar el foco o finalizar un worker (PR #790)
- **macos** Reconocimiento de aplicaciones Antigravity renombradas o reempaquetadas mediante su identificador de aplicación y no solo por el nombre del archivo (PR #786)

### v2.21.0-beta.19

**Correcciones**
- **codex** Corregido el aviso `(+0 -0)` en ediciones de archivos del subagente Codex recuperando el conteo real de líneas y el diff desde los registros locales de sesión, mostrando el tipo de cambio cuando no haya conteo disponible

### v2.21.0-beta.18

**Novedades**
- **remote-control** Telemetría en vivo para conversaciones Remote Control (`rc~`) en ventana única sin configurar SSH: anillo de contexto, velocidad, TTFT, detalles por turno, progreso y estadísticas de subagentes (#777)
- **subagents** Mostrar subagentes externos activos o esperando respuesta en la barra superior de una sola línea del cuadro de entrada con acceso directo a la salida en vivo y sincronización del haz de actividad (#772, #778)
- **context** Nuevo nivel 400K en el ajuste de Objetivo de contexto y en el selector por conversación (#780)

**Correcciones**
- **remote-control** Corregir fallos en el haz lateral, haz del cuadro de entrada, vista previa al pasar el cursor, precarga, bifurcación y borradores en IDs Remote Control (`rc~`) con virgulilla (PR #776)
- **sidebar** Optimizar el renderizado y la caché de estado del haz lateral y del grupo de monitoreo para reducir notablemente el uso de CPU y GPU (#785)
- **install** Permitir instalar y actualizar en Windows cuando el perfil de usuario es una unión o enlace simbólico a una carpeta real con caracteres no ASCII (#779)
- **wsl** Corregir la detección del puerto de depuración en WSL2 cuando el nombre de usuario de Windows contiene caracteres no ASCII (PR #781)
- **i18n** Corregir la traducción estática de «Message from parent agent» en los 13 idiomas (#784)

### v2.21.0-beta.17

**Novedades**
- **subagents** Se añadieron opciones (desactivadas por defecto) para exponer todos los modelos habilitados del selector de tu cuenta a subagentes nativos y flujos de trabajo, además de personalizar los niveles `flash_lite`, `flash` y `pro` usando tu cuota integrada

**Correcciones**
- **models** Se unificaron los nombres antiguos "Gemini 4 X" y actuales "Gemini X" en un solo modelo en Resumen, Solicitudes, Precios y filtros (#771, PR #775)

### v2.21.0-beta.16

**Novedades**
- **layout** Centra automáticamente la conversación y el cuadro de entrada en el ancho restante cuando el panel Resumen derecho se abre en ventanas anchas (activado por defecto, desactivable en Ajustes) (PR #760)
- **sidebar** Se agregó una opción de diálogo de confirmación antes de archivar conversaciones o proyectos (desactivada por defecto, con el foco inicial en Cancelar) (PR #768)
- **motion** Se habilitó el ajuste de límite de FPS de animaciones en Windows y Linux (0 por defecto sigue la tasa de refresco) (PR #766)
- **plugins** Se agregó Delete Guard (protección en dos capas contra borrados accidentales en modo Turbo, actualmente Windows x64) al directorio de extensiones comunitarias (PR #773)

**Correcciones**
- **pricing** Se reforzó el análisis de la página de precios de Google AI Studio filtrando modelos ajenos al chat y precios de almacenamiento en línea (PR #765)
- **webdav** Se corrigió el guardado de contraseñas WebDAV en WSL para usar correctamente el Administrador de credenciales de Windows (#767, PR #769)

### v2.21.0-beta.15

**Correcciones**
- **pricing** Compatibilidad con nombres de modelos Gemini sin «4» de Antigravity 2.42.0 y tarifa base oficial integrada para Gemini Helium junto con el multiplicador 3x de cuota de Carbon, corrigiendo costos vacíos y estimaciones de cuota bloqueadas (#763, PR #762)
- **routing** Reconocimiento de nombres Gemini sin «4» junto con sus modelos de respuesta reales para evitar falsos avisos de familia cruzada (#761, PR #762)
- **accounts** Aplicación de la misma correspondencia a los controles de nivel gratuito y compatibilidad de modelos por cuenta (PR #762)
- **hooks** Desactivación automática del gancho de activación cuando los subagentes externos están apagados para evitar iniciar Node en llamadas MCP normales (#757)
- **i18n** Compatibilidad con las etiquetas oficiales multilingües de Antigravity 2.42.0 para duración de trabajo y ocultación del equipo local en la barra lateral

### v2.21.0-beta.14

**Novedades**
- **sidebar** Insignias de estado de subagentes externos en segundo plano en filas de la barra lateral, grupo En curso y tarjetas flotantes (#627, PR #746)
- **sidebar** Opción (desactivada por defecto) para ocultar el sufijo "This computer" en proyectos y chats locales de la barra lateral izquierda (PR #755)
- **quota** Panel lateral de cuotas en solo lectura sin activar multicuenta, desbloqueo de selectores de modelos vacíos y detección en un clic de proveedores de IA locales (PR #738)
- **webdav** Sincronización entre dispositivos de archivos de uso y ciclos de cuota por WebDAV, autosincronización al inicio o diaria, límite de instantáneas y confirmación de borrado en dos pasos (PR #719)
- **subagents** Extensión opcional de adaptadores complementarios con dirección en vivo, preguntas bidireccionales, limpieza de sesiones externas y cuotas en Resumen; fusión de pensamientos continuos y grupos plegables en el cajón (PR #718, PR #742, PR #749)
- **ai** Predicción de intención con filtrado de múltiples candidatos y deduplicación de solicitudes (PR #745)
- **i18n** Traducción en los 13 idiomas de los nuevos textos de Antigravity 2.42.0 y controles de revisión de comandos (#739, #748, PR #750)
- **plugins** Incorporación de Auto Skill al directorio comunitario y sustitución de Pi por Agent Direct (PR #727, PR #744)

**Correcciones**
- **linux** Compatibilidad con el cambio de nombre a `antigravity-app` en Linux con Antigravity 2.42.0 (#747, PR #754)
- **pricing** Compatibilidad con el nuevo diseño tabular de la página oficial de precios de Google AI Studio (#715, PR #717)
- **ssh** Evita adjuntar depuración de escritorio en modo SSH remoto y falsos avisos de actualización en curso al guardar ajustes (PR #753)
- **subagents** Corrección de bloqueos y resultados obsoletos ante fallos de arranque, carreras de despertar, cachés reemplazados, líneas de salida excesivas y bloqueos worktree huérfanos (#721, #722, #723, #726, PR #729, PR #731, PR #732, PR #733, PR #756)
- **ai** Mayor límite de salida en la mejora de prompts y rechazo de respuestas truncadas para no contaminar la caché de traducción (#725, PR #720, PR #735)
- **proxy** Mantiene la gestión de errores tras el apretón de manos seguro, revisa cancelaciones y valida longitudes de autenticación SOCKS5 (#724, PR #734)
- **preview** Corrección del fallo de vista previa Office cuando un atributo contiene `>` sin escapar (PR #730)
- **wsl** Corrección del análisis de montajes WSL sin delimitador de opciones tras la raíz de unidad (PR #737)
- **update** Corrección de comparación de versiones ante cadenas no válidas (PR #736)

### v2.21.0-beta.13

**Nuevas funciones**
- **ai** Ampliar la extracción de contexto de conversación para la predicción de intención y la mejora de prompts, con turnos, límite de caracteres y actividad de herramientas configurables (PR #714)
- **sidebar** Añadir una opción (desactivada por defecto) para mostrar el nombre del proyecto en el subtítulo de los chats fijados (PR #712)
- **i18n** Aumentar a 5000 entradas el límite del diccionario de traducción personalizado y registrar un aviso si se trunca (#708, PR #711)
- **plugins** Añadir Chat Images (galería de imágenes y archivos de la conversación con vista previa y salto al mensaje) al directorio de extensiones comunitarias (PR #703)

**Correcciones**
- **compat** Mostrar una tarjeta flotante independiente en la esquina inferior derecha de la ventana principal cuando una actualización rompe la compatibilidad, con comprobación, instalación en un clic y diagnóstico plegable (#704, PR #710)
- **update** Delegar la recuperación fallida del servicio gestionado por el host a un proceso independiente con espera progresiva y límite de reintentos para evitar reinicios repetidos o estados de reversión antiguos (#693, PR #695)
- **windows** Soportar la elevación de administrador bajo demanda al reiniciar un cliente Antigravity con privilegios elevados (#706, PR #707)
- **native** Usar siempre lectura por bloques cuando falla la carga local de recursos, exponer la accesibilidad del puerto de depuración en el diagnóstico y omitir proxies de entorno filtrados en peticiones locales (#649)
- **accounts** Usar lectura de bytes sin procesar en el llavero de Linux cuando falla la decodificación UTF-8 al leer credenciales (#701, PR #705)
- **accounts** Incluir los grupos de cuota de la cuenta al comprobar la disponibilidad de modelos para evitar errores entre grupos (PR #700)
- **ui** Detectar los paneles de extensiones complementarias en el panel auxiliar derecho y excluirlos del cambio entre pestañas cercanas para evitar solapamientos (#691, PR #696)
- **composer** Permitir adjuntar automáticamente texto pegado de hasta 1 MB como archivo `.txt` en ventanas SSH remotas (#713, PR #716)
- **proxy** Soportar patrones con múltiples comodines `*.` y dominios con punto inicial en las reglas de exclusión de proxy (PR #699)
- **plugins** Separar el uso de contexto del último turno del acumulado total de la sesión para las extensiones complementarias (#697, PR #698)

### v2.21.0-beta.12

**Nuevas funciones**
- **ssh** Permite desplegar y ejecutar subagentes externos de extremo a extremo en servidores SSH remotos con confirmación explícita, permiso de solo lectura por defecto, actualización y desinstalación en un clic (PR #644)
- **ssh** Añade un ajuste local de ruta del cliente SSH visible únicamente en entornos SSH y WSL, excluido de la sincronización entre dispositivos (#672, PR #688)
- **plugins** Añade Overview Memo (notas locales en el panel lateral de Resumen) al directorio de extensiones comunitarias (PR #643)

**Correcciones**
- **update** Permite que el sidecar busque e instale automáticamente una actualización compatible de la misma versión mayor si una actualización del cliente rompe la interfaz, con espera ante límites y protección persistente frente a bucles (PR #667)
- **accounts** Admite importar y exportar el formato unificado de credenciales de Antigravity 2.40+ y adoptar explícitamente la cuenta del sistema tras un cambio externo (#668, PR #669)
- **accounts** Sincroniza la cuenta de Antigravity seleccionada en Orca tras cambiar de cuenta para evitar que Orca restaure credenciales anteriores al iniciarse (#675, PR #676)
- **ssh** Lee los recursos de interfaz por bloques en ventanas SSH y WSL2 conservando el error inicial, evitando fallos de montaje por tamaño de mensaje (#672, PR #686)
- **sidebar** Corrige que el cambio de límite de conversaciones por proyecto no surta efecto y mejora la detección localizada de la barra lateral, restableciendo grupos expandidos al cambiar el límite (#671, PR #674)
- **composer** Reintenta leer transcripciones diferidas al finalizar un turno para disparar la predicción de intención sin bloquear el foco ni predecir sobre turnos antiguos (#677, PR #687)
- **subagents** Restaura el reintento automático del campo de tokens en OpenAI, conserva los errores de límite y autenticación con imágenes y corrige la resolución del proxy de Claude (#680, PR #683)
- **translation** Cancela de inmediato el resto de solicitudes paralelas cuando falla una traducción IA por lotes y contabiliza todas las letras Unicode en los títulos (#681, PR #684)
- **sync** Corrige el filtrado de carpetas adicionales, el reinicio indebido del enfriamiento de refresco, la carrera al detener el host y la limpieza de carpetas no vacías en Windows (#682, PR #685)
- **windows** Incluye escritorios redirigidos, carpetas públicas y de inicio al escanear accesos directos de Windows, y al restaurar elimina solo los parámetros añadidos por Powertools (#547, PR #690)
- **perf** Reutiliza el resultado sin cambios del panel de uso al vencer la caché para evitar reconstrucciones en cascada (#679)
- **perf** Libera etiquetas de tiempo desconectadas, limita el escaneo del menú de prompts y el plegado automático, y extrae en orden inverso solo los últimos dos turnos para la predicción (#678)

### v2.21.0-beta.11

**Nuevas funciones**
- **ui** Muestra estadísticas por turno (modelo, tokens, tasa de caché y coste estimado) en el pie de las respuestas de conversaciones secundarias (#657, PR #628)

**Correcciones**
- **perf** Guarda las cachés de uso y eventos de forma incremental en una base de datos local en lugar de reescribir archivos completos en cada solicitud, con migración automática y copia de respaldo (#658, PR #659)
- **accounts** Admite el formato unificado de credenciales de Antigravity 2.40+ en entornos locales, SSH y WSL2 (PR #655)
- **accounts** Detecta los cambios de cuenta locales sin depender de consultas de cuota para evitar mezclar el uso entre cuentas (#632, PR #633)
- **ui** Deja de abrir automáticamente la capa de Resumen sobre el chat al cambiar de conversación en ventanas estrechas o divididas (#654, PR #664)
- **ui** Mantiene estables la altura de fila y el estilo del grupo de conversaciones activas y no leídas en la barra lateral al desplazar listas largas (PR #630)
- **composer** Reutiliza la predicción de intención ya lista al volver a hacer clic en el campo de entrada en lugar de recalcularla (#652)
- **subagents** Conserva el tamaño de contexto medido al reanudar sesiones largas de subagentes externos para evitar compactaciones innecesarias y acelera las compactaciones grandes con resúmenes en paralelo acotados (#634)
- **subagents** Conserva el aviso al alcanzar el límite de pasos en subagentes externos y muestra la duración de la ejecución actual al reanudar en lugar del tiempo acumulado (#635, PR #639)
- **update** Mejora las actualizaciones integradas en Windows conservando el entorno de respaldo, respetando las variables de proxy y ampliando los tiempos de espera de descarga en redes lentas (#626, PR #631)
- **windows** Corrige fallos en los ganchos de reactivación en segundo plano de Windows y repara automáticamente los antiguos al iniciar (PR #629)
- **wsl** Abre la carpeta correspondiente en el Explorador de Windows al usar Mostrar en carpeta desde WSL (#650)
- **ssh** Amplía el tiempo de espera para actualizar estadísticas remotas por SSH y agrupa solicitudes concurrentes duplicadas para reducir errores falsos (#636)
- **macos** Evita tratar ventanas locales de macOS como sesiones remotas SSH cuando heredan variables SSH del terminal (PR #663)
- **i18n** Mejora las etiquetas en chino e inglés para distinguir acciones de worktree y conversación, y corrige traducciones de respaldo y formas en plural (PR #641, PR #642)

### v2.21.0-beta.10

**Correcciones**
- **native** Compatibilidad con Antigravity 2.41.0 y 2.41.1 para restaurar las descripciones emergentes y la lista de conversaciones en la barra lateral tras actualizar (#648, #660, PR #651, PR #653)
- **stability** Detiene la reinyección repetida del script de interfaz tras un error de compatibilidad para evitar aumentos de memoria o cierres inesperados del cliente (#661, PR #662)

### v2.21.0-beta.9

**Nuevas funciones**
- **quota** Añade un gráfico de barras plegable de historial de cuota en la página Cuentas y cuota, mostrando la estimación del ciclo anterior al estar plegado y las estimaciones semanales o de 5 horas en coste y tokens al desplegarlo (#620)

**Correcciones**
- **macos** Mantiene los argumentos de depuración y proxy al reiniciar automáticamente o cambiar de cuenta en macOS para evitar reinicios repetidos (#623)
- **perf** Pausa la animación de luz del cuadro de entrada cuando la pestaña está oculta, fuera de vista o sin foco y respeta el límite de fotogramas para reducir el uso de GPU (#625)

### v2.21.0-beta.8

**Nuevas funciones**
- **usage** Detecta automáticamente las sesiones de Antigravity gestionadas por Kettu y atribuye el uso por cuenta (#612)
- **update** Permite actualizar el complemento cuando `~/.gemini` es un repositorio Git de dotfiles mediante una variable de entorno (#607, #616)

**Correcciones**
- **ui** Evita que las virgulillas simples en las respuestas (como rangos numéricos) se muestren tachadas, conservando el tachado estándar con doble virgulilla (#618)
- **perf** Evita reescrituras completas repetidas de la caché de uso y de las muestras de cuota en reposo (#617)
- **usage** Agrupa las carpetas de sesión de las versiones recientes de Orca en una sola fuente y atribuye las sesiones históricas a sus cuentas (#608, #609)
- **composer** Convierte archivos locales de texto, código o registros pegados en referencias de ruta igual que al arrastrar y soltar (#597)
- **drafts** Flexibiliza la verificación de envío y evita rellenar de nuevo mensajes ya enviados para reducir avisos falsos y borradores duplicados (#606)
- **translation** Aísla el texto fuente de la traducción de razonamiento y descarta salidas desviadas para no contaminar la caché (#604, #610)
- **subagents** Permite elegir el nivel de razonamiento persistent en GPT-6.3 Astra y lo reconoce en la detección automática ligera (#605, #613)
- **i18n** Aplica el diccionario personalizado (`custom-i18n.json`) a los saludos y sugerencias de la pantalla de inicio (#614)
- **windows** Corrige la detección de procesos cuando el nombre de usuario de Windows incluye caracteres no ASCII o paréntesis (#606, #615)
- **privacy** Oculta los encabezados de autenticación Basic y las claves secretas de acceso (#570, #571)

### v2.21.0-beta.7

**Nuevas funciones**
- **translation** Elige Google, Microsoft o un modelo de IA personalizado. Solo la traducción gratuita automática alterna entre Google y Microsoft (#444)
- **subagents** Desactiva la búsqueda web integrada por proveedor personalizado (#595)
- **plugins** Se añade el complemento de Pi CLI a la lista de la comunidad (#493)

**Correcciones**
- **accounts** Se conservan las cuentas y notas si no se puede leer la lista de cuentas (#581, #600)
- **native** Se corrigen las reconexiones continuas en ventanas abiertas durante mucho tiempo (#572)
- **macOS / Linux** Se corrigen los fallos de activación en segundo plano y las ventanas inesperadas tras actualizar en macOS y Linux (#584)
- **update** Desactivar las comprobaciones cancela las instalaciones automáticas pendientes. Las ventanas sincronizan los ajustes y se reducen los avisos de error incorrectos (#582)
- **composer** Al editar mensajes anteriores se conservan las referencias y los saltos de línea sin sobrescribir borradores si falla el reenvío (#579)
- **progress** Las herramientas en ejecución siguen visibles y se eliminan los errores y tareas del turno anterior (#576)
- **usage** Se incluyen las sesiones de las nuevas versiones de Orca y se corrigen los nombres de modelos y detalles de uso anteriores (#583, #598, #599)
- **translation** Las traducciones pendientes ya no vuelven a llenar la caché borrada (#578)
- **ui** Se estabilizan las cifras del pie, se aplica el color del tema en la barra lateral y se iguala el tamaño de texto de las estadísticas al del menú nativo (#569, #596, #601)
- **drafts** Los borradores antiguos no sobrescriben los nuevos ni reaparecen tras borrarlos. Se conserva el último guardado de textos largos y se permite la recuperación manual si el envío es incierto (#580)
- **prompts** Se protegen las bibliotecas de instrucciones ilegibles, se evitan acciones accidentales al escribir y se muestra el total importado (#577)

### v2.21.0-beta.6

**Correcciones**
- **native** Compatibilidad con Antigravity 2.40.0. Tras actualizar, la interfaz del plugin vuelve a aparecer en lugar de quedarse esperando la ventana de Antigravity (#573, PR #591)

### v2.21.0-beta.5

**Nuevas funciones**
- **accounts** Al añadir una cuenta, si el navegador no completa el inicio de sesión por sí solo, puedes pegar el enlace de retorno de localhost de la barra de direcciones para continuar
- **accounts** Puedes exportar las cuentas de este equipo a un archivo e importarlas en otro, eligiendo qué cuentas incluir en cada caso. Las cuentas importadas se comprueban en el primer cambio y, si no son válidas, se vuelve a la cuenta anterior (Windows)
- **accounts** Se rediseña el diálogo para añadir cuentas, que ahora muestra las cuentas del archivo elegido
- **subagents** Puedes enviar instrucciones adicionales a un subagente externo en ejecución sin detenerlo, y los subagentes pueden preguntar al chat principal cuando necesitan una decisión (PR #555)
- **ui** Nuevo botón para reiniciar Antigravity en el panel rápido y en la página completa (PR #558)
- **plugins** Se añaden Agent Team y Follow-up Suggestion Cards a la lista de plugins de la comunidad (PR #557, PR #563)

**Correcciones**
- **composer** Los mensajes ya enviados ya no vuelven a aparecer en el campo de entrada al regresar a un chat (#516, #564, #565, PR #550)
- **codex** Codex de Microsoft Store ya no aparece como no instalado cuando su detección tarda demasiado (#568)
- **update** Las actualizaciones desde la app ya no fallan siempre con el aviso de que hay una actualización en curso (#475)
- **accounts** La confirmación al activar el cambio entre varias cuentas ahora indica que alternar cuentas para eludir los límites de uso puede infringir los Términos del Servicio de Google (#567)
- **macos** Las llamadas a herramientas MCP ya no se bloquean todas tras instalar en macOS (#554, PR #562)
- **ui** El botón de modo de voz ya no sigue visible cuando está activada la opción para ocultarlo (#559, PR #560)
- **subagents** Se elimina el recuadro azul cuadrado al enfocar el campo de entrada de la barra lateral de subagentes (#553)
- **launcher** El aviso de inicio ahora explica el motivo real, que Powertools no se cargó con Antigravity esta vez, en lugar de hablar de una actualización (#547)
- **ssh** En SSH se prefiere un Node remoto compatible con las estadísticas y, si es demasiado antiguo, las estadísticas de sesión piden Node.js 22.13 o posterior (#539)
- **outline** Los puntos de navegación de Resumen y de la barra lateral ya no se descolocan en chats con ediciones en línea o retrocesos (#561)
- **quota** La estimación del 100 % de la cuota semanal ya no sale muy baja cuando hay muchas muestras (#548)
- **subagents** Los subagentes externos limitan los reintentos por compactación de contexto o llamadas a herramientas mal formadas, y el chat principal sigue recibiendo el aviso aunque el host MCP se cierre inesperadamente (PR #543, PR #556)

### v2.21.0-beta.4

**Nuevas funciones**
- **composer** Con la predicción de intención activada, cada conversación en primer o segundo plano genera y guarda una sugerencia al terminar una respuesta, y se muestra al volver sin hacer clic (#536)

**Correcciones**
- **subagents** Corregido que la conversación principal no recibiera el aviso cuando falla el primer intento tras terminar un subagente externo; ahora se conserva el error real (#540)
- **sidebar** El nombre del proyecto ya no se repite en los títulos con fecha de creación cuando Antigravity 2.39 agrupa por proyecto (#537)
- **edit** Enter y Esc vuelven a funcionar al editar mensajes en su sitio, y el cuadro de entrada ya no queda dentro de un mensaje anterior (PR #538)

### v2.21.0-beta.3

**Nuevas funciones**
- **usage** Las solicitudes de las sesiones de Antigravity Cloud que abras se registran en las estadísticas de uso con el origen Cloud, se pueden filtrar y cuentan en la estimación de cuota de la cuenta actual (#517)
- **pricing** Edita el precio o el multiplicador de cada modelo en la página de precios; los cambios se mantienen al volver a obtener precios y al reiniciar, y se pueden restablecer por fila. Carbon usa por defecto 3 veces el precio oficial de la API para estimar la cuota (#520, PR #529)
- **ui** Nuevo ajuste de fuente para código; si se deja vacío, usa la fuente de la interfaz (PR #519)
- **files** Atajo opcional de tecla modificadora y clic para mostrar archivos en su carpeta desde los enlaces del chat y el árbol de archivos, desactivado por defecto (PR #526)
- **composer** Haz clic en la indicación `[Tab]` de las predicciones del cuadro de entrada para insertar la sugerencia (PR #535)
- **composer** Los borradores del cuadro de entrada se guardan de forma continua, así el texto sin enviar se conserva tras reinicios, actualizaciones y bloqueos (#516)
- **providers** Las solicitudes a OpenCode Go como proveedor personalizado se mantienen en la misma sesión automáticamente, sin configuración adicional (#527)
- **plugins** Se añade el plugin complementario NOOA Context al directorio seleccionado (PR #532)

**Correcciones**
- **settings** La configuración guardada ya no vuelve a los valores predeterminados cuando no se puede leer el archivo de configuración al iniciar (#534)
- **stats** La velocidad media ya no puede aparecer más alta que la velocidad máxima (#534)
- **translate** La traducción con IA personalizada ya no responde a los resúmenes de pasos y comandos como si fueran instrucciones, ya no marca como correctas las traducciones vacías del razonamiento y también traduce los bloques de razonamiento que cargan tarde (#523, #524, #525)
- **ui** Corregidas las descripciones emergentes desalineadas de los puntos del índice cuando el índice de la conversación se muestra siempre (#530, PR #533)
- **wsl** Corregido el aviso repetido de reinicio en WSL2 cuando appendWindowsPath está en false (#518)

### v2.21.0-beta.2

**Nuevas funciones**
- **sidebar** Orden natural por nombre para los proyectos de la barra lateral (números iniciales en orden numérico y proyectos de complementos siempre al final), con cambio ascendente/descendente en un clic desde el menú de la barra lateral y los ajustes, además de colocación automática al crear o renombrar proyectos (#490)
- **subagents** Modo opcional de Git worktree aislado con herramientas de diff, fusión y limpieza para que los subagentes externos editen en paralelo sin sobrescribir la copia principal (#465, PR #498)
- **subagents** Soporte para imágenes locales y directorios locales de habilidades en solo lectura en trabajadores API directos, junto con una herramienta para detener trabajadores en curso bajo demanda (PR #501, PR #509, PR #510)
- **ui** Vista previa en vivo del borde luminoso de actividad en los ajustes con actualización inmediata de paleta, velocidad y grosor (PR #489)
- **quota** Detección automática del correo de cuentas Orca, interruptor de atribución de cuota por fuente externa y corrección de ciclos reiniciados al 100 % (PR #503)

**Correcciones**
- **perf** Detiene los bucles de alto uso de CPU en segundo plano al activar la traducción automática de títulos nuevos (#491, PR #506) y acelera el enganche inicial y el sondeo en frío en Antigravity 2.39 (PR #505)
- **subagents** Concilia los trabajadores atascados en curso tras un cierre inesperado del host para poder detenerlos o limpiarlos (#496, #515, PR #504), elimina el límite de pasos por defecto en API directa añadiendo corte tras fallos repetidos (#499), conserva los límites de contexto y salida al consultar modelos y sube el límite de salida predeterminado de Anthropic a 16 384 (#512, #514)
- **progress** Corrige la medición de herramientas en paralelo, el seguimiento activo y las insignias duplicadas en la vista general (PR #513)
- **proxy** Amplía el tiempo de espera del saludo TLS del proxy y reintenta cortes temporales de conexión (PR #500)
- **i18n** Traduce los bloques de pensamiento y resúmenes de pasos en preguntas laterales (`/btw`) (#508, PR #511) y completa las etiquetas pendientes de la pantalla de inicio en chino tradicional (#497)
- **ui** Evita restos del anillo del compositor, el fijado de la vista general y cambios de título cuando los interruptores de interfaz están apagados (PR #502) y corrige la copia de archivos en macOS con espacios o caracteres no ASCII en la ruta (#507)

### v2.21.0-beta.1

**Nuevas funciones**
- **prompts** El menú nativo `+` del compositor incluye «Insertar prompt», con un panel compacto de dos columnas para buscar, agrupar, previsualizar, añadir, editar y eliminar prompts, además de importar y exportar en JSON. Haz clic derecho en cualquier texto seleccionado y elige «Guardar como prompt» para guardarlo (basado en PR #460)
- **sidebar** El grupo de seguimiento de la barra lateral permite mostrar cada entrada en una sola línea. El tono del título, el espaciado y el comportamiento al expandir o contraer coinciden con la barra lateral nativa de Antigravity 2.39 (#480)
- **proxy** El proxy independiente incluye un ajuste para que los subagentes externos puedan prescindir del proxy del complemento (#481)

**Correcciones**
- **quota** La estimación del importe de la cuota semanal sigue visible cuando faltan precios de algunas solicitudes y vuelve a actualizarse si el registro de uso llega con retraso. Se añadieron las tarifas públicas estándar de Gemini 3.5 / 3.7 Flash y se retiró el selector de la oferta de lanzamiento vencida
- **i18n** Los menús contextuales nativos del sistema en Antigravity 2.39 están disponibles en los 13 idiomas (PR #486). Se corrigieron los clics que no respondían y las etiquetas con idiomas mezclados en el submenú de seguimiento de la barra lateral (PR #484)
- **subagents** Los cambios de permisos al hacer preguntas de seguimiento se aplican a la sesión activa del subagente externo. Se restauró la reactivación automática nativa (#479). Se reconoce la ventana de contexto de un millón de tokens de DeepSeek V4 y se evita el bloqueo si falla la compresión anticipada del contexto (PR #483)
- **ui** El indicador de carga de la predicción de intención aparece en el compositor sin añadir una línea (#480)
- **update** Se mejoraron la recuperación tras una actualización interrumpida y la comprobación del estado del cliente (#477), así como la recuperación ante fallos de inicio de Antigravity 2.39 y la protección de los datos de cuota guardados (#478). El aviso muestra el motivo cuando falla el cambio de cuenta (PR #482)
- **sidecar** Se pausan las consultas en segundo plano cuando la ventana está oculta y se amplía el intervalo de reintento si el puerto no responde (PR #485)

### v2.20.0

**Funciones**
- **stable** Consolida `v2.20.0-beta.1` a `beta.23` en Estable: compatibilidad y cuotas de Antigravity 2.39.0, backend local Claude Code CLI con reactivación automática nativa (#437), descubrimiento externo de ACP con atribución por cuenta, barra de ramas Git, vista previa offline de Office y HTML local, gestor CSS multi-tema, sincronización WebDAV, mejorador de prompts, línea de ritmo semanal de 7 días, variantes de enrutamiento, enmascaramiento de privacidad (PR #433) y directorio de complementos con Agent Commander ACP Bridge (PR #466)
- **i18n** Interruptor independiente para localizar la interfaz nativa de Antigravity y mantenerla en inglés cuando se prefiera (#470, PR #471)
- **ui** Ajuste de grosor del haz luminoso en el cuadro de entrada al trabajar (PR #445)
- **subagents** Los resultados de subagentes externos ahora incluyen el uso de contexto en vivo (PR #426)

**Correcciones**
- **perf** Reduce la sobrecarga de traducción durante respuestas en streaming y pausa la observación en segundo plano cuando la interfaz anfitriona queda en inglés (#452)
- **update** Corrige fallos de actualización en Windows con rutas de usuario no ASCII (#454, PR #456) y reintenta bloqueos temporales al reemplazar respaldos (#461)
- **subagents** Recuperación automática cuando los modelos de razonamiento alcanzan el límite de longitud al compactar contexto (#472, PR #473)
- **sidebar** Conserva el orden del grupo en ejecución y evita pérdidas al mantener leídos (PR #450)
- **ui** Alinea `[Tab]` y el botón de recarga (PR #451), unifica el tamaño de fuente de Modelo real y mejora la coincidencia Markdown en predicción de intención (#458)
- **sidecar** Añade marcas de tiempo a los registros de estado (#453), omite reparar lanzadores al estar desactivado y añade aviso FAQ en el cambio automático de cuenta (#444)
- **ssh** Aumenta a 5 minutos la espera tras fallos de autenticación SSH con una guía más clara de claves sin contraseña (#463)

</details>

<details>
<summary>Historial Beta de v2.20.0 (v2.20.0-beta.1 - v2.20.0-beta.23)</summary>

- **v2.20.0-beta.22 - beta.23**: Compatibilidad y cuotas para Antigravity 2.39.0, saludos de inicio en 13 idiomas (#443), opción para ocultar el botón de voz (#447) y traducción de chats fijados nuevos (#420, #449).
- **v2.20.0-beta.20 - beta.21**: Reactivación nativa de subagentes (#437), bloqueo de modelo (#422), detección unificada de ACP externo, privacidad de cuentas (PR #433), respaldo ante límites de API (#430) y mejoras de rendimiento, explorador y reinicio en macOS (#427, #432, #442).
- **v2.20.0-beta.16 - beta.19**: Límite de contexto por sesión (#417), protocolo de adaptadores (#406), uso de Orca ACP (PR #413), comparativa de variantes (#392, PR #402), recarga en línea de sugerencias (PR #404) y mejoras de actualizador en Windows, proxy, barra lateral y SSH (#398, #399, #416, PR #418).
- **v2.20.0-beta.15**: Lanzador por lotes estático en Windows para reducir falsos positivos de antivirus (#382, #396); correcciones de desinstalación con carpeta bloqueada y **Abrir con** (#394); menor uso de CPU inactiva al traducir títulos (#388), transferencias por bloques (#387), tooltips del esquema restaurados (#390), cuentas atrás rápidas, ocultación de cuota Claude / GPT (#393) y seguimiento de variantes de enrutamiento en 13 idiomas (PR #391).
- **v2.20.0-beta.14**: Se desactivaron por defecto los informes de etapa, la búsqueda paralela y los límites de contexto en instalaciones nuevas; se añadieron Claude Code CLI local (PR #372), barra Git (PR #380), T3 Code ACP (PR #335), instantáneas de cuota sin conexión (#375), directorio de complementos y exportación a Markdown (#336, PR #343, #367, #373).
- **v2.20.0-beta.13**: Se añadió la fase 1 de sincronización WebDAV para ajustes no confidenciales, temas, diccionarios y notas de cuenta (PR #331), selector unificado multicolumna de modelo y nivel de razonamiento, seguimiento opcional de verificaciones previas de seguridad (#332), prompts personalizados para traducción de títulos (PR #329) y saludos iniciales en 13 idiomas (PR #333); se adaptó el diseño de la barra lateral de Antigravity v2.38.0 y se añadió un botón de recuperación de Sidecar (#338, #341, #351, #360).
- **v2.20.0-beta.12**: Se mejoró el aislamiento de procesos de la actualización en caliente en Windows con reversión automática ante interrupciones (#319); se movieron las comprobaciones de credenciales de Windows fuera del hilo principal (#318); se redujo el tráfico SSH en reposo (#324); se añadieron insignias locales opcionales de cuota de Codex en Resumen (#316); se actualizó el seguimiento de la barra lateral con tamaño nativo, conservación de leídos y subfilas `/btw` (#315, #317, #321); se añadió el preajuste CSS integrado `pixel-mascots` (#322).
- **v2.20.0-beta.11**: Se reforzó la verificación de la cuenta activa y se difirió el cambio en macOS hasta cerrar la app (PR #300); se conectó el grupo de seguimiento de la barra lateral a los menús contextuales nativos (PR #302); se añadieron opciones de imagen y modo efímero para subagentes Codex (#307); se mejoraron la predicción en chats largos (#306) y la traducción de títulos (#304).
- **v2.20.0-beta.10**: Se corrigieron desajustes de estilo en modo oscuro de los temas CSS integrados (#298); se alinearon las vistas multicuenta con el correo de sesión activo y se añadieron avisos de discrepancia (PR #296); se añadió detección en solo lectura de bloqueos de flujo y avisos tras 90 segundos de silencio (#297); se corrigió el recorte de ventanas emergentes sin borde en Linux X11 (PR #236).
- **v2.20.0-beta.9**: Se añadieron marcas locales de ritmo de 7 días para la cuota semanal (#285); se añadió exportación de sesión a Markdown en un clic (#282); se añadieron atajos personalizables para la mejora de prompts (#292); se añadieron niveles de velocidad de Codex (PR #295); se conservó el esquema nativo de conversación en ventanas estrechas (#280).
- **v2.20.0-beta.8**: Se ampliaron los paneles emergentes de contexto y velocidad del compositor con subcategorías plegables, percentiles de TTFT y resúmenes de reintentos (#264); se añadieron filtrado cruzado, enlaces de detalle y tarjetas de distribución contiguas en Resumen (#275).
- **v2.20.0-beta.7**: Se separó la traducción de resúmenes de actividad en su propio interruptor (#271); se reforzaron la caché de traducción y la vista del original al pasar el cursor (#266 - #270); se mejoraron el pool de proxy, el pegado de portapapeles grandes (1-32 MiB, PR #265), las escrituras de caché analítica y el seguimiento de `/btw` en segundo plano.
- **v2.20.0-beta.6**: Se corrigió la detección errónea de SSH remoto en ventanas locales en vista previa de Office, vista previa HTML y mejora de prompts (PR #251); se añadió selección de grupo de cuota para el cambio automático (#250); se añadió una pista de perímetro completo al halo de cuota del compositor (#254).
- **v2.20.0-beta.5**: Se mejoró el rendimiento de la vista previa de Office en hojas de cálculo y documentos grandes (#245); se añadieron análisis incremental de registros, percentiles de TTFT y una opción de cuota compartida para sincronización multidispositivo (#234, #237, PR #239).
- **v2.20.0-beta.4**: Se actualizó la selección de modelo de subagentes a un selector de razonamiento de 3 columnas (#228); se añadieron vista previa de HTML local en el navegador integrado (#233), curvas de acierto de caché (PR #230), idioma de destino de traducción independiente (PR #221) y límites de FPS de animaciones en macOS (PR #226).
- **v2.20.0-beta.3**: Se convirtieron archivos locales pegados de más de 20 MB en menciones nativas (PR #211); se añadieron expansión automática de bloques de pensamiento, contracción automática de tarjetas de herramientas MCP (#218) y prefijos de fecha de creación en la barra lateral (PR #216).
- **v2.20.0-beta.2**: Se etiquetaron las fuentes de uso `App` frente a `CLI` (#208); se añadió respaldo manual de código OAuth para iniciar sesión con cuentas (#195); se añadieron el mejorador de prompts del compositor (PR #196) y la vista previa de Office sin conexión (#164).
- **v2.20.0-beta.1**: Se introdujo el gestor de CSS personalizado con varios temas con los preajustes Default, Warm paper y Morandi mineral, archivos por tema y restablecimiento de preajustes.

</details>

<details>
<summary>Versiones Estables anteriores (v2.10.0 - v2.19.5)</summary>

- **v2.19.3 - v2.19.5**: Se añadió tailandés como decimotercer idioma de interfaz y se amplió la visualización de tipos de cambio en vivo a 16 divisas globales (PR #232); se redujo el sondeo de cuotas en segundo plano (#231); se corrigieron instalaciones bajo PowerShell ConstrainedLanguage y la verificación de actualizaciones en Windows (#210, PR #213); se mejoraron los lanzamientos asíncronos de subagentes y el seguimiento de modelos sin tarifa (#182, #183).
- **v2.19.0 - v2.19.2**: Se añadieron el cambio entre canales Estable y Beta, el editor de CSS personalizado (#184), la traducción automática de títulos (PR #175), la distribución de uso por proyecto, el soporte multicuenta en Linux SSH (#170), el grupo de seguimiento en ejecución de la barra lateral y los accesos directos de inicio directo en Windows (#168).
- **v2.18.0**: Se lanzaron los subagentes externos (Powertools) que delegan tareas locales del repositorio por MCP a OpenAI Codex local o proveedores personalizados con panel acoplado y espacio de trabajo completo.
- **v2.17.0 - v2.17.3**: Se añadieron traducción del pensamiento, predicción de intención en el compositor, proveedores personalizados de 4 protocolos, sincronización de uso multidispositivo, detección automática de proxy local, adjuntos `.txt` para textos largos pegados, indicador de cuota de doble anillo, esfera 3D de progreso y recuento de compactaciones.
- **v2.15.0 - v2.16.14**: Se reorganizó Configuración en pestañas con búsqueda; se fusionó el uso de `agy` CLI; se añadieron bordes luminosos en el compositor y la barra lateral, vista rápida en la barra de título, búsqueda de texto completo en el selector nativo, **Abrir con >** dinámico y 9 idiomas de interfaz adicionales.
- **v2.10.0 - v2.14.3**: Se añadieron compatibilidad con Antigravity 2.32 - 2.35, cambio entre varias cuentas, proxy sin TUN, estadísticas SSH remotas, soporte WSL2, actualizaciones verificadas dentro de la app, bifurcación de sesiones y edición de mensajes en línea.

</details>

---

## Licencia y enlaces

- **Licencia**: [Licencia MIT](../LICENSE)
- **Problemas**: [GitHub Issues](https://github.com/WhiteBr1ck/agy-powertools/issues) (incluye tu sistema operativo, versión de Antigravity y versión del plugin)
- **Comunidad**: [LINUX DO](https://linux.do/)

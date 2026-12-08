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
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.38%2B-0f172a" height="20" alt="Antigravity 2.33-2.38+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Plataforma" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="../README.md">简体中文</a> | <a href="README_ZH_TW.md">繁體中文</a> | <a href="../README_EN.md">English</a> | <a href="README_FR.md">Français</a> | <a href="README_JA.md">日本語</a> | <a href="README_KO.md">한국어</a> | <a href="README_DE.md">Deutsch</a> | <strong>Español</strong> | <a href="README_RU.md">Русский</a> | <a href="README_VI.md">Tiếng Việt</a> | <a href="README_PT_BR.md">Português (BR)</a> | <a href="README_TR.md">Türkçe</a> | <a href="README_TH.md">ไทย</a></p>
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
| Línea de versión | `v2.19.x` | `v2.20.0-beta.x` |
| Canal predeterminado | Activo en instalaciones nuevas | Opcional desde Configuración |
| Frecuencia de lanzamiento | Más pausada, centrada en correcciones verificadas y compatibilidad con el cliente | Más frecuente, incorporando nuevas funciones mientras se estabilizan |
| Recomendado para | Uso diario donde importa un comportamiento predecible | Probar funciones próximas y enviar comentarios |

### Cómo cambiar de canal

1. Abre **Powertools -> Configuración** y desplázate hasta la sección **Acerca de** al final de cualquier pestaña de ajustes (como **Sistema** o **Cuentas y proxy**).
2. Cambia **Canal de actualización** a **Beta** o **Estable** y haz clic en **Buscar actualizaciones** para instalar.
3. Volver de Beta a Estable **no fuerza una degradación de versión**. El plugin permanece en la compilación actual hasta que se publique una versión Estable más reciente. Cambiar de canal conserva la configuración, las cuentas guardadas y el historial local de uso.

### Funciones actualmente exclusivas de v2.20 Beta

Las siguientes funciones están disponibles actualmente en `v2.20.0-beta.x` y pasarán al canal Estable tras su validación:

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
| Base de costo / Unidad de tokens / Divisa | Estándar / `K/M/B` / `USD` | Elige tarifas estándar/promocionales, unidades compactas/chinas y 16 divisas con tipos de cambio en vivo |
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

**Crear una extensión complementaria**: Consulta la [Guía de creación de plugins complementarios](COMPANION_PLUGINS.md). Las nuevas extensiones deben seguir la convención de nombres de directorio e identificador `agy-powertools-mods-<slug>`, instalarse junto a Powertools en `~/.gemini/config/plugins/` sin modificar archivos de Powertools, marcar las raíces DOM inyectadas con `data-agy-ext-root` y leer en modo de solo lectura las variables CSS de tema compartidas y los metadatos de proveedores. Abre una pull request añadiendo tu entrada a `plugins/registry.json` para aparecer en el directorio de Configuración.

---

## Registro de cambios

### v2.20.0-beta.21.3

- **Account-Switch File-Lock & External Conflict Detector (`rt-login v1.3.0`)**: Added a real-time conflict check shield button next to the privacy toggle and automatic on-open diagnostics in both the account switcher popover and the Accounts & Quotas page. Uses Windows Restart Manager (`rstrtmgr.dll`) + non-destructive `FILE_SHARE_DELETE` handle probing (`lsof` fallback on macOS/Linux) to pinpoint locks on `app_storage.json`, `credential-user-scope`, `state.vscdb`, `accounts.json`, and `oauth_creds.json`, detects foreign `language_server` processes spawned by VS Code / Cursor / Windsurf extensions, active `agy` / `gemini` CLI writers, elevated orphan processes, and three-way vault/storage/window drift, and parses `relaunch-ack.json` failure forensics.

### v2.20.0-beta.21.2

- **2.39 Scope Hardening & Companion Upgrades**: Hardened `native-scope` against DevTools breakpoint resume interference and timeout races; strengthened `00`/`21` cross-version retirement guards; upgraded `rt-login v1.2.1` (`[...]` JSON array & batch RT import auto-recognition, privacy-mode badge retention), `custom-ui v1.2.1` (async click interception for independent popover quota filters), and `greeting v1.0.3` (clean greeting text restoration on dispose).

### v2.20.0-beta.21.1

- **Antigravity 2.39.0 Compatibility**: Restored all 36 native bindings and 4 runtime closure hooks on Antigravity `2.39.0` via CDP closure scope bridge (`lib/native-scope.mjs`) and `cloudCodeService` quota fallback.

### v2.20.0-beta.21

**Novedades**
- **subagents** Activación nativa automática sin sondeos integrada mediante la mensajería oficial de Antigravity al finalizar subagentes en segundo plano, con vinculación de propietario `PreToolUse`, agregación por lotes `external_wait_workers`, protección contra duplicados/cierre y respaldo automático (#437)
- **usage** Fuentes externas de Antigravity ACP unificadas bajo un solo interruptor con detección automática de clientes locales (T3 Code, Orca, Zed, OpenCode, etc., detección de procesos y carpeta personalizada plegable), casillas por fuente y lectura sin conexión del correo local para atribuir cuota por cuenta de Google

**Correcciones y mejoras**
- **ui** Simplificación de fuentes de uso adicionales a 3 interruptores sin solapamiento con migración automática de ajustes heredados de T3 Code / Orca, y eliminación de la búsqueda `sessionSearch` redundante ahora cubierta de forma nativa por Antigravity 2.38.0

### v2.20.0-beta.20

**Novedades**
- **accounts** Se añadió un interruptor de enmascarado de privacidad de cuentas (**Ajustes -> Cuentas y cuotas**) para ocultar correos y nombres en la barra lateral, selector, avisos de cambio automático y resúmenes, junto con detección refinada de Google AI Ultra 5x / 20x (PR #433)
- **subagents** Los modelos y niveles configurados de subagentes externos quedan bloqueados por defecto con un interruptor opcional en **Ajustes -> Avanzado -> Subagentes**; además se simplificaron las etiquetas `Codex CLI` y `Claude Code` en el selector (#422)
- **updates** Se añadió respaldo sin token a `releases.atom` cuando las comprobaciones Beta alcanzan límites `403 / 429` de la API de GitHub (#430)

**Correcciones y mejoras**
- **perf** Se aligeró `/state` con carga diferida de detalles de herramientas por turno (PR #425); recorrido único de capabilities, protección de caché de BD activa y autorrecuperación de Boundary (PR #429); omisión de escaneos i18n en portales, propiedades rápidas de V8 en compact decode y desmontaje de QuickPopover cerrados (PR #423)
- **sidebar** Las subfilas `/btw` ahora respetan la retención de leídos, permiten descarte individual y se limpian con «Limpiar leídos» (#442)
- **explorer** La apertura en el explorador en Windows, macOS y Linux ahora usa el canal nativo `revealInFilePicker` de Electron sin falsos positivos de PowerShell P/Invoke (#427)
- **macos** Se corrigieron el cambio multicuenta y el reinicio en macOS 15.2 arm64 mediante `ps -axww` BSD portable y relanzamiento con doble fork (#432)
- **ui** Se corrigió React Error #310 por llamar a `useId` tras un retorno anticipado en `GeminiSparkleIcon` (#436), se excluyeron los banners flotantes de la zona de arrastre en `/onboarding` (#441), se endureció el anclaje lateral para convivir con `antigravity-pulse` (#434) y se sacó el botón de mejora de prompts del contenedor primario nativo (PR #424)
- **conversations** Se corrigieron los argumentos posicionales RPC de `updateConversationAnnotations` y eliminación de conversaciones (#440), y se evitaron retraducciones repetidas ante resúmenes provisionales (#438 / PR #439)
- **subagents** Se corrigió la medición de velocidad en streaming excluyendo el tiempo de herramientas locales de Codex (PR #428) y se conservaron saltos CRLF / LF en `edit_file` de API directa en Windows (#435)

### v2.20.0-beta.19

**Novedades**
- **context** Se añadió el interruptor opcional **Límite de contexto por sesión** (**Ajustes -> Sistema y actualizaciones -> Contexto (Experimental)**, desactivado por defecto) que muestra un selector `Global / 256K / 500K / 1M` en la ventana del anillo de contexto, aislado por `cascadeId` sin afectar tareas Swarm en segundo plano (#417)
- **subagents** Se incorporó el Protocolo v1 de adaptadores complementarios de subagente (`subagent-adapter.json` sobre NDJSON stdio) para conectar Cursor CLI, Aider, OpenCode u otros agentes locales a Subagentes y al MCP oficial; cero sondeo o ejecución automática hasta habilitar la confianza en **Plugins para Powertools** (ver `docs/COMPANION_PLUGINS.md`, #406)
- **usage** Se añadió soporte opcional de solo lectura para la fuente de uso Orca ACP (**Ajustes -> Resumen y uso**) con decodificación protobuf field-7 y se corrigió la atribución de archivos externos huérfanos (PR #413)

**Correcciones y mejoras**
- **windows** Se reforzó el actualizador de Windows para cerrar de inmediato la ventana `cmd.exe`, resistir `taskkill /T` en Antigravity 2.38+ mediante supervisión con doble fork, validar Node >= 22.13 y continuar con candidatos alternativos al fallar (PR #418)
- **settings** Se reservó un espacio fijo para los botones de restablecimiento por sección para evitar saltos de diseño al cambiar ajustes

### v2.20.0-beta.18

**Correcciones**
- **overview** Corregido el fallo de orden de React Hooks (error `#310`, pantalla en blanco) en el arranque en frío de Resumen y Uso por proyecto introducido en `v2.20.0-beta.17` (#412, PR #410, PR #419)
- **subagents** Corregido el bucle de expulsión de caché de firmas con >400 subagentes y la saturación de caché del Sidecar en conversaciones Swarm largas (PR #411)
- **accounts** Cuarentena automática de credenciales cruzadas tras cambios diferidos, rechazo de conflictos entre correo externo y JWT, y texto aclarado a **Usar cuenta actual** (#405)
- **progress** Limpieza de estados `running` obsoletos tras reiniciar y marcado en disco como completos de los turnos bloqueantes `notify_user` (#389)
- **i18n** Prioridad de `custom-i18n.json` sobre las entradas chinas integradas y ajuste de términos Git (`Local Checkout`, `Worktree`, `Diff`) (#409)

**Mejoras de interfaz**
- **sidebar** Alineados tipografía, colores, relleno horizontal, flecha a la derecha y espaciado sin bordes del grupo No leídos / En curso con la barra lateral nativa (#416)
- **progress** Rastro de llamadas de herramientas contraído por defecto en la tarjeta de progreso incluso sin lista de tareas, desplegable al hacer clic (PR #415)
- **composer** Eliminados los anchos máximos fijos de la barra Git del compositor para igualar el ajuste `flex-wrap` nativo (PR #414)
- **events** Conservadas intactas las etiquetas de origen `App`, `CLI` y `T3 Code` en Resumen y Eventos de solicitud

### v2.20.0-beta.17

**Novedades**
- **overview** Subfilas plegables para comparar variantes de enrutamiento en la tabla de modelos con acceso directo filtrado a Eventos de solicitud (#392, PR #402)
- **composer** Botón integrado de actualización para la predicción de entrada junto a Tab cuando hay sugerencia y en la esquina de forma discreta cuando el campo está vacío (PR #404)
- **plugins** Se añadió Antigravity Windows Tray al directorio de extensiones complementarias (PR #400)

**Correcciones y mejoras**
- **proxy** Se corrigió el fallo del proxy independiente sin TUN en Windows tras actualizar a Antigravity v2.38 (#399)
- **ssh** Se redujo el tráfico SSH elevado durante el streaming de conversaciones largas y se corrigió la ventana de consulta de cuotas remotas (#398, PR #407)
- **dashboard** Se redujo el tamaño de transferencia del panel de uso y se aceleró el filtrado de solicitudes con historiales grandes (#387, PR #401)
- **composer** Se ocultan credenciales antes de recortar el contexto de predicción y se aísla la caché por punto de conexión y clave API (PR #404)

### v2.20.0-beta.16

**Localización y distinción de menús**
- Se tradujeron en los 13 idiomas de interfaz los elementos del submenú nativo de bifurcación de Antigravity v2.38 (`Fork in Current Folder`, `Fork in New Git Worktree` y sus textos emergentes).
- Se etiquetaron las acciones de bifurcación propias de Powertools en el menú contextual de la barra lateral y el pie de respuesta como **Bifurcar conversación (Powertools)** y **Bifurcar a nuevo chat (Powertools)** para distinguirlas de las opciones nativas, y se actualizó la descripción en Configuración para señalar la compatibilidad con sesiones con subagentes y la numeración automática de títulos.

**Documentación y notas integradas**
- Se añadió soporte de notas de versión en tailandés (`docs/README_TH.md`) en **Configuración -> Acerca de**, se renovaron las capturas reales del cliente en las 13 guías de idioma y se añadieron la guía Estable frente a Beta y un enlace a la guía de creación de plugins complementarios.

<details>
<summary>Versiones Beta anteriores (v2.20.0-beta.1 - v2.20.0-beta.15)</summary>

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

# GradIA Admin — Design System

Configuración contiene el acceso a Avisos al equipo; Conexiones queda para canales de atención. Identidad y avisos usan el acento naranja para guardar, mientras configurar, probar y reintentar son acciones secundarias con borde neutro. En avisos, separar política, correo y Telegram en grupos con títulos, y mantener la prueba de envío fuera del formulario de guardado. Los cambios visuales no modifican los destinatarios ni envían mensajes por sí solos.

Sistema de diseño moderno, limpio y de alto contraste para el panel de administración de GradIA (`src/admin/views/`). El cascarón (`layout.ts`) carga centralizadamente la tipografía **Inter**, configuración de Tailwind, tokens CSS, iconos Lucide, htmx y las clases utilitarias compartidas. Las vistas renderizan el **cuerpo** de cada pestaña adhiriéndose a este contrato.

Stack: sin paso de compilación para las vistas. Son strings de plantilla TypeScript → HTML renderizado en servidor, estilizadas con **Tailwind CDN** (mapeado a los tokens de abajo) y/o estilos inline `style="…"` con las variables CSS del sistema. htmx 2 gestiona la interactividad reactiva.

---

## 1. Tokens

Cada token existe en dos formatos equivalentes: una **variable CSS** (para `style="…"`) y un **color Tailwind** (para `class="…"`). Ambos resuelven al mismo código hexadecimal.

| Variable CSS | Tailwind | Hex | Uso y Significado |
|---|---|---|---|
| `--bg` | `bg-bg` | `#ffffff` | Fondo general de la página y del `<main>` en todas las vistas |
| `--panel` | `bg-panel` | `#ffffff` | Superficie blanca de tarjetas, paneles y contenedores principales |
| `--panel2` | `bg-panel2` | `#f8fafc` | Superficie anidada, fondo de fila en hover, fondo suave de inputs |
| `--raise` | `bg-raise` | `#f1f5f9` | Chips elevados, fondos de iconos / avatares |
| `--line` | `border-line` | `#e2e8f0` | Borde por defecto y separadores |
| `--linelit` | `border-linelit` | `#cbd5e1` | Bordes destacados |
| `--accent` | `text-accent` `bg-accent` `border-accent` | `#e05e26` | Acento primario (naranja enérgico) |
| `--accent-soft` | `bg-accent-soft` | `rgba(224,94,38,.08)` | Tinte suave de acento para selecciones activas |
| `--accent-2` | `text-accent2` | `#d97706` | Acento secundario (ámbar): IA, co-pilot e insights |
| `--cream` | `text-cream` | `#0f172a` | Texto primario de máxima intensidad y contraste (slate-900) |
| `--muted` | `text-muted` | `#334155` | Texto secundario con fuerza y presencia (slate-700) |
| `--dim` | `text-dim` | `#64748b` | Texto terciario, etiquetas superiores, captions (slate-500) |
| `--ok` | `text-ok` `border-ok` | `#16a34a` | Éxito / verde (conexión activa, resuelta, bot activo) |
| `--info` | `text-info` `border-info` | `#2563eb` | Información / azul (canal WhatsApp, escalado) |
| `--bad` | `text-bad` `border-bad` | `#dc2626` | Alerta / peligro (quejas, handoff humano, errores) |
| `--violet` | `text-violet` | `#7c3aed` | Acento violeta para modelos de IA y memoria en el flujo |

---

## 2. Tipografía (Typography)

La tipografía del sistema es moderna, sólida y legible en cualquier resolución:

- **Tipografía Principal / General**: **Inter** (sans-serif moderna, limpia y geométrica). Se aplica globalmente en `<body>`, inputs, botones, encabezados, navegación y tarjetas.
- **Tipografía Monoespaciada**: **JetBrains Mono** (`font-mono`). Se utiliza de forma puntual para URLs de webhooks, números de tokens, código y elementos técnicos.

### Intensidad y Escala de Pesos (Font Weights):

Para asegurar que las letras tengan **fuerza, intensidad y alta definición** sin lucir deslavadas ni tenues:
- **`500` (Medium)**: Peso base predeterminado para todo el texto general (`body`), inputs, textareas, selects y enlaces de navegación secundaria. Proporciona un cuerpo nítido y con gran presencia.
- **`600` (SemiBold)**: Subtítulos de sección, tarjetas de configuración, encabezados de columnas, estados activos de navegación y badges.
- **`700` (Bold)**: Títulos principales (`<h1>`, `<h2>`), botones de acción destacados (`.bigbtn`) y números de métricas.
- **`800` (ExtraBold)**: Grandes cifras de impacto (KPIs hero).

---

## 3. Criterio de Redondeo y Recetas de Componentes

Todo el sistema sigue el lenguaje visual limpio, blanco y redondeado estrenado en `/admin/conexiones`:

### Criterio de Esquinas Redondeadas:
- **`14px` (`rounded-xl` / `14px`)**: Contenedores principales, tarjetas `.card`, paneles `.bg-panel`, burbujas de conversación y grilla del inbox.
- **`12px`**: Nodos del flujo interactivo (`.node`, `.node-card`), tarjetas de tickets (`.tkcard`), tarjetas de configuración (`.cfgcard`) y menús emergentes/popups.
- **`10px`**: Toasts flotantes y bloques secundarios de información.
- **`8px`**: Botones (`.bigbtn`, `.ghostbtn`), inputs de texto, textareas y selectores `<select>`.
- **`9999px` (Píldoras / Pills completas)**: Badges de estado, chips de filtro (`.chip`), tags de canales y la píldora `BOT EN LÍNEA`.
- **`50%` (Círculos)**: Avatares de clientes/usuarios e iconos circulares de estado (check/canal).

### Card / Panel Principal
```html
<div class="card bg-panel border border-line p-[18px]" style="border-radius:14px;box-shadow:0 1px 3px rgba(0,0,0,0.02)">
  …
</div>
```

### Botón Primario (Moderno y redondeado)
```html
<button class="bigbtn font-bold text-[12.5px] cursor-pointer"
  style="background:var(--accent);border:1px solid var(--accent);border-radius:8px;color:#ffffff;box-shadow:0 1px 2px rgba(0,0,0,0.04);padding:11px 18px;display:flex;align-items:center;gap:8px;font-family:'Inter',sans-serif">
  <i data-lucide="check" width="16" height="16"></i> Guardar
</button>
```

### Ghost / secondary button
```html
<button class="ghostbtn text-muted cursor-pointer"
  style="background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:9px 14px;font-size:12.5px;transition:all .12s ease">…</button>
```

### Chip / Pill (Filtros y Badges)
```html
<span class="chip text-muted cursor-pointer"
  style="border:1px solid var(--line);border-radius:9999px;padding:5px 12px;font-size:11px;letter-spacing:.05em">Todas · 32</span>
```

### Input / Textarea / Select
```html
<input style="background:var(--panel);border:1px solid var(--line);border-radius:8px;color:var(--cream);padding:10px 12px;font-size:12.5px;outline:none">
```

---

## 4. Clases Globales Provistas por el Cascarón (`layout.ts`)

- **Estructura blanca y limpia**: `.shell`, `.sb` (sidebar blanco) y `<main>` (blanco en todas las rutas).
- **Tarjetas y Botones redondeados**: `.card`, `.bg-panel`, `.bigbtn`, `.ghostbtn`.
- **Listas y Filas**: `.convrow` (+`.arr`), `.leadrow`, `.datarow`, `.kbrow`, `.tkcard`, `.cfgcard`.
- **Canvas de Agente**: `.node`, `.node-card`.
- **Overlays**: `.modal-backdrop`, `.modal-card` (redondeado a 16px), `.toast` (redondeado a 10px).

---

## 5. PROHIBIDO

- ❌ No volver a usar sombras cuadradas rígidas brutalistas (`box-shadow: 4px 4px 0 ...`): el sistema adoptó la estética moderna y redondeada de conexiones.
- ❌ No alterar atributos htmx (`hx-*`), `id`s de elementos, rutas de endpoints ni `name`s de formularios.
- ❌ No cambiar cadenas de texto funcionales ni etiquetas del sistema (`🟢 bot activo`, nombres de pestañas, herramientas, etc. que las pruebas y el runtime esperan).
- ❌ No redefinir clases globales ni volver a renderizar el título de página o píldora de estado (ya provistos por el shell en §4 y §5).

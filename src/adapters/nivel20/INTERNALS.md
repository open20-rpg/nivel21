# Lo que el adapter usa de Nivel20

Cada vez que un método del adapter empieza a usar algo de Nivel20 (una
función de su app, un selector, un endpoint), se anota acá, por área, para
saber qué revisar cuando Nivel20 cambia. Los métodos que todavía no están
hechos lanzan `NotImplementedError` (`notYet` de `src/sdk/implementation.ts`).

## Página (`page.ts`)

- La clase `darkmode--activated` del `body`: tema oscuro (y sus cambios).
- En el tablero, `#tabletop-toolbar .hud-rail`: la página está lista.

## Menú «Nivel21» (`menu.ts`)

La barra superior del tablero, `#tabletop-toolbar`:

- `.hud-rail` con sus pestañas `.hud-tab` (`hud-icon`, `hud-label`,
  `hud-caret`). Nivel20 abre su popover con un clic en cualquier `.hud-tab`
  de la fila, y su CSS las deja en solo ícono en los layouts angostos.
- `.hud-popover` (`#hud-options`) y sus `section[data-options]`: los ítems
  van en una sección propia.
- `data-folded`: las pestañas que no entran pasan a `.hud-more` («Más»).
  Nivel20 solo pliega las suyas (por lista fija); la nuestra se pliega con
  la misma cuenta: el ancho de `.tabletop-hud` menos `.hud-presence`.
- `aria-expanded` de cada pestaña: cuál está abierta.
- Íconos de los ítems: los del set del kit (un SVG dentro del `<i>` donde
  Nivel20 pone su fuente). Los interruptores llevan `aria-pressed`, como
  Sala › Modo oscuro: Nivel20 les pone la marca.

## API de extensiones (`extensions.ts`)

Una sola sesión de la API v2 (`window.tabletopV2.extensions`, o
`window.vtt.extensions` en el tablero suelto) con el id `nivel21`, que se
abre cuando el tablero está listo. El id importa: los datos de sala quedan
bajo ese nombre.

- Quién es el usuario y quién está conectado (`page.ts`):
  `context().player` y `players.list()`.
- La campaña (`page.ts`): `.combat-tracking[data-base-url]`
  (`/games/<sistema>/campaigns/<id>-<slug>`).
- Cámara (`camera.ts`): `camera.get()` y `camera.move({ yaw })`. Nivel20
  guarda el yaw sin normalizar (361,6 después de una vuelta); para
  enderezar se va al norte más cercano. El bloqueo de rotación es
  `camera.lockRotation()` (se suelta con `release()`): solo frena girar con
  el mouse o el dedo. El modo 2D/3D se cambia con `camera.move({ force2D })`;
  la API no avisa cuándo cambia, así que se observa el `aria-pressed` del
  botón `.btn-camera-3d` de la barra (Nivel20 lo actualiza también cuando
  el cambio viene de la API).
- Tokens (`tokens.ts`): `tokens.list/get/selected`, los eventos
  `tokens.changed`, `selection.changed` y `token.click` (solo clics nativos
  en tokens seleccionables), y `restrictions.create({ unselectable })`
  para que un token no se pueda seleccionar en esta pantalla. Cargar una
  escena borra las restricciones.

## Vida en los tokens (`badges.ts`)

`tokens.local.badge`: un elemento propio sobre el borde de abajo del token,
en una capa justo después de `#application-canvas` (debajo de la barra de
Nivel20). Dónde va sale de `tokens.get()` y `board.worldToScreen()`; se
recalcula solo cuando se mueven la cámara o el token.

## Datos compartidos de los tokens (`roomdata.ts`)

`tokens.meta` y el personaje de cada token (`characters.linkToken`/
`forTokens`). La API no deja escribir en los tokens: solo el GM puede
escribir en los datos de sala (`data.get/set/remove`, `data.changed`), y
todos los leen.

- Por `instanceId` del token (el del servidor, que no cambia al recargar),
  repartidos en 4 claves `meta.0`…`meta.3`: cada clave guarda 4 KB como
  mucho.
- Viven en la memoria del servidor y se pierden si la sala se cierra o el
  servidor se reinicia. El navegador del GM guarda una copia de cada clave
  (`localStorage`, `nivel21:room:<roomId>:<clave>`) y la vuelve a escribir
  si la sala la perdió.
- Los lee cualquiera de la sala, vea lo que vea: solo va ahí lo que se le
  puede decir a un jugador.

## Menú del clic derecho (`contextmenu.ts`)

Nivel20 no tiene menú contextual en el tablero, así que es propio.

- El canvas del tablero, `#application-canvas`: se abre con un clic derecho
  que no arrastra (Nivel20 gira la cámara arrastrando con el botón
  derecho) o con un toque largo. El menú del navegador nunca aparece
  sobre el tablero.
- Dónde se abrió: `board.tokenAt()` (el token visible bajo el puntero, o
  ninguno: el mapa) y `board.screenToWorld()`.
- Seleccionar un personaje (`characters.select`): un clic en su fila del
  registro de combate, como hace el usuario.
- Una entrada puede tener su propio submenú (`panel`): un elemento donde el
  SDK pone la raíz con el tema y la feature dibuja. Las teclas que se
  escriben ahí no le llegan a los atajos de Nivel20.

## Unidades y formas en los tokens (`measure.ts`, `scene.ts`)

`measure.scene`: `measurements.config()`, lo que dice el mapa en «Tamaño de
la rejilla» (unidad y cuánto vale una casilla; en blanco, mide en
casillas) y el tamaño de la casilla en unidades del tablero (la base de
la grilla).

`scene.tokenShapes`: las decoraciones de la API de extensiones
(`decorations.create/remove`), locales a este tablero, en unidades del
tablero. Solo se crean sobre un token visible, y cargar una
escena las borra: se vuelven a crear cuando el token reaparece en
`tokens.changed` o cuando cambia el mapa en `board.changed`.

## Barra de acciones (`bar.ts`)

La API de extensiones (v2) no tiene nada de la barra: es el único parche.

- `window.createBar(elemento, ítems, cargando)` (**envuelta**, solo
  mientras una feature usa la barra): Nivel20 dibuja con ella cada barra
  (la del tablero y la de las hojas). Los ítems pasan por el SDK y Nivel20
  dibuja el resultado con su barra: carpetas, búsqueda y pestañas.
- Formato de los ítems: `action_type` (`dice_roll`, `folder`, `none`),
  `dice_roll`, `roll_options` (`roll_type`, `roll_name`), `elements` (lo de
  una carpeta), `category` (la pestaña: `attacks`, `actions`, `traits`,
  `equipment`, `spells`, `resources`; la de Conjuros aparece sola si hay
  ítems con `spells`), `text`, `icon`, `description` (HTML).
- Pestañas propias (`BarItem.tab`): Nivel20 filtra sus pestañas por
  `category`, cualquier texto, y atiende los clics de todo botón
  `[data-action-filter]` de la barra (marca la elegida y oculta las vacías).
  Los ítems de una pestaña llevan la categoría `o20-tab:<id>`, y se agrega
  un `<li data-o20-tab><button data-action-filter="o20-tab:<id>">` después
  de la pestaña de su sección, en cada `createBar`. La elegida se lee de
  `data("dock-state").filter`. Cuando no entran, Nivel20 las pasa con las
  suyas al menú de filtros.
- Las casillas: `.action-bar-element > .action-bar-button`, con el ítem en
  su `data("element")` de jQuery (ahí se lee la clave para marcarlas), y su
  `.action-bar-indicator` (la marca de carpeta, oculta en las carpetas que
  se ven como casilla). Nivel20 las vuelve a dibujar al cambiar de pestaña,
  de carpeta o al buscar: un MutationObserver por barra las vuelve a marcar.
- Los clics en las casillas (`bar.onAction`): un listener en captura sobre
  `document`, solo mientras alguien escucha; el ítem sale del mismo
  `data("element")`.
- `data-actor-key` de `.action-bar` (`character:<id>`, `creature:<id>`):
  de quién es la barra; `.fixed-actionbar`: la del tablero.

## Personajes (`tracker.ts`, `sheets.ts`)

- El registro de combate, `#tracking-rows`: `.character-row[data-row-type]
[data-row-id]` (`.char-name`, `.character-desc .text-muted`,
  `.char-details img`, el enlace a la hoja, `.character-attr .mod-box` para
  la CA, `.char-initiative-value`) y su `.progress.health-bar` con los datos
  de jQuery: `currentHp`, `maxHp`, `tempHp`, `rowIndex` (en las criaturas,
  un id propio de cada una, no su posición: un grupo tiene una barra por
  criatura), `resources.pools` (`id`, `name`, `category`
  — `spell_slots`, `pact_spell_slots`, `manual`… —, `max_value`, `spent`,
  `icon_url`) y `status` (`resources.pools` con lo gastado, `conditions`,
  `notes`, `casting_spells`, `affected_spells`). La clase `editable`: si el
  usuario puede editarla. Una fila que el usuario no ve no está en la
  página.
- `.combat-tracking[data-base-url]`: el sistema de juego (`/games/<sistema>/…`).
- La hoja: `GET <enlace del registro>.json` → `printable_hash.spell_books`
  (`spell_ability_slug`, `spell_ability_mod`, `spell_attack_bonus`,
  `spell_save_dc`, y `spells`/`focus_spells` como `[nivel, [conjuro…]]`).
  Responde 202 mientras la arma y 429 si se le pide mucho: se reintenta.

## Chat (`chat.ts`)

- `window.sendChatMessage(texto, { visibility, sender_info, icon,
parent_icon })`: la misma que usa la caja del chat (se llama, no se
  envuelve). Sin `visibility`, Nivel20 usa la elegida en el chat
  (`getChatVisibility()`, el campo `room_message[visibility]`: `public`,
  `master_and_player`, `private`, `hidden`). `sender_info`:
  `Character-<id>` o `Creature-<id>` (quién habla). `icon` y `parent_icon`
  quedan guardados con el mensaje (`icon_url`, `parent_icon_url`) y los ve
  todo el mundo: nunca URLs de la extensión.
- Al tirar desde la barra, Nivel20 pone como `parent_icon` el ícono de la
  carpeta abierta: por eso una carpeta que tiene tiradas no puede llevar un
  ícono de la extensión.

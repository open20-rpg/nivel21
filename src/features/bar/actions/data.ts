// The basic actions of each of Nivel20's game systems (by its slug, as in
// /games/<system>/…), the same for every character: no rolls, just their
// icon and what they do. Universal has none.

/** [name, icon file in extension/assets/actions/, description (HTML) or null]. */
export type Action = readonly [name: string, icon: string, description: string | null];

const DND_2024_ACTIONS: Action[] = [
  ["Carrera", "dash.png", "<p>Obtienes movimiento adicional</p>\n"],
  ["Destrabar", "disengage.png", "<p>Al usarla, tu movimiento no provoca ataques de oportunidad.</p>\n"],
  ["Esquivar", "dodge.png", "<p>Desventaja en ataques contra ti.\nVentaja en tiradas de salvación de Destreza.</p>\n"],
  [
    "Ayudar",
    "help.png",
    "<p>Elige una habilidad o herramienta competente: das Ventaja en una prueba de d20.</p>\n\n<p>Si un enemigo está a 1,5 m (5 pies) de ti: das Ventaja en un ataque aliado contra ese enemigo.</p>\n",
  ],
  ["Ocultarse", "hide.jpg", null],
  [
    "Preparar",
    "ready.png",
    "<p>Elige una acción y un desencadenante; usas tu reacción antes de tu próximo turno cuando ocurra el desencadenante</p>\n",
  ],
  ["Buscar", "search.png", "<p>Usar Perspicacia, Medicina, Percepción o Supervivencia según el caso</p>\n"],
  ["Investigar", "study.png", "<p>Usar Arcana, Historia, Investigación, Naturaleza o Religión</p>\n"],
  ["Usar", "utilize.png", "<p>Utiliza un objeto no mágico que requiera una acción para su uso.</p>\n"],
];

// D&D 5e (2014). Also used by El Resurgir del Dragón, built on the 5e SRD.
const DND_5_ACTIONS: Action[] = [
  ["Correr", "dash.png", "<p>Obtienes movimiento adicional igual a tu velocidad durante este turno.</p>\n"],
  ["Destrabarse", "disengage.png", "<p>Tu movimiento no provoca ataques de oportunidad durante el resto del turno.</p>\n"],
  [
    "Esquivar",
    "dodge.png",
    "<p>Hasta tu próximo turno, los ataques contra ti tienen desventaja si ves al atacante, y tienes ventaja en las tiradas de salvación de Destreza.</p>\n",
  ],
  [
    "Ayudar",
    "help.png",
    "<p>Das ventaja a un aliado en su próxima prueba de característica para una tarea, o en su próximo ataque contra una criatura a 1,5 m (5 pies) de ti.</p>\n",
  ],
  ["Esconderse", "hide.jpg", "<p>Haz una prueba de Destreza (Sigilo) para esconderte.</p>\n"],
  [
    "Preparar",
    "ready.png",
    "<p>Elige un desencadenante y una acción (o tu movimiento); si ocurre antes de tu próximo turno, puedes resolverla usando tu reacción.</p>\n",
  ],
  [
    "Buscar",
    "search.png",
    "<p>Dedicas tu atención a encontrar algo: prueba de Sabiduría (Percepción) o de Inteligencia (Investigación).</p>\n",
  ],
  [
    "Usar un objeto",
    "utilize.png",
    "<p>Interactúas con un objeto que requiere una acción para usarse, o con un segundo objeto en el turno.</p>\n",
  ],
];

const DND_3_5_ACTIONS: Action[] = [
  [
    "Ayudar a otro",
    "help.png",
    "<p>Ataque contra CA 10 a un enemigo adyacente: un aliado obtiene +2 a su próximo ataque contra él o +2 a la CA contra su próximo ataque.</p>\n",
  ],
  [
    "Defensa total",
    "total-defense.png",
    "<p>+4 de esquiva a la CA hasta tu próximo turno. No puedes atacar ni hacer ataques de oportunidad.</p>\n",
  ],
  [
    "Preparar",
    "ready.png",
    "<p>Elige una acción y un desencadenante; antes de tu próximo turno, la realizas cuando ocurra el desencadenante.</p>\n",
  ],
  [
    "Correr",
    "dash.png",
    "<p>Asalto completo: te mueves hasta cuatro veces tu velocidad (tres con armadura pesada) en línea recta. Pierdes el bonificador de Destreza a la CA.</p>\n",
  ],
  [
    "Retirada",
    "disengage.png",
    "<p>Asalto completo: te mueves hasta el doble de tu velocidad; la casilla de la que sales no provoca ataques de oportunidad.</p>\n",
  ],
  [
    "Cargar",
    "charge.png",
    "<p>Asalto completo: te mueves hasta el doble de tu velocidad en línea recta y atacas con +2. Tienes -2 a la CA hasta tu próximo turno.</p>\n",
  ],
  [
    "Golpe de gracia",
    "coup-de-grace.png",
    "<p>Asalto completo: crítico automático contra un enemigo indefenso adyacente, que debe superar una salvación de Fortaleza (CD 10 + daño) o muere.</p>\n",
  ],
  [
    "Fintar",
    "feint.png",
    "<p>Engañar enfrentado a Averiguar intenciones del objetivo: si ganas, pierde su bonificador de Destreza a la CA contra tu próximo ataque.</p>\n",
  ],
  ["Usar un objeto", "utilize.png", "<p>Sacas, guardas o manipulas un objeto (beber una poción, abrir una puerta…).</p>\n"],
];

// Pathfinder 2e basic actions (Player Core).
const PATHFINDER2_ACTIONS: Action[] = [
  ["Zancada", "dash.png", "<p>1 acción. Te mueves hasta tu Velocidad.</p>\n"],
  ["Paso", "step.png", "<p>1 acción. Te mueves 1,5 m (5 pies) sin provocar reacciones desencadenadas por el movimiento.</p>\n"],
  [
    "Ponerse a cubierto",
    "take-cover.png",
    "<p>1 acción. Si tienes cobertura, pasa a ser cobertura mayor; si estás tumbado, obtienes cobertura mayor contra ataques a distancia.</p>\n",
  ],
  [
    "Ayudar",
    "help.png",
    "<p>Reacción. Tras prepararte en tu turno, ayudas a un aliado en una prueba: con una prueba CD 15 le das un bonificador circunstancial.</p>\n",
  ],
  [
    "Preparar",
    "ready.png",
    "<p>2 acciones. Elige un desencadenante y una acción simple de 1 acción; la realizas como reacción cuando ocurra.</p>\n",
  ],
  [
    "Buscar",
    "search.png",
    "<p>1 acción. Prueba de Percepción para encontrar criaturas u objetos escondidos o no detectados en un área.</p>\n",
  ],
  [
    "Averiguar intenciones",
    "sense-motive.png",
    "<p>1 acción. Prueba de Percepción para saber si una criatura miente o actúa de forma sospechosa.</p>\n",
  ],
  ["Interactuar", "utilize.png", "<p>1 acción. Agarras, sacas, guardas, abres o manipulas un objeto.</p>\n"],
  [
    "Escapar",
    "escape.png",
    "<p>1 acción. Prueba de ataque sin armas, Acrobacias o Atletismo contra la CD del efecto que te tiene agarrado, apresado o inmovilizado.</p>\n",
  ],
  [
    "Retrasar",
    "delay.png",
    "<p>Acción gratuita al inicio de tu turno: lo pospones y vuelves a actuar más tarde en el orden de iniciativa.</p>\n",
  ],
];

export const ACTIONS_BY_SYSTEM: Readonly<Record<string, readonly Action[]>> = {
  "dnd-2024": DND_2024_ACTIONS,
  "dnd-5": DND_5_ACTIONS,
  "el-resurgir-del-dragon": DND_5_ACTIONS,
  "dnd-3-5": DND_3_5_ACTIONS,
  pathfinder2: PATHFINDER2_ACTIONS,
};

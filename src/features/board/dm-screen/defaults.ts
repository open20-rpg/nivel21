// The DM screen's first cards (D&D 5e reference): what a new screen starts
// with, and what "Restaurar" brings back.

export interface Card {
  id: string;
  title: string;
  /** Rich text (markdown: tables, lists, bold…). */
  content: string;
}

export const DEFAULT_CARDS: readonly Card[] = [
  {
    id: "default-setting-a-dc",
    title: "Establecer una CD",
    content:
      "| Dificultad | CD |\n| --- | --- |\n| Muy fácil | 5 |\n| Fácil | 10 |\n| Moderada | 15 |\n| Difícil | 20 |\n| Muy difícil | 25 |\n| Casi imposible | 30 |",
  },
  {
    id: "default-cover",
    title: "Cobertura",
    content:
      "| Cobertura | Efecto |\n| --- | --- |\n| Media cobertura | +2 a la CA y a las salvaciones de Destreza |\n| Tres cuartos de cobertura | +5 a la CA y a las salvaciones de Destreza |\n| Cobertura total | No puede ser objetivo directo de un ataque o conjuro |",
  },
  {
    id: "default-damage-severity",
    title: "Severidad del daño",
    content:
      "| Nivel | Revés | Peligroso | Mortal |\n| --- | --- | --- | --- |\n| 1-4 | 1d10 | 2d10 | 4d10 |\n| 5-10 | 2d10 | 4d10 | 10d10 |\n| 11-16 | 4d10 | 10d10 | 18d10 |\n| 17-20 | 10d10 | 18d10 | 24d10 |",
  },
  {
    id: "default-object-ac",
    title: "CA de objetos",
    content:
      "| Material | CA |\n| --- | --- |\n| Tela, papel, cuerda | 11 |\n| Cristal, vidrio, hielo | 13 |\n| Madera, hueso | 15 |\n| Piedra | 17 |\n| Hierro, acero | 19 |\n| Mitral | 21 |\n| Adamantina | 23 |",
  },
  {
    id: "default-object-hp",
    title: "PG de objetos",
    content:
      "| Tamaño | Frágil | Resistente |\n| --- | --- | --- |\n| Diminuto (botella, cerradura) | 2 (1d4) | 5 (2d4) |\n| Pequeño (cofre, laúd) | 3 (1d6) | 10 (3d6) |\n| Mediano (barril, candelabro) | 4 (1d8) | 18 (4d8) |\n| Grande (carro, ventana) | 5 (1d10) | 27 (5d10) |",
  },
  {
    id: "default-jumping",
    title: "Saltos",
    content:
      "**Salto de longitud**\n\nCon una carrera previa de 3 m (10 pies), saltas un número de pies hasta tu puntuación de Fuerza. Sin carrera, cubres la mitad de esa distancia.\n\n**Salto de altura**\n\nCon una carrera previa de 3 m (10 pies), saltas 3 + tu modificador de Fuerza pies hacia arriba. Sin carrera, cubres la mitad de esa altura.",
  },
  {
    id: "default-combat-actions",
    title: "Acciones en combate",
    content:
      "- **Atacar**\n- **Lanzar un conjuro**\n- **Esquivar**\n- **Destrabarse**\n- **Esconderse**\n- **Correr** (Dash)\n- **Ayudar**\n- **Preparar** una acción\n- **Usar un objeto**\n- **Buscar**",
  },
];

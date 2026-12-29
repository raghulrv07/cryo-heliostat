// Grid: 12 columns x 8 rows
// Directions (dir): 0=E, 1=SE, 2=S, 3=SW, 4=W, 5=NW, 6=N, 7=NE
// Mirror / Splitter angles: 0="—", 1="\\", 2="|", 3="/"
// Note: Splitter transmits straight through AND reflects according to its angle.

const GRID_COLS = 12;
const GRID_ROWS = 8;

const LEVELS = [
  {
    id: 1,
    name: "First Light (Tutorial)",
    par: 1,
    tip: "Tutorial: Click the highlighted heliostat mirror once (or right-click) to bounce the solar beam north into the cryo-core.",
    emitter: { x: 2, y: 4, dir: 0 },
    cores: [{ x: 6, y: 1 }],
    walls: [
      { x: 4, y: 1 }, { x: 4, y: 2 },
      { x: 9, y: 5 }, { x: 9, y: 6 }
    ],
    fractures: [],
    mirrors: [
      { x: 6, y: 4, angle: 0, type: "mirror" } // target: 3 (/)
    ],
    switches: []
  },
  {
    id: 2,
    name: "Cryo Corridor",
    par: 3,
    tip: "Sector 02: Split the beam across both lanes while dodging frost fractures and tighter EMP timing.",
    emitter: { x: 1, y: 4, dir: 0 },
    cores: [
      { x: 10, y: 1 },
      { x: 8, y: 7 }
    ],
    walls: [
      { x: 7, y: 2 }, { x: 7, y: 3 },
      { x: 3, y: 6 }, { x: 4, y: 6 }
    ],
    fractures: [
      { x: 5, y: 6 }, { x: 10, y: 4 }, { x: 3, y: 2 }
    ],
    mirrors: [
      { x: 5, y: 4, angle: 0, type: "splitter" }, // target: 3 (/)
      { x: 5, y: 1, angle: 1, type: "mirror" },   // target: 3 (/)
      { x: 8, y: 4, angle: 0, type: "mirror" }    // target: 1 (\)
    ],
    switches: [
      { x: 2, y: 2, targetMirror: 1 }
    ]
  },
  {
    id: 3,
    name: "Dual Prism",
    par: 2,
    tip: "Sector 03: Beam Splitters pass light straight through while reflecting a second ray.",
    emitter: { x: 1, y: 4, dir: 0 },
    cores: [
      { x: 5, y: 1 },
      { x: 9, y: 7 }
    ],
    walls: [
      { x: 7, y: 1 }, { x: 7, y: 2 },
      { x: 2, y: 6 }, { x: 3, y: 6 }
    ],
    fractures: [
      { x: 5, y: 6 }, { x: 9, y: 2 }
    ],
    mirrors: [
      { x: 5, y: 4, angle: 0, type: "splitter" }, // target: 3 (/)
      { x: 9, y: 4, angle: 0, type: "mirror" }    // target: 1 (\)
    ],
    switches: [
      { x: 2, y: 2, targetMirror: 1 }
    ]
  },
  {
    id: 4,
    name: "Thermal Vault",
    par: 4,
    tip: "Sector 04: Align the outer relay and splitter to energize both vault cores.",
    emitter: { x: 1, y: 6, dir: 6 },
    cores: [
      { x: 10, y: 2 },
      { x: 10, y: 6 }
    ],
    walls: [
      { x: 7, y: 4 }, { x: 8, y: 4 },
      { x: 3, y: 4 }, { x: 3, y: 5 }
    ],
    fractures: [
      { x: 5, y: 0 }, { x: 7, y: 6 }, { x: 10, y: 4 }
    ],
    mirrors: [
      { x: 1, y: 2, angle: 1, type: "mirror" },   // target: 3 (/)
      { x: 5, y: 2, angle: 3, type: "splitter" }, // target: 1 (\)
      { x: 5, y: 6, angle: 3, type: "mirror" }    // target: 1 (\)
    ],
    switches: [
      { x: 9, y: 1, targetMirror: 1 },
      { x: 2, y: 7, targetMirror: 2 }
    ]
  },
  {
    id: 5,
    name: "Storage Omega",
    par: 5,
    tip: "Sector 05: Balance two beam splitters to bring all three cryogenic cores online.",
    emitter: { x: 0, y: 4, dir: 0 },
    cores: [
      { x: 4, y: 1 },
      { x: 8, y: 7 },
      { x: 3, y: 6 }
    ],
    walls: [
      { x: 6, y: 1 }, { x: 6, y: 2 }, { x: 6, y: 3 },
      { x: 2, y: 2 }, { x: 10, y: 3 }, { x: 10, y: 4 }
    ],
    fractures: [
      { x: 4, y: 6 }, { x: 8, y: 2 }, { x: 1, y: 6 }
    ],
    mirrors: [
      { x: 4, y: 4, angle: 1, type: "splitter" }, // target: 3 (/)
      { x: 8, y: 4, angle: 2, type: "mirror" },   // target: 1 (\)
      { x: 8, y: 6, angle: 0, type: "splitter" }  // target: 3 (/)
    ],
    switches: [
      { x: 1, y: 1, targetMirror: 0 },
      { x: 10, y: 6, targetMirror: 2 }
    ]
  }
];

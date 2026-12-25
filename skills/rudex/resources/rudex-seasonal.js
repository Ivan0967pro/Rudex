"use strict";

/**
 * Rudex v6.3.0 Seasonal Composer Effects — Unified Autumn Leaves & Winter Snow Engine.
 * Browser-safe, zero Node imports; runs both inlined inside Electron preload.js IIFE
 * and via CommonJS require() in Node unit tests.
 */

const AUTUMN_PALETTES = {
  classic: {
    id: "classic",
    labelRu: "Классика",
    labelEn: "Classic",
    weights: { maple: 0.31, birch: 0.22, oak: 0.18, ginkgo: 0.16, aspen: 0.13 },
    dark: {
      swatch: ["#c8462c", "#d97a26", "#dfa834"],
      leaves: [
        { fill: "#c8462c", tip: "#8d2113", highlight: "#eb7852", underside: "#6c2317", vein: "rgba(255, 228, 198, 0.42)", veinDark: "rgba(72, 14, 8, 0.26)", rim: "rgba(255, 206, 158, 0.34)", spot: "rgba(116, 26, 12, 0.22)" },
        { fill: "#d97a26", tip: "#9c4612", highlight: "#f4ad54", underside: "#7a3b12", vein: "rgba(255, 238, 204, 0.40)", veinDark: "rgba(86, 36, 8, 0.24)", rim: "rgba(255, 222, 162, 0.34)", spot: "rgba(138, 56, 12, 0.20)" },
        { fill: "#dfa834", tip: "#a66e14", highlight: "#f7d16c", underside: "#7f5714", vein: "rgba(255, 248, 218, 0.38)", veinDark: "rgba(96, 62, 10, 0.22)", rim: "rgba(255, 238, 178, 0.34)", spot: "rgba(148, 86, 16, 0.18)" },
        { fill: "#b0532c", tip: "#732c15", highlight: "#d87f52", underside: "#5a2715", vein: "rgba(252, 222, 192, 0.36)", veinDark: "rgba(64, 22, 10, 0.26)", rim: "rgba(246, 192, 152, 0.28)", spot: "rgba(92, 32, 14, 0.22)" },
        { fill: "#c6892b", tip: "#875313", highlight: "#e8b85c", underside: "#6b4514", vein: "rgba(255, 240, 202, 0.36)", veinDark: "rgba(82, 48, 10, 0.23)", rim: "rgba(252, 218, 154, 0.30)", spot: "rgba(124, 68, 14, 0.20)" },
      ],
      pollen: ["rgba(248, 206, 124, 0.66)", "rgba(236, 154, 88, 0.56)", "rgba(255, 232, 180, 0.52)"],
      spark: [248, 198, 114],
      shadow: "rgba(0, 0, 0, 0.46)",
      bedMid: "rgba(118, 54, 24, 0.56)",
      bedDark: "rgba(48, 18, 10, 0.64)",
      glowPrimary: [222, 122, 46],
      glowSecondary: [194, 68, 38],
      glowAccent: [242, 184, 78],
      filigree: "rgba(246, 190, 116, 0.28)",
      filigreeSoft: "rgba(222, 116, 52, 0.14)",
      rimLine: "rgba(248, 192, 112, 0.32)",
      rimGlow: "rgba(220, 116, 44, 0.18)",
      glowAlpha: 0.21,
    },
    light: {
      swatch: ["#b33720", "#c46518", "#c58e1c"],
      leaves: [
        { fill: "#b33720", tip: "#781b0e", highlight: "#da6342", underside: "#622014", vein: "rgba(255, 238, 220, 0.46)", veinDark: "rgba(74, 14, 8, 0.24)", rim: "rgba(108, 28, 14, 0.22)", spot: "rgba(104, 22, 10, 0.19)" },
        { fill: "#c46518", tip: "#883b0a", highlight: "#e5923e", underside: "#6d340d", vein: "rgba(255, 242, 214, 0.44)", veinDark: "rgba(84, 34, 8, 0.22)", rim: "rgba(126, 56, 12, 0.20)", spot: "rgba(124, 48, 10, 0.18)" },
        { fill: "#c58e1c", tip: "#8b5c0a", highlight: "#e8b848", underside: "#6e4c0e", vein: "rgba(255, 249, 226, 0.42)", veinDark: "rgba(88, 56, 8, 0.20)", rim: "rgba(124, 84, 12, 0.20)", spot: "rgba(130, 74, 12, 0.17)" },
        { fill: "#9c4420", tip: "#64240f", highlight: "#c46c42", underside: "#522110", vein: "rgba(252, 230, 208, 0.39)", veinDark: "rgba(62, 20, 10, 0.24)", rim: "rgba(96, 36, 16, 0.21)", spot: "rgba(88, 30, 12, 0.20)" },
        { fill: "#ab721e", tip: "#72450e", highlight: "#d29e48", underside: "#5d3b0f", vein: "rgba(255, 244, 214, 0.39)", veinDark: "rgba(78, 44, 10, 0.21)", rim: "rgba(106, 66, 14, 0.19)", spot: "rgba(112, 60, 12, 0.18)" },
      ],
      pollen: ["rgba(194, 126, 36, 0.46)", "rgba(180, 90, 34, 0.38)", "rgba(210, 160, 56, 0.40)"],
      spark: [198, 124, 34],
      shadow: "rgba(58, 28, 12, 0.26)",
      bedMid: "rgba(138, 72, 30, 0.36)",
      bedDark: "rgba(76, 36, 16, 0.42)",
      glowPrimary: [198, 102, 34],
      glowSecondary: [170, 56, 30],
      glowAccent: [212, 152, 46],
      filigree: "rgba(164, 82, 28, 0.22)",
      filigreeSoft: "rgba(186, 118, 42, 0.12)",
      rimLine: "rgba(188, 104, 34, 0.26)",
      rimGlow: "rgba(198, 118, 44, 0.14)",
      glowAlpha: 0.14,
    },
  },
  amber: {
    id: "amber",
    labelRu: "Янтарь",
    labelEn: "Amber",
    weights: { maple: 0.20, birch: 0.28, oak: 0.14, ginkgo: 0.22, aspen: 0.16 },
    dark: {
      swatch: ["#e2b23c", "#d68624", "#a86624"],
      leaves: [
        { fill: "#e2b23c", tip: "#ad7c16", highlight: "#f9dc80", underside: "#855e14", vein: "rgba(255, 250, 222, 0.42)", veinDark: "rgba(102, 68, 10, 0.22)", rim: "rgba(255, 240, 188, 0.36)", spot: "rgba(148, 96, 14, 0.18)" },
        { fill: "#d68624", tip: "#9a5210", highlight: "#f4b85a", underside: "#764110", vein: "rgba(255, 242, 208, 0.40)", veinDark: "rgba(92, 46, 8, 0.24)", rim: "rgba(255, 226, 166, 0.34)", spot: "rgba(136, 66, 12, 0.19)" },
        { fill: "#ebc85a", tip: "#b68c22", highlight: "#fce69c", underside: "#8d6d1d", vein: "rgba(255, 252, 228, 0.40)", veinDark: "rgba(108, 78, 14, 0.20)", rim: "rgba(255, 246, 204, 0.35)", spot: "rgba(154, 110, 20, 0.16)" },
        { fill: "#a86624", tip: "#6e3d11", highlight: "#d09046", underside: "#583211", vein: "rgba(252, 228, 194, 0.35)", veinDark: "rgba(68, 34, 8, 0.26)", rim: "rgba(244, 204, 152, 0.28)", spot: "rgba(96, 48, 12, 0.21)" },
        { fill: "#c9962c", tip: "#8d5e12", highlight: "#eac062", underside: "#6f4c13", vein: "rgba(255, 244, 206, 0.38)", veinDark: "rgba(86, 54, 10, 0.22)", rim: "rgba(252, 228, 166, 0.32)", spot: "rgba(128, 78, 14, 0.19)" },
      ],
      pollen: ["rgba(252, 222, 134, 0.68)", "rgba(240, 182, 86, 0.56)", "rgba(255, 240, 194, 0.52)"],
      spark: [252, 214, 118],
      shadow: "rgba(0, 0, 0, 0.44)",
      bedMid: "rgba(132, 84, 24, 0.54)",
      bedDark: "rgba(54, 32, 10, 0.62)",
      glowPrimary: [232, 166, 54],
      glowSecondary: [188, 110, 34],
      glowAccent: [248, 208, 100],
      filigree: "rgba(250, 212, 122, 0.28)",
      filigreeSoft: "rgba(222, 150, 56, 0.14)",
      rimLine: "rgba(250, 212, 120, 0.34)",
      rimGlow: "rgba(228, 156, 50, 0.18)",
      glowAlpha: 0.20,
    },
    light: {
      swatch: ["#c4921e", "#b86b14", "#8c521a"],
      leaves: [
        { fill: "#c4921e", tip: "#8c610a", highlight: "#e6bc50", underside: "#70500e", vein: "rgba(255, 249, 224, 0.46)", veinDark: "rgba(92, 60, 8, 0.21)", rim: "rgba(116, 82, 12, 0.21)", spot: "rgba(122, 78, 10, 0.17)" },
        { fill: "#b86b14", tip: "#804308", highlight: "#de9640", underside: "#66380b", vein: "rgba(255, 244, 214, 0.42)", veinDark: "rgba(82, 40, 8, 0.23)", rim: "rgba(114, 62, 10, 0.21)", spot: "rgba(114, 54, 10, 0.18)" },
        { fill: "#cfa932", tip: "#967212", highlight: "#edd06a", underside: "#785c13", vein: "rgba(255, 252, 230, 0.44)", veinDark: "rgba(96, 70, 12, 0.19)", rim: "rgba(122, 92, 16, 0.20)", spot: "rgba(130, 92, 16, 0.16)" },
        { fill: "#8c521a", tip: "#5c320d", highlight: "#b67a3e", underside: "#4b2a0d", vein: "rgba(252, 234, 206, 0.38)", veinDark: "rgba(58, 28, 8, 0.25)", rim: "rgba(84, 46, 14, 0.21)", spot: "rgba(82, 40, 10, 0.20)" },
        { fill: "#ab7b1c", tip: "#744e0c", highlight: "#d0a64a", underside: "#5f410e", vein: "rgba(255, 246, 216, 0.40)", veinDark: "rgba(78, 50, 8, 0.21)", rim: "rgba(104, 70, 12, 0.20)", spot: "rgba(108, 66, 12, 0.18)" },
      ],
      pollen: ["rgba(196, 148, 34, 0.46)", "rgba(182, 114, 28, 0.38)", "rgba(214, 178, 62, 0.40)"],
      spark: [198, 144, 30],
      shadow: "rgba(62, 38, 10, 0.24)",
      bedMid: "rgba(146, 98, 28, 0.34)",
      bedDark: "rgba(84, 52, 16, 0.40)",
      glowPrimary: [204, 142, 38],
      glowSecondary: [168, 94, 26],
      glowAccent: [222, 178, 64],
      filigree: "rgba(156, 102, 24, 0.22)",
      filigreeSoft: "rgba(186, 134, 42, 0.12)",
      rimLine: "rgba(190, 132, 32, 0.27)",
      rimGlow: "rgba(206, 152, 46, 0.14)",
      glowAlpha: 0.14,
    },
  },
  crimson: {
    id: "crimson",
    labelRu: "Багрянец",
    labelEn: "Crimson",
    weights: { maple: 0.42, birch: 0.18, oak: 0.20, ginkgo: 0.10, aspen: 0.10 },
    dark: {
      swatch: ["#bd302c", "#9e2432", "#c89b44"],
      leaves: [
        { fill: "#bd302c", tip: "#7f1414", highlight: "#e45e54", underside: "#621717", vein: "rgba(255, 222, 210, 0.42)", veinDark: "rgba(70, 10, 12, 0.28)", rim: "rgba(254, 188, 172, 0.32)", spot: "rgba(96, 14, 16, 0.24)" },
        { fill: "#c25330", tip: "#842914", highlight: "#e58058", underside: "#662415", vein: "rgba(255, 228, 206, 0.40)", veinDark: "rgba(76, 20, 10, 0.26)", rim: "rgba(250, 198, 166, 0.31)", spot: "rgba(108, 30, 14, 0.22)" },
        { fill: "#8f2230", tip: "#58101c", highlight: "#c04958", underside: "#48101a", vein: "rgba(250, 210, 216, 0.36)", veinDark: "rgba(48, 8, 16, 0.30)", rim: "rgba(238, 170, 180, 0.28)", spot: "rgba(68, 10, 20, 0.25)" },
        { fill: "#a8382c", tip: "#6e1c16", highlight: "#d26654", underside: "#551a16", vein: "rgba(252, 224, 212, 0.38)", veinDark: "rgba(62, 14, 12, 0.27)", rim: "rgba(246, 186, 174, 0.29)", spot: "rgba(86, 18, 16, 0.22)" },
        { fill: "#c49442", tip: "#885f1e", highlight: "#e6be6e", underside: "#6b4c1b", vein: "rgba(255, 244, 214, 0.38)", veinDark: "rgba(82, 52, 14, 0.23)", rim: "rgba(250, 222, 168, 0.32)", spot: "rgba(116, 72, 20, 0.19)" },
      ],
      pollen: ["rgba(242, 186, 134, 0.60)", "rgba(226, 118, 108, 0.52)", "rgba(250, 220, 172, 0.48)"],
      spark: [242, 156, 122],
      shadow: "rgba(0, 0, 0, 0.48)",
      bedMid: "rgba(106, 28, 30, 0.58)",
      bedDark: "rgba(44, 10, 14, 0.66)",
      glowPrimary: [198, 62, 54],
      glowSecondary: [152, 38, 56],
      glowAccent: [218, 160, 76],
      filigree: "rgba(240, 154, 134, 0.27)",
      filigreeSoft: "rgba(192, 66, 68, 0.14)",
      rimLine: "rgba(236, 132, 114, 0.31)",
      rimGlow: "rgba(192, 60, 56, 0.18)",
      glowAlpha: 0.21,
    },
    light: {
      swatch: ["#a62622", "#821c28", "#a87d2e"],
      leaves: [
        { fill: "#a62622", tip: "#6d1010", highlight: "#cf5046", underside: "#571414", vein: "rgba(255, 234, 226, 0.46)", veinDark: "rgba(64, 10, 10, 0.25)", rim: "rgba(96, 18, 18, 0.22)", spot: "rgba(88, 12, 12, 0.21)" },
        { fill: "#ab4524", tip: "#71210e", highlight: "#d26e4a", underside: "#5a1f10", vein: "rgba(255, 238, 220, 0.42)", veinDark: "rgba(68, 18, 10, 0.23)", rim: "rgba(102, 34, 16, 0.21)", spot: "rgba(94, 24, 12, 0.19)" },
        { fill: "#7a1a27", tip: "#4b0b15", highlight: "#a63d4c", underside: "#3f0c15", vein: "rgba(252, 226, 230, 0.40)", veinDark: "rgba(44, 8, 14, 0.26)", rim: "rgba(74, 14, 24, 0.22)", spot: "rgba(60, 10, 18, 0.22)" },
        { fill: "#932f24", tip: "#5f1611", highlight: "#bc5848", underside: "#4d1512", vein: "rgba(252, 234, 224, 0.40)", veinDark: "rgba(56, 12, 10, 0.24)", rim: "rgba(88, 24, 18, 0.21)", spot: "rgba(78, 16, 14, 0.20)" },
        { fill: "#a87d2e", tip: "#724f14", highlight: "#cfa656", underside: "#5c4113", vein: "rgba(255, 248, 224, 0.40)", veinDark: "rgba(72, 46, 12, 0.21)", rim: "rgba(96, 66, 18, 0.19)", spot: "rgba(98, 60, 16, 0.17)" },
      ],
      pollen: ["rgba(182, 76, 66, 0.40)", "rgba(186, 134, 52, 0.40)", "rgba(164, 58, 72, 0.34)"],
      spark: [184, 78, 62],
      shadow: "rgba(56, 16, 18, 0.27)",
      bedMid: "rgba(122, 36, 38, 0.36)",
      bedDark: "rgba(68, 18, 22, 0.44)",
      glowPrimary: [176, 48, 44],
      glowSecondary: [132, 30, 46],
      glowAccent: [188, 134, 54],
      filigree: "rgba(148, 46, 48, 0.22)",
      filigreeSoft: "rgba(168, 92, 56, 0.12)",
      rimLine: "rgba(176, 64, 58, 0.26)",
      rimGlow: "rgba(176, 62, 56, 0.13)",
      glowAlpha: 0.13,
    },
  },
  nordic: {
    id: "nordic",
    labelRu: "Пастель",
    labelEn: "Nordic",
    weights: { maple: 0.19, birch: 0.28, oak: 0.15, ginkgo: 0.22, aspen: 0.16 },
    dark: {
      swatch: ["#c49f68", "#b2795e", "#9a946b"],
      leaves: [
        { fill: "#c49f68", tip: "#8d6d3e", highlight: "#e2c696", underside: "#6f5633", vein: "rgba(252, 244, 228, 0.38)", veinDark: "rgba(80, 58, 28, 0.21)", rim: "rgba(246, 230, 198, 0.30)", spot: "rgba(118, 86, 46, 0.17)" },
        { fill: "#b2795e", tip: "#7d4f3b", highlight: "#d4a086", underside: "#634031", vein: "rgba(250, 236, 224, 0.36)", veinDark: "rgba(74, 42, 30, 0.22)", rim: "rgba(240, 212, 194, 0.29)", spot: "rgba(108, 62, 46, 0.18)" },
        { fill: "#9a946b", tip: "#696444", highlight: "#beb992", underside: "#555138", vein: "rgba(246, 244, 228, 0.35)", veinDark: "rgba(58, 56, 36, 0.21)", rim: "rgba(232, 228, 202, 0.27)", spot: "rgba(88, 82, 52, 0.17)" },
        { fill: "#c9b38c", tip: "#947e5a", highlight: "#e6d6b6", underside: "#766549", vein: "rgba(254, 250, 238, 0.36)", veinDark: "rgba(84, 70, 48, 0.19)", rim: "rgba(246, 238, 220, 0.29)", spot: "rgba(122, 102, 70, 0.16)" },
        { fill: "#a37b56", tip: "#6f4e32", highlight: "#c8a27c", underside: "#59402a", vein: "rgba(248, 236, 220, 0.34)", veinDark: "rgba(68, 44, 26, 0.22)", rim: "rgba(236, 214, 190, 0.27)", spot: "rgba(96, 66, 40, 0.18)" },
      ],
      pollen: ["rgba(228, 210, 174, 0.52)", "rgba(206, 172, 144, 0.46)", "rgba(214, 208, 176, 0.44)"],
      spark: [226, 202, 158],
      shadow: "rgba(0, 0, 0, 0.39)",
      bedMid: "rgba(102, 82, 58, 0.50)",
      bedDark: "rgba(44, 34, 24, 0.58)",
      glowPrimary: [192, 152, 102],
      glowSecondary: [168, 118, 92],
      glowAccent: [192, 184, 138],
      filigree: "rgba(228, 208, 174, 0.23)",
      filigreeSoft: "rgba(186, 148, 118, 0.12)",
      rimLine: "rgba(226, 202, 162, 0.26)",
      rimGlow: "rgba(188, 152, 106, 0.14)",
      glowAlpha: 0.16,
    },
    light: {
      swatch: ["#a07e4a", "#945f46", "#7a7550"],
      leaves: [
        { fill: "#a07e4a", tip: "#6e532b", highlight: "#c4a674", underside: "#5c4625", vein: "rgba(252, 248, 236, 0.42)", veinDark: "rgba(68, 48, 22, 0.20)", rim: "rgba(92, 68, 34, 0.18)", spot: "rgba(96, 70, 36, 0.16)" },
        { fill: "#945f46", tip: "#643b28", highlight: "#b8856c", underside: "#523223", vein: "rgba(250, 240, 230, 0.40)", veinDark: "rgba(62, 34, 22, 0.21)", rim: "rgba(86, 48, 32, 0.18)", spot: "rgba(88, 48, 34, 0.17)" },
        { fill: "#7a7550", tip: "#524e32", highlight: "#9e9974", underside: "#45422b", vein: "rgba(248, 246, 234, 0.38)", veinDark: "rgba(48, 46, 28, 0.20)", rim: "rgba(68, 64, 40, 0.18)", spot: "rgba(72, 66, 40, 0.16)" },
        { fill: "#a8926c", tip: "#766242", highlight: "#cab692", underside: "#625238", vein: "rgba(254, 250, 242, 0.40)", veinDark: "rgba(72, 58, 38, 0.18)", rim: "rgba(94, 78, 52, 0.17)", spot: "rgba(102, 82, 54, 0.15)" },
        { fill: "#866242", tip: "#593e26", highlight: "#ac8866", underside: "#4b3522", vein: "rgba(250, 240, 228, 0.38)", veinDark: "rgba(56, 36, 20, 0.21)", rim: "rgba(76, 52, 32, 0.18)", spot: "rgba(80, 54, 32, 0.17)" },
      ],
      pollen: ["rgba(162, 134, 88, 0.38)", "rgba(150, 108, 82, 0.32)", "rgba(136, 132, 96, 0.34)"],
      spark: [164, 134, 86],
      shadow: "rgba(48, 38, 26, 0.22)",
      bedMid: "rgba(116, 94, 66, 0.30)",
      bedDark: "rgba(66, 52, 36, 0.36)",
      glowPrimary: [168, 132, 84],
      glowSecondary: [148, 102, 76],
      glowAccent: [152, 146, 104],
      filigree: "rgba(132, 102, 66, 0.19)",
      filigreeSoft: "rgba(148, 114, 86, 0.10)",
      rimLine: "rgba(156, 124, 78, 0.22)",
      rimGlow: "rgba(166, 136, 92, 0.11)",
      glowAlpha: 0.11,
    },
  },
};

const SNOW_PALETTES = {
  classic: {
    id: "classic",
    labelRu: "Классика",
    labelEn: "Classic",
    dark: {
      swatch: ["#ffffff", "#dbeafe", "#93c5fd"],
      bokeh: [
        { core: "rgba(255, 255, 255, 0.98)", mid: "rgba(232, 244, 255, 0.58)", edge: "rgba(210, 232, 255, 0)" },
        { core: "rgba(238, 246, 255, 0.96)", mid: "rgba(202, 226, 252, 0.52)", edge: "rgba(182, 212, 248, 0)" },
        { core: "rgba(222, 238, 255, 0.92)", mid: "rgba(186, 216, 250, 0.46)", edge: "rgba(166, 202, 244, 0)" },
      ],
      crystal: [
        { stroke: "#ffffff", glow: "rgba(196, 228, 255, 0.46)", core: "rgba(255, 255, 255, 0.97)", plate: "rgba(218, 238, 255, 0.22)" },
        { stroke: "#eef6ff", glow: "rgba(176, 214, 252, 0.42)", core: "rgba(238, 246, 255, 0.94)", plate: "rgba(198, 226, 252, 0.20)" },
        { stroke: "#dbeafe", glow: "rgba(164, 204, 248, 0.38)", core: "rgba(226, 240, 255, 0.90)", plate: "rgba(182, 216, 250, 0.18)" },
      ],
      mist: ["rgba(232, 244, 255, 0.58)", "rgba(255, 255, 255, 0.50)", "rgba(190, 222, 254, 0.44)"],
      puff: [238, 247, 255],
      driftBack: "rgba(166, 200, 236, 0.36)",
      driftTop: "rgba(248, 252, 255, 0.96)",
      driftMid: "rgba(216, 234, 250, 0.88)",
      driftBase: "rgba(172, 204, 236, 0.46)",
      driftHighlight: "rgba(255, 255, 255, 0.92)",
      driftOutline: "rgba(255, 255, 255, 0.30)",
      driftShadow: "rgba(6, 14, 28, 0.46)",
      glint: "rgba(255, 255, 255, 0.92)",
      glowPrimary: [176, 214, 250],
      glowSecondary: [130, 176, 228],
      glowAccent: [228, 244, 255],
      filigree: "rgba(224, 242, 255, 0.28)",
      filigreeSoft: "rgba(176, 212, 248, 0.14)",
      rimLine: "rgba(232, 245, 255, 0.34)",
      rimGlow: "rgba(178, 214, 250, 0.18)",
      glowAlpha: 0.19,
    },
    light: {
      swatch: ["#6488b4", "#7a9dc4", "#94b4d8"],
      bokeh: [
        { core: "rgba(74, 114, 166, 0.90)", mid: "rgba(116, 154, 200, 0.56)", edge: "rgba(116, 154, 200, 0)" },
        { core: "rgba(96, 134, 184, 0.88)", mid: "rgba(138, 174, 214, 0.52)", edge: "rgba(138, 174, 214, 0)" },
        { core: "rgba(118, 154, 200, 0.84)", mid: "rgba(160, 190, 224, 0.48)", edge: "rgba(160, 190, 224, 0)" },
      ],
      crystal: [
        { stroke: "#6488b4", glow: "rgba(148, 180, 216, 0.36)", core: "rgba(232, 242, 252, 0.94)", plate: "rgba(154, 186, 222, 0.22)" },
        { stroke: "#7a9dc4", glow: "rgba(160, 190, 222, 0.32)", core: "rgba(238, 246, 254, 0.92)", plate: "rgba(168, 196, 228, 0.20)" },
        { stroke: "#94b4d8", glow: "rgba(120, 156, 196, 0.28)", core: "rgba(244, 249, 255, 0.90)", plate: "rgba(182, 206, 234, 0.18)" },
      ],
      mist: ["rgba(100, 136, 180, 0.44)", "rgba(148, 180, 216, 0.42)", "rgba(118, 154, 196, 0.36)"],
      puff: [116, 152, 196],
      driftBack: "rgba(148, 178, 212, 0.42)",
      driftTop: "rgba(238, 246, 254, 0.97)",
      driftMid: "rgba(202, 220, 240, 0.92)",
      driftBase: "rgba(148, 180, 216, 0.46)",
      driftHighlight: "rgba(255, 255, 255, 0.92)",
      driftOutline: "rgba(100, 136, 180, 0.48)",
      driftShadow: "rgba(52, 78, 112, 0.24)",
      glint: "rgba(255, 255, 255, 0.96)",
      glowPrimary: [118, 158, 204],
      glowSecondary: [148, 182, 218],
      glowAccent: [188, 216, 244],
      filigree: "rgba(74, 114, 162, 0.36)",
      filigreeSoft: "rgba(116, 156, 202, 0.18)",
      rimLine: "rgba(88, 128, 176, 0.34)",
      rimGlow: "rgba(128, 166, 210, 0.17)",
      glowAlpha: 0.17,
    },
  },
  glacier: {
    id: "glacier",
    labelRu: "Ледник",
    labelEn: "Glacier",
    dark: {
      swatch: ["#e0f2fe", "#7dd3fc", "#38bdf8"],
      bokeh: [
        { core: "rgba(224, 246, 255, 0.96)", mid: "rgba(125, 211, 252, 0.58)", edge: "rgba(56, 189, 248, 0)" },
        { core: "rgba(186, 230, 253, 0.94)", mid: "rgba(96, 195, 245, 0.50)", edge: "rgba(56, 189, 248, 0)" },
        { core: "rgba(240, 249, 255, 0.92)", mid: "rgba(165, 224, 252, 0.46)", edge: "rgba(103, 212, 249, 0)" },
      ],
      crystal: [
        { stroke: "#e0f2fe", glow: "rgba(56, 189, 248, 0.48)", core: "rgba(255, 255, 255, 0.97)", plate: "rgba(125, 211, 252, 0.24)" },
        { stroke: "#bae6fd", glow: "rgba(125, 211, 252, 0.44)", core: "rgba(224, 242, 254, 0.94)", plate: "rgba(96, 198, 248, 0.22)" },
        { stroke: "#7dd3fc", glow: "rgba(14, 165, 233, 0.38)", core: "rgba(240, 249, 255, 0.92)", plate: "rgba(56, 189, 248, 0.20)" },
      ],
      mist: ["rgba(186, 230, 253, 0.58)", "rgba(125, 211, 252, 0.48)", "rgba(224, 242, 254, 0.46)"],
      puff: [186, 230, 253],
      driftBack: "rgba(86, 178, 228, 0.38)",
      driftTop: "rgba(234, 249, 255, 0.96)",
      driftMid: "rgba(168, 220, 248, 0.88)",
      driftBase: "rgba(96, 182, 230, 0.46)",
      driftHighlight: "rgba(244, 253, 255, 0.94)",
      driftOutline: "rgba(125, 211, 252, 0.36)",
      driftShadow: "rgba(4, 18, 34, 0.48)",
      glint: "rgba(228, 250, 255, 0.94)",
      glowPrimary: [92, 196, 246],
      glowSecondary: [46, 146, 210],
      glowAccent: [186, 236, 255],
      filigree: "rgba(162, 226, 255, 0.29)",
      filigreeSoft: "rgba(56, 189, 248, 0.15)",
      rimLine: "rgba(168, 228, 255, 0.36)",
      rimGlow: "rgba(56, 189, 248, 0.19)",
      glowAlpha: 0.20,
    },
    light: {
      swatch: ["#0284c7", "#38bdf8", "#7dd3fc"],
      bokeh: [
        { core: "rgba(14, 116, 168, 0.84)", mid: "rgba(56, 168, 216, 0.46)", edge: "rgba(56, 168, 216, 0)" },
        { core: "rgba(32, 138, 190, 0.80)", mid: "rgba(96, 188, 228, 0.44)", edge: "rgba(96, 188, 228, 0)" },
        { core: "rgba(64, 160, 206, 0.78)", mid: "rgba(128, 204, 236, 0.40)", edge: "rgba(128, 204, 236, 0)" },
      ],
      crystal: [
        { stroke: "#0c77ab", glow: "rgba(56, 189, 248, 0.36)", core: "rgba(224, 246, 255, 0.94)", plate: "rgba(86, 186, 232, 0.22)" },
        { stroke: "#2892c4", glow: "rgba(125, 211, 252, 0.32)", core: "rgba(232, 248, 255, 0.92)", plate: "rgba(116, 202, 240, 0.20)" },
        { stroke: "#4aaad6", glow: "rgba(14, 165, 233, 0.28)", core: "rgba(240, 250, 255, 0.90)", plate: "rgba(140, 214, 246, 0.18)" },
      ],
      mist: ["rgba(14, 116, 168, 0.42)", "rgba(56, 168, 216, 0.40)", "rgba(40, 142, 192, 0.34)"],
      puff: [52, 146, 194],
      driftBack: "rgba(104, 182, 220, 0.42)",
      driftTop: "rgba(228, 247, 255, 0.97)",
      driftMid: "rgba(176, 220, 242, 0.92)",
      driftBase: "rgba(96, 174, 214, 0.46)",
      driftHighlight: "rgba(255, 255, 255, 0.94)",
      driftOutline: "rgba(14, 122, 176, 0.48)",
      driftShadow: "rgba(16, 68, 102, 0.24)",
      glint: "rgba(255, 255, 255, 0.96)",
      glowPrimary: [38, 148, 204],
      glowSecondary: [78, 176, 220],
      glowAccent: [152, 218, 246],
      filigree: "rgba(12, 108, 158, 0.34)",
      filigreeSoft: "rgba(44, 160, 212, 0.18)",
      rimLine: "rgba(22, 132, 186, 0.34)",
      rimGlow: "rgba(64, 176, 224, 0.17)",
      glowAlpha: 0.17,
    },
  },
  aurora: {
    id: "aurora",
    labelRu: "Сияние",
    labelEn: "Aurora",
    dark: {
      swatch: ["#ccfbf1", "#a5b4fc", "#c4b5fd"],
      bokeh: [
        { core: "rgba(232, 254, 249, 0.96)", mid: "rgba(110, 231, 216, 0.54)", edge: "rgba(94, 234, 212, 0)" },
        { core: "rgba(232, 236, 255, 0.94)", mid: "rgba(165, 180, 252, 0.50)", edge: "rgba(129, 140, 248, 0)" },
        { core: "rgba(243, 238, 255, 0.92)", mid: "rgba(196, 181, 253, 0.46)", edge: "rgba(167, 139, 250, 0)" },
      ],
      crystal: [
        { stroke: "#e6fffb", glow: "rgba(94, 234, 212, 0.46)", core: "rgba(255, 255, 255, 0.97)", plate: "rgba(110, 231, 216, 0.22)" },
        { stroke: "#e0e7ff", glow: "rgba(165, 180, 252, 0.44)", core: "rgba(238, 242, 255, 0.94)", plate: "rgba(165, 180, 252, 0.22)" },
        { stroke: "#ede9fe", glow: "rgba(196, 181, 253, 0.40)", core: "rgba(245, 243, 255, 0.92)", plate: "rgba(196, 181, 253, 0.20)" },
      ],
      mist: ["rgba(153, 246, 228, 0.54)", "rgba(199, 210, 254, 0.50)", "rgba(221, 214, 254, 0.44)"],
      puff: [214, 242, 246],
      driftBack: "rgba(138, 168, 232, 0.36)",
      driftTop: "rgba(242, 253, 255, 0.96)",
      driftMid: "rgba(196, 226, 244, 0.88)",
      driftBase: "rgba(158, 180, 236, 0.46)",
      driftHighlight: "rgba(240, 255, 252, 0.92)",
      driftOutline: "rgba(165, 180, 252, 0.32)",
      driftShadow: "rgba(10, 12, 32, 0.48)",
      glint: "rgba(224, 255, 248, 0.94)",
      glowPrimary: [94, 218, 206],
      glowSecondary: [142, 132, 232],
      glowAccent: [198, 236, 252],
      filigree: "rgba(186, 240, 238, 0.28)",
      filigreeSoft: "rgba(165, 180, 252, 0.15)",
      rimLine: "rgba(176, 236, 234, 0.34)",
      rimGlow: "rgba(154, 166, 244, 0.18)",
      glowAlpha: 0.20,
    },
    light: {
      swatch: ["#0d9488", "#6366f1", "#8b5cf6"],
      bokeh: [
        { core: "rgba(15, 128, 120, 0.82)", mid: "rgba(72, 180, 172, 0.44)", edge: "rgba(72, 180, 172, 0)" },
        { core: "rgba(88, 98, 198, 0.80)", mid: "rgba(138, 148, 224, 0.42)", edge: "rgba(138, 148, 224, 0)" },
        { core: "rgba(116, 92, 196, 0.76)", mid: "rgba(164, 146, 224, 0.38)", edge: "rgba(164, 146, 224, 0)" },
      ],
      crystal: [
        { stroke: "#0f8078", glow: "rgba(72, 188, 178, 0.34)", core: "rgba(232, 252, 249, 0.94)", plate: "rgba(72, 188, 178, 0.20)" },
        { stroke: "#5a64c8", glow: "rgba(138, 148, 226, 0.32)", core: "rgba(238, 240, 254, 0.92)", plate: "rgba(138, 148, 226, 0.20)" },
        { stroke: "#7a5ec4", glow: "rgba(166, 146, 226, 0.28)", core: "rgba(244, 240, 254, 0.90)", plate: "rgba(166, 146, 226, 0.18)" },
      ],
      mist: ["rgba(15, 128, 120, 0.40)", "rgba(88, 98, 198, 0.38)", "rgba(116, 92, 196, 0.34)"],
      puff: [92, 136, 174],
      driftBack: "rgba(132, 162, 206, 0.40)",
      driftTop: "rgba(236, 249, 252, 0.97)",
      driftMid: "rgba(196, 218, 236, 0.92)",
      driftBase: "rgba(146, 164, 212, 0.46)",
      driftHighlight: "rgba(255, 255, 255, 0.94)",
      driftOutline: "rgba(78, 118, 158, 0.46)",
      driftShadow: "rgba(38, 44, 92, 0.24)",
      glint: "rgba(255, 255, 255, 0.96)",
      glowPrimary: [34, 152, 144],
      glowSecondary: [108, 102, 196],
      glowAccent: [164, 212, 228],
      filigree: "rgba(38, 112, 132, 0.34)",
      filigreeSoft: "rgba(104, 106, 198, 0.18)",
      rimLine: "rgba(48, 134, 144, 0.33)",
      rimGlow: "rgba(118, 120, 204, 0.17)",
      glowAlpha: 0.17,
    },
  },
  silver: {
    id: "silver",
    labelRu: "Серебро",
    labelEn: "Silver",
    dark: {
      swatch: ["#f8fafc", "#cbd5e1", "#94a3b8"],
      bokeh: [
        { core: "rgba(252, 252, 254, 0.96)", mid: "rgba(226, 232, 240, 0.54)", edge: "rgba(203, 213, 225, 0)" },
        { core: "rgba(238, 241, 246, 0.92)", mid: "rgba(203, 210, 222, 0.48)", edge: "rgba(176, 186, 202, 0)" },
        { core: "rgba(220, 226, 235, 0.88)", mid: "rgba(182, 192, 206, 0.42)", edge: "rgba(148, 163, 184, 0)" },
      ],
      crystal: [
        { stroke: "#f8fafc", glow: "rgba(226, 232, 240, 0.40)", core: "rgba(255, 255, 255, 0.96)", plate: "rgba(226, 232, 240, 0.20)" },
        { stroke: "#e2e8f0", glow: "rgba(203, 213, 225, 0.36)", core: "rgba(248, 250, 252, 0.92)", plate: "rgba(203, 213, 225, 0.18)" },
        { stroke: "#cbd5e1", glow: "rgba(148, 163, 184, 0.32)", core: "rgba(241, 245, 249, 0.88)", plate: "rgba(182, 194, 208, 0.16)" },
      ],
      mist: ["rgba(241, 245, 249, 0.54)", "rgba(226, 232, 240, 0.46)", "rgba(203, 213, 225, 0.40)"],
      puff: [236, 240, 246],
      driftBack: "rgba(156, 168, 186, 0.34)",
      driftTop: "rgba(250, 252, 254, 0.96)",
      driftMid: "rgba(218, 224, 232, 0.88)",
      driftBase: "rgba(170, 180, 196, 0.44)",
      driftHighlight: "rgba(255, 255, 255, 0.90)",
      driftOutline: "rgba(226, 232, 240, 0.28)",
      driftShadow: "rgba(6, 8, 14, 0.46)",
      glint: "rgba(255, 255, 255, 0.90)",
      glowPrimary: [198, 206, 218],
      glowSecondary: [148, 158, 174],
      glowAccent: [236, 240, 246],
      filigree: "rgba(228, 234, 242, 0.25)",
      filigreeSoft: "rgba(176, 186, 202, 0.12)",
      rimLine: "rgba(232, 237, 244, 0.30)",
      rimGlow: "rgba(186, 196, 210, 0.15)",
      glowAlpha: 0.16,
    },
    light: {
      swatch: ["#475569", "#64748b", "#94a3b8"],
      bokeh: [
        { core: "rgba(86, 98, 114, 0.82)", mid: "rgba(136, 148, 164, 0.44)", edge: "rgba(136, 148, 164, 0)" },
        { core: "rgba(108, 120, 136, 0.78)", mid: "rgba(156, 168, 184, 0.40)", edge: "rgba(156, 168, 184, 0)" },
        { core: "rgba(130, 142, 158, 0.74)", mid: "rgba(176, 186, 200, 0.36)", edge: "rgba(176, 186, 200, 0)" },
      ],
      crystal: [
        { stroke: "#566374", glow: "rgba(148, 163, 184, 0.32)", core: "rgba(241, 245, 249, 0.94)", plate: "rgba(148, 163, 184, 0.20)" },
        { stroke: "#6d7b8d", glow: "rgba(164, 176, 192, 0.28)", core: "rgba(245, 247, 250, 0.92)", plate: "rgba(164, 176, 192, 0.18)" },
        { stroke: "#8694a6", glow: "rgba(130, 144, 162, 0.24)", core: "rgba(248, 250, 252, 0.90)", plate: "rgba(180, 190, 204, 0.16)" },
      ],
      mist: ["rgba(86, 98, 114, 0.38)", "rgba(136, 148, 164, 0.36)", "rgba(108, 120, 136, 0.30)"],
      puff: [116, 128, 144],
      driftBack: "rgba(152, 164, 180, 0.38)",
      driftTop: "rgba(244, 247, 250, 0.97)",
      driftMid: "rgba(212, 218, 226, 0.92)",
      driftBase: "rgba(160, 170, 184, 0.44)",
      driftHighlight: "rgba(255, 255, 255, 0.94)",
      driftOutline: "rgba(100, 114, 132, 0.44)",
      driftShadow: "rgba(36, 44, 56, 0.22)",
      glint: "rgba(255, 255, 255, 0.96)",
      glowPrimary: [120, 132, 148],
      glowSecondary: [152, 162, 176],
      glowAccent: [198, 206, 218],
      filigree: "rgba(74, 86, 104, 0.33)",
      filigreeSoft: "rgba(126, 138, 154, 0.17)",
      rimLine: "rgba(92, 104, 122, 0.31)",
      rimGlow: "rgba(136, 148, 164, 0.16)",
      glowAlpha: 0.15,
    },
  },
};

const DEFAULT_AUTUMN_LEAVES = Object.freeze({
  enabled: false,
  mode: "autumn",
  isLight: false,
  density: 58,
  wind: 42,
  fallHeight: 158,
  pile: true,
  pileMode: "light", // "none" | "light" | "heavy"
  pileAmount: 100, // 25..250 (%)
  pileCursor: true,
  cornerGlow: true,
  typingGust: true,
  cursorRepel: true,
  cursorFade: false,
  cursorStrength: 100,
  pauseOnBlur: true,
  fpsMode: "auto", // "auto" (30/60) | "30" | "60" | "120" (native max rAF)
  palette: "classic",
  accentColor: "",
  uiStyle: "antigravity",
});

const DEFAULT_SNOW_CONFIG = Object.freeze({
  enabled: false,
  mode: "snow",
  isLight: false,
  density: 58,
  wind: 35,
  fallHeight: 158,
  pile: true,
  pileMode: "heavy", // "none" | "light" | "heavy"
  pileAmount: 100, // 25..250 (%)
  pileCursor: true,
  cornerGlow: true,
  typingGust: true,
  cursorRepel: true,
  cursorFade: false,
  cursorStrength: 100,
  pauseOnBlur: true,
  fpsMode: "auto", // "auto" (30/60) | "30" | "60" | "120" (native max rAF)
  palette: "classic",
  accentColor: "",
  uiStyle: "antigravity",
});

function normalizeSeasonalFpsMode(raw) {
  const s = typeof raw === "string" || typeof raw === "number" ? String(raw).trim().toLowerCase() : "";
  if (s === "30" || s === "60" || s === "120" || s === "auto") return s;
  if (s === "max" || s === "native" || s === "unlimited" || s === "144" || s === "240") return "120";
  return "auto";
}

function normalizeSeasonalModeConfig(raw, mode, defaults, palettes) {
  const src = raw && typeof raw === "object" ? raw : {};
  const clamp = (val, lo, hi, fb) => {
    if (val === null || val === undefined || val === "") return fb;
    const n = Number(val);
    if (!Number.isFinite(n)) return fb;
    return Math.min(hi, Math.max(lo, Math.round(n)));
  };
  const palRaw = typeof src.palette === "string" ? src.palette.trim().toLowerCase() : "";
  const palette = Object.prototype.hasOwnProperty.call(palettes, palRaw) ? palRaw : defaults.palette;
  const accentRaw = typeof src.accentColor === "string" ? src.accentColor.trim() : "";
  const accentColor = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(accentRaw) ? accentRaw : "";
  const uiRaw = typeof src.uiStyle === "string" ? src.uiStyle.trim().toLowerCase() : "";
  const uiStyle = uiRaw === "claude-code" || uiRaw === "codex" || uiRaw === "opencode" ? uiRaw : "antigravity";
  const pmRaw = typeof src.pileMode === "string" ? src.pileMode.trim().toLowerCase() : "";
  const validPm = pmRaw === "none" || pmRaw === "light" || pmRaw === "heavy" ? pmRaw : "";
  const pileMode = src.pile === false ? "none" : (validPm || defaults.pileMode);
  const pile = pileMode !== "none";

  return {
    enabled: Boolean(src.enabled),
    mode,
    isLight: Boolean(src.isLight),
    density: clamp(src.density, 15, 100, defaults.density),
    wind: clamp(src.wind, 0, 100, defaults.wind),
    fallHeight: clamp(src.fallHeight, 80, 360, defaults.fallHeight),
    pile,
    pileMode,
    pileAmount: clamp(src.pileAmount, 25, 250, defaults.pileAmount),
    pileCursor: src.pileCursor !== false,
    cornerGlow: src.cornerGlow !== false,
    typingGust: src.typingGust !== false,
    cursorRepel: src.cursorRepel !== false,
    cursorFade: src.cursorFade === true,
    cursorStrength: clamp(src.cursorStrength, 10, 200, defaults.cursorStrength),
    pauseOnBlur: src.pauseOnBlur !== false,
    fpsMode: normalizeSeasonalFpsMode(src.fpsMode),
    palette,
    accentColor,
    uiStyle,
  };
}

function normalizeAutumnLeavesConfig(raw) {
  return normalizeSeasonalModeConfig(raw, "autumn", DEFAULT_AUTUMN_LEAVES, AUTUMN_PALETTES);
}

function normalizeSnowConfig(raw) {
  return normalizeSeasonalModeConfig(raw, "snow", DEFAULT_SNOW_CONFIG, SNOW_PALETTES);
}

function normalizeSeasonalConfig(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  const modeRaw = typeof src.mode === "string" ? src.mode.trim().toLowerCase() : "autumn";
  if (modeRaw === "snow") {
    return normalizeSnowConfig(src);
  }
  return normalizeAutumnLeavesConfig(src);
}

function detectComposerTargets(doc) {
  const results = [];
  if (!doc || typeof doc.querySelectorAll !== "function") return results;
  const win = doc.defaultView || (typeof window !== "undefined" ? window : null);
  const seenOuter = new Set();

  const safeClosest = (el, sel) => {
    if (!el || typeof el.closest !== "function") return null;
    try { return el.closest(sel); } catch (_e) { return null; }
  };

  const safeQsa = (root, sel) => {
    if (!root || typeof root.querySelectorAll !== "function") return [];
    try { return Array.prototype.slice.call(root.querySelectorAll(sel) || []); } catch (_e) { return []; }
  };

  const safeQs = (root, sel) => {
    if (!root || typeof root.querySelector !== "function") return null;
    try { return root.querySelector(sel); } catch (_e) { return null; }
  };

  const isExcludedNode = (el) => {
    if (!el) return true;
    if (safeClosest(el, '#rudex-studio-host, .studio-root, [data-rudex-ignore="1"], [data-rudex-autumn-overlay]')) {
      return true;
    }
    if (safeClosest(el, '.agy-floating-composer-pill, [data-testid="aux-pane-floating-composer"][data-mode="collapsed"]')) {
      return true;
    }
    if (safeClosest(el, '.monaco-editor, .xterm, [data-testid="user-message-content"], [data-testid="agent-response"]')) {
      return true;
    }
    if (typeof el.getAttribute === "function" && el.getAttribute("aria-hidden") === "true") {
      return true;
    }
    if (typeof el.hasAttribute === "function" && el.hasAttribute("hidden")) {
      return true;
    }
    return false;
  };

  const isVisibleBox = (el, minW, minH) => {
    if (!el) return false;
    try {
      if (win && typeof win.getComputedStyle === "function") {
        const cs = win.getComputedStyle(el);
        const opRaw = cs && cs.opacity;
        const isZeroOp = opRaw !== undefined && opRaw !== null && opRaw !== "" && Number(opRaw) === 0;
        if (cs && (cs.display === "none" || cs.visibility === "hidden" || isZeroOp)) {
          return false;
        }
      }
    } catch (_e) {}
    if (typeof el.getBoundingClientRect === "function") {
      try {
        const r = el.getBoundingClientRect();
        if (r && (r.width < minW || r.height < minH)) return false;
        return Boolean(r);
      } catch (_e) {}
    }
    const cw = Number(el.clientWidth) || 0;
    const ch = Number(el.clientHeight) || 0;
    if (cw > 0 || ch > 0) return cw >= minW && ch >= minH;
    return true;
  };

  const isNestedWithSeen = (candidate) => {
    for (const existing of seenOuter) {
      if (existing === candidate) return true;
      if (typeof existing.contains === "function" && existing.contains(candidate)) return true;
    }
    return false;
  };

  const addTarget = (outer, explicitCard) => {
    if (!outer || seenOuter.has(outer) || isExcludedNode(outer)) return;
    if (!isVisibleBox(outer, 120, 32)) return;
    // Drop inner duplicate if candidate wraps a previously added smaller box,
    // EXCEPT prefer inner .surface-composer over an outer transparent [data-testid="agent-input-box"] wrapper.
    for (let i = results.length - 1; i >= 0; i -= 1) {
      const prev = results[i].outer;
      if (prev && typeof outer.contains === "function" && outer.contains(prev) && outer !== prev) {
        const prevIsSurface = Boolean(prev.classList && prev.classList.contains("surface-composer"));
        const outerIsSurface = Boolean(outer.classList && outer.classList.contains("surface-composer"));
        if (prevIsSurface && !outerIsSurface) return;
        seenOuter.delete(prev);
        results.splice(i, 1);
      }
    }
    if (isNestedWithSeen(outer)) return;
    const card = (explicitCard && typeof outer.contains === "function" && outer.contains(explicitCard))
      ? explicitCard
      : (safeQs(outer, ".surface-composer-card") || outer);
    seenOuter.add(outer);
    results.push({ outer, card });
  };

  // 1. Primary native Antigravity composers
  const primarySelectors = [
    ".surface-composer:not(.agy-floating-composer-pill)",
    "#antigravity\\.agentSidePanelInputBox",
    '[data-testid="agent-input-box"]',
  ];
  for (let s = 0; s < primarySelectors.length; s += 1) {
    const nodes = safeQsa(doc, primarySelectors[s]);
    for (let i = 0; i < nodes.length; i += 1) {
      addTarget(nodes[i], null);
    }
  }

  // 2. Secondary / minimal / plan / follow-up / subagent / inline chat composers
  const editables = safeQsa(doc, 'textarea, [contenteditable="true"][role="textbox"], [data-lexical-editor="true"]');
  const searchLabelRe = /^(?:search|find|filter|поиск|найти|фильтр)(?=$|[\s.,:;!?…/(-])/i;
  const stopTagRe = /^(?:BODY|HTML|MAIN|SECTION|ARTICLE|ASIDE|NAV|HEADER|FOOTER)$/;

  for (let i = 0; i < editables.length; i += 1) {
    const ed = editables[i];
    if (!ed || isExcludedNode(ed)) continue;
    if (isNestedWithSeen(ed)) continue;
    if (safeClosest(ed, '[data-testid="settings-search-input"], [role="search"], [data-testid*="search"]')) {
      continue;
    }
    const testId = typeof ed.getAttribute === "function" ? String(ed.getAttribute("data-testid") || "") : "";
    if (/search/i.test(testId)) continue;

    let shell = safeClosest(
      ed,
      '.surface-composer:not(.agy-floating-composer-pill), #antigravity\\.agentSidePanelInputBox, [data-testid="agent-input-box"], [data-rudex-theme-composer="1"], [data-testid*="composer"], [data-testid*="input-box"]'
    );
    if (!shell) {
      let cur = ed.parentElement;
      let hops = 0;
      let bestWithBtn = null;
      while (cur && hops < 7) {
        const tag = String(cur.tagName || "").toUpperCase();
        if (stopTagRe.test(tag)) break;
        const role = typeof cur.getAttribute === "function" ? String(cur.getAttribute("role") || "") : "";
        if (role === "dialog" || role === "alertdialog" || role === "tablist" || role === "menu") break;
        if (tag === "FORM" && isVisibleBox(cur, 150, 36)) {
          bestWithBtn = cur;
          break;
        }
        const hasBtn = Boolean(safeQs(cur, 'button, [role="button"]'));
        if (hasBtn) {
          let tallOk = true;
          if (typeof cur.getBoundingClientRect === "function") {
            try {
              const r = cur.getBoundingClientRect();
              if (r && r.height > 420) tallOk = false;
            } catch (_e) {}
          }
          if (tallOk) {
            bestWithBtn = cur;
            try {
              if (win && typeof win.getComputedStyle === "function") {
                const cs = win.getComputedStyle(cur);
                const rad = parseFloat((cs && cs.borderTopLeftRadius) || "0") || 0;
                const bw = parseFloat((cs && cs.borderTopWidth) || "0") || 0;
                if (rad >= 6 || bw >= 1) break;
              }
            } catch (_e) {}
          } else {
            break;
          }
        }
        cur = cur.parentElement;
        hops += 1;
      }
      shell = bestWithBtn;
    }

    if (!shell || isExcludedNode(shell) || isNestedWithSeen(shell)) continue;

    const ph = typeof ed.getAttribute === "function"
      ? String(ed.getAttribute("placeholder") || ed.getAttribute("aria-label") || "").trim()
      : "";
    if (searchLabelRe.test(ph)) {
      let h = 0;
      if (typeof shell.getBoundingClientRect === "function") {
        try { h = Number(shell.getBoundingClientRect().height) || 0; } catch (_e) {}
      }
      if (h > 0 && h < 54) continue;
    }

    const hasAction = Boolean(safeQs(shell, '.agy-composer-footer, [data-rudex-comp-toolbar="1"], button, [role="button"]'));
    if (!hasAction) continue;
    if (typeof shell.getBoundingClientRect === "function") {
      try {
        const sr = shell.getBoundingClientRect();
        if (sr && (sr.width < 150 || sr.height < 36 || sr.height > 460)) continue;
      } catch (_e) {}
    }

    addTarget(shell, safeQs(shell, ".surface-composer-card") || shell);
  }

  return results;
}

function createAutumnLeavesEngine(opts) {
  const options = opts && typeof opts === "object" ? opts : {};
  const doc = options.doc || (typeof document !== "undefined" ? document : null);
  const win = options.win || (doc && doc.defaultView) || (typeof window !== "undefined" ? window : null);
  const getComposerAnchors = typeof options.getComposerAnchors === "function" ? options.getComposerAnchors : null;

  // Generous horizontal pad & 56px bottom skirt so particles stay 100% opaque right down
  // onto the curved top rim, and smoothly feather out ONLY when exiting the outer edges.
  const FALL_PAD_X = 96;
  const FALL_BOTTOM_SKIRT = 56;
  const DEFAULT_FALL_TOP_OFFSET = 158;
  const getRimBaseY = () => {
    const raw = config && Number(config.fallHeight);
    if (!Number.isFinite(raw)) return DEFAULT_FALL_TOP_OFFSET;
    return Math.max(80, Math.min(360, Math.round(raw)));
  };
  const getFallTopOffset = () => getRimBaseY();
  const getFallCanvasHeight = () => getRimBaseY() + FALL_BOTTOM_SKIRT;
  const SPRITE_SIZE = 112;
  const MAX_SPRITE_CACHE = 76;
  // Calm 30 FPS in idle to cut CPU/GPU/battery drain; boost to 60 FPS during active cursor repel / typing gusts
  // Users can override via config.fpsMode ("auto" | "30" | "60" | "120") and disable blur freeze via pauseOnBlur: false.
  const IDLE_FRAME_MS = 1000 / 30;
  const BOOST_FRAME_MS = 1000 / 60;
  const isBlurPaused = () => Boolean(windowBlurred && config.pauseOnBlur !== false);
  const isHostModalPaused = () => {
    const root = doc && doc.documentElement;
    if (!root || typeof root.getAttribute !== "function") return false;
    return (
      root.getAttribute("data-rudex-modal-open") === "1" ||
      root.getAttribute("data-rudex-native-modal-open") === "1" ||
      root.getAttribute("data-rudex-annotator-open") === "1" ||
      root.getAttribute("data-rudex-animating") === "1"
    );
  };
  const getTargetFrameIntervalMs = (wallNow) => {
    const mode = config.fpsMode || "auto";
    // Only Auto trades smoothness for power while the editor is busy.
    if (mode === "120") return 0;
    if (mode === "60") return BOOST_FRAME_MS;
    if (mode === "30") return IDLE_FRAME_MS;
    // Adaptively ease high-FPS canvas redraws to 30fps while actively scrolling or agent-streaming
    // (unless pointer is directly interacting with the composer), eliminating compositor & GPU contention.
    const root = doc && doc.documentElement;
    const isBusyUi = Boolean(
      root &&
      typeof root.getAttribute === "function" &&
      (root.getAttribute("data-rudex-scrolling") === "1" || root.getAttribute("data-rudex-streaming") === "1")
    );
    const pointerRecentlyMoved = pointer.active && pointer.lastMoveMs > 0 && (wallNow - pointer.lastMoveMs) < 550;
    if (mode === "auto" && isBusyUi && !pointerRecentlyMoved) return IDLE_FRAME_MS;
    return wallNow < boostUntilMs ? BOOST_FRAME_MS : IDLE_FRAME_MS;
  };
  const CORNER_TR_W = 168;
  const CORNER_TR_H = 152;
  const CORNER_BL_W = 96;
  const CORNER_BL_H = 92;
  let cornerPaintCount = 0;
  const MAX_DT_SEC = 0.065;
  const SPECIES_LIST = ["maple", "birch", "oak", "ginkgo", "aspen"];
  const REPEL_RADIUS = 88;
  const REPEL_RADIUS_COMPACT = 64;
  const RECT_REFRESH_MS = 450;
  const MODAL_CHECK_MS = 900;
  const SNOW_THEMES = SNOW_PALETTES.classic;

  const smoothstep = (e0, e1, x) => {
    if (e1 <= e0) return x >= e1 ? 1 : 0;
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  // Smooth soft feather strictly near the outer canvas edges (never dimming leaves before landing on rim!)
  const computeEdgeAlpha = (x, y, marginR, cw, ch) => {
    const pad = Math.max(2, marginR || 2);
    const rimY = getRimBaseY();
    const topFade = Math.min(54, Math.max(24, rimY * 0.28));
    const left = smoothstep(pad, pad + 52, x);
    const right = smoothstep(pad, pad + 52, cw - x);
    const top = smoothstep(pad, pad + topFade, y);
    const bottom = smoothstep(pad, pad + 26, ch - y);
    return left * right * top * bottom;
  };

  // Unified flat horizontal top-rim span shared by snowdrift AND leaf accumulation
  const getRimSpan = (m, extraPad) => {
    const w = Math.max(40, m && Number(m.w) ? m.w : 40);
    const rL = (m && Number(m.rL)) || 0;
    const rR = (m && Number(m.rR)) || 0;
    const pad = Number(extraPad) || 0;
    const minInsetL = rL <= 2 ? 1 + pad : 4 + pad;
    const minInsetR = rR <= 2 ? 1 + pad : 4 + pad;
    const insetL = Math.min(w * 0.28, Math.max(minInsetL, Math.round(rL * 0.90) + pad));
    const insetR = Math.min(w * 0.28, Math.max(minInsetR, Math.round(rR * 0.90) + pad));
    const startX = Math.min(w * 0.45, insetL);
    const endX = Math.max(startX + 20, w - insetR);
    return { startX, endX, span: Math.max(20, endX - startX) };
  };

  const isTransparentCssColor = (raw) => {
    const s = String(raw || "").trim().toLowerCase();
    if (!s || s === "transparent" || s === "none") return true;
    const mComma = /^(?:rgba|hsla)\([^,]+,[^,]+,[^,]+,\s*([0-9.]+%?)\s*\)$/.exec(s);
    if (mComma) {
      const v = mComma[1].endsWith("%") ? parseFloat(mComma[1]) / 100 : parseFloat(mComma[1]);
      return Number.isFinite(v) && v <= 0.02;
    }
    // CSS Color 4 slash alpha syntax (rgb(... / 0), hsl(... / 0), oklch(... / 0), oklab, lab, lch, hwb, color)
    const mSlash = /^[a-z0-9-]+\([^/]+\/\s*([0-9.]+%?)\s*\)$/.exec(s);
    if (mSlash) {
      const v = mSlash[1].endsWith("%") ? parseFloat(mSlash[1]) / 100 : parseFloat(mSlash[1]);
      return Number.isFinite(v) && v <= 0.02;
    }
    return false;
  };

  let config = normalizeSeasonalConfig(DEFAULT_AUTUMN_LEAVES);
  let destroyed = false;
  let active = false;
  let reducedMotion = false;
  let docHidden = Boolean(doc && doc.hidden);
  let windowBlurred = doc && typeof doc.hasFocus === "function" ? !doc.hasFocus() : false;
  let rafId = null;
  let lastFrameMs = 0;
  let nextFrameAt = 0;
  let previousInterval = 0;
  let renderedFrames = 0;
  let lastTickMs = 0;
  let simTime = 0;
  let boostUntilMs = 0;

  let resizeObserver = null;
  let intersectionObserver = null;
  let mediaQueryList = null;
  let mediaQueryHandler = null;
  let visibilityHandler = null;
  let visibilitySyncRafId = 0;
  const cancelVisibilitySyncRaf = () => {
    if (visibilitySyncRafId && win && typeof win.cancelAnimationFrame === "function") {
      try { win.cancelAnimationFrame(visibilitySyncRafId); } catch (_e) {}
    }
    visibilitySyncRafId = 0;
  };
  let windowBlurHandler = null;
  let windowFocusHandler = null;
  let modalPauseObserver = null;
  let seasonalWakeHandler = null;
  let fixedSyncHandler = null;
  let fixedScrollRafId = null;
  let fixedListenersAttached = false;
  let pointerMoveHandler = null;
  let pointerLeaveHandler = null;
  let pointerListenersAttached = false;
  let resyncTimer = null;
  let inSyncAnchors = false;

  const pointer = {
    active: false,
    clientX: 0,
    clientY: 0,
    vx: 0,
    vy: 0,
    lastClientX: 0,
    lastClientY: 0,
    lastMoveMs: 0,
  };

  // Map<Element, ComposerState>
  const targets = new Map();
  // Map<string, HTMLCanvasElement>
  const spriteCache = new Map();
  let spriteCacheKey = "";
  let cachedPalettePack = null;
  let cachedPalettePackKey = "";

  // Reusable scratch output to avoid per-call object allocations in computeRimPoint
  const rimScratch = { y: DEFAULT_FALL_TOP_OFFSET, angle: 0 };

  const nowMs = () => {
    try {
      if (win && win.performance && typeof win.performance.now === "function") {
        return win.performance.now();
      }
    } catch (_e) {}
    return Date.now();
  };

  const rand = (lo, hi) => lo + Math.random() * (hi - lo);

  const parseHexRgb = (hex) => {
    if (typeof hex !== "string") return null;
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };

  const mixRgb = (a, b, t) => [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];

  const getPalettePack = () => {
    const key = `${config.palette}:${config.isLight ? "l" : "d"}`;
    if (cachedPalettePack && cachedPalettePackKey === key) return cachedPalettePack;
    const pal = AUTUMN_PALETTES[config.palette] || AUTUMN_PALETTES.classic;
    cachedPalettePackKey = key;
    cachedPalettePack = {
      id: pal.id,
      weights: pal.weights || { maple: 0.31, birch: 0.22, oak: 0.18, ginkgo: 0.16, aspen: 0.13 },
      tone: config.isLight ? pal.light : pal.dark,
    };
    return cachedPalettePack;
  };

  const pickSpecies = (weights) => {
    const r = Math.random();
    let acc = 0;
    for (let i = 0; i < SPECIES_LIST.length; i += 1) {
      const sp = SPECIES_LIST[i];
      acc += Number(weights && weights[sp]) || 0.2;
      if (r <= acc) return sp;
    }
    return "maple";
  };

  const getDpr = () => {
    const raw = win && Number(win.devicePixelRatio);
    if (!Number.isFinite(raw) || raw <= 0) return 1;
    return Math.min(2, Math.max(1, raw));
  };

  const safeComputedStyle = (el) => {
    if (!el || !win || typeof win.getComputedStyle !== "function") return null;
    try { return win.getComputedStyle(el); } catch (_e) { return null; }
  };

  const parsePx = (raw, fallback) => {
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : fallback;
    if (typeof raw !== "string" || !raw.trim()) return fallback;
    const v = parseFloat(raw.trim());
    return Number.isFinite(v) ? v : fallback;
  };

  const zeroCanvas = (canvas) => {
    if (!canvas) return;
    try {
      canvas.width = 0;
      canvas.height = 0;
    } catch (_e) {}
  };

  const clearSpriteCache = () => {
    spriteCache.forEach((c) => zeroCanvas(c));
    spriteCache.clear();
    spriteCacheKey = "";
    cachedPalettePack = null;
    cachedPalettePackKey = "";
  };

  const drawSoftDisc = (ctx, x, y, r, color) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };

  const drawSoftEllipse = (ctx, x, y, rx, ry, rot) => {
    ctx.beginPath();
    if (typeof ctx.ellipse === "function") {
      ctx.ellipse(x, y, Math.max(0.2, rx), Math.max(0.2, ry), rot || 0, 0, Math.PI * 2);
    } else {
      ctx.save();
      ctx.translate(x, y);
      if (rot) ctx.rotate(rot);
      ctx.scale(1, Math.max(0.08, ry / Math.max(0.2, rx)));
      ctx.arc(0, 0, Math.max(0.2, rx), 0, Math.PI * 2);
      ctx.restore();
    }
    ctx.fill();
  };

  // === Botanical Leaf Silhouette & Shading (centered at 0,0, unit radius R) ===

  const drawStemUnder = (ctx, species, r, stemStyle) => {
    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = stemStyle;
    if (species === "maple") {
      ctx.lineWidth = Math.max(1.0, r * 0.072);
      ctx.beginPath();
      ctx.moveTo(0, 0.36 * r);
      ctx.bezierCurveTo(0.05 * r, 0.62 * r, 0.02 * r, 0.80 * r, -0.05 * r, 0.99 * r);
      ctx.stroke();
      ctx.fillStyle = stemStyle;
      ctx.beginPath();
      ctx.arc(-0.05 * r, 0.99 * r, Math.max(0.7, r * 0.045), 0, Math.PI * 2);
      ctx.fill();
    } else if (species === "oak") {
      ctx.lineWidth = Math.max(1.05, r * 0.082);
      ctx.beginPath();
      ctx.moveTo(0, 0.54 * r);
      ctx.quadraticCurveTo(0.04 * r, 0.78 * r, -0.03 * r, 0.98 * r);
      ctx.stroke();
    } else if (species === "birch") {
      ctx.lineWidth = Math.max(0.85, r * 0.060);
      ctx.beginPath();
      ctx.moveTo(0, 0.52 * r);
      ctx.quadraticCurveTo(-0.05 * r, 0.76 * r, 0.05 * r, 0.98 * r);
      ctx.stroke();
    } else if (species === "ginkgo") {
      ctx.lineWidth = Math.max(0.85, r * 0.062);
      ctx.beginPath();
      ctx.moveTo(0, 0.28 * r);
      ctx.bezierCurveTo(0.06 * r, 0.58 * r, 0.04 * r, 0.78 * r, -0.06 * r, 0.99 * r);
      ctx.stroke();
    } else {
      // Aspen — slender curved petiole
      ctx.lineWidth = Math.max(0.75, r * 0.054);
      ctx.beginPath();
      ctx.moveTo(0, 0.44 * r);
      ctx.bezierCurveTo(-0.06 * r, 0.68 * r, 0.05 * r, 0.84 * r, -0.02 * r, 0.99 * r);
      ctx.stroke();
    }
    ctx.restore();
  };

  // Sculpted 5-lobed sugar/red maple with sweeping concave sinuses & subtle organic asymmetry
  const traceMaplePath = (ctx, r) => {
    ctx.beginPath();
    ctx.moveTo(0, 0.40 * r);
    // Right basal lobe
    ctx.quadraticCurveTo(0.14 * r, 0.46 * r, 0.23 * r, 0.56 * r);
    ctx.quadraticCurveTo(0.28 * r, 0.47 * r, 0.46 * r, 0.45 * r);
    ctx.quadraticCurveTo(0.37 * r, 0.34 * r, 0.33 * r, 0.27 * r);
    // Sweeping right lower sinus -> lateral acuminate lobe
    ctx.bezierCurveTo(0.42 * r, 0.19 * r, 0.54 * r, 0.22 * r, 0.67 * r, 0.25 * r);
    ctx.quadraticCurveTo(0.60 * r, 0.14 * r, 0.59 * r, 0.08 * r);
    ctx.quadraticCurveTo(0.76 * r, 0.04 * r, 0.95 * r, -0.04 * r);
    ctx.quadraticCurveTo(0.78 * r, -0.11 * r, 0.68 * r, -0.17 * r);
    ctx.quadraticCurveTo(0.74 * r, -0.25 * r, 0.77 * r, -0.34 * r);
    ctx.quadraticCurveTo(0.62 * r, -0.27 * r, 0.48 * r, -0.27 * r);
    // Deep upper right U-sinus -> apical crown lobe
    ctx.bezierCurveTo(0.32 * r, -0.24 * r, 0.24 * r, -0.31 * r, 0.27 * r, -0.45 * r);
    ctx.quadraticCurveTo(0.36 * r, -0.50 * r, 0.44 * r, -0.57 * r);
    ctx.quadraticCurveTo(0.31 * r, -0.57 * r, 0.21 * r, -0.61 * r);
    ctx.quadraticCurveTo(0.24 * r, -0.69 * r, 0.24 * r, -0.77 * r);
    ctx.quadraticCurveTo(0.15 * r, -0.75 * r, 0.09 * r, -0.78 * r);
    ctx.quadraticCurveTo(0.05 * r, -0.87 * r, 0.01 * r, -0.97 * r);
    // Left side (delicate natural asymmetry)
    ctx.quadraticCurveTo(-0.05 * r, -0.86 * r, -0.09 * r, -0.77 * r);
    ctx.quadraticCurveTo(-0.16 * r, -0.74 * r, -0.23 * r, -0.75 * r);
    ctx.quadraticCurveTo(-0.22 * r, -0.67 * r, -0.20 * r, -0.60 * r);
    ctx.quadraticCurveTo(-0.32 * r, -0.57 * r, -0.42 * r, -0.55 * r);
    ctx.quadraticCurveTo(-0.34 * r, -0.49 * r, -0.26 * r, -0.43 * r);
    ctx.bezierCurveTo(-0.24 * r, -0.30 * r, -0.33 * r, -0.24 * r, -0.47 * r, -0.28 * r);
    ctx.quadraticCurveTo(-0.61 * r, -0.28 * r, -0.75 * r, -0.32 * r);
    ctx.quadraticCurveTo(-0.71 * r, -0.23 * r, -0.67 * r, -0.16 * r);
    ctx.quadraticCurveTo(-0.79 * r, -0.10 * r, -0.93 * r, -0.01 * r);
    ctx.quadraticCurveTo(-0.74 * r, 0.05 * r, -0.58 * r, 0.09 * r);
    ctx.quadraticCurveTo(-0.59 * r, 0.16 * r, -0.64 * r, 0.26 * r);
    ctx.bezierCurveTo(-0.51 * r, 0.22 * r, -0.40 * r, 0.20 * r, -0.32 * r, 0.28 * r);
    ctx.quadraticCurveTo(-0.37 * r, 0.35 * r, -0.45 * r, 0.44 * r);
    ctx.quadraticCurveTo(-0.27 * r, 0.47 * r, -0.22 * r, 0.55 * r);
    ctx.quadraticCurveTo(-0.12 * r, 0.45 * r, 0, 0.40 * r);
    ctx.closePath();
  };

  const drawMapleVeins = (ctx, r, lightCol, darkCol) => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const drawPrimary = (ox, oy, col, lwMul) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(0.55, r * 0.044 * lwMul);
      ctx.beginPath();
      ctx.moveTo(ox, 0.36 * r + oy);
      ctx.quadraticCurveTo(0.01 * r + ox, -0.22 * r + oy, 0.005 * r + ox, -0.82 * r + oy);
      ctx.moveTo(ox, 0.30 * r + oy);
      ctx.quadraticCurveTo(0.34 * r + ox, 0.12 * r + oy, 0.80 * r + ox, -0.04 * r + oy);
      ctx.moveTo(ox, 0.30 * r + oy);
      ctx.quadraticCurveTo(-0.34 * r + ox, 0.13 * r + oy, -0.78 * r + ox, -0.01 * r + oy);
      ctx.moveTo(ox, 0.34 * r + oy);
      ctx.quadraticCurveTo(0.18 * r + ox, 0.37 * r + oy, 0.37 * r + ox, 0.43 * r + oy);
      ctx.moveTo(ox, 0.34 * r + oy);
      ctx.quadraticCurveTo(-0.18 * r + ox, 0.37 * r + oy, -0.36 * r + ox, 0.42 * r + oy);
      ctx.stroke();
    };
    if (darkCol) drawPrimary(r * 0.014, r * 0.016, darkCol, 1.15);
    drawPrimary(0, 0, lightCol, 1.0);

    // Delicate secondary branching veins
    ctx.strokeStyle = lightCol;
    ctx.lineWidth = Math.max(0.36, r * 0.024);
    ctx.beginPath();
    ctx.moveTo(0, -0.14 * r); ctx.quadraticCurveTo(0.12 * r, -0.28 * r, 0.22 * r, -0.37 * r);
    ctx.moveTo(0, -0.14 * r); ctx.quadraticCurveTo(-0.12 * r, -0.28 * r, -0.21 * r, -0.36 * r);
    ctx.moveTo(0, -0.36 * r); ctx.quadraticCurveTo(0.14 * r, -0.46 * r, 0.32 * r, -0.54 * r);
    ctx.moveTo(0, -0.36 * r); ctx.quadraticCurveTo(-0.14 * r, -0.45 * r, -0.31 * r, -0.52 * r);
    ctx.moveTo(0, -0.58 * r); ctx.lineTo(0.16 * r, -0.71 * r);
    ctx.moveTo(0, -0.58 * r); ctx.lineTo(-0.16 * r, -0.69 * r);
    ctx.moveTo(0.38 * r, 0.12 * r); ctx.quadraticCurveTo(0.50 * r, -0.06 * r, 0.65 * r, -0.24 * r);
    ctx.moveTo(-0.38 * r, 0.13 * r); ctx.quadraticCurveTo(-0.49 * r, -0.04 * r, -0.63 * r, -0.23 * r);
    ctx.moveTo(0.32 * r, 0.16 * r); ctx.lineTo(0.55 * r, 0.21 * r);
    ctx.moveTo(-0.32 * r, 0.16 * r); ctx.lineTo(-0.54 * r, 0.22 * r);
    ctx.stroke();
  };

  // Classic oak with undulating alternating scalloped rounded lobes
  const traceOakPath = (ctx, r) => {
    ctx.beginPath();
    ctx.moveTo(0, 0.59 * r);
    ctx.bezierCurveTo(0.19 * r, 0.56 * r, 0.39 * r, 0.47 * r, 0.37 * r, 0.33 * r);
    ctx.bezierCurveTo(0.36 * r, 0.23 * r, 0.18 * r, 0.25 * r, 0.20 * r, 0.15 * r);
    ctx.bezierCurveTo(0.23 * r, 0.03 * r, 0.60 * r, 0.11 * r, 0.60 * r, -0.06 * r);
    ctx.bezierCurveTo(0.60 * r, -0.21 * r, 0.24 * r, -0.13 * r, 0.24 * r, -0.26 * r);
    ctx.bezierCurveTo(0.25 * r, -0.38 * r, 0.57 * r, -0.36 * r, 0.53 * r, -0.54 * r);
    ctx.bezierCurveTo(0.49 * r, -0.67 * r, 0.22 * r, -0.56 * r, 0.20 * r, -0.69 * r);
    ctx.bezierCurveTo(0.22 * r, -0.82 * r, 0.13 * r, -0.96 * r, 0.01 * r, -0.96 * r);
    ctx.bezierCurveTo(-0.11 * r, -0.96 * r, -0.20 * r, -0.84 * r, -0.19 * r, -0.71 * r);
    ctx.bezierCurveTo(-0.21 * r, -0.59 * r, -0.47 * r, -0.69 * r, -0.52 * r, -0.56 * r);
    ctx.bezierCurveTo(-0.56 * r, -0.40 * r, -0.25 * r, -0.40 * r, -0.24 * r, -0.28 * r);
    ctx.bezierCurveTo(-0.23 * r, -0.16 * r, -0.59 * r, -0.23 * r, -0.59 * r, -0.08 * r);
    ctx.bezierCurveTo(-0.59 * r, 0.08 * r, -0.24 * r, 0.04 * r, -0.21 * r, 0.15 * r);
    ctx.bezierCurveTo(-0.18 * r, 0.25 * r, -0.35 * r, 0.24 * r, -0.36 * r, 0.35 * r);
    ctx.bezierCurveTo(-0.37 * r, 0.49 * r, -0.18 * r, 0.56 * r, 0, 0.59 * r);
    ctx.closePath();
  };

  const drawOakVeins = (ctx, r, lightCol, darkCol) => {
    ctx.lineCap = "round";
    if (darkCol) {
      ctx.strokeStyle = darkCol;
      ctx.lineWidth = Math.max(0.65, r * 0.052);
      ctx.beginPath();
      ctx.moveTo(r * 0.014, 0.55 * r);
      ctx.quadraticCurveTo(0.03 * r, -0.18 * r, 0.015 * r, -0.83 * r);
      ctx.stroke();
    }
    ctx.strokeStyle = lightCol;
    ctx.lineWidth = Math.max(0.55, r * 0.044);
    ctx.beginPath();
    ctx.moveTo(0, 0.54 * r);
    ctx.quadraticCurveTo(0.018 * r, -0.18 * r, 0.005 * r, -0.84 * r);
    ctx.stroke();

    ctx.lineWidth = Math.max(0.36, r * 0.028);
    ctx.beginPath();
    ctx.moveTo(0, 0.42 * r); ctx.quadraticCurveTo(0.16 * r, 0.40 * r, 0.30 * r, 0.34 * r);
    ctx.moveTo(0, 0.41 * r); ctx.quadraticCurveTo(-0.15 * r, 0.39 * r, -0.29 * r, 0.35 * r);
    ctx.moveTo(0.01 * r, 0.12 * r); ctx.quadraticCurveTo(0.25 * r, 0.04 * r, 0.50 * r, -0.06 * r);
    ctx.moveTo(0.01 * r, 0.10 * r); ctx.quadraticCurveTo(-0.24 * r, 0.02 * r, -0.49 * r, -0.08 * r);
    ctx.moveTo(0.01 * r, -0.25 * r); ctx.quadraticCurveTo(0.22 * r, -0.37 * r, 0.44 * r, -0.52 * r);
    ctx.moveTo(0.01 * r, -0.28 * r); ctx.quadraticCurveTo(-0.22 * r, -0.40 * r, -0.43 * r, -0.54 * r);
    ctx.moveTo(0.01 * r, -0.58 * r); ctx.lineTo(0.14 * r, -0.74 * r);
    ctx.moveTo(0.01 * r, -0.60 * r); ctx.lineTo(-0.13 * r, -0.75 * r);
    ctx.stroke();
  };

  // Finely serrated ovate-deltoid birch silhouette
  const traceBirchPath = (ctx, r) => {
    const rightTeeth = [
      [0.24, 0.56], [0.28, 0.49],
      [0.44, 0.46], [0.46, 0.37],
      [0.57, 0.28], [0.55, 0.18],
      [0.62, 0.06], [0.56, -0.04],
      [0.58, -0.18], [0.49, -0.26],
      [0.48, -0.39], [0.38, -0.46],
      [0.34, -0.58], [0.24, -0.64],
      [0.19, -0.75], [0.10, -0.81],
    ];
    ctx.beginPath();
    ctx.moveTo(0, 0.54 * r);
    for (let i = 0; i < rightTeeth.length; i += 2) {
      const tip = rightTeeth[i];
      const dip = rightTeeth[i + 1];
      ctx.quadraticCurveTo(tip[0] * r, (tip[1] + 0.03) * r, tip[0] * r, tip[1] * r);
      ctx.lineTo(dip[0] * r, dip[1] * r);
    }
    ctx.quadraticCurveTo(0.05 * r, -0.89 * r, 0.02 * r, -0.97 * r);
    ctx.quadraticCurveTo(-0.05 * r, -0.89 * r, -0.10 * r, -0.81 * r);
    for (let i = rightTeeth.length - 2; i >= 0; i -= 2) {
      const tip = rightTeeth[i];
      const dip = rightTeeth[i + 1];
      ctx.lineTo(-tip[0] * 0.98 * r, (tip[1] + 0.01) * r);
      if (i > 0) {
        const prevDip = rightTeeth[i - 1];
        ctx.quadraticCurveTo(-prevDip[0] * 0.98 * r, (prevDip[1] - 0.01) * r, -prevDip[0] * 0.98 * r, prevDip[1] * r);
      } else {
        ctx.quadraticCurveTo(-dip[0] * 0.45 * r, 0.56 * r, 0, 0.54 * r);
      }
    }
    ctx.closePath();
  };

  const drawBirchVeins = (ctx, r, lightCol, darkCol) => {
    ctx.lineCap = "round";
    if (darkCol) {
      ctx.strokeStyle = darkCol;
      ctx.lineWidth = Math.max(0.6, r * 0.048);
      ctx.beginPath();
      ctx.moveTo(r * 0.012, 0.50 * r);
      ctx.quadraticCurveTo(-0.01 * r, -0.18 * r, 0.02 * r, -0.83 * r);
      ctx.stroke();
    }
    ctx.strokeStyle = lightCol;
    ctx.lineWidth = Math.max(0.5, r * 0.040);
    ctx.beginPath();
    ctx.moveTo(0, 0.50 * r);
    ctx.quadraticCurveTo(-0.015 * r, -0.18 * r, 0.01 * r, -0.85 * r);
    ctx.stroke();

    ctx.lineWidth = Math.max(0.32, r * 0.024);
    ctx.beginPath();
    const rows = [
      [0.36, 0.41, 0.24],
      [0.18, 0.52, 0.04],
      [-0.02, 0.50, -0.18],
      [-0.22, 0.42, -0.39],
      [-0.42, 0.30, -0.58],
      [-0.60, 0.16, -0.74],
    ];
    for (let i = 0; i < rows.length; i += 1) {
      const y0 = rows[i][0] * r;
      const x1 = rows[i][1] * r;
      const y1 = rows[i][2] * r;
      ctx.moveTo(0, y0); ctx.quadraticCurveTo(x1 * 0.52, (y0 + y1) * 0.5 + 0.02 * r, x1, y1);
      ctx.moveTo(0, y0 - 0.02 * r); ctx.quadraticCurveTo(-x1 * 0.52, (y0 + y1) * 0.5, -x1 * 0.96, y1 + 0.01 * r);
    }
    ctx.stroke();
  };

  // Poetic Japanese ginkgo fan with scalloped wavy margin & iconic central cleft
  const traceGinkgoPath = (ctx, r) => {
    ctx.beginPath();
    ctx.moveTo(0, 0.32 * r);
    ctx.bezierCurveTo(0.30 * r, 0.16 * r, 0.64 * r, -0.04 * r, 0.88 * r, -0.28 * r);
    ctx.bezierCurveTo(0.86 * r, -0.44 * r, 0.78 * r, -0.58 * r, 0.65 * r, -0.66 * r);
    ctx.quadraticCurveTo(0.56 * r, -0.68 * r, 0.48 * r, -0.77 * r);
    ctx.quadraticCurveTo(0.34 * r, -0.86 * r, 0.22 * r, -0.82 * r);
    ctx.quadraticCurveTo(0.14 * r, -0.87 * r, 0.07 * r, -0.81 * r);
    // Iconic cleft notch
    ctx.quadraticCurveTo(0.02 * r, -0.56 * r, 0, -0.39 * r);
    ctx.quadraticCurveTo(-0.02 * r, -0.56 * r, -0.07 * r, -0.82 * r);
    ctx.quadraticCurveTo(-0.16 * r, -0.87 * r, -0.25 * r, -0.82 * r);
    ctx.quadraticCurveTo(-0.38 * r, -0.86 * r, -0.50 * r, -0.76 * r);
    ctx.quadraticCurveTo(-0.60 * r, -0.68 * r, -0.69 * r, -0.64 * r);
    ctx.bezierCurveTo(-0.80 * r, -0.54 * r, -0.87 * r, -0.40 * r, -0.88 * r, -0.26 * r);
    ctx.bezierCurveTo(-0.62 * r, -0.02 * r, -0.28 * r, 0.16 * r, 0, 0.32 * r);
    ctx.closePath();
  };

  const drawGinkgoVeins = (ctx, r, lightCol, darkCol) => {
    ctx.lineCap = "round";
    if (darkCol) {
      ctx.strokeStyle = darkCol;
      ctx.lineWidth = Math.max(0.35, r * 0.026);
      ctx.beginPath();
      ctx.moveTo(0, 0.28 * r); ctx.quadraticCurveTo(0.28 * r, -0.06 * r, 0.64 * r, -0.44 * r);
      ctx.moveTo(0, 0.28 * r); ctx.quadraticCurveTo(-0.28 * r, -0.06 * r, -0.64 * r, -0.44 * r);
      ctx.stroke();
    }
    ctx.strokeStyle = lightCol;
    ctx.lineWidth = Math.max(0.32, r * 0.023);
    ctx.beginPath();
    const ribs = [-0.74, -0.58, -0.42, -0.27, -0.14, 0.14, 0.27, 0.42, 0.58, 0.74];
    for (let i = 0; i < ribs.length; i += 1) {
      const rx = ribs[i];
      const ry = -0.76 + Math.abs(rx) * 0.58;
      ctx.moveTo(0, 0.27 * r);
      ctx.quadraticCurveTo(rx * 0.46 * r, -0.14 * r, rx * 0.96 * r, ry * r);
    }
    ctx.stroke();
  };

  // Delicate trembling aspen / linden rounded-heart leaf
  const traceAspenPath = (ctx, r) => {
    ctx.beginPath();
    ctx.moveTo(0, 0.46 * r);
    ctx.bezierCurveTo(0.22 * r, 0.56 * r, 0.52 * r, 0.46 * r, 0.64 * r, 0.20 * r);
    ctx.bezierCurveTo(0.74 * r, -0.06 * r, 0.62 * r, -0.40 * r, 0.36 * r, -0.59 * r);
    ctx.bezierCurveTo(0.20 * r, -0.71 * r, 0.08 * r, -0.80 * r, 0.03 * r, -0.94 * r);
    ctx.bezierCurveTo(-0.04 * r, -0.80 * r, -0.18 * r, -0.70 * r, -0.35 * r, -0.58 * r);
    ctx.bezierCurveTo(-0.62 * r, -0.38 * r, -0.72 * r, -0.05 * r, -0.62 * r, 0.21 * r);
    ctx.bezierCurveTo(-0.50 * r, 0.47 * r, -0.21 * r, 0.56 * r, 0, 0.46 * r);
    ctx.closePath();
  };

  const drawAspenVeins = (ctx, r, lightCol, darkCol) => {
    ctx.lineCap = "round";
    if (darkCol) {
      ctx.strokeStyle = darkCol;
      ctx.lineWidth = Math.max(0.55, r * 0.042);
      ctx.beginPath();
      ctx.moveTo(r * 0.012, 0.44 * r);
      ctx.quadraticCurveTo(0.02 * r, -0.18 * r, 0.03 * r, -0.78 * r);
      ctx.stroke();
    }
    ctx.strokeStyle = lightCol;
    ctx.lineWidth = Math.max(0.45, r * 0.035);
    ctx.beginPath();
    ctx.moveTo(0, 0.44 * r);
    ctx.quadraticCurveTo(0.01 * r, -0.18 * r, 0.02 * r, -0.80 * r);
    ctx.stroke();

    ctx.lineWidth = Math.max(0.32, r * 0.022);
    ctx.beginPath();
    ctx.moveTo(0, 0.34 * r); ctx.quadraticCurveTo(0.28 * r, 0.24 * r, 0.48 * r, 0.02 * r);
    ctx.moveTo(0, 0.34 * r); ctx.quadraticCurveTo(-0.28 * r, 0.24 * r, -0.47 * r, 0.04 * r);
    ctx.moveTo(0.01 * r, 0.06 * r); ctx.quadraticCurveTo(0.24 * r, -0.06 * r, 0.44 * r, -0.30 * r);
    ctx.moveTo(0.01 * r, 0.04 * r); ctx.quadraticCurveTo(-0.24 * r, -0.08 * r, -0.43 * r, -0.30 * r);
    ctx.moveTo(0.01 * r, -0.24 * r); ctx.quadraticCurveTo(0.16 * r, -0.36 * r, 0.28 * r, -0.52 * r);
    ctx.moveTo(0.01 * r, -0.26 * r); ctx.quadraticCurveTo(-0.16 * r, -0.38 * r, -0.27 * r, -0.52 * r);
    ctx.stroke();
  };

  const traceSpeciesPath = (ctx, species, r) => {
    if (species === "maple") traceMaplePath(ctx, r);
    else if (species === "oak") traceOakPath(ctx, r);
    else if (species === "birch") traceBirchPath(ctx, r);
    else if (species === "ginkgo") traceGinkgoPath(ctx, r);
    else traceAspenPath(ctx, r);
  };

  const drawSpeciesVeins = (ctx, species, r, lightCol, darkCol) => {
    if (species === "maple") drawMapleVeins(ctx, r, lightCol, darkCol);
    else if (species === "oak") drawOakVeins(ctx, r, lightCol, darkCol);
    else if (species === "birch") drawBirchVeins(ctx, r, lightCol, darkCol);
    else if (species === "ginkgo") drawGinkgoVeins(ctx, r, lightCol, darkCol);
    else drawAspenVeins(ctx, r, lightCol, darkCol);
  };

  const paintLeafToContext = (ctx, species, stop, radius, isBack, seedIdx) => {
    if (!ctx) return;
    const stemCol = isBack ? stop.underside : stop.tip;
    // 1. Petiole stem tucked behind the leaf base socket
    drawStemUnder(ctx, species, radius, stemCol);

    // 2. Main silhouette & rich directional botanical gradient
    traceSpeciesPath(ctx, species, radius);
    if (typeof ctx.createLinearGradient === "function") {
      const grad = ctx.createLinearGradient(-radius * 0.52, radius * 0.58, radius * 0.42, -radius * 0.94);
      if (isBack) {
        grad.addColorStop(0, stop.underside);
        grad.addColorStop(0.50, stop.tip);
        grad.addColorStop(1, stop.underside);
      } else {
        grad.addColorStop(0, stop.highlight);
        grad.addColorStop(0.46, stop.fill);
        grad.addColorStop(1, stop.tip);
      }
      ctx.fillStyle = grad;
    } else {
      ctx.fillStyle = isBack ? stop.underside : stop.fill;
    }
    ctx.fill();

    // 3. Clipped internal 3D V-dihedral fold shading, warm subsurface glow & subtle russet mottling
    if (typeof ctx.clip === "function") {
      ctx.save();
      traceSpeciesPath(ctx, species, radius);
      ctx.clip();

      if (!isBack && typeof ctx.createRadialGradient === "function") {
        // Warm sunlit subsurface translucency near base-center
        const sg = ctx.createRadialGradient(-radius * 0.14, radius * 0.18, radius * 0.04, 0, -radius * 0.06, radius * 0.78);
        sg.addColorStop(0, "rgba(255, 238, 186, 0.24)");
        sg.addColorStop(0.55, "rgba(255, 210, 140, 0.06)");
        sg.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = sg;
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      }

      // Left-vs-right midrib V-fold shading for authentic 3D depth
      if (typeof ctx.createLinearGradient === "function") {
        const fg = ctx.createLinearGradient(-radius * 0.75, 0, radius * 0.75, 0);
        if (isBack) {
          fg.addColorStop(0, "rgba(0, 0, 0, 0.14)");
          fg.addColorStop(0.49, "rgba(0, 0, 0, 0.03)");
          fg.addColorStop(0.51, "rgba(255, 238, 214, 0.06)");
          fg.addColorStop(1, "rgba(0, 0, 0, 0.10)");
        } else {
          fg.addColorStop(0, "rgba(255, 246, 218, 0.13)");
          fg.addColorStop(0.48, "rgba(255, 244, 214, 0.03)");
          fg.addColorStop(0.52, "rgba(24, 6, 2, 0.14)");
          fg.addColorStop(1, "rgba(24, 6, 2, 0.05)");
        }
        ctx.fillStyle = fg;
        ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      }

      // Deterministic subtle autumn mottling / aged edge freckles
      if (!isBack && stop.spot && typeof ctx.createRadialGradient === "function") {
        const s = (seedIdx || 0) * 1.7 + species.charCodeAt(0) * 0.31;
        for (let k = 0; k < 3; k += 1) {
          const sx = Math.sin(s + k * 2.4) * radius * 0.42;
          const sy = (-0.42 + Math.cos(s * 1.3 + k * 1.9) * 0.34) * radius;
          const sr = radius * (0.18 + 0.08 * (k % 2));
          const mg = ctx.createRadialGradient(sx, sy, 0, sx, sy, sr);
          mg.addColorStop(0, stop.spot);
          mg.addColorStop(1, "rgba(0, 0, 0, 0)");
          ctx.fillStyle = mg;
          ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
        }
      }
      ctx.restore();
    }

    // 4. Crisp sunlit rim stroke
    traceSpeciesPath(ctx, species, radius);
    ctx.strokeStyle = isBack ? "rgba(0, 0, 0, 0.18)" : stop.rim;
    ctx.lineWidth = Math.max(0.48, radius * 0.038);
    ctx.stroke();

    // 5. Dual-stroke botanical veins (subtle shadow crease + luminous vein ridge)
    const veinCol = isBack ? "rgba(255, 234, 208, 0.24)" : stop.vein;
    const veinDark = isBack ? "rgba(0, 0, 0, 0.18)" : (stop.veinDark || "");
    drawSpeciesVeins(ctx, species, radius, veinCol, veinDark);
  };

  const getLeafSprite = (species, colorIdx, isBack, palPack) => {
    const scopeKey = `${palPack.id}:${config.isLight ? "l" : "d"}`;
    if (spriteCacheKey !== scopeKey) {
      clearSpriteCache();
      spriteCacheKey = scopeKey;
    }
    const key = `${species}:${colorIdx}:${isBack ? "b" : "f"}`;
    const cached = spriteCache.get(key);
    if (cached) return cached;

    if (!doc || typeof doc.createElement !== "function") return null;
    try {
      const off = doc.createElement("canvas");
      if (!off || typeof off.getContext !== "function") return null;
      off.width = SPRITE_SIZE;
      off.height = SPRITE_SIZE;
      const octx = off.getContext("2d");
      if (!octx) return null;
      octx.save();
      octx.translate(SPRITE_SIZE * 0.5, SPRITE_SIZE * 0.5);
      const stops = palPack.tone.leaves;
      const stop = stops[colorIdx % stops.length];
      paintLeafToContext(octx, species, stop, SPRITE_SIZE * 0.44, isBack, colorIdx);
      octx.restore();
      if (spriteCache.size >= MAX_SPRITE_CACHE) {
        const firstKey = spriteCache.keys().next().value;
        if (firstKey !== undefined) {
          zeroCanvas(spriteCache.get(firstKey));
          spriteCache.delete(firstKey);
        }
      }
      spriteCache.set(key, off);
      return off;
    } catch (_e) {
      return null;
    }
  };

  // Single save/restore fast leaf draw with optional 3D curl skew
  const drawLeafAt = (ctx, x, y, species, colorIdx, sizePx, roll, pitchScaleY, skewX, isBack, alpha, palPack) => {
    if (!ctx || alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(x, y);
    ctx.rotate(roll);
    if (skewX && typeof ctx.transform === "function") {
      ctx.transform(1, 0, skewX, pitchScaleY, 0, 0);
    } else {
      ctx.scale(1, pitchScaleY);
    }
    const sprite = getLeafSprite(species, colorIdx, isBack, palPack);
    if (sprite && typeof ctx.drawImage === "function") {
      const d = sizePx * 2.22;
      ctx.drawImage(sprite, -d * 0.5, -d * 0.5, d, d);
    } else {
      const stops = palPack.tone.leaves;
      const stop = stops[colorIdx % stops.length];
      paintLeafToContext(ctx, species, stop, sizePx, isBack, colorIdx);
    }
    ctx.restore();
  };

  // === Winter Snowflake Drawing (3-tier bokeh + 4 distinct crystalline morphologies) ===

  const getSnowTheme = () => {
    const pal = SNOW_PALETTES[config.palette] || SNOW_THEMES;
    return config.isLight ? pal.light : pal.dark;
  };

  const drawDiamondStar = (ctx, x, y, r, color, alpha) => {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -r * 1.45);
    ctx.quadraticCurveTo(r * 0.16, -r * 0.16, r * 1.45, 0);
    ctx.quadraticCurveTo(r * 0.16, r * 0.16, 0, r * 1.45);
    ctx.quadraticCurveTo(-r * 0.16, r * 0.16, -r * 1.45, 0);
    ctx.quadraticCurveTo(-r * 0.16, -r * 0.16, 0, -r * 1.45);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const drawSnowCrystal = (ctx, r, style, variant, strokeBoost) => {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const sw = typeof strokeBoost === "number" && strokeBoost > 0 ? strokeBoost : 1;

    // Delicate icy outer halo (softens sub-pixel edges against pure black OLED themes)
    if (typeof ctx.createRadialGradient === "function") {
      const hg = ctx.createRadialGradient(0, 0, r * 0.06, 0, 0, r * 0.98);
      hg.addColorStop(0, style.glow);
      hg.addColorStop(0.55, style.plate || "rgba(210, 236, 255, 0.10)");
      hg.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.98, 0, Math.PI * 2);
      ctx.fill();
    }

    const v = variant % 4;
    ctx.strokeStyle = style.stroke;

    if (v === 1) {
      // Variant 1: Ornate faceted hexagonal stellar plate
      if (style.plate) {
        ctx.fillStyle = style.plate;
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) {
          const a = (i * Math.PI) / 3;
          const px = Math.cos(a) * r * 0.56;
          const py = Math.sin(a) * r * 0.56;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
      ctx.lineWidth = Math.max(0.65, r * 0.062) * sw;
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (i * Math.PI) / 3;
        const hx = Math.cos(a) * r * 0.56;
        const hy = Math.sin(a) * r * 0.56;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.stroke();

      ctx.lineWidth = Math.max(0.55, r * 0.072) * sw;
      ctx.beginPath();
      for (let arm = 0; arm < 6; arm += 1) {
        const a = (arm * Math.PI) / 3;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.moveTo(0, 0);
        ctx.lineTo(ca * r * 0.92, sa * r * 0.92);
        // Inner broad chevron facets
        const p1x = ca * r * 0.34;
        const p1y = sa * r * 0.34;
        ctx.moveTo(p1x, p1y);
        ctx.lineTo(p1x + Math.cos(a + 0.58) * r * 0.22, p1y + Math.sin(a + 0.58) * r * 0.22);
        ctx.moveTo(p1x, p1y);
        ctx.lineTo(p1x + Math.cos(a - 0.58) * r * 0.22, p1y + Math.sin(a - 0.58) * r * 0.22);
        // Crown tip ticks
        const p2x = ca * r * 0.72;
        const p2y = sa * r * 0.72;
        ctx.moveTo(p2x, p2y);
        ctx.lineTo(p2x + Math.cos(a + 0.62) * r * 0.18, p2y + Math.sin(a + 0.62) * r * 0.18);
        ctx.moveTo(p2x, p2y);
        ctx.lineTo(p2x + Math.cos(a - 0.62) * r * 0.18, p2y + Math.sin(a - 0.62) * r * 0.18);
      }
      ctx.stroke();
    } else if (v === 2) {
      // Variant 2: Fernlike broad dendrite with 3 barb tiers & diamond tip caps
      ctx.lineWidth = Math.max(0.65, r * 0.068) * sw;
      ctx.beginPath();
      for (let arm = 0; arm < 6; arm += 1) {
        const a = (arm * Math.PI) / 3;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.moveTo(0, 0);
        ctx.lineTo(ca * r * 0.90, sa * r * 0.90);
        const tiers = [[0.28, 0.20], [0.50, 0.31], [0.72, 0.18]];
        for (let t = 0; t < tiers.length; t += 1) {
          const px = ca * r * tiers[t][0];
          const py = sa * r * tiers[t][0];
          const bl = r * tiers[t][1];
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(a + 0.56) * bl, py + Math.sin(a + 0.56) * bl);
          ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(a - 0.56) * bl, py + Math.sin(a - 0.56) * bl);
        }
      }
      ctx.stroke();
      // Tiny diamond tip caps
      ctx.fillStyle = style.core;
      for (let arm = 0; arm < 6; arm += 1) {
        const a = (arm * Math.PI) / 3;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.90, Math.sin(a) * r * 0.90, Math.max(0.75, r * 0.056) * Math.min(1.25, sw), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (v === 3) {
      // Variant 3: Double-ring frost rosette with alternating long/short 12-fold needles
      ctx.lineWidth = Math.max(0.6, r * 0.066) * sw;
      ctx.beginPath();
      for (let arm = 0; arm < 6; arm += 1) {
        const a = (arm * Math.PI) / 3;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.moveTo(0, 0);
        ctx.lineTo(ca * r * 0.92, sa * r * 0.92);
        const p1x = ca * r * 0.56;
        const p1y = sa * r * 0.56;
        ctx.moveTo(p1x, p1y);
        ctx.lineTo(p1x + Math.cos(a + 0.62) * r * 0.24, p1y + Math.sin(a + 0.62) * r * 0.24);
        ctx.moveTo(p1x, p1y);
        ctx.lineTo(p1x + Math.cos(a - 0.62) * r * 0.24, p1y + Math.sin(a - 0.62) * r * 0.24);
        // Alternating secondary short needle
        const sa2 = a + Math.PI / 6;
        ctx.moveTo(Math.cos(sa2) * r * 0.24, Math.sin(sa2) * r * 0.24);
        ctx.lineTo(Math.cos(sa2) * r * 0.52, Math.sin(sa2) * r * 0.52);
      }
      ctx.stroke();
      ctx.lineWidth = Math.max(0.45, r * 0.045) * sw;
      for (const ringR of [0.24, 0.42]) {
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) {
          const a = (i * Math.PI) / 3;
          const hx = Math.cos(a) * r * ringR;
          const hy = Math.sin(a) * r * ringR;
          if (i === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
        ctx.stroke();
      }
    } else {
      // Variant 0: Classic intricate stellar dendrite with tertiary micro-twigs & hex core
      ctx.lineWidth = Math.max(0.7, r * 0.078) * sw;
      ctx.beginPath();
      for (let arm = 0; arm < 6; arm += 1) {
        const a = (arm * Math.PI) / 3;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        ctx.moveTo(0, 0);
        ctx.lineTo(ca * r * 0.93, sa * r * 0.93);
        const p1x = ca * r * 0.39;
        const p1y = sa * r * 0.39;
        const b1 = r * 0.29;
        ctx.moveTo(p1x, p1y);
        ctx.lineTo(p1x + Math.cos(a + 0.60) * b1, p1y + Math.sin(a + 0.60) * b1);
        ctx.moveTo(p1x, p1y);
        ctx.lineTo(p1x + Math.cos(a - 0.60) * b1, p1y + Math.sin(a - 0.60) * b1);
        const p2x = ca * r * 0.68;
        const p2y = sa * r * 0.68;
        const b2 = r * 0.21;
        ctx.moveTo(p2x, p2y);
        ctx.lineTo(p2x + Math.cos(a + 0.60) * b2, p2y + Math.sin(a + 0.60) * b2);
        ctx.moveTo(p2x, p2y);
        ctx.lineTo(p2x + Math.cos(a - 0.60) * b2, p2y + Math.sin(a - 0.60) * b2);
      }
      ctx.stroke();

      // Delicate tertiary fern twigs (omitted when heavily boosted for tiny mip sprites to prevent sub-pixel buzzing)
      if (sw < 1.35) {
        ctx.lineWidth = Math.max(0.42, r * 0.042) * sw;
        ctx.beginPath();
        for (let arm = 0; arm < 6; arm += 1) {
          const a = (arm * Math.PI) / 3;
          const p1x = Math.cos(a) * r * 0.39;
          const p1y = Math.sin(a) * r * 0.39;
          for (const sign of [-1, 1]) {
            const ba = a + sign * 0.60;
            const mx = p1x + Math.cos(ba) * r * 0.16;
            const my = p1y + Math.sin(ba) * r * 0.16;
            ctx.moveTo(mx, my);
            ctx.lineTo(mx + Math.cos(a) * r * 0.11, my + Math.sin(a) * r * 0.11);
          }
        }
        ctx.stroke();
      }

      // Hexagonal lace core ring
      ctx.lineWidth = Math.max(0.55, r * 0.056) * sw;
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (i * Math.PI) / 3;
        const hx = Math.cos(a) * r * 0.23;
        const hy = Math.sin(a) * r * 0.23;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.closePath();
      ctx.stroke();
    }

    // Crisp luminous center jewel
    ctx.fillStyle = style.core;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(0.9, r * 0.12), 0, Math.PI * 2);
    ctx.fill();
  };

  const paintSnowFlakeToContext = (ctx, kind, variantIdx, radius, snowTheme, strokeBoost) => {
    if (!ctx) return;
    if (kind === "crystal") {
      const st = snowTheme.crystal[variantIdx % snowTheme.crystal.length];
      drawSnowCrystal(ctx, radius, st, variantIdx % 4, strokeBoost);
      return;
    }
    const bk = snowTheme.bokeh[variantIdx % snowTheme.bokeh.length];
    const isNearDisc = kind === "disc";
    if (typeof ctx.createRadialGradient === "function") {
      const g = ctx.createRadialGradient(0, 0, radius * (isNearDisc ? 0.14 : 0.04), 0, 0, radius);
      g.addColorStop(0, bk.core);
      g.addColorStop(isNearDisc ? 0.60 : 0.42, bk.mid);
      g.addColorStop(1, bk.edge);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = bk.core;
    }
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    // Soft crystalline off-center specular highlight
    ctx.fillStyle = config.isLight ? "rgba(246, 251, 255, 0.66)" : "rgba(255, 255, 255, 0.36)";
    ctx.beginPath();
    ctx.arc(-radius * 0.16, -radius * 0.16, radius * (isNearDisc ? 0.36 : 0.28), 0, Math.PI * 2);
    ctx.fill();
  };

  const getSnowSprite = (kind, variantIdx, snowTheme) => {
    const dprBucket = Math.round(getDpr() * 10);
    const scopeKey = `snow:${config.palette || "classic"}:${config.isLight ? "l" : "d"}:${dprBucket}`;
    if (spriteCacheKey !== scopeKey) {
      clearSpriteCache();
      spriteCacheKey = scopeKey;
    }
    const key = `${kind}:${variantIdx}`;
    const cached = spriteCache.get(key);
    if (cached) return cached;

    if (!doc || typeof doc.createElement !== "function") return null;
    try {
      // Resolution-matched 2x supersampled mipmap sprite eliminates Nyquist aliasing shimmer
      // caused by rotating a huge 112px thin-stroke crystal downscaled 8:1 into a 14px flake!
      const dprNow = getDpr();
      const targetSz = kind === "crystal"
        ? Math.min(64, Math.max(28, Math.round(28 * dprNow)))
        : Math.min(48, Math.max(24, Math.round(24 * dprNow)));
      const hiSz = targetSz * 2;
      const hi = doc.createElement("canvas");
      if (!hi || typeof hi.getContext !== "function") return null;
      hi.width = hiSz;
      hi.height = hiSz;
      const hctx = hi.getContext("2d");
      if (!hctx) return null;
      hctx.save();
      hctx.translate(hiSz * 0.5, hiSz * 0.5);
      // Slightly fuller stroke weights for falling crystals so rotated arms never vanish between pixels
      paintSnowFlakeToContext(hctx, kind, variantIdx, hiSz * 0.42, snowTheme, kind === "crystal" ? 1.48 : 1);
      hctx.restore();

      let outCanvas = hi;
      const mip = doc.createElement("canvas");
      if (mip && typeof mip.getContext === "function") {
        mip.width = targetSz;
        mip.height = targetSz;
        const mctx = mip.getContext("2d");
        if (mctx && typeof mctx.drawImage === "function") {
          mctx.imageSmoothingEnabled = true;
          try { if ("imageSmoothingQuality" in mctx) mctx.imageSmoothingQuality = "high"; } catch (_e) {}
          mctx.clearRect(0, 0, targetSz, targetSz);
          mctx.drawImage(hi, 0, 0, targetSz, targetSz);
          zeroCanvas(hi);
          outCanvas = mip;
        } else {
          zeroCanvas(mip);
        }
      }

      if (spriteCache.size >= MAX_SPRITE_CACHE) {
        const firstKey = spriteCache.keys().next().value;
        if (firstKey !== undefined) {
          zeroCanvas(spriteCache.get(firstKey));
          spriteCache.delete(firstKey);
        }
      }
      spriteCache.set(key, outCanvas);
      return outCanvas;
    } catch (_e) {
      return null;
    }
  };

  // Single save/restore fast snowflake draw
  const drawSnowFlakeAt = (ctx, x, y, kind, variantIdx, sizePx, rot, alpha, snowTheme) => {
    if (!ctx || alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(x, y);
    if (kind === "crystal" && rot !== 0) ctx.rotate(rot);
    const sprite = getSnowSprite(kind, variantIdx, snowTheme);
    if (sprite && typeof ctx.drawImage === "function") {
      const d = sizePx * (kind === "crystal" ? 2.40 : 2.28);
      ctx.drawImage(sprite, -d * 0.5, -d * 0.5, d, d);
    } else {
      paintSnowFlakeToContext(ctx, kind, variantIdx, sizePx, snowTheme);
    }
    ctx.restore();
  };

  // Cached soft radial particle puff/glow sprite (zero hard circle edges, zero per-frame gradients!)
  const getSoftGlowSprite = (rgb, tag) => {
    const scopeKey = config.mode === "snow"
      ? `snow:${config.palette || "classic"}:${config.isLight ? "l" : "d"}:${Math.round(getDpr() * 10)}`
      : `${getPalettePack().id}:${config.isLight ? "l" : "d"}`;
    if (spriteCacheKey !== scopeKey) {
      clearSpriteCache();
      spriteCacheKey = scopeKey;
    }
    const key = `glow:${tag}`;
    const cached = spriteCache.get(key);
    if (cached) return cached;
    if (!doc || typeof doc.createElement !== "function") return null;
    try {
      const off = doc.createElement("canvas");
      if (!off || typeof off.getContext !== "function") return null;
      const sz = 32;
      off.width = sz;
      off.height = sz;
      const octx = off.getContext("2d");
      if (!octx) return null;
      if (typeof octx.createRadialGradient === "function") {
        const g = octx.createRadialGradient(sz * 0.5, sz * 0.5, 0.5, sz * 0.5, sz * 0.5, sz * 0.48);
        g.addColorStop(0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.96)`);
        g.addColorStop(0.45, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.44)`);
        g.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
        octx.fillStyle = g;
      } else {
        octx.fillStyle = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
      }
      octx.beginPath();
      octx.arc(sz * 0.5, sz * 0.5, sz * 0.48, 0, Math.PI * 2);
      octx.fill();
      spriteCache.set(key, off);
      return off;
    } catch (_e) {
      return null;
    }
  };

  // === Curved Top-Rim Geometry (zero allocation using out object) ===

  const computeRimPointInto = (lx, w, rL, rR, out) => {
    const rimBaseY = getRimBaseY();
    if (w <= 0) {
      out.y = rimBaseY;
      out.angle = 0;
      return out;
    }
    const x = Math.max(0, Math.min(w, lx));
    if (rL > 1 && x < rL) {
      const dx = rL - x;
      const under = Math.max(0, rL * rL - dx * dx);
      const sy = Math.sqrt(under);
      out.y = rimBaseY + (rL - sy);
      out.angle = -Math.atan2(dx, Math.max(2.5, sy)) * 0.85;
      return out;
    }
    if (rR > 1 && x > w - rR) {
      const dx = x - (w - rR);
      const under = Math.max(0, rR * rR - dx * dx);
      const sy = Math.sqrt(under);
      out.y = rimBaseY + (rR - sy);
      out.angle = Math.atan2(dx, Math.max(2.5, sy)) * 0.85;
      return out;
    }
    out.y = rimBaseY;
    out.angle = 0;
    return out;
  };

  const measureComposerMetrics = (entry) => {
    const outer = entry.outer;
    const card = entry.card || outer;
    let outerW = 0;
    let outerH = 0;
    let rect = null;
    if (typeof outer.getBoundingClientRect === "function") {
      try { rect = outer.getBoundingClientRect(); } catch (_e) { rect = null; }
    }
    if (rect && Number.isFinite(rect.width) && rect.width > 0) {
      outerW = rect.width;
      outerH = rect.height;
    } else {
      outerW = Number(outer.clientWidth) || 560;
      outerH = Number(outer.clientHeight) || 96;
    }
    outerW = Math.max(120, Math.round(outerW));
    outerH = Math.max(32, Math.round(outerH));

    let w = outerW;
    const h = outerH;
    let cardW = outerW;
    let cardH = outerH;
    let cardRect = null;
    const isSplitCard = Boolean(
      card && card !== outer &&
      typeof card.getAttribute === "function" &&
      card.getAttribute("data-rudex-comp-input-row") === "1"
    );
    if (card && card !== outer && typeof card.getBoundingClientRect === "function") {
      try {
        const cr = card.getBoundingClientRect();
        if (cr && cr.width > 0 && cr.height > 0) {
          cardRect = cr;
          cardW = Math.round(cr.width);
          cardH = Math.round(cr.height);
        }
      } catch (_e) {}
    }

    const ocs = safeComputedStyle(outer);
    const ccs = card !== outer ? safeComputedStyle(card) : ocs;
    const outerBL = ocs ? Math.max(0, Math.min(12, parsePx(ocs.borderLeftWidth, 0))) : 0;
    const outerBT = ocs ? Math.max(0, Math.min(12, parsePx(ocs.borderTopWidth, 0))) : 0;
    const cardBL = ccs ? Math.max(0, Math.min(12, parsePx(ccs.borderLeftWidth, 0))) : 0;
    const cardBR = ccs ? Math.max(0, Math.min(12, parsePx(ccs.borderRightWidth, 0))) : 0;
    const cardBT = ccs ? Math.max(0, Math.min(12, parsePx(ccs.borderTopWidth, 0))) : 0;
    const cardBB = ccs ? Math.max(0, Math.min(12, parsePx(ccs.borderBottomWidth, 0))) : 0;

    // Padding-box size of card for cornerCanvas (cornerEl uses inset: 0 inside card's padding box!)
    const cardInnerW = Math.max(80, Math.round(cardW - cardBL - cardBR));
    const cardInnerH = Math.max(28, Math.round(cardH - cardBT - cardBB));

    // Align rim to inner card whenever it is a split input row OR outer is a genuinely invisible
    // wrapper (no border, no bg fill/image, no glass backdrop-filter, no box-shadow) around a visible card.
    const hasBackdrop = Boolean(
      ocs && (
        (ocs.backdropFilter && ocs.backdropFilter !== "none") ||
        (ocs.webkitBackdropFilter && ocs.webkitBackdropFilter !== "none")
      )
    );
    const hasOuterShadow = Boolean(ocs && ocs.boxShadow && ocs.boxShadow !== "none");
    const outerLooksTransparent = Boolean(
      ocs && outerBT < 0.5 && outerBL < 0.5 &&
      !hasBackdrop && !hasOuterShadow &&
      isTransparentCssColor(ocs.backgroundColor) &&
      (!ocs.backgroundImage || ocs.backgroundImage === "none")
    );
    const cardLooksVisible = Boolean(
      ccs && (
        cardBT >= 0.5 ||
        !isTransparentCssColor(ccs.backgroundColor) ||
        (ccs.backgroundImage && ccs.backgroundImage !== "none")
      )
    );
    const useCardRim = Boolean(
      card && card !== outer && cardRect && cardRect.width >= 120 &&
      (isSplitCard || (outerLooksTransparent && cardLooksVisible))
    );

    let xOffset = 0;
    let cardTopDelta = 0;
    let cardLeftDelta = 0;
    if (cardRect && rect && Number.isFinite(rect.left) && Number.isFinite(rect.top)) {
      cardLeftDelta = Math.round(cardRect.left - rect.left);
      cardTopDelta = Math.round(cardRect.top - rect.top);
    }
    if (useCardRim) {
      w = Math.max(120, Math.round(cardRect.width));
      xOffset = Math.max(-180, Math.min(180, cardLeftDelta));
    }

    // Clamp corner radii by CSS Backgrounds & Borders L3 pill rule (height / 2) so rounded-full (9999px) stays exact!
    const rimRefH = useCardRim ? cardH : outerH;
    const maxR = Math.max(0, Math.min(w * 0.45, rimRefH * 0.5, FALL_BOTTOM_SKIRT - 6));

    let rL = useCardRim && ccs ? parsePx(ccs.borderTopLeftRadius, 0) : (ocs ? parsePx(ocs.borderTopLeftRadius, 0) : 0);
    let rR = useCardRim && ccs ? parsePx(ccs.borderTopRightRadius, 0) : (ocs ? parsePx(ocs.borderTopRightRadius, 0) : 0);
    if (rL === 0 && rR === 0 && ccs && card !== outer) {
      rL = parsePx(ccs.borderTopLeftRadius, 0);
      rR = parsePx(ccs.borderTopRightRadius, 0);
    }
    if (rL === 0 && rR === 0 && ocs && useCardRim) {
      rL = parsePx(ocs.borderTopLeftRadius, 0);
      rR = parsePx(ocs.borderTopRightRadius, 0);
    }
    if (rL === 0 && rR === 0 && !ocs) {
      const defR = config.uiStyle === "codex" ? 20 : (config.uiStyle === "opencode" ? 6 : 16);
      rL = defR;
      rR = defR;
    }
    rL = Math.max(0, Math.min(maxR, rL));
    rR = Math.max(0, Math.min(maxR, rR));

    const cardMaxR = Math.max(0, Math.min(cardW * 0.45, cardH * 0.5));
    let cardRL = ccs ? parsePx(ccs.borderTopLeftRadius, rL) : rL;
    let cardRR = ccs ? parsePx(ccs.borderTopRightRadius, rR) : rR;
    let cardRBL = ccs ? parsePx(ccs.borderBottomLeftRadius, cardRL) : cardRL;
    let cardRBR = ccs ? parsePx(ccs.borderBottomRightRadius, cardRR) : cardRR;
    if (cardRL === 0 && cardRR === 0 && (rL > 0 || rR > 0)) {
      cardRL = rL;
      cardRR = rR;
    }
    cardRL = Math.max(0, Math.min(cardMaxR, cardRL));
    cardRR = Math.max(0, Math.min(cardMaxR, cardRR));
    cardRBL = Math.max(0, Math.min(cardMaxR, cardRBL));
    cardRBR = Math.max(0, Math.min(cardMaxR, cardRBR));

    // Align BOTH Rudex snow and autumn leaves pixel-flush on the visible top border edge
    // (compensate native Antigravity +4px --rudex-snow-y offset & padding-box offset without double-subtracting outerBT).
    let hasSnowYVar = false;
    let snowY = 0;
    if (outer.style && typeof outer.style.getPropertyValue === "function") {
      const rawInline = String(outer.style.getPropertyValue("--rudex-snow-y") || "").trim();
      if (rawInline) {
        snowY = parsePx(rawInline, 0);
        hasSnowYVar = true;
      }
    }
    if (!hasSnowYVar && ocs && typeof ocs.getPropertyValue === "function") {
      const rawComp = String(ocs.getPropertyValue("--rudex-snow-y") || "").trim();
      if (rawComp) {
        snowY = parsePx(rawComp, 0);
        hasSnowYVar = true;
      }
    }
    if (useCardRim) {
      const padDelta = Math.max(0, Math.round(cardTopDelta - outerBT));
      if (
        !hasSnowYVar ||
        snowY === 0 ||
        snowY === cardTopDelta + 4 ||
        snowY === padDelta ||
        snowY === padDelta + 4 ||
        (!isSplitCard && cardTopDelta !== 0)
      ) {
        snowY = cardTopDelta;
      }
    }
    snowY = Math.max(-40, Math.min(220, snowY));

    let needsFixed = false;
    let clipAncestor = null;
    let hClipAncestor = null;
    let padLeft = FALL_PAD_X;
    let padRight = FALL_PAD_X;
    const isAnyVertClipping = (cs) => {
      if (!cs) return false;
      const oy = String(cs.overflowY || "").toLowerCase();
      const ov = String(cs.overflow || "").toLowerCase();
      return oy === "hidden" || oy === "clip" || oy === "auto" || oy === "scroll" ||
        ov === "hidden" || ov === "clip" || ov === "auto" || ov === "scroll";
    };
    const isAnyHorizClipping = (cs, node) => {
      if (cs) {
        const ox = String(cs.overflowX || "").toLowerCase();
        const ov = String(cs.overflow || "").toLowerCase();
        if (ox === "hidden" || ox === "clip" || ox === "auto" || ox === "scroll" ||
            ov === "hidden" || ov === "clip" || ov === "auto" || ov === "scroll") {
          return true;
        }
      }
      if (node && typeof node.getAttribute === "function") {
        if (node.hasAttribute && (node.hasAttribute("data-main-content-body") || node.hasAttribute("data-tiling-pane"))) return true;
        const tid = String(node.getAttribute("data-testid") || "");
        if (tid === "conversation-view" || tid === "chat-container") return true;
      }
      return false;
    };
    if (isAnyVertClipping(ocs)) {
      needsFixed = true;
    }
    if (rect && outer.parentElement) {
      const refTop = useCardRim && cardRect ? cardRect.top : rect.top;
      const refLeft = useCardRim && cardRect ? cardRect.left : rect.left;
      const refRight = useCardRim && cardRect ? cardRect.right : rect.right;
      const hasValidHorizRect = Number.isFinite(refLeft) && Number.isFinite(refRight) && refRight > refLeft;
      let anc = outer.parentElement;
      for (let hop = 0; hop < 10 && anc && anc !== doc.body && anc !== doc.documentElement; hop += 1) {
        const acs = safeComputedStyle(anc);
        let ar = null;
        const vertClip = hop < 4 && !needsFixed && isAnyVertClipping(acs);
        const horizClip = hasValidHorizRect && isAnyHorizClipping(acs, anc);
        if ((vertClip || horizClip) && typeof anc.getBoundingClientRect === "function") {
          try { ar = anc.getBoundingClientRect(); } catch (_e) { ar = null; }
        }
        if (vertClip && ar && ar.height > 0 && ar.top > refTop - 116) {
          needsFixed = true;
          clipAncestor = anc;
        }
        if (horizClip && ar && ar.width > 0 && ar.right > ar.left) {
          // Recover immediately if a prior wide seasonal canvas programmatically scrolled an overflow-x:hidden pane
          if (acs && String(acs.overflowX || "").toLowerCase() === "hidden" && typeof anc.scrollLeft === "number" && anc.scrollLeft > 0) {
            try { anc.scrollLeft = 0; } catch (_e) {}
          }
          const availL = Math.max(0, Math.floor(refLeft - ar.left));
          const availR = Math.max(0, Math.floor(ar.right - refRight));
          if (availL < padLeft || availR < padRight) {
            padLeft = Math.min(padLeft, availL);
            padRight = Math.min(padRight, availR);
            if (!hClipAncestor) hClipAncestor = anc;
          }
        }
        anc = anc.parentElement;
      }
    }

    return {
      outerW,
      outerH,
      outerBL,
      outerBT,
      w,
      h,
      cardW,
      cardH,
      cardInnerW,
      cardInnerH,
      cardBL,
      cardBR,
      cardBT,
      cardBB,
      cardTopDelta,
      cardLeftDelta,
      isSplitCard,
      useCardRim,
      clipAncestor,
      hClipAncestor,
      padLeft,
      padRight,
      rL,
      rR,
      cardRL,
      cardRR,
      cardRBL,
      cardRBR,
      xOffset,
      snowY,
      rect,
      needsFixed: needsFixed && Boolean(doc && doc.body),
      compact: w < 320,
    };
  };

  const isCoveredByModal = (rect, outer) => {
    if (!doc || !rect || typeof doc.querySelectorAll !== "function") return false;
    try {
      const dialogs = doc.querySelectorAll('[role="dialog"], [role="alertdialog"], [data-rudex-modal-open="1"], [data-rudex-opaque-pane="1"]');
      for (let i = 0; dialogs && i < dialogs.length; i += 1) {
        const d = dialogs[i];
        if (!d || typeof d.getBoundingClientRect !== "function") continue;
        if (typeof d.getAttribute === "function" && d.getAttribute("aria-hidden") === "true") continue;
        if (typeof d.hasAttribute === "function" && d.hasAttribute("hidden")) continue;
        if (outer && (d === outer || (typeof d.contains === "function" && d.contains(outer)))) continue;
        // Skip non-modal anchored popovers (Context Window / Usage / Background Tasks) so seasonal effects stay calm behind them
        const dRole = typeof d.getAttribute === "function" ? String(d.getAttribute("role") || "").toLowerCase() : "";
        if (dRole === "dialog") {
          const dHas = (nm) => (typeof d.hasAttribute === "function" ? d.hasAttribute(nm) : (typeof d.getAttribute === "function" && d.getAttribute(nm) !== null));
          const dSlot = typeof d.getAttribute === "function" ? String(d.getAttribute("data-slot") || "").toLowerCase() : "";
          const isPopoverPopup =
            dHas("data-popover-popup") ||
            dHas("data-menu-popup") ||
            dHas("data-select-popup") ||
            dHas("data-combobox-popup") ||
            dHas("data-side") ||
            dHas("data-align") ||
            dHas("data-popper-placement") ||
            (typeof d.getAttribute === "function" && d.getAttribute("aria-modal") === "false") ||
            (dSlot && /(?:popover|hover-?card|tooltip|dropdown|select|menu|combobox|listbox)/i.test(dSlot)) ||
            (typeof d.closest === "function" && Boolean(d.closest('[data-popover-popup], [data-menu-popup], [data-select-popup], [data-combobox-popup], [data-radix-popper-content-wrapper], [data-base-ui-positioner], [data-side], [data-align], [data-popper-placement], [data-slot*="popover"], [data-testid="conversation-view"]'))) ||
            (typeof d.querySelector === "function" && Boolean(d.querySelector('[data-testid="context-usage-panel"], [data-testid="model-quota-panel"]')));
          if (isPopoverPopup) continue;
        }
        const isOpaquePane = typeof d.getAttribute === "function" && d.getAttribute("data-rudex-opaque-pane") === "1" && !dRole && d.getAttribute("data-rudex-modal-open") !== "1";
        const dcs = safeComputedStyle(d);
        if (dcs) {
          const dOp = dcs.opacity;
          const zeroOp = dOp !== undefined && dOp !== null && dOp !== "" && Number(dOp) === 0;
          if (dcs.display === "none" || dcs.visibility === "hidden" || zeroOp || (!isOpaquePane && dcs.pointerEvents === "none")) continue;
        }
        const dr = d.getBoundingClientRect();
        if (!dr || dr.width < 120 || dr.height < 80) continue;
        if (isOpaquePane) {
          const vw = Math.max(1, Number(win && win.innerWidth) || (doc.documentElement && doc.documentElement.clientWidth) || 1280);
          const vh = Math.max(1, Number(win && win.innerHeight) || (doc.documentElement && doc.documentElement.clientHeight) || 720);
          if (dr.width < vw * 0.6 || dr.height < vh * 0.55) continue;
        }
        const fallTopOffset = getFallTopOffset();
        const overlaps =
          dr.left < rect.right &&
          dr.right > rect.left &&
          dr.top < rect.top + 12 &&
          dr.bottom > rect.top - fallTopOffset;
        if (overlaps) return true;
      }
    } catch (_e) {}
    return false;
  };

  // === Unified Corner Botanical & Frost Shimmer (multiplicative globalAlpha, identical silky fade) ===

  const drawTaperedCurve = (ctx, x0, y0, cx, cy, x1, y1, wStart, wEnd, color, baseA) => {
    const segs = 10;
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    for (let i = 0; i < segs; i += 1) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const om0 = 1 - t0;
      const om1 = 1 - t1;
      const px0 = om0 * om0 * x0 + 2 * om0 * t0 * cx + t0 * t0 * x1;
      const py0 = om0 * om0 * y0 + 2 * om0 * t0 * cy + t0 * t0 * y1;
      const px1 = om1 * om1 * x0 + 2 * om1 * t1 * cx + t1 * t1 * x1;
      const py1 = om1 * om1 * y0 + 2 * om1 * t1 * cy + t1 * t1 * y1;
      const tm = (t0 + t1) * 0.5;
      ctx.globalAlpha = baseA * (1 - tm * 0.72);
      ctx.lineWidth = wStart + (wEnd - wStart) * tm;
      ctx.beginPath();
      ctx.moveTo(px0, py0);
      ctx.lineTo(px1, py1);
      ctx.stroke();
    }
  };

  const drawCornerFiligree = (ctx, x, y, scale, flipX, flipY, tone, masterAlpha) => {
    if (masterAlpha <= 0.01) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flipX ? -scale : scale, flipY ? -scale : scale);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Gracefully tapered arched botanical twigs fading toward delicate tips
    drawTaperedCurve(ctx, 8, -3, -34, 19, -110, 14, 1.45, 0.35, tone.filigree, masterAlpha * 0.92);
    drawTaperedCurve(ctx, -3, 5, -21, 35, -13, 94, 1.2, 0.30, tone.filigree, masterAlpha * 0.74);
    drawTaperedCurve(ctx, 1, 2, -24, 24, -62, 46, 0.95, 0.25, tone.filigree, masterAlpha * 0.54);

    // Translucent palette-tinted skeletal botanical leaves tucked gently into the corner
    const stops = tone.leaves || [];
    const placements = [
      { sp: "maple", tx: -34, ty: 17, rot: -2.18, r: 19.5, a: 0.78, ci: 0, tintA: 0.16 },
      { sp: "birch", tx: -69, ty: 15, rot: -1.72, r: 14.5, a: 0.62, ci: 1, tintA: 0.14 },
      { sp: "ginkgo", tx: -16, ty: 49, rot: -2.72, r: 14.5, a: 0.58, ci: 2, tintA: 0.14 },
      { sp: "aspen", tx: -46, ty: 38, rot: -2.38, r: 11.0, a: 0.44, ci: 4, tintA: 0.12 },
      { sp: "oak", tx: -92, ty: 17, rot: -1.50, r: 11.5, a: 0.36, ci: 3, tintA: 0.11 },
      { sp: "birch", tx: -13, ty: 78, rot: -2.96, r: 8.8, a: 0.28, ci: 2, tintA: 0.10 },
    ];
    for (let i = 0; i < placements.length; i += 1) {
      const p = placements[i];
      const stop = stops.length > 0 ? stops[p.ci % stops.length] : null;
      ctx.save();
      ctx.translate(p.tx, p.ty);
      ctx.rotate(p.rot);
      traceSpeciesPath(ctx, p.sp, p.r);
      if (stop) {
        ctx.globalAlpha = masterAlpha * p.tintA * (config.isLight ? 0.85 : 1.0);
        ctx.fillStyle = stop.fill;
        ctx.fill();
      }
      ctx.globalAlpha = masterAlpha * p.a;
      ctx.fillStyle = tone.filigreeSoft;
      ctx.fill();
      ctx.strokeStyle = tone.filigree;
      ctx.lineWidth = 0.62;
      ctx.stroke();
      drawSpeciesVeins(ctx, p.sp, p.r, tone.filigree, "");
      ctx.restore();
    }

    // Tiny warm botanical buds & golden dust specks
    const specks = [
      [-17, 11, 1.55, 0.56],
      [-51, 8, 1.2, 0.44],
      [-80, 26, 1.0, 0.34],
      [-28, 36, 1.25, 0.40],
      [-10, 66, 1.0, 0.32],
      [-112, 12, 0.9, 0.24],
      [-64, 34, 0.85, 0.26],
    ];
    for (let i = 0; i < specks.length; i += 1) {
      ctx.globalAlpha = masterAlpha * specks[i][3];
      drawSoftDisc(ctx, specks[i][0], specks[i][1], specks[i][2], tone.filigree);
    }
    ctx.restore();
  };

  const drawFrostFiligree = (ctx, x, y, scale, flipX, flipY, tone, masterAlpha) => {
    if (masterAlpha <= 0.01) return;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flipX ? -scale : scale, flipY ? -scale : scale);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const drawFernFrond = (x0, y0, cx, cy, x1, y1, barbs, barbLen, alpha) => {
      drawTaperedCurve(ctx, x0, y0, cx, cy, x1, y1, 1.35, 0.28, tone.filigree, masterAlpha * alpha);
      ctx.strokeStyle = tone.filigree;
      ctx.lineWidth = 0.56;
      for (let i = 1; i <= barbs; i += 1) {
        const t = i / (barbs + 0.6);
        const omt = 1 - t;
        const bx = omt * omt * x0 + 2 * omt * t * cx + t * t * x1;
        const by = omt * omt * y0 + 2 * omt * t * cy + t * t * y1;
        const tx = 2 * omt * (cx - x0) + 2 * t * (x1 - cx);
        const ty = 2 * omt * (cy - y0) + 2 * t * (y1 - cy);
        const ang = Math.atan2(ty, tx);
        const len = barbLen * (1 - t * 0.62);
        ctx.globalAlpha = masterAlpha * alpha * (1 - t * 0.55);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(ang + 0.66) * len, by + Math.sin(ang + 0.66) * len);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + Math.cos(ang - 0.66) * len, by + Math.sin(ang - 0.66) * len);
        ctx.stroke();
      }
    };

    drawFernFrond(6, -2, -33, 17, -108, 13, 9, 13.0, 0.90);
    drawFernFrond(-2, 4, -22, 35, -14, 94, 7, 10.5, 0.76);
    drawFernFrond(2, 2, -26, 24, -65, 48, 5, 9.2, 0.58);

    // Translucent 6-point crystalline rosettes with actual palette crystal facets
    const rosettes = [
      { tx: -31, ty: 15, rot: 0.25, r: 14.8, a: 0.70, v: 0 },
      { tx: -67, ty: 15, rot: 0.78, r: 10.6, a: 0.54, v: 1 },
      { tx: -16, ty: 49, rot: 0.12, r: 11.2, a: 0.52, v: 3 },
      { tx: -46, ty: 38, rot: 0.52, r: 8.6, a: 0.38, v: 2 },
      { tx: -94, ty: 14, rot: 0.94, r: 8.0, a: 0.30, v: 1 },
    ];
    const crystalStyle = { stroke: tone.filigree, glow: tone.filigreeSoft, core: tone.filigree, plate: tone.filigreeSoft };
    for (let i = 0; i < rosettes.length; i += 1) {
      const p = rosettes[i];
      ctx.save();
      ctx.translate(p.tx, p.ty);
      ctx.rotate(p.rot);
      ctx.globalAlpha = masterAlpha * p.a;
      drawSnowCrystal(ctx, p.r, crystalStyle, p.v);
      ctx.restore();
    }

    // Crisp 4-point diamond ice stars & dust specks
    drawDiamondStar(ctx, -18, 10, 2.2, tone.filigree, masterAlpha * 0.68);
    drawDiamondStar(ctx, -52, 8, 1.7, tone.filigree, masterAlpha * 0.48);
    drawDiamondStar(ctx, -28, 35, 1.6, tone.filigree, masterAlpha * 0.42);
    const specks = [
      [-79, 25, 0.95, 0.34],
      [-9, 68, 0.9, 0.32],
      [-114, 11, 0.85, 0.26],
      [-64, 34, 0.8, 0.26],
    ];
    for (let i = 0; i < specks.length; i += 1) {
      ctx.globalAlpha = masterAlpha * specks[i][3];
      drawSoftDisc(ctx, specks[i][0], specks[i][1], specks[i][2], tone.filigree);
    }
    ctx.restore();
  };

  const clearCornerCanvases = (entry) => {
    if (!entry) return;
    zeroCanvas(entry.cornerTrCanvas || entry.cornerCanvas);
    if (entry.cornerBlCanvas && entry.cornerBlCanvas !== entry.cornerTrCanvas) {
      zeroCanvas(entry.cornerBlCanvas);
    }
  };

  // Zero-repaint height sync for pinned bottom-left corner filigree (moves at native compositor speed on Shift+Enter!)
  const syncCornerHeight = (entry, rawCh) => {
    if (!entry || !entry.cornerBlCanvas || !entry.cornerBlCanvas.style) return;
    const ch = Math.max(28, Number(rawCh) || (entry.metrics && (entry.metrics.cardInnerH || entry.metrics.cardH)) || 28);
    let blBlend = smoothstep(52, 82, ch);
    if (blBlend <= 0.002) blBlend = 0;
    else if (blBlend >= 0.998) blBlend = 1;
    if (entry.lastCornerBlOp !== undefined && Math.abs(blBlend - entry.lastCornerBlOp) < 0.002) {
      return;
    }
    entry.lastCornerBlOp = blBlend;
    entry.cornerBlCanvas.style.opacity = blBlend === 0 ? "0" : (blBlend === 1 ? "1" : blBlend.toFixed(3));
  };

  const paintCornerGlow = (entry) => {
    const trCanvas = entry.cornerTrCanvas || entry.cornerCanvas;
    const blCanvas = entry.cornerBlCanvas;
    if (!trCanvas || !config.cornerGlow) return;
    const m = entry.metrics;
    const cw = Math.max(80, m.cardInnerW || m.cardW);
    const ch = Math.max(28, m.cardInnerH || m.cardH);
    const dpr = getDpr();
    const trPxW = Math.round(CORNER_TR_W * dpr);
    const trPxH = Math.round(CORNER_TR_H * dpr);
    if (trCanvas.width !== trPxW || trCanvas.height !== trPxH) {
      trCanvas.width = trPxW;
      trCanvas.height = trPxH;
    }
    if (trCanvas.style) {
      trCanvas.style.width = `${CORNER_TR_W}px`;
      trCanvas.style.height = `${CORNER_TR_H}px`;
    }
    entry.cornerDpr = dpr;
    entry.cornerPaintDeferred = false;
    cornerPaintCount += 1;

    const isSnow = config.mode === "snow";
    const tone = isSnow ? getSnowTheme() : getPalettePack().tone;
    const accentRgb = parseHexRgb(config.accentColor);
    const gp = accentRgb ? mixRgb(tone.glowPrimary, accentRgb, 0.07) : tone.glowPrimary;
    const gs = tone.glowSecondary;
    const ga = accentRgb ? mixRgb(tone.glowAccent, accentRgb, 0.08) : tone.glowAccent;
    const baseA = tone.glowAlpha * (m.compact ? 0.50 : (config.isLight ? 0.62 : 0.58));
    const k = Math.min(1, Math.max(0.52, cw / 540));

    // Anchor filigree & haze scale to baseline height so multiline Enter presses never stretch or jitter corners
    const stableH = entry.baseCardH ? Math.min(Math.max(ch, 28), Math.max(entry.baseCardH, 48)) : ch;
    const fk = Math.min(0.82 * k, Math.max(0.38, (stableH - 6) / 102));

    // 1. Pinned fixed-size top-right corner canvas (painted once per palette/theme/DPR/width change!)
    const trCtx = typeof trCanvas.getContext === "function" ? trCanvas.getContext("2d") : null;
    if (trCtx) {
      trCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      trCtx.clearRect(0, 0, CORNER_TR_W, CORNER_TR_H);
      if (typeof trCtx.createRadialGradient === "function") {
        const trRad = Math.min(138 * k, Math.max(54, stableH * 1.48));
        const g1 = trCtx.createRadialGradient(CORNER_TR_W - 2, 2, 1, CORNER_TR_W - 2, 2, trRad);
        g1.addColorStop(0, `rgba(${ga[0]}, ${ga[1]}, ${ga[2]}, ${(baseA * 1.05).toFixed(3)})`);
        g1.addColorStop(0.36, `rgba(${gp[0]}, ${gp[1]}, ${gp[2]}, ${(baseA * 0.54).toFixed(3)})`);
        g1.addColorStop(0.72, `rgba(${gs[0]}, ${gs[1]}, ${gs[2]}, ${(baseA * 0.16).toFixed(3)})`);
        g1.addColorStop(1, `rgba(${gs[0]}, ${gs[1]}, ${gs[2]}, 0)`);
        trCtx.fillStyle = g1;
        trCtx.fillRect(0, 0, CORNER_TR_W, CORNER_TR_H);
      }
      const masterTrA = 0.78;
      if (isSnow) {
        drawFrostFiligree(trCtx, CORNER_TR_W, 0, fk, false, false, tone, masterTrA);
      } else {
        drawCornerFiligree(trCtx, CORNER_TR_W, 0, fk, false, false, tone, masterTrA);
      }
    }

    // 2. Pinned fixed-size bottom-left corner canvas (native CSS bottom:0;left:0 tracks height at 0ms lag!)
    if (blCanvas) {
      const blPxW = Math.round(CORNER_BL_W * dpr);
      const blPxH = Math.round(CORNER_BL_H * dpr);
      if (blCanvas.width !== blPxW || blCanvas.height !== blPxH) {
        blCanvas.width = blPxW;
        blCanvas.height = blPxH;
      }
      if (blCanvas.style) {
        blCanvas.style.width = `${CORNER_BL_W}px`;
        blCanvas.style.height = `${CORNER_BL_H}px`;
      }
      const blCtx = typeof blCanvas.getContext === "function" ? blCanvas.getContext("2d") : null;
      if (blCtx) {
        blCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        blCtx.clearRect(0, 0, CORNER_BL_W, CORNER_BL_H);
        if (typeof blCtx.createRadialGradient === "function") {
          const blRad = Math.min(76 * k, Math.max(36, stableH * 0.98));
          const gBl = blCtx.createRadialGradient(2, CORNER_BL_H - 2, 1, 2, CORNER_BL_H - 2, blRad);
          gBl.addColorStop(0, `rgba(${gp[0]}, ${gp[1]}, ${gp[2]}, ${(baseA * 0.44).toFixed(3)})`);
          gBl.addColorStop(0.55, `rgba(${gs[0]}, ${gs[1]}, ${gs[2]}, ${(baseA * 0.12).toFixed(3)})`);
          gBl.addColorStop(1, `rgba(${gs[0]}, ${gs[1]}, ${gs[2]}, 0)`);
          blCtx.fillStyle = gBl;
          blCtx.fillRect(0, 0, CORNER_BL_W, CORNER_BL_H);
        }
        const masterBlA = 0.72;
        if (isSnow) {
          drawFrostFiligree(blCtx, 0, CORNER_BL_H, fk * 0.38, true, true, tone, masterBlA);
        } else {
          drawCornerFiligree(blCtx, 0, CORNER_BL_H, fk * 0.38, true, true, tone, masterBlA);
        }
      }
      entry.lastCornerBlOp = undefined;
      syncCornerHeight(entry, ch);
    }

    // 3. Pure-CSS hairline top-rim highlight (stretches automatically with zero JS repaint)
    if (entry.cornerRimEl && entry.cornerRimEl.style) {
      const innerRL = Math.max(0, m.cardRL - Math.max(m.cardBL || 0, m.cardBT || 0));
      const innerRR = Math.max(0, m.cardRR - Math.max(m.cardBR || 0, m.cardBT || 0));
      const rL = Math.min(innerRL, stableH * 0.48);
      const rR = Math.min(innerRR, stableH * 0.48);
      const fadeZero = isSnow ? "rgba(210, 234, 255, 0)" : "rgba(255, 210, 140, 0)";
      entry.cornerRimEl.style.left = `${Math.max(0, Math.round(rL * 0.65))}px`;
      entry.cornerRimEl.style.right = `${Math.max(0, Math.round(rR * 0.65))}px`;
      entry.cornerRimEl.style.background = `linear-gradient(90deg, ${fadeZero} 0%, ${tone.rimGlow} 16%, ${tone.rimLine} 58%, ${tone.rimLine} 88%, ${fadeZero} 100%)`;
    }
  };

  // Fast, cached text & multiline measurement (handles textarea, Lexical <p>, and Shift+Enter <br> without heavy scans!)
  const isPlaceholderNode = (node) => {
    if (!node || typeof node.getAttribute !== "function") return false;
    if (node.getAttribute("aria-hidden") === "true") return true;
    if (typeof node.hasAttribute === "function") {
      if (node.hasAttribute("data-placeholder-text") || node.hasAttribute("data-rudex-comp-placeholder")) return true;
    } else if (node.getAttribute("data-placeholder-text") !== null || node.getAttribute("data-rudex-comp-placeholder") !== null) {
      return true;
    }
    return false;
  };

  const countSoftBreaksInBlock = (block) => {
    if (!block) return 0;
    let brCount = 0;
    let lastTag = "";
    const kids = block.childNodes && block.childNodes.length ? block.childNodes : block.children;
    if (kids && kids.length > 0) {
      for (let i = 0; i < kids.length; i += 1) {
        const ch = kids[i];
        if (!ch) continue;
        if (ch.nodeType === 3) {
          const txt = String(ch.nodeValue || ch.textContent || "").replace(/[\u200B-\u200D\uFEFF]/g, "");
          if (txt.length > 0) lastTag = "#text";
          continue;
        }
        const tag = ch.tagName ? String(ch.tagName).toUpperCase() : "";
        if (tag === "BR") {
          brCount += 1;
          lastTag = "BR";
        } else if (tag) {
          if (typeof ch.getElementsByTagName === "function") {
            const subBrs = ch.getElementsByTagName("br");
            if (subBrs && subBrs.length > 0) brCount += subBrs.length;
          }
          lastTag = tag;
        }
      }
      return brCount > 0 ? Math.max(0, brCount - (lastTag === "BR" ? 1 : 0)) : 0;
    }
    if (typeof block.getElementsByTagName === "function") {
      const brs = block.getElementsByTagName("br");
      if (brs && brs.length > 1) return brs.length - 1;
    }
    return 0;
  };

  const readComposerTextMetrics = (entry) => {
    const scope = (entry && entry.card) || (entry && entry.outer) || entry;
    const outer = (entry && entry.outer) || scope;
    const findEditable = (root) => {
      if (!root || typeof root.querySelector !== "function") return null;
      return (
        root.querySelector('[data-lexical-editor="true"]') ||
        root.querySelector('[contenteditable="true"][role="textbox"]') ||
        root.querySelector('[contenteditable="true"]') ||
        root.querySelector("textarea")
      );
    };
    try {
      let ed = entry && typeof entry === "object" ? entry.cachedEd : null;
      if (ed && (ed.isConnected === false || ed.parentNode === null || (outer && typeof outer.contains === "function" && !outer.contains(ed)))) {
        ed = null;
        entry.cachedEd = null;
      }
      if (!ed) {
        ed = findEditable(scope) || (scope !== outer ? findEditable(outer) : null);
        if (entry && typeof entry === "object" && ed) entry.cachedEd = ed;
      }
      if (!ed) return { chars: 0, extraLines: 0 };
      const stripZw = (s) => String(s || "").replace(/[\u200B-\u200D\uFEFF]/g, "");
      const tag = String(ed.tagName || "").toUpperCase();
      if (tag === "TEXTAREA" || tag === "INPUT") {
        const raw = stripZw(ed.value);
        const trimmed = raw.trim();
        const nlCount = (raw.match(/\n/g) || []).length;
        return { chars: trimmed.length, extraLines: nlCount };
      }
      const rawText = stripZw(ed.textContent);
      let len = rawText.trim().length;
      if (len > 0 && typeof ed.querySelectorAll === "function") {
        const phs = ed.querySelectorAll('[data-rudex-comp-placeholder], [data-placeholder-text], [aria-hidden="true"]');
        if (phs && phs.length > 0) {
          const phArr = Array.prototype.slice.call(phs);
          for (let i = 0; i < phArr.length; i += 1) {
            const node = phArr[i];
            let nested = false;
            for (let j = 0; j < phArr.length; j += 1) {
              if (i !== j && phArr[j] && typeof phArr[j].contains === "function" && phArr[j].contains(node)) {
                nested = true;
                break;
              }
            }
            if (nested) continue;
            const pl = stripZw(node.textContent).trim().length;
            if (pl > 0 && pl <= len) len -= pl;
          }
        }
      }

      const nlRaw = (rawText.match(/\n/g) || []).length;
      let extraLines = nlRaw;
      const BLOCK_TAGS = { P: 1, DIV: 1, LI: 1, BLOCKQUOTE: 1, PRE: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1 };
      const countLeafBlocksFast = (container, depth) => {
        const kids = container && container.children;
        if (!kids || kids.length === 0) return { blocks: 0, brs: countSoftBreaksInBlock(container) };
        let blocks = 0;
        let brs = 0;
        let sawDirectBlock = false;
        for (let i = 0; i < kids.length; i += 1) {
          const ch = kids[i];
          if (!ch || isPlaceholderNode(ch)) continue;
          const ct = ch.tagName ? String(ch.tagName).toUpperCase() : "";
          if (BLOCK_TAGS[ct]) {
            sawDirectBlock = true;
            if (ct === "DIV" && depth < 2 && ch.children && ch.children.length > 0) {
              let hasSubBlock = false;
              for (let j = 0; j < ch.children.length; j += 1) {
                const sct = ch.children[j] && ch.children[j].tagName ? String(ch.children[j].tagName).toUpperCase() : "";
                if (BLOCK_TAGS[sct]) { hasSubBlock = true; break; }
              }
              if (hasSubBlock) {
                const sub = countLeafBlocksFast(ch, depth + 1);
                blocks += Math.max(1, sub.blocks);
                brs += sub.brs;
                continue;
              }
            }
            blocks += 1;
            brs += countSoftBreaksInBlock(ch);
          }
        }
        if (!sawDirectBlock) {
          brs += countSoftBreaksInBlock(container);
        }
        return { blocks, brs };
      };

      if (ed.children && ed.children.length > 0) {
        const res = countLeafBlocksFast(ed, 0);
        const structLines = Math.max(0, res.blocks - 1) + res.brs;
        if (structLines > extraLines) extraLines = structLines;
      } else if (extraLines === 0 && typeof ed.querySelectorAll === "function") {
        const blocks = ed.querySelectorAll("p, div");
        if (blocks && blocks.length > 1) {
          let leafCount = 0;
          for (let i = 0; i < blocks.length; i += 1) {
            const b = blocks[i];
            if (!b) continue;
            if (typeof b.closest === "function") {
              try {
                if (b.closest('[data-rudex-comp-placeholder], [data-placeholder-text], [aria-hidden="true"]')) continue;
              } catch (_e) {}
            } else if (isPlaceholderNode(b)) {
              continue;
            }
            if (typeof b.querySelector === "function" && b.querySelector("p, div")) continue;
            leafCount += 1;
          }
          if (leafCount > 1) extraLines = leafCount - 1;
        }
      }
      return { chars: Math.max(0, len), extraLines: Math.max(0, extraLines) };
    } catch (_e) {
      return { chars: 0, extraLines: 0 };
    }
  };

  // Width-aware gradual corner dissolve: stays crisp for short 1-line prompts & 1-2 Shift+Enters,
  // starts gently fading around ~2 lines of text, and reaches full 0 only around ~5 lines.
  const computeCornerTarget = (entry, tm) => {
    const chars = tm ? tm.chars : 0;
    const extraLines = tm ? tm.extraLines : 0;
    if (chars <= 0 && extraLines <= 0) return 1;
    const m = entry && entry.metrics;
    const innerW = (m && (m.cardInnerW || m.cardW || m.w)) || 560;
    const charsPerLine = Math.max(38, Math.min(96, Math.round((innerW - 36) / 7.8)));
    const effectiveLines = chars / charsPerLine + extraLines * 0.55;
    return 1 - smoothstep(1.6, 4.8, effectiveLines);
  };

  // Pure, silky GPU-composited opacity dissolve — ZERO per-frame blur() jitter, ZERO center-origin scale drift,
  // ZERO stair-stepping quantization (4-decimal precision), and 100% IDENTICAL between Autumn Leaves and Winter Snow!
  const applyCornerVisStyle = (entry, vis, force) => {
    if (!entry.cornerEl || !entry.cornerEl.style) return;
    let clamped = Math.max(0, Math.min(1, vis));
    if (clamped <= 0.0008) clamped = 0;
    else if (clamped >= 0.9992) clamped = 1;
    const isTerminal = clamped === 0 || clamped === 1;
    if (
      !force &&
      entry.lastCornerVis !== undefined &&
      !(isTerminal && entry.lastCornerVis !== clamped) &&
      Math.abs(clamped - entry.lastCornerVis) < 0.0008
    ) {
      return;
    }
    entry.lastCornerVis = clamped;
    entry.cornerEl.style.opacity = clamped === 0 ? "0" : (clamped === 1 ? "1" : clamped.toFixed(4));
    const animating = !isTerminal && Math.abs((entry.cornerTarget !== undefined ? entry.cornerTarget : clamped) - clamped) >= 0.0008;
    entry.cornerEl.style.willChange = animating ? "opacity" : "";

    // Keep inner canvases completely crisp (no blurry vibrating filter, no sliding scale offset)
    const trStyle = entry.cornerTrCanvas && entry.cornerTrCanvas.style;
    if (trStyle) {
      if (trStyle.filter) trStyle.filter = "";
      if (trStyle.transform) trStyle.transform = "";
    }
    const blStyle = entry.cornerBlCanvas && entry.cornerBlCanvas.style;
    if (blStyle) {
      if (blStyle.filter) blStyle.filter = "";
      if (blStyle.transform) blStyle.transform = "";
    }

    // Flush any deferred corner repaint as soon as the corner becomes visible again
    if (clamped > 0 && entry.cornerPaintDeferred) {
      paintCornerGlow(entry);
    }
  };

  const updateCornerFade = (entry, snapImmediate, forceStyle, throttleLineBreak) => {
    if (!entry.cornerEl || !entry.cornerEl.style) return;
    const tNow = nowMs();
    if (throttleLineBreak) {
      const sinceInput = entry.lastInputCheckAt ? (tNow - entry.lastInputCheckAt) : 999;
      if (sinceInput < 90) {
        entry.rapidInputStreak = (entry.rapidInputStreak || 0) + 1;
        if (entry.rapidInputStreak >= 2) {
          boostUntilMs = Math.max(boostUntilMs, tNow + 1400);
          ensureRafRunning();
          return;
        }
      } else {
        entry.rapidInputStreak = 1;
      }
      entry.lastInputCheckAt = tNow;
    } else {
      entry.rapidInputStreak = 0;
    }
    const tm = readComposerTextMetrics(entry);
    entry.lastCornerLenCheckAt = tNow;
    if (tm.chars === 0 && tm.extraLines === 0 && entry.metrics && (entry.metrics.cardInnerH || entry.metrics.cardH) > 0) {
      entry.baseCardH = entry.metrics.cardInnerH || entry.metrics.cardH;
    }
    const target = computeCornerTarget(entry, tm);
    const prevTarget = entry.cornerTarget;
    entry.cornerTarget = target;
    if (typeof entry.cornerVis !== "number" || !Number.isFinite(entry.cornerVis)) {
      entry.cornerVis = target;
      applyCornerVisStyle(entry, target, true);
      return;
    }
    if (snapImmediate || reducedMotion || !active) {
      entry.cornerVis = target;
      applyCornerVisStyle(entry, target, Boolean(forceStyle));
      return;
    }
    if (forceStyle) {
      applyCornerVisStyle(entry, entry.cornerVis, true);
    }
    if (prevTarget !== target) {
      boostUntilMs = Math.max(boostUntilMs, tNow + 2600);
      ensureRafRunning();
    }
  };

  const stepCornerFade = (entry, dt, staticOnly, wallNow) => {
    if (!entry.cornerEl || !entry.cornerEl.style) return;
    const tNow = Number.isFinite(wallNow) ? wallNow : nowMs();
    if (!entry.lastCornerLenCheckAt || tNow - entry.lastCornerLenCheckAt >= 280) {
      const tm = readComposerTextMetrics(entry);
      entry.lastCornerLenCheckAt = tNow;
      if (tm.chars === 0 && tm.extraLines === 0 && entry.metrics && (entry.metrics.cardInnerH || entry.metrics.cardH) > 0) {
        entry.baseCardH = entry.metrics.cardInnerH || entry.metrics.cardH;
      }
      const nextTarget = computeCornerTarget(entry, tm);
      if (nextTarget !== entry.cornerTarget) {
        entry.cornerTarget = nextTarget;
        boostUntilMs = Math.max(boostUntilMs, tNow + 2600);
      }
    }
    const target = typeof entry.cornerTarget === "number" ? entry.cornerTarget : 1;
    if (staticOnly || dt <= 0 || typeof entry.cornerVis !== "number") {
      entry.cornerVis = target;
      applyCornerVisStyle(entry, target, false);
      return;
    }
    const diff = target - entry.cornerVis;
    if (Math.abs(diff) < 0.0008) {
      entry.cornerVis = target;
      const snappedTarget = target <= 0.0008 ? 0 : (target >= 0.9992 ? 1 : target);
      if (entry.lastCornerVis !== snappedTarget || Boolean(entry.cornerEl.style.willChange)) {
        applyCornerVisStyle(entry, target, true);
      }
      return;
    }
    // Keep locked at 60fps until dissolve or bloom-back finishes cleanly (never drop to idle fps mid-fade)
    boostUntilMs = Math.max(boostUntilMs, tNow + 260);
    // Identical velvety exponential curve for both snow and autumn: soft unhurried fade & warm gentle bloom
    const rate = diff < 0 ? 1.85 : 1.55;
    entry.cornerVis += diff * (1 - Math.exp(-dt * rate));
    applyCornerVisStyle(entry, entry.cornerVis, false);
  };

  // === Accumulation Mode Helpers & Particle Counts ===

  const getPileAmountScale = () => {
    const raw = config && Number(config.pileAmount);
    if (!Number.isFinite(raw)) return 1;
    return Math.max(0.25, Math.min(2.5, raw / 100));
  };

  const getSnowDriftMaxH = (compact) => {
    if (!config.pile || config.pileMode === "none") return 0;
    const amt = getPileAmountScale();
    if (config.pileMode === "light") return Math.round((compact ? 3.0 : 4.4) * amt * 100) / 100;
    return Math.round((compact ? 6.8 : 10.4) * amt * 100) / 100;
  };

  const getLeafDriftMaxH = (compact) => {
    if (!config.pile || config.pileMode === "none") return 0;
    const amt = getPileAmountScale();
    if (config.pileMode === "light") {
      const ls = Math.max(0.5, Math.min(1.4, amt));
      return Math.round((compact ? 1.8 : 2.6) * ls * 100) / 100;
    }
    const hs = Math.max(0.35, Math.min(1.9, amt));
    return Math.round((compact ? 10.5 : 15.5) * hs * 100) / 100;
  };

  const computeCounts = (m) => {
    const dFactor = 0.36 + (config.density / 100) * 1.18;
    const wFactor = Math.min(1.5, Math.max(0.42, m.w / 620));
    const hFactor = Math.min(1.65, Math.max(0.76, Math.sqrt(getRimBaseY() / DEFAULT_FALL_TOP_OFFSET)));
    const compactScale = m.compact ? 0.72 : 1;
    const amt = getPileAmountScale();
    const fallCount = Math.max(5, Math.min(52, Math.round(14 * dFactor * wFactor * hFactor * compactScale)));
    const snowCount = Math.max(12, Math.min(110, Math.round(30 * dFactor * wFactor * hFactor * compactScale)));
    let pileMax = 0;
    let seedCount = 0;
    if (config.pile && config.pileMode !== "none") {
      if (config.pileMode === "light") {
        // Tidy single layer of resting leaves along the rim (older leaves softly fade out on TTL)
        const ls = Math.max(0.45, Math.min(1.6, amt));
        pileMax = Math.max(4, Math.min(30, Math.round(12 * dFactor * wFactor * compactScale * ls)));
        seedCount = Math.max(3, Math.min(pileMax, Math.round(pileMax * 0.58)));
      } else {
        // Rich, deep multi-layer leaf drifts
        const hs = Math.max(0.35, Math.min(1.85, amt));
        pileMax = Math.max(10, Math.min(120, Math.round(52 * dFactor * wFactor * compactScale * hs)));
        seedCount = Math.max(6, Math.min(pileMax, Math.round(pileMax * 0.52)));
      }
    }
    const pollenCount = Math.max(4, Math.min(28, Math.round(11 * dFactor * wFactor * hFactor)));
    return { fallCount, snowCount, pileMax, seedCount, pollenCount };
  };

  // === Shared 1D Height-Field Helpers (Snowdrift + Leaf Pile Accumulation) ===

  const getEdgeTaper = (u) => {
    const edge = 0.11;
    if (u <= 0 || u >= 1) return 0;
    if (u < edge) {
      const t = u / edge;
      const s = t * t * (3 - 2 * t);
      return s * (0.40 + 0.60 * s);
    }
    if (u > 1 - edge) {
      const t = (1 - u) / edge;
      const s = t * t * (3 - 2 * t);
      return s * (0.40 + 0.60 * s);
    }
    return 1;
  };

  const lxToDriftU = (lx, m, extraPad) => {
    const sp = getRimSpan(m, extraPad);
    if (lx < sp.startX || lx > sp.endX) return -1;
    return (lx - sp.startX) / sp.span;
  };

  const sampleDrift = (drift, lx, m, extraPad) => {
    if (!drift) return 0;
    const u = lxToDriftU(lx, m, extraPad);
    if (u < 0 || u > 1) return 0;
    const f = u * (drift.n - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(drift.n - 1, i0 + 1);
    const frac = f - i0;
    return drift.heights[i0] * (1 - frac) + drift.heights[i1] * frac;
  };

  const sampleDriftSlope = (drift, lx, m, extraPad) => {
    if (!drift) return 0;
    const sp = getRimSpan(m, extraPad);
    const step = Math.max(6, sp.span / Math.max(12, drift.n * 0.45));
    const hL = sampleDrift(drift, Math.max(sp.startX, lx - step), m, extraPad);
    const hR = sampleDrift(drift, Math.min(sp.endX, lx + step), m, extraPad);
    return (hR - hL) / (2 * step);
  };

  const depositDrift = (drift, lx, m, amount, sigmaBins, extraPad) => {
    if (!drift || amount <= 0) return;
    const u = lxToDriftU(lx, m, extraPad);
    if (u <= 0.01 || u >= 0.99) return;
    const sig = sigmaBins || 2.0;
    const rad = Math.ceil(sig * 2.1);
    const center = u * (drift.n - 1);
    const iMin = Math.max(1, Math.floor(center - rad));
    const iMax = Math.min(drift.n - 2, Math.ceil(center + rad));
    for (let i = iMin; i <= iMax; i += 1) {
      const d = (i - center) / sig;
      const g = Math.exp(-0.5 * d * d);
      const taper = getEdgeTaper(i / (drift.n - 1));
      const cur = drift.heights[i];
      const cap = drift.maxH * taper;
      if (cap <= 0.1 || cur >= cap) continue;
      const headroom = Math.max(0, 1 - cur / cap);
      drift.heights[i] = Math.min(cap, cur + amount * g * (0.28 + 0.72 * headroom));
    }
  };

  // Mass-conserving snowplow / leaf-rake displacement: carves a trough and pushes displaced mass into shoulder berms!
  const plowDrift = (drift, lx, m, depth, dirHint, conserveRatio, floorBase, extraPad) => {
    if (!drift || depth <= 0) return 0;
    const u = lxToDriftU(lx, m, extraPad);
    if (u <= 0.01 || u >= 0.99) return 0;
    const { n, heights, maxH } = drift;
    const center = u * (n - 1);
    const rad = 3.6;
    const iMin = Math.max(1, Math.floor(center - rad));
    const iMax = Math.min(n - 2, Math.ceil(center + rad));
    let scooped = 0;
    for (let i = iMin; i <= iMax; i += 1) {
      const d = (i - center) / 1.85;
      const g = Math.exp(-0.5 * d * d);
      const floorH = (floorBase || 0) * getEdgeTaper(i / (n - 1));
      const prev = heights[i];
      const next = Math.max(floorH, prev - depth * g);
      heights[i] = next;
      scooped += prev - next;
    }
    if (scooped > 0.005 && conserveRatio > 0) {
      const mass = scooped * conserveRatio;
      const bias = Math.max(-0.8, Math.min(0.8, (dirHint || 0) * 0.55));
      const rightShare = 0.5 + bias * 0.45;
      const leftShare = 1 - rightShare;
      const offsetBins = 4.5;
      const addBerm = (bc, share) => {
        if (share <= 0.04) return;
        const bMin = Math.max(1, Math.floor(bc - 2.6));
        const bMax = Math.min(n - 2, Math.ceil(bc + 2.6));
        let wSum = 0;
        for (let i = bMin; i <= bMax; i += 1) {
          const d = (i - bc) / 1.5;
          wSum += Math.exp(-0.5 * d * d);
        }
        if (wSum <= 0) return;
        const unit = (mass * share) / wSum;
        for (let i = bMin; i <= bMax; i += 1) {
          const d = (i - bc) / 1.5;
          const taper = getEdgeTaper(i / (n - 1));
          heights[i] = Math.min(maxH * 1.12 * taper, heights[i] + unit * Math.exp(-0.5 * d * d));
        }
      };
      addBerm(center + offsetBins, rightShare);
      addBerm(center - offsetBins, leftShare);
    }
    return scooped;
  };

  // Angle-of-repose relaxation: preserves crisp sculpted dunes & leaf hillocks instead of flattening them!
  const relaxDriftField = (drift, dt, reposeDelta, softTargetFrac, smoothCoeff, relaxCoeff) => {
    if (!drift || dt <= 0) return;
    const { n, heights, scratch, maxH } = drift;
    const slumpRate = Math.min(0.32, dt * 2.4);
    const microSmooth = Math.min(0.10, dt * smoothCoeff);
    const relaxRate = Math.min(0.08, dt * relaxCoeff);
    scratch.set(heights);
    scratch[0] = 0;
    scratch[n - 1] = 0;
    for (let i = 1; i < n - 1; i += 1) {
      const h = heights[i];
      const dL = h - heights[i - 1];
      const dR = h - heights[i + 1];
      let delta = 0;
      if (dL > reposeDelta) {
        const flow = (dL - reposeDelta) * slumpRate * 0.45;
        delta -= flow;
        scratch[i - 1] += flow;
      }
      if (dR > reposeDelta) {
        const flow = (dR - reposeDelta) * slumpRate * 0.45;
        delta -= flow;
        scratch[i + 1] += flow;
      }
      // Subtle smoothing to prevent single-bin spikes
      const avg = (heights[i - 1] + h * 2 + heights[i + 1]) * 0.25;
      delta += (avg - h) * microSmooth;
      scratch[i] += delta;
    }
    for (let i = 1; i < n - 1; i += 1) {
      const taper = getEdgeTaper(i / (n - 1));
      const cap = maxH * taper;
      let next = scratch[i];
      const softTarget = maxH * softTargetFrac * taper;
      if (next > softTarget) {
        next -= (next - softTarget) * relaxRate;
      }
      heights[i] = Math.max(0, Math.min(cap * 1.10, next));
    }
    heights[0] = 0;
    heights[n - 1] = 0;
  };

  const resampleDriftIfNeeded = (drift, nextN, nextMaxH, clampShrinkOnly = false) => {
    if (!drift) return null;
    if (drift.n === nextN && drift.maxH === nextMaxH) return drift;
    const oldN = drift.n;
    const oldH = drift.heights;
    const rawScale = drift.maxH > 0 ? nextMaxH / drift.maxH : 1;
    const scaleH = clampShrinkOnly ? Math.min(1, rawScale) : rawScale;
    const heights = new Float32Array(nextN);
    for (let i = 0; i < nextN; i += 1) {
      const u = i / (nextN - 1);
      const f = u * (oldN - 1);
      const i0 = Math.floor(f);
      const i1 = Math.min(oldN - 1, i0 + 1);
      const frac = f - i0;
      heights[i] = Math.min(nextMaxH * getEdgeTaper(u), (oldH[i0] * (1 - frac) + oldH[i1] * frac) * scaleH);
    }
    drift.n = nextN;
    drift.maxH = nextMaxH;
    drift.heights = heights;
    drift.scratch = new Float32Array(nextN);
    drift.xs = new Float32Array(nextN);
    drift.baseYs = new Float32Array(nextN);
    drift.topYs = new Float32Array(nextN);
    if (drift.backYs) drift.backYs = new Float32Array(nextN);
    return drift;
  };

  const createSnowDrift = (entry) => {
    const m = entry.metrics;
    const n = m.compact ? 68 : 96;
    const maxH = getSnowDriftMaxH(m.compact) || (m.compact ? 6.8 : 10.4);
    const isLightPile = config.pileMode === "light";
    const amtScale = getPileAmountScale();
    const heights = new Float32Array(n);
    const seed = entry.seed || 0;
    const densityBoost = (0.64 + (config.density / 100) * 0.56) * (isLightPile ? 0.48 : 1.08) * amtScale;
    const capRatio = isLightPile ? 0.60 : 0.78;
    for (let i = 0; i < n; i += 1) {
      const u = i / (n - 1);
      const taper = getEdgeTaper(u);
      const wave =
        2.95 +
        Math.sin(u * Math.PI * 2.4 + seed) * (isLightPile ? 0.85 : 1.52) +
        Math.sin(u * Math.PI * 5.6 + seed * 1.7) * (isLightPile ? 0.48 : 0.90) +
        Math.cos(u * Math.PI * 10.8 + seed * 0.8) * 0.42 +
        Math.sin(u * Math.PI * 19.4 + seed * 2.3) * 0.16;
      heights[i] = Math.max(isLightPile ? 0.28 : 0.48, Math.min(maxH * capRatio, wave * densityBoost * (m.compact ? 0.78 : 1))) * taper;
    }
    const glints = [];
    const glintCount = m.compact ? 5 : (isLightPile ? 6 : 9);
    for (let i = 0; i < glintCount; i += 1) {
      glints.push({
        u: rand(0.10, 0.90),
        phase: rand(0, Math.PI * 2),
        speed: rand(1.1, 2.5),
        r: rand(0.95, isLightPile ? 1.55 : 1.85),
      });
    }
    return {
      n,
      maxH,
      heights,
      scratch: new Float32Array(n),
      xs: new Float32Array(n),
      baseYs: new Float32Array(n),
      topYs: new Float32Array(n),
      backYs: new Float32Array(n),
      glints,
    };
  };

  const createLeafDrift = (entry) => {
    const m = entry.metrics;
    const n = m.compact ? 60 : 88;
    const maxH = getLeafDriftMaxH(m.compact) || (m.compact ? 1.8 : 2.6);
    return {
      n,
      maxH,
      heights: new Float32Array(n),
      scratch: new Float32Array(n),
      xs: new Float32Array(n),
      baseYs: new Float32Array(n),
      topYs: new Float32Array(n),
    };
  };

  // === Spawners ===

  const spawnSnowFlake = (entry, randomY) => {
    const m = entry.metrics;
    const cw = m.w + FALL_PAD_X * 2;
    const z = rand(0.24, 1.0);
    const roll = Math.random();
    let kind = "bokeh";
    if (z >= 0.68 && roll < 0.56) kind = "crystal";
    else if (z >= 0.86 && roll < 0.78) kind = "disc";
    else if (z < 0.68 && roll < 0.16) kind = "crystal";

    const sizeBase = kind === "crystal"
      ? (m.compact ? rand(3.1, 5.2) : rand(3.6, 6.4))
      : kind === "disc"
        ? (m.compact ? rand(2.6, 4.1) : rand(3.1, 4.9))
        : (m.compact ? rand(1.3, 3.0) : rand(1.5, 3.7));
    const windBias = (config.wind / 100) * 44;
    const fadeInDur = rand(0.48, 0.86);
    const rimBaseY = getRimBaseY();
    const spawnBand = Math.min(34, Math.max(14, rimBaseY * 0.22));
    return {
      kind,
      variantIdx: Math.floor(Math.random() * (kind === "crystal" ? 12 : 3)),
      x: rand(Math.max(26, FALL_PAD_X - 12 - windBias * 0.65), Math.min(cw - 26, cw - FALL_PAD_X + 12)),
      y: randomY ? rand(Math.min(22, rimBaseY * 0.2), Math.max(26, rimBaseY - 10)) : rand(8, spawnBand),
      z,
      size: sizeBase * (0.60 + 0.50 * z),
      vy: rand(12, 25) * (0.50 + 0.62 * z),
      vxExtra: 0,
      vyExtra: 0,
      swayPhase: rand(0, Math.PI * 2),
      swaySpeed: rand(0.95, 2.1),
      swayAmp: rand(6, 16) * (0.52 + 0.52 * z),
      rot: rand(0, Math.PI * 2),
      // Gentle serene drift rotation prevents pixel-crawl shimmer on crisp crystalline snowflakes
      rotSpeed: kind === "crystal" ? rand(-0.28, 0.28) : 0,
      driftX: 0,
      driftY: 0,
      spinExtra: 0,
      alphaScale: kind === "crystal" ? (0.58 + 0.40 * z) : (kind === "disc" ? (0.34 + 0.36 * z) : (0.34 + 0.56 * z)),
      age: randomY ? fadeInDur : 0,
      fadeInDur,
      cursorTouch: 0,
      fadeOut: 0,
      fadeRate: 1.65,
      fading: false,
      excessRetire: false,
    };
  };

  const spawnSnowPuff = (entry, x, y, count, vxBase, vyBase) => {
    for (let i = 0; i < count; i += 1) {
      entry.sparks.push({
        x: x + rand(-9, 9),
        y: y - rand(0.5, 4.5),
        vx: vxBase + rand(-20, 24) + (config.wind / 100) * 14,
        vy: vyBase - rand(10, 28),
        r: rand(2.2, 4.8),
        life: 0,
        maxLife: rand(0.45, 0.96),
        isSnowPuff: true,
      });
    }
    if (entry.sparks.length > 42) entry.sparks.splice(0, entry.sparks.length - 42);
  };

  const spawnFallingLeaf = (entry, randomY) => {
    const m = entry.metrics;
    const cw = m.w + FALL_PAD_X * 2;
    const palPack = getPalettePack();
    const z = rand(0.36, 1.0);
    const species = pickSpecies(palPack.weights);
    const spScale = species === "aspen" ? 0.84 : (species === "birch" ? 0.94 : (species === "maple" ? 1.08 : 1.0));
    const sizeBase = (m.compact ? rand(4.8, 7.6) : rand(5.8, 10.2)) * spScale;
    const windBias = (config.wind / 100) * 50;
    const fadeInDur = rand(0.50, 0.88);
    const isTumbler = Math.random() < 0.24; // ~76% graceful pendulum gliders, ~24% breezy tumblers
    return {
      species,
      colorIdx: Math.floor(Math.random() * palPack.tone.leaves.length),
      x: rand(Math.max(28, FALL_PAD_X - 12 - windBias * 0.65), Math.min(cw - 28, cw - FALL_PAD_X + 12)),
      y: randomY ? rand(Math.min(24, getRimBaseY() * 0.22), Math.max(28, getRimBaseY() - 12)) : rand(8, Math.min(36, Math.max(16, getRimBaseY() * 0.24))),
      z,
      size: sizeBase * (0.64 + 0.44 * z),
      vy: rand(13, 23) * (0.62 + 0.50 * z),
      vxExtra: 0,
      vyExtra: 0,
      spinExtra: 0,
      swayPhase: rand(0, Math.PI * 2),
      swaySpeed: rand(1.35, 2.55),
      swayAmp: rand(12, 27) * (0.62 + 0.48 * z),
      flutterPhase: rand(0, Math.PI * 2),
      flutterSpeed: rand(2.6, 4.4),
      isTumbler,
      baseTilt: rand(-0.45, 0.45),
      roll: rand(0, Math.PI * 2),
      rollSpeed: isTumbler ? rand(-2.1, 2.1) : rand(-0.42, 0.42),
      // Only tumbling leaves turn edge-on. Gliders rock around one face.
      pitch: isTumbler ? rand(0, Math.PI * 2) : rand(-0.74, 0.74),
      driftX: 0,
      driftY: 0,
      pitchSpeed: (isTumbler ? rand(1.8, 3.2) : rand(0.75, 1.65)) * (Math.random() < 0.5 ? 1 : -1),
      canSettle: Math.random() < (0.72 + 0.20 * z),
      alphaScale: 0.50 + 0.49 * z,
      age: randomY ? fadeInDur : 0,
      fadeInDur,
      cursorTouch: 0,
      fadeOut: 0,
      fadeRate: 1.5,
      fading: false,
      excessRetire: false,
    };
  };

  const spawnPollen = (entry, randomY) => {
    const m = entry.metrics;
    const cw = m.w + FALL_PAD_X * 2;
    const paletteLen = config.mode === "snow"
      ? getSnowTheme().mist.length
      : getPalettePack().tone.pollen.length;
    const fadeInDur = rand(0.6, 1.05);
    return {
      x: rand(Math.max(22, FALL_PAD_X - 20), Math.min(cw - 22, cw - FALL_PAD_X + 20)),
      y: randomY ? rand(Math.min(20, getRimBaseY() * 0.2), Math.max(24, getRimBaseY() - 6)) : rand(8, Math.min(34, Math.max(14, getRimBaseY() * 0.22))),
      r: rand(1.1, 2.5) * (m.compact ? 0.85 : 1),
      vy: rand(4, 10),
      vxExtra: 0,
      vyExtra: 0,
      phase: rand(0, Math.PI * 2),
      freq: rand(0.9, 2.1),
      colorIdx: Math.floor(Math.random() * paletteLen),
      alpha: rand(0.18, 0.50),
      age: randomY ? fadeInDur : 0,
      fadeInDur,
      cursorTouch: 0,
      fadeOut: 0,
      fading: false,
      excessRetire: false,
    };
  };

  // === Physical Cursor Repulsion + Vortex Swirl Wake ===

  const getCursorStrength = () => {
    const raw = Number(config.cursorStrength);
    if (!Number.isFinite(raw)) return 1;
    return Math.max(0.1, Math.min(2.0, raw / 100));
  };

  const getEntryLocalPointer = (entry) => {
    if (!config.cursorRepel || !pointer.active) return null;
    const m = entry.metrics;
    if (!m) return null;
    const strength = getCursorStrength();
    const baseR = m.compact ? REPEL_RADIUS_COMPACT : REPEL_RADIUS;
    const R = baseR * (0.72 + 0.28 * strength);
    let originLeft;
    let originTop;
    if (entry.fixedMode && Number.isFinite(entry.fallOriginLeft) && Number.isFinite(entry.fallOriginTop)) {
      originLeft = entry.fallOriginLeft;
      originTop = entry.fallOriginTop;
    } else {
      const rect = entry.cachedRect || m.rect;
      if (!rect || !Number.isFinite(rect.left) || !Number.isFinite(rect.top)) return null;
      originLeft = rect.left + (m.xOffset || 0) - FALL_PAD_X;
      originTop = rect.top - getFallTopOffset() + (m.snowY || 0);
    }
    const px = pointer.clientX - originLeft;
    const py = pointer.clientY - originTop;
    const cw = m.w + FALL_PAD_X * 2;
    if (px < -R || px > cw + R || py < -R || py > getFallCanvasHeight() + R) return null;
    return { x: px, y: py, R, strength, vx: pointer.vx, vy: pointer.vy };
  };

  const applyCursorRepel = (pt, lp, dt, isLeaf) => {
    const dx = pt.x - lp.x;
    const dy = pt.y - lp.y;
    const distSq = dx * dx + dy * dy;
    const rSq = lp.R * lp.R;
    if (distSq >= rSq) return false;
    const dist = Math.sqrt(distSq);
    let nx;
    let ny;
    if (dist < 0.001) {
      nx = lp.vx >= 0 ? 1 : -1;
      ny = -0.35;
    } else {
      nx = dx / dist;
      ny = dy / dist;
    }
    const u = 1 - dist / lp.R;
    const weight = u * u;
    const strength = lp.strength || 1;
    const depthScale = 0.65 + 0.45 * (pt.z || 0.8);
    const pSpeed = Math.hypot(lp.vx, lp.vy);

    const radialPush = (isLeaf ? 175 : 150) * strength * weight * depthScale * dt;
    const wakeGain = (isLeaf ? 0.90 : 0.96) * strength * weight * depthScale * dt;

    // Subtle tangential vortex curl behind fast cursor sweeps (sign from cross product of motion × offset)
    let swirlX = 0;
    let swirlY = 0;
    if (pSpeed > 35 && dist > 3) {
      const cross = lp.vx * ny - lp.vy * nx;
      const swirlSign = cross >= 0 ? 1 : -1;
      const swirlMag = Math.min(85, pSpeed * 0.16) * (isLeaf ? 1.15 : 0.9) * strength * weight * (1 - u * 0.45) * dt;
      swirlX = -ny * swirlSign * swirlMag;
      swirlY = nx * swirlSign * swirlMag;
    }

    pt.vxExtra = (pt.vxExtra || 0) + nx * radialPush + lp.vx * wakeGain + swirlX;
    pt.vyExtra = (pt.vyExtra || 0) + ny * radialPush * 0.86 + lp.vy * wakeGain * 0.72 + swirlY;

    const maxV = (isLeaf ? 158 : 132) * (0.65 + 0.45 * strength);
    const mag = Math.hypot(pt.vxExtra, pt.vyExtra);
    if (mag > maxV) {
      const s = maxV / mag;
      pt.vxExtra *= s;
      pt.vyExtra *= s;
    }

    // Immediate silky parting impulse so leaves & flakes visibly yield to the pointer without teleporting
    pt.x += nx * radialPush * 0.18;
    pt.y += ny * radialPush * 0.10;

    if (config.cursorFade) {
      pt.cursorTouch = Math.min(2.5, (pt.cursorTouch || 0) + weight * strength * dt * (1.28 + Math.min(2.4, pSpeed / 240)));
    } else {
      pt.cursorTouch = 0;
    }

    if (isLeaf) {
      const torque = (nx * 2.1 + lp.vx * 0.0052) * strength * weight * dt * 5.6;
      const maxSpin = 5.0 * (0.7 + 0.35 * strength);
      pt.spinExtra = Math.max(-maxSpin, Math.min(maxSpin, (pt.spinExtra || 0) + torque));
    } else if (pt.kind === "crystal") {
      const torque = (nx * 1.2 + lp.vx * 0.0028) * strength * weight * dt * 3.2;
      const maxSpin = 2.9 * (0.7 + 0.35 * strength);
      pt.spinExtra = Math.max(-maxSpin, Math.min(maxSpin, (pt.spinExtra || 0) + torque));
    }
    return true;
  };

  // === Multi-Layer Autumn Leaf Pile Accumulation ===

  const createSettledLeaf = (entry, lx, species, colorIdx, size, instant, stackHOverride) => {
    const m = entry.metrics;
    const sp = getRimSpan(m, 2);
    const clampedLx = Math.max(sp.startX, Math.min(sp.endX, lx));
    const rim = computeRimPointInto(clampedLx, m.w, m.rL, m.rR, rimScratch);
    const localH = typeof stackHOverride === "number"
      ? stackHOverride
      : (entry.leafDrift ? sampleDrift(entry.leafDrift, clampedLx, m, 2) : 0);
    const slopeAng = entry.leafDrift ? Math.atan(sampleDriftSlope(entry.leafDrift, clampedLx, m, 2)) * 0.72 : 0;
    const tiltOffset = rand(-0.42, 0.42) + (Math.random() < 0.45 ? 0 : Math.PI * 0.10 * (Math.random() < 0.5 ? -1 : 1));
    const finalSize = size * rand(0.95, 1.11);
    const stackH = Math.max(0, localH);
    const isLightPile = config.pileMode === "light";
    const maxAge = isLightPile ? rand(11, 20) : 0;
    const initAge = instant
      ? (isLightPile ? rand(1.0, Math.max(2.0, maxAge * 0.62)) : rand(1.0, 12.0))
      : 0;
    return {
      species,
      colorIdx,
      lxRatio: sp.span > 0 ? (clampedLx - sp.startX) / sp.span : 0.5,
      lx: clampedLx,
      vxSlide: 0,
      slideFromCursor: false,
      yOffset: rand(-0.6, 0.5),
      stackH,
      renderH: stackH,
      stackFrac: entry.leafDrift && entry.leafDrift.maxH > 0 ? Math.min(1, stackH / entry.leafDrift.maxH) : 0,
      rimY: rim.y,
      rimAngle: rim.angle,
      slopeAngle: slopeAng,
      size: finalSize,
      roll: rim.angle + slopeAng + tiltOffset,
      tiltOffset,
      wobble: 0,
      wobbleVel: 0,
      rustlePhase: rand(0, Math.PI * 2),
      rustleFreq: rand(0.4, 1.3),
      squashY: rand(0.44, 0.70),
      isBack: Math.random() < 0.24,
      age: initAge,
      maxAge,
      retireRate: isLightPile ? 0.34 : 0.58,
      alpha: instant ? rand(0.86, 0.98) : 0.96,
      depthShade: 0.84 + Math.min(0.16, stackH * 0.025),
      retiring: false,
      bornAt: simTime,
    };
  };

  const seedInitialPile = (entry) => {
    entry.pile = [];
    if (!config.pile || config.pileMode === "none") {
      entry.leafDrift = null;
      entry.pileSeeded = false;
      return;
    }
    entry.pileSeeded = true;
    entry.leafDrift = createLeafDrift(entry);
    const m = entry.metrics;
    const isLightPile = config.pileMode === "light";
    const { seedCount } = computeCounts(m);
    const palPack = getPalettePack();
    const sp = getRimSpan(m, 2);
    const seed = entry.seed || 0;
    // "light": even 1-layer rim scatter; "heavy": organic clustering into 2-3 lush starter drifts
    for (let i = 0; i < seedCount; i += 1) {
      const baseSlot = (i + rand(0.14, 0.86)) / Math.max(1, seedCount);
      const clusterPull = Math.sin(baseSlot * Math.PI * 3.0 + seed) * (isLightPile ? 0.02 : 0.068);
      const u = Math.max(0.04, Math.min(0.96, baseSlot + clusterPull));
      const lx = sp.startX + u * sp.span;
      const species = pickSpecies(palPack.weights);
      const ci = Math.floor(Math.random() * palPack.tone.leaves.length);
      const spScale = species === "aspen" ? 0.84 : (species === "birch" ? 0.94 : (species === "maple" ? 1.08 : 1.0));
      const sz = (m.compact ? rand(4.9, 7.0) : rand(5.8, 8.8)) * spScale;
      const prevH = sampleDrift(entry.leafDrift, lx, m, 2);
      const addH = isLightPile ? (0.20 + sz * 0.032) : (0.78 + sz * 0.13);
      depositDrift(entry.leafDrift, lx, m, addH, isLightPile ? 1.85 : 2.45, 2);
      const initStackH = isLightPile ? Math.min(entry.leafDrift.maxH * 0.65, prevH * 0.38) : prevH * 0.85;
      entry.pile.push(createSettledLeaf(entry, lx, species, ci, sz, true, initStackH));
    }
    entry.pile.sort((a, b) => a.stackH - b.stackH);
  };

  const syncPileGeometry = (entry) => {
    const m = entry.metrics;
    let heightScale = 1;
    if (config.mode === "autumn" && config.pile && config.pileMode !== "none" && entry.leafDrift) {
      const prevMaxH = entry.leafDrift.maxH || 1;
      const wantN = m.compact ? 60 : 88;
      const wantMaxH = getLeafDriftMaxH(m.compact) || (m.compact ? 1.8 : 2.6);
      if (prevMaxH !== wantMaxH) heightScale = Math.min(1, wantMaxH / prevMaxH);
      resampleDriftIfNeeded(entry.leafDrift, wantN, wantMaxH, true);
    }
    const sp = getRimSpan(m, 2);
    for (let i = 0; i < entry.pile.length; i += 1) {
      const p = entry.pile[i];
      const u = Math.max(0, Math.min(1, p.lxRatio));
      p.lx = sp.startX + u * sp.span;
      p.lxRatio = u;
      if (heightScale !== 1) {
        p.stackH = Math.max(0, (p.stackH || 0) * heightScale);
        p.renderH = Math.max(0, (p.renderH || 0) * heightScale);
      }
      const rim = computeRimPointInto(p.lx, m.w, m.rL, m.rR, rimScratch);
      p.rimY = rim.y;
      p.rimAngle = rim.angle;
      const slopeAng = entry.leafDrift ? Math.atan(sampleDriftSlope(entry.leafDrift, p.lx, m, 2)) * 0.72 : 0;
      p.slopeAngle = slopeAng;
      p.roll = rim.angle + slopeAng + p.tiltOffset;
    }
  };

  const settleLeafOnRim = (entry, leaf, pileMax) => {
    if (!config.pile || config.pileMode === "none" || pileMax <= 0) return;
    if (!entry.leafDrift) entry.leafDrift = createLeafDrift(entry);
    const m = entry.metrics;
    const isLightPile = config.pileMode === "light";
    const sp = getRimSpan(m, 2);
    let lx = Math.max(sp.startX, Math.min(sp.endX, leaf.x - FALL_PAD_X));
    const uInit = sp.span > 0 ? (lx - sp.startX) / sp.span : 0.5;

    if (isLightPile) {
      // Gently nudge away from immediate neighbor so "light" mode spreads cleanly into ~1 leaf layer
      let leftCrowd = 0;
      let rightCrowd = 0;
      let directOverlap = false;
      for (let i = 0; i < entry.pile.length; i += 1) {
        const ex = entry.pile[i];
        if (ex.retiring) continue;
        const dx = ex.lx - lx;
        const adx = Math.abs(dx);
        if (adx < 14) directOverlap = true;
        if (adx < 34) {
          if (dx < 0) leftCrowd += 1;
          else rightCrowd += 1;
        }
      }
      if (directOverlap) {
        const nudgeDir = leftCrowd <= rightCrowd ? -1 : 1;
        const minSafe = sp.startX + sp.span * 0.04;
        const maxSafe = sp.endX - sp.span * 0.04;
        lx = Math.max(minSafe, Math.min(maxSafe, lx + nudgeDir * rand(12, 22)));
      }
    } else if (uInit > 0.13 && uInit < 0.87) {
      // Angle-of-repose landing slide (skip inside outer edge taper ramps so leaves never dump onto startX/endX!)
      const slope = sampleDriftSlope(entry.leafDrift, lx, m, 2);
      if (Math.abs(slope) > 0.14) {
        const minSafe = sp.startX + sp.span * 0.08;
        const maxSafe = sp.endX - sp.span * 0.08;
        lx = Math.max(minSafe, Math.min(maxSafe, lx - Math.sign(slope) * Math.min(11, Math.abs(slope) * rand(13, 22))));
      }
    }

    // Gently compact nearby underlying leaves downward under the new leaf's weight so the base layer
    // ALWAYS stays grounded on rim.y (prevents a levitating floating ribbon in long sessions!).
    for (let i = 0; i < entry.pile.length; i += 1) {
      const existing = entry.pile[i];
      if (existing.retiring) continue;
      const distX = Math.abs(existing.lx - lx);
      if (distX < 28 && existing.stackH > 0) {
        const w = 1 - distX / 28;
        existing.stackH = Math.max(0, existing.stackH * (1 - (isLightPile ? 0.30 : 0.16) * w) - 0.18 * w);
      }
    }

    const beforeH = sampleDrift(entry.leafDrift, lx, m, 2);
    const depositAmt = isLightPile ? (0.22 + leaf.size * 0.038) : (0.86 + leaf.size * 0.145);
    depositDrift(entry.leafDrift, lx, m, depositAmt, isLightPile ? 1.85 : 2.50, 2);
    const uFinal = sp.span > 0 ? (lx - sp.startX) / sp.span : 0.5;
    const capH = entry.leafDrift.maxH * getEdgeTaper(uFinal);
    const landingH = isLightPile
      ? Math.min(Math.max(0, capH * 0.72), beforeH * 0.42 + rand(0, 0.22))
      : Math.min(Math.max(0, capH * 0.94), beforeH * 0.86 + rand(0, 0.55));

    const settled = createSettledLeaf(entry, lx, leaf.species, leaf.colorIdx, leaf.size, false, landingH);
    settled.isBack = Math.cos(leaf.pitch || 0) < -0.15;
    // Blend from the actual impact pose even when the pile nudges
    // the resting point away from an occupied spot.
    settled.landX = leaf.x - FALL_PAD_X - settled.lx;
    settled.landRoll = Math.atan2(Math.sin(leaf.roll - settled.roll), Math.cos(leaf.roll - settled.roll));
    settled.landScale = Math.max(0.18, Math.abs(Math.cos(leaf.pitch)));
    entry.pile.push(settled);

    // Keep pile depth-sorted bottom-to-top so upper sunlit leaves layer cleanly over lower leaves
    entry.pile.sort((a, b) => (a.stackH - b.stackH) || (a.bornAt - b.bornAt));

    // Smart local-crowding compaction: when above pileMax, retire the oldest middle/buried leaf
    // in the MOST CROWDED spot (preserving lone leaves on bare rim & a grounded base layer near stackH=0!).
    let activeCount = 0;
    for (let i = 0; i < entry.pile.length; i += 1) {
      if (!entry.pile[i].retiring) activeCount += 1;
    }
    while (activeCount > pileMax) {
      let bestIdx = -1;
      let bestScore = -1e9;
      for (let i = 0; i < entry.pile.length; i += 1) {
        const cand = entry.pile[i];
        if (cand.retiring || cand === settled) continue;
        let neighbors = 0;
        let belowSameSpot = 0;
        for (let j = 0; j < entry.pile.length; j += 1) {
          if (i === j || entry.pile[j].retiring) continue;
          const dx = Math.abs(entry.pile[j].lx - cand.lx);
          if (dx < 20) {
            neighbors += 1;
            if (entry.pile[j].stackH < cand.stackH - 0.15) belowSameSpot += 1;
          }
        }
        // Favor high local crowding, avoid stripping the sole floor leaf when stackH < 0.8
        const keepFloorBonus = (cand.stackH < 0.8 && belowSameSpot === 0 && neighbors < 4) ? -3.5 : 0;
        const ageScore = Math.min(4, (simTime - (cand.bornAt || 0)) * 0.08);
        const buryScore = (1 - (cand.stackFrac || 0)) * 1.4;
        const score = neighbors * 2.2 + buryScore + ageScore + keepFloorBonus;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      entry.pile[bestIdx].retiring = true;
      activeCount -= 1;
    }
  };

  const liftPileLeafAt = (entry, idx, vxHint, vyHint, strong, fromCursor) => {
    if (idx < 0 || idx >= entry.pile.length) return false;
    const p = entry.pile.splice(idx, 1)[0];
    if (entry.leafDrift) {
      plowDrift(entry.leafDrift, p.lx, entry.metrics, 0.36 + p.size * 0.045, Number.isFinite(vxHint) ? Math.sign(vxHint) : 0, 0.25, 0, 2);
    }
    const dir = Number.isFinite(vxHint) && Math.abs(vxHint) > 10
      ? (vxHint > 0 ? 1 : -1)
      : (config.wind > 8 ? 1 : (Math.random() < 0.5 ? -1 : 1));
    const vxBase = Number.isFinite(vxHint)
      ? Math.max(-92, Math.min(92, vxHint * 0.20)) + dir * rand(12, 28)
      : dir * rand(strong ? 26 : 14, strong ? 64 : 34);
    const vyBase = Number.isFinite(vyHint)
      ? -rand(24, 52) + Math.max(-24, Math.min(6, vyHint * 0.08))
      : -rand(strong ? 32 : 18, strong ? 58 : 34);
    const restLift = Math.max(0.9, p.size * p.squashY * 0.46);
    entry.lifted.push({
      species: p.species,
      colorIdx: p.colorIdx,
      x: FALL_PAD_X + p.lx,
      y: p.rimY - (p.renderH || 0) - restLift - 1,
      z: 0.94,
      size: p.size,
      vx: vxBase,
      vy: vyBase,
      vxExtra: 0,
      vyExtra: 0,
      spinExtra: 0,
      swayPhase: rand(0, Math.PI * 2),
      swaySpeed: rand(1.9, 3.2),
      swayAmp: rand(12, 24),
      roll: p.roll + (p.wobble || 0),
      rollSpeed: dir * rand(1.8, 4.4),
      pitch: p.isBack ? rand(2.1, 2.9) : rand(0.2, 1.0),
      pitchSpeed: rand(2.2, 4.8) * (Math.random() < 0.5 ? 1 : -1),
      life: 0,
      maxLife: config.cursorFade && fromCursor ? rand(1.3, 2.1) : rand(5.5, 8.5),
      cursorFadeMode: Boolean(config.cursorFade && fromCursor),
      cursorTouch: 0,
      fading: false,
      fadeOut: 0,
      fadeRate: 1.1,
      alpha: Math.min(0.98, Math.max(0.75, p.alpha)),
      canResettle: true,
    });
    // Softly retire oldest excess lifted leaf instead of instant popping with .shift()
    const LIFT_CAP = 18;
    if (entry.lifted.length > LIFT_CAP) {
      for (let k = 0; k < entry.lifted.length - LIFT_CAP; k += 1) {
        if (!entry.lifted[k].fading) {
          entry.lifted[k].fading = true;
          entry.lifted[k].fadeRate = 2.0;
        }
      }
      if (entry.lifted.length > LIFT_CAP + 8) entry.lifted.shift();
    }
    return true;
  };

  const liftPileLeaf = (entry, strong) => {
    // Prefer lifting top-layer exposed leaves
    const candidates = [];
    for (let i = 0; i < entry.pile.length; i += 1) {
      if (!entry.pile[i].retiring && entry.pile[i].alpha > 0.5) candidates.push(i);
    }
    if (candidates.length === 0) return false;
    // Bias toward upper half of depth-sorted pile
    const start = Math.floor(candidates.length * 0.45);
    const pick = candidates[start + Math.floor(Math.random() * (candidates.length - start))];
    return liftPileLeafAt(entry, pick, NaN, NaN, strong, false);
  };

  const triggerTypingGust = (entry, ev) => {
    if (destroyed || !active || isHostModalPaused()) return;
    const inpType = ev && typeof ev.inputType === "string" ? ev.inputType : "";
    const isLineBreak = inpType === "insertLineBreak" || inpType === "insertParagraph";
    const wantsThrottle = isLineBreak || Boolean(ev && ev.repeat);
    entry.cornerFadeDirty = true;
    if (wantsThrottle) entry.pendingCornerThrottle = true;
    if (reducedMotion) {
      if (entry.cornerFadeTimer === null) {
        if (win && typeof win.setTimeout === "function") {
          entry.cornerFadeTimer = win.setTimeout(() => {
            entry.cornerFadeTimer = null;
            if (destroyed || !active || !targets.has(entry.outer) || isHostModalPaused()) return;
            const thr = Boolean(entry.pendingCornerThrottle);
            entry.cornerFadeDirty = false;
            entry.pendingCornerThrottle = false;
            updateCornerFade(entry, false, false, thr);
          }, 100);
        } else {
          entry.cornerFadeDirty = false;
          entry.pendingCornerThrottle = false;
          updateCornerFade(entry, false, false, wantsThrottle);
        }
      }
      return;
    }
    ensureRafRunning();
    if (!config.typingGust) return;
    const t = nowMs();
    boostUntilMs = Math.max(boostUntilMs, t + 950);
    const gustCooldown = isLineBreak ? 380 : 140;
    if (t - entry.lastGustAt < gustCooldown) return;
    entry.lastGustAt = t;

    entry.gustEnergy = Math.min(1.6, entry.gustEnergy + 0.55);
    const m = entry.metrics;
    const spSpan = getRimSpan(m, 0);
    const lx = rand(spSpan.startX + 8, Math.max(spSpan.startX + 14, spSpan.endX - 8));
    const sx = FALL_PAD_X + lx;
    const rim = computeRimPointInto(lx, m.w, m.rL, m.rR, rimScratch);

    if (config.mode === "snow") {
      let crestY = rim.y;
      if (config.pile && entry.snowDrift) {
        crestY = rim.y - sampleDrift(entry.snowDrift, lx, m, 0);
        plowDrift(entry.snowDrift, lx, m, rand(0.24, 0.46), config.wind >= 25 ? 1 : 0, 0.45, 0.65, 0);
      }
      spawnSnowPuff(entry, sx, crestY, 4, 0, -5);
      ensureRafRunning();
      return;
    }

    if (config.pile && entry.pile.length > 0) {
      const liftNum = Math.random() < 0.35 && entry.pile.length > 2 ? 2 : 1;
      for (let i = 0; i < liftNum; i += 1) {
        if (entry.pile.length === 0) break;
        liftPileLeaf(entry, true);
      }
    }
    // Delicate warm bokeh sparkle motes near rim
    const crestY = entry.leafDrift ? rim.y - sampleDrift(entry.leafDrift, lx, m, 2) : rim.y;
    for (let i = 0; i < 3; i += 1) {
      entry.sparks.push({
        x: sx + rand(-18, 18),
        y: crestY - rand(1, 7),
        vx: rand(-18, 32) + (config.wind / 100) * 20,
        vy: -rand(14, 34),
        r: rand(2.0, 4.0),
        life: 0,
        maxLife: rand(0.55, 1.05),
        isSnowPuff: false,
      });
    }
    if (entry.sparks.length > 42) entry.sparks.splice(0, entry.sparks.length - 42);
    ensureRafRunning();
  };

  // Soft particle reconciliation: fades excess particles out gently instead of abruptly popping on resize/slider drag
  const softTrimParticles = (arr, targetCount, isPile) => {
    let alive = 0;
    for (let i = 0; i < arr.length; i += 1) {
      if (isPile ? !arr[i].retiring : !arr[i].excessRetire) alive += 1;
    }
    if (alive <= targetCount) return;
    for (let i = 0; i < arr.length && alive > targetCount; i += 1) {
      const item = arr[i];
      if (isPile) {
        if (!item.retiring) {
          item.retiring = true;
          alive -= 1;
        }
      } else if (!item.excessRetire) {
        item.excessRetire = true;
        item.fading = true;
        item.fadeRate = Math.max(item.fadeRate || 1.6, 2.0);
        alive -= 1;
      }
    }
  };

  const reconcileParticleCounts = (entry) => {
    const m = entry.metrics;
    const { fallCount, snowCount, pileMax, pollenCount } = computeCounts(m);
    if (config.mode === "snow") {
      entry.leaves = [];
      entry.pile = [];
      entry.leafDrift = null;
      entry.lifted = [];
      let aliveSnow = 0;
      for (let i = 0; i < entry.snowFlakes.length; i += 1) {
        if (!entry.snowFlakes[i].excessRetire) aliveSnow += 1;
      }
      while (aliveSnow < snowCount) {
        entry.snowFlakes.push(spawnSnowFlake(entry, true));
        aliveSnow += 1;
      }
      softTrimParticles(entry.snowFlakes, snowCount, false);

      const mistCap = Math.max(3, Math.round(pollenCount * 0.72));
      let aliveMist = 0;
      for (let i = 0; i < entry.pollen.length; i += 1) {
        if (!entry.pollen[i].excessRetire) aliveMist += 1;
      }
      while (aliveMist < mistCap) {
        entry.pollen.push(spawnPollen(entry, true));
        aliveMist += 1;
      }
      softTrimParticles(entry.pollen, mistCap, false);

      if (!config.pile || config.pileMode === "none") {
        entry.snowDrift = null;
      } else if (!entry.snowDrift) {
        entry.snowDrift = createSnowDrift(entry);
      } else {
        resampleDriftIfNeeded(entry.snowDrift, m.compact ? 68 : 96, getSnowDriftMaxH(m.compact));
      }
      return;
    }

    entry.snowFlakes = [];
    entry.snowDrift = null;
    let aliveLeaves = 0;
    for (let i = 0; i < entry.leaves.length; i += 1) {
      if (!entry.leaves[i].excessRetire) aliveLeaves += 1;
    }
    while (aliveLeaves < fallCount) {
      entry.leaves.push(spawnFallingLeaf(entry, true));
      aliveLeaves += 1;
    }
    softTrimParticles(entry.leaves, fallCount, false);

    let alivePollen = 0;
    for (let i = 0; i < entry.pollen.length; i += 1) {
      if (!entry.pollen[i].excessRetire) alivePollen += 1;
    }
    while (alivePollen < pollenCount) {
      entry.pollen.push(spawnPollen(entry, true));
      alivePollen += 1;
    }
    softTrimParticles(entry.pollen, pollenCount, false);

    if (!config.pile) {
      entry.pile = [];
      entry.leafDrift = null;
      entry.pileSeeded = false;
      entry.topUpHeavyPile = false;
    } else if (!entry.pileSeeded && entry.pile.length === 0) {
      entry.topUpHeavyPile = false;
      seedInitialPile(entry);
    } else {
      if (!entry.leafDrift) entry.leafDrift = createLeafDrift(entry);
      if (entry.topUpHeavyPile && config.pileMode === "heavy") {
        entry.topUpHeavyPile = false;
        const { seedCount } = computeCounts(m);
        let alivePile = 0;
        for (let i = 0; i < entry.pile.length; i += 1) {
          if (!entry.pile[i].retiring) alivePile += 1;
        }
        const need = Math.max(0, seedCount - alivePile);
        if (need > 0) {
          const palPack = getPalettePack();
          const sp = getRimSpan(m, 2);
          const seed = entry.seed || 0;
          for (let i = 0; i < need; i += 1) {
            const baseSlot = (i + rand(0.14, 0.86)) / Math.max(1, need);
            const clusterPull = Math.sin(baseSlot * Math.PI * 3.0 + seed) * 0.068;
            const u = Math.max(0.04, Math.min(0.96, baseSlot + clusterPull));
            const lx = sp.startX + u * sp.span;
            const species = pickSpecies(palPack.weights);
            const ci = Math.floor(Math.random() * palPack.tone.leaves.length);
            const spScale = species === "aspen" ? 0.84 : (species === "birch" ? 0.94 : (species === "maple" ? 1.08 : 1.0));
            const sz = (m.compact ? rand(4.9, 7.0) : rand(5.8, 8.8)) * spScale;
            const prevH = sampleDrift(entry.leafDrift, lx, m, 2);
            const addH = 0.78 + sz * 0.13;
            depositDrift(entry.leafDrift, lx, m, addH, 2.45, 2);
            entry.pile.push(createSettledLeaf(entry, lx, species, ci, sz, true, prevH * 0.85));
          }
          entry.pile.sort((a, b) => (a.stackH - b.stackH) || (a.bornAt - b.bornAt));
        }
      }
      softTrimParticles(entry.pile, pileMax, true);
    }
  };

  // === Sculpted 2-Layer Snowdrift Render (zero per-frame allocations) ===

  const renderSnowDriftRidge = (ctx, entry, snowTheme) => {
    const drift = entry.snowDrift;
    if (!config.pile || !drift || drift.n < 4) return;
    const m = entry.metrics;
    const { n, heights, xs, baseYs, topYs, backYs, glints } = drift;
    const sp = getRimSpan(m, 0);

    let maxPeak = 0;
    for (let i = 0; i < n; i += 1) {
      const u = i / (n - 1);
      const taper = getEdgeTaper(u);
      const lx = sp.startX + u * sp.span;
      const rim = computeRimPointInto(lx, m.w, m.rL, m.rR, rimScratch);
      // Always hug exact rim.y with tapered 0.5px border tuck (zero floating seam, zero blunt tip step!)
      const h = heights[i];
      if (h > maxPeak) maxPeak = h;
      xs[i] = FALL_PAD_X + lx;
      baseYs[i] = rim.y + 0.52 * taper;
      topYs[i] = rim.y - h;
      if (backYs) {
        // Subtle offset recessed back-ridge parallax gated cleanly so carved snowplow troughs cut both layers
        const bi = Math.max(0, Math.min(n - 1, i + 2));
        const minPair = Math.min(h, heights[bi]);
        const relief = smoothstep(0.65, 2.2, minPair);
        const wave = (0.45 + 0.42 * Math.sin(u * Math.PI * 6.2 + (entry.seed || 0) * 1.3)) * taper * relief;
        const backH = Math.min(drift.maxH * 0.96 * taper, Math.max(h * 0.72, heights[bi] * 0.72 + wave));
        backYs[i] = rim.y - backH;
      }
    }
    if (maxPeak < 0.20) return;

    const traceSmoothY = (arr, offsetY) => {
      ctx.moveTo(xs[0], arr[0] + offsetY);
      for (let i = 1; i < n - 1; i += 1) {
        const mx = (xs[i] + xs[i + 1]) * 0.5;
        const my = (arr[i] + arr[i + 1]) * 0.5 + offsetY;
        ctx.quadraticCurveTo(xs[i], arr[i] + offsetY, mx, my);
      }
      ctx.lineTo(xs[n - 1], arr[n - 1] + offsetY);
    };

    // 1. Subtle recessed icy back-ridge parallax band for volumetric depth
    if (backYs && snowTheme.driftBack && maxPeak > 1.2) {
      ctx.save();
      ctx.beginPath();
      traceSmoothY(backYs, 0);
      for (let i = n - 1; i >= 0; i -= 1) {
        ctx.lineTo(xs[i], baseYs[i]);
      }
      ctx.closePath();
      ctx.fillStyle = snowTheme.driftBack;
      ctx.fill();
      ctx.restore();
    }

    // 2. Whisper-thin contact shadow hugging the horizontal border beneath snow
    ctx.save();
    ctx.globalAlpha = 0.56;
    ctx.strokeStyle = snowTheme.driftShadow;
    ctx.lineWidth = 1.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    let inSeg = false;
    for (let i = 1; i < n - 1; i += 1) {
      if (heights[i] > 0.35) {
        if (!inSeg) {
          ctx.moveTo(xs[i], baseYs[i] + 0.32);
          inSeg = true;
        } else {
          ctx.lineTo(xs[i], baseYs[i] + 0.32);
        }
      } else {
        inSeg = false;
      }
    }
    ctx.stroke();
    ctx.restore();

    // 3. Sculpted main snowdrift body with soft subsurface vertical gradient
    ctx.save();
    ctx.beginPath();
    traceSmoothY(topYs, 0);
    for (let i = n - 1; i >= 0; i -= 1) {
      ctx.lineTo(xs[i], baseYs[i]);
    }
    ctx.closePath();

    if (typeof ctx.createLinearGradient === "function") {
      const rimBaseY = getRimBaseY();
      const qPeak = Math.round(maxPeak * 2) * 0.5;
      const bodyKey = `${rimBaseY}|${qPeak}|${snowTheme.driftTop}|${snowTheme.driftMid}|${snowTheme.driftBase}`;
      if (!entry.snowBodyGrad || entry.snowBodyGradKey !== bodyKey || entry.snowGradCtx !== ctx) {
        const grad = ctx.createLinearGradient(0, rimBaseY - qPeak - 0.8, 0, rimBaseY + 1.5);
        grad.addColorStop(0, snowTheme.driftTop);
        grad.addColorStop(0.58, snowTheme.driftMid);
        grad.addColorStop(1, snowTheme.driftBase);
        entry.snowBodyGrad = grad;
        entry.snowBodyGradKey = bodyKey;
        entry.snowGradCtx = ctx;
      }
      ctx.fillStyle = entry.snowBodyGrad;
    } else {
      ctx.fillStyle = snowTheme.driftTop;
    }
    ctx.fill();

    // 4. Tapered luminous crest highlight (fades cleanly to 0 at left/right tips)
    if (typeof ctx.createLinearGradient === "function") {
      const qx0 = Math.round(xs[0] * 2) * 0.5;
      const qx1 = Math.round(xs[n - 1] * 2) * 0.5;
      const crestKey = `${qx0}|${qx1}|${snowTheme.driftHighlight}`;
      if (!entry.snowCrestGrad || entry.snowCrestGradKey !== crestKey || entry.snowGradCtx !== ctx) {
        const hg = ctx.createLinearGradient(qx0, 0, qx1, 0);
        hg.addColorStop(0, "rgba(255, 255, 255, 0)");
        hg.addColorStop(0.09, snowTheme.driftHighlight);
        hg.addColorStop(0.91, snowTheme.driftHighlight);
        hg.addColorStop(1, "rgba(255, 255, 255, 0)");
        entry.snowCrestGrad = hg;
        entry.snowCrestGradKey = crestKey;
        entry.snowGradCtx = ctx;
      }
      ctx.strokeStyle = entry.snowCrestGrad;
    } else {
      ctx.strokeStyle = snowTheme.driftHighlight;
    }
    ctx.lineWidth = 0.95;
    ctx.lineCap = "round";
    ctx.beginPath();
    traceSmoothY(topYs, 0.40);
    ctx.stroke();

    if (config.isLight) {
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = snowTheme.driftOutline;
      ctx.lineWidth = 0.68;
      ctx.beginPath();
      traceSmoothY(topYs, 0);
      ctx.stroke();
    }
    ctx.restore();

    // 5. Crisp twinkling 4-point diamond ice glints perched along high crests
    for (let i = 0; i < glints.length; i += 1) {
      const gl = glints[i];
      const lx = sp.startX + gl.u * sp.span;
      const h = sampleDrift(drift, lx, m, 0);
      if (h < 1.35) continue;
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(simTime * gl.speed + gl.phase), 4);
      if (pulse <= 0.14) continue;
      const rim = computeRimPointInto(lx, m.w, m.rL, m.rR, rimScratch);
      const a = pulse * (config.isLight ? 0.68 : 0.62);
      drawDiamondStar(ctx, FALL_PAD_X + lx, rim.y - h * 0.74, gl.r * (0.7 + 0.45 * pulse), snowTheme.glint, a);
    }
  };

  // === Sculpted Multi-Layer Autumn Leaf Bed & Pile Render ===

  const renderAutumnLeafPile = (ctx, entry, palPack, windNorm) => {
    if (!config.pile || entry.pile.length === 0) return;
    const tone = palPack.tone;
    const m = entry.metrics;
    const drift = entry.leafDrift;

    let maxLeafAlpha = 0;
    for (let i = 0; i < entry.pile.length; i += 1) {
      if (entry.pile[i].alpha > maxLeafAlpha) maxLeafAlpha = entry.pile[i].alpha;
    }
    if (maxLeafAlpha <= 0.01) return;

    // 1. Subtle grounded shadow & deep organic leaf-litter under-bed where leaves pile thickly
    if (drift && drift.n >= 4) {
      const { n, heights, xs, baseYs, topYs } = drift;
      const sp = getRimSpan(m, 2);
      let maxH = 0;
      for (let i = 0; i < n; i += 1) {
        const u = i / (n - 1);
        const taper = getEdgeTaper(u);
        const lx = sp.startX + u * sp.span;
        const rim = computeRimPointInto(lx, m.w, m.rL, m.rR, rimScratch);
        const h = heights[i];
        if (h > maxH) maxH = h;
        xs[i] = FALL_PAD_X + lx;
        baseYs[i] = rim.y + 0.48 * taper;
        // Soft subtle tucked shadow cushion strictly lower than the crisp botanical top silhouettes
        const bedH = h > 1.4 ? (h - 1.4) * 0.48 : 0;
        topYs[i] = rim.y - bedH;
      }

      if (maxH > 0.4) {
        ctx.save();
        ctx.globalAlpha = (config.isLight ? 0.34 : 0.50) * maxLeafAlpha;
        ctx.strokeStyle = tone.shadow;
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        let inSeg = false;
        for (let i = 1; i < n - 1; i += 1) {
          if (heights[i] > 0.45) {
            if (!inSeg) {
              ctx.moveTo(xs[i], baseYs[i] + 0.3);
              inSeg = true;
            } else {
              ctx.lineTo(xs[i], baseYs[i] + 0.3);
            }
          } else {
            inSeg = false;
          }
        }
        ctx.stroke();
        ctx.restore();
      }

      if (config.pileMode !== "light" && maxH > 2.2 && tone.bedMid && tone.bedDark) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(xs[0], topYs[0]);
        for (let i = 1; i < n - 1; i += 1) {
          const mx = (xs[i] + xs[i + 1]) * 0.5;
          const my = (topYs[i] + topYs[i + 1]) * 0.5;
          ctx.quadraticCurveTo(xs[i], topYs[i], mx, my);
        }
        ctx.lineTo(xs[n - 1], topYs[n - 1]);
        for (let i = n - 1; i >= 0; i -= 1) {
          ctx.lineTo(xs[i], baseYs[i]);
        }
        ctx.closePath();
        if (typeof ctx.createLinearGradient === "function") {
          const rimBaseY = getRimBaseY();
          const qMaxH = Math.round(maxH * 2) * 0.5;
          const bedKey = `${rimBaseY}|${qMaxH}|${tone.bedMid}|${tone.bedDark}`;
          if (!entry.autumnBedGrad || entry.autumnBedGradKey !== bedKey || entry.autumnGradCtx !== ctx) {
            const bg = ctx.createLinearGradient(0, rimBaseY - (qMaxH - 1.4) * 0.52, 0, rimBaseY + 0.8);
            bg.addColorStop(0, tone.bedMid);
            bg.addColorStop(1, tone.bedDark);
            entry.autumnBedGrad = bg;
            entry.autumnBedGradKey = bedKey;
            entry.autumnGradCtx = ctx;
          }
          ctx.fillStyle = entry.autumnBedGrad;
        } else {
          ctx.fillStyle = tone.bedDark;
        }
        ctx.globalAlpha = 0.62 * maxLeafAlpha;
        ctx.fill();
        ctx.restore();
      }
    }

    // 2. Depth-sorted multi-layer botanical leaves with tangent-aligned contact & inter-leaf AO shadows
    for (let i = 0; i < entry.pile.length; i += 1) {
      const p = entry.pile[i];
      if (p.alpha <= 0.01) continue;
      const landing = p.age < 0.38 ? 1 - smoothstep(0, 0.38, p.age) : 0;
      const px = FALL_PAD_X + p.lx + (p.landX || 0) * landing;
      const bounce = p.age < 0.38
        ? -Math.abs(Math.sin((p.age / 0.38) * Math.PI)) * 2.0 * (1 - p.age / 0.38)
        : 0;
      const hLift = Math.max(0, p.renderH || 0);
      const restLift = Math.max(0.85, p.size * p.squashY * 0.44);
      const baseSurfaceY = p.rimY - hLift;
      const py = baseSurfaceY - restLift + p.yOffset * 0.32 + bounce;

      // Tangent-aligned soft contact shadow directly on rim or leaves below (never tilts off-plane!)
      ctx.save();
      ctx.globalAlpha = p.alpha * (hLift > 1.2 ? 0.36 : 0.46);
      ctx.fillStyle = tone.shadow;
      drawSoftEllipse(ctx, px, baseSurfaceY + 0.35, p.size * 0.78, Math.max(1.0, p.size * 0.19), (p.rimAngle || 0) + (p.slopeAngle || 0) * 0.5);
      ctx.restore();

      // Gentle ambient breeze rustle on exposed upper leaves
      const exposure = Math.min(1, 0.35 + (p.stackFrac || 0) * 0.65);
      const breezeRustle = windNorm > 0.08
        ? Math.sin(simTime * (1.5 + (p.rustleFreq || 0.7)) + (p.rustlePhase || 0)) * windNorm * 0.055 * exposure
        : 0;
      const finalAlpha = p.alpha * (p.depthShade || 0.92);
      drawLeafAt(
        ctx,
        px,
        py,
        p.species,
        p.colorIdx,
        p.size,
        p.roll + (p.wobble || 0) + breezeRustle + (p.landRoll || 0) * landing,
        p.squashY + ((p.landScale || p.squashY) - p.squashY) * landing,
        0,
        p.isBack,
        finalAlpha,
        palPack
      );
    }
  };

  // === Snow Step & Render ===

  // Relax velocity toward the local airflow. Integrate the exponential
  // response over the frame, so switching FPS does not change drag.
  // Pointer and typing impulses remain separate from the ambient flow.
  const driftParticle = (pt, airX, airY, response, decay, dt) => {
    const follow = -Math.expm1(-response * dt);
    const lost = -Math.expm1(-decay * dt);
    const dx = airX - pt.driftX;
    const dy = airY - pt.driftY;
    pt.x += airX * dt - dx * (follow / response) + pt.vxExtra * (lost / decay);
    pt.y += airY * dt - dy * (follow / response) + pt.vyExtra * (lost / decay);
    pt.driftX += dx * follow;
    pt.driftY += dy * follow;
    pt.vxExtra *= 1 - lost;
    pt.vyExtra *= 1 - lost;
    return pt.driftY + pt.vyExtra;
  };

  const driftSpark = (sp, gravity, drag, dt) => {
    const lost = -Math.expm1(-dt * drag);
    sp.x += sp.vx * lost / drag;
    sp.vx *= 1 - lost;
    sp.y += (sp.vy + 0.5 * gravity * dt) * dt;
    sp.vy += gravity * dt;
  };

  const stepAndRenderSnowEntry = (entry, ctx, cw, ch, dpr, dt, staticOnly) => {
    const m = entry.metrics;
    const snowTheme = getSnowTheme();
    const lp = !staticOnly && dt > 0 ? getEntryLocalPointer(entry) : null;

    if (!staticOnly && dt > 0) {
      entry.gustEnergy *= Math.exp(-dt * 2.3);
      if (entry.gustEnergy < 0.01) entry.gustEnergy = 0;

      const windNorm = config.wind / 100;
      const windWave =
        Math.sin(simTime * 0.42 + entry.seed) * 0.34 +
        Math.sin(simTime * 1.07 + entry.seed * 1.4) * 0.18 +
        Math.cos(simTime * 0.21) * 0.14;
      const gust = windNorm * (0.64 + windWave) + entry.gustEnergy * 0.48;
      const useCursorFade = Boolean(config.cursorFade);

      // Step fine icy mist motes
      for (let i = entry.pollen.length - 1; i >= 0; i -= 1) {
        const d = entry.pollen[i];
        d.age = (d.age || 0) + dt;
        d.phase += d.freq * dt;
        const touched = lp ? applyCursorRepel(d, lp, dt, false) : false;
        if (!touched && d.cursorTouch) d.cursorTouch = Math.max(0, d.cursorTouch - dt * 0.42);
        const turb = Math.sin(d.x * 0.014 + simTime * 0.65) * 3.5;
        d.x += (gust * 14 + Math.sin(d.phase) * 6 + turb + (d.vxExtra || 0)) * dt;
        d.y += (d.vy + (d.vyExtra || 0)) * dt;
        d.vxExtra = (d.vxExtra || 0) * Math.exp(-dt * 2.6);
        d.vyExtra = (d.vyExtra || 0) * Math.exp(-dt * 2.6);

        const rimBaseY = getRimBaseY();
        const lxM = d.x - FALL_PAD_X;
        const hitRimM = lxM >= 4 && lxM <= m.w - 4 && d.y >= rimBaseY - 3;
        const hitCursorFadeM = useCursorFade && d.cursorTouch > 0.18 && (
          lxM < -26 || lxM > m.w + 26 || d.y < 46 || d.cursorTouch >= 0.85
        );
        if (!d.fading && (hitRimM || hitCursorFadeM)) {
          d.fading = true;
          d.fadeRate = hitRimM ? 2.4 : 1.05;
        }
        if (d.fading) {
          d.fadeOut = (d.fadeOut || 0) + dt * (d.fadeRate || 1.25);
          if (d.fadeOut >= 1) {
            if (d.excessRetire) entry.pollen.splice(i, 1);
            else entry.pollen[i] = spawnPollen(entry, false);
            continue;
          }
        }
        if (d.y > ch - 2 || d.y < 2 || d.x > cw - 2 || d.x < 2) {
          if (d.excessRetire) entry.pollen.splice(i, 1);
          else entry.pollen[i] = spawnPollen(entry, false);
        }
      }

      // Continuous mass-conserving cursor snowplow across snowdrift (NO spaced circular pits on fast swipes!)
      const spSpan = getRimSpan(m, 0);
      if (lp && config.pile && config.pileCursor && entry.snowDrift) {
        const speed = Math.hypot(lp.vx, lp.vy);
        const lxCur = lp.x - FALL_PAD_X;
        const prevLx = Number.isFinite(entry.prevCursorLx) ? entry.prevCursorLx : lxCur;
        const rimBaseY = getRimBaseY();
        const nearDrift = lp.y >= rimBaseY - entry.snowDrift.maxH - 22 && lp.y <= rimBaseY + 20;
        if (speed > 28 && nearDrift) {
          const spanDist = Math.abs(lxCur - prevLx);
          const steps = Math.max(1, Math.min(8, Math.ceil(spanDist / 9)));
          const s = lp.strength || 1;
          const dirSign = Math.abs(lp.vx) > 12 ? Math.sign(lp.vx) : Math.sign(lxCur - prevLx);
          let totalScooped = 0;
          for (let st = 0; st < steps; st += 1) {
            const frac = steps === 1 ? 1 : (st + 1) / steps;
            const sampleLx = prevLx + (lxCur - prevLx) * frac;
            if (sampleLx < spSpan.startX || sampleLx > spSpan.endX) continue;
            const h = sampleDrift(entry.snowDrift, sampleLx, m, 0);
            const crestY = rimBaseY - h;
            const dy = Math.abs(lp.y - crestY);
            if (dy < 26 && h > 0.65) {
              const prox = 1 - dy / 26;
              const depth = (0.14 + Math.min(0.45, speed / 720)) * prox * s * (dt * 26 / steps);
              totalScooped += plowDrift(entry.snowDrift, sampleLx, m, depth, dirSign, 0.62, 0.35, 0);
            }
          }
          if (totalScooped > 0.08 && lxCur >= spSpan.startX && lxCur <= spSpan.endX) {
            const tNow = nowMs();
            if (tNow - entry.lastCursorPuffAt >= 68) {
              entry.lastCursorPuffAt = tNow;
              const crestY = rimBaseY - sampleDrift(entry.snowDrift, lxCur, m, 0);
              const puffCnt = Math.max(1, Math.min(5, Math.round(1.6 + totalScooped * 1.4 * s)));
              const puffVx = Math.max(-68, Math.min(68, lp.vx * 0.14 * s));
              spawnSnowPuff(entry, lp.x, crestY, puffCnt, puffVx, -3 * s);
            }
          }
        }
        entry.prevCursorLx = lxCur;
      } else {
        entry.prevCursorLx = NaN;
      }

      // Step falling snowflakes
      for (let i = entry.snowFlakes.length - 1; i >= 0; i -= 1) {
        const fl = entry.snowFlakes[i];
        fl.age = (fl.age || 0) + dt;
        fl.swayPhase += fl.swaySpeed * dt;
        const touched = lp ? applyCursorRepel(fl, lp, dt, false) : false;
        if (!touched && fl.cursorTouch) fl.cursorTouch = Math.max(0, fl.cursorTouch - dt * 0.24);
        fl.rot += (fl.rotSpeed + (fl.spinExtra || 0)) * dt;
        fl.spinExtra = (fl.spinExtra || 0) * Math.exp(-dt * 2.4);

        // Neighbouring flakes share eddies. Large crystals respond more
        // slowly than fine powder, while each keeps its own gentle sway.
        const wave = fl.y * 0.022 + fl.x * 0.009 + simTime * 0.8;
        const turbX = Math.sin(wave) * (4.5 + 6 * windNorm) * fl.z;
        const turbY = -Math.sin(wave) * 2.4 * fl.z;
        const airX = gust * (18 + 34 * fl.z) + Math.cos(fl.swayPhase) * fl.swayAmp + turbX;
        const airY = fl.vy + turbY - entry.gustEnergy * 4.5 * fl.z;
        const vy = driftParticle(fl, airX, airY, 10 - 4 * fl.z, 2.2, dt);

        if (fl.fading) {
          fl.fadeOut += dt * (fl.fadeRate || 1.65);
          if (fl.fadeOut >= 1) {
            if (fl.excessRetire) entry.snowFlakes.splice(i, 1);
            else entry.snowFlakes[i] = spawnSnowFlake(entry, false);
          }
          continue;
        }

        const lx = fl.x - FALL_PAD_X;
        const spriteR = fl.size * (fl.kind === "crystal" ? 1.25 : 1.15);

        // Opt-in cursorFade=true: classic gradual fade over time after being moved by cursor.
        // Default cursorFade=false: snowflakes stay alive until exiting cleanly past the canvas edges!
        if (
          useCursorFade &&
          fl.cursorTouch > 0.14 && (
            lx < -18 || lx > m.w + 18 ||
            (fl.y < 54 && (vy < 0 || fl.vyExtra < -6)) ||
            fl.y > getRimBaseY() + 4 ||
            fl.cursorTouch >= 0.52
          )
        ) {
          fl.fading = true;
          fl.fadeRate = 0.95;
          continue;
        }

        const insideFlatSnow = lx >= spSpan.startX + 1 && lx <= spSpan.endX - 1;
        const insideRim = lx >= 3 && lx <= m.w - 3;
        if (insideRim && vy > 0) {
          const rim = computeRimPointInto(lx, m.w, m.rL, m.rR, rimScratch);
          if (config.pile && entry.snowDrift && insideFlatSnow) {
            const dh = sampleDrift(entry.snowDrift, lx, m, 0);
            if (fl.y >= rim.y - dh + 0.35) {
              const amtScale = Math.max(0.45, Math.min(2.2, getPileAmountScale()));
              const dep = (config.pileMode === "light" ? (0.11 + fl.size * 0.036) : (0.18 + fl.size * 0.056)) * amtScale;
              depositDrift(entry.snowDrift, lx, m, dep, 2.0, 0);
              if (fl.excessRetire) entry.snowFlakes.splice(i, 1);
              else entry.snowFlakes[i] = spawnSnowFlake(entry, false);
              continue;
            }
          } else if (fl.y >= rim.y - 2.0) {
            // Dissolve cleanly right along the rim border (damping downward drift so text stays crystal clear)
            fl.vy = Math.min(fl.vy, 5);
            fl.vyExtra = Math.min(0, fl.vyExtra);
            fl.fading = true;
            fl.fadeRate = 2.9;
            continue;
          }
        }

        // Clean edge exit recycling once feathered smoothly to 0 alpha at outer canvas boundary
        if (fl.y > ch - spriteR * 0.6 || fl.y < spriteR * 0.45 || fl.x > cw - spriteR * 0.6 || fl.x < spriteR * 0.6) {
          if (fl.excessRetire) entry.snowFlakes.splice(i, 1);
          else entry.snowFlakes[i] = spawnSnowFlake(entry, false);
        }
      }

      // Angle-of-repose snowdrift relaxation (light: gentle melt to crisp thin layer; heavy: sculpted 2-layer ridge)
      if (config.pile && config.pileMode !== "none" && entry.snowDrift) {
        const isLightSnow = config.pileMode === "light";
        const targetFrac = isLightSnow
          ? (0.28 + (config.density / 100) * 0.24)
          : (0.48 + (config.density / 100) * 0.42);
        const meltRate = isLightSnow ? 0.085 : 0.020;
        relaxDriftField(entry.snowDrift, dt, 0.44, targetFrac, 0.28, meltRate);
      }

      // Step soft snow powder puffs
      for (let i = entry.sparks.length - 1; i >= 0; i -= 1) {
        const sp = entry.sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          entry.sparks.splice(i, 1);
          continue;
        }
        driftSpark(sp, 11, 1.5, dt);
      }
    }

    // === Snow Render Pass ===
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    const puffSprite = getSoftGlowSprite(snowTheme.puff, "snowpuff");

    // 1. Delicate icy shimmer mist (soft radial glow, calm breathing opacity — zero strobe)
    if (entry.pollen.length > 0) {
      ctx.save();
      for (let i = 0; i < entry.pollen.length; i += 1) {
        const d = entry.pollen[i];
        const edgeA = computeEdgeAlpha(d.x, d.y, d.r + 2, cw, ch);
        const spawnA = smoothstep(0, d.fadeInDur || 0.75, d.age === undefined ? 1 : d.age);
        const endA = d.fading ? (1 - smoothstep(0, 1, d.fadeOut || 0)) : 1;
        const twinkle = 0.74 + 0.26 * Math.sin(d.phase * 0.85);
        const a = d.alpha * edgeA * spawnA * endA * twinkle;
        if (a <= 0.01) continue;
        ctx.globalAlpha = a;
        if (puffSprite && typeof ctx.drawImage === "function") {
          const dd = d.r * 2.8;
          ctx.drawImage(puffSprite, d.x - dd * 0.5, d.y - dd * 0.5, dd, dd);
        } else {
          drawSoftDisc(ctx, d.x, d.y, d.r, snowTheme.mist[d.colorIdx % snowTheme.mist.length]);
        }
      }
      ctx.restore();
    }

    // 2. Background bokeh flakes (z < 0.68)
    for (let i = 0; i < entry.snowFlakes.length; i += 1) {
      const fl = entry.snowFlakes[i];
      if (fl.z >= 0.68) continue;
      const spriteR = fl.size * (fl.kind === "crystal" ? 1.25 : 1.15);
      const edgeA = computeEdgeAlpha(fl.x, fl.y, spriteR, cw, ch);
      const spawnA = smoothstep(0, fl.fadeInDur || 0.65, fl.age === undefined ? 1 : fl.age);
      const fadeCurve = fl.fading ? smoothstep(0, 1, fl.fadeOut) : 0;
      const alpha = fl.alphaScale * edgeA * spawnA * (1 - fadeCurve);
      if (alpha <= 0.01) continue;
      const drawSize = fl.size * (0.86 + 0.14 * spawnA) * (1 - 0.12 * fadeCurve);
      drawSnowFlakeAt(ctx, fl.x, fl.y, fl.kind, fl.variantIdx, drawSize, fl.rot, alpha, snowTheme);
    }

    // 3. Sculpted 2-layer curved top-rim snowdrift mound (when pile: true)
    if (config.pile && entry.snowDrift) {
      renderSnowDriftRidge(ctx, entry, snowTheme);
    }

    // 4. Foreground crystalline & luminous bokeh flakes (z >= 0.68) — steady calm opacity (zero eye-straining strobe!)
    for (let i = 0; i < entry.snowFlakes.length; i += 1) {
      const fl = entry.snowFlakes[i];
      if (fl.z < 0.68) continue;
      const spriteR = fl.size * (fl.kind === "crystal" ? 1.25 : 1.15);
      const edgeA = computeEdgeAlpha(fl.x, fl.y, spriteR, cw, ch);
      const spawnA = smoothstep(0, fl.fadeInDur || 0.65, fl.age === undefined ? 1 : fl.age);
      const fadeCurve = fl.fading ? smoothstep(0, 1, fl.fadeOut) : 0;
      const alpha = fl.alphaScale * edgeA * spawnA * (1 - fadeCurve);
      if (alpha <= 0.01) continue;
      const drawSize = fl.size * (0.86 + 0.14 * spawnA) * (1 - 0.12 * fadeCurve);
      drawSnowFlakeAt(ctx, fl.x, fl.y, fl.kind, fl.variantIdx, drawSize, fl.rot, alpha, snowTheme);
    }

    // 5. Soft radial snow micro-puffs
    if (entry.sparks.length > 0) {
      const pc = snowTheme.puff;
      const fallbackColor = `rgb(${pc[0]}, ${pc[1]}, ${pc[2]})`;
      ctx.save();
      for (let i = 0; i < entry.sparks.length; i += 1) {
        const sp = entry.sparks[i];
        const prog = sp.life / sp.maxLife;
        const edgeA = computeEdgeAlpha(sp.x, sp.y, sp.r + 2, cw, ch);
        const a = Math.sin(prog * Math.PI) * edgeA * (config.isLight ? 0.56 : 0.72);
        if (a <= 0.01) continue;
        ctx.globalAlpha = a;
        const rad = sp.r * (0.78 + prog * 0.65);
        if (puffSprite && typeof ctx.drawImage === "function") {
          ctx.drawImage(puffSprite, sp.x - rad, sp.y - rad, rad * 2, rad * 2);
        } else {
          drawSoftDisc(ctx, sp.x, sp.y, rad * 0.55, fallbackColor);
        }
      }
      ctx.restore();
    }
  };

  // === Autumn Step & Render ===

  const stepAndRenderEntry = (entry, dt, staticOnly, frameNow) => {
    if (!entry.fallCanvas || !entry.visible) return;
    const liveDpr = getDpr();
    if (entry.lastDpr && entry.lastDpr !== liveDpr) {
      entry.metricsDirty = true;
      entry.cornerDirty = true;
    }
    if (entry.metricsDirty) {
      applyEntryLayout(entry);
    } else if (entry.heightOnlyDirty) {
      entry.heightOnlyDirty = false;
      if (entry.metrics) {
        if (entry.lastRoOuterH > 0) {
          entry.metrics.outerH = entry.lastRoOuterH;
          if (!entry.metrics.useCardRim) entry.metrics.h = entry.lastRoOuterH;
        }
        if (entry.lastRoCardH > 0) {
          if (entry.lastRoCardIsBorderBox !== false) {
            entry.metrics.cardH = entry.lastRoCardH;
            const borderV = (entry.metrics.cardBT || 0) + (entry.metrics.cardBB || 0);
            entry.metrics.cardInnerH = Math.max(24, Math.round(entry.lastRoCardH - borderV));
            if (entry.metrics.useCardRim) entry.metrics.h = entry.lastRoCardH;
          } else {
            entry.metrics.cardInnerH = Math.max(24, entry.lastRoCardH);
          }
          if (config.cornerGlow && entry.cornerEl) {
            syncCornerHeight(entry, entry.metrics.cardInnerH);
          }
        }
      }
      entry.rectAtMs = 0;
    }
    if (entry.fixedMode) {
      if (entry.fixedPosDirty || entry.lastFallLeft === undefined || entry.lastFallTop === undefined) {
        syncFixedOverlayPosition(entry, frameNow);
      } else if (!entry.fixedOffscreen && entry.cachedRefRect && frameNow - (entry.lastModalCheckAt || 0) >= MODAL_CHECK_MS) {
        entry.lastModalCheckAt = frameNow;
        const covered = isCoveredByModal(entry.cachedRefRect, entry.outer);
        entry.lastModalCovered = covered;
        entry.fixedHidden = covered;
        if (entry.fallEl && entry.fallEl.style) {
          entry.fallEl.style.display = covered ? "none" : "";
        }
      }
      if (entry.fixedHidden) return;
    }
    if (config.cornerGlow && entry.cornerEl) {
      if (entry.cornerFadeDirty && ((!staticOnly && (simTime - entry.lastCornerSimTime) >= 0.045) || (staticOnly && (!win || typeof win.requestAnimationFrame !== "function")))) {
        const thr = Boolean(entry.pendingCornerThrottle);
        entry.cornerFadeDirty = false;
        entry.pendingCornerThrottle = false;
        entry.lastCornerSimTime = simTime;
        updateCornerFade(entry, false, false, thr);
      }
      stepCornerFade(entry, dt, staticOnly, frameNow);
    }

    const m = entry.metrics;
    const cw = m.w + FALL_PAD_X * 2;
    const ch = getFallCanvasHeight();
    const dpr = getDpr();
    let ctx = entry.fallCtx;
    if (!ctx && typeof entry.fallCanvas.getContext === "function") {
      ctx = entry.fallCanvas.getContext("2d");
      entry.fallCtx = ctx;
      if (ctx) {
        ctx.imageSmoothingEnabled = true;
        try { if ("imageSmoothingQuality" in ctx) ctx.imageSmoothingQuality = "low"; } catch (_e) {}
      }
    }
    if (!ctx) return;

    if (config.mode === "snow") {
      stepAndRenderSnowEntry(entry, ctx, cw, ch, dpr, dt, staticOnly);
      return;
    }

    const palPack = getPalettePack();
    const tone = palPack.tone;
    const { pileMax } = computeCounts(m);
    const lp = !staticOnly && dt > 0 ? getEntryLocalPointer(entry) : null;
    const windNorm = config.wind / 100;
    const useCursorFade = Boolean(config.cursorFade);
    const spRim = getRimSpan(m, 2);

    if (!staticOnly && dt > 0) {
      entry.gustEnergy *= Math.exp(-dt * 2.4);
      if (entry.gustEnergy < 0.01) entry.gustEnergy = 0;

      const windWave =
        Math.sin(simTime * 0.47 + entry.seed) * 0.36 +
        Math.sin(simTime * 1.19 + entry.seed * 1.7) * 0.20 +
        Math.cos(simTime * 0.23) * 0.14;
      const gust = windNorm * (0.68 + windWave) + entry.gustEnergy * 0.55;

      // Occasional organic wind lift & playful top-leaf shuffle from rim pile
      if (config.pile && config.wind >= 35 && entry.pile.length > 3) {
        const liftChance = (windNorm - 0.28) * 0.19 * dt;
        if (Math.random() < liftChance) {
          liftPileLeaf(entry, false);
        }
      }

      // Step golden pollen / dust bokeh motes
      for (let i = entry.pollen.length - 1; i >= 0; i -= 1) {
        const d = entry.pollen[i];
        d.age = (d.age || 0) + dt;
        d.phase += d.freq * dt;
        const touched = lp ? applyCursorRepel(d, lp, dt, false) : false;
        if (!touched && d.cursorTouch) d.cursorTouch = Math.max(0, d.cursorTouch - dt * 0.42);
        d.x += (gust * 16 + Math.sin(d.phase) * 7 + (d.vxExtra || 0)) * dt;
        d.y += (d.vy + (d.vyExtra || 0)) * dt;
        d.vxExtra = (d.vxExtra || 0) * Math.exp(-dt * 2.5);
        d.vyExtra = (d.vyExtra || 0) * Math.exp(-dt * 2.5);

        const lxP = d.x - FALL_PAD_X;
        const hitRimP = lxP >= 4 && lxP <= m.w - 4 && d.y >= getRimBaseY() - 3;
        const hitCursorFadeP = useCursorFade && d.cursorTouch > 0.18 && (
          lxP < -26 || lxP > m.w + 26 || d.y < 46 || d.cursorTouch >= 0.85
        );
        if (!d.fading && (hitRimP || hitCursorFadeP)) {
          d.fading = true;
          d.fadeRate = hitRimP ? 2.4 : 1.05;
        }
        if (d.fading) {
          d.fadeOut = (d.fadeOut || 0) + dt * (d.fadeRate || 1.25);
          if (d.fadeOut >= 1) {
            if (d.excessRetire) entry.pollen.splice(i, 1);
            else entry.pollen[i] = spawnPollen(entry, false);
            continue;
          }
        }
        if (d.y > ch - 2 || d.y < 2 || d.x > cw - 2 || d.x < 2) {
          if (d.excessRetire) entry.pollen.splice(i, 1);
          else entry.pollen[i] = spawnPollen(entry, false);
        }
      }

      // Step falling leaves with authentic aerodynamic pendulum-glide & flutter dynamics
      for (let i = entry.leaves.length - 1; i >= 0; i -= 1) {
        const lf = entry.leaves[i];
        lf.age = (lf.age || 0) + dt;
        lf.swayPhase += lf.swaySpeed * dt;
        lf.flutterPhase = (lf.flutterPhase || 0) + (lf.flutterSpeed || 3.2) * dt;
        const touched = lp ? applyCursorRepel(lf, lp, dt, true) : false;
        if (!touched && lf.cursorTouch) lf.cursorTouch = Math.max(0, lf.cursorTouch - dt * 0.24);

        const flutter = Math.sin(lf.flutterPhase);
        if (lf.isTumbler) {
          lf.pitch += (lf.pitchSpeed + lf.spinExtra * 0.48 + flutter * 0.32) * dt;
        } else {
          const tilt = 0.82 * Math.sin(lf.swayPhase) + 0.29 * flutter + 0.1 * lf.pitchSpeed;
          lf.pitch += (tilt - lf.pitch) * -Math.expm1(-5 * dt) + lf.spinExtra * 0.28 * dt;
        }
        const cosP = Math.cos(lf.pitch);
        const flatFactor = Math.abs(cosP); // 1 = broad flat glide, 0 = thin edge-on slip

        const swayVx = Math.cos(lf.swayPhase) * lf.swayAmp * (0.56 + 0.58 * flatFactor);
        const harmonicVx = flutter * 4.5 * lf.z;
        const turbX = Math.sin(lf.y * 0.019 + simTime * 0.72) * (5 + 7 * windNorm) * lf.z;

        const airX = gust * (22 + 44 * lf.z) + swayVx + harmonicVx + turbX;
        const apexLift = (1 - Math.abs(Math.cos(lf.swayPhase))) ** 2 * flatFactor * 5.2 * lf.z;
        const airY = lf.vy * (0.74 + 0.56 * (1 - flatFactor)) - apexLift - entry.gustEnergy * 6 * lf.z;
        const vy = driftParticle(lf, airX, airY, 3.8 + 2.4 * flatFactor, 2.05, dt);

        if (lf.isTumbler || Math.abs(lf.spinExtra || 0) > 0.65) {
          lf.roll += (lf.rollSpeed + Math.sin(lf.swayPhase) * 0.55 + (lf.spinExtra || 0)) * dt;
        } else {
          // Graceful pendulum banking coupled to horizontal glide angle (no mechanical propeller spin!)
          const bankTarget = (lf.baseTilt || 0) + Math.max(-0.92, Math.min(0.92, lf.driftX * 0.021 + lf.vxExtra * 0.009));
          const diff = Math.atan2(Math.sin(bankTarget - lf.roll), Math.cos(bankTarget - lf.roll));
          lf.roll += (diff * 2.8 + (lf.spinExtra || 0) + Math.sin(lf.flutterPhase) * 0.16) * dt;
        }
        lf.spinExtra = (lf.spinExtra || 0) * Math.exp(-dt * 2.3);

        if (lf.fading) {
          lf.fadeOut += dt * (lf.fadeRate || 1.5);
          if (lf.fadeOut >= 1) {
            if (lf.excessRetire) entry.leaves.splice(i, 1);
            else entry.leaves[i] = spawnFallingLeaf(entry, false);
          }
          continue;
        }

        const lx = lf.x - FALL_PAD_X;
        const spriteR = lf.size * 1.18;

        // Opt-in cursorFade=true: classic timed fade after cursor movement.
        // Default cursorFade=false: leaves stay 100% alive while you push/herd/swirl them and dissolve ONLY past the outer edges!
        if (
          useCursorFade &&
          lf.cursorTouch > 0.14 && (
            lx < -18 || lx > m.w + 18 ||
            (lf.y < 54 && (vy < 0 || lf.vyExtra < -6)) ||
            lf.y > getRimBaseY() + 4 ||
            lf.cursorTouch >= 0.52
          )
        ) {
          lf.fading = true;
          lf.fadeRate = 0.92;
          continue;
        }

        const insideFlatRim = lx >= spRim.startX && lx <= spRim.endX;
        const insideRim = lx >= 4 && lx <= m.w - 4;
        if (insideRim && vy > 0) {
          const rim = computeRimPointInto(lx, m.w, m.rL, m.rR, rimScratch);
          const pileH = config.pile && entry.leafDrift && insideFlatRim
            ? sampleDrift(entry.leafDrift, lx, m, 2)
            : 0;
          const triggerY = config.pile ? (rim.y - pileH - 1.2) : (rim.y - 2.2);
          if (lf.y >= triggerY) {
            if (config.pile && lf.canSettle && insideFlatRim) {
              settleLeafOnRim(entry, lf, pileMax);
              if (lf.excessRetire) entry.leaves.splice(i, 1);
              else entry.leaves[i] = spawnFallingLeaf(entry, false);
            } else if (!insideFlatRim && (lx < m.w * 0.5 ? m.rL : m.rR) > 4) {
              // Slide gently outward around rounded corner shoulder instead of popping over text
              const sideDir = lx < m.w * 0.5 ? -1 : 1;
              lf.vxExtra += sideDir * 28;
              lf.vy = Math.min(lf.vy, 10);
              lf.fading = true;
              lf.fadeRate = 2.6;
            } else {
              lf.vy = Math.min(lf.vy, 5);
              lf.vyExtra = Math.min(0, lf.vyExtra);
              lf.fading = true;
              lf.fadeRate = 2.8;
            }
            continue;
          }
        }

        // Recycle smoothly once outside the feathered outer canvas edge
        if (lf.y > ch - spriteR * 0.55 || lf.y < spriteR * 0.45 || lf.x > cw - spriteR * 0.55 || lf.x < spriteR * 0.55) {
          if (lf.excessRetire) entry.leaves.splice(i, 1);
          else entry.leaves[i] = spawnFallingLeaf(entry, false);
        }
      }

      // Step settled rim leaves: cursor raking/plowing, lateral sliding into mounds, height re-tracking & lift-off!
      const cursorSpeed = lp ? Math.hypot(lp.vx, lp.vy) : 0;
      const tNow = lp ? nowMs() : 0;
      const rimRepelR = lp ? lp.R * 0.78 : 0;
      const canRake = Boolean(lp && config.pileCursor);
      let pileOrderDirty = false;

      // Continuous leaf-bed height-field plowing along cursor sweep segment
      if (canRake && config.pile && entry.leafDrift) {
        const lxCur = lp.x - FALL_PAD_X;
        const prevLx = Number.isFinite(entry.prevCursorLx) ? entry.prevCursorLx : lxCur;
        const rimBaseY = getRimBaseY();
        const nearRim = lp.y >= rimBaseY - entry.leafDrift.maxH - 24 && lp.y <= rimBaseY + 20;
        if (cursorSpeed > 26 && nearRim) {
          const steps = Math.max(1, Math.min(7, Math.ceil(Math.abs(lxCur - prevLx) / 11)));
          const s = lp.strength || 1;
          const dirSign = Math.abs(lp.vx) > 12 ? Math.sign(lp.vx) : Math.sign(lxCur - prevLx);
          for (let st = 0; st < steps; st += 1) {
            const frac = steps === 1 ? 1 : (st + 1) / steps;
            const sx = prevLx + (lxCur - prevLx) * frac;
            if (sx < spRim.startX || sx > spRim.endX) continue;
            const h = sampleDrift(entry.leafDrift, sx, m, 2);
            const dy = Math.abs(lp.y - (rimBaseY - h));
            if (dy < 28 && h > 0.25) {
              const prox = 1 - dy / 28;
              const depth = (0.16 + Math.min(0.52, cursorSpeed / 680)) * prox * s * (dt * 24 / steps);
              plowDrift(entry.leafDrift, sx, m, depth, dirSign, 0.68, 0, 2);
            }
          }
        }
        entry.prevCursorLx = lxCur;
      } else {
        entry.prevCursorLx = NaN;
      }

      for (let i = entry.pile.length - 1; i >= 0; i -= 1) {
        const p = entry.pile[i];
        p.age += dt;
        // In "light" (1-layer) mode, older resting leaves softly fade out over time so roughly one tidy layer always stays
        if (!p.retiring && config.pileMode === "light" && p.maxAge > 0 && p.age >= p.maxAge) {
          p.retiring = true;
          p.retireRate = 0.34;
        }
        if (p.retiring) {
          p.alpha -= dt * (p.retireRate || 0.58);
          if (p.alpha <= 0.01) {
            if (config.pileMode === "light" && entry.leafDrift) {
              plowDrift(entry.leafDrift, p.lx, m, 0.24, 0, 0, 0, 2);
            }
            entry.pile.splice(i, 1);
            continue;
          }
        } else if (canRake) {
          const px = FALL_PAD_X + p.lx;
          const py = p.rimY - (p.renderH || 0) + p.yOffset;
          const dx = px - lp.x;
          const dy = py - lp.y;
          const dist = Math.hypot(dx, dy);
          if (dist < rimRepelR) {
            const u = 1 - dist / rimRepelR;
            const weight = u * u;
            const nx = dist > 0.01 ? dx / dist : (lp.vx >= 0 ? 1 : -1);
            const s = lp.strength || 1;
            p.wobbleVel = (p.wobbleVel || 0) + (nx * 4.6 + lp.vx * 0.0095) * s * weight * dt * 8.5;

            // Tactile horizontal raking along the rim (pushes leaves aside into taller mounds!)
            const rakeImpulse = (nx * 68 + lp.vx * 0.34) * s * weight * (0.62 + 0.55 * (p.stackFrac || 0)) * dt * 2.8;
            p.vxSlide = Math.max(-130, Math.min(130, (p.vxSlide || 0) + rakeImpulse));
            p.slideFromCursor = true;

            // Brisk sweep lifts exposed resting leaves into genuine fluttering flight (even the last ones!)
            const liftThreshold = Math.max(42, 88 / Math.max(0.5, s));
            const liftCooldown = Math.max(70, Math.round(165 / Math.max(0.6, s)));
            const topBias = 0.65 + 0.85 * (p.stackFrac || 0);
            if (
              cursorSpeed > liftThreshold &&
              dist < 38 * (0.8 + 0.25 * s) &&
              tNow - entry.lastCursorLiftAt >= liftCooldown &&
              Math.random() < weight * 2.4 * s * topBias * dt
            ) {
              entry.lastCursorLiftAt = tNow;
              liftPileLeafAt(entry, i, lp.vx * s, lp.vy * s, cursorSpeed > 260, true);
              continue;
            }
          }
        }

        // Subtle wind shuffle for very windy settings on exposed upper leaves
        if (!p.retiring && windNorm >= 0.58 && (p.stackFrac || 0) > 0.35 && Math.random() < (windNorm - 0.52) * 0.8 * dt) {
          p.vxSlide = (p.vxSlide || 0) + rand(8, 22) * windNorm;
          if (!canRake) p.slideFromCursor = false;
        }

        // Apply lateral rim slide with dry-leaf friction; sliding against edge at speed launches leaf airborne (fps-independent!)
        if (Math.abs(p.vxSlide || 0) > 0.35) {
          p.lx += p.vxSlide * dt;
          p.vxSlide *= Math.exp(-dt * 5.4);
          const offLeft = p.lx <= spRim.startX && p.vxSlide < -30;
          const offRight = p.lx >= spRim.endX && p.vxSlide > 30;
          if (offLeft || offRight) {
            const sideVx = offLeft ? -Math.max(32, Math.abs(p.vxSlide)) : Math.max(32, Math.abs(p.vxSlide));
            const byCursor = Boolean(p.slideFromCursor);
            p.lx = Math.max(spRim.startX, Math.min(spRim.endX, p.lx));
            liftPileLeafAt(entry, i, sideVx * 2.1, -18, false, byCursor);
            continue;
          }
          p.lx = Math.max(spRim.startX, Math.min(spRim.endX, p.lx));
          p.lxRatio = spRim.span > 0 ? (p.lx - spRim.startX) / spRim.span : 0.5;
          const rim = computeRimPointInto(p.lx, m.w, m.rL, m.rR, rimScratch);
          p.rimY = rim.y;
          p.rimAngle = rim.angle;
          pileOrderDirty = true;
        } else {
          p.vxSlide = 0;
          p.slideFromCursor = false;
        }

        // Smoothly re-track leaf elevation & tilt angle to live underlying leafDrift mound
        if (entry.leafDrift) {
          const liveH = sampleDrift(entry.leafDrift, p.lx, m, 2);
          const maxCap = Math.max(0, liveH * 0.94);
          if (p.stackH > maxCap) {
            p.stackH += (maxCap - p.stackH) * (1 - Math.exp(-dt * 7.5));
            pileOrderDirty = true;
          } else if (Math.abs(p.vxSlide || 0) > 2 && maxCap > p.stackH) {
            // Raked leaf climbs gently up onto the shoulder berm ahead of it!
            p.stackH += (maxCap * 0.88 - p.stackH) * (1 - Math.exp(-dt * 4.5));
            pileOrderDirty = true;
          }
          p.renderH = (p.renderH === undefined ? p.stackH : p.renderH) + (p.stackH - (p.renderH === undefined ? p.stackH : p.renderH)) * (1 - Math.exp(-dt * 12));
          p.stackFrac = entry.leafDrift.maxH > 0 ? Math.min(1, p.stackH / entry.leafDrift.maxH) : 0;
          p.depthShade = 0.82 + Math.min(0.18, p.stackFrac * 0.20);
          const targetSlope = Math.atan(sampleDriftSlope(entry.leafDrift, p.lx, m, 2)) * 0.72;
          p.slopeAngle = (p.slopeAngle || 0) + (targetSlope - (p.slopeAngle || 0)) * (1 - Math.exp(-dt * 8));
          p.roll = (p.rimAngle || 0) + p.slopeAngle + p.tiltOffset;
        }

        // Damped harmonic spring back to rest orientation
        const wob = p.wobble || 0;
        const wobV = p.wobbleVel || 0;
        if (Math.abs(wob) > 0.001 || Math.abs(wobV) > 0.001) {
          const acc = -44 * wob - 7.0 * wobV;
          p.wobbleVel = Math.max(-5.5, Math.min(5.5, wobV + acc * dt));
          p.wobble = Math.max(-0.46, Math.min(0.46, wob + p.wobbleVel * dt));
        } else {
          p.wobble = 0;
          p.wobbleVel = 0;
        }
      }

      if (pileOrderDirty && entry.pile.length > 1) {
        entry.pile.sort((a, b) => (a.stackH - b.stackH) || (a.bornAt - b.bornAt));
      }

      // Angle-of-repose leaf-bed height-field relaxation (keeps undulating organic drifts)
      if (config.pile && entry.leafDrift) {
        if (entry.pile.length === 0) {
          // Decay empty bed quickly so cleared rim looks genuinely clean
          for (let bi = 0; bi < entry.leafDrift.n; bi += 1) {
            entry.leafDrift.heights[bi] *= Math.exp(-dt * 3.5);
            if (entry.leafDrift.heights[bi] < 0.02) entry.leafDrift.heights[bi] = 0;
          }
        } else {
          const isLightLeaf = config.pileMode === "light";
          const targetFrac = isLightLeaf
            ? (0.26 + (config.density / 100) * 0.28)
            : (0.44 + (config.density / 100) * 0.50);
          relaxDriftField(entry.leafDrift, dt, isLightLeaf ? 0.35 : 0.58, targetFrac, 0.16, isLightLeaf ? 0.095 : 0.014);
        }
      }

      // Step lifted rim leaves: cursor-interactive, aerodynamic flutter, re-settle on rim OR exit cleanly past edges!
      for (let i = entry.lifted.length - 1; i >= 0; i -= 1) {
        const u = entry.lifted[i];
        u.life += dt;
        u.swayPhase = (u.swayPhase || 0) + (u.swaySpeed || 2.4) * dt;
        const touched = lp ? applyCursorRepel(u, lp, dt, true) : false;
        if (!touched && u.cursorTouch) u.cursorTouch = Math.max(0, u.cursorTouch - dt * 0.35);

        const cosP = Math.cos(u.pitch);
        const flat = Math.abs(cosP);
        // Gentle air drag + soft flutter gravity (glides gracefully instead of falling like a brick)
        u.vx *= Math.exp(-dt * 1.15);
        u.vx += (gust * 24 + Math.cos(u.swayPhase) * (u.swayAmp || 16) * (0.6 + 0.4 * flat)) * dt * 0.65;
        u.vy += (28 * (0.72 + 0.45 * (1 - flat))) * dt;
        if (u.vy > 36) u.vy = 36 + (u.vy - 36) * Math.exp(-dt * 3);

        u.x += (u.vx + (u.vxExtra || 0)) * dt;
        u.y += (u.vy + (u.vyExtra || 0)) * dt;
        u.vxExtra = (u.vxExtra || 0) * Math.exp(-dt * 2.1);
        u.vyExtra = (u.vyExtra || 0) * Math.exp(-dt * 2.1);

        u.roll += (u.rollSpeed + (u.spinExtra || 0)) * dt;
        u.rollSpeed *= Math.exp(-dt * 0.35);
        u.spinExtra = (u.spinExtra || 0) * Math.exp(-dt * 2.2);
        u.pitch += (u.pitchSpeed + (u.spinExtra || 0) * 0.4) * dt;

        const spriteR = u.size * 1.18;
        // Clean edge exit recycling once feathered smoothly out at canvas boundary
        if (u.x < spriteR * 0.5 || u.x > cw - spriteR * 0.5 || u.y < spriteR * 0.4 || u.y > ch - spriteR * 0.5) {
          entry.lifted.splice(i, 1);
          continue;
        }

        if (u.fading) {
          u.fadeOut = (u.fadeOut || 0) + dt * (u.fadeRate || 1.2);
          if (u.fadeOut >= 1) {
            entry.lifted.splice(i, 1);
          }
          continue;
        }

        // In cursorFade=true mode, fade lifted leaves smoothly instead of abruptly popping at maxLife
        if (useCursorFade && u.cursorFadeMode) {
          if (u.life >= u.maxLife) {
            entry.lifted.splice(i, 1);
            continue;
          }
        } else if (useCursorFade && u.cursorTouch >= 0.52) {
          u.fading = true;
          u.fadeRate = 0.95;
          continue;
        } else if (u.life >= u.maxLife) {
          u.fading = true;
          u.fadeRate = 0.85;
          continue;
        }

        // Re-settle back onto the rim pile after arcing upward when cursorFade is OFF!
        const lxU = u.x - FALL_PAD_X;
        const totalVy = u.vy + (u.vyExtra || 0);
        if (u.life > 0.36 && totalVy > 0 && lxU >= 4 && lxU <= m.w - 4) {
          const rim = computeRimPointInto(lxU, m.w, m.rL, m.rR, rimScratch);
          const insideFlat = lxU >= spRim.startX && lxU <= spRim.endX;
          const pileH = config.pile && entry.leafDrift && insideFlat ? sampleDrift(entry.leafDrift, lxU, m, 2) : 0;
          if (u.y >= rim.y - pileH - 1.2) {
            if (!useCursorFade && config.pile && u.canResettle && insideFlat) {
              settleLeafOnRim(entry, u, pileMax);
              entry.lifted.splice(i, 1);
            } else {
              u.fading = true;
              u.fadeRate = 2.6;
              u.vy = Math.min(u.vy, 4);
            }
          }
        }
      }

      // Step warm typing sparkle motes
      for (let i = entry.sparks.length - 1; i >= 0; i -= 1) {
        const sp = entry.sparks[i];
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          entry.sparks.splice(i, 1);
          continue;
        }
        driftSpark(sp, 12, 1.2, dt);
      }
    }

    // === Autumn Render Pass ===
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    const sparkSprite = getSoftGlowSprite(tone.spark, "autspark");

    // 1. Floating golden pollen / bokeh dust motes
    if (entry.pollen.length > 0) {
      const canDrawSprite = Boolean(sparkSprite && typeof ctx.drawImage === "function");
      ctx.save();
      for (let i = 0; i < entry.pollen.length; i += 1) {
        const d = entry.pollen[i];
        const edgeA = computeEdgeAlpha(d.x, d.y, d.r + 2, cw, ch);
        const spawnA = smoothstep(0, d.fadeInDur || 0.78, d.age === undefined ? 1 : d.age);
        const endA = d.fading ? (1 - smoothstep(0, 1, d.fadeOut || 0)) : 1;
        const twinkle = 0.66 + 0.24 * Math.sin(d.phase * 1.1);
        const a = d.alpha * edgeA * spawnA * endA * twinkle;
        if (a <= 0.01) continue;
        ctx.globalAlpha = a;
        if (canDrawSprite) {
          const dd = d.r * 2.8;
          ctx.drawImage(sparkSprite, d.x - dd * 0.5, d.y - dd * 0.5, dd, dd);
        } else {
          drawSoftDisc(ctx, d.x, d.y, d.r, tone.pollen[d.colorIdx % tone.pollen.length]);
        }
      }
      ctx.restore();
    }

    // 2. Background falling leaves (z < 0.70)
    for (let i = 0; i < entry.leaves.length; i += 1) {
      const lf = entry.leaves[i];
      if (lf.z >= 0.70) continue;
      const spriteR = lf.size * 1.18;
      const edgeA = computeEdgeAlpha(lf.x, lf.y, spriteR, cw, ch);
      const spawnA = smoothstep(0, lf.fadeInDur || 0.68, lf.age === undefined ? 1 : lf.age);
      const fadeCurve = lf.fading ? smoothstep(0, 1, lf.fadeOut) : 0;
      const alpha = lf.alphaScale * edgeA * spawnA * (1 - fadeCurve);
      if (alpha <= 0.01) continue;
      const drawSize = lf.size * (0.86 + 0.14 * spawnA) * (1 - 0.10 * fadeCurve);
      const cosP = Math.cos(lf.pitch);
      const sinP = Math.sin(lf.pitch);
      const scaleY = Math.max(0.16, Math.abs(cosP));
      const skewX = sinP * 0.14 * (1 - scaleY * 0.55);
      drawLeafAt(ctx, lf.x, lf.y, lf.species, lf.colorIdx, drawSize, lf.roll, scaleY, skewX, cosP < 0, alpha, palPack);
    }

    // 3. Soft approaching landing shadows on top rim as leaves near touchdown
    if (config.pile && entry.leaves.length > 0) {
      const rimBaseY = getRimBaseY();
      const shadowMul = config.isLight ? 0.18 : 0.28;
      let shadowStateSaved = false;
      for (let i = 0; i < entry.leaves.length; i += 1) {
        const lf = entry.leaves[i];
        if (lf.fading || !lf.canSettle) continue;
        const lx = lf.x - FALL_PAD_X;
        if (lx < spRim.startX || lx > spRim.endX) continue;
        const surfY = rimBaseY - (entry.leafDrift ? sampleDrift(entry.leafDrift, lx, m, 2) : 0);
        const dist = surfY - lf.y;
        if (dist <= 0 || dist >= 26) continue;
        if (!shadowStateSaved) {
          ctx.save();
          ctx.fillStyle = tone.shadow;
          shadowStateSaved = true;
        }
        const prox = 1 - dist / 26;
        ctx.globalAlpha = prox * prox * shadowMul * lf.alphaScale;
        drawSoftEllipse(ctx, lf.x, surfY + 0.2, lf.size * (0.45 + 0.36 * prox), Math.max(0.8, lf.size * 0.14), 0);
      }
      if (shadowStateSaved) ctx.restore();
    }

    // 4. Multi-layer accumulated top-rim leaf pile & subtle under-bed
    renderAutumnLeafPile(ctx, entry, palPack, windNorm);

    // 5. Foreground falling leaves (z >= 0.70) with subtle grazing sunlit glint & 3D curl skew
    for (let i = 0; i < entry.leaves.length; i += 1) {
      const lf = entry.leaves[i];
      if (lf.z < 0.70) continue;
      const spriteR = lf.size * 1.18;
      const edgeA = computeEdgeAlpha(lf.x, lf.y, spriteR, cw, ch);
      const spawnA = smoothstep(0, lf.fadeInDur || 0.68, lf.age === undefined ? 1 : lf.age);
      const fadeCurve = lf.fading ? smoothstep(0, 1, lf.fadeOut) : 0;
      const cosP = Math.cos(lf.pitch);
      const sinP = Math.sin(lf.pitch);
      const absCos = Math.abs(cosP);
      // Warm subtle brightness lift at grazing angle as sunlight catches leaf face
      const glint = cosP > 0 ? (1 + 0.08 * Math.exp(-Math.pow((absCos - 0.36) / 0.16, 2))) : 1;
      const alpha = Math.min(1, lf.alphaScale * edgeA * spawnA * (1 - fadeCurve) * glint);
      if (alpha <= 0.01) continue;
      const drawSize = lf.size * (0.86 + 0.14 * spawnA) * (1 - 0.10 * fadeCurve);
      const scaleY = Math.max(0.16, absCos);
      const skewX = sinP * 0.16 * (1 - scaleY * 0.55);
      drawLeafAt(ctx, lf.x, lf.y, lf.species, lf.colorIdx, drawSize, lf.roll, scaleY, skewX, cosP < 0, alpha, palPack);
    }

    // 6. Lifted fluttering leaves (stay opaque until edge exit or re-settle when cursorFade=false!)
    for (let i = 0; i < entry.lifted.length; i += 1) {
      const u = entry.lifted[i];
      const edgeA = computeEdgeAlpha(u.x, u.y, u.size * 1.18, cw, ch);
      const lifeFade = useCursorFade && u.cursorFadeMode
        ? (1 - smoothstep(0.28, 1, u.life / Math.max(0.1, u.maxLife)))
        : 1;
      const retireFade = u.fading ? (1 - smoothstep(0, 1, u.fadeOut || 0)) : 1;
      const a = u.alpha * lifeFade * retireFade * edgeA;
      if (a <= 0.01) continue;
      const cosP = Math.cos(u.pitch);
      const sinP = Math.sin(u.pitch);
      const scaleY = Math.max(0.18, Math.abs(cosP));
      const skewX = sinP * 0.18 * (1 - scaleY * 0.5);
      drawLeafAt(ctx, u.x, u.y, u.species, u.colorIdx, u.size, u.roll, scaleY, skewX, cosP < 0, a, palPack);
    }

    // 7. Soft radial warm typing sparkle motes
    if (entry.sparks.length > 0) {
      const sc = tone.spark;
      const fallbackColor = `rgb(${sc[0]}, ${sc[1]}, ${sc[2]})`;
      ctx.save();
      for (let i = 0; i < entry.sparks.length; i += 1) {
        const sp = entry.sparks[i];
        const prog = sp.life / sp.maxLife;
        const edgeA = computeEdgeAlpha(sp.x, sp.y, sp.r + 2, cw, ch);
        const a = Math.sin(prog * Math.PI) * edgeA * (config.isLight ? 0.56 : 0.78);
        if (a <= 0.01) continue;
        ctx.globalAlpha = a;
        const rad = sp.r * (1 - prog * 0.30);
        if (sparkSprite && typeof ctx.drawImage === "function") {
          ctx.drawImage(sparkSprite, sp.x - rad, sp.y - rad, rad * 2, rad * 2);
        } else {
          drawSoftDisc(ctx, sp.x, sp.y, rad * 0.55, fallbackColor);
        }
      }
      ctx.restore();
    }
  };

  // === Overlay DOM Mount & Layout ===

  const ensureRelativePosition = (el, savedKey, entry) => {
    if (!el || !el.style) return;
    const cs = safeComputedStyle(el);
    if (cs && cs.position === "static") {
      if (!entry[savedKey]) {
        entry[savedKey] = { el, prevPos: el.style.position || "" };
      }
      el.style.position = "relative";
    }
  };

  const restorePosition = (saved) => {
    if (!saved || !saved.el || !saved.el.style) return;
    try {
      saved.el.style.position = saved.prevPos;
    } catch (_e) {}
  };

  const syncFixedOverlayPosition = (entry, wallNow) => {
    if (!entry.fixedMode || !entry.fallEl || !entry.fallEl.style) return;
    entry.fixedPosDirty = false;
    const m = entry.metrics;
    const anchorEl = m && m.useCardRim && entry.card ? entry.card : entry.outer;
    let rect = null;
    if (typeof entry.outer.getBoundingClientRect === "function") {
      try { rect = entry.outer.getBoundingClientRect(); } catch (_e) { rect = null; }
    }
    let anchorRect = rect;
    let usedCardAnchor = false;
    if (anchorEl && anchorEl !== entry.outer && typeof anchorEl.getBoundingClientRect === "function") {
      try {
        const ar = anchorEl.getBoundingClientRect();
        if (ar && ar.width >= 120 && ar.height > 0) {
          anchorRect = ar;
          usedCardAnchor = true;
        }
      } catch (_e) {}
    }
    const tNow = Number.isFinite(wallNow) ? wallNow : nowMs();
    if (rect) {
      entry.cachedRect = rect;
      entry.rectAtMs = tNow;
    }
    const vh = (win && Number(win.innerHeight)) || 900;
    const vw = (win && Number(win.innerWidth)) || 1440;
    const refR = anchorRect || rect;
    let scrolledOutOfClip = false;
    if (refR && m && m.clipAncestor && typeof m.clipAncestor.getBoundingClientRect === "function") {
      try {
        const cr = m.clipAncestor.getBoundingClientRect();
        if (cr && cr.height > 0 && (refR.top > cr.bottom || refR.bottom < cr.top)) {
          scrolledOutOfClip = true;
        }
      } catch (_e) {}
    }
    const fallTopOffset = getFallTopOffset();
    const offscreen = !refR || refR.width < 120 || refR.height < 28 ||
      scrolledOutOfClip ||
      refR.bottom < 0 || refR.top - fallTopOffset > vh ||
      refR.right < 0 || refR.left > vw;
    entry.cachedRefRect = refR || null;
    entry.fixedOffscreen = offscreen;

    let covered = Boolean(entry.lastModalCovered);
    if (!offscreen && (!entry.lastModalCheckAt || tNow - entry.lastModalCheckAt >= MODAL_CHECK_MS)) {
      entry.lastModalCheckAt = tNow;
      covered = isCoveredByModal(refR, entry.outer);
      entry.lastModalCovered = covered;
    }
    const hidden = offscreen || covered;
    entry.fixedHidden = hidden;
    if (hidden) {
      entry.fallEl.style.display = "none";
      return;
    }
    entry.fallEl.style.display = "";
    const hasCustomSnowY = Boolean(m && m.isSplitCard && m.snowY !== m.cardTopDelta);
    const originLeft = usedCardAnchor
      ? Math.round(anchorRect.left - FALL_PAD_X)
      : Math.round(rect.left + ((m && m.xOffset) || 0) - FALL_PAD_X);
    const originTop = usedCardAnchor && !hasCustomSnowY
      ? Math.round(anchorRect.top - fallTopOffset)
      : Math.round(rect.top - fallTopOffset + ((m && m.snowY) || 0));
    const padL = m && Number.isFinite(m.padLeft) ? m.padLeft : FALL_PAD_X;
    const boxLeft = originLeft + (FALL_PAD_X - padL);
    entry.fallOriginLeft = originLeft;
    entry.fallOriginTop = originTop;
    if (entry.lastFallLeft !== boxLeft) {
      entry.lastFallLeft = boxLeft;
      entry.fallEl.style.left = `${boxLeft}px`;
    }
    if (entry.lastFallTop !== originTop) {
      entry.lastFallTop = originTop;
      entry.fallEl.style.top = `${originTop}px`;
    }
  };

  const cancelFixedScrollRaf = () => {
    if (fixedScrollRafId !== null && win && typeof win.cancelAnimationFrame === "function") {
      try { win.cancelAnimationFrame(fixedScrollRafId); } catch (_e) {}
    }
    fixedScrollRafId = null;
  };

  const updateFixedWindowListeners = () => {
    let anyFixed = false;
    targets.forEach((entry) => {
      if (entry.fixedMode) anyFixed = true;
    });
    if (anyFixed && !fixedListenersAttached && win && typeof win.addEventListener === "function") {
      const flushDirtyFixed = () => {
        fixedScrollRafId = null;
        if (destroyed || !active) return;
        const t = nowMs();
        targets.forEach((entry) => {
          if (entry.fixedMode && entry.fixedPosDirty) {
            syncFixedOverlayPosition(entry, t);
          }
        });
      };
      fixedSyncHandler = (ev) => {
        const isScroll = Boolean(ev && ev.type === "scroll");
        const evTarget = isScroll ? ev.target : null;
        const isGlobalScroll = !evTarget || evTarget === doc || evTarget === win;
        let marked = false;
        targets.forEach((entry) => {
          if (!entry.fixedMode) return;
          if (isScroll && !isGlobalScroll) {
            if (!entry.outer || typeof evTarget.contains !== "function" || !evTarget.contains(entry.outer)) {
              return;
            }
          }
          entry.fixedPosDirty = true;
          marked = true;
        });
        if (!marked || fixedScrollRafId !== null) return;
        if (typeof win.requestAnimationFrame === "function") {
          fixedScrollRafId = win.requestAnimationFrame(flushDirtyFixed);
        } else {
          flushDirtyFixed();
        }
      };
      win.addEventListener("scroll", fixedSyncHandler, { passive: true, capture: true });
      win.addEventListener("resize", fixedSyncHandler, { passive: true });
      fixedListenersAttached = true;
    } else if (!anyFixed && fixedListenersAttached && win && typeof win.removeEventListener === "function") {
      cancelFixedScrollRaf();
      try { win.removeEventListener("scroll", fixedSyncHandler, true); } catch (_e) {}
      try { win.removeEventListener("resize", fixedSyncHandler); } catch (_e) {}
      fixedSyncHandler = null;
      fixedListenersAttached = false;
    }
  };

  const mountCornerOverlay = (entry) => {
    if (!config.cornerGlow) {
      if (entry.cornerEl) {
        clearCornerCanvases(entry);
        try { if (entry.cornerEl.parentNode) entry.cornerEl.parentNode.removeChild(entry.cornerEl); } catch (_e) {}
        entry.cornerEl = null;
        entry.cornerCanvas = null;
        entry.cornerTrCanvas = null;
        entry.cornerBlCanvas = null;
        entry.cornerRimEl = null;
      }
      entry.lastCornerVis = undefined;
      entry.lastCornerBlOp = undefined;
      entry.cornerPaintDeferred = false;
      restorePosition(entry.savedCardPos);
      entry.savedCardPos = null;
      return;
    }
    const card = entry.card || entry.outer;
    if (!card || !doc || typeof doc.createElement !== "function") return;

    let freshlyMounted = false;
    if (!entry.cornerEl) {
      ensureRelativePosition(card, "savedCardPos", entry);
      const wrap = doc.createElement("div");
      wrap.setAttribute("data-rudex-autumn-overlay", "corner");
      wrap.setAttribute("data-rudex-seasonal-mode", config.mode);
      wrap.setAttribute("data-rudex-ignore", "1");
      wrap.setAttribute("aria-hidden", "true");
      if (wrap.style) {
        wrap.style.cssText = "position:absolute;inset:0;overflow:hidden;border-radius:inherit;pointer-events:none;z-index:0;";
      }
      const trCv = doc.createElement("canvas");
      trCv.setAttribute("data-rudex-corner", "tr");
      trCv.setAttribute("aria-hidden", "true");
      if (trCv.style) {
        trCv.style.cssText = `position:absolute;top:0;right:0;width:${CORNER_TR_W}px;height:${CORNER_TR_H}px;display:block;pointer-events:none;`;
      }
      const blCv = doc.createElement("canvas");
      blCv.setAttribute("data-rudex-corner", "bl");
      blCv.setAttribute("aria-hidden", "true");
      if (blCv.style) {
        blCv.style.cssText = `position:absolute;left:0;bottom:0;width:${CORNER_BL_W}px;height:${CORNER_BL_H}px;display:block;pointer-events:none;`;
      }
      const rimEl = doc.createElement("div");
      rimEl.setAttribute("data-rudex-corner", "rim");
      rimEl.setAttribute("aria-hidden", "true");
      if (rimEl.style) {
        rimEl.style.cssText = "position:absolute;top:0;left:0;right:0;height:1px;opacity:0.68;pointer-events:none;";
      }
      wrap.appendChild(trCv);
      wrap.appendChild(blCv);
      wrap.appendChild(rimEl);
      try {
        // Append rather than insertBefore(firstChild) so React-managed :first-child selectors & initial child order stay intact
        if (typeof card.appendChild === "function") {
          card.appendChild(wrap);
        }
      } catch (_e) {
        return;
      }
      entry.cornerEl = wrap;
      entry.cornerTrCanvas = trCv;
      entry.cornerBlCanvas = blCv;
      entry.cornerRimEl = rimEl;
      entry.cornerCanvas = trCv;
      entry.lastCornerVis = undefined;
      entry.lastCornerBlOp = undefined;
      freshlyMounted = true;
    }
    if (entry.cornerEl && typeof entry.cornerEl.setAttribute === "function") {
      entry.cornerEl.setAttribute("data-rudex-seasonal-mode", config.mode);
    }
    // Match exact inner padding-box border-radius when card has a visible border >= 1px
    if (entry.cornerEl && entry.cornerEl.style && entry.metrics) {
      const m = entry.metrics;
      if ((m.cardBL || 0) >= 0.5 || (m.cardBT || 0) >= 0.5 || (m.cardBR || 0) >= 0.5 || (m.cardBB || 0) >= 0.5) {
        const rTL = Math.max(0, Math.round((m.cardRL - Math.max(m.cardBL || 0, m.cardBT || 0)) * 10) / 10);
        const rTR = Math.max(0, Math.round((m.cardRR - Math.max(m.cardBR || 0, m.cardBT || 0)) * 10) / 10);
        const rBR = Math.max(0, Math.round((m.cardRBR - Math.max(m.cardBR || 0, m.cardBB || 0)) * 10) / 10);
        const rBL = Math.max(0, Math.round((m.cardRBL - Math.max(m.cardBL || 0, m.cardBB || 0)) * 10) / 10);
        entry.cornerEl.style.borderRadius = `${rTL}px ${rTR}px ${rBR}px ${rBL}px`;
      } else {
        entry.cornerEl.style.borderRadius = "inherit";
      }
    }
    // Force immediate opacity application on fresh mount/remount so there is NEVER a 1-frame bright flash!
    updateCornerFade(entry, false, freshlyMounted);
    // Skip expensive canvas reallocation/repaint when fully faded out (defer until blooming back)
    if (!freshlyMounted && typeof entry.cornerVis === "number" && entry.cornerVis <= 0.002) {
      entry.cornerPaintDeferred = true;
    } else {
      paintCornerGlow(entry);
    }
  };

  const applyEntryLayout = (entry) => {
    const prevM = entry.metrics;
    const m = measureComposerMetrics(entry);
    entry.metrics = m;
    entry.metricsDirty = false;
    entry.heightOnlyDirty = false;
    const initTm = (!entry.baseCardH || (prevM && Math.abs((prevM.cardInnerW || prevM.cardW) - m.cardInnerW) > 12))
      ? null
      : readComposerTextMetrics(entry);
    if (!entry.baseCardH || (prevM && Math.abs((prevM.cardInnerW || prevM.cardW) - m.cardInnerW) > 12) || (initTm && initTm.chars === 0 && initTm.extraLines === 0)) {
      entry.baseCardH = m.cardInnerH || m.cardH;
    }
    if (m.rect) {
      entry.cachedRect = m.rect;
      entry.rectAtMs = nowMs();
    }
    if (entry.fallEl && typeof entry.fallEl.setAttribute === "function") {
      entry.fallEl.setAttribute("data-rudex-seasonal-mode", config.mode);
    }

    const wantFixed = m.needsFixed;
    if (entry.fallEl && entry.fixedMode !== wantFixed) {
      try { if (entry.fallEl.parentNode) entry.fallEl.parentNode.removeChild(entry.fallEl); } catch (_e) {}
      if (wantFixed) {
        restorePosition(entry.savedOuterPos);
        entry.savedOuterPos = null;
        doc.body.appendChild(entry.fallEl);
      } else {
        ensureRelativePosition(entry.outer, "savedOuterPos", entry);
        entry.outer.appendChild(entry.fallEl);
      }
      entry.fixedMode = wantFixed;
      entry.lastModalCheckAt = 0;
      updateFixedWindowListeners();
    }

    const cw = m.w + FALL_PAD_X * 2;
    const padL = Number.isFinite(m.padLeft) ? m.padLeft : FALL_PAD_X;
    const padR = Number.isFinite(m.padRight) ? m.padRight : FALL_PAD_X;
    const boxW = m.w + padL + padR;
    const clippedX = padL < FALL_PAD_X || padR < FALL_PAD_X;
    const ch = getFallCanvasHeight();
    const fallTopOffset = getFallTopOffset();
    const dpr = getDpr();

    if (resizeObserver && entry.observedHClip !== (m.hClipAncestor || null)) {
      if (entry.observedHClip) {
        try { resizeObserver.unobserve(entry.observedHClip); } catch (_e) {}
      }
      entry.observedHClip = m.hClipAncestor || null;
      entry.lastHClipW = 0;
      if (entry.observedHClip && entry.observedHClip !== entry.outer && entry.observedHClip !== entry.card) {
        if (typeof entry.observedHClip.getBoundingClientRect === "function") {
          try {
            const hr = entry.observedHClip.getBoundingClientRect();
            if (hr && hr.width > 0) entry.lastHClipW = Math.round(hr.width);
          } catch (_e) {}
        }
        try { resizeObserver.observe(entry.observedHClip); } catch (_e) {}
      }
    }

    if (entry.fallEl && entry.fallEl.style) {
      entry.fallEl.style.transition = "";
      entry.fallEl.style.opacity = "";
      if (entry.fixedMode) {
        entry.fallEl.style.position = "fixed";
        entry.fallEl.style.width = `${boxW}px`;
        entry.fallEl.style.height = `${ch}px`;
        // Keep strictly below headers (z=30) & dropdown menus/submenus/popovers (z>=20..50)
        entry.fallEl.style.zIndex = "12";
        entry.fallEl.style.pointerEvents = "none";
        entry.fallEl.style.contain = "layout";
        entry.fallEl.style.overflow = clippedX ? "hidden" : "visible";
        entry.lastModalCheckAt = 0;
        entry.fixedPosDirty = true;
        entry.lastFallLeft = undefined;
        entry.lastFallTop = undefined;
        syncFixedOverlayPosition(entry, nowMs());
      } else {
        ensureRelativePosition(entry.outer, "savedOuterPos", entry);
        entry.fallEl.style.position = "absolute";
        entry.fallEl.style.display = "";
        // Compensate CSS padding-box origin of position:absolute inside bordered outer element,
        // while clamping horizontal overhang strictly inside narrow/split panes so scrollWidth NEVER grows!
        entry.fallEl.style.left = `${Math.round((m.xOffset || 0) - (m.outerBL || 0) - padL)}px`;
        entry.fallEl.style.top = `${Math.round(-fallTopOffset + (m.snowY || 0) - (m.outerBT || 0))}px`;
        entry.fallEl.style.width = `${boxW}px`;
        entry.fallEl.style.height = `${ch}px`;
        entry.fallEl.style.zIndex = "8";
        entry.fallEl.style.pointerEvents = "none";
        entry.fallEl.style.contain = "layout";
        entry.fallEl.style.overflow = clippedX ? "hidden" : "visible";
      }
    }
    if (entry.fallCanvas && entry.fallCanvas.style) {
      const nextMarginL = padL < FALL_PAD_X ? `${-(FALL_PAD_X - padL)}px` : "";
      if (entry.fallCanvas.style.marginLeft !== nextMarginL) {
        entry.fallCanvas.style.marginLeft = nextMarginL;
      }
    }

    const needResize = Boolean(entry.fallCanvas) && (!prevM ||
      entry.lastDpr !== dpr ||
      entry.fallCanvas.width !== Math.round(cw * dpr) ||
      entry.fallCanvas.height !== Math.round(ch * dpr));
    entry.lastDpr = dpr;
    if (needResize) {
      entry.fallCanvas.width = Math.round(cw * dpr);
      entry.fallCanvas.height = Math.round(ch * dpr);
      entry.fallCtx = null;
      entry.snowBodyGrad = null;
      entry.snowBodyGradKey = "";
      entry.snowCrestGrad = null;
      entry.snowCrestGradKey = "";
      entry.snowGradCtx = null;
      entry.autumnBedGrad = null;
      entry.autumnBedGradKey = "";
      entry.autumnGradCtx = null;
      if (entry.fallCanvas.style) {
        entry.fallCanvas.style.width = `${cw}px`;
        entry.fallCanvas.style.height = `${ch}px`;
      }
    }

    syncPileGeometry(entry);
    reconcileParticleCounts(entry);

    // Height-only changes NEVER repaint the pinned fixed-size corner canvases (0ms lag on Shift+Enter!)
    const cornerNeedsRepaint = entry.cornerDirty || !prevM ||
      entry.cornerDpr !== dpr ||
      Math.abs((prevM.cardInnerW || 0) - (m.cardInnerW || 0)) > 2 ||
      prevM.compact !== m.compact ||
      prevM.cardRL !== m.cardRL || prevM.cardRR !== m.cardRR ||
      prevM.cardRBL !== m.cardRBL || prevM.cardRBR !== m.cardRBR ||
      prevM.cardBL !== m.cardBL || prevM.cardBR !== m.cardBR ||
      prevM.cardBT !== m.cardBT || prevM.cardBB !== m.cardBB;
    entry.cornerDirty = false;
    if (cornerNeedsRepaint || (config.cornerGlow && !entry.cornerEl) || (!config.cornerGlow && entry.cornerEl)) {
      mountCornerOverlay(entry);
    } else if (config.cornerGlow && entry.cornerEl) {
      syncCornerHeight(entry, m.cardInnerH || m.cardH);
    }
  };

  const mountEntry = (outer, card) => {
    if (!doc || typeof doc.createElement !== "function") return null;
    const entry = {
      outer,
      card: card || outer,
      fallEl: null,
      fallCanvas: null,
      fallCtx: null,
      snowBodyGrad: null,
      snowBodyGradKey: "",
      snowCrestGrad: null,
      snowCrestGradKey: "",
      snowGradCtx: null,
      autumnBedGrad: null,
      autumnBedGradKey: "",
      autumnGradCtx: null,
      cornerEl: null,
      cornerCanvas: null,
      cornerTrCanvas: null,
      cornerBlCanvas: null,
      cornerRimEl: null,
      cornerDpr: 0,
      lastDpr: 0,
      cornerPaintDeferred: false,
      lastCornerBlOp: undefined,
      baseCardH: 0,
      cachedEd: null,
      lastInputCheckAt: 0,
      rapidInputStreak: 0,
      cornerFadeDirty: false,
      pendingCornerThrottle: false,
      lastCornerSimTime: -1,
      cornerFadeTimer: null,
      lastRoOuterW: 0,
      lastRoOuterH: 0,
      lastRoCardW: 0,
      lastRoCardH: 0,
      lastFallLeft: undefined,
      lastFallTop: undefined,
      heightOnlyDirty: false,
      fixedMode: false,
      fixedPosDirty: true,
      fixedOffscreen: false,
      cachedRefRect: null,
      fixedHidden: false,
      lastModalCheckAt: 0,
      lastModalCovered: false,
      savedOuterPos: null,
      savedCardPos: null,
      observedHClip: null,
      lastHClipW: 0,
      inputHandler: null,
      keyHandler: null,
      compEndHandler: null,
      metrics: null,
      cachedRect: null,
      rectAtMs: 0,
      prevCursorLx: NaN,
      metricsDirty: true,
      cornerDirty: true,
      visible: true,
      seed: rand(0, Math.PI * 2),
      gustEnergy: 0,
      lastGustAt: 0,
      lastCursorLiftAt: 0,
      lastCursorPuffAt: 0,
      leaves: [],
      pile: [],
      leafDrift: null,
      pileSeeded: false,
      lifted: [],
      snowFlakes: [],
      snowDrift: null,
      pollen: [],
      sparks: [],
    };

    const initMetrics = measureComposerMetrics(entry);
    entry.fixedMode = initMetrics.needsFixed;

    const fallEl = doc.createElement("div");
    fallEl.setAttribute("data-rudex-autumn-overlay", "fall");
    fallEl.setAttribute("data-rudex-seasonal-mode", config.mode);
    fallEl.setAttribute("data-rudex-ignore", "1");
    fallEl.setAttribute("aria-hidden", "true");
    const fallCanvas = doc.createElement("canvas");
    fallCanvas.setAttribute("aria-hidden", "true");
    if (fallCanvas.style) {
      fallCanvas.style.cssText = "display:block;pointer-events:none;";
    }
    fallEl.appendChild(fallCanvas);

    try {
      if (entry.fixedMode && doc.body) {
        doc.body.appendChild(fallEl);
      } else {
        ensureRelativePosition(outer, "savedOuterPos", entry);
        outer.appendChild(fallEl);
      }
    } catch (_e) {
      return null;
    }

    entry.fallEl = fallEl;
    entry.fallCanvas = fallCanvas;

    if (typeof outer.addEventListener === "function") {
      entry.inputHandler = (ev) => triggerTypingGust(entry, ev);
      entry.keyHandler = (ev) => {
        if (ev && ev.repeat) return;
        const k = ev && ev.key;
        if (k === "Enter" || k === "Backspace" || k === "Delete" || k === "Escape") {
          updateCornerFade(entry, false, false, false);
        }
      };
      entry.compEndHandler = () => updateCornerFade(entry, false, false, false);
      outer.addEventListener("input", entry.inputHandler, { passive: true });
      outer.addEventListener("keyup", entry.keyHandler, { passive: true });
      outer.addEventListener("compositionend", entry.compEndHandler, { passive: true });
    }

    if (resizeObserver) {
      try { resizeObserver.observe(outer); } catch (_e) {}
      if (entry.card && entry.card !== outer) {
        try { resizeObserver.observe(entry.card); } catch (_e) {}
      }
    }
    if (intersectionObserver) {
      try { intersectionObserver.observe(outer); } catch (_e) {}
    }

    targets.set(outer, entry);
    applyEntryLayout(entry);
    updateFixedWindowListeners();
    stepAndRenderEntry(entry, 0, true, nowMs());
    return entry;
  };

  const unmountEntry = (outer) => {
    const entry = targets.get(outer);
    if (!entry) return;
    targets.delete(outer);

    if (entry.cornerFadeTimer !== null && win && typeof win.clearTimeout === "function") {
      try { win.clearTimeout(entry.cornerFadeTimer); } catch (_e) {}
    }
    entry.cornerFadeTimer = null;
    if (outer && typeof outer.removeEventListener === "function") {
      if (entry.inputHandler) {
        try { outer.removeEventListener("input", entry.inputHandler); } catch (_e) {}
      }
      if (entry.keyHandler) {
        try { outer.removeEventListener("keyup", entry.keyHandler); } catch (_e) {}
      }
      if (entry.compEndHandler) {
        try { outer.removeEventListener("compositionend", entry.compEndHandler); } catch (_e) {}
      }
    }
    if (resizeObserver) {
      try { resizeObserver.unobserve(outer); } catch (_e) {}
      if (entry.card && entry.card !== outer) {
        try { resizeObserver.unobserve(entry.card); } catch (_e) {}
      }
      if (entry.observedHClip && entry.observedHClip !== outer && entry.observedHClip !== entry.card) {
        try { resizeObserver.unobserve(entry.observedHClip); } catch (_e) {}
      }
    }
    entry.observedHClip = null;
    if (intersectionObserver) {
      try { intersectionObserver.unobserve(outer); } catch (_e) {}
    }

    zeroCanvas(entry.fallCanvas);
    clearCornerCanvases(entry);
    try { if (entry.fallEl && entry.fallEl.parentNode) entry.fallEl.parentNode.removeChild(entry.fallEl); } catch (_e) {}
    try { if (entry.cornerEl && entry.cornerEl.parentNode) entry.cornerEl.parentNode.removeChild(entry.cornerEl); } catch (_e) {}
    entry.fallCtx = null;
    entry.snowBodyGrad = null;
    entry.snowBodyGradKey = "";
    entry.snowCrestGrad = null;
    entry.snowCrestGradKey = "";
    entry.snowGradCtx = null;
    entry.autumnBedGrad = null;
    entry.autumnBedGradKey = "";
    entry.autumnGradCtx = null;
    entry.cachedRefRect = null;
    entry.cornerTrCanvas = null;
    entry.cornerBlCanvas = null;
    entry.cornerRimEl = null;
    entry.cornerCanvas = null;
    entry.cachedEd = null;

    restorePosition(entry.savedOuterPos);
    restorePosition(entry.savedCardPos);
    entry.leaves = [];
    entry.pile = [];
    entry.leafDrift = null;
    entry.lifted = [];
    entry.snowFlakes = [];
    entry.snowDrift = null;
    entry.pollen = [];
    entry.sparks = [];
    entry.cachedRect = null;
    updateFixedWindowListeners();
  };

  const sweepOrphanOverlays = () => {
    if (!doc || typeof doc.querySelectorAll !== "function") return;
    try {
      const nodes = doc.querySelectorAll("[data-rudex-autumn-overlay]");
      for (let i = 0; nodes && i < nodes.length; i += 1) {
        const n = nodes[i];
        if (!n) continue;
        let owned = false;
        targets.forEach((entry) => {
          if (entry.fallEl === n || entry.cornerEl === n) owned = true;
        });
        if (!owned) {
          if (typeof n.querySelectorAll === "function") {
            const cvs = n.querySelectorAll("canvas");
            for (let j = 0; cvs && j < cvs.length; j += 1) zeroCanvas(cvs[j]);
          }
          try { if (n.parentNode) n.parentNode.removeChild(n); } catch (_e) {}
        }
      }
    } catch (_e) {}
  };

  const detachPointerListeners = () => {
    pointer.active = false;
    pointer.vx = 0;
    pointer.vy = 0;
    pointer.lastMoveMs = 0;
    targets.forEach((entry) => { entry.prevCursorLx = NaN; });
    if (!pointerListenersAttached || !win || typeof win.removeEventListener !== "function") {
      pointerListenersAttached = false;
      pointerMoveHandler = null;
      pointerLeaveHandler = null;
      return;
    }
    try { win.removeEventListener("pointermove", pointerMoveHandler); } catch (_e) {}
    try { win.removeEventListener("pointerleave", pointerLeaveHandler); } catch (_e) {}
    pointerMoveHandler = null;
    pointerLeaveHandler = null;
    pointerListenersAttached = false;
  };

  const updatePointerListeners = () => {
    const want = active && !destroyed && Boolean(config.cursorRepel) && !reducedMotion;
    if (!want) {
      if (pointerListenersAttached) detachPointerListeners();
      return;
    }
    if (pointerListenersAttached || !win || typeof win.addEventListener !== "function") return;
    pointerMoveHandler = (ev) => {
      if (!ev || !Number.isFinite(ev.clientX) || !Number.isFinite(ev.clientY)) return;
      const t = nowMs();
      const cx = ev.clientX;
      const cy = ev.clientY;
      if (pointer.active && pointer.lastMoveMs > 0) {
        const dtSec = Math.max(0.004, Math.min(0.25, (t - pointer.lastMoveMs) / 1000));
        const ivx = Math.max(-720, Math.min(720, (cx - pointer.lastClientX) / dtSec));
        const ivy = Math.max(-720, Math.min(720, (cy - pointer.lastClientY) / dtSec));
        pointer.vx = pointer.vx * 0.42 + ivx * 0.58;
        pointer.vy = pointer.vy * 0.42 + ivy * 0.58;
      } else {
        pointer.vx = 0;
        pointer.vy = 0;
      }
      pointer.active = true;
      pointer.clientX = cx;
      pointer.clientY = cy;
      pointer.lastClientX = cx;
      pointer.lastClientY = cy;
      pointer.lastMoveMs = t;

      let near = false;
      targets.forEach((entry) => {
        if (near || !entry.visible || entry.fixedHidden) return;
        const m = entry.metrics;
        const baseR = m && m.compact ? REPEL_RADIUS_COMPACT : REPEL_RADIUS;
        const pad = baseR * (0.72 + 0.28 * getCursorStrength()) + 28;
        let leftEdge;
        let topEdge;
        if (entry.fixedMode && Number.isFinite(entry.fallOriginLeft) && Number.isFinite(entry.fallOriginTop)) {
          leftEdge = entry.fallOriginLeft;
          topEdge = entry.fallOriginTop;
        } else {
          const rect = entry.cachedRect || (m && m.rect);
          if (!rect) return;
          leftEdge = rect.left + ((m && m.xOffset) || 0) - FALL_PAD_X;
          topEdge = rect.top - getFallTopOffset() + ((m && m.snowY) || 0);
        }
        const cw = ((m && m.w) || 0) + FALL_PAD_X * 2;
        if (
          cx >= leftEdge - pad &&
          cx <= leftEdge + cw + pad &&
          cy >= topEdge - pad &&
          cy <= topEdge + getFallCanvasHeight() + pad
        ) {
          near = true;
        }
      });
      if (near) {
        boostUntilMs = Math.max(boostUntilMs, t + 550);
        ensureRafRunning();
      }
    };
    pointerLeaveHandler = () => {
      pointer.active = false;
      pointer.vx = 0;
      pointer.vy = 0;
      pointer.lastMoveMs = 0;
      targets.forEach((entry) => { entry.prevCursorLx = NaN; });
    };
    win.addEventListener("pointermove", pointerMoveHandler, { passive: true });
    win.addEventListener("pointerleave", pointerLeaveHandler, { passive: true });
    pointerListenersAttached = true;
  };

  // === Observers & Global Listeners ===

  const initObservers = () => {
    if (!win || !doc) return;
    if (!resizeObserver && typeof win.ResizeObserver === "function") {
      try {
        resizeObserver = new win.ResizeObserver((entries) => {
          const tNow = nowMs();
          const markResized = (st, roEntry, isCard) => {
            const bbs = roEntry && roEntry.borderBoxSize;
            const bb0 = Array.isArray(bbs) ? bbs[0] : (bbs && Number.isFinite(bbs.inlineSize) ? bbs : null);
            const cr = roEntry && roEntry.contentRect;
            const wNow = bb0 && Number.isFinite(bb0.inlineSize) && bb0.inlineSize > 0
              ? bb0.inlineSize
              : (cr && Number.isFinite(cr.width) && cr.width > 0 ? cr.width : 0);
            const hNow = bb0 && Number.isFinite(bb0.blockSize) && bb0.blockSize > 0
              ? bb0.blockSize
              : (cr && Number.isFinite(cr.height) && cr.height > 0 ? cr.height : 0);
            const isBorderBox = Boolean(bb0 && Number.isFinite(bb0.inlineSize) && bb0.inlineSize > 0);
            const m = st.metrics;
            const prevRoW = isCard ? st.lastRoCardW : st.lastRoOuterW;
            const fallbackW = isBorderBox && m ? (isCard ? m.cardW : (m.outerW || m.w)) : 0;
            const refW = prevRoW > 0 ? prevRoW : fallbackW;
            if (wNow > 0) {
              if (isCard) st.lastRoCardW = wNow;
              else st.lastRoOuterW = wNow;
            }
            const prevCardH = (m && m.cardH) || 0;
            const isClampedPill = Boolean(m && prevCardH > 0 && Math.max(m.cardRL || 0, m.cardRR || 0) >= prevCardH * 0.48);
            if (!isClampedPill && wNow > 0 && hNow > 0 && refW > 0 && Math.abs(wNow - refW) <= 1.2 && m) {
              const approxH = Math.round(hNow);
              if (isCard) {
                st.lastRoCardH = approxH;
                st.lastRoCardIsBorderBox = isBorderBox;
              } else {
                if (isBorderBox) st.lastRoOuterH = approxH;
                if (st.card === st.outer) {
                  st.lastRoCardH = approxH;
                  st.lastRoCardIsBorderBox = isBorderBox;
                }
              }
              st.heightOnlyDirty = true;
              // Sync bottom-docked fixed overlay immediately BEFORE browser paints resized frame (zero Shift+Enter bounce!)
              if (st.fixedMode) {
                st.fixedPosDirty = true;
                syncFixedOverlayPosition(st, tNow);
              }
              if (config.cornerGlow && st.cornerEl) {
                const borderV = isBorderBox ? ((m.cardBT || 0) + (m.cardBB || 0)) : 0;
                syncCornerHeight(st, Math.max(24, Math.round(hNow - borderV)));
              }
              return;
            }
            st.metricsDirty = true;
            if (st.fixedMode) st.fixedPosDirty = true;
          };
          for (let i = 0; i < entries.length; i += 1) {
            const roEntry = entries[i];
            const el = roEntry && roEntry.target;
            if (!el) continue;
            const direct = targets.get(el);
            if (direct) {
              markResized(direct, roEntry, false);
              continue;
            }
            targets.forEach((st) => {
              if (st.card === el) {
                markResized(st, roEntry, true);
              } else if (st.observedHClip === el) {
                const rawW = (roEntry && roEntry.contentRect && Number.isFinite(roEntry.contentRect.width))
                  ? roEntry.contentRect.width
                  : (typeof el.clientWidth === "number" ? el.clientWidth : 0);
                const wNow = rawW > 0 ? Math.round(rawW) : 0;
                if (wNow > 0 && st.lastHClipW > 0 && Math.abs(wNow - st.lastHClipW) <= 1) {
                  return;
                }
                if (wNow > 0) st.lastHClipW = wNow;
                st.metricsDirty = true;
                if (st.fixedMode) st.fixedPosDirty = true;
              }
            });
          }
          if (reducedMotion && active) {
            renderStaticFrameAll();
          }
        });
      } catch (_e) { resizeObserver = null; }
    }

    if (!intersectionObserver && typeof win.IntersectionObserver === "function") {
      try {
        intersectionObserver = new win.IntersectionObserver((entries) => {
          let anyVis = false;
          let sawDetached = false;
          for (let i = 0; i < entries.length; i += 1) {
            const ie = entries[i];
            if (!ie || !ie.target) continue;
            const st = targets.get(ie.target);
            if (st) {
              st.visible = Boolean(ie.isIntersecting);
              if (st.visible) anyVis = true;
              else if (ie.target.isConnected === false) sawDetached = true;
            }
          }
          if (sawDetached && active && !destroyed) {
            scheduleSyncAnchors(40);
          }
          if (anyVis && active && !reducedMotion && !docHidden && !isBlurPaused()) {
            ensureRafRunning();
          }
        }, { rootMargin: "120px" });
      } catch (_e) { intersectionObserver = null; }
    }

    if (!mediaQueryList && typeof win.matchMedia === "function") {
      try {
        mediaQueryList = win.matchMedia("(prefers-reduced-motion: reduce)");
        reducedMotion = Boolean(mediaQueryList && mediaQueryList.matches);
        mediaQueryHandler = (ev) => {
          reducedMotion = Boolean(ev && ev.matches);
          updatePointerListeners();
          if (!active) return;
          if (reducedMotion) {
            stopRaf();
            renderStaticFrameAll();
          } else {
            ensureRafRunning();
          }
        };
        if (mediaQueryList && typeof mediaQueryList.addEventListener === "function") {
          mediaQueryList.addEventListener("change", mediaQueryHandler);
        } else if (mediaQueryList && typeof mediaQueryList.addListener === "function") {
          mediaQueryList.addListener(mediaQueryHandler);
        }
      } catch (_e) {
        reducedMotion = false;
      }
    }

    if (!visibilityHandler && typeof doc.addEventListener === "function") {
      docHidden = Boolean(doc.hidden);
      visibilityHandler = () => {
        docHidden = Boolean(doc.hidden);
        if (docHidden) {
          cancelVisibilitySyncRaf();
          stopRaf();
        } else if (active && !destroyed) {
          lastTickMs = 0;
          if (win && typeof win.requestAnimationFrame === "function") {
            if (!visibilitySyncRafId) {
              visibilitySyncRafId = win.requestAnimationFrame(() => {
                visibilitySyncRafId = 0;
                if (destroyed || !active || docHidden) return;
                syncAnchors();
                if (!reducedMotion && !isBlurPaused() && !isHostModalPaused()) ensureRafRunning();
              });
            }
          } else {
            syncAnchors();
            if (!reducedMotion && !isBlurPaused() && !isHostModalPaused()) ensureRafRunning();
          }
        }
      };
      doc.addEventListener("visibilitychange", visibilityHandler);
    }

    if (!windowBlurHandler && win && typeof win.addEventListener === "function") {
      windowBlurred = doc && typeof doc.hasFocus === "function" ? !doc.hasFocus() : false;
      windowBlurHandler = () => {
        windowBlurred = true;
        pointer.active = false;
        pointer.vx = 0;
        pointer.vy = 0;
        pointer.lastMoveMs = 0;
        targets.forEach((entry) => { entry.prevCursorLx = NaN; });
        if (config.pauseOnBlur !== false) {
          stopRaf();
        }
      };
      windowFocusHandler = () => {
        windowBlurred = false;
        const isVis = doc
          ? (typeof doc.visibilityState === "string" ? doc.visibilityState === "visible" : !doc.hidden)
          : true;
        docHidden = !isVis;
        if (isVis && active && !destroyed) {
          targets.forEach((entry) => {
            if (entry.lastDpr && entry.lastDpr !== getDpr()) {
              entry.metricsDirty = true;
              entry.cornerDirty = true;
            }
            if (entry.fixedMode) entry.fixedPosDirty = true;
          });
          lastTickMs = 0;
          if (!reducedMotion && !isHostModalPaused()) ensureRafRunning();
        }
      };
      win.addEventListener("blur", windowBlurHandler, { passive: true });
      win.addEventListener("focus", windowFocusHandler, { passive: true });
    }

    const syncHostModalPause = () => {
      if (isHostModalPaused()) {
        stopRaf();
      } else if (active && !destroyed && !reducedMotion && !docHidden && !isBlurPaused()) {
        lastTickMs = 0;
        ensureRafRunning();
      }
    };
    if (!modalPauseObserver && doc && doc.documentElement && win && typeof win.MutationObserver === "function") {
      try {
        modalPauseObserver = new win.MutationObserver(syncHostModalPause);
        modalPauseObserver.observe(doc.documentElement, {
          attributes: true,
          attributeFilter: ["data-rudex-modal-open", "data-rudex-native-modal-open", "data-rudex-annotator-open", "data-rudex-animating"],
        });
      } catch (_e) {
        modalPauseObserver = null;
      }
    }
    if (!seasonalWakeHandler && win && typeof win.addEventListener === "function") {
      seasonalWakeHandler = syncHostModalPause;
      try { win.addEventListener("rudex:seasonal-wake", seasonalWakeHandler, { passive: true }); } catch (_e) {}
    }
  };

  const clearResyncTimer = () => {
    if (resyncTimer !== null && win && typeof win.clearTimeout === "function") {
      try { win.clearTimeout(resyncTimer); } catch (_e) {}
    }
    resyncTimer = null;
  };

  const scheduleSyncAnchors = (delayMs) => {
    if (destroyed || !active || !doc || resyncTimer !== null) return;
    if (!win || typeof win.setTimeout !== "function") {
      syncAnchors();
      return;
    }
    resyncTimer = win.setTimeout(() => {
      resyncTimer = null;
      if (!destroyed && active && !docHidden) syncAnchors();
    }, typeof delayMs === "number" ? delayMs : 60);
  };

  const teardownObservers = () => {
    clearResyncTimer();
    if (resizeObserver) {
      try { resizeObserver.disconnect(); } catch (_e) {}
      resizeObserver = null;
    }
    if (intersectionObserver) {
      try { intersectionObserver.disconnect(); } catch (_e) {}
      intersectionObserver = null;
    }
    if (mediaQueryList && mediaQueryHandler) {
      try {
        if (typeof mediaQueryList.removeEventListener === "function") {
          mediaQueryList.removeEventListener("change", mediaQueryHandler);
        } else if (typeof mediaQueryList.removeListener === "function") {
          mediaQueryList.removeListener(mediaQueryHandler);
        }
      } catch (_e) {}
      mediaQueryList = null;
      mediaQueryHandler = null;
    }
    if (visibilityHandler && doc && typeof doc.removeEventListener === "function") {
      cancelVisibilitySyncRaf();
      try { doc.removeEventListener("visibilitychange", visibilityHandler); } catch (_e) {}
      visibilityHandler = null;
    }
    if (windowBlurHandler && win && typeof win.removeEventListener === "function") {
      try { win.removeEventListener("blur", windowBlurHandler); } catch (_e) {}
      windowBlurHandler = null;
    }
    if (windowFocusHandler && win && typeof win.removeEventListener === "function") {
      try { win.removeEventListener("focus", windowFocusHandler); } catch (_e) {}
      windowFocusHandler = null;
    }
    if (modalPauseObserver) {
      try { modalPauseObserver.disconnect(); } catch (_e) {}
      modalPauseObserver = null;
    }
    if (seasonalWakeHandler && win && typeof win.removeEventListener === "function") {
      try { win.removeEventListener("rudex:seasonal-wake", seasonalWakeHandler); } catch (_e) {}
      seasonalWakeHandler = null;
    }
    windowBlurred = false;
    if (fixedListenersAttached && win && typeof win.removeEventListener === "function") {
      cancelFixedScrollRaf();
      try { win.removeEventListener("scroll", fixedSyncHandler, true); } catch (_e) {}
      try { win.removeEventListener("resize", fixedSyncHandler); } catch (_e) {}
      fixedSyncHandler = null;
      fixedListenersAttached = false;
    }
    detachPointerListeners();
  };

  // === rAF Loop ===

  const stopRaf = () => {
    if (rafId !== null && win && typeof win.cancelAnimationFrame === "function") {
      try { win.cancelAnimationFrame(rafId); } catch (_e) {}
    }
    rafId = null;
    lastFrameMs = 0;
    lastTickMs = 0;
  };

  const renderStaticFrameAll = () => {
    const t = nowMs();
    targets.forEach((entry) => {
      stepAndRenderEntry(entry, 0, true, t);
    });
  };

  const frameTick = (ts) => {
    rafId = null;
    if (!active || destroyed || reducedMotion || docHidden || isBlurPaused() || isHostModalPaused()) return;
    if (targets.size === 0) return;

    const wallNow = nowMs();
    const now = Number.isFinite(ts) ? ts : wallNow;
    if (lastFrameMs > 0 && now < lastFrameMs) {
      lastFrameMs = 0;
      lastTickMs = 0;
    }
    const minInterval = getTargetFrameIntervalMs(wallNow);
    // Account for fractional refresh intervals (e.g. 60 fps on a 144 Hz panel).
    // Keep phase between callbacks, reset after a pause instead of catching up.
    if (!lastFrameMs || previousInterval !== minInterval || now - nextFrameAt > minInterval) {
      nextFrameAt = now;
      previousInterval = minInterval;
    }
    if (minInterval > 0 && now + 0.5 < nextFrameAt) {
      rafId = win.requestAnimationFrame(frameTick);
      return;
    }

    let anyVisible = false;
    let needsResync = false;
    targets.forEach((entry) => {
      const detachedOuter = entry.outer && entry.outer.isConnected === false;
      const detachedFall = Boolean(
        entry.fallEl && (
          entry.fallEl.isConnected === false ||
          (!entry.fixedMode && entry.fallEl.parentNode !== undefined && entry.fallEl.parentNode !== entry.outer)
        )
      );
      const detachedCorner = Boolean(config.cornerGlow && entry.cornerEl && entry.cornerEl.isConnected === false);
      if (detachedOuter || detachedFall || detachedCorner) {
        needsResync = true;
      }
      if (entry.visible) anyVisible = true;
    });
    if (needsResync && !inSyncAnchors) {
      syncAnchors();
      if (targets.size === 0 && active && !destroyed) {
        scheduleSyncAnchors(120);
      }
      return;
    }
    if (!anyVisible) return;

    const dt = lastTickMs > 0
      ? Math.min(MAX_DT_SEC, Math.max(0.001, (now - lastTickMs) / 1000))
      : 0.032;
    nextFrameAt = minInterval > 0 ? Math.max(now + 0.5, nextFrameAt + minInterval) : now;
    renderedFrames++;
    lastFrameMs = now;
    lastTickMs = now;
    simTime += dt;

    if (pointer.active) {
      const idleMs = pointer.lastMoveMs > 0 ? (wallNow - pointer.lastMoveMs) : 0;
      const decay = Math.exp(-dt * (idleMs > 90 ? 11.5 : 5.5));
      pointer.vx *= decay;
      pointer.vy *= decay;
      if (Math.abs(pointer.vx) < 0.25) pointer.vx = 0;
      if (Math.abs(pointer.vy) < 0.25) pointer.vy = 0;
    }

    targets.forEach((entry) => {
      if (
        pointer.active &&
        config.cursorRepel &&
        !entry.fixedMode &&
        entry.visible &&
        wallNow - entry.rectAtMs >= RECT_REFRESH_MS &&
        typeof entry.outer.getBoundingClientRect === "function"
      ) {
        try {
          const r = entry.outer.getBoundingClientRect();
          if (r) {
            entry.cachedRect = r;
            entry.rectAtMs = wallNow;
          }
        } catch (_e) {}
      }
      stepAndRenderEntry(entry, dt, false, wallNow);
    });

    if (active && !destroyed && !reducedMotion && !docHidden && !isBlurPaused() && !isHostModalPaused() && win && typeof win.requestAnimationFrame === "function") {
      rafId = win.requestAnimationFrame(frameTick);
    }
  };

  const ensureRafRunning = () => {
    if (!active || destroyed || reducedMotion || docHidden || isBlurPaused() || isHostModalPaused() || targets.size === 0) return;
    if (rafId !== null) return;
    if (!win || typeof win.requestAnimationFrame !== "function") {
      renderStaticFrameAll();
      return;
    }
    rafId = win.requestAnimationFrame(frameTick);
  };

  // === Anchor Resolution & Public API ===

  const resolveCombinedAnchors = () => {
    const out = [];
    const seen = new Set();

    const pushPair = (outer, card) => {
      if (!outer || seen.has(outer)) return;
      if (outer.isConnected === false) return;
      if (typeof outer.closest === "function") {
        try {
          if (outer.closest('.agy-floating-composer-pill, [data-testid="aux-pane-floating-composer"][data-mode="collapsed"], #rudex-studio-host, .studio-root')) {
            return;
          }
        } catch (_e) {}
      }
      for (let i = out.length - 1; i >= 0; i -= 1) {
        const prev = out[i].outer;
        if (prev && typeof outer.contains === "function" && outer.contains(prev) && outer !== prev) {
          const prevIsSurface = Boolean(prev.classList && prev.classList.contains("surface-composer"));
          const outerIsSurface = Boolean(outer.classList && outer.classList.contains("surface-composer"));
          if (prevIsSurface && !outerIsSurface) return;
          seen.delete(prev);
          out.splice(i, 1);
        }
      }
      for (const existing of seen) {
        if (typeof existing.contains === "function" && existing.contains(outer)) return;
      }
      let resolvedCard = card || null;
      if (!resolvedCard && typeof outer.querySelector === "function") {
        try { resolvedCard = outer.querySelector(".surface-composer-card") || outer; } catch (_e) { resolvedCard = outer; }
      }
      if (typeof outer.querySelector === "function") {
        try {
          const inpRow = outer.querySelector('[data-rudex-comp-input-row="1"]');
          if (inpRow && inpRow !== resolvedCard) {
            const tag = String(inpRow.tagName || "").toUpperCase();
            const isEditableSelf =
              tag === "TEXTAREA" || tag === "INPUT" ||
              (typeof inpRow.getAttribute === "function" && inpRow.getAttribute("contenteditable") === "true");
            if (!isEditableSelf) {
              let useSplit = config.uiStyle === "claude-code";
              if (!useSplit) {
                const ics = safeComputedStyle(inpRow);
                const ccs = safeComputedStyle(resolvedCard || outer);
                if (ics && ccs) {
                  const iBw = parsePx(ics.borderTopWidth, 0);
                  const cBw = parsePx(ccs.borderTopWidth, 0);
                  const cBg = String(ccs.backgroundColor || "").trim().toLowerCase();
                  const cTrans = !cBg || cBg === "transparent" || /^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/.test(cBg);
                  if (iBw >= 0.8 && cBw < 0.5 && cTrans) useSplit = true;
                }
              }
              if (useSplit) resolvedCard = inpRow;
            }
          }
        } catch (_e) {}
      }
      if (resolvedCard && resolvedCard !== outer && typeof resolvedCard.getAttribute === "function" && resolvedCard.getAttribute("data-rudex-comp-input-row") !== "1") {
        const rcs = safeComputedStyle(resolvedCard);
        const ocs = safeComputedStyle(outer);
        if (rcs && rcs.position === "static" && ocs && ocs.position !== "static") {
          const rBw = parsePx(rcs.borderTopWidth, 0);
          const oBw = parsePx(ocs.borderTopWidth, 0);
          if (rBw < 0.5 && oBw >= 0.5) resolvedCard = outer;
        }
      }
      seen.add(outer);
      out.push({ outer, card: resolvedCard || outer });
    };

    if (getComposerAnchors) {
      try {
        const custom = getComposerAnchors();
        if (custom && typeof custom[Symbol.iterator] === "function") {
          for (const item of custom) {
            if (!item) continue;
            if (typeof item === "object" && (item.outer || item.el)) {
              pushPair(item.outer || item.el, item.card || null);
            } else if (item.nodeType === 1 || typeof item.querySelector === "function") {
              pushPair(item, null);
            }
          }
        }
      } catch (_e) {}
    }

    const detected = detectComposerTargets(doc);
    for (let i = 0; i < detected.length; i += 1) {
      pushPair(detected[i].outer, detected[i].card);
    }
    return out;
  };

  const syncAnchors = () => {
    if (destroyed || !active || !doc || inSyncAnchors) return;
    inSyncAnchors = true;
    try {
      const desired = resolveCombinedAnchors();
      const desiredSet = new Set();
      const vw = (win && Number(win.innerWidth)) || 1440;
      const vh = (win && Number(win.innerHeight)) || 900;

      for (let i = 0; i < desired.length; i += 1) {
        const pair = desired[i];
        desiredSet.add(pair.outer);
        const existing = targets.get(pair.outer);
        if (existing) {
          let needsLayout = Boolean(existing.metricsDirty || existing.cornerDirty || !existing.metrics);
          if (existing.card !== pair.card) {
            if (existing.cornerEl) {
              clearCornerCanvases(existing);
              try { if (existing.cornerEl.parentNode) existing.cornerEl.parentNode.removeChild(existing.cornerEl); } catch (_e) {}
              existing.cornerEl = null;
              existing.cornerCanvas = null;
              existing.cornerTrCanvas = null;
              existing.cornerBlCanvas = null;
              existing.cornerRimEl = null;
            }
            existing.cachedEd = null;
            existing.lastRoCardW = 0;
            existing.lastRoCardH = 0;
            if (resizeObserver && existing.card && existing.card !== pair.outer) {
              try { resizeObserver.unobserve(existing.card); } catch (_e) {}
            }
            restorePosition(existing.savedCardPos);
            existing.savedCardPos = null;
            existing.card = pair.card;
            existing.cornerDirty = true;
            needsLayout = true;
            if (resizeObserver && pair.card && pair.card !== pair.outer) {
              try { resizeObserver.observe(pair.card); } catch (_e) {}
            }
          }
          const expectedFallParent = existing.fixedMode ? doc.body : pair.outer;
          const fallDetached = Boolean(
            existing.fallEl && (
              existing.fallEl.isConnected === false ||
              (expectedFallParent && existing.fallEl.parentNode !== undefined && existing.fallEl.parentNode !== expectedFallParent)
            )
          );
          if (fallDetached) {
            try {
              if (existing.fixedMode && doc.body) {
                doc.body.appendChild(existing.fallEl);
              } else if (!existing.fixedMode) {
                pair.outer.appendChild(existing.fallEl);
              }
            } catch (_e) {}
            needsLayout = true;
          }
          const cornerExpectedParent = existing.card || pair.outer;
          if (
            config.cornerGlow &&
            (!existing.cornerEl ||
              existing.cornerEl.isConnected === false ||
              (existing.cornerEl.parentNode !== undefined && existing.cornerEl.parentNode !== cornerExpectedParent))
          ) {
            clearCornerCanvases(existing);
            existing.cornerEl = null;
            existing.cornerCanvas = null;
            existing.cornerTrCanvas = null;
            existing.cornerBlCanvas = null;
            existing.cornerRimEl = null;
            existing.cornerDirty = true;
            needsLayout = true;
          }
          let liveRect = null;
          if (typeof pair.outer.getBoundingClientRect === "function") {
            try { liveRect = pair.outer.getBoundingClientRect(); } catch (_e) { liveRect = null; }
          }
          if (!existing.visible && liveRect && liveRect.width >= 120 && liveRect.height >= 28 && liveRect.bottom >= -120 && liveRect.top <= vh + 120 && liveRect.right >= -120 && liveRect.left <= vw + 120) {
            existing.visible = true;
          }
          // Track outer AND inner card rect deltas (top bars / attachments / split-row shifts) without churning split cards!
          if (!needsLayout && existing.metrics && liveRect && Number.isFinite(liveRect.width) && liveRect.width > 0) {
            const rw = Math.max(120, Math.round(liveRect.width));
            const rh = Math.max(32, Math.round(liveRect.height));
            const prevOuterW = existing.metrics.outerW || existing.metrics.w;
            const prevOuterH = existing.metrics.outerH || existing.metrics.h;
            let cardWidthOrPosChanged = false;
            let cardHeightNow = rh;
            if (existing.card && existing.card !== pair.outer && typeof existing.card.getBoundingClientRect === "function") {
              try {
                const cr = existing.card.getBoundingClientRect();
                if (cr && cr.width > 0 && cr.height > 0) {
                  const cwNow = Math.round(cr.width);
                  const chNow = Math.round(cr.height);
                  cardHeightNow = chNow;
                  const ctDelta = Math.round(cr.top - liveRect.top);
                  const clDelta = Math.round(cr.left - liveRect.left);
                  if (
                    cwNow !== existing.metrics.cardW ||
                    ctDelta !== (existing.metrics.cardTopDelta || 0) ||
                    clDelta !== (existing.metrics.cardLeftDelta || 0)
                  ) {
                    cardWidthOrPosChanged = true;
                  }
                }
              } catch (_e) {}
            }
            const prevCardH = existing.metrics.cardH || prevOuterH;
            const isClampedPill = prevCardH > 0 && Math.max(existing.metrics.cardRL || 0, existing.metrics.cardRR || 0) >= prevCardH * 0.48;
            if (rw !== prevOuterW || cardWidthOrPosChanged || (isClampedPill && (rh !== prevOuterH || cardHeightNow !== prevCardH))) {
              needsLayout = true;
            } else {
              if (rh !== prevOuterH || cardHeightNow !== prevCardH) {
                existing.metrics.outerH = rh;
                existing.metrics.cardH = cardHeightNow;
                const borderV = (existing.metrics.cardBT || 0) + (existing.metrics.cardBB || 0);
                existing.metrics.cardInnerH = Math.max(24, Math.round(cardHeightNow - borderV));
                existing.metrics.h = existing.metrics.useCardRim ? cardHeightNow : rh;
                existing.heightOnlyDirty = false;
                if (config.cornerGlow && existing.cornerEl) {
                  syncCornerHeight(existing, existing.metrics.cardInnerH);
                }
                if (existing.fixedMode) {
                  existing.fixedPosDirty = true;
                  syncFixedOverlayPosition(existing, nowMs());
                }
              }
              existing.cachedRect = liveRect;
              existing.rectAtMs = nowMs();
            }
          }
          if (needsLayout) {
            applyEntryLayout(existing);
            if (reducedMotion) stepAndRenderEntry(existing, 0, true, nowMs());
          } else if (reducedMotion && config.cornerGlow && existing.cornerEl) {
            updateCornerFade(existing, true, false);
          }
        } else {
          mountEntry(pair.outer, pair.card);
        }
      }

      const toRemove = [];
      targets.forEach((_entry, outer) => {
        if (!desiredSet.has(outer) || outer.isConnected === false) {
          toRemove.push(outer);
        }
      });
      for (let i = 0; i < toRemove.length; i += 1) {
        unmountEntry(toRemove[i]);
      }
      sweepOrphanOverlays();

      if (targets.size === 0) {
        stopRaf();
      } else if (reducedMotion) {
        stopRaf();
        renderStaticFrameAll();
      } else if (!docHidden && !isBlurPaused() && !isHostModalPaused()) {
        ensureRafRunning();
      }
    } finally {
      inSyncAnchors = false;
    }
  };

  const unmountAll = () => {
    stopRaf();
    const keys = Array.from(targets.keys());
    for (let i = 0; i < keys.length; i += 1) {
      unmountEntry(keys[i]);
    }
    sweepOrphanOverlays();
    teardownObservers();
    clearSpriteCache();
  };

  const apply = (nextRawConfig) => {
    if (destroyed) return;
    const prev = config;
    config = normalizeSeasonalConfig(nextRawConfig);

    if (!config.enabled) {
      active = false;
      unmountAll();
      return;
    }

    const modeChanged = prev.mode !== config.mode;
    const visualChanged =
      modeChanged ||
      prev.isLight !== config.isLight ||
      prev.palette !== config.palette ||
      prev.accentColor !== config.accentColor ||
      prev.uiStyle !== config.uiStyle;
    const cornerChanged = visualChanged || prev.cornerGlow !== config.cornerGlow;
    const pileChanged = prev.pile !== config.pile;
    const pileModeChanged = prev.pileMode !== config.pileMode;
    const pileAmountChanged = prev.pileAmount !== config.pileAmount;
    const prevRimY = Number.isFinite(Number(prev.fallHeight)) ? Number(prev.fallHeight) : DEFAULT_FALL_TOP_OFFSET;
    const nextRimY = getRimBaseY();
    const fallHeightDelta = modeChanged ? 0 : (nextRimY - prevRimY);
    const cursorFadeTurnedOff = prev.cursorFade && !config.cursorFade;

    if (visualChanged) {
      clearSpriteCache();
    }

    const hadTargets = targets.size > 0;
    active = true;
    initObservers();
    if (win && typeof win.matchMedia === "function" && !mediaQueryList) {
      try { reducedMotion = Boolean(win.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (_e) {}
    }
    updatePointerListeners();

    targets.forEach((entry) => {
      if (modeChanged) {
        entry.leaves = [];
        entry.pile = [];
        entry.leafDrift = null;
        entry.pileSeeded = false;
        entry.lifted = [];
        entry.snowFlakes = [];
        entry.snowDrift = null;
        entry.pollen = [];
        entry.sparks = [];
        entry.gustEnergy = 0;
        entry.prevCursorLx = NaN;
        entry.rapidInputStreak = 0;
        entry.topUpHeavyPile = false;
        entry.snowBodyGrad = null;
        entry.snowBodyGradKey = "";
        entry.snowCrestGrad = null;
        entry.snowCrestGradKey = "";
        entry.snowGradCtx = null;
        entry.autumnBedGrad = null;
        entry.autumnBedGradKey = "";
        entry.autumnGradCtx = null;
      }
      if (cursorFadeTurnedOff) {
        for (let i = 0; i < entry.leaves.length; i += 1) entry.leaves[i].cursorTouch = 0;
        for (let i = 0; i < entry.snowFlakes.length; i += 1) entry.snowFlakes[i].cursorTouch = 0;
        for (let i = 0; i < entry.pollen.length; i += 1) entry.pollen[i].cursorTouch = 0;
        for (let i = 0; i < entry.lifted.length; i += 1) {
          entry.lifted[i].cursorTouch = 0;
          entry.lifted[i].cursorFadeMode = false;
        }
      }
      if (fallHeightDelta !== 0) {
        // Keep existing particles locked in screen space relative to composer rim during live fallHeight slider drag!
        const shiftList = (arr) => {
          for (let i = 0; i < arr.length; i += 1) arr[i].y += fallHeightDelta;
        };
        shiftList(entry.leaves);
        shiftList(entry.snowFlakes);
        shiftList(entry.pollen);
        shiftList(entry.lifted);
        shiftList(entry.sparks);
        for (let i = 0; i < entry.pile.length; i += 1) {
          entry.pile[i].rimY = (entry.pile[i].rimY || prevRimY) + fallHeightDelta;
        }
      }
      if (cornerChanged) entry.cornerDirty = true;
      if (pileChanged) {
        if (!config.pile || config.pileMode === "none") {
          entry.pile = [];
          entry.leafDrift = null;
          entry.pileSeeded = false;
          entry.snowDrift = null;
        } else if (config.mode === "snow") {
          entry.snowDrift = createSnowDrift(entry);
        } else if (!entry.pileSeeded && entry.pile.length === 0) {
          seedInitialPile(entry);
        }
      } else if ((pileModeChanged || pileAmountChanged) && config.pile && config.pileMode !== "none") {
        if (config.mode === "snow") {
          const mCur = entry.metrics;
          if (!entry.snowDrift && mCur) {
            entry.snowDrift = createSnowDrift(entry);
          } else if (entry.snowDrift && mCur) {
            resampleDriftIfNeeded(entry.snowDrift, mCur.compact ? 68 : 96, getSnowDriftMaxH(mCur.compact));
          }
        } else if (config.mode === "autumn") {
          if (pileModeChanged) {
            const isLightNow = config.pileMode === "light";
            entry.topUpHeavyPile = !isLightNow && prev.pileMode === "light";
            for (let i = 0; i < entry.pile.length; i += 1) {
              const p = entry.pile[i];
              if (isLightNow) {
                p.maxAge = rand(11, 20);
                p.age = Math.min(p.age || 0, p.maxAge * rand(0.15, 0.85));
                p.retireRate = 0.34;
              } else {
                p.maxAge = 0;
                p.retireRate = 0.58;
              }
            }
          }
          if (pileAmountChanged || pileModeChanged) {
            const mCur = entry.metrics;
            if (!entry.leafDrift && mCur) {
              entry.leafDrift = createLeafDrift(entry);
            } else if (entry.leafDrift && mCur) {
              const wantN = mCur.compact ? 60 : 88;
              const wantMaxH = getLeafDriftMaxH(mCur.compact) || (mCur.compact ? 1.8 : 2.6);
              resampleDriftIfNeeded(entry.leafDrift, wantN, wantMaxH, true);
            }
          }
        }
      }
      if (modeChanged || fallHeightDelta !== 0 || prev.uiStyle !== config.uiStyle || !entry.metrics) {
        entry.metricsDirty = true;
      } else {
        reconcileParticleCounts(entry);
      }
    });

    syncAnchors();
    if (isBlurPaused()) {
      stopRaf();
    } else if (!reducedMotion && !docHidden && !isHostModalPaused() && targets.size > 0) {
      ensureRafRunning();
    }
    if (hadTargets && !docHidden && (modeChanged || visualChanged || pileChanged || pileModeChanged || pileAmountChanged || fallHeightDelta !== 0) && !reducedMotion) {
      renderStaticFrameAll();
    }
  };

  const destroy = () => {
    destroyed = true;
    active = false;
    unmountAll();
  };

  const getStats = () => {
    let falling = 0;
    let fading = 0;
    let pile = 0;
    let lifted = 0;
    let pilePeakH = 0;
    let cornerVis = null;
    targets.forEach((entry) => {
      const list = config.mode === "snow" ? entry.snowFlakes : entry.leaves;
      falling += list.length;
      for (let i = 0; i < list.length; i += 1) {
        if (list[i].fading) fading += 1;
      }
      pile += entry.pile.length;
      lifted += entry.lifted.length;
      const dr = config.mode === "snow" ? entry.snowDrift : entry.leafDrift;
      if (dr && dr.heights) {
        for (let i = 0; i < dr.n; i += 1) {
          if (dr.heights[i] > pilePeakH) pilePeakH = dr.heights[i];
        }
      }
      if (cornerVis === null && typeof entry.cornerVis === "number") {
        cornerVis = entry.cornerVis;
      }
    });
    return {
      active,
      mode: config.mode,
      count: targets.size,
      renderedFrames,
      targetIntervalMs: getTargetFrameIntervalMs(nowMs()),
      reducedMotion,
      pausedByBlur: isBlurPaused(),
      rafRunning: rafId !== null,
      pointerActive: pointerListenersAttached,
      cornerPaints: cornerPaintCount,
      config: Object.assign({}, config),
      particles: {
        falling,
        fading,
        pile,
        lifted,
        pilePeakH: Math.round(pilePeakH * 100) / 100,
        cornerVis,
      },
    };
  };

  return {
    apply,
    syncAnchors,
    destroy,
    getStats,
  };
}

function createSeasonalComposerEngine(opts) {
  return createAutumnLeavesEngine(opts);
}

if (typeof globalThis !== "undefined") {
  globalThis.__RUDEX_SEASONAL__ = {
    AUTUMN_PALETTES,
    SNOW_PALETTES,
    DEFAULT_AUTUMN_LEAVES,
    DEFAULT_SNOW_CONFIG,
    normalizeAutumnLeavesConfig,
    normalizeSnowConfig,
    normalizeSeasonalConfig,
    detectComposerTargets,
    createAutumnLeavesEngine,
    createSeasonalComposerEngine,
  };
}
if (typeof window !== "undefined" && (typeof globalThis === "undefined" || window !== globalThis)) {
  window.__RUDEX_SEASONAL__ = {
    AUTUMN_PALETTES,
    SNOW_PALETTES,
    DEFAULT_AUTUMN_LEAVES,
    DEFAULT_SNOW_CONFIG,
    normalizeAutumnLeavesConfig,
    normalizeSnowConfig,
    normalizeSeasonalConfig,
    detectComposerTargets,
    createAutumnLeavesEngine,
    createSeasonalComposerEngine,
  };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    AUTUMN_PALETTES,
    SNOW_PALETTES,
    DEFAULT_AUTUMN_LEAVES,
    DEFAULT_SNOW_CONFIG,
    normalizeAutumnLeavesConfig,
    normalizeSnowConfig,
    normalizeSeasonalConfig,
    detectComposerTargets,
    createAutumnLeavesEngine,
    createSeasonalComposerEngine,
  };
}

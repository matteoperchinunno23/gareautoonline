// Dati di gioco: auto, tracciati, meteo, mescole. Tutti i nomi sono di fantasia.
export const CARS = {
  gt: {
    name: 'Falcata GT', cls: 'Gran Turismo', shape: 'coupe', wing: 'gt',
    blurb: 'Motore anteriore V8, trazione posteriore. Stabile e sincera, ideale per cominciare.',
    mass: 1290, wb: 2.70, track: [1.66, 1.64], cg: 0.44, frontW: 0.49, inertia: [1750, 1950, 480],
    wheelR: [0.34, 0.352], wheelW: [0.30, 0.31], wheelI: 1.5,
    power: 545, idle: 1300, redline: 7500, torque: [[1000, 380], [3000, 560], [4500, 640], [6000, 625], [7200, 540], [7700, 430]], engI: 0.13,
    gears: [9.8, 7.3, 5.7, 4.6, 3.85, 3.3], shift: 0.06, split: 0, diff: [70, 0.45],
    cla: 3.3, cda: 1.08, aeroF: 0.44, mu: 1.60, muRoad: 0, alphaP: 6.6, kappaP: 0.095, C: 1.42,
    spring: [165e3, 155e3], damp: [9.5e3, 9.5e3], arb: [62e3, 48e3], ride: 0.075, travel: 0.10,
    brake: [4300, 2750], maxSteer: 26, ratio: 13, engineSound: { cyl: 8, pitch: 1, rough: 0.6, turbo: 0.15 }, len: 4.75, wid: 2.02,
  },
  formula: {
    name: 'Aquila Monoposto', cls: 'Formula', aiK: 0.985, shape: 'formula', wing: 'formula',
    blurb: 'Carico aerodinamico enorme e 950 CV su 800 kg. Più vai forte, più si attacca all’asfalto.',
    mass: 798, wb: 3.45, track: [1.62, 1.56], cg: 0.29, frontW: 0.462, inertia: [1050, 1150, 160],
    wheelR: [0.355, 0.36], wheelW: [0.30, 0.39], wheelI: 1.15,
    power: 950, idle: 4000, redline: 12200, torque: [[4000, 420], [6500, 580], [9000, 645], [10800, 625], [12000, 545], [12500, 420]], engI: 0.04,
    gears: [14.2, 11.6, 9.8, 8.4, 7.3, 6.35, 5.55, 4.9], shift: 0.03, split: 0, diff: [40, 0.5],
    cla: 4.9, cda: 1.30, aeroF: 0.435, mu: 1.78, muRoad: 0, alphaP: 5.6, kappaP: 0.085, C: 1.45,
    spring: [210e3, 185e3], damp: [9e3, 8.5e3], arb: [105e3, 55e3], ride: 0.045, travel: 0.07,
    brake: [4600, 3200], maxSteer: 22, ratio: 10, engineSound: { cyl: 6, pitch: 1.12, rough: 0.35, turbo: 0.4 }, len: 5.45, wid: 1.98,
  },
  proto: {
    name: 'Vortice LM', cls: 'Prototipo', shape: 'proto', wing: 'proto',
    blurb: 'Ibrida da endurance a quattro ruote motrici. Velocissima sul dritto e precisa in appoggio.',
    mass: 1060, wb: 3.13, track: [1.66, 1.62], cg: 0.34, frontW: 0.48, inertia: [1500, 1650, 300],
    wheelR: [0.35, 0.355], wheelW: [0.31, 0.34], wheelI: 1.4,
    power: 680, idle: 2200, redline: 8700, torque: [[2000, 470], [4000, 620], [6000, 655], [7800, 610], [8600, 520], [9000, 390]], engI: 0.09,
    gears: [10.8, 8.3, 6.7, 5.55, 4.7, 4.05, 3.55], shift: 0.045, split: 0.25, diff: [60, 0.45],
    cla: 4.1, cda: 0.98, aeroF: 0.45, mu: 1.70, muRoad: 0, alphaP: 6.0, kappaP: 0.09, C: 1.43,
    spring: [200e3, 185e3], damp: [10e3, 9.5e3], arb: [80e3, 55e3], ride: 0.055, travel: 0.08,
    brake: [4500, 3100], maxSteer: 24, ratio: 11, engineSound: { cyl: 8, pitch: 1.05, rough: 0.45, turbo: 0.35 }, len: 5.0, wid: 2.0,
  },
  v12: {
    name: 'Saetta V12', cls: 'Supercar stradale', aiK: 0.975, rearK: 0.84, rearG: 1.06, shape: 'mid', wing: 'none',
    blurb: 'Aspirato da 800 CV e gomme stradali. Poca aerodinamica: il posteriore va domato con il gas.',
    mass: 1560, wb: 2.70, track: [1.70, 1.66], cg: 0.46, frontW: 0.43, inertia: [1950, 2150, 560],
    wheelR: [0.345, 0.36], wheelW: [0.27, 0.35], wheelI: 1.7,
    power: 800, idle: 1100, redline: 9100, torque: [[1000, 420], [3000, 560], [5000, 660], [7000, 715], [8500, 665], [9300, 520]], engI: 0.12,
    gears: [12.2, 8.7, 6.7, 5.45, 4.6, 3.95, 3.4], shift: 0.07, split: 0, diff: [50, 0.35],
    cla: 0.95, cda: 0.80, aeroF: 0.42, mu: 1.27, muRoad: 1, alphaP: 8.2, kappaP: 0.12, C: 1.38,
    spring: [88e3, 98e3], damp: [7.6e3, 8.4e3], arb: [36e3, 24e3], ride: 0.10, travel: 0.12,
    brake: [4200, 2350], maxSteer: 30, ratio: 14, engineSound: { cyl: 12, pitch: 1, rough: 0.3, turbo: 0 }, len: 4.72, wid: 2.05,
  },
  rs: {
    name: 'Kaido RS', cls: 'Coupé sportiva 4x4', shape: 'coupe', wing: 'duck',
    blurb: 'Biturbo a trazione integrale. Pesante ma con motricità eccellente, imbattibile sul bagnato.',
    mass: 1690, wb: 2.76, track: [1.63, 1.63], cg: 0.50, frontW: 0.53, inertia: [2250, 2500, 640],
    wheelR: [0.348, 0.348], wheelW: [0.28, 0.29], wheelI: 1.7,
    power: 610, idle: 900, redline: 7000, torque: [[1000, 360], [2300, 730], [4500, 780], [5800, 715], [6800, 600], [7200, 460]], engI: 0.16,
    gears: [11.2, 7.6, 5.55, 4.35, 3.6, 3.05], shift: 0.09, split: 0.38, diff: [50, 0.35],
    cla: 0.55, cda: 0.78, aeroF: 0.45, mu: 1.23, muRoad: 1, alphaP: 8.2, kappaP: 0.12, C: 1.38,
    spring: [82e3, 78e3], damp: [7.4e3, 7.2e3], arb: [26e3, 42e3], ride: 0.115, travel: 0.13,
    brake: [4500, 2400], maxSteer: 32, ratio: 14.5, engineSound: { cyl: 6, pitch: 0.95, rough: 0.5, turbo: 0.8 }, len: 4.70, wid: 1.95,
  },
};

// elev: [frazione di giro, metri]. shift: spostamento della linea di partenza in metri.
export const TRACKS = {
  parco: {
    name: 'Parco Reale', place: 'Tempio della velocità nel bosco', theme: 'park', hw: 6, runoff: 15, sigma: 7, bump: 0.9, laps: 3,
    blurb: 'Rettilinei interminabili, varianti strette e scia decisiva.', pit: 1, shift: 0, pitA: -250, pitB: 190, lat: 45,
    elev: [[0, 0], [0.12, 1], [0.3, 5], [0.42, 7], [0.5, 3], [0.57, -2], [0.66, 2], [0.8, 0], [0.92, -1]],
  },
  ardenne: {
    name: 'Foresta delle Ardenne', place: 'Saliscendi tra gli abeti', theme: 'forest', hw: 6.2, runoff: 15, sigma: 8, bump: 1, laps: 2,
    blurb: 'Oltre 100 metri di dislivello e curve in pieno. Il meteo qui conta doppio.', pit: 1, shift: 0, pitA: -230, pitB: 90, lat: 50,
    elev: [[0, 0], [0.035, 3], [0.075, -4], [0.135, -30], [0.148, -30], [0.186, 0], [0.24, 18], [0.33, 44], [0.39, 36], [0.43, 20], [0.5, 2], [0.56, -20], [0.64, -40], [0.7, -54], [0.76, -52], [0.86, -30], [0.94, -5]],
  },
  baia: {
    name: 'Baia di Levante', place: 'Cittadino sul porto', theme: 'city', hw: 5.2, runoff: 1.2, sigma: 4.5, bump: 1.7, laps: 4,
    blurb: 'Muretti a pochi centimetri, tornante lentissimo e nessuno spazio per sbagliare.', pit: 1, shift: 105, pitA: -120, pitB: 70, lat: 43,
    elev: [[0, 0], [0.05, 3], [0.1, 20], [0.14, 34], [0.19, 36], [0.235, 28], [0.28, 14], [0.33, 4], [0.42, 1], [0.6, 0], [0.8, 0]],
  },
  northfield: {
    name: 'Northfield', place: 'Ex aeroporto battuto dal vento', theme: 'airfield', hw: 7, runoff: 24, sigma: 8, bump: 0.8, laps: 3,
    blurb: 'Largo e scorrevole: cambi di direzione ad altissima velocità.', pit: 1, shift: 0, pitA: -190, pitB: 190, lat: 52,
    elev: [[0, 0], [0.1, 2], [0.22, -3], [0.37, 3], [0.5, 5], [0.62, 1], [0.72, -4], [0.85, 0]],
  },
  alpen: {
    name: 'Alpenring', place: 'Conca alpina in quota', theme: 'alpine', hw: 6.5, runoff: 18, sigma: 8, bump: 0.8, laps: 3,
    blurb: 'Giro breve con salite ripide e staccate violente in cima al monte.', pit: 1, shift: 0, pitA: -230, pitB: 150, lat: 47,
    elev: [[0, 0], [0.09, 10], [0.2, 32], [0.29, 58], [0.38, 54], [0.49, 38], [0.58, 32], [0.7, 24], [0.82, 14], [0.9, 2]],
  },
};

export const WEATHER = {
  clear:  { name: 'Sereno',        cloud: 0.18, rain: 0,    fog: 0.00020, temp: 26, wind: 2 },
  cloudy: { name: 'Nuvoloso',      cloud: 0.80, rain: 0,    fog: 0.00045, temp: 19, wind: 4 },
  drizzle:{ name: 'Pioggia lieve', cloud: 0.92, rain: 0.35, fog: 0.0011,  temp: 16, wind: 4 },
  storm:  { name: 'Temporale',     cloud: 1.00, rain: 1.0,  fog: 0.0022,  temp: 13, wind: 8 },
  fog:    { name: 'Nebbia',        cloud: 0.75, rain: 0,    fog: 0.0090,  temp: 11, wind: 1 },
  dynamic:{ name: 'Variabile',     cloud: 0.5,  rain: 0,    fog: 0.0005,  temp: 18, wind: 5 },
};
export const TIMES = {
  dawn:   { name: 'Alba',        el: 7,  az: 95 },
  day:    { name: 'Mezzogiorno', el: 48, az: 170 },
  sunset: { name: 'Tramonto',    el: 9,  az: 262 },
  night:  { name: 'Notte',       el: -14, az: 300 },
};
// w: aderenza per livello d'acqua 0, 0.25, 0.6, 1 · topt: temperatura ideale · wear: usura relativa
export const TYRES = {
  soft:   { name: 'Morbida', short: 'S', color: '#e5322d', g: 1.030, w: [1, 0.76, 0.55, 0.42], topt: 92, wear: 1.7, aqua: 1 },
  medium: { name: 'Media',   short: 'M', color: '#f2c417', g: 1.000, w: [1, 0.76, 0.55, 0.42], topt: 96, wear: 1.0, aqua: 1 },
  hard:   { name: 'Dura',    short: 'H', color: '#e9edf0', g: 0.972, w: [1, 0.75, 0.54, 0.41], topt: 102, wear: 0.6, aqua: 1 },
  inter:  { name: 'Intermedia', short: 'I', color: '#35b34a', g: 1.0, w: [0.90, 0.90, 0.80, 0.62], topt: 72, wear: 1.3, aqua: 0.45 },
  wet:    { name: 'Bagnato', short: 'W', color: '#2f7de0', g: 1.0, w: [0.82, 0.84, 0.81, 0.74], topt: 62, wear: 1.6, aqua: 0.15 },
};
export const DRIVERS = ['M. Serra', 'L. Costa', 'A. Novak', 'J. Hartley', 'T. Lindqvist', 'R. Moreau', 'K. Tanaka', 'D. Okafor', 'P. Silva', 'E. Fontana', 'N. Weber', 'S. Kovač', 'C. Duarte', 'H. Berg', 'I. Petrov', 'G. Rinaldi'];
export const LIVERIES = [
  ['#c8102e', '#f4f4f2'], ['#0b5fc6', '#ffb400'], ['#f4f4f2', '#d2222a'], ['#0d7a4b', '#e9e24a'], ['#ff6a13', '#0c2340'],
  ['#17181b', '#c9a24a'], ['#57c2e8', '#ef5fa7'], ['#ffd100', '#1a1a1a'], ['#7a1fa2', '#f4f4f2'], ['#a9b2b8', '#d2222a'],
  ['#0f2747', '#6fe0c4'], ['#8f1d2c', '#d9c08a'], ['#e8e4da', '#0f5c46'], ['#1fa3a3', '#ffffff'],
];

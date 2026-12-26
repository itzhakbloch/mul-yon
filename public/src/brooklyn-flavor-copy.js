// Pure Node-runnable 1984 Brooklyn non-quest flavor copy & friendly wave logic.
// Strictly zero questChain, zero currency/economy grind, zero DOM, zero WebGL,
// zero external URLs, zero innerHTML, zero Hebrew.

export const BROOKLYN_FLAVOR_VERSION = 1;

export const FRIENDLY_WAVE_IDS = Object.freeze([
  "man_worker",
  "woman_casual",
  "girl_kid",
  "clerk_pharmacy",
  "elder_guard"
]);
export const FRIENDLY_WAVE_RADIUS = 4.2;
export const FRIENDLY_WAVE_COOLDOWN_SECONDS = 18.0;
export const FRIENDLY_WAVE_MIN_DOT = 0.35;

export function shouldTriggerFriendlyWave({
  npcId = "",
  distance = Infinity,
  lastWaveTime = -Infinity,
  simTime = 0,
  dotFacing = 1,
  reducedMotion = false,
  radius = FRIENDLY_WAVE_RADIUS,
  cooldown = FRIENDLY_WAVE_COOLDOWN_SECONDS,
  minDot = FRIENDLY_WAVE_MIN_DOT
} = {}) {
  if (reducedMotion) return false;
  if (!FRIENDLY_WAVE_IDS.includes(npcId)) return false;
  if (!Number.isFinite(distance) || distance > radius) return false;
  if (!Number.isFinite(dotFacing) || dotFacing <= minDot) return false;
  const now = Number.isFinite(simTime) ? simTime : 0;
  const prev = Number.isFinite(lastWaveTime) ? lastWaveTime : -Infinity;
  return (now - prev) >= cooldown;
}

export const BROOKLYN_LEDGER_EDITION = Object.freeze({
  masthead: "THE BROOKLYN LEDGER",
  dateline: "AUTUMN 1984 · ATLANTIC AVE · 25c",
  volumeLine: "VOL. XLII · NO. 214 · BROOKLYN NEIGHBORHOOD EDITION",
  weatherBox: Object.freeze({
    title: "HARBOR & WEATHER",
    forecast: "Crisp autumn evening ahead. Low harbor mist near Greenpoint Pier Seven after dusk. High 58 F · Low 44 F.",
    tides: "East River high tide 8:14 PM · Foghorn watch past 10 PM."
  }),
  page1: Object.freeze([
    Object.freeze({
      id: "news_01",
      headline: "Block Association Splits Over Atlantic Ave Tree Pits",
      subhead: "Half the street wants brick edging; the other half wants fewer puddles by the curb."
    }),
    Object.freeze({
      id: "news_02",
      headline: "Thick River Fog Delays Early Harbor Ferry Runs",
      subhead: "Morning commuters traded decks for damp coats as crews waited for visibility past the bend."
    }),
    Object.freeze({
      id: "news_03",
      headline: "Tugboat Guides Drifting Barge Back Near Greenpoint",
      subhead: "Deckhands secured a snapped mooring line before tide pushed the hull toward Pier Seven."
    }),
    Object.freeze({
      id: "news_04",
      headline: "Empire Barber Marks Forty Quiet Years on the Block",
      subhead: "Sal Ortega plans no parade, just sharp shears and the same three chairs."
    }),
    Object.freeze({
      id: "news_05",
      headline: "Needle & Groove Puts Out Call for Old Home Acetates",
      subhead: "Local clerk Dennis Boyd says one-off neighborhood discs hold songs no catalog saved."
    }),
    Object.freeze({
      id: "news_06",
      headline: "Corner Pharmacy Opens Early Flu-Shot Sign-Up Sheet",
      subhead: "Pharmacist Ruth Adler expects cold snaps to send twice as many neighbors in by mid-month."
    })
  ]),
  page2: Object.freeze([
    Object.freeze({
      id: "news_07",
      headline: "Marina Diner Cook Out With Strained Back; Specials Trimmed",
      subhead: "Waitress Dot Kalfas promises the coffee pot and danish tray remain fully staffed."
    }),
    Object.freeze({
      id: "news_08",
      headline: "Mid-Block Alley Cleanup Planned for Next Saturday",
      subhead: "Volunteers asked to bring brooms, gloves, and patience for loose bricks along the old blue door."
    }),
    Object.freeze({
      id: "news_09",
      headline: "Greenpoint Pier Warehouse Lockers Set to Clear by Month's End",
      subhead: "Harbor office urges retired deckhands and relatives to claim personal gear before locks are cut."
    }),
    Object.freeze({
      id: "news_10",
      headline: "City Payphone Fare Rises From a Dime to a Quarter",
      subhead: "Residents grumble at street corners as new coin slots roll out across Brooklyn avenues."
    }),
    Object.freeze({
      id: "news_11",
      headline: "Steam Radiators Wake Early After Surprise Bay Breeze",
      subhead: "Supers across four blocks remind tenants that clanking pipes mean the boiler is doing its job."
    }),
    Object.freeze({
      id: "news_12",
      headline: "Autumn Tide Charts Predict Brisk Nights Along the Waterfront",
      subhead: "Night walkers advised to zip jackets tight once fog settles beneath the pier lamps."
    })
  ])
});

export const BROOKLYN_VINYL_SLEEVES = Object.freeze([
  Object.freeze({
    id: "sleeve-pier-seven",
    title: "Fog on Pier Seven",
    artist: "The Barge Quintet",
    genre: "Harbor Jazz",
    year: "1984",
    stationId: "late-night-jazz",
    stickerNote: "Late-night horn float. Clean 45 — do not sleep on the B-side.",
    palette: Object.freeze({ bg: "#1d2c3b", accent: "#d8a556", ink: "#f2e6cf" })
  }),
  Object.freeze({
    id: "sleeve-atlantic-bounce",
    title: "Atlantic Slow Bounce",
    artist: "Toby & The Metersmiths",
    genre: "Synth-Funk",
    year: "1983",
    stationId: "fm-synth-funk",
    stickerNote: "Warm keyboard lead built for crooked car speakers.",
    palette: Object.freeze({ bg: "#4a2234", accent: "#eb7b47", ink: "#f9ebd4" })
  }),
  Object.freeze({
    id: "sleeve-last-train",
    title: "Last Train to Nevins",
    artist: "Mona Bell Trio",
    genre: "Street Soul",
    year: "1984",
    stationId: "street-beat",
    stickerNote: "Brisk walk-home groove. One hairline scuff, plays silent.",
    palette: Object.freeze({ bg: "#2b3830", accent: "#d9b45a", ink: "#efe7d2" })
  }),
  Object.freeze({
    id: "sleeve-radiator-blues",
    title: "Radiator Blues",
    artist: "Clarence Day",
    genre: "Blues",
    year: "1979",
    stationId: "late-night-jazz",
    stickerNote: "Used LP. Recorded live over a bakery in '79.",
    palette: Object.freeze({ bg: "#472c21", accent: "#c76e3f", ink: "#f1dfc7" })
  }),
  Object.freeze({
    id: "sleeve-concrete-lullaby",
    title: "Concrete Lullaby",
    artist: "Fifth Floor Brass",
    genre: "Jazz",
    year: "1984",
    stationId: "late-night-jazz",
    stickerNote: "New pressing. Nice muted trumpet for rainy windows.",
    palette: Object.freeze({ bg: "#222b38", accent: "#9fb5c9", ink: "#ece8dd" })
  }),
  Object.freeze({
    id: "sleeve-corner-static",
    title: "Corner Booth Static",
    artist: "The Tape Deck Four",
    genre: "Post-Disco",
    year: "1982",
    stationId: "fm-synth-funk",
    stickerNote: "Local private run — only two copies left behind the rack.",
    palette: Object.freeze({ bg: "#3b2742", accent: "#e0a25e", ink: "#f5eadb" })
  }),
  Object.freeze({
    id: "sleeve-salt-air",
    title: "Salt Air & Static",
    artist: "Evelyn Cho",
    genre: "Ambient Keys",
    year: "1984",
    stationId: "late-night-jazz",
    stickerNote: "Slow Sunday afternoon record. Quietest vinyl in the bin.",
    palette: Object.freeze({ bg: "#243b3f", accent: "#c9d4be", ink: "#eef2ea" })
  }),
  Object.freeze({
    id: "sleeve-sunday-stoop",
    title: "Sunday Stoop",
    artist: "East Block Rhythm",
    genre: "Street Beat",
    year: "1983",
    stationId: "street-beat",
    stickerNote: "Used LP, jacket taped neatly on the seam. Heavy snare.",
    palette: Object.freeze({ bg: "#3e3124", accent: "#d45c3e", ink: "#f4e8d2" })
  })
]);

export const BROOKLYN_RADIO_PROFILES = Object.freeze({
  "fm-synth-funk": Object.freeze({
    id: "fm-synth-funk",
    frequency: "WBRK 97.3 FM",
    stationName: "WBRK — The Avenue Pulse",
    djName: "Devon Hart",
    djDrops: Object.freeze({
      morning: "Coffee's hot, platforms are damp, and that delivery truck is double-parked again.",
      evening: "Clock just hit five and the borough exhaled. Let the synth bass carry you home.",
      night: "Streetlamps are humming, blinds are halfway down. This groove is for the late avenue."
    }),
    trafficBlurbs: Object.freeze([
      "Atlantic Ave is creeping east past the diner — two delivery vans near the curb cut.",
      "Bridge approaches are clear; river mist is slowing early trucks headed to the pier."
    ])
  }),
  "late-night-jazz": Object.freeze({
    id: "late-night-jazz",
    frequency: "WHBR 88.1 FM",
    stationName: "WHBR — Harbor Radio",
    djName: "Nora Vance",
    djDrops: Object.freeze({
      morning: "Light fog sitting low over the Greenpoint bend. Pour a slow cup and ease into the day.",
      evening: "Radiators are waking up across four blocks. Time for brushed snares and warm brass.",
      night: "Up next, a dusty local pressing off Pier Seven — keep the dial here if you hear a foghorn."
    }),
    trafficBlurbs: Object.freeze([
      "Harbor ferries are holding ten minutes while visibility clears past the tug moorings.",
      "Night riders: local platforms close 11 PM to 5 AM for track maintenance."
    ])
  }),
  "street-beat": Object.freeze({
    id: "street-beat",
    frequency: "WSTB 104.5 FM",
    stationName: "WSTB — Block Radio",
    djName: "Ray Molina",
    djDrops: Object.freeze({
      morning: "Early rhythm for the walk to the train. Watch the wet grates along the avenue.",
      evening: "Fresh forty-fives from down the block — turn it up just past the bodega stoop.",
      night: "Quiet brick walls and steady snares. Brooklyn stays awake on 104.5."
    }),
    trafficBlurbs: Object.freeze([
      "Sidewalk cleanup crew setting up early Saturday by the mid-block alley.",
      "B44 running steady along Atlantic despite the evening rush."
    ])
  })
});

export function getRadioDjBlurb(stationId, clockHour = 10, seedIndex = 0) {
  const profile = BROOKLYN_RADIO_PROFILES[stationId];
  if (!profile) {
    return {
      frequency: "RADIO OFF",
      stationName: "Cabin quiet — street noise only",
      blurb: "Press R to tune WBRK 97.3, WHBR 88.1, or WSTB 104.5."
    };
  }
  const h = ((Number(clockHour) || 10) % 24 + 24) % 24;
  const period = h >= 5 && h < 16 ? "morning" : (h >= 16 && h < 21 ? "evening" : "night");
  const useTraffic = Math.abs(Math.floor(seedIndex)) % 3 === 2;
  const blurb = useTraffic
    ? profile.trafficBlurbs[Math.abs(Math.floor(seedIndex)) % profile.trafficBlurbs.length]
    : profile.djDrops[period];
  return {
    frequency: profile.frequency,
    stationName: `${profile.stationName} · ${profile.djName}`,
    blurb
  };
}

export const BROOKLYN_BARBER_BOARD = Object.freeze({
  title: "Empire Barber — Est. 1944",
  summary: "Trim $4.00 · Regular Cut $5.00 · Kids $3.50 · Hot Towel Shave $4.50 · Beard Shape $2.00.",
  notice: "Forty years on Atlantic Ave. Walk-ins welcome — chair 3 squeaks, no extra charge."
});

export const BROOKLYN_DINER_MOMENT = Object.freeze({
  lines: Object.freeze([
    "Steaming mug poured fresh at Marina Diner. Specials today: Split Pea Soup & Meatloaf Platter.",
    "Hot coffee and a quiet counter stool — Dot keeps the pot full while the jukebox hums.",
    "Warm ceramic in your hands, fog outside the glass, cheese danish fresh under the dome."
  ])
});

export const BROOKLYN_CHARACTER_LINES = Object.freeze({
  man_smoker: Object.freeze({
    morning: "Gas company tore up the curb again at six. That is my alarm clock now.",
    evening: "Train sat between stations ten minutes. Half the car stared at the same map.",
    night: "Quiet block past ten. Just the radiator pipes downstairs arguing with the super."
  }),
  woman_casual: Object.freeze({
    morning: "Token booth line wrapped past the newsstand. I earned this cup before I drank it.",
    evening: "Smells like garlic from the second-floor windows and grease from the grill. Autumn in one breath.",
    night: "Dot still pours decaf if you catch her before she flips the sign."
  }),
  clerk_pharmacy: Object.freeze({
    morning: "Flu season started early this year. Everybody thinks vitamin C cancels waiting on wet platforms.",
    evening: "Delivery truck missed the turn by the alley, so half the refills came in sideways.",
    night: "I flip the lock in twenty minutes. Last call for aspirin and honest excuses."
  }),
  elder_guard: Object.freeze({
    morning: "Ledger says the tug pulled a loose barge back from the Greenpoint bend. Same river, same headaches.",
    evening: "Crossword got mean on Thursdays. Whoever writes these never rode a crowded local train.",
    night: "Print blurs under this streetlamp, so I just fold it and watch shadows drift from the pier."
  }),
  man_suit: Object.freeze({
    morning: "Missed the express by the length of my briefcase. Early for nothing and late for everything.",
    evening: "Ten hours under fluorescent tubes and they still want the revised sheet Monday morning.",
    night: "Sitting five minutes before I climb four flights. Knees filed a grievance around seven."
  }),
  man_worker: Object.freeze({
    morning: "Overtime got tacked onto Friday again. Guess the radiator gets fixed and the boots wait a month.",
    evening: "Picked up bread at the bodega before they shut the roll-up. Half the shelf was gone by six.",
    night: "Late shift heading out, early shift coming in. Somebody always carries a thermos down Atlantic."
  }),
  girl_kid: Object.freeze({
    morning: "My brother says dropping a penny down the grate gets a wish. I dropped a nickel and got nothing.",
    evening: "Bodega guy put the pretzels higher up because somebody kept peeling the salt off.",
    night: "I am only out because my mom forgot milk again. Do not tell her I peeked at the record window."
  }),
  baby_stroller: Object.freeze({
    morning: "\"Da-da! Bus!\" (Mom smiles) He calls every truck a bus. Do not correct him before nine.",
    evening: "\"Shoe!\" (Dad laughs) Yes, you kicked the left one halfway down the block again.",
    night: "\"Shhh...\" (Mom whispers) If these wheels hit one pothole, the whole avenue hears about it."
  }),
  old_man_walker: Object.freeze({
    morning: "That white walk figure blinks like it has somewhere urgent to be. I walked this corner before signals.",
    evening: "Lights change twice as fast when you carry groceries. Somebody at city hall must sprint for a living.",
    night: "Headlights look brighter every autumn. Either the bulbs got stronger or my eyes hold grudges."
  })
});

export function getCharacterFlavorLine(npcId, clockHour = 10) {
  const entry = BROOKLYN_CHARACTER_LINES[npcId];
  if (!entry) return null;
  const h = ((Number(clockHour) || 10) % 24 + 24) % 24;
  if (h >= 5 && h < 16) return entry.morning;
  if (h >= 16 && h < 21) return entry.evening;
  return entry.night;
}

// Starter English locale pack for the platform i18n foundation.
// Namespace skeleton only: existing UI code is not wired to these keys yet.
// Keep every value ASCII English; RTL content belongs in future locale packs.

export const en = Object.freeze({
  common: Object.freeze({
    appName: "Mul-Yon",
    ok: "OK",
    cancel: "Cancel",
    close: "Close",
    back: "Back",
    next: "Next",
    done: "Done",
    yes: "Yes",
    no: "No",
    welcome: "Welcome, {name}",
    itemsCount: "{count} items"
  }),
  launcher: Object.freeze({
    title: "Mul-Yon",
    tagline: "A multiverse of places and stories",
    enter: "Enter",
    hub: "Hub",
    worlds: "Worlds",
    games: "Games"
  }),
  menu: Object.freeze({
    title: "Menu",
    resume: "Resume",
    controls: "Controls",
    settings: "Settings",
    travel: "Travel",
    close: "Close menu"
  }),
  settings: Object.freeze({
    title: "Settings",
    language: "Language",
    textDirection: "Text direction",
    reducedMotion: "Reduce motion",
    quality: "Graphics quality",
    audio: "Audio",
    saved: "Settings saved"
  }),
  controls: Object.freeze({
    title: "Controls",
    move: "Move",
    look: "Look",
    interact: "Interact",
    pause: "Pause",
    inventory: "Inventory"
  }),
  loading: Object.freeze({
    boot: "Initializing engine...",
    world: "Opening the multiverse...",
    street: "Building the street...",
    ready: "Ready",
    failed: "Loading failed"
  }),
  arcade: Object.freeze({
    title: "Arcade",
    play: "Play",
    pause: "Pause",
    resume: "Resume",
    score: "Score",
    highScore: "High score",
    gameOver: "Game over",
    win: "You win"
  }),
  errors: Object.freeze({
    generic: "Something went wrong.",
    unsupportedLocale: "That language is not available yet.",
    missingKey: "Text unavailable.",
    offline: "You are offline."
  })
});

export default en;

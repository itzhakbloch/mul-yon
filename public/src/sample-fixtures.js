// Sample phygital storefront catalog and avatar fixtures.
// Pure data factories: no DOM, WebGL, storage, network, or renderer access.
// Every fixture must pass the validators in storefront.js and avatar-builder.js;
// callers always receive fresh detached copies so one consumer cannot mutate
// the shared template.
//
// Canonical realm separation (do not merge these realms):
// - Every storefront `worldRef` below is an `era` world id registered in
//   public/worlds/era/1980s/manifest.json, for example
//   "era:1980s:nyc:brooklyn:atlantic-ave" and
//   "era:1980s:nyc:brooklyn:greenpoint".
// - The Atlantic Avenue block used by these fixtures is the fictional 1984
//   reconstruction, not the real Brooklyn street. Real-world geography lives
//   only under public/worlds/real-world/** (currently ocean and space worlds)
//   and must never be mixed into an `era` fixture.
// - A future real-world storefront therefore needs its own `real-world:*`
//   world id, its own manifest entry under public/worlds/real-world/, and a map
//   provider gated to the `real-world` realm. It must not reuse these fixtures,
//   these ids, or these token prices.
// - tests/sample-fixtures.test.mjs pins every `worldRef` to the registered
//   `era` world ids, so changing a realm here is a deliberate, test-visible
//   decision rather than a silent drift.

const SAMPLE_STOREFRONT_CATALOG = {
  version: 1,
  storefronts: [
    {
      storefrontId: "atlantic-books",
      merchantId: "merchant-atlantic",
      name: "Atlantic Books & Curios",
      description: "Walk-in 1984 Brooklyn bookshop with notebooks, pins, and kitchen finds.",
      worldRef: "era:1980s:nyc:brooklyn:atlantic-ave",
      products: [
        {
          productId: "brooklyn-notebook",
          name: "Brooklyn Notebook",
          description: "Cloth-bound notebook with a brick-red cover.",
          tokenPrice: 4,
          currency: "tokens",
          physical: { weightGrams: 320, deliveryClass: "parcel", inStock: 24, shipsFrom: "US" }
        },
        {
          productId: "enamel-pin",
          name: "Enamel Pin",
          description: "Original skyline pin in enamel and brass.",
          tokenPrice: 2,
          currency: "tokens",
          physical: { weightGrams: 20, deliveryClass: "letter", inStock: 12, shipsFrom: "US" }
        },
        {
          productId: "cast-iron-skillet",
          name: "Cast Iron Skillet",
          description: "Heirloom kitchen iron, seasoned and ready.",
          tokenPrice: 12,
          currency: "tokens",
          physical: { weightGrams: 2200, deliveryClass: "freight", inStock: 5, shipsFrom: "US" }
        }
      ]
    },
    {
      storefrontId: "marina-diner-counter",
      merchantId: "merchant-marina",
      name: "Marina Diner Counter",
      description: "Counter-side goods from the corner diner.",
      worldRef: "era:1980s:nyc:brooklyn:atlantic-ave",
      products: [
        {
          productId: "diner-mug",
          name: "Diner Mug",
          description: "Thick ceramic mug with a hand-painted stripe.",
          tokenPrice: 5,
          currency: "tokens",
          physical: { weightGrams: 400, deliveryClass: "parcel", inStock: 30, shipsFrom: "US" }
        },
        {
          productId: "pie-tin",
          name: "Pie Tin",
          description: "Stamped aluminum tin for a six-slice pie.",
          tokenPrice: 7,
          currency: "tokens",
          physical: { weightGrams: 350, deliveryClass: "parcel", inStock: 8, shipsFrom: "US" }
        }
      ]
    },
    {
      storefrontId: "greenpoint-florist",
      merchantId: "merchant-greenpoint",
      name: "Greenpoint Florist",
      description: "Paper flowers and window herbs from across the portal.",
      worldRef: "era:1980s:nyc:brooklyn:greenpoint",
      products: [
        {
          productId: "paper-bouquet",
          name: "Paper Bouquet",
          description: "Hand-folded paper blooms in seasonal colors.",
          tokenPrice: 6,
          currency: "tokens",
          physical: { weightGrams: 120, deliveryClass: "letter", inStock: 40, shipsFrom: "US" }
        },
        {
          productId: "window-herb-pot",
          name: "Window Herb Pot",
          description: "Small terracotta pot with a rosemary cutting.",
          tokenPrice: 9,
          currency: "tokens",
          physical: { weightGrams: 900, deliveryClass: "parcel", inStock: 15, shipsFrom: "US" }
        }
      ]
    }
  ]
};

const SAMPLE_AVATARS = [
  {
    fixtureId: "miri-realistic",
    label: "Miri (realistic likeness)",
    avatar: {
      version: 1,
      avatarId: "sample-miri-realistic",
      displayName: "Miri",
      body: {
        heightMeters: 1.64,
        build: "average",
        skinTone: "#e3b58f",
        eyeColor: "#4a3226",
        hair: { styleId: "wavy-shoulder", color: "#2b1d16" }
      },
      face: { faceShape: "heart", eyeShape: "almond", browShape: "soft", noseShape: "button", mouthShape: "smile" },
      traits: [],
      accessories: [
        { accessoryId: "glasses-round", slot: "face", color: "#8a6f4d" },
        { accessoryId: "necklace-pendant", slot: "neck", color: "#c9a227" }
      ]
    }
  },
  {
    fixtureId: "toby-bookish",
    label: "Toby (bookish streetwear)",
    avatar: {
      version: 1,
      avatarId: "sample-toby-bookish",
      displayName: "Toby",
      body: {
        heightMeters: 1.78,
        build: "athletic",
        skinTone: "#8d5a3b",
        eyeColor: "#3b2a20",
        hair: { styleId: "buzzed", color: "#101010" }
      },
      face: { faceShape: "square", eyeShape: "hooded", browShape: "thick", noseShape: "straight", mouthShape: "neutral" },
      traits: [],
      accessories: [
        { accessoryId: "hat-beanie", slot: "head", color: "#7a4b2a" },
        { accessoryId: "scarf-light", slot: "neck", color: "#b23a48" }
      ]
    }
  },
  {
    fixtureId: "odette-starlit",
    label: "Odette (expressive fantastical)",
    avatar: {
      version: 1,
      avatarId: "sample-odette-starlit",
      displayName: "Odette",
      body: {
        heightMeters: 1.7,
        build: "slim",
        skinTone: "#c9b7e8",
        eyeColor: "#7b5cff",
        hair: { styleId: "braided", color: "#d9c8ff" }
      },
      face: { faceShape: "diamond", eyeShape: "upturned", browShape: "arched", noseShape: "aquiline", mouthShape: "full" },
      traits: [
        { traitId: "horns", variantId: "spiral", color: "#e8d8ff", scale: 0.9 },
        { traitId: "tail", variantId: "tufted", color: "#b49ae0", scale: 1.1 },
        { traitId: "fangs", variantId: "small", color: "#f5f0e6", scale: 0.6 },
        { traitId: "wings", variantId: "feather", color: "#8f7bd6", scale: 1.3 }
      ],
      accessories: [
        { accessoryId: "earrings-hoop", slot: "ears", color: "#e0c36a" },
        { accessoryId: "bag-shoulder", slot: "body", color: "#3f2f63" }
      ]
    }
  }
];

export function createSampleStorefrontCatalog() {
  return structuredClone(SAMPLE_STOREFRONT_CATALOG);
}

export function createSampleAvatars() {
  return structuredClone(SAMPLE_AVATARS);
}

export function createSampleFixtureBundle() {
  return {
    storefrontCatalog: createSampleStorefrontCatalog(),
    avatars: createSampleAvatars()
  };
}

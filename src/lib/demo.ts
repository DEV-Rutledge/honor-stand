/** Public sample stand for screenshots and walkthroughs. Made-up data only. */
export const DEMO_SLUG = "sunny-acres";
export const DEMO_ALIAS_SLUG = "demo";
export const DEMO_STAND_ID = "8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e01";
export const DEMO_STAND_NAME = "Sunny Acres Farm Stand";
export const DEMO_TAGLINE = "Fresh from our farm";

export const DEMO_BANNER =
  "Demo stand. Nothing here is for sale and no payment is taken.";
export const DEMO_RECEIPT = "Demo, no charge";
export const DEMO_CARD_REFUSED = "This is a demo stand. No payment is taken.";
export const DEMO_NO_RECORDS = "This is a demo stand. Nothing is saved and no payment is taken.";

export const DEMO_PRODUCTS = [
  {
    id: "8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e11",
    name: "Eggs (dozen)",
    priceCents: 600,
    note: "Brown eggs, collected this morning",
    category: "eggs",
  },
  {
    id: "8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e12",
    name: "Sourdough loaf",
    priceCents: 800,
    note: "Baked before sunrise",
    category: "baked",
  },
  {
    id: "8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e13",
    name: "Wildflower honey",
    priceCents: 1200,
    note: "From the hives behind the barn",
    category: "other",
  },
  {
    id: "8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e14",
    name: "Strawberry jam",
    priceCents: 700,
    note: "",
    category: "other",
  },
  {
    id: "8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e15",
    name: "Maple syrup",
    priceCents: 1500,
    note: "",
    category: "other",
  },
  {
    id: "8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e16",
    name: "Fresh flowers (bunch)",
    priceCents: 1000,
    note: "Picked this morning",
    category: "plants",
  },
  {
    id: "8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e17",
    name: "Ground beef (lb)",
    priceCents: 1400,
    note: "From the farm herd",
    category: "meats",
  },
  {
    id: "8f3c1a20-7b64-4d2e-9c11-5a6b7c8d9e18",
    name: "Heirloom tomatoes",
    priceCents: 450,
    note: "Picked this morning",
    category: "produce",
  },
] as const;

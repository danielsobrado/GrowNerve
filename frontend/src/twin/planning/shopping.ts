import { definitionFor } from "../componentCatalog";
import { cropFor } from "../cropCatalog";
import { csvFile } from "../layoutInspection";
import { planOf } from "../layoutExtras";
import { itemName, type TentLayout } from "../tentLayout";
import { MEDIA, PLANNING } from "./config";
import { waterStores } from "./water";

export interface ShoppingLine { /** Component kind, or a prefixed key for seeds and media. Prices are stored under it. */ key: string; name: string; group: "Equipment" | "Growing medium" | "Seeds and plants"; needed: number; owned: number; buy: number; unit: string; price: number; total: number }

/** Everything the layout needs. Objects linked to a farm device count as owned. */
export function shoppingList(layout: TentLayout): ShoppingLine[] {
  const { prices } = planOf(layout), lines = new Map<string, Omit<ShoppingLine, "buy" | "price" | "total">>();
  const add = (key: string, name: string, group: ShoppingLine["group"], unit: string, amount: number, owned = 0) => { const line = lines.get(key) ?? { key, name, group, unit, needed: 0, owned: 0 }; lines.set(key, { ...line, needed: line.needed + amount, owned: line.owned + owned }); };
  for (const item of layout.items) {
    const crop = cropFor(item.kind);
    if (crop) add(`seed_${item.kind}`, crop.name, "Seeds and plants", "growth" in crop.plan ? "seeds" : "young plants", 1);
    else if (definitionFor(item.kind)) add(item.kind, itemName(item.kind), "Equipment", "", 1, item.link ? 1 : 0);
  }
  const filled = new Set(waterStores(layout).stores.map((store) => store.id));
  for (const item of layout.items) {
    const medium = String(item.props.medium);
    if (MEDIA[medium] && (filled.has(item.id) || "fill" in item.props)) add(`medium_${medium}`, MEDIA[medium].name, "Growing medium", "L", Number(item.props.volume) * Number(item.props.fill ?? 100) / 100);
  }
  return [...lines.values()].map((line) => {
    const needed = line.unit === "seeds" ? Math.ceil(line.needed * (1 + PLANNING.growth.seedAllowance)) : Math.ceil(line.needed), buy = Math.max(0, needed - line.owned), price = prices[line.key] ?? 0;
    return { ...line, needed, buy, price, total: buy * price };
  });
}

export const shoppingCsv = (lines: ShoppingLine[], currency: string) => csvFile([["Group", "Item", "Needed", "Owned", "To buy", "Unit", `Price each (${currency})`, `Total (${currency})`], ...lines.map((line) => [line.group, line.name, line.needed, line.owned, line.buy, line.unit, line.price || "", line.total || ""])]);

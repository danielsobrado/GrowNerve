import { isExhaust, isLamp } from "./componentCatalog";
import type { TentLayout, LayoutItem } from "./tentLayout";

const SECONDS_PER_HOUR = 3600;
const MICROMOLES_PER_MOLE = 1_000_000;
const WATTS_PER_KILOWATT = 1000;
const prop = (item: LayoutItem, key: string): number => {
  const value = item.props[key];
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;
};

export function dailyLightIntegral(ppfd: number, hours: number): number {
  if (!Number.isFinite(ppfd) || ppfd < 0 || !Number.isFinite(hours) || hours < 0 || hours > 24) throw new RangeError("Invalid PPFD or photoperiod");
  return ppfd * hours * SECONDS_PER_HOUR / MICROMOLES_PER_MOLE;
}

export function layoutEngineering(layout: TentLayout) {
  const area = layout.tent[0] * layout.tent[2];
  const volume = area * layout.tent[1];
  let lightingKwhPerDay = 0, photonFlux = 0, photonMoles = 0;
  let unknownEfficacy = 0, exhaustM3h = 0, irrigationLph = 0;
  let reservoirLitres = 0, workingLitres = 0, towerSites = 0;
  for (const item of layout.items) {
    if (isLamp(item.kind)) {
      const draw = prop(item, "watts") * prop(item, "output") / 100;
      const hours = prop(item, "photoperiod");
      lightingKwhPerDay += draw * hours / WATTS_PER_KILOWATT;
      const efficacy = prop(item, "efficacy");
      if (draw > 0 && hours > 0 && efficacy === 0) unknownEfficacy++;
      photonFlux += hours > 0 ? draw * efficacy : 0;
      photonMoles += dailyLightIntegral(draw * efficacy, hours);
    } else if (isExhaust(item.kind)) {
      exhaustM3h += prop(item, "airflow");
    } else if (item.kind.startsWith("irrigation_")) {
      irrigationLph += prop(item, "emitters") * prop(item, "flow");
    } else if (item.kind === "reservoir") {
      reservoirLitres += prop(item, "volume");
      workingLitres += prop(item, "volume") * prop(item, "fill") / 100;
    } else if (item.kind === "tower") {
      towerSites += prop(item, "levels") * prop(item, "sites");
    }
  }
  return {
    volume, lightingKwhPerDay, reservoirLitres, workingLitres, towerSites, irrigationLph,
    nominalAirChangesPerHour: layout.environment === "tent" && volume > 0 ? exhaustM3h / volume : null,
    idealPpfd: layout.environment === "tent" && unknownEfficacy === 0 && area > 0 ? photonFlux / area : null,
    idealDli: layout.environment === "tent" && unknownEfficacy === 0 && area > 0 ? photonMoles / area : null,
  };
}

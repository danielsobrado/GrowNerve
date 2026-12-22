import type { ReactElement } from "react";
import type { TwinPerformanceProfile } from "../performance";
import { CarbonFilter, DosingPump, TowerFan, WaterChiller } from "./ClimateModels";
import { AirPump, Controller, DwcReservoir, LettucePlant } from "./GrowModels";
import { HydroponicTower } from "./HydroponicTower";
import { PlantModel } from "./PlantModel";
import { Co2Sensor, FlowSensor, GrowCamera, LeafSensor, LeakSensor, OxygenProbe, SoilProbe } from "./SensorModels";
import { GrowTable, NftChannel, SeedlingTray, ShelfRack } from "./SupportModels";

interface ModelContext { props: Record<string, string | number>; quality: TwinPerformanceProfile }

/** Equipment drawn in code. Every other catalog kind comes from a Blender module of the same name. */
export const PROCEDURAL_MODELS: Record<string, (context: ModelContext) => ReactElement> = {
  tower: ({ props, quality }) => <HydroponicTower levels={Number(props.levels)} detailed={quality.name !== "low-power"} />,
  reservoir: ({ props, quality }) => <DwcReservoir quality={quality} level={Number(props.fill)} />,
  plant: ({ quality }) => <LettucePlant quality={quality} attention={false} occupied seed={0} />,
  plant_basil: ({ props, quality }) => <PlantModel species="basil" stage={String(props.stage)} quality={quality} />,
  plant_tomato: ({ props, quality }) => <PlantModel species="tomato" stage={String(props.stage)} quality={quality} />,
  plant_strawberry: ({ props, quality }) => <PlantModel species="strawberry" stage={String(props.stage)} quality={quality} />,
  controller: () => <Controller online />,
  air_pump: () => <AirPump running={false} />,
  grow_table: () => <GrowTable />,
  shelf_rack: () => <ShelfRack />,
  nft_channel: () => <NftChannel />,
  seedling_tray: ({ props }) => <SeedlingTray cells={Number(props.cells)} sprouted={Number(props.sprouted)} />,
  carbon_filter: ({ props }) => <CarbonFilter hours={Number(props.age)} />,
  fan_tower: ({ props }) => <TowerFan speed={Number(props.speed)} />,
  dosing_pump: ({ props }) => <DosingPump channels={Number(props.channels)} />,
  water_chiller: () => <WaterChiller />,
  sensor_co2: () => <Co2Sensor />,
  sensor_soil: () => <SoilProbe />,
  sensor_leaf: () => <LeafSensor />,
  sensor_do: () => <OxygenProbe />,
  sensor_flow: () => <FlowSensor />,
  sensor_leak: () => <LeakSensor />,
  sensor_camera: () => <GrowCamera />,
};

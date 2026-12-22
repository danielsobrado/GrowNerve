import type { ReactElement } from "react";
import type { TwinPerformanceProfile } from "../performance";
import { CarbonFilter, DosingPump, TowerFan, WaterChiller } from "./ClimateModels";
import { AirPump, Controller, DwcReservoir, LettucePlant } from "./GrowModels";
import { HydroponicTower } from "./HydroponicTower";
import { crops } from "../cropCatalog";
import { CoirSlab, DutchBucket, EbbFlowTray, HangingBasket, KratkyJar, LivingWall, NutrientTank, RaisedBed, TrellisPanel } from "./ContainerModels";
import { AirConditioner, CeilingFan, Co2Injector, Dehumidifier, GrowBulb, Heater, MistingLine, PowerStrip, TrackSpot, TubeLight, UvSterilizer, ValveManifold, WallFan, WaterPump } from "./DeviceModels";
import { PlantModel } from "./PlantModel";
import { Anemometer, Co2Sensor, EnergyMeter, FlowSensor, GasSensor, GrowCamera, LeafSensor, LeakSensor, NpkProbe, OrpProbe, OxygenProbe, PressureSensor, SmokeDetector, SoilProbe, Spectrometer, StemSensor, ThermalCamera, WeatherStation, WeighingPlatform, WetnessSensor } from "./SensorModels";
import { GrowTable, NftChannel, SeedlingTray, ShelfRack } from "./SupportModels";

interface ModelContext { props: Record<string, string | number>; quality: TwinPerformanceProfile }

type ModelRegistry = Record<string, (context: ModelContext) => ReactElement>;
const lamp = ({ props }: ModelContext) => ({ output: Number(props.output), spectrum: String(props.spectrum) });

const plantModels: ModelRegistry = Object.fromEntries(crops.filter((crop) => crop.look).map(({ kind }) => [kind, ({ props, quality }: ModelContext) => <PlantModel kind={kind} stage={String(props.stage)} quality={quality} />]));

/** Equipment drawn in code. Every other catalog kind comes from a Blender module of the same name. */
export const PROCEDURAL_MODELS: ModelRegistry = {
  ...plantModels,
  tower: ({ props, quality }) => <HydroponicTower levels={Number(props.levels)} detailed={quality.name !== "low-power"} />,
  reservoir: ({ props, quality }) => <DwcReservoir quality={quality} level={Number(props.fill)} />,
  plant: ({ quality }) => <LettucePlant quality={quality} attention={false} occupied seed={0} />,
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
  raised_bed: ({ props }) => <RaisedBed medium={String(props.medium)} fill={Number(props.fill)} />,
  dutch_bucket: ({ props }) => <DutchBucket medium={String(props.medium)} fill={Number(props.fill)} />,
  coir_slab: ({ props }) => <CoirSlab medium={String(props.medium)} />,
  hanging_basket: ({ props }) => <HangingBasket medium={String(props.medium)} />,
  living_wall: ({ props }) => <LivingWall medium={String(props.medium)} />,
  kratky_jar: ({ props }) => <KratkyJar fill={Number(props.fill)} />,
  ebb_flow_tray: () => <EbbFlowTray />,
  nutrient_tank: ({ props }) => <NutrientTank fill={Number(props.fill)} />,
  trellis_panel: () => <TrellisPanel />,
  led_bulb: (context) => <GrowBulb {...lamp(context)} />,
  led_tube: (context) => <TubeLight {...lamp(context)} />,
  led_spot: (context) => <TrackSpot {...lamp(context)} />,
  fan_wall: ({ props }) => <WallFan speed={Number(props.speed)} />,
  fan_ceiling: ({ props }) => <CeilingFan speed={Number(props.speed)} />,
  heater: () => <Heater />,
  air_conditioner: () => <AirConditioner />,
  dehumidifier: () => <Dehumidifier />,
  co2_injector: () => <Co2Injector />,
  mister: ({ props }) => <MistingLine nozzles={Number(props.nozzles)} rate={Number(props.rate)} />,
  water_pump: () => <WaterPump />,
  uv_sterilizer: () => <UvSterilizer />,
  valve_manifold: ({ props }) => <ValveManifold zones={Number(props.zones)} />,
  power_strip: ({ props }) => <PowerStrip outlets={Number(props.outlets)} />,
  sensor_orp: () => <OrpProbe />,
  sensor_pressure: () => <PressureSensor />,
  sensor_npk: () => <NpkProbe />,
  sensor_airspeed: () => <Anemometer />,
  sensor_wetness: () => <WetnessSensor />,
  sensor_spectrum: () => <Spectrometer />,
  sensor_thermal: () => <ThermalCamera />,
  sensor_stem: () => <StemSensor />,
  sensor_scale: () => <WeighingPlatform />,
  sensor_ethylene: () => <GasSensor color="#6fae46" />,
  sensor_smoke: () => <SmokeDetector />,
  sensor_power: () => <EnergyMeter />,
  sensor_weather: () => <WeatherStation />,
  sensor_co2: () => <Co2Sensor />,
  sensor_soil: () => <SoilProbe />,
  sensor_leaf: () => <LeafSensor />,
  sensor_do: () => <OxygenProbe />,
  sensor_flow: () => <FlowSensor />,
  sensor_leak: () => <LeakSensor />,
  sensor_camera: () => <GrowCamera />,
};

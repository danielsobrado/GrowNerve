import { z } from "zod";
import mediaSource from "../../config/media.json";
import source from "../../config/planning.yaml?raw";
import { parseYamlScalars } from "../../lib/yamlScalars";

const { number, numbers, text } = parseYamlScalars(source, "planning");

export const PLANNING = {
  simulatedDays: number("simulated_days"), lightScale: number("light_scale"), leafAirSpeed: number("assumed_leaf_air_speed"),
  easyWaterShare: number("easy_water_share"), fieldCapacityKpa: number("field_capacity_kpa"), wiltingPointKpa: number("wilting_point_kpa"),
  growth: {
    gramsPerMole: number("grams_dry_matter_per_mole_co2"), efficiency: number("growth_efficiency"), relativeRate: number("relative_growth_rate"),
    startMass: number("transplant_dry_mass_g"), turnaroundDays: number("turnaround_days"), seedAllowance: number("seed_allowance"),
  },
  defaults: {
    lightsOnHour: number("lights_on_hour"), roomSwing: number("room_day_night_swing"), waterings: number("waterings_per_day"), waterMl: number("water_ml_per_plant"),
    lifetimeYears: number("equipment_lifetime_years"), currency: text("currency"),
  },
  compare: {
    windowMinutes: number("compare_window_minutes"), limit: number("calibration_limit"), prior: number("calibration_prior"), worthwhile: number("calibration_worthwhile_error"),
    tolerance: { temperature: number("tolerance_temperature"), humidity: number("tolerance_humidity"), co2: number("tolerance_co2") },
  },
  maxAlternatives: number("max_kept_designs"), saveDelayMs: number("save_delay_ms"), saveAttempts: number("save_attempts"),
  advice: {
    airScale: number("advice_air_scale"), airSteps: number("advice_air_steps"), limit: number("advice_limit"), minimumGain: number("advice_minimum_gain"),
    dimmerSteps: numbers("dimmer_steps"), lampDrops: numbers("lamp_drop_m"), brightMargin: number("bright_margin"), exhaustAirflow: number("spare_exhaust_airflow"), dryShare: number("dry_share"),
    weights: { light: number("weight_light"), still: number("weight_still_air"), temperature: number("weight_temperature"), condensation: number("weight_condensation"), energy: number("weight_energy_per_kwh") },
  },
};

const medium = z.object({ name: z.string(), capacity: z.number().positive().max(1), wilting: z.number().min(0) }).strict().refine((value) => value.wilting < value.capacity, "Wilting point must be below capacity");
/** Water a growing medium holds, as shares of its volume. */
export type Medium = z.infer<typeof medium>;
export const MEDIA: Record<string, Medium> = z.object({ version: z.literal(1), media: z.record(z.string(), medium) }).strict().parse(mediaSource).media;

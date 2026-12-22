import source from "../../config/simulation.yaml?raw";
import { parseYamlScalars } from "../../lib/yamlScalars";

const { number } = parseYamlScalars(source, "simulation");

export const SIMULATION = {
  debounceMs: number("debounce_ms"), lowPowerScale: number("low_power_scale"),
  light: {
    maxCells: number("light_max_cells"), batches: number("light_batches"), photonsPerBatch: number("light_photons_per_batch"), maxBounces: number("light_max_bounces"),
    assumedEfficacy: number("assumed_efficacy_umol_j"), beamAngle: number("default_beam_angle_deg"),
    wall: number("wall_reflectance"), floor: number("floor_reflectance"), equipment: number("equipment_reflectance"), ground: number("ground_reflectance"),
    leafScattering: number("leaf_scattering"), supportTransmission: number("support_transmission"),
  },
  sun: { extraterrestrial: number("sun_extraterrestrial_ppfd"), transmission: number("sun_clear_transmission"), diffuseShare: number("sun_diffuse_share") },
  air: {
    maxCells: number("air_max_cells"), minCell: number("air_min_cell"), steps: number("air_steps"), stepsPerUpdate: number("air_steps_per_update"), pressureIterations: number("air_pressure_iterations"),
    maxTimeStep: number("air_max_time_step"), leafDrag: number("air_leaf_drag"), supportDrag: number("air_support_drag"), stillSpeed: number("air_still_speed"), ventHeight: number("air_vent_height"),
  },
  climate: {
    leakage: number("leakage_air_changes_per_hour"), wallHeatTransfer: number("wall_heat_transfer"), leafWidth: number("leaf_width"),
    conductanceNightShare: number("stomatal_conductance_night_share"), conductanceHalfLight: number("stomatal_half_light_ppfd"),
    photosynthesisHalfLight: number("photosynthesis_half_light_ppfd"), photosynthesisHalfCo2: number("photosynthesis_half_co2_ppm"),
    controlBand: { temperature: number("thermostat_band"), humidity: number("humidistat_band"), co2: number("co2_controller_band") },
    respiration: number("dark_respiration"), coilTemperature: number("cooling_coil_temperature"), padEffectiveness: number("evaporative_pad_effectiveness"),
  },
  defaults: {
    lightsOn: true, roomTemperature: number("room_temperature"), roomHumidity: number("room_humidity"), roomCo2: number("room_co2"),
    hour: number("sun_hour"), latitude: number("sun_latitude"), dayOfYear: number("sun_day_of_year"),
  },
  display: { sliceHeight: number("slice_height"), particles: number("particle_count"), trail: number("particle_trail"), trailStep: number("particle_trail_step_seconds"), life: number("particle_life_seconds"), rate: number("particle_playback_rate") },
};

/** Conditions outside the layout file: the surrounding room, the photoperiod phase, and the sun for outdoor plots. */
export type SimulationSettings = typeof SIMULATION.defaults;

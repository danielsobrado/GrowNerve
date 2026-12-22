import source from "../../config/twin-graphics.yaml?raw";
import { parseYamlScalars } from "../../lib/yamlScalars";

const { number, text } = parseYamlScalars(source, "twin graphics");

export const GRAPHICS = {
  exposure: number("exposure"),
  backdrop: { horizon: text("backdrop_horizon"), zenith: text("backdrop_zenith"), floor: text("floor_color"), fadeStart: number("floor_fade_start"), fadeEnd: number("floor_fade_end") },
  lighting: {
    environment: number("environment_intensity"),
    key: { color: text("key_color"), intensity: number("key_intensity") },
    fill: { color: text("fill_color"), intensity: number("fill_intensity") },
    rim: { color: text("rim_color"), intensity: number("rim_intensity") },
    hemisphere: { sky: text("sky_color"), ground: text("ground_color"), intensity: number("hemisphere_intensity") },
    shadowSoftness: number("shadow_softness"),
  },
  outdoor: {
    key: { color: text("outdoor_key_color"), intensity: number("outdoor_key_intensity") },
    hemisphere: { sky: text("outdoor_sky_color"), ground: text("outdoor_ground_color"), intensity: number("outdoor_hemisphere_intensity") },
  },
  fixture: {
    maxLights: number("fixture_max_lights"), shadowLights: number("fixture_shadow_lights"), shaftSpread: number("fixture_shaft_spread"),
  },
  exposurePerPpfd: number("irradiance_per_ppfd"),
  adaptation: { ppfd: number("adaptation_ppfd"), strength: number("adaptation_strength") },
  studioLevel: { growLights: number("studio_level_with_grow_lights"), dark: number("studio_level_dark"), farm: number("studio_level_farm") },
  sun: { intensity: number("sun_intensity"), lowColor: text("sun_low_color"), highColor: text("sun_high_color"), lowElevation: number("sun_low_elevation_deg"), highElevation: number("sun_high_elevation_deg") },
  post: {
    aoRadius: number("ao_radius"), aoStrength: number("ao_strength"), aoFadeStart: number("ao_fade_start"), aoFadeEnd: number("ao_fade_end"),
    bloomStrength: number("bloom_strength"), bloomRadius: number("bloom_radius"), bloomThreshold: number("bloom_threshold"),
    vignette: number("vignette_strength"),
  },
};

const SATURATION_PRESSURE_KPA = 0.6108;
const MAGNUS_A = 17.27;
const MAGNUS_B = 237.3;

export function climateEstimate(airC: number, humidityPercent: number, leafC = airC) {
  if (![airC, leafC].every((value) => Number.isFinite(value) && value >= -40 && value <= 70) || !Number.isFinite(humidityPercent) || humidityPercent <= 0 || humidityPercent > 100) throw new RangeError("Temperature must be -40 to 70 °C and humidity above 0 to 100%.");
  const saturation = (c: number) => SATURATION_PRESSURE_KPA * Math.exp(MAGNUS_A * c / (c + MAGNUS_B));
  const actual = saturation(airC) * humidityPercent / 100;
  const gamma = Math.log(actual / SATURATION_PRESSURE_KPA);
  return { dewPointC: MAGNUS_B * gamma / (MAGNUS_A - gamma), vpdKpa: saturation(leafC) - actual };
}

export function pumpHeadEstimate(input: { liftM: number; pipeLengthM: number; diameterMm: number; flowLph: number; frictionFactor: number; minorLossK: number }) {
  const { liftM, pipeLengthM, diameterMm, flowLph, frictionFactor, minorLossK } = input;
  if (![liftM, pipeLengthM, flowLph, frictionFactor, minorLossK].every((v) => Number.isFinite(v) && v >= 0) || !Number.isFinite(diameterMm) || diameterMm <= 0) throw new RangeError("Invalid hydraulic parameters");
  const diameter = diameterMm / 1000;
  const velocity = flowLph / 3_600_000 / (Math.PI * diameter ** 2 / 4);
  const loss = (frictionFactor * pipeLengthM / diameter + minorLossK) * velocity ** 2 / (2 * 9.80665);
  return { velocityMps: velocity, frictionHeadM: loss, totalHeadM: liftM + loss };
}

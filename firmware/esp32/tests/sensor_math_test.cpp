#include <cassert>
#include <cmath>
#include "sensor_math.h"

int main() {
  const uint8_t sample[] = {0xbe, 0xef};
  assert(sensorCrc8(sample, 2) == 0x92);
  float percent = -1;
  assert(calibratedLevel(1500, 1000, 2000, 50, percent));
  assert(std::abs(percent - 50) < 0.001f);
  assert(calibratedLevel(1250, 2000, 1000, 50, percent));
  assert(std::abs(percent - 75) < 0.001f);
  assert(!calibratedLevel(1500, 1000, 1000, 50, percent));
  assert(!calibratedLevel(900, 1000, 2000, 50, percent));
}

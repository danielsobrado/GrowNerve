#pragma once

#include <stdint.h>

struct Reading {
  float value;
  const char *unit;
  const char *quality;
  uint32_t sampledAt = 0;
};

struct SensorReadings {
  Reading airTemperature{0, "degC", "unknown"};
  Reading humidity{0, "%RH", "unknown"};
  Reading waterTemperature{0, "degC", "unknown"};
  Reading waterLevel{0, "%", "unknown"};
};

void beginSensors();
void pollSensors();
SensorReadings sensorReadings();

#pragma once

#include <cmath>
#include <cstdint>
#include <cstddef>

inline uint8_t sensorCrc8(const uint8_t *data, size_t size) {
  uint8_t crc = 0xff;
  for (size_t i = 0; i < size; ++i) {
    crc ^= data[i];
    for (int bit = 0; bit < 8; ++bit) crc = (crc & 0x80) ? (crc << 1) ^ 0x31 : crc << 1;
  }
  return crc;
}

inline bool calibratedLevel(int millivolts, int emptyMv, int fullMv, int toleranceMv, float &percent) {
  if (emptyMv < 0 || fullMv < 0 || emptyMv == fullMv || toleranceMv < 0) return false;
  const int low = emptyMv < fullMv ? emptyMv : fullMv;
  const int high = emptyMv > fullMv ? emptyMv : fullMv;
  if (millivolts < low - toleranceMv || millivolts > high + toleranceMv) return false;
  const float result = 100.0f * (millivolts - emptyMv) / (fullMv - emptyMv);
  percent = result < 0 ? 0 : result > 100 ? 100 : result;
  return std::isfinite(percent);
}

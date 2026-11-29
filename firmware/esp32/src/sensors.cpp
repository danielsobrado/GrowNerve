#include "sensors.h"
#include "sensor_math.h"
#include "hardware_config.h"

#include <Arduino.h>
#include <Wire.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <cmath>
#include <cstring>
#include <initializer_list>

namespace {
constexpr uint32_t SAMPLE_PERIOD_MS = 2000;
constexpr uint32_t MAX_SAMPLE_AGE_MS = 6000;
constexpr uint32_t SHT31_WAIT_MS = 20;
constexpr uint32_t DS18B20_WAIT_MS = 750;
constexpr uint8_t SHT31_COMMAND_MSB = 0x24;
constexpr uint8_t SHT31_COMMAND_LSB = 0x00;
SensorReadings readings;
OneWire oneWire;
DallasTemperature waterSensor(&oneWire);
uint32_t lastCycle = 0;
uint32_t cycleStart = 0;
bool shtPending = false, waterPending = false;
bool firstCycle = true;
bool waterReady = false;
DeviceAddress waterAddress{};

Reading good(float value, const char *unit) { return {value, unit, "good", millis()}; }
Reading fault(const char *unit) { return {0, unit, "fault"}; }

void beginCycle(uint32_t now) {
  cycleStart = now;
  if (GN_ENABLE_SHT31) {
    Wire.beginTransmission(GN_SHT31_ADDRESS);
    Wire.write(SHT31_COMMAND_MSB);
    Wire.write(SHT31_COMMAND_LSB);
    shtPending = Wire.endTransmission() == 0;
    if (!shtPending) {
      readings.airTemperature = fault("degC");
      readings.humidity = fault("%RH");
    }
  }
  if (GN_ENABLE_DS18B20) {
    if (waterReady) {
      waterPending = waterSensor.requestTemperaturesByAddress(waterAddress);
      if (!waterPending) readings.waterTemperature = fault("degC");
    } else {
      readings.waterTemperature = fault("degC");
    }
  }
  if (GN_ENABLE_ANALOG_LEVEL) {
    float level = 0;
    if (calibratedLevel(analogReadMilliVolts(GN_LEVEL_ADC_PIN), GN_LEVEL_EMPTY_MV, GN_LEVEL_FULL_MV, GN_LEVEL_TOLERANCE_MV, level)) {
      readings.waterLevel = good(level, "%");
    } else {
      readings.waterLevel = fault("%");
    }
  }
}

void finishSht() {
  shtPending = false;
  uint8_t bytes[6];
  if (Wire.requestFrom(GN_SHT31_ADDRESS, uint8_t(6)) != 6) {
    readings.airTemperature = fault("degC");
    readings.humidity = fault("%RH");
    return;
  }
  for (auto &byte : bytes) byte = static_cast<uint8_t>(Wire.read());
  const bool tempValid = sensorCrc8(bytes, 2) == bytes[2];
  const bool humidityValid = sensorCrc8(bytes + 3, 2) == bytes[5];
  const uint16_t rawTemp = (uint16_t(bytes[0]) << 8) | bytes[1];
  const uint16_t rawHumidity = (uint16_t(bytes[3]) << 8) | bytes[4];
  const float temperature = -45.0f + 175.0f * rawTemp / 65535.0f;
  readings.airTemperature = tempValid && temperature >= -40 && temperature <= 125 ? good(temperature, "degC") : fault("degC");
  readings.humidity = humidityValid ? good(100.0f * rawHumidity / 65535.0f, "%RH") : fault("%RH");
}

void finishWater() {
  waterPending = false;
  const float temperature = waterSensor.getTempC(waterAddress);
  // 85 C is the DS18B20 power-on register value, not a valid pilot reservoir reading.
  readings.waterTemperature = std::isfinite(temperature) && temperature >= -10 && temperature <= 60 ? good(temperature, "degC") : fault("degC");
}
}

void beginSensors() {
  if (GN_ENABLE_SHT31) {
    Wire.begin(GN_I2C_SDA_PIN, GN_I2C_SCL_PIN);
    Wire.setTimeOut(20);
  }
  if (GN_ENABLE_DS18B20) {
    oneWire.begin(GN_ONEWIRE_PIN);
    waterSensor.begin();
    waterSensor.setWaitForConversion(false);
    // The reference profile supports one externally powered probe only.
    waterReady = waterSensor.getDeviceCount() == 1 && !waterSensor.isParasitePowerMode() && waterSensor.getAddress(waterAddress, 0);
  }
  if (GN_ENABLE_ANALOG_LEVEL) pinMode(GN_LEVEL_ADC_PIN, INPUT);
}

void pollSensors() {
  const uint32_t now = millis();
  if (shtPending && now - cycleStart >= SHT31_WAIT_MS) finishSht();
  if (waterPending && now - cycleStart >= DS18B20_WAIT_MS) finishWater();
  if (!shtPending && !waterPending && (firstCycle || now - lastCycle >= SAMPLE_PERIOD_MS)) {
    firstCycle = false;
    lastCycle = now;
    beginCycle(now);
  }
}

SensorReadings sensorReadings() {
  auto result = readings;
  const uint32_t now = millis();
  for (auto *reading : {&result.airTemperature, &result.humidity, &result.waterTemperature, &result.waterLevel}) {
    if (strcmp(reading->quality, "good") == 0 && now - reading->sampledAt > MAX_SAMPLE_AGE_MS) reading->quality = "stale";
  }
  return result;
}

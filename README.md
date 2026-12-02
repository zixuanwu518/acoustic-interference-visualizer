# Acoustic Interference Visualizer

An undergraduate engineering project for visualizing acoustic standing waves. An ESP32 generates a tone, moves an I2S microphone along a lead-screw stage, measures the target-frequency amplitude, and streams position–amplitude pairs over Bluetooth Low Energy (BLE). A WeChat Mini Program controls scans, displays the envelope with Canvas, and estimates wavelength and sound speed.

![System overview](docs/system-overview.png)

## System architecture

```mermaid
flowchart LR
  Phone[WeChat Mini Program] <-->|BLE commands and notifications| ESP[ESP32 firmware]
  ESP --> Amp[MAX98357A I2S amplifier] --> Speaker[Speaker]
  Mic[INMP441 I2S microphone] --> ESP
  ESP --> Driver[Stepper driver] --> Stage[Lead-screw stage]
  Phone --> Analysis[Canvas plots and standing-wave analysis]
```

The device uses an ESP32-WROOM-32, an INMP441 digital microphone, a MAX98357A I2S amplifier, a speaker, and a 42-series stepper motor with a 2 mm lead-screw stage. The firmware comments identify an XFOYO FYQM4042A driver configured for 16 microsteps. These are component references for an assembled prototype, not PCB design files. See [hardware notes](docs/hardware.md).

## Software

- **Firmware:** Arduino framework for ESP32, FreeRTOS tasks, I2S audio input/output, Goertzel single-frequency detection, motor control, and a five-state scan controller.
- **Mini Program:** Native JavaScript, WXML and WXSS; BLE control, live Canvas plots, standing-wave analysis, interactive simulation, local history, and CSV export.
- **Analysis:** The firmware measures target-frequency amplitude. The Mini Program normalizes the spatial series, identifies nodes and antinodes, interpolates extrema, estimates wavelength from node spacing, and computes sound speed.

## Getting started

1. Install Arduino IDE with the Espressif ESP32 board package and select the board matching your ESP32-WROOM-32 module. The exact board-package version used for the original prototype was not recorded; the sketch uses the legacy `driver/i2s.h` API. Open `firmware/Acoustic_system/Acoustic_system.ino` and compile before connecting actuators.
2. Assemble the listed components according to [hardware notes](docs/hardware.md). Check power rails, motor direction, travel limits, and microphone I2S wiring on your actual hardware before running a scan.
3. Open `miniprogram/` in WeChat Developer Tools. Replace `YOUR_WECHAT_MINIPROGRAM_APPID` in the **local copy** of `project.config.json` with your own AppID. Use a phone with BLE support for the device connection.
4. Power the ESP32, connect to the advertised `Acoustic_Instrument` device, choose scan parameters, and start. The application receives each sample and plots it as it arrives. See [BLE protocol](docs/protocol.md).

The optional Excel cloud export calls an `exportToExcel` cloud function whose source is unavailable in this release. CSV export is implemented locally. Formula PNGs are included; the generation scripts require Python and Matplotlib only when regenerating them.

## Experimental status

The original author reports that the assembled firmware and Mini Program operated together in a full-system experiment. This repository publishes the engineering implementation and does not include measurement datasets or simulations. Performance figures from the thesis are intentionally omitted because the underlying raw measurements are not part of this release.

## Verification and limits

The released JavaScript files passed `node --check`, and the JSON files parsed successfully. Existing utility tests are not all green: chart 46/48, export 29/30; the BLE test needs a WeChat runtime or mocks, and the signal-processing test reports a failure. An ESP32 compile, WeChat Developer Tools run, and hardware scan could not be independently repeated in the packaging environment. The firmware currently sets its travel range to 20–260 mm; verify these limits against your stage.

## Project layout

```text
firmware/             ESP32 Arduino sketch
miniprogram/          WeChat Mini Program and formula assets
docs/                 System image, hardware notes, and BLE protocol
```

## Contribution and reuse

The project author designed and assembled the prototype, developed its firmware and Mini Program, integrated BLE communication and signal analysis, and performed the system experiment. The project was completed as an undergraduate thesis under academic supervision. No open-source license has been selected; obtain permission before reusing material beyond rights granted by law.

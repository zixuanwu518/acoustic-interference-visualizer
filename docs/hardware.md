# Hardware reference

The prototype is assembled from modules. There is no editable schematic, PCB layout, or mechanical CAD in this release. The overview image is a conceptual illustration, not a wiring diagram.

| Module | Reference | ESP32 connection in firmware |
| --- | --- | --- |
| Microphone | INMP441, I2S digital | WS GPIO4, SCK GPIO14, SD GPIO32 |
| Amplifier | MAX98357A, I2S | LRC GPIO25, BCLK GPIO26, DIN GPIO22 |
| Motor driver | XFOYO FYQM4042A noted in firmware | PUL GPIO19, DIR GPIO18, ENA GPIO5, ENA_VCC GPIO15 |
| Motion | 42-series, 1.8° stepper; 2 mm lead screw | 16 microsteps; 1600 pulses/mm in firmware |
| Wireless | ESP32 integrated BLE | Nordic UART-style service |

The firmware defines a 20–260 mm position range. Supply voltage, current limits, common ground, motor-driver switching and physical end stops must be checked against the actual modules before operation. Component models are references to the original build, not a substitute for module datasheets.

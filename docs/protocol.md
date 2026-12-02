# BLE communication

The ESP32 advertises as `Acoustic_Instrument` and uses a Nordic UART-style service.

| UUID suffix | Role | Property |
| --- | --- | --- |
| `6E400001-B5A3-F393-E0A9-E50E24DCCA9E` | Service | — |
| `6E400002-B5A3-F393-E0A9-E50E24DCCA9E` | Phone → ESP32 | Write |
| `6E400003-B5A3-F393-E0A9-E50E24DCCA9E` | ESP32 → phone | Notify |

Commands are ASCII text. A scan starts with `START FREQ:20000,TIME:1000,DIST:3,NUM:40`, where frequency is in hertz, sample time in milliseconds, distance in millimetres and NUM is the requested point count. `STOP` aborts; `HOME` returns the stage; `POS` queries position.

Each measurement notification is newline-terminated `R,<position_mm>,<amplitude>`. The Mini Program also recognizes a legacy verbose result format. Completion is `DONE`; homing failure is `HOME_FAIL`. Firmware may report `ERR:BUSY` or `ERR:DEBUG_MODE`. BLE notifications can be fragmented, so the Mini Program buffers until a newline. Check the firmware and phone implementation together when changing any field or MTU assumption.

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <driver/i2s.h>
#include <math.h>

// ==================== UUID ====================
#define SERVICE_UUID           "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define CHARACTERISTIC_UUID_RX "6E400002-B5A3-F393-E0A9-E50E24DCCA9E"
#define CHARACTERISTIC_UUID_TX "6E400003-B5A3-F393-E0A9-E50E24DCCA9E"

// ==================== 硬件引脚 ====================
#define I2S_MIC_PORT I2S_NUM_0
#define I2S_MIC_WS   4
#define I2S_MIC_SD   32
#define I2S_MIC_SCK  14

#define I2S_SPK_PORT I2S_NUM_1
#define I2S_SPK_LRC  25
#define I2S_SPK_BCLK 26
#define I2S_SPK_DIN  22

#define PUL_PIN     19
#define DIR_PIN     18
#define ENA_PIN     5
#define ENA_VCC_PIN 15

// ==================== 采样参数 ====================
#define MIC_SAMPLE_RATE  48000    // 麦克风采样率
#define SPK_SAMPLE_RATE  48000    // 喇叭采样率
#define SPK_BUF_FRAMES   256      // 喇叭每帧采样数
#define MIC_BUF_FRAMES   256      // 麦克风每帧采样数

// ==================== Goertzel算法参数 ====================
#define GOERTZEL_N       2400     // 样本数

// ==================== 电机参数 ====================
// 驱动器: XFOYO FYQM4042A, Mstep=3200 (Sw4=off, Sw5=off, Sw6=on)
// 电机: 1.8°步距角 (200步/转)
// 丝杆导程: 2.0mm
// 实际测量

#define STEPS_PER_REV  200
#define MICRO_STEP     16
#define SCREW_PITCH    2.0
#define PULSES_PER_MM  1600
#define PULSE_DELAY_US_FAST    50
#define PULSE_DELAY_US_NORMAL  200

// ==================== 坐标系统 ====================
#define X_MIN_MM       20.0f
#define X_MAX_MM       260.0f
#define DIR_RIGHT      LOW
#define DIR_LEFT       HIGH

// ==================== 全局变量 ====================
BLEServer *pServer = NULL;
BLECharacteristic *pTxCharacteristic;
bool deviceConnected = false;
bool oldDeviceConnected = false;

static int32_t spk_buf[SPK_BUF_FRAMES * 2];  // 32bit 立体声缓冲区
static int32_t mic_buf[MIC_BUF_FRAMES * 2];   // 32bit 立体声缓冲区(左右声道交替)
volatile int mic_active_channel = -1;          // -1=未检测, 0=左声道, 1=右声道

enum SystemState { STATE_IDLE, STATE_MOVING, STATE_TESTING_AUDIO, STATE_SENDING_RESULT, STATE_HOMING };
volatile SystemState current_state = STATE_IDLE;

volatile bool is_testing = false;
volatile bool audio_result_ready = false;
volatile bool abortRequested = false;
unsigned long test_start_time = 0;
double final_goertzel_magnitude = 0.0;  // Goertzel幅度输出

volatile int target_freq = 1000;
volatile int test_duration = 1000;
volatile float step_distance = 2.0;
volatile int total_points = 50;

int current_point_index = 0;
float current_position_mm = X_MAX_MM;

// 电机任务变量
TaskHandle_t motorTaskHandle = NULL;
volatile int motor_steps_requested = 0;
volatile int motor_direction = DIR_RIGHT;
volatile bool motor_busy = false;
volatile int motor_pulse_delay = PULSE_DELAY_US_NORMAL;

// 电机串口调试模式变量
volatile bool motor_debug_running = false;
volatile int motor_debug_dir = DIR_RIGHT;

// ==================== Goertzel算法结构体定义 ====================


typedef struct {
  float coeff;      
  float s0, s1, s2; 
  int sample_count; 
  int target_count; 
  float k;          
} GoertzelState;

// ==================== 电机功能 ====================

bool isPositionValid(float pos_mm) {
  return (pos_mm >= X_MIN_MM - 0.05f) && (pos_mm <= X_MAX_MM + 0.05f);
}

bool requestMove(int steps, int dir, bool fastMode = false) {
  if (motor_debug_running) {
    Serial.println("[ERR] 电机调试模式运行中，请先发送 S 停止");
    return false;
  }
  digitalWrite(ENA_PIN, HIGH);
  // 移动前校正当前位置
  if (current_position_mm < X_MIN_MM - 1.0f || current_position_mm > X_MAX_MM + 1.0f) {
    Serial.printf("WARNING: position %.2f out of bounds before move, clamping\n", current_position_mm);
    current_position_mm = (current_position_mm < X_MIN_MM) ? X_MIN_MM : X_MAX_MM;
  }
  float delta_mm = (float)steps / PULSES_PER_MM;
  float target_pos = (dir == DIR_RIGHT) ? current_position_mm + delta_mm : current_position_mm - delta_mm;
  if (!isPositionValid(target_pos)) {
    Serial.printf("ERROR: Target %.2f mm out of range [%.1f, %.1f]!\n", target_pos, X_MIN_MM, X_MAX_MM);
    return false;
  }
  int pulseDelay = fastMode ? PULSE_DELAY_US_FAST : PULSE_DELAY_US_NORMAL;
  unsigned long estimatedTimeMs = (unsigned long)steps * (5 + pulseDelay + 10) / 1000;
  unsigned long timeoutMs = max(estimatedTimeMs * 2, 5000UL);
  motor_pulse_delay = pulseDelay;
  motor_steps_requested = steps;
  motor_direction = dir;
  motor_busy = true;
  Serial.printf("Moving %d steps, dir=%s, fast=%s, timeout=%lu ms\n",
                steps, dir == DIR_RIGHT ? "RIGHT" : "LEFT", fastMode ? "YES" : "NO", timeoutMs);
  xTaskNotifyGive(motorTaskHandle);
  unsigned long start = millis();
  while (motor_busy && (millis() - start < timeoutMs)) {
    if (abortRequested) {
      Serial.println("Move: abort detected");
      motor_busy = false;
      return false;
    }
    delay(2);
  }
  if (motor_busy) {
    Serial.printf("ERROR: Motor timeout! (%lu ms)\n", timeoutMs);
    motor_busy = false;
    return false;
  }
  if (dir == DIR_RIGHT) current_position_mm += delta_mm;
  else current_position_mm -= delta_mm;
  Serial.printf("Move complete. X = %.2f mm\n", current_position_mm);
  return true;
}

bool moveToPosition(float target_mm, bool fastMode = false) {
  if (target_mm < X_MIN_MM) target_mm = X_MIN_MM;
  if (target_mm > X_MAX_MM) target_mm = X_MAX_MM;
  // 校正当前位置，防止漂移导致超程
  if (current_position_mm < X_MIN_MM - 1.0f || current_position_mm > X_MAX_MM + 1.0f) {
    Serial.printf("WARNING: position %.2f out of bounds, clamping to nearest limit\n", current_position_mm);
    current_position_mm = (current_position_mm < X_MIN_MM) ? X_MIN_MM : X_MAX_MM;
  }
  float delta_mm = target_mm - current_position_mm;
  if (fabs(delta_mm) < 0.01f) return true;
  int steps = round(fabs(delta_mm) * PULSES_PER_MM);
  int dir = (delta_mm > 0) ? DIR_RIGHT : DIR_LEFT;
  return requestMove(steps, dir, fastMode);
}

bool homeToRight() {
  Serial.println("Homing to rightmost...");
  // 如果已经在最右侧容差范围内，无需移动
  if (fabs(current_position_mm - X_MAX_MM) < 0.5f) {
    current_position_mm = X_MAX_MM; // 校正位置
    Serial.printf("Already at right limit. X = %.2f mm\n", current_position_mm);
    return true;
  }
  // 限制单次回零最大移动距离
  float maxHomingDist = X_MAX_MM - current_position_mm;
  if (maxHomingDist < 0) {
    Serial.printf("WARNING: current_position %.2f > X_MAX %.2f, clamping\n", current_position_mm, X_MAX_MM);
    current_position_mm = X_MAX_MM;
    return true;
  }
  if (maxHomingDist > (X_MAX_MM - X_MIN_MM)) {
    Serial.printf("WARNING: homing distance %.2f too large, clamping\n", maxHomingDist);
    current_position_mm = X_MAX_MM; 
    return true;
  }
  if (moveToPosition(X_MAX_MM, true)) {
    Serial.printf("Homing complete. X = %.2f mm\n", current_position_mm);
    return true;
  }
  Serial.println("ERROR: Homing failed!");
  return false;
}

static void motorTask(void *pvParameters) {
  while (1) {
    ulTaskNotifyTake(pdTRUE, portMAX_DELAY);

    if (motor_debug_running) {
      // 持续运动模式（串口调试）
      digitalWrite(ENA_PIN, HIGH);
      digitalWrite(DIR_PIN, motor_debug_dir);
      delayMicroseconds(5);
      while (motor_debug_running) {
        if (abortRequested) {
          Serial.println("Motor: debug abort requested");
          break;
        }
        digitalWrite(PUL_PIN, HIGH);
        delayMicroseconds(5);
        digitalWrite(PUL_PIN, LOW);
        delayMicroseconds(motor_pulse_delay);
        static int pulse_count = 0;
        if (++pulse_count >= 500) {
          pulse_count = 0;
          vTaskDelay(1);
        }
      }
      digitalWrite(ENA_PIN, LOW);
      motor_busy = false;
      Serial.println("Motor debug: stopped");
      continue;
    }

   
    int steps = motor_steps_requested;
    int dir = motor_direction;
    int pulse_delay = motor_pulse_delay;
    if (steps <= 0) { motor_busy = false; continue; }
    digitalWrite(ENA_PIN, HIGH);
    digitalWrite(DIR_PIN, dir);
    delayMicroseconds(5);
    for (int i = 0; i < steps; i++) {
      if (abortRequested) {
        Serial.println("Motor: abort requested");
        break;
      }
      digitalWrite(PUL_PIN, HIGH);
      delayMicroseconds(5);
      digitalWrite(PUL_PIN, LOW);
      delayMicroseconds(pulse_delay);
      if (i > 0 && i % 500 == 0) vTaskDelay(1);
    }
    motor_busy = false;
  }
}

// ==================== 电机串口调试控制 ====================

void startMotorDebug(int dir) {
  if (motor_busy || motor_debug_running) {
    Serial.println("[ERR] 电机正忙，请先发送 S 停止");
    return;
  }

  digitalWrite(ENA_PIN, HIGH);
  motor_debug_dir = dir;
  motor_debug_running = true;
  motor_busy = true;   // 占用电机互斥标志
  xTaskNotifyGive(motorTaskHandle);
  Serial.printf("[OK] 电机持续运动: %s\n", dir == DIR_RIGHT ? "右" : "左");
}

void stopMotorDebug() {
  if (!motor_debug_running) return;
  motor_debug_running = false;
  vTaskDelay(pdMS_TO_TICKS(50));
  digitalWrite(ENA_PIN, LOW);
  motor_busy = false;  // 释放电机互斥标志
  Serial.println("[OK] 电机已停止");
}

void setupStepper() {
  pinMode(PUL_PIN, OUTPUT);
  pinMode(DIR_PIN, OUTPUT);
  pinMode(ENA_PIN, OUTPUT);
  pinMode(ENA_VCC_PIN, OUTPUT);
  digitalWrite(ENA_VCC_PIN, HIGH);
  digitalWrite(ENA_PIN, HIGH);
}

// ==================== I2S 初始化 ====================

void setupI2S() {
  // 麦克风 - 48kHz, 32bit, 立体声模式
  i2s_config_t mic_cfg = {
    .mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_RX),
    .sample_rate = MIC_SAMPLE_RATE,
    .bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT,
    .channel_format = I2S_CHANNEL_FMT_RIGHT_LEFT,
    .communication_format = I2S_COMM_FORMAT_STAND_I2S,
    .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
    .dma_buf_count = 8,
    .dma_buf_len = MIC_BUF_FRAMES,
    .use_apll = true   
  };
  i2s_pin_config_t mic_pin = {
    .bck_io_num = I2S_MIC_SCK,
    .ws_io_num = I2S_MIC_WS,
    .data_out_num = I2S_PIN_NO_CHANGE,
    .data_in_num = I2S_MIC_SD
  };
  esp_err_t err = i2s_driver_install(I2S_MIC_PORT, &mic_cfg, 0, NULL);
  Serial.printf("MIC i2s_driver_install: %d (%s)\n", err, err == ESP_OK ? "OK" : "FAIL");
  i2s_set_pin(I2S_MIC_PORT, &mic_pin);
  i2s_start(I2S_MIC_PORT);
  // SD数据线添加下拉电阻——INMP441在非活动声道期间三态释放SD线，
  // 无下拉会浮空读出随机值；启用内部下拉确保空闲时读0
  gpio_pullup_dis(GPIO_NUM_32);
  gpio_pulldown_en(GPIO_NUM_32);
  Serial.printf("MIC GPIO32 pull-down enabled (SD line)\n");

  // 喇叭 - 48kHz, 32bit, RIGHT_LEFT立体声
  i2s_config_t spk_cfg = {
    .mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_TX),
    .sample_rate = SPK_SAMPLE_RATE,
    .bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT,
    .channel_format = I2S_CHANNEL_FMT_RIGHT_LEFT,
    .communication_format = I2S_COMM_FORMAT_STAND_I2S,
    .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
    .dma_buf_count = 8,
    .dma_buf_len = SPK_BUF_FRAMES,
    .use_apll = false,
    .tx_desc_auto_clear = true,
    .fixed_mclk = 0
  };
  i2s_pin_config_t spk_pin = {
    .bck_io_num = I2S_SPK_BCLK,
    .ws_io_num = I2S_SPK_LRC,
    .data_out_num = I2S_SPK_DIN,
    .data_in_num = I2S_PIN_NO_CHANGE
  };
  i2s_driver_install(I2S_SPK_PORT, &spk_cfg, 0, NULL);
  i2s_set_pin(I2S_SPK_PORT, &spk_pin);
  i2s_zero_dma_buffer(I2S_SPK_PORT);
  Serial.printf("I2S ready: MIC=%dHz(stereo,APLL), SPK=%dHz\n", MIC_SAMPLE_RATE, SPK_SAMPLE_RATE);
}

// ==================== 麦克风启动自检 ====================

void micSelfTest() {
  Serial.println("\n========== MIC SELF-TEST ==========");
  int32_t test_buf[128];  // 128个int32 = 512字节
  size_t bytes_read = 0;

  // 等待I2S时钟稳定，INMP441需要若干BCK周期初始化
  delay(200);

  // 第一次读取
  i2s_read(I2S_MIC_PORT, test_buf, sizeof(test_buf), &bytes_read, pdMS_TO_TICKS(2000));

  // 第二次读取
  esp_err_t err = i2s_read(I2S_MIC_PORT, test_buf, sizeof(test_buf), &bytes_read, pdMS_TO_TICKS(2000));
  Serial.printf("Self-test: i2s_read err=%d, bytes_read=%d\n", err, bytes_read);

  if (bytes_read < 8) {
    Serial.println("Self-test: FAIL - i2s_read returned no data!");
    Serial.println("  => I2S driver may not be installed correctly");
    Serial.println("====================================\n");
    return;
  }

  int total = bytes_read / 4;
  int frames = total / 2;
  Serial.printf("Self-test: %d samples, %d stereo frames\n", total, frames);

  // 打印前16个原始32位值
  Serial.print("Self-test raw (L/R interleaved): ");
  int print_count = (total > 16) ? 16 : total;
  for (int i = 0; i < print_count; i++) {
    Serial.printf("0x%08X ", (uint32_t)test_buf[i]);
  }
  Serial.println();

  // 计算各声道能量
  float e_left = 0.0f, e_right = 0.0f;
  int count = (frames > 32) ? 32 : frames;
  for (int i = 0; i < count; i++) {
    int32_t s_left = test_buf[i * 2];
    int32_t s_right = test_buf[i * 2 + 1];
    e_left += (float)s_left * s_left;
    e_right += (float)s_right * s_right;
  }
  Serial.printf("Self-test energy: LEFT=%.0f RIGHT=%.0f\n", e_left, e_right);

  if (e_left < 1.0f && e_right < 1.0f) {
    Serial.println("Self-test: *** FAIL *** - Microphone producing NO data!");
    Serial.println("  INMP441 wiring checklist:");
    Serial.printf("  [1] VDD -> 3.3V (must be 1.8-3.3V, measure with multimeter)");
    Serial.println();
    Serial.printf("  [2] GND -> ESP32 GND");
    Serial.println();
    Serial.printf("  [3] SCK -> GPIO %d (BCK clock)", I2S_MIC_SCK);
    Serial.println();
    Serial.printf("  [4] WS  -> GPIO %d (Word Select)", I2S_MIC_WS);
    Serial.println();
    Serial.printf("  [5] SD  -> GPIO %d (Data out)", I2S_MIC_SD);
    Serial.println();
    Serial.println("  [6] L/R -> GND (RIGHT channel output)");
    Serial.println();
    Serial.println("  [7] If wiring is correct, try:");
    Serial.println("      - Measure BCK(GPIO14) with scope/logic analyzer");
    Serial.println("      - Measure WS(GPIO4) - should be 48kHz square wave");
    Serial.println("      - Replace INMP441 module (may be defective)");
  } else {
    int ch = (e_right > e_left) ? 1 : 0;
    Serial.printf("Self-test: PASS - Mic data detected on %s channel\n",
                  ch == 0 ? "LEFT" : "RIGHT");
    Serial.println("  Note: L/R=GND => data should be on RIGHT (odd indices)");
  }
  Serial.println("====================================\n");
}

// ==================== 喇叭任务====================

void speakerTask(void *pvParameters) {
  double phase = 0.0;
  size_t bytes_written = 0;
  bool was_testing = false;

  while (1) {
    if (is_testing) {
      if (!was_testing) {
        phase = 0.0;
        was_testing = true;
        Serial.printf("Speaker: start %d Hz\n", target_freq);
      }
      // 生成正弦波
      double phase_inc = 2.0 * PI * target_freq / SPK_SAMPLE_RATE;
      for (int i = 0; i < SPK_BUF_FRAMES; i++) {
        int32_t sample = (int32_t)(sin(phase) * 5000);
        int32_t sample_32 = sample << 16;  
        spk_buf[i * 2]     = sample_32;    // 右声道
        spk_buf[i * 2 + 1] = sample_32;    // 左声道
        phase += phase_inc;
        if (phase >= 2.0 * PI) phase -= 2.0 * PI;
      }
      i2s_write(I2S_SPK_PORT, spk_buf, sizeof(spk_buf), &bytes_written, portMAX_DELAY);
    } else {
      if (was_testing) {
        i2s_zero_dma_buffer(I2S_SPK_PORT);
        was_testing = false;
        Serial.println("Speaker: stopped");
      }
      vTaskDelay(pdMS_TO_TICKS(50));
    }
  }
}

// ==================== Goertzel算法实现 ====================

void goertzel_init(GoertzelState* state, float target_freq, float sample_rate, int n) {
  state->k = 0.5f + (n * target_freq / sample_rate);  // 频率bin
  state->coeff = 2.0f * cosf(2.0f * PI * state->k / n);   // Goertzel系数
  state->s0 = state->s1 = state->s2 = 0.0f;
  state->sample_count = 0;
  state->target_count = n;
}

void goertzel_process_sample(GoertzelState* state, float sample) {
  state->s0 = sample + state->coeff * state->s1 - state->s2;
  state->s2 = state->s1;
  state->s1 = state->s0;
  state->sample_count++;
}

float goertzel_get_magnitude(GoertzelState* state) {
  float real = state->s1 - state->s2 * state->coeff / 2.0f;
  float imag = state->s2 * sinf(2.0f * PI * state->k / state->target_count);
  return sqrtf(real * real + imag * imag) / state->target_count;
}

// ==================== 麦克风任务====================

void micTask(void *pvParameters) {
  size_t bytes_read = 0;
  GoertzelState goertzel;
  bool was_testing = false;
  float accumulated_magnitude = 0.0f;
  int block_count = 0;
  int active_channel = -1;  // -1=未检测, 0=第一个int32(左声道), 1=第二个int32(右声道)

  while (1) {
    if (is_testing) {
      if (!was_testing) {
        // 初始化Goertzel算法
        goertzel_init(&goertzel, target_freq, MIC_SAMPLE_RATE, GOERTZEL_N);
        accumulated_magnitude = 0.0f;
        block_count = 0;
        active_channel = -1;  // 重置通道检测
        was_testing = true;
        Serial.printf("Mic: Goertzel init for %d Hz (stereo mode)\n", target_freq);
      }
      
      // 读取立体声麦克风数据
      esp_err_t read_err = i2s_read(I2S_MIC_PORT, mic_buf, sizeof(mic_buf), &bytes_read, portMAX_DELAY);
      int total_samples = bytes_read / 4;       // 总int32样本数
      int mono_samples = total_samples / 2;     // 单声道样本数

      // 首次读取时自动检测哪个声道有数据
      if (active_channel == -1 && total_samples >= 8) {
        float energy_ch0 = 0.0f, energy_ch1 = 0.0f;
        int detect_count = (total_samples > 64) ? 64 : total_samples;
        for (int i = 0; i < detect_count; i += 2) {
          int32_t s0 = mic_buf[i] >> 8;
          int32_t s1 = mic_buf[i + 1] >> 8;
          energy_ch0 += (float)s0 * s0;
          energy_ch1 += (float)s1 * s1;
        }
        active_channel = (energy_ch1 > energy_ch0) ? 1 : 0;
        mic_active_channel = active_channel;
        Serial.printf("Mic: i2s_read err=%d bytes=%d samples=%d | ch0_e=%.0f ch1_e=%.0f => ch=%d(%s)\n",
                      read_err, bytes_read, total_samples,
                      energy_ch0, energy_ch1, active_channel,
                      active_channel == 0 ? "LEFT" : "RIGHT");

        // 打印前16个原始值用于硬件调试
        Serial.print("Mic: Raw32: ");
        int print_n = (total_samples > 16) ? 16 : total_samples;
        for (int i = 0; i < print_n; i++) {
          Serial.printf("0x%08X ", (uint32_t)mic_buf[i]);
        }
        Serial.println();

        // 如果两个声道能量都为0，打印详细排查建议
        if (energy_ch0 < 1.0f && energy_ch1 < 1.0f) {
          Serial.println("WARNING: Both channels ZERO! INMP441 not producing data.");
          Serial.printf("  Check: SCK->GPIO%d, WS->GPIO%d, SD->GPIO%d, L/R->GND\n",
                        I2S_MIC_SCK, I2S_MIC_WS, I2S_MIC_SD);
          Serial.println("  Verify: VDD=3.3V, GND connected, module not defective");
        }
      }
      
      // 提取选中声道的数据并送入Goertzel
      for (int i = 0; i < mono_samples && goertzel.sample_count < goertzel.target_count; i++) {
        int32_t raw = mic_buf[i * 2 + active_channel];
        int32_t sample_24 = raw >> 8;  // 取高24bit有效数据（算术右移自动符号扩展）
        
        // 送入Goertzel算法
        goertzel_process_sample(&goertzel, (float)sample_24);
        
        // 完成一个块后计算幅度并累积
        if (goertzel.sample_count >= goertzel.target_count) {
          float mag = goertzel_get_magnitude(&goertzel);
          accumulated_magnitude += mag;
          block_count++;
          
          // 首个块打印中间结果用于调试
          if (block_count == 1) {
            Serial.printf("Mic: Block 1 magnitude=%.4f (raw sample range check)\n", mag);
          }
          
          // 重置开始下一个块
          goertzel_init(&goertzel, target_freq, MIC_SAMPLE_RATE, GOERTZEL_N);
        }
      }
    } else {
      if (was_testing) {
        // 计算平均幅度
        final_goertzel_magnitude = (block_count > 0) ? (accumulated_magnitude / block_count) : 0.0;
        was_testing = false;
        audio_result_ready = true;
        Serial.printf("Mic: Goertzel=%.2f (from %d blocks, ch=%s)\n", 
                      final_goertzel_magnitude, block_count,
                      active_channel == 0 ? "LEFT" : "RIGHT");
      }
      vTaskDelay(pdMS_TO_TICKS(20));
    }
  }
}

// ==================== 蓝牙回调 ====================

class MyCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *pCharacteristic) {
    String rxValue = pCharacteristic->getValue().c_str();
    if (rxValue.length() == 0) return;
    Serial.print("BLE RX: ");
    Serial.println(rxValue);

    if (rxValue.startsWith("START")) {
      
      if (current_state != STATE_IDLE) {
        Serial.printf("Busy (state=%d), reject START\n", current_state);
        if (deviceConnected) {
          pTxCharacteristic->setValue("ERR:BUSY\n");
          pTxCharacteristic->notify();
          delay(10);
        }
        return;
      }
      if (motor_debug_running) {
        Serial.println("[ERR] 电机调试模式运行中，请先通过串口发 S 停止");
        if (deviceConnected) {
          pTxCharacteristic->setValue("ERR:DEBUG_MODE\n");
          pTxCharacteristic->notify();
          delay(10);
        }
        return;
      }
      int freqIdx = rxValue.indexOf("FREQ:");
      int timeIdx = rxValue.indexOf("TIME:");
      int distIdx = rxValue.indexOf("DIST:");
      int numIdx  = rxValue.indexOf("NUM:");
      if (freqIdx != -1 && timeIdx != -1 && distIdx != -1 && numIdx != -1) {
        int freqEnd = rxValue.indexOf(',', freqIdx);
        int timeEnd = rxValue.indexOf(',', timeIdx);
        int distEnd = rxValue.indexOf(',', distIdx);
        target_freq = rxValue.substring(freqIdx + 5, freqEnd == -1 ? rxValue.length() : freqEnd).toInt();
        test_duration = rxValue.substring(timeIdx + 5, timeEnd == -1 ? rxValue.length() : timeEnd).toInt();
        step_distance = rxValue.substring(distIdx + 5, distEnd == -1 ? rxValue.length() : distEnd).toFloat();
        total_points = rxValue.substring(numIdx + 4).toInt();

        
        float maxTravel = X_MAX_MM - X_MIN_MM; // 230mm
        float requestedTravel = (total_points - 1) * step_distance;
        if (requestedTravel > maxTravel) {
          int maxPoints = floor(maxTravel / step_distance) + 1;
          Serial.printf("WARNING: requested travel %.1fmm exceeds max %.1fmm, clamping points %d -> %d\n",
                        requestedTravel, maxTravel, total_points, maxPoints);
          total_points = maxPoints;
        }

        // 先使能电机，再移动
        digitalWrite(ENA_PIN, HIGH);
        if (fabs(current_position_mm - X_MAX_MM) > 1.0f) {
          Serial.println("Moving to start position...");
          moveToPosition(X_MAX_MM, true);
        }
        current_point_index = 0;
        current_state = STATE_MOVING;
        Serial.printf("Test: Freq=%d, Time=%dms, Step=%.2fmm, Points=%d\n",
                      target_freq, test_duration, step_distance, total_points);
      }
    }
    else if (rxValue.startsWith("STOP")) {
      abortRequested = true;
      is_testing = false;
      audio_result_ready = false;
      digitalWrite(ENA_PIN, LOW);
      Serial.println("Test stopped");
    }
    else if (rxValue.startsWith("HOME")) {
      digitalWrite(ENA_PIN, HIGH);
      homeToRight();
    }
    else if (rxValue.startsWith("POS")) {
      String posMsg = "P," + String(current_position_mm, 2) + "\n";
      Serial.println(posMsg);
      if (deviceConnected) {
        pTxCharacteristic->setValue(posMsg.c_str());
        pTxCharacteristic->notify();
      }
    }
  }
};

class MyServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* pServer) {
    deviceConnected = true;
    uint16_t connId = pServer->getConnId();
    pServer->updatePeerMTU(connId, 517);
    uint16_t peerMtu = pServer->getPeerMTU(connId);
    Serial.printf("BLE connected, MTU=%d (peer=%d)\n", BLEDevice::getMTU(), peerMtu);
  }
  void onDisconnect(BLEServer* pServer) { deviceConnected = false; Serial.println("BLE disconnected"); }
};

// ==================== 主程序 ====================

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.println("\n--- Acoustic Measurement System PRO v3.0 ---");
  Serial.println("Features: 48kHz sampling, Goertzel single-frequency detection");
  Serial.printf("SPK: %dHz (32bit RIGHT_LEFT), MIC: %dHz (32bit RIGHT_LEFT, APLL)\n", SPK_SAMPLE_RATE, MIC_SAMPLE_RATE);
  Serial.printf("Goertzel: N=%d samples (~%.1fms)\n", GOERTZEL_N, 1000.0f * GOERTZEL_N / MIC_SAMPLE_RATE);
  Serial.printf("Range: [%.1f, %.1f] mm\n", X_MIN_MM, X_MAX_MM);

  setupStepper();
  setupI2S();
  micSelfTest();  // 启动自检：验证INMP441是否输出数据

  // 电机任务：Core 1, 最高优先级（只在收到通知时运行）
  xTaskCreatePinnedToCore(motorTask, "MotorTask", 2048, NULL,
                          configMAX_PRIORITIES - 1, &motorTaskHandle, 1);
  // 喇叭任务：Core 1, 优先级2（持续运行，保证音频无间断）
  xTaskCreatePinnedToCore(speakerTask, "SpeakerTask", 4096, NULL,
                          2, NULL, 1);
  // 麦克风任务：Core 1, 优先级1（持续运行，不影响喇叭输出）
  xTaskCreatePinnedToCore(micTask, "MicTask", 4096, NULL,
                          1, NULL, 1);

  BLEDevice::init("Acoustic_Instrument");
  BLEDevice::setMTU(517);  // 请求更大的MTU
  Serial.printf("BLE MTU requested: %d\n", BLEDevice::getMTU());
  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new MyServerCallbacks());
  BLEService *pService = pServer->createService(SERVICE_UUID);
  pTxCharacteristic = pService->createCharacteristic(
                        CHARACTERISTIC_UUID_TX,
                        BLECharacteristic::PROPERTY_NOTIFY);
  pTxCharacteristic->addDescriptor(new BLE2902());
  BLECharacteristic *pRxCharacteristic = pService->createCharacteristic(
                        CHARACTERISTIC_UUID_RX,
                        BLECharacteristic::PROPERTY_WRITE);
  pRxCharacteristic->setCallbacks(new MyCallbacks());
  pService->start();
  BLEDevice::startAdvertising();
  Serial.println("BLE advertising started");
  Serial.println("===== 串口电机调试命令 =====");
  Serial.println("R = 持续往右走");
  Serial.println("L = 持续往左走");
  Serial.println("S = 停止电机 / 停止自动测试");
  Serial.println("===========================");
}

void loop() {
  // 串口电机调试命令
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    cmd.toUpperCase();
    if (cmd == "R") {
      startMotorDebug(DIR_RIGHT);
    } else if (cmd == "L") {
      startMotorDebug(DIR_LEFT);
    } else if (cmd == "S") {
      if (motor_debug_running) {
        stopMotorDebug();
      } else if (current_state != STATE_IDLE) {
        abortRequested = true;
        is_testing = false;
        Serial.println("[OK] 停止自动测试");
      } else {
        Serial.println("[INFO] 电机已空闲");
      }
    }
  }

  // 蓝牙连接管理
  if (!deviceConnected && oldDeviceConnected) {
    delay(500);
    BLEDevice::startAdvertising();
    oldDeviceConnected = deviceConnected;
  }
  if (deviceConnected && !oldDeviceConnected) {
    oldDeviceConnected = deviceConnected;
  }

  // 自动化流程状态机
  switch (current_state) {
    case STATE_IDLE:
      break;

    case STATE_MOVING:
      if (abortRequested) {
        abortRequested = false;
        current_state = STATE_IDLE;
        is_testing = false;
        digitalWrite(ENA_PIN, LOW);
        Serial.println("Abort: returning to IDLE from MOVING");
        break;
      }
      if (current_point_index < total_points) {
        if (current_point_index > 0) {
          int steps = round(step_distance * PULSES_PER_MM);
          if (steps > 0) {
            if (!requestMove(steps, DIR_LEFT, false)) {
              Serial.println("ERROR: Travel limit reached!");
              // 尝试移动到最左限位，如果还能移动的话
              if (current_position_mm > X_MIN_MM + 0.1f) {
                Serial.printf("Attempting to reach X_MIN %.1f from %.2f\n", X_MIN_MM, current_position_mm);
                if (moveToPosition(X_MIN_MM, false)) {
                  Serial.printf("Reached X_MIN. X = %.2f mm\n", current_position_mm);
                  // 继续测量这个点
                } else {
                  Serial.println("Failed to reach X_MIN, homing...");
                  abortRequested = false;
                  current_state = STATE_HOMING;
                  break;
                }
              } else {
                Serial.println("Already at left limit, homing...");
                abortRequested = false;
                current_state = STATE_HOMING;
                break;
              }
            }
          }
        }
        if (abortRequested) {
          abortRequested = false;
          current_state = STATE_IDLE;
          is_testing = false;
          digitalWrite(ENA_PIN, LOW);
          Serial.println("Abort: returning to IDLE after move");
          break;
        }
        final_goertzel_magnitude = 0.0;
        audio_result_ready = false;
        is_testing = true;
        test_start_time = millis();
        current_state = STATE_TESTING_AUDIO;
        Serial.printf("Point %d/%d: X=%.2f mm\n",
                      current_point_index + 1, total_points, current_position_mm);
      } else {
        Serial.println("Scan complete. Homing...");
        current_state = STATE_HOMING;
      }
      break;

    case STATE_TESTING_AUDIO:
      if (abortRequested) {
        abortRequested = false;
        is_testing = false;
        current_state = STATE_IDLE;
        digitalWrite(ENA_PIN, LOW);
        Serial.println("Abort: returning to IDLE from TESTING_AUDIO");
        break;
      }
      if (millis() - test_start_time >= test_duration) {
        is_testing = false;  // speakerTask和micTask会各自检测到此变化并停止
        current_state = STATE_SENDING_RESULT;
      }
      break;

    case STATE_SENDING_RESULT: {
      if (abortRequested) {
        abortRequested = false;
        is_testing = false;
        current_state = STATE_IDLE;
        digitalWrite(ENA_PIN, LOW);
        Serial.println("Abort: returning to IDLE from SENDING_RESULT");
        break;
      }
      if (audio_result_ready) {
        // 注意：发送的是Goertzel原始幅度值，上位机转换为相对dB
        String result = "R," + String(current_position_mm, 2) +
                        "," + String(final_goertzel_magnitude, 2) + "\n";
        // 安全检查：如果超过20字节就截断精度
        if (result.length() > 20) {
          result = "R," + String(current_position_mm, 1) +
                   "," + String(final_goertzel_magnitude, 1) + "\n";
        }
        Serial.printf("Send(%d bytes): %s", result.length(), result.c_str());
        if (deviceConnected) {
          pTxCharacteristic->setValue(result.c_str());
          pTxCharacteristic->notify();
          delay(30); 
        } else {
          Serial.println("WARN: Not connected, skip BLE notify");
        }
        audio_result_ready = false;
        current_point_index++;
        current_state = STATE_MOVING;
      }
      break;
    }

    case STATE_HOMING: {
      if (abortRequested) {
        abortRequested = false;
        current_state = STATE_IDLE;
        is_testing = false;
        digitalWrite(ENA_PIN, LOW);
        Serial.println("Abort: returning to IDLE from HOMING");
        break;
      }
      digitalWrite(ENA_PIN, HIGH);
      bool homingSuccess = homeToRight();
      current_state = STATE_IDLE;
      is_testing = false;
      digitalWrite(ENA_PIN, LOW);
      if (deviceConnected) {
        pTxCharacteristic->setValue(homingSuccess ? "DONE\n" : "HOME_FAIL\n");
        pTxCharacteristic->notify();
        delay(30);  
      }
      Serial.println(homingSuccess ? "Test finished OK." : "Test finished with homing failure!");
      break;
    }
  }

  delay(10);
}

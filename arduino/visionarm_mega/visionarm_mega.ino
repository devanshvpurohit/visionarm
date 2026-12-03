/*
 * VisionArm AI — Arduino Mega 2560 5-Axis Robotic Arm Firmware
 *
 * Hardware Wiring:
 *   J1 (Base Rotation) : Pin D2 (Servo 1)
 *   J2 (Shoulder)      : Pin D3 (Servo 2)
 *   J3 (Elbow)         : Pin D4 (Servo 3)
 *   J4 (Wrist)         : Pin D5 (Servo 4)
 *   J5 (Gripper)       : Pin D6 (Servo 5)
 *
 * Power Requirements:
 *   - External regulated 5V-6V DC power supply for all 5 servos
 *   - Common GND between Arduino Mega 2560 and external servo power supply
 *   - Do NOT power servos from Arduino 5V pin
 *
 * Serial Protocol (115200 baud, newline-terminated):
 *   TX -> Arduino: J1:90 | J2:45 | J3:120 | J4:60 | J5:0 | HOME | STOP | RESUME | STATUS
 *   Arduino -> RX: ACK:J1:90 | ACK:HOME | ACK:STOP | STATUS:... | ERR:...
 */

#include <Servo.h>

const uint8_t NUM_JOINTS = 5;
const uint8_t SERVO_PINS[NUM_JOINTS] = {2, 3, 4, 5, 6};

// Configurable mechanical limits per joint (degrees)
const int MIN_ANGLES[NUM_JOINTS] = {0, 0, 0, 0, 0};
const int MAX_ANGLES[NUM_JOINTS] = {180, 180, 180, 180, 180};
const int INIT_ANGLES[NUM_JOINTS] = {0, 0, 0, 0, 0};

// Watchdog timeout (ms) when active motion is running without serial traffic
const unsigned long WATCHDOG_TIMEOUT_MS = 5000;

Servo servos[NUM_JOINTS];
int currentAngles[NUM_JOINTS] = {0, 0, 0, 0, 0};
bool eStopActive = false;
bool hasMovedSinceBoot = false;
bool watchdogTriggered = false;
unsigned long lastCommandMs = 0;

String inputBuffer = "";

void sendStatus() {
  Serial.print("STATUS:");
  for (uint8_t i = 0; i < NUM_JOINTS; i++) {
    Serial.print("J");
    Serial.print(i + 1);
    Serial.print("=");
    Serial.print(currentAngles[i]);
    if (i < NUM_JOINTS - 1) Serial.print(",");
  }
  Serial.print(",ESTOP=");
  Serial.println(eStopActive ? "1" : "0");
}

void homeAllServos() {
  for (uint8_t i = 0; i < NUM_JOINTS; i++) {
    currentAngles[i] = INIT_ANGLES[i];
    servos[i].write(currentAngles[i]);
  }
  Serial.println("ACK:HOME");
}

void triggerEmergencyStop() {
  eStopActive = true;
  // Hold last known safe positions WITHOUT detaching servo PWM signals,
  // preventing a loaded arm from collapsing under gravity.
  for (uint8_t i = 0; i < NUM_JOINTS; i++) {
    servos[i].write(currentAngles[i]);
  }
  Serial.println("ACK:STOP");
}

void processCommand(String cmd) {
  cmd.trim();
  if (cmd.length() == 0) return;

  lastCommandMs = millis();
  watchdogTriggered = false;

  if (cmd == "STOP") {
    triggerEmergencyStop();
    return;
  }

  if (cmd == "RESUME") {
    eStopActive = false;
    Serial.println("ACK:RESUME");
    sendStatus();
    return;
  }

  if (cmd == "STATUS") {
    sendStatus();
    return;
  }

  if (cmd == "HOME") {
    if (eStopActive) {
      Serial.println("ERR:ESTOP_ACTIVE");
      return;
    }
    hasMovedSinceBoot = true;
    homeAllServos();
    return;
  }

  // Support both "M1 90" (5 Servo Motor Controller syntax) and "J1:90" (VisionArm syntax)
  int jointNum = -1;
  int angle = -1;
  bool parsed = false;
  bool isMSyntax = false;

  if (sscanf(cmd.c_str(), "M%d %d", &jointNum, &angle) == 2 ||
      sscanf(cmd.c_str(), "m%d %d", &jointNum, &angle) == 2) {
    parsed = true;
    isMSyntax = true;
  } else {
    int colonIdx = cmd.indexOf(':');
    if (colonIdx >= 2 && (cmd.charAt(0) == 'J' || cmd.charAt(0) == 'j')) {
      jointNum = cmd.substring(1, colonIdx).toInt();
      angle = cmd.substring(colonIdx + 1).toInt();
      parsed = true;
    }
  }

  if (!parsed) {
    Serial.print("ERR:INVALID_CMD:");
    Serial.println(cmd);
    return;
  }

  if (jointNum < 1 || jointNum > NUM_JOINTS) {
    Serial.print("ERR:INVALID_JOINT:");
    Serial.println(cmd);
    return;
  }

  if (eStopActive) {
    Serial.println("ERR:ESTOP_ACTIVE");
    return;
  }

  int idx = jointNum - 1;

  if (angle < MIN_ANGLES[idx] || angle > MAX_ANGLES[idx]) {
    Serial.print("ERR:ANGLE_OUT_OF_RANGE:J");
    Serial.print(jointNum);
    Serial.print(":");
    Serial.println(angle);
    return;
  }

  hasMovedSinceBoot = true;
  currentAngles[idx] = angle;
  servos[idx].write(angle);

  if (isMSyntax) {
    Serial.print("Motor ");
    Serial.print(jointNum);
    Serial.print(" moved to ");
    Serial.println(angle);
  } else {
    Serial.print("ACK:J");
    Serial.print(jointNum);
    Serial.print(":");
    Serial.println(angle);
  }
}

void setup() {
  Serial.begin(115200);
  while (!Serial) {
    ; // Wait for USB serial
  }

  for (uint8_t i = 0; i < NUM_JOINTS; i++) {
    servos[i].attach(SERVO_PINS[i]);
    currentAngles[i] = INIT_ANGLES[i];
    servos[i].write(INIT_ANGLES[i]);
  }

  lastCommandMs = millis();
  Serial.println("READY:VISIONARM_MEGA_2560");
  sendStatus();
}

void loop() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\n' || c == '\r') {
      if (inputBuffer.length() > 0) {
        processCommand(inputBuffer);
        inputBuffer = "";
      }
    } else {
      if (inputBuffer.length() < 64) {
        inputBuffer += c;
      }
    }
  }

  // Arduino-side watchdog: hold position safely if serial stream stalls mid-operation
  if (hasMovedSinceBoot && !eStopActive && !watchdogTriggered) {
    if (millis() - lastCommandMs > WATCHDOG_TIMEOUT_MS) {
      watchdogTriggered = true;
      for (uint8_t i = 0; i < NUM_JOINTS; i++) {
        servos[i].write(currentAngles[i]);
      }
      Serial.println("WATCHDOG:HOLD_SAFE");
    }
  }
}

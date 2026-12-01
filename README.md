# VisionArm AI — Browser-Based Intelligent 5-Axis Robotic Arm Control System

A complete, 100% browser-based JavaScript/TypeScript platform for controlling and simulating a 5-axis robotic arm using **React**, **Three.js (React Three Fiber)**, **MediaPipe Hand Landmarker**, **MiDaS Depth Estimation (ONNX Runtime Web)**, **Analytical Inverse Kinematics**, and **Web Serial API** with an **Arduino Mega 2560**.

No Python, Flask, or FastAPI backend is required. All AI vision inference runs locally in your browser.

---

## Hardware Configuration (Arduino Mega 2560)

| Joint | Function | Servo | Arduino Pin | Initial Angle | Default Range |
|---|---|---|---|---|---|
| **J1** | Base Rotation | Servo 1 | `D2` | `0°` | `0° – 180°` |
| **J2** | Shoulder | Servo 2 | `D3` | `0°` | `0° – 150°` |
| **J3** | Elbow | Servo 3 | `D4` | `0°` | `0° – 150°` |
| **J4** | Wrist | Servo 4 | `D5` | `0°` | `0° – 180°` |
| **J5** | Gripper | Servo 5 | `D6` | `0°` | `0° – 90°` |

### Wiring Notes
- Use an **external regulated 5V–6V DC power supply** capable of supplying peak current for all 5 servos.
- Connect a **common ground (GND)** between the external servo power supply and the Arduino Mega 2560.
- Connect signal wires directly to pins `D2`–`D6` (no PCA9685 required).

---

## Flashing Arduino Firmware

1. Open `arduino/visionarm_mega.ino` in the **Arduino IDE**.
2. Select **Board: Arduino Mega or Mega 2560** and the corresponding USB port.
3. Upload the sketch.
4. Serial runs at **115200 baud**, newline-terminated:
   - Commands: `J1:90`, `J2:45`, `J3:120`, `J4:60`, `J5:0`, `HOME`, `STOP`, `RESUME`, `STATUS`
   - Acknowledgements: `ACK:J1:90`, `ACK:HOME`, `ACK:STOP`

---

## Local Installation & Running

```bash
cd visionarm
npm install
npm run dev
```

Open `http://localhost:5173` in **desktop Google Chrome or Microsoft Edge** (required for Web Serial API).

---

## Vercel Deployment

1. Push the `visionarm` directory to a Git repository (GitHub/GitLab/Bitbucket) or deploy directly with Vercel CLI:
   ```bash
   npx vercel --prod
   ```
2. `vercel.json` is pre-configured with Vite build settings and COOP/COEP headers for ONNX Runtime Web WASM.
3. **Important:** Vercel hosts the static frontend over HTTPS. Your browser connects directly to the Arduino Mega over USB using the Web Serial API.

---

## Testing Checklist

1. **Simulation Mode (No Hardware):**
   - Verify all 5 joints initialize at `0°` in the 3D viewport.
   - Move J1–J5 sliders and verify smooth real-time 3D arm movement.
   - Test **Inverse Kinematics** tab: validate reachable vs. unreachable targets and floor collision prevention.
2. **AI Vision (Webcam):**
   - Click **Start Cam** and allow webcam permissions.
   - Verify 21-landmark MediaPipe overlay and live MiDaS relative depth map rendering.
   - Click **ENABLE GESTURE** to arm AI control; test tracking loss freeze and **E-STOP**.
3. **Physical Hardware (Arduino Mega Connected):**
   - Click **Connect Arduino**, select the Mega 2560 USB port, and verify `STATUS` response and `ACK:J*` confirmations in the Serial Monitor.

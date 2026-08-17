# AI-Based Healthcare Assistant Vending Machine Prototype

A laptop-based software prototype for a 24/7 AI-based healthcare vending machine designed for rural, emergency, and offline medical situations. This system integrates an AI chatbot assistant, an SQLite database, a Doctor Portal, an Admin Dashboard, and a simulated hardware abstraction layer.

---

## 🏗️ System Architecture

```
                TOUCHSCREEN UI (React + Vite)
                            |
                            v
                    FASTAPI BACKEND
                            |
    +-----------------------+-----------------------+
    |                       |                       |
    v                       v                       v
AI CHATBOT SERVICE    SQLITE DATABASE     HARDWARE API CONTROLLER
(Translations)        (Inventory & Logs)            |
                                                    v
                                         SIMULATION CONTROLLER (Demo)
                                                    :
                                         ESP32 CONTROLLER (Future Hardware)
```

---

## 🚀 Features

### Current Software Implementation (Ready)
1. **Interactive Touchscreen UI**: Optimized for 7-12 inch touchscreen panels or normal laptop fullscreen browsers.
2. **Centralized Multilingual Engine**: Supports **English**, **Kannada (ಕನ್ನಡ)**, and **Hindi (हिन्दी)** across all chatbot responses and UI labels.
3. **AI Chatbot Service**: Categorizes user symptoms (fever, headache, cold, etc.) and explains doctor prescriptions without diagnosing or prescribing directly.
4. **Teleconsultation Workflow**: Seamlessly queues patient details and chat transcripts for medical review in a separate portal.
5. **Doctor Portal**: Dedicated panel (`/doctor`) to review symptoms, chat history, write diagnoses, and issue verified prescriptions.
6. **Admin Dashboard**: Comprehensive manager page (`/admin`) for tracking transactions, viewing logs, updating stock, and checking slot status.
7. **Simulated Hardware Interface**: Implements a modular controller pattern to simulate coil motors and presence sensors.
8. **Simulated UPI Payments**: Fully mockable UPI payment flow with dynamic QR generation.

### Future Hardware Integration (Planned / Roadmap)
1. **ESP32 Microcontroller**: GPIO motor connections for mechanical product dispensing.
2. **Presence Sensor**: PIR/Ultrasonic sensor to automatically activate the screen.
3. **Real Payments**: Direct UPI / Payment gateway webhook integrations.
4. **Voice Assistance & Face Detection**: Hands-free interactions via webcam/mic.

---

## 📂 Project Structure

```
ai-healthcare-vending-machine/
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   ├── endpoints.py         # REST API routes
│   │   │   └── __init__.py
│   │   ├── database/
│   │   │   ├── connection.py        # SQLite connection helper
│   │   │   ├── models.py            # SQLite schema initialization
│   │   │   └── seed.py              # Mock product seeding
│   │   ├── ai/
│   │   │   ├── chatbot.py           # Symptom parsing & explainers
│   │   │   └── translations.py      # Multi-language dictionary
│   │   ├── hardware/
│   │   │   ├── base.py              # Hardware controller interface
│   │   │   ├── simulation.py        # Virtual motor & sensors controller
│   │   │   ├── esp32.py             # Future ESP32 connection code
│   │   │   └── factory.py           # Instantiation factory
│   │   ├── payment/
│   │   │   ├── base.py              # Payment service interface
│   │   │   └── simulation.py        # Simulated QR code generator
│   │   ├── main.py                  # FastAPI Application Startup
│   │   └── config.py                # Server Configuration
│   └── tests/
│       └── test_main.py             # Pytest automated test cases
├── frontend/
│   ├── src/
│   │   ├── translations/
│   │   │   └── dictionary.js        # Centralized UI translation database
│   │   ├── services/
│   │   │   └── api.js               # Frontend API client
│   │   ├── App.jsx                  # Touchscreen screens & dashboards
│   │   ├── main.jsx                 # React Entry Point
│   │   └── index.css                # Premium vanilla CSS styling
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
└── README.md
```

---

## 🛠️ Installation & Setup

### Prerequisites
- Python 3.10+
- Node.js 18+ & npm

### 1. Backend Server Setup
From the project root:
```bash
cd backend
python -m pip install -r requirements.txt
```
To start the FastAPI server:
```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
API Documentation will be available at: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

### 2. Frontend Setup
From the project root:
```bash
cd frontend
npm install
npm run dev
```
The Touchscreen interface will open at: [http://localhost:3000](http://localhost:3000)

---

## 🧪 Running Automated Tests
To run the automated FastAPI test suite:
```bash
cd backend
$env:PYTHONPATH="."
python -m pytest tests/
```

---

## 🎯 Demo Workflow & Credentials

### Demo Credentials
- **Doctor Portal Access**:
  - **Doctor ID**: `steve`
  - **Password**: `steve123`

### Demo Steps (5-10 Minutes Presentation)
1. **Standby Screen**: The prototype starts in standby mode. Click **Simulate Person Detection** on the right side *Developer Control Panel* to awake the interface.
2. **Start Consultation**: Click "Start" on the touchscreen.
3. **Select Language**: Click English, Kannada, or Hindi. The interface translates immediately.
4. **Chatbot symptom classification**: Type/click a symptom (e.g. *fever*). The chatbot warns that it cannot prescribe directly due to safety and prompts you to connect with a doctor.
5. **Connect to Doctor**: Click **Request Doctor Consultation**. The screen displays "Connecting to Doctor...".
6. **Doctor Portal**: Click the **Doctor Portal** tab on the top menu bar. Login with `steve` and `steve123`.
7. **Write Prescription**: Select the active patient request, enter a diagnosis (e.g., *Viral Fever*), select a medicine slot (e.g., *Paracetamol 500mg - Slot A01*), write instructions, and click **Submit Prescription**.
8. **Customer Screen**: Return to the **Machine UI** tab. The touchscreen instantly updates to show the doctor's verified prescription.
9. **AI Explainer**: Click **Explain Prescription (AI)**. The chatbot translates and breaks down the instructions into the user's chosen language.
10. **Confirmation & Payment**: Click continue, verify price/slot information, then choose **Simulate UPI Scan** followed by **Simulate Payment Success**.
11. **Dispensing**: Watch the animated progress bar simulate the motor activations step-by-step.
12. **Complete**: Verify that the slot's stock has decreased in the **Admin Panel** and the transaction is successfully logged.

---

## 🔧 Future ESP32 & Hardware Integration

For the physical vending cabinet integration, you will replace the simulation controller with the `ESP32HardwareController`.

```
           [FastAPI Backend]
                   |
     (Sends REST / WebSocket requests)
                   v
         [ESP32 / Wi-Fi Client]
                   |
             (GPIO Pins)
                   v
        [L298N Motor Drivers]
                   |
                   v
       [Dispensing Coil Motors]
```

### Physical Integration Steps:
1. Flash the ESP32 with an HTTP Server sketch listening for `/dispense?slot=<slot_id>`.
2. Configure the ESP32 pins to output HIGH to the respective relay/motor driver channel.
3. In `backend/app/hardware/esp32.py`, implement `dispense()` using Python `requests` library to trigger the ESP32 endpoint.
4. Set the environment variable `HARDWARE_TYPE=ESP32` before starting the backend server.

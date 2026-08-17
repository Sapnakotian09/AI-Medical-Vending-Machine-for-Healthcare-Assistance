import os

SIMULATION_STATE = {
    "person_detected": False,
    "doctor_online": True
}

HARDWARE_TYPE = os.getenv("HARDWARE_TYPE", "SIMULATION")

DEMO_DOCTOR_ID = "steve"
DEMO_DOCTOR_PASSWORD = "steve123"

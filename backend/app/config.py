import os
from dotenv import load_dotenv

# Load env variables from root directory
load_dotenv(dotenv_path=os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), ".env"))

SIMULATION_STATE = {
    "person_detected": False,
    "doctor_online": True
}

HARDWARE_TYPE = os.getenv("HARDWARE_TYPE", "SIMULATION")

DEMO_DOCTOR_ID = "steve"
DEMO_DOCTOR_PASSWORD = "steve123"

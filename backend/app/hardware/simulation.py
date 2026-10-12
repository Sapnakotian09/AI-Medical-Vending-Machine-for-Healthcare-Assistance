import time
from .base import BaseHardwareController

class SimulationHardwareController(BaseHardwareController):
    
    def __init__(self):
        self.connected = False
        
    def connect(self) -> bool:
        time.sleep(0.5)
        self.connected = True
        return True
        
    def check_status(self) -> dict:
        return {
            "status": "ONLINE" if self.connected else "OFFLINE",
            "connection_type": "Simulated Loopback",
            "motors": "OK",
            "sensors": "OK",
            "mode": "Hardware Simulation"
        }
        
    def check_slot(self, slot_id: str) -> bool:
        valid_slots = ["A01", "A02", "A03", "A04", "A05"]
        return slot_id in valid_slots
        
    def dispense(self, slot_id: str) -> bool:
        if not self.check_slot(slot_id):
            return False
        
        time.sleep(0.5)
        time.sleep(1.0)
        time.sleep(0.3)
        return True
        
    def get_sensor_status(self) -> dict:
        from ..config import SIMULATION_STATE
        return {
            "proximity_detected": SIMULATION_STATE.get("person_detected", False),
            "drop_sensor_active": True,
            "door_locked": True,
            "ambient_temp_celsius": 24.5
        }

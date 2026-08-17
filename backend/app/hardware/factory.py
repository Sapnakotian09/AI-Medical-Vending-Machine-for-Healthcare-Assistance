import os
from .base import BaseHardwareController
from .simulation import SimulationHardwareController
from .esp32 import ESP32HardwareController

class HardwareControllerFactory:
    
    @staticmethod
    def get_controller(hardware_type: str = None) -> BaseHardwareController:
        if hardware_type is None:
            hardware_type = os.getenv("HARDWARE_TYPE", "SIMULATION").upper()
            
        if hardware_type == "ESP32":
            return ESP32HardwareController()
        else:
            controller = SimulationHardwareController()
            controller.connect()
            return controller

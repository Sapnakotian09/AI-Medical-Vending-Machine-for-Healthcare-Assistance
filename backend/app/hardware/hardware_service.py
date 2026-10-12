import os
import time
import logging
from .factory import HardwareControllerFactory
from .base import BaseHardwareController

logger = logging.getLogger("HardwareService")

class HardwareService:
    def __init__(self, controller: BaseHardwareController = None):
        self.controller = controller or HardwareControllerFactory.get_controller()
        self.simulate_failure = False

    def check_status(self) -> dict:
        return self.controller.check_status()

    def check_slot(self, slot_id: str) -> bool:
        return self.controller.check_slot(slot_id)

    def dispense(self, slot_id: str) -> dict:
        if self.simulate_failure:
            logger.error(f"[HardwareService] Simulated motor driver failure on slot {slot_id}")
            return {
                "success": False,
                "message": f"Mechanical simulator error on slot {slot_id}",
                "slot": slot_id
            }

        hardware_type = os.getenv("HARDWARE_TYPE", "SIMULATION").upper()
        if hardware_type == "ESP32":
            return self.esp32_dispense(slot_id)
        else:
            return self.simulate_dispense(slot_id)

    def simulate_dispense(self, slot_id: str) -> dict:
        logger.info(f"[Simulator] Activating stepper motor on slot {slot_id}...")
        # Simulate mechanical steps
        time.sleep(0.3)
        success = self.controller.dispense(slot_id)
        if success:
            logger.info(f"[Simulator] Drop sensor verified item drop from slot {slot_id}.")
            return {
                "success": True,
                "message": f"Medicine dispensed successfully from slot {slot_id}",
                "slot": slot_id
            }
        else:
            logger.error(f"[Simulator] Dispensing error on slot {slot_id}.")
            return {
                "success": False,
                "message": f"Dispenser mechanism failed on slot {slot_id}",
                "slot": slot_id
            }

    def esp32_dispense(self, slot_id: str) -> dict:
        logger.info(f"[ESP32] Sending HTTP/Serial dispense trigger to ESP32 for slot {slot_id}...")
        success = self.controller.dispense(slot_id)
        if success:
            return {
                "success": True,
                "message": f"Medicine dispensed successfully via ESP32 on slot {slot_id}",
                "slot": slot_id
            }
        else:
            return {
                "success": False,
                "message": f"ESP32 hardware motor controller error on slot {slot_id}",
                "slot": slot_id
            }

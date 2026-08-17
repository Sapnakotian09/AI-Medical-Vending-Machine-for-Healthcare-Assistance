from abc import ABC, abstractmethod

class BaseHardwareController(ABC):
    
    @abstractmethod
    def connect(self) -> bool:
        pass
        
    @abstractmethod
    def check_status(self) -> dict:
        pass
        
    @abstractmethod
    def check_slot(self, slot_id: str) -> bool:
        pass
        
    @abstractmethod
    def dispense(self, slot_id: str) -> bool:
        pass
        
    @abstractmethod
    def get_sensor_status(self) -> dict:
        pass

from abc import ABC, abstractmethod

class BasePaymentService(ABC):
    
    @abstractmethod
    def initiate_payment(self, amount: float, order_id: str) -> dict:
        pass
        
    @abstractmethod
    def verify_payment(self, order_id: str) -> bool:
        pass

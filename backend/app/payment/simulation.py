from .base import BasePaymentService

class SimulationPaymentService(BasePaymentService):
    
    def initiate_payment(self, amount: float, order_id: str) -> dict:
        return {
            "order_id": order_id,
            "amount": amount,
            "status": "PENDING",
            "provider": "Simulation Engine",
            "upi_id": f"pay-vending-{order_id}@upi",
            "qr_link": f"upi://pay?pa=ai.health.vending@sbi&pn=VendingMachine&am={amount}&cu=INR&tr={order_id}"
        }
        
    def verify_payment(self, order_id: str) -> bool:
        return True

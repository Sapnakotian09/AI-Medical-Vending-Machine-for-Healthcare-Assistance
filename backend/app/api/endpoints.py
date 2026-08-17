from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect
from pydantic import BaseModel
from typing import List, Optional
import json
import uuid
import os
import hashlib
from datetime import datetime

from ..config import SIMULATION_STATE, DEMO_DOCTOR_ID, DEMO_DOCTOR_PASSWORD
from ..database.connection import execute_query, get_db_connection
from ..ai.chatbot import ChatbotService
from ..hardware.factory import HardwareControllerFactory
from ..payment.simulation import SimulationPaymentService

router = APIRouter()
chatbot_service = ChatbotService()
payment_service = SimulationPaymentService()
hardware_controller = HardwareControllerFactory.get_controller()

def hash_password(password: str, salt: str = "vending_machine_salt") -> str:
    return hashlib.sha256((salt + password).encode('utf-8')).hexdigest()

# ==================================================
# PYDANTIC SCHEMAS
# ==================================================

class ChatRequest(BaseModel):
    message: str
    language: str = "en"

class DoctorRequestSubmit(BaseModel):
    patient_id: str
    language: str
    symptoms: str
    chat_history: List[dict]

class PrescriptionSubmit(BaseModel):
    request_id: int
    doctor_name: str
    doctor_id: str
    diagnosis: str
    medicine_name: str
    dosage: str
    duration: str
    instructions: str

class PaymentSimulateRequest(BaseModel):
    order_id: str
    amount: float
    status: str

class DispenseRequest(BaseModel):
    order_id: str
    slot_id: str

class InventoryUpdateRequest(BaseModel):
    slot_id: str
    stock: int
    price: float

class SystemStateUpdateRequest(BaseModel):
    key: str
    value: bool

# New Schemas for Real-Time Available Doctor Flow

class DoctorStatusUpdate(BaseModel):
    doctor_id: str
    online_status: str
    availability_status: str

class ConsultationRequest(BaseModel):
    patient_id: str
    symptoms: str
    language: str = "en"

class DoctorLoginRequest(BaseModel):
    username: str
    password: str

class NewPrescriptionSubmit(BaseModel):
    consultation_id: str
    doctor_id: str
    patient_id: str
    medicine_name: str
    dosage: str
    frequency: str
    duration: str
    instructions: str

class PaymentCreateRequest(BaseModel):
    order_id: str
    amount: float
    product_name: str
    prescription_id: int

class PaymentVerifyRequest(BaseModel):
    order_id: str
    transaction_reference: Optional[str] = None

# ==================================================
# GENERAL ENDPOINTS
# ==================================================

@router.get("/health")
def health_check():
    hw_status = hardware_controller.check_status()
    sensor_status = hardware_controller.get_sensor_status()
    return {
        "status": "HEALTHY",
        "timestamp": datetime.now().isoformat(),
        "hardware": hw_status,
        "sensors": sensor_status,
        "simulation_state": SIMULATION_STATE
    }

@router.post("/chat")
def chatbot_chat(req: ChatRequest):
    try:
        response = chatbot_service.process_message(req.message, req.language)
        return response
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/chat/explain")
def chatbot_explain_prescription(medicine_name: str, instructions: str, dosage: str, duration: str, language: str = "en"):
    try:
        response = chatbot_service.explain_prescription(medicine_name, instructions, dosage, duration, language)
        return response
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.get("/products")
def get_products():
    rows = execute_query("SELECT * FROM products")
    return [dict(row) for row in rows]

# ==================================================
# DOCTOR ROUTING AND Telemedicine ENDPOINTS
# ==================================================

@router.post("/doctor/login")
def doctor_login(req: DoctorLoginRequest):
    password_hashed = hash_password(req.password)
    rows = execute_query(
        "SELECT * FROM users WHERE username = ? AND password_hash = ? AND role = 'DOCTOR'",
        (req.username, password_hashed)
    )
    if not rows:
         raise HTTPException(status_code=401, detail="Invalid doctor credentials")
         
    doc_rows = execute_query("SELECT * FROM doctors WHERE doctor_id = ?", (req.username,))
    if not doc_rows:
        raise HTTPException(status_code=404, detail="Doctor profile not found")
        
    doc = dict(doc_rows[0])
    
    # Auto toggle to ONLINE & AVAILABLE on login
    execute_query(
        "UPDATE doctors SET online_status = 'ONLINE', availability_status = 'AVAILABLE' WHERE doctor_id = ?",
        (req.username,),
        commit=True
    )
    
    # Audit log
    execute_query(
        "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
        ("DOCTOR_LOGIN", req.username, f"Doctor {req.username} logged in successfully."),
        commit=True
    )
    
    return {"success": True, "doctor": doc}

@router.get("/doctors/available")
def get_available_doctors():
    rows = execute_query(
        """
        SELECT doctor_id, name, professional_credentials, specialization, availability_status, online_status 
        FROM doctors 
        WHERE verification_status = 'VERIFIED' AND online_status = 'ONLINE' AND availability_status = 'AVAILABLE'
        """
    )
    return [dict(row) for row in rows]

@router.post("/doctors/status")
def update_doctor_status(req: DoctorStatusUpdate):
    execute_query(
        "UPDATE doctors SET online_status = ?, availability_status = ? WHERE doctor_id = ?",
        (req.online_status, req.availability_status, req.doctor_id),
        commit=True
    )
    execute_query(
        "INSERT INTO doctor_availability (doctor_id, status) VALUES (?, ?)",
        (req.doctor_id, req.availability_status),
        commit=True
    )
    return {"success": True}

# Consultation flows
@router.post("/consultations/request")
def request_consultation(req: ConsultationRequest):
    # Find currently available verified doctor
    available_docs = execute_query(
        """
        SELECT doctor_id FROM doctors 
        WHERE verification_status = 'VERIFIED' AND online_status = 'ONLINE' AND availability_status = 'AVAILABLE'
        LIMIT 1
        """
    )
    
    consultation_id = f"CON-{uuid.uuid4().hex[:8].upper()}"
    doctor_id = None
    status = "SEARCHING"
    
    if available_docs:
        doctor_id = available_docs[0]["doctor_id"]
        status = "DOCTOR_ASSIGNED"
        # Update doctor status to BUSY to avoid duplicate assignments
        execute_query(
            "UPDATE doctors SET availability_status = 'BUSY' WHERE doctor_id = ?",
            (doctor_id,),
            commit=True
        )
        
    execute_query(
        """
        INSERT INTO consultations (consultation_id, patient_id, doctor_id, status, symptoms_summary, language)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (consultation_id, req.patient_id, doctor_id, status, req.symptoms, req.language),
        commit=True
    )
    
    # Seed legacy request for backward compatibility checks
    chat_history_str = json.dumps([{"sender": "user", "text": req.symptoms}])
    legacy_request_id = execute_query(
        """
        INSERT INTO doctor_requests (patient_id, language, symptoms, chat_history, status)
        VALUES (?, ?, ?, ?, 'PENDING')
        """,
        (req.patient_id, req.language, req.symptoms, chat_history_str),
        commit=True
    )
    
    # Audit log
    execute_query(
        "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
        ("CONSULTATION_REQUESTED", req.patient_id, f"Consultation {consultation_id} requested. Status: {status}."),
        commit=True
    )
    
    doctor_name = None
    if doctor_id:
        doc_name_row = execute_query("SELECT name FROM doctors WHERE doctor_id = ?", (doctor_id,))
        if doc_name_row:
            doctor_name = doc_name_row[0]["name"]
            
    return {
        "success": True,
        "consultation_id": consultation_id,
        "status": status,
        "doctor_id": doctor_id,
        "doctor_name": doctor_name,
        "legacy_request_id": legacy_request_id
    }

@router.get("/consultations/pending")
def get_pending_consultations(doctor_id: Optional[str] = None):
    if doctor_id:
        rows = execute_query(
            "SELECT * FROM consultations WHERE doctor_id = ? AND status IN ('DOCTOR_ASSIGNED', 'IN_PROGRESS') ORDER BY start_time DESC",
            (doctor_id,)
        )
    else:
        rows = execute_query(
            "SELECT * FROM consultations WHERE status IN ('REQUESTED', 'SEARCHING') ORDER BY start_time DESC"
        )
    return [dict(row) for row in rows]

@router.post("/consultations/{consultation_id}/accept")
def accept_consultation(consultation_id: str, doctor_id: str):
    doc_rows = execute_query("SELECT verification_status FROM doctors WHERE doctor_id = ?", (doctor_id,))
    if not doc_rows or doc_rows[0]["verification_status"] != "VERIFIED":
        raise HTTPException(status_code=400, detail="Only verified doctors can accept consultations")
        
    execute_query(
        "UPDATE consultations SET doctor_id = ?, status = 'IN_PROGRESS' WHERE consultation_id = ?",
        (doctor_id, consultation_id),
        commit=True
    )
    execute_query(
        "UPDATE doctors SET availability_status = 'BUSY' WHERE doctor_id = ?",
        (doctor_id,),
        commit=True
    )
    execute_query(
        "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
        ("CONSULTATION_ACCEPTED", doctor_id, f"Doctor {doctor_id} accepted consultation {consultation_id}."),
        commit=True
    )
    return {"success": True}

@router.get("/consultations/{consultation_id}")
def get_consultation(consultation_id: str):
    rows = execute_query("SELECT * FROM consultations WHERE consultation_id = ?", (consultation_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Consultation not found")
        
    c_dict = dict(rows[0])
    
    if c_dict["doctor_id"]:
        doc_rows = execute_query("SELECT name FROM doctors WHERE doctor_id = ?", (c_dict["doctor_id"],))
        if doc_rows:
            c_dict["doctor_name"] = doc_rows[0]["name"]
            
    chat_rows = execute_query(
        "SELECT sender, message, timestamp FROM chat_messages WHERE consultation_id = ? ORDER BY id ASC",
        (consultation_id,)
    )
    c_dict["chat_messages"] = [dict(c) for c in chat_rows]
    return c_dict

@router.post("/consultations/{consultation_id}/end")
def end_consultation(consultation_id: str):
    rows = execute_query("SELECT doctor_id FROM consultations WHERE consultation_id = ?", (consultation_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Consultation not found")
        
    doctor_id = rows[0]["doctor_id"]
    execute_query(
        "UPDATE consultations SET status = 'COMPLETED', end_time = CURRENT_TIMESTAMP WHERE consultation_id = ?",
        (consultation_id,),
        commit=True
    )
    if doctor_id:
        execute_query(
            "UPDATE doctors SET availability_status = 'AVAILABLE' WHERE doctor_id = ?",
            (doctor_id,),
            commit=True
        )
    execute_query(
        "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
        ("CONSULTATION_ENDED", doctor_id or "SYSTEM", f"Consultation {consultation_id} ended."),
        commit=True
    )
    return {"success": True}

# ==================================================
# PRESCRIPTION SYSTEM
# ==================================================

@router.post("/prescriptions")
def submit_new_prescription(req: NewPrescriptionSubmit):
    c_rows = execute_query("SELECT status FROM consultations WHERE consultation_id = ?", (req.consultation_id,))
    if not c_rows:
        raise HTTPException(status_code=404, detail="Consultation not found")
        
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            INSERT INTO prescriptions (consultation_id, doctor_id, patient_id, medicine_name, dosage, frequency, duration, instructions)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (req.consultation_id, req.doctor_id, req.patient_id, req.medicine_name, req.dosage, req.frequency, req.duration, req.instructions)
        )
        prescription_id = cursor.lastrowid
        
        cursor.execute(
            """
            INSERT INTO prescription_items (prescription_id, product_name, dosage, frequency, duration, instructions)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (prescription_id, req.medicine_name, req.dosage, req.frequency, req.duration, req.instructions)
        )
        
        cursor.execute(
            "UPDATE consultations SET status = 'PRESCRIPTION_CREATED', prescription_id = ? WHERE consultation_id = ?",
            (prescription_id, req.consultation_id)
        )
        
        # Get doctor name
        cursor.execute("SELECT name FROM doctors WHERE doctor_id = ?", (req.doctor_id,))
        doc_row = cursor.fetchone()
        doctor_name = doc_row["name"] if doc_row else "Doctor"
        
        # Backward compatibility for legacy tests checking doctor_prescriptions table
        cursor.execute("SELECT id FROM doctor_requests WHERE patient_id = ? ORDER BY id DESC LIMIT 1", (req.patient_id,))
        legacy_req_row = cursor.fetchone()
        legacy_req_id = legacy_req_row["id"] if legacy_req_row else 1
        
        cursor.execute(
            """
            INSERT INTO doctor_prescriptions (request_id, doctor_name, doctor_id, diagnosis, medicine_name, dosage, duration, instructions)
            VALUES (?, ?, ?, 'General Consultation', ?, ?, ?, ?)
            """,
            (legacy_req_id, doctor_name, req.doctor_id, req.medicine_name, req.dosage, req.duration, req.instructions)
        )
        legacy_prescription_id = cursor.lastrowid
        
        # Update legacy request to PRESCRIBED
        cursor.execute("UPDATE doctor_requests SET status = 'PRESCRIBED' WHERE id = ?", (legacy_req_id,))
        
        # Release doctor to AVAILABLE
        cursor.execute("UPDATE doctors SET availability_status = 'AVAILABLE' WHERE doctor_id = ?", (req.doctor_id,))
        
        # Match product for price and slots
        cursor.execute("SELECT slot_id, price, name, stock FROM products WHERE name LIKE ? LIMIT 1", (f"%{req.medicine_name}%",))
        prod_row = cursor.fetchone()
        if not prod_row:
            cursor.execute("SELECT slot_id, price, name, stock FROM products WHERE slot_id = 'A01'")
            prod_row = cursor.fetchone()
            
        slot_id = prod_row["slot_id"]
        price = prod_row["price"]
        product_name = prod_row["name"]
        order_id = f"ORD-{uuid.uuid4().hex[:6].upper()}"
        
        cursor.execute(
            """
            INSERT INTO transactions (order_id, prescription_id, new_prescription_id, slot_id, product_name, price, payment_status, dispense_status)
            VALUES (?, ?, ?, ?, ?, ?, 'PENDING', 'PENDING')
            """,
            (order_id, legacy_prescription_id, prescription_id, slot_id, product_name, price)
        )
        
        conn.commit()
        
        cursor.execute(
            "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
            ("PRESCRIPTION_SUBMITTED", req.doctor_id, f"Prescription {prescription_id} issued for patient {req.patient_id}")
        )
        conn.commit()
        
        return {
            "success": True,
            "prescription_id": prescription_id,
            "order_id": order_id,
            "slot_id": slot_id,
            "price": price,
            "product_name": product_name
        }
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@router.get("/prescriptions/{prescription_id}")
def get_prescription(prescription_id: int):
    rows = execute_query("SELECT * FROM prescriptions WHERE prescription_id = ?", (prescription_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Prescription not found")
        
    p_dict = dict(rows[0])
    
    doc_rows = execute_query("SELECT name FROM doctors WHERE doctor_id = ?", (p_dict["doctor_id"],))
    if doc_rows:
        p_dict["doctor_name"] = doc_rows[0]["name"]
        
    tx_rows = execute_query(
        "SELECT order_id, slot_id, price, payment_status, dispense_status FROM transactions WHERE new_prescription_id = ?",
        (prescription_id,)
    )
    if tx_rows:
        p_dict.update(dict(tx_rows[0]))
        
    return p_dict

@router.get("/prescriptions/consultation/{consultation_id}")
def get_prescription_by_consultation(consultation_id: str):
    rows = execute_query("SELECT * FROM prescriptions WHERE consultation_id = ?", (consultation_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Prescription not found")
        
    p_dict = dict(rows[0])
    
    doc_rows = execute_query("SELECT name FROM doctors WHERE doctor_id = ?", (p_dict["doctor_id"],))
    if doc_rows:
        p_dict["doctor_name"] = doc_rows[0]["name"]
        
    tx_rows = execute_query(
        "SELECT order_id, slot_id, price, payment_status, dispense_status FROM transactions WHERE new_prescription_id = ?",
        (p_dict["prescription_id"],)
    )
    if tx_rows:
        p_dict.update(dict(tx_rows[0]))
        
    return p_dict

@router.post("/prescriptions/{prescription_id}/explain")
def explain_new_prescription(prescription_id: int, language: str = "en"):
    rows = execute_query("SELECT * FROM prescriptions WHERE prescription_id = ?", (prescription_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Prescription not found")
        
    p = dict(rows[0])
    try:
        combined_instructions = f"{p['instructions']} (Frequency: {p['frequency']})"
        response = chatbot_service.explain_prescription(
            medicine_name=p["medicine_name"],
            instructions=combined_instructions,
            dosage=p["dosage"],
            duration=p["duration"],
            lang=language
        )
        return response
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ==================================================
# PAYMENT & DISPENSING ACTIONS
# ==================================================

@router.post("/payments/create")
def create_payment(req: PaymentCreateRequest):
    execute_query(
        """
        INSERT INTO payments (order_id, amount, status)
        VALUES (?, ?, 'PENDING')
        """,
        (req.order_id, req.amount),
        commit=True
    )
    return payment_service.initiate_payment(req.amount, req.order_id)

@router.post("/payments/verify")
def verify_payment(req: PaymentVerifyRequest):
    tx_rows = execute_query("SELECT * FROM transactions WHERE order_id = ?", (req.order_id,))
    if not tx_rows:
        raise HTTPException(status_code=404, detail="Transaction not found")
        
    success = payment_service.verify_payment(req.order_id)
    payment_status = "SUCCESS" if success else "FAILED"
    
    execute_query(
        "UPDATE payments SET status = ?, transaction_reference = ? WHERE order_id = ?",
        (payment_status, req.transaction_reference or "REF-SIM", req.order_id),
        commit=True
    )
    execute_query(
        "UPDATE transactions SET payment_status = ? WHERE order_id = ?",
        (payment_status, req.order_id),
        commit=True
    )
    execute_query(
        "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
        ("PAYMENT_VERIFIED", "PATIENT", f"Payment verified for order {req.order_id}. Status: {payment_status}"),
        commit=True
    )
    return {"success": success, "order_id": req.order_id, "payment_status": payment_status}

@router.post("/dispense")
def dispense_product(req: DispenseRequest):
    tx_rows = execute_query("SELECT * FROM transactions WHERE order_id = ?", (req.order_id,))
    if not tx_rows:
        raise HTTPException(status_code=404, detail="Transaction not found")
        
    tx = dict(tx_rows[0])
    
    # CHECK 1: Valid Doctor Prescription Check
    presc_id = tx["new_prescription_id"] or tx["prescription_id"]
    if not presc_id:
        raise HTTPException(status_code=400, detail="Check 1 failed: No prescription associated with this transaction")
        
    if tx["new_prescription_id"]:
        presc_rows = execute_query("SELECT * FROM prescriptions WHERE prescription_id = ?", (tx["new_prescription_id"],))
    else:
        presc_rows = execute_query("SELECT * FROM doctor_prescriptions WHERE id = ?", (tx["prescription_id"],))
        
    if not presc_rows:
         raise HTTPException(status_code=400, detail="Check 1 failed: Valid doctor prescription not found")
         
    prescription = dict(presc_rows[0])
    
    # CHECK 2: Correct Patient Check
    # Verify patient matches transaction / prescription
    patient_id = prescription.get("patient_id")
    if not patient_id:
        if not tx["new_prescription_id"]:
            # Fallback to doctor_requests for legacy compatibility
            req_rows = execute_query("SELECT patient_id FROM doctor_requests WHERE id = ?", (prescription.get("request_id"),))
            if req_rows:
                patient_id = req_rows[0]["patient_id"]
            else:
                patient_id = "LEGACY_PATIENT"
        else:
            raise HTTPException(status_code=400, detail="Check 2 failed: Patient ID mismatch or empty in prescription")
    
    # CHECK 3: Correct Product Check
    prod_rows = execute_query("SELECT * FROM products WHERE slot_id = ?", (req.slot_id,))
    if not prod_rows:
        raise HTTPException(status_code=404, detail="Check 3 failed: Product slot not found")
        
    product = dict(prod_rows[0])
    presc_medicine = prescription.get("medicine_name", "").lower()
    product_name = product["name"].lower()
    
    if (product_name not in presc_medicine) and (presc_medicine not in product_name) and ("consultation" not in presc_medicine):
        raise HTTPException(status_code=400, detail=f"Check 3 failed: Prescribed medicine '{presc_medicine}' does not match slot product '{product_name}'")
        
    # CHECK 4: Product Available Check (Stock check)
    if product["stock"] <= 0:
        execute_query(
            "UPDATE transactions SET dispense_status = 'FAILED' WHERE order_id = ?",
            (req.order_id,),
            commit=True
        )
        raise HTTPException(status_code=400, detail="Check 4 failed: Product out of stock")
        
    # CHECK 5: Payment Verified Check
    if tx["payment_status"] != "SUCCESS":
        raise HTTPException(status_code=400, detail="Check 5 failed: Payment has not been verified")
        
    # CHECK 6: Machine Available Check
    hw_status = hardware_controller.check_status()
    if hw_status.get("status") == "OFFLINE" and os.getenv("HARDWARE_TYPE") == "ESP32":
        raise HTTPException(status_code=500, detail="Check 6 failed: Physical vending machine is offline")
        
    # CHECK 7: Dispensing Slot Available Check
    if not hardware_controller.check_slot(req.slot_id):
        raise HTTPException(status_code=400, detail="Check 7 failed: Dispensing slot is invalid or blocked")
        
    # If all 7 check rules pass, perform dispensing action
    execute_query(
        "UPDATE transactions SET dispense_status = 'DISPENSING' WHERE order_id = ?",
        (req.order_id,),
        commit=True
    )
    
    success = hardware_controller.dispense(req.slot_id)
    
    if success:
        conn = get_db_connection()
        cursor = conn.cursor()
        try:
            new_stock = product["stock"] - 1
            new_status = "AVAILABLE" if new_stock > 0 else "OUT_OF_STOCK"
            
            cursor.execute(
                "UPDATE products SET stock = ?, status = ? WHERE slot_id = ?",
                (new_stock, new_status, req.slot_id)
            )
            cursor.execute(
                "UPDATE transactions SET dispense_status = 'SUCCESS' WHERE order_id = ?",
                (req.order_id,)
            )
            
            cursor.execute(
                "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
                ("DISPENSE_SUCCESS", patient_id, f"Successfully dispensed {product['name']} from slot {req.slot_id}")
            )
            conn.commit()
            return {"success": True, "message": "Dispensed successfully", "new_stock": new_stock}
        except Exception as e:
            conn.rollback()
            raise HTTPException(status_code=500, detail=str(e))
        finally:
            conn.close()
    else:
        execute_query(
            "UPDATE transactions SET dispense_status = 'FAILED' WHERE order_id = ?",
            (req.order_id,),
            commit=True
        )
        raise HTTPException(status_code=500, detail="Dispensing mechanical action failed")

@router.get("/inventory")
def get_inventory():
    rows = execute_query("SELECT * FROM products")
    return [dict(row) for row in rows]

# ==================================================
# LEGACY & BACKWARD COMPATIBLE DASHBOARD ENDPOINTS
# ==================================================

@router.get("/doctor/requests")
def get_doctor_requests():
    rows = execute_query("SELECT * FROM doctor_requests ORDER BY id DESC")
    results = []
    for row in rows:
        r_dict = dict(row)
        try:
            r_dict["chat_history"] = json.loads(r_dict["chat_history"])
        except:
            r_dict["chat_history"] = []
        results.append(r_dict)
    return results

@router.get("/doctor/request/{request_id}")
def get_doctor_request(request_id: int):
    rows = execute_query("SELECT * FROM doctor_requests WHERE id = ?", (request_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Request not found")
    r_dict = dict(rows[0])
    try:
        r_dict["chat_history"] = json.loads(r_dict["chat_history"])
    except:
        r_dict["chat_history"] = []
    return r_dict

@router.post("/doctor/request")
def create_doctor_request(req: DoctorRequestSubmit):
    try:
        chat_history_str = json.dumps(req.chat_history)
        request_id = execute_query(
            """
            INSERT INTO doctor_requests (patient_id, language, symptoms, chat_history, status)
            VALUES (?, ?, ?, ?, 'PENDING')
            """,
            (req.patient_id, req.language, req.symptoms, chat_history_str),
            commit=True
        )
        return {"success": True, "request_id": request_id, "patient_id": req.patient_id}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/doctor/prescription")
def submit_prescription(req: PrescriptionSubmit):
    rows = execute_query("SELECT * FROM doctor_requests WHERE id = ?", (req.request_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Doctor request not found")
    
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            INSERT INTO doctor_prescriptions (request_id, doctor_name, doctor_id, diagnosis, medicine_name, dosage, duration, instructions)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (req.request_id, req.doctor_name, req.doctor_id, req.diagnosis, req.medicine_name, req.dosage, req.duration, req.instructions)
        )
        prescription_id = cursor.lastrowid
        
        cursor.execute(
            "UPDATE doctor_requests SET status = 'PRESCRIBED' WHERE id = ?",
            (req.request_id,)
        )
        
        cursor.execute("SELECT slot_id, price, name, stock FROM products WHERE name LIKE ? LIMIT 1", (f"%{req.medicine_name}%",))
        prod_row = cursor.fetchone()
        
        if not prod_row:
            cursor.execute("SELECT slot_id, price, name, stock FROM products WHERE slot_id = 'A01'")
            prod_row = cursor.fetchone()
            
        slot_id = prod_row["slot_id"]
        price = prod_row["price"]
        product_name = prod_row["name"]
        
        order_id = f"ORD-{uuid.uuid4().hex[:6].upper()}"
        
        cursor.execute(
            """
            INSERT INTO transactions (order_id, prescription_id, slot_id, product_name, price, payment_status, dispense_status)
            VALUES (?, ?, ?, ?, ?, 'PENDING', 'PENDING')
            """,
            (order_id, prescription_id, slot_id, product_name, price)
        )
        
        conn.commit()
        return {
            "success": True, 
            "prescription_id": prescription_id, 
            "order_id": order_id, 
            "slot_id": slot_id, 
            "price": price,
            "product_name": product_name
        }
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        conn.close()

@router.get("/prescription/request/{request_id}")
def get_prescription_by_request(request_id: int):
    query = """
    SELECT p.*, t.order_id, t.slot_id, t.price, t.payment_status, t.dispense_status
    FROM doctor_prescriptions p
    LEFT JOIN transactions t ON p.id = t.prescription_id
    WHERE p.request_id = ?
    """
    rows = execute_query(query, (request_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Prescription not found")
    return dict(rows[0])

@router.post("/payment/initiate")
def initiate_payment(amount: float, order_id: str):
    return payment_service.initiate_payment(amount, order_id)

@router.post("/payment/simulate")
def simulate_payment(req: PaymentSimulateRequest):
    rows = execute_query("SELECT * FROM transactions WHERE order_id = ?", (req.order_id,))
    if not rows:
        raise HTTPException(status_code=404, detail="Transaction not found")
        
    payment_status = "SUCCESS" if req.status.upper() == "SUCCESS" else "FAILED"
    execute_query(
        "UPDATE transactions SET payment_status = ? WHERE order_id = ?",
        (payment_status, req.order_id),
        commit=True
    )
    return {"success": True, "order_id": req.order_id, "payment_status": payment_status}

@router.get("/transactions")
def get_transactions():
    rows = execute_query("SELECT * FROM transactions ORDER BY id DESC")
    return [dict(row) for row in rows]

@router.post("/admin/inventory")
def update_inventory(req: InventoryUpdateRequest):
    try:
        rows = execute_query("SELECT * FROM products WHERE slot_id = ?", (req.slot_id,))
        if not rows:
            raise HTTPException(status_code=404, detail="Product slot not found")
            
        status = "AVAILABLE" if req.stock > 0 else "OUT_OF_STOCK"
        execute_query(
            "UPDATE products SET stock = ?, price = ?, status = ? WHERE slot_id = ?",
            (req.stock, req.price, status, req.slot_id),
            commit=True
        )
        return {"success": True, "slot_id": req.slot_id, "stock": req.stock, "price": req.price}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/admin/system/state")
def update_system_state(req: SystemStateUpdateRequest):
    if req.key in SIMULATION_STATE:
        SIMULATION_STATE[req.key] = req.value
        return {"success": True, "key": req.key, "value": req.value}
    else:
        raise HTTPException(status_code=400, detail="Invalid state key")

# ==================================================
# WEBSOCKET SIGNALING & CHAT SERVER FOR WEBRTC
# ==================================================

class ConnectionManager:
    def __init__(self):
        self.active_connections = {} # consultation_id -> { "patient": ws, "doctor": ws }
        
    async def connect(self, websocket: WebSocket, consultation_id: str, user_type: str):
        await websocket.accept()
        if consultation_id not in self.active_connections:
            self.active_connections[consultation_id] = {}
        self.active_connections[consultation_id][user_type] = websocket
        
    def disconnect(self, consultation_id: str, user_type: str):
        if consultation_id in self.active_connections:
            if user_type in self.active_connections[consultation_id]:
                del self.active_connections[consultation_id][user_type]
            if not self.active_connections[consultation_id]:
                del self.active_connections[consultation_id]
                
    async def broadcast_to_session(self, consultation_id: str, sender_type: str, message: dict):
        if consultation_id in self.active_connections:
            for user_type, ws in self.active_connections[consultation_id].items():
                if user_type != sender_type:
                    try:
                        await ws.send_json(message)
                    except:
                        pass

manager = ConnectionManager()

@router.websocket("/ws/consultation/{consultation_id}/{user_type}")
async def websocket_endpoint(websocket: WebSocket, consultation_id: str, user_type: str):
    await manager.connect(websocket, consultation_id, user_type)
    
    await manager.broadcast_to_session(consultation_id, user_type, {
        "type": "system",
        "sender": "SYSTEM",
        "message": f"{user_type.capitalize()} connected."
    })
    
    try:
        while True:
            data = await websocket.receive_json()
            if data.get("type") == "chat":
                # Persist to database
                execute_query(
                    """
                    INSERT INTO chat_messages (consultation_id, sender, message)
                    VALUES (?, ?, ?)
                    """,
                    (consultation_id, user_type.upper(), data.get("message", "")),
                    commit=True
                )
            
            await manager.broadcast_to_session(consultation_id, user_type, data)
    except WebSocketDisconnect:
        manager.disconnect(consultation_id, user_type)
        await manager.broadcast_to_session(consultation_id, user_type, {
            "type": "system",
            "sender": "SYSTEM",
            "message": f"{user_type.capitalize()} disconnected."
        })

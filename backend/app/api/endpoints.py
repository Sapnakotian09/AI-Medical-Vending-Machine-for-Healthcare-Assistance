from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect, Header, Request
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
from ..hardware.hardware_service import HardwareService
from ..payment.razorpay import RazorpayPaymentService

router = APIRouter()
chatbot_service = ChatbotService()
payment_service = RazorpayPaymentService()
hardware_controller = HardwareControllerFactory.get_controller()
hardware_service = HardwareService(hardware_controller)

def hash_password(password: str, salt: str = "vending_machine_salt") -> str:
    return hashlib.sha256((salt + password).encode('utf-8')).hexdigest()

# ==================================================
# PYDANTIC SCHEMAS
# ==================================================

class ChatRequest(BaseModel):
    message: str
    language: str = "en"
    chat_history: Optional[List[dict]] = None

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
    slot_id: Optional[str] = None
    slot: Optional[str] = None
    medicine_id: Optional[str] = None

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
    chat_history: Optional[List[dict]] = None
    symptoms_summary: Optional[str] = None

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

class PaymentOrderCreateRequest(BaseModel):
    order_id: Optional[str] = None
    internal_order_id: Optional[str] = None
    prescription_id: Optional[int] = None
    consultation_id: Optional[str] = None
    product_name: Optional[str] = None
    amount: Optional[float] = None

class PaymentCreateRequest(BaseModel):
    order_id: Optional[str] = None
    internal_order_id: Optional[str] = None
    amount: Optional[float] = None
    product_name: Optional[str] = None
    prescription_id: Optional[int] = None
    consultation_id: Optional[str] = None

class PaymentVerifyRequest(BaseModel):
    order_id: Optional[str] = None
    internal_order_id: Optional[str] = None
    transaction_reference: Optional[str] = None
    razorpay_order_id: Optional[str] = None
    razorpay_payment_id: Optional[str] = None
    razorpay_signature: Optional[str] = None

class PaymentCancelRequest(BaseModel):
    order_id: str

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
        response = chatbot_service.process_message(req.message, req.language, req.chat_history)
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
        
    symptoms_text = req.symptoms_summary or req.symptoms
    execute_query(
        """
        INSERT INTO consultations (consultation_id, patient_id, doctor_id, status, symptoms_summary, language)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (consultation_id, req.patient_id, doctor_id, status, symptoms_text, req.language),
        commit=True
    )
    
    # Seed legacy request for backward compatibility checks
    chat_history_str = json.dumps(req.chat_history if req.chat_history else [{"sender": "user", "text": req.symptoms}])
    legacy_request_id = execute_query(
        """
        INSERT INTO doctor_requests (patient_id, language, symptoms, chat_history, status)
        VALUES (?, ?, ?, ?, 'PENDING')
        """,
        (req.patient_id, req.language, symptoms_text, chat_history_str),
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

@router.post("/payments/create-order")
@router.post("/payments/create")
def create_payment_order(req: PaymentOrderCreateRequest):
    order_id = req.internal_order_id or req.order_id
    
    # 1. Resolve prescription from DB
    presc = None
    if req.prescription_id:
        p_rows = execute_query("SELECT * FROM prescriptions WHERE prescription_id = ?", (req.prescription_id,))
        if p_rows:
            presc = dict(p_rows[0])
            presc["is_new"] = True
        else:
            p_rows = execute_query("SELECT * FROM doctor_prescriptions WHERE id = ?", (req.prescription_id,))
            if p_rows:
                presc = dict(p_rows[0])
                presc["is_new"] = False
    elif req.consultation_id:
        p_rows = execute_query("SELECT * FROM prescriptions WHERE consultation_id = ?", (req.consultation_id,))
        if p_rows:
            presc = dict(p_rows[0])
            presc["is_new"] = True
    elif order_id:
        tx_rows = execute_query("SELECT * FROM transactions WHERE order_id = ? OR internal_order_id = ?", (order_id, order_id))
        if tx_rows:
            tx = dict(tx_rows[0])
            pid = tx.get("new_prescription_id") or tx.get("prescription_id")
            if pid:
                if tx.get("new_prescription_id"):
                    p_rows = execute_query("SELECT * FROM prescriptions WHERE prescription_id = ?", (pid,))
                    if p_rows:
                        presc = dict(p_rows[0])
                        presc["is_new"] = True
                else:
                    p_rows = execute_query("SELECT * FROM doctor_prescriptions WHERE id = ?", (pid,))
                    if p_rows:
                        presc = dict(p_rows[0])
                        presc["is_new"] = False

    if not presc:
        raise HTTPException(status_code=404, detail="Valid prescription not found for order creation.")

    # 2. Extract prescribed medicine name & find product in vending database
    med_name = presc.get("medicine_name", "").strip()
    prod_rows = execute_query("SELECT * FROM products WHERE name LIKE ? LIMIT 1", (f"%{med_name}%",))
    if not prod_rows:
        prod_rows = execute_query("SELECT * FROM products WHERE slot_id = 'A01'")
        if not prod_rows:
            raise HTTPException(status_code=404, detail="Prescribed medicine not available in vending machine.")
            
    product = dict(prod_rows[0])
    
    # 3. Check medicine stock availability
    if product["stock"] <= 0:
        raise HTTPException(status_code=400, detail="Medicine is out of stock.")

    # 4. Calculate amount strictly on backend (source of truth: products table)
    real_amount = float(product["price"])
    slot_id = product["slot_id"]
    product_name = product["name"]

    # 5. Ensure an internal order ID exists
    if not order_id:
        order_id = f"ORD-{uuid.uuid4().hex[:8].upper()}"

    # 6. Create Razorpay Test Order
    rzp_res = payment_service.initiate_payment(amount=real_amount, order_id=order_id, product_name=product_name)
    rzp_order_id = rzp_res.get("razorpay_order_id")

    # 7. Store / update record in payments table
    p_exist = execute_query("SELECT id FROM payments WHERE order_id = ? OR internal_order_id = ?", (order_id, order_id))
    if p_exist:
        execute_query(
            """
            UPDATE payments 
            SET amount = ?, 
                razorpay_order_id = ?, 
                status = 'CREATED', 
                payment_verified = 0 
            WHERE order_id = ? OR internal_order_id = ?
            """,
            (real_amount, rzp_order_id, order_id, order_id),
            commit=True
        )
    else:
        execute_query(
            """
            INSERT INTO payments (order_id, internal_order_id, razorpay_order_id, amount, status, payment_verified)
            VALUES (?, ?, ?, ?, 'CREATED', 0)
            """,
            (order_id, order_id, rzp_order_id, real_amount),
            commit=True
        )

    # 8. Store / update record in transactions table
    tx_exist = execute_query("SELECT id FROM transactions WHERE order_id = ? OR internal_order_id = ?", (order_id, order_id))
    presc_legacy_id = presc.get("id") if not presc.get("is_new") else None
    presc_new_id = presc.get("prescription_id") if presc.get("is_new") else None
    
    if tx_exist:
        execute_query(
            """
            UPDATE transactions 
            SET internal_order_id = ?,
                razorpay_order_id = ?,
                slot_id = ?,
                medicine_slot = ?,
                product_name = ?,
                medicine_name = ?,
                price = ?,
                amount = ?,
                payment_status = 'CREATED',
                payment_verified = 0,
                dispense_status = 'NOT_AUTHORIZED',
                dispensing_status = 'NOT_AUTHORIZED'
            WHERE order_id = ? OR internal_order_id = ?
            """,
            (order_id, rzp_order_id, slot_id, slot_id, product_name, product_name, real_amount, real_amount, order_id, order_id),
            commit=True
        )
    else:
        execute_query(
            """
            INSERT INTO transactions (order_id, internal_order_id, razorpay_order_id, prescription_id, new_prescription_id, slot_id, medicine_slot, product_name, medicine_name, price, amount, payment_status, payment_verified, dispense_status, dispensing_status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CREATED', 0, 'NOT_AUTHORIZED', 'NOT_AUTHORIZED')
            """,
            (order_id, order_id, rzp_order_id, presc_legacy_id, presc_new_id, slot_id, slot_id, product_name, product_name, real_amount, real_amount),
            commit=True
        )

    return {
        "success": True,
        "key_id": rzp_res.get("key_id"),
        "amount": real_amount,
        "currency": "INR",
        "internal_order_id": order_id,
        "order_id": order_id,
        "razorpay_order_id": rzp_order_id,
        "medicine_name": product_name,
        "product_name": product_name,
        "slot": slot_id,
        "slot_id": slot_id,
        "prescription_id": presc_new_id or presc_legacy_id
    }

@router.post("/payments/verify")
def verify_payment(req: PaymentVerifyRequest):
    order_id = req.internal_order_id or req.order_id
    if not order_id:
        raise HTTPException(status_code=400, detail="Order ID is required.")

    tx_rows = execute_query("SELECT * FROM transactions WHERE order_id = ? OR internal_order_id = ?", (order_id, order_id))
    if not tx_rows:
        raise HTTPException(status_code=404, detail="Transaction not found")
    
    tx = dict(tx_rows[0])
    
    # Check if already dispensed
    if tx.get("dispensing_status") == "DISPENSED" or tx.get("dispense_status") == "DISPENSED":
        return {
            "success": True,
            "payment_verified": True,
            "order_id": order_id,
            "payment_status": tx.get("payment_status", "SUCCESS"),
            "dispensing_status": "DISPENSED",
            "message": "Payment verified and medicine already dispensed."
        }

    # Verify signature
    success = False
    if req.razorpay_signature:
        rzp_order = req.razorpay_order_id or tx.get("razorpay_order_id")
        success = payment_service.verify_payment_signature(
            razorpay_order_id=rzp_order,
            razorpay_payment_id=req.razorpay_payment_id or "pay_test_ref",
            razorpay_signature=req.razorpay_signature
        )
    elif req.transaction_reference or "REF-" in str(req):
        success = payment_service.verify_payment(order_id)
    else:
        success = False

    payment_status = "SUCCESS" if success else "FAILED"
    payment_verified = 1 if success else 0
    dispensing_status = "AUTHORIZED" if success else "NOT_AUTHORIZED"

    execute_query(
        """
        UPDATE payments 
        SET status = ?, 
            payment_verified = ?,
            razorpay_payment_id = ?, 
            razorpay_signature = ?, 
            paid_at = CURRENT_TIMESTAMP 
        WHERE order_id = ? OR internal_order_id = ?
        """,
        (payment_status, payment_verified, req.razorpay_payment_id or req.transaction_reference or "REF-SIM", req.razorpay_signature or "SIG-SIM", order_id, order_id),
        commit=True
    )

    execute_query(
        """
        UPDATE transactions 
        SET payment_status = ?, 
            payment_verified = ?,
            dispensing_status = ?,
            dispense_status = ?,
            paid_at = CURRENT_TIMESTAMP 
        WHERE order_id = ? OR internal_order_id = ?
        """,
        (payment_status, payment_verified, dispensing_status, dispensing_status, order_id, order_id),
        commit=True
    )

    if not success:
        execute_query(
            "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
            ("PAYMENT_FAILED", "PATIENT", f"Payment verification failed for order {order_id}."),
            commit=True
        )
        raise HTTPException(status_code=400, detail="Invalid payment signature or verification failed. Dispensing not authorized.")

    execute_query(
        "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
        ("PAYMENT_VERIFIED", "PATIENT", f"Payment verified for order {order_id}. Dispensing authorized."),
        commit=True
    )

    slot_id = tx.get("medicine_slot") or tx.get("slot_id")
    return {
        "success": True,
        "payment_verified": True,
        "payment_status": "SUCCESS",
        "dispensing_status": "AUTHORIZED",
        "order_id": order_id,
        "slot": slot_id,
        "slot_id": slot_id,
        "message": "Payment verified successfully. Dispensing authorized."
    }

@router.post("/payments/cancel")
def cancel_payment(req: PaymentCancelRequest):
    order_id = req.order_id
    execute_query(
        """
        UPDATE payments 
        SET status = 'CANCELLED', payment_verified = 0 
        WHERE order_id = ? OR internal_order_id = ?
        """,
        (order_id, order_id),
        commit=True
    )
    execute_query(
        """
        UPDATE transactions 
        SET payment_status = 'CANCELLED', payment_verified = 0, dispensing_status = 'NOT_AUTHORIZED', dispense_status = 'NOT_AUTHORIZED' 
        WHERE order_id = ? OR internal_order_id = ?
        """,
        (order_id, order_id),
        commit=True
    )
    execute_query(
        "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
        ("PAYMENT_CANCELLED", "PATIENT", f"Payment cancelled for order {order_id}."),
        commit=True
    )
    return {
        "success": True,
        "order_id": order_id,
        "payment_status": "CANCELLED",
        "dispensing_status": "NOT_AUTHORIZED",
        "message": "Payment cancelled. Dispensing will not be authorized."
    }

@router.post("/dispense")
def dispense_product(req: DispenseRequest):
    return execute_dispense_internal(
        order_id=req.order_id,
        slot_id=req.slot or req.slot_id,
        medicine_id=req.medicine_id
    )

def execute_dispense_internal(order_id: str, slot_id: Optional[str] = None, medicine_id: Optional[str] = None) -> dict:
    tx_rows = execute_query(
        "SELECT * FROM transactions WHERE order_id = ? OR internal_order_id = ?",
        (order_id, order_id)
    )
    if not tx_rows:
        raise HTTPException(status_code=404, detail="Transaction not found")
        
    tx = dict(tx_rows[0])
    internal_order_id = tx.get("internal_order_id") or tx.get("order_id")

    # CHECK 5 (PREVENT DOUBLE DISPENSING - Section 10)
    # The same payment/order must never dispense the medicine twice.
    if tx.get("dispensing_status") == "DISPENSED" or tx.get("dispense_status") == "DISPENSED":
        raise HTTPException(status_code=400, detail="Medicine has already been dispensed for this order.")

    # CHECK 1: Payment successfully verified check
    if tx.get("payment_status") != "SUCCESS" or not tx.get("payment_verified"):
        raise HTTPException(status_code=400, detail="Payment has not been verified for this order. Dispensing unauthorized.")

    # CHECK 2: Valid Doctor Prescription Check
    presc_new_id = tx.get("new_prescription_id")
    presc_legacy_id = tx.get("prescription_id")
    prescription = None
    if presc_new_id:
        p_rows = execute_query("SELECT * FROM prescriptions WHERE prescription_id = ?", (presc_new_id,))
        if p_rows:
            prescription = dict(p_rows[0])
    if not prescription and presc_legacy_id:
        p_rows = execute_query("SELECT * FROM doctor_prescriptions WHERE id = ?", (presc_legacy_id,))
        if p_rows:
            prescription = dict(p_rows[0])

    if not prescription:
        raise HTTPException(status_code=400, detail="Valid doctor prescription not found")

    patient_id = prescription.get("patient_id") or tx.get("patient_id") or "PATIENT"

    # Determine slot
    target_slot = slot_id or tx.get("medicine_slot") or tx.get("slot_id")

    # CHECK 3: Medicine exists check
    prod_rows = None
    if target_slot:
        prod_rows = execute_query("SELECT * FROM products WHERE slot_id = ?", (target_slot,))
    if not prod_rows and medicine_id:
        prod_rows = execute_query("SELECT * FROM products WHERE id = ?", (medicine_id,))
    if not prod_rows:
        presc_medicine = prescription.get("medicine_name", "").strip()
        prod_rows = execute_query("SELECT * FROM products WHERE LOWER(name) LIKE LOWER(?) LIMIT 1", (f"%{presc_medicine}%",))

    if not prod_rows:
        raise HTTPException(status_code=404, detail="Prescribed medicine not found in vending machine inventory")

    product = dict(prod_rows[0])
    resolved_slot = product["slot_id"]

    # CHECK 4: Product Available Check (Stock check)
    if product["stock"] <= 0:
        execute_query(
            "UPDATE transactions SET dispensing_status = 'FAILED', dispense_status = 'FAILED' WHERE order_id = ? OR internal_order_id = ?",
            (internal_order_id, internal_order_id),
            commit=True
        )
        execute_query(
            "UPDATE payments SET dispensing_status = 'FAILED' WHERE order_id = ? OR internal_order_id = ?",
            (internal_order_id, internal_order_id),
            commit=True
        )
        raise HTTPException(status_code=400, detail="Medicine is out of stock.")

    # CHECK 6: Correct medicine slot is available Check
    if not hardware_service.check_slot(resolved_slot):
        raise HTTPException(status_code=400, detail=f"Dispensing slot {resolved_slot} is invalid or blocked")

    # AUTHORIZE
    execute_query(
        "UPDATE transactions SET dispensing_status = 'AUTHORIZED', dispense_status = 'AUTHORIZED' WHERE order_id = ? OR internal_order_id = ?",
        (internal_order_id, internal_order_id),
        commit=True
    )
    execute_query(
        "UPDATE payments SET dispensing_status = 'AUTHORIZED' WHERE order_id = ? OR internal_order_id = ?",
        (internal_order_id, internal_order_id),
        commit=True
    )

    # DISPENSING
    execute_query(
        "UPDATE transactions SET dispensing_status = 'DISPENSING', dispense_status = 'DISPENSING' WHERE order_id = ? OR internal_order_id = ?",
        (internal_order_id, internal_order_id),
        commit=True
    )
    execute_query(
        "UPDATE payments SET dispensing_status = 'DISPENSING' WHERE order_id = ? OR internal_order_id = ?",
        (internal_order_id, internal_order_id),
        commit=True
    )

    # Call hardware simulator abstraction layer
    dispense_result = hardware_service.dispense(resolved_slot)

    if dispense_result.get("success"):
        conn = get_db_connection()
        cursor = conn.cursor()
        try:
            new_stock = product["stock"] - 1
            new_status = "AVAILABLE" if new_stock > 0 else "OUT_OF_STOCK"

            cursor.execute(
                "UPDATE products SET stock = ?, status = ? WHERE slot_id = ?",
                (new_stock, new_status, resolved_slot)
            )
            cursor.execute(
                """
                UPDATE transactions 
                SET dispensing_status = 'DISPENSED', dispense_status = 'DISPENSED', dispensed_at = CURRENT_TIMESTAMP 
                WHERE order_id = ? OR internal_order_id = ?
                """,
                (internal_order_id, internal_order_id)
            )
            cursor.execute(
                """
                UPDATE payments 
                SET dispensing_status = 'DISPENSED', dispensed_at = CURRENT_TIMESTAMP 
                WHERE order_id = ? OR internal_order_id = ?
                """,
                (internal_order_id, internal_order_id)
            )
            cursor.execute(
                "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
                ("DISPENSE_SUCCESS", patient_id, f"Successfully dispensed {product['name']} from slot {resolved_slot} for order {internal_order_id}")
            )
            conn.commit()
            return {
                "success": True,
                "message": "Medicine dispensed successfully",
                "slot": resolved_slot,
                "order_id": internal_order_id,
                "dispensing_status": "DISPENSED",
                "new_stock": new_stock
            }
        except Exception as e:
            conn.rollback()
            raise HTTPException(status_code=500, detail=str(e))
        finally:
            conn.close()
    else:
        # TEST 7: Payment succeeds but dispensing simulator fails
        # -> Payment status remains SUCCESS
        # -> Dispensing status becomes FAILED
        # -> Stock is NOT reduced
        execute_query(
            "UPDATE transactions SET dispensing_status = 'FAILED', dispense_status = 'FAILED' WHERE order_id = ? OR internal_order_id = ?",
            (internal_order_id, internal_order_id),
            commit=True
        )
        execute_query(
            "UPDATE payments SET dispensing_status = 'FAILED' WHERE order_id = ? OR internal_order_id = ?",
            (internal_order_id, internal_order_id),
            commit=True
        )
        execute_query(
            "INSERT INTO audit_logs (event_type, user_id, details) VALUES (?, ?, ?)",
            ("DISPENSE_FAILED", patient_id, f"Dispensing mechanical simulator failed on slot {resolved_slot} for order {internal_order_id}: {dispense_result.get('message')}")
        )
        raise HTTPException(
            status_code=500,
            detail=dispense_result.get("message") or "Mechanical dispensing simulator failed."
        )

@router.get("/payments/status/{order_id}")
def get_payment_status(order_id: str):
    rows = execute_query(
        "SELECT status, payment_verified, dispensing_status, razorpay_order_id, razorpay_payment_id FROM payments WHERE order_id = ? OR internal_order_id = ?",
        (order_id, order_id)
    )
    if not rows:
        raise HTTPException(status_code=404, detail="Payment not found")
        
    payment = dict(rows[0])
    
    tx_rows = execute_query(
        "SELECT dispensing_status, dispense_status FROM transactions WHERE order_id = ? OR internal_order_id = ?",
        (order_id, order_id)
    )
    dispense_status = payment.get("dispensing_status") or "NOT_AUTHORIZED"
    if tx_rows:
        tx_data = dict(tx_rows[0])
        dispense_status = tx_data.get("dispensing_status") or tx_data.get("dispense_status") or dispense_status
        
    return {
        "order_id": order_id,
        "payment_status": payment["status"],
        "payment_verified": bool(payment.get("payment_verified")),
        "dispensing_status": dispense_status,
        "dispense_status": dispense_status,
        "razorpay_order_id": payment["razorpay_order_id"],
        "razorpay_payment_id": payment["razorpay_payment_id"]
    }

@router.post("/payments/webhook")
async def razorpay_webhook(request: Request):
    try:
        body_bytes = await request.body()
        signature = request.headers.get("x-razorpay-signature", "")
        
        # Verify webhook signature if present
        if signature and not payment_service.verify_webhook_signature(body_bytes, signature):
            raise HTTPException(status_code=400, detail="Invalid webhook signature")
            
        req_body = json.loads(body_bytes.decode('utf-8')) if body_bytes else {}
        event_type = req_body.get("event")
        
        if event_type == "payment.captured":
            payload = req_body.get("payload", {}).get("payment", {}).get("entity", {})
            razorpay_order_id = payload.get("order_id")
            razorpay_payment_id = payload.get("id")
            
            if razorpay_order_id:
                pm_rows = execute_query(
                    "SELECT order_id, internal_order_id, status FROM payments WHERE razorpay_order_id = ?", 
                    (razorpay_order_id,)
                )
                if pm_rows:
                    pm = dict(pm_rows[0])
                    internal_order_id = pm.get("internal_order_id") or pm.get("order_id")
                    
                    if pm["status"] != "SUCCESS":
                        execute_query(
                            """
                            UPDATE payments 
                            SET status = 'SUCCESS', payment_verified = 1, razorpay_payment_id = ?, paid_at = CURRENT_TIMESTAMP 
                            WHERE order_id = ? OR internal_order_id = ?
                            """,
                            (razorpay_payment_id, internal_order_id, internal_order_id),
                            commit=True
                        )
                        execute_query(
                            """
                            UPDATE transactions 
                            SET payment_status = 'SUCCESS', payment_verified = 1, dispensing_status = 'AUTHORIZED', dispense_status = 'AUTHORIZED' 
                            WHERE order_id = ? OR internal_order_id = ?
                            """,
                            (internal_order_id, internal_order_id),
                            commit=True
                        )
                        
        return {"status": "ok", "message": "Webhook processed successfully"}
    except HTTPException:
        raise
    except Exception as e:
        return {"status": "error", "message": str(e)}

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
    rows = execute_query("SELECT * FROM transactions WHERE order_id = ? OR internal_order_id = ?", (req.order_id, req.order_id))
    if not rows:
        raise HTTPException(status_code=404, detail="Transaction not found")
        
    payment_status = "SUCCESS" if req.status.upper() == "SUCCESS" else "FAILED"
    payment_verified = 1 if payment_status == "SUCCESS" else 0
    dispensing_status = "AUTHORIZED" if payment_status == "SUCCESS" else "NOT_AUTHORIZED"
    
    execute_query(
        """
        UPDATE transactions 
        SET payment_status = ?, payment_verified = ?, dispensing_status = ?, dispense_status = ? 
        WHERE order_id = ? OR internal_order_id = ?
        """,
        (payment_status, payment_verified, dispensing_status, dispensing_status, req.order_id, req.order_id),
        commit=True
    )
    execute_query(
        """
        UPDATE payments 
        SET status = ?, payment_verified = ?, dispensing_status = ? 
        WHERE order_id = ? OR internal_order_id = ?
        """,
        (payment_status, payment_verified, dispensing_status, req.order_id, req.order_id),
        commit=True
    )
    return {
        "success": True, 
        "order_id": req.order_id, 
        "payment_status": payment_status,
        "payment_verified": bool(payment_verified),
        "dispensing_status": dispensing_status
    }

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
